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
 view('import',button('Voltar aos dados',"admin('data')")+'<section><h1>Importar alunos</h1><p>Escolha o relatório Excel com a aba Resumo. Apenas o ID e o nome serão lidos para cadastro. O arquivo permanece neste aparelho.</p><label>Relatório Excel (.xlsx)<input type="file" id="xlsx" accept=".xlsx" onchange="readRoster(this)"></label><div id="preview"></div></section>');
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

// Historical attendance importer. Original spreadsheet is read on the device.
let attendanceImportRows=[];
function readDetailWorkbook(data){
 let total=0;
 const files=fflate.unzipSync(new Uint8Array(data),{filter(f){
  if(!/^xl\/(workbook\.xml|_rels\/workbook\.xml\.rels|sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(f.name))return false;
  total+=f.originalSize;if(total>12000000)throw Error('Relatório muito grande.');return true
 }});
 const nodes=(node,tag)=>Array.from(node.getElementsByTagNameNS('*',tag));
 function xml(path){
  if(!files[path])throw Error('Estrutura do Excel incompatível.');
  const src=fflate.strFromU8(files[path]);if(/<!DOCTYPE|<!ENTITY/i.test(src))throw Error('XML inválido.');
  const doc=new DOMParser().parseFromString(src,'application/xml');if(doc.getElementsByTagName('parsererror').length)throw Error('Planilha ilegível.');return doc
 }
 const sheet=nodes(xml('xl/workbook.xml'),'sheet').find(s=>normalized(s.getAttribute('name'))==='DETALHE');
 if(!sheet)throw Error('A aba Detalhe não foi encontrada.');
 const rel=nodes(xml('xl/_rels/workbook.xml.rels'),'Relationship').find(r=>r.getAttribute('Id')===sheet.getAttribute('r:id'));
 if(!rel)throw Error('Aba Detalhe indisponível.');
 const path=rel.getAttribute('Target').replace(/^\/?xl\//,'');
 if(!/^worksheets\/sheet\d+\.xml$/.test(path))throw Error('Planilha incompatível.');
 const textOf=e=>nodes(e,'t').map(t=>t.textContent).join('');
 const refs=files['xl/sharedStrings.xml']?nodes(xml('xl/sharedStrings.xml'),'si').map(textOf):[];
 return nodes(xml('xl/'+path),'row').map(row=>{
  const result=Array(31).fill('');
  for(const c of nodes(row,'c')){
   const m=/^([A-Z]{1,2})\d+$/.exec(c.getAttribute('r')||'');if(!m)continue;
   let col=0;for(const ch of m[1])col=col*26+ch.charCodeAt(0)-64;if(col>31)continue;
   const type=c.getAttribute('t'),v=nodes(c,'v')[0],raw=v?v.textContent:'';
   result[col-1]=String(type==='s'?refs[raw]||'':type==='inlineStr'?textOf(c):raw).trim()
  }
  return result;
 })
}
function importId(value){const s=String(value||'').trim();return /^\d{1,12}$/.test(s)?s.padStart(5,'0'):''}
function detailRecords(rows){
 const dateRow=rows.find(r=>normalized(String(r[0]||''))==='DATA:');
 const range=dateRow&&/^\s*(\d{4})[.\/-](\d{2})[.\/-](\d{2})\s*~\s*(\d{4})[.\/-](\d{2})[.\/-](\d{2})\s*$/.exec(String(dateRow[1]||''));
 if(!range||range[1]!==range[4]||range[2]!==range[5])throw Error('O relatório deve indicar um único mês na aba Detalhe.');
 const year=Number(range[1]),mon=Number(range[2]),first=Number(range[3]),last=Number(range[6]),prefix=range[1]+'-'+range[2];
 if(year<1900||mon<1||mon>12||first<1||last<first||last>new Date(year,mon,0).getDate())throw Error('Período inválido.');
 const headerIndex=rows.findIndex(r=>r.slice(0,Math.min(last,3)).every((v,j)=>Number(v)===j+1)&&r.length>=last&&Number(r[last-1])===last);
 if(headerIndex<0)throw Error('Colunas dos dias não foram encontradas.');
 const found=[],seen=new Set();
 for(let i=headerIndex+1;i<rows.length;i++){
  const r=rows[i];if(normalized(String(r[0]||''))!=='ID:')continue;
  const id=importId(r[2]),name=String(r[10]||'').trim(),values=rows[i+1];
  if(!id||!name||name.length>100||!values||normalized(String(values[0]||''))==='ID:'||seen.has(id))throw Error('Confira o bloco de aluno na linha '+(i+1)+'.');
  seen.add(id);i++;
  let logs=[];
  for(let j=0;j<31;j++){
   const raw=String(values[j]||'').trim();if(!raw)continue;
   const day=j+1;if(day<first||day>last)throw Error('Marcação fora do período no ID '+id+'.');
   const parts=raw.split(/\s+/).filter(Boolean);
   if(parts.some(t=>!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)))throw Error('Horário não reconhecido no ID '+id+', dia '+day+'.');
   const marks=Array.from(new Set(parts)).sort();
   logs.push({day:prefix+'-'+String(day).padStart(2,'0'),time:marks[0],method:'Importado',importedTimes:marks})
  }
  found.push({id,name,logs,warning:/[^A-Za-zÀ-ÿ .’'-]/.test(name)?'Confira o nome':/^(PROF|PROFESSOR|PROFESSORA|ADMIN)\b/i.test(name)?'Confira a função':''});
 }
 if(!found.length||found.length>1000)throw Error('Nenhum registro válido ou limite de 1.000 cadastros excedido.');
 const mins=t=>Number(t.slice(0,2))*60+Number(t.slice(3));
 for(let i=0;i<found.length;i++)for(let j=i+1;j<found.length;j++){
  const a=found[i],b=found[j];
  if(a.logs.length<5||a.logs.length!==b.logs.length)continue;
  if(a.logs.every((l,k)=>l.day===b.logs[k].day&&Math.abs(mins(l.time)-mins(b.logs[k].time))<=2)){
   a.warning=(a.warning?a.warning+'; ':'')+'Marcações semelhantes ao ID '+b.id;
   b.warning=(b.warning?b.warning+'; ':'')+'Marcações semelhantes ao ID '+a.id;
  }
 }
 return {period:prefix,records:found}
}
function attendanceMatch(record,people){
 const matches=people.filter(p=>importId(p.sourceId)===record.id||importId(p.registrationNo)===record.id);
 const names=people.filter(p=>normalized(String(p.name||''))===normalized(record.name));
 if(matches.length>1||names.length>1)return {blocked:'Mais de um cadastro compatível'};
 if(matches.length){
  if(normalized(String(matches[0].name||''))!==normalized(record.name)||names.length&&names[0].id!==matches[0].id)return {blocked:'ID e nome divergentes'};
  return {person:matches[0]}
 }
 if(names.length){
  const p=names[0];if(importId(p.sourceId)&&importId(p.sourceId)!==record.id||importId(p.registrationNo)&&importId(p.registrationNo)!==record.id)return {blocked:'Nome existente com outro ID'};
  return {person:p}
 }
 return {person:null}
}
function planAttendance(records,people,logs){
 const planned=records.map(r=>Object.assign({},r,attendanceMatch(r,people)));
 const candidates=planned.filter(r=>!r.blocked).flatMap(r=>r.logs.map(l=>Object.assign({},l,{id:r.person?r.person.id:'preview:'+r.id})));
 const existing=new Set(rawAttendance(logs).map(markKey)),all=normalizeAttendance(logs.concat(candidates));
 return planned.map(r=>{
  const id=r.person?r.person.id:'preview:'+r.id;
  const own=all.filter(l=>l.id===id&&rawAttendance([l]).some(m=>!existing.has(markKey(m))));
  return Object.assign({},r,{newDays:r.blocked?0:own.filter(l=>rawAttendance([l]).every(m=>!existing.has(markKey(m)))).length})
 })
}
function openAttendanceImport(){
 adminPage='data';attendanceImportRows=[];
 view('attendanceImport',button('Voltar aos dados',"admin('data')")+'<section><h1>Importar histórico de presenças</h1><p>Selecione o relatório Excel com a aba Detalhe. Os alunos serão vinculados ao cadastro pelo ID e nome, e cada treino contará uma presença, incluindo manhã, noite e extras. As marcações anteriores não serão substituídas.</p><label>Relatório Excel (.xlsx)<input type="file" id="historyXlsx" accept=".xlsx" onchange="readAttendanceFile(this)"></label><div id="historyPreview"></div></section>');
 resetImportTimer()
}
function readAttendanceFile(input){
 attendanceImportRows=[];$('historyPreview').innerHTML='';msg('');
 const f=input.files[0];if(!f)return;
 if(f.size>5000000||!/.+\.xlsx$/i.test(f.name))return msg('Selecione um arquivo .xlsx de até 5 MB.');
 const reader=new FileReader();
 reader.onerror=()=>msg('Não foi possível abrir este arquivo.');
 reader.onload=()=>{
  if(mode!=='attendanceImport'||input!==$('historyXlsx')||input.files[0]!==f)return;
  try{const parsed=detailRecords(readDetailWorkbook(reader.result));previewAttendance(parsed)}catch(e){msg('Falha ao ler as presenças. '+e.message)}
 };
 reader.readAsArrayBuffer(f)
}
function previewAttendance(parsed){
 attendanceImportRows=planAttendance(parsed.records,db.people,db.logs).sort((a,b)=>Number(Boolean(b.warning||b.blocked))-Number(Boolean(a.warning||a.blocked)));
 const rows=attendanceImportRows.map((r,i)=>'<tr><td><input type="checkbox" aria-label="Selecionar ID '+esc(r.id)+'" id="historyPick'+i+'" '+(r.blocked?'disabled':r.warning?'':'checked')+' onchange="countAttendanceSelection()"></td><td>'+esc(r.id)+'</td><td>'+esc(r.name)+'</td><td>'+r.logs.length+'</td><td>'+r.newDays+'</td><td><span class="panel-tag '+(r.blocked?'warn':'good')+'">'+(r.blocked?'Bloqueado':r.person?'Vincular':'Novo aluno')+'</span>'+(r.warning||r.blocked?'<small class="panel-sub">'+esc(r.blocked||r.warning)+'</small>':'')+'</td></tr>').join('');
 $('historyPreview').innerHTML='<h2>Conferir importação · '+esc(parsed.period.split('-').reverse().join('/'))+'</h2><p>Registros com avisos ficam desmarcados para revisão. Os horários serão separados por treino. Marcações próximas fora da grade serão agrupadas em janelas de 90 minutos; os horários originais serão preservados.</p><div class="commit">'+button('Importar selecionados','commitAttendanceImport()','go')+'<strong id="historyCount"></strong></div>'+tableWrap(['','ID','Aluno','Dias na planilha','Novos treinos estimados','Ação'],rows);
 countAttendanceSelection()
}
function countAttendanceSelection(){
 resetImportTimer();
 const selected=attendanceImportRows.filter((r,i)=>!r.blocked&&$('historyPick'+i).checked);
 $('historyCount').textContent=selected.length+' cadastros · '+selected.reduce((n,r)=>n+r.newDays,0)+' novas presenças estimadas';
}
function prepareAttendanceImport(records,base,newId){
 const people=base.people.slice(),marks=rawAttendance(base.logs),keys=new Set(marks.map(markKey));let created=0,rawAdded=0,skipped=0;
 for(const r of records){
  const match=attendanceMatch(r,people);if(match.blocked)throw Error('Revise o ID '+r.id+': '+match.blocked);
  let p=match.person;
  if(!p){p={id:newId(),name:r.name,sourceId:r.id};people.push(p);created++}
  for(const l of rawAttendance(r.logs.map(l=>Object.assign({},l,{id:p.id})))){const k=markKey(l);if(keys.has(k)){skipped++;continue}
   keys.add(k);marks.push(l);rawAdded++}
 }
 const logs=normalizeAttendance(marks),added=countNewSessions(base.logs,logs);
 return {next:{people,logs},created,added,skipped,rawAdded}
}
function commitAttendanceImport(){run(async()=>{
 if(mode!=='attendanceImport')return;
 const selected=attendanceImportRows.filter((r,i)=>!r.blocked&&$('historyPick'+i).checked);
 if(!selected.length)return msg('Selecione ao menos um registro.');
 const result=prepareAttendanceImport(selected,db,()=>rand(16).join('-'));
 if(!result.created&&!result.rawAdded)return msg('Os registros selecionados já estão na base.');
 if(!confirm('Adicionar '+result.created+' aluno(s) e '+result.added+' presença(s)? '+result.skipped+' marcações idênticas serão ignoradas; horários existentes serão preservados.'))return;
 await save(result.next);month=selected.find(r=>r.logs.length)?.logs[0].day.slice(0,7)||month;admin('reports');msg(result.created+' aluno(s) e '+result.added+' presença(s) importados. '+result.skipped+' marcações idênticas ignoradas.');
})}
