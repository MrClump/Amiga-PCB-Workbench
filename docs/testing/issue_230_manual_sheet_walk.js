'use strict';
// Issue #230 manual test sheet walk: Touch controls in the Settings menu. It follows each check of the owner's
// sheet as worded, in a fresh page opened from disk, on the latest release and on the new version, and prints
// one result per check and version. A pass means that version did what the sheet's expected column for it says.
// The sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_230_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.20.00 | tar -x -C <v0.20.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// Chromium only: it emulates the tablet and the laptop's touch screen. That says nothing about a real
// on-screen keyboard, or how a real tablet reports an attached one. Its emulated touch screen takes the mouse
// away, so for the laptop this script tells the page that the main pointer is a mouse.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_230_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const DEVICES={
 desktop:{viewport:{width:1400,height:900}},
 laptop:{viewport:{width:1400,height:900},hasTouch:true}, // With a mouse: see runCheck().
 tablet:{viewport:{width:800,height:1280},hasTouch:true,isMobile:true}
};
const SAME='The same as v0.20.00.',KEYS='Keyboard shortcuts',TOUCH='Touch controls',ONLY_KEYS='The menu has Keyboard shortcuts, and no Touch controls.';
const LIST=[['Tap a pad or track','Select its connection'],['Press and hold a pad or track','Select it and zoom to its whole connection'],['Tap an empty part of the board','Clear the selection'],['Drag with one finger','Move the board'],['Pinch with two fingers','Zoom in or out']];

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const press=(page,selector)=>page.locator(selector).click();
const menu=async page=>{
 await press(page,'#settingsToggle');
 const all=await page.locator('#settingsMenu button:visible').evaluateAll(items=>items.map(b=>b.firstChild.textContent.trim()));
 return all.filter(name=>name===KEYS||name===TOUCH);
};
const offers=(want,setUp)=>async(page,version)=>{if(setUp)await setUp(page);const got=await menu(page),expected=version==='release'?[KEYS]:want;return {pass:same(got,expected),detail:'the menu has '+(got.join(' and ')||'neither')};};
const isOpen=page=>page.evaluate(()=>Boolean(document.querySelector('dialog[open]')));
const look=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done({view:testArt.view(),lit:testArt.all('.net-selected').length})))));
const openTouch=async page=>{await press(page,'#settingsToggle');await press(page,'#openTouchControls');};
const absent=async page=>{const got=await menu(page);return {pass:!got.includes(TOUCH),detail:'the menu has '+got.join(' and ')};};

const checks=[
 {id:1,name:'The Settings menu on the tablet',yourCheck:true,device:'tablet',
  steps:'On your tablet, with no keyboard attached, open the development site in Firefox. Tap Settings.',
  release:ONLY_KEYS,branch:'The menu has Touch controls where Keyboard shortcuts used to be. Keyboard shortcuts is not there.',run:offers([TOUCH])},
 {id:2,name:'The Touch controls window',yourCheck:true,device:'tablet',
  steps:'On your tablet, tap Settings, then Touch controls. Read the window. Turn the tablet on its side and read it again.',
  release:'There is no Touch controls item.',branch:'A window titled Touch controls lists five gestures: tap a pad or track, press and hold a pad or track, tap an empty part of the board, drag with one finger, and pinch with two fingers. Each says what it does. The text is easy to read and nothing is cut off, both ways round.',
  async run(page,version){if(version==='release')return absent(page);await openTouch(page);
   const rows=await page.locator('#touchControls tr').evaluateAll(all=>all.map(r=>[...r.cells].map(c=>c.textContent))),fits=()=>page.locator('#touchDialog').evaluate(d=>{const r=d.getBoundingClientRect();return r.width>0&&r.left>=0&&r.top>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&d.scrollWidth<=d.clientWidth&&d.scrollHeight<=d.clientHeight;});
   const upright=await fits();await page.setViewportSize({width:1280,height:800});await page.waitForTimeout(300);const side=await fits();
   return {pass:same(rows,LIST)&&upright&&side,detail:`${rows.length} gestures; fits upright: ${upright}, on its side: ${side}`};}},
 {id:3,name:'Typing on the on-screen keyboard',yourCheck:true,device:'tablet',
  steps:'On your tablet, with no keyboard attached, reload the page. Tap the search box, type U6 on the on-screen keyboard and tap the first result. Then tap Settings.',
  release:ONLY_KEYS,branch:'The menu still has Touch controls, and no Keyboard shortcuts.',
  run:offers([TOUCH],async page=>{await press(page,'#search');await page.keyboard.type('U6');await page.locator('#searchResults button[data-dot]').first().click();})},
 {id:4,name:'A keyboard attached to the tablet',yourCheck:true,device:'tablet',
  steps:'If you have a keyboard for your tablet (Bluetooth or USB): attach it and reload the page. Tap the board, press F on the keyboard, then tap Settings. If you have no keyboard, choose Not tested.',
  release:ONLY_KEYS,branch:'The menu has both Keyboard shortcuts and Touch controls.',
  run:offers([KEYS,TOUCH],async page=>{await page.evaluate(()=>document.activeElement?.blur());await page.keyboard.press('f');})},
 {id:5,name:'Closing the window',device:'tablet',
  steps:'On your tablet, tap Settings, then Touch controls. Tap the cross. Open the window again and tap outside it.',
  release:'There is no Touch controls item.',branch:'The window closes both times.',
  async run(page,version){if(version==='release')return absent(page);await openTouch(page);const a=await isOpen(page);await press(page,'#touchClose');const b=await isOpen(page);await openTouch(page);const c=await isOpen(page);await page.touchscreen.tap(10,1270);await page.waitForTimeout(200);const d=await isOpen(page);
   return {pass:a&&!b&&c&&!d,detail:`open, then after the cross: ${b?'open':'closed'}; open again, then after a tap outside: ${d?'open':'closed'}`};}},
 {id:6,name:'Each gesture does what the list says',device:'tablet',
  steps:'On your tablet, tap Fit. Tap a pad. Tap an empty part of the board. Drag with one finger. Pinch with two fingers. Then press and hold a pad.',
  release:'The tap selects the connection. The tap on an empty part clears it. The drag moves the board and the pinch zooms in. The press and hold selects the connection and zooms to it.',branch:SAME,
  async run(page){
   const cdp=await page.context().newCDPSession(page),send=async(type,...points)=>{await cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id:id+1}))});await page.waitForTimeout(40);};
   const findPad=()=>page.evaluate(()=>{const r=document.getElementById('pcbSvg').getBoundingClientRect();for(const p of BOARD.pads){if(p.layer!=='TOP'||p.name==='Via'||BOARD.isGroundLine(p.traceId))continue;const c=testArt.centre(p.id);if(c.x<r.left+80||c.x>r.right-80||c.y<r.top+80||c.y>r.bottom-80)continue;const at=testArt.reach(p.id);if(at)return at;}return null;});
   const tap=async at=>{await send('touchStart',[at.x,at.y]);await send('touchEnd');await page.waitForTimeout(500);return look(page);};
   await press(page,'#fit');const a=await look(page),pad=await findPad(),b=await tap(pad);
   const empty=await page.evaluate(()=>{const r=document.getElementById('pcbSvg').getBoundingClientRect(),named=id=>id&&(ELEMENT_TO_LINE.has(id)||DOT_MAP.has(id));const mid={x:r.left+r.width/2,y:r.top+r.height/2};for(let d=0;d<350;d+=9)for(let i=0;i<16;i++){const x=Math.round(mid.x+d*Math.cos(i*Math.PI/8)),y=Math.round(mid.y+d*Math.sin(i*Math.PI/8));if(y<r.top+20||y>r.bottom-20)continue;if([[0,0],[4,0],[-4,0],[0,4],[0,-4]].every(([p,q])=>!named(testArt.hit(x+p,y+q)?.id)))return {x,y};}return null;});
   const c=await tap(empty);
   await send('touchStart',[400,400]);for(let i=1;i<=8;i++)await send('touchMove',[400-8*i,400]);await send('touchEnd');await page.waitForTimeout(300);const d=await look(page);
   await send('touchStart',[320,400],[480,400]);for(let i=1;i<=8;i++)await send('touchMove',[320-8*i,400],[480+8*i,400]);await send('touchEnd');await page.waitForTimeout(300);const e=await look(page);
   const held=await findPad();await send('touchStart',[held.x,held.y]);await page.waitForTimeout(800);await send('touchEnd');await page.waitForTimeout(500);const f=await look(page);
   const did={tap:b.lit>0&&same(a.view,b.view),empty:c.lit===0,drag:d.view[0]>c.view[0]&&Math.abs(d.view[2]-c.view[2])<1e-6,pinch:e.view[2]<d.view[2]*.9,hold:f.lit>0&&!same(e.view,f.view)};
   return {pass:Object.values(did).every(Boolean),detail:Object.entries(did).map(([k,v])=>k+': '+(v?'yes':'no')).join(', ')};}},
 {id:7,name:'A computer without a touch screen',device:'desktop',
  steps:'On a computer without a touch screen, click Settings.',release:ONLY_KEYS,branch:SAME,run:offers([KEYS])},
 {id:8,name:'A laptop with a touch screen',device:'laptop',
  steps:'On a laptop with a touch screen, click Settings.',release:ONLY_KEYS,branch:'The menu has both Keyboard shortcuts and Touch controls.',run:offers([KEYS,TOUCH])},
 {id:9,name:'The Keyboard shortcuts window is unchanged',device:'desktop',
  steps:'On a computer, press ? on the keyboard. Press Esc. Click Settings, then Keyboard shortcuts, and click the cross.',
  release:'The Keyboard shortcuts window opens both times, with seven board keys and three search box keys, and closes both times.',branch:SAME,
  async run(page){const state=()=>page.evaluate(()=>[document.getElementById('shortcutsDialog').open,document.querySelectorAll('#shortcutsBoard tr').length,document.querySelectorAll('#shortcutsSearch tr').length]);
   await page.keyboard.press('?');const a=await state();await page.keyboard.press('Escape');const b=await isOpen(page);await press(page,'#settingsToggle');await press(page,'#openShortcuts');const c=await state();await press(page,'#shortcutsClose');const d=await isOpen(page);
   return {pass:same(a,[true,7,3])&&!b&&same(c,[true,7,3])&&!d,detail:`${a[1]} board keys and ${a[2]} search box keys; closed after Esc: ${!b}, after the cross: ${!d}`};}}
];

async function runCheck(browser,check,version){
 const context=await browser.newContext(DEVICES[check.device]),errors=[];let r;
 try{
  await context.addInitScript(pageTools,'canvas');
  if(check.device==='laptop')await context.addInitScript(()=>{const ask=window.matchMedia.bind(window);window.matchMedia=query=>query==='(pointer: fine)'?{matches:true,media:query,addEventListener(){},removeEventListener(){}}:ask(query);});
  const page=await context.newPage();page.setDefaultTimeout(5000); // Loading has its own limit, in ready().page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await ready(page);
  r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:'chromium',browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),jobs=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),results=[];
 // Each check has a browser profile of its own, so two can run at a time.
 try{let next=0;await Promise.all([1,2].map(async()=>{for(let i;(i=next++)<jobs.length;)results[i]=await runCheck(browser,jobs[i].check,jobs[i].version);}));}finally{await browser.close();}
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
