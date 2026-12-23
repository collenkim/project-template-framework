const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { parse } = require('../src/cli/arguments.cjs')
const { overlaps, coverage } = require('../src/verification/selection.cjs')
const root = path.resolve(__dirname, '..')
const read = (f) => fs.readFileSync(f, 'utf8')
const load = (f) => JSON.parse(read(f))
const cli = path.join(root, 'cli.cjs')
function fixture() {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'project-docs-test-'))
  const cwd = path.join(parent, 'team-docs')
  const file = (f) => path.join(cwd, f)
  function command(dir, cmd, args, exit = 0) {
    const result = spawnSync(cmd, args, {
      cwd: dir,
      windowsHide: true,
      encoding: 'utf8',
      env: { ...process.env, NODE_PATH: '' },
    })
    assert.equal(result.status, exit, [cmd, ...args, result.stdout, result.stderr].join(' '))
    return (result.stdout || result.stderr).trim()
  }
  const docs = (...args) => JSON.parse(command(cwd, process.execPath, [cli, ...args]))
  const reject = (...args) => JSON.parse(command(cwd, process.execPath, [cli, ...args], 1))
  const git = (...args) => command(cwd, 'git', args)
  const init = (...args) =>
    JSON.parse(command(parent, process.execPath, [cli, 'init', 'team-docs', ...args]))
  return { cwd, parent, file, command, docs, reject, git, init }
}

test('README 예시 그대로 생성부터 게시·실제 경로 확인까지', () => {
  const { file, docs, reject, init, git } = fixture()
  const text = read(path.join(root, 'README.md'))
  const source = text.split('```yaml\n')[1].split('```')[0]
  assert.deepEqual(init('--kinds', 'glossary,policy').kinds, ['glossary', 'policy'])
  assert.equal(git('branch', '--show-current'), 'master')
  assert.equal(git('remote'), '')
  assert.equal(docs('validate').count, 0)
  assert.equal(load(file('docs.lock')).template.source, 'bundled')
  assert.deepEqual(fs.readdirSync(file('src')).sort(), ['glossary', 'policy'])
  assert.equal(
    git('check-ignore', 'dist/local/index.html', 'history/log', 'node_modules/dummy', '.env').split(
      /\r?\n/,
    ).length,
    4,
  )
  fs.writeFileSync(file('src/glossary/team.yaml'), source)
  assert.equal(docs('validate').count, 1)
  assert.equal(reject('init', '.').code, 'EXISTS')
  assert.equal(read(file('src/glossary/team.yaml')), source)
  git(
    'add',
    'README.md',
    '.gitignore',
    '.gitattributes',
    '.github',
    'docs.yaml',
    'docs.lock',
    'src',
    'decisions',
    'extensions',
    'tests',
  )
  git(
    '-c',
    'user.name=Local Test',
    '-c',
    'user.email=local@example.invalid',
    'commit',
    '-m',
    '첫 문서',
  )
  const a = docs('build')
  assert.match(read(file(a.dir + '/site/TERM-TEAM.html')), /담당자/)
  const artifact = ['--artifact', a.id]
  const links = ['verify', ...artifact, '--scenario', 'links']
  assert.equal(reject(...links).code, 'BLOCKED')
  assert.equal(docs(...links, '--allow-full').grantsPublication, false)
  assert.equal(reject('publish', ...artifact, '--target', 'local').error.code, 'UNVERIFIED')
  assert.equal(docs('verify', ...artifact, '--fresh').status, 'PASS')
  assert.equal(docs('status', ...artifact).status, 'PASS')
  const pub = docs('publish', ...artifact, '--target', 'local', '--expected-publication', 'none')
  assert.equal(pub.status, 'PASS')
  assert.equal(docs('check-local').prior.run, pub.run)
  const verified = docs('status', ...artifact, '--trace')
  assert.equal(verified.publication.run, pub.run)
  assert.equal(verified.publication.matches, true)
  assert.equal(verified.sourceCommit, pub.publication.commit)
  const baseline = docs('baseline')
  fs.appendFileSync(file('src/glossary/team.yaml'), '  확인자: 확인하는 사람\n')
  assert.deepEqual(docs('impact', '--baseline', baseline.id).modified, ['TERM-TEAM'])
  assert.equal(reject('status', ...artifact).status, 'STALE')
  assert.equal(docs('check-local').status, 'PASS')
})
test('외부 양식을 지정하거나 초기화 뒤 제거해도 배포 입력은 유지된다', () => {
  const { parent, file, init, docs } = fixture()
  const custom = path.join(parent, 'custom')
  fs.cpSync(path.join(root, 'templates/default'), custom, { recursive: true })
  fs.writeFileSync(path.join(custom, 'kit/start.md'), '사용자 정의')
  init('--template', custom, '--kinds', 'policy')
  assert.equal(read(file('README.md')), '사용자 정의')
  assert.equal(load(file('docs.lock')).template.source, 'custom')
  fs.renameSync(path.join(custom, 'forms.json'), path.join(custom, 'forms.disabled'))
  assert.equal(docs('validate').status, 'PASS')
})
test('CLI 옵션과 실행 범위를 틀리면 입력 단계에서 중단한다', () => {
  assert.throws(() => parse(['verify', '--artfact', 'x']), { code: 'ARGUMENT' })
  assert.throws(() => parse(['upgrade', '--apply', '--rollback']), { code: 'ARGUMENT' })
  assert.throws(() => parse(['init']), { code: 'ARGUMENT' })
  assert.throws(() => parse(['publish', '--target', 'local']), { code: 'ARTIFACT' })
  assert.equal(parse(['help']).cmd, 'help')
})
test('출력 충돌을 직렬화하고 생략된 조건을 검출한다', () => {
  const item = (output) => ({ output, parallel: true })
  assert.equal(overlaps(item('site'), item('site/detail')), true)
  assert.equal(overlaps(item('site'), item('sites')), false)
  const condition = { task: 'T', step: 'S', cases: ['exact', 'after'], check: 'rule' }
  const rows = {
    rule: {
      status: 'PASS',
      assertions: [{ task: 'T', step: 'S', test: 'exact', condition: 'C', status: 'PASS' }],
    },
  }
  const result = coverage({ conditions: { C: condition }, checks: { rule: {} } }, rows)
  assert.equal(result.C.status, 'NOT_RUN')
  assert.deepEqual(result.C.missing, ['after'])
})

test('V1~V3 정책 소유와 API 계약 위반은 각 원본에서 거절한다', () => {
  const { file, init, docs, reject } = fixture()
  init('--kinds', 'policy,api-docs')
  const policy = {
    id: 'P',
    kind: 'policy',
    title: '조건',
    refs: [],
    status: 'approved',
    rule: { days: 7 },
  }
  const api = {
    id: 'A',
    kind: 'api-docs',
    title: '작업',
    refs: [],
    status: 'approved',
    operations: { read: { method: 'GET', path: '/items', request: {}, responses: { 200: {} } } },
  }
  const save = (a, b) => {
    for (const doc of [a, b])
      fs.writeFileSync(file('src/' + doc.kind + '/check.json'), JSON.stringify(doc))
  }
  save(policy, api)
  assert.equal(docs('validate').count, 2)
  for (const [code, key, change] of [
    ['RESPONSIBILITY', 'rule.button_position', (p) => (p.rule.button_position = 'right')],
    ['METHOD', 'operations.read.method', (_, a) => (a.operations.read.method = 'not a method')],
    ['OPERATIONS', 'operations', (_, a) => (a.operations = [])],
    [
      'RESPONSES',
      'operations.read.responses',
      (_, a) => (a.operations.read.responses = { 999: 'ok' }),
    ],
    ['API_PATH', 'operations.read.path', (_, a) => (a.operations.read.path = 'bad path')],
  ]) {
    const pair = structuredClone([policy, api])
    change(...pair)
    save(...pair)
    for (const cmd of ['validate', 'build']) {
      const err = reject(cmd)
      assert.equal(err.code, code)
      assert.ok(err.location.endsWith(key))
    }
    save(policy, api)
    assert.equal(docs('validate').count, 2)
  }
  api.operations.read.method = 'X-CUSTOM'
  save(policy, api)
  assert.equal(docs('verify', '--artifact', docs('build').id, '--fresh').status, 'PASS')
})
