const { ok } = require('../shared/base.cjs')
const { map, text } = require('./quality.cjs')

const endpoints = {
  requirement: ['requirement', /^[^#]+$/],
  policy: ['policy', /^[^#]+(?:#rule(?:\.[^.#]+)+)?$/],
  field: ['entity', /^[^#]+#fields\.[^.#]+$/],
  operation: ['api-docs', /^[^#]+#operations\.[^.#]+$/],
  node: ['flow', /^[^#]+#nodes\.[^.#]+$/],
  action: ['view', /^[^#]+#actions\.[^.#]+$/],
}

function traceRefs(trace, location) {
  ok(map(trace) && Object.keys(trace).length, 'TRACE', location, '추적할 설계 항목', trace)
  for (const [key, to] of Object.entries(trace))
    ok(
      Object.hasOwn(endpoints, key) && text(to) && endpoints[key][1].test(to),
      'TRACE_PATH',
      location + '.trace.' + key,
      '유형별 문서 또는 필드 경로',
      to,
    )
  ok(
    !(trace.action || trace.node) || trace.operation,
    'TRACE_OPERATION',
    location,
    '화면 동작과 흐름 단계가 사용할 호출',
    trace.operation,
  )
  return Object.values(trace)
}

function conditionRefs(condition, location) {
  const refs = condition?.refs === undefined ? [] : condition.refs
  const traced = condition?.trace === undefined ? [] : traceRefs(condition.trace, location)
  ok(
    Array.isArray(refs) &&
      refs.every(text) &&
      new Set(refs).size === refs.length &&
      (refs.length || traced.length),
    'CONDITION',
    location,
    '중복 없는 근거 또는 추적 경로',
    refs,
  )
  return [...new Set([...refs, ...traced])]
}

// A navigation link is not a source. A document reference covers its fields,
// but a reference to another field in the same document does not.
function uses(doc, to) {
  return doc.refs.some((ref) => {
    if (ref.mode === 'link') return false
    const source = typeof ref === 'string' ? ref : ref.to
    return (
      source === to ||
      to.startsWith(source + '#') ||
      to.startsWith(source + '.') ||
      (!to.includes('#') && source.startsWith(to + '#'))
    )
  })
}

function validateTrace(x, task, docs, target) {
  const trace = x.trace
  if (!trace) return
  const at = 'docs.yaml#' + x.location + '.trace'
  const values = {}
  for (const [key, to] of Object.entries(trace)) {
    const kind = endpoints[key][0]
    const doc = docs[to.split('#')[0]]
    ok(doc?.kind === kind, 'TRACE_KIND', at + '.' + key, kind, to)
    values[key] = target({ to, kind }, at + '.' + key)
  }
  const flow = docs[task.flow]
  ok(flow?.kind === 'flow', 'TRACE_FLOW', at, '연결된 흐름', task.flow)
  const policy = trace.policy?.split('#')[0]
  const from = (ref) => docs[ref.split('#')[0]]
  if (trace.requirement) {
    const origin = policy || trace.field || trace.operation
    const consumer = origin ? from(origin) : flow
    ok(
      uses(consumer, trace.requirement),
      'TRACE_REQUIREMENT',
      consumer.file + '#refs',
      at + '의 요구사항 원본 참조',
      trace.requirement,
    )
  }
  if (!trace.operation) {
    if (policy)
      ok(
        uses(flow, trace.policy) || Object.values(flow.nodes).some((n) => n?.policy === policy),
        'TRACE_POLICY',
        flow.file + '#refs',
        at + '의 정책 연결',
        trace.policy,
      )
    if (trace.field)
      ok(
        uses(flow, trace.field),
        'TRACE_FIELD',
        flow.file + '#refs',
        at + '의 데이터 연결',
        trace.field,
      )
    return
  }
  const op = values.operation
  const where = from(trace.operation).file + '#' + trace.operation.replace('#', '.')
  const bindings = Object.values(op.bindings || {}).filter(
    (b) => !trace.field || b.field === trace.field,
  )
  if (trace.field)
    ok(bindings.length, 'TRACE_FIELD', where + '.bindings', at + '의 저장 필드 연결', trace.field)
  if (policy) {
    const declared = bindings.filter((b) => b.policy).map((b) => b.policy)
    ok(
      trace.field && declared.length
        ? declared.includes(policy)
        : op.policy === policy || declared.includes(policy),
      'TRACE_POLICY',
      where,
      at + '의 정책 연결',
      trace.policy,
    )
  }
  const nodes = trace.node ? [values.node] : Object.values(flow.nodes)
  ok(
    (!trace.node || from(trace.node) === flow) &&
      nodes.some((n) => n?.operation === trace.operation),
    'TRACE_NODE',
    flow.file + '#nodes',
    trace.operation,
    trace.node,
  )
  if (trace.action) {
    ok(
      values.action?.operation === trace.operation,
      'TRACE_ACTION',
      from(trace.action).file + '#' + trace.action.replace('#', '.'),
      trace.operation,
      values.action?.operation,
    )
  }
}

module.exports = { conditionRefs, validateTrace }
