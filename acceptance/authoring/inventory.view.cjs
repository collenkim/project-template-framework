module.exports.render = (doc, deps, { esc }) => {
  if (doc.id !== 'Shipment') return
  const op = deps.Api.operations.ship
  return {
    html:
      '<section class="sample"><p>가상 자료 · 출고 전 5개</p>' +
      '<button data-doc-action="ship" popovertarget="result">' +
      esc(String(op.requestExample.quantity)) +
      '개 출고 예시</button><output id="result" popover>잔량 ' +
      esc(String(op.examples[200].balance)) +
      '개</output></section>',
  }
}
