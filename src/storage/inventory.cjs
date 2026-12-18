const { fs, p, safe, ok, exists, sha, hashes, now } = require('../shared/base.cjs')
const trust = require('../shared/trust.cjs')
const MB = 1024 * 1024
function policy(c) {
  const { cleanup = {}, retention = {}, limits = {} } = c.storage || {}
  for (const k of ['enabled', 'after_publish'])
    ok(
      cleanup[k] === undefined || typeof cleanup[k] === 'boolean',
      'RETENTION',
      'storage.cleanup.' + k,
      'true 또는 false',
      cleanup[k],
    )
  const number = (n, d, min = 0) => {
    n ??= d
    ok(Number.isSafeInteger(n) && n >= min, 'RETENTION', 'docs.yaml#storage', '정수 ≥ ' + min, n)
    return n
  }
  return {
    auto: (cleanup.enabled ?? true) === true && (cleanup.after_publish ?? true) === true,
    previous: number(retention.previous_releases, 1, 1),
    days: number(retention.cache_days, 7),
    candidateDays: number(retention.candidate_days, 30),
    failureDays: number(retention.resolved_failure_days, 14),
    closedTaskDays: number(retention.closed_task_days, 30),
    idleDays: number(retention.idle_days, 14),
    budget: number(limits.total_mb, 1024) * MB,
    cacheBytes: number(limits.cache_mb, 200) * MB,
    warnBytes: number(limits.warning_mb, 500) * MB,
  }
}
function size(path) {
  if (!exists(path)) return 0
  const s = fs.lstatSync(path)
  if (s.isSymbolicLink()) return 0
  if (!s.isDirectory()) return s.size
  return fs.readdirSync(path).reduce((sum, n) => sum + size(p.join(path, n)), 0)
}
function refs(merged) {
  const lines = require('../shared/base.cjs').git(
    '--no-replace-objects',
    'for-each-ref',
    '--format=%(refname) %(objectname) %(symref)',
    ...(merged ? ['--merged=' + merged] : []),
    'refs/project-docs/tasks/',
    'refs/project-docs/publications/',
  )
  return new Map(
    lines
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [name, oid, symbolic] = line.split(' ')
        return [name, symbolic ? null : oid]
      }),
  )
}
function gitUsage() {
  if (!exists('.git') || !fs.lstatSync('.git').isDirectory())
    return { status: 'NOT_RUN', reason: '프로젝트 최상위의 독립 .git 디렉터리 필요' }
  const names = [...refs().keys()]
  const taskRefs = names.filter((n) => n.startsWith('refs/project-docs/tasks/')).length
  return { status: 'PASS', bytes: size('.git'), taskRefs, publicationRefs: names.length - taskRefs }
}
function storage(c, includeGit = true) {
  const areas = Object.fromEntries(
    ['dist', 'archive', 'history', 'review', '.work', '.cache'].map((d) => [d, size(d)]),
  )
  const bytes = Object.values(areas).reduce((a, b) => a + b, 0),
    settings = policy(c)
  return {
    ...(includeGit ? { git: gitUsage() } : {}),
    areas,
    bytes,
    policy: settings,
    excess: Math.max(0, bytes - settings.budget),
    warning:
      bytes > settings.budget
        ? '보호 자료와 정리 가능 용량 확인'
        : bytes >= settings.warnBytes
          ? '보관 용량 확인 필요'
          : '없음',
  }
}
function entries(dir, regex) {
  return exists(safe(dir))
    ? fs
        .readdirSync(dir)
        .filter((f) => regex.test(f))
        .map((f) => safe(dir + '/' + f))
    : []
}
function ledger(name) {
  return entries('history/' + name, /^\d+-[a-f0-9]{8}\.json$/)
    .map((f) => trust.load(f, name + '/' + p.basename(f, '.json')))
    .sort((a, b) => b.run.localeCompare(a.run))
}
function save(name, record) {
  trust.save(safe('history/' + name + '/' + record.run + '.json'), name + '/' + record.run, record)
}
function digest(path) {
  return fs.statSync(safe(path)).isDirectory() ? sha(hashes(path)) : sha(fs.readFileSync(path))
}
function built(id, dir, fresh) {
  const f = safe('history/candidates/' + id + '.json')
  if (fresh) {
    trust.save(f, 'candidate/' + id, { id, at: now(), digest: digest(dir) })
  } else if (exists(f)) {
    const record = trust.load(f, 'candidate/' + id)
    ok(record.id === id && record.digest === digest(dir), 'FILES', dir, '기존 후보와 일치', '변조')
    trust.save(f, 'candidate/' + id, { ...record, at: now() })
  }
}
function evidence(v) {
  save('runs', {
    run: v.run,
    at: now(),
    artifact: v.artifact,
    status: v.status,
    partial: v.partial,
    errors: Object.entries(v.rows)
      .filter(([, r]) => r.status && r.status !== 'PASS')
      .map(([check, r]) => ({ check, status: r.status, code: r.error?.code })),
    origins: [
      ...new Set(
        Object.values(v.rows)
          .map((r) => r.origin)
          .filter(Boolean),
      ),
    ],
    digest: digest('history/' + v.run),
  })
}
function publication(next, prior, v) {
  const dir = 'archive/releases/' + next.run
  return {
    ...next,
    previousHash: prior?.hash,
    releaseDigest: digest(dir),
    conditions: v.conditions,
    provenance: v.provenance,
    traceability: v.traceability,
    checks: Object.fromEntries(
      Object.entries(v.rows).map(([k, r]) => [
        k,
        { status: r.status, mode: r.mode, origin: r.origin, seal: r.seal },
      ]),
    ),
  }
}
function record(data) {
  save('publications', data)
}
module.exports = {
  refs,
  built,
  publication,
  entries,
  size,
  storage,
  policy,
  ledger,
  save,
  digest,
  evidence,
  record,
}
