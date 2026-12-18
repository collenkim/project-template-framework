{
  const one = (s) => document.querySelector(s)
  const all = (s) => [...document.querySelectorAll(s)]
  const cards = all('[data-filter]'),
    rows = all('[data-index]'),
    details = all('[data-detail]')
  const filter = one('#filter'),
    query = one('#query'),
    owner = one('#owner'),
    panel = one('#detail')
  const search = rows.map((row, i) =>
    (row.textContent + ' ' + details[i].textContent).toLowerCase(),
  )
  function show(row, focus = false) {
    rows.forEach((r) => r.setAttribute('aria-pressed', r === row))
    details.forEach((d) => (d.hidden = d.dataset.detail !== row?.dataset.index))
    one('#choose').hidden = !!row
    panel.scrollTop = 0
    if (focus && window.matchMedia('(max-width:760px)').matches) {
      panel.tabIndex = -1
      panel.focus({ preventScroll: true })
      panel.scrollIntoView({ block: 'start' })
    }
  }
  function update() {
    const kind = filter.value,
      q = query.value.trim().toLowerCase()
    cards.forEach((b) => b.setAttribute('aria-pressed', kind === b.dataset.filter))
    const visible = rows.filter((row, i) => {
      const group = row.dataset.group
      const matches =
        kind === 'all' ||
        kind === group ||
        (kind === 'open' && !['pass', 'excluded'].includes(group))
      row.hidden = !(
        matches &&
        (!owner.value || row.dataset.owner === owner.value) &&
        search[i].includes(q)
      )
      return !row.hidden
    })
    one('#count').textContent = visible.length + '건'
    one('#empty').hidden = !!visible.length
    show(visible[0])
  }
  cards.forEach(
    (b) =>
      (b.onclick = () => {
        filter.value = filter.value === b.dataset.filter ? 'all' : b.dataset.filter
        update()
      }),
  )
  rows.forEach((row) => (row.onclick = () => show(row, true)))
  query.oninput = filter.onchange = owner.onchange = update
  one('#reset').onclick = () => {
    filter.value = 'all'
    query.value = owner.value = ''
    update()
  }
  function reveal() {
    if (location.hash.startsWith('#s-')) {
      const section = document.getElementById(decodeURIComponent(location.hash.slice(1)))
      if (section) {
        one('#source').open = section.open = true
        section.scrollIntoView()
      }
    }
  }
  window.addEventListener('hashchange', reveal)
  update()
  reveal()
}
