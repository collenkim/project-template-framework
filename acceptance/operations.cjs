const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const h=require('./helpers.cjs'),{w,A,B,local,lab,bundle,read,put,exists,json,sha,clone,verify,build,publish,commit,section,record,check,run,edit,fixture,base,cli}=h
const change=fn=>s=>{const v=JSON.parse(s);fn(v);return JSON.stringify(v,null,2)+'\n'}
const obs='extensions/file-spec/manifest.json',order='extensions/order-cancel/manifest.json',policy='src/policy/order-cancel.yaml',entity='src/entity/order.json',flow='src/flow/sum.json'
const validate=c=>run(c,['validate']),lock=c=>run(c,['lock']),report=(c,v)=>json(c+'/history/'+v.run+'/report.json'),now=(c,a,e)=>run(c,['status','--artifact',a],e)
section(7,'커밋·후보·증거와 원본 현재성')
const b=clone(B,'publish'),vId=build(b)
const verifyAll=()=>verify(b,build(b)),dir=b+'/dist/local',rootHash=c=>sha(fs.readdirSync(c).sort().map(f=>sha(read(c+'/'+f))).join(''))
let vr=verifyAll();publish(b,vId)
const first=rootHash(dir)
function guard(code){publish(b,vId,code);check('정상 게시 유지',rootHash(dir),first)}
let back=edit(b,flow,s=>s+' ');guard('STALE');back();publish(b,vId)
const f=b+'/dist/candidates/'+vId+'/site/index.html'
back=edit(b,p.relative(b,f),s=>s+' ');guard('FILES');back();publish(b,vId)
function evidence(){return b+'/history/'+vr.run+'/checks/aggregate/result.json'}
for(const act of ['missing','tamper']){
 const f=evidence(),s=read(f)
 if(act==='missing')fs.unlinkSync(f);else put(f,s+' ')
 guard('EVIDENCE')
 const v=verify(b,vId,[])
 check('증거 재실행 '+act,v.rows.aggregate,'EXECUTED')
 publish(b,vId)
 vr=verifyAll()
}
const script='tests/aggregate.cjs',old=read(b+'/'+script)
fs.unlinkSync(b+'/'+script);guard('SCRIPT');put(b+'/'+script,old);publish(b,vId)
for(const [expected,text] of [['RESULT_MISSING','module.exports=()=>undefined'],['RESULT_FORMAT','module.exports=()=>({status:"PASS"})'],['EXIT','module.exports=()=>process.exit(9)']]){
 put(b+'/'+script,text)
 const revert=h.approveFixture(b)
 const badId=build(b),v=verify(b,badId,['--fresh'],expected)
 check(expected,v.rows.aggregate.code,expected)
 revert();put(b+'/'+script,old);verifyAll();publish(b,vId)
}
put(b+'/'+script,old+'\n;const original=module.exports;module.exports=ctx=>{const v=original(ctx);require("fs").appendFileSync("src/flow/sum.json"," ");return v}')
const original=read(b+'/'+flow)
const revertStale=h.approveFixture(b)
check('도중 변경',verify(b,build(b),['--fresh'],'STALE').status,'STALE')
revertStale();put(b+'/'+flow,original);put(b+'/'+script,old);vr=verifyAll();publish(b,vId)
section(9,'부분 실행·원 증거 재사용 및 변경 무효화')
const partial=(env={},c=b)=>verify(c,build(c),['--scenario','aggregate'],undefined,env)
const r=partial()
check('원 실행 ID',report(b,r).rows.aggregate.origin,vr.run)
check('부분 재사용',r.rows.aggregate,'REUSED')
for(const [k,fn] of [[script,s=>s+'\n'],['tests/expected.json',s=>s+' '],['docs.yaml',change(x=>x.locale='ko')],[obs,change(x=>x.checks.aggregate.after=['links'])]]){
 back=edit(b,k,fn);if(k===obs)lock(b)
 const revert=(k===script||k===obs)?h.approveFixture(b):null
 check(k,partial().rows.aggregate,'EXECUTED');revert?.();back();if(k===obs)lock(b)
}
check('환경 변경',partial({PROJECT_DOCS_ENV:'other'}).rows.aggregate,'EXECUTED')
check('강제 실행',Object.values(verifyAll().rows).every(v=>v==='EXECUTED'))
section(10,'독립 실행과 겹치는 출력 경로')
put(b+'/tests/extra.cjs',"module.exports=()=>({status:'PASS',observed:{done:true}})")
const extra=edit(b,obs,change(m=>{for(const [key,output] of [['side','side'],['same','sum'],['nested','sum/a']])m.checks[key]={...m.checks.aggregate,script:"tests/extra.cjs",output}}))
lock(b)
const rows=report(b,verifyAll()).rows,overlap=(a,z)=>rows[a].started<rows[z].ended&&rows[z].started<rows[a].ended
check('독립 겹침',overlap('links','aggregate')||overlap('aggregate','side'))
for(const [x,y] of [['structure','aggregate'],['aggregate','same'],['same','nested'],['aggregate','nested']])check('직렬 '+x+' '+y,!overlap(x,y))
extra();fs.unlinkSync(b+"/tests/extra.cjs");lock(b);verifyAll()
const pair=lab+'/pair-'+base+'.cjs'
put(pair,`const cp=require('node:child_process');Promise.all([0,1].map(()=>new Promise(r=>{const p=cp.spawn(process.execPath,[process.argv[2],'publish','--artifact',process.argv[3],'--target','local']);let s='';p.stdout.on('data',x=>s+=x);p.on('close',code=>r({code,s}))}))).then(x=>console.log(JSON.stringify(x)))`)
const outputs=JSON.parse(cp.execFileSync(process.execPath,[pair,cli(),vId],{cwd:b,encoding:'utf8'}))
for(const v of outputs)record(b,'project-docs publish --artifact '+vId+' --target local',v.code,JSON.parse(v.s),v.code?'BUSY':'PASS')
check('단일 교체',outputs.filter(v=>v.code===0).length,1)
section(8,'실제 게시 경로 손상과 복구')
const hook=lab+'/post-swap-'+base+'.cjs'
put(hook,`const fs=require('node:fs'),original=fs.renameSync;fs.renameSync=(a,b)=>{const v=original(a,b);if(String(a).startsWith('dist/stage-')&&b==='dist/local')fs.appendFileSync('dist/local/index.html','<a href="lost.html">오류</a>');return v}`)
const a=clone(A,'rollback'),id=build(a),inject={NODE_OPTIONS:'--require='+hook}
verify(a,id)
const bad=publish(a,id,'BROKEN_LINK',inject)
check('첫 노출 해제',bad.recovery.status==='PASS'&&!exists(a+'/dist/local'))
publish(a,id)
const oldHash=rootHash(a+'/dist/local')
edit(a,'src/glossary/end.md',s=>s+'\n추가 설명\n');commit(a,'격리한 복구 시험 후보')
const newer=build(a);verify(a,newer)
const recovery=publish(a,newer,'BROKEN_LINK',inject)
check('복구 브라우저',recovery.recovery.rows.desktop.status,'PASS')
check('이전 해시',rootHash(a+'/dist/local'),oldHash)
publish(a,newer)
