// The .pcbproj backup file (issue #280): writing one, checking one, and working out what an import would do.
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
 const LIMITS=Object.freeze({bytes:5*1024*1024,items:1000,traces:12,name:60,id:200});
 const SAVED_TRACES='savedTraces';
 // The same rule as the saved traces menu, which finds the set to replace by its name.
 const names=new Intl.Collator('en-GB',{sensitivity:'base',numeric:true});
 const sameName=(a,b)=>names.compare(a,b)===0;

 const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 // Control characters, half characters, and invisible ones that hide text or change its direction.
 const HIDDEN=/[\p{Cc}\p{Cs}\u00AD\u061C\u115F\u1160\u180E\u200B\u200E\u200F\u2028-\u202E\u2060-\u206F\u3164\uFEFF\uFFA0\u{E0000}-\u{E007F}]/gu;
 const cut=(text,length)=>{let out='';for(const char of text){if(out.length+char.length>length)break;out+=char;}return out.trim();};
 const cleanName=value=>typeof value==='string'?cut(value.replace(/[\t\r\n]+/g,' ').replace(HIDDEN,'').trim(),LIMITS.name):'';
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
 // {item}, a new record with nothing in it that was not checked, or {reason} why there is none.
 function clean(value,boards){
  if(!isObject(value))return {reason:'damaged'};
  if(value.kind!==SAVED_TRACES)return {reason:typeof value.kind==='string'?'kind':'damaged'};
  if(!isId(value.id)||!isId(value.boardId))return {reason:'damaged'};
  if(!boards.some(board=>board.id===value.boardId))return {reason:'board'};
  const name=cleanName(value.name),traces=cleanTraces(value.traces);
  if(!name||!traces)return {reason:'damaged'};
  return {item:{kind:SAVED_TRACES,id:value.id,boardId:value.boardId,name,createdAt:cleanDate(value.createdAt),updatedAt:cleanDate(value.updatedAt),traces}};
 }
 // The dates do not count: the same set saved twice is still the same set.
 const contents=item=>JSON.stringify([item.boardId,item.name,item.traces]);

 // What is in the store: the items this version can use, in order of board and name, and how many it cannot.
 function listStored(records,boards){
  const items=[];let unreadable=0;
  for(const record of records){const {item}=clean(record,boards);if(item)items.push(item);else unreadable++;}
  const at=item=>boards.findIndex(board=>board.id===item.boardId);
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
 // different item can be ticked, and an unticked one is left out. choice is 'both' or 'replace'.
 function review(fileItems,records,boards){
  const seen=new Set();
  return fileItems.map(value=>{
   const {item,reason}=clean(value,boards),name=item?.name||cleanName(value?.name)||'Item without a name';
   const bad=why=>({state:'bad',name,reason:why});
   if(!item)return bad(reason);
   if(seen.has(item.id))return bad('twice');
   seen.add(item.id);
   const there=records.find(record=>record.id===item.id);
   if(!there)return {state:'new',name,item,ticked:true};
   // Something of another kind or board, or that cannot be read, is never replaced.
   const mine=clean(there,boards).item;
   if(!mine||mine.boardId!==item.boardId)return bad('taken');
   if(contents(mine)===contents(item))return {state:'same',name,item,mine};
   return {state:'clash',name,item,mine,choice:'both',ticked:true};
  });
 }
 const canTick=row=>row.state==='new'||row.state==='clash';
 const isWritten=row=>canTick(row)&&row.ticked;

 // "Name (2)", or the first number that is free, short enough to be a name.
 function numbered(name,isTaken){
  const base=name.replace(/ \(\d{1,4}\)$/,'')||name;
  for(let n=2;;n++){
   const end=` (${n})`,next=cut(base,LIMITS.name-end.length)+end;
   if(!isTaken(next))return next;
  }
 }
 // The name each item would get. Names stay unique on a board. row.typed is a name the user typed, if any.
 // Returns a map from each row that would be written to {name, renamed, problem}; problem is 'empty' or 'taken'.
 function finalNames(rows,records,boards){
  const written=rows.filter(isWritten),replaced=new Set(written.filter(row=>row.choice==='replace').map(row=>row.item.id));
  const used=new Map(),inFile=new Map(),result=new Map();
  const on=(map,board)=>{if(!map.has(board))map.set(board,[]);return map.get(board);};
  const has=(map,board,name)=>on(map,board).some(other=>sameName(other,name));
  // A record this version cannot use still has its name, if it can be read.
  for(const record of records)if(!replaced.has(record.id)&&cleanName(record.name))on(used,record.boardId).push(cleanName(record.name));
  for(const row of written)on(inFile,row.item.boardId).push(row.item.name);
  // Typed names first, so that a proposed name never takes one of them.
  const typed=written.filter(row=>typeof row.typed==='string'),others=written.filter(row=>typeof row.typed!=='string');
  for(const row of typed){
   const board=row.item.boardId,name=cleanName(row.typed);
   result.set(row,{name,renamed:true,problem:!name?'empty':has(used,board,name)?'taken':null});
   if(name)on(used,board).push(name);
  }
  for(const row of others){
   const board=row.item.boardId,free=!has(used,board,row.item.name);
   const name=free?row.item.name:numbered(row.item.name,next=>has(used,board,next)||has(inFile,board,next));
   result.set(row,{name,renamed:!free,problem:null});
   on(used,board).push(name);
  }
  return result;
 }
 // The records to store. newId(item) gives an ID for a copy that is kept beside the one already here.
 function toStore(rows,names,{now,newId}){
  return rows.filter(isWritten).map(row=>{
   const {item}=row,copy=row.state==='clash'&&row.choice==='both';
   return {...item,id:copy?newId(item):item.id,name:names.get(row).name,createdAt:item.createdAt||now,updatedAt:item.updatedAt||now};
  });
 }

 window.PCBBackupFormat=Object.freeze({FORMAT,FORMAT_VERSION,EXTENSION,LIMITS,SAVED_TRACES,cleanName,compareNames:names.compare,listStored,write,read,review,canTick,isWritten,finalNames,toStore});
})();
