const { ok } = require('../shared/base.cjs')
const { impact } = require('../generation/impact.cjs')
function plan(m, opt) {
  const all = m.sequence.filter(m.active),
    partial = !!(opt.scenario || opt.affected)
  const requested = opt.scenario ? [opt.scenario] : []
  for (const id of requested) ok(all.includes(id), 'UNKNOWN_CHECK', '--scenario', all, id)
  const selected = new Set([
    ...requested,
    ...(opt.affected ? impact(m, opt).selected : []),
    ...(partial ? m.c.review || ['structure'] : all),
  ])
  for (const id of selected) {
    ok(all.includes(id), 'UNKNOWN_CHECK', '선행 검사', all, id)
    m.checks[id].after.forEach((dep) => selected.add(dep))
  }
  return { partial, ids: m.sequence.filter((id) => selected.has(id)) }
}
function overlaps(a, b) {
  const x = a.output.toLowerCase() + '/',
    y = b.output.toLowerCase() + '/'
  return !a.parallel || !b.parallel || x.startsWith(y) || y.startsWith(x)
}
function coverage(m, rows) {
  const result = {}
  for (const [id, c] of Object.entries(m.conditions)) {
    const r = rows[c.check]
    const assertions = (r?.assertions || []).filter(
      (x) => x.condition === id && x.task === c.task && x.step === c.step,
    )
    const missing = c.cases.filter((k) => !assertions.some((x) => x.test === k))
    const fail = assertions.some((x) => x.status === 'FAIL')
    const pass = r?.status === 'PASS' && !missing.length
    result[id] = {
      ...c,
      assertions,
      missing,
      status: fail ? 'FAIL' : pass ? 'PASS' : 'NOT_RUN',
      reason: !m.checks[c.check]
        ? '미연결'
        : fail
          ? 'ASSERTION_FAIL'
          : pass
            ? '확인'
            : 'CONDITION_NOT_RUN',
      evidence: r?.dir,
    }
  }
  return result
}
module.exports = { plan, overlaps, coverage }
