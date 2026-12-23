const { sha, ok, safe, read, json, exists, git, write, parse } = require('../shared/base.cjs')
const { snapshot, render, report } = require('./site.cjs')
function snap(m) {
  const out = render(m)
  return snapshot(
    m,
    Object.fromEntries(
      Object.keys(out)
        .sort()
        .map((k) => [k, sha(out[k])]),
    ),
  )
}
function baseline(m) {
  const a = snap(m),
    id = sha(a).slice(0, 24)
  write('history/base/' + id + '.json', a)
  return { id }
}
const diff = (a, b) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].filter(
    (k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]),
  )
function fields(a, b, key = '') {
  if (a && b && typeof a === 'object' && typeof b === 'object')
    return diff(a, b).flatMap((k) => fields(a[k], b[k], key ? key + '.' + k : k))
  return [{ key, before: a ?? null, after: b ?? null }]
}
function fromGit(base, m) {
  ok(/^[\w][\w./-]*$/.test(base), 'BASE', '--base', 'Git 기준', base)
  const commit = git('merge-base', 'HEAD', base),
    show = (f) => git('show', commit + ':' + f)
  const paths = {},
    docs = {},
    graph = {},
    l = JSON.parse(show('docs.lock')),
    c = parse(show('docs.yaml'), 'docs.yaml')
  for (const f of git('-c', 'core.quotepath=false', 'ls-tree', '-r', '--name-only', commit).split(
    '\n',
  )) {
    if (!/^(src\/|decisions\/|extensions\/|tests\/|docs\.(yaml|lock)$)/.test(f)) continue
    const content = require('node:child_process').execFileSync('git', ['show', commit + ':' + f])
    paths[f] = sha(content)
    if (/^src\/.*\.(json|ya?ml|md)$/.test(f)) {
      const d = parse(content.toString(), f)
      if (d.status === 'approved') docs[d.id] = { ...d, file: f }
    }
  }
  const hash = sha(
    Object.fromEntries(
      Object.keys(paths)
        .sort()
        .map((k) => [k, paths[k]]),
    ),
  )
  if (exists('history/base'))
    for (const f of require('fs').readdirSync('history/base')) {
      const s = json('history/base/' + f)
      if (sha(s).slice(0, 24) + '.json' === f && hash === s.hash) return { ...s, commit }
    }
  for (const d of Object.values(docs))
    graph[d.id] = [
      ...d.refs,
      ...require('../project/relations.cjs').references(d, c),
      ...(sha(l.extensions) === sha(m.l.extensions)
        ? m.plugins.flatMap((x) => x.code.refs?.(d) || [])
        : []),
    ]
      .filter((x) => x.mode !== 'link')
      .map((x) => (x.to || x).split('#')[0])
  return {
    project: c.project,
    graph,
    docs,
    paths,
    lock: l,
    commit,
    files: null,
    incomplete: sha(l.extensions) !== sha(m.l.extensions),
  }
}
function expandChecks(m, targets) {
  const checks = new Set([...targets, ...(m.c.review || ['structure'])])
  for (const id of checks) {
    ok(m.checks[id] && m.active(id), 'UNKNOWN_CHECK', '선행 검사', '활성 검사', id)
    for (const dep of m.checks[id].after) checks.add(dep)
  }
  return m.sequence.filter((id) => checks.has(id))
}
function impact(m, opt, outputs, previous) {
  const b = outputs === undefined ? snap(m) : snapshot(m, outputs),
    reasons = []
  let a
  try {
    if (previous) a = previous
    else if (opt.base) a = fromGit(opt.base, m)
    else {
      ok(/^[a-f0-9]{24}$/.test(opt.baseline), 'BASE', '기준', '기준선 ID', opt.baseline)
      a = json(safe('history/base/' + opt.baseline + '.json'))
      ok(sha(a).slice(0, 24) === opt.baseline, 'BASE', '기준', '일치', opt.baseline)
    }
    ok(a.project === b.project, 'BASE', '프로젝트', b.project, a.project)
  } catch (e) {
    reasons.push('기준선 불일치 · 이전 경로 복원 불가 · ' + e.message)
    a = { paths: {}, docs: {}, graph: {} }
  }
  const unknown = git(
    '-c',
    'core.quotepath=false',
    'ls-files',
    '--cached',
    '--others',
    '--exclude-standard',
  )
    .split('\n')
    .filter(
      (f) =>
        f &&
        !/^(src\/|extensions\/|tests\/|decisions\/|docs\.(yaml|lock)$|AGENTS.md$|CLAUDE.md$|\.harness\/|README.md$|\.git|\.github\/)/.test(
          f,
        ),
    )
  if (unknown.length) reasons.push('미등록 입력 ' + unknown.join(','))
  const files = diff(a.paths, b.paths),
    modified = diff(a.docs, b.docs)
  if (files.some((f) => !f.startsWith('src/'))) reasons.push('공통 입력 또는 검증 의존성 변경')
  if (a.incomplete) reasons.push('이전 확장 참조 경로 복원 불가 · 전체 검사')
  if (!a.files) reasons.push('이전 출력 지문 없음 · 전체 검사')
  const paths = []
  for (const [side, g] of [
    ['before', a.graph],
    ['after', b.graph],
  ]) {
    const queue = modified.filter((k) => g[k]).map((k) => [k]),
      seen = new Set()
    for (const route of queue) {
      const end = route.at(-1)
      for (const k in g)
        if (g[k].includes(end) && !route.includes(k)) {
          const next = [...route, k]
          paths.push({ side, route: next })
          const key = route[0] + '/' + k
          if (!seen.has(key)) {
            seen.add(key)
            queue.push(next)
          }
        }
    }
  }
  const direct = [
    ...new Set(paths.filter((x) => x.route.length === 2).map((x) => x.route.at(-1))),
  ].filter((k) => !modified.includes(k))
  const indirect = [...new Set(paths.map((x) => x.route.at(-1)))].filter(
    (k) => !modified.includes(k) && !direct.includes(k),
  )
  const components = diff(a.lock?.tool.parts || {}, b.lock.tool.parts)
  const ui = Object.keys(b.registry).filter(
    (k) =>
      b.registry[k].kind === 'view' &&
      components.some((f) => f !== 'ui/filter.js' || b.registry[k].uses.includes('filter')),
  )
  const touched = new Set([...modified, ...direct, ...indirect, ...ui])
  // 링크 제목과 역참조 목록도 문서 HTML에 포함된다.
  if (a.registry)
    for (const id of m.sorted) {
      if (
        sha(a.registry[id] || {}) !== sha(b.registry[id]) ||
        [...b.registry[id].refs.map((r) => r.to.split('#')[0]), ...b.registry[id].consumers].some(
          (k) => a.docs[k]?.title !== b.docs[k]?.title,
        )
      ) touched.add(id)
    }
  const actual = a.files && b.files ? diff(a.files, b.files) : null
  const planned = [...new Set([
    'index.html',
    'search.json',
    ...[...touched].flatMap((k) => [
      ...(a.registry?.[k]?.outputs || []),
      ...(b.registry[k]?.outputs || []),
    ]),
  ])]
  if (ui.length || !!a.files?.['filter.js'] !== m.sorted.some((id) => b.docs[id].kind === 'view'))
    planned.push('filter.js')
  const incidental = actual?.filter((f) => !planned.includes(f)) || []
  if (incidental.length) reasons.push('예상 범위 밖의 산출물 변경 · ' + incidental.join(', '))
  const targets = m.sequence.filter(
    (k) =>
      m.active(k) &&
      (reasons.length ||
        !m.checks[k].documents ||
        Object.values(m.conditions).some(
          (cond) =>
            cond.check === k &&
            (cond.refs.some((ref) => touched.has(ref.split('#')[0])) ||
              m.c.tasks.some(
                (t) => t.id === cond.task && (touched.has(t.flow) || touched.has(t.scenario)),
              )),
        ) ||
        m.checks[k].documents.some((x) => touched.has(x))),
  )
  const selected = expandChecks(m, targets)
  const preserved = Object.keys(b.docs).filter((k) => !touched.has(k))
  const result = {
    project: b.project,
    base: opt.from || a.commit || opt.baseline,
    files,
    changes: fields(a.docs, b.docs),
    modified,
    direct,
    indirect,
    paths,
    previous: a.graph,
    current: b.graph,
    components,
    ui,
    preserved,
    fullGeneration: reasons.length > 0 || !preserved.length,
    fullVerification: selected.length === m.sequence.filter(m.active).length,
    planned,
    actual,
    incidental,
    selected,
    reasons,
    excluded: m.sequence.filter((i) => !selected.includes(i)),
    pending: Object.keys(m.pending),
    unlinked: Object.keys(m.conditions).filter(
      (k) => m.conditions[k].applicability !== 'excluded' && !m.checks[m.conditions[k].check],
    ),
  }
  if (!opt.preview) report('review/impact', '변경 영향 · 원본과 소비 경로', result)
  return result
}
module.exports = { impact, baseline, expandChecks }
