const h=require('./helpers.cjs'),{A,B,lab,run,build,verify,publish,commit,setup,section,put,json,read,check,edit,local,exists}=h
const result={}
section(3,'관측 전용 확장과 정상 집계')
setup(B)
result.obsCommit=commit(B,'관측 원본과 필수 단언의 실행 증거 연결')
result.obs=build(B);result.obsRun=verify(B,result.obs).run;result.obsPublish=publish(B,result.obs).run
put(local+'/demo.json',result)
section(2,'A0 · 30분 기준')
setup(A)
// 격리된 이전 주문 예제의 상세 진입과 취소 확정 요소에 동작 ID를 명시한다.
edit(A,'extensions/order-cancel/index.cjs',s=>s
 .replace("href:'VIEW-ORDER.html'}","href:'VIEW-ORDER.html',action:'open'}")
 .replace("dialog:'주문 취소'}","dialog:'주문 취소',confirmAction:'cancel'}"))
run(A,['lock'])
result.main=commit(A,'30분 주문 경계별 필수 단언을 실제 실행과 연결')
result.old=build(A);result.before=verify(A,result.old).run
result.baseline=run(A,['baseline']).id
put(local+'/demo.json',result)
section(2,'A1 · 정책 한 곳 변경 후 이전 기대값 검출')
run(A,['git','switch','-c','change/cancel-window'])
edit(A,'src/policy/order-cancel.yaml',s=>s.replace('limit_minutes: 30','limit_minutes: 10'))
const one=run(A,['impact','--base','master']),two=run(A,['impact','--baseline',result.baseline])
check('직접',one.direct.sort(),['API-CANCEL','FLOW-CANCEL'])
check('간접',one.indirect,['VIEW-ORDER'])
check('구조 유지',one.preserved.includes('ENT-ORDER'))
check('이전 경로 대조',one.paths,two.paths)
put(local+'/impact.json',one)
result.changed=build(A)
check('기대 불일치',verify(A,result.changed,['--fresh'],'LIMIT').rows.boundary.code,'LIMIT')
publish(A,result.changed,'DIRTY')
section(2,'A2 · 독립 기대값 변경')
put(A+'/tests/expected.json',{minutes:10,seconds:[599,600,601],outcomes:[true,true,false]})
run(A,['validate'])
result.review=build(A)
verify(A,result.review,['--scenario','boundary'])
verify(A,result.review,['--affected','--base','master'],'BLOCKED')
verify(A,result.review)
put(local+'/demo.json',result)
section(2,'A4 · 커밋과 게시')
result.end=commit(A,'승인된 취소 가능 시간을 10분으로 조정하고 독립 경계값 반영')
result.final=build(A);result.after=verify(A,result.final).run;result.published=publish(A,result.final).run
run(A,['status','--artifact',result.final])
put(local+'/demo.json',result)
console.log(result)
