module.exports = ({ manifest, confirm }) => {
  const { Access, Policy, Booking } = manifest.docs
  const allowed = (user) =>
    Access.users[user].some((id) =>
      Access.roles[id].permissions.some((key) => {
        const p = Access.permissions[key]
        return p.resource === 'rooms' && p.action === 'reserve'
      }),
    )
  confirm('Reserve/Decide/permission', 'visitor', false, allowed('guest'))
  confirm('Reserve/Decide/permission', 'member', true, allowed('sam'))
  const existing = { room: 'A', start: 540, end: 600, state: 'reserved' }
  const before = (a, b) => (Policy.rule.endExclusive ? a < b : a <= b)
  const results = {}
  function check(test, expected, start, end, room = 'A', prior = existing) {
    const overlap =
      prior.room === room &&
      prior.state !== 'cancelled' &&
      before(start, prior.end) &&
      before(prior.start, end)
    const invalid =
      start < Booking.fields.start.minimum || end > Booking.fields.end.maximum || start >= end
    const result = !allowed('sam')
      ? 'denied'
      : invalid
        ? 'invalid'
        : overlap
          ? 'conflict'
          : 'reserved'
    confirm('Reserve/Decide/slot', test, expected, result)
    results[test] = result
  }
  check('overlap', 'conflict', 599, 630)
  check('duplicate', 'conflict', 540, 600)
  check('empty', 'invalid', 600, 600)
  check('adjacent', 'reserved', 600, 660)
  check('otherRoom', 'reserved', 540, 600, 'B')
  check('cancelled', 'reserved', 540, 600, 'A', { ...existing, state: 'cancelled' })
  return { status: 'PASS', observed: results }
}
