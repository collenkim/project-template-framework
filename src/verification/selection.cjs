const { ok } = require('../shared/base.cjs')
const { impact, expandChecks } = require('../generation/impact.cjs')
function plan(m, opt, outputs) {
  const all = m.sequence.filter(m.active),
    partial = !!(opt.scenario || opt.affected)
  const requested = opt.scenario ? [opt.scenario] : []
  for (const id of requested) ok(all.includes(id), 'UNKNOWN_CHECK', '--scenario', all, id)
  const changes = opt.affected ? impact(m, opt, outputs) : null
  const ids = expandChecks(m, partial ? [...requested, ...(changes?.selected || [])] : all)
  if (changes)
    ok(
      !changes.reasons.length && ids.length < all.length,
      'BLOCKED',
      'verify --affected',
      '기준선과 변경 범위를 확인하거나 --scenario로 검사 지정',
      { reasons: changes.reasons.length ? changes.reasons : ['선행 포함 전체 검사로 확대'], ids },
    )
  return { partial, ids }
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
