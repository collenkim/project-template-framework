// 검토자가 독립 환경에서 사용하는 도구. 개인키를 프로젝트에 복사하지 않는다.
const { readFileSync, writeFileSync } = require('node:fs')
const { sign, createPrivateKey } = require('node:crypto')
const [input, keyFile, reason, output] = process.argv.slice(2)
if (!input || !keyFile || !reason?.trim() || !output)
  throw Error('사용법 · node sign-review.cjs 요청.json 개인키.pem "검토 사유" 승인.json')
const message = JSON.parse(readFileSync(input, 'utf8').replace(/^\uFEFF/, ''))
if (
  !['project-docs/expectation/v1', 'project-docs/publication/v1', 'project-docs/cases/v1'].includes(
    message.purpose,
  ) ||
  (!message.run && message.purpose !== 'project-docs/cases/v1') ||
  !message.digest
)
  throw Error('기대값·검증 기준 또는 게시 검토 요청이 필요합니다.')
const key = createPrivateKey(readFileSync(keyFile))
if (key.asymmetricKeyType !== 'ed25519') throw Error('Ed25519 개인키가 필요합니다.')
const signature = sign(null, Buffer.from(JSON.stringify({ message, reason })), key).toString(
  'base64',
)
writeFileSync(output, JSON.stringify({ reason, signature }, null, 2) + '\n', { flag: 'wx' })
