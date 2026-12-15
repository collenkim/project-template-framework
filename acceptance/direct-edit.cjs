// 명시적 --live에서만 외부 편집기를 실행한다. 사용자 저장소 경로를 입력으로 받지 않는다.
const fs = require('node:fs'),
  cp = require('node:child_process'),
  crypto = require('node:crypto')
const p = require('node:path'),
  assert = require('node:assert/strict')
const { values: args } = require('node:util').parseArgs({
  options: { out: { type: 'string' }, cli: { type: 'string' }, live: { type: 'boolean' } },
})
const cli = p.resolve(args.cli || p.join(__dirname, '../cli.cjs'))
const out = p.resolve(args.out)
fs.mkdirSync(out, { recursive: true })
const lab = fs.mkdtempSync(p.join(out, 'edit-')),
  cwd = p.join(lab, 'museum-docs')
const report = {
  status: 'NOT_RUN',
  mode: args.live ? '실제 편집기' : '로컬 모의 편집',
  sessions: [],
  commands: [],
}
const read = (file) => fs.readFileSync(p.resolve(cwd, file), 'utf8')
const json = (file) => JSON.parse(read(file))
const put = (file, data) =>
  fs.writeFileSync(p.resolve(cwd, file), JSON.stringify(data, null, 2) + '\n')
const sha = (file) => crypto.createHash('sha256').update(read(file)).digest('hex')
const env = {
  ...process.env,
  GIT_AUTHOR_NAME: 'Museum',
  GIT_COMMITTER_NAME: 'Museum',
  GIT_AUTHOR_EMAIL: 'museum@example.invalid',
  GIT_COMMITTER_EMAIL: 'museum@example.invalid',
}
delete env.PROJECT_DOCS_ACTOR
delete env.PROJECT_DOCS_SIGNING_KEY
delete env.PROJECT_DOCS_PUBLIC_KEY
delete env.PROJECT_DOCS_REVIEW_PUBLIC_KEY
const git = (dir, ...a) =>
  cp.execFileSync('git', a, { cwd: dir, encoding: 'utf8', env, stdio: 'pipe' }).trim()
function call(expected, ...a) {
  const r = cp.spawnSync(process.execPath, [cli, ...a], {
    cwd: a[0] === 'init' ? lab : cwd,
    encoding: 'utf8',
    env,
    windowsHide: true,
  })
  const obj = JSON.parse(
    (r.stdout || r.stderr).split('\n').find((l) => l.startsWith('{') || l.startsWith('[')) || '{}',
  )
  const code = obj.code || obj.error?.code
  report.commands.push({
    args: a.map((x) => x.replace(lab, '<시험 경로>')),
    actor: env.PROJECT_DOCS_ACTOR,
    exit: r.status,
    expected,
    code,
    run: obj.run,
    id: obj.id,
    status: obj.status,
  })
  assert.equal(
    r.status,
    expected === 'PASS' ? 0 : 1,
    a.slice(0, 2).join(' ') + ' ' + (code || r.error?.code || ''),
  )
  if (expected !== 'PASS') assert.equal(code, expected)
  return obj
}
const ok = (...a) => call('PASS', ...a)
const actor = (name) => {
  env.PROJECT_DOCS_ACTOR = name
}
const flag = (t) => ['--task', t.task]
const tasks = [
  {
    name: 'claude',
    doc: 'POL-VISIT',
    kind: 'policy',
    field: 'title',
    file: 'src/policy/visit.json',
    initial: '방문 안내',
    before: '',
    after: '박물관 관람 안내',
    request: '빈 제목을 박물관 관람 안내로 수정',
  },
  {
    name: 'codex',
    doc: 'G-VISIT',
    kind: 'glossary',
    field: 'terms.관람',
    file: 'src/glossary/visit.json',
    initial: '전시 보기',
    before: '전시 보기',
    after: '전시실에서 작품을 감상하는 일',
    request: '관람의 의미를 구체적으로 설명',
  },
]
function assign(owner, job, ...extra) {
  actor(owner)
  return ok(
    'task',
    'start',
    '--isolated',
    '--owner',
    owner,
    '--doc',
    job.doc,
    '--field',
    job.field,
    '--request',
    job.request,
    ...extra,
  )
}
function edit(data, job, value) {
  if (job.kind === 'policy') data.title = value
  else data.terms.관람 = value
  return data
}
function setup() {
  ok('init', 'museum-docs', '--harness', '--kinds', 'policy,glossary')
  const common = { status: 'approved', refs: [] }
  put(tasks[0].file, {
    ...common,
    id: 'POL-VISIT',
    kind: 'policy',
    title: tasks[0].initial,
    rule: { days: 5 },
  })
  put(tasks[1].file, {
    ...common,
    id: 'G-VISIT',
    kind: 'glossary',
    title: '관람 용어',
    refs: ['POL-VISIT'],
    terms: { 관람: tasks[1].initial },
  })
  git(cwd, 'add', '.')
  git(cwd, 'commit', '-qm', '가상 박물관 초기 원본')
  report.base = git(cwd, 'rev-parse', 'HEAD')
  const id = ok('build').id
  ok('verify', '--artifact', id, '--fresh')
  report.initial = ok('publish', '--artifact', id, '--target', 'local').run
  const [a, b] = tasks
  a.task = assign('draft', a, '--require-approval')
  const file = p.join(a.task.path, a.file)
  put(file, edit(json(file), a, a.before))
  call('COMMON', 'validate', ...flag(a.task))
  assert.equal(ok('feedback', ...flag(a.task)).last.code, 'COMMON')
  ok('task', 'transfer', ...flag(a.task), '--to', a.name, '--reason', '제목 검증 실패 수정 인계')
  call('OWNER', 'task', 'commit', ...flag(a.task))
  actor(a.name)
  const resumed = ok('task', 'resume', ...flag(a.task))
  assert.equal(resumed.changedSinceTransfer, false)
  assert.equal(resumed.local.feedback.last.code, 'COMMON')
  b.task = assign(b.name, b, '--require-approval')
  assert.notEqual(a.task.path, b.task.path)
}
async function runEditor(job) {
  const dir = p.join(cwd, job.task.path),
    f = p.join(dir, job.file)
  const before = json(f)
  const target = edit(structuredClone(before), job, job.after)
  assert.deepEqual(before, edit(structuredClone(target), job, job.before))
  const row = {
    name: job.name,
    task: job.task.task,
    doc: job.doc,
    file: job.file,
    field: job.field,
    before: sha(f),
    start: Date.now(),
    status: 'NOT_RUN',
  }
  report.sessions.push(row)
  if (args.live) {
    const prompt = [
      '가상 박물관의 독립 작업 폴더입니다. 아래에 제공한 작업 지침과 원본을 읽고 지정된 파일 하나를 직접 편집하세요.',
      read(p.join(dir, job.name === 'claude' ? 'CLAUDE.md' : 'AGENTS.md')),
      read(p.join(dir, '.harness/rules.md')),
      '작업 시작, 범위 지정과 인계는 완료했습니다. 후속 검사와 Git 작업은 외부 실행기가 수행합니다.',
      '현재 폴더에서 지정 원본, AGENTS.md, CLAUDE.md와 .harness/rules.md만 읽고 지정 원본만 편집하세요. Git, 게시, 외부 호출은 하지 마세요. 현재 폴더 안의 대상 파일 편집이 승인되었습니다. 지침과 원본 전문은 이 요청에 포함되어 별도 조회가 필요 없습니다.',
      job.name === 'claude'
        ? '앞선 검증에서 빈 제목 오류 COMMON이 발생했습니다. Read 후 Edit을 사용하세요.\n' + read(f)
        : '다른 필드는 보존하세요. 현재 파일 전문은 아래와 같습니다. apply_patch로 직접 수정하세요. 편집이 불가하면 이유를 한 줄로 알려주세요.\n' +
          read(f),
      '아래 입력에서 지정한 필드 한 곳의 값만 before에서 after로 바꾸세요. 편집 후 완료 여부만 답하세요.',
      JSON.stringify({ file: job.file, field: job.field, before: job.before, after: job.after }),
    ].join('\n')
    const opts =
      job.name === 'claude'
        ? [
            '-p',
            '--safe-mode',
            '--no-session-persistence',
            '--strict-mcp-config',
            '--tools',
            'Read,Edit',
            '--allowedTools',
            'Read,Edit',
            '--output-format',
            'text',
          ]
        : ['exec', '--ignore-user-config', '--ephemeral', '--approve-for-me', '-']
    const exe = job.name + (process.platform === 'win32' ? '.exe' : '')
    const run = await new Promise((resolve) => {
      const child = cp.spawn(exe, opts, {
        cwd: dir,
        env: { ...env, PROJECT_DOCS_ACTOR: job.name },
        windowsHide: true,
        timeout: 150000,
      })
      let diag = ''
      for (const s of [child.stdout, child.stderr])
        s.on('data', (chunk) => {
          diag = (diag + chunk).slice(-5000)
        })
      child.stdin.on('error', () => {})
      child.on('error', (e) => resolve({ exit: null, error: e.code }))
      child.on('close', (exit, signal) =>
        resolve({
          exit,
          signal,
          error: /not logged|authentication required|unauthorized|401/i.test(diag)
            ? '로그인 확인'
            : /sandbox|permission|access denied/i.test(diag)
              ? '권한 확인'
              : /network|failed to connect/i.test(diag)
                ? '연결 확인'
                : undefined,
        }),
      )
      child.stdin.end(prompt)
    })
    row.exit = run.exit
    if (run.exit !== 0) {
      row.reason = run.error || run.signal || '편집기 실행 실패'
      row.end = Date.now()
      return
    }
  } else put(f, target)
  row.end = Date.now()
  row.after = sha(f)
  row.files = git(dir, 'diff', '--name-only', 'HEAD').split('\n').filter(Boolean)
  if (row.before === row.after && row.files.every((x) => x === job.file)) {
    row.reason = '직접 편집 결과 없음'
    return
  }
  row.status = 'FAIL'
  assert.deepEqual(json(f), target)
  assert.deepEqual(row.files, [job.file])
  assert.equal(git(dir, 'ls-files', '--others', '--exclude-standard'), '')
  assert.equal(git(dir, 'rev-parse', 'HEAD'), job.task.base)
  row.status = 'PASS'
}
function finish(job) {
  actor(job.name)
  const flags = flag(job.task)
  const scope = ok('scope', 'check', ...flags)
  assert.deepEqual(scope.changed, [job.file])
  if (job.name === 'claude') assert.equal(ok('task', 'resume', ...flags).changedSinceTransfer, true)
  ok('validate', ...flags)
  ok('impact', ...flags, '--base', 'HEAD')
  ok('task', 'commit', ...flags)
  const id = ok('build', ...flags).id
  ok('verify', ...flags, '--artifact', id, '--fresh')
  ok('task', 'finish', ...flags, '--artifact', id)
}
function sign(job, keys, tag) {
  actor(job.name)
  const message = ok('task', 'publication-review', ...flag(job.task))
  assert.equal(message.fields[0].after, job.after)
  const reason = '가상 검토자가 필드와 검증 실행을 대조함'
  const signature = crypto
    .sign(null, Buffer.from(JSON.stringify({ message, reason })), keys.privateKey)
    .toString('base64')
  const file = p.join(lab, tag + '.json')
  put(file, { reason, signature })
  return file
}
async function main() {
  const keys = crypto.generateKeyPairSync('ed25519')
  env.PROJECT_DOCS_REVIEW_PUBLIC_KEY = p.join(lab, 'reviewer.pub')
  fs.writeFileSync(
    env.PROJECT_DOCS_REVIEW_PUBLIC_KEY,
    keys.publicKey.export({ type: 'spki', format: 'pem' }),
  )
  setup()
  const [a, b] = tasks
  const results = await Promise.allSettled(tasks.map(runEditor))
  const failure = results.find((r) => r.status === 'rejected')
  if (failure) throw failure.reason
  report.overlap = args.live
    ? Math.max(...report.sessions.map((s) => s.start)) <
      Math.min(...report.sessions.map((s) => s.end))
    : null
  if (report.sessions.some((s) => s.status !== 'PASS')) {
    process.exitCode = 1
    return
  }
  if (args.live) assert.equal(report.overlap, true)
  for (const job of tasks) finish(job)
  const conflict = assign('fixture', a)
  const file = p.join(conflict.path, a.file),
    original = read(file)
  put(file, { ...json(file), title: '별도 제목', rule: { days: 99 } })
  call('SCOPE', 'scope', 'check', ...flag(conflict))
  call('SCOPE', 'task', 'commit', ...flag(conflict))
  put(file, { ...JSON.parse(original), title: '별도 제목' })
  ok('scope', 'check', ...flag(conflict))
  assert.ok(
    ok('conflicts')
      .find((c) => c.task === a.task.task)
      .overlaps.includes(conflict.task),
  )
  const publish = (job) => ['publish', ...flag(job.task), '--target', 'local']
  actor(a.name)
  call('CONFLICT', ...publish(a))
  actor('fixture')
  fs.writeFileSync(p.resolve(cwd, file), original)
  ok('task', 'cancel', ...flag(conflict))
  actor(a.name)
  call('PUBLICATION_APPROVAL_REQUIRED', ...publish(a))
  assert.equal(json('dist/published.json').run, report.initial)
  const first = sign(a, keys, 'first'),
    prior = sign(b, keys, 'prior')
  actor(a.name)
  call('REVIEW_SIGNATURE', ...publish(a), '--approval', prior)
  report.first = ok(...publish(a), '--approval', first).run
  assert.equal(json('dist/local/POL-VISIT.json').title, a.after)
  assert.equal(json('dist/local/G-VISIT.json').terms.관람, b.initial)
  actor(b.name)
  call('RACE', ...publish(b), '--approval', prior)
  ok('task', 'prepare', ...flag(b.task))
  call('REVIEW_SIGNATURE', ...publish(b), '--approval', prior)
  assert.equal(json('dist/published.json').run, report.first)
  const last = sign(b, keys, 'last')
  report.last = ok(...publish(b), '--approval', last).run
  assert.equal(ok('check-local').status, 'PASS')
  const sync = ['task', 'sync', ...flag(b.task)]
  ok(...sync, '--preview')
  ok(...sync, '--apply')
  assert.equal(json(a.file).title, a.after)
  assert.equal(json(b.file).terms.관람, b.after)
  assert.equal(json('dist/local/POL-VISIT.json').title, a.after)
  assert.equal(json('dist/local/G-VISIT.json').terms.관람, b.after)
  assert.equal(ok('dashboard').미완료.length, 0)
  report.head = git(cwd, 'rev-parse', 'HEAD')
  assert.equal(report.head, json('dist/published.json').commit)
  report.status = 'PASS'
}
console.log(lab)
main()
  .catch((e) => {
    report.status = 'FAIL'
    report.error = e.message
    console.error(e.stack)
    process.exitCode = 1
  })
  .finally(() => {
    put(p.join(lab, 'run.json'), report)
    console.log(
      report.status,
      report.sessions.map((s) => [s.name, s.status, s.reason]),
    )
  })
