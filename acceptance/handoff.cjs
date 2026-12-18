const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const h=require('./helpers.cjs'),{w,A,B,local,lab,bundle,read,put,exists,json,sha,clone,verify,build,publish,commit,section,record,check,run,edit,fixture,base,cli}=h
const change=fn=>s=>{const v=JSON.parse(s);fn(v);return JSON.stringify(v,null,2)+'\n'}
const obs='extensions/file-spec/manifest.json',order='extensions/order-cancel/manifest.json',policy='src/policy/order-cancel.yaml',entity='src/entity/order.json',flow='src/flow/sum.json'
const validate=c=>run(c,['validate']),lock=c=>run(c,['lock']),report=(c,v)=>json(c+'/history/'+v.run+'/report.json'),now=(c,a,e)=>run(c,['status','--artifact',a],e)
async function main(){
 section(13,'조건 확인 생략 시 전체 검증과 실제 게시 거부')
 const a=clone(A,'conditions'),s='tests/boundary.cjs'
 let id=build(a);verify(a,id);publish(a,id)
 const undo=edit(a,s,x=>x.replace("confirm(expected","if(i!==2)confirm(expected").replace("status:'PASS',observed","status:'PASS',conditions:['C-allow','C-deny'],observed"))
 const revert=h.approveFixture(a)
 commit(a,'격리 시험에서 거절 조건 보고만 생략')
 const changed=build(a),v=verify(a,changed,['--fresh'],'CONDITION_NOT_RUN')
 check('상위 성공',report(a,v).rows.boundary.exit,0)
 publish(a,changed,'REPORT')
 check('이전 게시 유지',json(a+'/dist/published.json').artifact,id)
 revert();undo();commit(a,'거절 조건 복구')
 id=build(a);verify(a,id);publish(a,id)
 section(2,'관리 화면에서 원본·역참조·경계 확인')
 const demo=json(local+'/demo.json')
 const runtime=json(process.env.LOCALAPPDATA+'/AgentBrowserRuntime/state.json')
 const b=await require(runtime.release+'/automation-client.cjs').open(A)
 try{
 await b.go('review/index.html')
 const text=await b.page.locator('main').innerText()
 check('업무와 검사 연결',text.includes('C-allow')&&text.includes('C-deny')&&text.includes('boundary'))
 await b.page.locator('a[href="impact/index.html"]').click()
 await b.page.waitForLoadState('domcontentloaded')
 const change=await b.page.locator('main').innerText()
 check('전후 경로',change.includes('limit_minutes')&&change.includes('VIEW-ORDER'))
 await b.shot(local+'/evidence/R02/impact.png')
 await b.go('dist/local/VIEW-ORDER.html')
 for(const name of ['FLOW-CANCEL','POL-ORDER-CANCEL']){
 await b.page.locator('nav a[href="'+name+'.html"]').first().click()
 await b.page.waitForURL('**/'+name+'.html')
 }
 check('출처 경로',(await b.page.locator('main').innerText()).includes('src/policy/order-cancel.yaml'))
 await b.shot(local+'/evidence/R02/source.png')
 }finally{await b.close()}
 for(const [cwd,id] of [[A,demo.final],[B,demo.obs]]){
 const proc=cp.spawn(process.execPath,[cli(),'preview','--artifact',id],{cwd,windowsHide:true})
 try{
 const url=await new Promise((r,j)=>{proc.stdout.once('data',s=>r(JSON.parse(s).url));proc.once('error',j);proc.once('exit',()=>j(Error('미리보기 시작 실패')))})
 const response=await fetch(url),out=await response.text(),deny=await fetch(url,{method:'POST'})
 const matches=out===read(cwd+'/dist/local/index.html')&&deny.status===404
 record(cwd,'project-docs preview --artifact '+id,matches?0:1,{url,GET:response.status,POST:deny.status,hash:sha(out),matches},'PASS')
 }finally{proc.kill()}
 }
}
main().catch(e=>{console.error(e);process.exitCode=1})
