const fs = require('node:fs')
const path = require('node:path')
const { createHash } = require('node:crypto')
const digest = (data) => createHash('sha256').update(data).digest('hex')

// 출력 본문이나 명령 인자에 우연히 포함된 문자열은 실패 근거가 아니다.
function matches(exit, out, expected) {
  if (expected === 'PASS') return exit === 0
  if (!Number.isInteger(exit) || exit === 0 || !out || typeof out !== 'object') return false
  if (['PREPARED', 'BACKED_UP', 'EXPOSED', 'CHECKED', 'COMMITTED'].includes(expected)) {
    const marker = expected === 'COMMITTED' ? 'dist/published.json' : 'dist/transaction.json'
    return out.point === expected && out.marker === marker
  }
  if (exit !== 1) return false
  const primary = out.code ?? out.error?.code
  if (primary) return primary === expected
  if (out.status === expected) return true
  if (out.status !== 'FAIL') return false
  const errors = Object.values(out.rows || {}).filter((row) => row?.code)
  if (errors.length) return errors.some((row) => row.code === expected)
  return Array.isArray(out.unmet) && out.unmet.some((c) => c.reason === expected)
}

function inspectCases(root, id, complete) {
  const dir = path.join(root, 'evidence', id)
  const index = path.join(dir, 'cases.json')
  if (!fs.existsSync(index)) return { cases: 0, status: 'NOT_RUN' }
  let cases = []
  try {
    const data = fs.readFileSync(index)
    cases = JSON.parse(data)
    if (!Array.isArray(cases) || !cases.length) throw Error('사례 목록 누락')
    for (const [i, entry] of cases.entries()) {
      const relative = 'evidence/' + id + '/' + (i + 1) + '.json'
      if (entry.no !== i + 1 || entry.evidence !== relative || entry.status !== 'PASS') {
        throw Error(relative + ' 판정 또는 연결 오류')
      }
      const file = path.join(root, relative)
      if (!fs.existsSync(file) || digest(fs.readFileSync(file)) !== entry.sha256) {
        throw Error(relative + ' 증거 누락 또는 변경')
      }
    }
    if (fs.readdirSync(dir).filter((f) => /^\d+\.json$/.test(f)).length !== cases.length)
      throw Error('증거와 사례 수 불일치')
    return { cases: cases.length, status: complete ? 'PASS' : '부분 기록', sha256: digest(data) }
  } catch (e) {
    return { cases: Array.isArray(cases) ? cases.length : 0, status: 'FAIL', reason: e.message }
  }
}
module.exports = { matches, inspectCases }
