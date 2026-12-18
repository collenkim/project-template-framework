const { fs, p, safe, git, exists, ok, uid, now, sha } = require('../shared/base.cjs')
const trust = require('../shared/trust.cjs')
const { DatabaseSync } = require('node:sqlite')
const valid = (id) => typeof id === 'string' && /^T-\d+-[a-f0-9]{8}$/.test(id)
const terminal = (t) => ['PUBLISHED', 'ARCHIVED', 'CANCELLED'].includes(t.state)
function file(id) {
  ok(valid(id), 'TASK_ID', '--task', 'task list의 ID', id)
  return safe('.work/tasks/' + id + '.json')
}
function root() {
  ok(!git('rev-parse', '--show-prefix'), 'ROOT', '작업 위치', 'Git 최상위', '하위 경로')
  ok(!git('ls-files', '--', '.work'), 'TRACKED', '.work', '추적되지 않는 작업 영역', '추적 파일')
  if (!ignored()) {
    const exclude = git('rev-parse', '--git-path', 'info/exclude')
    fs.mkdirSync(p.dirname(exclude), { recursive: true })
    fs.appendFileSync(exclude, '\n/.work/\n')
  }
  ok(ignored(), 'IGNORE', '.work', '/.work/ 제외', '제외 안 됨')
}
function ignored() {
  try {
    return !!git('check-ignore', '.work/tasks/test.json')
  } catch {
    return false
  }
}
function locked(id, fn) {
  ok(id === 'registry' || valid(id), 'TASK_ID', '잠금', '유효 ID', id)
  fs.mkdirSync(safe('.work/locks'), { recursive: true })
  const db = new DatabaseSync(safe('.work/locks/' + id + '.sqlite'))
  try {
    db.exec('BEGIN IMMEDIATE')
    return fn()
  } catch (e) {
    if (e.errcode === 5) ok(false, 'BUSY', id, '작업 종료 후 시도', '사용 중')
    throw e
  } finally {
    db.close()
  }
}
function revision() {
  return exists(safe('dist/published.json'))
    ? trust.load('dist/published.json', 'publication')
    : null
}
const priorId = (r) => r?.run || 'none'
function commitOf(r) {
  if (!r) return git('rev-parse', 'HEAD')
  return r.commit || require('../publishing/release.cjs').unpack(r).manifest.commit
}
function summary(id) {
  const value = trust.load(safe('history/tasks/' + id + '/summary.json'), 'summary/' + id)
  ok(value.task === id && terminal(value), 'SUMMARY', id, '종료 요약', value.task)
  return value
}
function load(id) {
  const f = file(id)
  ok(exists(f), 'NO_TASK', id, '등록된 작업', '없음')
  let t = trust.load(f, 'work/' + id)
  ok(t.id === id, 'TASK_ID', f, id, t.id)
  if (t.summaryHash) {
    const row = summary(id)
    ok(sha(row) === t.summaryHash, 'SUMMARY', id, '정리 당시 요약', '변경')
    t = { ...row, id, ready: row.prepared, summaryHash: t.summaryHash }
  }
  const pub = revision()
  if (pub?.task === id) {
    t.state = 'PUBLISHED'
    t.publication = pub.run
  }
  return t
}
function list() {
  const dir = safe('.work/tasks')
  if (!exists(dir)) return []
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith('.json') && valid(f.slice(0, -5)))
    .map((f) => load(f.slice(0, -5)))
}
function idle(all, days) {
  return all
    .filter((t) => !terminal(t) && Date.parse(t.updated) <= Date.now() - days * 86400000)
    .map(brief)
}
function save(t) {
  t.updated = now()
  trust.save(file(t.id), 'work/' + t.id, t)
  if (terminal(t))
    trust.save(safe('history/tasks/' + t.id + '/summary.json'), 'summary/' + t.id, brief(t))
  return brief(t)
}
function brief(t) {
  const current = priorId(revision())
  return {
    task: t.id,
    request: t.request,
    state: t.state,
    doc: t.doc,
    field: t.field,
    targets: t.targets,
    expectation: t.expectation,
    exclusive: t.exclusive,
    owner: t.owner,
    requiresApproval: !!t.publishKey || !!t.requiresApproval,
    transfers: t.transfers,
    sync: t.sync,
    path: t.path,
    base: t.base,
    requires: t.requires,
    started: t.started,
    updated: t.updated,
    commit: t.commit,
    artifact: t.artifact,
    prepared: t.ready,
    publication: t.publication,
    verification: t.verification,
    impact: t.impact,
    cleanup: t.cleanup,
    archived: t.archived,
    error: t.error,
    recheck:
      !terminal(t) &&
      ((t.ready?.prior || t.prior) !== current ||
        (current === 'none' && git('rev-parse', 'HEAD') !== t.base)),
  }
}
function inside(dir, fn) {
  const saved = process.cwd()
  try {
    process.chdir(safe(dir))
    return fn()
  } finally {
    process.chdir(saved)
  }
}
function tree(id, commit, role = 'trees') {
  const path = safe('.work/' + role + '/' + id)
  ok(!exists(path), 'EXISTS', path, '새 작업 경로', '기존 자료')
  git('worktree', 'add', '--quiet', '--detach', path, commit)
  return path
}
function cleanTree(path) {
  return !git('-C', path, 'status', '--porcelain', '--untracked-files=all')
}
function removeTree(path, commit) {
  ok(
    /^\.work\/(trees|integration)\/T-\d+-[a-f0-9]{8}(-\d+-[a-f0-9]{8})?$/.test(safe(path)),
    'PATH',
    path,
    '관리 작업 트리',
    path,
  )
  if (!exists(path)) return '없음'
  const unknown = git('-C', path, 'ls-files', '--others', '--ignored', '--exclude-standard', '-z')
    .split('\0')
    .filter(Boolean)
    .filter((f) => !/^(history|review|dist|archive|\.cache)\//.test(f))
  if (unknown.length || !cleanTree(path) || git('-C', path, 'rev-parse', 'HEAD') !== commit)
    return '변경 보존'
  git('worktree', 'remove', path)
  return '정리 완료'
}
module.exports = {
  file,
  summary,
  valid,
  idle,
  terminal,
  root,
  locked,
  revision,
  priorId,
  commitOf,
  load,
  save,
  list,
  brief,
  inside,
  tree,
  cleanTree,
  removeTree,
}
