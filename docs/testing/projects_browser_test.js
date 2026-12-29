'use strict';
// Repair projects (issue #282). Checks in a real browser, from disk, that:
// - the Projects window creates, opens and renames projects, and lists them by board, also those that cannot be opened;
// - an open project shows its strip and its tab, and is still open after a reload;
// - each board has its own open project, and opening one of another board changes to that board;
// - a trace that is picked shows Connection details, and Exit project puts the app back as it was;
// - saved traces are added to a project and taken out again, and are kept without it;
// - a project whose board data has changed says so, and says that its results may no longer be valid;
// - a change that the browser refuses stays on screen, can be tried again, and is not lost without asking;
// - a change made in another tab is never written over: the newer version is read and the change added to it;
// - deleting asks first, offers to export, takes only that project, and a failed one deletes nothing;
// - an exported project comes back whole, with its history and its saved circuits;
// - names are never read as HTML;
// - it works with the keyboard, on a phone, with the panel undocked, and when the browser stores no data.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,preferencesSaved,resizeWindow,drawing}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const A600='a600-rev2a',A500='a500-rev8a',address=pathToFileURL(path.join(root,'index.html')).href+'?board='+A600;
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);

async function open(browser,options={},before){
 const context=await boardContext(browser,{viewport:{width:1280,height:800},...options});if(before)await context.addInitScript(before);
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address,{waitUntil:'load'});await waitForApp(page,90000);return {context,page,errors};
}
async function done({context,errors}){assert(!errors.length,'page errors: '+errors.join('; '));await context.close();}
const title=(page,text)=>page.locator('#projectsTitle',{hasText:text}).waitFor();
const closed=page=>page.locator('#projectsDialog').waitFor({state:'hidden'});
const press=(page,name)=>page.locator('#projectsDialog').getByRole('button',{name,exact:true}).click();
async function openList(page){await page.locator('#projects').click();await title(page,'Projects');}
async function create(page,name,board){
 await press(page,'New project');await title(page,'New project');await page.locator('#projectsDialog input').fill(name);
 if(board)await page.locator('#projectsDialog select').selectOption(board);
}
// Each project in the window, under its board: its name, with (open), its problem, and which of its icons can be used.
const list=page=>page.evaluate(()=>[...document.querySelectorAll('.project-board,.project-row')].map(row=>row.matches('h3')?row.textContent:row.querySelector('b').textContent+(row.querySelector('.backup-chip')?' (open)':'')+[...row.querySelectorAll('.project-icons button:not(:disabled)')].map(b=>' '+b.title).join('')+(row.querySelector('.is-warning')?': '+row.querySelector('.is-warning').textContent:'')));
const state=page=>page.evaluate(()=>{
 const seen=id=>{const el=document.getElementById(id);return Boolean(el)&&el.getClientRects().length>0;};
 return {strip:seen('projectStrip')?document.querySelector('.project-name').textContent:'',tabs:seen('panelTabs'),heading:document.querySelector('#panelBar h2').getClientRects().length>0,
  body:seen('projectBody')?'project':seen('connectionBody')?'connection':'none',chosen:document.querySelector('#panelTabs [aria-selected=true]').textContent,on:document.getElementById('projects').classList.contains('is-on')};
});
const opened=(page,name)=>page.locator('.project-name b',{hasText:name}).waitFor();
const stored=(page,name='projects')=>page.evaluate(name=>PCBStorage.getAll(name),name);
const shown=(name,tab='project')=>({strip:'Project: '+name,tabs:true,heading:false,body:tab,chosen:tab==='project'?'Project':'Connection details',on:true});
const NONE={strip:'',tabs:false,heading:true,body:'connection',chosen:'Connection details',on:false};
const pickPad=page=>page.evaluate(()=>selectDot(BOARD.pads.find(p=>p.layer==='TOP'&&LINE_BY_ID[canonicalLineId(p.traceId)]).id,false,false,true));
const reload=async page=>{await page.reload({waitUntil:'load'});await waitForApp(page,90000);};

async function checkProjects(browser){
 const at=await open(browser),{page}=at;
 assert(same(await state(page),NONE),'without a project the panel should be as before',await state(page));
 await openList(page);assert(/No projects yet/.test(await page.locator('#projectsDialog').innerText()),'a new user should be told what projects are for');
 await create(page,'');assert(await page.locator('.backup-actions .is-primary').isDisabled(),'a project needs a name');
 await page.locator('#projectsDialog input').fill('<b>No green</b><img src=x onerror=alert(1)>');await page.keyboard.press('Enter');await closed(page);await opened(page,'No green');
 const name='<b>No green</b><img src=x onerror=alert(1)>';let s=await state(page);
 assert(same(s,shown(name)),'a new project should be open, with its tab in view',s);
 assert(!await page.locator('#projectStrip img,#projectBody img').count(),'a name should never be read as HTML');
 assert(await page.evaluate(()=>document.activeElement.id)==='projects','the focus should go back to the button');
 const [project]=await stored(page),[entry]=await stored(page,'projectEvents');
 assert(project.kind==='repairProject'&&project.boardId===A600&&project.revision===1&&project.schemaVersion===3&&project.boardFingerprint===await page.evaluate(id=>PCB_BOARD_FINGERPRINTS[id],A600)&&entry.type==='created'&&entry.projectId===project.id,'what is stored',{project,entry});
 assert(await page.locator('.project-note').count()===0,'the board data has not changed, so nothing should be said about it');

 await pickPad(page);assert(same(await state(page),shown(name,'connection')),'a trace that is picked should show its details',await state(page));
 await page.locator('#connectionTab').focus();await page.keyboard.press('ArrowRight');s=await state(page);
 assert(s.body==='project'&&await page.evaluate(()=>document.activeElement.id)==='projectTab','the arrow keys should change tab',s);
 await preferencesSaved(page,{panelTab:'project'});await reload(page);await opened(page,'No green');
 assert(same(await state(page),shown(name)),'the project and its tab should still be open after a reload',await state(page));

 // Rename: Enter saves it, the strip follows, and the history says so.
 await openList(page);await press(page,'Rename '+name);await title(page,'Rename project');await page.locator('#projectsDialog input').fill('Black screen');await page.keyboard.press('Enter');await title(page,'Projects');
 assert(same(await list(page),['Amiga 600 — Rev 2A','Black screen (open) Rename Delete'])&&(await state(page)).strip==='Project: Black screen','a new name',await list(page));
 const events=await stored(page,'projectEvents');assert(events.length===2&&events.some(e=>e.type==='renamed'&&e.details.name==='Black screen')&&(await stored(page))[0].revision===2,'the history should have the new name',events);

 // Another board: the app changes to it, and each board keeps its own open project.
 await create(page,'Keyboard',A500);
 await Promise.all([page.waitForEvent('load'),press(page,'Create and open')]);await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,A500);await waitForApp(page,90000);await opened(page,'Keyboard');
 assert(same(await state(page),shown('Keyboard')),'the other board should show its project',await state(page));
 assert(!/Keyboard|repairProject|project/i.test(page.url().split('index.html')[1]),'nothing about a project may be in the address',page.url());
 await openList(page);assert(same(await list(page),['Amiga 500 — Rev 8A','Keyboard (open) Rename Delete','Amiga 600 — Rev 2A','Black screen Open Rename Delete']),'the list of both boards',await list(page));
 await Promise.all([page.waitForEvent('load'),press(page,'Open Black screen')]);await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,A600);await waitForApp(page,90000);await opened(page,'Black screen');

 await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await page.locator('#projectStrip').waitFor({state:'hidden'});
 assert(same(await state(page),NONE)&&/You have left the project/.test(await page.locator('#boardMessage').innerText()),'Exit project should put the panel back',await state(page));
 const kept=await page.evaluate(async()=>Object.entries(await PCBStorage.getPreferences()).filter(([key])=>key.startsWith(PCBStorage.OPEN_PROJECT)).map(([key])=>key.slice(PCBStorage.OPEN_PROJECT.length)));
 assert(same(kept,[A500])&&(await stored(page)).length===2,'only the project of this board should be closed, and none deleted',kept);
 await reload(page);assert(same(await state(page),NONE),'it should stay closed after a reload',await state(page));
 await done(at);
}

async function checkChanges(browser){
 const at=await open(browser);let {page}=at;
 await openList(page);await create(page,'Sound');await press(page,'Create and open');await closed(page);
 const text=()=>page.locator('#projectsDialog').innerText(),traces=()=>page.locator('#projectTraces').innerText(),box=name=>page.locator('.backup-pick',{hasText:name}).locator('input');
 await page.locator('#projectTraces').click();await title(page,'Saved circuits in this project');assert(/No saved circuits on this board yet/.test(await text()),'with nothing to tick it should say so',await text());await press(page,'Done');await closed(page);
 await page.evaluate(async([here,other])=>{const items=[{rawLine:'LINE1',colour:0,saved:true,used:1},{rawLine:'LINE2',colour:1,saved:true,used:2}];
  for(const [id,name,boardId] of [['s1','Audio left',here],['s2','Audio right',here],['s3','Elsewhere',other]])await PCBStorage.put('projects',{id,kind:'savedTraces',boardId,name,createdAt:'2026-12-20T10:00:00.000Z',updatedAt:'2026-12-20T10:00:00.000Z',traces:{multiSelect:true,active:0,items:items.map(item=>({...item,dot:null,origin:null,home:null}))}});},[A600,A500]);
 await page.locator('#projectTraces').click();await title(page,'Saved circuits in this project');
 assert(await page.locator('.backup-pick').count()===2&&!/Elsewhere/.test(await text()),'only the sets of this board should be listed',await text());
 const linked=()=>page.evaluate(async()=>(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject').savedTraceIds.join(' '));
 const ticked=n=>page.locator('#projectTraces',{hasText:`(${n})`}).waitFor();
 await box('Audio left').check();await ticked(1);await box('Audio right').check();await ticked(2);assert(await linked()==='s1 s2','both should be saved at once',await linked());
 await box('Audio left').uncheck();await ticked(1);assert(await linked()==='s2'&&(await stored(page)).length===4,'a set that is taken out should be kept',await linked());

 await press(page,'Done');await closed(page);

 // The app's data for the board is not what it was when the project was made. That matters only to a net that was tested.
 await page.evaluate(async()=>{const r=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');await PCBStorage.put('projects',{...r,boardFingerprint:'1-0123456789abcdef'});});
 await reload(page);await opened(page,'Sound');assert(await page.locator('.project-note').count()===0,'with no test on a net that has changed, nothing should be said');
 await page.evaluate(async()=>{const r=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject'),net=PCBContinuity.create(BOARD).netOf(BOARD.pads.find(p=>p.traceId).id),padIds=[...net.pins.values()].slice(0,2).map(ids=>ids[0]);
  await PCBStorage.put('verifiedTraces',{id:r.id+':old',projectId:r.id,boardId:r.boardId,traceId:null,name:null,scope:'connection',padIds,result:'pass',note:'',testedAt:'2026-12-20T10:00:00.000Z',netFingerprint:'1-0123456789abcdef',withdrawnAt:null});});
 await reload(page);await opened(page,'Sound');await page.locator('#projectTab').click();const note=await page.locator('.project-note').innerText();
 assert(/board data in the app has changed/.test(note)&&/may no longer be valid/.test(note)&&/Nothing in the project has been altered or deleted/.test(note),'it should say what has changed and what it means',note);
 // Dismiss closes the note until the app is closed: a reload does not bring it back, and nothing is stored.
 const noteThere=()=>page.locator('.project-note').count(),noted=async()=>(await stored(page,'projectEvents')).filter(e=>e.type==='boardDataNoted').map(e=>e.details.boardFingerprint),dismiss=()=>page.locator('.project-note').getByRole('button',{name:'Dismiss'}).click();
 // As when the app is closed and opened again: a new page has no session of its own.
 const again=async()=>{const context=page.context();await page.close();page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>at.errors.push(e.message));await page.goto(address,{waitUntil:'load'});await waitForApp(page,90000);await opened(page,'Sound');};
 assert(!await page.locator('.project-note input').isChecked(),'the box should start empty');await dismiss();
 assert(!await noteThere()&&await page.evaluate(()=>document.activeElement.id)==='projectTraces','Dismiss should close the note and move the focus on');
 await reload(page);await opened(page,'Sound');assert(!await noteThere()&&!(await noted()).length,'the note should stay closed after a reload, with nothing in the project');
 await again();assert(await noteThere()===1,'the note should come back when the app is opened again');
 // With the box ticked it is in the project, so it stays closed until the data changes again.
 await page.locator('.project-note input').check();await dismiss();await page.locator('.project-state',{hasText:/^Saved$/}).waitFor();
 const now=await page.evaluate(id=>PCB_BOARD_FINGERPRINTS[id],A600);assert(!await noteThere()&&same(await noted(),[now]),'the choice should be in the history, with the data it is about',await noted());
 await again();assert(!await noteThere(),'the note should stay closed');
 await page.evaluate(async()=>{const e=(await PCBStorage.getAll('projectEvents')).find(e=>e.type==='boardDataNoted');await PCBStorage.put('projectEvents',{...e,details:{boardFingerprint:'1-fedcba9876543210'}});});
 await again();assert(await noteThere()===1&&!await page.locator('.project-note input').isChecked(),'another change of the data should show it again');
 await dismiss();assert(await page.evaluate(()=>sessionStorage.getItem('pcb-project-notes')!==null),'the session should know the note is closed');

 // Projects that cannot be opened are listed with the reason. One that is gone is not open any more.
 await page.evaluate(async id=>{
  const r=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');
  await PCBStorage.put('projects',{...r,id:'far',boardId:'a3000',name:'Far'});await PCBStorage.put('projects',{...r,id:'next',schemaVersion:99,name:'Next'});await PCBStorage.put('projects',{...r,id:'bad',savedTraceIds:null,name:'Bad'});
  await PCBStorage.setPreference(PCBStorage.OPEN_PROJECT+id,'gone');
 },A600);
 await openList(page);const rows=await list(page);
 assert(rows[0]==='Amiga 600 — Rev 2A'&&rows.at(-2)==='a3000'&&/^Far Rename Delete: This version of the app does not have this board/.test(rows.at(-1))&&rows.some(r=>/^Next Delete: Made by a newer version/.test(r))&&rows.some(r=>/^Bad Delete: .*damaged/.test(r)),'projects that cannot be opened',rows);
 await page.keyboard.press('Escape');await closed(page);
 await reload(page);const forgotten=await page.evaluate(async id=>{for(const end=Date.now()+15000;Date.now()<end;await new Promise(go=>setTimeout(go,50)))if(!(PCBStorage.OPEN_PROJECT+id in await PCBStorage.getPreferences()))return true;return false;},A600);
 assert(forgotten,'a project that is gone should be forgotten');
 assert(same(await state(page),NONE),'a project that is gone should not be open',await state(page));
 await page.evaluate(()=>{sessionStorage.setItem(PCBStorage.OPEN_TEST,'{}');return PCBStorage.deleteData(['projects']);});assert(await page.evaluate(()=>sessionStorage.getItem(PCBStorage.OPEN_TEST))===null,'nor of an open test');assert(await page.evaluate(()=>sessionStorage.getItem('pcb-project-notes'))===null,'deleting the projects should leave nothing of them in the session');
 await done(at);
}

// The next n writes of a project fail, as when the disk is full.
const refuse=(page,n=1)=>page.evaluate(n=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(value){if(this.name!=='projects'||!n)return put.apply(this,arguments);n--;const request=put.apply(this,arguments);this.transaction.abort();return request;};},n);
const strip=page=>page.evaluate(()=>{const el=document.getElementById('projectStrip'),action=[...el.querySelectorAll('button:not([hidden]):not(.backup-icon)')].map(b=>b.textContent).join();return el.querySelector('.project-state').textContent+(action?' ['+action+']':'')+(el.classList.contains('is-alert')?' !':'');});
const says=(page,text)=>page.locator('.project-state',{hasText:text}).waitFor();
const FAILED='Not saved: the browser refused to store the change. It is still on screen. [Try again] !',CHANGED='This project was changed in another tab. Your last change is not saved yet. [Load the newer version and add my change] !';
const history=async page=>(await stored(page,'projectEvents')).filter(e=>e.type==='renamed').map(e=>e.details.name).sort();
const project=async page=>(await stored(page)).find(r=>r.kind==='repairProject');
async function rename(page,from,to){await openList(page);await press(page,'Rename '+from);await title(page,'Rename project');await page.locator('#projectsDialog input').fill(to);await page.keyboard.press('Enter');await title(page,'Projects');}
const shut=async page=>{await page.keyboard.press('Escape');await closed(page);};
const warns=page=>page.evaluate(()=>{const event=new Event('beforeunload',{cancelable:true});window.dispatchEvent(event);return event.defaultPrevented;});

async function checkFailedSave(browser){
 const at=await open(browser),{page}=at;
 await openList(page);await create(page,'One');await press(page,'Create and open');await closed(page);assert(await strip(page)==='Saved'&&!await warns(page),'a new project is saved',await strip(page));
 await refuse(page);await rename(page,'One','Two');
 assert(/Not saved/.test(await page.locator('#projectsDialog .backup-status').innerText())&&(await list(page))[1].startsWith('Two (open)'),'the window should say that the new name is not saved, and show it',await list(page));
 await shut(page);assert(await strip(page)===FAILED&&(await state(page)).strip==='Project: Two'&&(await project(page)).name==='One'&&!(await history(page)).length,'the change should stay on screen, and only there',await strip(page));
 assert(await warns(page),'closing the page should ask first');
 const saveAgain=page.locator('#projectStrip').getByRole('button',{name:'Try again'});await saveAgain.focus();await saveAgain.click();await says(page,/^Saved$/);
 assert((await project(page)).name==='Two'&&same(await history(page),['Two'])&&!await warns(page)&&await page.evaluate(()=>document.activeElement.title)==='Exit project','Try again should save it once, and keep the focus in the strip',await history(page));

 // A later change saves the one before it too, each with its line in the history.
 await refuse(page);await rename(page,'Two','Three');await shut(page);await says(page,'Not saved');await rename(page,'Three','Four');await shut(page);await says(page,/^Saved$/);
 assert((await project(page)).name==='Four'&&same(await history(page),['Four','Three','Two']),'both changes should be saved',await history(page));

 // Leaving asks, for the × and for another board. Cancel keeps everything.
 await refuse(page,99);await rename(page,'Four','Five');await shut(page);await says(page,'Not saved');
 await page.locator('#boardSelect').selectOption(A500);await title(page,'Leave without saving?');await press(page,'Cancel');await closed(page);
 await page.waitForFunction(()=>BOARD.manifest.id===document.getElementById('boardSelect').value&&!document.getElementById('boardSelect').disabled);
 assert((await state(page)).strip==='Project: Five','Cancel should stay on the board, with the change',await state(page));
 await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await title(page,'Leave without saving?');await press(page,'Leave without saving');await page.locator('#projectStrip').waitFor({state:'hidden'});
 assert(/without saving the last change/.test(await page.locator('#boardMessage').innerText())&&!await warns(page)&&(await project(page)).name==='Four','leaving should drop only that change');
 await done(at);
}

async function checkTwoTabs(browser){
 const at=await open(browser),{page,context}=at;
 await openList(page);await create(page,'Shared');await press(page,'Create and open');await closed(page);
 // Another tab of the same browser. It needs only the storage service.
 const other=await context.newPage();await other.goto(address,{waitUntil:'load'});await waitForApp(other,90000);await opened(other,'Shared');
 await page.evaluate(async id=>{for(const n of [1,2])await PCBStorage.put('projects',{id:'s'+n,kind:'savedTraces',boardId:id,name:'Set '+n,traces:{multiSelect:true,active:0,items:[{rawLine:'LINE1',dot:null,origin:null,home:null,colour:0,saved:true,used:1}]}});},A600);
 const elsewhere=changes=>other.evaluate(async changes=>{const r=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');await PCBStorage.saveProject({...r,...changes});},changes);
 // This tab ticks a set in a window that was open before the other tab saved.
 await page.locator('#projectTraces').click();await title(page,'Saved circuits in this project');await elsewhere({name:'Named elsewhere',savedTraceIds:['s2']});
 await page.locator('.backup-pick',{hasText:'Set 1'}).locator('input').check();await page.locator('.backup-status.is-bad',{hasText:'another tab'}).waitFor();await press(page,'Done');await closed(page);
 assert(await strip(page)===CHANGED&&same((await project(page)).savedTraceIds,['s2'])&&(await project(page)).name==='Named elsewhere','the newer version should not be written over',[await strip(page),await project(page)]);
 await page.locator('#projectStrip').getByRole('button',{name:'Load the newer version'}).click();await says(page,/^Saved$/);
 assert(same((await project(page)).savedTraceIds,['s1','s2'])&&(await state(page)).strip==='Project: Named elsewhere','both changes should be there',await project(page));
 // With nothing to save, coming back to the tab shows what the other one did, without a word.
 await elsewhere({name:'Later'});await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await opened(page,'Later');assert(await strip(page)==='Saved','nothing is wrong here',await strip(page));
 // A click that brings the user back to the window reads the project again. The button must still get that click.
 await elsewhere({name:'Latest'});await page.locator('#projectTraces').hover();await page.mouse.down();await page.evaluate(()=>window.dispatchEvent(new Event('focus')));await opened(page,'Latest');await page.mouse.up();
 await title(page,'Saved circuits in this project');await press(page,'Done');await closed(page);assert(await page.evaluate(()=>document.activeElement.id)==='projectTraces','the focus should go back to the button');
 // The other tab deletes the project while this one has a window open on it.
 await page.locator('#projectTraces').click();await title(page,'Saved circuits in this project');await other.evaluate(async()=>PCBStorage.deleteProject((await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject').id));
 await page.locator('.backup-pick',{hasText:'Set 1'}).locator('input').uncheck();await page.locator('.backup-status.is-bad',{hasText:'deleted in another tab'}).waitFor();await press(page,'Done');await closed(page);
 assert(/^This project was deleted in another tab, .* !$/.test(await strip(page))&&!await project(page),'a deleted project should not come back',await strip(page));
 await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await title(page,'Leave without saving?');await press(page,'Leave without saving');await page.locator('#projectStrip').waitFor({state:'hidden'});
 await done(at);
}

async function checkDelete(browser){
 // No Save window, so that a file is an ordinary download.
 const at=await open(browser,{},()=>{delete window.showSaveFilePicker;}),{page}=at;
 const text=()=>page.locator('#projectsDialog').innerText(),backup=(name,exact=true)=>page.locator('#backupDialog').getByRole('button',{name,exact}).click();
 const exported=async()=>{const waiting=page.waitForEvent('download');await press(page,'Export first');const file=await (await waiting).path();await page.locator('#projectsDialog .backup-status:not(:empty)').waitFor();return JSON.parse(fs.readFileSync(file,'utf8'));};
 const ids=async name=>(await stored(page,name)).map(r=>r.name||r.projectId).sort();
 await openList(page);await create(page,'Two');await press(page,'Create and open');await closed(page);await openList(page);await create(page,'One');await press(page,'Create and open');await closed(page);await opened(page,'One');
 await page.evaluate(async id=>{
  const set={kind:'savedTraces',traces:{multiSelect:true,active:0,items:[{rawLine:'LINE1',dot:null,origin:null,home:null,colour:0,saved:true,used:1}]}},two=(await PCBStorage.getAll('projects')).find(r=>r.name==='Two');
  for(const r of [{...set,id:'s1',boardId:id,name:'Audio'},{...set,id:'s2',boardId:id,name:'Not in it'},{...set,id:'s3',boardId:'a3000',name:'Far audio'},{...two,id:'far',boardId:'a3000',name:'Far',savedTraceIds:['s3']},{...two,id:'next',schemaVersion:99,name:'Next'}])await PCBStorage.put('projects',r);
 },A600);
 await page.locator('#projectTraces').click();await title(page,'Saved circuits in this project');await page.locator('.backup-pick',{hasText:'Audio'}).locator('input').check();await page.locator('#projectTraces',{hasText:'(1)'}).waitFor();await press(page,'Done');await closed(page);
 const before=await ids('projects');

 await openList(page);await press(page,'Delete One');await title(page,'Delete this project?');
 assert(/^One, with everything recorded in it/m.test(await text())&&/cannot be undone/.test(await text())&&/Saved circuits added to it are kept/.test(await text())&&await page.evaluate(()=>document.activeElement.id)==='projectsTitle','it should say what will go, with the focus on no button',await text());
 const file=await exported();assert(same(file.items.map(i=>i.name).sort(),['Audio','One'])&&file.items.find(i=>i.name==='One').history.length===1,'the file should have the project, with its history and its circuits',file);
 await press(page,'Cancel');await title(page,'Projects');assert(same(await ids('projects'),before),'Cancel should delete nothing');
 // The browser refuses.
 await press(page,'Delete One');await title(page,'Delete this project?');
 await page.evaluate(()=>{const remove=IDBObjectStore.prototype.delete;IDBObjectStore.prototype.delete=function(){IDBObjectStore.prototype.delete=remove;const request=remove.apply(this,arguments);this.transaction.abort();return request;};});
 await press(page,'Delete project');await page.locator('#projectsDialog .backup-status.is-bad',{hasText:'could not be deleted'}).waitFor();
 assert(same(await ids('projects'),before)&&(await ids('projectEvents')).length===2&&(await state(page)).strip==='Project: One','a failed deletion should delete nothing',await ids('projects'));
 await press(page,'Delete project');await title(page,'Projects');
 assert(/“One” was deleted\./.test(await text())&&!(await list(page)).some(row=>row.startsWith('One')),'the list should say so',await text());
 assert(same(await ids('projects'),before.filter(name=>name!=='One'))&&(await ids('projectEvents')).length===1&&!await page.evaluate(async id=>PCBStorage.OPEN_PROJECT+id in await PCBStorage.getPreferences(),A600),'only that project should go, with its history',[await ids('projects'),await ids('projectEvents')]);
 assert(same(await state(page),NONE),'no project should be open now',await state(page));

 // Projects that cannot be opened: one can still be exported, and the other can only be deleted.
 await press(page,'Delete Far');await title(page,'Delete this project?');assert(same((await exported()).items.map(i=>i.name).sort(),['Far','Far audio']),'a project of a board that is not here');await press(page,'Cancel');await title(page,'Projects');
 await press(page,'Delete Next');await title(page,'Delete this project?');assert(/cannot export it/.test(await text())&&!await page.locator('#projectsDialog').getByRole('button',{name:'Export first'}).count(),'it should not offer what it cannot do',await text());
 await press(page,'Delete project');await title(page,'Projects');assert(!(await ids('projects')).includes('Next'),'it should be deleted');await shut(page);

 // The file brings the project back, and importing it again over a changed one shows at once.
 const load=async button=>{
  await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();await backup('Import a file');const chooser=page.waitForEvent('filechooser');await backup('Choose a file');
  await (await chooser).setFiles({name:'one.pcbproj',mimeType:'application/octet-stream',buffer:Buffer.from(JSON.stringify(file))});await page.locator('#backupTitle',{hasText:'Check the import'}).waitFor();
  if(button)await page.locator('#backupDialog .backup-choices label',{hasText:button}).click();
  await backup(/^Import \d/,false);await page.locator('#backupTitle',{hasText:'Import finished'}).waitFor();await backup('Done');await page.locator('#backupDialog').waitFor({state:'hidden'});
 };
 await load();await openList(page);await press(page,'Open One');await closed(page);await opened(page,'One');await page.locator('#projectTraces',{hasText:'(1)'}).waitFor();
 assert((await ids('projectEvents')).length===2,'its history should be back',await ids('projectEvents'));
 await rename(page,'One','Changed');await shut(page);await opened(page,'Changed');await load('Replace board version');await opened(page,'One');
 assert(await strip(page)==='Saved'&&!await history(page).then(names=>names.length),'the open project should show what was imported',await strip(page));
 await done(at);
}

async function checkNoStorage(browser){
 const at=await open(browser,{},()=>Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined})),{page}=at;
 await openList(page);const text=await page.locator('#projectsDialog').innerText();
 assert(/not storing data for the app/.test(text)&&/projects and saved circuits cannot be kept/.test(text)&&!await page.locator('#projectsDialog [title="New project"]').count(),'without a database it should say so and offer nothing',text);
 await press(page,'Close');await closed(page);assert(same(await state(page),NONE),'nothing should be open');
 await done(at);
}

// The window, the strip and the tabs on a phone, then the panel undocked in a wide window.
async function checkSizes(browser,engine){
 let at=await open(browser,{viewport:{width:360,height:740},hasTouch:true,...(engine==='chromium'?{isMobile:true}:{})}),{page}=at;
 const inside=selector=>page.evaluate(selector=>[...document.querySelectorAll(selector)].every(el=>{const r=el.getBoundingClientRect();return r.width>0&&r.left>=0&&r.right<=innerWidth;})&&document.documentElement.scrollWidth<=innerWidth,selector);
 const name='A project with quite a long name, for a narrow telephone';
 await page.locator('#projects').tap();await title(page,'Projects');await create(page,name);assert(await inside('#projectsDialog,#projectsDialog input,#projectsDialog select'),'the window should fit a phone');
 await press(page,'Create and open');await closed(page);
 assert(await inside('#projectStrip button:not([hidden]),#panelTabs button,#savedTraces,#panelUndock,#projectTraces'),'the strip and tabs should fit a phone');
 await refuse(page);await rename(page,name,'Short');assert(await inside('.project-row,.project-icons button'),'the list and its icons should fit a phone');await shut(page);await says(page,'Not saved');assert(await inside('#projectStrip,.project-state,#projectStrip button:not([hidden])'),'a failed save should fit a phone');
 await done(at);
 at=await open(browser);({page}=at);
 await openList(page);await create(page,'Floating');await press(page,'Create and open');await closed(page);await page.locator('#panelUndock').click();
 let s=await state(page);assert(s.body==='project'&&await page.locator('main.panel-floating').count()===1,'the tab should stay when the panel is undocked',s);
 await page.locator('#connectionTab').click();s=await state(page);assert(s.body==='connection','the tabs should work in an undocked panel',s);
 // One row for the toolbar down to where the panel goes under the board, with the new icon in it.
 for(const width of [901,960,1024,1101,1161,1280]){
  await resizeWindow(page,{width,height:800});
  const rows=await page.evaluate(()=>{const boxes=[...document.querySelectorAll('#toolbar>*')].map(e=>e.getBoundingClientRect()).filter(r=>r.width);return Math.max(...boxes.map(r=>r.top))<Math.min(...boxes.map(r=>r.bottom));});
  assert(rows,`the toolbar should be on one row at ${width} px`);
 }
 await done(at);
}

(async()=>{
 // --part=<names> runs only those checks, for work on one of them.
 const results=[],part=option('part','');
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  for(const [label,check] of [['projects',checkProjects],['changes',checkChanges],['failed save',checkFailedSave],['two tabs',checkTwoTabs],['delete',checkDelete],['no storage',checkNoStorage],['sizes',b=>checkSizes(b,name)]].filter(([label])=>!part||part.split(',').includes(label))){
   const browser=await engines[name].launch({headless:true}),start=Date.now();
   try{await check(browser);}catch(error){error.message=name+', '+label+': '+error.message;throw error;}finally{await browser.close();}
   if(process.env.STEPS)console.error(name+' '+label+' '+(Date.now()-start)+' ms');
  }
  results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results}));
})().catch(error=>{console.error('Projects browser test FAILED:',error.stack||error);process.exitCode=1;});
