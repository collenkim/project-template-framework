const fs = require('node:fs'),
  p = require('node:path'),
  cp = require('node:child_process'),
  crypto = require('node:crypto'),
  yaml = require('yaml')
const sha = (v) =>
  crypto
    .createHash('sha256')
    .update(typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v))
    .digest('hex')
const now = () => new Date().toISOString(),
  uid = () => Date.now() + '-' + crypto.randomUUID().slice(0, 8)
function ok(value, code, location, expected, actual) {
  if (!value)
    throw Object.assign(
      new Error(
        code +
          ' · ' +
          location +
          ' · 예상 ' +
          JSON.stringify(expected) +
          ' / 실제 ' +
          JSON.stringify(actual),
      ),
      { code, location, expected, actual },
    )
}
function safe(file) {
  ok(
    typeof file === 'string' &&
      /^[\w가-힣.-]+(?:\/[\w가-힣.-]+)*$/.test(file) &&
      !file.split('/').some((x) => x === '.' || x === '..' || x.endsWith('.')),
    'PATH',
    file,
    '내부 상대 경로',
    file,
  )
  let at = '.'
  for (const part of file.split('/')) {
    at = p.join(at, part)
    if (fs.existsSync(at)) ok(!fs.lstatSync(at).isSymbolicLink(), 'LINK', file, '실제 경로', '링크')
  }
  return file
}
const read = (f) => fs.readFileSync(f, 'utf8').replace(/^\uFEFF/, '')
const json = (f) => JSON.parse(read(f)),
  exists = fs.existsSync
function write(f, v) {
  fs.mkdirSync(p.dirname(f), { recursive: true })
  fs.writeFileSync(
    f,
    typeof v === 'string' || Buffer.isBuffer(v) ? v : JSON.stringify(v, null, 2) + '\n',
  )
}
function files(dir, rel = '') {
  return fs
    .readdirSync(p.join(dir, rel))
    .sort()
    .flatMap((n) => {
      const k = rel ? rel + '/' + n : n,
        s = fs.lstatSync(p.join(dir, k))
      ok(!s.isSymbolicLink(), 'LINK', k, '일반 파일', '링크')
      return s.isDirectory() ? files(dir, k) : [k]
    })
}
const hashes = (dir) =>
  Object.fromEntries(files(dir).map((k) => [k, sha(fs.readFileSync(p.join(dir, k)))]))
function git(...args) {
  return cp
    .execFileSync('git', args, {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      maxBuffer: 32e6,
    })
    .trimEnd()
}
function parse(s, file) {
  try {
    if (file.endsWith('.md')) {
      let m = s.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/)
      ok(m, 'META', file, 'YAML 머리말', '없음')
      return { ...yaml.parse(m[1]), body: m[2] }
    }
    if (file.endsWith('.json')) JSON.parse(s)
    return yaml.parse(s)
  } catch (e) {
    ok(false, 'FORMAT', file, '유효한 문서', e.message)
  }
}
const esc = (v) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  )
function order(graph, code) {
  const done = new Set(),
    stack = []
  function visit(k) {
    ok(Object.hasOwn(graph, k), 'UNKNOWN', k, '등록된 대상', k)
    ok(!stack.includes(k), code, k, '순환 없음', [...stack, k].join(' → '))
    if (done.has(k)) return
    stack.push(k)
    graph[k].forEach(visit)
    stack.pop()
    done.add(k)
  }
  Object.keys(graph).forEach(visit)
  return [...done]
}
function tool() {
  const root = p.resolve(__dirname, '../..'),
    pkg = require('../../package.json')
  const paths = ['cli.cjs', ...files(root + '/src').map((f) => 'src/' + f)]
    .concat(
      ['schema.json', 'package.json', 'npm-shrinkwrap.json'],
      files(root + '/ui').map((f) => 'ui/' + f),
    )
    .sort()
  const parts = Object.fromEntries(paths.map((f) => [f, sha(fs.readFileSync(p.join(root, f)))]))
  const dep = p.dirname(require.resolve('yaml/package.json'))
  return {
    version: pkg.version,
    hash: sha(parts),
    schema: { version: require('../../schema.json').version, hash: parts['schema.json'] },
    parts,
    dependencies: sha(hashes(dep)),
  }
}
module.exports = {
  fs,
  p,
  cp,
  sha,
  now,
  uid,
  ok,
  safe,
  read,
  json,
  exists,
  write,
  files,
  hashes,
  git,
  parse,
  esc,
  order,
  tool,
}
