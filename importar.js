'use strict';
let pending=[];
function normalized(s){return s.trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/\s+/g,' ')}
function summaryRecords(data){
 let total=0;
 const files=fflate.unzipSync(new Uint8Array(data),{filter(f){
  if(!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name))return false;
  total+=f.originalSize;
  if(total>12000000)throw Error('Relatório muito grande.');
  return true
 }});
 function xml(path){
  if(!files[path])throw Error('Estrutura do Excel incompatível.');
  const source=fflate.strFromU8(files[path]);
  if(/<!DOCTYPE|<!ENTITY/i.test(source))throw Error('XML inválido.');
  const doc=new DOMParser().parseFromString(source,'application/xml');
  if(doc.getElementsByTagName('parsererror').length)throw Error('Planilha ilegível.');
  return doc
 }
 const nodes=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag));
 const sheet=nodes(xml('xl/workbook.xml'),'sheet').find(s=>normalized(s.getAttribute('name'))==='RESUMO');
 if(!sheet)throw Error('A aba Resumo não foi encontrada.');
 const rel=nodes(xml('xl/_rels/workbook.xml.rels'),'Relationship').find(r=>r.getAttribute('Id')===sheet.getAttribute('r:id'));
 if(!rel)throw Error('Aba Resumo indisponível.');
 const path=rel.getAttribute('Target').replace(/^\/?xl\//,'');
 const textOf=e=>nodes(e,'t').map(t=>t.textContent).join('');
 const refs=files['xl/sharedStrings.xml']?nodes(xml('xl/sharedStrings.xml'),'si').map(textOf):[];
 const records=[];let header=false;
 for(const row of nodes(xml('xl/'+path),'row')){
  const pair={};
  for(const cell of nodes(row,'c')){
   const ref=cell.getAttribute('r')||'';
   if(!/^[AB]\d+$/.test(ref))continue;
   const type=cell.getAttribute('t'),v=nodes(cell,'v')[0],raw=v?v.textContent:'';
   pair[ref[0]]=String(type==='s'?refs[raw]||'':type==='inlineStr'?textOf(cell):raw).trim()
  }
  if(!header){header=(pair.A||'').toUpperCase()==='ID'&&(pair.B||'').toUpperCase()==='NOME';continue}
  if(!pair.A&&!pair.B)continue;
  if(!/^\d{1,12}$/.test(pair.A)||!pair.B)throw Error('Confira ID e nome na linha '+row.getAttribute('r')+'.');
  let id=pair.A;while(id.length<5)id='0'+id;
  const name=pair.B;
  let reason=/[^A-Za-zÀ-ÿ .’'-]/.test(name)?(/\d/.test(name)?'Número no nome':'Caracteres incomuns'):/^(PROF|PROFESSOR|PROFESSORA|ADMIN)\b/i.test(name)?'Conferir função':'';
  records.push({id,name,reason})
 }
 if(!records.length||records.length>1000)throw Error('Confira as colunas A (ID) e B (Nome) da aba Resumo. Limite de 1.000 alunos.');
 return records
}
function openImport(){
 adminPage="data";
 view('import',button('Voltar aos dados','admin()')+'<section><h1>Importar alunos</h1><p>Escolha o relatório Excel com a aba Resumo. Apenas o ID e o nome serão lidos para cadastro. O arquivo permanece neste aparelho.</p><label>Relatório Excel (.xlsx)<input type="file" id="xlsx" accept=".xlsx" onchange="readRoster(this)"></label><div id="preview"></div></section>');
 resetImportTimer()
}
function resetImportTimer(){clearTimeout(timer);timer=setTimeout(terminal,300000)}
function readRoster(input){
 pending=[];$('preview').innerHTML='';msg('');
 const f=input.files[0];if(!f)return;
 if(f.size>5000000||!/.+\.xlsx$/i.test(f.name))return msg('Selecione um arquivo .xlsx de até 5 MB.');
 const reader=new FileReader();
 reader.onerror=()=>msg('Não foi possível abrir este arquivo.');
 reader.onload=()=>{
  if(mode!=='import'||input!==$('xlsx')||input.files[0]!==f)return;
  try{previewRoster(summaryRecords(reader.result))}catch(e){msg('Falha ao ler a aba Resumo. '+e.message)}
 };
 reader.readAsArrayBuffer(f)
}
function previewRoster(rows){
 pending=rows.map(r=>{
 const blocked=db.people.some(p=>(p.sourceId===r.id||p.registrationNo===r.id))?'ID já cadastrado':db.people.some(p=>normalized(p.name)===normalized(r.name))?'Nome já cadastrado':'';
 return Object.assign({},r,{blocked})
 }).sort((a,b)=>Number(Boolean(b.reason))-Number(Boolean(a.reason)));
 $('preview').innerHTML='<p>'+rows.length+' registros encontrados. Confira os nomes destacados antes de marcar. O CPF e a facial serão preenchidos pelo perfil.</p><div class="commit">'+button('Importar selecionados','commitRoster()','go')+'<strong id="count"></strong></div>'+pending.map((r,i)=>'<div class="student"><input aria-label="Selecionar registro '+r.id+'" type="checkbox" id="pick'+i+'" onchange="countRoster()" '+(r.blocked?'disabled':r.reason?'':'checked')+'><div><span>ID '+r.id+'</span> <span class="pending">'+(r.blocked||r.reason)+'</span><input aria-label="Nome do registro '+r.id+'" maxlength="80" id="edit'+i+'" '+(r.blocked?'disabled':'')+'></div></div>').join('');
 pending.forEach((r,i)=>$('edit'+i).value=r.name);
 countRoster()
}
function countRoster(){resetImportTimer();$('count').textContent=pending.filter((r,i)=>!r.blocked&&$('pick'+i).checked).length+' selecionados'}
function commitRoster(){run(async()=>{
 if(mode!=='import')return;
 const people=db.people.slice();
 for(let i=0;i<pending.length;i++){
  const r=pending[i];if(r.blocked||!$('pick'+i).checked)continue;
  const name=$('edit'+i).value.trim();
  if(!name||name.length>80||/[\uFFFD\u3400-\u9fff]/.test(name))return msg('Revise o nome do ID '+r.id+' antes de importar.');
  if(people.some(p=>(p.sourceId===r.id||p.registrationNo===r.id)||normalized(p.name)===normalized(name)))return msg('ID ou nome repetido no registro '+r.id+'. Confira a seleção.');
  people.push({id:rand(16).join('-'),sourceId:r.id,name})
 }
 const n=people.length-db.people.length;
 if(!n)return msg('Selecione pelo menos um aluno.');
 await save({people,logs:db.logs});admin('students');msg(n+' cadastros importados. Abra o perfil de cada aluno para completar o CPF e a facial.')
})}
function filterRoster(q){db.people.forEach((p,i)=>$('row'+i).hidden=normalized(p.name+' '+(p.sourceId||'')+' '+(p.registrationNo||'')).indexOf(normalized(q))<0)}
