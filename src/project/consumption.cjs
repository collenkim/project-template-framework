const { git, ok, sha, now, uid, exists, safe } = require('../shared/base.cjs')
const { ledger, save } = require('../storage/inventory.cjs')
const { model } = require('./model.cjs')
const { candidate } = require('../generation/site.cjs')
const { verified } = require('../verification/runner.cjs')
const activity = require('../verification/activity.cjs')
const publication = require('../publishing/publication.cjs')
const schemaVersion = 1
const capabilities = {
  schema: 'project-docs.capabilities', schemaVersion: 1,
  commands: { consumers: { responseVersions: [schemaVersion] } },
}

function fieldOf(docs, doc, field) {
  if (!Object.hasOwn(docs, doc)) return undefined
  let value = docs[doc]
  for (const part of field.split('.')) {
    if (!value || typeof value !== 'object' || !Object.hasOwn(value, part)) return undefined
    value = value[part]
  }
  return value
}

// 상위 문서만 가리키는 참조는 특정 연산이나 정책의 직접 검증으로 간주하지 않는다.
const within = (key, parent) => key === parent || key.startsWith(parent + '.')
function direct(conditions, key) {
  return Object.values(conditions)
    .filter(c => c.refs.some(ref => within(ref, key)))
    .map(c => ({
      condition: c.location, check: c.check, refs: c.refs, status: c.status,
      assertions: c.assertions.map(a => ({ test: a.test, status: a.status, digest: sha(a) })),
    }))
}

function consume({ consumer, artifact, doc, field }) {
  const release = publication.acquire()
  let unlock, finish
  try {
    ok(!exists(safe('dist/transaction.json')) && !exists(safe('dist/cleanup.json')),
      'RECOVERY_REQUIRED', artifact, '게시·정리 완료', '미종료 기록')
    unlock = require('../storage/cleanup.cjs').guard(false)
    finish = activity.acquire(artifact)
    const m = model()
    const a = candidate(artifact, m)
    const v = verified(m, artifact, a)
    const value = fieldOf(m.docs, doc, field)
    ok(value !== undefined, 'FIELD', doc, '승인된 원본 필드', field)
    const source = m.docs[doc].file
    const tracked = new Set(git('ls-files', '-z').split('\0'))
    const dirty = new Set(git('diff', '--name-only', '-z', 'HEAD', '--').split('\0'))
    ok(a.commit && a.commit === git('rev-parse', 'HEAD') && sha(a.paths) === sha(m.paths) &&
      Object.keys(m.paths).every(file => tracked.has(file) && !dirty.has(file)),
      'DIRTY', artifact, '커밋과 일치하는 검증 입력', a.commit)
    const published = publication.reference(artifact, v.run)
    const record = {
      run: uid(), at: now(), consumer, project: a.project, doc, field, source,
      sourceCommit: a.commit, sourceHash: a.paths[source], valueHash: sha({ value }),
      artifact, verification: v.run, publication: published?.matches ? published.run : null,
      direct: direct(v.conditions, doc + '#' + field),
    }
    ok(!exists(safe('history/consumption/' + record.run + '.json')), 'EXISTS', record.run, '새 이력', record.run)
    save('consumption', record)
    return { status: 'PASS', value, record }
  } finally {
    finish?.()
    unlock?.()
    release()
  }
}

// 소비 이력은 이전 값의 전달을 증명한다. 현재 검증 결과나 배포 상태로 해석하지 않는다.
function impactOf(history) {
  const actions = {
    CHANGED: '현재 원본을 빌드·검증한 뒤 새 값을 받아 소비 프로젝트의 관련 테스트를 다시 실행하세요.',
    REMOVED: '필드가 사라졌습니다. 대체 필드 또는 사용 중단을 결정한 뒤 소비 프로젝트를 다시 검증하세요.',
    UNKNOWN: '원본 오류와 프로젝트 식별자를 확인한 뒤 영향을 다시 조회하세요.',
    SAME: '전달한 값과 같습니다. 이 필드의 값 변경에 따른 재검증은 필요하지 않습니다.',
  }
  const fields = history.filter(r => r.latest).map(r => ({
    consumer: r.consumer, project: r.project, doc: r.doc, field: r.field, run: r.run, state: r.state,
    reverify: r.state === 'UNKNOWN' ? null : r.state !== 'SAME',
    previousConditions: r.direct.map(c => c.condition), guidance: actions[r.state],
  }))
  const hasChanges = fields.some(f => f.reverify === true)
  const unknown = fields.some(f => f.reverify === null)
  const decision = !fields.length ? 'NO_CURRENT_RECORD' : unknown ? 'INCOMPLETE' : hasChanges ? 'REVERIFY' : 'UNCHANGED'
  return { decision, fields, ...(fields.length ? {} : {
    guidance: history.length ? '이전 전달 기록만 있습니다. 후보 필터를 빼고 최신 이력을 확인하세요.'
      : '일치하는 전달 기록이 없습니다. 소비 프로젝트와 문서·필드 범위를 확인하세요.',
  }) }
}

function consumers(opt) {
  const records = ledger('consumption')
  let current, error
  try {
    current = model()
  } catch (e) {
    // 원본을 편집 중이어도 이전에 서명한 전달 이력은 조회할 수 있다.
    error = e.code || 'INVALID_SOURCE'
  }
  const seen = new Set(), affected = new Set()
  const history = []
  for (const entry of records) {
    const { project, doc, field, consumer } = entry
    const id = JSON.stringify([project, doc, field, consumer])
    const latest = !seen.has(id)
    seen.add(id)
    if ((opt.doc && doc !== opt.doc) || (opt.consumer && consumer !== opt.consumer) ||
        (opt.artifact && entry.artifact !== opt.artifact) ||
        (opt.field && !within(field, opt.field) && !within(opt.field, field))) continue
    const value = current && fieldOf(current.docs, doc, field)
    const state = !current || project !== current.c.project ? 'UNKNOWN'
      : value === undefined ? 'REMOVED'
      : sha({ value }) === entry.valueHash ? 'SAME' : 'CHANGED'
    if (latest && ['CHANGED', 'REMOVED'].includes(state)) affected.add(consumer)
    history.push({ ...entry, latest, state })
  }
  const incomplete = error || history.some(r => r.state === 'UNKNOWN')
  if (incomplete) process.exitCode = 1
  return { schema: 'project-docs.consumers', schemaVersion, status: incomplete ? 'NOT_RUN' : 'PASS',
    error, affectedConsumers: [...affected].sort(), impact: impactOf(history), history }
}
module.exports = { consume, consumers, capabilities }
