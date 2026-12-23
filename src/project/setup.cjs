const {
  sha,
  ok,
  safe,
  read,
  json,
  exists,
  hashes,
  parse,
  tool,
  git,
} = require('../shared/base.cjs')
function config() {
  const c = parse(read('docs.yaml'), 'docs.yaml')
  ok(
    /^[a-z][\w-]*$/.test(c.project) &&
      c.source === 'src' &&
      Array.isArray(c.kinds) &&
      Array.isArray(c.extensions),
    'CONFIG',
    'docs.yaml',
    '프로젝트·src·유형·확장',
    c,
  )
  require('./view-contract.cjs').configure(c)
  return c
}
const { requirements } = require('./conditions.cjs')
function request(project, reviewer, previous, requirements) {
  const data = {
    purpose: 'project-docs/cases/v1',
    project,
    reviewer: reviewer ? sha(reviewer) : null,
    previous,
    requirements,
  }
  return { ...data, digest: sha(data) }
}
function lock(c, approve = false, upgrading = false) {
  const prior = json('docs.lock'),
    seen = new Set()
  ok(
    prior.template?.origin === 'project-docs-template' &&
      prior.template.version.startsWith('1.') &&
      prior.template.hash?.length === 64,
    'TEMPLATE',
    'docs.lock',
    '양식 지문',
    prior.template,
  )
  ok(
    !prior.profile || prior.profile === c.profile,
    'PROFILE',
    'docs.yaml',
    prior.profile,
    c.profile,
  )
  const required = requirements(c)
  if (!approve) {
    const before =
      prior.requirements ?? requirements(parse(git('show', 'HEAD:docs.yaml'), 'docs.yaml'))
    // Old locks recorded case IDs only. Migrate a clean, committed baseline exactly once.
    const legacy = upgrading && before.length && before.every((x) => !Object.hasOwn(x, 'check'))
    const legacyFields = required
      .map(({ task, step, condition, cases }) => ({ task, step, condition, cases }))
      .sort((a, b) => a.condition.localeCompare(b.condition))
    if (legacy || (upgrading && !prior.requirements))
      ok(
        !git('status', '--porcelain', '--', 'docs.yaml', 'extensions', 'tests'),
        'CONFLICT',
        'upgrade',
        '기존 검증 기준을 커밋한 상태',
        '미커밋 변경',
      )
    ok(
      sha(before) === sha(legacy ? legacyFields : required),
      'CASE_APPROVAL',
      'docs.yaml',
      'approve-cases --preview로 변경 검토 후 승인',
      '검증 기준 변경',
    )
    if (prior.caseReviewer && (before.length || prior.approval)) {
      const a = prior.approval
      const message = request(c.project, prior.caseReviewer, a?.previous, before)
      ok(
        a?.approved === sha(before),
        'REVIEW_SIGNATURE',
        'docs.lock',
        '승인된 검증 기준',
        '지문 불일치',
      )
      require('../harness/review.cjs').verifySignature(prior.caseReviewer, message, a || {})
    }
  }
  return {
    template: prior.template,
    ...(c.profile ? { profile: c.profile } : {}),
    ...(prior.caseReviewer ? { caseReviewer: prior.caseReviewer } : {}),
    tool: tool(),
    requirements: required,
    ...(prior.approval ? { approval: prior.approval } : {}),
    extensions: c.extensions.map((path) => {
      const dir = safe(path.replace(/^\.\//, ''))
      ok(
        /^extensions\/[\w-]+$/.test(dir) && exists(dir + '/index.cjs'),
        'PLUGIN',
        dir,
        '확장 진입점',
        '없음',
      )
      const m = json(dir + '/manifest.json')
      ok(
        !seen.has(m.id) && m.id && /^\d+\.\d+\.\d+$/.test(m.version),
        'PLUGIN_ID',
        path,
        '고유 ID와 버전',
        m.id,
      )
      seen.add(m.id)
      ok(
        m.compatible === '1.x' && require('../../package.json').version.startsWith('1.'),
        'COMPAT',
        path,
        '1.x',
        m.compatible,
      )
      return { path: dir, id: m.id, version: m.version, hash: sha(hashes(dir)) }
    }),
  }
}
function update(cmd, opt) {
  const { uid } = require('../shared/base.cjs'),
    { atomic } = require('../shared/trust.cjs')
  const prior = json('docs.lock'),
    folder = 'archive/locks',
    index = folder + '/stack.json'
  const stack = exists(index) ? json(index) : []
  if (opt.rollback) {
    const head = stack.at(-1)
    ok(head && head.cmd === cmd, 'ROLLBACK', cmd, '최근 적용 명령', head?.cmd)
    const entry = json(safe(folder + '/' + head.id + '.json'))
    ok(
      sha(entry) === head.hash && sha(prior) === sha(entry.after),
      'CONFLICT',
      'docs.lock',
      '적용 직후 지문',
      sha(prior),
    )
    atomic('docs.lock', entry.before)
    atomic(index, stack.slice(0, -1))
    return { restored: entry.before.tool.version, id: head.id }
  }
  const c = config()
  const next = lock(c, cmd === 'approve-cases' || cmd === 'lock', cmd === 'upgrade')
  if (cmd === 'lock') next.requirements = prior.requirements || []
  if (cmd === 'approve-cases') {
    const message = request(
      c.project,
      prior.caseReviewer,
      sha(prior.requirements || []),
      next.requirements,
    )
    if (opt.preview) return message
    let approval
    if (prior.caseReviewer) {
      ok(opt.approval, 'REVIEW_REQUIRED', 'approve-cases', '검토자가 서명한 승인 파일', '누락')
      approval = require('../harness/review.cjs').verifyReview(
        prior.caseReviewer,
        message,
        opt.approval,
      )
    } else {
      ok(
        !opt.approval && typeof opt.reason === 'string' && opt.reason.trim(),
        'REASON',
        '--reason',
        '사례 변경 근거',
        opt.reason,
      )
      approval = { reason: opt.reason }
    }
    next.approval = { ...approval, previous: message.previous, approved: sha(next.requirements) }
    ok(
      sha(next.extensions) === sha(prior.extensions),
      'CONFLICT',
      'extensions',
      '별도로 고정한 확장',
      '변경',
    )
  }
  const changes = { file: 'docs.lock', compatible: '1.x', before: prior, after: next }
  if (cmd !== 'upgrade')
    ok(sha(next.tool) === sha(prior.tool), 'USE_UPGRADE', 'docs.lock', 'upgrade', next.tool.version)
  else {
    const conflict = []
    if (git('status', '--porcelain', '--', 'docs.lock')) conflict.push('docs.lock')
    if (sha(prior.extensions) !== sha(next.extensions)) conflict.push('extensions/')
    ok(!conflict.length, 'CONFLICT', conflict, '먼저 변경 검토 및 커밋', conflict)
  }
  const applied = !opt.preview && (cmd !== 'upgrade' || !!opt.apply) && sha(prior) !== sha(next)
  if (applied) {
    const id = uid()
    atomic(folder + '/' + id + '.json', changes)
    atomic(index, [...stack, { id, cmd, hash: sha(changes) }])
    atomic('docs.lock', next)
  }
  return { ...changes, applied }
}
module.exports = { config, lock, update }
