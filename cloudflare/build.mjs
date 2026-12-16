import {mkdir,cp,rm} from 'node:fs/promises';
import {resolve} from 'node:path';
const root=resolve(import.meta.dirname,'..'),out=resolve(root,'dist');
await rm(out,{recursive:true,force:true});await mkdir(out,{recursive:true});
for(const name of ['index.html','app.js','alunos.js','cloud.js','importar.js','look.css','dojo.svg','ziplib.js','ziplib.LICENSE','model'])await cp(resolve(root,name),resolve(out,name),{recursive:true});
console.log('Arquivos públicos preparados. Nenhuma configuração, SQL ou backup publicado.');
