const fs = require('node:fs'),
  p = require('node:path'),
  cp = require('node:child_process'),
  crypto = require('node:crypto')
const { values, positionals } = require('node:util').parseArgs({
  options: {
    harness: { type: 'boolean' },
    profile: { type: 'string' },
    'signed-cases': { type: 'boolean' },
  },
  allowPositionals: true,
})
const [destination, kinds] = positionals
if (!destination || positionals.length > 2 || (kinds && values.profile)) {
  console.error(
    '사용법 · node new-project.cjs 새폴더 [glossary,policy | --profile 유형] [--harness] [--signed-cases]',
  )
  process.exit(1)
}
const root = p.resolve(destination),
  tool = p.join(__dirname, '.tools')
const sums = JSON.parse(fs.readFileSync(p.join(__dirname, 'SHA256.json'), 'utf8'))
const packages = Object.keys(sums).filter((name) =>
  /^project-template-framework-\d+\.\d+\.\d+\.tgz$/.test(name),
)
if (packages.length !== 1) throw Error('공통 패키지 한 개가 필요합니다.')
for (const [name, hash] of Object.entries(sums)) {
  const actual = crypto
    .createHash('sha256')
    .update(fs.readFileSync(p.join(__dirname, name)))
    .digest('hex')
  if (actual !== hash) throw Error('배포 파일 지문 불일치 · ' + name)
}
const args = [
  'install',
  '--prefix',
  '.tools',
  '--ignore-scripts',
  '--offline',
  '--no-audit',
  '--no-fund',
  '--cache',
  '.tools/cache',
  './' + packages[0],
]
const win = process.platform === 'win32'
cp.execFileSync(win ? 'cmd.exe' : 'npm', win ? ['/d', '/c', 'npm.cmd ' + args.join(' ')] : args, {
  cwd: __dirname,
  stdio: 'inherit',
})
const cli = p.join(tool, 'node_modules', 'project-template-framework', 'cli.cjs')
cp.execFileSync(
  process.execPath,
  [
    cli,
    'init',
    root,
    ...(values.profile ? ['--profile', values.profile] : ['--kinds', kinds || 'glossary,policy']),
    ...(values['signed-cases'] ? ['--signed-cases'] : []),
    ...(values.harness ? ['--harness'] : []),
  ],
  { stdio: 'inherit' },
)
console.log(
  '명령 경로 · ' + p.join(tool, 'node_modules', '.bin', win ? 'project-docs.cmd' : 'project-docs'),
)
