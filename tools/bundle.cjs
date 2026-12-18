const fs = require('node:fs'),
  path = require('node:path'),
  cp = require('node:child_process')
const { hash, installedFiles, verifyBundle } = require('./package-files.cjs')
const root = path.resolve(__dirname, '..')
const output = path.join(root, 'artifacts')
fs.mkdirSync(output, { recursive: true })
// 이전 설치 캐시나 다른 버전이 배포본에 섞이지 않도록 빈 경로에서 시작한다.
const target = path.join(output, 'bundle')
const bundle = fs.existsSync(target) ? fs.mkdtempSync(target + '-') : target
const { name, version } = require('../package.json')
const file = name + '-' + version + '.tgz'
fs.mkdirSync(path.join(root, '.cache'), { recursive: true })
const installed = fs.mkdtempSync(path.join(root, '.cache', 'bundle-'))
const cache = path.join(installed, 'npm-cache')
const npm = (...args) =>
  cp.execFileSync(
    process.execPath,
    [
      process.env.npm_execpath,
      ...args,
      '--cache',
      cache,
      '--ignore-scripts',
      '--offline',
      '--no-fund',
      '--no-audit',
    ],
    { cwd: root, stdio: 'inherit' },
  )
fs.mkdirSync(bundle, { recursive: true })
npm('pack', '--loglevel=error', '--pack-destination', bundle)
npm('install', '--prefix', installed, path.join(bundle, file))
const lib = path.join(installed, 'node_modules', name)
const hashes = installedFiles(lib)
// 설치본의 실행 코드와 모든 내장 양식은 빌드 입력과 바이트 단위로 같아야 한다.
const inputs = [
  'cli.cjs',
  'schema.json',
  'package.json',
  'npm-shrinkwrap.json',
  'README.md',
  'tools/LINUX.md',
  'acceptance/README.md',
]
for (const dir of ['src', 'ui', 'templates/default', 'docs']) {
  for (const f of fs.readdirSync(path.join(root, dir), { recursive: true })) {
    if (fs.statSync(path.join(root, dir, f)).isFile())
      inputs.push(dir + '/' + f.replaceAll('\\', '/'))
  }
}
for (const key of inputs) {
  if (hashes[key] !== hash(path.join(root, key))) throw Error('원본과 설치본 불일치 · ' + key)
}
const copy = [
  'tools/OFFLINE.md',
  'tools/new-project.cjs',
  'tools/package-files.cjs',
  'acceptance/README.md',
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
verifyBundle(bundle)
// 설치한 패키지와 압축을 푼 폴더에서 안내서의 상대 경로가 모두 유효해야 한다.
for (const dir of [lib, bundle]) {
  for (const file of [
    'README.md',
    ...fs
      .readdirSync(path.join(dir, 'docs'))
      .filter((name) => name.endsWith('.md'))
      .map((name) => 'docs/' + name),
  ]) {
    const full = path.join(dir, file)
    for (const [, target] of fs.readFileSync(full, 'utf8').matchAll(/\]\(([^)#\s]+)/g)) {
      if (/^[a-z]+:/i.test(target)) continue
      const to = path.resolve(path.dirname(full), target)
      if (!to.startsWith(dir + path.sep) || !fs.existsSync(to))
        throw Error('안내서 경로 확인 · ' + file + ' → ' + target)
    }
  }
}
// 설치 검사에서 생긴 .tools는 배포물과 분리한다.
const trial = path.join(installed, 'trial')
fs.cpSync(bundle, trial, { recursive: true })
cp.execFileSync(process.execPath, ['verify-install.cjs'], {
  cwd: trial,
  stdio: 'inherit',
  windowsHide: true,
})

// 임시 Git 인덱스에 배포 목록만 담아 원본 저장소나 사용자의 스테이징을 건드리지 않는다.
const gitDir = path.join(installed, 'archive.git')
const env = Object.fromEntries(
  Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')),
)
const git = (...args) =>
  cp.execFileSync('git', args, { cwd: bundle, env, windowsHide: true, encoding: 'utf8' }).trim()
git('init', '--quiet', '--bare', gitDir)
const index = (...args) =>
  git('--git-dir=' + gitDir, '--work-tree=' + bundle, '-c', 'core.autocrlf=false', ...args)
index('add', '-f', '--', ...names, 'SHA256.json')
const tree = index('write-tree')
const zip = path.join(installed, 'bundle.zip')
index('archive', '--format=zip', '--prefix=bundle/', '--output=' + zip, tree)
const sha256 = hash(zip)
const base = name + '-' + version
let archive = base + '.zip'
if (
  fs.existsSync(path.join(output, archive)) ||
  fs.existsSync(path.join(output, archive + '.sha256'))
)
  archive = base + '-' + path.basename(bundle) + '.zip'
fs.copyFileSync(zip, path.join(output, archive), fs.constants.COPYFILE_EXCL)
fs.writeFileSync(path.join(output, archive + '.sha256'), sha256 + '  ' + archive + '\n', {
  flag: 'wx',
})
const latest = path.join(installed, 'latest.json')
fs.writeFileSync(
  latest,
  JSON.stringify({ version, folder: path.basename(bundle), archive, sha256 }, null, 2) + '\n',
)
fs.renameSync(latest, path.join(output, 'latest.json'))
console.log('ZIP · ' + path.join(output, archive) + '\nSHA-256 · ' + sha256)
console.log('오프라인 묶음 · ' + bundle)
