function summary(m, evidence = {}) {
  const linked = new Set(),
    tasks = [],
    gaps = []
  const byLevel = {}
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
  return {
    tasks,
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
