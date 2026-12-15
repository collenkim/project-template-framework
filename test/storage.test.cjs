const { project } = require('./project.cjs'),
  { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  p = require('node:path')
function fixture(t) {
  const ctx = project(),
    { ok, read, write, commit, cwd, change } = ctx
  t.after(() => fs.rmSync(ctx.top, { recursive: true, force: true }))
  write(
    'docs.yaml',
    require('yaml').stringify(JSON.parse(read('docs.yaml'))) +
      '\nstorage:\n  retention: {cache_days: 0}\n  cleanup: {after_publish: false}\n',
  )
  function publish(n) {
    change(n)
    commit()
    const id = ok('build').id
    const v = ok('verify', '--artifact', id, '--fresh')
    const r = ok('publish', '--artifact', id, '--target', 'local')
    assert.equal(r.cleanup.status, 'EXCLUDED')
    return { v, id, r, dir: 'archive/releases/' + r.run }
  }
  return { ...ctx, publish, exists: (f) => fs.existsSync(p.join(cwd, f)) }
}
test('S01~S06 공통 실행 환경 · 재검사 정리 · 용량 · 미리보기 · 이전판 보호 · 반복 적용', (t) => {
  const { ok, read, write, publish, exists } = fixture(t)
  const a = publish(1),
    b = publish(2),
    c = publish(3)
  assert.equal(a.r.publication.runtime, c.r.publication.runtime)
  assert.equal(ok('history').length, 3)
  const local = ok('check-local')
  assert.equal(local.status, 'PASS')
  assert.equal(exists('.cache/temporary/replay-' + local.run), false)
  const before = ok('storage').bytes
  const plan = ok('cleanup', '--preview')
  assert.ok(
    plan.items.some((x) => x.path === a.dir),
    JSON.stringify(plan),
  )
  assert.ok(exists(a.dir))
  assert.equal(plan.applied, false)
  assert.ok(plan.bytes > 0)
  const after = ok('cleanup', '--apply')
  assert.equal(after.applied, true)
  assert.equal(exists(a.dir), false)
  assert.equal(exists('history/' + a.r.run + '/index.html'), false)
  assert.ok(exists('history/publications/' + a.r.run + '.json'))
  assert.equal(exists('archive/' + b.r.run), false)
  assert.equal(exists('dist/candidates/' + a.id), false)
  assert.equal(exists('history/' + a.v.run), false)
  assert.ok(exists(b.dir) && exists(c.dir) && exists('archive/' + c.r.run))
  assert.equal(ok('cleanup', '--apply').items.length, 0)
  assert.ok(ok('storage').bytes < before)
  assert.equal(ok('status', '--artifact', c.id).status, 'PASS')
  assert.equal(ok('check-local').status, 'PASS')
  assert.equal(ok('dashboard').게시.run, c.r.run)
  assert.ok(exists('review/active/index.html'))
})
test('S07~S12 자동 정리 · 알 수 없는 자료 보호 · 중단 보호 · 전환 취소 · 정책 검증 · 서명 보호', (t) => {
  const { ok, bad, write, read, publish, exists, cwd, change, commit } = fixture(t)
  const a = publish(1)
  write(a.dir + '/unknown', '사용자 파일')
  assert.equal(ok('migrate', '--preview').active, false)
  assert.equal(ok('migrate', '--apply').active, true)
  assert.equal(ok('migrate', '--rollback').active, false)
  write('dist/transaction.json', {})
  assert.equal(bad('cleanup', '--apply').code, 'RECOVERY_REQUIRED')
  fs.unlinkSync(p.join(cwd, 'dist/transaction.json'))
  publish(2)
  write('docs.yaml', read('docs.yaml').replace('after_publish: false', 'after_publish: true'))
  change(3)
  commit()
  const id = ok('build').id
  ok('verify', '--artifact', id, '--fresh')
  const third = ok('publish', '--artifact', id, '--target', 'local')
  assert.equal(third.cleanup.status, 'PASS', JSON.stringify(third.cleanup))
  assert.ok(third.cleanup.count > 0)
  assert.equal(read(a.dir + '/unknown'), '사용자 파일')
  write('docs.yaml', read('docs.yaml').replace('cache_days: 0', 'cache_days: -1'))
  assert.equal(bad('validate').code, 'RETENTION')
  write('docs.yaml', read('docs.yaml').replace('cache_days: -1', 'cache_days: 0'))
  const f = 'history/publications/' + third.run + '.json'
  write(f, { ...JSON.parse(read(f)), previous: 'none' })
  assert.equal(bad('cleanup', '--apply').code, 'SIGNATURE')
  assert.equal(ok('check-local').status, 'PASS')
})

test('정리 도중 종료되면 이동을 복원하거나 이미 확정한 정리만 마친다', (t) => {
  const { ok, bad, publish, exists, cwd, env, top } = fixture(t)
  const { id } = publish(1)
  const hook = p.join(top, 'stop.cjs')
  fs.writeFileSync(
    hook,
    `
    const fs = require('node:fs'), rename = fs.renameSync
    fs.renameSync = (src,dst) => {
      rename(src,dst)
      const moved = dst.startsWith('dist/expired-')
      const done = dst === 'dist/cleanup.json' && JSON.parse(fs.readFileSync(dst)).done
      if (process.env.PHASE === 'moving' ? moved : done) process.exit(35)
    }
  `,
  )
  for (const phase of ['moving', 'done']) {
    const result = require('node:child_process').spawnSync(
      process.execPath,
      ['--require', hook, p.resolve(__dirname, '../cli.cjs'), 'cleanup', '--apply'],
      { cwd, env: { ...env, PHASE: phase }, encoding: 'utf8' },
    )
    assert.equal(result.status, 35, result.stderr)
    assert.ok(exists('dist/cleanup.json'))
    assert.equal(bad('cleanup', '--preview').code, 'RECOVERY_REQUIRED')
    ok('cleanup', '--apply')
    assert.equal(exists('dist/cleanup.json'), false)
    assert.equal(ok('status', '--artifact', id).status, 'PASS')
    assert.equal(ok('check-local').status, 'PASS')
    if (phase === 'moving') ok('verify', '--artifact', id, '--fresh')
  }
})
