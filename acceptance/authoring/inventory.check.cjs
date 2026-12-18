module.exports = ({ manifest, confirm }) => {
  const { Api, Policy, Stock } = manifest.docs
  const op = Api.operations.ship
  confirm('Ship/Decide/contract', 'route', 'POST /stock/{sku}/shipments', op.method + ' ' + op.path)
  confirm('Ship/Decide/contract', 'codes', ['200', '400', '409'], Object.keys(op.responses))
  confirm('Ship/Decide/contract', 'quantity', 'integer', op.request.quantity.type)
  confirm(
    'Ship/Decide/contract',
    'sku',
    ['string', true, true],
    [Stock.fields.sku.type, Stock.fields.sku.required, op.pathParams.includes('sku')],
  )
  function item() {
    let balance = 5
    const completed = new Set()
    return ({ requestId, quantity }) => {
      if (!Number.isInteger(quantity) || quantity < op.request.quantity.minimum)
        return [400, balance]
      if (completed.has(requestId)) return [200, balance]
      if (balance - quantity < Policy.rule.minimumStock) return [409, balance]
      balance -= quantity
      completed.add(requestId)
      return [200, balance]
    }
  }
  const ship = item()
  const normal = ship(op.requestExample)
  const retry = ship(op.requestExample)
  const once = (quantity) => item()({ requestId: 'single', quantity })
  const observed = {
    normal,
    retry,
    all: once(5),
    short: once(6),
    zero: once(0),
    fraction: once(1.5),
  }
  for (const [test, expected] of Object.entries({
    normal: [200, 2],
    retry: [200, 2],
    all: [200, 0],
    short: [409, 5],
    zero: [400, 5],
    fraction: [400, 5],
  }))
    confirm('Ship/Decide/result', test, expected, observed[test])
  confirm('Ship/Decide/contract', 'example', 2, op.examples['200'].balance)
  return { status: 'PASS', observed }
}
