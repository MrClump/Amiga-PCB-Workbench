// What the records of a repair project amount to (issue #284): its faults, repairs, components and notes as they are now, and
// their lines in the history. A record is an entry of the project's history that js/backup-format.js has checked. It is never
// written over: a change is a new entry whose details.updates names the first one. It has no page or storage access, so the
// rules are checked in Node (docs/testing/repair_records_test.js).
// Classic script: defines window.PCBRepairRecords.
(function(){
 'use strict';
 const TYPES=['fault','repair','component','note'];
 const samePart=(a,b)=>a.id===b.id&&(!a.pads.length&&!b.pads.length||a.pads.some(pad=>b.pads.includes(pad)));

 // {faults, repairs, components, notes}, the newest first. Each has {id, type, at, changedAt, refs, note, versions,
 // withdrawnAt, ...details}, as its last version says. A fault also has fixedAt and fixedBy, the ID of the repair or null.
 // components has the latest record of each component, and leaves out one that says nothing.
 function current(history){
  const all=read(history),live=type=>all.filter(one=>one.type===type&&!one.withdrawnAt).reverse();
  const components=[];
  for(const one of live('component').sort((a,b)=>a.changedAt<b.changedAt?1:a.changedAt>b.changedAt?-1:0))if(!components.some(({refs})=>samePart(refs.components[0],one.refs.components[0])))components.push(one);
  return {faults:live('fault'),repairs:live('repair'),components:components.filter(one=>one.condition!=='Not checked'||one.fitted!=='Original'||one.note),notes:live('note')};
 }
 // Every record, withdrawn ones too, in the order they were made.
 function read(history){
  const all=[],byId=new Map();
  for(const entry of history){
   if(!TYPES.includes(entry.type))continue;
   const first=byId.get(entry.details.updates),was=first?.type===entry.type?first:null,{updates,withdrawn,...own}=entry.details;
   if(!was){const one={id:entry.id,type:entry.type,at:entry.createdAt,versions:[]};byId.set(entry.id,one);all.push(one);put(one);}
   else if(!was.withdrawnAt)put(was);
   function put(one){Object.assign(one,own,{refs:entry.refs,note:entry.note,changedAt:entry.createdAt,withdrawnAt:withdrawn?entry.createdAt:null});one.versions.push(entry);}
  }
  // A repair fixes its fault, unless the user has said since then that the fault is open.
  for(const fault of all.filter(one=>one.type==='fault')){
   fault.fixes=all.filter(one=>one.type==='repair'&&!one.withdrawnAt&&one.fixes===fault.id);
   Object.assign(fault,stateOf(fault,fault.versions));
  }
  return all;
 }
 // When a repair first said that it fixes the fault that it does now.
 const fixedOn=repair=>repair.versions.find((entry,n)=>repair.versions.slice(n).every(next=>next.details.fixes===repair.fixes)).createdAt;
 // {open, fixedAt, fixedBy} of a fault after these versions of it, and the repairs up to a time.
 function stateOf({fixes},versions,until='\uffff'){
  const said=versions.slice(1).filter(entry=>entry.details.open===true).at(-1)?.createdAt||'',repair=fixes.filter(one=>fixedOn(one)>=said&&fixedOn(one)<until).at(-1);
  const clear=versions.filter(entry=>entry.details.open!==null),byHand=clear.find((entry,n)=>clear.slice(n).every(next=>!next.details.open));
  const fixedAt=repair?fixedOn(repair):byHand?byHand.createdAt:null;return {open:fixedAt===null,fixedAt,fixedBy:repair?.id??null};
 }

 // The lines of the history: {at, kind, name, extra, sub, text, id, record, withdrawnAt, refs}, in order of time. kind is 'fault',
 // 'repair', 'component' or 'note'. A note has its text in place of a name. A withdrawn record stays where it was. id is that of the
 // entry, and record that of the first entry of its record.
 function lines(history){
  const all=read(history),faults=new Map(all.filter(one=>one.type==='fault').map(one=>[one.id,one])),out=[];
  for(const one of all)one.versions.forEach((entry,n)=>{
   const {details,note,refs,createdAt:at}=entry,first=n===0;
   if(details.withdrawn)return;
   const line=(kind,more)=>out.push({at,kind,name:'',extra:'',sub:'',text:'',id:entry.id,record:one.id,withdrawnAt:one.withdrawnAt,refs,...more});
   if(one.type==='note')line('note',{text:note,extra:first?'':'Changed'});
   else if(one.type==='component')line('component',{name:details.label,extra:details.condition,sub:details.fitted==='Original'?'':details.fitted});
   else if(one.type==='repair'){const fault=faults.get(details.fixes),kind=(fault?.versions.filter(v=>v.createdAt<=at).at(-1)||fault?.versions[0])?.details.kind;line('repair',{name:details.kind,extra:[first?'':'Changed',kind?'Fixed '+kind.toLowerCase():''].filter(Boolean).join(', '),sub:details.where});}
   else{
    const was=first||stateOf(one,one.versions.slice(0,n),at).open;
    const fixed=was&&details.open===false;
    line(fixed?'repair':'fault',{name:details.kind,extra:fixed?'Fixed':!was&&details.open?'Open again':first?'':'Changed',sub:details.where});
   }
  });
  return out.sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0);
 }

 // Whether one of these faults is open on a component, by its name or by one of its pads. A fault on a net says nothing of
 // the parts on it.
 const faultOn=(faults,part)=>faults.some(({open,refs})=>open&&(refs.components.some(one=>samePart(one,part))||refs.pads.some(pad=>part.pads.includes(pad))));
 // What speaks against calling a component good (issue #375), or '' if nothing does. failed: how many of its pins have one.
 const against=({failed,fault})=>[failed?`${failed} pin${failed===1?'':'s'} failed`:'',fault?'open fault':''].filter(Boolean).join(', ');

 window.PCBRepairRecords=Object.freeze({TYPES,current,lines,faultOn,against});
})();
