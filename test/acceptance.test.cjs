const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs'),
  p = require('node:path'),
  os = require('node:os')
const { createHash } = require('node:crypto')
const { matches, inspectCases } = require('../acceptance/judgment.cjs')

test('예상 실패는 식별자와 실제 종료 코드가 일치해야 인정한다', () => {
  assert.equal(matches(1, { code: 'INVALID', message: 'ID' }, 'ID'), false)
  assert.equal(matches(1, 'LOCK', 'LOCK'), false)
  assert.equal(matches(null, { code: 'LOCK' }, 'LOCK'), false)
  assert.equal(matches(0, { code: 'LOCK' }, 'LOCK'), false)
  assert.equal(matches(1, { error: { code: 'LOCK' } }, 'LOCK'), true)
  const out = {
    status: 'FAIL',
    rows: { screen: { code: 'BROWSER_UNAVAILABLE' } },
    unmet: [{ reason: 'CONDITION_NOT_RUN' }],
  }
  assert.equal(matches(1, out, 'BROWSER_UNAVAILABLE'), true)
  assert.equal(matches(1, out, 'CONDITION_NOT_RUN'), false)
  assert.equal(matches(1, { ...out, rows: { screen: 'EXECUTED' } }, 'CONDITION_NOT_RUN'), true)
  assert.equal(matches(-1, { point: 'EXPOSED', marker: 'dist/published.json' }, 'EXPOSED'), false)
  assert.equal(matches(-1, { point: 'EXPOSED', marker: 'dist/transaction.json' }, 'EXPOSED'), true)
})
test('사례별 증거가 누락되거나 변조되면 완료 판정을 거절한다', (t) => {
  const root = fs.mkdtempSync(p.join(os.tmpdir(), 'cases-'))
  t.after(() => fs.rmSync(root, { recursive: true, force: true }))
  const evidence = 'evidence/R01/1.json',
    file = p.join(root, evidence)
  const inspect = () => inspectCases(root, 'R01', true).status
  assert.equal(inspect(), 'NOT_RUN')
  fs.mkdirSync(p.dirname(file), { recursive: true })
  const sha256 = createHash('sha256').update('원본').digest('hex')
  fs.writeFileSync(
    p.join(root, 'evidence/R01/cases.json'),
    JSON.stringify([{ no: 1, status: 'PASS', evidence, sha256 }]),
  )
  assert.equal(inspect(), 'FAIL')
  fs.writeFileSync(file, '원본')
  assert.equal(inspect(), 'PASS')
  fs.writeFileSync(file, '변조')
  assert.equal(inspect(), 'FAIL')
  fs.writeFileSync(file, '원본')
  assert.equal(inspect(), 'PASS')
})
