const { esc: e, read } = require('../shared/base.cjs')
const stages = {
  editing: '진행 중',
  ready: '게시 대기',
  conflict: '충돌',
  blocked: '확인 필요',
  waiting: '선행 대기',
  stale: '재검증',
  PUBLISHED: '게시 완료',
  CANCELLED: '취소',
  ARCHIVED: '보관',
}
const icons = {
  work: 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
  decisions: 'M6 3h12a2 2 0 0 1 2 2v16H4V5a2 2 0 0 1 2-2M8 9h8M8 14l2 2 5-5',
  failures: 'M12 3 2 21h20ZM12 9v5M12 17v.1',
  storage: 'M3 6a9 3 0 1 1 18 0 9 3 0 1 1-18 0v12a9 3 0 0 0 18 0V6M3 12a9 3 0 0 0 18 0',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0M15 15l6 6',
  arrow: 'm9 6 6 6-6 6',
  ready: 'm5 12 4 4 10-10',
  mark: 'M12 2 2 7l10 5 10-5ZM2 12l10 5 10-5M2 17l10 5 10-5',
}
const icon = (k) => `<svg aria-hidden="true" viewBox="0 0 24 24"><path d="${icons[k]}"/></svg>`
const date = (v) =>
  v ? e(new Date(v).toLocaleString('sv-SE', { timeZone: 'Asia/Seoul' }).slice(0, 16)) : '—'
function bytes(n) {
  const scale = ['B', 'KiB', 'MiB', 'GiB', 'TiB']
  let i = 0
  while (n >= 1024 && i < 4) {
    n /= 1024
    i++
  }
  return n.toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + ' ' + scale[i]
}
const empty = (s) => `<p class="empty">${e(s)}</p>`
const detail = (label, v) => `<dt>${e(label)}</dt><dd>${e(v || '—')}</dd>`
const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v))
const delta = (fields) =>
  fields
    ?.map((f) => detail(f.doc + '#' + f.field, show(f.before) + ' → ' + show(f.after)))
    .join('') || ''
function command(value) {
  return `<div class="cmd"><code>${e(value)}</code><button type="button" data-copy>복사</button></div>`
}
function peers(graph, collision) {
  if (!graph) return ''
  return graph.peers
    .filter((p) => p.collision === collision)
    .map((p) => {
      const reasons = [
        ...p.fields,
        p.expectation,
        !p.collision && p.documents.length && '관련 문서 ' + p.documents.join(', '),
        p.consumers.length && '두 작업의 영향을 받는 문서 ' + p.consumers.join(', '),
      ].filter(Boolean)
      return detail(
        p.collision ? '충돌 작업' : '관련 작업',
        [p.owner || '미지정', p.task, ...reasons].join(' · '),
      )
    })
    .join('')
}
function task(row) {
  const fields = (row.targets || [row]).map((t) => t.doc + '#' + t.field)
  const g = row.graph,
    proof = row.proof
  const label = row.stage || row.state
  const owner = row.owner || '미지정'
  return `<details class="task" data-stage="${e(label)}" data-owner="${e(owner)}" data-idle="${!!row.idle}" data-text="${e([row.request, row.task, owner, ...fields].join(' '))}">
 <summary><span><b>${e(row.request)}</b><small>${e(fields[0])}${fields.length > 1 ? ' 외 ' + (fields.length - 1) + '개' : ''}</small></span>
 <span class="by">${e(owner)}</span><span><span class="pill ${e(label)}">${e(stages[label] || label)}</span>${row.idle ? '<small>장기 미완료</small>' : ''}</span><span class="when">${date(row.updated)}</span>${icon('arrow')}</summary>
 <div class="body">${row.next ? `<b>${e(row.next)}</b>${command(row.command)}` : ''}
 <dl>${detail('작업 ID', row.task)}${detail('작업 경로', row.path)}${detail('범위', fields.join(' · '))}
 ${peers(g, true)}
 ${row.expectation ? detail('기대값 파일', row.expectation) : ''}
 ${row.exclusive ? detail('범위 보호', '작업 종료까지 중복 등록 차단') : ''}
 ${proof ? detail('검증 상태', proof.current + ' · ' + proof.reason) + detail('변경 파일', proof.changed?.join(', ')) + detail('미수정 필드', proof.unchanged?.map((x) => x.doc + '#' + x.field).join(', ')) : ''}
 ${delta(row.prepared?.delta)}
 ${row.artifact ? detail('후보', row.prepared?.artifact || row.artifact) : ''}
 ${row.verification ? detail('검증 실행', row.prepared?.verification || row.verification) : ''}
 ${peers(g, false)}
 ${g?.unavailable.map((u) => detail('선행 중단', [u.owner || '미지정', u.task, u.state === 'CANCELLED' ? '취소' : '보관'].join(' · '))).join('') || ''}
 ${g?.waiting.length && !g.unavailable.length ? detail('선행 대기', g.waiting.join(', ')) : ''}
 ${g?.dependents.length ? detail('후속 작업', g.dependents.join(', ')) : ''}
 ${row.recheck ? detail('기준 변경', '현재 게시 기준에서 통합 검증 필요') : ''}
 ${row.error ? detail('최근 오류', row.error.message) : ''}
 ${row.transfers?.map((x) => detail('인계', x.from + ' → ' + x.to + ' · ' + x.reason)).join('') || ''}
 ${proof?.changedSinceTransfer ? detail('인계 이후', '입력 변경됨') : ''}
 ${row.publication ? detail('게시 ID', row.publication) : ''}
 ${row.archived ? detail('보관 사유', row.archived.reason) : ''}</dl></div></details>`
}
function storage(s) {
  const names = {
    dist: '후보·게시',
    archive: '복구 자료',
    history: '검증 기록',
    review: '검토 자료',
    '.work': '작업 공간',
    '.cache': '캐시',
  }
  const entries = Object.entries(s.areas).sort((a, b) => b[1] - a[1])
  return `<div class="space"><p><strong>${bytes(s.bytes)}</strong> / ${bytes(s.policy.budget)}</p>
 <div class="meter" aria-hidden="true">${entries.map(([, n], i) => `<i class="c${i}" style="width:${(100 * n) / (s.bytes || 1)}%"></i>`).join('')}</div>
 ${entries.map(([key, n], i) => `<div class="legend"><i class="c${i}"></i>${e(names[key] || key)}<span>${bytes(n)}</span></div>`).join('')}
 ${s.warning === '없음' ? '' : `<p class="warn">${e(s.warning)}${s.excess ? ' · ' + bytes(s.excess) + ' 초과' : ''}</p>`}</div>`
}

function render(d) {
  const rows = d.미완료,
    pub = d.게시,
    integrity = d.게시파일,
    s = d.용량
  const count = (k) => rows.filter((r) => r.stage === k).length
  const owners = [...new Set([...rows, ...d.종료].map((r) => r.owner || '미지정'))]
  const nav = {
    work: '작업 현황',
    history: '게시 기록',
    decisions: '결정 관리',
    failures: '검사 실패',
    storage: '저장 공간',
  }
  const metrics = [
    ['all', '미완료', rows.length, 'work'],
    ['ready', '게시 대기', count('ready'), 'ready'],
    ['conflict', '충돌', count('conflict'), 'failures'],
    ['idle', '장기 미완료', d.장기미완료.length, 'history'],
  ]
  const list = (id, body) =>
    `<section class="panel" data-page="${id}" hidden><h2>${nav[id]}</h2>${body}</section>`
  const item = (title, meta, body) =>
    `<article><small>${e(meta)}</small><b>${e(title)}</b>${body}</article>`
  const published = d.게시결정
    .map((r) =>
      item(
        r.reason,
        date(r.at) + ' · ' + r.run,
        `<dl>${detail('커밋', r.commit)}${delta(r.change?.fields)}${r.adopted?.map((x) => detail(x.id, x.basis)).join('') || ''}</dl>`,
      ),
    )
    .join('')
  const decision = d.결정
    .map((r) =>
      item(
        r.id,
        (r.status === 'adopted' ? '채택' : '결정 대기') + ' · ' + r.date,
        `<p>${e(r.basis || r.reason)}</p><small>${e(r.file)} · ${e(r.related?.join(', '))}</small>`,
      ),
    )
    .join('')
  const failure = d.실패
    .map((r) =>
      item(
        r.status + ' · ' + r.artifact,
        date(r.at) + ' · ' + r.run,
        `<p>${e(r.errors?.map((x) => x.check + ' · ' + (x.code || x.status)).join(', '))}</p><code>history/${e(r.run)}/report.json</code>`,
      ),
    )
    .join('')
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${e(d.프로젝트)} · 설계 관리</title><style>${read(__dirname + '/../../ui/dashboard.css')}</style></head>
 <body><header><div class="wrap"><span class="brand">${icon('mark')}설계 관리</span><span class="project">${e(d.프로젝트)}</span>
 ${d.문서관리 ? '<a href="../index.html">검증 현황</a>' : ''}${integrity.status === 'PASS' ? '<a href="../../dist/local/index.html">게시 문서 ↗</a>' : ''}</div></header>
 <main class="wrap"><nav aria-label="관리 메뉴">${Object.entries(nav)
   .map(
     ([id, label]) =>
       `<a href="#${id}" data-nav="${id}" data-title="${label}">${icon(id)}${label}${id === 'failures' && d.실패.length ? `<span>${d.실패.length}</span>` : ''}</a>`,
   )
   .join('')}</nav>
 <div class="heading"><h1>작업 현황</h1><small>${date(d.시각)} KST 기준 · 정적 기록</small></div>
 ${d.복구필요.map((path) => `<div class="warn">중단된 처리 확인 · ${e(path)}${command(path.includes('cleanup') ? 'project-docs cleanup --preview' : 'project-docs recover')}</div>`).join('')}
 <div data-page="work"><div class="metrics">${metrics.map(([k, label, n, i]) => `<button data-filter="${k}">${icon(i)}<span>${label}</span><strong>${n}</strong></button>`).join('')}</div>
 <div class="columns"><div class="panel queue">
 <div class="toolbar"><h2>작업 목록 <span id="count" role="status"></span></h2><label>${icon('search')}<input type="search" placeholder="작업·문서·담당자 검색" aria-label="작업 검색"></label></div>
 <div class="tools"><select id="status" aria-label="작업 상태"><option value="all">미완료 전체</option>${Object.entries(
   stages,
 )
   .slice(0, 6)
   .map(([k, v]) => `<option value="${k}">${v}</option>`)
   .join(
     '',
   )}<option value="idle">장기 미완료</option><option value="closed">종료된 작업</option></select>
 <select id="owner" aria-label="담당자"><option value="">모든 담당자</option>${owners.map((o) => `<option>${e(o)}</option>`).join('')}</select><button id="reset">초기화</button></div>
 <div class="head"><span>작업 / 원본</span><span>담당자</span><span>상태</span><span>최근 변경</span></div>
 ${[...rows, ...d.종료].map(task).join('')}<p class="empty" id="empty">조건에 맞는 작업이 없습니다.</p></div>
 <aside><section class="panel"><h2>현재 게시본</h2><p class="pill ${integrity.status === 'PASS' ? 'ready' : 'blocked'}">${e(integrity.reason)}</p>
 ${pub ? `<b>${date(pub.at)}</b><small>커밋 ${e(pub.commit?.slice(0, 10))} · 파일 ${integrity.files || 0}개</small><code>${e(pub.run)}</code>` : ''}
 <p>실제 화면 동작은 별도로 확인하세요.</p>${command('project-docs check-local')}</section>
 <section class="panel"><h2>저장 공간</h2>${storage(s)}<a href="#storage">보관 정책 보기 →</a></section></aside></div></div>
 ${list('history', published || empty('게시 기록이 없습니다.'))}
 ${list('decisions', decision || empty('등록된 결정이 없습니다.'))}
 ${list('failures', failure || empty('미해결 검사가 없습니다.'))}
 ${list('storage', storage(s) + `<dl>${detail('이전 게시본', s.policy.previous + '개') + detail('캐시', bytes(s.policy.cacheBytes) + ' · ' + s.policy.days + '일') + detail('미게시 후보', s.policy.candidateDays + '일') + detail('해결한 실패', s.policy.failureDays + '일') + detail('장기 미완료', s.policy.idleDays + '일') + detail('종료 작업', s.policy.closedTaskDays + '일 후 수동 정리') + detail('Git 별도 용량', s.git.status === 'PASS' ? bytes(s.git.bytes) + ' · 작업 참조 ' + s.git.taskRefs + '개 · 게시 참조 ' + s.git.publicationRefs + '개' : s.git.reason) + detail('자동 정리', s.policy.auto ? '사용' : '해제')}</dl><p>정리 전 삭제 대상과 보호 이유를 확인하세요.</p>${command('project-docs cleanup --preview')}<p>종료 작업 요약을 남기고 중복 기록과 master에 반영한 참조를 정리합니다.</p>${command('project-docs compact --preview')}`)}
 <footer>갱신은 프로젝트 폴더에서 <code>project-docs dashboard</code> 실행 후 새로고침<a href="report.json">JSON 기록 ↗</a></footer>
 </main><script>${read(__dirname + '/../../ui/dashboard.js')}</script></body></html>`
}
module.exports = { render }
