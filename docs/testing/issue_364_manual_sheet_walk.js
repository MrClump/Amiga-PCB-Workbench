'use strict';
// Issue #364 manual test sheet walk: edge connector P1A pins 65, 67 and 69 on the Amiga 500 Rev 8A.
// It follows each check of the sheet in headless Chromium, in a fresh browser opened from disk, on the new version and on
// the latest release. A pass means that version did what the sheet's expected column for it says.
//
// Usage: node docs/testing/issue_364_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control] [--shots=<dir>]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot: checks 1 to 5 must then fail.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {boardContext,waitForApp,showSide,viewDrawn}=require('./ui_helpers.js');
const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
const shots=(process.argv.find(a=>a.startsWith('--shots='))||'').slice('--shots='.length);
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_364_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control] [--shots=<dir>]');process.exit(2);}
if(shots)fs.mkdirSync(shots,{recursive:true});

const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ').trim();
const lit=(page,id)=>page.evaluate(id=>testArt.has(id,'net-selected'),id);
async function click(page,id){
 await page.evaluate(id=>centerOnSvgElement(id,8),id);await viewDrawn(page);
 const at=await page.evaluate(id=>testArt.centre(id),id);await page.mouse.click(at.x,at.y);await viewDrawn(page);return panel(page);
}
async function find(page,text,id){await page.locator('#search').fill(text);await page.locator(`#searchResults [data-dot="${id}"]`).first().click();await viewDrawn(page);return panel(page);}
const has=(text,...parts)=>{for(const part of parts)assert(text.includes(part),'no "'+part+'" in: '+text);};
const same=run=>({fixed:run,release:run});
const finger=pin=>'click_TOP_CONNT'+pin;
// Clicking a finger: the net shown, and whether its CPU pin lights up with it.
const pinCheck=(n,pin,net,line,sourceLine,cpu)=>{
 const run=(name,id,cpuLit)=>async page=>{has(await click(page,finger(pin)),'PCB net: '+name,'P1A · pin '+pin,id);assert.equal(await lit(page,cpu),cpuLit,'U1 pin lit');if(shots)await page.screenshot({path:path.join(shots,'pin-'+pin+'-'+name+'.png')});};
 return {n,side:'TOP',fixed:run(net,line,true),release:run('DR'+net,sourceLine,false)};
};
const CHECKS=[
 pinCheck(1,65,'D_14','LINE363','LINE243','click_TOP_989'),
 pinCheck(2,67,'D_13','LINE309','LINE340','click_TOP_990'),
 pinCheck(3,69,'D_12','LINE327','LINE397','click_TOP_991'),
 {n:4,side:'TOP',...(()=>{const NOTE='P1A pin 65 is recorded on DRD_14 (LINE243) in the source.';
  return {fixed:async page=>{await click(page,finger(65));has((await page.locator('body').innerText()).replace(/\s+/g,' '),NOTE);},
   release:async page=>{await click(page,finger(65));assert(!(await page.locator('body').innerText()).replace(/\s+/g,' ').includes(NOTE));}};})()},
 {n:5,side:'TOP',...(()=>{const run=expected=>async page=>{has(await find(page,'U2','click_TOP_1298'),'PCB net: DRD_14');assert.equal(await lit(page,finger(65)),expected,'P1A pin 65 lit');};
  return {fixed:run(false),release:run(true)};})()},
 {n:6,side:'TOP',...same(async page=>has(await click(page,finger(63)),'PCB net: D_15','P1A · pin 63','LINE197'))},
 {n:7,side:'TOP',...same(async page=>has(await click(page,finger(71)),'PCB net: D_11','P1A · pin 71','LINE151'))},
 {n:8,board:'a600-rev2a',side:'TOP',...same(async page=>{const pad=await page.evaluate(()=>{const p=PCB_BOARD.pads.find(p=>p.name==='U2'&&p.layer==='TOP'&&!PCB_BOARD.isGroundLine(p.traceId));return {id:p.id,net:p.traceId};});has(await click(page,pad.id),'U2 ·','· '+pad.net);})}
];
async function walk(browser,root,check,run){
 const context=await boardContext(browser,{viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.setDefaultTimeout(15000);
 try{
  await page.goto(pathToFileURL(path.join(path.resolve(root),'index.html')).href+'?board='+(check.board||'a500-rev8a'));
  await waitForApp(page,60000);await showSide(page,check.side);await page.locator('#fit').click();await viewDrawn(page);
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
