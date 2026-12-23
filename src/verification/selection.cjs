const { ok } = require('../shared/base.cjs')
const { impact, expandChecks } = require('../generation/impact.cjs')
function plan(m, opt, outputs) {
  const all = m.sequence.filter(m.active),
    partial = !!(opt.scenario || opt.affected)
  const requested = opt.scenario ? [opt.scenario] : []
  for (const id of requested) ok(all.includes(id), 'UNKNOWN_CHECK', '--scenario', all, id)
  const changes = opt.affected ? impact(m, opt, outputs) : null
  const ids = expandChecks(m, partial ? [...requested, ...(changes?.selected || [])] : all)
  const fullSelection = ids.length === all.length
  const reasons = [...(changes?.reasons || [])]
  if (partial && fullSelection && (changes || (all.length > 1 && !opt['allow-full'])))
    reasons.push('선행 포함 전체 검사로 확대')
  const selection = Object.fromEntries(
    ids.map((id) => [
      id,
      !partial
        ? '게시 필수'
        : requested.includes(id)
          ? '명시 요청'
          : (m.c.review || ['structure']).includes(id)
            ? '검토 필수'
            : changes?.selected.includes(id)
              ? '영향 또는 선행'
              : '선행',
    ]),
  )
  const scope = { partial, requested, ids, selection, fullSelection, reasons }
  ok(
    opt.preview || !reasons.length,
    'BLOCKED',
    changes ? 'verify --affected' : 'verify --scenario',
    changes ? '기준선과 변경 범위를 확인하거나 --scenario로 검사 지정' : '범위 확인 후 --allow-full 지정',
    scope,
  )
  return scope
}
function overlaps(a, b) {
  const x = a.output.toLowerCase() + '/',
    y = b.output.toLowerCase() + '/'
  return !a.parallel || !b.parallel || x.startsWith(y) || y.startsWith(x)
}
function coverage(m, rows) {
  const result = {}
  for (const [id, c] of Object.entries(m.conditions)) {
    if (c.applicability === 'excluded') {
      result[id] = {
        ...c,
        assertions: [],
        missing: [],
        status: 'NOT_APPLICABLE',
        reason: c.exclusionReason,
      }
      continue
    }
    const r = rows[c.check]
    const assertions = (r?.assertions || []).filter(
      (x) => x.condition === (c.id ?? id) && x.task === c.task && x.step === c.step,
    )
    const missing = c.cases.filter(
      (k) => !assertions.some((x) => x.test === k && x.status === 'PASS'),
    )
    const fail = assertions.some((x) => x.status === 'FAIL')
    const pass = r?.status === 'PASS' && !missing.length
    result[id] = {
      ...c,
      assertions,
      missing,
      status: fail
        ? 'FAIL'
        : pass
          ? 'PASS'
          : r?.reason?.startsWith('선행 실패')
            ? 'BLOCKED'
            : 'NOT_RUN',
      reason: !m.checks[c.check]
        ? '미연결'
        : fail
          ? 'ASSERTION_FAIL'
          : pass
            ? '확인'
            : r?.reason || 'CONDITION_NOT_RUN',
      evidence: r?.dir,
    }
  }
  return result
}
const satisfied = (x) => x.status === 'PASS' || x.status === 'NOT_APPLICABLE'
module.exports = { plan, overlaps, coverage, satisfied }
