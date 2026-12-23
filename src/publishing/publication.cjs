const { fs, p, cp, sha, now, uid, ok, safe, exists, json, git } = require('../shared/base.cjs')
const { model } = require('../project/model.cjs')
const { candidate, inspect, report } = require('../generation/site.cjs')
const { verified } = require('../verification/runner.cjs')
const trust = require('../shared/trust.cjs')
const { target, freeze, unpack, handoff } = require('./release.cjs')
const state = 'dist/published.json',
  journal = 'dist/transaction.json'
const revision = () => (exists(safe(state)) ? trust.load(state, 'publication') : null)
function reference(id, verification) {
  const current = revision()
  if (!current) return null
  const { run, artifact, commit, verify } = current
  return { run, artifact, commit, verify, matches: artifact === id && verify === verification }
}
function clean(id) {
  const task = require('../harness/workflow.cjs')
  task.ensure(task.load(), 'publish')
  const m = model(),
    a = candidate(id, m)
  ok(
    a.commit &&
      git('rev-parse', 'HEAD') === a.commit &&
      !git('status', '--porcelain', '--untracked-files=all'),
    'DIRTY',
    id,
    '커밋과 동일한 입력',
    a.commit,
  )
  const tracked = new Set(git('-c', 'core.quotepath=false', 'ls-files').split('\n'))
  for (const f in a.paths) ok(tracked.has(f), 'UNTRACKED', f, '추적 파일', f)
  return { m, a, v: verified(m, id, a) }
}
function acquire() {
  // OS가 프로세스 종료 시 잠금을 해제한다. 미완료 작업은 별도 저널에서 찾는다.
  fs.mkdirSync(safe('dist'), { recursive: true })
  const { DatabaseSync } = require('node:sqlite')
  const db = new DatabaseSync(safe('dist/publication.sqlite'))
  try {
    db.exec('BEGIN IMMEDIATE')
  } catch (e) {
    db.close()
    if (e.errcode === 5) ok(false, 'BUSY', target, '단독 게시', '사용 중')
    throw e
  }
  return () => db.close()
}
function compare(prior, expected) {
  ok(
    expected === undefined || expected === (prior?.run || 'none'),
    'RACE',
    target,
    expected,
    prior?.run || 'none',
  )
  ok(sha(prior) === sha(revision()), 'RACE', target, prior, revision())
}
function advance(tx, phase) {
  tx.phase = phase
  trust.save(journal, 'transaction', tx)
}
function recover(run) {
  const { prior, next, phase, receipt } = trust.load(safe(journal), 'transaction')
  const active = revision(),
    old = safe('archive/' + next.run)
  // 상태가 이미 기록됐다면 검증된 새 게시를 유지한다.
  if (sha(active) === sha(next)) {
    const check = handoff(next, run + '-committed')
    if (receipt) require('../storage/inventory.cjs').record(receipt)
    fs.unlinkSync(journal)
    return { ...check, phase, action: '커밋된 게시 유지' }
  }
  ok(sha(prior) === sha(active), 'RACE', target, prior, active)
  const rejected = safe('dist/rejected-' + next.run)
  // 이전 경로가 이미 복원됐다면 다시 이동하지 않는다.
  if (exists(safe(target)) && (!prior || exists(old))) fs.renameSync(target, rejected)
  if (prior && exists(old)) fs.renameSync(old, target)
  const result = prior
    ? handoff(prior, run + '-restore')
    : { status: 'PASS', action: '첫 게시 노출 해제' }
  if (!prior) ok(!exists(target), 'RECOVERY', target, '노출 없음', '경로 남음')
  fs.unlinkSync(journal)
  return { action: '직전 게시 복구', ...result, phase }
}
function adopt(opt, run) {
  // 이전 CLI가 검증한, 현재 커밋에 해당하는 로컬 게시만 한 번 가져온다.
  const raw = json(safe(state)),
    id = raw.artifact
  ok(
    !raw.proof && /^[a-f0-9]{24}$/.test(id) && typeof opt.tool === 'string',
    'ADOPT',
    state,
    '서명 전 게시와 --tool',
    id,
  )
  const a = json(safe('dist/candidates/' + id + '/manifest.json'))
  ok(
    sha(a).slice(0, 24) === id &&
      sha(a.files) === raw.hash &&
      a.commit === git('rev-parse', 'HEAD') &&
      !git('status', '--porcelain'),
    'ADOPT',
    state,
    '이전 커밋과 동일한 상태',
    id,
  )
  const root = p.resolve(opt.tool)
  const next = freeze(run, a, root)
  const previous = cp.spawnSync(
    process.execPath,
    [p.join(root, 'cli.cjs'), 'status', '--artifact', id],
    { encoding: 'utf8', windowsHide: true },
  )
  ok(
    previous.status === 0 && JSON.parse(previous.stdout).status === 'PASS',
    'ADOPT',
    id,
    '이전 CLI 현재성 통과',
    previous.stdout,
  )
  const check = handoff(next, run)
  trust.save(state, 'publication', next)
  return { previous: raw, publication: next, handoff: check }
}
function command(cmd, opt) {
  const run = uid(),
    rec = { cmd, run, started: now(), target, status: 'FAIL' }
  let release,
    releaseCandidate,
    own = false
  try {
    if (cmd === 'publish') ok(opt.target === 'local', 'TARGET', '--target', 'local', opt.target)
    const prior = cmd === 'adopt-local' ? null : revision()
    release = acquire()
    ok(
      !exists(safe('dist/cleanup.json')),
      'RECOVERY_REQUIRED',
      'dist/cleanup.json',
      'cleanup --apply',
      '중단된 정리',
    )
    if (cmd === 'recover') {
      rec.recovery = exists(safe(journal))
        ? recover(run)
        : { status: 'PASS', action: '미완료 게시 없음' }
    } else {
      ok(
        !exists(safe(journal)),
        'RECOVERY_REQUIRED',
        journal,
        'project-docs recover',
        '중단된 작업',
      )
      if (cmd === 'adopt-local') Object.assign(rec, adopt(opt, run))
      else {
        compare(prior, opt['expected-publication'])
        rec.prior = prior
        if (cmd === 'check-local') {
          ok(prior, 'NOT_PUBLISHED', target, '게시 기록', '없음')
          rec.artifact = prior.artifact
          rec.handoff = handoff(prior, run)
        } else {
          const source = opt.sourceRoot || '.'
          if (prior?.task && !opt.task)
            ok(
              git('merge-base', prior.commit, 'HEAD') === prior.commit,
              'CONFLICT',
              prior.commit,
              '게시 커밋 포함',
              '선택 작업 유실 위험',
            )
          if (opt.task && !prior)
            ok(
              opt.initialHead === git('rev-parse', 'HEAD'),
              'RACE',
              'HEAD',
              opt.initialHead,
              '변경됨',
            )
          const confirm = (id) => {
            const result =
              source === '.'
                ? clean(id)
                : require('../tasks/store.cjs').inside(source, () => clean(id))
            if (opt.approvedRun)
              ok(result.v.run === opt.approvedRun, 'STALE', id, opt.approvedRun, result.v.run)
            return result
          }
          const id = opt.artifact
          const lock = () => require('../verification/activity.cjs').acquire(id)
          releaseCandidate = source === '.' ? lock() : require('../tasks/store.cjs').inside(source, lock)
          const { m, a, v } = confirm(id)
          Object.assign(rec, { artifact: id, project: m.c.project, verify: v.run })
          ok(!!prior === exists(safe(target)), 'PREVIOUS', target, '이전 기록과 일치', prior)
          if (prior) inspect(target, unpack(prior).manifest)
          const next = freeze(run, a, undefined, source, {
              task: opt.task,
              verify: v.run,
              previous: prior?.run,
              at: now(),
            }),
            stage = safe('dist/stage-' + run),
            old = safe('archive/' + run)
          fs.cpSync(source + '/dist/candidates/' + id + '/site', stage, { recursive: true })
          inspect(stage, a)
          confirm(id)
          compare(prior, opt['expected-publication'])
          const retention = require('../storage/manage.cjs')
          const receipt = require('../storage/inventory.cjs').publication(next, prior, v)
          const adopted = Object.values(m.pending)
            .filter(
              (d) =>
                d.status === 'adopted' &&
                (!opt.change ||
                  (opt.change.fields || [opt.change]).some((item) => d.related.includes(item.doc))),
            )
            .map(({ id, basis, date, file }) => ({ id, basis, date, file }))
          receipt.decision = {
            reason: opt.reason || opt.change?.request || git('log', '-1', '--format=%s', a.commit),
            change: opt.change,
            adopted,
          }
          const tx = { prior, next, receipt }
          advance(tx, 'PREPARED')
          own = true
          if (prior) fs.renameSync(target, old)
          advance(tx, 'BACKED_UP')
          fs.renameSync(stage, target)
          advance(tx, 'EXPOSED')
          rec.handoff = handoff(next, run)
          confirm(id)
          compare(prior, opt['expected-publication'])
          advance(tx, 'CHECKED')
          trust.save(state, 'publication', next)
          retention.record(receipt)
          rec.publication = next
          fs.unlinkSync(journal)
          own = false
          try {
            rec.cleanup = retention.afterPublish(m.c)
          } catch (e) {
            rec.cleanup = { status: 'NOT_RUN', reason: e.message }
          }
        }
      }
    }
    rec.status = 'PASS'
  } catch (e) {
    rec.error = { code: e.code || 'ERROR', message: e.message }
    if (own)
      try {
        rec.recovery = recover(run)
      } catch (err) {
        rec.recovery = { status: 'FAIL', reason: err.message }
      }
    process.exitCode = 1
  } finally {
    rec.ended = now()
    // 성공한 상태 재확인은 최신 기록 하나만 유지한다.
    const dir =
      cmd === 'check-local' && rec.status === 'PASS' ? 'history/local-latest' : 'history/' + run
    try {
      report(dir, '게시와 실제 경로 확인', rec)
      if (cmd === 'publish' && rec.status === 'PASS' && rec.publication) {
        const { digest, record } = require('../storage/inventory.cjs')
        const file = safe('history/publications/' + run + '.json')
        const entry = trust.load(file, 'publications/' + run)
        if (fs.readdirSync(dir).length === 2) record({ ...entry, reportDigest: digest(dir) })
      }
    } finally {
      releaseCandidate?.()
      release?.()
    }
  }
  return rec
}
module.exports = { command, acquire, reference }
