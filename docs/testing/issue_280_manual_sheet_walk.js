'use strict';
// Issue #280 manual test sheet walk: back up, transfer and delete saved data. It follows each check of the owner's
// sheet, on the latest release and on the new version, each in a fresh browser profile opened from disk, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_280_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only;
// it emulates the tablet. Four checks run at a time. A real Save As window or file list cannot be driven from here.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_280_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const NONE='Settings has no Save and Import in this version, so this cannot be done.';
const OPEN='Open Settings and choose Save and Import.';
const SAVE='Choose Amiga 1200 Rev 2B in the board menu. Click Select several traces in the top bar. In the search box, type CN9 and choose Top beside pin 3, RED, then type CN9 again and choose Top beside pin 4, GREEN. Click the bookmark icon in the Connection details title bar, type Video and press Enter. Press Esc.';
const EXPORT=`${OPEN} Click Export 1 item and save the file.`;
const MORE='Click the eraser after the cards, then choose pins 3, 4 and 5 of CN9 in the same way. Click the bookmark icon, type Video, press Enter to replace it, and press Esc.';
const IMPORT='Click Import a file, then Choose a file, and pick the exported file.';
const AGAIN=`Close the window. ${MORE} ${OPEN} ${IMPORT}`;

const work=fs.mkdtempSync(path.join(os.tmpdir(),'walk-280-files-'));let made=0;
const fileOf=text=>{const file=path.join(work,`file-${++made}.pcbproj`);fs.writeFileSync(file,text);return file;};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
async function pick(page,pins){
 if(await page.locator('#multiSelect').getAttribute('aria-pressed')!=='true')await page.locator('#multiSelect').click();
 for(const pin of pins){await page.locator('#search').fill('CN9');await page.locator('.search-row').filter({hasText:new RegExp(`^CN9 · pin ${pin}(?!\\d)`)}).first().locator('.search-side',{hasText:'Top'}).click();await frames(page);}
}
async function saveSet(page,pins=[3,4],name='Video'){
 if(await page.locator('#clearAllTraces').isVisible())await page.locator('#clearAllTraces').click();
 await pick(page,pins);await page.locator('#savedTraces').click();await page.locator('.saved-row input').fill(name);await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.saved-row input')?.value==='');await page.keyboard.press('Escape');await page.locator('#savedMenu').waitFor({state:'hidden'});
}
const title=(page,text)=>page.locator('#backupTitle',{hasText:text}).waitFor();
const press=(page,name)=>page.locator('#backupDialog').getByRole('button',{name,exact:typeof name==='string'}).click();
const openWindow=async page=>{await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();await title(page,'Save and Import');};
const words=page=>page.evaluate(()=>document.getElementById('backupDialog').innerText.replace(/\s+/g,' ').trim());
const status=async page=>{await page.locator('.backup-status:not(:empty)').waitFor();return page.locator('.backup-status').innerText();};
async function exportFile(page,name=/^Export \d/){const waiting=page.waitForEvent('download');await press(page,name);const download=await waiting,file=path.join(work,`${++made}-${download.suggestedFilename()}`);await download.saveAs(file);return {file,name:download.suggestedFilename(),said:await status(page),data:JSON.parse(fs.readFileSync(file,'utf8'))};}
async function choose(page,file){await press(page,'Import a file');await title(page,'Import a file');const chooser=page.waitForEvent('filechooser');await press(page,'Choose a file');await (await chooser).setFiles(file);}
async function review(page,file){await openWindow(page);await choose(page,file);await title(page,'Check the import');}
const saved=page=>page.evaluate(async()=>(await PCBStorage.getAll('projects')).map(r=>`${r.name} (${r.traces.items.length} traces)`).sort());
const close=async page=>{await page.keyboard.press('Escape');await page.locator('#backupDialog').waitFor({state:'hidden'});};
const absent=async page=>{await page.locator('#settingsToggle').click();const there=await page.locator('#settingsMenu').getByText('Save and Import').count();return {pass:!there,detail:`Save and Import in Settings: ${there}`};};
// A file with Video in it, then a different Video saved here.
const differing=async page=>{await saveSet(page);await openWindow(page);const {file}=await exportFile(page);await close(page);await saveSet(page,[3,4,5]);return file;};
const importNow=async page=>{await page.locator('.backup-actions .is-primary').click();await title(page,'Import finished');return page.evaluate(()=>[...document.querySelectorAll('.backup-summary li')].map(l=>l.textContent));};

const check=(id,name,yourCheck,steps,expected,run,more={})=>({id,name,yourCheck,steps,release:NONE,branch:expected,run:(app,version)=>version==='release'?absent(app.page):run(app),...more});
const notHere=reason=>async()=>({skip:true,detail:reason});
const TABLET={options:{viewport:{width:1180,height:820},hasTouch:true,isMobile:true}};
const checks=[
 check(1,'How the window looks, and exporting',true,`${SAVE} ${EXPORT}`,'Settings has Save and Import under Accelerated rendering. The window lists Video, ticked, under Amiga 1200 — Rev 2B, and is clear and easy to read. After Export, a file named amiga-backup-, the day and the month, ending .pcbproj, is where your browser puts downloads, and the window says so.',
  async({page})=>{await saveSet(page);await openWindow(page);const text=await words(page),f=await exportFile(page);
   return {pass:/1 of 1 selected/.test(text)&&/Amiga 1200 — Rev 2B 1 of 1 selected Video Saved traces · 2 traces/.test(text)&&/^amiga-backup-\d+-[a-z]+\.pcbproj$/.test(f.name)&&f.said.includes(f.name)&&f.data.items.length===1,detail:`${f.name} with ${f.data.items.length} item; ${f.said} How it looks is not checked.`};}),
 check(2,'From the website to an offline copy',true,`On the development site: ${SAVE} ${EXPORT} Then open the offline copy of the new version (see Setup) and there choose Settings, Save and Import, Import a file, Choose a file, and pick the exported file. Click Import 1 item, then Done. Choose Amiga 1200 Rev 2B, click the bookmark icon and then Video.`,'The review marks Video as New. After importing, Video is in the offline copy\'s list, and clicking it shows the same two traces in the same colours as on the website.',
  async app=>{await saveSet(app.page);const shown=()=>app.page.evaluate(()=>selections.map(s=>s.line+' '+s.colour)),before=await shown();await openWindow(app.page);const {file}=await exportFile(app.page);await app.fresh();const empty=await saved(app.page);
   await review(app.page,file);const chip=await app.page.locator('.backup-chip').innerText(),said=await importNow(app.page);await press(app.page,'Done');await app.page.locator('#savedTraces').click();await app.page.locator('.saved-open').click();await frames(app.page);const after=await shown();
   return {pass:!empty.length&&chip==='New'&&before.length===2&&same(before,after),detail:`${chip}; ${said.join('; ')}; traces before ${before.join(', ')}, after ${after.join(', ')}. Between two separate browser profiles, both opened from disk; the website was not used.`};}),
 check(3,'Save As in Chrome or Edge',true,`In Chrome or Edge: ${SAVE} ${OPEN} Click Export 1 item, and Cancel in the browser's Save window. Click Export 1 item again and save the file under a name of your own.`,'Export opens a Save window with a name filled in. After Cancel nothing is saved and the window says nothing. After saving, it says Saved as, with your name, and the file is where you put it.',notHere('A real Save window cannot be driven by the script. The browser test covers both answers with a stand-in.')),
 check(4,'Tablet',true,`On your tablet: ${SAVE} ${EXPORT} ${IMPORT}`,'The window fits the screen and is easy to tap. The file is saved. The tablet lets you pick the .pcbproj file, and the review marks Video as Already on this board.',
  async({page})=>{await saveSet(page);await openWindow(page);const box=await page.locator('#backupDialog').boundingBox(),{file}=await exportFile(page);await choose(page,file);await title(page,'Check the import');const chip=await page.locator('.backup-chip').innerText();
   return {pass:box.y>=0&&box.y+box.height<=820&&chip==='Already on this board',detail:`window ${Math.round(box.width)} × ${Math.round(box.height)} on a 1180 × 820 screen; ${chip}. An emulated tablet: its own file list is not checked.`};},TABLET),
 check(5,'Nothing saved yet',false,OPEN,'The window says "Nothing saved yet". Export cannot be clicked. Import a file can.',
  async({page})=>{await openWindow(page);const text=await words(page),d=page.locator('#backupDialog');const off=await d.getByRole('button',{name:'Export',exact:true}).isDisabled(),on=await d.getByRole('button',{name:'Import a file'}).isEnabled();return {pass:/Nothing saved yet/.test(text)&&off&&on,detail:`Export off: ${off}; Import on: ${on}`};}),
 check(6,'Select and deselect',false,`${SAVE} ${OPEN} Click the second icon at the top right (Deselect all), then the first (Select all), then the icon beside Amiga 1200 — Rev 2B. Click the name Amiga 1200 — Rev 2B twice.`,'Deselect all: 0 of 1 selected, and Export cannot be clicked. Select all: 1 of 1, Export 1 item. The board\'s icon: 0 of 1 again. Clicking the board\'s name closes its list, then opens it again.',
  async({page})=>{await saveSet(page);await openWindow(page);const seen=[];for(const name of ['Deselect all','Select all','Deselect all for Amiga 1200 — Rev 2B']){await press(page,name);seen.push(await page.evaluate(()=>document.querySelector('.backup-tickrow b').textContent+', '+document.querySelector('.backup-actions .is-primary').textContent));}for(let i=0;i<2;i++){await page.locator('.backup-open').click();seen.push(await page.locator('.backup-items').isVisible()?'open':'closed');}return {pass:same(seen,['0 of 1 selected, Export','1 of 1 selected, Export 1 item','0 of 1 selected, Export','closed','open']),detail:seen.join('; ')};}),
 ...[[7,'Keep both','Video and Video (2) are both in the list of saved traces: yours has 3 traces, and Video (2) has 2.',['Video (2) (2 traces)','Video (3 traces)']],[8,'Replace board version','There is one Video, with the 2 traces from the file.',['Video (2 traces)']],[9,'Untick it','With Video unticked, its choices go and Import cannot be clicked. There is one Video, with your 3 traces.',['Video (3 traces)']]].map(([id,choice,expected,wanted])=>
  check(id,`An item that differs: ${choice}`,false,`${SAVE} ${EXPORT} ${AGAIN} ${id===9?'Untick Video, then press Esc.':`Choose ${choice}, click Import 1 item, then Done.`} Click the bookmark icon.`,`Video is marked Conflict, with Keep both chosen to begin with. ${expected}`,
   async({page})=>{const file=await differing(page);await review(page,file);const chip=await page.locator('.backup-chip').innerText(),first=await page.locator('#backupDialog input[type=radio]:checked').inputValue();let said='';if(id===9)await page.locator('.backup-pick input[type=checkbox]').uncheck();else await page.locator('#backupDialog').getByRole('radio',{name:choice}).check();
    if(id===9){said=`choices gone: ${!await page.locator('.backup-choices').isVisible()}; Import off: ${await page.locator('.backup-actions .is-primary').isDisabled()}`;await close(page);}else said=(await importNow(page)).join('; ');
    const now=await saved(page);return {pass:chip==='Conflict'&&first==='both'&&same(now,wanted)&&!/false/.test(said),detail:`${chip}; ${said}; saved: ${now.join(', ')}`};})),
 check(10,'A name of your own',false,`${SAVE} ${EXPORT} ${AGAIN} In the box under Video, delete the name, then type VIDEO, then type My video. Click Import 1 item.`,'With no name, and with VIDEO, a line under the box says why and Import cannot be clicked. With My video it imports, and the summary says "Imported with a new name: My video".',
  async({page})=>{const file=await differing(page);await review(page,file);const box=page.locator('.backup-name input'),go=page.locator('.backup-actions .is-primary'),seen=[];for(const name of ['','VIDEO','My video']){await box.fill(name);seen.push((await page.locator('.backup-name-note').textContent())+(await go.isDisabled()?' (off)':' (on)'));}const said=await importNow(page);
   return {pass:same(seen,['Type a name. (off)','This board already has that name. (off)',' (on)'])&&said.includes('✓ Imported with a new name: My video'),detail:`${seen.join('; ')}; ${said.join('; ')}`};}),
 check(11,'Cancel changes nothing',false,`${SAVE} ${EXPORT} ${AGAIN} Click Cancel, then the bookmark icon.`,'The window closes. There is one Video, with your 3 traces.',
  async({page})=>{const file=await differing(page);await review(page,file);await press(page,'Cancel');await page.locator('#backupDialog').waitFor({state:'hidden'});const now=await saved(page);return {pass:same(now,['Video (3 traces)']),detail:'saved: '+now.join(', ')};}),
 check(12,'A file that is not a backup',false,`${OPEN} Click Import a file, then Choose a file. Change the list from .pcbproj files to all files, and pick any picture or document.`,'"This file cannot be imported", with "Error: incompatible format". Nothing has been changed.',
  async({page})=>{await openWindow(page);await choose(page,fileOf('Not a backup'));await title(page,'This file cannot be imported');const text=await words(page);return {pass:/Error: incompatible format/.test(text)&&/Nothing has been changed/.test(text)&&!(await saved(page)).length,detail:text};}),
 check(13,'A file from a newer version',false,`${SAVE} ${EXPORT} Open the file in a text editor, change "formatVersion": 1 to "formatVersion": 2 and save it. ${IMPORT}`,'It says that the file was made by a newer version of the app, that nothing has been changed, and to update this copy.',
  async({page})=>{await saveSet(page);await openWindow(page);const {file}=await exportFile(page);const newer=fileOf(fs.readFileSync(file,'utf8').replace('"formatVersion": 1','"formatVersion": 2'));await choose(page,newer);await title(page,'This file cannot be imported');const text=await words(page);return {pass:/made by a newer version/.test(text)&&/Update this copy/.test(text),detail:text};}),
 check(14,'Delete saved data, by type',false,`Choose Black under PCB colour in Settings. ${SAVE} ${OPEN} Click Delete saved data, then Export first. Untick Settings and Board views and click Delete selected. ${OPEN} Click Delete saved data, then Delete everything.`,'Saved traces (1 set on 1 board), Settings and Board views are listed, all ticked. In an offline copy it says that other copies may lose the same data. Export first saves a file. After Delete selected the app opens again on the same board, still black and with the same traces selected, but no saved traces. After Delete everything it opens on the Amiga 500 in green, with nothing selected.',
  async({page})=>{await page.locator('#settingsToggle').click();await page.locator('#pcbColour label[title=Black]').click();await page.keyboard.press('Escape');await saveSet(page);await openWindow(page);await press(page,'Delete saved data');await title(page,'Delete saved data?');const text=await words(page),ticked=await page.locator('.backup-types input:checked').count(),f=await exportFile(page,'Export first');
   for(const name of ['Settings','Board views'])await page.locator('.backup-types .backup-pick',{hasText:name}).locator('input').uncheck();
   await Promise.all([page.waitForEvent('load'),press(page,'Delete selected')]);await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a1200-rev2b');await waitForApp(page,60000);
   const some={left:(await saved(page)).length,...await page.evaluate(()=>({colour:document.querySelector('[name=pcbColour]:checked').value,selected:selections.length}))};
   await openWindow(page);await press(page,'Delete saved data');await title(page,'Delete saved data?');
   await Promise.all([page.waitForEvent('load'),press(page,'Delete everything')]);await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a500-rev8a');await waitForApp(page,60000);const now=await saved(page),state=await page.evaluate(()=>({colour:document.querySelector('[name=pcbColour]:checked').value,selected:selections.length}));
   return {pass:/Saved traces\s+1 set on 1 board\s+Settings/.test(text)&&/Board views/.test(text)&&ticked===3&&/may share the same storage/.test(text)&&!some.left&&some.colour==='black'&&some.selected===2&&f.data.items.length===1&&!now.length&&state.colour==='green'&&!state.selected,detail:`${text}; exported ${f.data.items.length}; after saved traces only: Amiga 1200 Rev 2B, ${some.colour}, ${some.selected} selected, ${some.left} saved; after everything: Amiga 500, ${state.colour}, ${state.selected} selected, ${now.length} saved`};}),
 check(15,'Keyboard',false,`${OPEN} Press F, then /, then Esc.`,'F and / do nothing while the window is open. Esc closes it, and Settings has the focus.',
  async({page})=>{await page.locator('#zoomIn').click();await frames(page);await openWindow(page);const view=()=>page.evaluate(()=>testArt.viewText()),a=await view();await page.keyboard.press('f');await page.keyboard.press('/');const inside=await page.evaluate(()=>document.getElementById('backupDialog').contains(document.activeElement)),b=await view();await close(page);await page.waitForFunction(()=>document.activeElement.id==='settingsToggle');return {pass:inside&&a===b,detail:`view unchanged: ${a===b}; focus stayed in the window: ${inside}`};}),
 {id:16,name:'Reset view settings (control)',yourCheck:false,steps:'Click Zoom in twice. Open Settings, choose Reset view settings and confirm.',release:'The whole board is in view again.',branch:'The same as v0.30.00.',
  async run({page}){const view=()=>page.evaluate(()=>testArt.viewText());const a=await view();await page.locator('#zoomIn').click();await page.locator('#zoomIn').click();await frames(page);const b=await view();await page.locator('#settingsToggle').click();page.once('dialog',d=>d.accept());await page.locator('#resetViewSettings').click();await page.waitForFunction(a=>testArt.viewText()===a,a);return {pass:a!==b,detail:`zoomed from ${a} to ${b} and back`};}},
 check(17,'Firefox: right click save as',true,`In Firefox: ${SAVE} ${OPEN} Below Export 1 item, right-click the link Right click save as..., choose Save Link As, and save the file in a folder of your own.`,'Below Export it says "Firefox only: Right click save as...". Firefox opens a Save window with a name filled in, starting amiga-backup- and ending .pcbproj. The file is where you put it.',notHere('Firefox\'s own right-click menu cannot be opened from here.')),
 check(18,'Chrome and Edge do not show the Firefox note',false,`In Chrome or Edge: ${SAVE} ${OPEN}`,'There is nothing below Import a file and Export 1 item except the line above Delete saved data.',
  async({page})=>{await saveSet(page);await openWindow(page);const note=await page.locator('.backup-firefox').count(),text=await words(page);return {pass:!note&&!/Firefox/.test(text)&&/Export 1 item/.test(text),detail:`notes: ${note}`};}),
 check(19,'The file selector lists .pcbproj files first',true,`${SAVE} ${EXPORT} Click Import a file, then Choose a file, and open the folder with the exported file.`,'The window lists folders and .pcbproj files only, and has a way to show all files.',notHere('The operating system\'s own file window cannot be opened from here.'))
];

(async()=>{
 const results=[];let browserVersion='';
 const walk=async one=>{
  const row={id:one.id,name:one.name,yourCheck:one.yourCheck,steps:one.steps,expected:{release:one.release,branch:one.branch},automated:{}};
  for(const version of ['release','branch']){
   // A profile on disk for each, as a browser of its own has.
   const profiles=[],errors=[],app={};let context,outcome;
   app.fresh=async()=>{
    await context?.close();const profile=fs.mkdtempSync(path.join(os.tmpdir(),'walk-280-'));profiles.push(profile);
    context=await playwright.chromium.launchPersistentContext(profile,{viewport:{width:1440,height:900},...one.options});browserVersion=context.browser()?.version()||browserVersion;
    await context.addInitScript(pageTools,'canvas');await context.addInitScript(()=>{delete window.showSaveFilePicker;});
    app.page=context.pages()[0]||await context.newPage();app.page.setDefaultTimeout(15000);app.page.on('pageerror',e=>errors.push(e.message));
    await app.page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board=a1200-rev2b');await waitForApp(app.page,60000);
   };
   try{await app.fresh();outcome=await one.run(app,version);}catch(error){outcome={pass:false,detail:error.message.split('\n')[0]};}
   if(errors.length)outcome={pass:false,detail:'page errors: '+errors.join('; ')};
   row.automated[version]={result:outcome.skip?'Not automatable':outcome.pass?'Pass':'Fail',detail:outcome.detail};
   await context?.close();for(const profile of profiles)fs.rmSync(profile,{recursive:true,force:true});
  }
  results.push(row);
 };
 const waiting=[...checks];
 try{await Promise.all([1,2,3,4].map(async()=>{while(waiting.length)await walk(waiting.shift());}));}finally{fs.rmSync(work,{recursive:true,force:true});}
 results.sort((a,b)=>a.id-b.id);
 for(const row of results)console.log(`${String(row.id).padStart(2)} ${row.name}\n   release: ${row.automated.release.result} — ${row.automated.release.detail}\n   new:     ${row.automated.branch.result} — ${row.automated.branch.detail}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({browser:browserVersion,control,checks:results},null,1));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
