'use strict';
// Issue #231 manual test sheet walk: the toolbar icons on one row on a phone held upright. It follows each check
// of the owner's sheet as worded, in a fresh page opened from disk, on the latest release and on the new version,
// and prints one result per check and version. A pass means that version did what the sheet's expected column for
// it says. The sheet's Automated columns are filled from this output, never by judgement. --json writes out the
// sheet's wording with the results.
//
// Usage: node docs/testing/issue_231_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.20.00 | tar -x -C <v0.20.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// Chromium only: it emulates the phone and the tablet. The on-screen keyboard is emulated by a shorter page.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {resizeWindow}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_231_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const touch=(width,height)=>({viewport:{width,height},hasTouch:true,isMobile:true});
const DEVICES={phone:touch(412,840),sideways:touch(844,390),tablet:touch(800,1280),desktop:{viewport:{width:412,height:840}}};
const SAME='The same as v0.20.00.';

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
// The icons and the colour menu: how many rows they take, their sizes, and whether any is off the screen.
const bar=page=>page.evaluate(()=>{
 const r=e=>e.getBoundingClientRect(),icons=[...document.querySelectorAll('#toolbar .icon-button')].map(r).filter(b=>b.width),all=[...icons,r(document.getElementById('pcbColour'))],rows=[];
 for(const b of all){const middle=(b.top+b.bottom)/2;if(!rows.some(m=>Math.abs(m-middle)<12))rows.push(middle);}
 return {icons:icons.length,rows:rows.length,widths:[...new Set(icons.map(b=>Math.round(b.width*10)/10))].sort((a,b)=>a-b),heights:[...new Set(all.map(b=>Math.round(b.height)))].sort((a,b)=>a-b),fits:all.every(b=>b.left>=0&&b.right<=innerWidth)&&document.documentElement.scrollWidth<=innerWidth,settingsRow:r(document.getElementById('settingsToggle')).top>=r(document.getElementById('fit')).bottom};});
const say=s=>`${s.icons} icons on ${s.rows} row${s.rows===1?'':'s'}, ${s.widths.join('/')} px wide, ${s.heights.join('/')} px high`;
const oneRow=s=>s.rows===1&&s.fits&&s.heights.length===1&&s.widths[0]>=24;
const twoRows=s=>s.rows===2&&s.settingsRow&&s.fits;
const layout=(icons,rows,widths)=>async page=>{const s=await bar(page);return {pass:s.icons===icons&&s.rows===rows&&s.fits&&JSON.stringify(s.widths)===JSON.stringify(widths),detail:say(s)};};

const checks=[
 {id:1,name:'The toolbar on your phone',yourCheck:true,device:'phone',
  steps:'Hold your phone upright and open the development site in Firefox. Look at the icons under the search box.',
  release:'The Settings icon is on a row of its own, under the other icons.',branch:'All eight icons and the colour menu are on one row, with Settings at the right. They are the same height, nothing is cut off, and the drawings are clear and easy to tap.',
  async run(page,version){const s=await bar(page);return {pass:s.icons===8&&(version==='release'?twoRows(s):oneRow(s)),detail:say(s)};}},
 {id:2,name:'The toolbar with the keyboard open',yourCheck:true,device:'phone',
  steps:'Hold your phone upright. Tap the search box so that the on-screen keyboard opens, but type nothing. Look at the icons.',
  release:'The Settings icon stays on a row of its own.',branch:'The icons stay on one row, at the same size, while the keyboard is open.',
  async run(page,version){const before=await bar(page);await page.locator('#search').tap();
   // Shorter than it is wide, as when a browser gives the keyboard part of the page's height.
   await resizeWindow(page,{width:412,height:400});const s=await bar(page),landscape=await page.evaluate(()=>matchMedia('(orientation:landscape)').matches);
   return {pass:landscape&&JSON.stringify(s)===JSON.stringify(before)&&(version==='release'?twoRows(s):oneRow(s)),detail:'with the page shortened: '+say(s)};}},
 {id:3,name:'The two menus open on screen',device:'phone',
  steps:'Hold your phone upright. Tap Opposite Transparency (the two overlapping squares), then tap it again. Tap Settings.',
  release:'The slider and the Settings menu each open fully on screen.',branch:SAME,
  async run(page){const seen=async(button,panel)=>{await page.locator(button).tap();const b=await page.locator(panel).boundingBox(),v=page.viewportSize();return Boolean(b&&b.x>=0&&b.y>=0&&b.x+b.width<=v.width&&b.y+b.height<=v.height);};
   const slider=await seen('#overlayToggle','#overlayPanel');await page.locator('#overlayToggle').tap();const menu=await seen('#settingsToggle','#settingsMenu');
   return {pass:slider&&menu,detail:`slider on screen: ${slider}, Settings menu on screen: ${menu}`};}},
 {id:4,name:'Smaller and larger phones',device:'phone',
  steps:'Open the app on phones held upright whose screens are 320, 360, 390 and 430 px wide.',
  release:'The Settings icon is on a row of its own on each.',branch:'The icons are on one row on each, and every icon is at least 24 px wide.',
  async run(page,version){const out=[];let pass=true;for(const [width,height] of [[320,640],[360,740],[390,844],[430,932]]){await resizeWindow(page,{width,height});const s=await bar(page);pass=pass&&(version==='release'?s.rows===2&&s.fits:oneRow(s));out.push(`${width} px: ${say(s)}`);}return {pass,detail:out.join('; ')};}},
 {id:5,name:'Without Opposite Transparency',device:'phone',
  steps:'Hold your phone upright. Tap Settings and untick Accelerated rendering. The page reloads. Look at the icons.',
  release:'Opposite Transparency is gone. On a phone 412 px wide, the seven icons left are on one row.',branch:SAME,
  async run(page){await page.locator('#settingsToggle').tap();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').tap()]);await ready(page);const s=await bar(page);return {pass:s.icons===7&&s.rows===1&&s.fits,detail:say(s)};}},
 {id:6,name:'A phone held sideways',device:'sideways',
  steps:'Turn your phone on its side and look at the icons.',release:'The icons are 40 px wide, and Settings is 42 px.',branch:SAME,
  async run(page){const s=await bar(page);return {pass:s.icons===8&&s.fits&&JSON.stringify(s.widths)==='[40,42]',detail:say(s)};}},
 {id:7,name:'A tablet held upright',device:'tablet',
  steps:'Open the app on a tablet held upright and look at the icons.',release:'The icons are on one row, 40 px wide, and Settings is 42 px.',branch:SAME,run:layout(8,1,[40,42])},
 {id:8,name:'A narrow desktop window',device:'desktop',
  steps:'On a computer with a mouse, make the browser window as narrow as a phone, 412 px.',release:'The icons are 38 px wide, and Settings, 42 px wide, is on a row of its own.',branch:SAME,run:layout(8,2,[38,42])}
];

async function runCheck(browser,check,version){
 const context=await browser.newContext(DEVICES[check.device]),errors=[];let r;
 try{
  const page=await context.newPage();page.setDefaultTimeout(5000); // Loading has its own limit, in ready().
  page.on('pageerror',error=>errors.push(error.message));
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
