// Only a condition naming the item (or one of its subfields) is direct evidence.
// An indirect dependency or a link to an entire API does not test each operation.
function targets(m, rows) {
  const keys = { policy: 'rule', entity: 'fields', 'api-docs': 'operations', view: 'actions' }
  const items = new Map()
  for (const id of m.sorted) {
    const d = m.docs[id]
    if (d.kind === 'requirement') items.set(id, [])
    const key = keys[d.kind]
    if (key) for (const name of Object.keys(d[key])) items.set(id + '#' + key + '.' + name, [])
  }
  for (const row of rows) {
    const seen = new Set()
    for (const ref of row.refs) {
      const [id, path] = ref.split('#')
      const item = items.has(id) ? id : id + '#' + path?.split('.').slice(0, 2).join('.')
      if (items.has(item) && !seen.has(item)) {
        items.get(item).push(row.condition)
        seen.add(item)
      }
    }
  }
  return Object.fromEntries(items)
}

function summary(m, evidence = {}) {
  const linked = new Set(),
    tasks = [],
    gaps = []
  const byLevel = {},
    traces = []
  for (const t of m.c.tasks || []) {
    const conditions = Object.entries(m.conditions).filter(([, x]) => x.task === t.id)
    const states = new Map()
    for (const [key, x] of conditions) {
      for (const ref of x.refs) linked.add(ref.split('#')[0])
      const status =
        evidence[key]?.status ??
        (x.applicability === 'excluded'
          ? 'NOT_APPLICABLE'
          : m.checks[x.check] && m.active(x.check)
            ? 'DEFINED'
            : 'UNLINKED')
      const counts = (byLevel[x.level] ??= {})
      counts[status] = (counts[status] || 0) + 1
      states.set(x.id, status)
      traces.push({
        condition: x.location,
        scenario: t.scenario,
        flow: t.flow,
        trace: x.trace,
        refs: x.refs,
        level: x.level,
        check: x.check,
        cases: x.cases,
        status,
        reason: x.exclusionReason,
        evidence: evidence[key]?.evidence,
      })
      if (status !== 'PASS' && status !== 'NOT_APPLICABLE')
        gaps.push({
          condition: x.location,
          check: x.check,
          level: x.level,
          status,
          missing: evidence[key]?.missing ?? x.cases,
        })
    }
    if (t.scenario) linked.add(t.scenario)
    if (t.flow) linked.add(t.flow)
    tasks.push({
      id: t.id,
      scenario: t.scenario,
      flow: t.flow,
      conditions: Object.fromEntries(states),
      branches: Object.fromEntries(
        Object.entries(t.branches || {}).map(([edge, ids]) => [
          edge,
          ids.map((ref) => {
            const [id, test] = ref.split('/')
            const [key] = conditions.find(([, x]) => x.id === id)
            const row = evidence[key]
            const assertion = row?.assertions.find((x) => x.test === test)
            return {
              id,
              test,
              status:
                assertion?.status ??
                (row && row.status !== 'NOT_APPLICABLE' ? 'NOT_RUN' : states.get(id)),
            }
          }),
        ]),
      ),
    })
  }
  const sources = new Set(linked)
  for (const id of sources) for (const dep of m.graph[id] || []) sources.add(dep)
  const coverage = targets(m, traces)
  return {
    tasks,
    traces,
    targets: coverage,
    uncovered: Object.keys(coverage).filter((to) => !coverage[to].length),
    byLevel,
    gaps,
    documents: Object.fromEntries(
      m.sorted.map((id) => [
        id,
        linked.has(id) ? 'DIRECT' : sources.has(id) ? 'SHARED' : 'UNLINKED',
      ]),
    ),
  }
}
module.exports = { summary }
