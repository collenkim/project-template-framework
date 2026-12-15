const { project } = require('./project.cjs')
const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  p = require('node:path')
const work = (id) => '.work/tasks/' + id + '.json'
const summary = (id) => 'history/tasks/' + id + '/summary.json'
const ref = (id) => 'refs/project-docs/tasks/' + id
function fixture(t) {
  const ctx = project()
  const { read, write, commit, start, ok, git, source } = ctx
  t.after(() => fs.rmSync(ctx.top, { recursive: true, force: true }))
  function retention(n) {
    const doc = JSON.parse(read('docs.yaml'))
    doc.storage = { retention: { closed_task_days: n } }
    write('docs.yaml', doc)
  }
  retention(0)
  commit()
  function begin(...args) {
    return start('--isolated', ...args)
  }
  function edit(a, n) {
    const f = a.path + '/' + source,
      data = JSON.parse(read(f))
    data.rule.days = n
    write(f, data)
    ok('task', 'commit', '--task', a.task)
  }
  function publish(n, ...args) {
    const a = begin(...args)
    edit(a, n)
    const id = ok('build', '--task', a.task).id
    ok('verify', '--task', a.task, '--artifact', id, '--fresh')
    ok('task', 'finish', '--task', a.task, '--artifact', id)
    const r = ok('publish', '--task', a.task, '--target', 'local')
    return { ...a, run: r.run }
  }
  const refs = () => git('for-each-ref', '--format=%(refname)', 'refs/project-docs')
  const cancel = (a) => ok('task', 'cancel', '--task', a.task)
  return { ...ctx, retention, begin, edit, publish, refs, cancel }
}
test('종료 기록은 기간·서명·복구 상태를 확인하고 요약과 Git 이력을 보존한다', (t) => {
  const { begin, cancel, read, write, ok, bad, git, retention, refs, cwd } = fixture(t)
  const { task } = begin()
  const result = cancel({ task })
  const before = read(work(task)),
    original = read(summary(task))
  const head = git('rev-parse', 'master')
  assert.equal(bad('compact').code, 'ARGUMENT')
  assert.equal(bad('compact', '--apply', '--preview').code, 'ARGUMENT')
  retention(30)
  assert.equal(ok('compact', '--apply').items.length, 0)
  retention(-1)
  assert.equal(bad('compact', '--preview').code, 'RETENTION')
  retention(0)
  write('dist/transaction.json', {})
  assert.equal(bad('compact', '--apply').code, 'RECOVERY_REQUIRED')
  fs.unlinkSync(p.join(cwd, 'dist/transaction.json'))
  const damaged = { ...JSON.parse(original), request: '변조' }
  write(summary(task), damaged)
  assert.equal(bad('compact', '--apply').code, 'SIGNATURE')
  write(summary(task), original)
  const preview = ok('compact', '--preview')
  assert.equal(preview.applied, false)
  assert.equal(preview.items[0].remove[0].ref, ref(task))
  assert.equal(read(work(task)), before)
  assert.ok(refs().includes(ref(task)))
  const done = ok('compact', '--apply')
  assert.ok(done.applied && done.bytes > 0)
  assert.equal(done.bytes, Buffer.byteLength(before) - Buffer.byteLength(read(work(task))))
  assert.equal(read(summary(task)), original)
  assert.equal(refs(), '')
  assert.equal(git('rev-parse', 'master'), head)
  assert.deepEqual(ok('task', 'status', '--task', task), result)
  assert.equal(ok('compact', '--apply').items.length, 0)
  write(summary(task), damaged)
  assert.equal(bad('task', 'list').code, 'SIGNATURE')
  write(summary(task), original)
  git('update-ref', ref(task), 'HEAD')
  assert.equal(ok('compact', '--apply').bytes, 0)
  assert.equal(refs(), '')
})
test('진행·보관·변경 보존·미병합·미등록과 바뀐 참조를 정리하지 않는다', (t) => {
  const { begin, ok, git, edit, write, source, refs, cancel, commit, change } = fixture(t)
  const active = begin()
  const saved = begin()
  ok('task', 'archive', '--task', saved.task, '--reason', '추후 검토')
  const dirty = begin()
  write(dirty.path + '/' + source, '편집 중')
  cancel(dirty)
  const separate = begin()
  edit(separate, 21)
  cancel(separate)
  const replaced = begin()
  cancel(replaced)
  change(15)
  commit()
  git('update-ref', ref(replaced.task), 'HEAD')
  git('update-ref', ref('unknown'), 'HEAD')
  const original = refs()
  const data = ok('storage')
  assert.ok(data.git.bytes > 0)
  assert.equal(data.git.taskRefs, 5)
  assert.equal(
    data.bytes,
    Object.values(data.areas).reduce((a, b) => a + b, 0),
  )
  const done = ok('compact', '--apply')
  assert.equal(refs(), original)
  for (const a of [active, saved, dirty, separate, replaced])
    assert.ok(done.protectedItems.some((x) => x.task === a.task))
  assert.ok(done.protectedItems.some((x) => x.ref === ref('unknown')))
  assert.deepEqual(done.items.map((x) => x.task).sort(), [separate.task, replaced.task].sort())
})
test('게시 원장과 선행 관계를 유지하고 이전판 범위 밖의 병합된 참조만 정리한다', (t) => {
  const { publish, ok, refs, begin, cancel, read } = fixture(t)
  const first = publish(8),
    second = publish(9),
    third = publish(10)
  const history = ok('decisions', '--published')
  const old = read(summary(first.task))
  assert.equal(ok('compact', '--preview').items.flatMap((x) => x.remove).length, 0)
  ok('task', 'sync', '--task', third.task, '--apply')
  const active = begin('--requires', first.task)
  assert.equal(ok('compact', '--preview').items.length, 0)
  cancel(active)
  const done = ok('compact', '--apply')
  assert.equal(done.items.find((x) => x.task === first.task).remove.length, 2)
  assert.equal(read(summary(first.task)), old)
  assert.deepEqual(ok('decisions', '--published'), history)
  for (const a of [second, third]) {
    assert.ok(refs().includes(ref(a.task)))
    assert.ok(refs().includes('refs/project-docs/publications/' + a.run))
  }
  assert.equal(ok('storage').git.publicationRefs, 2)
  assert.equal(ok('check-local').status, 'PASS')
  const dashboard = ok('dashboard')
  assert.equal(dashboard.종료.length, 4)
  assert.match(read(dashboard.path), /project-docs compact --preview/)
  assert.ok(publish(11, '--requires', first.task).run)
})

test('참조 하나가 잠기면 다른 참조도 남고 재실행으로 정리를 마친다', (t) => {
  const { begin, cancel, refs, ok, bad, cwd } = fixture(t)
  const first = cancel(begin()),
    second = cancel(begin())
  const original = refs()
  const lock = p.join(cwd, '.git', ref(second.task) + '.lock')
  fs.writeFileSync(lock, '', { flag: 'wx' })
  try {
    assert.equal(bad('compact', '--apply').code, 'REF_CONFLICT')
    assert.equal(refs(), original)
    assert.deepEqual(ok('task', 'status', '--task', first.task), first)
  } finally {
    fs.unlinkSync(lock)
  }
  const retry = ok('compact', '--apply')
  assert.equal(retry.bytes, 0)
  assert.equal(retry.items.length, 2)
  assert.equal(refs(), '')
})
