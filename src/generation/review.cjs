const { esc: e, exists, read, safe } = require('../shared/base.cjs')
const labels = {
  draft: '미작성',
  link: '미연결',
  verify: '미검증',
  approval: '승인 대기',
  pass: '통과',
  excluded: '적용 제외',
}
const traceLabels = {
  requirement: '요구사항',
  policy: '정책',
  field: '필드',
  operation: 'API',
  node: '흐름 단계',
  action: '화면 동작',
}
const hints = {
  draft: '원본의 빈 항목과 반려 사유를 확인하세요.',
  link: '업무 조건의 refs와 trace를 원본에 연결하세요.',
  verify: '실행 범위와 누락된 사례를 확인하고 전체 검증을 실행하세요.',
  approval: '담당자와 변경 근거를 검토하세요.',
}
const states = {
  PASS: '통과',
  FAIL: '실패',
  BLOCKED: '선행 실패',
  NOT_RUN: '미실행',
  NOT_APPLICABLE: '적용 제외',
  INVALID: '원본 확인 필요',
  STALE: '재검증 필요',
}
const paths = {
  brand: 'M12 2 2 7l10 5 10-5zM2 12l10 5 10-5M2 17l10 5 10-5',
  draft: 'M11 4H4v16h16v-7M8 16l1-4L19 2l3 3-10 10zM16 5l3 3',
  link: 'M9 15 7 17a3 3 0 0 1-4-4l4-4m8 0 2-2a3 3 0 0 1 4 4l-4 4M10 2v4M2 4l4 3M14 18v4M18 17l4 3',
  verify: 'M9 4H5v17h14V4h-4M9 3h6v4H9zM9 14l2 2 4-5',
  approval: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 6v6l4 2',
  pass: 'M4 12l5 5L20 6',
  excluded: 'M4 12h16',
  arrow: 'M8 5l7 7-7 7',
  open: 'M6 18 18 6M6 6h12v12',
  search: 'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
  file: 'M5 2h9l5 5v15H5zM14 2v6h5M9 12h6M9 16h6',
}
const icon = (k) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${paths[k]}"/></svg>`
const anchor = (url, label) => `<a href="${e(url)}">${e(label)}${icon('open')}</a>`
const stamp = (value) =>
  new Date(value).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16)
const value = (x) => (x === undefined ? '—' : e(JSON.stringify(x)))
const header = {
  PASS: '전체 검증 통과',
  FAIL: '전체 검증 실패',
  NOT_RUN: '전체 검증 전',
  STALE: '재검증 필요',
  INVALID: '원본 확인 필요',
}
const text = (k, v) => (v ? `<dt>${e(k)}</dt><dd>${e(v)}</dd>` : '')
const code = (v) => `<code>${e(v)}</code>`
function render(data) {
  const { project, artifact, 검증현황: v, 등록: registry } = data
  const { rows, counts, status, partial, run } = v
  const candidate = artifact ? '../dist/candidates/' + artifact + '/site/' : ''
  const history = run ? '../history/' + run + '/index.html' : ''
  const approval = status === 'INVALID' && ['CASE_APPROVAL', 'REVIEW_SIGNATURE'].includes(v.reason)
  const headline = approval
    ? '검증 기준 승인 대기'
    : partial
      ? '부분 검증 · ' + states[status]
      : header[status]
  const tone = partial ? 'partial' : status
  const required = rows.filter((r) => r.cases && r.group !== 'excluded')
  const passed = required.filter((r) => r.state === 'PASS').length
  const open = counts.draft + counts.link + counts.verify + counts.approval
  const available = (key) => exists(safe('review/' + key + '/index.html'))
  const command = approval
    ? 'project-docs approve-cases --preview'
    : status === 'INVALID'
      ? 'project-docs validate'
      : !candidate
        ? 'project-docs build'
        : partial || status !== 'PASS'
          ? 'project-docs verify --artifact ' + artifact + ' --fresh'
          : 'project-docs status --artifact ' + artifact
  function target(ref) {
    const id = String(ref).split('#')[0]
    return candidate && Object.hasOwn(registry, id) ? anchor(candidate + id + '.html', ref) : e(ref)
  }
  function detail(r, i) {
    const refList = [...new Set([r.scenario, r.flow, ...(r.refs || [])].filter(Boolean))]
    const file =
      r.file &&
      /^(?:src\/|decisions\/|tests\/|docs\.(yaml|lock)$)/.test(r.file) &&
      !r.file.includes('..')
        ? anchor('../' + r.file, r.file)
        : e(r.file)
    const action =
      r.code === 'CASE_APPROVAL'
        ? 'project-docs approve-cases --preview'
        : r.group === 'verify'
          ? command
          : ['draft', 'link'].includes(r.group)
            ? 'project-docs validate'
            : ''
    return `<article data-detail="${i}" ${i ? 'hidden' : ''}>
   <div class="line"><span class="tag ${r.group}">${labels[r.group]}</span><span class="muted">${e(r.state || r.code)}</span></div>
   <h3>${e(r.title)}</h3><p>${e(r.detail)}</p>
   <dl>${text('담당자', r.owner)}${file ? '<dt>원본</dt><dd>' + file + '</dd>' : ''}${text('검사', r.check)}${text('검증 수준', r.level)}${text('실행 방식', { EXECUTED: '직접 실행', REUSED: '증거 재사용' }[r.mode])}${text('사유', r.reason)}</dl>
   ${
     r.trace
       ? '<dl>' +
         Object.entries(r.trace)
           .map(([k, v]) => text(traceLabels[k] || k, v))
           .join('') +
         '</dl>'
       : ''
   }
   ${r.notes?.length ? '<ul>' + r.notes.map((s) => '<li>' + e(s) + '</li>').join('') + '</ul>' : ''}
   ${r.cases ? `<h4>검증 사례 · ${r.cases.length}</h4>` + r.cases.map((x) => `<div class="case"><div class="line"><b>${e(x.test)}</b><small class="${e(x.status)}">${e(states[x.status] || x.status)}</small></div><dl><dt>기대값</dt><dd>${value(x.expected)}</dd><dt>관찰값</dt><dd>${value(x.actual)}</dd></dl></div>`).join('') : ''}
   ${refList.length ? '<h4>연결 문서와 근거</h4><div class="refs">' + refList.map((x) => '<div>' + target(x) + '</div>').join('') + '</div>' : ''}
   ${r.doc ? '<p>' + target(r.doc) + '</p>' : ''}
   ${r.task ? anchor('active/index.html', '작업 현황에서 검토') : ''}
   ${r.evidence && history ? '<p>' + anchor(history + (r.cases ? '#s-conditions' : '#s-rows'), '실행 기록') + '</p><small>' + e(r.evidence) + '</small>' : ''}
   ${hints[r.group] ? '<div class="hint">' + e(hints[r.group]) + (action ? code(action) : '') + '</div>' : ''}
   </article>`
  }
  const row = (
    r,
    i,
  ) => `<button class="row" data-index="${i}" data-group="${r.group}" data-owner="${e(r.owner)}" aria-pressed="${!i}" aria-controls="detail">
   <span class="tag ${r.group}">${e(r.state && r.group === 'verify' ? states[r.state] || r.state : labels[r.group])}</span>
   <span class="subject"><b>${e(r.title)}</b><small>${e(r.detail)}</small></span>
   <span class="owner">${e(r.owner || '—')}</span>${icon('arrow')}</button>`
  const owners = [...new Set(rows.map((r) => r.owner).filter(Boolean))].sort()
  const total = required.length
  const sections = Object.entries(data).filter(([k, x]) => k !== '검증현황' && x !== undefined)
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
 <title>${e(project)} · 검증 현황</title><style>${read(__dirname + '/../../ui/review.css')}</style></head>
 <body><header><div class="wrap"><b>${icon('brand')} 설계 관리</b><span>${e(project)}</span>
 <nav>${v.tasksIncluded || available('active') ? '<a href="active/index.html">작업 현황</a>' : ''}
 ${available('impact') ? '<a href="impact/index.html">변경 영향</a>' : ''}
 ${data.작업 && available('tasks/' + data.작업) ? anchor('tasks/' + data.작업 + '/index.html', '작업 인계') : ''}
 ${candidate ? anchor(candidate + 'index.html', '후보 문서') : ''}</nav></div></header>
 <main class="wrap">
 <div class="heading"><div><h1>검증 현황</h1><span class="pill ${tone}">${e(headline)}</span></div><small>${stamp(v.at)} KST 기준</small></div>
 <div class="metrics">${Object.keys(hints)
   .map(
     (k) => `<button data-filter="${k}" class="${k}" aria-pressed="false">
 <i>${icon(k)}</i><span>${labels[k]}</span><strong>${status === 'INVALID' && k === 'verify' ? '—' : counts[k]}</strong>${icon('arrow')}</button>`,
   )
   .join('')}</div>
 <div class="summary">
 <div><b>승인 문서 ${v.documents}건</b> <span>·</span> ${total ? '필수 조건 <b>' + passed + ' / ' + total + '</b> 통과' : status === 'INVALID' ? '필수 조건 집계 보류' : '등록된 필수 조건 없음'}${counts.excluded ? ' · 제외 ' + counts.excluded + '건' : ''}</div>
 ${total ? '<progress aria-label="필수 조건 통과" max="' + total + '" value="' + passed + '"></progress>' : ''}
 ${history ? anchor(history, '실행 기록 · ' + stamp(v.ended)) : ''}
 </div>
 ${status === 'STALE' || status === 'INVALID' || partial ? '<div class="notice">' + e(partial ? '부분 검증 결과입니다. 게시하려면 전체 검증을 실행하세요.' : status === 'STALE' ? '원본 또는 실행 근거가 달라 이전 통과 결과를 제외했습니다.' : '검증을 시작할 수 없습니다. 아래 원본과 승인 상태를 확인하세요.') + ' ' + e(v.reason) + '</div>' : ''}
 <div class="columns"><section class="panel list">
 <div class="toolbar"><h2>검토 목록 <small id="count" role="status"></small></h2><button id="reset">초기화</button></div>
 <div class="controls"><label>${icon('search')}<input id="query" aria-label="문서, 필드, 조건, 검사 검색" type="search" placeholder="문서, 필드, 조건, 검사 검색"></label>
 <select id="filter" aria-label="상태"><option value="all">모든 상태</option><option value="open">조치 필요 (${open})</option>${Object.entries(
   labels,
 )
   .map(([key, v]) => '<option value="' + key + '">' + v + '</option>')
   .join('')}</select>
 <select id="owner" aria-label="담당자"><option value="">모든 담당자</option>${owners.map((s) => '<option>' + e(s) + '</option>').join('')}</select></div>
 <div class="table-head"><span>상태</span><span>문서 · 조건 · 검사</span><span>담당자</span></div>
 <div id="rows">${rows.map(row).join('')}</div><p class="empty" id="empty" ${rows.length ? 'hidden' : ''}>${rows.length ? '조건에 맞는 항목이 없습니다.' : '표시할 항목이 없습니다.'}</p></section>
 <aside class="panel" id="detail" aria-label="항목 상세"><h2>항목 상세</h2>${rows.map(detail).join('')}<p class="empty" id="choose" ${rows.length ? 'hidden' : ''}>목록에서 항목을 선택하세요.</p></aside></div>
 <div class="meta"><div><b>검증 기준</b> · ${e(artifact || '후보 없음')}${run ? ' · 실행 ' + e(run) : ''}</div>${code(command)}</div>
 <details class="panel raw" id="source"><summary>문서 등록 정보와 검사 정의</summary>
 ${sections.map(([k, v]) => '<details id="s-' + e(k) + '"><summary>' + e(k) + '</summary><pre>' + e(JSON.stringify(v, null, 2)) + '</pre></details>').join('')}</details>
 <footer><div>${v.tasksIncluded ? '작업 게시 대기 포함 ·' : '작업 게시 대기까지 확인하려면'} <b>project-docs dashboard</b> 실행 후 새로고침</div> <span>${anchor('report.json', 'JSON 기록')} ${exists(safe('history')) ? anchor('../history/', '전체 이력') : ''}</span></footer>
 </main><script>${read(__dirname + '/../../ui/review.js')}</script></body></html>`
}
module.exports = { render }
