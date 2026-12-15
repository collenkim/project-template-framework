const { p, ok, safe, now, exists, git, sha } = require('../shared/base.cjs')
const trust = require('../shared/trust.cjs')
const { entries, ledger, save, digest } = require('./inventory.cjs')
const day = 86400000

function failures() {
  const resolutions = new Map(ledger('resolutions').map((r) => [r.run, r]))
  return ledger('runs')
    .filter((v) => v.status !== 'PASS')
    .map((v) => ({
      run: v.run,
      artifact: v.artifact,
      at: v.at,
      status: v.status,
      errors: v.errors,
      resolution: resolutions.get(v.run),
    }))
}
function resolve(run, reason) {
  const failure = failures().find((v) => v.run === run)
  ok(
    failure && !failure.resolution && reason,
    'RESOLUTION',
    '--run / --reason',
    '미해결 검사 ID와 해결 근거',
    run,
  )
  const v = ledger('runs').find((v) => v.run === run)
  const path = safe('history/' + run)
  ok(
    exists(path) && digest(path) === v.digest,
    'EVIDENCE',
    path,
    '검사 기록 유지',
    '누락 또는 변경',
  )
  const result = { run, at: now(), reason, digest: v.digest }
  save('resolutions', result)
  return result
}
function protectFailures(runs, keep, pinned, sources) {
  const closed = new Map(ledger('resolutions').map((r) => [r.run, r]))
  for (const v of runs) {
    if (v.status === 'PASS') continue
    const r = closed.get(v.run)
    if (r && r.digest === v.digest && Date.parse(r.at) <= Date.now() - keep.failureDays * day)
      continue
    pinned.add(v.artifact)
    sources.add(v.run)
  }
}
// 새 버전이 직접 생성한 후보만 자동 만료 대상으로 인정한다.
function candidates({ keep, pinned, expired, runs, sources, hold, add }) {
  const recent = new Map()
  for (const v of runs) if (!recent.has(v.artifact)) recent.set(v.artifact, Date.parse(v.at))
  const records = entries('history/candidates', /^[a-f0-9]{24}\.json$/)
    .map((f) => {
      const id = p.basename(f, '.json')
      const rec = trust.load(f, 'candidate/' + id)
      ok(rec.id === id, 'CANDIDATE', f, id, rec.id)
      return { f, id, hash: rec.digest, time: Math.max(Date.parse(rec.at), recent.get(id) || 0) }
    })
    .sort((a, b) => b.time - a.time)
  if (records.length) pinned.add(records[0].id)
  for (const { f, id, hash, time } of records) {
    const dir = safe('dist/candidates/' + id)
    if (!exists(dir)) {
      hold(dir, '후보가 없어 등록 기록 보존')
      pinned.add(id)
      continue
    }
    if (pinned.has(id) || (!expired.has(id) && !(time <= Date.now() - keep.candidateDays * day))) {
      pinned.add(id)
      hold(dir, '현재·최근 후보 또는 사용 중')
      continue
    }
    const ptr = safe('history/verified/' + id + '.json')
    const latest = exists(ptr) && trust.load(ptr, 'verified/' + id)
    if (digest(dir) !== hash || [dir, f, ptr].some((x) => git('ls-files', '--', x))) {
      pinned.add(id)
      if (latest) sources.add(latest.run)
      hold(dir, '후보 변경 또는 Git 추적')
      continue
    }
    add(dir, hash, expired.has(id) ? '게시 완료한 과거 후보' : '미게시 보존 기간 경과')
    add(f, digest(f), '만료 후보 등록')
    if (latest) add(ptr, digest(ptr), '만료 후보의 검증 포인터')
    expired.add(id)
  }
  return new Set(records.map((x) => x.id))
}
function runtimes(publications, items, add, hold) {
  const removed = new Set(items.map((i) => i.path))
  const live = new Set()
  for (const dir of entries('archive/releases', /^\d+-[a-f0-9]{8}$/)) {
    if (removed.has(dir)) continue
    const manifest = safe(dir + '/manifest.json')
    if (!exists(manifest)) return
    const { metadata } = trust.load(manifest, 'snapshot/' + p.basename(dir))
    if (metadata.runtime) live.add(metadata.runtime)
  }
  const known = new Map(
    publications.filter((r) => r.runtime).map((r) => [r.runtime, r.runtimeHash]),
  )
  for (const [path, hash] of known) {
    if (live.has(path)) hold(path, '게시본의 공통 실행 환경')
    else if (/^archive\/runtimes\/[a-f0-9]{64}$/.test(path))
      add(path, hash, '참조가 끝난 공통 실행 환경')
  }
}
module.exports = { failures, resolve, protectFailures, candidates, runtimes }
