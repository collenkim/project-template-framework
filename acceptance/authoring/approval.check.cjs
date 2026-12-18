module.exports = ({ manifest, confirm }) => {
  const { Policy, Access, History } = manifest.docs
  const log = []
  let state = 'draft',
    revision = 0
  const has = (user, action) =>
    Access.users[user].some((role) =>
      Access.roles[role].permissions.some((key) => {
        const grant = Access.permissions[key]
        return grant.resource === 'documents' && grant.action === action
      }),
    )
  function act(user, event) {
    if (!History.fields.event.stored.includes(event)) return false
    if (event === 'submitted') {
      if (!has(user, 'submit') || !['draft', 'rejected'].includes(state)) return false
      revision++
    } else {
      if (state !== 'submitted' || !has(user, 'decide')) return false
      if (user === 'author' && !Policy.rule.allowSelfApproval) return false
    }
    log.push([revision, user, event].join(':'))
    state = event
    return true
  }
  act('author', 'submitted')
  confirm('Review/Decide/access', 'self', false, act('author', 'approved'))
  confirm('Review/Decide/access', 'guest', false, act('guest', 'approved'))
  confirm('Review/Decide/access', 'peer', true, act('peer', 'rejected'))
  confirm('Review/Decide/history', 'reject', ['1:author:submitted', '1:peer:rejected'], [...log])
  act('author', 'submitted')
  act('peer', 'approved')
  confirm(
    'Review/Decide/history',
    'resubmit',
    ['1:author:submitted', '1:peer:rejected', '2:author:submitted', '2:peer:approved'],
    [...log],
  )
  confirm('Review/Decide/history', 'closed', false, act('peer', 'rejected'))
  return { status: 'PASS', observed: { log, state, revision } }
}
