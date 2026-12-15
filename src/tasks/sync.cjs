const { git, ok, exists, safe, now, uid } = require('../shared/base.cjs')
const S = require('./store.cjs')
const { acquire } = require('../publishing/publication.cjs')
const { handoff } = require('../publishing/release.cjs')

// 게시 경로를 잠근 상태에서 현재 게시본만 반영한다. 브랜치를 전환하거나 강제 갱신하지 않는다.
function preflight(t) {
  const pub = S.revision()
  ok(
    t.state === 'PUBLISHED' &&
      pub?.task === t.id &&
      pub.run === t.publication &&
      pub.commit === t.ready?.commit,
    'NOT_CURRENT',
    t.id,
    '현재 게시된 작업',
    pub?.task,
  )
  for (const path of ['dist/transaction.json', 'dist/cleanup.json'])
    ok(!exists(safe(path)), 'RECOVERY_REQUIRED', path, '복구 완료', '진행 중')
  ok(
    require('../harness/workflow.cjs').load()?.state !== 'ACTIVE',
    'TASK_ACTIVE',
    'master',
    '일반 작업 종료',
    '작업 중',
  )
  const branch = git('branch', '--show-current')
  ok(branch === 'master', 'BRANCH', '현재 브랜치', 'master', branch)
  const status = git('status', '--porcelain', '--untracked-files=all')
  ok(!status, 'DIRTY', branch, '변경 없는 브랜치', status)
  for (const name of [
    'MERGE_HEAD',
    'rebase-apply',
    'rebase-merge',
    'CHERRY_PICK_HEAD',
    'REVERT_HEAD',
  ]) {
    ok(
      !exists(git('rev-parse', '--git-path', name)),
      'GIT_BUSY',
      branch,
      '진행 중인 Git 작업 없음',
      name,
    )
  }
  const from = git('rev-parse', 'HEAD'),
    to = pub.commit
  ok(git('merge-base', from, to) === from, 'DIVERGED', branch, '빨리 감기 가능', { from, to })
  return { branch, from, to, publication: pub.run, task: t.id }
}
function sync(t, opt) {
  const unlock = acquire()
  try {
    const plan = preflight(t)
    const files = git(
      '-c',
      'core.quotepath=false',
      'diff',
      '--name-status',
      plan.from,
      plan.to,
      '--',
    )
      .split('\n')
      .filter(Boolean)
    if (opt.preview) return { ...plan, files, applied: false }
    const proof = handoff(S.revision(), uid() + '-sync')
    const current = preflight(t)
    ok(current.from === plan.from && current.to === plan.to, 'RACE', 'master', plan, current)
    if (plan.from !== plan.to)
      git('merge', '--ff-only', '--no-overwrite-ignore', '--no-autostash', plan.to)
    ok(git('rev-parse', 'HEAD') === plan.to, 'RACE', 'HEAD', plan.to, '변경')
    t.sync = { ...plan, at: now(), hash: proof.hash }
    S.save(t)
    return { ...t.sync, files, applied: plan.from !== plan.to }
  } finally {
    unlock()
  }
}
module.exports = { sync }
