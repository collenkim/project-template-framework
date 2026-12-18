const fs = require('node:fs'),
  p = require('node:path'),
  cp = require('node:child_process')
const assert = require('node:assert/strict')
const { values } = require('node:util').parseArgs({
  options: { cli: { type: 'string' }, sessions: { type: 'string' }, out: { type: 'string' } },
})
const cli = p.resolve(values.cli),
  out = p.resolve(values.out)
const json = (f) => JSON.parse(fs.readFileSync(f, 'utf8'))
const write = (f, x) => fs.writeFileSync(f, JSON.stringify(x, null, 2) + '\n')
const fixtures = [
  { name: 'claude', patch: { doc: 'POL-LOAN', field: 'rule.days', before: 7, after: 14 } },
  {
    name: 'codex',
    patch: {
      doc: 'G-LOAN',
      field: 'terms.반납',
      before: '책을 돌려주는 일',
      after: '대출한 책을 서가에 돌려놓는 일',
    },
  },
]
// 승인된 가상 데이터와 일치하는 응답만 적용한다. 이 스크립트는 외부 AI를 호출하지 않는다.
function validated() {
  if (!values.sessions) return fixtures
  const { sessions, status, overlap } = json(values.sessions)
  assert.equal(status, 'PASS')
  assert.equal(overlap, true)
  assert.equal(sessions.length, 2)
  assert.ok(Math.max(...sessions.map((x) => x.start)) < Math.min(...sessions.map((x) => x.end)))
  return sessions.map(({ name, start, end, patch, code, status }, i) => {
    assert.deepEqual({ name, patch }, fixtures[i])
    assert.equal(code, 0)
    assert.equal(status, 'PASS')
    return { name, start, end, patch, code, status }
  })
}
const sessions = validated()
fs.mkdirSync(out, { recursive: true })
const trial = fs.mkdtempSync(p.join(out, 'trial-'))
const cwd = p.join(trial, 'library-docs')
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Library',
  GIT_COMMITTER_NAME: 'Library',
  GIT_AUTHOR_EMAIL: 'test@example.invalid',
  GIT_COMMITTER_EMAIL: 'test@example.invalid',
}
const result = {
  ai: values.sessions ? '기존 세션 응답 대조' : 'NOT_RUN',
  sessions,
  commands: [],
  browser: 'NOT_RUN',
  status: 'NOT_RUN',
}
const file = (...parts) => p.join(cwd, ...parts)
function run(...args) {
  const r = cp.spawnSync(process.execPath, [cli, ...args], {
    cwd: args[0] === 'init' ? trial : cwd,
    env,
    windowsHide: true,
    encoding: 'utf8',
  })
  result.commands.push({ args, actor: env.PROJECT_DOCS_ACTOR, exit: r.status })
  assert.equal(
    r.status,
    0,
    args.join(' ') + ' ' + (r.stderr || r.stdout || r.error?.message)?.slice(0, 450),
  )
  const obj = JSON.parse(r.stdout)
  Object.assign(result.commands.at(-1), {
    run: obj.run,
    id: obj.id,
    task: obj.task,
    status: obj.status,
  })
  return obj
}
const git = (...args) =>
  cp.execFileSync('git', args, { cwd, env, stdio: 'pipe', encoding: 'utf8' }).trim()
function start(owner, doc, field, request, ...options) {
  env.PROJECT_DOCS_ACTOR = owner
  return run(
    'task',
    'start',
    '--isolated',
    '--owner',
    owner,
    '--doc',
    doc,
    '--field',
    field,
    '--request',
    request,
    ...options,
  )
}
function finish(t) {
  env.PROJECT_DOCS_ACTOR = t.owner
  const flag = ['--task', t.task]
  run('scope', 'check', ...flag)
  run('task', 'commit', ...flag)
  const id = run('build', ...flag).id
  run('verify', ...flag, '--artifact', id, '--fresh')
  run('task', 'finish', ...flag, '--artifact', id)
}
function snapshot(label) {
  const d = run('dashboard')
  assert.equal(d.게시파일.status, 'PASS')
  result[label] = d.미완료.map(({ task, stage, owner }) => ({ task, stage, owner }))
  return d
}
function exercise() {
  run('init', 'library-docs', '--kinds', 'policy,glossary', '--harness')
  const files = ['src/policy/loan.json', 'src/glossary/loan.json']
  const common = { status: 'approved', refs: [] }
  write(file(files[0]), {
    ...common,
    id: 'POL-LOAN',
    kind: 'policy',
    title: '도서 대출 기간',
    rule: { days: 7 },
  })
  write(file(files[1]), {
    ...common,
    id: 'G-LOAN',
    kind: 'glossary',
    title: '도서관 용어',
    terms: { 반납: '책을 돌려주는 일' },
    refs: ['POL-LOAN'],
  })
  write(file('decisions/extension.json'), {
    id: 'D-EXT',
    status: 'pending',
    reason: '대출 연장 절차 검토 중',
    related: ['POL-LOAN'],
  })
  git('add', '.')
  git('commit', '-qm', '도서관 원본 등록')
  result.before = git('rev-parse', 'HEAD')
  const id = run('build').id
  run('verify', '--artifact', id, '--fresh')
  run('publish', '--artifact', id, '--target', 'local')
  const [a, b] = sessions.map(({ name, patch }, i) =>
    start(name, patch.doc, patch.field, i ? '반납 용어를 구체화' : '도서 대출 기간을 14일로 변경'),
  )
  for (const [i, t] of [a, b].entries()) {
    const { patch } = sessions[i]
    const f = file(t.path, files[i]),
      doc = json(f),
      [key, attribute] = patch.field.split('.')
    assert.equal(doc.id, patch.doc)
    assert.equal(doc[key][attribute], patch.before)
    doc[key][attribute] = patch.after
    write(f, doc)
    finish(t)
  }
  assert.deepEqual(
    snapshot('ready').미완료.map((t) => t.stage),
    ['ready', 'ready'],
  )
  env.PROJECT_DOCS_ACTOR = a.owner
  const pub = run('publish', '--task', a.task, '--target', 'local')
  assert.equal(pub.status, 'PASS')
  const pending = snapshot('afterFirst').미완료
  assert.equal(pending.length, 1)
  assert.equal(pending[0].task, b.task)
  assert.equal(pending[0].stage, 'stale')
  const readAt = (commit, i) => JSON.parse(git('show', commit + ':' + files[i]))
  assert.equal(readAt(pub.publication.commit, 0).rule.days, 14)
  assert.equal(readAt(pub.publication.commit, 1).terms.반납, sessions[1].patch.before)
  env.PROJECT_DOCS_ACTOR = b.owner
  run('task', 'prepare', '--task', b.task)
  assert.equal(snapshot('prepared').미완료[0].stage, 'ready')
  const end = run('publish', '--task', b.task, '--target', 'local')
  assert.equal(end.status, 'PASS')
  assert.equal(git('rev-parse', 'HEAD'), result.before)
  const sync = ['task', 'sync', '--task', b.task]
  assert.equal(run(...sync, '--preview').files.length, 2)
  run(...sync, '--apply')
  result.after = git('rev-parse', 'HEAD')
  assert.equal(result.after, end.publication.commit)
  assert.equal(json(file(files[0])).rule.days, 14)
  assert.equal(json(file(files[1])).terms.반납, sessions[1].patch.after)
  assert.equal(run('check-local').status, 'PASS')
  assert.equal(snapshot('done').미완료.length, 0)
  // 화면 필터와 범위 충돌 확인용 가상 작업. 게시 원본은 그대로 둔다.
  const one = start('editor', 'G-LOAN', 'title', '도서관 용어집 제목 정리', '--exclusive')
  const dest = file(one.path, files[1])
  write(dest, { ...json(dest), title: '도서관 이용 용어' })
  finish(one)
  start('reviewer', 'POL-LOAN', 'title', '대출 규정 제목 검토')
  start('editor', 'POL-LOAN', 'title', '정책 이름에 자료 유형 표시')
  start('writer', 'G-LOAN', 'terms.반납', '용어집 변경 후 반납 예시 보완', '--requires', one.task)
  start('writer', 'POL-LOAN', 'rule.days', '대출 기간 변경안 검토')
  const final = snapshot('sample')
  assert.deepEqual(result.sample.map((t) => t.stage).sort(), [
    'conflict',
    'conflict',
    'editing',
    'ready',
    'waiting',
  ])
  assert.equal(final.게시.commit, result.after)
  assert.equal(final.종료.length, 2)
}
async function browser() {
  const runtime = json(
    process.env.AGENT_BROWSER_STATE ||
      p.join(process.env.LOCALAPPDATA, 'AgentBrowserRuntime/state.json'),
  )
  const b = await require(p.join(runtime.release, 'automation-client.cjs')).open(cwd)
  try {
    const page = b.page,
      q = (s) => page.locator(s),
      count = async (n) => assert.equal(await q('.task:visible').count(), n)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    await b.go('review/active/index.html')
    result.widths = []
    for (const width of [1440, 1100, 1024, 1280]) {
      await page.setViewportSize({ width, height: 900 })
      await count(5)
      const actual = await page.evaluate(() => document.documentElement.scrollWidth)
      assert.equal(actual, width)
      result.widths.push({ width, actual })
    }
    await b.shot(p.join(trial, 'dashboard.png'))
    await q('[data-filter=ready]').click()
    await count(1)
    await q('summary:visible').click()
    assert.match(await q('.body:visible').innerText(), /도서관 용어 → 도서관 이용 용어/)
    assert.match(await q('.body:visible').innerText(), /작업 종료까지 중복 등록 차단/)
    await q('[data-filter=conflict]').click()
    await count(2)
    await q('#owner').selectOption('editor')
    await count(1)
    await q('summary:visible').click()
    assert.match(await q('.body:visible').innerText(), /충돌 작업/)
    assert.match(
      await q('.body:visible').innerText(),
      /reviewer · T-\d+-[a-f0-9]+ · POL-LOAN#title/,
    )
    assert.match(await q('.body:visible').innerText(), /관련 작업/)
    await b.shot(p.join(trial, 'conflict.png'))
    await q('#reset').click()
    await q('input').fill('반납')
    await count(1)
    await q('#reset').click()
    await q('#status').selectOption('closed')
    await count(2)
    for (const key of ['decisions', 'history', 'failures', 'storage', 'work']) {
      await q('[data-nav=' + key + ']').click()
      await q('[data-page=' + key + ']:visible').waitFor({ timeout: 3000 })
    }
    const storage = await q('[data-page=storage]').textContent()
    assert.match(storage, /Git 별도 용량/)
    assert.match(storage, /작업 참조 2개 · 게시 참조 2개/)
    assert.match(storage, /project-docs compact --preview/)
    assert.match(await q('[data-page=history]').textContent(), /7 → 14/)
    assert.match(await q('[data-page=decisions]').textContent(), /연장 절차/)
    await q('header a[href*="dist/local"]').click()
    await page.waitForURL('**/dist/local/index.html', { timeout: 4000 })
    await q('a[href="POL-LOAN.html"]').first().click({ timeout: 4000 })
    assert.match(await q('main').innerText(), /"days": 14/)
    await q('main a[href="G-LOAN.html"]').first().click({ timeout: 4000 })
    assert.ok((await q('main').innerText()).includes(sessions[1].patch.after))
    assert.equal(await q('h1').innerText(), '도서관 용어')
    assert.deepEqual(errors, [])
    result.browser = 'PASS'
  } finally {
    await b.close()
  }
}
async function main() {
  console.log(trial)
  try {
    exercise()
    await browser()
    result.status = 'PASS'
    console.log('PASS')
  } catch (e) {
    result.error = e.message
    result.status = 'FAIL'
    throw e
  } finally {
    write(p.join(trial, 'run.json'), result)
  }
}
main().catch((e) => {
  console.error(e.stack)
  process.exitCode = 1
})
