// 새 폴더에 작성한 뒤 공개 CLI와 생성 파일만으로 결과를 확인한다.
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { createHash } = require('node:crypto')

const { values } = require('node:util').parseArgs({
  options: {
    cli: { type: 'string' },
    output: { type: 'string' },
    screen: { type: 'boolean' },
    review: { type: 'boolean' },
  },
})
const cli = path.resolve(values.cli || path.join(__dirname, '../../cli.cjs'))
const parent = path.resolve(values.output || os.tmpdir())
fs.mkdirSync(parent, { recursive: true })
const root = fs.mkdtempSync(path.join(parent, 'docs-authoring-'))
const read = (f) => fs.readFileSync(f, 'utf8')
const digest = (f) => createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const env = {
  ...process.env,
  NODE_PATH: '',
  GIT_AUTHOR_NAME: 'Fixture',
  GIT_COMMITTER_NAME: 'Fixture',
  GIT_AUTHOR_EMAIL: 'fixture@example.invalid',
  GIT_COMMITTER_EMAIL: 'fixture@example.invalid',
}
const names = ['facility', 'inventory', 'approval']

function project(name) {
  const spec = require('./' + name + '.cjs')
  const screen = values.screen && typeof spec.includeScreen === 'function'
  if (screen) spec.includeScreen()
  const cwd = path.join(root, name + '-docs')
  const file = (f) => path.join(cwd, f)
  const load = (f) => JSON.parse(read(file(f)))
  const write = (f, v) => {
    fs.mkdirSync(path.dirname(file(f)), { recursive: true })
    fs.writeFileSync(file(f), typeof v === 'string' ? v : JSON.stringify(v, null, 2) + '\n')
  }
  const commands = []
  function exec(exit, cmd, args) {
    const r = spawnSync(cmd, args, {
      cwd: cmd === process.execPath && args[1] === 'init' ? root : cwd,
      env,
      encoding: 'utf8',
      windowsHide: true,
    })
    const text = (r.stdout || r.stderr || r.error?.message || '').trim()
    assert.equal(r.status, exit, args.join(' ') + ' ' + text.slice(0, 1500))
    if (cmd === 'git') return r.stdout.trim()
    const result = JSON.parse(text)
    commands.push({
      args: args.slice(1),
      exit: r.status,
      code: result.code,
      status: result.status,
      run: result.run,
    })
    return result
  }
  const ok = (...args) => exec(0, process.execPath, [cli, ...args])
  const bad = (...args) => exec(1, process.execPath, [cli, ...args])
  ok('init', name + '-docs', '--profile', spec.profile)
  const config = load('docs.yaml')
  const lock = load('docs.lock')
  const paths = {}
  for (const [id, doc] of Object.entries(spec.docs)) {
    const folder = 'src/' + doc.kind + '/'
    paths[id] = folder + id + '.json'
    const form = load(folder + 'blank.form')
    const data = { ...form, id, owner: spec.owner, domain: name, ...doc, status: 'approved' }
    write(paths[id], data)
  }
  const policy = load(paths.Policy)
  const scenario = load(paths.Scenario)
  // 화면은 해당 인계 검사를 등록할 때까지 초안으로 둔다.
  const view = screen && load(paths.Shipment)
  if (view) write(paths.Shipment, { ...view, status: 'draft' })
  write(paths.Scenario, {
    ...scenario,
    status: 'draft',
    sections: { ...scenario.sections, 조건: '' },
  })
  const unregistered = bad('validate')
  assert.equal(unregistered.code, 'RESPONSIBILITY')
  assert.equal(unregistered.location, paths.Policy + '#Policy.rule.' + spec.mutation.field)
  config.ruleFields = [spec.mutation.field]
  write('docs.yaml', config)
  const draft = ok('validate')
  assert.ok(
    draft.warnings.some((x) => x.code === 'SECTION_EMPTY' && x.location.includes(paths.Scenario)),
  )
  assert.equal(draft.count, Object.keys(spec.docs).length - 1 - (view ? 1 : 0))
  write(paths.Scenario, scenario)

  const conditions = spec.conditions.map((x) => ({
    level: 'model',
    ...x,
    cases: Object.keys(x.expected),
    check: x.check ?? 'business',
  }))
  config.tasks = [
    {
      id: spec.task,
      scenario: 'Scenario',
      flow: 'Flow',
      branches: spec.branches,
      steps: [{ id: 'Decide', conditions }],
    },
  ]
  config.extensions = ['./extensions/domain']
  write('docs.yaml', config)
  write('extensions/domain/manifest.json', {
    id: 'domain',
    version: '1.0.0',
    compatible: '1.x',
    schemas: {},
    checks: {
      business: {
        script: 'tests/business.cjs',
        args: [],
        inputs: [...new Set(Object.values(paths).map((f) => f.split('/').slice(0, 2).join('/')))],
        output: 'business',
        after: ['structure'],
      },
    },
  })
  write('extensions/domain/index.cjs', 'module.exports = {}\n')
  write('tests/business.cjs', read(path.join(__dirname, name + '.check.cjs')))
  if (screen) {
    const manifest = load('extensions/domain/manifest.json')
    manifest.checks.display = {
      script: 'tests/display.cjs',
      args: [],
      inputs: ['src/view', 'src/api-docs'],
      output: 'display',
      after: ['screen', 'api'],
      documents: ['Shipment'],
      handoff: true,
      environment: 'AgentBrowserRuntime',
    }
    write('extensions/domain/manifest.json', manifest)
    write('extensions/domain/index.cjs', read(path.join(__dirname, name + '.view.cjs')))
    write('tests/display.cjs', read(path.join(__dirname, name + '.screen.cjs')))
    write(paths.Shipment, view)
  }
  ok('lock', '--preview')
  ok('lock')
  assert.equal(bad('validate').code, 'CASE_APPROVAL')
  const request = ok('approve-cases', '--preview')
  assert.equal(request.project, name)
  assert.equal(request.requirements.length, conditions.length)
  ok('approve-cases', '--reason', name + ' 예제의 분기별 기대값 확인')
  const validation = ok('validate')
  assert.deepEqual(validation.warnings, [])
  assert.ok(!Object.values(validation.traceability.documents).includes('UNLINKED'))
  const detected = []
  for (const [id, code, change] of spec.brokenLinks) {
    const path = paths[id]
    const original = read(file(path))
    try {
      const data = JSON.parse(original)
      change(data)
      write(path, data)
      const issue = bad('validate')
      assert.equal(issue.code, code)
      assert.ok(issue.location.startsWith(path))
      detected.push({ code, location: issue.location })
    } finally {
      write(path, original)
    }
  }
  if (values.review) {
    const review = require('./review.cjs')
    review.prepare({ write, scenario, policy })
  }
  exec(0, 'git', ['add', '.'])
  exec(0, 'git', ['commit', '-qm', name + ' 설계 검증용 원본'])
  const commit = exec(0, 'git', ['rev-parse', 'HEAD'])
  const candidate = ok('build')
  const v = ok('verify', '--artifact', candidate.id, '--fresh')
  assert.equal(v.status, 'PASS')
  assert.equal(v.scope, 'full')
  if (values.review)
    return require('./review.cjs').inspect({ cwd, ok, load, artifact: candidate.id })
  const report = load('history/' + v.run + '/report.json')
  const overview = () => load('review/report.json').검증현황
  assert.equal(overview().run, v.run)
  assert.equal(overview().counts.verify, 0)
  assert.equal(overview().counts.link, 0)
  assert.deepEqual(report.traceability.gaps, [])
  assert.deepEqual(report.traceability.uncovered, [])
  assert.equal(report.traceability.traces.length, conditions.length)
  assert.ok(report.traceability.traces.every((x) => x.status === 'PASS' && x.evidence))
  const cases = conditions.flatMap((c) => c.cases.map((test) => c.id + '/' + test))
  const results = Object.values(report.conditions).flatMap((c) => c.assertions)
  assert.ok(results.every((x) => x.status === 'PASS' && x.task === spec.task))
  assert.deepEqual(results.map((x) => x.condition + '/' + x.test).sort(), cases.sort())
  const published = ok('publish', '--artifact', candidate.id, '--target', 'local')
  assert.equal(published.status, 'PASS')
  if (screen) {
    assert.equal(published.handoff.rows.display.status, 'PASS')
    assert.ok(
      published.handoff.rows.display.views.some((x) => x.id === 'Shipment' && x.action === 'ship'),
    )
  }
  assert.equal(ok('check-local').status, 'PASS')
  const index = 'dist/local/index.html'
  const hashes = () =>
    Object.fromEntries(
      fs
        .readdirSync(file('dist/local'))
        .sort()
        .map((f) => [f, digest(file('dist/local/' + f))]),
    )
  const before = hashes()
  for (const [id, doc] of Object.entries(spec.docs)) {
    const out = load('dist/local/' + id + '.json')
    assert.equal(out.domain, name)
    assert.equal(out.title, doc.title)
    assert.ok(read(file('dist/local/' + id + '.html')).includes(doc.title))
  }
  const grants = load('dist/local/Access.json').generated.grants.users
  assert.deepEqual(grants, spec.grants)

  // 잘못된 정책은 승인된 사례가 검출하고, 게시본은 유지되어야 한다.
  const { field, value, condition, test } = spec.mutation
  let failure
  try {
    write(paths.Policy, { ...policy, rule: { ...policy.rule, [field]: value } })
    const impact = ok('impact', '--base', 'HEAD')
    assert.ok(impact.modified.includes('Policy') && impact.selected.includes('business'))
    const changed = ok('build')
    assert.notEqual(changed.id, candidate.id)
    const rejected = bad('verify', '--artifact', changed.id, '--fresh')
    assert.equal(rejected.status, 'FAIL')
    const failed = load('history/' + rejected.run + '/report.json').conditions[condition]
    const assertion = failed.assertions.find((x) => x.test === test)
    assert.equal(assertion.status, 'FAIL')
    assert.notDeepEqual(assertion.expected, assertion.actual)
    const row = overview().rows.find((x) => x.title === failed.location)
    assert.equal(row.state, 'FAIL')
    assert.deepEqual(row.cases.find((x) => x.test === test), {
      test,
      status: 'FAIL',
      expected: assertion.expected,
      actual: assertion.actual,
    })
    failure = {
      field,
      value,
      condition,
      test,
      expected: assertion.expected,
      actual: assertion.actual,
      run: rejected.run,
    }
  } finally {
    write(paths.Policy, policy)
  }
  assert.equal(exec(0, 'git', ['status', '--porcelain']), '')
  assert.deepEqual(hashes(), before)
  const restored = ok('build')
  assert.equal(restored.id, candidate.id)
  const recheck = ok('verify', '--artifact', restored.id, '--fresh')
  assert.equal(recheck.status, 'PASS')
  assert.equal(recheck.scope, 'full')
  assert.equal(overview().run, recheck.run)
  assert.equal(overview().counts.verify, 0)
  const restoredReport = load('history/' + recheck.run + '/report.json')
  assert.deepEqual(restoredReport.traceability.gaps, [])
  assert.deepEqual(restoredReport.provenance.reused, [])
  assert.deepEqual(restoredReport.traceability.tasks, report.traceability.tasks)
  assert.equal(ok('check-local').status, 'PASS')
  return {
    name,
    profile: spec.profile,
    version: lock.tool.version,
    tool: lock.tool.hash,
    template: lock.template.hash,
    guide: digest(file('README.md')),
    commit,
    documents: validation.count,
    branches: Object.keys(spec.branches).length,
    cases: cases.length,
    coverage: report.traceability.byLevel,
    detected,
    uncovered: report.traceability.uncovered,
    artifact: candidate.id,
    run: v.run,
    publication: published.run,
    recheck: recheck.run,
    index: file(index),
    failure,
    commands,
  }
}

console.log(root)
if (values.review) {
  project('facility')
    .then((result) => {
      fs.writeFileSync(path.join(root, 'review.json'), JSON.stringify(result, null, 2) + '\n')
      console.log('PASS', result)
    })
    .catch((e) => {
      console.error(e)
      process.exitCode = 1
    })
} else {
  const summaries = []
  for (const name of names) {
    const result = project(name)
    summaries.push(result)
    console.log(name, result.documents, result.cases, result.failure)
  }
  assert.equal(new Set(summaries.map((x) => x.artifact)).size, names.length)
  assert.equal(new Set(summaries.map((x) => x.tool)).size, 1)
  assert.equal(new Set(summaries.map((x) => x.template)).size, 1)
  assert.equal(new Set(summaries.map((x) => x.guide)).size, 1)
  fs.writeFileSync(path.join(root, 'results.json'), JSON.stringify(summaries, null, 2) + '\n')
  console.log('PASS', path.join(root, 'results.json'))
}
