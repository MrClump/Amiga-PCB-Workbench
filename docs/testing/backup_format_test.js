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
const store=(rows,stored)=>plain(F.toStore(rows,F.finalNames(rows,stored,BOARDS),{now:'2026-12-28T12:00:00.000Z',newId:()=>'copy-'+(++made)}));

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
const [safe]=F.toStore(...(()=>{const rows=F.review(F.read(hostile).items,[],BOARDS);return [rows,F.finalNames(rows,[],BOARDS)];})(),{now:about.exportedAt,newId:()=>'n'});
assert.deepEqual(Object.keys(safe).sort(),['boardId','createdAt','id','kind','name','traces','updatedAt']);
assert.deepEqual(Object.keys(safe.traces).sort(),['active','items','multiSelect']);
assert.deepEqual(Object.keys(safe.traces.items[0]).sort(),['colour','dot','home','origin','rawLine','saved','used']);
assert.equal(safe.polluted,undefined);assert.equal(safe.traces.polluted,undefined);assert.equal(vm.runInContext('({}).polluted',context),undefined);
assert.equal(safe.createdAt,about.exportedAt,'a missing date becomes the time of the import');
// A board or kind named like a built-in property is not known.
for(const name of ['__proto__','constructor','toString'])assert.deepEqual([states(review([record('n','X',{boardId:name})]))[0],states(review([record('n','X',{kind:name})]))[0]],['bad board','bad kind']);

// --- Limits ---
const many=Array.from({length:F.LIMITS.items},(_,i)=>record('id'+i,'Set '+i));
assert.ok(!F.read(file(many)).problem);assert.equal(F.read(file([...many,record('one-more','X')])).problem,'refused');
assert.ok(F.write(many,about));assert.equal(F.write([...many,record('one-more','X')],about),null,'a file that could not be read back is not written');
const huge=Array.from({length:12},(_,i)=>trace('L'.repeat(200),{colour:i,dot:'d'.repeat(200),origin:'o'.repeat(200),home:'h'.repeat(200)}));
assert.equal(F.write(many.map(r=>({...r,traces:{...r.traces,items:huge}})),about),null,'nor one that is too large');

// --- Damaged records in the store ---
list=F.listStored([record('a','Good'),{id:'x'},record('p','A project',{kind:'project'}),record('b','Other',{boardId:'a3000'})],BOARDS);
assert.deepEqual([list.items.length,list.unreadable],[1,3]);
assert.equal(namesOf(review([record('n','A project')]),[record('p','A project',{kind:'project'})])[0].name,'A project (2)','a record of another kind keeps its name');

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
console.log(`Backup file format: PASS (${Object.keys(unusable).length} damaged items, ${checked} board IDs)`);
