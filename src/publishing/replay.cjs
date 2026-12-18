const { createRequire } = require('node:module')
const path = require('node:path')
const localRequire = createRequire(path.resolve('runtime/package.json'))
const modern = require('node:fs').existsSync('runtime/src/project/model.cjs')
const moduleFor = (area, name) =>
  localRequire((modern ? './src/' + area + '/' : './') + name + '.cjs')
const { model } = moduleFor('project', 'model')
const { inspect } = moduleFor('generation', 'site')
const { execute } = moduleFor('verification', 'runner')
const { json, ok, sha, write } = moduleFor('shared', 'base')
const m = model(),
  a = json('manifest.json'),
  target = process.argv[2],
  run = process.argv[3]
async function replay() {
  ok(m.hash === a.hash, 'SNAPSHOT_INPUT', 'docs.lock', a.hash, m.hash)
  inspect(target, a)
  const rows = {}
  for (const k of m.sequence.filter((k) => m.active(k) && m.checks[k].handoff)) {
    const r = await execute(m, a, run, k, target, 'handoff')
    rows[k] = r
    ok(r.status === 'PASS', 'HANDOFF', k, '실제 경로 동작', r.error)
    if (modern) {
      const { coverage } = moduleFor('verification', 'selection')
      const missing = Object.values(coverage(m, rows)).filter(
        (c) => c.check === k && c.status !== 'PASS' && c.status !== 'NOT_APPLICABLE',
      )
      ok(
        !missing.length,
        'HANDOFF',
        k,
        '게시 경로의 필수 사례 실행',
        missing.map((c) => c.id),
      )
    }
  }
  inspect(target, a)
  write('result.json', { status: 'PASS', rows, hash: sha(a.files) })
}
replay().catch((e) => {
  write('result.json', { status: 'FAIL', code: e.code, message: e.message })
  process.exitCode = 1
})
