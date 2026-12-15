const { project } = require('./project.cjs'),
  { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  p = require('node:path')
function fixture(t) {
  const ctx = project(),
    { ok, bad, write, read, commit, cwd, git } = ctx
  t.after(() => fs.rmSync(ctx.top, { recursive: true, force: true }))
  commit()
  function begin(field, ...args) {
    return ok(
      'task',
      'start',
      '--isolated',
      '--doc',
      'P',
      '--field',
      field,
      '--request',
      '업무값 수정',
      ...args,
    )
  }
  function edit(a, value) {
    const file = a.path + '/' + ctx.source
    const data = JSON.parse(read(file))
    if (a.field === 'title') data.title = value
    else data.rule.days = value
    write(file, data)
  }
  function done(a, value) {
    edit(a, value)
    ok('task', 'commit', '--task', a.task)
    const id = ok('build', '--task', a.task).id
    ok('verify', '--task', a.task, '--artifact', id, '--fresh')
    return ok('task', 'finish', '--task', a.task, '--artifact', id)
  }
  const publish = (a) => ok('publish', '--task', a.task, '--target', 'local')
  return { ...ctx, begin, edit, done, publish }
}
test('P01~P06 독립 작업 · 선택 게시 · 기준 변경 · 필드 통합 · 실제 경로 · 사용자 변경 보존', (t) => {
  const { ok, bad, begin, done, edit, publish, write, read, source, git, cwd } = fixture(t)
  write('README.md', '미완료 편집')
  const a = begin('rule.days'),
    b = begin('title')
  assert.notEqual(a.path, b.path)
  assert.equal(ok('task', 'list').length, 2)
  assert.equal(done(a, 9).state, 'READY_TO_PUBLISH')
  assert.equal(done(b, '새 제목').state, 'READY_TO_PUBLISH')
  const first = publish(a)
  assert.equal(first.status, 'PASS')
  assert.equal(JSON.parse(git('show', first.publication.commit + ':' + source)).title, '보관')
  assert.equal(fs.existsSync(p.join(cwd, a.path)), false)
  assert.equal(ok('task', 'status', '--task', b.task).recheck, true)
  assert.equal(bad('publish', '--task', b.task, '--target', 'local').code, 'RACE')
  const ready = ok('task', 'prepare', '--task', b.task)
  assert.notEqual(ready.prepared.path, b.path)
  const second = publish(b)
  const data = JSON.parse(git('show', second.publication.commit + ':' + source))
  assert.equal(data.title, '새 제목')
  const decision = ok('decisions', '--published').find((d) => d.task === b.task)
  assert.equal(decision.change.field, 'title')
  assert.equal(decision.change.before, '보관')
  assert.equal(decision.change.after, '새 제목')
  assert.equal(data.rule.days, 9)
  assert.equal(ok('check-local').handoff.release, second.run)
  assert.equal(read('README.md'), '미완료 편집')
  assert.equal(JSON.parse(read(source)).rule.days, 7)
  assert.equal(ok('task', 'status', '--task', a.task).state, 'PUBLISHED')
  assert.equal(bad('publish', '--task', a.task, '--target', 'local').code, 'CLOSED')
})
test('P07~P12 충돌 · 선행 작업 · 범위 · 취소 · 미완료 게시 차단 · 위변조', (t) => {
  const { ok, bad, begin, edit, read, write, source } = fixture(t)
  const a = begin('title'),
    b = begin('title', '--requires', a.task)
  const c = ok('conflicts').find((x) => x.task === b.task)
  assert.deepEqual(c.overlaps, [a.task])
  assert.deepEqual(c.waiting, [a.task])
  assert.equal(bad('task', 'prepare', '--task', b.task).code, 'DEPENDENCY')
  assert.equal(bad('publish', '--task', a.task, '--target', 'local').code, 'CONFLICT')
  edit(b, '보존')
  assert.equal(ok('task', 'cancel', '--task', b.task).state, 'CANCELLED')
  assert.equal(JSON.parse(read(b.path + '/' + source)).title, '보존')
  assert.equal(bad('publish', '--task', a.task, '--target', 'local').code, 'NOT_READY')
  write(a.path + '/README.md', '예상 밖')
  assert.equal(bad('task', 'commit', '--task', a.task).code, 'SCOPE')
  const f = '.work/tasks/' + a.task + '.json'
  write(f, { ...JSON.parse(read(f)), state: 'PUBLISHED' })
  assert.equal(bad('task', 'status', '--task', a.task).code, 'SIGNATURE')
})
