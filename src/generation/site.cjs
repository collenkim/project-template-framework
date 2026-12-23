const {
  fs,
  sha,
  ok,
  safe,
  read,
  json,
  exists,
  hashes,
  git,
  write,
  esc,
} = require('../shared/base.cjs')
const { pre, page, ui } = require('./layout.cjs')
function render(m, reuse) {
  const out = {},
    data = {},
    cards = [],
    search = []
  const link = (id) => '<a href="' + id + '.html">' + esc(m.docs[id].title) + ' · ' + id + '</a>'
  function renderDocument(id, tasks) {
    const d = m.docs[id],
      r = m.registry[id],
      deps = Object.fromEntries(m.graph[id].map((k) => [k, data[k]]))
    if (reuse?.ids.has(id)) {
      for (const name of r.outputs) {
        const bytes = fs.readFileSync(safe(reuse.root + '/' + name))
        ok(sha(bytes) === reuse.files[name], 'FILES', name, reuse.files[name], sha(bytes))
        out[name] = bytes.toString('utf8')
      }
      data[id] = JSON.parse(out[id + '.json'])
      return
    }
    const generated = r.grants ? { grants: r.grants } : {},
      parts = []
    for (const { code } of m.plugins) {
      const result = code.render?.(d, deps, { esc, ui, ok }) || {}
      Object.assign(generated, result.data)
      if (result.html) parts.push(result.html)
      for (const [k, v] of Object.entries(result.extra || {})) {
        ok(
          r.outputs.slice(2).includes(k) && !Object.hasOwn(out, k),
          'UNREGISTERED',
          id,
          r.outputs,
          k,
        )
        out[k] = v
      }
    }
    data[id] = { ...d, generated }
    const content =
      (m.c.profile
        ? '<article><p>' +
          esc(d.domain) +
          ' · 담당 ' +
          esc(d.owner) +
          '</p><p>' +
          esc(d.purpose) +
          '</p>' +
          Object.entries(d.sections || {})
            .map(
              ([name, value]) =>
                '<h2>' + esc(name) + '</h2><p>' + esc(value).replace(/\r?\n/g, '<br>') + '</p>',
            )
            .join('') +
          (r.grants ? '<h2>역할과 사용자별 최종 권한</h2>' + pre(r.grants) : '') +
          '</article>'
        : '') +
      parts.join('') +
      (d.body
        ? d.body
            .split(/\r?\n/)
            .map((line) =>
              /^#{1,6} /.test(line)
                ? '<h2>' + esc(line.replace(/^#+ /, '')) + '</h2>'
                : '<p>' + esc(line).replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>') + '</p>',
            )
            .join('')
        : '')
    out[id + '.html'] = page(
      m.c.project,
      d.title,
      content +
        '<article><strong>' +
        id +
        ' · ' +
        d.kind +
        ' · 승인</strong><p>수정 위치 ' +
        esc(d.file) +
        ' #' +
        id +
        '</p><h2>출처와 참조</h2><nav>' +
        m.nav[id].map(link).join(' ') +
        '</nav>' +
        pre(r.refs) +
        '<h2>사용 문서</h2><nav>' +
        r.consumers.map(link).join(' ') +
        '</nav><h2>정의와 생성 결과</h2>' +
        pre(data[id]) +
        '<h2>업무 조건과 검사</h2>' +
        pre(tasks) +
        pre(r.checks) +
        '<p>생성 파일 ' +
        r.outputs.map((f) => '<a href="' + esc(f) + '">' + esc(f) + '</a>').join(' ') +
        '</p></article>',
    )
    out[id + '.json'] = JSON.stringify(data[id], null, 2)
  }
  for (const id of m.sorted) {
    const d = m.docs[id],
      r = m.registry[id]
    const tasks = Object.values(m.conditions).filter(
      (t) =>
        t.refs.some((x) => x.split('#')[0] === id) ||
        m.c.tasks?.some((item) => item.id === t.task && [item.flow, item.scenario].includes(id)),
    )
    renderDocument(id, tasks)
    search.push({
      id,
      title: d.title,
      kind: d.kind,
      text: JSON.stringify(data[id]),
      tasks: tasks.map((t) => t.task),
    })
    for (const k of r.outputs) ok(typeof out[k] === 'string', 'MISSING_OUTPUT', id, k, '없음')
    cards.push(
      '<article data-id="' +
        id +
        '"><small>' +
        d.kind +
        ' / ' +
        id +
        '</small><h2>' +
        link(id) +
        '</h2><p>원본 · ' +
        esc(d.file) +
        '</p></article>',
    )
  }
  const select = (label, items) =>
    '<select aria-label="' +
    label +
    '"><option value="">' +
    label +
    '</option>' +
    items.map((x) => '<option>' + esc(x) + '</option>').join('') +
    '</select>'
  out['search.json'] = JSON.stringify(search)
  out['index.html'] = page(
    m.c.project,
    '문서 탐색',
    '<article class="bar"><input type="search" placeholder="문서·용어 검색">' +
      select('모든 유형', [...new Set(search.map((t) => t.kind))]) +
      select(
        '모든 업무',
        (m.c.tasks || []).map((t) => t.id),
      ) +
      '<strong>승인 ' +
      search.length +
      '건</strong></article><div class="grid">' +
      cards.join('') +
      '</div><script>{const rows=' +
      JSON.stringify(search).replaceAll('<', '\\u003c') +
      ', [q,k,t]=document.querySelectorAll("input,select");document.oninput=()=>rows.forEach(x=>{document.querySelector("[data-id="+x.id+"]").hidden=!(x.text.toLowerCase().includes(q.value.toLowerCase())&&(!k.value||k.value===x.kind)&&(!t.value||x.tasks.includes(t.value)))})}</script>',
  )
  if (search.some((x) => x.kind === 'view'))
    out['filter.js'] = read(__dirname + '/../../ui/filter.js')
  return out
}
function inspect(root, manifest) {
  const list = hashes(root),
    search = json(root + '/search.json')
  for (const item of search)
    ok(
      list[item.id + '.html'] && read(root + '/index.html').includes('href="' + item.id + '.html"'),
      'INDEX',
      root,
      item.id,
      '누락',
    )
  for (const f in list)
    if (f.endsWith('.html'))
      for (const [, to] of read(root + '/' + f).matchAll(/(?:href|src)=["']([^"']+)["']/g))
        ok(Object.hasOwn(list, to.split('#')[0]), 'BROKEN_LINK', f, '존재하는 내부 파일', to)
  ok(sha(list) === sha(manifest.files), 'FILES', root, manifest.files, list)
  return list
}
function snapshot(m, outputs) {
  return {
    project: m.c.project,
    hash: m.hash,
    paths: m.paths,
    graph: m.graph,
    docs: m.docs,
    lock: m.l,
    registry: m.registry,
    files: outputs,
  }
}
function preserved(m, opt) {
  ok(/^[a-f0-9]{24}$/.test(opt.from), 'BLOCKED', '--from', '기준 후보 ID', opt.from)
  const dir = safe('dist/candidates/' + opt.from)
  const file = safe(dir + '/manifest.json')
  ok(exists(file), 'BLOCKED', '--from', '보존할 기준 후보', opt.from)
  const a = json(file)
  ok(sha(a).slice(0, 24) === opt.from, 'BLOCKED', file, '기준 후보 지문 일치', opt.from)
  const plan = require('./impact.cjs').impact(m, opt, null, a)
  ok(
    !plan.fullGeneration,
    'BLOCKED',
    'build --affected',
    '같은 프로젝트의 기준 후보와 부분 생성 범위',
    plan.reasons.length ? plan.reasons : ['전체 생성으로 확대'],
  )
  return { root: dir + '/site', files: a.files, ids: new Set(plan.preserved) }
}
function build(m, opt = {}) {
  const reuse = opt.affected ? preserved(m, opt) : null
  const out = render(m, reuse),
    files = Object.fromEntries(
      Object.keys(out)
        .sort()
        .map((k) => [k, sha(out[k])]),
    )
  let commit = null
  try {
    commit = git('rev-parse', 'HEAD')
  } catch {}
  const manifest = { ...snapshot(m, files), commit, config: m.c }
  const id = sha(manifest).slice(0, 24),
    dir = safe('dist/candidates/' + id)
  const fresh = !exists(dir)
  if (fresh) {
    for (const [k, v] of Object.entries(out)) write(dir + '/site/' + safe(k), v)
    write(dir + '/manifest.json', manifest)
  }
  candidate(id, m)
  require('../storage/inventory.cjs').built(id, dir, fresh)
  return { id, dir, files, ...(reuse ? { preserved: [...reuse.ids] } : {}) }
}
function candidate(id, m) {
  ok(/^[a-f0-9]{24}$/.test(id), 'ARTIFACT', '--artifact', '후보 ID', id)
  const dir = safe('dist/candidates/' + id),
    a = json(dir + '/manifest.json')
  ok(sha(a).slice(0, 24) === id, 'MANIFEST', dir, id, sha(a))
  ok(
    m.hash === a.hash && sha(a.lock) === sha(m.l) && a.project === m.c.project,
    'STALE',
    dir,
    a.hash,
    m.hash,
  )
  inspect(dir + '/site', a)
  return a
}
function report(dir, title, obj, back) {
  const names = {
    project: '프로젝트',
    run: '실행',
    artifact: '후보',
    selected: '선택한 검사',
    status: '판정',
    rows: '검사와 실행 근거',
    conditions: '조건별 실행 결과',
    traceability: '업무별 연결·검증 공백',
    provenance: '검증 범위·원본·승인 지문',
    unmet: '미확인 조건',
    started: '시작',
    ended: '종료',
    environment: '실행 환경',
    partial: '부분 검사 여부',
    modified: '직접 수정',
    direct: '직접 영향',
    indirect: '간접 영향',
    paths: '변경 전후 소비 경로',
    preserved: '유지',
    actual: '생성 결과 차이',
    planned: '생성 예정',
    fullGeneration: '전체 생성 필요',
    fullVerification: '전체 검사 필요',
    base: '비교 기준',
    changes: '필드 차이',
    excluded: '제외',
    reasons: '검사 확대 사유',
    unlinked: '미연결',
    handoff: '실제 게시 확인',
    pending: '결정 목록',
    recovery: '복구',
    context: '작업 자료',
    scope: '허용 범위',
    feedback: '다음 작업',
    events: '실행 이력',
    current: '현재성',
    request: '요청',
    baseline: '기준선 ID',
    task: '작업 ID',
    field: '허용 필드',
    state: '단계',
    reason: '사유',
    confirmed: '확인한 실행',
    approval: '승인 근거 실행',
    error: '오류',
  }
  const heading =
    '<article class="bar">' +
    Object.keys(obj)
      .map((k) => '<a href="#s-' + esc(k) + '">' + esc(names[k] || k) + '</a>')
      .join('') +
    '</article>'
  write(dir + '/report.json', obj)
  write(
    dir + '/index.html',
    page(
      obj.project || '관리',
      title,
      heading +
        '<p>실행 당시 스냅샷 · 현재 상태는 project-docs status --artifact ' +
        esc(obj.artifact || '후보ID') +
        ' 로 재확인</p>' +
        Object.entries(obj)
          .map(
            ([k, v]) =>
              '<details open id="s-' +
              esc(k) +
              '"><summary>' +
              esc(names[k] || k) +
              '</summary>' +
              pre(v) +
              '</details>',
          )
          .join(''),
      back || 'report.json',
    ),
  )
}
module.exports = { build, candidate, inspect, snapshot, render, pre, page, report }
