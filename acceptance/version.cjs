const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const h=require('./helpers.cjs'),{w,A,B,local,lab,bundle,read,put,exists,json,sha,clone,verify,build,publish,commit,section,record,check,run,edit,fixture,base,cli}=h
const change=fn=>s=>{const v=JSON.parse(s);fn(v);return JSON.stringify(v,null,2)+'\n'}
const obs='extensions/file-spec/manifest.json',order='extensions/order-cancel/manifest.json',policy='src/policy/order-cancel.yaml',entity='src/entity/order.json',flow='src/flow/sum.json'
const validate=c=>run(c,['validate']),lock=c=>run(c,['lock']),report=(c,v)=>json(c+'/history/'+v.run+'/report.json'),now=(c,a,e)=>run(c,['status','--artifact',a],e)
const [major,minor]=require('../package.json').version.split('.')
const nextVersion=major+'.'+(Number(minor)+1)+'.0'
section(15,'시험용 다음 버전 · 적용 전 차이와 복구')
const a=clone(A,'upgrade'),orig=p.join(lab,'release'),id=build(a),before=json(a+'/docs.lock')
const snapshot=()=>[sha(read(a+'/'+policy)),sha(read(a+'/extensions/order-cancel/index.cjs')),sha(read(a+'/README.md'))]
const old=snapshot()
verify(a,id,['--scenario','desktop','--fresh'])
const mark=run(a,['baseline']).id
for(const [name,injection] of [['gap','select.style.marginLeft="36px"'],['position','select.parentElement.style.marginLeft="18px"']]){
 const dest=lab+'/next-'+name+base
 fs.cpSync(orig+'/node_modules',dest+'/node_modules',{recursive:true})
 h.setPrefix(dest)
 const pkg=p.dirname(cli())
 edit(pkg,'package.json',change(v=>v.version=nextVersion))
 edit(pkg,'ui/filter.js',s=>s.replace('select.onchange=',injection+';select.onchange='))
 const pack=(cwd,cmd)=>{const z=cp.spawnSync(process.platform==='win32'?'cmd.exe':'npm',process.platform==='win32'?['/d','/c',cmd]:cmd.split(' ').slice(1),{cwd,encoding:'utf8'});record(cwd,cmd,z.status,z.stdout+z.stderr,'PASS')}
 edit(pkg,'npm-shrinkwrap.json',change(m=>{m.version=nextVersion;m.packages[''].version=nextVersion}))
 pack(pkg,'npm.cmd pack --offline --ignore-scripts --cache ../../cache --pack-destination ../..')
 pack(dest,'npm.cmd install --prefix install --offline --ignore-scripts --no-fund --no-audit --cache cache ./project-template-framework-'+nextVersion+'.tgz')
 h.setPrefix(dest+'/install')
 section(15,'변경 예정 확인 · '+name)
 run(a,['validate'],'LOCK')
 const preview=run(a,['upgrade'])
 check('잠금 이전 버전',preview.before.tool.version,before.tool.version)
 check('새 버전',preview.after.tool.version,nextVersion)
 const restore=edit(a,'docs.lock',s=>s+' ');run(a,['upgrade','--apply'],'CONFLICT');restore()
 run(a,['upgrade','--apply'])
 check('문서와 확장 보존',snapshot(),old)
 section(11,'필터 소비 화면과 정렬 오류 · '+name)
 const r=run(a,['impact','--baseline',mark])
 check('두 소비자',r.ui.sort(),['VIEW-LIST','VIEW-ORDER'])
 const fail=verify(a,build(a),['--scenario','desktop','--fresh'],'ALIGN')
 check('브라우저 실측',fail.rows.desktop.code,'ALIGN')
 section(15,'복구 · '+name)
 run(a,['upgrade','--rollback']);h.setPrefix(orig)
 check('이전 잠금',json(a+'/docs.lock'),before)
 check('재현 후보',build(a),id)
 section(11,'실제 폭·위치와 동작 재검사 · '+name)
 verify(a,id,['--scenario','desktop','--fresh'])
}
