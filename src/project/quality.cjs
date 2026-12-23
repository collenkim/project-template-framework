const schema = require('../../schema.json')
const { ok } = require('../shared/base.cjs')
const map = (x) => !!x && typeof x === 'object' && !Array.isArray(x)
const text = (x) =>
  typeof x === 'string' &&
  !!x.trim() &&
  !/^(?:TODO|TBD|FIXME|미작성|작성 예정|미정|[.·-]+)$/i.test(x.trim())
const unique = (xs) => Array.isArray(xs) && xs.every(text) && new Set(xs).size === xs.length
const own = (o, k) => map(o) && Object.hasOwn(o, k)
const types = {
  string: (x) => typeof x === 'string',
  boolean: (x) => typeof x === 'boolean',
  integer: Number.isInteger,
  number: Number.isFinite,
  array: Array.isArray,
  object: map,
  null: (x) => x === null,
}
const typeOf = (f) => (typeof f === 'string' ? f : f?.type)

function example(shape, value, path, check) {
  if (Array.isArray(shape)) {
    for (const key of shape) check(own(value, key), 'EXAMPLE', path + '.' + key, '필수 필드 포함')
    return
  }
  if (value === null && shape?.nullable === true) return
  const type = typeOf(shape)
  if (own(types, type)) {
    check(types[type](value), 'EXAMPLE_TYPE', path, type)
    if (type === 'array' && shape.items && Array.isArray(value))
      value.forEach((x, i) => example(shape.items, x, path + '.' + i, check))
    if (typeof value === 'number')
      check(!(value < shape.minimum || value > shape.maximum), 'EXAMPLE_RANGE', path, '허용 범위')
    if (typeof value === 'string')
      check(
        !(value.length < shape.minLength || value.length > shape.maxLength),
        'EXAMPLE_LENGTH',
        path,
        '허용 길이',
      )
  }
  if (!map(shape)) return
  if (Array.isArray(shape.enum)) check(shape.enum.includes(value), 'EXAMPLE_ENUM', path, '허용값')
  if (typeof type === 'string' && type !== 'object') return
  const explicit = map(shape.properties) && (type === 'object' || Array.isArray(shape.required))
  const fields = explicit ? shape.properties : shape
  if (!Object.keys(fields).length || (type === 'object' && !explicit)) return
  check(map(value), 'EXAMPLE_TYPE', path, '객체')
  if (!map(value)) return
  for (const [k, f] of Object.entries(fields)) {
    const required = explicit
      ? Array.isArray(shape.required) && shape.required.includes(k)
      : f?.required !== false
    if (own(value, k)) example(f, value[k], path + '.' + k, check)
    else check(!required, 'EXAMPLE', path + '.' + k, '필수 필드 포함')
  }
  if (shape.additionalProperties === false)
    for (const k of Object.keys(value))
      check(own(fields, k), 'EXAMPLE_EXTRA', path + '.' + k, '선언된 필드')
}

function inspect(d, c, check, routes) {
  const k = d.kind
  check(text(d.title), 'TITLE', 'title', '문서 제목')
  if (c.profile)
    for (const key of ['owner', 'domain', 'purpose'])
      check(text(d[key]), 'METADATA', key, '담당자·업무 영역·목적 작성')
  for (const key of [...(schema.kinds[k] || []), ...(c.required?.[k] || [])]) {
    const v = d[key]
    check(
      v != null && (typeof v !== 'string' || text(v)) && (!map(v) || Object.keys(v).length),
      'REQUIRED',
      key,
      '필수 내용 작성',
    )
  }
  if (schema.kinds[k]?.includes('sections')) {
    check(map(d.sections), 'SECTIONS', 'sections', '문단별 내용')
    if (map(d.sections)) {
      for (const [name, v] of Object.entries(d.sections))
        check(text(name) && text(v), 'SECTION_EMPTY', 'sections.' + name, '비어 있지 않은 문단')
      for (const name of schema.sections[k] || [])
        if (c.profile || k === 'infrastructure')
          check(own(d.sections, name), 'SECTION_MISSING', 'sections.' + name, '양식의 필수 문단')
    }
  }
  if (['glossary', 'code', 'error'].includes(k)) {
    const key = { glossary: 'terms', code: 'values', error: 'errors' }[k]
    check(
      map(d[key]) && Object.entries(d[key]).every(([id, v]) => text(id) && text(v)),
      'DICTIONARY',
      key,
      '고유 코드와 의미',
    )
  }
  if (k === 'policy' && map(d.rule)) {
    for (const [name, v] of Object.entries(d.rule)) {
      if (['days', 'hours', 'minutes', 'seconds', 'limit_minutes'].includes(name))
        check(Number.isInteger(v) && v >= 0, 'RULE_NUMBER', 'rule.' + name, '0 이상 정수')
      if (typeof v === 'string' || v == null) check(text(v), 'RULE_VALUE', 'rule.' + name, '정책값')
    }
  }
  if (k === 'entity' && map(d.fields))
    for (const [name, f] of Object.entries(d.fields)) {
      const path = 'fields.' + name
      check(
        text(name) && text(f?.type) && typeof f.required === 'boolean',
        'FIELD_DEF',
        path,
        '자료형·필수 여부',
      )
      if (!map(f)) continue
      if (f.maxLength !== undefined)
        check(Number.isInteger(f.maxLength) && f.maxLength > 0, 'LENGTH', path, '양의 정수')
      if (f.minimum !== undefined || f.maximum !== undefined)
        check(
          (f.minimum === undefined || Number.isFinite(f.minimum)) &&
            (f.maximum === undefined || Number.isFinite(f.maximum)) &&
            !(f.minimum > f.maximum),
          'RANGE',
          path,
          '유효한 범위',
        )
      if (own(f, 'default')) {
        example(f, f.default, path + '.default', check)
        if (Array.isArray(f.stored))
          check(f.stored.includes(f.default), 'DEFAULT', path, '저장 가능한 기본값')
      }
    }
  if (k === 'flow') {
    check(text(d.start) && map(d.transitions), 'FLOW', 'start', '시작 단계와 transitions 정의')
    if (map(d.nodes))
      for (const [id, v] of Object.entries(d.nodes))
        check(
          text(id) && !id.includes('->') && (text(v) || (map(v) && Object.keys(v).length)),
          'NODE',
          'nodes.' + id,
          '단계 설명 또는 동작',
        )
    if (map(d.transitions) && map(d.nodes)) {
      const canEnd = new Set(Object.keys(d.nodes).filter((id) => !d.transitions[id]?.length))
      for (let size = -1; size !== canEnd.size;) {
        size = canEnd.size
        for (const [id, next] of Object.entries(d.transitions))
          if (Array.isArray(next) && next.some((v) => canEnd.has(v))) canEnd.add(id)
      }
      for (const id in d.nodes)
        check(canEnd.has(id), 'FLOW_EXIT', 'nodes.' + id, '종료점으로 가는 경로')
    }
  }
  if (k === 'api-docs' && map(d.operations))
    for (const [id, op] of Object.entries(d.operations)) {
      if (!map(op) || !text(op.path) || !text(op.method)) continue
      const at = 'operations.' + id
      const route = [
        op.provider ?? d.provider ?? '',
        op.method.toUpperCase(),
        op.path.replace(/\{[^/{}]+\}/g, '{}'),
      ].join(' ')
      if (d.status === 'approved') {
        check(
          !routes.has(route),
          'DUPLICATE_ROUTE',
          at,
          '같은 서비스 내 경로 중복 해소',
          routes.get(route),
        )
        routes.set(route, d.id + '#' + at)
      }
      const params = [...op.path.matchAll(/\{([^/{}]+)\}/g)].map((m) => m[1])
      check(
        !/[{}]/.test(op.path.replace(/\{[^/{}]+\}/g, '')),
        'PATH_PARAMS',
        at + '.path',
        '짝이 맞는 경로 변수',
      )
      if (op.pathParams !== undefined || (c.profile && params.length))
        check(
          unique(op.pathParams) &&
            params.length === op.pathParams.length &&
            params.every((x) => op.pathParams.includes(x)),
          'PATH_PARAMS',
          at + '.pathParams',
          params,
        )
      if (map(op.examples))
        for (const [code, v] of Object.entries(op.examples))
          if (own(op.responses, code))
            example(op.responses[code], v, at + '.examples.' + code, check)
      if (own(op, 'requestExample'))
        example(op.request, op.requestExample, at + '.requestExample', check)
      if (c.profile) {
        check(
          op.public === true ? !op.permission : text(op.permission),
          'ACCESS',
          at,
          '공개 여부 또는 권한 참조',
        )
        check(
          map(op.examples) &&
            Object.keys(op.responses || {}).every((code) => own(op.examples, code)),
          'EXAMPLE',
          at,
          '응답 코드별 예시',
        )
        if (Object.keys(op.request || {}).length)
          check(own(op, 'requestExample'), 'EXAMPLE', at, '요청 예시')
      }
    }
  if (k === 'infrastructure') {
    check(map(d.components), 'COMPONENTS', 'components', '구성요소와 역할')
    for (const [id, v] of Object.entries(d.components || {}))
      check(text(id) && text(v?.purpose), 'COMPONENT', 'components.' + id, '구성요소의 용도')
    check(Array.isArray(d.connections), 'CONNECTIONS', 'connections', '연결 배열, 단일 구성은 []')
    const seen = new Set()
    if (Array.isArray(d.connections))
      d.connections.forEach((v, i) => {
        const path = 'connections.' + i
        check(
          map(v) &&
            text(v.from) &&
            text(v.to) &&
            own(d.components, v.from) &&
            own(d.components, v.to) &&
            text(v.protocol),
          'CONNECTION',
          path,
          '등록된 출발·도착 구성과 통신 방식',
        )
        if (!map(v)) return
        if (v.port !== undefined)
          check(Number.isInteger(v.port) && v.port > 0 && v.port <= 65535, 'PORT', path, '1~65535')
        const key = JSON.stringify([v.from, v.to, v.protocol, v.port, v.environment])
        check(!seen.has(key), 'DUPLICATE_CONNECTION', path, '중복 연결 제거')
        seen.add(key)
      })
  }
}

function review(c, docs, templateVersion) {
  const issues = [],
    warnings = [],
    routes = new Map()
  if (c.profile !== undefined)
    ok(
      own(schema.profiles, c.profile),
      'PROFILE',
      'docs.yaml',
      Object.keys(schema.profiles),
      c.profile,
    )
  for (const d of Object.values(docs)) {
    const list = d.status === 'approved' ? issues : warnings
    const check = (valid, code, key, expected, related) => {
      if (valid) return
      const legacyFlow =
        code === 'FLOW' &&
        !c.profile &&
        /^1\.[0-4]\./.test(templateVersion) &&
        d.start === undefined &&
        d.transitions === undefined
      const target = legacyFlow ? warnings : list
      target.push({ code, location: d.file + '#' + d.id + '.' + key, expected, related })
    }
    inspect(d, c, check, routes)
    if (d.status !== 'approved')
      for (const r of d.refs) {
        const ref = typeof r === 'string' ? r : r?.to
        check(
          text(ref) && docs[ref.split('#')[0]]?.status === 'approved',
          'REF',
          'refs',
          '승인 문서 연결',
          ref,
        )
      }
  }
  if (issues.length) {
    const first = issues[0]
    throw Object.assign(new Error(first.location + ' · ' + first.expected), first, { issues, warnings })
  }
  return warnings
}
module.exports = { review, text, map, unique, own, typeOf, example, types }
