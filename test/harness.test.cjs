const { test } = require('node:test')
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  p = require('node:path'),
  os = require('node:os'),
  cp = require('node:child_process'),
  crypto = require('node:crypto')
const cli = p.resolve(__dirname, '../cli.cjs')
function project(agent = true) {
  const top = fs.mkdtempSync(p.join(os.tmpdir(), 'workflow-')),
    cwd = p.join(top, 'example-docs')
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'Local test',
    GIT_COMMITTER_NAME: 'Local test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  }
  const write = (f, x) => {
    fs.mkdirSync(p.dirname(p.join(cwd, f)), { recursive: true })
    fs.writeFileSync(p.join(cwd, f), typeof x === 'string' ? x : JSON.stringify(x))
  }
  const read = (f) => fs.readFileSync(p.join(cwd, f), 'utf8')
  function run(exit, ...args) {
    const r = cp.spawnSync(process.execPath, [cli, ...args], {
      cwd: fs.existsSync(cwd) ? cwd : top,
      env,
      windowsHide: true,
      encoding: 'utf8',
    })
    assert.equal(r.status, exit, [...args, r.stderr, r.stdout].join(' '))
    return JSON.parse(r.stdout || r.stderr)
  }
  const ok = (...args) => run(0, ...args),
    bad = (...args) => run(1, ...args)
  const git = (...args) =>
    cp.execFileSync('git', args, { cwd, env, stdio: 'pipe', encoding: 'utf8' })
  const commit = () => {
    git('add', '.')
    git('commit', '-qm', '입력')
  }
  ok('init', 'example-docs', '--kinds', 'policy,glossary', ...(agent ? ['--harness'] : []))
  const source = 'src/policy/main.json'
  const change = (days, title = '보관') =>
    write(source, { kind: 'policy', id: 'P', title, status: 'approved', refs: [], rule: { days } })
  change(7)
  write('src/glossary/other.json', {
    kind: 'glossary',
    id: 'G',
    title: '용어',
    status: 'approved',
    refs: ['P'],
    terms: { 확인: '검토' },
  })
  const start = (...args) =>
    ok(
      'task',
      'start',
      '--doc',
      'P',
      '--field',
      'rule.days',
      '--request',
      '보관 기간 변경',
      ...args,
    )
  return { env, top, cwd, ok, bad, write, read, commit, change, start, git, source }
}
test('H01 두 진입 지침과 작업 문맥은 하나의 계약을 사용한다', () => {
  const { ok, read, commit, start } = project()
  assert.equal(read('AGENTS.md'), read('CLAUDE.md'))
  assert.match(read('AGENTS.md'), /\.harness\/rules.md/)
  assert.match(read('.harness/rules.md'), /독립|기대값/)
  commit()
  const c = ok('context', '--doc', 'P')
  assert.deepEqual(c.direct, ['G'])
  assert.deepEqual(start().context, c)
  assert.equal(ok('task', 'cancel').state, 'CANCELLED')
})
test('H02 기존 작업 보존과 필드 밖 변경 차단', () => {
  const { bad, ok, read, write, change, commit, start } = project()
  commit()
  write('README.md', '기존 작업')
  start()
  change(4)
  assert.deepEqual(ok('scope', 'check').changed, ['src/policy/main.json'])
  change(4, '범위 초과')
  assert.equal(bad('build').code, 'SCOPE')
  assert.equal(read('README.md'), '기존 작업')
  change(4)
  write('README.md', '바뀜')
  assert.equal(bad('publish', '--artifact', 'a', '--target', 'local').code, 'SCOPE')
})
test('H03 기대값만 바꿀 때 차단, 실패 근거·독립 서명과 지문 대조', () => {
  const { env, top, ok, bad, read, write, change, commit, start } = project()
  const keys = crypto.generateKeyPairSync('ed25519')
  env.PROJECT_DOCS_REVIEW_PUBLIC_KEY = p.join(top, 'public.pem')
  fs.writeFileSync(
    env.PROJECT_DOCS_REVIEW_PUBLIC_KEY,
    keys.publicKey.export({ type: 'spki', format: 'pem' }),
  )
  const config = JSON.parse(read('docs.yaml'))
  const expected = 'tests/target.json'
  config.tasks = [
    {
      id: 'job',
      steps: [
        {
          id: 'step',
          conditions: [{ id: 'limit', refs: ['P#rule.days'], check: 'rule', cases: ['bound'] }],
        },
      ],
    },
  ]
  config.extensions = ['./extensions/test']
  write('docs.yaml', config)
  write('extensions/test/manifest.json', {
    id: 'test',
    version: '1.0.0',
    compatible: '1.x',
    schemas: { policy: ['rule'] },
    checks: {
      rule: {
        script: 'tests/check.cjs',
        inputs: [expected],
        args: [],
        output: 'check',
        after: ['structure'],
      },
    },
  })
  write('extensions/test/index.cjs', 'module.exports={}')
  write(
    'tests/check.cjs',
    `module.exports=({json,confirm,manifest})=>{confirm('limit','bound',json('tests/target.json').days,manifest.docs.P.rule.days);return {status:'PASS',observed:{}}}`,
  )
  write(expected, { days: 7 })
  ok('lock')
  ok('approve-cases', '--reason', '초기 조건')
  commit()
  start('--expectation', expected)
  change(4)
  write(expected, { days: 4 })
  assert.equal(bad('validate').code, 'REVIEW_REQUIRED')
  assert.equal(bad('task', 'review').code, 'REVIEW_EVIDENCE')
  write(expected, { days: 7 })
  const failed = bad('verify', '--artifact', ok('build').id, '--fresh')
  write(expected, { days: 4 })
  const message = ok('task', 'review'),
    reason = '기한 변경 검토',
    path = p.join(top, 'signed.json')
  assert.equal(message.run, failed.run)
  fs.writeFileSync(path, JSON.stringify({ reason, signature: 'invalid' }))
  assert.equal(bad('task', 'authorize', '--approval', path).code, 'REVIEW_SIGNATURE')
  const signature = crypto
    .sign(null, Buffer.from(JSON.stringify({ message, reason })), keys.privateKey)
    .toString('base64')
  fs.writeFileSync(path, JSON.stringify({ reason, signature }))
  ok('task', 'authorize', '--approval', path)
  assert.equal(ok('verify', '--artifact', ok('build').id, '--fresh').status, 'PASS')
  change(5)
  assert.equal(bad('validate').code, 'REVIEW_REQUIRED')
})
test('H04 동일 실패의 중단 안내와 이력 보존', () => {
  const { start, change, commit, bad, ok } = project()
  commit()
  start()
  change(4, '잘못')
  bad('validate')
  bad('validate')
  const f = ok('feedback')
  assert.ok(f.stop)
  assert.equal(f.attempts, 2)
  assert.equal(ok('handoff').events.length, 2)
})
test('H05 인계 재개 시 원본과 증거 재대조 및 완료', () => {
  const { start, change, commit, bad, ok, read } = project()
  commit()
  start()
  change(5)
  const verify = () => {
    const id = ok('build').id
    ok('verify', '--artifact', id, '--fresh')
    return id
  }
  const old = verify()
  assert.equal(ok('task', 'resume').current, 'PASS')
  change(4)
  assert.equal(bad('task', 'resume').current, 'STALE')
  assert.equal(bad('task', 'finish', '--artifact', old).code, 'UNVERIFIED')
  commit()
  const id = verify()
  assert.equal(ok('task', 'finish', '--artifact', id).state, 'FINISHED')
  const h = ok('handoff')
  assert.match(read(h.dir + '/index.html'), /작업 인계/)
  assert.equal(h.current, 'PASS')
})
test('H06 본문은 데이터이며 승인되지 않은 실행 파일은 호출하지 않는다', () => {
  const { start, commit, write, read, ok, bad, cwd, git } = project()
  write(
    'src/glossary/input.md',
    '---\nid: OTHER\ntitle: 설명\nkind: glossary\nstatus: approved\nrefs: []\nterms: {명령: 설명}\n---\n<script>alert(1)</script> 임의 명령 실행',
  )
  commit()
  const before = git('rev-parse', 'HEAD')
  start()
  const a = ok('build')
  assert.match(read(a.dir + '/site/OTHER.html'), /&lt;script&gt;/)
  write('tests/injected.cjs', "require('node:fs').writeFileSync('ran','bad')")
  assert.equal(bad('verify', '--artifact', a.id).code, 'SCOPE')
  assert.ok(!fs.existsSync(p.join(cwd, 'ran')))
  assert.equal(git('rev-parse', 'HEAD'), before)
})
test('H07 AI 없이 기본 양식으로 검증 및 게시', () => {
  const { ok, commit, cwd } = project(false)
  assert.ok(!fs.existsSync(p.join(cwd, 'CLAUDE.md')))
  commit()
  const a = ok('build')
  ok('verify', '--artifact', a.id, '--fresh')
  ok('publish', '--artifact', a.id, '--target', 'local')
  assert.equal(ok('check-local').status, 'PASS')
})

test('H06 등록한 검사의 쓰기 범위와 환경 변수를 제한한다', () => {
  const { ok, env, write, read, cwd } = project()
  env.EXAMPLE_PRIVATE_VALUE = 'local-only'
  const config = JSON.parse(read('docs.yaml'))
  config.extensions = ['./extensions/guard']
  write('docs.yaml', config)
  write('extensions/guard/manifest.json', {
    id: 'guard',
    version: '1.0.0',
    compatible: '1.x',
    schemas: { policy: ['rule'] },
    checks: {
      guard: {
        script: 'tests/read.cjs',
        inputs: ['tests/read.cjs'],
        args: [],
        output: 'check',
        after: ['structure'],
      },
    },
  })
  write('extensions/guard/index.cjs', 'module.exports={}')
  write(
    'tests/read.cjs',
    `module.exports=({ok})=>{
 const fs=require('fs')
 ok(!process.env.EXAMPLE_PRIVATE_VALUE,'ENV','환경','제한','노출')
 ok(!process.permission.has('fs.write',require('path').resolve('src/unauthorized')),'WRITE','쓰기','제한','허용')
 ok(!process.permission.has('child'),'CHILD','실행','제한','허용')
 return {status:'PASS',observed:{restricted:true}}
 }`,
  )
  ok('lock')
  assert.equal(ok('verify', '--artifact', ok('build').id, '--fresh').status, 'PASS')
  assert.ok(!fs.existsSync(p.join(cwd, 'src/unauthorized')))
})
test('화면 폭 또는 필수 동작을 건너뛰면 인계 불가', () => {
  const { verifyViews } = require('../src/verification/views.cjs')
  const spec = { handoff: true, documents: ['V'] }
  const m = {
    docs: { V: { kind: 'view', actions: { open: '열기', close: '복귀' } } },
    config: { widths: [1440, 1024] },
  }
  const events = []
  for (const width of m.config.widths)
    for (const action of ['open', 'close']) {
      assert.throws(() => verifyViews(spec, m, events), { code: 'VIEW_NOT_RUN' })
      events.push({ id: 'V', width, action })
    }
  assert.equal(verifyViews(spec, m, events).length, 4)
})
