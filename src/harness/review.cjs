const crypto = require('node:crypto')
const { p, exists, ok, read } = require('../shared/base.cjs')

function reviewerKey(location) {
  const path = process.env.PROJECT_DOCS_REVIEW_PUBLIC_KEY
  ok(
    path && p.isAbsolute(path) && exists(path),
    'REVIEW_KEY',
    location,
    '검토자 공개키 절대 경로',
    '누락',
  )
  const pem = read(path).trim()
  ok(
    pem.startsWith('-----BEGIN PUBLIC KEY-----'),
    'REVIEW_KEY',
    location,
    'Ed25519 공개키',
    '형식 오류',
  )
  let key
  try {
    key = crypto.createPublicKey(pem)
  } catch {
    ok(false, 'REVIEW_KEY', location, 'Ed25519 공개키', '형식 오류')
  }
  ok(key.asymmetricKeyType === 'ed25519', 'REVIEW_KEY', location, 'Ed25519', key.asymmetricKeyType)
  return key.export({ type: 'spki', format: 'pem' })
}
function verifyReview(publicKey, message, file) {
  return verifySignature(publicKey, message, JSON.parse(read(file)))
}
function verifySignature(publicKey, message, { signature, reason }) {
  ok(
    publicKey &&
      typeof reason === 'string' &&
      reason.trim() &&
      typeof signature === 'string' &&
      crypto.verify(
        null,
        Buffer.from(JSON.stringify({ message, reason })),
        publicKey,
        Buffer.from(signature, 'base64'),
      ),
    'REVIEW_SIGNATURE',
    message.task,
    '별도 검토자 서명',
    '불일치',
  )
  return { reason, signature }
}
module.exports = { reviewerKey, verifyReview, verifySignature }
