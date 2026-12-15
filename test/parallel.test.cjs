const { project } = require('./project.cjs')
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  p = require('node:path')
function fixture(t) {
  const ctx = project(),
    { top, commit, ok, write, read } = ctx
  t.after(() => fs.rmSync(top, { recursive: true, force: true }))
  commit()
  function start(doc, field, ...args) {
    return ok(
      'task',
      'start',
      '--isolated',
      '--doc',
      doc,
      '--field',
      field,
      '--request',
      '업무 변경',
      ...args,
    )
  }
  function edit(task, file, fn) {
    const path = task.path + '/' + file,
      doc = JSON.parse(read(path))
    fn(doc)
    write(path, doc)
  }
  function finish(a) {
    ok('task', 'commit', '--task', a.task)
    const id = ok('build', '--task', a.task).id
    ok('verify', '--task', a.task, '--artifact', id, '--fresh')
    return ok('task', 'finish', '--task', a.task, '--artifact', id)
  }
  const publish = (a) => ok('publish', '--task', a.task, '--target', 'local')
  return { ...ctx, start, edit, finish, publish }
}
const other = 'src/glossary/other.json'
test('선행 게시 뒤 여러 문서·필드를 한 번에 통합하고 현재 게시만 master에 반영한다', (t) => {
  const { ok, bad, start, edit, finish, publish, source, git, read, write, env, cwd } = fixture(t)
  const base = git('rev-parse', 'HEAD')
  const a = start('G', 'title')
  const b = start(
    'P',
    'rule.days',
    '--also',
    'P#title,G#terms.확인',
    '--requires',
    a.task,
    '--owner',
    'writer',
  )
  const graph = ok('conflicts')
  assert.deepEqual(graph.find((x) => x.task === a.task).dependents, [b.task])
  assert.deepEqual(graph.find((x) => x.task === b.task).waiting, [a.task])
  edit(a, other, (d) => (d.title = '새 이름'))
  edit(b, source, (d) => {
    d.rule.days = 10
    d.title = '새 정책'
  })
  edit(b, other, (d) => (d.terms.확인 = '새 정의'))
  assert.equal(bad('task', 'commit', '--task', b.task).code, 'OWNER')
  env.PROJECT_DOCS_ACTOR = 'writer'
  const transfer = ok(
    'task',
    'transfer',
    '--task',
    b.task,
    '--to',
    'reviewer',
    '--reason',
    '검토 인계',
  )
  assert.equal(transfer.transfers[0].changed.length, 2)
  assert.equal(bad('task', 'commit', '--task', b.task).code, 'OWNER')
  env.PROJECT_DOCS_ACTOR = 'reviewer'
  const resumed = ok('task', 'resume', '--task', b.task)
  assert.equal(resumed.owner, 'reviewer')
  assert.equal(resumed.changedSinceTransfer, false)
  edit(b, source, (d) => (d.title = '다시 검토한 정책'))
  assert.equal(ok('task', 'resume', '--task', b.task).changedSinceTransfer, true)
  finish(a)
  const first = publish(a)
  const ready = finish(b)
  assert.equal(ready.prepared.delta.length, 3)
  assert.notEqual(ready.prepared.path, b.path)
  const second = publish(b)
  const head = second.publication.commit
  assert.equal(git('rev-parse', 'HEAD'), base)
  assert.equal(git('merge-base', first.publication.commit, head).trim(), first.publication.commit)
  const decisions = ok('decisions', '--published')
  assert.equal(decisions[0].change.fields.length, 3)
  const sync = ['task', 'sync', '--task', b.task]
  assert.equal(bad('task', 'sync', '--task', a.task, '--preview').code, 'NOT_CURRENT')
  assert.equal(ok(...sync, '--preview').files.length, 2)
  assert.equal(git('rev-parse', 'HEAD'), base)
  write('mine.txt', '진행 중')
  assert.equal(bad(...sync, '--apply').code, 'DIRTY')
  assert.equal(read('mine.txt'), '진행 중')
  fs.unlinkSync(p.join(cwd, 'mine.txt'))
  assert.equal(ok(...sync, '--apply').applied, true)
  assert.equal(ok(...sync, '--apply').applied, false)
  assert.equal(git('rev-parse', 'HEAD').trim(), head)
  assert.equal(JSON.parse(read(source)).rule.days, 10)
  assert.equal(JSON.parse(read(source)).title, '다시 검토한 정책')
  assert.equal(JSON.parse(read(other)).title, '새 이름')
  assert.equal(JSON.parse(read(other)).terms.확인, '새 정의')
  assert.equal(ok('check-local').prior.run, second.run)
})
test('추가 필드의 충돌과 범위 초과, 중복 등록 및 금지 필드를 차단한다', (t) => {
  const { ok, bad, start, edit, source } = fixture(t)
  const a = start('P', 'rule.days', '--also', 'G#terms.확인,P#title')
  const b = start('G', 'terms.확인')
  assert.deepEqual(ok('conflicts').find((x) => x.task === a.task).fields, [
    { task: b.task, doc: 'G', field: 'terms.확인' },
  ])
  assert.equal(bad('task', 'prepare', '--task', a.task).code, 'CONFLICT')
  edit(a, source, (d) => (d.rule.days = 10))
  assert.equal(bad('task', 'commit', '--task', a.task).code, 'NO_CHANGE')
  edit(a, other, (d) => {
    d.terms.확인 = '새 용어'
  })
  const incomplete = bad('task', 'commit', '--task', a.task)
  assert.equal(incomplete.code, 'NO_CHANGE')
  assert.equal(incomplete.actual[0].field, 'title')
  edit(a, other, (d) => {
    d.title = '무단 변경'
  })
  assert.equal(bad('scope', 'check', '--task', a.task).code, 'SCOPE')
  for (const [field, code] of [
    ['P#rule.days', 'TARGETS'],
    ['G#refs', 'FIELD'],
    ['G#title#name', 'TARGETS'],
  ]) {
    assert.equal(
      bad(
        'task',
        'start',
        '--isolated',
        '--doc',
        'P',
        '--field',
        'rule.days',
        '--request',
        '점검',
        '--also',
        field,
      ).code,
      code,
    )
  }
})
test('갈라진 master의 이력과 게시 파일을 보존한다', (t) => {
  const { ok, bad, start, finish, edit, publish, source, write, git, commit } = fixture(t)
  const a = start('P', 'rule.days')
  edit(a, source, (d) => (d.rule.days = 9))
  finish(a)
  const rec = publish(a)
  write('README.md', '독립 변경')
  commit()
  const head = git('rev-parse', 'HEAD')
  assert.equal(bad('task', 'sync', '--task', a.task, '--apply').code, 'DIVERGED')
  assert.equal(git('rev-parse', 'HEAD'), head)
  assert.equal(ok('check-local').prior.run, rec.run)
})
