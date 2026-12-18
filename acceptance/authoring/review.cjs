const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

function prepare({ write, scenario, policy }) {
  write('src/scenario/Cancel.json', {
    ...scenario,
    id: 'Cancel',
    title: '회의실 예약 취소',
    status: 'draft',
    owner: '기획팀',
    sections: { 업무: '예약 취소', 단계: '대상 예약 선택', 조건: '' },
  })
  write('src/policy/Review.json', {
    ...policy,
    id: 'Review',
    title: '예약 연장 기준',
    status: 'in_review',
    owner: '운영팀',
  })
  write('src/policy/External.json', {
    ...policy,
    id: 'External',
    title: '외부 방문자 예약 시간',
    owner: '운영팀',
  })
  write('decisions/Notice.json', {
    id: 'Notice',
    status: 'pending',
    reason: '취소 알림 발송 시점',
    related: ['Cancel'],
    owner: '기획팀',
  })
}

async function inspect({ cwd, ok, load, artifact }) {
  const state = JSON.parse(
    fs.readFileSync(process.env.LOCALAPPDATA + '/AgentBrowserRuntime/state.json', 'utf8'),
  )
  const b = await require(state.release + '/automation-client.cjs').open(cwd)
  const p = b.page
  p.setDefaultTimeout(5000)
  const rows = p.locator('#rows .row:visible')
  const detail = p.locator('#detail article:visible')
  const review = () => load('review/report.json').검증현황
  const shot = (name) => b.shot(path.resolve(cwd, '..', name + '.png'))
  const fits = async () =>
    assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  try {
    await p.setViewportSize({ width: 1366, height: 900 })
    await b.go('review/index.html')
    assert.equal(review().status, 'PASS')
    await p.locator('#query').fill('adjacent')
    assert.equal(await rows.count(), 1)
    assert.match(await detail.innerText(), /관찰값\s*“?["]?reserved/)
    await shot('cases')
    const run = ok('verify', '--artifact', artifact, '--scenario', 'structure', '--fresh')
    const summary = ok('dashboard').검증현황
    assert.equal(summary.run, run.run)
    assert.equal(summary.partial, true)
    await b.go('review/index.html')
    await p.waitForSelector('.notice')
    assert.match(await p.locator('.notice').innerText(), /부분 검증/)
    await fits()
    await shot('review')
    for (const key of ['draft', 'link', 'verify', 'approval']) {
      const count = review().counts[key]
      assert.ok(count > 0, key)
      await p.locator('[data-filter=' + key + ']').click()
      assert.equal(await rows.count(), count)
      assert.equal(await detail.count(), 1)
    }
    await p.locator('#owner').selectOption({ label: '기획팀' })
    assert.equal(await rows.count(), 1)
    assert.match(await detail.innerText(), /취소 알림/)
    await p.locator('#query').fill('no-match')
    assert.ok(await p.locator('#empty').isVisible())
    assert.equal(await detail.count(), 0)
    await p.locator('#reset').click()
    assert.equal(await rows.count(), review().rows.length)
    await p.setViewportSize({ width: 390, height: 844 })
    await fits()
    await p.locator('[data-filter=verify]').click()
    await p.locator('#query').fill('adjacent')
    await rows.first().click()
    assert.match(await detail.innerText(), /미실행/)
    assert.ok(await p.evaluate(() => document.activeElement.id === 'detail'))
    await fits()
    await shot('mobile')
    await detail.locator('a[href$="/Policy.html"]').first().click()
    await p.waitForSelector('h1')
    assert.equal(await p.locator('h1').innerText(), '예약 시간 경계')
    return { ...summary, index: path.join(cwd, 'review/index.html') }
  } finally {
    await b.close()
  }
}
module.exports = { prepare, inspect }
