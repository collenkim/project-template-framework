const { ok, json, write, read, sha } = require('../shared/base.cjs')
const { inspect, render } = require('../generation/site.cjs')
const { model } = require('../project/model.cjs')
const [file, ...args] = process.argv.slice(2),
  ctx = json(file)
if (ctx.manifestFile) {
  ctx.manifest = json(ctx.manifestFile)
  ok(
    sha(ctx.manifest) === ctx.manifestHash,
    'MANIFEST',
    ctx.manifestFile,
    ctx.manifestHash,
    sha(ctx.manifest),
  )
}
const assertions = []
async function run() {
  const { site, id, dir, spec, manifest } = ctx
  function confirm(condition, test, expected, actual) {
    const c = manifest.config.tasks
      .flatMap((t) =>
        t.steps.flatMap((s) => s.conditions.map((x) => ({ ...x, task: t.id, step: s.id }))),
      )
      .find((x) => x.id === condition)
    ok(
      c &&
        c.check === id &&
        c.cases?.includes(test) &&
        !assertions.some((x) => x.test === test && x.condition === condition),
      'ASSERTION_ID',
      id,
      '등록된 고유 사례',
      [condition, test],
    )
    ok(
      expected !== undefined && actual !== undefined,
      'ASSERTION_VALUE',
      test,
      '명시적 기대값과 관찰값',
      null,
    )
    const pass = require('node:util').isDeepStrictEqual(expected, actual)
    assertions.push({
      artifact: sha(manifest).slice(0, 24),
      task: c.task,
      step: c.step,
      condition,
      test,
      expected,
      actual,
      status: pass ? 'PASS' : 'FAIL',
    })
  }
  const { observe, verifyViews } = require('./views.cjs'),
    events = []
  let result, browserInfo
  if (spec.script === 'builtin') {
    const m = model()
    if (id === 'structure') {
      const out = render(m)
      for (const k in out)
        ok(sha(out[k]) === manifest.files[k], 'CONTENT', k, sha(out[k]), manifest.files[k])
    } else if (id === 'links') inspect(site, manifest)
    else
      for (const d of Object.values(m.docs).filter((d) => d.kind === spec.kind)) {
        const a = json(site + '/' + d.id + '.json')
        ok(a.id === d.id && a.kind === spec.kind, 'DOC', d.file, d.id, a.id)
        if (id === 'api') require('../project/contracts.cjs').compareApi(d, a)
        if (id === 'screen')
          for (const v of d.uses)
            ok(
              read(site + '/' + d.id + '.html').includes(
                { dialog: '<dialog', filter: 'id="filter"', input: '<input', list: '<ul' }[v],
              ),
              'COMPONENT',
              d.id,
              v,
              '미사용',
            )
      }
    result = { status: 'PASS', conditions: [], observed: { documents: m.sorted } }
  } else {
    async function browser(fn) {
      let session
      try {
        const r = json(process.env.LOCALAPPDATA + '/AgentBrowserRuntime/state.json')
        session = await require(r.release + '/automation-client.cjs').open(site)
      } catch (e) {
        ok(false, 'BROWSER_UNAVAILABLE', id, 'Linux Chromium', e.message)
      }
      try {
        if (spec.handoff) await observe(session.page, events)
        browserInfo = await session.ev('navigator.userAgent')
        return await fn(session)
      } finally {
        await session.close()
      }
    }
    result = await require(process.cwd() + '/' + spec.script)({
      ...ctx,
      args,
      ok,
      confirm,
      read,
      json,
      write,
      browser,
    })
  }
  if (result !== undefined)
    write(dir + '/result.json', {
      ...result,
      browser: browserInfo,
      views: verifyViews(spec, manifest, events),
      assertions,
      conditions: [...new Set(assertions.map((a) => a.condition))],
    })
}
run().catch((e) => {
  write(ctx.dir + '/error.json', {
    assertions,
    code: e.code || 'SCRIPT_EXIT',
    message: '검사 실패 · ' + e.message,
    location: e.location,
    expected: e.expected,
    actual: e.actual,
  })
  console.error(e.stack)
  process.exitCode = 1
})
