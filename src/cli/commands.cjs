const { fs, p, sha, ok, exists } = require('../shared/base.cjs')
const { model } = require('../project/model.cjs')
const { build, candidate, report } = require('../generation/site.cjs')
const { impact, baseline } = require('../generation/impact.cjs')
const { verify, verified } = require('../verification/runner.cjs')
const { refresh } = require('../storage/review.cjs')
function current(id, trace) {
  let activity
  try {
    const m = model()
    const a = candidate(id, m)
    activity = require('../verification/activity.cjs').inspect(id)
    const r = verified(m, id, a)
    const result = { status: 'PASS', artifact: id, run: r.run, activity }
    if (trace) {
      const { targets, traces, uncovered } = r.traceability
      result.sourceCommit = a.commit || null
      result.traceability = { targets, traces, uncovered }
      result.publication = require('../publishing/publication.cjs').reference(id, r.run)
    }
    return result
  } catch (e) {
    return {
      status: ['STALE', 'LOCK', 'CASE_APPROVAL', 'FILES', 'MANIFEST', 'BROKEN_LINK'].includes(
        e.code,
      )
        ? 'STALE'
        : 'NOT_RUN',
      reason: e.message,
      code: e.code,
      activity,
    }
  }
}
module.exports = async (cmd, opt) => {
  if (cmd === 'consume' || cmd === 'consumers')
    return require('../project/consumption.cjs')[cmd](opt)
  if (['publish', 'check-local', 'recover', 'adopt-local'].includes(cmd))
    return require('../publishing/publication.cjs').command(cmd, opt)
  if (cmd === 'status') {
    const r = current(opt.artifact, opt.trace)
    if (r.status !== 'PASS') process.exitCode = 1
    return r
  }
  let m
  try {
    m = model()
  } catch (error) {
    if (cmd === 'build' || (cmd === 'verify' && !opt.preview)) {
      try {
        refresh(require('../project/setup.cjs').config(), { error })
      } catch {
        /* 원본 오류 우선 */
      }
    }
    throw error
  }
  if (cmd === 'validate')
    return {
      status: 'PASS',
      count: m.sorted.length,
      checks: m.sequence.filter(m.active),
      warnings: m.warnings,
      traceability: m.traceability,
    }
  if (cmd === 'baseline') return baseline(m)
  if (cmd === 'impact') return impact(m, opt)
  if (cmd === 'verify') {
    if (opt.preview) return verify(m, opt)
    const unlock = require('../storage/cleanup.cjs').guard(false)
    try {
      let result
      try {
        result = await verify(m, opt)
      } catch (error) {
        // 후보 검사에서 실행 기록을 남기기 전에 중단해도 이전 통과 화면을 재검토한다.
        try {
          refresh(m.c, { m, artifact: opt.artifact })
        } catch {
          /* 검증 오류 우선 */
        }
        throw error
      }
      refresh(m.c, {
        m,
        artifact: result.artifact,
        run: result.run,
        task: require('../harness/workflow.cjs').load()?.id,
      })
      return result
    } finally {
      unlock()
    }
  }
  if (cmd === 'build') {
    const release = require('../storage/cleanup.cjs').guard(false)
    let out
    try {
      out = build(m, opt)
    } finally {
      release()
    }
    if (!exists('review/impact/index.html'))
      report('review/impact', '영향 분석 대기', {
        project: m.c.project,
        status: 'NOT_RUN',
        reason: 'impact 실행 전',
      })
    const flow = require('../harness/workflow.cjs'),
      task = flow.load()
    if (task) flow.handle('handoff', {}, task)
    if (!exists('review/active/index.html'))
      report(
        'review/active',
        '작업 현황 생성 전',
        { 안내: '프로젝트 루트에서 project-docs dashboard를 실행하세요.' },
        '../index.html',
      )
    refresh(m.c, { m, artifact: out.id, task: task?.id })
    return out
  }
  if (cmd === 'preview') {
    const a = candidate(opt.artifact, m),
      dir = 'dist/candidates/' + opt.artifact + '/site'
    const server = require('node:http').createServer((req, res) => {
      const key = req.url === '/' ? 'index.html' : req.url.slice(1)
      if (!['GET', 'HEAD'].includes(req.method) || !Object.hasOwn(a.files, key)) {
        res.writeHead(404)
        return res.end()
      }
      const data = fs.readFileSync(dir + '/' + key)
      if (sha(data) !== a.files[key]) {
        res.writeHead(409)
        return res.end()
      }
      res.setHeader(
        'Content-Type',
        ({ '.js': 'application/javascript', '.html': 'text/html', '.json': 'application/json' }[
          p.extname(key)
        ] || 'application/octet-stream') + '; charset=utf-8',
      )
      res.end(data)
    })
    server.listen(0, '127.0.0.1', () =>
      console.log(JSON.stringify({ url: 'http://127.0.0.1:' + server.address().port })),
    )
    return
  }
  ok(false, 'COMMAND', '명령', 'project-docs help', cmd)
}
