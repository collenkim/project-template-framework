const { p, cp, ok, uid, now, git, safe, exists } = require('../shared/base.cjs')
const { targets, impact } = require('../harness/targets.cjs')
const { conflicts, preview, dependencies } = require('./coordination.cjs')
const S = require('./store.cjs'),
  merge = require('./merge.cjs')
function child(dir, cmd, opt = {}) {
  const args = [cmd, ...(opt.action ? [opt.action] : cmd === 'scope' ? ['check'] : [])]
  for (const [k, v] of Object.entries(opt)) {
    if (
      ['task', 'action', 'isolated', 'exclusive', 'requires', 'owner', 'require-approval'].includes(
        k,
      ) ||
      v === undefined
    )
      continue
    args.push('--' + k)
    if (v !== true) args.push(v)
  }
  const r = cp.spawnSync(process.execPath, [p.resolve(__dirname, '../../cli.cjs'), ...args], {
    cwd: safe(dir),
    encoding: 'utf8',
    windowsHide: true,
    maxBuffer: 16e6,
  })
  let data
  try {
    data = JSON.parse(
      (r.stdout || r.stderr)
        .trim()
        .split('\n')
        .find((l) => l.startsWith('{')),
    )
  } catch {
    ok(false, 'CHILD', dir, cmd, r.error?.message || r.stderr)
  }
  if (r.status !== 0)
    throw Object.assign(new Error(data.message || cmd + ' 검사 실패'), {
      code: data.code || data.reason || 'CHECK_FAILED',
      location: data.location || dir,
      expected: data.expected || 'PASS',
      actual: data.actual || data,
    })
  return data
}
function start(opt) {
  const publishKey = opt['require-approval']
    ? require('../harness/review.cjs').reviewerKey('--require-approval')
    : undefined
  S.root()
  const pub = S.revision(),
    base = S.commitOf(pub),
    id = 'T-' + uid(),
    requires = opt.requires?.split(',') || []
  ok(new Set(requires).size === requires.length, 'DEPENDENCY', id, '중복 없는 선행 작업', requires)
  const all = S.list()
  const plan = preview(opt, all)
  const { unavailable } = dependencies({ requires }, all)
  ok(!unavailable.length, 'DEPENDENCY', id, '유효한 선행 작업', unavailable)
  const blocked = plan.peers.filter((p) => p.collision && (opt.exclusive || p.exclusive))
  ok(!blocked.length, 'CONFLICT', id, '보호 범위와 겹치지 않는 작업', blocked)
  const path = S.tree(id, base)
  try {
    const { context, task, targets: selected, contexts } = child(path, 'task', opt)
    const { file } = context
    const record = {
      id,
      path,
      base,
      prior: S.priorId(pub),
      started: now(),
      state: 'ACTIVE',
      requires,
      request: opt.request,
      doc: opt.doc,
      file,
      field: opt.field,
      expectation: opt.expectation,
      inner: task,
      targets: selected,
      impact: impact(contexts),
      owner: opt.owner,
      publishKey,
      project: context.project,
      exclusive: opt.exclusive,
    }
    const graph = conflicts(record, all)
    return { ...S.save(record), graph }
  } catch (e) {
    S.removeTree(path, base)
    throw e
  }
}
function check(t) {
  const { waiting, overlaps, unavailable } = conflicts(t, S.list())
  ok(!unavailable.length, 'DEPENDENCY', t.id, '중단된 선행 작업 재검토', unavailable)
  ok(!waiting.length, 'DEPENDENCY', t.id, '선행 게시 완료', waiting)
  for (const id of t.requires) {
    const dep = S.load(id),
      head = S.commitOf(S.revision())
    ok(
      dep.ready?.commit && git('merge-base', dep.ready.commit, head) === dep.ready.commit,
      'DEPENDENCY',
      id,
      '선행 게시 커밋 포함',
      head,
    )
  }
  ok(!overlaps.length, 'CONFLICT', t.id, '같은 필드·기대값 작업 해결', overlaps)
}
function clean(t) {
  ok(
    t.commit && S.cleanTree(t.path) && git('-C', t.path, 'rev-parse', 'HEAD') === t.commit,
    'STALE',
    t.path,
    t.commit,
    '변경됨',
  )
  child(t.path, 'status', { artifact: t.artifact })
}
function prepare(t) {
  ok(['VERIFIED', 'READY_TO_PUBLISH'].includes(t.state), 'NOT_READY', t.id, 'task finish', t.state)
  clean(t)
  t.ready = undefined
  t.state = 'VERIFIED'
  const pub = S.revision(),
    prior = S.priorId(pub),
    current = S.commitOf(pub)
  const delta = merge.change(t, current)
  let { path, artifact, commit, verification } = t
  if (current !== t.base) {
    path = S.tree(t.id + '-' + uid(), current, 'integration')
    ;(t.integrations ??= []).push({ path, commit: current })
    S.save(t)
    commit = S.inside(path, () => merge.apply(t, delta))
    t.integrations.at(-1).commit = commit
    S.save(t)
    child(path, 'impact', { base: current })
    artifact = child(path, 'build').id
    verification = child(path, 'verify', { artifact, fresh: true }).run
  }
  ok(S.priorId(S.revision()) === prior, 'RACE', t.id, prior, '게시 변경')
  t.ready = { prior, initialHead: current, path, commit, artifact, verification, delta }
  t.state = 'READY_TO_PUBLISH'
  return S.save(t)
}
function close(t) {
  S.save(t)
  try {
    const ref = 'refs/project-docs/tasks/' + t.id
    const head = git('-C', t.path, 'rev-parse', 'HEAD')
    git('update-ref', ref, head)
    if (t.publication)
      git('update-ref', 'refs/project-docs/publications/' + t.publication, t.ready.commit)
    t.cleanup = [{ path: t.path, commit: t.commit || t.base }, ...(t.integrations || [])].map(
      ({ path, commit }) => ({ path, result: S.removeTree(path, commit) }),
    )
  } catch (e) {
    t.cleanup = { warning: e.message }
  }
  return S.save(t)
}
function publish(t, opt) {
  check(t)
  const a = t.ready
  ok(a && t.state === 'READY_TO_PUBLISH', 'NOT_READY', t.id, 'task prepare', t.state)
  ok(
    a.prior === S.priorId(S.revision()) &&
      (!opt['expected-publication'] || opt['expected-publication'] === a.prior),
    'RACE',
    t.id,
    'task prepare',
    a.prior,
  )
  clean(t)
  const review = require('./publication-review.cjs')
  if (opt.action === 'publication-review') {
    const current = child(a.path, 'status', { artifact: a.artifact })
    ok(current.run === a.verification, 'STALE', t.id, a.verification, current.run)
    return review.request(t)
  }
  const approval = review.authorize(t, opt)
  const rec = require('../publishing/publication.cjs').command('publish', {
    ...opt,
    reason: approval?.reason || opt.reason,
    approvedRun: approval ? a.verification : undefined,
    initialHead: a.initialHead,
    change: {
      ...a.delta[0],
      fields: a.delta,
      request: t.request,
      owner: t.owner,
      requires: t.requires,
      approval,
    },
    artifact: a.artifact,
    sourceRoot: a.path,
    'expected-publication': a.prior,
  })
  if (rec.status === 'PASS') {
    t.state = 'PUBLISHED'
    t.publication = rec.run
    close(t)
  } else {
    t.error = rec.error
    S.save(t)
  }
  return rec
}

function execute(t, cmd, opt) {
  const action = opt.action
  if (action === 'status' || action === 'resume') {
    const info = S.brief(t)
    if (!S.terminal(t)) {
      info.graph = conflicts(t, S.list())
      info.local = child(t.path, 'task', { action: 'status' })
      const transfer = t.transfers?.at(-1)
      if (transfer) info.changedSinceTransfer = transfer.digest !== info.local.scope?.digest
      if (info.recheck) info.current = 'STALE'
      else info.current = info.local.current
    }
    return info
  }
  if (
    t.owner &&
    cmd !== 'feedback' &&
    cmd !== 'scope' &&
    cmd !== 'status' &&
    cmd !== 'handoff' &&
    !(action === 'sync' && opt.preview)
  )
    ok(
      process.env.PROJECT_DOCS_ACTOR === t.owner,
      'OWNER',
      t.id,
      t.owner,
      process.env.PROJECT_DOCS_ACTOR || '담당자 지정 필요',
    )
  if (action === 'sync') return require('./sync.cjs').sync(t, opt)
  ok(!S.terminal(t), 'CLOSED', t.id, '열린 작업', t.state)
  if (action === 'transfer') {
    ok(t.owner && t.owner !== opt.to, 'OWNER', t.id, '다른 담당자에게 인계', opt.to)
    const scope = child(t.path, 'scope')
    ;(t.transfers ??= []).push({
      from: t.owner,
      to: opt.to,
      at: now(),
      reason: opt.reason,
      digest: scope.digest,
      changed: scope.changed,
    })
    t.owner = opt.to
    return S.save(t)
  }
  if (action === 'archive') {
    ok(S.cleanTree(t.path), 'DIRTY', t.path, '작업 커밋 후 보관', '편집 중')
    const dependents = S.list()
      .filter((u) => !S.terminal(u) && u.requires.includes(t.id))
      .map((u) => u.id)
    ok(!dependents.length, 'DEPENDENCY', t.id, '선행 작업으로 사용되지 않음', dependents)
    child(t.path, 'scope')
    t.commit = git('-C', t.path, 'rev-parse', 'HEAD')
    const ref = 'refs/project-docs/tasks/' + t.id
    git('update-ref', ref, t.commit)
    t.archived = { at: now(), reason: opt.reason, ref }
    t.state = 'ARCHIVED'
    return close(t)
  }
  if (action === 'cancel') {
    t.state = 'CANCELLED'
    return close(t)
  }
  if (cmd === 'publish' || action === 'publication-review') return publish(t, opt)
  if (action === 'prepare') {
    check(t)
    return prepare(t)
  }
  if (['commit', 'review', 'authorize'].includes(action))
    ok(t.state === 'ACTIVE', 'CLOSED', t.id, '편집 중', t.state)
  if (action === 'commit') {
    const { changed, unchanged } = child(t.path, 'scope')
    ok(!unchanged?.length, 'NO_CHANGE', t.id, '지정한 모든 값 변경', unchanged)
    ok(
      targets(t).every((x) => changed.includes(x.file)),
      'NO_CHANGE',
      targets(t),
      '원본 변경',
      changed,
    )
    git('-C', t.path, 'add', '--', ...changed)
    git('-C', t.path, 'commit', '-qm', t.request, '--', ...changed)
    t.commit = git('-C', t.path, 'rev-parse', 'HEAD')
    return S.save(t)
  }
  if (action === 'finish') {
    const local = child(t.path, 'task', { action: 'status' })
    ok(local.task === t.inner, 'TASK_ID', t.path, t.inner, local.task)
    t.commit = git('-C', t.path, 'rev-parse', 'HEAD')
    merge.change(t, t.base)
    const result = local.state === 'FINISHED' ? local : child(t.path, cmd, opt)
    ok(
      result.confirmed &&
        result.events.findLast((e) => e.cmd === 'verify')?.artifact === opt.artifact,
      'STALE',
      t.id,
      '검증 후보',
      opt.artifact,
    )
    t.artifact = opt.artifact
    t.verification = result.confirmed
    t.state = 'VERIFIED'
    S.save(t)
    check(t)
    return prepare(t)
  }
  const data = child(t.path, cmd, opt)
  if (cmd === 'status' && opt.trace)
    data.publication = require('../publishing/publication.cjs').reference(data.artifact, data.run)
  if (['handoff', 'feedback', 'scope', 'status'].includes(cmd) || opt.preview) return data
  if (cmd === 'build') t.artifact = data.id
  if (cmd === 'verify') t.verification = data.run
  S.save(t)
  return data
}
function run(cmd, opt) {
  if (opt.isolated) return S.locked('registry', () => start(opt))
  if (opt.action === 'list')
    return opt['idle-days'] !== undefined
      ? S.idle(S.list(), Number(opt['idle-days']))
      : S.list().map(S.brief)
  if (cmd === 'conflicts') {
    const all = S.list()
    if (opt.doc) return preview(opt, all)
    return all.filter((t) => !S.terminal(t)).map((t) => conflicts(t, all))
  }
  const runTask = () =>
    S.locked(opt.task, () => {
      const t = S.load(opt.task)
      try {
        if (!['status', 'resume'].includes(opt.action)) delete t.error
        return execute(t, cmd, opt)
      } catch (e) {
        if (
          !(opt.preview && cmd === 'verify') &&
          e.code !== 'OWNER' &&
          !S.terminal(t) &&
          !['status', 'resume'].includes(opt.action)
        ) {
          t.error = { code: e.code, message: e.message, location: e.location }
          S.save(t)
        }
        throw e
      }
    })
  // 충돌 대조와 작업 종료 사이에 다른 사용자가 겹친 범위를 등록할 수 없게 한다.
  if (cmd === 'publish' || ['archive', 'cancel'].includes(opt.action))
    return S.locked('registry', runTask)
  return runTask()
}
module.exports = { run, conflicts }
