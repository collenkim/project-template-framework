const {
  fs,
  sha,
  ok,
  safe,
  read,
  json,
  exists,
  files,
  git,
  parse,
  order,
} = require('../shared/base.cjs')
const { config, lock } = require('./setup.cjs')
const valid = (x) =>
  typeof x === 'string' && /^[A-Za-z][\w-]*$/.test(x) && !Object.hasOwn(Object.prototype, x)
const obj = (x) => x && typeof x === 'object' && !Array.isArray(x)
function inputs() {
  const list = [
    'docs.yaml',
    'docs.lock',
    ...['src', 'tests', 'extensions', 'decisions'].flatMap((d) =>
      exists(safe(d)) ? files(d).map((f) => d + '/' + f) : [],
    ),
  ]
  return Object.fromEntries(list.sort().map((f) => [f, sha(fs.readFileSync(safe(f)))]))
}
function catalog(c, paths = inputs()) {
  const docs = {},
    pending = {}
  for (const f of Object.keys(paths)) {
    if (!/^(src|decisions)\//.test(f) || /(\.form|\.gitkeep)$/.test(f)) continue
    ok(/\.(json|ya?ml|md)$/.test(f), 'INPUT', f, '등록 형식', f)
    const d = parse(read(f), f),
      id = d?.id
    ok(
      !Object.hasOwn(d, 'generated') && !Object.hasOwn(d, 'file'),
      'RESERVED',
      f,
      '생성 전용 값 제외',
      id,
    )
    ok(valid(id) && !docs[id] && !pending[id], 'ID', f, '고유 문서 ID', id)
    if (f.startsWith('decisions/')) {
      ok(
        d.related?.length &&
          ((d.status === 'pending' && d.reason) || (d.status === 'adopted' && d.basis)),
        'DECISION',
        f,
        '상태와 근거',
        d.status,
      )
      pending[id] = { ...d, file: f }
      continue
    }
    ok(c.kinds.includes(d.kind), 'INACTIVE', f, c.kinds, d.kind)
    ok(
      ['approved', 'draft', 'in_review', 'rejected'].includes(d.status) && Array.isArray(d.refs),
      'COMMON',
      f,
      '제목·상태·참조',
      id,
    )
    docs[id] = { ...d, file: f }
  }
  return { docs, pending }
}
function model() {
  const c = config(),
    l = lock(c),
    paths = inputs(),
    hash = sha(paths)
  ok(
    require('node:util').isDeepStrictEqual(json('docs.lock'), l),
    'LOCK',
    'docs.lock',
    '설치본과 일치하는 명시적 잠금',
    l.tool.hash,
  )
  require('../storage/inventory.cjs').policy(c)
  const schemas = { ...require('../../schema.json').kinds },
    plugins = [],
    checks = {},
    outputs = {}
  const addCheck = (id, kind, after = [], extra = {}) => {
    ok(valid(id) && !checks[id], 'CHECK_ID', id, '고유 검사', id)
    checks[id] = {
      id,
      kind,
      after,
      script: 'builtin',
      args: [id],
      inputs: ['src', 'docs.yaml', 'docs.lock'],
      output: id,
      parallel: true,
      stage: 'verify',
      environment: 'node',
      success: 'result.json PASS',
      ...extra,
    }
  }
  addCheck('structure', null)
  addCheck('links', null, ['structure'])
  addCheck('api', 'api-docs', ['structure'])
  addCheck('screen', 'view', ['structure'])
  for (const ext of l.extensions) {
    const m = json(ext.path + '/manifest.json')
    ok(m.kinds || m.schemas, 'PLUGIN_SCHEMA', ext.path, '유형 또는 추가 필드', m.id)
    for (const [kind, fields] of Object.entries(m.kinds || {})) {
      ok(valid(kind) && !schemas[kind], 'KIND_CONFLICT', ext.path, '새 유형', kind)
      schemas[kind] = fields
    }
    for (const [id, x] of Object.entries(m.checks || {})) {
      ok(
        x.script?.startsWith('tests/') && x.output && x.inputs?.length && Array.isArray(x.args),
        'CHECK_SPEC',
        id,
        '스크립트·입력·출력·인자',
        x,
      )
      safe(x.output)
      safe(x.script)
      for (const f of x.inputs)
        ok(
          /^(tests|extensions|src)\//.test(safe(f)) && exists(f),
          'CHECK_INPUT',
          id,
          '등록된 입력',
          f,
        )
      addCheck(id, x.kind, x.after || [], { ...x, parallel: x.parallel === true })
    }
    plugins.push({ m, code: require(process.cwd() + '/' + ext.path + '/index.cjs') })
  }
  const active = (id) => !checks[id].kind || c.kinds.includes(checks[id].kind)
  for (const id in checks)
    if (active(id)) {
      const x = checks[id]
      ok(x.script === 'builtin' || paths[x.script], 'SCRIPT', id, '검사 파일', x.script)
    }
  const sequence = order(
    Object.fromEntries(Object.keys(checks).map((id) => [id, checks[id].after])),
    'CHECK_CYCLE',
  )
  for (const k of c.kinds) ok(Object.hasOwn(schemas, k), 'KIND', 'docs.yaml', '등록된 유형', k)
  const { docs, pending } = catalog(c, paths)
  const warnings = require('./quality.cjs').review(c, docs, l.template.version)
  const approved = Object.fromEntries(
    Object.entries(docs).filter(([, d]) => d.status === 'approved'),
  )
  const graph = {},
    nav = {},
    reverse = {},
    registry = {},
    unique = new Set()
  function target(r, source) {
    ok(
      typeof r?.to === 'string' && /^[A-Za-z][\w-]*(?:#[^#.]+(?:\.[^#.]+)*)?$/.test(r.to),
      'REF',
      source,
      '문서 ID 또는 ID#필드.경로',
      r?.to,
    )
    const [id, key] = r.to.split('#'),
      d = approved[id]
    if (r.required === false && !Object.hasOwn(approved, id)) return
    ok(!Object.hasOwn(Object.prototype, id), 'REF', source, '유효한 문서 ID', id)
    ok(!pending[id] || pending[id].status === 'adopted', 'PENDING', source, '채택된 결정', id)
    if (pending[id]) return
    ok(Object.hasOwn(approved, id), 'REF', source, '승인된 참조', r.to)
    ok(!r.kind || r.kind === d.kind, 'REF_KIND', source, r.kind, d.kind)
    let value = d
    if (key)
      for (const part of key.split('.')) {
        ok(value && Object.hasOwn(value, part), 'FIELD', source, '존재하는 경로', r.to)
        value = value[part]
      }
    if (r.type) ok(value?.type === r.type, 'TYPE', source, r.type, value?.type)
    return value
  }
  for (const d of Object.values(pending))
    for (const id of d.related)
      ok(
        docs[id] && (d.status !== 'adopted' || approved[id]),
        'DECISION_REF',
        d.file,
        '연결 문서',
        id,
      )
  for (const [id, d] of Object.entries(approved)) {
    const at = d.file + '#' + id,
      k = d.kind
    for (const key of [
      ...schemas[k],
      ...(c.required?.[k] || []),
      ...plugins.flatMap((x) => x.m.schemas?.[k] || []),
    ]) {
      ok(
        d[key] != null && d[key] !== '' && (!obj(d[key]) || Object.keys(d[key]).length),
        'REQUIRED',
        at,
        '필수 필드',
        key,
      )
    }
    if (k === 'entity' || k === 'policy') {
      const allowed = [
        'id',
        'title',
        'kind',
        'status',
        'refs',
        'file',
        'body',
        'description',
        'domain',
        'owner',
        'purpose',
        'reviewers',
        ...(k === 'entity' ? ['service'] : []),
        ...schemas[k],
        ...(c.required?.[k] || []),
        ...plugins.flatMap((x) => x.m.schemas?.[k] || []),
      ]
      for (const field in d) ok(allowed.includes(field), 'RESPONSIBILITY', at, allowed, field)
    }
    require('./contracts.cjs').validate(d, at, [
      ...(c.ruleFields || []),
      ...plugins.flatMap((x) => x.m.ruleFields || []),
    ])
    if (k === 'view')
      ok(
        ['basic', 'detail', 'list', 'kanban'].includes(d.layout) &&
          Array.isArray(d.uses) &&
          d.uses.every((v) => ['filter', 'dialog', 'list', 'input'].includes(v)),
        'UI',
        at,
        '등록된 공통 구성',
        d.uses,
      )
    for (const key of Object.keys(d.operations || d.terms || {})) {
      const name = k + '/' + key
      ok(!unique.has(name), 'DUPLICATE', at, '단일 정의', name)
      unique.add(name)
    }
    const relations = require('./relations.cjs')
    const grants = k === 'permission' ? relations.permissions(d) : undefined
    const refs = [
      ...d.refs,
      ...relations.references(d, c, approved),
      ...plugins.flatMap((x) => x.code.refs?.(d) || []),
    ].map((r) => (typeof r === 'string' ? { to: r } : r))
    graph[id] = []
    nav[id] = []
    for (const r of refs) {
      ok(
        r?.to && ['value', 'link'].includes(r.mode || 'value'),
        'REF_MODE',
        at,
        'value 또는 link',
        r,
      )
      const v = target(r, at),
        to = r.to.split('#')[0]
      if (v === undefined) continue
      nav[id].push(to)
      ;(reverse[to] ??= []).push(id)
      if (r.mode !== 'link' && !graph[id].includes(to)) graph[id].push(to)
    }
    for (const [path, values] of Object.entries(c.allowed?.[k] || {})) {
      const v = path.split('.').reduce((node, key) => node?.[key], d)
      ok(values.includes(v), 'VALUE_SET', at + '.' + path, values, v)
    }
    for (const x of plugins) x.code.validate?.(d, approved, ok)
    const names = [id + '.html', id + '.json', ...plugins.flatMap((x) => x.code.outputs?.(d) || [])]
    for (const name of names) {
      safe(name)
      const n = name.toLowerCase()
      ok(
        !outputs[n] && !['index.html', 'search.json', 'style.css', 'filter.js'].includes(n),
        'OUTPUT',
        at,
        '고유 출력',
        name,
      )
      outputs[n] = id
    }
    registry[id] = {
      id,
      kind: k,
      file: d.file,
      location: '#' + id,
      generator: ['공통', ...plugins.map((x) => x.m.id)],
      refs,
      outputs: names,
      uses: d.uses || [],
      ...(grants ? { grants } : {}),
      checks: sequence.filter(
        (i) =>
          active(i) &&
          (!checks[i].kind || checks[i].kind === k || checks[i].documents?.includes(id)),
      ),
    }
  }
  const sorted = order(graph, 'GENERATE_CYCLE')
  for (const id in registry) {
    registry[id].consumers = reverse[id] || []
    registry[id].inputs = [...new Set([registry[id].file, ...graph[id].map((k) => docs[k].file)])]
  }
  for (const x of Object.values(checks))
    if (x.handoff)
      ok(
        x.environment && x.script !== 'builtin',
        'HANDOFF_CHECK',
        x.id,
        '인계 검사 등록',
        x.environment,
      )
  for (const d of Object.values(approved).filter((d) => d.kind === 'view')) {
    ok(
      c.widths === undefined ||
        (Array.isArray(c.widths) &&
          c.widths.length &&
          c.widths.every((w) => Number.isInteger(w) && w > 0)),
      'WIDTHS',
      'docs.yaml',
      '화면 폭',
      c.widths,
    )
    ok(
      Object.values(checks).some(
        (x) =>
          active(x.id) && x.handoff && Array.isArray(x.documents) && x.documents.includes(d.id),
      ),
      'HANDOFF_CHECK',
      d.id,
      '실제 화면별 인계 검사',
      '누락',
    )
  }
  const conditions = require('./conditions.cjs').validate(c, approved, target, checks, active)
  require('./view-contract.cjs').validate(c, approved, conditions)
  const result = {
    warnings,
    c,
    l,
    hash,
    paths,
    docs: approved,
    drafts: Object.values(docs).filter((d) => d.status !== 'approved'),
    graph,
    nav,
    registry,
    pending,
    checks,
    sequence,
    conditions,
    plugins,
    sorted,
    active,
  }
  result.traceability = require('./traceability.cjs').summary(result)
  if (c.profile) {
    for (const d of Object.values(approved)) {
      if (d.kind !== 'requirement' || result.traceability.targets[d.id].length) continue
      const expected = '해당 요구사항을 검증하는 조건의 refs 또는 trace.requirement'
      if (c.tasks?.length)
        ok(
          result.traceability.documents[d.id] !== 'UNLINKED',
          'UNLINKED_REQUIREMENT',
          d.file,
          expected,
          d.id,
        )
      warnings.push({ code: 'REQUIREMENT_UNTESTED', location: d.file + '#' + d.id, expected })
    }
  }
  return result
}
module.exports = { model, inputs, catalog, validId: valid }
