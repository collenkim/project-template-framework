const fs=require('node:fs'),p=require('node:path'),crypto=require('node:crypto')
const root=p.resolve(process.argv[2]),bin=p.resolve(process.argv[3])
const hash=f=>crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex')
const digests=dir=>Object.fromEntries(fs.readdirSync(dir,{recursive:true,withFileTypes:true}).filter(e=>e.isFile()).map(e=>p.join(e.parentPath,e.name)).sort().map(f=>[p.relative(dir,f).replaceAll('\\','/'),hash(f)]))
fs.copyFileSync(__dirname+'/new-project.cjs',root+'/new-project.cjs')
fs.copyFileSync(__dirname+'/../README.md',root+'/README.md')
for(const name of ['LINUX.md','verify-install.cjs'])fs.copyFileSync(__dirname+'/'+name,root+'/'+name)
const files={}
for(const k of ['project-template-framework','project-docs-template'])files[k]=digests(p.join(bin,'node_modules',k))
fs.writeFileSync(root+'/files.json',JSON.stringify(files,null,2))
const list=['project-template-framework-1.2.0.tgz','project-docs-template-1.0.1.tgz','new-project.cjs','README.md','files.json','LINUX.md','verify-install.cjs']
fs.writeFileSync(root+'/SHA256.json',JSON.stringify(Object.fromEntries(list.map(f=>[f,hash(root+'/'+f)])),null,2))
