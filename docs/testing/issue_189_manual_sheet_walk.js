'use strict';
// Issue #189 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// browser profile with the app opened from disk, on the latest release and on the new version, and prints
// one Pass / Fail / Not automatable result per check and version. A pass means that version did what the
// sheet's expected column for it says. The sheet's Automated columns are filled from this output, never by
// judgement. Each check carries its own sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_189_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_189_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as v0.19.00.',NO_BOX='There is no Accelerated rendering item in the Settings menu, so there is nothing to change. Choose Pass if that is so.';
const ANDROID='Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0';

// What draws the board, what the menu says, and where on which board the person is.
const state=page=>page.evaluate(()=>{const on=typeof renderer!=='undefined'&&!!renderer,box=document.getElementById('acceleratedRendering');
 return {drawing:on?'canvas':'svg',ticked:box?box.checked:null,note:document.getElementById('renderingNote')?.textContent??null,lit:on?renderer.element('svg_drawbox').querySelectorAll('.net-selected').length:document.querySelectorAll('.net-selected').length,
  text:document.getElementById('selectedInfo').innerText.replace(/\s+/g,' '),place:JSON.stringify([BOARD.manifest.id,side,[vb.x,vb.y,vb.w,vb.h].map(v=>+v.toFixed(3)),document.getElementById('pcbColour').value])};});
const say=s=>`drawn as ${s.drawing}; tick box ${s.ticked===null?'absent':s.ticked?'ticked':'not ticked'}; note ${s.note===null?'absent':'"'+s.note+'"'}`;
const noBox=s=>s.drawing==='svg'&&s.ticked===null&&s.note===null;
const isOff=s=>s.drawing==='svg'&&s.ticked===false&&s.note==='Rendering: SVG (accelerated off)';
const isOn=(s,how='GPU (default)')=>s.drawing==='canvas'&&s.ticked===true&&s.note==='Rendering: Canvas, '+how;
async function press(page){await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load',{timeout:60000}),page.getByLabel('Accelerated rendering').click()]);await waitForApp(page,60000);}
async function choose(page,board){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==board)await switchBoard(page,board);}
async function find(page,query,start){
 await page.locator('#search').fill(query);const result=page.locator('#searchResults button[data-dot]').filter({hasText:start}).first();await result.waitFor();await result.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
}
const manual=null;

const checks=[
 {id:1,name:'The tick box and the note in Settings',yourCheck:true,
  steps:'In Firefox on the desktop, open index.html and wait for the board. Click Settings. Look below Reset view settings, then at the small text at the bottom of the menu.',
  release:'There is no Accelerated rendering item, and nothing below Application version.',
  branch:'Accelerated rendering is below Reset view settings, with a tick. The small text at the bottom says Rendering: Canvas, GPU (default). It is readable without standing out.',
  async run(page,version){const s=await state(page);return {pass:version==='release'?noBox(s):isOn(s),detail:say(s)};}},
 {id:2,name:'Smooth dragging and zooming on the desktop',yourCheck:true,
  steps:'In Firefox on the desktop, choose Amiga 1200 — Rev 1D.1 and click Fit. Drag the board around for a few seconds, then zoom in and out with the mouse wheel.',
  release:'The board follows the mouse in visible steps.',branch:'The board follows the mouse smoothly. It turns sharp straight after you stop.',run:manual},
 {id:3,name:'Every board looks right on the desktop',yourCheck:true,
  steps:'In Firefox on the desktop, choose each board in turn. For each one look at Top and Bottom after Fit, then zoom in close on any chip. Put the name of any board that looks wrong in Notes.',
  release:'Each board is complete, with nothing missing or out of place. The Amiga 2000 EATX is not in this version.',branch:'Each board is complete, with nothing missing or out of place, including the Amiga 2000 EATX and its two inner layers.',run:manual},
 {id:4,name:'Every board in Firefox on Android',yourCheck:true,
  steps:'In Firefox on your phone or tablet, open the website for each version (see Setup). Choose each board in turn. For each one zoom in close, make a long drag, change side, then tap a ground pad. Put the name of any board that looks wrong in Notes.',
  release:'Nothing is out of place. Dragging is slow and jerky.',branch:'Nothing is out of place, at any zoom, on either side or with ground selected. Dragging is smooth.',run:manual},
 {id:5,name:'The note in Firefox on Android',yourCheck:true,userAgent:ANDROID,viewport:{width:378,height:728},
  steps:'In Firefox on your phone or tablet, open the website for each version and tap Settings. Look at the small text at the bottom of the menu.',
  release:'There is nothing below Application version.',branch:'It says Rendering: Canvas, CPU (Firefox on Android). Accelerated rendering is still ticked.',
  async run(page,version){const s=await state(page);return {pass:version==='release'?noBox(s):isOn(s,'CPU (Firefox on Android)'),detail:say(s)};}},
 {id:6,name:'The glow round a large net',yourCheck:true,
  steps:'In Firefox on the desktop, choose Amiga 500 — Rev 8A and click Fit. Type LINE321 in the search box and click the result that starts with U6. Look at the glow round the tracks, then click Clear selection.',
  release:'Each highlighted track has its own glow.',branch:'The highlighted tracks have one glow round all of them together. The net is as easy to see as in v0.19.00.',run:manual},
 {id:7,name:'Turning it off keeps your place',
  steps:'In Firefox on the desktop, choose CD32 — Rev 3, change to the Bottom side, set the colour to Black and click Zoom in twice. Click Settings, then untick Accelerated rendering.',
  release:NO_BOX,branch:'The page reloads. The CD32 is still shown at the same place, on the Bottom side in black. In Settings the box is not ticked, and the small text says Rendering: SVG (accelerated off).',
  async run(page,version){
   await choose(page,'cd32-rev3');await showSide(page,'BOT');await page.locator('#pcbColour').selectOption('black');for(let i=0;i<2;i++)await page.locator('#zoomIn').click();
   const before=await state(page);if(before.ticked===null)return {pass:version==='release'&&noBox(before),detail:say(before)};
   await press(page);const s=await state(page);return {pass:version==='branch'&&isOff(s)&&s.place===before.place,detail:`${say(s)}; place kept: ${s.place===before.place}`};}},
 {id:8,name:'The choice is remembered',
  steps:'In Firefox on the desktop, click Settings and untick Accelerated rendering. Wait for the page to reload, then close Firefox completely. Open index.html again, choose Amiga 1200 — Rev 1D.1 and click Settings.',
  release:NO_BOX,branch:'Accelerated rendering is still not ticked, and the small text says Rendering: SVG (accelerated off).',profile:true,
  async run(page,version,{reopen}){
   const first=await state(page);if(first.ticked===null)return {pass:version==='release'&&noBox(first),detail:say(first)};
   await press(page);const later=await reopen();await choose(later,'a1200-rev1d1');const s=await state(later);return {pass:version==='branch'&&isOff(s),detail:'browser closed and opened again: '+say(s)};}},
 {id:9,name:'Reset view settings leaves it alone',
  steps:'In Firefox on the desktop, click Settings and untick Accelerated rendering. Wait for the page to reload. Click Settings, then Reset view settings, then OK. Press F5 and click Settings.',
  release:NO_BOX,branch:'Accelerated rendering is still not ticked.',
  async run(page,version){
   const first=await state(page);if(first.ticked===null)return {pass:version==='release'&&noBox(first),detail:say(first)};
   await press(page);page.once('dialog',dialog=>dialog.accept());await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();await page.waitForFunction(()=>document.activeElement.id==='settingsToggle');
   await page.reload();await waitForApp(page,60000);const s=await state(page);return {pass:version==='branch'&&isOff(s),detail:say(s)};}},
 {id:10,name:'Turning it on again',
  steps:'In Firefox on the desktop, click Settings and untick Accelerated rendering. Wait for the page to reload. Click Settings and tick it again.',
  release:NO_BOX,branch:'The page reloads. In Settings the box is ticked, and the small text says Rendering: Canvas, GPU (default).',
  async run(page,version){
   const first=await state(page);if(first.ticked===null)return {pass:version==='release'&&noBox(first),detail:say(first)};
   await press(page);const off=await state(page);await press(page);const s=await state(page);return {pass:version==='branch'&&isOff(off)&&isOn(s),detail:say(s)};}},
 {id:11,name:'An ordinary signal still selects',
  steps:'In Firefox on the desktop, choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page,version,{seen}){
   await choose(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await find(page,'LINE321',/^\s*U6\b/);
   const s=await state(page),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>s.text.includes(part));seen[version]=JSON.stringify([s.text,s.lit,s.place]);
   return {pass:named.length===2&&s.lit>0&&(version==='release'||seen.branch===seen.release),detail:`panel shows ${named.join(', ')||'none of the expected text'}; ${s.lit} items highlighted; drawn as ${s.drawing}`+(version==='branch'?`; same text, items and view as v0.19.00: ${seen.branch===seen.release}`:'')};}},
 {id:12,name:'The benchmark',
  steps:'In Firefox on the desktop, open index.html. Click at the end of the address, type ?benchmark and press Enter. If a Benchmark panel opens, click Start and wait until the button says Start again. Then click Close.',
  release:'The app opens as usual, with no Benchmark panel.',
  branch:'A Benchmark panel opens at the bottom left. After Start, the Canvas, GPU column fills in. After Close, the panel is gone and the board is as it was.',
  async run(page,version){
   await page.goto(page.url()+'?benchmark');await waitForApp(page,60000);const panel=page.locator('#benchmark');
   if(!await panel.waitFor({timeout:3000}).then(()=>true,()=>false))return {pass:version==='release',detail:'no Benchmark panel'};
   const before=await state(page);await page.locator('#benchmarkStart').click();await page.getByRole('button',{name:'Start again'}).waitFor({timeout:120000});
   const results=await panel.locator('tr td:nth-child(3)').allTextContents(),filled=results.filter(text=>/^\d+ (fps|ms)/.test(text)).length;
   await Promise.all([page.waitForEvent('load',{timeout:60000}),panel.getByRole('button',{name:'Close'}).click()]);await waitForApp(page,60000);
   const gone=await panel.count()===0,same=(await state(page)).place===before.place;
   return {pass:version==='branch'&&results.length===7&&filled===7&&gone&&same,detail:`${filled} of ${results.length} results in the Canvas, GPU column; panel gone after Close: ${gone}; board as it was: ${same}`};}}
];

async function runCheck(type,browserName,check,version,shared){
 if(!check.run)return {id:check.id,version,browser:browserName,result:'Not automatable',detail:'Appearance, smoothness or a real phone: needs a person'};
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'issue189-')),errors=[],options={viewport:check.viewport||{width:1440,height:900},...(check.userAgent?{userAgent:check.userAgent}:{})};
 let context,r,browserVersion='';
 // A browser profile on disk, so that "close the browser" is really done.
 const start=async()=>{
  context=await type.launchPersistentContext(profile,{headless:true,...options});browserVersion=context.browser()?.version()||browserVersion;
  const page=context.pages()[0]||await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await waitForApp(page,60000);return page;
 };
 try{
  r=await check.run(await start(),version,{...shared,reopen:async()=>{await context.close();return start();}});
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context?.close();fs.rmSync(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});}
 return {id:check.id,version,browser:browserName,browserVersion,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const shared={seen:{}};
  // In order, release first: check 11 compares the new version with the release.
  for(const check of checks)for(const version of ['release','branch'])all.push(await runCheck(playwright[name],name,check,version,shared));
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion||''} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
