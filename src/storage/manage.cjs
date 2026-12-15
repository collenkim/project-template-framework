const { ok, exists, safe, now, git, sha, json, read, parse } = require('../shared/base.cjs')
const trust = require('../shared/trust.cjs'),
  S = require('../tasks/store.cjs')
const { entries, record, ledger, storage, policy } = require('./inventory.cjs')
const { cleanup } = require('./cleanup.cjs')
function afterPublish(c) {
  if (!policy(c).auto) return { status: 'EXCLUDED', reason: '자동 정리 해제' }
  const { bytes, items, remainingExcess } = cleanup(c, true)
  return { status: 'PASS', bytes, count: items.length, remainingExcess }
}
function decisions() {
  const out = []
  for (const f of Object.keys(require('../project/model.cjs').inputs()).filter(
    (x) => x.startsWith('decisions/') && !/\.form$|\.gitkeep$/.test(x),
  )) {
    const { id, status, basis, reason, related, date } = parse(read(f), f)
    out.push({
      id,
      status,
      basis,
      reason,
      related,
      file: f,
      date: date || git('log', '-1', '--format=%cI', '--', f) || '미커밋',
    })
  }
  return out
}
function migrate(opt) {
  const f = safe('history/migration.json'),
    old = exists(f) ? trust.load(f, 'migration') : null
  const pub = S.revision()
  if (pub) require('../publishing/release.cjs').unpack(pub)
  const current = {
    publication: S.priorId(pub),
    lock: sha(json('docs.lock')),
    legacy: entries('archive/releases', /^\d+-[a-f0-9]{8}$/).filter(
      (d) => !json(safe(d + '/manifest.json')).metadata.runtime,
    ),
  }
  if (opt.rollback) {
    ok(
      old?.active && old.publication === current.publication && old.lock === current.lock,
      'CONFLICT',
      f,
      '전환 당시 게시와 잠금 유지',
      current,
    )
    trust.save(f, 'migration', { ...old, active: false, rolledBack: now() })
    return { status: 'PASS', active: false }
  }
  if (opt.apply) {
    ok(!old?.active, 'CONFLICT', f, '전환 미적용', '이미 등록')
    trust.save(f, 'migration', { ...current, at: now(), active: true })
  }
  return {
    ...current,
    active: !!opt.apply || !!old?.active,
    policy: '이전 자료 보호 · 원본과 잠금 변경 없음',
  }
}
function published() {
  return ledger('publications').map(({ run, at, commit, task, decision }) => ({
    run,
    at,
    commit,
    task,
    ...(decision || { reason: '이전 게시 기록 · 사유 없음' }),
  }))
}
function run(cmd, opt) {
  const c = require('../project/setup.cjs').config()
  if (cmd === 'storage') return storage(c)
  if (cmd === 'failures') return require('./lifecycle.cjs').failures()
  if (cmd === 'decisions') return opt.published ? published() : decisions()
  if (cmd === 'history') return ledger('publications')
  if (cmd === 'dashboard') return require('./dashboard.cjs').dashboard(c, decisions, published)
  const unlock = require('../publishing/publication.cjs').acquire()
  try {
    if (cmd === 'compact') return require('./compact.cjs').compact(c, !!opt.apply)
    if (cmd === 'resolve-failure') return require('./lifecycle.cjs').resolve(opt.run, opt.reason)
    return cmd === 'cleanup' ? cleanup(c, !!opt.apply) : migrate(opt)
  } finally {
    unlock()
  }
}
module.exports = { run, record, afterPublish }
