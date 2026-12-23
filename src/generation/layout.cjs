const { read, esc } = require('../shared/base.cjs')
const pre = (v) => '<pre>' + esc(JSON.stringify(v, null, 2)) + '</pre>'
function page(project, title, body, back = 'index.html') {
  return (
    '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    esc(title) +
    '</title><style>' +
    read(__dirname + '/../../ui/style.css') +
    '</style><header><div><a href="' +
    back +
    '">◈ ' +
    esc(project) +
    ' / 설계 자료실</a><span>확정 원본 · 로컬</span></div></header><main><h1>' +
    esc(title) +
    '</h1>' +
    body +
    '</main></html>'
  )
}
function ui({ label, options, rows, dialog, openAction, confirmAction, closeAction }) {
  const action = (id) => id ? ' data-doc-action="' + esc(id) + '"' : ''
  return (
    '<section class="sample"><small>가상 자료 · 업무 화면 예시</small><div class="bar"><label for="filter">' +
    esc(label) +
    '</label><select disabled id="filter"><option value="">전체</option>' +
    options.map((o) => '<option>' + esc(o) + '</option>').join('') +
    '</select></div><ul id="rows">' +
    rows
      .map(
        (r) =>
          '<li data-value="' +
          esc(r.value) +
          '">' +
          (r.href ? '<a href="' + esc(r.href) + '"' + action(r.action) + '>' + esc(r.text) + '</a>' : esc(r.text)) +
          '</li>',
      )
      .join('') +
    '</ul><script src="filter.js"></script><script>attachFilter(document.querySelector("#filter"),document.querySelector("#rows"));document.querySelector("#filter").disabled=false</script>' +
    (dialog
      ? '<button id="openDialog"' + action(openAction) + '>' +
        esc(dialog) +
        '</button><dialog><h2>' +
        esc(dialog) +
        '</h2><p>계속 진행할까요?</p><form method="dialog"><button value="close"' +
        action(closeAction) +
        '>돌아가기</button> <button value="ok"' +
        action(confirmAction) +
        '>확인</button></form></dialog><output id="outcome"></output><script>{const b=document.querySelector("#openDialog"),d=document.querySelector("dialog");let y;b.onclick=()=>{y=scrollY;d.showModal()};d.onclose=()=>{b.focus({preventScroll:true});scrollTo(0,y);document.querySelector("#outcome").textContent=d.returnValue==="ok"?"처리 완료":""}}</script>'
      : '') +
    '</section>'
  )
}
module.exports = { pre, page, ui }
