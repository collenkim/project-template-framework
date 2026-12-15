const { fs, git, ok, read, sha, safe } = require('../shared/base.cjs')
const { inputs } = require('../project/model.cjs')
const crypto = require('node:crypto')
function snapshot() {
  const out = inputs()
  for (const file of git('ls-files', '-z', '--cached', '--others', '--exclude-standard')
    .split('\0')
    .filter(Boolean)) {
    if (Object.hasOwn(out, file)) continue
    const path = safe(file)
    if (fs.existsSync(path) && fs.statSync(path).isFile()) out[file] = sha(fs.readFileSync(path))
  }
  // 작업 트리와 달리 스테이징에만 남아 있는 변경도 보호한다.
  for (const name of git('diff', '--cached', '--name-only', '-z').split('\0').filter(Boolean)) {
    const file = safe(name)
    const index = git('ls-files', '--stage', '--', file)
    if (!Object.hasOwn(out, file) || git('diff', '--name-only', '--', file))
      out['index/' + file] = sha(index)
  }
  return Object.fromEntries(Object.entries(out).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
}
const { masked, targets, values } = require('./targets.cjs')
function inspect(t) {
  const after = snapshot(),
    changed = [...new Set([...Object.keys(t.before), ...Object.keys(after)])].filter(
      (k) => t.before[k] !== after[k],
    )
  const masks = t.masks || { [t.context.file]: t.masked }
  const files = Object.keys(masks)
  const violations = changed.filter((f) => !Object.hasOwn(masks, f) && f !== t.expectation)
  for (const file of files)
    if (!after[file] || masked(file, targets(t)) !== masks[file]) violations.push(file)
  if (!files.some((f) => changed.includes(f)) && changed.includes(t.expectation))
    violations.push(t.expectation)
  const approvalRequired = !!t.expectation && changed.includes(t.expectation)
  if (approvalRequired) {
    if (!after[t.expectation]) violations.push(t.expectation)
    else JSON.parse(read(t.expectation))
  }
  const current = t.values && !violations.length ? values(targets(t)) : null
  const unchanged = current ? targets(t).filter((x, i) => current[i] === t.values[i]) : []
  const digest = sha(after)
  return {
    changed,
    unchanged,
    violations,
    digest,
    approvalRequired,
    approved: approvalRequired && t.approval?.digest === digest,
    source: files.length === 1 ? after[files[0]] : sha(files.map((f) => [f, after[f]])),
  }
}
function guard(t) {
  const s = inspect(t)
  ok(!s.violations.length, 'SCOPE', s.violations, t.context.file + '#' + t.field, '수정 범위 초과')
  ok(
    !s.approvalRequired || s.approved,
    'REVIEW_REQUIRED',
    t.expectation,
    '현재 입력의 외부 승인',
    s.digest,
  )
  return s
}
function challenge(t, s) {
  const fail = t.events.findLast(
    (e) =>
      e.cmd === 'verify' &&
      e.full &&
      e.status === 'FAIL' &&
      e.source === s.source &&
      !e.approvalRequired &&
      e.assertionFailure,
  )
  ok(
    s.approvalRequired && fail && !s.violations.length,
    'REVIEW_EVIDENCE',
    t.id,
    '동일 원본과 기존 기대값에서 실패한 전체 단언',
    s.changed,
  )
  ok(
    sha(fs.readFileSync(safe(fail.report))) === fail.reportHash,
    'REVIEW_EVIDENCE',
    fail.report,
    '실패 기록 유지',
    '변경',
  )
  return {
    purpose: 'project-docs/expectation/v1',
    task: t.id,
    project: t.context.project,
    base: t.commit,
    doc: t.context.id,
    field: t.field,
    ...(t.targets?.length > 1 ? { targets: t.targets } : {}),
    expectation: t.expectation,
    previous: t.before[t.expectation],
    run: fail.run,
    reportHash: fail.reportHash,
    digest: s.digest,
  }
}
function authorize(t, s, path) {
  const message = challenge(t, s)
  const { signature, reason } = JSON.parse(read(path))
  ok(
    t.publicKey &&
      typeof reason === 'string' &&
      reason.trim() &&
      typeof signature === 'string' &&
      crypto.verify(
        null,
        Buffer.from(JSON.stringify({ message, reason })),
        t.publicKey,
        Buffer.from(signature, 'base64'),
      ),
    'REVIEW_SIGNATURE',
    t.id,
    '별도 검토자 서명',
    '불일치',
  )
  t.approval = { ...message, reason, signature }
}
module.exports = { snapshot, inspect, guard, challenge, authorize }
