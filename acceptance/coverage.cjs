const {
  section,
  A,
  B,
  run,
  clone,
  build,
  verify,
  check,
  edit,
  read,
  put,
  json,
  commit,
  publish,
} = require('./helpers.cjs')
const fs = require('fs')
section(11, '브라우저 호출 없는 정상 반환 및 화면 폭 생략 차단')
const order = clone(A, 'missing-view')
const inspect = () => verify(order, build(order), ['--scenario', 'desktop', '--fresh'])
inspect()
for (const inject of [
  () => 'module.exports=()=>({status:"PASS",observed:{}})',
  (s) => s.replace('of manifest.config.widths', 'of manifest.config.widths.slice(1)'),
]) {
  const undo = edit(order, 'tests/desktop.cjs', inject)
  const result = verify(order, build(order), ['--scenario', 'desktop', '--fresh'], 'VIEW_NOT_RUN')
  check(
    '화면 누락 NOT_RUN',
    json(order + '/history/' + result.run + '/report.json').rows.desktop.status,
    'NOT_RUN',
  )
  undo()
  inspect()
}
section(4, '서로 다른 프로젝트의 증거 사본 거절')
const obs = clone(B, 'foreign')
const a = build(order),
  b = build(obs)
const av = verify(order, a),
  bv = verify(obs, b)
const foreign = read(order + '/history/verified/' + a + '.json')
const restore = edit(obs, 'history/verified/' + b + '.json', () => foreign)
publish(obs, b, 'SIGNATURE')
restore()
check('정상 근거 복원', run(obs, ['status', '--artifact', b]).run, bv.run)
section(14, '공통 조상 이후 커밋, 스테이징, 작업 트리와 신규 입력 동시 감지')
const target = clone(B, 'combined')
run(target, ['git', 'switch', '-c', 'combined'])
const glossary = 'src/glossary/end.json'
edit(target, glossary, (s) => s + ' ')
commit(target, '비교용 공백')
const staged = 'src/flow/sum.json'
edit(target, staged, (s) => s + ' ')
run(target, ['git', 'add', staged])
const unstaged = 'src/file-spec/rain.json'
edit(target, unstaged, (s) => s + ' ')
put(target + '/src/new.json', {
  id: 'NEW',
  title: '추가',
  kind: 'glossary',
  terms: { 신규: '추가 용어' },
  status: 'approved',
  refs: [],
})
const diff = run(target, ['impact', '--base', 'master'])
check('네 범주 모두 비교', diff.files.sort(), [glossary, staged, unstaged, 'src/new.json'].sort())
