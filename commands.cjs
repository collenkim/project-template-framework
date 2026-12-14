const {fs,p,sha,now,uid,ok,safe,json,exists,read,write,git,hashes}=require('./base.cjs')
const {model,inputs}=require('./model.cjs')
const {build,candidate,inspect,report}=require('./site.cjs')
const {impact,baseline}=require('./impact.cjs')
const {verify,verified,execute}=require('./runner.cjs')
function current(id){
 try{
 const m=model(),a=candidate(id,m),r=verified(m,id,a)
 return {status:'PASS',artifact:id,run:r.run}
 }catch(e){return {status:['STALE','LOCK','FILES','MANIFEST','BROKEN_LINK'].includes(e.code)?'STALE':'NOT_RUN',reason:e.message}}
}
function clean(id){
 const m=model(),a=candidate(id,m)
 ok(a.commit&&git('rev-parse','HEAD')===a.commit&&!git('status','--porcelain','--untracked-files=all'),'DIRTY',id,'커밋과 동일한 입력',a.commit)
 const tracked=new Set(git('-c','core.quotepath=false','ls-files').split('\n'))
 for(const f in a.paths)ok(tracked.has(f),'UNTRACKED',f,'추적 파일',f)
 const v=verified(m,id,a)
 return {m,a,v}
}
const target='dist/local'
async function handoff(m,a,run){
 inspect(target,a)
 const rows={}
 for(const k of m.sequence.filter(k=>m.active(k)&&m.checks[k].handoff)){
 rows[k]=await execute(m,a,run,k,target,'handoff')
 ok(rows[k].status==='PASS','HANDOFF',k,'실제 경로 동작',rows[k].error)
 }
 inspect(target,a)
 return {status:'PASS',rows,hash:sha(a.files)}
}
async function publish(opt){
 ok(opt.target==='local','TARGET','--target','local',opt.target)
 const id=opt.artifact,run=uid(),lock=safe('dist/local.lock'),old='archive/'+run,stage='dist/stage-'+run
 const state='dist/published.json',revision=()=>exists(state)?json(state):null,prior=revision()
 const rec={run,started:now(),artifact:id,target,prior,status:'FAIL'}
 let held=false,swapped=false,moved=false
 try{
 try{fs.mkdirSync(lock);held=true}catch{ok(false,'BUSY',lock,'단독 게시','잠금')}
 ok(sha(prior)===sha(revision()),'RACE',target,prior,revision())
 const {m,a,v}=clean(id)
 rec.project=m.c.project;rec.verify=v.run
 safe(target);safe(old)
 ok(!!prior===exists(target),'PREVIOUS',target,'이전 기록과 일치',prior)
 if(prior){const last=json(safe('dist/candidates/'+prior.artifact+'/manifest.json'));ok(sha(last.files)===prior.hash,'PREVIOUS',target,prior.hash,sha(last.files));inspect(target,last)}
 fs.cpSync('dist/candidates/'+id+'/site',stage,{recursive:true});inspect(stage,a)
 clean(id)
 ok(sha(prior)===sha(revision()),'RACE',target,prior,revision())
 fs.mkdirSync('archive',{recursive:true})
 if(prior){fs.renameSync(target,old);moved=true}
 fs.renameSync(stage,target);swapped=true
 rec.handoff=await handoff(m,a,run)
 clean(id)
 write(state,{run,artifact:id,hash:sha(a.files)})
 rec.status='PASS'
 }catch(e){
 rec.error={code:e.code||'ERROR',message:e.message}
 try{
 if(swapped)fs.renameSync(target,'dist/rejected-'+run)
 if(moved){
 fs.renameSync(old,target)
 const previous=json('dist/candidates/'+prior.artifact+'/manifest.json')
 ok(sha(previous.files)===prior.hash,'RECOVERY',target,prior.hash,sha(previous.files))
 rec.recovery=await handoff(model(),previous,run+'-restore')
 }else if(swapped)rec.recovery={status:exists(target)?'FAIL':'PASS',reason:'첫 게시 노출 해제'}
 }catch(err){rec.recovery={status:'FAIL',reason:err.message}}
 process.exitCode=1
 }finally{
 if(held)fs.rmdirSync(lock)
 rec.ended=now();report('history/'+run,'게시와 실제 경로 확인',rec)
 }
 return rec
}
module.exports=async(cmd,opt)=>{
 if(cmd==='publish')return publish(opt)
 if(cmd==='status'){const r=current(opt.artifact);if(r.status!=='PASS')process.exitCode=1;return r}
 const m=model()
 if(cmd==='validate')return {status:'PASS',count:m.sorted.length,checks:m.sequence.filter(m.active)}
 if(cmd==='baseline')return baseline(m)
 if(cmd==='impact')return impact(m,opt)
 if(cmd==='verify')return verify(m,opt)
 if(cmd==='build'){
 const out=build(m)
 if(!exists('review/impact/index.html'))report('review/impact','영향 분석 대기',{project:m.c.project,status:'NOT_RUN',reason:'impact 실행 전'})
 report('review','업무·결정·검사 관리',{project:m.c.project,artifact:out.id,업무:m.c.tasks,조건:m.conditions,결정:m.pending,등록:m.registry,검사:m.checks,수동검토:Object.values(m.docs).filter(d=>d.body||d.description).map(d=>d.file+' 본문 의미')},'../'+out.dir+'/site/index.html')
 return out
 }
 if(cmd==='preview'){
 const a=candidate(opt.artifact,m),dir='dist/candidates/'+opt.artifact+'/site'
 const server=require('node:http').createServer((req,res)=>{
 const key=req.url==='/'?'index.html':req.url.slice(1)
 if(!['GET','HEAD'].includes(req.method)||!Object.hasOwn(a.files,key)){res.writeHead(404);return res.end()}
 const data=fs.readFileSync(dir+'/'+key)
 if(sha(data)!==a.files[key]){res.writeHead(409);return res.end()}
 res.setHeader('Content-Type',({'.js':'application/javascript','.html':'text/html','.json':'application/json'}[p.extname(key)]||'application/octet-stream')+'; charset=utf-8');res.end(data)
 })
 server.listen(0,'127.0.0.1',()=>console.log(JSON.stringify({url:'http://127.0.0.1:'+server.address().port})))
 return
 }
 ok(false,'COMMAND','명령','project-docs help',cmd)
}
