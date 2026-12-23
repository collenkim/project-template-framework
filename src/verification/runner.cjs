const {
  fs,
  p,
  cp,
  sha,
  now,
  uid,
  ok,
  safe,
  read,
  json,
  exists,
  write,
  hashes,
  git,
} = require('../shared/base.cjs')
const { model } = require('../project/model.cjs')
const { candidate, report } = require('../generation/site.cjs')
const { plan, overlaps, coverage, satisfied } = require('./selection.cjs')
const trust = require('../shared/trust.cjs')
const activity = require('./activity.cjs')
function env() {
  let browser
  try {
    const s = json(process.env.LOCALAPPDATA + '/AgentBrowserRuntime/state.json')
    browser = [
      s.status,
      s.base_image,
      s.package_sha256,
      sha(read(s.release + '/automation-client.cjs')),
    ]
  } catch {
    browser = '없음'
  }
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone,
    browser,
    profile: process.env.PROJECT_DOCS_ENV || 'local',
  }
}
function seal(r) {
  const folder = safe('history/' + r.origin + '/checks/' + r.id)
  return sha(hashes(folder)) === r.seal && json(folder + '/result.json').status === 'PASS'
}
function intact(r) {
  try {
    return r.status === 'PASS' && seal(r)
  } catch {
    return false
  }
}
const keyFor = (m, a, id, environment, results) =>
  sha([
    m.c.project,
    m.hash,
    m.l,
    a.commit,
    a.files,
    m.checks[id],
    environment,
    m.checks[id].after.map((k) => results[k].seal),
  ])
async function execute(m, a, run, id, site, key) {
  const spec = m.checks[id],
    dir = safe('history/' + run + '/checks/' + id),
    input = dir + '/input.json'
  const started = now(),
    command = ['worker.cjs', input, ...spec.args]
  const manifestFile =
    key === 'handoff' ? 'manifest.json' : p.join(p.dirname(site), 'manifest.json')
  write(input, { dir, site, id, spec, manifestFile, manifestHash: sha(a) })
  fs.mkdirSync(dir + '/tmp', { recursive: true })
  const tmp = p.resolve(dir + '/tmp')
  const limits = []
  const env = { TEMP: tmp, TMP: tmp, TMPDIR: tmp }
  for (const name of [
    'PATH',
    'Path',
    'SystemRoot',
    'WINDIR',
    'HOME',
    'USERPROFILE',
    'LOCALAPPDATA',
    'LANG',
    'TZ',
    'PROJECT_DOCS_ENV',
    'NODE_NO_WARNINGS',
  ]) {
    if (process.env[name] !== undefined) env[name] = process.env[name]
  }
  if (m.c.harness && spec.script !== 'builtin') {
    limits.push('--permission', '--allow-fs-write=' + p.resolve(dir))
    const paths = [
      p.resolve(__dirname, '../..'),
      p.resolve(dir),
      p.resolve(site),
      p.resolve(manifestFile),
      ...Object.keys(m.paths).map((f) => p.resolve(f)),
    ]
    if (spec.handoff || spec.environment === 'AgentBrowserRuntime') {
      try {
        const home = p.join(process.env.LOCALAPPDATA, 'AgentBrowserRuntime')
        paths.push(home, json(p.join(home, 'state.json')).release)
      } catch {}
    }
    for (const file of paths) limits.push('--allow-fs-read=' + file)
  }
  const proc = cp.spawn(
    process.execPath,
    [...limits, __dirname + '/worker.cjs', input, ...spec.args],
    {
      windowsHide: true,
      env,
      timeout: 90000,
    },
  )
  let log = ''
  for (const stream of [proc.stdout, proc.stderr])
    stream.on('data', (b) => {
      log += b
    })
  const exit = await new Promise((resolve) => {
    proc.on('error', (e) => {
      log += e
      resolve(-1)
    })
    proc.on('close', (x) => resolve(x ?? -1))
  })
  write(dir + '/run.log', log)
  const row = {
    id,
    artifact: sha(a).slice(0, 24),
    origin: run,
    started,
    ended: now(),
    command,
    exit,
    key,
    dir,
    mode: 'EXECUTED',
    status: 'FAIL',
  }
  if (exit !== 0)
    row.error = exists(dir + '/error.json')
      ? json(dir + '/error.json')
      : { code: 'EXIT', actual: exit }
  else if (!exists(dir + '/result.json'))
    row.error = { code: 'RESULT_MISSING', location: dir, expected: 'result.json', actual: null }
  else
    try {
      const data = json(dir + '/result.json')
      ok(
        data.status === 'PASS' &&
          Array.isArray(data.assertions) &&
          Array.isArray(data.conditions) &&
          data.conditions.every((x) => typeof x === 'string') &&
          data.observed &&
          typeof data.observed === 'object',
        'RESULT_FORMAT',
        id,
        'PASS, conditions, observed',
        data,
      )
      Object.assign(row, {
        status: 'PASS',
        assertions: data.assertions,
        conditions: data.conditions,
        observed: data.observed,
        browser: data.browser,
        views: data.views,
        seal: sha(hashes(dir)),
      })
      const failed = data.assertions.find((x) => x.status === 'FAIL')
      if (failed) {
        row.status = 'FAIL'
        row.error = { code: 'ASSERTION_FAIL', ...failed }
      }
    } catch (e) {
      row.error = { code: 'RESULT_FORMAT', message: e.message }
    }
  if (row.error?.assertions) row.assertions = row.error.assertions
  if (['VIEW_NOT_RUN', 'BROWSER_UNAVAILABLE'].includes(row.error?.code)) row.status = 'NOT_RUN'
  return row
}
async function verify(m, opt) {
  const artifact = opt.artifact,
    a = candidate(artifact, m),
    scope = plan(m, opt, a.files)
  if (opt.preview) return { status: 'PREVIEW', artifact, ...scope }
  const release = activity.acquire(artifact)
  try {
    const run = uid()
    const record = activity.begin(artifact, run, scope.partial)
    const options = record.fresh ? { ...opt, fresh: true } : opt
    const result = await executePlan(m, options, a, run, record.started, scope)
    record.finish(result.status)
    return result
  } finally {
    release()
  }
}
async function executePlan(m, opt, a, run, started, { partial, ids, selection, fullSelection }) {
  const artifact = opt.artifact,
    dir = 'history/' + run
  const environment = env(),
    rows = {},
    running = new Map(),
    todo = new Set(ids)
  for (const id of m.sequence)
    if (!todo.has(id))
      rows[id] = {
        id,
        scope: 'EXCLUDED',
        reason: m.active(id) ? '부분 검사 범위 밖' : '비활성 유형 ' + m.checks[id].kind,
      }
  async function one(id) {
    const key = keyFor(m, a, id, environment, rows),
      f = 'history/cache/' + key + '.json'
    if (!opt.fresh && exists(f))
      try {
        const prior = trust.load(f, 'cache/' + key)
        if (
          prior.key === key &&
          prior.id === id &&
          intact(prior) &&
          sha(prior) === read(f + '.sha256')
        )
          return { ...prior, mode: 'REUSED' }
      } catch {}
    // 새 실행이 실패하거나 중단되면 이전 성공을 다시 선택하지 않는다.
    fs.rmSync(safe(f), { force: true })
    fs.rmSync(safe(f + '.sha256'), { force: true })
    const r = await execute(m, a, run, id, 'dist/candidates/' + artifact + '/site', key)
    if (
      r.status === 'PASS' &&
      Object.values(coverage(m, { [id]: r }))
        .filter((c) => c.check === id)
        .every(satisfied)
    ) {
      trust.save(f, 'cache/' + key, r)
      write(f + '.sha256', sha(r))
    }
    return r
  }
  while (todo.size || running.size) {
    for (const id of todo) {
      const s = m.checks[id]
      if (s.after.some((k) => !rows[k])) continue
      const blocked = s.after.find((k) => rows[k].status !== 'PASS')
      if (blocked) {
        rows[id] = { id, status: 'NOT_RUN', reason: '선행 실패 ' + blocked }
        todo.delete(id)
        continue
      }
      if (running.size >= 2 || [...running.keys()].some((k) => overlaps(s, m.checks[k]))) continue
      todo.delete(id)
      running.set(
        id,
        one(id).then((r) => {
          rows[id] = r
          running.delete(id)
        }),
      )
    }
    if (running.size) await Promise.race(running.values())
  }
  const conditions = coverage(m, rows),
    unmet = Object.values(conditions).filter(
      (v) => !satisfied(v) && (!partial || ids.includes(v.check)),
    )
  let status = ids.every((k) => rows[k].status === 'PASS') && !unmet.length ? 'PASS' : 'FAIL'
  try {
    candidate(artifact, model())
    if (sha(env()) !== sha(environment)) status = 'STALE'
  } catch {
    status = 'STALE'
  }
  const obj = {
    fullSelection,
    traceability: require('../project/traceability.cjs').summary(m, conditions),
    provenance: {
      source: m.hash,
      outputs: sha(a.files),
      tool: m.l.tool.hash,
      commit: a.commit,
      requirements: sha(m.l.requirements),
      approval: m.l.approval ? sha(m.l.approval) : null,
      scope: partial ? 'partial' : 'full',
      executed: ids.filter((id) => rows[id].mode === 'EXECUTED'),
      reused: ids.filter((id) => rows[id].mode === 'REUSED'),
    },
    selection,
    project: m.c.project,
    run,
    artifact,
    started,
    ended: now(),
    environment,
    baseline: opt.base || opt.baseline,
    partial,
    status,
    selected: ids,
    rows,
    conditions,
    unmet,
  }
  report(
    dir,
    '검증 기록 · ' + status,
    obj,
    '../../dist/candidates/' + artifact + '/site/index.html',
  )
  require('../storage/inventory.cjs').evidence(obj)
  // 부분 성공은 게시 자격을 만들지 않으며, 새 실패는 이전 자격도 무효화한다.
  if (!partial || status !== 'PASS') {
    const ref = 'history/verified/' + artifact + '.json'
    const receipt = trust.signed('verified/' + artifact, { run, hash: sha(obj) })
    trust.atomic(ref, receipt)
    trust.atomic(git('rev-parse', '--git-path', 'project-docs/latest/' + artifact), {
      run,
      hash: sha(receipt),
    })
  }
  if (status !== 'PASS') process.exitCode = 1
  return {
    run,
    artifact,
    status,
    scope: obj.provenance.scope,
    fullSelection,
    selection,
    grantsPublication: !partial && status === 'PASS',
    coverage: obj.traceability.byLevel,
    rows: Object.fromEntries(
      ids.map((id) => [id, rows[id].error || rows[id].mode || rows[id].reason]),
    ),
    unmet,
  }
}
function verified(m, id, a) {
  activity.ensureFinished(id)
  const ref = 'history/verified/' + id + '.json'
  ok(exists(ref), 'UNVERIFIED', id, '전체 검사', '없음')
  const receipt = json(ref),
    { run, hash } = trust.check('verified/' + id, receipt)
  const head = json(git('rev-parse', '--git-path', 'project-docs/latest/' + id))
  ok(head.run === run && head.hash === sha(receipt), 'REPLAY', id, head.run, run)
  const v = json(safe('history/' + run + '/report.json'))
  ok(
    sha(v) === hash &&
      v.status === 'PASS' &&
      !v.partial &&
      v.artifact === id &&
      sha(v.environment) === sha(env()),
    'REPORT',
    id,
    '유효한 전체 검증',
    v.status,
  )
  for (const k of m.sequence.filter(m.active)) {
    const r = v.rows[k]
    ok(
      r &&
        r.id === k &&
        r.artifact === id &&
        intact(r) &&
        r.key === keyFor(m, a, k, v.environment, v.rows),
      'EVIDENCE',
      k,
      '유효한 증거',
      r?.dir,
    )
  }
  ok(
    Object.values(coverage(m, v.rows)).every(satisfied),
    'CONDITION_NOT_RUN',
    id,
    '모든 조건',
    '미확인',
  )
  return v
}
module.exports = { verify, verified, execute, env, intact }
