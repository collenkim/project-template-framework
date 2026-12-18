const { ok, safe } = require('../shared/base.cjs')
const { targets, requested } = require('../harness/targets.cjs')
const S = require('./store.cjs')

function dependencies(t, all) {
  const tasks = new Map(all.map((u) => [u.id, u]))
  const get = (id) => {
    ok(S.valid(id), 'TASK_ID', '--requires', 'task list의 ID', id)
    const task = tasks.get(id)
    ok(task, 'NO_TASK', id, '등록된 선행 작업', '없음')
    return task
  }
  const waiting = t.requires.filter((id) => get(id).state !== 'PUBLISHED')
  const unavailable = []
  const pending = new Set(waiting)
  for (const id of pending) {
    const dep = get(id)
    if (dep.state === 'PUBLISHED') continue
    if (S.terminal(dep)) unavailable.push({ task: id, owner: dep.owner, state: dep.state })
    else for (const next of dep.requires) pending.add(next)
  }
  return { waiting, unavailable }
}

function consumers(t) {
  return [...(t.impact?.direct || []), ...(t.impact?.indirect || [])]
}

// 같은 필드와 기대값만 충돌이다. 서로 다른 필드와 공통 소비자는 검토 정보로 남긴다.
function conflicts(t, all) {
  const other = all.filter((u) => !S.terminal(u) && u.id !== t.id)
  const selected = targets(t)
  const docs = new Set(selected.map((x) => x.doc))
  const downstream = new Set(consumers(t))
  const connected = new Set([...docs, ...downstream, ...(t.impact?.sources || [])])
  const fields = [],
    overlaps = [],
    related = [],
    peers = []
  for (const u of other) {
    const theirs = targets(u)
    const shared = selected.filter((x) =>
      theirs.some((y) => y.doc === x.doc && y.field === x.field),
    )
    const expectation = t.expectation && t.expectation === u.expectation ? t.expectation : undefined
    const collision = shared.length > 0 || !!expectation
    const common = consumers(u).filter((id) => downstream.has(id))
    const documents = [
      ...new Set([
        ...theirs.map((x) => x.doc).filter((doc) => connected.has(doc)),
        ...[...consumers(u), ...(u.impact?.sources || [])].filter((id) => docs.has(id)),
      ]),
    ]
    if (!collision && !common.length && !documents.length) continue
    if (collision) {
      overlaps.push(u.id)
      for (const { doc, field } of shared) fields.push({ task: u.id, doc, field })
    }
    if (documents.length || common.length) related.push(u.id)
    peers.push({
      task: u.id,
      owner: u.owner,
      state: u.state,
      exclusive: !!u.exclusive,
      collision,
      fields: shared.map((x) => x.doc + '#' + x.field),
      expectation,
      documents,
      consumers: common,
    })
  }
  return {
    task: t.id,
    fields,
    overlaps,
    related,
    peers,
    dependents: other.filter((u) => u.requires.includes(t.id)).map((u) => u.id),
    ...dependencies(t, all),
  }
}

function preview(opt, all) {
  const selected = requested(opt)
  if (opt.expectation)
    ok(
      /^tests\/.+\.json$/.test(safe(opt.expectation)),
      'EXPECTATION',
      opt.expectation,
      'tests 아래 JSON 파일',
      opt.expectation,
    )
  const proposal = { targets: selected, expectation: opt.expectation, requires: [] }
  const graph = conflicts(proposal, all)
  return {
    targets: selected,
    expectation: opt.expectation,
    ...graph,
    protectedBy: graph.peers.filter((p) => p.collision && p.exclusive).map((p) => p.task),
  }
}
module.exports = { conflicts, preview, dependencies }
