// 전달받은 묶음만으로 새 환경을 검사한다. 기존 작업 폴더에는 쓰지 않는다.
const fs = require('node:fs'),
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
const cli = (...args) =>
  run(cwd, process.execPath, [
    path.join(__dirname, '.tools/node_modules/project-template-framework/cli.cjs'),
    ...args,
  ])
try {
  run(base, process.execPath, [path.join(__dirname, 'new-project.cjs'), cwd, 'glossary'])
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
  cli('validate')
  const a = cli('build')
  cli('verify', '--artifact', a.id, '--fresh')
  cli('publish', '--artifact', a.id, '--target', 'local', '--expected-publication', 'none')
  cli('check-local')
  result.status = 'PASS'
} catch (e) {
  result.status = 'FAIL'
  result.reason = e.message
  process.exitCode = 1
}
fs.writeFileSync(base + '/result.json', JSON.stringify(result, null, 2))
console.log(
  JSON.stringify({ status: result.status, report: base + '/result.json', reason: result.reason }),
)
