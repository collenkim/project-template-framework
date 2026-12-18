const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { DatabaseSync } = require('node:sqlite')
const { project } = require('./project.cjs')

function fixture(t) {
  const ctx = project()
  t.after(() => fs.rmSync(ctx.top, { recursive: true, force: true }))
  ctx.commit()
  return ctx
}
const days = ['--doc', 'P', '--field', 'rule.days']
const title = ['--doc', 'P', '--field', 'title']
const glossary = ['--doc', 'G', '--field', 'title']
const begin = ['task', 'start', '--isolated', '--request', '공동 편집']

test('사전 조회는 등록 상태를 바꾸지 않으며 보호 범위는 인계 후에도 유지된다', (t) => {
  const { ok, bad, git, env, read } = fixture(t)
  const trees = () => git('worktree', 'list', '--porcelain')
  const plan = () => ok('conflicts', ...title, '--also', 'G#terms.확인')
  const initial = trees()
  assert.deepEqual(plan().overlaps, [])
  assert.equal(trees(), initial)
  assert.equal(bad('conflicts', '--field', 'title').code, 'ARGUMENT')
  assert.equal(bad('conflicts', '--doc', 'P#title', '--field', 'title').code, 'DOCUMENT')
  assert.equal(
    bad('conflicts', ...days, '--expectation', 'src/policy/main.json').code,
    'EXPECTATION',
  )
  assert.equal(bad('conflicts', ...title, '--also', 'P#title').code, 'TARGETS')
  assert.equal(bad('task', 'start', ...title, '--request', '변경', '--exclusive').code, 'ARGUMENT')
  const a = ok(...begin, ...days, '--also', 'G#terms.확인', '--owner', 'writer', '--exclusive')
  const after = trees()
  const graph = plan()
  assert.deepEqual(graph.protectedBy, [a.task])
  assert.deepEqual(graph.peers[0].fields, ['G#terms.확인'])
  assert.equal(graph.peers[0].owner, 'writer')
  assert.equal(bad(...begin, ...title, '--also', 'G#terms.확인').code, 'CONFLICT')
  assert.equal(bad(...begin, ...days, '--exclusive').code, 'CONFLICT')
  assert.equal(trees(), after)
  assert.equal(ok('task', 'list').length, 1)
  const b = ok(...begin, ...title, '--owner', 'other', '--exclusive')
  assert.deepEqual(b.graph.overlaps, [])
  assert.deepEqual(b.graph.related, [a.task])
  assert.equal(b.graph.peers[0].collision, false)
  env.PROJECT_DOCS_ACTOR = 'writer'
  ok('task', 'transfer', '--task', a.task, '--to', 'editor', '--reason', '인계')
  assert.equal(bad('task', 'cancel', '--task', a.task).code, 'OWNER')
  const peer = ok('task', 'resume', '--task', b.task).graph.peers[0]
  assert.equal(peer.owner, 'editor')
  assert.equal(peer.exclusive, true)
  assert.equal(bad(...begin, ...days).actual[0].owner, 'editor')
  env.PROJECT_DOCS_ACTOR = 'editor'
  ok('task', 'cancel', '--task', a.task)
  assert.deepEqual(ok('conflicts', ...days).protectedBy, [])
  assert.equal(ok(...begin, ...days, '--exclusive').exclusive, true)
  assert.equal(JSON.parse(read('src/policy/main.json')).rule.days, 7)
})

test('선행 작업이 취소되면 간접 의존 작업에도 중단 사유를 제공하고 신규 의존을 차단한다', (t) => {
  const { ok, bad, read } = fixture(t)
  const a = ok(...begin, ...days)
  const b = ok(...begin, ...title, '--requires', a.task)
  const c = ok(...begin, ...glossary, '--requires', b.task)
  assert.equal(bad(...begin, ...days, '--exclusive').code, 'CONFLICT')
  assert.deepEqual(c.graph.waiting, [b.task])
  assert.deepEqual(c.graph.unavailable, [])
  ok('task', 'cancel', '--task', a.task)
  const rows = ok('dashboard').미완료
  assert.equal(rows.length, 2)
  for (const row of rows) {
    assert.equal(row.stage, 'blocked')
    assert.deepEqual(row.graph.unavailable, [{ task: a.task, state: 'CANCELLED' }])
    assert.doesNotMatch(row.command, /publish/)
  }
  assert.match(read('review/active/index.html'), /선행 중단/)
  assert.equal(bad(...begin, ...days, '--requires', c.task).code, 'DEPENDENCY')
  assert.equal(bad('task', 'prepare', '--task', c.task).actual[0].task, a.task)
})

test('등록 잠금 중 시작·게시·종료가 끼어들지 않고 잠금 해제 뒤 재시도할 수 있다', (t) => {
  const { ok, bad, cwd, git } = fixture(t)
  const a = ok(...begin, ...days)
  const before = git('worktree', 'list', '--porcelain')
  const lock = new DatabaseSync(path.join(cwd, '.work/locks/registry.sqlite'))
  try {
    lock.exec('BEGIN IMMEDIATE')
    for (const cmd of [
      [...begin, ...title],
      ['publish', '--task', a.task, '--target', 'local'],
      ['task', 'cancel', '--task', a.task],
      ['task', 'archive', '--task', a.task, '--reason', '정리'],
    ]) {
      assert.equal(bad(...cmd).code, 'BUSY')
    }
    assert.equal(ok('task', 'list')[0].state, 'ACTIVE')
    assert.equal(git('worktree', 'list', '--porcelain'), before)
  } finally {
    lock.close()
  }
  assert.equal(ok('task', 'archive', '--task', a.task, '--reason', '보관').state, 'ARCHIVED')
  assert.equal(ok(...begin, ...days, '--exclusive').exclusive, true)
})

test('두 정책을 함께 참조하는 문서는 관련 작업으로 표시하고 병행 편집을 허용한다', (t) => {
  const { ok, write, read, commit } = fixture(t)
  write('src/policy/extra.json', {
    ...JSON.parse(read('src/policy/main.json')),
    id: 'B',
    title: '연장',
  })
  write('src/glossary/other.json', {
    ...JSON.parse(read('src/glossary/other.json')),
    refs: ['P', 'B'],
  })
  commit()
  const a = ok(...begin, ...days, '--exclusive')
  const b = ok(...begin, '--doc', 'B', '--field', 'rule.days', '--exclusive')
  assert.deepEqual(b.graph.overlaps, [])
  assert.deepEqual(b.graph.related, [a.task])
  assert.deepEqual(b.graph.peers[0].consumers, ['G'])
  assert.deepEqual(ok('conflicts').find((row) => row.task === a.task).related, [b.task])
})
