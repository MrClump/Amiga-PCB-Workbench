'use strict';
// Repair projects (issue #282). Checks in a real browser, from disk, that:
// - the Projects window creates, opens and renames projects, and lists them by board, also those that cannot be opened;
// - an open project shows its strip and its tab, and is still open after a reload;
// - each board has its own open project, and opening one of another board changes to that board;
// - a trace that is picked shows Connection details, and Exit project puts the app back as it was;
// - saved traces are added to a project and taken out again, and are kept without it;
// - a project whose board data has changed says so, and says that its results may no longer be valid;
// - a change that another tab got in before, or that the browser refuses, saves nothing and says so;
// - names are never read as HTML;
// - it works with the keyboard, on a phone, with the panel undocked, and when the browser stores no data.
const path=require('node:path');const {pathToFileURL}=require('node:url');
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
 assert(project.kind==='repairProject'&&project.boardId===A600&&project.revision===1&&project.schemaVersion===1&&project.boardFingerprint===await page.evaluate(id=>PCB_BOARD_FINGERPRINTS[id],A600)&&entry.type==='created'&&entry.projectId===project.id,'what is stored',{project,entry});
 assert(await page.locator('.project-note').count()===0,'the board data has not changed, so nothing should be said about it');

 await pickPad(page);assert(same(await state(page),shown(name,'connection')),'a trace that is picked should show its details',await state(page));
 await page.locator('#connectionTab').focus();await page.keyboard.press('ArrowRight');s=await state(page);
 assert(s.body==='project'&&await page.evaluate(()=>document.activeElement.id)==='projectTab','the arrow keys should change tab',s);
 await preferencesSaved(page,{panelTab:'project'});await reload(page);await opened(page,'No green');
 assert(same(await state(page),shown(name)),'the project and its tab should still be open after a reload',await state(page));

 // Rename: Enter saves it, the strip follows, and the history says so.
 await openList(page);await press(page,'Rename '+name);await title(page,'Rename project');await page.locator('#projectsDialog input').fill('Black screen');await page.keyboard.press('Enter');await title(page,'Projects');
 assert(same(await list(page),['Amiga 600 — Rev 2A','Black screen (open) Rename'])&&(await state(page)).strip==='Project: Black screen','a new name',await list(page));
 const events=await stored(page,'projectEvents');assert(events.length===2&&events.some(e=>e.type==='renamed'&&e.details.name==='Black screen')&&(await stored(page))[0].revision===2,'the history should have the new name',events);

 // Another board: the app changes to it, and each board keeps its own open project.
 await create(page,'Keyboard',A500);
 await Promise.all([page.waitForEvent('load'),press(page,'Create and open')]);await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,A500);await waitForApp(page,90000);await opened(page,'Keyboard');
 assert(same(await state(page),shown('Keyboard')),'the other board should show its project',await state(page));
 assert(!/Keyboard|repairProject|project/i.test(page.url().split('index.html')[1]),'nothing about a project may be in the address',page.url());
 await openList(page);assert(same(await list(page),['Amiga 500 — Rev 8A','Keyboard (open) Rename','Amiga 600 — Rev 2A','Black screen Open Rename']),'the list of both boards',await list(page));
 await Promise.all([page.waitForEvent('load'),press(page,'Open Black screen')]);await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,A600);await waitForApp(page,90000);await opened(page,'Black screen');

 await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await page.locator('#projectStrip').waitFor({state:'hidden'});
 assert(same(await state(page),NONE)&&/You have left the project/.test(await page.locator('#boardMessage').innerText()),'Exit project should put the panel back',await state(page));
 const kept=await page.evaluate(async()=>Object.entries(await PCBStorage.getPreferences()).filter(([key])=>key.startsWith(PCBStorage.OPEN_PROJECT)).map(([key])=>key.slice(PCBStorage.OPEN_PROJECT.length)));
 assert(same(kept,[A500])&&(await stored(page)).length===2,'only the project of this board should be closed, and none deleted',kept);
 await reload(page);assert(same(await state(page),NONE),'it should stay closed after a reload',await state(page));
 await done(at);
}

async function checkChanges(browser){
 const at=await open(browser),{page}=at;
 await openList(page);await create(page,'Sound');await press(page,'Create and open');await closed(page);
 const text=()=>page.locator('#projectsDialog').innerText(),traces=()=>page.locator('#projectTraces').innerText(),box=name=>page.locator('.backup-pick',{hasText:name}).locator('input');
 await page.locator('#projectTraces').click();await title(page,'Saved traces in this project');assert(/No saved traces on this board yet/.test(await text()),'with nothing to tick it should say so',await text());await press(page,'Done');await closed(page);
 await page.evaluate(async([here,other])=>{const items=[{rawLine:'LINE1',colour:0,saved:true,used:1},{rawLine:'LINE2',colour:1,saved:true,used:2}];
  for(const [id,name,boardId] of [['s1','Audio left',here],['s2','Audio right',here],['s3','Elsewhere',other]])await PCBStorage.put('projects',{id,kind:'savedTraces',boardId,name,createdAt:'2026-12-20T10:00:00.000Z',updatedAt:'2026-12-20T10:00:00.000Z',traces:{multiSelect:true,active:0,items:items.map(item=>({...item,dot:null,origin:null,home:null}))}});},[A600,A500]);
 await page.locator('#projectTraces').click();await title(page,'Saved traces in this project');
 assert(await page.locator('.backup-pick').count()===2&&!/Elsewhere/.test(await text()),'only the sets of this board should be listed',await text());
 const linked=()=>page.evaluate(async()=>(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject').savedTraceIds.join(' '));
 const ticked=n=>page.locator('#projectTraces',{hasText:`(${n})`}).waitFor();
 await box('Audio left').check();await ticked(1);await box('Audio right').check();await ticked(2);assert(await linked()==='s1 s2','both should be saved at once',await linked());
 await box('Audio left').uncheck();await ticked(1);assert(await linked()==='s2'&&(await stored(page)).length===4,'a set that is taken out should be kept',await linked());

 // The browser refuses to write, then another tab gets in first. Neither saves anything, and the window says why.
 await page.evaluate(()=>{const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(){IDBObjectStore.prototype.put=put;this.transaction.abort();return put.apply(this,arguments);};});
 await box('Audio left').click();await page.locator('.backup-status.is-bad:not(:empty)').waitFor();
 assert(/could not be saved/.test(await text())&&!await box('Audio left').isChecked()&&await linked()==='s2','a failed save should say so and change nothing',await text());
 await page.evaluate(async()=>{const r=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');await PCBStorage.saveProject({...r,name:'Sound, other tab'});});
 await box('Audio left').click();await page.locator('.backup-status.is-bad',{hasText:'another tab'}).waitFor();await opened(page,'Sound, other tab');
 assert(await linked()==='s2'&&!await box('Audio left').isChecked(),'a change made elsewhere should not be written over',await linked());
 await box('Audio left').check();await ticked(2);await press(page,'Done');await closed(page);

 // The app's data for the board is not what it was when the project was made.
 await page.evaluate(async()=>{const r=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');await PCBStorage.put('projects',{...r,boardFingerprint:'1-0123456789abcdef'});});
 await page.locator('#projectTab').click();const note=await page.locator('.project-note').innerText();
 assert(/board data in the app has changed/.test(note)&&/may no longer be valid/.test(note)&&/Nothing in the project has been altered or deleted/.test(note),'it should say what has changed and what it means',note);

 // Projects that cannot be opened are listed with the reason. One that is gone is not open any more.
 await page.evaluate(async id=>{
  const r=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');
  await PCBStorage.put('projects',{...r,id:'far',boardId:'a3000',name:'Far'});await PCBStorage.put('projects',{...r,id:'next',schemaVersion:99,name:'Next'});await PCBStorage.put('projects',{...r,id:'bad',savedTraceIds:null,name:'Bad'});
  await PCBStorage.setPreference(PCBStorage.OPEN_PROJECT+id,'gone');
 },A600);
 await openList(page);const rows=await list(page);
 assert(rows[0]==='Amiga 600 — Rev 2A'&&rows.at(-2)==='a3000'&&/^Far Rename: This version of the app does not have this board/.test(rows.at(-1))&&rows.some(r=>/^Next: Made by a newer version/.test(r))&&rows.some(r=>/^Bad: .*damaged/.test(r)),'projects that cannot be opened',rows);
 await page.keyboard.press('Escape');await closed(page);
 await reload(page);const forgotten=await page.evaluate(async id=>{for(const end=Date.now()+15000;Date.now()<end;await new Promise(go=>setTimeout(go,50)))if(!(PCBStorage.OPEN_PROJECT+id in await PCBStorage.getPreferences()))return true;return false;},A600);
 assert(forgotten,'a project that is gone should be forgotten');
 assert(same(await state(page),NONE),'a project that is gone should not be open',await state(page));
 await done(at);
}

async function checkNoStorage(browser){
 const at=await open(browser,{},()=>Object.defineProperty(window,'indexedDB',{configurable:true,value:undefined})),{page}=at;
 await openList(page);const text=await page.locator('#projectsDialog').innerText();
 assert(/not storing data for the app/.test(text)&&/projects and saved traces cannot be kept/.test(text)&&!/New project/.test(text),'without a database it should say so and offer nothing',text);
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
 assert(await inside('#projectStrip button,#panelTabs button,#savedTraces,#panelUndock,#projectTraces'),'the strip and tabs should fit a phone');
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
 const results=[];
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  for(const [label,check] of [['projects',checkProjects],['changes',checkChanges],['no storage',checkNoStorage],['sizes',b=>checkSizes(b,name)]]){
   const browser=await engines[name].launch({headless:true}),start=Date.now();
   try{await check(browser);}catch(error){error.message=name+', '+label+': '+error.message;throw error;}finally{await browser.close();}
   if(process.env.STEPS)console.error(name+' '+label+' '+(Date.now()-start)+' ms');
  }
  results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results}));
})().catch(error=>{console.error('Projects browser test FAILED:',error.stack||error);process.exitCode=1;});
