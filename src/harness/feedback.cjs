const { sha, read, fs, json, now } = require('../shared/base.cjs')
function record(t, s, cmd, opt, out) {
  const row = {
    cmd,
    time: now(),
    digest: s.digest,
    source: s.source,
    approvalRequired: s.approvalRequired,
    artifact: out.artifact || out.id || opt.artifact,
    run: out.run,
    status: out.status || 'PASS',
    code: out.code || out.error?.code,
    location: out.location,
  }
  if (cmd === 'verify' && out.run) {
    row.report = 'history/' + out.run + '/report.json'
    const v = json(row.report)
    row.reportHash = sha(fs.readFileSync(row.report))
    row.full = !v.partial
    row.assertionFailure = Object.values(v.conditions).some((c) => c.status === 'FAIL')
    row.checks = Object.values(v.rows).map((x) => ({
      id: x.id,
      status: x.status || x.scope,
      code: x.error?.code,
      location: x.error?.location,
      reason: x.reason,
      mode: x.mode,
    }))
    row.code = row.checks.find((x) => x.code)?.code || v.unmet[0]?.reason
    row.unmet = v.unmet.map((x) => ({
      task: x.task,
      step: x.step,
      check: x.check,
      missing: x.missing,
    }))
  }
  t.events.push(row)
}
function feedback(t) {
  const last = t.events.at(-1)
  if (!last) return { next: '원본 수정 전 기준선과 범위를 확인하세요.' }
  const attempts = t.events.filter(
    (e) =>
      e.digest === last.digest &&
      e.cmd === last.cmd &&
      e.status === last.status &&
      e.code === last.code,
  ).length
  let next = '원본과 참조를 확인한 뒤 동일 검사를 다시 실행하세요.'
  if (last.status === 'PASS') next = '필수 검사와 커밋 일치를 확인하세요.'
  else if (['BROWSER_UNAVAILABLE', 'VIEW_NOT_RUN'].includes(last.code))
    next = 'NOT_RUN · 실행 환경과 화면별 검사 연결을 확인하세요.'
  else if (last.code === 'PENDING') next = '결정 대기 · 채택 근거가 필요합니다.'
  else if (last.code?.startsWith('REVIEW')) next = '독립 검토자의 승인을 기다리세요.'
  else if (last.code === 'SCOPE')
    next = '범위를 벗어난 수정을 검토하세요. 기존 변경을 자동으로 되돌리지 마세요.'
  else if (last.status === 'STALE') next = '변경된 입력으로 새 후보를 생성하세요.'
  const stop = last.status !== 'PASS' && attempts >= 2
  return {
    last,
    attempts,
    stop,
    next: stop ? '같은 오류가 반복됐습니다. 자동 재시도를 중단하고 담당자에게 인계하세요.' : next,
  }
}
module.exports = { record, feedback }
