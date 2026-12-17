import {mkdir,cp,rm,readdir,readFile,writeFile} from 'node:fs/promises';
import {resolve,relative} from 'node:path';
import {createHash} from 'node:crypto';
const root=resolve(import.meta.dirname,'..'),out=resolve(root,'dist');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const name of ['index.html','cadastro.html','convites.html','auditoria.html','audit-ui.js','usuarios.html','users-ui.js','management.css','terminal.html','terminal.js','enrollment.css','enrollment.js','legacy.html','legacy.js','legacy-touch.js','legacy-face.js','legacy-face-worker.js','legacy-admin.js','app.js','alunos.js','cloud.js','offline.js','importar.js','look.css','dojo.svg','ziplib.js','ziplib.LICENSE','manifest.webmanifest','model'])await cp(resolve(root,name),resolve(out,name),{recursive:true});
// Safari 9 exposes a non-configurable Function.name (WebKit bug 146774).
// Generate a separate bundle; the original face-api and all models remain unchanged.
const originalFace=await readFile(resolve(root,'model/face-api.min.js'),'utf8');
const renameOp='return Object.defineProperty(n,"name",{value:r,configurable:!0}),n';
const compatibleOp='try{Object.defineProperty(n,"name",{value:r,configurable:!0})}catch(e){var d=Object.getOwnPropertyDescriptor(n,"name");if(!d||d.configurable)throw e}return n';
if(originalFace.split(renameOp).length!==2)throw Error('Face-api alterado: revise o patch de compatibilidade do iOS 9.');
await writeFile(resolve(out,'model/face-api-legacy.min.js'),'/* Safari 9 compatibility: TensorFlow operation names only. Models and calculations unchanged. */\n'+originalFace.replace(renameOp,compatibleOp));
async function list(dir){const result=[];for(const e of await readdir(dir,{withFileTypes:true})){const path=resolve(dir,e.name);if(e.isDirectory())result.push(...await list(path));else result.push(relative(out,path).replaceAll('\\','/'))}return result}
const assets=(await list(out)).sort(),hash=createHash('sha256'),template=await readFile(resolve(root,'sw.js'),'utf8');
hash.update(template);for(const name of assets){hash.update(name);hash.update(await readFile(resolve(out,name)))}
await writeFile(resolve(out,'sw.js'),template.replace('__ASSET_VERSION__',hash.digest('hex').slice(0,12)).replace('__ASSET_LIST__',JSON.stringify(assets)));
console.log('Arquivos públicos preparados. Nenhuma configuração, SQL ou backup publicado.');
