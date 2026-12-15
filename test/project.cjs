const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  p = require('node:path'),
  os = require('node:os'),
  cp = require('node:child_process'),
  crypto = require('node:crypto')
const cli = p.resolve(__dirname, '../cli.cjs')
function project(agent = true) {
  const top = fs.mkdtempSync(p.join(os.tmpdir(), 'workflow-')),
    cwd = p.join(top, 'example-docs')
  const env = {
    ...process.env,
    GIT_AUTHOR_NAME: 'Local test',
    GIT_COMMITTER_NAME: 'Local test',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_EMAIL: 'test@example.invalid',
  }
  const write = (f, x) => {
    fs.mkdirSync(p.dirname(p.join(cwd, f)), { recursive: true })
    fs.writeFileSync(p.join(cwd, f), typeof x === 'string' ? x : JSON.stringify(x))
  }
  const read = (f) => fs.readFileSync(p.join(cwd, f), 'utf8')
  function run(exit, ...args) {
    const r = cp.spawnSync(process.execPath, [cli, ...args], {
      cwd: fs.existsSync(cwd) ? cwd : top,
      env,
      windowsHide: true,
      encoding: 'utf8',
    })
    assert.equal(r.status, exit, [...args, r.stderr, r.stdout].join(' '))
    return JSON.parse(r.stdout || r.stderr)
  }
  const ok = (...args) => run(0, ...args),
    bad = (...args) => run(1, ...args)
  const git = (...args) =>
    cp.execFileSync('git', args, { cwd, env, stdio: 'pipe', encoding: 'utf8' })
  const commit = () => {
    git('add', '.')
    git('commit', '-qm', '입력')
  }
  ok('init', 'example-docs', '--kinds', 'policy,glossary', ...(agent ? ['--harness'] : []))
  const source = 'src/policy/main.json'
  const change = (days, title = '보관') =>
    write(source, { kind: 'policy', id: 'P', title, status: 'approved', refs: [], rule: { days } })
  change(7)
  write('src/glossary/other.json', {
    kind: 'glossary',
    id: 'G',
    title: '용어',
    status: 'approved',
    refs: ['P'],
    terms: { 확인: '검토' },
  })
  const start = (...args) =>
    ok(
      'task',
      'start',
      '--doc',
      'P',
      '--field',
      'rule.days',
      '--request',
      '보관 기간 변경',
      ...args,
    )
  return { env, top, cwd, ok, bad, write, read, commit, change, start, git, source }
}
module.exports = { project }
