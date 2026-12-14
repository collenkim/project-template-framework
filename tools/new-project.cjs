const fs=require('node:fs'),p=require('node:path'),cp=require('node:child_process'),crypto=require('node:crypto')
const destination=process.argv[2]
if(!destination){console.error('사용법 · node new-project.cjs 새폴더 [glossary,policy]');process.exit(1)}
const root=p.resolve(destination),tool=p.join(__dirname,'.tools')
const sums=JSON.parse(fs.readFileSync(p.join(__dirname,'SHA256.json'),'utf8'))
for(const [name,hash] of Object.entries(sums)){
 const actual=crypto.createHash('sha256').update(fs.readFileSync(p.join(__dirname,name))).digest('hex')
 if(actual!==hash)throw Error('배포 파일 지문 불일치 · '+name)
}
const args=['install','--prefix','.tools','--ignore-scripts','--offline','--no-audit','--no-fund','--cache','.tools/cache','./project-template-framework-1.2.0.tgz','./project-docs-template-1.0.1.tgz']
const win=process.platform==='win32'
cp.execFileSync(win?'cmd.exe':'npm',win?['/d','/c','npm.cmd '+args.join(' ')]:args,{cwd:__dirname,stdio:'inherit'})
const cli=p.join(tool,'node_modules','project-template-framework','cli.cjs')
cp.execFileSync(process.execPath,[cli,'init',root,'--kinds',process.argv[3]||'glossary,policy'],{stdio:'inherit'})
console.log('명령 경로 · '+p.join(tool,'node_modules','.bin',win?'project-docs.cmd':'project-docs'))
