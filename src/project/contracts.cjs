const { ok } = require('../shared/base.cjs')
const { isDeepStrictEqual } = require('node:util')
const map = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const nonempty = (x) => map(x) && Object.keys(x).length > 0
const text = (x) => typeof x === 'string' && x.trim().length > 0
const fieldList = (x) => Array.isArray(x) && x.every(text) && new Set(x).size === x.length

function api(ops, at) {
  ok(nonempty(ops), 'OPERATIONS', at + '.operations', 'operationId별 정의', ops)
  for (const [id, x] of Object.entries(ops)) {
    const key = at + '.operations.' + id
    ok(/^[A-Za-z][\w-]*$/.test(id) && map(x), 'OPERATION', key, 'operationId와 객체', id)
    ok(
      text(x.method) && /^[!#$%&'*+.^_\x60|~0-9A-Za-z-]+$/.test(x.method),
      'METHOD',
      key + '.method',
      'HTTP 메서드 토큰',
      x.method,
    )
    ok(
      text(x.path) && /^\/(?!\/)[^\s?#]*$/.test(x.path),
      'API_PATH',
      key + '.path',
      '/ 로 시작하는 API 경로',
      x.path,
    )
    ok(
      map(x.request) || fieldList(x.request),
      'REQUEST',
      key + '.request',
      '요청 구조 또는 필드 목록',
      x.request,
    )
    ok(
      nonempty(x.responses) &&
        Object.entries(x.responses).every(
          ([code, v]) => /^[1-5]\d\d$/.test(code) && (text(v) || fieldList(v) || map(v)),
        ),
      'RESPONSES',
      key + '.responses',
      '상태 코드와 응답 정의',
      x.responses,
    )
    if (x.examples !== undefined) {
      ok(nonempty(x.examples), 'EXAMPLE', key + '.examples', '응답 코드별 예시', x.examples)
      for (const [code, v] of Object.entries(x.examples)) {
        const shape = x.responses[code]
        ok(
          Object.hasOwn(x.responses, code) &&
            (!Array.isArray(shape) || (map(v) && shape.every((f) => Object.hasOwn(v, f)))),
          'EXAMPLE',
          key + '.examples.' + code,
          shape,
          v,
        )
      }
    }
  }
}
function validate(d, at, fields) {
  const k = d.kind
  if (k === 'api-docs') api(d.operations, at)
  if (k === 'policy') {
    ok(nonempty(d.rule), 'RULE', at + '.rule', '규칙 객체', d.rule)
    const keys = new Set([...require('../../schema.json').ruleFields, ...fields])
    function walk(value, prefix = '') {
      if (Array.isArray(value)) return value.forEach((x) => walk(x, prefix))
      if (map(value))
        for (const [name, v] of Object.entries(value)) {
          const key = prefix + name
          ok(keys.has(key), 'RESPONSIBILITY', at + '.rule.' + key, '선언된 정책 속성', key)
          walk(v, key + '.')
        }
    }
    walk(d.rule)
  }
  if (k === 'glossary')
    ok(
      nonempty(d.terms) && Object.entries(d.terms).every(([n, v]) => text(n) && text(v)),
      'TERM',
      at + '.terms',
      '용어별 정의',
      d.terms,
    )
  if (k === 'entity') {
    ok(nonempty(d.fields), 'FIELDS', at + '.fields', '필드 맵', d.fields)
    for (const [key, x] of Object.entries(d.fields)) {
      ok(
        map(x) && text(x.type) && typeof x.required === 'boolean',
        'FIELD_DEF',
        at + '.fields.' + key,
        '자료형·필수 여부',
        x,
      )
      if (x.stored !== undefined)
        ok(
          Array.isArray(x.stored) && x.stored.length && new Set(x.stored).size === x.stored.length,
          'STORED',
          at + '.fields.' + key,
          '고유 저장값',
          x.stored,
        )
      for (const prop of ['creatable', 'readable'])
        if (x[prop] !== undefined)
          ok(
            Array.isArray(x[prop]) && x[prop].every((v) => x.stored?.includes(v)),
            'RANGE',
            at + '.fields.' + key + '.' + prop,
            x.stored,
            x[prop],
          )
    }
  }
  if (k === 'flow') {
    ok(nonempty(d.nodes), 'NODES', at + '.nodes', '단계 맵', d.nodes)
    if (d.start !== undefined || d.transitions !== undefined) {
      const has = (id) => typeof id === 'string' && Object.hasOwn(d.nodes, id)
      ok(has(d.start) && map(d.transitions), 'FLOW', at, '시작과 전이', d.start)
      for (const [id, next] of Object.entries(d.transitions))
        ok(
          has(id) && fieldList(next) && next.every(has),
          'FLOW_EDGE',
          at + '.transitions.' + id,
          '존재하는 단계',
          next,
        )
      const seen = new Set([d.start])
      for (const id of seen)
        for (const n of Object.hasOwn(d.transitions, id) ? d.transitions[id] : []) seen.add(n)
      ok(
        seen.size === Object.keys(d.nodes).length &&
          [...seen].some((id) => !d.transitions[id]?.length),
        'FLOW_PATH',
        at,
        '도달 가능한 단계와 종료점',
        [...seen],
      )
    }
  }
  if (k === 'view')
    ok(
      nonempty(d.actions) && Object.keys(d.actions).every(text),
      'ACTIONS',
      at + '.actions',
      '화면 동작 맵',
      d.actions,
    )
}
function compareApi(d, actual) {
  api(actual.operations, d.file)
  ok(
    isDeepStrictEqual(d.operations, actual.operations),
    'API_CONTRACT',
    d.file + '#' + d.id,
    d.operations,
    actual.operations,
  )
}
module.exports = { validate, compareApi }
