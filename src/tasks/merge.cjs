const { fs, cp, git, read, parse, ok, sha, safe } = require('../shared/base.cjs')
const yaml = require('yaml')
function value(d, field) {
  for (const key of field.split('.')) {
    ok(
      d && typeof d === 'object' && Object.hasOwn(d, key),
      'CONFLICT',
      field,
      '기존 필드',
      '이동 또는 삭제',
    )
    d = d[key]
  }
  return d
}
const { targets, masked, values } = require('../harness/targets.cjs')
function changeOne(t, commit) {
  const file = safe(t.file)
  const doc = (ref) =>
    parse(
      cp.execFileSync('git', ['show', ref + ':' + file], {
        encoding: 'utf8',
        stdio: 'pipe',
        maxBuffer: 32e6,
      }),
      file,
    )
  const old = doc(t.base),
    edited = doc(t.commit)
  let current
  try {
    current = doc(commit)
  } catch {
    ok(false, 'CONFLICT', file, '기존 문서', '이동 또는 삭제')
  }
  ok(current.id === t.doc && current.kind === old.kind, 'CONFLICT', file, t.doc, current.id)
  const before = value(old, t.field),
    after = value(edited, t.field),
    active = value(current, t.field)
  ok(sha(before) !== sha(after), 'NO_CHANGE', t.field, '업무 값 변경', '동일')
  ok(
    sha(active) === sha(before) || sha(active) === sha(after),
    'CONFLICT',
    file + '#' + t.field,
    before,
    active,
  )
  return { doc: t.doc, file, field: t.field, before, after, duplicate: sha(active) === sha(after) }
}
function change(t, commit) {
  return targets(t).map((item) => changeOne({ ...item, base: t.base, commit: t.commit }, commit))
}
function writeValue(delta) {
  const t = delta
  const file = safe(t.file),
    s = read(file)
  const keys = t.field.split('.')
  if (file.endsWith('.md') && t.field === 'body') {
    const front = s.match(/^---\r?\n[\s\S]*?\r?\n---\r?\n/)
    ok(front, 'CONFLICT', file, '머리말', '누락')
    fs.writeFileSync(file, front[0] + delta.after)
  } else if (file.endsWith('.json')) {
    const doc = JSON.parse(s)
    let parent = doc
    for (const k of keys.slice(0, -1)) parent = parent[k]
    parent[keys.at(-1)] = delta.after
    fs.writeFileSync(file, JSON.stringify(doc, null, 2) + '\n')
  } else {
    const md = file.endsWith('.md') ? s.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n([\s\S]*)$/) : null
    ok(!file.endsWith('.md') || md, 'CONFLICT', file, '머리말 필드', '본문 변경은 재검토')
    const doc = yaml.parseDocument(md ? md[1] : s)
    ok(doc.hasIn(keys), 'CONFLICT', file, t.field, '알 수 없는 속성')
    doc.setIn(keys, delta.after)
    fs.writeFileSync(file, md ? '---\n' + doc.toString() + '---\n' + md[2] : doc.toString())
  }
}
function apply(t, changes) {
  const docs = [...new Set(changes.map((x) => x.file))]
  const masks = docs.map((file) => masked(file, changes))
  for (const delta of changes) if (!delta.duplicate) writeValue(delta)
  for (const [index, file] of docs.entries())
    ok(
      masked(file, changes) === masks[index],
      'CONFLICT',
      file,
      '선택 외 필드 보존',
      '통합 결과 변경',
    )
  const actual = values(changes)
  for (const [i, d] of changes.entries())
    ok(actual[i] === sha(d.after), 'CONFLICT', d.file + '#' + d.field, d.after, '통합 결과 불일치')
  if (t.expectation && git('diff', '--name-only', t.base, t.commit, '--', t.expectation)) {
    ok(
      !git('diff', '--name-only', t.base, 'HEAD', '--', t.expectation),
      'CONFLICT',
      t.expectation,
      '기존 기대값',
      '변경됨',
    )
    git('restore', '--source=' + t.commit, '--worktree', '--', t.expectation)
  }
  const only = [...docs, ...(t.expectation ? [t.expectation] : [])]
  if (git('diff', '--name-only', '--', ...only)) {
    git('add', '--', ...only)
    git('commit', '-qm', '선택한 설계 작업 통합 ' + t.id, '--', ...only)
  }
  return git('rev-parse', 'HEAD')
}
module.exports = { change, apply }
