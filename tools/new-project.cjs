const fs = require('node:fs'),
  p = require('node:path'),
  cp = require('node:child_process')
const { verifyBundle, verifyInstallation } = require('./package-files.cjs')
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
const tarball = verifyBundle(__dirname)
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
  './' + tarball,
]
const win = process.platform === 'win32'
cp.execFileSync(win ? 'cmd.exe' : 'npm', win ? ['/d', '/c', 'npm.cmd ' + args.join(' ')] : args, {
  cwd: __dirname,
  stdio: 'inherit',
})
const lib = p.join(tool, 'node_modules', 'project-template-framework')
verifyInstallation(lib, JSON.parse(fs.readFileSync(p.join(__dirname, 'files.json'), 'utf8')))
const cli = p.join(lib, 'cli.cjs')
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
