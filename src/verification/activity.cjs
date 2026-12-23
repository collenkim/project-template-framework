const { fs, p, git, ok, exists, json, now } = require('../shared/base.cjs')
const { atomic } = require('../shared/trust.cjs')

function pathFor(id) {
  ok(/^[a-f0-9]{24}$/.test(id), 'ARTIFACT', id, '후보 ID', id)
  return git('rev-parse', '--git-path', 'project-docs/verification/' + id)
}

// 프로세스가 죽으면 DB 잠금만 풀린다. 남은 시작 기록으로 중단 여부를 판별한다.
function acquire(id) {
  const file = pathFor(id) + '.sqlite'
  fs.mkdirSync(p.dirname(file), { recursive: true })
  const db = new (require('node:sqlite').DatabaseSync)(file)
  try {
    db.exec('BEGIN IMMEDIATE')
    return () => db.close()
  } catch (e) {
    db.close()
    if (e.errcode === 5) ok(false, 'BUSY', id, '후보 단독 검사 또는 게시', '사용 중')
    throw e
  }
}
function read(id) {
  const file = pathFor(id) + '.json'
  return exists(file) ? json(file) : {}
}
function inspect(id) {
  const state = read(id)
  if (!state.active) return state
  try {
    const release = acquire(id)
    try {
      const latest = read(id)
      if (latest.active) return { last: latest.last, interrupted: latest.active }
      return latest
    } finally {
      release()
    }
  } catch (e) {
    if (e.code !== 'BUSY') throw e
    return state
  }
}
function begin(id, run, partial) {
  const file = pathFor(id) + '.json'
  const { last, active, interrupted } = read(id)
  const pending = active || interrupted
  const start = { run, started: now(), partial }
  atomic(file, { last, interrupted: pending, active: start })
  return {
    started: start.started,
    fresh: !!pending,
    finish(status) {
      atomic(file, {
        last: { ...start, ended: now(), status },
        interrupted: partial && status === 'PASS' ? pending : undefined,
      })
    },
  }
}
function ensureFinished(id) {
  const { active, interrupted } = read(id)
  ok(!active && !interrupted, 'UNFINISHED', id, '검증 완료 후 게시 자격 재확인', active || interrupted)
}
module.exports = { acquire, begin, inspect, ensureFinished }
