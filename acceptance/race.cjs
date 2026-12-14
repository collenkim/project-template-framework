const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const h=require('./helpers.cjs'),{w,A,B,local,lab,bundle,read,put,exists,json,sha,clone,verify,build,publish,commit,section,record,check,run,edit,fixture,base,cli}=h
const change=fn=>s=>{const v=JSON.parse(s);fn(v);return JSON.stringify(v,null,2)+'\n'}
const obs='extensions/file-spec/manifest.json',order='extensions/order-cancel/manifest.json',policy='src/policy/order-cancel.yaml',entity='src/entity/order.json',flow='src/flow/sum.json'
const validate=c=>run(c,['validate']),lock=c=>run(c,['lock']),report=(c,v)=>json(c+'/history/'+v.run+'/report.json'),now=(c,a,e)=>run(c,['status','--artifact',a],e)
section(10,'같은 P0를 읽은 서로 다른 유효 후보 A와 B')
const c=clone(B,'race'),make=()=>{const id=build(c);verify(c,id);now(c,id);return id}
const first=make(),p0=publish(c,first)
const changeTo=name=>{
 run(c,['git','switch','-c',name,'master'])
 edit(c,'src/glossary/end.json',change(d=>d.title+=' '+name))
 commit(c,'경합 후보 '+name)
 return make()
}
const a=changeTo('candidate-a'),b=changeTo('candidate-b')
run(c,['git','switch','candidate-a'])
now(c,a)
const hook=lab+'/interleave-'+base+'.cjs',winnerFile=lab+'/winner-'+base+'.json'
put(hook,`const fs=require('node:fs'),cp=require('node:child_process'),original=fs.mkdirSync
fs.mkdirSync=(key,...args)=>{
 if(key==='dist'&&args[0]?.recursive){
 fs.mkdirSync=original;const env={...process.env,NODE_OPTIONS:''}
 const run=(cmd,args)=>cp.execFileSync(cmd,args,{encoding:'utf8',env})
 run('git',['switch','candidate-b'])
 try{fs.writeFileSync(${JSON.stringify(winnerFile)},run(process.execPath,[${JSON.stringify(cli())},'publish','--artifact','${b}','--target','local']))}
 finally{run('git',['switch','candidate-a'])}
 }
 return original(key,...args)
}`)
const loser=publish(c,a,'RACE',{NODE_OPTIONS:'--require='+hook})
const winner=json(winnerFile)
record(c,'project-docs publish --artifact '+b+' --target local',0,winner,'PASS')
check('공통 이전 게시 ID',winner.prior.run,p0.run)
check('경합 양쪽 게시본 전체 대조',loser.error.message.includes('예상 '+JSON.stringify(p0.publication)+' / 실제 '+JSON.stringify(winner.publication)))
check('서로 다른 후보의 단일 교체',winner.artifact!==loser.artifact&&winner.status==='PASS'&&loser.status==='FAIL'&&!loser.recovery)
const manifest=json(c+'/dist/candidates/'+b+'/manifest.json')
check('최종 경로의 승자 해시',Object.keys(manifest.files).every(f=>sha(fs.readFileSync(c+'/dist/local/'+f))===manifest.files[f])&&json(c+'/dist/published.json').artifact===b)
run(c,['git','switch','candidate-b']);now(c,b)
