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
  return c
}
function requirements(c) {
  return (c.tasks || [])
    .flatMap((t) =>
      t.steps.flatMap((s) =>
        s.conditions.map((x) => ({
          task: t.id,
          step: s.id,
          condition: x.id,
          cases: [...(x.cases || [])].sort(),
        })),
      ),
    )
    .sort((a, b) => a.condition.localeCompare(b.condition))
}
function lock(c, approve = false) {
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
  const required = requirements(c)
  if (!approve) {
    const before =
      prior.requirements ?? requirements(parse(git('show', 'HEAD:docs.yaml'), 'docs.yaml'))
    ok(sha(before) === sha(required), 'CASE_APPROVAL', 'docs.yaml', before, required)
  }
  return {
    template: prior.template,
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
  const next = lock(config(), cmd === 'approve-cases' || cmd === 'lock')
  if (cmd === 'lock') next.requirements = prior.requirements || []
  if (cmd === 'approve-cases') {
    ok(
      typeof opt.reason === 'string' && opt.reason.trim(),
      'REASON',
      '--reason',
      '사례 변경 근거',
      opt.reason,
    )
    next.approval = {
      reason: opt.reason,
      previous: sha(prior.requirements || []),
      approved: sha(next.requirements),
    }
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
