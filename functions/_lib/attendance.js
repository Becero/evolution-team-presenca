// Same grouping rules as cloud.js; keep the parity tests in sync.
function timeMinutes(t){return /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t||''))?Number(t.slice(0,2))*60+Number(t.slice(3)):null}
function regularSession(day,time){
 const weekday=new Date(day+'T12:00:00Z').getUTCDay(),m=timeMinutes(time);
 if(m===null||![1,3,5].includes(weekday))return null;
 if(m>=390&&m<=510)return 'manha';
 if(m>=1140&&m<=1260)return 'noite';
 return null
}
function attendanceLabel(l){
 return l.sessionId==='manha'?'Manhã':l.sessionId==='noite'?'Noite':String(l.sessionId||'').startsWith('extra-')?'Extra · '+l.sessionId.slice(6):'Sem horário'
}
function markKey(l){return JSON.stringify([l.id,l.day,l.time||'',l.method||''])}
function rawAttendance(logs){
 const out=[],keys=new Set();
 for(const l of logs||[]){
  let marks=Array.isArray(l.markDetails)&&l.markDetails.length?l.markDetails:Array.isArray(l.importedTimes)&&l.importedTimes.length?l.importedTimes.map(t=>({time:t,method:l.method||'Importado'})):[{time:l.time||'',method:l.method||''}];
  for(const m of marks){const row={id:l.id,day:l.day,time:m.time||'',method:m.method||l.method||''},k=markKey(row);if(!keys.has(k)){keys.add(k);out.push(row)}}
 }
 return out
}
function normalizeAttendance(logs){
 const raw=rawAttendance(logs).sort((a,b)=>String(a.day).localeCompare(String(b.day))||String(a.time).localeCompare(String(b.time)));
 const extraByDay=new Map(),group=new Map();
 for(const m of raw){
  let sessionId=regularSession(m.day,m.time);
  const minute=timeMinutes(m.time);
  if(!sessionId){
   if(minute===null)sessionId='sem-horario';
   else{
    let extra=extraByDay.get(m.day);
    if(!extra||minute-extra.minute>90){extra={minute,time:m.time};extraByDay.set(m.day,extra)}
    sessionId='extra-'+extra.time;
   }
  }
  const k=JSON.stringify([m.id,m.day,sessionId]);
  let l=group.get(k);
  if(!l){l={id:m.id,day:m.day,time:m.time,method:m.method,sessionId,markDetails:[]};group.set(k,l)}
  l.markDetails.push({time:m.time,method:m.method});
  // Keep confirmed live attendance as primary over a later import, while retaining all raw marks.
  if(l.method==='Importado'&&m.method&&m.method!=='Importado'){l.method=m.method;l.time=m.time}
 }
 return Array.from(group.values())
}
function sessionAt(day,time,logs){
 const last=regularSession(day,time);
 if(last)return last;
 const minute=timeMinutes(time);if(minute===null)return 'sem-horario';
 const extras=(logs||[]).filter(l=>l.day===day&&String(l.sessionId||'').startsWith('extra-')).map(l=>l.sessionId.slice(6)).filter(t=>timeMinutes(t)!==null&&minute>=timeMinutes(t)&&minute-timeMinutes(t)<=90).sort();
 return 'extra-'+(extras[0]||time)
}

export {normalizeAttendance,sessionAt,attendanceLabel,rawAttendance};
