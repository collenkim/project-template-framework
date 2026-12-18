const { fs, p, sha, ok, exists } = require('../shared/base.cjs')
const { model } = require('../project/model.cjs')
const { build, candidate, report } = require('../generation/site.cjs')
const { impact, baseline } = require('../generation/impact.cjs')
const { verify, verified } = require('../verification/runner.cjs')
function current(id) {
  try {
    const m = model(),
      a = candidate(id, m),
      r = verified(m, id, a)
    return { status: 'PASS', artifact: id, run: r.run }
  } catch (e) {
    return {
      status: ['STALE', 'LOCK', 'CASE_APPROVAL', 'FILES', 'MANIFEST', 'BROKEN_LINK'].includes(
        e.code,
      )
        ? 'STALE'
        : 'NOT_RUN',
      reason: e.message,
    }
  }
}
module.exports = async (cmd, opt) => {
  if (['publish', 'check-local', 'recover', 'adopt-local'].includes(cmd))
    return require('../publishing/publication.cjs').command(cmd, opt)
  if (cmd === 'status') {
    const r = current(opt.artifact)
    if (r.status !== 'PASS') process.exitCode = 1
    return r
  }
  const m = model()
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
    const unlock = require('../storage/cleanup.cjs').guard(false)
    try {
      return await verify(m, opt)
    } finally {
      unlock()
    }
  }
  if (cmd === 'build') {
    const release = require('../storage/cleanup.cjs').guard(false)
    let out
    try {
      out = build(m)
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
    report(
      'review',
      '업무·결정·검사 관리',
      {
        project: m.c.project,
        artifact: out.id,
        작업: task?.id,
        업무: m.c.tasks,
        업무연결: m.traceability,
        작성주의: m.warnings,
        조건: m.conditions,
        결정: m.pending,
        등록: m.registry,
        검사: m.checks,
        수동검토: Object.values(m.docs)
          .filter((d) => d.body || d.description)
          .map((d) => d.file + ' 본문 의미'),
      },
      '../' + out.dir + '/site/index.html',
    )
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
