const { fs, p, git, ok, safe, sha, json, exists, uid, read } = require('../shared/base.cjs')
const trust = require('../shared/trust.cjs'),
  S = require('../tasks/store.cjs')
const { entries, digest, size, ledger, policy } = require('./inventory.cjs')
const journal = 'dist/cleanup.json'
function guard(write) {
  fs.mkdirSync(safe('history'), { recursive: true })
  const db = new (require('node:sqlite').DatabaseSync)(safe('history/retention.sqlite'))
  try {
    db.exec((write ? 'BEGIN EXCLUSIVE' : 'BEGIN') + ';SELECT count(*) FROM sqlite_master')
  } catch (e) {
    db.close()
    ok(false, 'BUSY', 'history', '검증·정리 종료 후 재시도', e.message)
  }
  return () => db.close()
}
function plan(c) {
  const keep = policy(c),
    pub = S.revision(),
    all = ledger('publications'),
    runs = ledger('runs'),
    tasks = S.list().filter((t) => !S.terminal(t))
  const pinned = new Set([pub?.artifact, ...tasks.map((t) => t.artifact)]),
    sources = new Set(),
    items = [],
    protectedPaths = []
  const hold = (path, reason) => protectedPaths.push({ path, reason })
  function add(path, hash, reason) {
    if (!exists(safe(path))) return
    if (!hash || digest(path) !== hash) return hold(path, '기록과 달라 보호')
    if (git('ls-files', '--', path)) return hold(path, 'Git 추적 자료')
    items.push({ path, hash, reason, bytes: size(path) })
  }
  const active = require('../harness/workflow.cjs').load()
  if (active?.state === 'ACTIVE')
    for (const event of active.events) {
      pinned.add(event.artifact)
      sources.add(event.run)
    }
  const protectedRuns = new Set(tasks.map((t) => t.prior))
  let at = pub?.run
  for (let i = 0; at && i <= keep.previous; i++) {
    protectedRuns.add(at)
    const row = all.find((r) => r.run === at)
    if (!row) break
    pinned.add(row.artifact)
    at = row.previous
  }
  const expired = new Set()
  for (const r of all) {
    if (protectedRuns.has(r.run) || !pub) {
      hold('archive/releases/' + r.run, '현재·복구·진행 작업')
      pinned.add(r.artifact)
      sources.add(r.verify)
      continue
    }
    expired.add(r.artifact)
    add('archive/releases/' + r.run, r.releaseDigest, '보존 범위 밖의 완료 게시')
    if (r.previousHash) add('archive/' + r.run, r.previousHash, '과거 게시 화면')
  }
  const cutoff = Date.now() - keep.days * 86400000
  const cache = entries('history/cache', /^[a-f0-9]{64}\.json$/)
    .map((f) => {
      const key = p.basename(f, '.json'),
        r = trust.load(f, 'cache/' + key)
      ok(sha(r) === read(safe(f + '.sha256')), 'CACHE', f, '서명과 지문 일치', '불일치')
      return { f, r, time: fs.statSync(f).mtimeMs, bytes: size(f) + size(f + '.sha256') }
    })
    .sort((a, b) => b.time - a.time)
  let total = 0
  for (const { f, r, time, bytes } of cache) {
    if (time <= cutoff || total + bytes > keep.cacheBytes) {
      add(f, digest(f), '기간 또는 용량 초과 캐시')
      add(f + '.sha256', digest(f + '.sha256'), '동반 지문')
    } else {
      total += bytes
      sources.add(r.origin)
    }
  }
  for (const v of runs)
    if (v.status !== 'PASS') {
      pinned.add(v.artifact)
      sources.add(v.run)
    }
  for (const f of entries('history/verified', /^[a-f0-9]{24}\.json$/)) {
    const id = p.basename(f, '.json'),
      v = trust.load(f, 'verified/' + id)
    if (!expired.has(id) || pinned.has(id)) {
      sources.add(v.run)
      continue
    }
    const dir = 'dist/candidates/' + id
    if (!exists(dir)) continue
    const manifest = json(safe(dir + '/manifest.json'))
    if (
      sha(manifest).slice(0, 24) !== id ||
      fs.readdirSync(dir).length !== 2 ||
      digest(dir + '/site') !== sha(manifest.files)
    ) {
      hold(dir, '후보 불일치')
      sources.add(v.run)
      continue
    }
    add(dir, digest(dir), '게시 완료한 과거 후보')
    add(f, digest(f), '만료 후보의 검증 포인터')
  }
  for (const v of runs)
    if (Date.parse(v.at) > cutoff && !expired.has(v.artifact)) sources.add(v.run)
  const byId = new Map(runs.map((v) => [v.run, v]))
  for (const id of sources) for (const origin of byId.get(id)?.origins || []) sources.add(origin)
  for (const v of runs) {
    if (!sources.has(v.run) && v.status === 'PASS')
      add('history/' + v.run, v.digest, '참조 없는 성공 검사')
    else hold('history/' + v.run, '검증 근거 또는 실패 보존')
  }
  return { items, protectedPaths, bytes: items.reduce((n, i) => n + i.bytes, 0) }
}

function resume() {
  if (!exists(safe(journal))) return
  const tx = trust.load(journal, 'cleanup')
  for (const { path, trash, hash } of tx.entries) {
    if (!exists(safe(trash))) continue
    ok(digest(trash) === hash, 'CLEANUP', trash, '수정되지 않은 정리 대상', '변경됨')
    if (tx.done) fs.rmSync(trash, { recursive: true })
    else {
      ok(!exists(safe(path)), 'CONFLICT', path, '빈 원래 경로', '다른 변경')
      fs.renameSync(trash, path)
    }
  }
  fs.unlinkSync(journal)
}
function cleanup(c, apply) {
  const release = guard(true)
  try {
    ok(
      !exists(safe('dist/transaction.json')),
      'RECOVERY_REQUIRED',
      'dist',
      'recover',
      '미완료 게시',
    )
    if (apply) resume()
    else ok(!exists(safe(journal)), 'RECOVERY_REQUIRED', journal, 'cleanup --apply', '중단됨')
    const result = plan(c)
    if (!apply || !result.items.length) return { ...result, applied: false }
    const id = uid(),
      entries = result.items.map(({ path, hash }, i) => ({
        path,
        hash,
        trash: 'dist/expired-' + id + '-' + i,
      }))
    for (const e of entries) ok(!exists(safe(e.trash)), 'EXISTS', e.trash, '빈 경로', '사용 중')
    trust.save(journal, 'cleanup', { entries, done: false })
    for (const e of entries) {
      ok(digest(e.path) === e.hash, 'STALE', e.path, '정리 계획과 일치', '변경')
      fs.renameSync(e.path, e.trash)
    }
    trust.save(journal, 'cleanup', { entries, done: true })
    resume()
    return { ...result, applied: true }
  } finally {
    release()
  }
}
module.exports = { cleanup, guard }
