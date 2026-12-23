const { ok } = require('../shared/base.cjs')
const { map, own, text, example, types } = require('./quality.cjs')

const desktop = [1440, 1280, 1100, 1024]
function configure(c) {
  const rules = c.viewContract
  if (rules === undefined) return
  ok(
    map(rules) &&
      Object.keys(rules).every((key) => ['pcOnly', 'requireTrace', 'workspaceField'].includes(key)) &&
      [rules.pcOnly, rules.requireTrace].every((v) => v === undefined || typeof v === 'boolean') &&
      (rules.workspaceField === undefined || text(rules.workspaceField)),
    'VIEW_CONFIG',
    'docs.yaml#viewContract',
    'pcOnly, requireTrace, workspaceField',
    rules,
  )
  if (rules.pcOnly) {
    if (c.widths === undefined) c.widths = [...desktop]
    ok(
      Array.isArray(c.widths) &&
        desktop.every((w) => c.widths.includes(w)) &&
        c.widths.every((w) => Number.isInteger(w) && w >= 1024) &&
        new Set(c.widths).size === c.widths.length,
      'WIDTHS',
      'docs.yaml#widths',
      desktop,
      c.widths,
    )
  }
}

function fixtures(view, rules, docs) {
  const rows = view.fixtures ?? []
  const at = view.file + '#fixtures'
  const workspace = rules.workspaceField
  let scope
  const fields = new Set()
  const references = []
  for (const [index, row] of rows.entries()) {
    const path = at + '.' + index
    const entity = docs[row.entity]
    const data = row.values
    ok(map(data), 'FIXTURE_VALUES', path, '저장 필드별 가상 데이터', row.entity)
    for (const key of Object.keys(data))
      ok(own(entity.fields, key), 'FIXTURE_FIELD', path, row.entity + ' 저장 필드', key)
    if (workspace && own(entity.fields, workspace)) {
      const value = data[workspace]
      ok(own(data, workspace) && value != null && value !== '', 'FIXTURE_SPACE', path, workspace, value)
      if (scope === undefined) scope = value
      ok(value === scope, 'FIXTURE_SPACE', path, scope, value)
    }
    for (const [name, field] of Object.entries(entity.fields)) {
      const location = path + '.values.' + name
      if (!own(data, name)) {
        ok(!field.required, 'FIXTURE_REQUIRED', location, '필수 필드', name)
        continue
      }
      const value = data[name]
      ok(own(types, field.type), 'FIXTURE_TYPE', location, Object.keys(types), field.type)
      ok(value !== null || field.nullable === true, 'FIXTURE_NULL', location, field.type, value)
      example(field, value, location, (valid, code, key, expected) =>
        ok(valid, 'FIXTURE_' + code, key, expected, value),
      )
      const allowed = field.readable ?? field.stored
      if (allowed && value !== null)
        ok(allowed.includes(value), 'FIXTURE_ENUM', location, allowed, value)
      if (field.references && value !== null)
        references.push({ location, target: field.references, value })
      fields.add(row.entity + '#fields.' + name)
    }
  }
  for (const { location, target, value } of references) {
    const [entity, key] = target.split('#fields.')
    ok(
      rows.some((r) => r.entity === entity && own(r.values, key) && r.values[key] === value),
      'FIXTURE_REFERENCE',
      location,
      target,
      value,
    )
  }
  return fields
}

function validate(c, docs, conditions) {
  const rules = c.viewContract
  if (!rules) return
  const traces = Object.values(conditions)
    .filter((x) => x.level === 'screen' && x.applicability !== 'excluded' && x.trace?.action)
    .map((x) => x.trace)
  for (const view of Object.values(docs).filter((d) => d.kind === 'view')) {
    const fields = fixtures(view, rules, docs)
    if (!rules.requireTrace) continue
    for (const name of Object.keys(view.actions)) {
      const action = view.id + '#actions.' + name
      const links = traces.filter((t) => t.action === action && t.policy && t.field && t.node)
      ok(links.length, 'VIEW_TRACE', action, '정책·필드·호출·흐름 단계가 연결된 화면 조건', action)
      for (const t of links)
        ok(fields.has(t.field), 'FIXTURE_TRACE', action, '화면 가상 데이터에 포함된 필드', t.field)
    }
  }
}
module.exports = { configure, validate }
