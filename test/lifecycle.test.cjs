const { project } = require('./project.cjs')
const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  p = require('node:path'),
  cp = require('node:child_process')
function fixture(t, storage = {}) {
  const ctx = project()
  t.after(() => fs.rmSync(ctx.top, { recursive: true, force: true }))
  ctx.write('docs.yaml', { ...JSON.parse(ctx.read('docs.yaml')), storage })
  return { ...ctx, exists: (f) => fs.existsSync(p.join(ctx.cwd, f)) }
}
test('미게시 만료와 전체 용량 초과 시 최신 후보·변조 자료·진행 작업 보호', (t) => {
  const { ok, read, write, exists, change, commit, start } = fixture(t, {
    retention: { candidate_days: 0 },
    limits: { total_mb: 0 },
  })
  commit()
  const old = ok('build')
  ok('verify', '--artifact', old.id, '--fresh')
  change(8)
  const altered = ok('build')
  write(altered.dir + '/note', '사용자 자료')
  change(9)
  commit()
  start()
  const active = ok('build')
  change(10)
  const current = ok('build')
  const plan = ok('cleanup', '--preview')
  assert.ok(plan.cacheBytes > 0 && plan.pressure && plan.remainingExcess > 0)
  assert.equal(plan.retainedCacheBytes, 0)
  assert.ok(exists(old.dir))
  ok('cleanup', '--apply')
  assert.ok(!exists(old.dir) && exists(active.dir) && exists(current.dir))
  assert.equal(read(altered.dir + '/note'), '사용자 자료')
  assert.ok(ok('storage').excess > 0)
})
test('실패 사유와 해결 근거를 남긴 뒤 만료된 증거만 정리한다', (t) => {
  const { ok, bad, read, write, exists, commit } = fixture(t, {
    retention: { cache_days: 0, candidate_days: 0, resolved_failure_days: 0 },
  })
  write('docs.yaml', { ...JSON.parse(read('docs.yaml')), extensions: ['./extensions/guard'] })
  write('extensions/guard/manifest.json', {
    id: 'guard',
    version: '1.0.0',
    compatible: '1.x',
    schemas: { policy: ['rule'] },
    checks: {
      guard: {
        script: 'tests/read.cjs',
        inputs: ['tests/read.cjs'],
        args: [],
        output: 'check',
        after: ['structure'],
      },
    },
  })
  write('extensions/guard/index.cjs', 'module.exports={}')
  write('tests/read.cjs', "module.exports=({ok})=>ok(false,'LIMIT','기준',1,2)")
  ok('lock')
  commit()
  const broken = ok('build'),
    fail = bad('verify', '--artifact', broken.id, '--fresh')
  assert.equal(fail.status, 'FAIL')
  assert.ok(ok('failures')[0].errors.some((e) => e.code === 'LIMIT'))
  write('tests/read.cjs', "module.exports=()=>({status:'PASS',observed:{fixed:true}})")
  const fixed = ok('build')
  ok('verify', '--artifact', fixed.id, '--fresh')
  ok('cleanup', '--apply')
  const path = 'history/' + fail.run
  assert.ok(exists(path) && exists(broken.dir))
  assert.equal(bad('resolve-failure', '--run', fail.run).code, 'RESOLUTION')
  ok('resolve-failure', '--run', fail.run, '--reason', '후속 검증 확인')
  ok('cleanup', '--apply')
  assert.ok(!exists(path) && !exists(broken.dir))
  assert.equal(ok('failures')[0].resolution.reason, '후속 검증 확인')
  assert.equal(ok('status', '--artifact', fixed.id).status, 'PASS')
})
test('장기 미완료 조회와 작업 보관은 커밋되지 않은 편집을 제거하지 않는다', (t) => {
  const { commit, ok, bad, start, read, write, source, git, exists } = fixture(t, {
    retention: { idle_days: 0 },
  })
  commit()
  const a = start('--isolated')
  assert.equal(ok('task', 'list', '--idle-days', '0')[0].task, a.task)
  assert.equal(ok('dashboard').장기미완료.length, 1)
  const file = a.path + '/' + source
  write(file, { ...JSON.parse(read(file)), rule: { days: 5 } })
  const archive = ['task', 'archive', '--task', a.task, '--reason', '작업 보류']
  assert.equal(bad(...archive).code, 'DIRTY')
  assert.ok(exists(file))
  ok('task', 'commit', '--task', a.task)
  const saved = ok(...archive)
  assert.equal(saved.state, 'ARCHIVED')
  assert.equal(JSON.parse(git('show', saved.archived.ref + ':' + source)).rule.days, 5)
  assert.equal(ok('task', 'list', '--idle-days', '0').length, 0)
  assert.ok(!exists(file))
})
test('게시 상태 저장 직후 종료해도 채택 근거와 변경 사유를 한 번만 복원한다', (t) => {
  const { ok, write, commit, top, cwd, env } = fixture(t)
  write('decisions/adopted.json', {
    id: 'D',
    status: 'adopted',
    basis: '검토 승인',
    related: ['P'],
  })
  write('decisions/later.json', { id: 'L', status: 'pending', reason: '미확정', related: ['P'] })
  commit()
  const a = ok('build')
  ok('verify', '--artifact', a.id, '--fresh')
  const hook = p.join(top, 'interrupt.cjs')
  fs.writeFileSync(
    hook,
    "const fs=require('fs'),rename=fs.renameSync;fs.renameSync=(a,b)=>{rename(a,b);if(b==='dist/published.json')process.exit(35)}",
  )
  const r = cp.spawnSync(
    process.execPath,
    [
      '-r',
      hook,
      p.resolve(__dirname, '../cli.cjs'),
      'publish',
      '--target',
      'local',
      '--artifact',
      a.id,
      '--reason',
      '기준 확정',
    ],
    { cwd, env, encoding: 'utf8' },
  )
  assert.equal(r.status, 35, r.stderr)
  ok('recover')
  ok('recover')
  const summary = ok('decisions', '--published')
  assert.equal(summary.length, 1)
  assert.equal(summary[0].reason, '기준 확정')
  assert.deepEqual(
    summary[0].adopted.map((x) => x.id),
    ['D'],
  )
  assert.equal(summary[0].adopted[0].basis, '검토 승인')
  assert.equal(ok('check-local').prior.run, summary[0].run)
})
