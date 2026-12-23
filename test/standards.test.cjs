const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawnSync } = require('node:child_process')
const root = path.resolve(__dirname, '..')
const cli = path.join(root, 'cli.cjs')

function fixture(t, profile, signed = false) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'common-docs-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }))
  const cwd = path.join(dir, 'design-docs')
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'Test',
    GIT_COMMITTER_NAME: 'Test',
    GIT_AUTHOR_EMAIL: 'writer@example.invalid',
    GIT_COMMITTER_EMAIL: 'writer@example.invalid',
  }
  const keys = crypto.generateKeyPairSync('ed25519')
  env.PROJECT_DOCS_REVIEW_PUBLIC_KEY = path.join(dir, 'review.pem')
  fs.writeFileSync(
    env.PROJECT_DOCS_REVIEW_PUBLIC_KEY,
    keys.publicKey.export({ type: 'spki', format: 'pem' }),
  )
  function call(exit, ...args) {
    const r = spawnSync(process.execPath, [cli, ...args], {
      cwd: args[0] === 'init' ? dir : cwd,
      windowsHide: true,
      env,
      encoding: 'utf8',
    })
    assert.equal(r.status, exit, args.join(' ') + ' ' + (r.stderr || r.stdout).slice(0, 900))
    return JSON.parse(r.stdout || r.stderr)
  }
  const ok = (...args) => call(0, ...args),
    bad = (...args) => call(1, ...args)
  const file = (name) => path.join(cwd, name)
  const read = (name) => JSON.parse(fs.readFileSync(file(name), 'utf8'))
  const write = (name, value) => {
    fs.mkdirSync(path.dirname(file(name)), { recursive: true })
    fs.writeFileSync(file(name), typeof value === 'string' ? value : JSON.stringify(value))
  }
  const doc = (kind, id, data) =>
    write('src/' + kind + '/' + id + '.json', {
      id,
      kind,
      title: id,
      domain: 'design',
      owner: 'writer',
      purpose: '팀 설계 기준',
      status: 'approved',
      refs: [],
      ...data,
    })
  const commit = () => {
    for (const args of [
      ['add', '.'],
      ['commit', '-qm', '설계'],
    ]) {
      const r = spawnSync('git', args, { cwd, env, windowsHide: true })
      assert.equal(r.status, 0, String(r.stderr))
    }
  }
  const publish = () => {
    commit()
    const a = ok('build')
    const v = ok('verify', '--artifact', a.id, '--fresh')
    assert.equal(v.status, 'PASS')
    ok('publish', '--artifact', a.id, '--target', 'local')
    assert.equal(ok('check-local').status, 'PASS')
    return read('history/' + v.run + '/report.json')
  }
  function sign() {
    const request = ok('approve-cases', '--preview')
    const pem = path.join(dir, 'private.pem'),
      input = path.join(dir, 'request.json')
    const out = path.join(dir, crypto.randomUUID() + '.json')
    fs.writeFileSync(pem, keys.privateKey.export({ type: 'pkcs8', format: 'pem' }))
    fs.writeFileSync(input, JSON.stringify(request))
    const r = spawnSync(
      process.execPath,
      [path.join(root, 'tools/sign-review.cjs'), input, pem, '사례 검토', out],
      { cwd, env, windowsHide: true },
    )
    assert.equal(r.status, 0, String(r.stderr))
    return out
  }
  ok('init', 'design-docs', '--profile', profile, ...(signed ? ['--signed-cases'] : []))
  return { ok, bad, read, write, doc, publish, sign, commit, file }
}

test('초기화된 안내서의 모든 예제를 그대로 작성하고 검증·게시한다', (t) => {
  const { file, read, write, ok, publish, bad } = fixture(t, 'integrated')
  const guide = fs.readFileSync(file('README.md'), 'utf8').replaceAll('\r\n', '\n')
  const blocks = [
    ...guide.matchAll(/\*\*([\w./-]+)\*\*\n+(?:[^\n]+\n+)?```(?:yaml|json|js)\n([\s\S]+?)\n```/g),
  ]
  assert.equal(blocks.length, 10)
  for (const [, path, source] of blocks) {
    if (path === 'docs.yaml') write(path, { ...read(path), ...require('yaml').parse(source) })
    else write(path, source)
  }
  ok('lock', '--preview')
  ok('lock')
  assert.equal(ok('approve-cases', '--preview').requirements.length, 1)
  ok('approve-cases', '--reason', '기한 경계 두 사례 검토')
  assert.equal(ok('validate').warnings.length, 0)
  const report = publish()
  assert.deepEqual(report.traceability.targets['Limit#rule.days'], ['Read/Decide/limit'])
  assert.equal(report.traceability.traces[0].trace.policy, 'Limit#rule.days')
  assert.equal(report.traceability.traces[0].status, 'PASS')
  assert.deepEqual(
    report.conditions.limit.assertions.map((x) => x.actual),
    [true, false],
  )
  assert.deepEqual(read('dist/local/Access.json').generated.grants.users.sample, ['edit', 'view'])
  assert.equal(read('dist/local/System.json').connections[0].port, 443)
  const args = ['--doc', 'Limit', '--field', 'rule.days']
  const use = ['consume', '--artifact', report.artifact, ...args, '--consumer', 'orders']
  const { value, record } = ok(...use)
  assert.equal(value, 3)
  assert.equal(record.verification, report.run)
  assert.equal(record.publication, read('dist/published.json').run)
  assert.equal(record.direct[0].condition, 'Read/Decide/limit')
  assert.equal(record.direct[0].assertions.length, 2)
  assert.ok(record.direct[0].assertions.every(a => a.status === 'PASS' && a.test && a.digest))
  assert.equal(ok('consumers', ...args).history[0].state, 'SAME')
  const source = fs.readFileSync(file(record.source), 'utf8')
  write(record.source, source.replace('days: 3', 'days: 4'))
  assert.equal(bad(...use).code, 'STALE')
  const changed = ok('consumers', ...args)
  assert.deepEqual(changed.affectedConsumers, ['orders'])
  assert.equal(changed.history[0].sourceCommit, report.provenance.commit)
  assert.equal(changed.history[0].state, 'CHANGED')
  assert.equal(changed.history.length, 1)
})

test('소비 기록은 필드별 버전을 지키고 서명 위조와 미검증 자료 전달을 거부한다', (t) => {
  const { ok, bad, doc, read, write, commit } = fixture(t, 'basic')
  const save = rule => doc('policy', 'Returns', { rule })
  write('docs.yaml', { ...read('docs.yaml'), ruleFields: ['includeLastDay'] })
  const args = ['--doc', 'Returns', '--field', 'rule.days']
  const caps = ok('capabilities')
  assert.equal(caps.schema, 'project-docs.capabilities')
  assert.equal(caps.schemaVersion, 1)
  const report = ok('consumers', ...args)
  assert.equal(report.schema, 'project-docs.consumers')
  assert.equal(report.schemaVersion, 1)
  assert.deepEqual(caps.commands.consumers.responseVersions, [report.schemaVersion])
  const empty = report.impact
  assert.equal(empty.decision, 'NO_CURRENT_RECORD')
  assert.deepEqual(empty.fields, [])
  const record = (id, consumer) => ok('consume', '--consumer', consumer, '--artifact', id, ...args).record
  save({ days: 3, includeLastDay: true })
  commit()
  const first = ok('build').id
  assert.equal(bad('consume', '--consumer', 'app', '--artifact', first, ...args).code, 'UNVERIFIED')
  ok('verify', '--artifact', first)
  const previous = record(first, 'app')
  assert.equal(previous.publication, null)
  assert.deepEqual(previous.direct, [])
  record(first, 'batch')
  const consume = ['consume', '--consumer', 'app', '--artifact', first, '--doc', 'Returns']
  assert.equal(bad(...consume, '--field', 'rule.constructor').code, 'FIELD')
  save({ days: 3, includeLastDay: false })
  assert.deepEqual(ok('consumers').affectedConsumers, [])
  const dirty = ok('build').id
  ok('verify', '--artifact', dirty)
  assert.equal(bad('consume', '--consumer', 'app', '--artifact', dirty, ...args).code, 'DIRTY')
  save({ days: 4, includeLastDay: false })
  commit()
  const second = ok('build').id
  ok('verify', '--artifact', second)
  const next = record(second, 'app')
  assert.notEqual(next.sourceCommit, previous.sourceCommit)
  const changed = ok('consumers')
  assert.deepEqual(changed.affectedConsumers, ['batch'])
  assert.equal(changed.impact.decision, 'REVERIFY')
  assert.deepEqual(changed.impact.fields.map(f => [f.consumer, f.field, f.reverify]).sort(), [
    ['app', 'rule.days', false], ['batch', 'rule.days', true],
  ])
  const old = ok('consumers', '--artifact', first, '--consumer', 'app')
  assert.equal(old.impact.decision, 'NO_CURRENT_RECORD')
  assert.match(old.impact.guidance, /이전 전달/)
  const app = ok('consumers', '--consumer', 'app', ...args)
  assert.equal(app.impact.decision, 'UNCHANGED')
  assert.deepEqual(app.impact.fields.map(f => f.run), [next.run])
  assert.deepEqual(app.history.map(r => [r.state, r.latest]), [['SAME', true], ['CHANGED', false]])
  save({ includeLastDay: false })
  assert.equal(ok('consumers', '--artifact', first).history[0].state, 'REMOVED')
  const removed = ok('consumers', '--consumer', 'batch').impact.fields[0]
  assert.equal(removed.reverify, true)
  assert.match(removed.guidance, /대체 필드/)
  write('src/policy/Returns.json', '{')
  const unavailable = bad('consumers', '--consumer', 'app')
  assert.equal(unavailable.status, 'NOT_RUN')
  assert.equal(unavailable.impact.decision, 'INCOMPLETE')
  assert.equal(unavailable.impact.fields[0].reverify, null)
  assert.equal(unavailable.history[1].sourceCommit, previous.sourceCommit)
  assert.equal(unavailable.history[1].state, 'UNKNOWN')
  const path = 'history/consumption/' + previous.run + '.json'
  write(path, { ...read(path), consumer: 'other' })
  assert.equal(bad('consumers').code, 'SIGNATURE')
})

test('인프라 독립 게시, 초안 경고, 잘못된 통신 경로와 포트 일괄 진단', (t) => {
  const { doc, ok, bad, publish, read } = fixture(t, 'infrastructure')
  const infra = {
    components: { app: { purpose: '요청 처리' } },
    connections: [],
    sections: { 목적: '자료 조회', 범위: '내부', 환경: '시험' },
  }
  doc('infrastructure', 'Stack', infra)
  doc('environment', 'Env', { status: 'draft', sections: { 변수명: '', '필수 여부': 'TBD' } })
  assert.equal(ok('validate').warnings.length, 2)
  assert.equal(publish().provenance.scope, 'full')
  assert.deepEqual(
    read('dist/local/search.json').map((d) => d.id),
    ['Stack'],
  )
  doc('infrastructure', 'Stack', {
    ...infra,
    connections: [{ from: 'app', to: 'db', protocol: 'tcp', port: 65536 }],
  })
  assert.deepEqual(
    bad('validate').issues.map((x) => x.code),
    ['CONNECTION', 'PORT'],
  )
  doc('infrastructure', 'Stack', {
    ...infra,
    components: { ...infra.components, db: { purpose: '저장' } },
    connections: [{ from: 'app', to: 'db', protocol: 'tcp', port: 9000 }],
  })
  ok('validate')
})

test('문서 내용, 자료형, 경로, 실행 흐름과 공통 양식 검사', (t) => {
  const { doc, bad, read } = fixture(t, 'integrated')
  for (const kind of read('docs.yaml').kinds) {
    const f = read('src/' + kind + '/blank.form')
    assert.equal(f.kind, kind)
    assert.deepEqual(Object.keys(f.sections || {}), require('../schema.json').sections[kind] || [])
  }
  for (const [i, k] of ['service', 'ia', 'handoff', 'scenario'].entries())
    doc(k, 'Doc' + i, { sections: { 내용: '  ' } })
  doc('policy', 'P', { rule: { days: 'seven' } })
  doc('flow', 'F', { nodes: { one: '시작' } })
  const op = {
    method: 'POST',
    path: '/items/{id}',
    pathParams: ['id'],
    public: true,
    request: {},
    responses: { 200: { name: 'string' } },
    examples: { 200: { name: 2 } },
  }
  doc('api-docs', 'A', {
    operations: { one: op, two: { ...op, path: '/items/{item}', pathParams: ['other'] } },
  })
  const issues = bad('validate').issues
  for (const code of [
    'SECTION_EMPTY',
    'RULE_NUMBER',
    'FLOW',
    'EXAMPLE_TYPE',
    'DUPLICATE_ROUTE',
    'PATH_PARAMS',
  ])
    assert.ok(
      issues.some((x) => x.code === code),
      code,
    )
  assert.equal(issues.filter((x) => x.code === 'SECTION_EMPTY').length, 4)
  bad('build')
})

test('범용 권한 상속과 사용자 배정, 서비스별 데이터 출처와 변경 영향', (t) => {
  const { doc, ok, bad, publish, read } = fixture(t, 'api')
  const access = {
    resources: { books: ['read', 'write'] },
    permissions: {
      view: { resource: 'books', action: 'read' },
      edit: { resource: 'books', action: 'write' },
    },
    roles: {
      reader: { permissions: ['view'] },
      editor: { permissions: ['edit'], inherits: ['reader'] },
    },
    users: { sam: ['editor'], guest: [] },
  }
  doc('permission', 'Access', access)
  doc('service', 'Library', { sections: { 책임: '도서 등록', '소유 데이터': '도서' } })
  doc('entity', 'Book', {
    service: 'Library',
    fields: {
      name: { type: 'string', required: true },
      version: { type: 'integer', required: true, default: 1 },
    },
  })
  const op = {
    provider: 'Library',
    method: 'POST',
    path: '/books',
    permission: 'Access#permissions.edit',
    request: { name: 'string' },
    requestExample: { name: '봄' },
    bindings: {
      name: { source: 'input', field: 'Book#fields.name' },
      version: { source: 'default', field: 'Book#fields.version' },
    },
    responses: { 201: { version: 'integer' } },
    examples: { 201: { version: 1 } },
  }
  const save = (x) => doc('api-docs', 'Books', { operations: { create: x } })
  save(op)
  publish()
  assert.deepEqual(read('dist/local/Access.json').generated.grants.users, {
    sam: ['edit', 'view'],
    guest: [],
  })
  assert.ok(ok('context', '--doc', 'Book').direct.includes('Books'))
  save({ ...op, request: { name: 'integer' }, requestExample: { name: 3 } })
  assert.equal(bad('validate').code, 'BINDING_TYPE')
  save({
    ...op,
    request: { name: 'string', version: 'integer' },
    requestExample: { name: '봄', version: 5 },
  })
  assert.equal(bad('validate').code, 'SOURCE')
  save(op)
  doc('permission', 'Access', { ...access, users: { sam: ['unknown'] } })
  assert.equal(bad('validate').code, 'USER_ROLE')
  access.roles.reader.inherits = ['editor']
  doc('permission', 'Access', access)
  assert.equal(bad('validate').code, 'ROLE_CYCLE')
})

function setup(f) {
  const { doc, write, read, ok } = f
  const c = read('docs.yaml')
  c.extensions = ['./extensions/sample']
  const tasks = ['Pick', 'Return'].map((id) => ({
    id,
    scenario: 'Scenario' + id,
    flow: 'Flow',
    branches: { 'open->yes': ['result/allow'], 'open->no': ['result/deny'] },
    steps: [
      {
        id: 'S',
        conditions: [
          {
            id: 'result',
            level: 'model',
            refs: ['Policy#rule.days'],
            cases: ['allow', 'deny'],
            expected: { allow: true, deny: false },
            check: 'limits',
          },
        ],
      },
    ],
  }))
  for (const t of tasks)
    doc('scenario', t.scenario, { sections: { 업무: t.id, 단계: '처리', 조건: '허용 한도' } })
  doc('flow', 'Flow', {
    start: 'open',
    nodes: { open: '확인', yes: '가능', no: '불가' },
    transitions: { open: ['yes', 'no'] },
  })
  doc('policy', 'Policy', { rule: { days: 3 } })
  write('extensions/sample/manifest.json', {
    id: 'limits',
    version: '1.0.0',
    compatible: '1.x',
    schemas: {},
    checks: {
      limits: {
        script: 'tests/check.cjs',
        args: [],
        inputs: ['src/policy'],
        output: 'result',
        after: ['structure'],
      },
    },
  })
  write('extensions/sample/index.cjs', 'module.exports={}')
  const code =
    "module.exports=({manifest,confirm})=>{for(const t of ['Pick','Return']){const n=manifest.docs.Policy.rule.days;confirm(t+'/S/result','allow',true,n>=3);confirm(t+'/S/result','deny',false,n>=4)}return {status:'PASS',observed:{cases:4}}}"
  write('tests/check.cjs', code)
  c.tasks = tasks
  write('docs.yaml', c)
  ok('lock')
  return { c, code }
}

test('같은 조건명은 업무별로 검증하고 검증 대상·검사 코드·제외·기대값 변경은 재승인한다', (t) => {
  const f = fixture(t, 'basic', true)
  const { ok, bad, write, publish, sign } = f
  const { c, code } = setup(f)
  assert.equal(bad('validate').code, 'CASE_APPROVAL')
  assert.equal(bad('approve-cases', '--reason', '직접 승인').code, 'REVIEW_REQUIRED')
  const view = () => f.read('review/report.json').검증현황
  assert.equal(bad('build').code, 'CASE_APPROVAL')
  assert.equal(view().status, 'INVALID')
  assert.equal(view().counts.approval, 1)
  const signed = sign()
  ok('approve-cases', '--approval', signed)
  const report = publish()
  assert.deepEqual(Object.keys(report.conditions), ['Pick/S/result', 'Return/S/result'])
  assert.equal(report.traceability.gaps.length, 0)
  assert.deepEqual(report.traceability.byLevel.model, { PASS: 2 })
  const pick = () => view().rows.find((r) => r.title === 'Pick/S/result')
  assert.equal(pick().state, 'PASS')
  assert.equal(pick().cases.find((x) => x.test === 'deny').actual, false)
  assert.equal(view().counts.approval, 0)
  const x = c.tasks[0].steps[0].conditions[0]
  for (const change of [
    { refs: ['Policy'] },
    { trace: { policy: 'Policy#rule.days' } },
    { check: 'another' },
    { expected: { allow: false, deny: false } },
    { applicability: 'excluded', exclusionReason: '범위 제외' },
    { level: 'screen' },
  ]) {
    const copy = structuredClone(c)
    Object.assign(copy.tasks[0].steps[0].conditions[0], change)
    write('docs.yaml', copy)
    assert.equal(bad('validate').code, 'CASE_APPROVAL')
  }
  write('docs.yaml', c)
  write('tests/check.cjs', code + ' ')
  assert.equal(bad('validate').code, 'CASE_APPROVAL')
  assert.equal(bad('approve-cases', '--approval', signed).code, 'REVIEW_SIGNATURE')
  write('tests/check.cjs', code)
  x.cases.push('limit')
  x.expected.limit = true
  write('docs.yaml', c)
  ok('approve-cases', '--approval', sign())
  const incomplete = bad('verify', '--artifact', ok('build').id, '--fresh')
  assert.deepEqual(incomplete.unmet[0].missing, ['limit'])
  assert.equal(incomplete.unmet.length, 1)
  assert.equal(view().status, 'FAIL')
  assert.equal(pick().group, 'verify')
  assert.deepEqual(
    pick().cases.find((x) => x.test === 'limit'),
    { test: 'limit', status: 'NOT_RUN', expected: true },
  )
})

test('분기 누락과 모호한 단언, 종료할 수 없는 반복을 각각 차단한다', (t) => {
  const f = fixture(t, 'basic')
  const { ok, bad, write, doc } = f
  const { c, code } = setup(f)
  delete c.tasks[1].branches['open->no']
  write('docs.yaml', c)
  ok('approve-cases', '--reason', '분기 검사')
  assert.equal(bad('validate').code, 'BRANCH_COVERAGE')
  c.tasks[1].branches['open->no'] = ['result/allow']
  write('docs.yaml', c)
  ok('approve-cases', '--reason', '같은 사례 재사용 금지')
  assert.equal(bad('validate').code, 'BRANCH_CASE')
  c.tasks[1].branches['open->no'] = ['result/deny']
  write('docs.yaml', c)
  write('tests/check.cjs', code.replace("t+'/S/result'", "'result'"))
  ok('approve-cases', '--reason', '단언 검사')
  assert.equal(
    bad('verify', '--artifact', ok('build').id, '--fresh').rows.limits.code,
    'ASSERTION_ID',
  )
  doc('flow', 'Flow', {
    nodes: { open: '시작', yes: '완료', no: '재시도' },
    start: 'open',
    transitions: { open: ['yes', 'no'], no: ['no'] },
  })
  assert.equal(bad('validate').code, 'FLOW_EXIT')
})

test('기존 사례 잠금은 깨끗한 원본만 변환하고 이전 형식과 문서를 그대로 복구한다', (t) => {
  const f = fixture(t, 'basic')
  const { ok, bad, read, write, doc, commit } = f
  const { c, code } = setup(f)
  delete c.profile
  c.tasks = c.tasks.slice(0, 1)
  const task = c.tasks[0]
  for (const key of ['scenario', 'flow', 'branches']) delete task[key]
  write('docs.yaml', c)
  doc('flow', 'Flow', { nodes: { one: '단계' } })
  const lock = read('docs.lock')
  delete lock.profile
  lock.template.version = '1.4.0'
  lock.tool.version = '1.10.0'
  lock.requirements = [{ task: 'Pick', step: 'S', condition: 'result', cases: ['allow', 'deny'] }]
  write('docs.lock', lock)
  commit()
  write('tests/check.cjs', code + ' ')
  assert.equal(bad('upgrade', '--apply').code, 'CONFLICT')
  write('tests/check.cjs', code)
  assert.equal(ok('upgrade', '--apply').applied, true)
  assert.equal(ok('validate').warnings[0].code, 'FLOW')
  assert.equal(read('docs.lock').requirements[0].check, 'limits')
  assert.deepEqual(read('docs.yaml'), c)
  ok('upgrade', '--rollback')
  assert.deepEqual(read('docs.lock'), lock)
})

test('적용 제외는 사유와 승인이 필요하며 실행 건수에 포함되지 않는다', (t) => {
  const f = fixture(t, 'basic')
  const { c } = setup(f)
  const { ok, bad, write, publish } = f
  const x = c.tasks[0].steps[0].conditions[0]
  x.applicability = 'excluded'
  delete x.check
  write('docs.yaml', c)
  assert.equal(bad('validate').code, 'APPLICABILITY')
  x.exclusionReason = '이번 버전에는 반납만 지원'
  write('docs.yaml', c)
  write(
    'tests/check.cjs',
    "module.exports=({confirm,manifest})=>{const n=manifest.docs.Policy.rule.days;confirm('Return/S/result','allow',true,n>=3);confirm('Return/S/result','deny',false,n>=4);return {status:'PASS',observed:{days:n}}}",
  )
  ok('approve-cases', '--reason', '반납 범위')
  const v = publish()
  assert.deepEqual(v.traceability.byLevel.model, { NOT_APPLICABLE: 1, PASS: 1 })
  assert.equal(f.read('review/report.json').검증현황.counts.excluded, 1)
  assert.equal(v.traceability.tasks[0].branches['open->yes'][0].status, 'NOT_APPLICABLE')
  delete c.profile
  write('docs.yaml', c)
  assert.equal(bad('lock').code, 'PROFILE')
})

test('다른 서비스 소유 데이터는 해당 서비스의 읽기 계약으로 연결한다', (t) => {
  const { ok, bad, doc } = fixture(t, 'integrated')
  for (const id of ['Catalog', 'Desk'])
    doc('service', id, { sections: { 책임: id, '소유 데이터': id } })
  doc('entity', 'Item', {
    service: 'Catalog',
    fields: { name: { type: 'string', required: true } },
  })
  const get = {
    method: 'GET',
    path: '/items',
    public: true,
    request: {},
    responses: { 200: { name: 'string' } },
    examples: { 200: { name: 'one' } },
  }
  const save = (binding) =>
    doc('api-docs', 'DeskApi', {
      provider: 'Desk',
      operations: {
        list: { ...get, bindings: { name: { field: 'Item#fields.name', ...binding } } },
      },
    })
  doc('api-docs', 'CatalogApi', { provider: 'Catalog', operations: { find: get } })
  save({ source: 'generated' })
  assert.equal(bad('validate').code, 'SERVICE_OWNER')
  save({ source: 'lookup', via: 'DeskApi#operations.list' })
  assert.equal(bad('validate').code, 'SERVICE_LOOKUP')
  save({ source: 'lookup', via: 'CatalogApi#operations.find' })
  assert.ok(ok('context', '--doc', 'CatalogApi').direct.includes('DeskApi'))
  const remote = (extra) =>
    doc('api-docs', 'CatalogApi', { provider: 'Catalog', operations: { find: { ...get, ...extra } } })
  remote({ responses: { 200: { count: 'integer' } }, examples: { 200: { count: 1 } } })
  assert.equal(bad('validate').code, 'LOOKUP_FIELD')
  remote({ responses: { 200: { name: 'integer' } }, examples: { 200: { name: 1 } } })
  assert.equal(bad('validate').code, 'LOOKUP_TYPE')
  doc('permission', 'Access', {
    resources: { items: ['read'] },
    permissions: { read: { resource: 'items', action: 'read' } },
    roles: { reader: { permissions: ['read'] } },
  })
  const permission = 'Access#permissions.read'
  remote({ public: false, permission })
  assert.equal(bad('validate').code, 'LOOKUP_PERMISSION')
  save({ source: 'lookup', via: 'CatalogApi#operations.find', viaPermission: permission })
  ok('validate')
})

test('전체로 확대되는 시나리오를 미리 보고 중단된 후보의 자격을 보류한다', (t) => {
  const { ok, bad, read, write, doc, file } = fixture(t, 'basic')
  doc('policy', 'A', { rule: { days: 1 } })
  const id = ok('build').id
  const args = ['verify', '--artifact', id]
  const status = ['status', '--artifact', id]
  const links = [...args, '--scenario', 'links']
  const preview = ok(...links, '--preview')
  assert.equal(preview.fullSelection, true)
  assert.deepEqual(preview.selection, { structure: '검토 필수', links: '명시 요청' })
  assert.equal(bad(...links).code, 'BLOCKED')
  assert.equal(bad(...args, '--allow-full').code, 'ARGUMENT')
  const name = '.git/project-docs/verification/' + id
  assert.equal(fs.existsSync(file(name + '.json')), false)
  assert.equal(ok(...links, '--allow-full').grantsPublication, false)
  assert.equal(bad(...status).code, 'UNVERIFIED')
  const first = ok(...args)
  const ref = ok(...status, '--trace')
  assert.equal(ref.run, first.run)
  assert.deepEqual(ref.traceability.targets['A#rule.days'], [])
  assert.equal(ref.publication, null)
  const state = read(name + '.json')
  assert.equal(state.last.run, first.run)
  const db = new (require('node:sqlite').DatabaseSync)(file(name + '.sqlite'))
  try {
    db.exec('BEGIN IMMEDIATE')
    write(name + '.json', { ...state, active: { run: 'interrupted' } })
    assert.equal(bad(...args).code, 'BUSY')
    assert.equal(bad(...status).activity.active.run, 'interrupted')
  } finally {
    db.close()
  }
  assert.equal(bad(...status).activity.interrupted.run, 'interrupted')
  ok(...args, '--scenario', 'structure')
  assert.equal(bad(...status).code, 'UNFINISHED')
  const completed = ok(...args)
  assert.equal(completed.rows.links, 'EXECUTED')
  assert.equal(ok(...status).run, completed.run)
})

test('실패 후 이전 캐시와 게시 자격을 무효화하고 새 성공부터 재사용한다', (t) => {
  const { ok, bad, read, write } = fixture(t, 'basic')
  write('docs.yaml', { ...read('docs.yaml'), extensions: ['./extensions/sample'] })
  write('extensions/sample/manifest.json', {
    id: 'sample', version: '1.0.0', compatible: '1.x', schemas: {},
    checks: {
      probe: { script: 'tests/probe.cjs', args: [], inputs: ['src/policy'], output: 'probe' },
    },
  })
  write('extensions/sample/index.cjs', 'module.exports={}')
  write('tests/probe.cjs', `module.exports=({read})=>{
    if(read('dist/availability')!=='online')throw Error('offline')
    return {status:'PASS',observed:{connected:true}}
  }`)
  write('dist/availability', 'online')
  ok('lock')
  const args = ['verify', '--artifact', ok('build').id]
  ok(...args, '--fresh')
  const partial = [...args, '--scenario', 'probe']
  assert.equal(ok(...partial).rows.probe, 'REUSED')
  write('dist/availability', 'offline')
  assert.equal(bad(...partial, '--fresh').rows.probe.code, 'SCRIPT_EXIT')
  assert.equal(bad('status', '--artifact', args[2]).status, 'NOT_RUN')
  assert.equal(bad(...partial).rows.probe.code, 'SCRIPT_EXIT')
  write('dist/availability', 'online')
  assert.equal(ok(...partial).rows.probe, 'EXECUTED')
  assert.equal(ok(...partial).rows.probe, 'REUSED')
})

test('부분 생성과 영향 검사는 기준선 오류와 전체 확대를 실행 전에 차단한다', (t) => {
  const { ok, bad, doc, read, write, file } = fixture(t, 'basic')
  const policy = (id, days) => doc('policy', id, { rule: { days } })
  policy('A', 1)
  policy('B', 2)
  const base = ok('baseline').id
  const first = ok('build').id
  const build = ['build', '--affected', '--from', first]
  policy('A', 3)
  const next = ok(...build)
  assert.deepEqual(next.preserved, ['B'])
  const plan = ok('impact', '--baseline', base)
  assert.equal(plan.fullGeneration, false)
  assert.equal(plan.fullVerification, true)
  assert.equal(next.id, ok('build').id)
  const args = ['verify', '--artifact', next.id, '--affected', '--baseline']
  for (const id of [base, '0'.repeat(24)]) {
    const result = bad(...args, id)
    assert.equal(result.status, 'BLOCKED')
    assert.deepEqual(result.actual.ids, ['structure', 'links'])
  }
  assert.ok(!fs.existsSync(file('history/cache')))
  const path = 'dist/candidates/' + first + '/site/B.json'
  write(path, { ...read(path), title: 'changed' })
  assert.equal(bad(...build).code, 'FILES')
  policy('B', 4)
  assert.equal(bad(...build).code, 'BLOCKED')
  assert.equal(bad('build', '--affected', '--from', '0'.repeat(24)).code, 'BLOCKED')
  assert.equal(bad('verify', '--artifact', next.id, '--baseline', base).code, 'ARGUMENT')
})

test('영향 없는 문서와 검사는 유지하고 연결된 검사만 실행한다', (t) => {
  const { ok, bad, doc, read, write } = fixture(t, 'basic')
  write('docs.yaml', { ...read('docs.yaml'), extensions: ['./extensions/sample'] })
  const check = (id) => ({
    documents: [id], script: 'tests/check.cjs', args: [id], inputs: ['src/policy'], output: id,
  })
  write('extensions/sample/manifest.json', {
    id: 'sample', version: '1.0.0', compatible: '1.x', schemas: {},
    checks: { first: check('A'), second: check('B') },
  })
  write('extensions/sample/index.cjs', 'module.exports={}')
  write('tests/check.cjs', "module.exports=({args})=>({status:'PASS',observed:{args}})")
  ok('lock')
  doc('policy', 'A', { rule: { days: 1 } })
  doc('policy', 'B', { rule: { days: 2 } })
  const base = ok('baseline').id
  const prior = ok('build').id
  doc('policy', 'A', { rule: { days: 3 } })
  const id = ok('build', '--affected', '--from', prior).id
  assert.equal(ok('impact', '--baseline', base).fullVerification, false)
  const args = ['verify', '--artifact', id, '--affected', '--baseline', base]
  const part = ok(...args)
  assert.equal(part.scope, 'partial')
  assert.equal(part.rows.first, 'EXECUTED')
  assert.equal(part.rows.second, undefined)
  assert.equal(bad(...args, '--scenario', 'second').code, 'BLOCKED')
  assert.equal(bad('status', '--artifact', id).status, 'NOT_RUN')
})

test('화면 진입 권한과 동작 권한을 각각 확인하고 인계 검사를 요구한다', (t) => {
  const { doc, ok, bad, read, write } = fixture(t, 'frontend')
  const permission = 'Access#permissions.view'
  doc('permission', 'Access', {
    resources: { records: ['read'] },
    permissions: { view: { resource: 'records', action: 'read' } },
    roles: { reader: { permissions: ['view'] } },
  })
  doc('api-docs', 'Records', {
    operations: {
      find: {
        method: 'GET',
        path: '/records',
        permission,
        request: {},
        responses: { 200: { total: 'integer' } },
        examples: { 200: { total: 1 } },
      },
    },
  })
  const menu = (route) =>
    doc('ia', 'Menu', {
      sections: { 메뉴: '목록', '진입 경로': '/list' },
      routes: { '/list': route },
    })
  const view = (action) =>
    doc('view', 'List', {
      permission,
      layout: 'list',
      uses: ['list'],
      actions: { open: action },
    })
  menu({ view: 'List' })
  view({ operation: 'Records#operations.find', permission })
  assert.equal(bad('validate').code, 'ROUTE_PERMISSION')
  menu({ view: 'List', permission })
  view({ operation: 'Records#operations.find' })
  assert.equal(bad('validate').code, 'ACTION_PERMISSION')
  view({ operation: 'Records#operations.find', permission })
  assert.equal(bad('validate').code, 'HANDOFF_CHECK')
  write('docs.yaml', { ...read('docs.yaml'), extensions: ['./extensions/view'] })
  write('extensions/view/manifest.json', {
    id: 'views',
    version: '1.0.0',
    compatible: '1.x',
    schemas: {},
    checks: {
      clicks: {
        script: 'tests/view.cjs',
        args: [],
        inputs: ['src/view'],
        output: 'views',
        documents: ['List'],
        handoff: true,
      },
    },
  })
  write('extensions/view/index.cjs', 'module.exports={}')
  write('tests/view.cjs', "module.exports=()=>({status:'PASS',observed:{}})")
  ok('lock')
  assert.equal(ok('validate').count, 4)
  const v = bad('verify', '--artifact', ok('build').id, '--fresh')
  assert.equal(v.rows.clicks.code, 'VIEW_NOT_RUN')
})

test('후보에서만 실행한 필수 단언은 실제 게시 경로에서 누락되면 복구한다', (t) => {
  const f = fixture(t, 'basic')
  const { code } = setup(f)
  const { ok, bad, read, write, commit, file } = f
  const path = 'extensions/sample/manifest.json'
  const spec = read(path)
  spec.checks.limits.handoff = true
  write(path, spec)
  write(
    'tests/check.cjs',
    code
      .replace('{manifest,confirm}', '{manifest,confirm,site}')
      .replace('for(const t', "if(!site.endsWith('local'))for(const t"),
  )
  ok('lock')
  ok('approve-cases', '--reason', '실제 경로에서 재검사')
  commit()
  const id = ok('build').id
  ok('verify', '--artifact', id, '--fresh')
  const result = bad('publish', '--artifact', id, '--target', 'local')
  assert.equal(result.error.code, 'HANDOFF')
  assert.match(result.error.message, /게시 경로의 필수 사례 실행/)
  assert.equal(result.recovery.status, 'PASS')
  assert.equal(fs.existsSync(file('dist/local')), false)
})

test('동일 권한의 다른 API로 바꾼 화면과 흐름, 다른 정책에 연결된 계산 필드를 구별한다', (t) => {
  const f = fixture(t, 'integrated')
  const { ok, bad, read, write, doc } = f
  const { c } = setup(f)
  const cond = c.tasks[0].steps[0].conditions[0]
  cond.trace = {
    requirement: 'Goal',
    policy: 'Policy#rule.days',
    field: 'Record#fields.days',
    operation: 'Api#operations.save',
    action: 'Edit#actions.save',
    node: 'Flow#nodes.open',
  }
  cond.level = 'screen'
  const goal = { sections: { 대상: '기록', 범위: '저장', '완료 조건': '기한 계산 후 저장' } }
  doc('requirement', 'Goal', goal)
  doc('policy', 'Policy', { refs: ['Goal'], rule: { days: 3 } })
  doc('policy', 'Other', { rule: { days: 4 } })
  doc('entity', 'Record', {
    fields: {
      days: { type: 'integer', required: true },
      note: { type: 'string', required: false },
    },
  })
  const op = {
    method: 'POST',
    public: true,
    path: '/records',
    policy: 'Policy',
    request: {},
    responses: { 200: { days: 'integer' } },
    examples: { 200: { days: 3 } },
  }
  const api = (policy) =>
    doc('api-docs', 'Api', {
      operations: {
        save: {
          ...op,
          bindings: { days: { field: 'Record#fields.days', source: 'computed', policy } },
        },
        other: { ...op, path: '/other' },
      },
    })
  const flow = (operation) =>
    doc('flow', 'Flow', {
      start: 'open',
      nodes: { open: { operation }, yes: '성공', no: '실패' },
      transitions: { open: ['yes', 'no'] },
    })
  const view = (operation) =>
    doc('view', 'Edit', { layout: 'detail', uses: [], actions: { save: { operation } } })
  const save = 'Api#operations.save',
    other = 'Api#operations.other'
  api('Policy')
  flow(save)
  view(save)
  const file = 'extensions/sample/manifest.json'
  const m = read(file)
  m.checks.clicks = {
    ...m.checks.limits,
    output: 'screen-check',
    documents: ['Edit'],
    handoff: true,
  }
  write(file, m)
  write('docs.yaml', c)
  ok('lock')
  const approve = () => {
    write('docs.yaml', c)
    ok('approve-cases', '--reason', '저장 경로 확인')
  }
  approve()
  assert.equal(bad('validate').code, 'TRACE_SCREEN')
  cond.check = 'clicks'
  approve()
  const result = ok('validate').traceability
  assert.deepEqual(result.targets.Goal, ['Pick/S/result'])
  assert.deepEqual(result.targets['Edit#actions.save'], ['Pick/S/result'])
  assert.deepEqual(result.uncovered.sort(), [
    'Api#operations.other',
    'Other#rule.days',
    'Record#fields.note',
  ])
  const base = ok('baseline').id
  doc('requirement', 'Goal', { ...goal, title: '기한 설정' })
  const impact = ok('impact', '--baseline', base)
  assert.ok(impact.selected.includes('clicks'))
  assert.ok(impact.indirect.includes('Edit'))
  c.viewContract = { requireTrace: true, pcOnly: true, workspaceField: 'space' }
  write('docs.yaml', c)
  assert.equal(bad('validate').code, 'FIXTURE_TRACE')
  const space = { type: 'integer', required: true }
  doc('entity', 'Parent', { fields: { id: space, space } })
  doc('entity', 'Record', {
    fields: {
      days: { type: 'integer', required: true, minimum: 1 },
      state: { type: 'string', required: true, stored: ['active', 'hidden'], readable: ['active'] },
      parent: { ...space, references: 'Parent#fields.id' },
      space,
    },
  })
  const display = (values, extra = {}) =>
    doc('view', 'Edit', {
      layout: 'detail', uses: [], actions: { save: { operation: save }, ...extra },
      fixtures: [
        { entity: 'Record', values },
        { entity: 'Parent', values: { id: 4, space: 2 } },
      ],
    })
  const row = { days: 3, state: 'active', space: 2, parent: 4 }
  for (const [change, code] of [
    [{ days: undefined }, 'FIXTURE_REQUIRED'],
    [{ days: '3' }, 'FIXTURE_EXAMPLE_TYPE'],
    [{ days: 0 }, 'FIXTURE_EXAMPLE_RANGE'],
    [{ state: 'hidden' }, 'FIXTURE_ENUM'],
    [{ space: 9 }, 'FIXTURE_SPACE'],
    [{ parent: 99 }, 'FIXTURE_REFERENCE'],
    [{ missing: true }, 'FIXTURE_FIELD'],
  ]) {
    display({ ...row, ...change })
    assert.equal(bad('validate').code, code)
  }
  display(row, { remove: { operation: save } })
  assert.equal(bad('validate').code, 'VIEW_TRACE')
  display(row)
  const id = ok('build').id
  assert.deepEqual(read('dist/candidates/' + id + '/manifest.json').config.widths, [1440, 1280, 1100, 1024])
  for (const widths of [[1440, 1024], [1440, 1280, 1100, 1024, 390]]) {
    write('docs.yaml', { ...c, widths })
    assert.equal(bad('validate').code, 'WIDTHS')
  }
  delete c.viewContract
  write('docs.yaml', c)
  view(other)
  assert.equal(bad('build').code, 'TRACE_ACTION')
  view(save)
  flow(other)
  assert.equal(bad('validate').code, 'TRACE_NODE')
  flow(save)
  api('Other')
  assert.equal(bad('validate').code, 'TRACE_POLICY')
  api('Policy')
  doc('requirement', 'Unused', goal)
  assert.equal(bad('validate').code, 'UNLINKED_REQUIREMENT')
  doc('requirement', 'Unused', { ...goal, status: 'draft' })
  cond.trace.action = 'Api#operations.save'
  write('docs.yaml', c)
  assert.equal(bad('approve-cases', '--preview').code, 'TRACE_PATH')
  cond.trace.action = 'Edit#actions.save'
  cond.check = 'unregistered'
  approve()
  assert.equal(bad('validate').code, 'CONDITION_CHECK')
})

test('입력·저장·조회 필드의 범위와 허용 코드, 변환 근거를 확인한다', (t) => {
  const { doc, ok, bad } = fixture(t, 'api')
  doc('entity', 'Item', {
    fields: {
      name: { type: 'string', required: true, maxLength: 5 },
      state: {
        type: 'string',
        required: true,
        stored: ['new', 'closed', 'hidden'],
        creatable: ['new'],
        readable: ['new', 'closed'],
      },
    },
  })
  const api = (length, initial, read, extra = {}) =>
    doc('api-docs', 'Items', {
      operations: {
        save: {
          path: '/items',
          method: 'POST',
          public: true,
          request: {
            type: 'object',
            properties: { name: { type: 'string', maxLength: length }, state: 'string' },
            required: ['name', 'state'],
          },
          requestExample: { name: 'test', state: initial },
          bindings: {
            name: { field: 'Item#fields.name', source: 'input', ...extra },
            state: { field: 'Item#fields.state', source: 'input' },
          },
          responses: { 201: { type: 'object', properties: { state: 'string' } } },
          examples: { 201: { state: read } },
        },
      },
    })
  api(10, 'new', 'closed')
  assert.equal(bad('validate').code, 'BINDING_RANGE')
  api(5, 'closed', 'closed')
  assert.equal(bad('validate').code, 'BINDING_ENUM')
  api(5, 'new', 'hidden')
  assert.equal(bad('validate').code, 'BINDING_ENUM')
  api(10, 'new', 'closed', { conversion: '저장 시 5자 이하 별칭으로 변환' })
  ok('validate')
})

test('검사에서 제외된 요구사항과 직접 검증이 없는 요구사항을 구분한다', (t) => {
  const f = fixture(t, 'basic')
  const { doc, ok, write } = f
  const { c } = setup(f)
  for (const id of ['Deferred', 'Shared'])
    doc('requirement', id, { sections: { 대상: id, 범위: '기록', '완료 조건': '확인' } })
  doc('policy', 'Policy', { rule: { days: 3 }, refs: ['Deferred', 'Shared'] })
  doc('flow', 'Flow', {
    start: 'open',
    nodes: { open: '시작', yes: '허용', no: '거절' },
    transitions: { open: ['yes', 'no'] },
    refs: ['Policy'],
  })
  const x = c.tasks[0].steps[0].conditions[0]
  Object.assign(x, {
    trace: { requirement: 'Deferred', policy: 'Policy' },
    applicability: 'excluded',
    exclusionReason: '다음 버전',
  })
  write('docs.yaml', c)
  ok('approve-cases', '--reason', '제외 검토')
  const { warnings, traceability } = ok('validate')
  assert.equal(warnings[0].code, 'REQUIREMENT_UNTESTED')
  assert.deepEqual(traceability.uncovered, ['Shared'])
  assert.equal(
    traceability.traces.find((x) => x.trace?.requirement === 'Deferred').status,
    'NOT_APPLICABLE',
  )
})
