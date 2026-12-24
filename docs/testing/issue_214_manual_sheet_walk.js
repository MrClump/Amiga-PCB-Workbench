'use strict';
// Issue #214 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one Pass / Fail result
// per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_214_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// The check on a real phone is walked at that phone's likely window size, without touch.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_214_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as v0.19.00.';

// Where the logo is: its box, how far its middle is below the middle of the toolbar's first row, and
// whether the toolbar wraps.
const logo=page=>page.evaluate(()=>{const r=e=>e.getBoundingClientRect(),l=r(document.getElementById('appLogo')),first=r(document.getElementById('boardSelect')),last=r(document.getElementById('settingsToggle')),header=r(document.querySelector('header'));
 return {box:[l.left,l.top,l.width,l.height].map(n=>Math.round(n*10)/10),low:Math.round((l.top+l.bottom-first.top-first.bottom)*5)/10,wraps:last.top>=first.bottom-1,left:l.left-header.left<=12&&l.right<=first.left,own:l.bottom<=first.top,centred:Math.abs(l.left+l.right-header.left-header.right)<=4};});
const say=s=>`logo at ${s.box[0]}, ${s.box[1]}, ${s.box[2]} × ${s.box[3]} px; its middle is ${s.low} px below the first row's; toolbar ${s.wraps?'wraps':'on one row'}`;
// The logo is at the left and the toolbar wraps: too low in the release, level with the first row now.
const wrapped=limit=>async(page,version)=>{const s=await logo(page);return {pass:s.wraps&&s.left&&(version==='release'?s.low>=20:Math.abs(s.low)<=limit),detail:say(s)};};
// The logo must be exactly where the release has it. A check runs on the release first.
const unchanged=ok=>async(page,version,{places},id)=>{const s=await logo(page);if(version==='release')places[id]=s.box.join();
 const same=places[id]===s.box.join();return {pass:ok(s)&&same,detail:say(s)+(version==='branch'?`; same place as v0.19.00: ${same}`:'')};};

const checks=[
 {id:1,name:'Phone held sideways (the reported case)',yourCheck:true,viewport:{width:808,height:271},
  steps:'On your phone, open the website for each version (see Setup) and wait for the board. Hold the phone sideways. Look at the logo.',
  release:'The logo is at the left, halfway down the header, between the two rows of the toolbar.',branch:'The logo is in the top left corner, level with the first row of the toolbar (the board menu and search box).',run:wrapped(1)},
 {id:2,name:'Small phone held sideways, three toolbar rows',viewport:{width:580,height:320},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 580 × 320. Look at the logo.',
  release:'The logo is at the left, well below the first row of the toolbar.',branch:'The logo is in the top left corner, level with the first row of the toolbar.',run:wrapped(1)},
 {id:3,name:'Narrow desktop window, 920 px wide',viewport:{width:920,height:700},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 920 × 700. Look at the logo.',
  release:'The logo is at the left, halfway down the header, between the two rows of the toolbar.',branch:'The logo is in the top left corner, beside the first row of the toolbar. Its middle may be up to 6 px lower than the middle of that row.',run:wrapped(6)},
 {id:4,name:'Full-size desktop window is unchanged',viewport:{width:1440,height:900},
  steps:'In Firefox on the desktop, open index.html in a window at least 1300 px wide. Look at the logo.',
  release:'The toolbar is on one row, with the logo at its left, filling the height of the bar.',branch:SAME,run:unchanged(s=>!s.wraps&&s.left&&Math.abs(s.low)<=1)},
 {id:5,name:'Phone held upright is unchanged',viewport:{width:412,height:915},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 412 × 915. Look at the logo.',
  release:'The logo is in the middle of a line of its own, above the board menu.',branch:SAME,run:unchanged(s=>s.own&&s.centred)},
 {id:6,name:'Tablet held upright is unchanged',viewport:{width:820,height:1180},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 820 × 1180. Look at the logo.',
  release:'The logo is in the middle of a line of its own, above the board menu.',branch:SAME,run:unchanged(s=>s.own&&s.centred)},
 {id:7,name:'An ordinary signal still selects',viewport:{width:808,height:400},
  steps:'In Firefox on the desktop, open index.html, press Ctrl+Shift+M and set the size to 808 × 400. Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321.',branch:SAME,
  async run(page){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!=='a500-rev8a')await switchBoard(page,'a500-rev8a');
   await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2,detail:`panel shows ${named.join(', ')||'none of the expected text'}`};}}
];

async function runCheck(browser,browserName,check,version,shared){
 const context=await browser.newContext({viewport:check.viewport}),errors=[];let r;
 try{const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await waitForApp(page,60000);
  r=await check.run(page,version,shared,check.id);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:browserName,browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),shared={places:{}};
  try{for(const check of checks)for(const version of ['release','branch'])all.push(await runCheck(browser,name,check,version,shared));}finally{await browser.close();}
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
