const { ok, order } = require('../shared/base.cjs')
const { text, map, own, unique, typeOf, example } = require('./quality.cjs')
const { conditionRefs } = require('./design.cjs')

function permissions(doc) {
  const { resources, permissions, roles, users = {} } = doc
  const at = doc.file + '#' + doc.id
  for (const [key, value] of Object.entries({ resources, permissions, roles, users })) {
    ok(
      map(value) &&
        Object.keys(value).every(
          (k) => /^[A-Za-z][\w-]*$/.test(k) && !Object.hasOwn(Object.prototype, k),
        ),
      'RBAC_MAP',
      at + '.' + key,
      'ID별 정의',
      key,
    )
  }
  for (const [key, actions] of Object.entries(resources))
    ok(
      unique(actions) && actions.length,
      'RESOURCE_ACTIONS',
      at + '.resources.' + key,
      '고유 동작 목록',
      actions,
    )
  const pairs = new Set()
  for (const [key, value] of Object.entries(permissions)) {
    const pair = JSON.stringify([value?.resource, value?.action])
    ok(
      text(value?.resource) &&
        own(resources, value.resource) &&
        resources[value.resource].includes(value.action) &&
        !pairs.has(pair),
      'PERMISSION',
      at + '.permissions.' + key,
      '등록된 대상과 동작의 고유 조합',
      value,
    )
    pairs.add(pair)
  }
  const parents = {},
    grants = {},
    assigned = {}
  for (const [key, role] of Object.entries(roles)) {
    ok(
      unique(role?.permissions) && role.permissions.every((id) => own(permissions, id)),
      'ROLE_PERMISSION',
      at + '.roles.' + key,
      '고유 권한 ID 목록',
      role?.permissions,
    )
    const list = role.inherits ?? []
    ok(
      unique(list) && list.every((id) => own(roles, id)),
      'ROLE_PARENT',
      at + '.roles.' + key,
      '고유 상위 역할',
      list,
    )
    parents[key] = list
  }
  for (const id of order(parents, 'ROLE_CYCLE'))
    grants[id] = [
      ...new Set([...roles[id].permissions, ...parents[id].flatMap((p) => grants[p])]),
    ].sort()
  for (const [id, list] of Object.entries(users)) {
    ok(
      unique(list) && list.every((r) => own(roles, r)),
      'USER_ROLE',
      at + '.users.' + id,
      '고유 역할 ID 목록',
      list,
    )
    assigned[id] = [...new Set(list.flatMap((r) => grants[r]))].sort()
  }
  return { roles: grants, users: assigned }
}

function fields(shape) {
  return map(shape?.properties) && (shape.type === 'object' || Array.isArray(shape.required))
    ? shape.properties
    : shape
}

// A mapped input and a same-name success response must fit the stored representation.
function boundValue(target, binding, name, shape, sample, input, at) {
  const def = fields(shape)
  if (!(Array.isArray(def) ? def.includes(name) : own(def, name))) return
  const spec = Array.isArray(def) ? undefined : def[name]
  const type = typeOf(spec)
  if (text(binding.conversion)) return
  const location = at + '.' + name
  ok(
    !type || type === target.type,
    'BINDING_TYPE',
    location,
    binding.field + ' · ' + target.type,
    type,
  )
  const allowed = (input ? target.creatable : target.readable) ?? target.stored
  if (Array.isArray(allowed) && Array.isArray(spec?.enum))
    ok(
      spec.enum.every((x) => allowed.includes(x)),
      'BINDING_ENUM',
      location,
      allowed,
      spec.enum,
    )
  if (input) {
    for (const key of ['minLength', 'maxLength', 'minimum', 'maximum']) {
      if (target[key] === undefined || spec?.[key] === undefined) continue
      ok(
        Number.isFinite(spec[key]) &&
          (key.startsWith('min') ? spec[key] >= target[key] : spec[key] <= target[key]),
        'BINDING_RANGE',
        location + '.' + key,
        binding.field + ' · ' + target[key],
        spec[key],
      )
    }
  }
  if (own(sample, name)) {
    example(target, sample[name], location, (valid, code, path, expected) =>
      ok(valid, 'BINDING_' + code, path, binding.field + ' · ' + expected, sample[name]),
    )
    if (Array.isArray(allowed))
      ok(allowed.includes(sample[name]), 'BINDING_ENUM', location, allowed, sample[name])
  }
}

function lookupResponse(op, via, binding, name, target, at) {
  const key = binding.viaField ?? name
  ok(text(key), 'LOOKUP_FIELD', at, '조회 응답 필드', key)
  ok(
    via.public === true
      ? !via.permission && binding.viaPermission === undefined
      : text(via.permission) && via.permission === (binding.viaPermission ?? op.permission),
    'LOOKUP_PERMISSION',
    at,
    via.permission ?? '공개 조회 선언',
    binding.viaPermission ?? op.permission,
  )
  const source = via.bindings?.[key]
  if (source) ok(source.field === binding.field, 'LOOKUP_FIELD', at, binding.field, source.field)
  let found = false
  for (const [code, shape] of Object.entries(via.responses || {})) {
    if (!code.startsWith('2')) continue
    const def = fields(shape)
    if (!(Array.isArray(def) ? def.includes(key) : own(def, key))) continue
    found = true
    const type = Array.isArray(def) ? undefined : typeOf(def[key])
    ok(
      type === target.type || (type === undefined && source?.field === binding.field),
      'LOOKUP_TYPE',
      at + '.' + code,
      target.type,
      type,
    )
    boundValue(
      target, { field: binding.field }, key, shape, via.examples?.[code], false, at + '.' + code,
    )
  }
  ok(found, 'LOOKUP_FIELD', at, binding.via + '의 2xx 응답 필드', key)
}

// Keep data dependencies distinct from navigation. A foreign key can point back to the same entity.
function references(d, config, approved) {
  const result = []
  const at = d.file + '#' + d.id
  function add(to, kind, key, prefix, mode = 'value') {
    const path = text(to) && to.split('#')
    ok(
      path &&
        path.length === (prefix ? 2 : 1) &&
        (!prefix ||
          (path[1].startsWith(prefix + '.') &&
            path[1].split('.').length === 2 &&
            path[1].split('.')[1])),
      'BINDING',
      at + '.' + key,
      kind + (prefix ? '#' + prefix + '.ID' : ' 문서 ID'),
      to,
    )
    result.push({ to, kind, mode })
    if (approved) {
      const target = approved[path[0]]
      ok(target?.kind === kind, 'REF_KIND', at + '.' + key, kind, to)
      if (prefix) {
        const name = path[1].split('.')[1]
        ok(own(target[prefix], name), 'FIELD', at + '.' + key, '존재하는 필드', to)
        return target[prefix][name]
      }
      return target
    }
  }
  const permission = (ref, key) => add(ref, 'permission', key, 'permissions')
  const service = (ref, key) => add(ref, 'service', key)
  const field = (ref, key, mode) => add(ref, 'entity', key, 'fields', mode)
  function action(a, key) {
    if (!map(a)) return
    if (a.permission !== undefined) permission(a.permission, key)
    if (a.policy !== undefined) add(a.policy, 'policy', key)
    if (a.operation !== undefined) {
      const op = add(a.operation, 'api-docs', key, 'operations')
      if (op && (op.permission || a.permission))
        ok(
          op.permission === a.permission,
          'ACTION_PERMISSION',
          at + '.' + key,
          op.permission,
          a.permission,
        )
    }
  }
  if (d.kind === 'entity') {
    if (d.service !== undefined) service(d.service, 'service')
    for (const [name, f] of Object.entries(d.fields)) {
      const key = 'fields.' + name
      if (f.references !== undefined) {
        const parent = field(f.references, key, 'link')
        if (parent) ok(f.type === parent.type, 'FOREIGN_TYPE', at + '.' + key, parent.type, f.type)
      }
      if (f.code !== undefined) {
        const code = add(f.code, 'code', key)
        if (code && f.stored)
          ok(
            f.stored.every((v) => own(code.values, v)),
            'CODE',
            at + '.' + key,
            '등록된 코드',
            f.stored,
          )
      }
    }
  }
  if (d.kind === 'api-docs') {
    if (d.provider !== undefined) service(d.provider, 'provider')
    for (const [id, op] of Object.entries(d.operations)) {
      const key = 'operations.' + id
      const provider = op.provider ?? d.provider
      if (op.provider !== undefined) service(op.provider, key)
      if (op.permission !== undefined) permission(op.permission, key)
      if (op.policy !== undefined) add(op.policy, 'policy', key)
      if (op.bindings === undefined) continue
      ok(map(op.bindings), 'BINDINGS', at + '.' + key, '필드별 매핑', id)
      const request = fields(op.request)
      for (const [name, b] of Object.entries(op.bindings)) {
        const location = key + '.bindings.' + name
        const input = Array.isArray(request) ? request.includes(name) : own(request, name)
        ok(
          ['input', 'generated', 'default', 'computed', 'lookup'].includes(b?.source) &&
            input === (b.source === 'input'),
          'SOURCE',
          at + '.' + location,
          '요청값은 input, 나머지는 별도 출처',
          b?.source,
        )
        const target = field(b.field, location)
        if (b.policy !== undefined) add(b.policy, 'policy', location)
        if (b.source === 'computed')
          ok(b.policy, 'POLICY', at + '.' + location, '계산 근거 정책', b.policy)
        const via = b.via === undefined ? undefined : add(b.via, 'api-docs', location, 'operations')
        if (b.viaField !== undefined || b.viaPermission !== undefined)
          ok(b.via, 'SERVICE_LOOKUP', at + '.' + location, '조회 호출 via', b.via)
        if (b.viaPermission !== undefined) permission(b.viaPermission, location + '.viaPermission')
        if (b.via !== undefined)
          ok(
            b.source === 'lookup' && (!via || via.method?.toUpperCase() === 'GET'),
            'SERVICE_LOOKUP',
            at + '.' + location,
            '조회 API',
            b.via,
          )
        if (!target) continue
        if (b.type && b.type !== target.type)
          ok(
            text(b.conversion),
            'BINDING_TYPE',
            at + '.' + location,
            target.type + ' 또는 변환 근거',
            b.type,
          )
        if (input)
          boundValue(
            target,
            b,
            name,
            op.request,
            op.requestExample,
            true,
            at + '.' + key + '.request',
          )
        for (const [code, shape] of Object.entries(op.responses))
          if (code.startsWith('2'))
            boundValue(
              target,
              b,
              name,
              shape,
              op.examples?.[code],
              false,
              at + '.' + key + '.responses.' + code,
            )
        if (b.source === 'default')
          ok(own(target, 'default'), 'DEFAULT', at + '.' + location, '저장 기본값', b.field)
        const owner = approved[b.field.split('#')[0]].service
        if (provider && owner && provider !== owner) {
          ok(
            b.source === 'lookup' && b.via,
            'SERVICE_OWNER',
            at + '.' + location,
            '소유 서비스 조회 계약',
            owner,
          )
          const remote = approved[b.via.split('#')[0]]
          ok(
            (via.provider ?? remote.provider) === owner && via.method.toUpperCase() === 'GET',
            'SERVICE_LOOKUP',
            at + '.' + location,
            owner + ' 조회 API',
            b.via,
          )
        }
        if (via) lookupResponse(op, via, b, name, target, at + '.' + location)
      }
    }
  }
  if (d.kind === 'flow') for (const [id, a] of Object.entries(d.nodes)) action(a, 'nodes.' + id)
  if (d.kind === 'view') for (const [id, a] of Object.entries(d.actions)) action(a, 'actions.' + id)
  if (d.kind === 'view' && config.viewContract && d.fixtures !== undefined) {
    ok(Array.isArray(d.fixtures), 'FIXTURES', at, '가상 데이터 배열', d.fixtures)
    for (const [i, row] of d.fixtures.entries())
      add(row?.entity, 'entity', 'fixtures.' + i + '.entity')
  }
  if (d.kind === 'ia' && d.routes !== undefined) {
    ok(map(d.routes), 'ROUTES', at, '경로별 화면', d.routes)
    for (const [path, route] of Object.entries(d.routes)) {
      ok(/^\/(?!\/)[^\s?#]*$/.test(path) && map(route), 'ROUTE', at, '화면 경로', path)
      const view = add(route.view, 'view', path)
      if (route.permission !== undefined) permission(route.permission, path)
      if (view)
        ok(
          view.permission === route.permission,
          'ROUTE_PERMISSION',
          at + path,
          view.permission,
          route.permission,
        )
    }
  }
  if (d.kind === 'view' && d.permission !== undefined) permission(d.permission, 'permission')
  if (d.kind === 'scenario')
    for (const task of config.tasks || []) {
      if (task.scenario !== d.id) continue
      add(task.flow, 'flow', 'flow')
      const refs = new Set()
      for (const step of task.steps)
        for (const cond of step.conditions)
          for (const to of conditionRefs(cond, [task.id, step.id, cond.id].join('/')))
            if (to.split('#')[0] !== d.id) refs.add(to)
      for (const to of refs) result.push({ to })
    }
  return result
}
module.exports = { references, permissions }
