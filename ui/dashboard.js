;(() => {
  const $ = (s) => document.querySelector(s),
    all = (s) => Array.from(document.querySelectorAll(s))
  const status = $('#status'),
    owner = $('#owner'),
    input = $('input'),
    rows = all('.task')
  function filter() {
    let count = 0
    for (const row of rows) {
      const { stage, idle, text, owner: name } = row.dataset
      const closed = ['CANCELLED', 'PUBLISHED', 'ARCHIVED'].includes(stage)
      const match =
        status.value === 'closed'
          ? closed
          : !closed &&
            (status.value === 'all' ||
              status.value === stage ||
              (status.value === 'idle' && idle === 'true'))
      row.hidden = !(
        match &&
        (!owner.value || name === owner.value) &&
        text.toLowerCase().includes(input.value.trim().toLowerCase())
      )
      if (!row.hidden) count++
    }
    $('#count').textContent = count + '건'
    $('#empty').hidden = !!count
    all('[data-filter]').forEach((b) =>
      b.setAttribute('aria-pressed', String(b.dataset.filter === status.value)),
    )
  }
  function navigate() {
    const links = all('[data-nav]')
    const active = links.find((a) => a.hash === location.hash) || links[0]
    links.forEach((a) =>
      a === active ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'),
    )
    all('[data-page]').forEach((page) => (page.hidden = page.dataset.page !== active.dataset.nav))
    $('h1').textContent = active.dataset.title
  }
  function reset(key) {
    input.value = ''
    owner.value = ''
    status.value = key
    filter()
  }
  input.oninput = filter
  status.onchange = owner.onchange = filter
  $('#reset').onclick = () => reset('all')
  for (const button of all('[data-filter]')) button.onclick = () => reset(button.dataset.filter)
  for (const button of all('[data-copy]'))
    button.onclick = async () => {
      const el = button.previousElementSibling
      try {
        await navigator.clipboard.writeText(el.textContent)
        button.textContent = '복사됨'
      } catch {
        const range = document.createRange()
        range.selectNodeContents(el)
        const s = window.getSelection()
        s.removeAllRanges()
        s.addRange(range)
        button.textContent = '선택됨'
      }
      setTimeout(() => {
        button.textContent = '복사'
      }, 1700)
    }
  window.addEventListener('hashchange', navigate)
  navigate()
  filter()
})()
