const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const h=require('./helpers.cjs'),{w,A,B,local,lab,bundle,read,put,exists,json,sha,clone,verify,build,publish,commit,section,record,check,run,edit,fixture,base,cli}=h
const change=fn=>s=>{const v=JSON.parse(s);fn(v);return JSON.stringify(v,null,2)+'\n'}
const obs='extensions/file-spec/manifest.json',order='extensions/order-cancel/manifest.json',policy='src/policy/order-cancel.yaml',entity='src/entity/order.json',flow='src/flow/sum.json'
const validate=c=>run(c,['validate']),lock=c=>run(c,['lock']),report=(c,v)=>json(c+'/history/'+v.run+'/report.json'),now=(c,a,e)=>run(c,['status','--artifact',a],e)
async function review(){
 section(2,'추가 검토 · A1 경계와 A2 독립 강제 실행')
 const a=clone(A,'a1','master')
 run(a,['git','switch','-c','trial'])
 const old=json(a+'/tests/expected.json')
 edit(a,policy,s=>s.replace('minutes: 30','minutes: 10'))
 const id=build(a)
 const before=verify(a,id,['--fresh'],'LIMIT')
 check('A1 이전 수치 비교에서 중단',before.rows.boundary.code,'LIMIT')
 publish(a,id,'DIRTY')
 const state=json(process.env.LOCALAPPDATA+'/AgentBrowserRuntime/state.json')
 const b=await require(state.release+'/automation-client.cjs').open(a+'/dist/candidates/'+id+'/site')
 try{
 await b.go('VIEW-ORDER.html')
 const values=[]
 for(const seconds of [1800,1801]){
 await b.page.locator('#seconds').fill(String(seconds))
 values.push({seconds,old:old.outcomes[old.seconds.indexOf(seconds)],actual:await b.page.locator('#openDialog').isEnabled()})
 }
 check('기존 기대값과 현재 화면',values,[{seconds:1800,old:true,actual:false},{seconds:1801,old:false,actual:false}])
 await b.shot(local+'/evidence/R02/old-boundary.png')
 }finally{await b.close()}
 put(a+'/tests/expected.json',{minutes:10,seconds:[599,600,601],outcomes:[true,true,false]})
 const next=build(a)
 const after=verify(a,next)
 check('A1 기록 유지',report(a,before).status==='FAIL'&&report(a,after).status==='PASS')
 section(9,'부분 증거만으로 게시 불가')
 const c=clone(B,'partial')
 const cand=build(c)
 verify(c,cand,['--scenario','aggregate']);publish(c,cand,'UNVERIFIED')
 verify(c,cand,[]);publish(c,cand)
 const d=clone(A,'assertion-probe')
 const key='tests/boundary.cjs'
 const tmp=edit(d,key,s=>s.replace('const at=start+seconds*1000','if(seconds===601)continue;const at=start+seconds*1000').replace("status:'PASS',observed","status:'PASS',conditions:['C-allow','C-deny'],observed"))
 const revert=h.approveFixture(d)
 const suspect=build(d)
 const res=cp.spawnSync(process.execPath,[cli(),'verify','--artifact',suspect,'--scenario','boundary','--fresh'],{cwd:d,encoding:'utf8'})
 const o=JSON.parse(res.stdout)
 const detail=report(d,o)
 section(13,'단언을 건너뛰고 조건 ID만 반환한 경우')
 check('단언 생략 차단',res.status===1&&o.unmet.some(x=>x.id==='C-deny'))
 put(local+'/review/condition-fixed.json',{cwd:h.rel(d),command:'project-docs verify --artifact '+suspect+' --scenario boundary --fresh',expected:'거절 단언이 없으므로 NOT_RUN 또는 FAIL',exit:res.status,observed:o.status,conditions:detail.conditions,rows:detail.rows.boundary,report:h.rel(d+'/history/'+o.run+'/report.json'),published:false})
 revert();tmp()
}
review().catch(e=>{console.error(e);process.exitCode=1})
