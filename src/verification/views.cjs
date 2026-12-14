const { ok } = require('../shared/base.cjs')
// 실제 문서 탐색과 사용자 클릭을 각 화면 및 뷰포트별로 관찰한다.
function requirements(spec, manifest) {
  if (!spec.handoff) return []
  return (spec.documents || []).flatMap((id) => {
    const d = manifest.docs[id]
    if (d?.kind !== 'view') return []
    const widths = manifest.config.widths || [null]
    return widths.flatMap((width) =>
      Object.keys(d.actions).map((action) => ({ id, width, action })),
    )
  })
}
async function observe(page, events) {
  await page.exposeFunction('__projectDocsClick', (file, width, action) => {
    events.push({ id: file.replace(/\.html$/, ''), width, action })
  })
  await page.addInitScript(() => {
    document.addEventListener(
      'click',
      (e) => {
        if (!e.isTrusted) return
        const control = e.target.closest('[data-doc-action],.sample a,.sample button')
        if (control)
          window.__projectDocsClick(
            location.pathname.split('/').pop(),
            innerWidth,
            control.dataset.docAction || null,
          )
      },
      true,
    )
  })
}
function verifyViews(spec, manifest, events) {
  const expected = requirements(spec, manifest)
  for (const item of expected) {
    const only = Object.keys(manifest.docs[item.id].actions).length === 1
    ok(
      events.some(
        (e) =>
          e.id === item.id &&
          (item.width === null || item.width === e.width) &&
          (item.action === e.action || (!e.action && only)),
      ),
      'VIEW_NOT_RUN',
      item.id,
      item,
      events,
    )
  }
  return expected
}
module.exports = { observe, verifyViews }
