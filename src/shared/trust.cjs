const crypto = require('node:crypto')
const { fs, p, ok, exists, git, sha, uid, json, read } = require('./base.cjs')

// Node 권한 모드는 허용한 경로에서도 fsync를 거부한다.
// 동기 쓰기 플래그를 지원하는 OS에서는 열 때 요청하고, 닫은 뒤 실제 바이트도 확인한다.
function writeNew(file, content, mode = 0o666) {
  if (!process.permission) {
    fs.writeFileSync(file, content, { flag: 'wx', mode, flush: true })
    return
  }
  const { O_WRONLY, O_CREAT, O_EXCL, O_SYNC } = fs.constants
  const flag = O_SYNC ? O_WRONLY | O_CREAT | O_EXCL | O_SYNC : 'wx'
  fs.writeFileSync(file, content, { flag, mode })
  ok(fs.readFileSync(file).equals(Buffer.from(content)), 'WRITE', file, '기록 일치', '불일치')
}

// 기록 파일과 다른 경계에 있는 키로 용도와 대상까지 묶는다.
function atomic(file, data) {
  fs.mkdirSync(p.dirname(file), { recursive: true })
  const tmp = file + '.' + uid() + '.tmp'
  writeNew(tmp, JSON.stringify(data, null, 2) + '\n')
  fs.renameSync(tmp, file)
}
function keyPath() {
  const external = process.env.PROJECT_DOCS_SIGNING_KEY
  if (external) {
    ok(p.isAbsolute(external) && fs.existsSync(external), 'KEY', external, '외부 개인키', '없음')
    return external
  }
  return git('rev-parse', '--git-path', 'project-docs/signing.pem')
}
let cached
function keys(create) {
  if (cached?.cwd === process.cwd()) return cached
  const file = keyPath()
  if (create && !exists(file) && !process.env.PROJECT_DOCS_PUBLIC_KEY) {
    fs.mkdirSync(p.dirname(file), { recursive: true })
    const pair = crypto.generateKeyPairSync('ed25519')
    try {
      writeNew(file, pair.privateKey.export({ format: 'pem', type: 'pkcs8' }), 0o600)
    } catch (e) {
      if (e.code !== 'EEXIST') throw e
    }
  }
  const publicKey = crypto.createPublicKey(read(process.env.PROJECT_DOCS_PUBLIC_KEY || file))
  const fingerprint = sha(publicKey.export({ format: 'der', type: 'spki' }))
  return (cached = { file, publicKey, fingerprint, cwd: process.cwd() })
}
function payload(purpose, data) {
  return Buffer.from(JSON.stringify(['project-docs/v1', purpose, data]))
}
function signed(purpose, data) {
  const { file, publicKey, fingerprint } = keys(true)
  const body = payload(purpose, data)
  const signature = crypto.sign(null, body, read(file))
  ok(
    crypto.verify(null, body, publicKey, signature),
    'KEY_PAIR',
    purpose,
    '일치하는 승인 키',
    '불일치',
  )
  return { ...data, proof: { fingerprint, signature: signature.toString('base64') } }
}
function check(purpose, record) {
  const { proof, ...data } = record
  const { publicKey, fingerprint } = keys(false)
  ok(
    proof?.fingerprint === fingerprint &&
      typeof proof.signature === 'string' &&
      crypto.verify(
        null,
        payload(purpose, data),
        publicKey,
        Buffer.from(proof.signature, 'base64'),
      ),
    'SIGNATURE',
    purpose,
    '유효한 전자 서명',
    '서명 불일치',
  )
  return data
}
function save(file, purpose, data) {
  atomic(file, signed(purpose, data))
}
function load(file, purpose) {
  return check(purpose, json(file))
}
module.exports = { atomic, signed, check, save, load }
