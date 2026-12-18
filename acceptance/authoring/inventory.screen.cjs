module.exports = ({ browser, confirm }) =>
  browser(async (client) => {
    await client.go('Shipment.html')
    const button = client.page.locator('[data-doc-action="ship"]')
    const result = client.page.locator('#result')
    const label = await button.innerText()
    const before = await result.isVisible()
    await button.click()
    await result.waitFor({ state: 'visible' })
    const observed = [label, before, await result.innerText()]
    confirm('Ship/Decide/display', 'ship', ['3개 출고 예시', false, '잔량 2개'], observed)
    return { status: 'PASS', observed: { shipment: observed } }
  })
