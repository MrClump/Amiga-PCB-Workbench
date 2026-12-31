'use strict';
// Issue #280: the .pcbproj backup file (js/backup-format.js), checked in Node: a file read back gives what was
// written, every case of the import table, names, damaged and hostile files, the limits, and that the checks
// accept every pad and trace ID of every board.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=process.argv[2]||'.',context={window:{},TextEncoder};
const load=file=>vm.runInContext(fs.readFileSync(path.join(root,file),'utf8'),context,{filename:file});
vm.createContext(context);load('js/board-registry.js');load('js/backup-format.js');
const F=context.window.PCBBackupFormat,BOARDS=context.window.PCB_BOARD_REGISTRY;
// Values made inside the other context are compared as plain data.
const plain=value=>JSON.parse(JSON.stringify(value));

const trace=(rawLine='LINE1',more={})=>({rawLine,dot:'pad-1',origin:null,home:'pad-1',colour:0,saved:true,used:3,...more});
const record=(id,name,more={})=>({schemaVersion:1,id,kind:'savedTraces',boardId:'a1200-rev2b',name,createdAt:'2026-12-20T10:00:00.000Z',updatedAt:'2026-12-21T10:00:00.000Z',traces:{multiSelect:true,active:0,items:[trace()]},...more});
const about={appVersion:'0.31.00',exportedAt:'2026-12-28T10:00:00.000Z'};
const file=(items,more={})=>JSON.stringify({format:'amiga-pcb-workbench',formatVersion:1,...about,items,...more});
const review=(items,stored=[])=>{const got=F.read(file(items));assert.ok(!got.problem,'the file should be accepted: '+got.problem);return F.review(got.items,stored,BOARDS);};
const states=rows=>plain(rows.map(row=>row.state+(row.reason?' '+row.reason:'')));
let made=0;
const storeAll=(rows,stored)=>plain(F.toStore(rows,F.finalNames(rows,stored,BOARDS),stored,{now:'2026-12-28T12:00:00.000Z',newId:()=>'copy-'+(++made)}));
const store=(rows,stored)=>storeAll(rows,stored).records;

// --- Written and read back ---
const saved=[record('b','Green 10'),record('a','green 2'),record('c','Audio',{boardId:'a500-rev8a'})];
let list=F.listStored(saved,BOARDS);
assert.deepEqual(plain(list.items.map(item=>item.id)),['c','a','b'],'in order of board, then name with its numbers');
const text=F.write(list.items,about),written=JSON.parse(text);
assert.deepEqual([written.format,written.formatVersion,written.exportedAt,written.appVersion],['amiga-pcb-workbench',1,about.exportedAt,'0.31.00']);
assert.deepEqual(Object.keys(written).sort(),['appVersion','exportedAt','format','formatVersion','items'],'nothing else is written about the user or the device');
const back=F.read(text);assert.equal(back.exportedAt,about.exportedAt);
const rows=F.review(back.items,[],BOARDS);
assert.deepEqual(states(rows),['new','new','new']);
const byId=list=>[...list].sort((a,b)=>a.id<b.id?-1:1);
assert.deepEqual(byId(store(rows,[])),byId(saved).map(({schemaVersion,...rest})=>rest),'export then import gives the same data');
assert.deepEqual(states(F.review(back.items,saved,BOARDS)),['same','same','same']);
assert.equal(F.write([],about),null);
{ // The file is laid out to be read: each trace has a line of its own, and nothing in a name can change what is written.
 const items=[record('odd','{ "a": [1, 2] }, \\ "x"\u2028'),record('plain','Plain')],laid=F.write(items,about),lines=laid.split('\n');
 assert.equal(laid,F.write(JSON.parse(laid).items,about),'writing what was read should give the same text');
 assert.deepEqual(JSON.parse(laid).items,JSON.parse(JSON.stringify(items)));
 assert.equal(lines.filter(line=>/^ +\{ "rawLine": .* \},?$/.test(line)).length,items.reduce((n,item)=>n+item.traces.items.length,0),'one line for each trace');
 assert.ok(lines.includes('  "formatVersion": 1,')&&lines.includes('      "name": "Plain",')&&laid.endsWith('}\n'),laid.slice(0,400));
}

// --- Each case of the import table ---
const here=[record('a','Video')];
assert.deepEqual(states(review([record('n','Sound')],here)),['new']);
assert.deepEqual(states(review([record('a','Video',{updatedAt:'2020-01-01T00:00:00Z',createdAt:null})],here)),['same'],'dates do not count');
for(const change of [{name:'Video 2'},{traces:{multiSelect:true,active:0,items:[trace('LINE2')]}}])assert.deepEqual(states(review([record('a','Video',change)],here)),['clash']);
const clash=choice=>{const rows=review([record('a','Video',{traces:{multiSelect:true,active:0,items:[trace('LINE2')]}})],here);assert.equal(rows[0].choice,'both','keeping both is chosen to begin with');if(choice)rows[0].choice=choice;else rows[0].ticked=false;return store(rows,here);};
let result=clash('both');assert.equal(result[0].name,'Video (2)');assert.match(result[0].id,/^copy-/);
result=clash('replace');assert.deepEqual([result[0].id,result[0].name,result[0].traces.items[0].rawLine],['a','Video','LINE2']);
assert.deepEqual(clash(null),[],'an unticked item is left out');
const partly=review([record('x','Video'),record('y','VIDEO')],[]);partly[0].ticked=false;assert.deepEqual(store(partly,[]).map(r=>r.name),['VIDEO'],'an unticked item does not use up its name');
assert.deepEqual(store(review([record('n','VIDEO')],here),here).map(r=>[r.id,r.name]),[['n','VIDEO (2)']],'a name used on the board, whatever its capitals');
assert.deepEqual(store(review([record('n','Video',{boardId:'a500-rev8a'})],here),here).map(r=>r.name),['Video'],'the same name on another board is no problem');
assert.deepEqual(states(review([record('a','Video',{boardId:'a500-rev8a'})],here)),['bad taken'],'the ID of a record of another board');
assert.deepEqual(states(review([record('a','Video')],[{id:'a',kind:'project',boardId:'a1200-rev2b',name:'P'}])),['bad taken'],'the ID of a record of another kind');
assert.deepEqual(states(review([record('a','Video')],[{id:'a',kind:'savedTraces',boardId:'a1200-rev2b',name:'Broken'}])),['bad taken'],'the ID of a damaged record');
assert.deepEqual(states(review([record('n','X',{boardId:'a3000'}),record('m','Y',{kind:'project'})])),['bad board','bad kind']);
assert.deepEqual(states(review([record('n','X'),record('n','Y')])),['new','bad twice']);
assert.equal(F.read(file([record('n','X')],{formatVersion:2})).problem,'newer');
// A newer file is recognised even if its items have another form.
assert.equal(F.read(JSON.stringify({format:'amiga-pcb-workbench',formatVersion:9,library:{}})).problem,'newer');
for(const bad of ['','{','null','[]','7','"x"','{}',file([],{}),file([record('n','X')],{format:'other'}),file([record('n','X')],{formatVersion:'1'}),file([record('n','X')],{formatVersion:0}),file([record('n','X')],{formatVersion:1.5}),file({}),file(null)])assert.equal(F.read(bad).problem,'refused',bad.slice(0,60));

// --- Names ---
const namesOf=(rows,stored)=>{const names=F.finalNames(rows,stored,BOARDS);return plain(rows.filter(F.isWritten).map(row=>names.get(row)));};
let set=review([record('1','Video'),record('2','video'),record('3','Video (2)')],here);
assert.deepEqual(namesOf(set,here).map(n=>n.name),['Video (3)','video (4)','Video (2)'],'a proposed name takes no other name in the file');
assert.deepEqual(namesOf(review([record('1','Video (2)')],[record('a','Video (2)')]),[record('a','Video (2)')])[0],{name:'Video (3)',renamed:true,problem:null});
set=review([record('1','Video'),record('2','Sound')],here);
for(const [typed,problem] of [['',"empty"],['  \u202e ','empty'],['VIDEO','taken'],['Sound',null],['Mine',null]]){set[0].typed=typed;assert.equal(namesOf(set,here)[0].problem,problem,JSON.stringify(typed));}
set[0].typed='Sound';assert.deepEqual(namesOf(set,here).map(n=>n.name),['Sound','Sound (2)'],'the typed name wins');
// Replacing frees the old name, but not another set's.
const two=[record('a','Video'),record('b','Sound')];
set=review([record('a','Sound'),record('n','Video')],two);set[0].choice='replace';
assert.deepEqual(namesOf(set,two).map(n=>n.name),['Sound (2)','Video']);
const long='x'.repeat(60);
assert.equal(namesOf(review([record('1',long)],[record('a',long)]),[record('a',long)])[0].name,'x'.repeat(56)+' (2)');
assert.equal(F.cleanName('  a\u0000\u202eb\u200b\ufeff\u2066c\n\td  '),'abc d','control and text-direction characters are removed');
assert.equal(F.cleanName('Grün 日本語 👩‍🔧'),'Grün 日本語 👩‍🔧','ordinary text in any language is kept');
assert.equal(F.cleanName('\ud83d'),'');assert.ok(F.cleanName('y'+'👍'.repeat(40)).length<=60);assert.doesNotMatch(F.cleanName('y'+'👍'.repeat(40)),/\p{Cs}/u,'no character is cut in half');
const script='<img src=x onerror=alert(1)>';assert.equal(review([record('1',script)])[0].name,script,'markup is kept as text');

// --- Damaged and hostile items ---
const traces=change=>record('n','X',{traces:{multiSelect:true,active:0,items:[trace()],...change}});
const unusable={
 'not an object':7,'null':null,'a list':[],'no ID':record(undefined,'X'),'a number as ID':record(5,'X'),'a long ID':record('i'.repeat(201),'X'),'a hidden character in the ID':record('a\u202e','X'),
 'no name':record('n',undefined),'an empty name':record('n','  '),'an object as name':record('n',{toString:'x'}),'no board':record('n','X',{boardId:undefined}),'no kind':record('n','X',{kind:undefined}),
 'no traces':record('n','X',{traces:null}),'traces in a list':record('n','X',{traces:[]}),'no items':traces({items:undefined}),'an empty list':traces({items:[]}),'13 traces':traces({items:Array.from({length:13},()=>trace())}),
 'an active trace that is not there':traces({active:1}),'an active trace as text':traces({active:'0'}),'several as text':traces({multiSelect:'yes'}),
 'an item that is not an object':traces({items:['LINE1']}),'no trace ID':traces({items:[trace(undefined,{rawLine:undefined})]}),'an object as trace ID':traces({items:[trace({})]}),'a long trace ID':traces({items:[trace('L'.repeat(201))]}),
 'a colour that does not exist':traces({items:[trace('L',{colour:12})]}),'a colour as text':traces({items:[trace('L',{colour:'0'})]}),'a pad as a number':traces({items:[trace('L',{dot:4})]}),'a negative order':traces({items:[trace('L',{used:-1})]}),'saved as text':traces({items:[trace('L',{saved:'true'})]})
};
for(const [what,item] of Object.entries(unusable)){const row=review([item])[0];assert.equal(row.state,'bad',what);assert.equal(typeof row.name,'string',what);assert.deepEqual(store([row],[]),[],what);}
// Unknown fields never get through, and a file cannot reach the prototype of anything.
const hostile=`{"format":"amiga-pcb-workbench","formatVersion":1,"items":[{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":1}},"polluted":1,"schemaVersion":99,"projectId":"p","kind":"savedTraces","id":"__proto__","boardId":"a1200-rev2b","name":"X","traces":{"__proto__":{"polluted":1},"extra":1,"multiSelect":true,"active":0,"items":[{"__proto__":{"polluted":1},"html":"<b>","rawLine":"L","colour":0,"saved":true,"used":0}]}}]}`;
const [safe]=F.toStore(...(()=>{const rows=F.review(F.read(hostile).items,[],BOARDS);return [rows,F.finalNames(rows,[],BOARDS),[]];})(),{now:about.exportedAt,newId:()=>'n'}).records;
assert.deepEqual(Object.keys(safe).sort(),['boardId','createdAt','id','kind','name','traces','updatedAt']);
assert.deepEqual(Object.keys(safe.traces).sort(),['active','items','multiSelect']);
assert.deepEqual(Object.keys(safe.traces.items[0]).sort(),['colour','dot','home','origin','rawLine','saved','used']);
assert.equal(safe.polluted,undefined);assert.equal(safe.traces.polluted,undefined);assert.equal(vm.runInContext('({}).polluted',context),undefined);
assert.equal(safe.createdAt,about.exportedAt,'a missing date becomes the time of the import');
// A board or kind named like a built-in property is not known.
for(const name of ['__proto__','constructor','toString'])assert.deepEqual([states(review([record('n','X',{boardId:name})]))[0],states(review([record('n','X',{kind:name})]))[0]],['bad board','bad kind']);

// --- Limits ---
const many=Array.from({length:F.LIMITS.items},(_,i)=>record('id'+i,'Set '+i));
// As many items as a file can hold, all with one name, or with one name written differently each time. The names were
// once looked for in a way that took half a minute here, with the page frozen. It now takes well under a second, so the
// limit only fails if that comes back.
for(const [what,nameOf] of [['one name',()=>'Audio'],['one name in different letters',i=>[...'audiocircuit'].map((letter,bit)=>i>>bit&1?letter.toUpperCase():letter).join('')]]){
 const rows=review(many.map((one,i)=>({...one,name:nameOf(i)}))),began=performance.now(),given=namesOf(rows,[]),took=performance.now()-began;
 assert.deepEqual(given.map(one=>one.name),plain(rows.map((row,i)=>i?`${nameOf(i)} (${i+1})`:nameOf(i))),what);assert.ok(took<5000,`${what}: naming ${rows.length} items took ${Math.round(took)} ms`);
}
assert.ok(!F.read(file(many)).problem);assert.equal(F.read(file([...many,record('one-more','X')])).problem,'refused');
assert.ok(F.write(many,about));assert.equal(F.write([...many,record('one-more','X')],about),null,'a file that could not be read back is not written');
const huge=Array.from({length:12},(_,i)=>trace('L'.repeat(200),{colour:i,dot:'d'.repeat(200),origin:'o'.repeat(200),home:'h'.repeat(200)}));
assert.equal(F.write(many.map(r=>({...r,traces:{...r.traces,items:huge}})),about),null,'nor one that is too large');

// --- Damaged records in the store ---
list=F.listStored([record('a','Good'),{id:'x'},record('p','A project',{kind:'project'}),record('b','Other',{boardId:'a3000'})],BOARDS);
assert.deepEqual([list.items.length,list.unreadable],[1,3]);
// A project of a board that is not here can be exported, with its own sets of traces and no others.
list=F.listStored([{...record('q','Far'),kind:'repairProject',schemaVersion:1,boardId:'a3000',savedTraceIds:['b'],history:[]},record('b','Its set',{boardId:'a3000'}),record('c','Alone',{boardId:'a3000'}),record('a','Good')],BOARDS);
assert.equal(JSON.stringify([list.items.map(item=>item.id),list.unreadable]),'[["a","q","b"],1]');
assert.equal(namesOf(review([record('n','A project')]),[record('p','A project',{kind:'project'})])[0].name,'A project','a record of another kind is in another list, so it can have the same name');
assert.equal(namesOf(review([record('n','Broken')]),[record('p','Broken',{traces:null})])[0].name,'Broken (2)','a damaged set keeps its name');

// --- Repair projects (issue #282) ---
const alike=(got,wanted,message)=>assert.deepEqual(plain(got),wanted,message);
const PRINT='1-f02d96801af9f3c7',entry=(id,type='created',more={})=>({id,type,createdAt:'2026-12-20T10:00:00.000Z',...more});
const project=(id,name,more={})=>({kind:'repairProject',schemaVersion:1,id,boardId:'a1200-rev2b',name,createdAt:'2026-12-20T10:00:00.000Z',updatedAt:'2026-12-21T10:00:00.000Z',boardFingerprint:PRINT,savedTraceIds:[],history:[entry('e1')],...more});
// As in the two stores: the projects store has no history, and the history says which project it is of.
const split=items=>{
 const events=[],records=items.map(({history,...item})=>{for(const {id,...rest} of history||[])events.push({schemaVersion:1,...rest,id:item.id+':'+id,projectId:item.id,boardId:item.boardId});return item.kind==='repairProject'?{...item,revision:4}:item;});
 return {records,events,all:F.withParts(records,events)};
};
{
 const renamed=entry('e2','renamed',{createdAt:'2026-12-21T09:00:00.000Z',details:{name:'No green'}});
 const noted=entry('e3','boardDataNoted',{createdAt:'2026-12-21T09:30:00.000Z',details:{boardFingerprint:PRINT}});
 const kept=[project('p','No green',{savedTraceIds:['s'],history:[noted,renamed,entry('e1')]}),record('s','Video')],{records,events,all}=split(kept);
 const list=F.listStored(all,BOARDS);alike([list.items.length,list.unreadable],[2,0]);
 const text=F.write(list.items,about),items=F.read(text).items;
 alike(items.find(item=>item.id==='p').history.map(e=>e.id),['e1','e2','e3'],'the history is in order of date');
 assert.ok(!('revision' in items.find(item=>item.id==='p')),'the revision is for this browser only');
 alike(states(F.review(items,all,BOARDS)),['same','same']);
 const fresh=F.review(items,[],BOARDS);alike(states(fresh),['new','new']);
 const made=storeAll(fresh,[]),back=made.records.find(r=>r.id==='p');
 alike([back.revision,back.savedTraceIds,back.boardFingerprint,back.schemaVersion,'history' in back,'tests' in back],[1,['s'],PRINT,3,false,false],'a project of version 1 is read into the form of this version');
 alike(byId(made.parts.projectEvents),byId(events).map(({schemaVersion,...rest})=>rest),'export then import gives the same history');

 // Kept beside the one here: the copy has its own ID, and so does its history.
 const changed=items.map(item=>item.id==='p'?{...item,name:'No green at all'}:item),clash=F.review(changed,all,BOARDS);
 alike(states(clash).sort(),['clash','same']);
 let result=storeAll(clash,all);const copy=result.records[0];
 assert.match(copy.id,/^copy-/);alike([result.records.length,copy.name,copy.revision,copy.savedTraceIds],[1,'No green at all',1,['s']]);
 alike(result.parts.projectEvents.map(e=>[e.id,e.projectId]),[[copy.id+':e1',copy.id],[copy.id+':e2',copy.id],[copy.id+':e3',copy.id]]);
 clash.find(row=>row.state==='clash').choice='replace';result=storeAll(clash,all);
 alike([result.records[0].id,result.records[0].revision],['p',5],'a replaced project has a higher revision than it had, for any tab that has it open');

 // A set of traces that gets a new ID takes the project with it. One that is left out, and is not here, is dropped.
 const other=[record('s','Mine',{traces:{multiSelect:true,active:0,items:[trace('LINE9')]}})],both=F.review(items,other,BOARDS);result=storeAll(both,other);
 const set=result.records.find(r=>r.kind==='savedTraces');assert.match(set.id,/^copy-/);alike(result.records.find(r=>r.id==='p').savedTraceIds,[set.id]);
 const alone=F.review(items,[],BOARDS);alone.find(row=>row.item.kind==='savedTraces').ticked=false;alike(storeAll(alone,[]).records.map(r=>[r.id,r.savedTraceIds]),[['p',[]]]);
 both.find(row=>row.item.kind==='savedTraces').ticked=false;alike(storeAll(both,other).records.map(r=>[r.id,r.savedTraceIds]),[['p',['s']]],'left out, the project uses the one here');
 alike(F.review([project('p','P',{savedTraceIds:['s','gone']}),record('s','X',{boardId:'a500-rev8a'})],[],BOARDS)[0].item.savedTraceIds.length,0,'a set of another board, or that is nowhere');
 alike(plain(split([project('p','P',{savedTraceIds:['s','gone']}),record('s','X')]).all[0].savedTraceIds),['s'],'a set that has been deleted is not in its project');

 // Two projects can have one name. An import is still offered a free one, which the user can change back.
 const twin=F.review([project('n','no green')],all,BOARDS);
 alike(namesOf(twin,all)[0],{name:'no green (2)',renamed:true,problem:null});
 twin[0].typed='No green';assert.equal(namesOf(twin,all)[0].problem,null);twin[0].typed=' ';assert.equal(namesOf(twin,all)[0].problem,'empty');
 assert.equal(namesOf(F.review([project('n','Video')],all,BOARDS),all)[0].name,'Video','a set of traces with the same name does not matter');
 alike(states(F.review([project('s','X'),record('p','Y')],all,BOARDS)),['bad taken','bad taken'],'the ID of a record of the other kind');
}
const badProjects={
 'no version':{schemaVersion:undefined},'a version as text':{schemaVersion:'1'},'no history':{history:undefined},'a history that is not a list':{history:{}},'a list of sets that is not one':{savedTraceIds:'s'},'a set ID that is a number':{savedTraceIds:[5]},
 'a fingerprint of another form':{boardFingerprint:'<b>'},'a long history':{history:Array.from({length:F.LIMITS.history+1},(_,i)=>entry('e'+i))},'one entry twice':{history:[entry('e1'),entry('e1')]},'an unknown entry':{history:[entry('e1','exploded')]},
 'an entry named like a built-in property':{history:[entry('e1','constructor')]},'an entry with no date':{history:[entry('e1','created',{createdAt:'soon'})]},'a colon in the ID of an entry':{history:[entry('x:e1')]},'a note of no board data':{history:[entry('e1','boardDataNoted',{details:{boardFingerprint:'<b>'}})]},'an empty new name':{history:[entry('e1','renamed',{details:{name:' '}})]},'no details':{history:[entry('e1','renamed')]},'no name':{name:'\u202e'}
};
for(const [what,change] of Object.entries(badProjects))alike(states(review([project('p','P',change)])),['bad damaged'],what);
alike(states(review([project('p','P',{schemaVersion:4,tests:[]}),project('q','Q',{boardId:'a3000'})])),['bad newer','bad board']);
{
 const [row]=review([JSON.parse(JSON.stringify(project('p','P',{extra:1,revision:99})).replace('{','{"__proto__":{"polluted":1},'))]);
 alike(Object.keys(row.item).sort(),['boardFingerprint','boardId','createdAt','history','id','kind','name','probes','savedTraceIds','schemaVersion','tests','unsavedTests','updatedAt']);
 alike(plain(review([project('p','P',{history:[entry('e1','renamed',{details:{name:'<b>N</b>',html:'<b>'},projectId:'q'})]})])[0].item.history[0]),entry('e1','renamed',{details:{name:'<b>N</b>'}}));
}
{ // Every project is listed, also one that cannot be opened, with the reason.
 const {records,events}=split([project('old','Old',{updatedAt:'2026-11-01T10:00:00Z'}),project('new','New'),project('a5','Other',{boardId:'a500-rev8a'}),project('far','Far',{boardId:'a3000'}),project('next','Next',{schemaVersion:4}),project('bad','Bad',{savedTraceIds:null}),record('s','Video')]);
 records.push({id:'x',kind:'repairProject'},{id:'y',kind:'mystery'});
 const got=F.listProjects(F.withParts(records,events),BOARDS);
 alike(plain(got.map(p=>p.id+(p.problem?' '+p.problem:''))),['a5','bad damaged','new','next newer','old','x damaged','far board']);
 assert.equal(got.find(p=>p.id==='x').name,'Project without a name');assert.equal(got.find(p=>p.id==='far').item.history.length,1,'one for a board this version does not have can still be read');
 // A line of history that is damaged, or that says it is of another project, does not take the rest with it.
 const lines=F.withParts([project('p','P',{history:undefined})],[{id:'p:e1',projectId:'p',type:'created',createdAt:'2026-12-20'},{id:'p:e2',projectId:'p',type:'?'},{id:'q:e3',projectId:'p',type:'created',createdAt:'2026-12-20'},{id:5},{}]);
 alike(plain(lines[0].history.map(e=>e.id)),['e1']);
}
{
 load('js/board-fingerprints.js');const prints=context.window.PCB_BOARD_FINGERPRINTS;
 for(const {id} of BOARDS)assert.equal(review([project('p','P',{boardId:id,boardFingerprint:prints[id]})])[0].state,'new',id+': the fingerprint of the board should be accepted');
}

// --- Continuity tests in a project (issue #283) ---
const tested=(id,more={})=>({id,traceId:'LINE7',name:null,scope:'connection',padIds:['pad-1','pad-2'],result:'pass',note:'',testedAt:'2026-12-22T10:00:00.000Z',ic:null,netFingerprint:PRINT,withdrawnAt:null,...more});
const given=(pad,from,result='pass')=>({pad,from,result}),unsaved=(start,more={})=>({start,results:[],skipped:[],note:'',...more});
const probe=(net,more={})=>({net,held:null,next:null,part:null,input:null,doubt:null,fixed:false,...more});
{
 const mine=[tested('t1',{note:'No beep.\n\nGreen by the socket.'}),tested('t2',{result:'fail',testedAt:'2026-12-22T11:00:00.000Z',withdrawnAt:'2026-12-23T10:00:00.000Z'}),tested('t3',{name:'Reset',scope:'net',padIds:['pad-1','pad-2','pad-3'],testedAt:'2026-12-22T12:00:00.000Z'})];
 const kept=project('p','P',{schemaVersion:2,unsavedTests:[unsaved('pad-9',{results:[given('pad-8','pad-9'),given('pad-3','pad-8'),given('pad-7','pad-8','fail')],skipped:['pad-6'],note:'Half done'})],probes:[probe('pad-9',{held:'pad-8',next:'pad-6'}),probe('via-1',{held:'c-1',part:'u-1',input:'cn-1',doubt:'c-1',fixed:true})]});
 const inStore=F.storedParts({id:'p',boardId:'a1200-rev2b'},mine);alike(inStore.map(t=>[t.id,t.projectId,t.boardId]),mine.map(t=>['p:'+t.id,'p','a1200-rev2b']));
 const {records,events}=split([kept]),here=F.withParts(records,events,[...inStore].reverse());
 alike(F.listProjects(here,BOARDS)[0].item.tests,mine,'the tests are in order of time');
 const items=F.read(F.write(F.listStored(here,BOARDS).items,about)).items;alike(items[0].tests,mine);alike(items[0].unsavedTests,kept.unsavedTests,'in the order they were given');alike(items[0].probes,kept.probes);
 alike(states(F.review(items,here,BOARDS)),['same']);
 // Read into an empty browser, nothing about them is different.
 const there=storeAll(F.review(items,[],BOARDS),[]);
 alike(there.parts.verifiedTraces,plain(inStore));alike(there.records[0].unsavedTests,kept.unsavedTests);alike(there.records[0].probes,kept.probes);
 alike(states(F.review(F.listStored(F.withParts(there.records,there.parts.projectEvents,there.parts.verifiedTraces),BOARDS).items,here,BOARDS)),['same'],'sent back, it is still the same project');
 // A file with two more replaces the project here, or is kept beside it with IDs of its own.
 const more=[{...items[0],tests:[{...mine[0],name:'Old name'},...mine.slice(1),tested('t4',{testedAt:'2026-12-24T10:00:00.000Z'}),tested('t5',{testedAt:'2026-12-25T10:00:00.000Z'})]}];
 for(const choice of ['replace','both']){
  const rows=F.review(more,here,BOARDS);alike(states(rows),['clash']);rows[0].choice=choice;const made=storeAll(rows,here),[record]=made.records;
  alike(made.parts.verifiedTraces.map(t=>[t.id,t.projectId]),['t1','t2','t3','t4','t5'].map(id=>[record.id+':'+id,record.id]),choice);
 }
 // A damaged record, or one of another project, does not take the rest with it.
 alike(F.withParts(records,events,[inStore[0],{...inStore[1],id:'q:t2'},{...inStore[2],padIds:null},{id:7},{}])[0].tests.map(t=>t.id),['t1']);
}
const badTests={
 'not an object':7,'no ID':tested(undefined),'a colon in the ID':tested('p:t'),'no pads':tested('t',{padIds:undefined}),'one pad':tested('t',{padIds:['pad-1']}),'one pad twice':tested('t',{padIds:['pad-1','pad-1']}),'a pad as a number':tested('t',{padIds:['pad-1',2]}),
 'too many pads':tested('t',{padIds:Array.from({length:F.LIMITS.pads+1},(_,i)=>'p'+i)}),'an unknown result':tested('t',{result:'maybe'}),'an unknown scope':tested('t',{scope:'board'}),'a fail of three pads':tested('t',{result:'fail',padIds:['a','b','c']}),'a fail of a whole net':tested('t',{result:'fail',scope:'net'}),
 'no date':tested('t',{testedAt:null}),'a withdrawal with no date':tested('t',{withdrawnAt:'yes'}),'no fingerprint':tested('t',{netFingerprint:undefined}),'a fingerprint of another form':tested('t',{netFingerprint:'<b>'}),'an object as net':tested('t',{traceId:{}}),'an object as IC':tested('t',{ic:{}})
};
for(const [what,test] of Object.entries(badTests))alike(states(review([project('p','P',{tests:[test]})])),['bad damaged'],what);
const badUnsaved={'not a list':{},'not an object':[7],'no first pad':[unsaved(undefined)],'a pad in both lists':[unsaved('a',{results:[given('b','a')],skipped:['b']})],'two results of a pad':[unsaved('a',{results:[given('b','a'),given('b','a','fail')]})],'a pad tested from itself':[unsaved('a',{results:[given('b','b')]})],
 'an unknown result':[unsaved('a',{results:[given('b','a','good')]})],'a result from nowhere':[unsaved('a',{results:[given('b')]})],'a first pad twice':[unsaved('a'),unsaved('a')],'results as text':[unsaved('a',{results:'b'})],'pads as text':[unsaved('a',{skipped:'b'})]};
for(const [what,unsavedTests] of Object.entries(badUnsaved))alike(states(review([project('p','P',{unsavedTests})])),['bad damaged'],what);
const badProbes={'not a list':{},'not an object':['a'],'no net':[probe(undefined)],'a net twice':[probe('a'),probe('a')],'a pad as a number':[probe('a',{held:5})],'a pad as an object':[probe('a',{input:{}})]};
for(const [what,probes] of Object.entries(badProbes))alike(states(review([project('p','P',{probes})])),['bad damaged'],what);
{ // Only the fields that are known get through, and a project from before there were any has none.
 const [row]=review([project('p','P',{unsavedTests:[{...unsaved('a',{results:[{...given('b','a'),html:'<b>'}]}),good:['z']}],probes:[{net:'a',fixed:'yes',html:'<b>'}]})]);
 alike(row.item.unsavedTests,[unsaved('a',{results:[given('b','a')]})]);alike(row.item.probes,[probe('a')]);alike(review([project('p','P')])[0].item.probes,[]);
}
for(const tests of [{},'t',[tested('t'),tested('t')],Array.from({length:F.LIMITS.tests+1},(_,i)=>tested('t'+i))])alike(states(review([project('p','P',{tests})])),['bad damaged']);
{
 const [test]=review([project('p','P',{tests:[{...tested('t',{name:'  \u202eReset\nline ',note:' <b>One</b>\u202e\r\ntwo\t \n'+'x'.repeat(3000)}),html:'<b>',projectId:'q'}]})])[0].item.tests;
 alike(Object.keys(test).sort(),['ic','id','name','netFingerprint','note','padIds','result','scope','testedAt','traceId','withdrawnAt'],'no other field gets through');
 assert.equal(test.name,'Reset line');assert.ok(test.note.startsWith('<b>One</b>\ntwo\nxxx')&&test.note.length===F.LIMITS.note,test.note.slice(0,40));
}

// --- The app's own limits and IDs ---
const loupe=fs.readFileSync(path.join(root,'js/loupe.js'),'utf8');
assert.equal(Number(/MAX_SELECTIONS=(\d+)/.exec(loupe)[1]),F.LIMITS.traces);assert.equal(Number(/SAVED_NAME_MAX=(\d+)/.exec(loupe)[1]),F.LIMITS.name);
assert.match(loupe,/SAVED_KIND='savedTraces'/);
let checked=0;
for(const {id:board} of BOARDS){
 const source=fs.readdirSync(path.join(root,'data',board)).filter(name=>name.endsWith('.js')).map(name=>fs.readFileSync(path.join(root,'data',board,name),'utf8')).join('\n');
 const ids=new Set();for(const found of source.matchAll(/\bid=\\?"([^"\\]+)\\?"|"(?:id|traceId)":\s*"([^"\\]*)"/g))if(found[1]||found[2])ids.add(found[1]||found[2]);
 assert.ok(ids.size>1000,board+': the IDs of its shapes should be found, not '+ids.size);
 for(const id of ids){assert.equal(review([record('n','X',{traces:{multiSelect:false,active:0,items:[trace(id,{dot:id})]}})])[0].state,'new',board+': '+id);checked++;}
}
// The sample file for testing by hand can still be imported, all of it.
const sample=F.read(fs.readFileSync(path.join(root,'docs/testing/sample-data/sample-projects.pcbproj'),'utf8'));
assert.deepEqual(plain(F.review(sample.items,[],BOARDS).map(row=>row.state)),Array(7).fill('new'),'the sample file is out of date: run node scripts/make_sample_backup.js');
console.log(`Backup file format: PASS (${[unusable,badProjects,badTests,badUnsaved].reduce((n,cases)=>n+Object.keys(cases).length,0)} damaged items, ${checked} board IDs)`);
