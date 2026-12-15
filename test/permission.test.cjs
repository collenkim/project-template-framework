const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const p = require('node:path')
const { project } = require('./project.cjs')

test('권한 제한 빌드가 서명한 후보를 일반 모드에서 대조하고 서명 변조를 차단한다', (t) => {
  const { top, cwd, commit, ok, bad, env, read, write } = project(false)
  t.after(() => fs.rmSync(top, { recursive: true, force: true }))
  commit()
  env.NODE_OPTIONS = [
    '--permission',
    '--allow-child-process',
    '--allow-fs-read=' + JSON.stringify(p.resolve(__dirname, '..')),
    '--allow-fs-read=' + JSON.stringify(cwd),
    '--allow-fs-write=' + JSON.stringify(cwd),
  ].join(' ')
  const id = ok('build').id
  const record = 'history/candidates/' + id + '.json'
  const key = '.git/project-docs/signing.pem'
  const first = read(key)
  if (process.platform !== 'win32') assert.equal(fs.statSync(p.join(cwd, key)).mode & 0o077, 0)
  assert.ok(JSON.parse(read(record)).proof.signature)
  assert.equal(ok('build').id, id)
  delete env.NODE_OPTIONS
  assert.equal(ok('build').id, id)
  assert.equal(read(key), first)
  const data = JSON.parse(read(record))
  write(record, { ...data, digest: '변조' })
  assert.equal(bad('build').code, 'SIGNATURE')
})
