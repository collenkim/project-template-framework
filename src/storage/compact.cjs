const { cp, git, json, safe, exists, ok, sha } = require('../shared/base.cjs')
const S = require('../tasks/store.cjs')
const trust = require('../shared/trust.cjs')
const { ledger, policy, refs, size } = require('./inventory.cjs')

// 현재 게시본에서 이전 기록을 거슬러 확인한 범위만 인정한다.
function expiredPublications(previous, active) {
  const records = new Map(ledger('publications').map((row) => [row.run, row]))
  const pinned = new Set(active.flatMap((t) => [t.prior, t.ready?.prior]))
  const expired = new Map(),
    seen = new Set()
  let id = S.revision()?.run
  while (id) {
    const row = records.get(id)
    if (!row || seen.has(id)) return new Map()
    if (seen.size > previous && !pinned.has(id)) expired.set(id, row)
    seen.add(id)
    id = row.previous
  }
  return expired
}
function protect(t, ctx) {
  if (!S.terminal(t)) return '진행 중'
  if (t.state === 'ARCHIVED') return '수동 보관'
  if (ctx.required.has(t.id)) return '진행 작업의 선행 조건'
  if (!(Date.parse(t.updated) <= ctx.cutoff)) return '보존 기간 이내'
  if (
    t.error ||
    !Array.isArray(t.cleanup) ||
    !t.cleanup.length ||
    t.cleanup.some((x) => !['정리 완료', '없음'].includes(x.result) || exists(safe(x.path)))
  )
    return '작업 트리 또는 오류 확인 필요'
  if (t.state === 'PUBLISHED') {
    const row = ctx.expired.get(t.publication)
    if (!row || row.task !== t.id || row.commit !== t.ready?.commit)
      return '현재·복구·진행 게시 또는 이력 확인 필요'
  }
  if (ctx.tracked.has(S.file(t.id)) || ctx.tracked.has('history/tasks/' + t.id + '/summary.json'))
    return 'Git 추적 자료'
}
function pointer(t) {
  const row = S.summary(t.id)
  ok(sha(row) === sha(S.brief(t)), 'SUMMARY', t.id, '종료 기록과 요약 일치', '불일치')
  return { id: t.id, state: t.state, updated: t.updated, summaryHash: sha(row) }
}
function plan(c) {
  const keep = policy(c),
    master = git('rev-parse', '--verify', 'refs/heads/master')
  const registered = refs(),
    merged = refs(master),
    tasks = S.list()
  const active = tasks.filter((t) => !S.terminal(t))
  const ctx = {
    required: new Set(active.flatMap((t) => t.requires)),
    cutoff: Date.now() - keep.closedTaskDays * 86400000,
    tracked: new Set(git('ls-files', '--', '.work/tasks', 'history/tasks').split('\n')),
    expired: expiredPublications(keep.previous, active),
  }
  const items = [],
    protectedItems = []
  for (const t of tasks) {
    const task = t.id,
      reason = protect(t, ctx)
    const expected = [['refs/project-docs/tasks/' + task, t.commit || t.base]]
    if (t.state === 'PUBLISHED')
      expected.push(['refs/project-docs/publications/' + t.publication, t.ready?.commit])
    const remove = []
    if (reason) protectedItems.push({ task, reason })
    for (const [ref, commit] of expected) {
      if (!registered.has(ref)) continue
      const oid = registered.get(ref)
      registered.delete(ref)
      if (reason) continue
      if (!oid || oid !== commit || merged.get(ref) !== oid) {
        protectedItems.push({ task, ref, reason: '참조 불일치 또는 master 미반영' })
        continue
      }
      remove.push({ ref, oid })
    }
    if (reason) continue
    let bytes = 0
    if (!t.summaryHash) {
      // 미리보기는 같은 형식의 서명 크기만 계산한다. 개인키를 사용하지 않는다.
      const link = { ...pointer(t), proof: json(S.file(task)).proof }
      bytes = Math.max(
        0,
        size(S.file(task)) - Buffer.byteLength(JSON.stringify(link, null, 2) + '\n'),
      )
    }
    if (remove.length || bytes) items.push({ task, bytes, remove, digest: sha(t) })
  }
  for (const ref of registered.keys()) protectedItems.push({ ref, reason: '미등록 참조' })
  return {
    master,
    days: keep.closedTaskDays,
    items,
    protectedItems,
    bytes: items.reduce((n, x) => n + x.bytes, 0),
  }
}
// 요약 연결은 파일별 원자 교체다. 중단 후에는 남아 있는 참조만 다시 계획한다.
function apply(plan) {
  const changes = []
  for (const item of plan.items) {
    S.locked(item.task, () => {
      const t = S.load(item.task)
      ok(sha(t) === item.digest, 'STALE', item.task, '계획과 같은 작업', '변경')
      if (item.bytes) trust.save(S.file(t.id), 'work/' + t.id, pointer(t))
      for (const { ref, oid } of item.remove) changes.push('delete ' + ref + ' ' + oid)
    })
  }
  if (!changes.length) return
  const input = ['verify refs/heads/master ' + plan.master, ...changes, ''].join('\n')
  const result = cp.spawnSync('git', ['update-ref', '--no-deref', '--stdin'], {
    input,
    encoding: 'utf8',
    windowsHide: true,
  })
  ok(
    result.status === 0,
    'REF_CONFLICT',
    'Git 참조',
    '계획과 일치 · 실패 시 다시 미리보기',
    result.error?.message || result.stderr,
  )
}
function compact(c, applyChanges) {
  for (const f of ['dist/transaction.json', 'dist/cleanup.json'])
    ok(!exists(safe(f)), 'RECOVERY_REQUIRED', f, '중단 처리 복구', '미완료')
  ok(!git('rev-parse', '--show-prefix'), 'ROOT', '작업 위치', 'Git 최상위', '하위 경로')
  const release = require('./cleanup.cjs').guard(true)
  try {
    return S.locked('registry', () => {
      const result = plan(c)
      const applied = applyChanges && result.items.length > 0
      if (applied) apply(result)
      return { ...result, applied }
    })
  } finally {
    release()
  }
}
module.exports = { compact }
