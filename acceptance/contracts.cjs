const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const h=require('./helpers.cjs'),{w,A,B,local,lab,bundle,read,put,exists,json,sha,clone,verify,build,publish,commit,section,record,check,run,edit,fixture,base,cli}=h
const change=fn=>s=>{const v=JSON.parse(s);fn(v);return JSON.stringify(v,null,2)+'\n'}
const obs='extensions/file-spec/manifest.json',order='extensions/order-cancel/manifest.json',policy='src/policy/order-cancel.yaml',entity='src/entity/order.json',flow='src/flow/sum.json'
const validate=c=>run(c,['validate']),lock=c=>run(c,['lock']),report=(c,v)=>json(c+'/history/'+v.run+'/report.json'),now=(c,a,e)=>run(c,['status','--artifact',a],e)
section(1,'빈 설치 · 선택 유형과 도구 잠금')
const tmp=lab+'/clean-'+base
fs.mkdirSync(tmp)
const npm='npm.cmd install --offline --ignore-scripts --no-audit --no-fund --cache cache ./project-template-framework-'+require('../package.json').version+'.tgz'
for(const f of fs.readdirSync(bundle).filter(x=>x.endsWith('.tgz')))fs.copyFileSync(bundle+'/'+f,tmp+'/'+f)
const install=cp.spawnSync(process.platform==='win32'?'cmd.exe':'npm',process.platform==='win32'?['/d','/c',npm]:npm.split(' ').slice(1),{cwd:tmp,encoding:'utf8',env:{...process.env,NODE_PATH:''}})
record(tmp,npm,install.status,install.stdout+install.stderr,'PASS')
h.setPrefix(tmp)
const blank=tmp+'/sample-docs'
run(tmp,['init','sample-docs','--kinds','glossary,policy'])
check('선택한 양식',fs.readdirSync(blank+'/src').sort(),['glossary','policy'])
check('빈 문서 제외',validate(blank).count,0)
fixture(blank,'validate','docs.lock',change(x=>x.tool.hash='invalid'),'LOCK')
section(4,'임의 폴더에서 같은 설치본으로 생성')
const a=clone(A,'order-test'),b=clone(B,'obs-test')
const aId=build(a),bId=build(b),folder=(c,id)=>c+'/dist/candidates/'+id
check('도구 해시',json(a+'/docs.lock').tool.hash,json(b+'/docs.lock').tool.hash)
for(const [c,i,t,bad] of [[a,aId,'결제 처리가 끝난 주문','관측 합계'],[b,bId,'관측 합계','결제 처리가 끝난 주문']]){
 const s=read(folder(c,i)+'/site/search.json')
 check('용어 격리 '+i,s.includes(t)&&!s.includes(bad))
}
{
section(8,'같은 커밋의 산출물과 참조')
for(const [c,i,src] of [[a,aId,A],[b,bId,B]]){
 const x=json(folder(c,i)+'/manifest.json'),y=json(folder(src,i)+'/manifest.json')
 check('문서·참조 '+i,[x.files,x.registry],[y.files,y.registry])
}
section(2,'A3 · 100분 오입력과 낡은 취소 안내 및 필드 오류')
fixture(a,'boundary',policy,s=>s.replace('minutes: 10','minutes: 100'),'LIMIT','verify')
const plug='extensions/order-cancel/index.cjs'
verify(a,aId,['--scenario','boundary','--fresh'])
let back=edit(a,plug,s=>s.replace("'+api.limit_minutes+'분 이내","30분 이내"))
lock(a)
check('남은 문구 오류',verify(a,build(a),['--scenario','boundary','--fresh'],'GUIDE').rows.boundary.code,'GUIDE')
back();lock(a);verify(a,build(a),['--scenario','boundary','--fresh'])
fixture(a,'validate',policy,s=>s.replace('payment_completed_at','paid_at'),'FIELD')
section(3,'CSV 필수 열·순서·공백')
for(const [e,mut] of [['DEVICE_COLUMN',s=>s.replace('device_id,','')],['COLUMN_ORDER',s=>s.replace('device_id,observed_at','observed_at,device_id')],['BLANK',s=>s.replace('A01',' ')]])fixture(b,'aggregate','tests/data.csv',mut,e,'verify')
section(5,'저장 403과 요청·조회 범위 및 금지 섹션')
fixture(a,'validate',entity,change(d=>d.httpErrors={403:'거절'}),'RESPONSIBILITY')
fixture(a,'validate',policy,s=>s+'button_position: left\n','RESPONSIBILITY')
fixture(a,'validate','src/api-docs/cancel.json',change(x=>x.operations.createOrder.create.push('403')),'RANGE')
}
section(6,'삭제·중복·유형·이름 변경')
const removed=(c,f,code)=>{validate(c);const s=read(c+'/'+f);fs.unlinkSync(c+'/'+f);run(c,['validate'],code);put(c+'/'+f,s);validate(c)}
put(a+'/src/copy.json',read(a+'/'+entity));run(a,['validate'],'ID');fs.unlinkSync(a+'/src/copy.json');validate(a)
removed(a,policy,'REF')
fixture(a,'validate',entity,change(d=>d.fields.payment_completed_at.type='string'),'TYPE')
fixture(a,'validate','docs.yaml',change(d=>d.kinds=d.kinds.filter(k=>k!=='entity')),'INACTIVE')
const bl=run(b,['baseline']).id
const path=b+'/src/glossary/end.json'
fs.renameSync(path,b+'/src/glossary/renamed.json')
check('동일 ID',run(b,['impact','--baseline',bl]).modified,['TERM-END'])
fs.renameSync(b+'/src/glossary/renamed.json',path)
let u=edit(b,flow,change(d=>d.refs=d.refs.filter(x=>x!=='FILE-RAIN')))
const undoTasks=edit(b,'docs.yaml',change(d=>d.tasks[0].steps[0].conditions.forEach(x=>x.refs=x.refs.filter(r=>!r.startsWith('FILE-RAIN')))))
const revertRefs=h.approveFixture(b)
const fp=b+'/src/file-spec/rain.json',txt=read(fp);fs.unlinkSync(fp)
check('삭제 전 소비자',run(b,['impact','--baseline',bl]).paths.some(x=>x.side==='before'&&x.route.join('/')==='FILE-RAIN/FLOW-SUM'))
revertRefs();put(fp,txt);u();undoTasks();validate(b)
section(14,'탐색 순환 허용·생성 및 검사 선행 순환 차단')
validate(a)
fixture(a,'validate','src/flow/cancel.json',change(d=>d.refs.at(-1).mode='value'),'GENERATE_CYCLE')
u=edit(b,obs,change(x=>x.checks.aggregate.after=['aggregate']));lock(b)
const revertCycle=h.approveFixture(b)
run(b,['validate'],'CHECK_CYCLE');revertCycle();u();lock(b);validate(b)
check('잘못된 기준선 전체',run(b,['impact','--baseline','unknown']).selected,validate(b).checks)
put(b+'/unknown.txt','새 입력');check('미등록',run(b,['impact','--base','master']).reasons.some(x=>x.includes('미등록')));fs.unlinkSync(b+'/unknown.txt')
put(b+'/src/new.json',{id:'NEW',kind:'glossary',title:'새 문서',terms:{새말:'검토'},status:'approved',refs:[]})
check('추적 전 파일',run(b,['impact','--base','master']).modified,['NEW'])
fs.unlinkSync(b+'/src/new.json')
run(b,['verify','--artifact',bId,'--scenario','bogus'],'UNKNOWN_CHECK')
section(16,'미결정 필수 연결 차단과 정상 범위 게시')
let good=build(b);verify(b,good);publish(b,good)
u=edit(b,flow,change(d=>d.refs.push('D-CORRECT')))
run(b,['validate'],'PENDING');publish(b,good,'PENDING');u()
const vr=verify(b,build(b));publish(b,good)
check('미적용',Object.values(report(b,vr).rows).filter(x=>x.scope==='EXCLUDED').map(x=>x.id).sort(),['api','screen'])
section(12,'원본 확인 및 정본 분리')
now(b,good);u=edit(b,flow,s=>s+' ');now(b,good,'STALE');u();now(b,good)
fs.renameSync(b+'/docs.yaml',b+'/tmp-config');now(b,good,'NOT_RUN');fs.renameSync(b+'/tmp-config',b+'/docs.yaml');now(b,good)
const content=fs.readdirSync(b+'/dist/local').map(k=>read(b+'/dist/local/'+k)).join('')
check('보류·검사·과거 기록 제외',!['D-CORRECT','측정값 정정 우선순위','expected.json','history/','archive/'].some(x=>content.includes(x)))
section(13,'스크립트 성공과 미확인 조건 분리')
for(const skip of ['deny','allow']){
 const restore=edit(a,'tests/boundary.cjs',s=>s.replace(" confirm(expected", " if(branchWanted(i))confirm(expected").replace(" const expected=", " const branchWanted=i=>"+(skip==='deny'?'i!==2':'i===2')+";const expected="))
 const revert=h.approveFixture(a)
 const id=build(a),r=verify(a,id,['--scenario','boundary','--fresh'],'CONDITION_NOT_RUN')
 check('스크립트 자체 성공',report(a,r).rows.boundary.exit,0)
 check('누락 확인',r.unmet[0].id,'C-'+skip)
 revert();restore();verify(a,build(a),['--scenario','boundary','--fresh'])
}
