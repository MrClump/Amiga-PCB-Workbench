'use strict';
// Issue #282 manual test sheet walk: repair projects. It follows each check of the owner's sheet, on the latest release
// and on the new version, each in a fresh browser profile opened from disk, and prints one result per check and
// version. A pass means that version did what the sheet's expected column for it says. The sheet's Automated columns
// are filled from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_282_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only;
// it emulates the tablet and the phone. Four checks run at a time.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,preferencesSaved}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_282_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const A1200='Amiga 1200 — Rev 2B',A500='Amiga 500 — Rev 8A';
const NONE='The toolbar has no Projects button in this version, so this cannot be done.';
const FOLDER='Click the orange folder in the toolbar.';
const NEW=name=>`Choose Amiga 1200 Rev 2B in the board menu. ${FOLDER} Click the folder with a plus, type ${name} and press Enter.`;
const CIRCUIT='Click Select several traces in the top bar. In the search box, type CN9 and choose Top beside pin 3, RED, then type CN9 again and choose Top beside pin 4, GREEN. Click the bookmark icon in the panel\'s title bar, type Video and press Enter. Press Esc.';
const TICK='Click the Project tab, then Saved circuits (0). Tick Video and click Done.';
const CONSOLE='Press F12 and open the Console tab (Firefox asks you to type allow pasting first). Paste this line and press Enter:';
// Lines to paste. The first makes the browser refuse to store a project once; the second, until the page is loaded again.
const FAIL_ONCE="(p=>{IDBObjectStore.prototype.put=function(v){const r=p.apply(this,arguments);if(this.name==='projects'){IDBObjectStore.prototype.put=p;this.transaction.abort()}return r}})(IDBObjectStore.prototype.put)";
const FAIL_ALWAYS="(p=>{IDBObjectStore.prototype.put=function(v){const r=p.apply(this,arguments);if(this.name==='projects')this.transaction.abort();return r}})(IDBObjectStore.prototype.put)";
// Both lines take the newest project: one left over from an earlier check would otherwise be the one that changes.
const CHANGED_DATA="PCBStorage.getAll('projects').then(a=>PCBStorage.put('projects',{...a.filter(r=>r.kind==='repairProject').sort((a,b)=>a.createdAt<b.createdAt?1:-1)[0],boardFingerprint:'1-0123456789abcdef'}))";
const ELSEWHERE="setTimeout(async()=>{const p=(await PCBStorage.getAll('projects')).filter(r=>r.kind==='repairProject').sort((a,b)=>a.createdAt<b.createdAt?1:-1)[0];await PCBStorage.saveProject({...p,name:'Changed elsewhere'})},10000)";

const work=fs.mkdtempSync(path.join(os.tmpdir(),'walk-282-files-'));let made=0;
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const title=(page,text)=>page.locator('#projectsTitle',{hasText:text}).waitFor();
const press=(page,name)=>page.locator('#projectsDialog').getByRole('button',{name,exact:true}).click();
const closed=page=>page.locator('#projectsDialog').waitFor({state:'hidden'});
const shut=async page=>{await page.keyboard.press('Escape');await closed(page);};
const list=async page=>{await page.locator('#projects').click();await title(page,'Projects');await page.locator('#projectsDialog .backup-actions').waitFor();};
const opened=(page,name)=>page.locator('.project-name b',{hasText:new RegExp(`^${name}$`)}).waitFor();
async function create(page,name,board){await list(page);await press(page,'New project');await title(page,'New project');await page.locator('#projectsDialog input').fill(name);if(board)await page.locator('#projectsDialog select').selectOption({label:board});}
const createHere=async(page,name)=>{await create(page,name);await page.keyboard.press('Enter');await closed(page);await opened(page,name);};
const arrives=async(page,board)=>{await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,board);await waitForApp(page,60000);};
async function rename(page,from,to){await list(page);await press(page,'Rename '+from);await title(page,'Rename project');await page.locator('#projectsDialog input').fill(to);await page.keyboard.press('Enter');await title(page,'Projects');}
const words=(page,id='projectsDialog')=>page.evaluate(id=>document.getElementById(id).innerText.replace(/\s+/g,' ').trim(),id);
const rows=page=>page.evaluate(()=>[...document.querySelectorAll('.project-board,.project-row')].map(row=>row.matches('h3')?row.textContent:row.querySelector('b').textContent+(row.querySelector('.backup-chip')?' (open)':'')));
const strip=page=>page.evaluate(()=>{const el=document.getElementById('projectStrip');return el.hidden?'no strip':el.innerText.replace(/\s+/g,' ').trim();});
const says=(page,text)=>page.locator('.project-state',{hasText:text}).waitFor();
const stored=page=>page.evaluate(async()=>(await PCBStorage.getAll('projects')).map(r=>r.name).sort());
const reload=async page=>{await page.reload({waitUntil:'load'});await waitForApp(page,60000);};
async function circuit(page){
 if(await page.locator('#multiSelect').getAttribute('aria-pressed')!=='true')await page.locator('#multiSelect').click();
 for(const pin of [3,4]){await page.locator('#search').fill('CN9');await page.locator('.search-row').filter({hasText:new RegExp(`^CN9 · pin ${pin}(?!\\d)`)}).first().locator('.search-side',{hasText:'Top'}).click();await frames(page);}
 await page.locator('#savedTraces').click();await page.locator('.saved-chosen').waitFor();const text=await words(page,'savedMenu');await page.locator('.saved-row input').fill('Video');await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.saved-row input')?.value==='');const after=await words(page,'savedMenu');await page.keyboard.press('Escape');await page.locator('#savedMenu').waitFor({state:'hidden'});return {text,after};
}
async function tick(page){await page.locator('#projectTab').click();await page.locator('#projectTraces').click();await title(page,'Saved circuits in this project');await page.locator('.backup-pick',{hasText:'Video'}).locator('input').check();await page.locator('#projectTraces',{hasText:'(1)'}).waitFor();await press(page,'Done');await closed(page);}
const backup=(page,name)=>page.locator('#backupDialog').getByRole('button',{name,exact:typeof name==='string'}).click();
const backupTitle=(page,text)=>page.locator('#backupTitle',{hasText:text}).waitFor();
const openBackup=async page=>{await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();await backupTitle(page,'Save and Import');};
const absent=async page=>{const there=await page.locator('#projects').count();return {pass:!there,detail:`Projects buttons in the toolbar: ${there}`};};

const check=(id,name,yourCheck,steps,expected,run,more={})=>({id,name,yourCheck,steps,release:NONE,branch:expected,run:(app,version)=>version==='release'?absent(app.page):run(app),...more});
const TABLET={options:{viewport:{width:1180,height:820},hasTouch:true,isMobile:true}},PHONE={options:{viewport:{width:390,height:844},hasTouch:true,isMobile:true}};
const fits=(page,selector)=>page.evaluate(selector=>[...document.querySelectorAll(selector)].filter(el=>el.getClientRects().length).every(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth;}),selector);
const checks=[
 check(1,'How projects look',true,`${NEW('Test one')} ${CIRCUIT} ${TICK} ${FOLDER} Click the bin beside Test one, look at the window, and click Cancel. Press Esc.`,'The orange folder matches the other toolbar buttons. While the project is open its background is blue, a strip under the toolbar says Project: Test one and Saved, and the panel has a Project tab. The bookmark menu, the list of projects, the Saved circuits window and the Delete this project? window are clear and easy to read, and the icons are easy to tell apart.',
  async({page})=>{await createHere(page,'Test one');const s=await strip(page);await circuit(page);await tick(page);await list(page);const l=await rows(page);await press(page,'Delete Test one');await title(page,'Delete this project?');const d=await words(page);await press(page,'Cancel');await title(page,'Projects');await shut(page);
   return {pass:s==='Project: Test one Saved'&&same(l,[A1200,'Test one (open)'])&&/Export first Cancel Delete project/.test(d),detail:`${s}; ${l.join(', ')}; ${d} How it looks is not checked.`};}),
 check(2,'How a change that is not saved looks',true,`${NEW('Test one')} ${CONSOLE} ${FAIL_ONCE} Close the console. ${FOLDER} Click the pencil beside Test one, type Test two and press Enter. Press Esc. Look at the strip, then click Try again in it.`,'The strip turns amber and is easy to notice and read. It shows Test two, "Not saved: the browser refused to store the change. It is still on screen." and Try again. After Try again it goes back to its usual colour and says Saved.',
  async({page})=>{await createHere(page,'Test one');await page.evaluate(FAIL_ONCE);await rename(page,'Test one','Test two');await shut(page);const a=await strip(page),before=await stored(page);await page.locator('#projectStrip').getByRole('button',{name:'Try again'}).click();await says(page,/^Saved$/);const b=await strip(page),after=await stored(page);
   return {pass:a==='Project: Test two Not saved: the browser refused to store the change. It is still on screen. Try again'&&b==='Project: Test two Saved'&&same([before,after],[['Test one'],['Test two']]),detail:`${a}; then ${b}. How it looks is not checked.`};}),
 check(3,'The note when the board data has changed',true,`${NEW('Test one')} ${CONSOLE} ${CHANGED_DATA} Close the console, press F5 and look at the Project tab.`,'The Project tab has a note headed "The board data in the app has changed". It explains clearly that results you recorded before the change may no longer be valid, and that nothing in the project has been altered or deleted.',
  // The owner did the checks one after the other, with projects left over from the ones before.
  async({page})=>{await createHere(page,'Left over');await createHere(page,'Test one');await page.evaluate(CHANGED_DATA);await reload(page);await opened(page,'Test one');const note=await page.locator('.project-note').innerText();
   return {pass:/^The board data in the app has changed/.test(note)&&/may no longer be valid/.test(note)&&/Nothing in the project has been altered or deleted/.test(note),detail:note.replace(/\s+/g,' ')+' Whether it is clear is not checked.'};}),
 check(4,'Tablet',true,`On your tablet: ${NEW('Test one')} ${CIRCUIT} ${TICK} ${FOLDER} Tap the pencil beside Test one, change the name to Test two and tap Rename. Close the window, then tap the × in the strip.`,'Everything fits the screen and is easy to tap, also with the on-screen keyboard open. The strip shows Test two after renaming, and goes when you tap its ×.',
  async({page})=>{await createHere(page,'Test one');await circuit(page);await tick(page);await list(page);const fit=await fits(page,'#projectsDialog,.project-icons button,#toolbar>*,#projectStrip *');await press(page,'Rename Test one');await title(page,'Rename project');await page.locator('#projectsDialog input').fill('Test two');await press(page,'Rename');await title(page,'Projects');await shut(page);const s=await strip(page);await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).tap();await page.locator('#projectStrip').waitFor({state:'hidden'});
   return {pass:fit&&s==='Project: Test two Saved',detail:`fits 1180 × 820: ${fit}; ${s}; then no strip. An emulated tablet, without its on-screen keyboard.`};},TABLET),
 // Both ways of closing the note. A new page in the same browser has no session of its own, as when the app is opened again.
 check(19,'Closing the board data note',true,`${NEW('Test one')} ${CONSOLE} ${CHANGED_DATA} Close the console and press F5. In the note in the Project tab, click Dismiss, then press F5 again. Close the app's tab and open the app again in a new one. This time tick Don't show this again until the next change, and click Dismiss. Close the tab and open the app again.`,'The tick box and the Dismiss button look right in the note and are easy to use. The first Dismiss closes the note, and it stays closed after F5. It is back when you open the app again. With the box ticked it stays closed when you open the app again.',
  async({page})=>{await createHere(page,'Test one');await page.evaluate(CHANGED_DATA);await reload(page);await opened(page,'Test one');
   const seen=[],look=async p=>{await opened(p,'Test one');seen.push(await p.locator('.project-note').count());},dismiss=p=>p.locator('.project-note').getByRole('button',{name:'Dismiss'}).click(),url=page.url();
   const again=async()=>{const p=await page.context().newPage();p.setDefaultTimeout(30000);await p.goto(url,{waitUntil:'load'});await waitForApp(p,60000);return p;};
   await look(page);await dismiss(page);await look(page);await reload(page);await look(page);let next=await again();await look(next);
   await next.locator('.project-note input').check();await dismiss(next);await says(next,/^Saved$/);await look(next);await next.close();next=await again();await look(next);await next.close();
   return {pass:same(seen,[1,0,0,1,0,0]),detail:`notes shown at first, after Dismiss, after F5, in a new tab, after Dismiss with the tick, in a new tab: ${seen.join(', ')}. How it looks is not checked.`};}),
 check(5,'No projects yet, and a name is needed',false,`${FOLDER} Read the window, then click the folder with a plus. Leave the name empty.`,'The window starts "Each project groups work for one Amiga." and says "No projects yet". In New project, Create and open cannot be clicked until there is a name. The board in view is already chosen.',
  async({page})=>{await list(page);const text=await words(page);await press(page,'New project');await title(page,'New project');const go=page.locator('#projectsDialog .is-primary'),off=await go.isDisabled(),board=await page.locator('#projectsDialog select option:checked').innerText();await page.locator('#projectsDialog input').fill('A');const on=await go.isEnabled();
   return {pass:/Each project groups work for one Amiga\. You can create multiple projects, each linked to a board type\. Projects stay saved in this browser until you delete them\. You can export projects and load them again later\./.test(text)&&/No projects yet/.test(text)&&off&&on&&board===A1200,detail:`${text}; without a name: ${off?'off':'on'}, with one: ${on?'on':'off'}; board: ${board}`};}),
 check(6,'Still open after F5',false,`${NEW('Test one')} Press F5.`,'The strip still says Project: Test one, and the Project tab is in view.',
  async({page})=>{await createHere(page,'Test one');await preferencesSaved(page,{panelTab:'project'});await reload(page);await opened(page,'Test one');const s=await strip(page),tab=await page.locator('#projectBody').isVisible();return {pass:s==='Project: Test one Saved'&&tab,detail:`${s}; Project tab in view: ${tab}`};}),
 check(7,'A project for another board',false,`${NEW('Test one')} ${FOLDER} Click the folder with a plus, type Other board, choose Amiga 500 — Rev 8A and click Create and open. ${FOLDER} Click the open icon beside Test one.`,'Creating Other board changes to the Amiga 500, with Other board in the strip. The list has both, each under its board. Opening Test one changes back to the Amiga 1200, with Test one in the strip.',
  async({page})=>{await createHere(page,'Test one');await create(page,'Other board',A500);await Promise.all([page.waitForEvent('load'),press(page,'Create and open')]);await arrives(page,'a500-rev8a');await opened(page,'Other board');const a=await strip(page);await list(page);const l=await rows(page);await Promise.all([page.waitForEvent('load'),press(page,'Open Test one')]);await arrives(page,'a1200-rev2b');await opened(page,'Test one');const b=await strip(page);
   return {pass:/Other board/.test(a)&&/Test one/.test(b)&&same(l,[A500,'Other board (open)',A1200,'Test one']),detail:`${a}; ${l.join(', ')}; ${b}`};}),
 check(8,'Leaving a project',false,`${NEW('Test one')} Click the × in the strip. ${FOLDER}`,'The strip and the Project tab go, and the panel is headed Connection details again. Test one is still in the list, no longer marked Open.',
  async({page})=>{await createHere(page,'Test one');await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await page.locator('#projectStrip').waitFor({state:'hidden'});const tabs=await page.locator('#panelTabs').isVisible(),head=await page.locator('#panelBar h2').isVisible();await list(page);const l=await rows(page);return {pass:!tabs&&head&&same(l,[A1200,'Test one']),detail:`tabs: ${tabs}; heading: ${head}; ${l.join(', ')}`};}),
 check(9,'Picking a circuit while a project is open',false,`${NEW('Test one')} In the search box, type CN9 and choose Top beside pin 3, RED. Then click the Project tab.`,'The panel changes to Connection details for the pin. The Project tab brings the project back, and the pin stays selected.',
  async({page})=>{await createHere(page,'Test one');await page.locator('#search').fill('CN9');await page.locator('.search-row').filter({hasText:/^CN9 · pin 3(?!\d)/}).first().locator('.search-side',{hasText:'Top'}).click();await frames(page);const a=await page.locator('#connectionBody').isVisible();await page.locator('#projectTab').click();const b=await page.locator('#projectBody').isVisible(),n=await page.evaluate(()=>selections.length+(selections.length?0:Number(Boolean(selectedDot))));return {pass:a&&b&&n===1,detail:`Connection details: ${a}; then Project: ${b}; selected: ${n}`};}),
 check(10,'Saved circuits: the wording, adding and removing',false,`${NEW('Test one')} ${CIRCUIT} ${TICK} Click Saved circuits (1), untick Video and click Done. Click the bookmark icon.`,'The bookmark menu says Save selected circuits, 2 circuits selected and Saved circuits · this board. The button in the Project tab counts (1), then (0). Video is still in the bookmark menu at the end.',
  async({page})=>{await createHere(page,'Test one');const {text,after}=await circuit(page);await tick(page);await page.locator('#projectTraces').click();await title(page,'Saved circuits in this project');await page.locator('.backup-pick',{hasText:'Video'}).locator('input').uncheck();await page.locator('#projectTraces',{hasText:'(0)'}).waitFor();await press(page,'Done');await closed(page);await page.locator('#savedTraces').click();await page.locator('.saved-item').waitFor();const end=await words(page,'savedMenu');
   return {pass:/Save selected circuits/i.test(text)&&/2 circuits selected/.test(text)&&/Saved circuits · this board/i.test(after)&&!/trace/i.test(text+after)&&/Video/.test(end),detail:`${text}; ${after}`};}),
 check(11,'A change made in another tab at the same time',false,`${NEW('Test one')} ${CONSOLE} ${ELSEWHERE} It acts as another tab, 10 seconds later. Close the console straight away. ${FOLDER} Click the pencil beside Test one, type Mine, and wait until the 10 seconds are over. Press Enter, then Esc. Then click Load the newer version and add my change in the strip.`,'The strip turns amber: "This project was changed in another tab. Your last change is not saved yet." After the click it says Saved, with the name Mine.',
  async({page})=>{await createHere(page,'Test one');await page.evaluate(ELSEWHERE+';0');await list(page);await press(page,'Rename Test one');await title(page,'Rename project');await page.locator('#projectsDialog input').fill('Mine');for(const end=Date.now()+20000;(await stored(page))[0]!=='Changed elsewhere';)if(Date.now()>end)throw new Error('the other change was not made');await page.keyboard.press('Enter');await title(page,'Projects');await shut(page);const a=await strip(page),kept=await stored(page);await page.locator('#projectStrip').getByRole('button',{name:'Load the newer version'}).click();await says(page,/^Saved$/);const b=await strip(page),now=await stored(page);
   return {pass:/This project was changed in another tab\. Your last change is not saved yet\. Load the newer version and add my change$/.test(a)&&same(kept,['Changed elsewhere'])&&b==='Project: Mine Saved'&&same(now,['Mine']),detail:`${a}; stored then: ${kept}; ${b}; stored after: ${now}`};}),
 check(12,'Leaving with a change that is not saved',false,`${NEW('Test one')} ${CONSOLE} ${FAIL_ALWAYS} Close the console. ${FOLDER} Click the pencil beside Test one, type Test two and press Enter. Press Esc. Press F5 and choose to stay on the page. Choose Amiga 500 Rev 8A in the board menu and click Cancel. Click the × in the strip, then Leave without saving. ${FOLDER}`,'F5 brings up the browser\'s own warning, in its own words. The board menu and the × each bring up "Leave without saving?". Cancel stays on the Amiga 1200 with Test two still in the strip. After Leave without saving the strip goes, and the list has Test one: only the last change was lost.',
  async({page})=>{await createHere(page,'Test one');await page.evaluate(FAIL_ALWAYS);await rename(page,'Test one','Test two');await shut(page);await says(page,'Not saved');
   const warned=page.waitForEvent('dialog');await page.evaluate(()=>{setTimeout(()=>location.reload(),0);});const dialog=await warned,type=dialog.type();await dialog.dismiss();
   await page.evaluate(()=>{const s=document.getElementById('boardSelect');s.value='a500-rev8a';s.dispatchEvent(new Event('change',{bubbles:true}));});await title(page,'Leave without saving?');await press(page,'Cancel');await closed(page);const board=await page.evaluate(()=>BOARD.manifest.id),s=await strip(page);
   await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await title(page,'Leave without saving?');await press(page,'Leave without saving');await page.locator('#projectStrip').waitFor({state:'hidden'});await list(page);const l=await rows(page);
   return {pass:type==='beforeunload'&&board==='a1200-rev2b'&&/Test two/.test(s)&&same(l,[A1200,'Test one']),detail:`browser's warning: ${type}; after Cancel: ${board}, ${s}; at the end: ${l.join(', ')}`};}),
 check(13,'Delete a project, and bring it back',false,`${NEW('Test one')} ${CIRCUIT} ${TICK} ${FOLDER} Click the bin beside Test one, then Export first, and save the file. Click Delete project. Close the window. Open Settings and choose Save and Import, Import a file, Choose a file, and pick the saved file. Click Import 1 item, then Done. ${FOLDER} Click the open icon beside Test one.`,'After Delete project the list says "Test one" was deleted, and the strip goes. Video is still a saved circuit, so the import has 1 item: the project is New, and Video is Already on this board. Test one opens again, with Saved circuits (1).',
  async({page})=>{await createHere(page,'Test one');await circuit(page);await tick(page);await list(page);await press(page,'Delete Test one');await title(page,'Delete this project?');const waiting=page.waitForEvent('download');await press(page,'Export first');const download=await waiting,file=path.join(work,`${++made}-${download.suggestedFilename()}`);await download.saveAs(file);await page.locator('#projectsDialog .backup-status:not(:empty)').waitFor();
   await press(page,'Delete project');await title(page,'Projects');const said=await words(page),s=await strip(page),left=await stored(page);await shut(page);
   await openBackup(page);await backup(page,'Import a file');await backupTitle(page,'Import a file');const chooser=page.waitForEvent('filechooser');await backup(page,'Choose a file');await (await chooser).setFiles(file);await backupTitle(page,'Check the import');const chips=(await page.locator('.backup-chip').allTextContents()).sort();await backup(page,'Import 1 item');await backupTitle(page,'Import finished');await backup(page,'Done');
   await list(page);await press(page,'Open Test one');await closed(page);await opened(page,'Test one');const n=await page.locator('#projectTraces').innerText();
   return {pass:/“Test one” was deleted\./.test(said)&&s==='no strip'&&same(left,['Video'])&&same(chips,['Already on this board','New'])&&n==='Saved circuits (1)',detail:`“Test one” was deleted; ${s}; left: ${left}; import: ${chips.join(', ')}; ${n}`};}),
 check(14,'A project takes its circuits into the file',false,`${NEW('Test one')} ${CIRCUIT} ${TICK} Open Settings and choose Save and Import. Untick Test one, then tick it again.`,'Video is ticked, cannot be unticked, and says "goes with its project". With Test one unticked, Video can be unticked too. With it ticked again, Export 2 items is offered.',
  async({page})=>{await createHere(page,'Test one');await circuit(page);await tick(page);await openBackup(page);const box=name=>page.locator('.backup-pick',{hasText:name}).locator('input'),video=box('Video'),seen=[];const look=async()=>seen.push(`${await video.isChecked()?'ticked':'not ticked'}, ${await video.isDisabled()?'locked':'free'}, ${/goes with its project/.test(await words(page,'backupDialog'))?'note':'no note'}`);await look();await box('Test one').uncheck();await look();await box('Test one').check();await look();const go=await page.locator('.backup-actions .is-primary').innerText();
   return {pass:same(seen,['ticked, locked, note','ticked, free, no note','ticked, locked, note'])&&go==='Export 2 items',detail:`${seen.join('; ')}; ${go}`};}),
 check(15,'Delete saved data: circuits and projects apart',false,`${NEW('Test one')} ${CIRCUIT} ${TICK} Open Settings and choose Save and Import, then Delete saved data. Untick all but Saved circuits and click Delete selected. When the app has opened again, do the same with all but Repair projects unticked.`,'The window lists Saved circuits (1 set on 1 board) and Repair projects (1 project on 1 board). The first time Video goes and Test one is still open, with Saved circuits (0). The second time the strip goes too.',
  async({page})=>{await createHere(page,'Test one');await circuit(page);await tick(page);let text='';
   const only=async name=>{await openBackup(page);await backup(page,'Delete saved data');await backupTitle(page,'Delete saved data?');text=text||await words(page,'backupDialog');for(const other of ['Saved circuits','Repair projects','Settings','Board views'])if(other!==name)await page.locator('.backup-types .backup-pick',{hasText:other}).locator('input').uncheck();await Promise.all([page.waitForEvent('load'),backup(page,'Delete selected')]);await arrives(page,'a1200-rev2b');};
   await only('Saved circuits');await opened(page,'Test one');const n=await page.locator('#projectTraces').textContent(),a=await stored(page);await only('Repair projects');const s=await strip(page),b=await stored(page);
   return {pass:/Saved circuits 1 set on 1 board Repair projects 1 project on 1 board/.test(text)&&same(a,['Test one'])&&n==='Saved circuits (0)'&&!b.length&&s==='no strip',detail:`${text}; then ${a}, ${n}; then ${s}, ${b.length} left`};}),
 check(16,'Phone',false,`On a phone: ${NEW('Test one')} ${FOLDER}`,'The toolbar buttons, the strip and the window fit the width of the screen, with nothing cut off.',
  async({page})=>{await createHere(page,'Test one');const a=await fits(page,'#toolbar>*,#projectStrip *,#panelTabs button');await list(page);const b=await fits(page,'#projectsDialog,.project-icons button'),wide=await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth);return {pass:a&&b&&wide,detail:`390 × 844: toolbar and strip ${a}, window ${b}, no sideways scrolling ${wide}. An emulated phone.`};},PHONE),
 check(17,'Keyboard',false,`${FOLDER} Press F, then /, then Esc.`,'F and / do nothing while the window is open. Esc closes it, and the orange folder has the focus.',
  async({page})=>{await page.locator('#zoomIn').click();await frames(page);const view=()=>page.evaluate(()=>testArt.viewText()),a=await view();await list(page);await page.keyboard.press('f');await page.keyboard.press('/');const inside=await page.evaluate(()=>document.getElementById('projectsDialog').contains(document.activeElement)),b=await view();await shut(page);await page.waitForFunction(()=>document.activeElement.id==='projects');return {pass:inside&&a===b,detail:`view unchanged: ${a===b}; focus stayed in the window: ${inside}`};}),
 {id:18,name:'Without a project (control)',yourCheck:false,steps:'Choose Amiga 1200 Rev 2B in the board menu. Open no project. In the search box, type CN9 and choose pin 3, on the Top side. Press Space, then Esc.',release:'The panel is headed Connection details and shows the pin. Space changes to the Bottom side, and Esc clears the selection.',branch:'The same as v0.30.00.',
  async run({page}){
   // The release lists each side of a pin as a result of its own.
   await page.locator('#search').fill('CN9');const side=page.locator('.search-row').filter({hasText:/^CN9 · pin 3(?!\d)/}).first().locator('.search-side',{hasText:'Top'}),old=page.locator('#searchResults>button[data-dot]').filter({hasText:/^\s*CN9 · \w+ · pin (pin ?)?3(?!\d)/}).filter({hasText:/top/i}).first();
   await side.or(old).first().waitFor();await side.or(old).first().click();await frames(page);
   const head=await page.locator('.connection-card h2').first().innerText(),panel=(await page.locator('.connection-card').innerText()).includes('CN9');await page.keyboard.press('Space');await page.waitForFunction(()=>document.getElementById('sideToggle').dataset.side==='BOT');await page.keyboard.press('Escape');await frames(page);
   const gone=!(await page.locator('.connection-card').innerText()).includes('CN9');return {pass:/Connection details/i.test(head)&&panel&&gone,detail:`${head}; shows CN9: ${panel}; cleared by Esc: ${gone}`};}}
];

(async()=>{
 const results=[];let browserVersion='';
 const walk=async one=>{
  const row={id:one.id,name:one.name,yourCheck:one.yourCheck,steps:one.steps,expected:{release:one.release,branch:one.branch},automated:{}};
  for(const version of ['release','branch']){
   // A profile on disk for each, as a browser of its own has.
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'walk-282-')),errors=[];let context,outcome;
   try{
    context=await playwright.chromium.launchPersistentContext(profile,{viewport:{width:1440,height:900},...one.options});browserVersion=context.browser()?.version()||browserVersion;
    await context.addInitScript(pageTools,'canvas');await context.addInitScript(()=>{delete window.showSaveFilePicker;});
    const page=context.pages()[0]||await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board=a1200-rev2b');await waitForApp(page,60000);
    outcome=await one.run({page},version);
   }catch(error){outcome={pass:false,detail:error.message.split('\n')[0]};}
   if(errors.length)outcome={pass:false,detail:'page errors: '+errors.join('; ')};
   row.automated[version]={result:outcome.pass?'Pass':'Fail',detail:outcome.detail};
   await context?.close();fs.rmSync(profile,{recursive:true,force:true});
  }
  results.push(row);
 };
 const waiting=[...checks];
 try{await Promise.all([1,2,3,4].map(async()=>{while(waiting.length)await walk(waiting.shift());}));}finally{fs.rmSync(work,{recursive:true,force:true});}
 results.sort((a,b)=>a.id-b.id);
 for(const row of results)console.log(`${String(row.id).padStart(2)} ${row.name}\n   release: ${row.automated.release.result} — ${row.automated.release.detail}\n   new:     ${row.automated.branch.result} — ${row.automated.branch.detail}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({browser:browserVersion,control,checks:results},null,1));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
