// The .pcbproj backup file (issue #280): writing one, checking one, and working out what an import would do.
// It also has the checks for repair projects in the store (issue #282) and their tests (issue #283), because both need
// the same ones.
// It has no DOM or storage access, so the rules can be checked in Node (docs/testing/backup_format_test.js).
// The format is described in docs/architecture/STORAGE_ARCHITECTURE.md.
//
// A file can come from anyone. Nothing in it is ever copied or merged: each value that is used is checked and
// put into a new record with a fixed list of fields. An item with a value that does not fit is not usable.
// Stored records go through the same checks, because they are untrusted too (issue #130).
// Classic script: defines window.PCBBackupFormat.
(function(){
 'use strict';
 const FORMAT='amiga-pcb-workbench',FORMAT_VERSION=1,EXTENSION='.pcbproj';
 // traces is MAX_SELECTIONS in js/loupe.js, which is also the number of colours, and name is SAVED_NAME_MAX there.
 const LIMITS=Object.freeze({bytes:5*1024*1024,items:1000,traces:12,name:60,id:200,history:10000,tests:5000,pads:5000,note:2000,where:300});
 const SAVED_TRACES='savedTraces',REPAIR_PROJECT='repairProject';
 // Raise it when a project can hold something that an older version of the app would lose by not knowing it (issue #282).
 // A project with a higher one is listed, but this version does not open, change, export or import it.
 // 2: continuity tests, and the results of one that is not saved yet (issue #283).
 // 3: faults, repairs, components and notes (issue #284).
 const PROJECT_VERSION=3;
 // What a record can say. Records keep these words, so one can be added here but never changed or removed.
 const RECORDS=Object.freeze({
  faults:['Broken track','Corrosion','Damage','Damaged connector','Damaged via','Dry or cracked joint','Failed component','High resistance','Intermittent connection','Leaking capacitor','Lifted pad','Missing component','Missing signal','Open circuit','Overheating','Short circuit','Wrong component fitted','Wrong voltage','Other'],
  repairs:['Cleaned contacts','Cleaned corrosion','Fitted socket','Modification','Reflowed joint','Removed part','Removed short','Repaired connector','Repaired pad','Repaired track','Repaired via','Replaced battery','Replaced capacitor','Replaced connector','Replaced part','Replaced socket','Reseated part','Wire link','Other'],conditions:['Not checked','Good','Suspect','Bad'],fitted:['Original','Replaced','Removed']});
 // The same rule as the saved traces menu, which finds the set to replace by its name.
 const names=new Intl.Collator('en-GB',{sensitivity:'base',numeric:true});
 // Where a name is, or would go, in a list kept in the order of that rule. A file can give every item the same name, so
 // looking through the whole list for each number that is tried would freeze the page.
 function placeOf(list,name){
  let from=0,to=list.length;
  while(from<to){const middle=(from+to)>>1;if(names.compare(list[middle],name)<0)from=middle+1;else to=middle;}
  return from;
 }
 const hasName=(list,name)=>{const at=placeOf(list,name);return at<list.length&&names.compare(list[at],name)===0;};
 const addName=(list,name)=>{list.splice(placeOf(list,name),0,name);};

 const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 // Control characters, half characters, and invisible ones that hide text or change its direction.
 const HIDDEN=/[\p{Cc}\p{Cs}\u00AD\u061C\u115F\u1160\u180E\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\u{E0000}-\u{E007F}]/gu;
 const cut=(text,length)=>{let out='';for(const char of text){if(out.length+char.length>length)break;out+=char;}return out.trim();};
 const cleanLine=(value,length)=>typeof value==='string'?cut(value.replace(/[\t\r\n]+/g,' ').replace(HIDDEN,'').trim(),length):'';
 const cleanName=value=>cleanLine(value,LIMITS.name);
 // Where a fault or repair is, in the user's own words.
 const cleanWhere=value=>cleanLine(value,LIMITS.where);
 // A note can have several lines.
 const cleanNote=value=>typeof value==='string'?cut(value.replace(/\r\n?/g,'\n').split('\n').map(line=>line.replace(/\t/g,' ').replace(HIDDEN,'').trimEnd()).join('\n').trim(),LIMITS.note):'';
 // IDs of records, and of the shapes and traces of a board, which can hold almost any visible character.
 const isId=value=>typeof value==='string'&&value.length>0&&value.length<=LIMITS.id&&value.replace(HIDDEN,'')===value;
 const wholeNumber=(value,from,to)=>Number.isInteger(value)&&value>=from&&value<=to;
 const cleanDate=value=>{const at=typeof value==='string'&&value.length<=40?new Date(value):null;return at&&!Number.isNaN(at.getTime())?at.toISOString():null;};

 // The form that selectionsToSave() in js/loupe.js writes. Null if anything in it does not fit.
 function cleanTraces(traces){
  if(!isObject(traces)||!Array.isArray(traces.items)||!wholeNumber(traces.items.length,1,LIMITS.traces))return null;
  if(typeof traces.multiSelect!=='boolean'||!wholeNumber(traces.active,-1,traces.items.length-1))return null;
  const items=[];
  for(const item of traces.items){
   if(!isObject(item)||!isId(item.rawLine)||!wholeNumber(item.colour,0,LIMITS.traces-1)||typeof item.saved!=='boolean'||!wholeNumber(item.used,0,Number.MAX_SAFE_INTEGER))return null;
   const shapes=[item.dot,item.origin,item.home].map(shape=>shape??null);
   if(shapes.some(shape=>shape!==null&&!isId(shape)))return null;
   const [dot,origin,home]=shapes;
   items.push({rawLine:item.rawLine,dot,origin,home,colour:item.colour,saved:item.saved,used:item.used});
  }
  return {multiSelect:traces.multiSelect,active:traces.active,items};
 }
 // One line of a project's history. Its ID is its own within the project only, so that a copy of a project can keep it.
 // Each type has the details that belong to it. Null if anything does not fit.
 const isEntryId=value=>typeof value==='string'&&/^[A-Za-z0-9_-]{1,40}$/.test(value);
 const isFingerprint=value=>typeof value==='string'&&/^\d{1,4}-[0-9a-f]{16}$/.test(value);
 const ENTRY_DETAILS={created:()=>({}),renamed:details=>{const name=cleanName(details?.name);return name?{details:{name}}:null;},
  // The user has read that the app's data for the board has changed. The fingerprint is that of the data at that time.
  boardDataNoted:details=>isFingerprint(details?.boardFingerprint)?{details:{boardFingerprint:details.boardFingerprint}}:null,
  // The user's own records (issue #284). js/repair-records.js says what they amount to. open is null in a change that does
  // not say whether the fault is open.
  fault:recordOf(({kind,where,open})=>RECORDS.faults.includes(kind)&&(optional(open)||typeof open==='boolean')?{kind,where:cleanWhere(where),open:open??null}:null),
  repair:recordOf(({kind,where,fixes})=>RECORDS.repairs.includes(kind)&&(optional(fixes)||isEntryId(fixes))?{kind,where:cleanWhere(where),fixes:fixes??null}:null),
  component:recordOf(({label,condition,fitted},refs)=>RECORDS.conditions.includes(condition)&&RECORDS.fitted.includes(fitted)&&refs.components.length===1&&cleanName(label)?{label:cleanName(label),condition,fitted}:null),
  note:recordOf((details,refs,note)=>note?{}:null)};
 // A record: what was recognised on the board in refs, the user's note, and in details what belongs to its type. updates is
 // the ID of the first entry of the record that this one changes, and withdrawn says that the user took the record back.
 function recordOf(own){
  return (details,entry)=>{
   const refs=cleanRefs(entry.refs),note=cleanNote(entry.note),mine=refs&&isObject(details)&&own(details,refs,note);
   if(!mine||!(optional(details.updates)||isEntryId(details.updates)&&details.updates!==entry.id)||!(optional(details.withdrawn)||typeof details.withdrawn==='boolean'))return null;
   return {refs,details:{...mine,updates:details.updates??null,withdrawn:details.withdrawn===true},note};
  };
 }
 // pads: IDs of pads. nets: {id, pad}, where the ID is only a note and the pad says which net it is. components: {id, pads},
 // because two components of a board can have the same ID.
 function cleanRefs(refs){
  if(optional(refs))return {pads:[],nets:[],components:[]};
  if(!isObject(refs))return null;
  const pads=optional(refs.pads)?[]:padList(refs.pads,0),each=(all,clean)=>optional(all)?[]:Array.isArray(all)&&all.length<=LIMITS.items?all.map(clean):[null];
  const nets=each(refs.nets,one=>isObject(one)&&isId(one.id)&&isId(one.pad)?{id:one.id,pad:one.pad}:null);
  const components=each(refs.components,one=>{const own=isObject(one)&&isId(one.id)?optional(one.pads)?[]:padList(one.pads,0):null;return own&&{id:one.id,pads:own};});
  return !pads||nets.includes(null)||components.includes(null)?null:{pads,nets,components};
 }
 function cleanEntry(entry){
  if(!isObject(entry)||!isEntryId(entry.id)||!Object.prototype.hasOwnProperty.call(ENTRY_DETAILS,entry.type))return null;
  const createdAt=cleanDate(entry.createdAt),more=ENTRY_DETAILS[entry.type](entry.details,entry);
  return createdAt&&more?{id:entry.id,type:entry.type,createdAt,...more}:null;
 }
 const inOrder=history=>history.sort((a,b)=>a.createdAt<b.createdAt?-1:a.createdAt>b.createdAt?1:a.id<b.id?-1:1);
 function cleanHistory(history){
  if(!Array.isArray(history)||history.length>LIMITS.history)return null;
  const entries=history.map(cleanEntry);
  return entries.includes(null)||new Set(entries.map(entry=>entry.id)).size<entries.length?null:inOrder(entries);
 }
 // One continuity test (issue #283). Whether its pads are on one net of the board is not checked here but in
 // js/continuity.js, each time it is used, because the board's data can change. padIds has every pad that was tested, the
 // first being the one that the others were tested back to. traceId is only a note of what the net was. ic is the ID of the
 // part whose pins were being tested one after another, or null (issue #284). Those results can be cleared as one.
 const padList=(ids,least)=>Array.isArray(ids)&&ids.length>=least&&ids.length<=LIMITS.pads&&ids.every(isId)&&new Set(ids).size===ids.length?[...ids]:null;
 const optional=value=>value===undefined||value===null;
 function cleanTest(test){
  if(!isObject(test)||!isEntryId(test.id)||!isFingerprint(test.netFingerprint)||!['pass','fail'].includes(test.result)||!['connection','net'].includes(test.scope))return null;
  const {id,scope,result,netFingerprint}=test,padIds=padList(test.padIds,2),testedAt=cleanDate(test.testedAt),withdrawnAt=cleanDate(test.withdrawnAt);
  // A fail is always one pad against another.
  if(!padIds||!testedAt||(result==='fail'&&(scope!=='connection'||padIds.length!==2)))return null;
  if(!(optional(test.withdrawnAt)||withdrawnAt)||!(optional(test.traceId)||isId(test.traceId))||!(optional(test.ic)||isId(test.ic)))return null;
  return {id,traceId:test.traceId??null,name:cleanName(test.name)||null,scope,padIds,result,note:cleanNote(test.note),testedAt,netFingerprint,withdrawnAt,ic:test.ic??null};
 }
 const byTime=(a,b)=>a.testedAt<b.testedAt?-1:a.testedAt>b.testedAt?1:a.id<b.id?-1:1;
 function cleanTests(tests){
  if(optional(tests))return [];
  if(!Array.isArray(tests)||tests.length>LIMITS.tests)return null;
  const clean=tests.map(cleanTest);
  return clean.includes(null)||new Set(clean.map(test=>test.id)).size<clean.length?null:clean.sort(byTime);
 }
 // Results of tests that the user has not saved yet, one entry for each net. start is the pad that the others are tested
 // back to, or on ground and the main supplies, where each pad says what it was tested from, any pad of the net. results
 // has {pad, from, result} in the order they were given, which is what Undo follows, and skipped the pads put off.
 function cleanUnsaved(unsaved){
  if(optional(unsaved))return [];
  if(!Array.isArray(unsaved)||unsaved.length>LIMITS.tests)return null;
  const clean=unsaved.map(one=>{
   if(!isObject(one)||!isId(one.start))return null;
   const {start}=one,skipped=optional(one.skipped)?[]:padList(one.skipped,0),given=optional(one.results)?[]:one.results;
   if(!skipped||!Array.isArray(given)||given.length>LIMITS.pads)return null;
   const results=given.map(result=>isObject(result)&&isId(result.pad)&&isId(result.from)&&result.pad!==result.from&&['pass','fail'].includes(result.result)?{pad:result.pad,from:result.from,result:result.result}:null);
   if(results.includes(null))return null;
   const all=[...results.map(result=>result.pad),...skipped];
   return new Set(all).size<all.length?null:{start,results,skipped,note:cleanNote(one.note)};
  });
  return clean.includes(null)||new Set(clean.map(one=>one.start)).size<clean.length?null:clean.sort((a,b)=>a.start<b.start?-1:1);
 }
 // Where the probes are, one entry for each net, so that a test can be carried on after the app is closed. net is any pad
 // of it, and the others are pads or null: held, the one that a probe is kept on; next, the one to touch; part, one of
 // the part that is being tested; input, where the user says that the supply comes in; doubt, one to be tested again
 // before it is relied on. fixed: the user chose the held pad, so it stays when the test goes on to another part.
 const PROBE_PADS=['held','next','part','input','doubt'];
 function cleanProbes(probes){
  if(optional(probes))return [];
  if(!Array.isArray(probes)||probes.length>LIMITS.tests)return null;
  const clean=probes.map(one=>!isObject(one)||!isId(one.net)||!PROBE_PADS.every(key=>optional(one[key])||isId(one[key]))?null:
   {net:one.net,...Object.fromEntries(PROBE_PADS.map(key=>[key,one[key]??null])),fixed:one.fixed===true});
  return clean.includes(null)||new Set(clean.map(one=>one.net)).size<clean.length?null:clean.sort((a,b)=>a.net<b.net?-1:1);
 }
 // The fields of its own that each kind of item has, or {reason}.
 const KINDS={
  [SAVED_TRACES](value){const traces=cleanTraces(value.traces);return traces?{traces}:{reason:'damaged'};},
  [REPAIR_PROJECT](value){
   if(!wholeNumber(value.schemaVersion,1,Number.MAX_SAFE_INTEGER))return {reason:'damaged'};
   if(value.schemaVersion>PROJECT_VERSION)return {reason:'newer'};
   const ids=value.savedTraceIds,history=cleanHistory(value.history),tests=cleanTests(value.tests),unsavedTests=cleanUnsaved(value.unsavedTests),probes=cleanProbes(value.probes),boardFingerprint=value.boardFingerprint??null;
   if(!Array.isArray(ids)||ids.length>LIMITS.items||!ids.every(isId)||!history||!tests||!unsavedTests||!probes)return {reason:'damaged'};
   if(boardFingerprint!==null&&!isFingerprint(boardFingerprint))return {reason:'damaged'};
   // It has been read into the form that this version writes.
   return {schemaVersion:PROJECT_VERSION,boardFingerprint,savedTraceIds:[...new Set(ids)].sort(),unsavedTests,probes,history,tests};
  }
 };
 // {item}, a new record with nothing in it that was not checked, or {reason} why there is none. For any board.
 function cleanItem(value){
  if(!isObject(value))return {reason:'damaged'};
  if(!Object.prototype.hasOwnProperty.call(KINDS,value.kind))return {reason:typeof value.kind==='string'?'kind':'damaged'};
  const name=cleanName(value.name);
  if(!isId(value.id)||!isId(value.boardId)||!name)return {reason:'damaged'};
  const {reason,...own}=KINDS[value.kind](value);
  return reason?{reason}:{item:{kind:value.kind,id:value.id,boardId:value.boardId,name,createdAt:cleanDate(value.createdAt),updatedAt:cleanDate(value.updatedAt),...own}};
 }
 // The same, for a board that this version of the app has.
 function clean(value,boards){
  if(isObject(value)&&Object.prototype.hasOwnProperty.call(KINDS,value.kind)&&isId(value.id)&&isId(value.boardId)&&!boards.some(board=>board.id===value.boardId))return {reason:'board'};
  return cleanItem(value);
 }
 // The dates of the item do not count: the same set saved twice is still the same set.
 const contents=item=>JSON.stringify([item.boardId,item.name,item.traces,item.boardFingerprint,item.savedTraceIds,item.history,item.tests,item.unsavedTests,item.probes]);

 // A project's history and its tests have stores of their own, where the ID of each record starts with that of its
 // project. This puts each project's into it, as in a file, and leaves out records that cannot be read. Sets of traces
 // that the project names but that have been deleted, or are not of its board, are left out too.
 const storedId=(projectId,id)=>projectId+':'+id;
 function withParts(records,events,tests=[]){
  const sets=new Map(),byProject=(parts,clean)=>{
   const found=new Map();
   for(const part of parts){
    if(typeof part.projectId!=='string'||typeof part.id!=='string'||!part.id.startsWith(part.projectId+':'))continue;
    const own=clean({...part,id:part.id.slice(part.projectId.length+1)});
    if(own){if(!found.has(part.projectId))found.set(part.projectId,[]);found.get(part.projectId).push(own);}
   }
   return found;
  };
  const entries=byProject(events,cleanEntry),tested=byProject(tests,cleanTest);
  for(const record of records)if(record.kind===SAVED_TRACES)sets.set(record.id,record.boardId);
  return records.map(record=>record.kind!==REPAIR_PROJECT?record:{...record,history:entries.get(record.id)||[],tests:tested.get(record.id)||[],
   savedTraceIds:Array.isArray(record.savedTraceIds)?record.savedTraceIds.filter(id=>sets.has(id)&&sets.get(id)===record.boardId):record.savedTraceIds});
 }
 // Records for those stores, from a project's own.
 const storedParts=(project,parts)=>parts.map(({id,...entry})=>({...entry,id:storedId(project.id,id),projectId:project.id,boardId:project.boardId}));

 const storedIds=(project,ids)=>ids.map(id=>storedId(project.id,id));

 // Every project in the store, newest change first on each board. problem is why it cannot be opened: 'board', 'newer'
 // or 'damaged'. A project that has one still has what can be read of it, so that it can be listed and deleted.
 // records is what withParts() gives.
 function listProjects(records,boards){
  const list=[];
  for(const record of records){
   if(record.kind!==REPAIR_PROJECT||typeof record.id!=='string'||!record.id)continue;
   const {item,reason}=cleanItem(record),boardId=typeof record.boardId==='string'?record.boardId:'',known=boards.some(board=>board.id===boardId);
   const revision=wholeNumber(record.revision,1,Number.MAX_SAFE_INTEGER)?record.revision:null;
   list.push({id:record.id,boardId,name:cleanName(record.name)||'Project without a name',updatedAt:cleanDate(record.updatedAt),revision,item:item||null,problem:reason||(revision===null?'damaged':known?null:'board')});
  }
  const at=({boardId})=>{const n=boards.findIndex(board=>board.id===boardId);return n<0?boards.length:n;};
  return list.sort((a,b)=>at(a)-at(b)||(a.boardId<b.boardId?-1:a.boardId>b.boardId?1:0)||(b.updatedAt||'').localeCompare(a.updatedAt||'')||names.compare(a.name,b.name));
 }

 // What is in the store: the items this version can use, in order of board and name, and how many it cannot. A project
 // for a board that this version does not have can still be exported, and so can the sets of traces added to it.
 function listStored(records,boards){
  const items=[];let unreadable=0;
  const far=new Set();
  for(const record of records)if(record.kind===REPAIR_PROJECT){const {item}=cleanItem(record);if(item&&clean(record,boards).reason==='board')for(const id of [item.id,...item.savedTraceIds])far.add(id);}
  for(const record of records){const {item}=far.has(record.id)?cleanItem(record):clean(record,boards);if(item)items.push(item);else unreadable++;}
  const at=item=>{const n=boards.findIndex(board=>board.id===item.boardId);return n<0?boards.length:n;};
  items.sort((a,b)=>at(a)-at(b)||names.compare(a.name,b.name));
  return {items,unreadable};
 }

 // JSON laid out for someone who opens the file in a text editor: indented, with anything that holds only plain
 // values, such as a trace, on one line.
 function layOut(value,indent=''){
  if(value===null||typeof value!=='object')return JSON.stringify(value);
  const list=Array.isArray(value),[open,close]=list?'[]':'{}',parts=Object.entries(value).map(([key,part])=>(list?'':JSON.stringify(key)+': ')+layOut(part,indent+'  '));
  if(!parts.length)return open+close;
  if(!Object.values(value).some(part=>part!==null&&typeof part==='object'))return `${open} ${parts.join(', ')} ${close}`;
  return `${open}\n${parts.map(part=>indent+'  '+part).join(',\n')}\n${indent}${close}`;
 }

 // The text of a file, or null if it would be over the limits, so that every file the app writes can be read back.
 function write(items,{appVersion,exportedAt}){
  if(!items.length||items.length>LIMITS.items)return null;
  const text=layOut({format:FORMAT,formatVersion:FORMAT_VERSION,exportedAt,appVersion,items})+'\n';
  return new TextEncoder().encode(text).length<=LIMITS.bytes?text:null;
 }
 // {problem:'refused'|'newer'}, or {exportedAt,items} with the items still unchecked.
 function read(text){
  let file;
  try{file=JSON.parse(text);}catch{return {problem:'refused'};}
  if(!isObject(file)||file.format!==FORMAT||!wholeNumber(file.formatVersion,1,Number.MAX_SAFE_INTEGER))return {problem:'refused'};
  if(file.formatVersion>FORMAT_VERSION)return {problem:'newer'};
  if(!Array.isArray(file.items)||!wholeNumber(file.items.length,1,LIMITS.items))return {problem:'refused'};
  return {exportedAt:cleanDate(file.exportedAt),items:file.items};
 }

 // Each item of a file against the store. A row is {state, name, item, mine, reason, choice, ticked}; its state is
 // 'new', 'same' (already here), 'clash' (here, but different) or 'bad' (not usable, with a reason). Only a new or
 // different item can be ticked, and an unticked one is left out. choice is 'both' or 'replace'. records is what
 // withParts() gives.
 function review(fileItems,records,boards){
  const seen=new Set(),here=new Map(records.map(record=>[record.id,record]));
  const rows=fileItems.map(value=>{
   const {item,reason}=clean(value,boards),name=item?.name||cleanName(value?.name)||'Item without a name';
   const bad=why=>({state:'bad',name,reason:why});
   if(!item)return bad(reason);
   if(seen.has(item.id))return bad('twice');
   seen.add(item.id);
   const there=here.get(item.id);
   if(!there)return {state:'new',name,item,ticked:true};
   // Something of another kind or board, or that cannot be read, is never replaced.
   const mine=clean(there,boards).item;
   if(!mine||mine.kind!==item.kind||mine.boardId!==item.boardId)return bad('taken');
   return {state:'clash',name,item,mine,choice:'both',ticked:true};
  });
  // A project keeps only the sets of traces that are in the file or already here, on its own board.
  const inFile=new Map(rows.filter(row=>row.item?.kind===SAVED_TRACES).map(row=>[row.item.id,row.item.boardId]));
  const isSet=(id,board)=>inFile.get(id)===board||(here.get(id)?.kind===SAVED_TRACES&&here.get(id).boardId===board);
  for(const row of rows){
   if(row.item?.kind===REPAIR_PROJECT)row.item.savedTraceIds=row.item.savedTraceIds.filter(id=>isSet(id,row.item.boardId));
   if(row.state==='clash'&&contents(row.mine)===contents(row.item)){row.state='same';delete row.choice;delete row.ticked;}
  }
  return rows;
 }
 const canTick=row=>row.state==='new'||row.state==='clash';
 const isWritten=row=>canTick(row)&&row.ticked;

 // "Name (2)", or the first number that is free, short enough to be a name. tried has the number that was reached for
 // each name. Names are only ever added to the lists, so the numbers before it are still taken.
 function numbered(name,isTaken,tried){
  const base=name.replace(/ \(\d{1,4}\)$/,'')||name;
  for(let n=tried.get(base)||2;;n++){
   const end=` (${n})`,next=cut(base,LIMITS.name-end.length)+end;
   if(!isTaken(next)){tried.set(base,n);return next;}
  }
 }
 // The name each item would get. Each kind has its own list of names on each board. Sets of traces must keep different
 // names there. Two projects can share one, so a name the user typed is always accepted for a project. row.typed is a
 // name the user typed, if any.
 // Returns a map from each row that would be written to {name, renamed, problem}; problem is 'empty' or 'taken'.
 function finalNames(rows,records,boards){
  const written=rows.filter(isWritten),replaced=new Set(written.filter(row=>row.choice==='replace').map(row=>row.item.id));
  const used=new Map(),inFile=new Map(),tried=new Map(),result=new Map();
  const on=(map,{kind,boardId},empty=()=>[])=>{const list=JSON.stringify([kind,boardId]);if(!map.has(list))map.set(list,empty());return map.get(list);};
  const has=(map,item,name)=>hasName(on(map,item),name),add=(map,item,name)=>addName(on(map,item),name);
  // A record this version cannot use still has its name, if it can be read.
  for(const record of records)if(!replaced.has(record.id)&&cleanName(record.name))add(used,record,cleanName(record.name));
  for(const row of written)add(inFile,row.item,row.item.name);
  // Typed names first, so that a proposed name never takes one of them.
  const typed=written.filter(row=>typeof row.typed==='string'),others=written.filter(row=>typeof row.typed!=='string');
  for(const row of typed){
   const name=cleanName(row.typed);
   result.set(row,{name,renamed:true,problem:!name?'empty':row.item.kind===SAVED_TRACES&&has(used,row.item,name)?'taken':null});
   if(name)add(used,row.item,name);
  }
  for(const row of others){
   const free=!has(used,row.item,row.item.name);
   const name=free?row.item.name:numbered(row.item.name,next=>has(used,row.item,next)||has(inFile,row.item,next),on(tried,row.item,()=>new Map()));
   result.set(row,{name,renamed:!free,problem:null});
   add(used,row.item,name);
  }
  return result;
 }
 // What to store: {records, parts}, for putAllIfUnchanged() in js/storage.js. newId(item) gives an ID for a copy that
 // is kept beside the one already here. records is what withParts() gave.
 function toStore(rows,names,records,{now,newId}){
  const written=rows.filter(isWritten),ids=new Map(),parts={projectEvents:[],verifiedTraces:[]};
  for(const row of written)ids.set(row.item,row.state==='clash'&&row.choice==='both'?newId(row.item):row.item.id);
  // A project follows its sets of traces to their new IDs, and drops one that was left out and is not here either.
  const sets=new Set(records.filter(record=>record.kind===SAVED_TRACES).map(record=>record.id)),moved=new Map();
  for(const [item,id] of ids)if(item.kind===SAVED_TRACES){moved.set(item.id,id);sets.add(id);}
  const out=written.map(row=>{
   const {history,tests,...item}=row.item,record={...item,id:ids.get(row.item),name:names.get(row).name,createdAt:item.createdAt||now,updatedAt:item.updatedAt||now};
   if(item.kind!==REPAIR_PROJECT)return record;
   record.savedTraceIds=item.savedTraceIds.map(id=>moved.get(id)||id).filter(id=>sets.has(id));
   // Higher than the one it replaces, so that another tab with that project open sees that it has changed.
   record.revision=row.choice==='replace'?(records.find(({id})=>id===record.id)?.revision||0)+1:1;
   parts.projectEvents.push(...storedParts(record,history));
   parts.verifiedTraces.push(...storedParts(record,tests));
   return record;
  });
  return {records:out,parts};
 }

 window.PCBBackupFormat=Object.freeze({FORMAT,FORMAT_VERSION,EXTENSION,LIMITS,SAVED_TRACES,REPAIR_PROJECT,PROJECT_VERSION,RECORDS,cleanName,cleanNote,cleanWhere,compareNames:names.compare,withParts,storedParts,storedIds,listStored,listProjects,write,read,review,canTick,isWritten,finalNames,toStore});
})();
