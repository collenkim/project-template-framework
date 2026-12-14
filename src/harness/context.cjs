const { ok } = require('../shared/base.cjs')
function context(m, id) {
  const d = m.registry[id]
  ok(d, 'DOCUMENT', '--doc', '승인 문서', id)
  const closure = (edges) => {
    const seen = new Set([id])
    for (const k of seen) for (const next of edges[k] || []) seen.add(next)
    seen.delete(id)
    return [...seen]
  }
  const reverse = {}
  for (const [source, targets] of Object.entries(m.graph))
    for (const target of targets) (reverse[target] ??= []).push(source)
  const consumers = closure(reverse),
    sources = closure(m.graph),
    related = [id, ...consumers, ...sources]
  return {
    project: m.c.project,
    id,
    file: d.file,
    refs: d.refs,
    sources,
    direct: reverse[id] || [],
    indirect: consumers.filter((k) => !reverse[id]?.includes(k)),
    documents: related.map((k) => ({ id: k, file: m.registry[k].file })),
    conditions: Object.keys(m.conditions).filter((k) =>
      m.conditions[k].refs.some((x) => related.includes(x.split('#')[0])),
    ),
    checks: [...new Set(related.flatMap((k) => m.registry[k].checks))],
    decisions: Object.keys(m.pending).filter((k) =>
      m.pending[k].related.some((x) => related.includes(x)),
    ),
    prohibited: [
      'tests/',
      'extensions/',
      'docs.lock',
      'docs.yaml',
      'dist/',
      'history/',
      'archive/',
      'review/',
    ],
  }
}
module.exports = { context }
