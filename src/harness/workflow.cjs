const { fs, git, read, exists, sha, ok, uid, safe, now, p } = require('../shared/base.cjs')
const trust = require('../shared/trust.cjs')
const { model } = require('../project/model.cjs')
const { context } = require('./context.cjs')
const { snapshot, inspect, guard, masked, challenge, authorize } = require('./scope.cjs')
const { record, feedback } = require('./feedback.cjs')
const { report, candidate } = require('../generation/site.cjs')
const { baseline } = require('../generation/impact.cjs')
const { verified } = require('../verification/runner.cjs')
const pointer = () => git('rev-parse', '--git-path', 'project-docs/task.json')
const head = () => git('rev-parse', 'HEAD')
const key = 'task/latest'
function load() {
  if (!exists('.git')) return
  const f = pointer()
  return exists(f) ? trust.load(f, key) : undefined
}
function save(t) {
  const signed = trust.signed(key, t)
  // 상태 전체를 이벤트마다 누적하지 않는다. 현재 상태 원본은 Git 관리 폴더에 둔다.
  const last = t.events.at(-1)
  trust.save(safe('history/tasks/' + t.id + '/latest.json'), 'task/summary/' + t.id, {
    id: t.id,
    state: t.state,
    started: t.started,
    ended: t.ended,
    doc: t.context.id,
    field: t.field,
    commit: t.commit,
    run: last?.run,
    status: last?.status,
  })
  trust.atomic(pointer(), signed)
}
function start(opt) {
  ok(
    !git('status', '--porcelain', '--', 'docs.yaml', 'docs.lock', 'extensions', 'tests'),
    'PREEXISTING',
    '검사 기준',
    '커밋',
    '기존 변경 보존',
  )
  const m = model(),
    details = context(m, opt.doc),
    before = snapshot()
  ok(
    !['id', 'kind', 'status', 'refs', 'file'].includes(opt.field.split('.')[0]),
    'FIELD',
    details.file,
    '업무 필드',
    opt.field,
  )
  ok(
    !git(
      'status',
      '--porcelain',
      '--',
      details.file,
      'docs.yaml',
      'docs.lock',
      'extensions',
      'tests',
    ),
    'PREEXISTING',
    details.file,
    '대상과 검사 기준은 커밋 후 시작',
    '기존 변경 보존',
  )
  ok(
    !/^(?:.*\.)?(__proto__|constructor|prototype)$/.test(opt.field),
    'FIELD',
    details.file,
    '업무 필드',
    opt.field,
  )
  const t = {
    id: uid(),
    started: now(),
    commit: head(),
    request: opt.request,
    context: details,
    field: opt.field,
    masked: masked(details.file, opt.field),
    before,
    events: [],
    state: 'ACTIVE',
  }
  if (opt.expectation) {
    const path = safe(opt.expectation)
    ok(
      /^tests\/.+\.json$/.test(path) &&
        before[path] &&
        Object.values(m.checks).some((c) => c.inputs.includes(path)),
      'EXPECTATION',
      path,
      '등록된 JSON 검사 입력',
      path,
    )
    const pub = process.env.PROJECT_DOCS_REVIEW_PUBLIC_KEY
    ok(pub && p.isAbsolute(pub) && exists(pub), 'REVIEW_KEY', path, '검토자 공개키 경로', '누락')
    const reviewer = require('node:crypto').createPublicKey(read(pub))
    ok(
      reviewer.asymmetricKeyType === 'ed25519',
      'REVIEW_KEY',
      path,
      'Ed25519',
      reviewer.asymmetricKeyType,
    )
    t.publicKey = reviewer.export({ type: 'spki', format: 'pem' })
    t.expectation = path
  }
  t.baseline = baseline(m).id
  save(t)
  return summary(t)
}
function summary(t) {
  let scope,
    current = 'NOT_RUN',
    reason = '검증 전',
    confirmed
  const last = t.events.findLast((e) => e.cmd === 'verify')
  try {
    scope = inspect(t)
    if (scope.violations.length) {
      current = 'FAIL'
      reason = 'SCOPE'
    } else if (last) {
      if (scope.digest !== last.digest) {
        current = 'STALE'
        reason = '입력 변경'
      } else if (last.status !== 'PASS' || !last.full) {
        current = last.status === 'PASS' ? 'NOT_RUN' : last.status
        reason = last.code || '부분 검사'
      } else {
        guard(t)
        const m = model(),
          a = candidate(last.artifact, m)
        ok(a.commit === head(), 'STALE', 'HEAD', a.commit, head())
        const v = verified(m, last.artifact, a)
        ok(v.run === last.run, 'STALE', '검증 실행', last.run, v.run)
        current = 'PASS'
        reason = '전체 증거 대조'
        confirmed = v.run
      }
    }
  } catch (e) {
    current = e.code === 'STALE' ? 'STALE' : 'NOT_RUN'
    reason = e.code || '입력 확인 불가'
  }
  return {
    task: t.id,
    project: t.context.project,
    request: t.request,
    state: t.state,
    base: t.commit,
    baseline: t.baseline,
    context: t.context,
    field: t.field,
    scope,
    current,
    reason,
    confirmed,
    feedback: feedback(t),
    events: t.events,
    approval: t.approval?.run,
  }
}
function ensure(t, cmd) {
  if (t?.state !== 'ACTIVE') return
  ok(
    !['upgrade', 'lock', 'approve-cases', 'adopt-local'].includes(cmd),
    'SCOPE',
    cmd,
    '작업 중 검사 기준 고정',
    cmd,
  )
  return guard(t)
}
function handle(cmd, opt, t) {
  if (cmd === 'context') {
    ensure(t, cmd)
    return context(model(), opt.doc)
  }
  if (cmd === 'task' && opt.action === 'start') {
    ok(t?.state !== 'ACTIVE', 'ACTIVE', cmd, '기존 작업 완료', t?.id)
    return start(opt)
  }
  ok(t, 'NO_TASK', cmd, 'task start', '없음')
  if (cmd === 'feedback') return feedback(t)
  if (cmd === 'handoff') {
    const data = summary(t),
      dir = safe('review/tasks/' + t.id)
    report(dir, '작업 인계', data)
    return { ...data, dir }
  }
  if (cmd === 'scope') return guard(t)
  if (opt.action === 'status') return summary(t)
  ok(t.state === 'ACTIVE', 'CLOSED', t.id, '진행 중인 작업', t.state)
  if (opt.action === 'resume') {
    const data = summary(t)
    if (data.current !== 'PASS' && data.reason !== '검증 전') process.exitCode = 1
    return data
  }
  if (opt.action === 'review') return challenge(t, inspect(t))
  if (opt.action === 'authorize') {
    authorize(t, inspect(t), opt.approval)
    save(t)
    return { task: t.id, status: 'PASS', digest: t.approval.digest }
  }
  if (opt.action === 'cancel') {
    ok(inspect(t).changed.length === 0, 'SCOPE', t.id, '시작 당시 파일 상태', '변경 검토 필요')
    t.state = 'CANCELLED'
  } else {
    const s = guard(t),
      last = t.events.findLast((e) => e.cmd === 'verify')
    ok(
      s.changed.includes(t.context.file) &&
        last?.artifact === opt.artifact &&
        summary(t).current === 'PASS',
      'UNVERIFIED',
      opt.artifact,
      '현재 작업의 변경 및 전체 검증',
      '미충족',
    )
    ok(
      !git('status', '--porcelain', '--untracked-files=all'),
      'DIRTY',
      'git',
      '커밋된 원본',
      '미커밋',
    )
    t.state = 'FINISHED'
  }
  t.ended = now()
  save(t)
  return handle('handoff', {}, t)
}
async function dispatch(cmd, opt, execute) {
  const t = load()
  if (['context', 'task', 'feedback', 'scope', 'handoff'].includes(cmd)) return handle(cmd, opt, t)
  if (t?.state !== 'ACTIVE' || ['check-local', 'recover'].includes(cmd)) return execute()
  let s, out
  try {
    s = ensure(t, cmd)
    if (cmd === 'publish') ok(false, 'TASK_ACTIVE', t.id, 'task finish 후 별도 게시', '진행 중')
    out = await execute()
    return out
  } catch (e) {
    out = { status: 'FAIL', code: e.code || 'ERROR', location: e.location }
    throw e
  } finally {
    record(t, s || {}, cmd, opt, out || {})
    save(t)
  }
}
module.exports = { dispatch, load, ensure, handle }
