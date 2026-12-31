'use strict';
// Save and Import (issue #280). Checks in a real browser, from disk, that:
// - Export lists what is saved by board, all selected, and writes the selected items to a file, by a download or by
//   Save As where the browser has it;
// - both windows show a row for each board, which opens to show its items, and keep the buttons in view;
// - an import changes nothing until it is agreed to, lets items be left out, offers each choice for an item that differs, and says what it did;
// - a file that is damaged, too large, from a newer version or hostile changes nothing, and names are never read as HTML;
// - a write that fails, or a store that changed after the review, changes nothing;
// - Delete saved data deletes the types that are ticked, and leaves the others and the board as they were;
// - with everything ticked it empties the app's storage, and the page does not write its old state back;
// - the window can be used with the keyboard, on a phone, and when the browser stores no data;
// - a file exported in each browser imports in the other.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,viewSaved,drawing}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
// What is left after deleting everything. With --drawing=svg, ui_helpers.js turns this setting off at every start.
const NO_SETTINGS=drawing==='svg'?{acceleratedRendering:false}:{};
const address=pathToFileURL(path.join(root,'index.html')).href;
const work=fs.mkdtempSync(path.join(os.tmpdir(),'pcb-backup-'));
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

const record=(id,name,boardId='a1200-rev2b',traces=2)=>({id,kind:'savedTraces',boardId,name,createdAt:'2026-12-20T10:00:00.000Z',updatedAt:'2026-12-21T10:00:00.000Z',
 traces:{multiSelect:true,active:0,items:Array.from({length:traces},(_,i)=>({rawLine:'LINE'+(i+1),dot:null,origin:null,home:null,colour:i,saved:true,used:i}))}});
const backup=(items,more={})=>JSON.stringify({format:'amiga-pcb-workbench',formatVersion:1,exportedAt:'2026-12-26T21:10:00.000Z',appVersion:'0.31.00',items,...more});
let files=0;
function fileOf(text,name='backup.pcbproj'){const folder=path.join(work,String(++files));fs.mkdirSync(folder);const file=path.join(folder,name);fs.writeFileSync(file,text);return file;}

async function open(browser,{before,url=address,...options}={}){
 const context=await boardContext(browser,{viewport:{width:1280,height:860},...options});
 // A real Save As dialog cannot be answered by a test. One check puts a stand-in here.
 await context.addInitScript(()=>{delete window.showSaveFilePicker;});if(before)await context.addInitScript(before);
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(url,{waitUntil:'load'});await waitForApp(page,90000);return {context,page,errors};
}
async function done({context,errors}){assert(!errors.length,'page errors: '+errors.join('; '));await context.close();}
const put=(page,records)=>page.evaluate(async records=>{for(const record of records)await PCBStorage.put('projects',record);},records);
// What is stored, as "id=name:traces", in order of ID.
const stored=page=>page.evaluate(async()=>(await PCBStorage.getAll('projects')).map(r=>`${r.id.replace(/^savedTraces:.*/,'copy')}=${r.name}:${r.traces?.items.length}`).sort().join(' | '));
const title=(page,text)=>page.locator('#backupTitle',{hasText:text}).waitFor();
const press=(page,name)=>page.locator('#backupDialog').getByRole('button',{name,exact:typeof name==='string'}).click();
async function openWindow(page){await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();await title(page,'Save and Import');}
async function choose(page,file){await press(page,'Import a file');await title(page,'Import a file');assert(await page.locator('#backupDialog input[type=file]').getAttribute('accept')==='.pcbproj','a computer should list .pcbproj files first');await pick(page,file);}
async function pick(page,file){const chooser=page.waitForEvent('filechooser');await press(page,'Choose a file');await (await chooser).setFiles(file);}
// Each board's row, as "name: what it says (open)", and each item, as "mark: name", with [x] or [ ] if it can be selected.
const boardRows=page=>page.evaluate(()=>[...document.querySelectorAll('.backup-open')].map(b=>`${b.querySelector('b').textContent}: ${b.querySelector('small').textContent}${b.getAttribute('aria-expanded')==='true'?' (open)':''}`));
const items=page=>page.evaluate(()=>[...document.querySelectorAll('.backup-items .backup-pick')].filter(line=>!line.closest('.backup-choices')).map(line=>{const box=line.querySelector('input'),chip=line.querySelector('.backup-chip');return (box?box.checked?'[x] ':'[ ] ':'')+(chip?chip.textContent+': ':'')+line.querySelector('b').textContent;}));
// The picture on each board's icon: all, some or none of its items selected.
const boardIcons=page=>page.evaluate(()=>[...document.querySelectorAll('.backup-board .backup-icon path')].map(p=>/l2\.5 2\.5/.test(p.getAttribute('d'))?'all':/h7$/.test(p.getAttribute('d'))?'some':'none').join(' '));
const openBoard=(page,name)=>page.locator('.backup-open',{hasText:name}).click();
const summary=page=>page.evaluate(()=>[...document.querySelectorAll('.backup-summary li')].map(line=>line.textContent));
const words=page=>page.evaluate(()=>document.getElementById('backupDialog').innerText);
const closed=page=>page.locator('#backupDialog').waitFor({state:'hidden'});

async function exportFile(page,button=/^Export \d/){
 const waiting=page.waitForEvent('download');await press(page,button);const download=await waiting;
 const file=path.join(work,++files+'-'+download.suggestedFilename());await download.saveAs(file);
 assert(/^amiga-backup-\d{1,2}-[a-z]{3,4}\.pcbproj$/.test(download.suggestedFilename()),'the name of the file',download.suggestedFilename());
 await page.locator('.backup-status:not(:empty)').waitFor();
 return {file,data:JSON.parse(fs.readFileSync(file,'utf8'))};
}

async function checkExport(browser){
 const at=await open(browser),{page}=at;
 await openWindow(page);
 assert(/Nothing saved yet/.test(await words(page))&&await page.locator('#backupDialog').getByRole('button',{name:'Export',exact:true}).isDisabled()&&await page.locator('#backupDialog').getByRole('button',{name:'Import a file'}).isEnabled(),'with nothing saved it should still offer to import',await words(page));
 assert(await page.evaluate(()=>document.activeElement.title)==='Close window','the × should have the focus');
 // The board's shortcuts must not work behind the window.
 const side=await page.evaluate(()=>window.side||document.getElementById('sideToggle').dataset.side);await page.keyboard.press('f');await page.keyboard.press('/');
 assert(await page.evaluate(()=>document.activeElement.id)!=='search'&&await page.evaluate(()=>window.side||document.getElementById('sideToggle').dataset.side)===side,'the board shortcuts should not work');
 await page.keyboard.press('Escape');await closed(page);
 // The browser tells the page that the window has closed just after it is gone.
 await page.waitForFunction(()=>document.activeElement.id==='settingsToggle');

 await put(page,[record('a','Red and blue'),record('b','<b>Bold</b><img src=x onerror=alert(1)>','a1200-rev2b',3),record('c','Audio','a500-rev8a',4),{id:'p',kind:'project',boardId:'a500-rev8a',name:'From a later version'}]);
 await openWindow(page);
 const list=()=>page.evaluate(()=>({boards:[...document.querySelectorAll('.backup-board h3 b')].map(h=>h.textContent),names:[...document.querySelectorAll('.backup-items .backup-pick b')].map(b=>b.textContent),ticks:[...document.querySelectorAll('.backup-pick input')].map(i=>i.checked?1:0).join(''),markup:document.querySelectorAll('#backupDialog img, .backup-pick b b').length,button:document.querySelector('.backup-actions .is-primary').textContent}));
 let l=await list();
 assert(same(l.boards,['Amiga 500 — Rev 8A','Amiga 1200 — Rev 2B'])&&l.names.length===3&&l.names.includes('<b>Bold</b><img src=x onerror=alert(1)>')&&l.markup===0&&l.ticks==='111'&&l.button==='Export 3 items','the list should have every set, by board, all selected, as plain text',l);
 assert(same(await boardRows(page),['Amiga 500 — Rev 8A: 1 of 1 selected','Amiga 1200 — Rev 2B: 2 of 2 selected'])&&!await page.locator('.backup-pick').first().isVisible(),'with several boards each should be one closed row',await boardRows(page));
 assert(/not encrypted/.test(await words(page))&&/1 other saved item cannot be used/.test(await words(page)),'it should say what the file is, and what is not listed',await words(page));
 assert(await boardIcons(page)==='all all','with everything selected each board should show a tick',await boardIcons(page));
 await press(page,'Deselect all');assert(await boardIcons(page)==='none none','with nothing selected each board should show an empty box',await boardIcons(page));l=await list();assert(l.ticks==='000'&&l.button==='Export'&&await page.locator('.backup-actions .is-primary').isDisabled(),'Deselect all',l);
 await press(page,'Select all for Amiga 1200 — Rev 2B');l=await list();assert(l.ticks==='011'&&l.button==='Export 2 items','the tick icon beside a board',l);
 await press(page,'Deselect all for Amiga 1200 — Rev 2B');await press(page,'Select all');l=await list();assert(l.ticks==='111','Select all',l);
 // Opened with the keyboard, which leaves the focus on the row.
 await page.locator('.backup-open',{hasText:'Rev 2B'}).focus();await page.keyboard.press('Enter');
 await page.locator('.backup-pick',{hasText:'Red and blue'}).click();l=await list();assert(l.button==='Export 2 items'&&same(await boardRows(page),['Amiga 500 — Rev 8A: 1 of 1 selected','Amiga 1200 — Rev 2B: 1 of 2 selected (open)']),'one unticked',[l,await boardRows(page)]);
 assert(await boardIcons(page)==='all some','a board with some selected should show a dash',await boardIcons(page));
 await openBoard(page,'Rev 2B');assert(!await page.locator('.backup-pick',{hasText:'Red and blue'}).isVisible(),'a board should close again');
 const {data}=await exportFile(page);
 assert(same(data.items.map(i=>i.id).sort(),['b','c'])&&same(Object.keys(data).sort(),['appVersion','exportedAt','format','formatVersion','items'])&&/^\d+\.\d+\.\d+(\+dev)?$/.test(data.appVersion),'the file should hold the selected items only',data);
 await page.mouse.click(5,400);await closed(page);

 // A project takes its circuits with it, also one of a board that this version does not have.
 const project=(id,boardId,savedTraceIds)=>({id,kind:'repairProject',schemaVersion:1,revision:1,boardId,name:'Project '+id,createdAt:'2026-12-20T10:00:00.000Z',updatedAt:'2026-12-20T10:00:00.000Z',savedTraceIds});
 await put(page,[project('q','a1200-rev2b',['a']),project('far','a3000',['d']),record('d','Far set','a3000'),record('e','Far and alone','a3000')]);
 await openWindow(page);await openBoard(page,'Rev 2B');const box=page.locator('.backup-pick',{hasText:'Red and blue'}).locator('input');
 assert((await boardRows(page)).at(-1)==='Boards not in this version of the app: 2 of 2 selected'&&/2 other saved items cannot be used/.test(await words(page)),'a project of a missing board should be listed',await boardRows(page));
 assert(await box.isDisabled()&&/goes with its project/.test(await words(page)),'the circuits of a project should stay ticked with it',await words(page));
 await press(page,'Deselect all');assert(!await box.isDisabled()&&!await box.isChecked()&&!/goes with its project/.test(await words(page)),'without the project they are free');
 await page.locator('.backup-pick',{hasText:'Project q'}).click();assert(await box.isDisabled()&&await box.isChecked(),'ticking the project should tick them');
 const {data:whole}=await exportFile(page);assert(same(whole.items.map(i=>i.id).sort(),['a','q']),'both should be in the file',whole.items);
 await page.keyboard.press('Escape');await closed(page);
 await done(at);
}

// Firefox only: a link under Export that always holds the file Export would make, for Save Link As in its own menu.
async function checkFirefoxLink(browser,name){
 // The app's security policy stops a page fetching a blob, so each file is kept as it is made.
 const at=await open(browser,{before:()=>{window.made={};const create=URL.createObjectURL;URL.createObjectURL=blob=>{const url=create.call(URL,blob);window.made[url]=blob;return url;};}}),{page}=at,line=page.locator('.backup-firefox'),link=line.locator('a');
 await openWindow(page);assert(await line.count()===0,'with nothing saved there is no link');await page.keyboard.press('Escape');await closed(page);
 await put(page,[record('a','Mine'),record('b','Other','a500-rev8a')]);await openWindow(page);
 if(name!=='firefox'){assert(await line.count()===0,'only Firefox should have the link');await done(at);return;}
 const held=()=>link.evaluate(async a=>a.hasAttribute('href')?{name:a.download,ids:JSON.parse(await window.made[a.href].text()).items.map(i=>i.id).sort().join()}:null);
 assert(await line.innerText()==='Firefox only: Right click save as...','the note',await line.innerText());
 const below=await page.evaluate(()=>document.querySelector('.backup-firefox').getBoundingClientRect().top>=document.querySelector('.backup-actions .is-primary').getBoundingClientRect().bottom);assert(below,'the link should be below Export');
 let h=await held();assert(/^amiga-backup-\d{1,2}-[a-z]{3,4}\.pcbproj$/.test(h.name)&&h.ids==='a,b','the link should hold everything selected',h);
 await press(page,/^Deselect all for Amiga 500/);h=await held();assert(h.ids==='a','the link should follow the selection',h);
 const waiting=page.waitForEvent('download');await link.click();await waiting;await page.locator('.backup-status:not(:empty)').waitFor();
 await press(page,'Deselect all');assert(await held()===null,'with nothing selected there is nothing to save');
 // Not where touch is the main way of using the device, which has no right click.
 await page.keyboard.press('Escape');await closed(page);
 await page.evaluate(()=>{const ask=window.matchMedia;window.matchMedia=query=>/pointer: *coarse/.test(query)?{matches:true}:ask.call(window,query);});
 await openWindow(page);assert(await line.count()===0&&await page.locator('#backupDialog button',{hasText:/^Export 2 items/}).count()===1,'a touch device should not have the link');
 await done(at);
}

async function checkSaveAs(browser){
 const at=await open(browser,{before:()=>{
  window.saveAs='ok';window.savedAs=[];
  window.showSaveFilePicker=async options=>{
   if(window.saveAs==='cancel')throw new DOMException('Cancelled','AbortError');
   if(window.saveAs==='blocked')throw new DOMException('Not allowed','SecurityError');
   return {name:'mine.pcbproj',createWritable:async()=>({write:async blob=>{if(window.saveAs==='full')throw new Error('Disk full');window.savedAs.push([options.suggestedName,await blob.text()]);},close:async()=>{},abort:async()=>{window.aborted=true;}})};
  };
 }}),{page}=at;
 await put(page,[record('a','Red and blue')]);await openWindow(page);
 const status=page.locator('.backup-status:not(:empty)');
 await press(page,'Export 1 item');await status.waitFor();
 const [name,text]=await page.evaluate(()=>savedAs[0]);
 assert(/\.pcbproj$/.test(name)&&JSON.parse(text).items[0].name==='Red and blue'&&await status.innerText()==='Saved as mine.pcbproj.','Save As should write the file',{name,status:await status.innerText()});
 await page.evaluate(()=>{saveAs='cancel';});await press(page,'Export 1 item');
 await page.waitForFunction(()=>!document.querySelector('.backup-actions .is-primary').disabled);
 assert(await status.count()===0&&await page.evaluate(()=>savedAs.length)===1,'cancelling Save As should save nothing and say nothing');
 await page.evaluate(()=>{saveAs='full';});await press(page,'Export 1 item');await status.waitFor();
 assert(await status.innerText()==='The file could not be saved.'&&await page.evaluate(()=>window.aborted),'a failed save should be reported');
 await page.evaluate(()=>{saveAs='blocked';});await exportFile(page);
 await done(at);
}

async function checkImport(browser){
 const at=await open(browser),{page}=at;
 const mine=[record('a','Red and blue'),record('b','No green',undefined,3)],before='a=Red and blue:2 | b=No green:3';
 const file=fileOf(backup([record('a','Red and blue'),record('n','<i>Sound</i>','a600-rev2a',4),record('m','RED AND BLUE'),record('b','No green',undefined,5),record('z','A3000 board','a3000'),{...record('q','Later'),kind:'project'}]));
 await put(page,mine);

 // Cancelled.
 await openWindow(page);await choose(page,file);await title(page,'Check the import');
 assert(same(await items(page),['[x] New: <i>Sound</i>','[x] Conflict: No green','[x] New: RED AND BLUE','Already on this board: Red and blue','A3000 board','Later']),'each item should be marked, by board',await items(page));
 assert(same(await boardRows(page),['Amiga 600 — Rev 2A: 1 new','Amiga 1200 — Rev 2B: 1 new · 1 conflict · 1 already on this board (open)','Cannot be used: 2 items'])&&/^3 of 3 selected/m.test(await words(page)),'a board with something to decide should be open, the others closed',await boardRows(page));
 await openBoard(page,'Cannot be used');
 let text=await words(page);
 assert(/backup\.pcbproj · made 26 Dec 2026/.test(text)&&/File version: 5 circuits · 21 Dec 2026\nBoard version: 3 circuits · 21 Dec 2026/.test(text)&&/Keep the board version and rename the file version to “No green \(2\)”\./.test(text)&&/The board’s 3 circuits will be removed\./.test(text)&&/This board already has “RED AND BLUE”\. Choose a different name\./.test(text)&&/Its board is not in this version/.test(text),'the review should explain each item',text);
 assert(await page.locator('#backupDialog i').count()===0,'a name should never be read as HTML');
 await press(page,'Cancel');await closed(page);assert(await stored(page)===before,'cancelling should change nothing',await stored(page));

 // A name of the user's own, checked as it is typed.
 await openWindow(page);await choose(page,file);await title(page,'Check the import');
 const name=page.locator('.backup-items>div',{hasText:'RED AND BLUE'}).locator('input[type=text]'),go=page.locator('.backup-actions .is-primary');
 assert(await name.inputValue()==='RED AND BLUE (2)'&&await go.innerText()==='Import 3 items','a free name should be filled in',await name.inputValue());
 await name.fill('no GREEN');assert(await go.isDisabled()&&/already has that name/.test(await words(page))&&/a name needs changing/.test((await boardRows(page))[1]),'a name in use should be refused');
 await name.fill('  ');assert(await go.isDisabled()&&/Type a name/.test(await words(page)),'an empty name should be refused');
 // The name proposed for the other one makes way for it.
 await name.fill('No green (2)');assert(await go.isEnabled()&&/rename the file version to “No green \(3\)”/.test(await words(page)),'a proposed name should not be the one typed',await words(page));
 await name.fill('Colour');await go.click();await title(page,'Import finished');
 assert(same(await summary(page),['✓ Imported: <i>Sound</i>','✓ Imported with a new name: Colour, No green (2)','Skipped, already on the board: Red and blue','Skipped. Its board is not in this version of the app: A3000 board','Skipped. This version of the app cannot use this kind of item: Later']),'the summary',await summary(page));
 assert(await stored(page)==='a=Red and blue:2 | b=No green:3 | copy=No green (2):5 | m=Colour:2 | n=<i>Sound</i>:4','keeping both',await stored(page));
 await press(page,'Done');await closed(page);
 // The menu of saved traces reads the store each time, so the new sets are there at once.
 assert(await page.evaluate(async()=>(await PCBStorage.getByIndex('projects','boardId','a600-rev2a')).length)===1,'an imported set should be on its own board');

 // Left out, and Replace.
 for(const [choice,wanted,line] of [['Untick',before,'Skipped, as you chose: No green'],['Replace board version','a=Red and blue:2 | b=No green:5','✓ Replaced: No green']]){
  await page.evaluate(async records=>{for(const r of await PCBStorage.getAll('projects'))await PCBStorage.remove('projects',r.id);for(const r of records)await PCBStorage.put('projects',r);},mine);
  await openWindow(page);await choose(page,fileOf(backup([record('b','No green',undefined,5),record('n','New')])));await title(page,'Check the import');
  if(choice==='Untick'){
   const box=page.locator('.backup-pick',{hasText:'No green'}).locator('input[type=checkbox]');
   await box.uncheck();assert(!await page.locator('.backup-choices').isVisible()&&await go.innerText()==='Import 1 item','an unticked item should offer no choice',await words(page));
   await press(page,'Deselect all');assert(await go.isDisabled()&&/^0 of 2 selected/m.test(await words(page))&&same(await boardRows(page),['Amiga 1200 — Rev 2B: 1 new · 1 conflict · 0 of 2 selected (open)']),'Deselect all on an import',await words(page));
   assert(await boardIcons(page)==='none','the same on an import',await boardIcons(page));
   await press(page,'Select all for Amiga 1200 — Rev 2B');assert(await boardIcons(page)==='all'&&await go.innerText()==='Import 2 items'&&await page.locator('.backup-choices').isVisible(),'the tick icon beside a board on an import',await words(page));
   await box.uncheck();
  }else await page.locator('#backupDialog').getByRole('radio',{name:choice}).check();
  assert(!await page.locator('.backup-name').first().isVisible(),choice+' needs no new name');
  await go.click();await title(page,'Import finished');
  assert(await stored(page)===wanted+' | n=New:2'&&(await summary(page)).includes(line),choice,{stored:await stored(page),summary:await summary(page)});
  await press(page,'Done');await closed(page);
 }
 await openWindow(page);await choose(page,fileOf(backup([record('n','New')])));await title(page,'Check the import');
 assert(await go.isDisabled()&&/^Nothing to import/m.test(await words(page))&&!await page.locator('#backupDialog').getByRole('button',{name:'Select all'}).count(),'with nothing to import the button should be off',await words(page));await page.keyboard.press('Escape');await closed(page);
 // Boards with something to decide stay closed when opening them would make a long list.
 await openWindow(page);await choose(page,fileOf(backup([record('b','No green',undefined,7),...Array.from({length:12},(_,i)=>record('t'+i,'Tune '+i)),record('u','Else','cd32-rev3')])));await title(page,'Check the import');
 assert(same(await boardRows(page),['Amiga 1200 — Rev 2B: 12 new · 1 conflict','Amiga CD32 — Rev 3: 1 new'])&&(await items(page))[0]==='[x] Conflict: No green','a long list should start closed, with what differs first',[await boardRows(page),await items(page)]);
 await page.keyboard.press('Escape');await closed(page);
 // Many names in the summary are cut short.
 await openWindow(page);await choose(page,fileOf(backup(Array.from({length:14},(_,i)=>record('s'+i,'Set '+(i+1),'cd32-rev3')))));await title(page,'Check the import');await go.click();await title(page,'Import finished');
 assert(same(await summary(page),['✓ Imported: Set 1, Set 2, Set 3, Set 4, Set 5, Set 6, Set 7, Set 8, Set 9, Set 10 and 4 more']),'a long summary',await summary(page));await press(page,'Done');await closed(page);
 await done(at);
}

async function checkFailures(browser){
 const at=await open(browser),{page}=at,before='a=Mine:2';
 await put(page,[record('a','Mine')]);await openWindow(page);await press(page,'Import a file');await title(page,'Import a file');
 for(const [what,file,message] of [
  ['not JSON',fileOf('hello'),/Error: incompatible format[\s\S]*Try exporting again/],['another format',fileOf(backup([record('n','N')],{format:'x'})),/Error: incompatible format[\s\S]*Try exporting again/],['an empty file',fileOf(''),/Error: incompatible format[\s\S]*Try exporting again/],
  ['a picture',path.join(root,'assets/favicon-32.png'),/Error: incompatible format[\s\S]*Try exporting again/],['too large',fileOf(backup([record('n','N')])+' '.repeat(5*1024*1024)),/Error: incompatible format[\s\S]*Check that you chose the right file/]
 ]){
  await pick(page,file);await title(page,'This file cannot be imported');
  const text=await words(page);assert(message.test(text)&&/Nothing has been changed/.test(text),what,text);
  await press(page,'Choose another file');await title(page,'Import a file');
 }
 await pick(page,fileOf(backup([record('n','N')],{formatVersion:2})));await title(page,'This file cannot be imported');
 assert(/newer version of the app/.test(await words(page))&&/Update this copy/.test(await words(page)),'a file from a newer version',await words(page));
 await press(page,'Close');await page.locator('.backup-body').waitFor({state:'detached'});assert(await stored(page)===before,'refused files should change nothing');

 const file=fileOf(backup([record('n','N'),record('m','M')]));
 await openWindow(page);await choose(page,file);await title(page,'Check the import');
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;let n=0;IDBObjectStore.prototype.put=function(...args){const request=put.apply(this,args);if(++n===2){IDBObjectStore.prototype.put=put;this.transaction.abort();}return request;};});
 await press(page,'Import 2 items');await page.locator('.backup-status.is-bad:not(:empty)').waitFor();
 assert(/nothing has been changed/.test(await words(page))&&await stored(page)===before,'a failed import should change nothing and say so',await stored(page));
 // Another tab saves something with a name that is in the file.
 await put(page,[record('other','n')]);
 await press(page,'Import 2 items');await page.locator('.backup-info.is-warning').waitFor();
 assert(/has been checked again/.test(await words(page))&&await stored(page)===before+' | other=n:2'&&await page.locator('.backup-items>div',{hasText:'“N”'}).locator('.backup-name input').inputValue()==='N (2)','a store that changed should be reviewed again',await words(page));
 await press(page,'Import 2 items');await title(page,'Import finished');
 assert(await stored(page)==='a=Mine:2 | m=M:2 | n=N (2):2 | other=n:2','then it should import',await stored(page));
 await done(at);
}

async function checkDelete(browser){
 const at=await open(browser,{url:address+'?board=a600-rev2a'}),{page}=at;
 await put(page,[record('a','Mine'),record('b','Other','a500-rev8a')]);
 await page.evaluate(async()=>{await PCBStorage.setPreference('pcbColour','black');localStorage.setItem('amiga-pcb-prowler:v1:preferences:old','{}');localStorage.setItem('another-app','kept');});
 await page.locator('#zoomIn').click();await viewSaved(page);
 await openWindow(page);await press(page,'Delete saved data');await title(page,'Delete saved data?');
 const text=await words(page);
 assert(/Saved circuits\s+2 sets on 2 boards\s+Repair projects\s+No projects\s/.test(text)&&/Settings/.test(text)&&/Board views/.test(text)&&/cannot be undone/.test(text)&&/may share the same storage/.test(text)&&/Close the app in any other tab/.test(text),'it should say what will go',text);
 const {data}=await exportFile(page,'Export first');assert(data.items.length===2,'Export first should save everything',data);
 await press(page,'Cancel');await closed(page);assert(await stored(page)==='a=Mine:2 | b=Other:2','Cancel should delete nothing');

 await openWindow(page);await press(page,'Delete saved data');await title(page,'Delete saved data?');
 await page.evaluate(()=>{const clear=IDBObjectStore.prototype.clear;IDBObjectStore.prototype.clear=function(){IDBObjectStore.prototype.clear=clear;this.transaction.abort();return clear.call(this);};});
 await press(page,'Delete everything');await page.locator('.backup-status.is-bad:not(:empty)').waitFor();
 assert(/could not be deleted/.test(await words(page))&&await stored(page)==='a=Mine:2 | b=Other:2','a failed deletion should delete nothing and say so');

 // Saves that are still waiting when everything goes must not put the old state back.
 await page.evaluate(()=>{scheduleBoardViewSave();schedulePreferenceSave('panelWidth',400);});
 await Promise.all([page.waitForEvent('load'),press(page,'Delete everything')]);
 await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a500-rev8a');await waitForApp(page,90000);
 const after=await page.evaluate(async()=>({search:location.search,settings:PCB_APP_SETTINGS.preferences,view:PCB_APP_SETTINGS.boardView,projects:(await PCBStorage.getAll('projects')).length,keys:Object.keys(localStorage),colour:document.querySelector('input[name=pcbColour]:checked').value}));
 assert(after.search===''&&same(after.settings,NO_SETTINGS)&&!after.view&&!after.projects&&same(after.keys,['another-app'])&&after.colour==='green','the app should start as new, on its default board',after);
 await page.locator('#zoomIn').click();await viewSaved(page);
 await done(at);
}

// One type at a time. Only deleting the settings, which hold the last board, starts the app as new.
async function checkDeleteTypes(browser){
 const at=await open(browser,{url:address+'?board=a600-rev2a'}),{page}=at;
 await put(page,[record('a','Mine'),record('b','Other','a500-rev8a')]);
 await page.evaluate(async()=>{await PCBStorage.setPreference('pcbColour','black');await PCBStorage.setPreference('lastBoardId','a600-rev2a');});
 await page.locator('#zoomIn').click();await viewSaved(page);
 const tick=(name,on)=>page.locator('.backup-types .backup-pick',{hasText:name}).locator('input').setChecked(on),remove=page.locator('.backup-actions .is-danger');
 const now=()=>page.evaluate(async()=>({board:PCB_BOARD.manifest.id,colour:PCB_APP_SETTINGS.preferences.pcbColour,view:JSON.stringify(PCB_APP_SETTINGS.boardView?.viewBox),projects:(await PCBStorage.getAll('projects')).length}));
 const only=async(names,board)=>{
  await openWindow(page);await press(page,'Delete saved data');await title(page,'Delete saved data?');
  assert(await page.locator('.backup-types input:checked').count()===4&&await remove.innerText()==='Delete everything','everything should be ticked to begin with');
  for(const name of ['Saved circuits','Repair projects','Settings','Board views'])await tick(name,false);
  assert(await remove.isDisabled(),'with nothing ticked there is nothing to delete');
  for(const name of names)await tick(name,true);
  await Promise.all([page.waitForEvent('load'),press(page,'Delete selected')]);await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,board);await waitForApp(page,90000);return now();
 };
 const view=JSON.stringify(await page.evaluate(async()=>(await PCBStorage.getBoardView('a600-rev2a')).viewBox));
 const project={id:'p',kind:'repairProject',boardId:'a600-rev2a',name:'P',revision:0,savedTraceIds:['a']},parts=()=>page.evaluate(async()=>(await PCBStorage.getAll('projectEvents')).length);
 await page.evaluate(project=>PCBStorage.saveProject(project,{events:[{id:'p:e1',projectId:'p',boardId:'a600-rev2a',type:'created',createdAt:'2026-12-20T10:00:00.000Z'}]}),project);
 let s=await only(['Repair projects'],'a600-rev2a');assert(s.projects===2&&!await parts()&&s.colour==='black'&&s.view===view,'only the projects should go',{s,view});
 await page.evaluate(project=>PCBStorage.saveProject(project,{events:[{id:'p:e1',projectId:'p',boardId:'a600-rev2a',type:'created',createdAt:'2026-12-20T10:00:00.000Z'}]}),project);
 s=await only(['Saved circuits'],'a600-rev2a');assert(s.projects===1&&await parts()===1&&s.colour==='black'&&s.view===view,'only the saved traces should go, and not a project that has them',{s,view});
 s=await only(['Repair projects'],'a600-rev2a');assert(!s.projects&&!await parts()&&s.colour==='black'&&s.view===view,'only the saved traces should go',{s,view});
 await put(page,[record('a','Mine')]);
 s=await only(['Board views'],'a600-rev2a');assert(s.projects===1&&s.colour==='black'&&s.view===undefined,'only the board views should go',s);
 await page.locator('#zoomIn').click();await viewSaved(page);
 s=await only(['Settings'],'a500-rev8a');const kept=await page.evaluate(async()=>!!(await PCBStorage.getBoardView('a600-rev2a')));
 assert(s.projects===1&&s.colour===undefined&&kept,'only the settings should go, and the app start on its default board',{s,kept});
 await done(at);
}

async function checkNoStorage(browser){
 const noDatabase=()=>Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined});
 let at=await open(browser,{before:noDatabase}),{page}=at;
 await page.evaluate(()=>PCBStorage.setPreference('pcbColour','white'));
 await openWindow(page);let text=await words(page);
 assert(/not storing data for the app/.test(text)&&!await page.locator('#backupDialog button',{hasText:/Export|Import/}).count(),'without a database it should say why there is no export or import',text);
 await press(page,'Delete saved data');await title(page,'Delete saved data?');text=await words(page);
 assert(/Settings/.test(text)&&/Board views/.test(text)&&!/Saved circuits/.test(text)&&!/Export first/.test(text),'only settings are there to delete',text);
 await Promise.all([page.waitForEvent('load'),press(page,'Delete everything')]);await waitForApp(page,90000);
 assert(await page.evaluate(()=>PCB_APP_SETTINGS.storage.mode)==='localStorage'&&same(await page.evaluate(()=>PCB_APP_SETTINGS.preferences),NO_SETTINGS),'the settings should be gone');
 await done(at);
 at=await open(browser,{before:()=>{for(const name of ['indexedDB','localStorage','sessionStorage'])Object.defineProperty(window,name,{configurable:true,get(){throw new Error('blocked');}});}});({page}=at);
 await openWindow(page);text=await words(page);
 assert(/not storing data for the app/.test(text)&&!/Delete/.test(text),'with nothing stored there is nothing to delete',text);
 await done(at);
}

async function checkPhone(browser,name){
 const at=await open(browser,{viewport:{width:390,height:700},hasTouch:true,...(name==='firefox'?{}:{isMobile:true})}),{page}=at;
 await put(page,Array.from({length:12},(_,i)=>record('r'+i,'A set with quite a long name, number '+i)));
 await page.locator('#settingsToggle').tap();await page.locator('#openBackup').tap();await title(page,'Save and Import');
 const fits=()=>page.evaluate(()=>{const d=document.getElementById('backupDialog'),r=d.getBoundingClientRect(),x=d.querySelector('.backup-icon').getBoundingClientRect();return {inside:r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight,sideways:d.scrollWidth>d.clientWidth,scrolls:d.scrollHeight>d.clientHeight,x:x.top>=r.top&&x.bottom<=r.bottom,buttons:(b=>b.top>=r.top&&b.bottom<=r.bottom)(d.querySelector('.backup-actions .is-primary').getBoundingClientRect())};});
 let f=await fits();assert(f.inside&&!f.sideways&&f.scrolls&&f.x&&f.buttons,'it should fit a phone, and scroll with the buttons in view',f);
 await page.locator('.backup-delete .is-danger').scrollIntoViewIfNeeded();f=await fits();assert(f.x,'the × should stay in view while it scrolls',f);
 await page.locator('#backupDialog').getByRole('button',{name:'Import a file'}).tap();await title(page,'Import a file');
 assert(await page.locator('#backupDialog input[type=file]').getAttribute('accept')===null,'a touch device should not filter the files');
 await page.locator('#backupDialog .backup-icon').first().tap();await closed(page);
 await done(at);
}

// A set saved in the app itself, exported in one browser, comes back in the other as it was.
async function checkTransfer(from,to,label){
 const url=address+'?board=a1200-rev2b';
 let at=await open(from,{url}),{page}=at;
 await page.evaluate(()=>{
  document.getElementById('multiSelect').click();
  for(const [part,pin] of [['CN9','4 (GREEN)'],['E259R','1 (IN)'],['U30','25 (IOG)']]){const pad=BOARD.pads.find(p=>p.name===part&&p.pinInfo===pin&&p.layer==='TOP');selectDot(pad.id,false,false,true);}
 });
 const shown=page=>page.evaluate(()=>selections.map(item=>item.line+' '+item.colour));
 const traces=await shown(page);assert(traces.length>1,'traces should be selected',traces);
 await page.locator('#savedTraces').click();await page.locator('.saved-row input').fill('Grün “video”');await page.keyboard.press('Enter');await page.locator('.saved-delete').waitFor();await page.keyboard.press('Escape');
 const all=page=>page.evaluate(async()=>(await PCBStorage.getAll('projects')).map(({schemaVersion,...r})=>JSON.stringify(Object.entries(r).sort())).sort());
 const sent=await all(page);await openWindow(page);const {file}=await exportFile(page);await done(at);
 at=await open(to,{url});({page}=at);
 await openWindow(page);await choose(page,file);await title(page,'Check the import');await press(page,'Import 1 item');await title(page,'Import finished');await press(page,'Done');
 assert(same(await all(page),sent),label+': the record should arrive as it was',{sent,got:await all(page)});
 await page.locator('#savedTraces').click();await page.locator('.saved-open',{hasText:'Grün “video”'}).click();
 assert(same(await shown(page),traces),label+': the same traces should be shown',await shown(page));
 await done(at);
}

(async()=>{
 const names=option('browsers','chromium,firefox').split(',').filter(Boolean);
 try{
  for(const name of names)if(!engines[name])throw new Error('Unknown browser: '+name);
  // The browsers are separate programs, so they are tested at the same time.
  const results=await Promise.allSettled(names.map(async name=>{
   const browser=await engines[name].launch();
   try{
    for(const check of [checkExport,checkSaveAs,checkImport,checkFailures,checkDelete,checkDeleteTypes,checkNoStorage,checkFirefoxLink])await check(browser,name);
    await checkPhone(browser,name);
    // With one browser asked for, the file goes to a second, separate storage area of that browser.
    const other=names.find(n=>n!==name)||name,second=await engines[other].launch();
    try{await checkTransfer(browser,second,name+' to '+other);}finally{await second.close();}
   }finally{await browser.close();}
   console.log(`Save and Import, ${name}, drawn as ${drawing}: PASS`);
  }));
  const failed=results.find(result=>result.status==='rejected');if(failed)throw failed.reason;
 }finally{fs.rmSync(work,{recursive:true,force:true});}
})().catch(error=>{console.error('Save and Import FAILED:',error.stack||error);process.exitCode=1;});
