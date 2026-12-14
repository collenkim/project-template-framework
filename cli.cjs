#!/usr/bin/env node
const {init,update}=require('./setup.cjs'),{write,uid}=require('./base.cjs')
const [cmd,...args]=process.argv.slice(2),opt={}
for(let i=0;i<args.length;i++)if(args[i].startsWith('--'))opt[args[i].slice(2)]=args[i+1]&&!args[i+1].startsWith('--')?args[++i]:true
async function run(){
 if(!cmd||['help','--help'].includes(cmd))return {사용법:['init 폴더 [--template 양식경로] [--kinds glossary,policy]','lock [--preview|--rollback]','approve-cases --reason 근거','upgrade [--apply|--rollback]','validate','build','baseline','impact --base master | --baseline 번호','verify --artifact 번호 [--fresh] [--scenario 검사] [--affected --base master]','preview --artifact 번호','status --artifact 번호','publish --artifact 번호 --target local [--expected-publication 게시ID|none]','check-local','recover','adopt-local --tool 이전설치경로']}
 if(cmd==='init')return init(args[0],opt)
 if(['lock','upgrade','approve-cases'].includes(cmd))return update(cmd,opt)
 return require('./commands.cjs')(cmd,opt)
}
run().then(result=>{if(result)console.log(JSON.stringify(result))}).catch(e=>{
 const error={status:'FAIL',code:e.code||'ERROR',message:'처리 실패 · '+e.message,location:e.location,expected:e.expected,actual:e.actual}
 try{if(require('fs').existsSync('docs.yaml'))write('history/'+uid()+'/error.json',error)}catch{}
 console.error(JSON.stringify(error));process.exitCode=1
})
