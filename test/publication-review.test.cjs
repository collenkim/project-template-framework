const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  p = require('node:path'),
  cp = require('node:child_process'),
  crypto = require('node:crypto')
const { project } = require('./project.cjs')
test('게시 승인은 작업·검증 후보·담당자 인계와 서명 사유에 묶이고 일반 게시에 섞이지 않는다', (t) => {
  const { top, cwd, env, start, commit, ok, bad, read, write, source } = project()
  t.after(() => fs.rmSync(top, { recursive: true, force: true }))
  commit()
  delete env.PROJECT_DOCS_REVIEW_PUBLIC_KEY
  const args = ['--isolated', '--require-approval', '--owner', 'writer']
  assert.equal(
    bad('task', 'start', '--doc', 'P', '--field', 'rule.days', '--request', '기간', ...args).code,
    'REVIEW_KEY',
  )
  const keys = crypto.generateKeyPairSync('ed25519')
  const pub = p.join(top, 'reviewer.pub'),
    priv = p.join(top, 'reviewer.pem')
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }))
  fs.writeFileSync(priv, keys.privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600 })
  env.PROJECT_DOCS_REVIEW_PUBLIC_KEY = pub
  const task = start(...args),
    flag = ['--task', task.task]
  env.PROJECT_DOCS_ACTOR = 'writer'
  delete env.PROJECT_DOCS_REVIEW_PUBLIC_KEY
  const f = task.path + '/' + source
  write(f, { ...JSON.parse(read(f)), rule: { days: 14 } })
  ok('task', 'commit', ...flag)
  const id = ok('build', ...flag).id
  ok('verify', ...flag, '--artifact', id, '--fresh')
  ok('task', 'finish', ...flag, '--artifact', id)
  const publish = ['publish', ...flag, '--target', 'local']
  assert.equal(bad(...publish).code, 'PUBLICATION_APPROVAL_REQUIRED')
  assert.match(ok('dashboard').미완료[0].command, /publication-review/)
  function sign(n) {
    const request = ok('task', 'publication-review', ...flag)
    assert.equal(request.artifact, id)
    assert.equal(request.fields[0].after, 14)
    const file = p.join(top, n + '.json'),
      out = file + '.signed'
    fs.writeFileSync(file, JSON.stringify(request))
    cp.execFileSync(process.execPath, [
      p.resolve(__dirname, '../tools/sign-review.cjs'),
      file,
      priv,
      '필드 대조 완료',
      out,
    ])
    return out
  }
  const old = sign('first')
  const changed = p.join(top, 'changed.json')
  fs.writeFileSync(
    changed,
    JSON.stringify({ ...JSON.parse(fs.readFileSync(old)), reason: '다른 사유' }),
  )
  assert.equal(bad(...publish, '--approval', changed).code, 'REVIEW_SIGNATURE')
  assert.equal(bad(...publish, '--approval', old, '--reason', '다른 사유').code, 'ARGUMENT')
  assert.equal(
    bad('publish', '--artifact', id, '--target', 'local', '--approval', old).code,
    'ARGUMENT',
  )
  ok('task', 'transfer', ...flag, '--to', 'editor', '--reason', '업무 인계')
  assert.equal(bad(...publish, '--approval', old).code, 'OWNER')
  env.PROJECT_DOCS_ACTOR = 'editor'
  assert.equal(bad(...publish, '--approval', old).code, 'REVIEW_SIGNATURE')
  assert.ok(!fs.existsSync(p.join(cwd, 'dist/local')))
  const current = sign('second')
  assert.equal(ok(...publish, '--approval', current).status, 'PASS')
  const [record] = ok('decisions', '--published')
  assert.equal(record.reason, '필드 대조 완료')
  assert.ok(record.change.approval.signature)
})

test('동일한 후보도 재검증하면 이전 실행의 승인을 재사용하지 못한다', (t) => {
  const { top, cwd, env, start, commit, ok, bad, read, write, source } = project()
  t.after(() => fs.rmSync(top, { recursive: true, force: true }))
  commit()
  const keys = crypto.generateKeyPairSync('ed25519')
  const pub = p.join(top, 'reviewer.pub')
  fs.writeFileSync(pub, keys.publicKey.export({ type: 'spki', format: 'pem' }))
  env.PROJECT_DOCS_REVIEW_PUBLIC_KEY = pub
  const task = start('--isolated', '--require-approval'),
    flag = ['--task', task.task]
  const f = task.path + '/' + source
  write(f, { ...JSON.parse(read(f)), rule: { days: 14 } })
  ok('task', 'commit', ...flag)
  const id = ok('build', ...flag).id
  ok('verify', ...flag, '--artifact', id, '--fresh')
  ok('task', 'finish', ...flag, '--artifact', id)
  const message = ok('task', 'publication-review', ...flag)
  const reason = '검토 완료',
    path = p.join(top, 'approval.json')
  const signature = crypto
    .sign(null, Buffer.from(JSON.stringify({ message, reason })), keys.privateKey)
    .toString('base64')
  fs.writeFileSync(path, JSON.stringify({ reason, signature }))
  const next = ok('verify', ...flag, '--artifact', id, '--fresh')
  assert.notEqual(next.run, message.run)
  assert.equal(bad('task', 'publication-review', ...flag).code, 'STALE')
  assert.equal(bad('publish', ...flag, '--target', 'local', '--approval', path).error.code, 'STALE')
  assert.ok(!fs.existsSync(p.join(cwd, 'dist/local')))
})
