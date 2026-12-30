'use strict';
// Issue #327 manual test sheet walk: a net must not stay lit after the board is dragged across its pad.
// It follows each check of the sheet in headless Chromium, in a fresh browser opened from disk, on the new version
// and on the latest release. A pass means that version did what the sheet's expected column for it says.
//
// Usage: node docs/testing/issue_327_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot: checks 1 and 2 must then fail.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {boardContext,waitForApp,showSide,viewDrawn}=require('./ui_helpers.js');
const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_327_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]');process.exit(2);}
const PAD='click_TOP_3316'; // C237 pin 2, Amiga 600, Top: bare board to its left.
const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ');
const lit=async page=>{await viewDrawn(page);await page.waitForFunction(()=>!pendingHoverFrame);return page.evaluate(id=>testArt.has(id,'net-hover')||testArt.has(id,'pad-hover'),PAD);};
const tip=page=>page.locator('#padTooltip').isVisible();
const at=page=>page.evaluate(id=>testArt.centre(id),PAD);
// Bare board, 30 pixels left of the pad's edge.
const beside=page=>page.evaluate(id=>{const c=testArt.centre(id),on=x=>{let el=testArt.hit(x,c.y);while(el&&!el.id)el=el.parentNode;return el?.id===id;};let x=c.x;while(on(x))x--;return {x:x-30,y:c.y};},PAD);
const dragAcross=async page=>{const from=await beside(page),pad=await at(page);await page.mouse.move(from.x,from.y);assert(!await lit(page),'lit before the drag');await page.mouse.down();await page.mouse.move(pad.x,pad.y);await page.mouse.move(pad.x+60,pad.y+40,{steps:4});await page.mouse.up();};
const same=run=>({fixed:run,release:run});
const reported={fixed:async page=>{await dragAcross(page);assert(!await lit(page),'the net is still lit');assert(!(await panel(page)).includes('C237'),'the panel still has the net');},
 release:async page=>{await dragAcross(page);assert(await lit(page),'the net is not lit');}};
const CHECKS=[
 {n:1,...reported},
 {n:2,drawing:'svg',...reported},
 {n:3,...same(async page=>{const p=await at(page);await page.mouse.move(p.x,p.y);assert(await lit(page));await page.mouse.down();for(let i=1;i<=30;i++)await page.mouse.move(p.x+i*2,p.y+i);assert(await lit(page),'not lit during the drag');assert(!await tip(page),'the label is showing during the drag');await page.mouse.up();assert(await lit(page),'not lit after the drag');})},
 {n:4,...same(async page=>{await dragAcross(page);const p=await at(page);await page.mouse.move(p.x-1,p.y);await page.mouse.move(p.x,p.y);assert(await lit(page),'not lit');assert(await tip(page),'no label');const away=await beside(page);await page.mouse.move(away.x,away.y);assert(!await lit(page),'still lit');})},
 {n:5,...same(async page=>{const p=await at(page);await page.mouse.click(p.x,p.y);const before=await panel(page);assert(before.includes('C237'),before);await dragAcross(page);assert(await page.evaluate(id=>testArt.has(id,'net-selected'),PAD),'no longer selected');assert.equal(await panel(page),before);})}
];
async function walk(browser,root,check,run){
 const context=await boardContext(browser,{viewport:{width:1440,height:900}},check.drawing||'canvas'),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 try{
  await page.goto(pathToFileURL(path.join(path.resolve(root),'index.html')).href+'?board=a600-rev2a');
  await waitForApp(page,60000);await showSide(page,'TOP');await page.evaluate(id=>centerOnSvgElement(id,20),PAD);await viewDrawn(page);
  await run(page);assert.deepEqual(errors,[]);return 'Pass';
 }catch(error){console.error(check.n+': '+error.message.split('\n').slice(0,3).join(' ').slice(0,400));return 'Fail';}finally{await context.close();}
}
(async()=>{
 const browser=await chromium.launch();console.log('Chromium '+browser.version());
 const release=args[0],branch=args[1]||'.',jobs=[];
 for(const check of CHECKS){
  jobs.push({check,slot:'new',root:control?release:branch,run:check.fixed});
  if(!control)jobs.push({check,slot:'release',root:release,run:check.release});
 }
 // Three at a time, so that a laptop is not overloaded.
 const queue=[...jobs];await Promise.all([1,2,3].map(async()=>{for(let job;(job=queue.shift());)job.result=await walk(browser,job.root,job.check,job.run);}));
 await browser.close();
 for(const slot of control?['new']:['new','release'])console.log((control?'control: release in the new slot':slot)+'  '+jobs.filter(j=>j.slot===slot).map(j=>j.check.n+':'+j.result).join(' '));
 if(!control&&jobs.some(j=>j.result!=='Pass'))process.exitCode=1;
})();
