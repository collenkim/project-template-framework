const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process'),
  crypto = require('node:crypto')
const root = path.resolve(__dirname, '..')
const output = path.join(root, 'artifacts')
fs.mkdirSync(output, { recursive: true })
// 이전 설치 캐시나 다른 버전이 배포본에 섞이지 않도록 빈 경로에서 시작한다.
const target = path.join(output, 'bundle')
const bundle = fs.existsSync(target) ? fs.mkdtempSync(target + '-') : target
const { name, version } = require('../package.json')
const file = name + '-' + version + '.tgz'
const npm = (...args) =>
  cp.execFileSync(
    process.execPath,
    [process.env.npm_execpath, ...args, '--ignore-scripts', '--offline', '--no-fund', '--no-audit'],
    { cwd: root, stdio: 'inherit' },
  )
fs.mkdirSync(bundle, { recursive: true })
npm('pack', '--silent', '--pack-destination', bundle)
fs.mkdirSync(path.join(root, '.cache'), { recursive: true })
const installed = fs.mkdtempSync(path.join(root, '.cache', 'bundle-'))
npm('install', '--prefix', installed, path.join(bundle, file))
const lib = path.join(installed, 'node_modules', name)
const hash = (f) => crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const list = fs
  .readdirSync(lib, { recursive: true, withFileTypes: true })
  .filter((x) => x.isFile())
  .map((x) => path.join(x.parentPath, x.name))
  .sort()
const hashes = Object.fromEntries(
  list.map((f) => [path.relative(lib, f).replaceAll('\\', '/'), hash(f)]),
)
const copy = [
  'tools/OFFLINE.md',
  'tools/new-project.cjs',
  'tools/verify-install.cjs',
  'tools/LINUX.md',
  'docs/harness.md',
  'tools/sign-review.cjs',
  'docs/usage.md',
  'docs/authoring.md',
  'schema.json',
  'templates/default/kit/start.md',
  'docs/operations.md',
  'docs/parallel.md',
  'docs/development.md',
]
const names = [file, 'files.json']
for (const from of copy) {
  const key = from === 'tools/OFFLINE.md' ? 'README.md' : from.replace(/^tools\//, '')
  fs.cpSync(path.join(root, from), path.join(bundle, key))
  names.push(key)
}
fs.writeFileSync(path.join(bundle, 'files.json'), JSON.stringify(hashes, null, 2))
fs.writeFileSync(
  path.join(bundle, 'SHA256.json'),
  JSON.stringify(Object.fromEntries(names.map((k) => [k, hash(path.join(bundle, k))])), null, 2),
)
fs.writeFileSync(
  path.join(output, 'latest.json'),
  JSON.stringify({ version, folder: path.basename(bundle) }),
)
console.log('오프라인 묶음 · ' + bundle)
