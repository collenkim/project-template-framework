const { p, cp, ok, uid, now, git, safe, exists } = require('../shared/base.cjs')
const S = require('./store.cjs'),
  merge = require('./merge.cjs')
function child(dir, cmd, opt = {}) {
  const args = [cmd, ...(opt.action ? [opt.action] : cmd === 'scope' ? ['check'] : [])]
  for (const [k, v] of Object.entries(opt)) {
    if (['task', 'action', 'isolated', 'requires'].includes(k) || v === undefined) continue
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
  S.root()
  const pub = S.revision(),
    base = S.commitOf(pub),
    id = 'T-' + uid(),
    requires = opt.requires?.split(',') || []
  for (const r of requires)
    ok(!['CANCELLED', 'ARCHIVED'].includes(S.load(r).state), 'DEPENDENCY', r, '유효한 작업', '취소')
  const path = S.tree(id, base)
  try {
    const { context, task } = child(path, 'task', opt)
    const { direct, indirect, sources, checks, file } = context
    return S.save({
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
      impact: { direct, indirect, sources, checks },
    })
  } catch (e) {
    S.removeTree(path, base)
    throw e
  }
}
function conflicts(t, all) {
  const other = all.filter((u) => !S.terminal(u) && u.id !== t.id)
  return {
    task: t.id,
    waiting: t.requires.filter((id) => S.load(id).state !== 'PUBLISHED'),
    overlaps: other
      .filter(
        (u) =>
          (t.doc === u.doc && u.field === t.field) ||
          (t.expectation && u.expectation === t.expectation),
      )
      .map((u) => u.id),
    related: other
      .filter((u) =>
        [t.doc, ...t.impact.direct, ...t.impact.indirect, ...t.impact.sources].includes(u.doc),
      )
      .map((u) => u.id),
  }
}
function check(t) {
  const { waiting, overlaps } = conflicts(t, S.list())
  ok(!waiting.length, 'DEPENDENCY', t.id, '선행 게시 완료', waiting)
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
  const rec = require('../publishing/publication.cjs').command('publish', {
    ...opt,
    initialHead: a.initialHead,
    change: { doc: t.doc, field: t.field, ...a.delta, request: t.request },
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
      info.local = child(t.path, 'task', { action: 'status' })
      if (info.recheck) info.current = 'STALE'
      else info.current = info.local.current
    }
    return info
  }
  ok(!S.terminal(t), 'CLOSED', t.id, '열린 작업', t.state)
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
  if (cmd === 'publish') return publish(t, opt)
  if (action === 'prepare') {
    check(t)
    return prepare(t)
  }
  if (['commit', 'review', 'authorize'].includes(action))
    ok(t.state === 'ACTIVE', 'CLOSED', t.id, '편집 중', t.state)
  if (action === 'commit') {
    const { changed } = child(t.path, 'scope')
    ok(changed.includes(t.file), 'NO_CHANGE', t.file, '원본 변경', changed)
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
    return all.filter((t) => !S.terminal(t)).map((t) => conflicts(t, all))
  }
  return S.locked(opt.task, () => {
    const t = S.load(opt.task)
    try {
      if (!['status', 'resume'].includes(opt.action)) delete t.error
      return execute(t, cmd, opt)
    } catch (e) {
      if (!S.terminal(t) && !['status', 'resume'].includes(opt.action)) {
        t.error = { code: e.code, message: e.message, location: e.location }
        S.save(t)
      }
      throw e
    }
  })
}
module.exports = { run, conflicts }
