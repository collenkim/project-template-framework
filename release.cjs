// 게시 시점의 검사 프로그램과 원본은 공개 경로 밖에 보관한다.
const {fs,p,cp,sha,safe,ok,exists,hashes,json,read,tool}=require('./base.cjs')
const {inspect}=require('./site.cjs')
const trust=require('./trust.cjs')
const target='dist/local'
const folder=run=>safe('archive/releases/'+run)
function freeze(run,a,root=__dirname){
 const dir=folder(run),payload=dir+'/payload',lib=payload+'/runtime'
 ok(!exists(dir),'RELEASE_EXISTS',dir,'새 실행 경로',run)
 const pinned=a.lock.tool
 for(const [file,digest] of Object.entries(pinned.parts)){
  const source=p.join(root,safe(file))
  ok(sha(fs.readFileSync(source))===digest,'TOOL_HASH',file,digest,'변경')
  fs.cpSync(source,lib+'/'+file)
 }
 const dep=p.dirname(require.resolve('yaml/package.json',{paths:[root]}))
 ok(sha(hashes(dep))===pinned.dependencies,'DEPENDENCY_HASH',dep,pinned.dependencies,'변경')
 fs.cpSync(dep,lib+'/node_modules/yaml',{recursive:true})
 for(const [file,hash] of Object.entries(a.paths)){
  ok(sha(fs.readFileSync(safe(file)))===hash,'STALE',file,hash,'변경')
  fs.cpSync(file,payload+'/'+file)
 }
 const bundle=sha(hashes(payload))
 const metadata={run,artifact:sha(a).slice(0,24),hash:sha(a.files),bundle,version:pinned.version,node:process.version}
 trust.save(dir+'/manifest.json','snapshot/'+run,{metadata,manifest:a})
 return metadata
}
function unpack(metadata){
 const dir=folder(metadata.run)
 const snap=trust.load(dir+'/manifest.json','snapshot/'+metadata.run)
 ok(sha(snap.metadata)===sha(metadata),'SNAPSHOT',dir,snap.metadata,metadata)
 const payload=dir+'/payload'
 ok(sha(hashes(payload))===metadata.bundle,'SNAPSHOT_HASH',dir,metadata.bundle,'검사 환경 변조')
 return {payload,manifest:snap.manifest}
}
// 별도 Node 프로세스를 사용하여 현재 작업 트리의 모듈 캐시와 확장을 사용하지 않는다.
const replay=String.raw`
 const {model}=require('./runtime/model.cjs')
 const {inspect}=require('./runtime/site.cjs')
 const {execute}=require('./runtime/runner.cjs')
 const {json,ok,sha,write}=require('./runtime/base.cjs')
 const m=model(),a=json('manifest.json'),target=process.argv[1],run=process.argv[2]
 async function replay(){
  ok(m.hash===a.hash,'SNAPSHOT_INPUT','docs.lock',a.hash,m.hash)
  inspect(target,a)
  const rows={}
  for(const k of m.sequence.filter(k=>m.active(k)&&m.checks[k].handoff)){
   const r=await execute(m,a,run,k,target,'handoff')
   rows[k]=r
   ok(r.status==='PASS','HANDOFF',k,'실제 경로 동작',r.error)
  }
  inspect(target,a)
  write('result.json',{status:'PASS',rows,hash:sha(a.files)})
 }
 replay().catch(e=>{write('result.json',{status:'FAIL',code:e.code,message:e.message});process.exitCode=1})
`
function handoff(metadata,run){
 const {payload,manifest}=unpack(metadata)
 inspect(safe(target),manifest)
 const cwd=safe('history/'+run+'/replay')
 ok(!exists(cwd),'REPLAY_EXISTS',cwd,'새 검사 경로','사용 중')
 fs.cpSync(payload,cwd,{recursive:true})
 ok(sha(hashes(cwd))===metadata.bundle,'SNAPSHOT_HASH',cwd,metadata.bundle,'복사 오류')
 trust.atomic(cwd+'/manifest.json',manifest)
 const child=cp.spawnSync(process.execPath,['-e',replay,p.resolve(target),run],{
  cwd,encoding:'utf8',windowsHide:true,timeout:180000,env:{...process.env,NODE_PATH:'',NODE_OPTIONS:''}
 })
 const result=exists(cwd+'/result.json')?json(cwd+'/result.json'):{status:'FAIL',message:child.error?.message||child.stderr}
 ok(child.status===0&&result.status==='PASS',result.code||'HANDOFF',cwd,'실제 경로 검사 성공',result.message)
 inspect(target,manifest)
 return {...result,version:metadata.version,originalNode:metadata.node,currentNode:process.version,root:cwd,release:metadata.run}
}
module.exports={target,freeze,unpack,handoff}
