#!/usr/bin/env node
'use strict';
// Takes the README's screenshots (issue #162) from the app in this working tree, opened from disk
// in Chromium, and writes them to assets/readme/. Run it again whenever the interface changes:
//   node scripts/capture_readme_screenshots.js [--out=<directory>] [--only=<start of names>]
// The pictures of projects, continuity tests and backups (issue #283) use made-up projects and tests.
// It needs the development dependencies (npm ci) and Playwright's Chromium. The app itself does not
// use this script. Check every picture by eye before committing it; the captions are in README.md.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {chooseColour,boardContext,waitForApp,showSide,switchBoard}=require('../docs/testing/ui_helpers.js');
const h=require('../docs/testing/guided_test_helpers.js');

const root=path.resolve(__dirname,'..');
const only=(process.argv.find(a=>a.startsWith('--only='))||'').slice(7);
const out=path.resolve((process.argv.find(a=>a.startsWith('--out='))||'').slice(6)||path.join(root,'assets','readme'));
const FULL=10/9; // whole-window pictures: a 1440-pixel-wide window saved 1600 pixels wide
const settle=page=>page.waitForTimeout(600); // longer than the viewport's moving state and the batched redraws

// Every picture starts from a new browser profile, so no saved view or preference carries over.
async function openBoard(browser,board,{width,height,scale=1}){
 const context=await boardContext(browser,{viewport:{width,height},deviceScaleFactor:scale});
 const page=await context.newPage();
 await page.goto(pathToFileURL(path.join(root,'index.html')).href);
 await waitForApp(page);
 if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==board)await switchBoard(page,board);
 return page;
}
async function searchAndSelect(page,text,dot){
 await page.locator('#search').fill(text);
 await page.locator(`#searchResults button[data-dot="${dot}"]`).click();
 await settle(page);
}
// Selecting a search result zooms in close; zoom out about the same point to show the neighbouring chips.
async function zoomOut(page,clicks=5){
 for(let i=0;i<clicks;i++)await page.locator('#zoomOut').click();
 await settle(page);
}
async function save(page,name,options={}){
 await settle(page);
 // The selected pad pulses. Hold it halfway, where it stands out most, so every run looks the same.
 await page.evaluate(()=>{for(const a of document.getAnimations()){a.pause();a.currentTime=a.effect.getComputedTiming().duration/2;}});
 await page.screenshot({path:path.join(out,name),...options});
 await page.context().close();
 console.log(`Wrote ${name}`);
}

const pictures={
 // The whole A1200 with the CCK net traced from U4 pin 10, and the opposite side shown.
 async 'a1200-overview.png'(browser,name){
  const page=await openBoard(browser,'a1200-rev1d1',{width:1440,height:720,scale:FULL});
  await page.locator('#showOppositeSide').check({force:true});
  await searchAndSelect(page,'cck','click_TOP_6180');
  await page.locator('#fit').click();
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // The open results list for /cas, close up.
 async 'a500-search.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1490,height:900,scale:2});
  await page.locator('#search').fill('/cas');
  const board=await page.locator('#boardSelect').boundingBox();
  await save(page,name,{clip:{x:Math.round(board.x)-10,y:0,width:750,height:550}});
 },
 // The tooltip and net preview for U16 pin 14, close up, with nothing selected.
 async 'a500-pad-tooltip.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1440,height:900,scale:2});
  await searchAndSelect(page,'U16','click_TOP_698');
  await zoomOut(page);
  await page.locator('#clearTrace').click();
  const {x,y}=await page.evaluate(()=>testArt.centre('click_TOP_698'));
  await page.mouse.move(x,y,{steps:3});
  await page.locator('#padTooltip').waitFor({state:'visible'});
  await save(page,name,{clip:{x:Math.round(x)-360,y:Math.round(y)-200,width:720,height:400}});
 },
 // The /CAS net traced from U16 pin 17, zoomed out to show the RAM bank.
 async 'a500-net-trace.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1440,height:900,scale:FULL});
  await searchAndSelect(page,'/cas','click_TOP_695');
  await zoomOut(page);
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // Four nets chosen with "Select several traces", the last one in the panel.
 async 'a500-several-traces.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1440,height:900,scale:FULL});
  await page.locator('#multiSelect').click();
  // One pad of each trace, given to the app's own selection so that no other pad can be in the way.
  await page.evaluate(()=>{for(const [line,part] of [['LINE471','U1'],['LINE190','U2'],['LINE314','U7'],['LINE401','U4']])selectDot(PADS_BY_LINE.get(line).find(pad=>pad.name===part).id,false,false,true);});
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // The whole CD32 Rev 4.1 bottom side in black.
 async 'cd32-bottom-black.png'(browser,name){
  const page=await openBoard(browser,'cd32-rev4-1',{width:1440,height:900,scale:FULL});
  await chooseColour(page,'black');
  await showSide(page,'BOT');
  await page.locator('#fit').click();
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // The top of the A1200's data-quality report, in its window.
 async 'a1200-data-quality.png'(browser,name){
  const page=await openBoard(browser,'a1200-rev1d1',{width:1440,height:670,scale:FULL});
  await page.locator('#settingsToggle').click();await page.locator('#qualityReportLink').click();
  await page.locator('#report .summary').waitFor();await page.mouse.move(0,0);
  await save(page,name);
 }
};

// --- Repair projects, continuity tests and backups (issues #280, #282 and #283) ---
const A600='a600-rev2a',BOARD_SIZE={width:1440,height:900,scale:FULL},PANEL={width:1280,height:1200,scale:1.5},TAB={width:1280,height:860,scale:1.5},WINDOW={width:1280,height:860,scale:1.5};
// Made-up projects, saved circuits and tests. make(rules, nets) gives the tests; nets are the board's ordinary ones.
async function demo(page,{tests=true}={}){
 await page.evaluate(async tests=>{
  const at=(day,time)=>`2026-12-${day}T${time}:00.000Z`,rules=PCBContinuity.create(BOARD),nets=new Map();
  for(const {id} of BOARD.pads){const net=rules.netOf(id);if(net&&!net.large&&net.pins.size>1)nets.set(net.id,[...net.pins.values()].map(ids=>ids[0]));}
  const all=[...nets.values()],onCn=name=>all.find(pads=>pads.some(id=>id===name));
  const circuit=(id,name,n,day)=>({id,kind:'savedTraces',boardId:BOARD.manifest.id,name,createdAt:at(day,'18:00'),updatedAt:at(day,'18:00'),traces:{multiSelect:true,active:0,items:Array.from({length:n},(_,i)=>({rawLine:'LINE'+(i+40),dot:null,origin:null,home:null,colour:i,saved:true,used:i}))}});
  for(const record of [circuit('s1','Video output',4,'12'),circuit('s2','Floppy data lines',6,'14'),circuit('s3','Keyboard clock and data',2,'19')])await PCBStorage.put('projects',record);
  const project=(id,name,boardId,day,saved=[])=>({id,kind:'repairProject',schemaVersion:2,revision:0,boardId,name,createdAt:at('10','09:00'),updatedAt:at(day,'20:15'),savedTraceIds:saved,history:[],boardFingerprint:PCB_BOARD_FINGERPRINTS[boardId],tests:[],unsavedTests:[],probes:[]});
  for(const record of [project('p1','Dad\u2019s A600: no video',BOARD.manifest.id,'21',['s1','s2']),project('p2','Spare A600 from the loft',BOARD.manifest.id,'15'),project('p3','Club A1200: floppy fault','a1200-rev2b','18'),project('p4','CD32: no sound','cd32-rev3','08')])await PCBStorage.saveProject(record);
  if(!tests)return;
  const made=[],add=(results,day,time,more={})=>{for(const one of results)made.push({id:'t'+made.length,name:null,note:'',testedAt:at(day,time),withdrawnAt:null,...one,...more});};
  all.filter(pads=>pads.length>2).slice(0,70).forEach((pads,n)=>add(rules.results({start:pads[0],good:pads.slice(1)}),'20','10:'+String(n%60).padStart(2,'0')));
  const [a,b,c]=all.filter(pads=>pads.length===4).slice(-3);
  add(rules.results({start:a[0],bad:[a[2]]}),'21','19:05',{note:'Reads open from the pin to the resistor.\nCorrosion near the via: clean it and test again.'});
  add(rules.results({start:b[0],good:b.slice(1)}),'21','19:20',{name:'Video sync'});
  add(rules.results({start:c[0],good:c.slice(1)}),'21','19:40');
  const record=(await PCBStorage.getAll('projects')).find(one=>one.id==='p1');await PCBStorage.saveProject(record,{tests:PCBBackupFormat.storedParts(record,made)});
 },tests);
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);
}
async function openProject(page){
 await page.locator('#projects').click();await page.locator('#projectsDialog').getByRole('button',{name:/^Open Dad/}).click();
 await page.locator('.project-name b',{hasText:'Dad'}).waitFor();await settle(page);
}
// A board with the demo project open.
async function withProject(browser,size,options){
 const page=await openBoard(browser,A600,size);await demo(page,options);await openProject(page);return page;
}
// A test of a net with four pads that has no saved test.
async function startTest(page){
 const pad=await page.evaluate(()=>{const rules=PCBContinuity.create(BOARD);const seen=new Map();for(const {id} of BOARD.pads){const net=rules.netOf(id);if(net&&!net.large&&net.pins.size===4)seen.set(net.id,id);}return [...seen.values()][0];});
 await h.select(page,pad);await h.begin(page);await h.settle(page);
}
async function element(page,selector,name){
 await settle(page);await page.evaluate(()=>{for(const a of document.getAnimations()){a.pause();a.currentTime=a.effect.getComputedTiming().duration/2;}});
 await page.locator(selector).first().screenshot({path:path.join(out,name)});await page.context().close();console.log(`Wrote ${name}`);
}
const dialog=(page,id)=>page.locator(id);

Object.assign(pictures,{
 async 'projects-list.png'(browser,name){
  const page=await openBoard(browser,A600,WINDOW);await demo(page,{tests:false});await page.locator('#projects').click();await dialog(page,'#projectsDialog').waitFor();await element(page,'#projectsDialog',name);
 },
 async 'projects-new.png'(browser,name){
  const page=await openBoard(browser,A600,WINDOW);await demo(page,{tests:false});await page.locator('#projects').click();await page.locator('#projectsDialog').getByRole('button',{name:'New project',exact:true}).click();await page.locator('#projectsDialog input').fill('A600 recap check');await element(page,'#projectsDialog',name);
 },
 async 'projects-tab.png'(browser,name){
  const page=await withProject(browser,BOARD_SIZE,{tests:false});await page.locator('#projectTab').click();await page.mouse.move(0,0);await save(page,name);
 },
 async 'projects-circuits.png'(browser,name){
  const page=await withProject(browser,WINDOW,{tests:false});await page.locator('#projectTab').click();await page.locator('#projectBody button',{hasText:'Saved circuits'}).click();await page.locator('#projectsDialog').waitFor();await element(page,'#projectsDialog',name);
 },
 async 'test-running.png'(browser,name){
  const page=await withProject(browser,BOARD_SIZE);await startTest(page);await h.key(page,'p');await page.mouse.move(0,0);await save(page,name);
 },
 async 'test-panel.png'(browser,name){
  const page=await withProject(browser,PANEL);await startTest(page);await h.key(page,'p');await h.key(page,'x');await page.mouse.move(0,0);await element(page,'.test-box',name);
 },
 async 'test-done.png'(browser,name){
  const page=await withProject(browser,PANEL);await startTest(page);while(await h.next(page))await h.key(page,'p');
  await page.locator('#testAddNote').click();await page.keyboard.type('All four pads beep.\nCleaned CN9 first.');await page.locator('#testNoteSave').click();await page.mouse.move(0,0);await element(page,'.test-box',name);
 },
 async 'test-button.png'(browser,name){
  const page=await openBoard(browser,A600,{width:1440,height:900,scale:2});await demo(page,{tests:false});await openProject(page);
  await page.locator('#search').fill('CN9');await page.locator('#searchResults button[data-dot]').first().click();await zoomOut(page,3);
  const dot=await page.evaluate(()=>selectedDot);await page.evaluate(()=>clearTrace());await h.settle(page);await h.clickPad(page,dot);await page.locator('#traceTest').waitFor();const {x,y}=await page.evaluate(id=>testArt.centre(id),dot);
  await save(page,name,{clip:{x:Math.max(0,Math.round(x)-260),y:Math.max(0,Math.round(y)-160),width:520,height:320}});
 },
 async 'test-ground.png'(browser,name){
  const page=await withProject(browser,PANEL,{tests:false});
  const pad=await page.evaluate(()=>{const {net}=BOARD.probePoints[0];return BOARD.pads.find(p=>/^U/.test(p.name)&&p.traceId&&BOARD.canonicalTraceId(p.traceId)===net).id;});
  await h.select(page,pad);await h.begin(page);while(await h.next(page))await h.key(page,'p');await page.mouse.move(0,0);await element(page,'.test-box',name);
 },
 async 'verified-board.png'(browser,name){
  const page=await withProject(browser,BOARD_SIZE);await page.locator('#fit').click();await page.mouse.move(0,0);await save(page,name);
 },
 async 'verified-cards.png'(browser,name){
  const page=await withProject(browser,BOARD_SIZE);await page.locator('#multiSelect').click();
  await page.evaluate(async()=>{const all=await PCBStorage.getAll('verifiedTraces'),pick=[all.find(t=>t.name==='Video sync'),all.find(t=>t.result==='fail'),all.find(t=>t.padIds.length>10)];for(const t of pick)selectDot(t.padIds[0],false,false,true);});
  await page.locator('#fit').click();await page.mouse.move(0,0);await save(page,name,{clip:{x:0,y:96,width:900,height:420}});
 },
 async 'test-list.png'(browser,name){
  const page=await withProject(browser,TAB);await page.locator('#projectTab').click();const card=page.locator('.test-list .test-item').filter({hasText:'Reads open'});
  await card.click({position:{x:6,y:6}});await card.locator('.test-info').waitFor();await page.mouse.move(0,0);await element(page,'#infoPanel',name);
 },
 async 'test-history.png'(browser,name){
  const page=await withProject(browser,TAB);await page.locator('#projectTab').click();await page.locator('#project-history').click();await page.mouse.move(0,0);await element(page,'#infoPanel',name);
 },
 async 'test-points.png'(browser,name){
  const page=await withProject(browser,TAB);await page.locator('#projectTab').click();await page.locator('#project-power').click();await page.locator('#powerPointsShown').check();await page.mouse.move(0,0);await element(page,'#infoPanel',name);
 },
 async 'backup-menu.png'(browser,name){
  const page=await openBoard(browser,A600,{width:1280,height:860,scale:1.5});await page.locator('#settingsToggle').click();await page.locator('#openBackup').hover();
  await save(page,name,{clip:{x:1010,y:0,width:270,height:452}});
 },
 async 'backup-export.png'(browser,name){
  const page=await openBoard(browser,A600,WINDOW);await demo(page);await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();
  await page.locator('.backup-open',{hasText:'600'}).first().click();await element(page,'#backupDialog',name);
 },
 async 'backup-import.png'(browser,name){
  const page=await openBoard(browser,A600,WINDOW);await demo(page);
  // A file from another computer: one set as it is here, one that differs, and one that is new.
  const text=await page.evaluate(async()=>{const all=(await PCBStorage.getAll('projects')).filter(r=>r.kind==='savedTraces'),by=id=>all.find(r=>r.id===id),changed={...by('s2'),traces:{...by('s2').traces,items:by('s2').traces.items.slice(0,4)}};
   return JSON.stringify({format:'amiga-pcb-workbench',formatVersion:1,exportedAt:'2026-12-22T21:10:00.000Z',appVersion:'0.31.00',items:[by('s1'),changed,{...by('s3'),id:'s9',name:'Audio path'}]});});
  await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();await page.locator('#backupDialog').getByRole('button',{name:'Import a file'}).click();
  const chooser=page.waitForEvent('filechooser');await page.locator('#backupDialog').getByRole('button',{name:'Choose a file'}).click();
  await (await chooser).setFiles({name:'amiga-backup-22-dec.pcbproj',mimeType:'application/json',buffer:Buffer.from(text)});
  await page.locator('#backupTitle',{hasText:/Review|Import/}).waitFor();await settle(page);
  for(const row of await page.locator('.backup-open[aria-expanded=false]').all())await row.click();
  await element(page,'#backupDialog',name);
 },
 async 'backup-delete.png'(browser,name){
  const page=await openBoard(browser,A600,WINDOW);await demo(page);await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();
  await page.locator('#backupDialog').getByRole('button',{name:'Delete saved data'}).click();await element(page,'#backupDialog',name);
 }
});

// --- Repair records, ICs, the report and the tooltip (issue #284) ---
// Made-up faults, repairs, component statuses, notes and IC results, on top of the demo project.
async function records(page){
 await page.evaluate(async()=>{
  const at=(day,time)=>`2026-12-${day}T${time}:00.000Z`,rules=PCBContinuity.create(BOARD),parts=PCBComponentParts.create(BOARD),ics=PCBIcPins.create({board:BOARD,rules,parts});
  const good=ics.all().filter(p=>p.sides.join()==='TOP'&&ics.read(p,[]).pins.filter(x=>x.state!=='none').length>=10&&p.pads.length<=20),ic=good[0],two=good[1];
  const empty={pads:[],nets:[],components:[]},of=p=>({...empty,components:[{id:p.id,pads:p.pads}]});
  const entry=(id,type,day,time,details,note='',refs=empty)=>({id,type,createdAt:at(day,time),refs,note,details:{updates:null,withdrawn:false,...details}});
  const events=[
   entry('f1','fault','18','10:00',{kind:'Open circuit',where:ic.label+' pin 4',open:true},'No beep from the pin to the resistor.',of(ic)),
   entry('f2','fault','18','10:05',{kind:'Lifted pad',where:two.label,open:true},'',of(two)),
   entry('r1','repair','19','15:00',{kind:'Wire link',where:ic.label+' pin 4',fixes:'f1'},'30 AWG wire on the underside, held down with UV mask.',of(ic)),
   entry('c1','component','20','12:00',{label:ic.label,condition:'Suspect',fitted:'Original'},'Pin 4 had no connection. Check the others.',of(ic)),
   entry('c2','component','20','12:10',{label:two.label,condition:'Bad',fitted:'Replaced'},'Ran hot. Fitted a new one.',of(two)),
   entry('n1','note','20','18:00',{},'Recapped last year. Battery leak cleaned.'),
   entry('n2','note','21','09:00',{},'Waiting for new electrolytic capacitors.')];
  const info=ics.read(ic,[]).pins.filter(x=>x.state!=='none'),made=[];let n=0;
  for(const [index,pin] of info.entries()){
   if(index>=Math.ceil(info.length*.7))break;const own=pin.pads.find(id=>pin.net.pinOf.has(id)),other=[...pin.others][0];if(!other||pin.net.large)continue;const far=pin.net.pins.get(other)[0];
   for(const one of rules.results({start:own,...(index===3?{bad:[far]}:{good:[far]})}))made.push({id:'ic'+(n++),name:null,note:'',testedAt:at('21','19:'+String(10+n%40).padStart(2,'0')),withdrawnAt:null,ic:ic.id,...one});
  }
  const record=(await PCBStorage.getAll('projects')).find(one=>one.id==='p1');
  await PCBStorage.saveProject(record,{events:PCBBackupFormat.storedParts(record,events),tests:PCBBackupFormat.storedParts(record,made)});
  window.__ic=ic.label;sessionStorage.setItem('demoIc',ic.label);
 });
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);await page.locator('.project-name b',{hasText:'Dad'}).waitFor();await settle(page);
}
const tabbed=async(browser,size=TAB)=>{const page=await withProject(browser,size);await records(page);await page.locator('#projectTab').click();return page;};
const section=async(page,name)=>{await page.locator('#project-'+name).click();await settle(page);await page.mouse.move(0,0);};
const demoIc=page=>page.evaluate(()=>sessionStorage.getItem('demoIc'));
// The IC's list of pins, from the Components tab.
async function openIc(page){
 await section(page,'parts');await page.locator('#projectBody').getByRole('button',{name:'Test the pins of an IC',exact:true}).click();
 const label=await demoIc(page);await page.getByLabel('Search the ICs').fill(label);await page.locator(`.ic-choice[data-key="${label}"]`).click();await page.locator('.ic-box').waitFor();await settle(page);
}
Object.assign(pictures,{
 async 'records-repairs.png'(browser,name){const page=await tabbed(browser);await section(page,'repairs');await element(page,'#infoPanel',name);},
 async 'records-fault.png'(browser,name){
  const page=await tabbed(browser,WINDOW);await section(page,'repairs');await page.locator('#projectBody').getByRole('button',{name:'Add a fault',exact:true}).click();await page.locator('#projectsDialog [role=combobox]').fill('U');await settle(page);await element(page,'#projectsDialog',name);
 },
 async 'records-components.png'(browser,name){const page=await tabbed(browser);await section(page,'parts');await element(page,'#infoPanel',name);},
 async 'records-notes.png'(browser,name){const page=await tabbed(browser);await section(page,'notes');await element(page,'#infoPanel',name);},
 async 'records-board.png'(browser,name){const page=await tabbed(browser,BOARD_SIZE);await section(page,'parts');await page.locator('#fit').click();await page.mouse.move(0,0);await save(page,name);},
 async 'ic-choose.png'(browser,name){const page=await tabbed(browser);await section(page,'parts');await page.locator('#projectBody').getByRole('button',{name:'Test the pins of an IC',exact:true}).click();await settle(page);await page.mouse.move(0,0);await element(page,'#infoPanel',name);},
 async 'ic-pins.png'(browser,name){const page=await tabbed(browser,BOARD_SIZE);await openIc(page);await page.mouse.move(0,0);await save(page,name);},
 async 'ic-testing.png'(browser,name){const page=await tabbed(browser,BOARD_SIZE);await openIc(page);await page.locator('.ic-body button',{hasText:'Test the next pin'}).click();await page.locator('.test-box').waitFor();await h.settle(page);await page.mouse.move(0,0);await save(page,name);},
 async 'ic-clear.png'(browser,name){const page=await tabbed(browser,WINDOW);await openIc(page);await page.locator('#pinClear').click();await page.locator('#projectsDialog').waitFor();await element(page,'#projectsDialog',name);},
 async 'report-window.png'(browser,name){const page=await tabbed(browser,{width:1280,height:900,scale:1.25});await page.locator('#projectReport').click();await page.locator('.report-preview .paper').waitFor();await settle(page);await element(page,'#projectsDialog',name);},
 async 'report-file.png'(browser,name){
  const page=await tabbed(browser,{width:1280,height:900});await page.evaluate(()=>{window.showSaveFilePicker=undefined;});await page.locator('#projectReport').click();await page.locator('.report-preview .paper').waitFor();await settle(page);
  const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#projectsDialog').getByRole('button',{name:'Save report',exact:true}).click()]);
  const os=require('node:os'),file=path.join(fs.mkdtempSync(path.join(os.tmpdir(),'readme-')),'report.html');await download.saveAs(file);await page.context().close();
  const context=await browser.newContext({viewport:{width:1000,height:1250}}),own=await context.newPage();await own.goto(pathToFileURL(file).href);await own.screenshot({path:path.join(out,name)});await context.close();fs.rmSync(path.dirname(file),{recursive:true,force:true});console.log(`Wrote ${name}`);
 },
 async 'net-verified.png'(browser,name){
  const page=await withProject(browser,{width:1440,height:900,scale:2});
  const pad=await page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).filter(t=>t.scope==='net'&&t.result==='pass').flatMap(t=>t.padIds).find(id=>BOARD.pads.find(p=>p.id===id).name!=='Via'));
  await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),pad));
  await page.evaluate(id=>{const b=viewBounds(artworkBounds(artworkElement(id))),w=Math.max(b.width,b.height)*25,hh=w*vb.h/vb.w;vb={x:b.x+b.width/2-w/2,y:b.y+b.height/2-hh/2,w,h:hh};writeViewBox();},pad);await settle(page);
  const {x,y}=await page.evaluate(id=>testArt.centre(id),pad);await page.mouse.move(x,y,{steps:3});await page.locator('#padTooltip').waitFor({state:'visible'});
  await save(page,name,{clip:{x:Math.max(0,Math.round(x)-200),y:Math.max(0,Math.round(y)-120),width:420,height:250}});
 }
});

// scripts/make_sample_backup.js uses the made-up projects too.
module.exports={openBoard,withProject,records,settle};
if(require.main===module)(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch();
 try{for(const [name,take] of Object.entries(pictures))if(!only||only.split(',').some(start=>name.startsWith(start)))await take(browser,name);}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
