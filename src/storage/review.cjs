const { exists, safe, json, git, sha, now, ok, write } = require('../shared/base.cjs')
const { model, catalog, inputs } = require('../project/model.cjs')
const { candidate } = require('../generation/site.cjs')
const { verified, intact, env } = require('../verification/runner.cjs')
const { coverage } = require('../verification/selection.cjs')
const { summary } = require('../project/traceability.cjs')
const { digest, ledger } = require('./inventory.cjs')
const { render } = require('../generation/review.cjs')

// 이전 화면에서는 후보 ID만 가져오고 판정과 건수는 검증한 증거에서 다시 계산한다.
function evidence(m, artifact, run) {
  if (!artifact) return { status: 'NOT_RUN' }
  let current
  try {
    const a = candidate(artifact, m)
    let head = null
    try {
      head = git('rev-parse', 'HEAD')
    } catch {
      /* 커밋 전 */
    }
    ok(a.commit === head && m.hash === sha(inputs()), 'STALE', '원본', '같은 커밋과 입력', head)
    current = artifact
    const record = run
      ? require('../shared/trust.cjs').load(safe('history/runs/' + run + '.json'), 'runs/' + run)
      : ledger('runs').find((r) => r.artifact === artifact)
    if (!record) return { artifact, status: 'NOT_RUN' }
    const dir = safe('history/' + record.run)
    ok(
      record.artifact === artifact && record.digest === digest(dir),
      'EVIDENCE',
      dir,
      '원본 검사 증거',
      record.run,
    )
    const fullPass = !record.partial && record.status === 'PASS'
    const result = fullPass ? verified(m, artifact, a) : json(safe(dir + '/report.json'))
    ok(
      result.run === record.run &&
        result.artifact === artifact &&
        result.status === record.status &&
        result.partial === record.partial &&
        sha(result.environment) === sha(env()) &&
        result.status !== 'STALE',
      'STALE',
      dir,
      '현재 검증 기록',
      record.run,
    )
    if (!fullPass)
      for (const row of Object.values(result.rows))
        if (row.status === 'PASS') ok(intact(row), 'EVIDENCE', dir, '검사별 증거', row.id)
    return {
      artifact,
      status: result.status,
      partial: result.partial,
      run: result.run,
      ended: result.ended,
      rows: result.rows,
    }
  } catch (e) {
    return { artifact: current, status: 'STALE', reason: e.code || 'EVIDENCE' }
  }
}

function diagnostic(c, error) {
  let docs = {},
    pending = {},
    warnings = [],
    issues = error.issues || [error]
  try {
    ;({ docs, pending } = catalog(c))
    warnings = require('../project/quality.cjs').review(c, docs, json('docs.lock').template.version)
  } catch (e) {
    if (e.issues) {
      warnings = e.warnings || []
      if (!error.issues) issues = [...issues, ...e.issues]
    }
  }
  return {
    c,
    docs: Object.fromEntries(Object.entries(docs).filter(([, d]) => d.status === 'approved')),
    drafts: Object.values(docs).filter((d) => d.status !== 'approved'),
    pending,
    warnings,
    issues,
    checks: {},
    conditions: {},
    registry: {},
  }
}

function items(m, proof, trace, conditions, ready) {
  const rows = []
  const add = (group, title, detail, fields = {}) => rows.push({ group, title, detail, ...fields })
  const metadata = (d) => ({ owner: d.owner, file: d.file, doc: d.id })
  const warnings = m.warnings
  for (const d of m.drafts) {
    const problems = warnings.filter((w) => w.location.startsWith(d.file + '#'))
    const state = { draft: '초안', rejected: '반려', in_review: '검토 중' }[d.status]
    const description = problems.map((w) => w.location.split('#')[1] + ' · ' + w.expected)
    if (d.status !== 'in_review' || problems.length)
      add(
        'draft',
        d.title || d.id,
        state + ' · ' + (problems.length ? '보완 ' + problems.length + '건' : '작성 후 검토 요청'),
        { ...metadata(d), notes: description },
      )
    if (d.status === 'in_review')
      add('approval', d.title || d.id, '문서 검토 및 승인 대기', {
        ...metadata(d),
        notes: description,
      })
  }
  for (const d of Object.values(m.pending))
    if (d.status === 'pending')
      add('approval', d.id, '결정 대기 · ' + d.reason, {
        owner: d.owner,
        file: d.file,
        refs: d.related,
      })
  for (const t of ready)
    add('approval', t.doc + ' · ' + t.field, '작업 게시 승인 대기', {
      owner: t.owner,
      task: t.task,
    })
  for (const issue of m.issues || []) {
    const { code, location, expected, actual } = issue
    if (code === 'PENDING' && m.pending[actual]?.status === 'pending') continue
    const group =
      code === 'CASE_APPROVAL' || code === 'REVIEW_SIGNATURE'
        ? 'approval'
        : /^(REF|TRACE|FIELD|BINDING|CONDITION|BRANCH|UNLINKED|SCENARIO|ACTION|ROUTE|HANDOFF)/.test(
              code,
            )
          ? 'link'
          : 'draft'
    const source = typeof location === 'string' ? location.split('#')[0] : ''
    const doc = Object.values(m.docs).find((d) => d.file === source || d.id === source)
    add(
      group,
      code === 'CASE_APPROVAL' ? '검증 기준 변경' : code || '원본 확인 필요',
      String(location || '원본') +
        ' · ' +
        (typeof expected === 'string' ? expected : '작성 기준 확인'),
      {
        ...(doc ? metadata(doc) : {}),
        code,
        file: doc?.file || (/^(src\/|decisions\/|docs\.)/.test(source) ? source : undefined),
        notes: typeof actual === 'string' ? [actual] : [],
      },
    )
  }
  if (trace) {
    const missing = new Map()
    for (const ref of trace.uncovered) {
      const [id] = ref.split('#')
      if (!missing.has(id)) missing.set(id, [])
      missing.get(id).push(ref)
    }
    for (const d of Object.values(m.docs)) {
      const refs = missing.get(d.id) || []
      const unlinked = trace.documents[d.id] === 'UNLINKED'
      if (unlinked || refs.length)
        add(
          'link',
          d.title,
          [unlinked && '업무 미연결', refs.length && '직접 근거 누락 ' + refs.length + '건']
            .filter(Boolean)
            .join(' · '),
          { ...metadata(d), refs },
        )
    }
    for (const w of warnings) {
      const d = m.docs[w.location.split('#')[1]?.split('.')[0]]
      if (d && w.code !== 'REQUIREMENT_UNTESTED')
        add('draft', d.title, w.location + ' · ' + w.expected, metadata(d))
    }
  }
  const covered = new Set()
  for (const row of trace?.traces || []) {
    const { condition, check, level, status, refs } = row
    const result = conditions[condition]
    if (status !== 'NOT_APPLICABLE') covered.add(check)
    const d = m.docs[row.scenario] || m.docs[refs[0]?.split('#')[0]]
    const state = status === 'DEFINED' ? 'NOT_RUN' : status
    const group =
      state === 'PASS'
        ? 'pass'
        : state === 'NOT_APPLICABLE'
          ? 'excluded'
          : state === 'UNLINKED'
            ? 'link'
            : 'verify'
    const cases = row.cases.map((test) => {
      const assertion = result?.assertions.find((a) => a.test === test)
      return {
        test,
        status: assertion?.status || (group === 'excluded' ? state : 'NOT_RUN'),
        expected: assertion?.expected ?? result?.expected?.[test],
        actual: assertion?.actual,
      }
    })
    add(group, condition, [check, level].filter(Boolean).join(' · '), {
      owner: d?.owner,
      file: 'docs.yaml',
      state,
      check,
      level,
      refs,
      cases,
      mode: proof.rows?.[check]?.mode,
      reason:
        row.reason || proof.rows?.[check]?.error?.code || (proof.rows ? result?.reason : undefined),
      evidence: row.evidence,
      scenario: row.scenario,
      flow: row.flow,
      trace: row.trace,
    })
  }
  for (const id of m.sequence || []) {
    if (!m.active(id)) continue
    const r = proof.rows?.[id]
    if (covered.has(id) && (r?.status !== 'FAIL' || r.assertions?.some((a) => a.status === 'FAIL')))
      continue
    add(
      r?.status === 'PASS' ? 'pass' : 'verify',
      id,
      r?.error?.code || r?.reason || '공통·확장 검사',
      {
        check: id,
        mode: r?.mode,
        state: r?.status || 'NOT_RUN',
        evidence: r?.dir,
        file: m.checks[id].script === 'builtin' ? undefined : m.checks[id].script,
      },
    )
  }
  return rows
}

function refresh(c, { m, artifact, run, ready, task, error } = {}) {
  if (!m) {
    try {
      m = error ? diagnostic(c, error) : model()
    } catch (e) {
      m = diagnostic(c, e)
    }
  }
  if (!artifact && exists(safe('review/report.json'))) {
    try {
      const previous = json('review/report.json')
      artifact = previous.artifact || previous.검증현황?.reference
    } catch {
      /* 다시 빌드 */
    }
  }
  const proof = m.issues
    ? { status: 'INVALID', reason: m.issues[0]?.code }
    : evidence(m, artifact, run)
  const conditions = m.issues ? {} : coverage(m, proof.rows || {})
  const trace = m.issues ? undefined : summary(m, proof.rows ? conditions : {})
  const byPath = Object.fromEntries(Object.values(conditions).map((x) => [x.location, x]))
  const rows = items(m, proof, trace, byPath, ready || [])
  const counts = Object.fromEntries(
    ['draft', 'link', 'verify', 'approval', 'pass', 'excluded'].map((k) => [
      k,
      rows.filter((r) => r.group === k).length,
    ]),
  )
  const overview = {
    at: now(),
    reference: /^[a-f0-9]{24}$/.test(artifact) ? artifact : undefined,
    status: proof.status,
    reason: proof.reason,
    partial: proof.partial,
    run: proof.run,
    ended: proof.ended,
    documents: Object.keys(m.docs).length,
    tasksIncluded: ready !== undefined,
    counts,
    rows,
  }
  const report = {
    project: c.project,
    artifact: proof.artifact,
    작업: task,
    검증현황: overview,
    업무: c.tasks,
    업무연결: trace,
    작성주의: m.warnings,
    조건: m.conditions,
    결정: m.pending,
    등록: m.registry,
    검사: m.checks,
    수동검토: Object.values(m.docs)
      .filter((d) => d.body || d.description)
      .map((d) => d.file + ' 본문 의미'),
  }
  const html = render(report)
  require('../shared/trust.cjs').atomic(safe('review/report.json'), report)
  write(safe('review/index.html'), html)
  return {
    path: 'review/index.html',
    status: overview.status,
    partial: overview.partial,
    run: overview.run,
    counts,
  }
}
module.exports = { refresh }
