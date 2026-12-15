const { project } = require('./project.cjs')
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs')
function setup(t) {
  const ctx = project()
  t.after(() => fs.rmSync(ctx.top, { recursive: true, force: true }))
  ctx.commit()
  return ctx
}
test('게시 대기 작업의 원본을 다시 대조하고 변경 시 게시 안내를 차단한다', (t) => {
  const { start, ok, env, write, read, source } = setup(t)
  const a = start('--isolated', '--owner', 'writer')
  env.PROJECT_DOCS_ACTOR = 'writer'
  const f = a.path + '/' + source
  function edit(days) {
    write(f, { ...JSON.parse(read(f)), rule: { days } })
  }
  edit(10)
  ok('task', 'commit', '--task', a.task)
  const id = ok('build', '--task', a.task).id
  ok('verify', '--task', a.task, '--artifact', id, '--fresh')
  ok('task', 'finish', '--task', a.task, '--artifact', id)
  const snap = () => ok('dashboard').미완료[0]
  assert.equal(snap().stage, 'ready')
  edit(12)
  const row = snap()
  assert.equal(row.stage, 'blocked')
  assert.notEqual(row.proof.current, 'PASS')
  assert.doesNotMatch(row.command, /publish/)
  assert.equal(JSON.parse(read(source)).rule.days, 7)
  edit(10)
  assert.equal(snap().stage, 'ready')
})
test('작업 충돌과 선행 관계를 구분하고 요청문을 게시물에 노출하지 않는다', (t) => {
  const { start, ok, read, write } = setup(t)
  const id = ok('build').id
  ok('verify', '--artifact', id, '--fresh')
  ok('publish', '--artifact', id, '--target', 'local')
  assert.match(read('review/index.html'), /active\/index.html/)
  const a = start('--isolated')
  start('--isolated')
  const b = ok(
    'task',
    'start',
    '--isolated',
    '--doc',
    'G',
    '--field',
    'title',
    '--requires',
    a.task,
    '--request',
    '<img onerror="bad">',
  )
  const d = ok('dashboard')
  assert.equal(d.게시파일.status, 'PASS')
  assert.equal(d.미완료.filter((r) => r.stage === 'conflict').length, 2)
  assert.equal(d.미완료.find((r) => r.task === b.task).stage, 'waiting')
  const body = read('review/active/index.html')
  assert.match(body, /&lt;img/)
  assert.doesNotMatch(body, /<img onerror/)
  assert.doesNotMatch(read('dist/local/index.html'), /onerror|작업 현황/)
  write('dist/local/index.html', '손상')
  const invalid = ok('dashboard')
  assert.equal(invalid.게시파일.status, 'FAIL')
  assert.ok(invalid.미완료.every((r) => r.stage === 'blocked'))
  assert.equal(read('dist/local/index.html'), '손상')
})
