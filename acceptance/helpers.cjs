const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto'),assert=require('node:assert/strict')
const { matches } = require('./judgment.cjs')
const w=p.resolve(process.argv[2]||'.'),local=p.join(w,'results'),lab=p.join(local,'lab'),bundle=p.join(local,'bundle'),A=p.join(w,'orders-docs'),B=p.join(w,'observations-docs')
if(!p.basename(w).startsWith('docs-accept-')||!fs.existsSync(lab+'/release/node_modules'))throw Error('npm run test:acceptance로 격리 사본을 준비하세요.')
const sha=s=>crypto.createHash('sha256').update(s).digest('hex'),read=f=>fs.readFileSync(f,'utf8'),json=f=>JSON.parse(read(f)),exists=fs.existsSync
function put(f,x){fs.mkdirSync(p.dirname(f),{recursive:true});fs.writeFileSync(f,typeof x==='string'?x:JSON.stringify(x,null,2)+'\n')}
const rel=f=>p.relative(local,f).replaceAll('\\','/'),file=(cwd,k)=>p.join(cwd,k)
let prefix=p.join(lab,'release'),R='R01',label='',base=Date.now()+'',cli=()=>p.join(prefix,'node_modules/project-template-framework/cli.cjs')
function section(n,title){R='R'+String(n).padStart(2,'0');label=title;console.log(R,title)}
function record(cwd,cmd,exit,out,expected,extra={}){
 const dir=p.join(local,'evidence',R),f=p.join(dir,'cases.json'),cases=exists(f)?json(f):[]
 const match=matches(exit,out,expected)
 const i=cases.length+1,payload=p.join(dir,i+'.json')
 put(payload,out)
 cases.push({no:i,case:label,cwd:rel(cwd),cmd,exit,expected,status:match?'PASS':'FAIL',mode:'EXECUTED',evidence:rel(payload),sha256:sha(fs.readFileSync(payload)),observed:out?.error?.code||out?.code||out?.status||String(JSON.stringify(out)).slice(0,100),...extra})
 put(f,cases)
 if(!match)throw Error(JSON.stringify({R,label,cmd,exit,expected,out}).slice(0,2000))
}
function run(cwd,args,expected='PASS',options={}){
 const git=args[0]==='git',cmd=git?'git':process.execPath,argv=git?args.slice(1):[cli(),...args]
 const z=cp.spawnSync(cmd,argv,{cwd,encoding:'utf8',windowsHide:true,maxBuffer:16e6,env:{...process.env,NODE_PATH:'',...options}})
 let out=(z.stdout||z.stderr||z.error?.message||'').trim()
 try{out=JSON.parse(out)}catch{}
 record(cwd,(git?'':'project-docs ')+args.join(' '),z.status,out,expected,{env:options,input:exists(file(cwd,'docs.lock'))?sha(read(file(cwd,'docs.lock'))):null})
 return out
}
function check(name,actual,expected=true){record(local,'검사 · '+name,JSON.stringify(actual)===JSON.stringify(expected)?0:1,{actual,expected},'PASS')}
const build=c=>run(c,['build']).id,verify=(c,a,more=['--fresh'],error,env)=>run(c,['verify','--artifact',a,...more],error,env),publish=(c,a,error,env)=>run(c,['publish','--artifact',a,'--target','local'],error,env)
const edit=(c,k,replace)=>{const f=file(c,k),s=read(f);put(f,replace(s));return ()=>put(f,s)}
const commit=(c,msg)=>{run(c,['git','add','.']);run(c,['git','commit','--allow-empty','-m',msg]);return run(c,['git','rev-parse','HEAD'])}
function clone(c,name,branch){const dest=p.join(lab,name+'-'+base);run(local,['git','clone','--no-local',...(branch?['-b',branch]:[]),c,dest]);return dest}
function setup(c){
 if(json(c+'/docs.lock').tool.version!==require('../package.json').version)run(c,['upgrade','--apply']);run(c,['lock']);run(c,['validate'])
}
// 격리 사본에서만 승인 차단을 먼저 확인한 뒤 원래 오류 주입 검사를 계속한다.
function approveFixture(c){
 if(!p.resolve(c).startsWith(p.resolve(lab)+p.sep))throw Error('격리 사본 필요')
 run(c,['validate'],'CASE_APPROVAL')
 run(c,['approve-cases','--reason','격리 시험의 검증 기준 변경'])
 return ()=>run(c,['approve-cases','--rollback'])
}
function fixture(c,checkId,k,change,expected,mode='validate'){
 const test=()=>{if(mode==='validate')return run(c,['validate'])
 const a=build(c);return verify(c,a,['--scenario',checkId,'--fresh'])}
 test()
 const undo=edit(c,k,change)
 try{
 if(mode==='validate')run(c,['validate'],expected)
 else{const v=verify(c,build(c),['--scenario',checkId,'--fresh'],expected);check(checkId+' 오류',v.rows[checkId]?.code,expected)}
 }finally{undo()}
 test()
}
module.exports={w,local,lab,bundle,A,B,sha,read,json,put,exists,rel,file,section,record,run,check,build,verify,publish,edit,commit,clone,setup,fixture,base,cli,setPrefix:x=>prefix=x}
module.exports.approveFixture=approveFixture
