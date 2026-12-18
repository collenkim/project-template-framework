const { exists, git, ok, safe, now, sha, write } = require('../shared/base.cjs')
const S = require('../tasks/store.cjs')
const workflow = require('../harness/workflow.cjs')
const { conflicts } = require('../tasks/coordination.cjs')
const { model } = require('../project/model.cjs')
const { verified } = require('../verification/runner.cjs')
const { candidate, inspect } = require('../generation/site.cjs')
const { unpack, target } = require('../publishing/release.cjs')
const { storage, policy } = require('./inventory.cjs')
const { failures } = require('./lifecycle.cjs')
const { render } = require('../generation/dashboard.cjs')

// 화면 갱신은 원본과 증거를 대조하기만 한다. 검증이나 게시를 실행하지 않는다.
function review(t) {
  try {
    const local = S.inside(t.path, () => {
      const inner = workflow.load()
      ok(inner?.id === t.inner, 'TASK_ID', t.path, t.inner, inner?.id)
      return workflow.handle('task', { action: 'status' }, inner)
    })
    let current = local.current,
      reason = local.reason
    if (t.ready) {
      ok(
        local.confirmed === t.verification && current === 'PASS',
        'STALE',
        t.path,
        '검증 시점과 일치',
        reason,
      )
      for (const tree of [t, ...(t.path === t.ready.path ? [] : [t.ready])]) {
        ok(
          S.cleanTree(tree.path) && git('-C', tree.path, 'rev-parse', 'HEAD') === tree.commit,
          'STALE',
          tree.path,
          tree.commit,
          '원본 변경',
        )
      }
      if (t.path !== t.ready.path)
        S.inside(t.ready.path, () => {
          const m = model(),
            a = candidate(t.ready.artifact, m)
          ok(
            a.commit === t.ready.commit &&
              verified(m, t.ready.artifact, a).run === t.ready.verification,
            'STALE',
            t.id,
            '통합 검증 근거',
            '변경',
          )
        })
    }
    const transfer = t.transfers?.at(-1)
    return {
      current,
      reason,
      changed: local.scope?.changed,
      unchanged: local.scope?.unchanged,
      changedSinceTransfer: transfer ? transfer.digest !== local.scope?.digest : undefined,
    }
  } catch (e) {
    return { current: e.code === 'STALE' ? 'STALE' : 'NOT_RUN', reason: e.code || '원본 확인 불가' }
  }
}
function describe(t, all, old, recovery, integrity) {
  const row = S.brief(t),
    graph = conflicts(t, all),
    proof = review(t)
  let stage = 'editing',
    next = '편집 후 범위를 확인하세요.',
    command = 'scope check'
  if (recovery.length || integrity.status === 'FAIL') {
    stage = 'blocked'
    next = '게시 경로와 복구 기록을 확인하세요.'
    command = 'task status'
  } else if (graph.unavailable.length) {
    stage = 'blocked'
    next =
      '취소되거나 보관된 선행 작업이 있습니다. 변경을 보존하고 선행 관계를 다시 지정해 시작하세요.'
    command = 'task status'
  } else if (graph.overlaps.length) {
    stage = 'conflict'
    next = '같은 필드 또는 기대값을 수정하는 작업과 조율하세요.'
    command = 'task status'
  } else if (graph.waiting.length) {
    stage = 'waiting'
    next = '선행 작업이 게시되어야 합니다.'
    command = 'task status'
  } else if (
    proof.current === 'FAIL' ||
    (t.ready && proof.current !== 'PASS') ||
    proof.current === 'STALE' ||
    (proof.current === 'NOT_RUN' && proof.reason !== '검증 전' && proof.reason !== '부분 검사')
  ) {
    stage = 'blocked'
    next = '원본과 검증 근거를 다시 확인하세요.'
    command = 'task status'
  } else if (row.recheck && t.state !== 'ACTIVE') {
    stage = 'stale'
    next = '새 게시 기준에 맞춰 통합 검증하세요.'
    command = 'task prepare'
  } else if (t.state === 'READY_TO_PUBLISH' && proof.current === 'PASS') {
    stage = 'ready'
    next = t.publishKey
      ? '현재 게시 후보에 대한 검토자 서명을 받으세요.'
      : '승인 후 선택 게시할 수 있습니다.'
    command = t.publishKey ? 'task publication-review' : 'publish'
  } else if (t.state === 'VERIFIED') {
    stage = 'stale'
    next = '통합 후보를 다시 준비하세요.'
    command = 'task prepare'
  } else if (proof.current === 'PASS') {
    next = '전체 검사 결과를 검토하고 작업을 완료하세요.'
    command = 'task finish'
  }
  const suffix =
    command === 'publish'
      ? ' --target local'
      : command === 'task finish'
        ? ' --artifact ' + row.artifact
        : ''
  return {
    ...row,
    proof,
    graph,
    stage,
    next,
    idle: old.has(t.id),
    command: 'project-docs ' + command + ' --task ' + t.id + suffix,
  }
}
function publication(pub) {
  if (!pub)
    return exists(safe(target))
      ? { status: 'FAIL', reason: '게시 기록 없음' }
      : { status: 'NOT_RUN', reason: '첫 게시 전' }
  try {
    const { manifest } = unpack(pub)
    inspect(safe(target), manifest)
    return { status: 'PASS', reason: '파일 일치', files: Object.keys(manifest.files).length }
  } catch (e) {
    return { status: 'FAIL', reason: e.code || '게시 파일 확인 실패' }
  }
}
function dashboard(c, decisions, published) {
  const pub = S.revision(),
    all = S.list(),
    active = all.filter((t) => !S.terminal(t))
  const idle = S.idle(all, policy(c).idleDays),
    old = new Set(idle.map((t) => t.task))
  const recovery = ['dist/transaction.json', 'dist/cleanup.json'].filter(exists)
  const integrity = publication(pub)
  const rows = active
    .map((t) => describe(t, all, old, recovery, integrity))
    .sort((a, b) => b.updated.localeCompare(a.updated))
  const data = {
    프로젝트: c.project,
    시각: now(),
    게시: pub,
    게시파일: integrity,
    미완료: rows,
    종료: all.filter(S.terminal).map(S.brief),
    충돌: rows.map((r) => r.graph),
    결정: decisions(),
    게시결정: published(),
    장기미완료: idle,
    실패: failures().filter((v) => !v.resolution),
    용량: storage(c),
    복구필요: recovery,
    문서관리: true,
  }
  const dir = safe('review/active')
  ok(
    sha(all) === sha(S.list()) && sha(pub) === sha(S.revision()),
    'RACE',
    dir,
    '동일 작업 및 게시 기준',
    '갱신 중',
  )
  data.검증현황 = require('./review.cjs').refresh(c, {
    ready: rows.filter((row) => row.stage === 'ready'),
    task: workflow.load()?.id,
  })
  const body = render(data)
  write(safe(dir + '/report.json'), data)
  write(safe(dir + '/index.html'), body)
  return { path: dir + '/index.html', ...data }
}
module.exports = { dashboard }
