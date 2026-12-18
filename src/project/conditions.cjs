const { ok, sha, read, safe, exists, json } = require('../shared/base.cjs')
const { isDeepStrictEqual } = require('node:util')
const { text } = require('./quality.cjs')
const { conditionRefs, validateTrace } = require('./design.cjs')
const valid = (s) =>
  typeof s === 'string' && /^[A-Za-z][\w-]*$/.test(s) && !Object.hasOwn(Object.prototype, s)
const map = (v) => v && typeof v === 'object' && !Array.isArray(v)
const list = (xs, check) =>
  Array.isArray(xs) && xs.length && xs.every(check) && new Set(xs).size === xs.length
const levels = ['document', 'contract', 'model', 'screen', 'integration']

function index(c) {
  const all = [],
    tasks = new Set(),
    counts = new Map()
  ok(Array.isArray(c.tasks ?? []), 'TASK', 'docs.yaml', '업무 배열', c.tasks)
  for (const t of c.tasks ?? []) {
    ok(
      valid(t?.id) && !tasks.has(t.id) && Array.isArray(t.steps) && t.steps.length,
      'TASK',
      'docs.yaml',
      '고유 업무와 단계',
      t?.id,
    )
    tasks.add(t.id)
    const steps = new Set(),
      names = new Set()
    for (const s of t.steps) {
      ok(
        valid(s?.id) && !steps.has(s.id) && Array.isArray(s.conditions) && s.conditions.length,
        'STEP',
        t.id,
        '업무 내 고유 단계와 조건',
        s?.id,
      )
      steps.add(s.id)
      for (const x of s.conditions) {
        const location = [t.id, s.id, x?.id].join('/')
        const refs = conditionRefs(x, location)
        ok(
          valid(x?.id) && !names.has(x.id) && list(x.cases, valid),
          'CONDITION',
          location,
          '업무 내 고유 조건과 중복 없는 근거·사례',
          x?.id,
        )
        names.add(x.id)
        counts.set(x.id, (counts.get(x.id) || 0) + 1)
        const excluded = x.applicability === 'excluded'
        ok(
          (x.applicability === undefined || ['required', 'excluded'].includes(x.applicability)) &&
            (excluded
              ? text(x.exclusionReason)
              : valid(x.check) && x.exclusionReason === undefined),
          'APPLICABILITY',
          location,
          '담당 검사 또는 제외 사유',
          x.applicability,
        )
        ok(x.level === undefined || levels.includes(x.level), 'LEVEL', location, levels, x.level)
        if (x.expected !== undefined || (c.profile && !excluded))
          ok(
            map(x.expected) &&
              isDeepStrictEqual(Object.keys(x.expected).sort(), [...x.cases].sort()),
            'EXPECTED_CASES',
            location,
            x.cases,
            Object.keys(x.expected || {}),
          )
        all.push({
          ...x,
          refs,
          task: t.id,
          step: s.id,
          location,
          level: x.level ?? 'contract',
        })
      }
    }
  }
  // Preserve unambiguous legacy identifiers. Fully qualified paths always work in confirm().
  return Object.fromEntries(all.map((x) => [counts.get(x.id) === 1 ? x.id : x.location, x]))
}

function validate(c, docs, target, checks, active) {
  const conditions = index(c)
  const scenarios = new Set()
  const tasks = new Map((c.tasks || []).map((t) => [t.id, t]))
  for (const x of Object.values(conditions)) {
    const checker = checks[x.check]
    for (const to of x.refs) target({ to }, 'docs.yaml#' + x.location)
    validateTrace(x, tasks.get(x.task), docs, target)
    if ((c.profile || x.trace) && x.applicability !== 'excluded') {
      ok(
        checker && active(x.check) && checker.script !== 'builtin',
        'CONDITION_CHECK',
        'docs.yaml#' + x.location,
        '조건을 확인할 활성 확장 검사',
        x.check,
      )
      if (x.level === 'screen') {
        const views = x.refs.map((to) => to.split('#')[0]).filter((id) => docs[id]?.kind === 'view')
        ok(
          checker.handoff &&
            views.length &&
            Array.isArray(checker.documents) &&
            views.every((id) => checker.documents.includes(id)),
          'TRACE_SCREEN',
          'docs.yaml#' + x.location,
          '근거 화면을 담당하는 인계 검사',
          x.check,
        )
      }
    }
  }
  for (const t of c.tasks ?? []) {
    if (!c.profile && t.scenario === undefined && t.flow === undefined && t.branches === undefined)
      continue
    const flow = docs[t.flow]
    ok(
      valid(t.scenario) && docs[t.scenario]?.kind === 'scenario' && !scenarios.has(t.scenario),
      'SCENARIO',
      t.id,
      '업무와 일대일로 연결한 승인 시나리오',
      t.scenario,
    )
    scenarios.add(t.scenario)
    ok(
      valid(t.flow) && flow?.kind === 'flow' && flow.start && map(flow.transitions),
      'SCENARIO_FLOW',
      t.id,
      '시작·전이가 있는 승인 흐름',
      t.flow,
    )
    const branches = t.branches ?? {}
    const edges = Object.entries(flow.transitions).flatMap(([from, next]) =>
      next.length > 1 ? next.map((to) => from + '->' + to) : [],
    )
    ok(
      map(branches) && isDeepStrictEqual(Object.keys(branches).sort(), edges.sort()),
      'BRANCH_COVERAGE',
      t.id,
      edges,
      Object.keys(branches),
    )
    const names = new Set(
      t.steps.flatMap((s) => s.conditions.flatMap((x) => x.cases.map((test) => x.id + '/' + test))),
    )
    const used = new Set()
    for (const [edge, ids] of Object.entries(branches)) {
      ok(
        list(ids, (id) => names.has(id)),
        'BRANCH_CONDITION',
        t.id + '#' + edge,
        [...names],
        ids,
      )
      for (const id of ids) {
        const key = edge.split('->')[0] + '/' + id
        ok(!used.has(key), 'BRANCH_CASE', t.id + '#' + edge, '같은 분기점의 경로별 독립 사례', id)
        used.add(key)
      }
    }
  }
  if (c.profile)
    for (const d of Object.values(docs))
      if (d.kind === 'scenario')
        ok(scenarios.has(d.id), 'UNLINKED', d.file, 'docs.yaml tasks[].scenario 연결', d.id)
  return conditions
}

// Bind the reviewed contract to the checker implementation without pinning mutable document inputs.
function requirements(c) {
  const checks = new Map()
  for (const path of c.extensions) {
    const dir = safe(path.replace(/^\.\//, ''))
    ok(/^extensions\/[\w-]+$/.test(dir), 'PLUGIN', path, '확장 경로', dir)
    for (const [id, spec] of Object.entries(json(safe(dir + '/manifest.json')).checks || {})) {
      const f = safe(spec.script)
      ok(f.startsWith('tests/'), 'CHECK_SPEC', id, 'tests 아래 검사 파일', f)
      if (!spec.kind || c.kinds.includes(spec.kind)) {
        ok(exists(f), 'SCRIPT', id, '검사 파일', f)
        checks.set(id, sha([spec, read(f)]))
      }
    }
  }
  const indexed = Object.values(index(c))
  return indexed
    .map((x) => {
      const t = c.tasks.find((t) => t.id === x.task)
      return {
        task: x.task,
        step: x.step,
        condition: x.id,
        cases: [...x.cases].sort(),
        refs: [...x.refs].sort(),
        ...(x.trace ? { trace: x.trace } : {}),
        check: x.check ?? null,
        checker: checks.get(x.check) ?? null,
        expected: x.expected ?? null,
        level: x.level,
        applicability: x.applicability ?? 'required',
        exclusionReason: x.exclusionReason ?? null,
        scenario: t.scenario ?? null,
        flow: t.flow ?? null,
        branches: t.branches ?? {},
      }
    })
    .sort((a, b) => (a.task + '/' + a.condition).localeCompare(b.task + '/' + b.condition, 'en'))
}

module.exports = { index, validate, requirements }
