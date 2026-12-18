// 전달받은 묶음만으로 새 환경을 검사한다. 기존 작업 폴더에는 쓰지 않는다.
const fs = require('node:fs'),
  assert = require('node:assert/strict'),
  os = require('node:os'),
  path = require('node:path'),
  cp = require('node:child_process')
const base = fs.mkdtempSync(path.join(os.tmpdir(), 'project-docs-'))
const cwd = path.join(base, 'sample-docs'),
  result = { platform: process.platform, arch: process.arch, node: process.version, steps: [] }
function run(dir, exe, args) {
  const r = cp.spawnSync(exe, args, {
    cwd: dir,
    encoding: 'utf8',
    windowsHide: true,
    env: { ...process.env, NODE_PATH: '' },
  })
  let actual = r.stdout?.trim() || r.stderr?.trim() || r.error?.message
  try {
    actual = JSON.parse(actual)
  } catch {}
  result.steps.push({ cmd: [exe, ...args], exit: r.status, actual })
  if (r.status !== 0) throw Error('실행 실패 · ' + JSON.stringify(actual))
  return actual
}
const lib = path.join(__dirname, '.tools/node_modules/project-template-framework')
const cli = (...args) => run(cwd, process.execPath, [path.join(lib, 'cli.cjs'), ...args])
const json = (file) => JSON.parse(fs.readFileSync(file, 'utf8'))
function profiles() {
  const schema = json(path.join(lib, 'schema.json'))
  const forms = json(path.join(lib, 'templates/default/forms.json'))
  assert.deepEqual(Object.keys(forms).sort(), Object.keys(schema.kinds).sort())
  result.profiles = {}
  for (const [profile, ids] of Object.entries(schema.profiles)) {
    const dir = path.join(base, profile + '-docs')
    const expected = ids.includes('*') ? Object.keys(forms) : ids
    const init = cli('init', dir, '--profile', profile, '--harness')
    assert.deepEqual(init.kinds, expected)
    assert.equal(json(path.join(dir, 'docs.lock')).profile, profile)
    assert.equal(
      fs.readFileSync(path.join(dir, 'AGENTS.md'), 'utf8'),
      fs.readFileSync(path.join(dir, 'CLAUDE.md'), 'utf8'),
    )
    for (const kind of expected) {
      const form = json(path.join(dir, 'src', kind, 'blank.form'))
      assert.equal(form.kind, kind)
      assert.equal(form.status, 'draft')
      for (const field of ['owner', 'domain', 'purpose', ...schema.kinds[kind]])
        assert.ok(Object.hasOwn(form, field), kind + '.' + field)
    }
    result.profiles[profile] = expected.length
  }
}
try {
  run(base, process.execPath, [path.join(__dirname, 'new-project.cjs'), cwd, 'glossary'])
  result.version = json(path.join(lib, 'package.json')).version
  profiles()
  run(cwd, 'git', ['--version'])
  fs.writeFileSync(
    cwd + '/src/glossary/sample.json',
    JSON.stringify({
      id: 'G-LOCAL',
      kind: 'glossary',
      title: '로컬 검사',
      terms: { 예시: '독립 설치 확인' },
      status: 'approved',
      refs: [],
    }),
  )
  run(cwd, 'git', ['add', '.'])
  run(cwd, 'git', [
    '-c',
    'user.name=Local test',
    '-c',
    'user.email=test@example.invalid',
    'commit',
    '-m',
    '독립 확인',
  ])
  assert.equal(cli('validate').count, 1)
  const a = cli('build')
  const v = cli('verify', '--artifact', a.id, '--fresh')
  assert.equal(v.status, 'PASS')
  assert.equal(cli('status', '--artifact', a.id).run, v.run)
  const overview = cli('dashboard').검증현황
  assert.equal(overview.status, 'PASS')
  assert.equal(overview.run, v.run)
  assert.equal(overview.partial, false)
  assert.ok(fs.existsSync(path.join(cwd, overview.path)))
  cli('publish', '--artifact', a.id, '--target', 'local', '--expected-publication', 'none')
  assert.equal(cli('check-local').status, 'PASS')
  assert.equal(json(path.join(cwd, 'dist/local/G-LOCAL.json')).terms.예시, '독립 설치 확인')
  result.status = 'PASS'
} catch (e) {
  result.status = 'FAIL'
  result.reason = e.message
  process.exitCode = 1
}
fs.writeFileSync(base + '/result.json', JSON.stringify(result, null, 2))
console.log(
  JSON.stringify({
    status: result.status,
    version: result.version,
    profiles: result.profiles,
    report: base + '/result.json',
    reason: result.reason,
  }),
)
