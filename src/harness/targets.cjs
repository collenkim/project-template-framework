const { ok, git, read, parse, safe, sha } = require('../shared/base.cjs')
const { context } = require('./context.cjs')
const { validId } = require('../project/model.cjs')

function targets(t) {
  return (
    t.targets || [{ doc: t.doc || t.context.id, file: t.file || t.context.file, field: t.field }]
  )
}
function requested(opt) {
  const pairs = [
    [opt.doc, opt.field],
    ...(opt.also ? opt.also.split(',').map((s) => s.split('#')) : []),
  ]
  const seen = new Set(),
    selected = []
  for (const pair of pairs) {
    const [doc, field] = pair
    const key = doc + '#' + field
    ok(
      pair.length === 2 && doc && field && !seen.has(key),
      'TARGETS',
      key,
      '중복 없는 문서ID#필드',
      pair,
    )
    ok(validId(doc), 'DOCUMENT', '--doc', '유효한 문서 ID', doc)
    seen.add(key)
    const parts = field.split('.')
    ok(
      !['id', 'kind', 'status', 'refs', 'file'].includes(parts[0]) &&
        parts.every((k) => k && !['__proto__', 'constructor', 'prototype'].includes(k)),
      'FIELD',
      key,
      '업무 필드',
      field,
    )
    selected.push({ doc, field })
  }
  return selected
}
function selection(m, opt) {
  const contexts = new Map()
  const selected = requested(opt).map(({ doc, field }) => {
    if (!contexts.has(doc)) contexts.set(doc, context(m, doc))
    return { doc, field, file: contexts.get(doc).file }
  })
  const files = [...new Set(selected.map((t) => t.file))]
  ok(
    !git('status', '--porcelain', '--', ...files),
    'PREEXISTING',
    files,
    '대상 커밋 후 시작',
    '기존 변경 보존',
  )
  const masks = Object.fromEntries(files.map((file) => [file, masked(file, selected)]))
  return { targets: selected, masks, values: values(selected), contexts: [...contexts.values()] }
}
function values(selected) {
  const docs = new Map()
  return selected.map(({ file, field }) => {
    if (!docs.has(file)) docs.set(file, parse(read(safe(file)), file))
    return sha(field.split('.').reduce((d, k) => d[k], docs.get(file)))
  })
}
function masked(file, selected) {
  const doc = parse(read(safe(file)), file)
  for (const { file: path, field } of selected) {
    if (file !== path) continue
    const parts = field.split('.')
    let parent = doc
    for (const [index, key] of parts.entries()) {
      ok(
        parent && typeof parent === 'object' && Object.hasOwn(parent, key),
        'FIELD',
        file,
        field,
        '경로 없음',
      )
      if (index === parts.length - 1) {
        ok(parent[key] === null || typeof parent[key] !== 'object', 'FIELD', file, '단일 값', field)
        parent[key] = null
      } else parent = parent[key]
    }
  }
  return sha(doc)
}
function impact(contexts) {
  return Object.fromEntries(
    ['direct', 'indirect', 'sources', 'checks', 'conditions', 'decisions'].map((k) => [
      k,
      [...new Set(contexts.flatMap((c) => c[k]))],
    ]),
  )
}
module.exports = { targets, requested, selection, masked, impact, values }
