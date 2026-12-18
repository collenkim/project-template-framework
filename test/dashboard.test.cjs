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
  assert.equal(JSON.parse(read('review/report.json')).검증현황.counts.approval, 1)
  edit(12)
  const row = snap()
  assert.equal(row.stage, 'blocked')
  assert.equal(JSON.parse(read('review/report.json')).검증현황.counts.approval, 0)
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
test('검증 현황은 문서·결정과 실행 범위를 분리하고 원본과 증거가 바뀌면 통과를 취소한다', (t) => {
  const { ok, bad, write, read, change, commit } = setup(t)
  const draft = {
    kind: 'policy',
    title: '<img onerror="bad">',
    owner: 'editor',
    rule: { days: 3 },
    refs: [],
  }
  write('src/policy/draft.json', { ...draft, id: 'Draft', status: 'draft' })
  write('src/policy/review.json', { ...draft, id: 'Waiting', status: 'in_review' })
  write('decisions/open.json', {
    id: 'Open',
    status: 'pending',
    reason: '근거 검토',
    related: ['P'],
  })
  commit()
  const view = () => JSON.parse(read('review/report.json')).검증현황
  const dashboard = () => ok('dashboard').검증현황
  const first = dashboard()
  assert.equal(first.status, 'NOT_RUN')
  assert.equal(first.counts.draft, 1)
  assert.equal(first.counts.link, 2)
  assert.equal(first.counts.approval, 2)
  assert.equal(first.counts.verify, ok('validate').checks.length)
  assert.match(read('review/index.html'), /active\/index.html/)
  assert.match(read('review/index.html'), /&lt;img/)
  assert.doesNotMatch(read('review/index.html'), /<img onerror/)
  const id = ok('build').id
  assert.equal(view().status, 'NOT_RUN')
  const full = ok('verify', '--artifact', id, '--fresh')
  assert.equal(view().status, 'PASS')
  assert.equal(view().counts.verify, 0)
  assert.equal(dashboard().run, full.run)
  const part = ok('verify', '--artifact', id, '--scenario', 'structure', '--fresh')
  const latest = dashboard()
  assert.equal(latest.run, part.run)
  assert.equal(latest.partial, true)
  assert.ok(latest.counts.verify > 0)
  assert.match(read('review/index.html'), /부분 검증/)
  change(8)
  assert.equal(bad('verify', '--artifact', id, '--fresh').code, 'STALE')
  assert.equal(view().status, 'STALE')
  assert.equal(dashboard().status, 'STALE')
  assert.equal(view().counts.pass, 0)
  change(7)
  assert.equal(dashboard().run, part.run)
  write('history/' + part.run + '/report.json', {})
  assert.equal(dashboard().status, 'STALE')
  assert.equal(view().counts.pass, 0)
})
