'use strict';
// Issue #194 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one Pass / Fail result
// per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_194_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// The two checks on a real phone are walked at that phone's likely window size, without touch.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_194_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as v0.19.00.';
const NAMES={boardSelect:'board',search:'search',fit:'fit',zoomIn:'zoom in',zoomOut:'zoom out',sideToggle:'side',showOppositeSide:'opposite',fullscreenToggle:'fullscreen',pcbColour:'colour',settingsToggle:'settings'};
const ICONS='fit, zoom in, zoom out, side, opposite, fullscreen, colour';

// The toolbar's rows as seen: the controls in each, the space at each end, and the widest gap between two.
const rows=page=>page.evaluate(names=>{const bar=document.getElementById('toolbar').getBoundingClientRect(),found=[];
 for(const [id,name] of Object.entries(names)){let e=document.getElementById(id);if(id==='showOppositeSide')e=e.closest('label');const box=e.getBoundingClientRect(),middle=(box.top+box.bottom)/2;
  const row=found.find(row=>Math.abs(row.middle-middle)<12);if(row)row.controls.push({name,box});else found.push({middle,controls:[{name,box}]});}
 return found.map(({controls})=>({names:controls.map(c=>c.name).join(', '),left:Math.round(controls[0].box.left-bar.left),right:Math.round(bar.right-controls.at(-1).box.right),gap:Math.round(Math.max(0,...controls.slice(1).map((c,i)=>c.box.left-controls[i].box.right)))}));},NAMES);
// How much of the open Settings menu is off each side of the window, in pixels.
const menuOff=async page=>{await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();
 const off=await page.locator('#settingsMenu').evaluate(menu=>{const box=menu.getBoundingClientRect();return {left:Math.max(0,Math.round(-box.left)),right:Math.max(0,Math.round(box.right-innerWidth))};});await page.keyboard.press('Escape');return off;};
const say=(all,off)=>all.slice(-2).map(r=>`[${r.names}] space left ${r.left}, right ${r.right}, widest gap ${r.gap}`).join('; ')+(off?`; menu off screen: left ${off.left}, right ${off.right} px`:'');
const onRight=row=>row.right<=1&&row.gap<=10,onScreen=off=>off.left===0&&off.right===0;

const sideways=async(page,version)=>{const all=await rows(page),last=all.at(-1),off=await menuOff(page);
 return {pass:all.length===2&&last.names==='fullscreen, colour, settings'&&(version==='release'?last.left<=1&&last.right>50:onRight(last)&&onScreen(off)),detail:say(all,off)};};
const upright=async(page,version)=>{const all=await rows(page),last=all.at(-1),off=await menuOff(page);
 return {pass:version==='release'?last.names==='settings'&&last.left<=1&&off.left>100:last.names===ICONS+', settings'&&onRight(last)&&onScreen(off),detail:say(all,off)};};

const checks=[
 {id:1,name:'Phone held sideways: wrapped icons (the reported case)',yourCheck:true,viewport:{width:808,height:271},
  steps:'On your phone, open the website for each version (see Setup) and wait for the board. Hold the phone sideways. Look at the second row of the toolbar.',
  release:'Fullscreen, the colour menu and Settings are at the left of the second row, just right of the logo.',branch:'Fullscreen, the colour menu and Settings are at the right of the second row, side by side, under the icons above them.',run:sideways},
 {id:2,name:'Phone held upright: icons and Settings menu',yourCheck:true,viewport:{width:412,height:915},
  steps:'On your phone, open the website for each version and wait for the board. Hold the phone upright. Look at the icons under the search box, then tap Settings.',
  release:'Settings is alone on the last row, at the left. Its menu opens mostly off the left edge and cannot be read. (If your phone shows the colour menu on that row too, it is too narrow to show the fault: choose Not tested.)',branch:'The icons, colour menu and Settings end at the right edge, with no gap between them; on a narrower phone Settings is on a row of its own, at the right. The whole width of the Settings menu is on screen.',run:upright},
 {id:3,name:'Upright tablet: the icons sit together',yourCheck:true,viewport:{width:820,height:1180},
  steps:'On your tablet, or in Firefox on the desktop with Ctrl+Shift+M set to 820 × 1180, open each version and wait for the board. Hold the tablet upright. Look at the row of icons under the search box.',
  release:'The icons and colour menu are at the left and Settings is at the far right, with a wide gap between them.',branch:'The icons, colour menu and Settings are all together at the right, with no gap between them. The empty space is at the left.',
  async run(page,version){const all=await rows(page),last=all.at(-1);return {pass:last.names===ICONS+', settings'&&last.right<=1&&(version==='release'?last.left<=1&&last.gap>100:last.gap<=10&&last.left>100),detail:say(all)};}},
 {id:4,name:'Small phone, 360 px wide',viewport:{width:360,height:800},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 360 × 800. Look at the last two rows of the toolbar, then click Settings.',
  release:'The colour menu is at the left of the last row and Settings at its right, with a gap between them. The whole width of the Settings menu is on screen.',branch:'The colour menu follows the icons, and Settings is alone on the last row, at the right. The whole width of the Settings menu is on screen.',
  async run(page,version){const all=await rows(page),last=all.at(-1),off=await menuOff(page);
   return {pass:onScreen(off)&&(version==='release'?last.names==='colour, settings'&&last.left<=1&&last.gap>100:last.names==='settings'&&all.at(-2).names===ICONS&&all.slice(-2).every(onRight)),detail:say(all,off)};}},
 {id:5,name:'Narrow desktop window, 920 px wide',viewport:{width:920,height:700},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 920 × 700. Look at the second row of the toolbar, then click Settings.',
  release:'The controls on the second row are at its left, just right of the logo.',branch:'The controls on the second row are at its right, under the icons above them. The whole width of the Settings menu is on screen.',
  async run(page,version){const all=await rows(page),last=all.at(-1),off=await menuOff(page);
   return {pass:all.length===2&&(version==='release'?last.left<=1&&last.right>50:onRight(last)&&onScreen(off)),detail:say(all,off)};}},
 {id:6,name:'Full-size desktop window is unchanged',viewport:{width:1440,height:900},
  steps:'In Firefox on the desktop, open index.html in a window at least 1200 px wide. Look at the toolbar, then click Settings.',
  release:'Everything is on one row, ending with Settings at the right. The Settings menu opens below it, all on screen.',branch:SAME,
  async run(page,version,{positions}){const all=await rows(page),off=await menuOff(page);positions[version]=JSON.stringify(all);
   return {pass:all.length===1&&onRight(all[0])&&onScreen(off)&&(version==='release'||positions[version]===positions.release),detail:say(all,off)+(version==='branch'?`; same positions as v0.19.00: ${positions.branch===positions.release}`:'')};}},
 {id:7,name:'An ordinary signal still selects',viewport:{width:412,height:915},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 412 × 915. Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!=='a500-rev8a')await switchBoard(page,'a500-rev8a');
   await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),lit=await page.locator('.net-selected').count(),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2&&lit>0,detail:`panel shows ${named.join(', ')||'none of the expected text'}; ${lit} items highlighted`};}}
];

async function runCheck(browser,browserName,check,version,shared){
 const context=await browser.newContext({viewport:check.viewport}),errors=[];let r;
 try{const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await waitForApp(page,60000);
  r=await check.run(page,version,shared);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:browserName,browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),shared={positions:{}};
  // In order, release first: check 6 compares the new version's positions with the release's.
  try{for(const check of checks)for(const version of ['release','branch'])all.push(await runCheck(browser,name,check,version,shared));}finally{await browser.close();}
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
