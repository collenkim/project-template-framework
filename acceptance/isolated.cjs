const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const h=require('./helpers.cjs'),{w,A,B,local,lab,bundle,read,put,exists,json,sha,clone,verify,build,publish,commit,section,record,check,run,edit,fixture,base,cli}=h
const change=fn=>s=>{const v=JSON.parse(s);fn(v);return JSON.stringify(v,null,2)+'\n'}
const obs='extensions/file-spec/manifest.json',order='extensions/order-cancel/manifest.json',policy='src/policy/order-cancel.yaml',entity='src/entity/order.json',flow='src/flow/sum.json'
const validate=c=>run(c,['validate']),lock=c=>run(c,['lock']),report=(c,v)=>json(c+'/history/'+v.run+'/report.json'),now=(c,a,e)=>run(c,['status','--artifact',a],e)
section(1,'개발 디렉터리 읽기가 차단된 초기화')
const temp=lab+'/permission-'+base
fs.mkdirSync(temp)
fs.cpSync(lab+'/release/node_modules',temp+'/node_modules',{recursive:true})
const args=['--permission','--allow-fs-read='+temp,'--allow-fs-write='+temp,'--allow-child-process']
const dir=temp+'/blank-docs'
fs.mkdirSync(dir)
const probe=cp.spawnSync(process.execPath,[...args,'-e',"try{require('node:fs').readFileSync(process.argv[1]);process.exit(1)}catch(e){console.log(e.code);process.exit(e.code==='ERR_ACCESS_DENIED'?0:1)}",p.resolve(__dirname,'../cli.cjs')],{cwd:temp,encoding:'utf8'})
record(temp,'node --permission · 개발 CLI 파일 접근 거절 확인',probe.status,probe.stdout,'PASS')
const cmd=temp+'/node_modules/project-template-framework/cli.cjs'
for(const parts of [['init','blank-docs','--kinds','glossary'],['validate'],['build']]){
 const cwd=parts[0]==='init'?temp:dir
 const r=cp.spawnSync(process.execPath,[...args,cmd,...parts],{cwd,encoding:'utf8',env:{...process.env,NODE_PATH:''}})
 record(cwd,'node '+[...args,cmd,...parts].join(' '),r.status,r.stdout||r.stderr,'PASS')
}
section(13,'별도 거절 단언 코드 제거와 복구')
const a=clone(A,'omission')
const f='tests/boundary.cjs',orig=read(a+'/'+f)
const split=orig.replace(/^ confirm\(expected.*$/m,` if(i<2)confirm('C-allow',i?'exact':'before',expected.outcomes[i],allowed)
 if(i===2)confirm('C-deny','after',expected.outcomes[i],allowed)`)
put(a+'/'+f,split)
const revertSplit=h.approveFixture(a)
const runCase=(error)=>verify(a,build(a),['--scenario','boundary','--fresh'],error)
runCase()
put(a+'/'+f,split.replace(/^ if\(i===2\)confirm.*$/m,''))
const revertSkip=h.approveFixture(a)
const v=runCase('CONDITION_NOT_RUN')
check('코드 제거 후 검사 종료와 검증 종료',[report(a,v).rows.boundary.exit,v.status],[0,'FAIL'])
revertSkip();put(a+'/'+f,split);runCase()
revertSplit();put(a+'/'+f,orig);runCase()
