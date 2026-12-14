const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process')
const root=p.resolve(__dirname,'../..'),lab=p.join(root,'project-docs-local/v1.3.0/lab')
const tests=['contracts','operations','race','version','handoff','supplement','isolated','detail','resilience']
if(!fs.existsSync(lab+'/release/node_modules')||!fs.existsSync(root+'/project-docs-local/v1.3.0/demo.json')){
 console.error('인수 시험에는 두 예제와 묶음이 있는 검증 작업 공간이 필요합니다. 일반 프로젝트는 project-docs validate 와 verify 를 사용합니다.')
 process.exit(1)
}
for(const test of tests)cp.execFileSync(process.execPath,[p.join(__dirname,test+'.cjs'),root],{stdio:'inherit'})
