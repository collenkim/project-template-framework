const { fs, git, read, parse, ok, sha, safe } = require('../shared/base.cjs')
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
function change(t, commit) {
  const file = safe(t.file)
  const doc = (ref) => parse(git('show', ref + ':' + file), file)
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
  return { before, after, duplicate: sha(active) === sha(after) }
}
function apply(t, delta) {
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
  const only = [file, ...(t.expectation ? [t.expectation] : [])]
  if (git('diff', '--name-only', '--', ...only)) {
    git('add', '--', ...only)
    git('commit', '-qm', '선택한 설계 작업 통합 ' + t.id, '--', ...only)
  }
  return git('rev-parse', 'HEAD')
}
module.exports = { change, apply }
