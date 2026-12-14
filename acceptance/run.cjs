// 기존 예제에는 git archive만 실행한다. 시연 커밋과 모든 오류 주입은 새 경로에서 수행한다.
const fs = require('node:fs'),
  p = require('node:path'),
  cp = require('node:child_process'),
  os = require('node:os')
const { version, name } = require('../package.json')
const args = require('node:util').parseArgs({
  options: Object.fromEntries(
    ['orders', 'observations', 'bundle', 'output'].map((k) => [k, { type: 'string' }]),
  ),
}).values
const input = p.resolve(
  args.bundle || p.join('artifacts', JSON.parse(fs.readFileSync('artifacts/latest.json')).folder),
)
const tarball = name + '-' + version + '.tgz'
const dest = p.resolve(args.output || os.tmpdir())
fs.mkdirSync(dest, { recursive: true })
const root = fs.mkdtempSync(p.join(dest, 'docs-accept-'))
const local = p.join(root, 'results'),
  lab = p.join(local, 'lab')
fs.mkdirSync(lab, { recursive: true })
console.log('인수 작업 폴더', root)
const env = {
  ...process.env,
  NODE_PATH: '',
  GIT_AUTHOR_NAME: 'Local test',
  GIT_COMMITTER_NAME: 'Local test',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
}
const run = (cwd, exe, args) =>
  cp.execFileSync(exe, args, { cwd, env, stdio: 'inherit', windowsHide: true })
function prepare(key) {
  const source = p.resolve(args[key] || '../' + key + '-docs')
  const target = p.join(root, key + '-docs')
  fs.mkdirSync(target)
  if (fs.statSync(source).isDirectory()) {
    // 중첩 프로젝트에서 잘못된 상위 저장소를 읽지 않는다.
    const prefix = cp
      .execFileSync('git', ['rev-parse', '--show-prefix'], { cwd: source, encoding: 'utf8' })
      .trim()
    if (prefix || !fs.existsSync(p.join(source, 'docs.yaml')))
      throw Error('예제 루트를 지정하세요 · ' + source)
    const archive = p.join(lab, key + '.tar')
    run(source, 'git', ['archive', '--format=tar', '--output=' + archive, 'master'])
    run(target, 'tar', ['-xf', archive])
  } else run(target, 'tar', ['-xf', source])
  if (fs.existsSync(p.join(target, '.git')) || !fs.existsSync(p.join(target, 'docs.lock')))
    throw Error('git archive로 만든 예제 원본이 필요합니다.')
  run(target, 'git', ['init', '-q', '-b', 'master'])
  run(target, 'git', ['add', '.'])
  run(target, 'git', ['commit', '-qm', '입력 원본'])
}
const stages = [
  'demo',
  'contracts',
  'operations',
  'race',
  'version',
  'handoff',
  'supplement',
  'isolated',
  'detail',
  'resilience',
  'coverage',
]
const summary = {
  version,
  status: 'NOT_RUN',
  stages: Object.fromEntries(stages.map((k) => [k, 'NOT_RUN'])),
}
function report() {
  summary.results = {}
  for (let i = 1; i <= 16; i++) {
    const id = 'R' + String(i).padStart(2, '0'),
      file = p.join(local, 'evidence', id, 'cases.json')
    const cases = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file)) : []
    summary.results[id] = {
      cases: cases.length,
      status: cases.some((x) => x.status === 'FAIL')
        ? 'FAIL'
        : !cases.length
          ? 'NOT_RUN'
          : summary.status === 'PASS'
            ? 'PASS'
            : '부분 기록',
    }
  }
  fs.writeFileSync(p.join(local, 'summary.json'), JSON.stringify(summary, null, 2))
}
try {
  const sha = require('node:crypto')
    .createHash('sha256')
    .update(fs.readFileSync(p.join(input, tarball)))
    .digest('hex')
  if (JSON.parse(fs.readFileSync(p.join(input, 'SHA256.json')))[tarball] !== sha)
    throw Error('패키지 해시 불일치')
  summary.package = sha
  const bundle = p.join(local, 'bundle')
  fs.mkdirSync(bundle)
  fs.copyFileSync(p.join(input, tarball), p.join(bundle, tarball))
  const install = [
    'install',
    '--prefix',
    'release',
    '--offline',
    '--no-audit',
    '--ignore-scripts',
    '--no-fund',
    '--cache',
    'cache',
    '../bundle/' + tarball,
  ]
  if (process.platform === 'win32') run(lab, 'cmd.exe', ['/d', '/c', 'npm.cmd', ...install])
  else run(lab, 'npm', install)
  for (const key of ['orders', 'observations']) prepare(key)
  for (const key of stages) {
    summary.stages[key] = 'FAIL'
    run(root, process.execPath, [p.join(__dirname, key + '.cjs'), root])
    summary.stages[key] = 'PASS'
    report()
  }
  summary.status = 'PASS'
  report()
  if (Object.values(summary.results).some((x) => x.status !== 'PASS'))
    throw Error('인수 사례 미실행')
  console.log('R01~R16 PASS', local)
} catch (e) {
  summary.status = 'FAIL'
  console.error(e.message)
  process.exitCode = 1
} finally {
  report()
}
