import {mkdir,cp,rm,readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),out=resolve(root,'dist');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const name of ['index.html','legacy.html','legacy.js','legacy-face.js','legacy-admin.js','app.js','alunos.js','cloud.js','offline.js','importar.js','look.css','dojo.svg','ziplib.js','ziplib.LICENSE','manifest.webmanifest','model'])await cp(resolve(root,name),resolve(out,name),{recursive:true});
async function list(dir){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){const path=resolve(dir,e.name);if(e.isDirectory())result.push(...await list(path));else result.push(relative(out,path).replaceAll('\\','/'))}return result}
const assets=(await list(out)).sort(),hash=createHash('sha256'),template=await readFile(resolve(root,'sw.js'),'utf8');
hash.update(template);for(const name of assets){hash.update(name);hash.update(await readFile(resolve(out,name)))}
await writeFile(resolve(out,'sw.js'),template.replace('__ASSET_VERSION__',hash.digest('hex').slice(0,12)).replace('__ASSET_LIST__',JSON.stringify(assets)));
console.log('Arquivos públicos preparados. Nenhuma configuração, SQL ou backup publicado.');
