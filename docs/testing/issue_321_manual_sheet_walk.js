'use strict';
// Issue #321 manual test sheet walk: the pads of edge connector P1 on the Amiga 500 Rev 8A.
// It follows each automated check of the owner's sheet in headless Chromium, in a fresh browser opened from disk, on the
// new version and on the latest release. A pass means that version did what the sheet's expected column for it says.
// Checks 1 and 2 (the look, and a tablet) are the owner's, and are not walked.
//
// Usage: node docs/testing/issue_321_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control] [--shots=<dir>] [--only=<numbers>]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot: checks 3 to 8, 11 and 13 to 16 must then fail.
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {boardContext,waitForApp,showSide,viewDrawn}=require('./ui_helpers.js');
const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
const only=(process.argv.find(a=>a.startsWith('--only='))||'').slice('--only='.length).split(',').filter(Boolean);
const shots=(process.argv.find(a=>a.startsWith('--shots='))||'').slice('--shots='.length);
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_321_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control] [--shots=<dir>]');process.exit(2);}
if(shots)fs.mkdirSync(shots,{recursive:true});

const flat=text=>text.replace(/\s+/g,' ').trim(),NOTHING='Click a component pad on the PCB';
const panel=async page=>flat(await page.locator('#selectedInfo').innerText());
const two=pin=>String(pin).padStart(2,'0');
// The shape at a finger, by whichever name this version gives it, so that both are clicked at the same place.
const finger=(page,pin)=>page.evaluate(pin=>['click_BOT_CONNB'+pin,'click_TOP_CONNB'+pin].find(id=>testArt.el(id)),two(pin));
const near=async(page,id)=>{await page.evaluate(id=>centerOnSvgElement(id,8),id);await viewDrawn(page);};
const clear=async page=>{if(await page.locator('#clearTrace').isEnabled())await page.locator('#clearTrace').click();};
async function clickAt(page,id){const at=await page.evaluate(id=>testArt.centre(id),id);await page.mouse.click(at.x,at.y);}
async function find(page,text,id){await page.locator('#search').fill(text);await page.locator(`#searchResults [data-dot="${id}"]`).first().click();await viewDrawn(page);}
// The finger's solder-mask opening, which both versions have, for the pins that have no shape in the release.
const mask=pin=>pin%2?'flash_SMT_'+(6874+(pin-1)/2):'flash_SMB_'+(13296+(pin-2)/2);
const lit=(page,id)=>page.evaluate(id=>testArt.has(id,'net-selected'),id);
const shot=async(page,name)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')});};
const same=run=>({fixed:run,release:run});

const CHECKS=[
 {n:3,side:'BOT',fixed:async page=>{const id=await finger(page,30);await near(page,id);await clickAt(page,id);await page.mouse.move(700,20);const text=await panel(page);await shot(page,'new-pin-30');
   assert(text.includes('PCB net: A_8')&&text.includes('P1B · pin 30'),text);},
  release:async page=>{const id=await finger(page,30);await near(page,id);await clickAt(page,id);await shot(page,'release-pin-30');const text=await panel(page);assert(text.startsWith(NOTHING),text);}},
 {n:4,side:'BOT',fixed:async page=>{await find(page,'P1B','click_BOT_CONNB30');assert((await panel(page)).includes('PCB net: A_8'));assert(await lit(page,'click_BOT_CONNB30'),'the finger is not lit');},
  release:async page=>{await find(page,'P1B','click_BOT_CONNB30');assert((await panel(page)).includes('PCB net: A_8'));assert.equal(await page.evaluate(()=>Boolean(testArt.el('click_BOT_CONNB30'))),false);}},
 {n:5,side:'BOT',...(()=>{const all=async(page,right)=>{
   const pads=await page.evaluate(()=>PCB_BOARD.pads.filter(p=>p.name==='P1B').map(p=>({pin:p.pinInfo,net:p.traceId})));assert.equal(pads.length,right.count);
   for(const {pin,net} of pads){await clear(page);await clickAt(page,await finger(page,pin));const text=await panel(page);assert(right(text,pin,net),'pin '+pin+': '+text);}};
  return {fixed:page=>all(page,Object.assign((text,pin,net)=>text.includes('P1B · pin '+pin+' ')&&(pin==='20'||text.includes('· '+net)),{count:43})),release:page=>all(page,Object.assign(text=>text.startsWith(NOTHING),{count:38}))};})()},
 {n:6,side:'BOT',fixed:async page=>{const id=await finger(page,22);await near(page,id);await clickAt(page,id);const text=await panel(page);assert(text.includes('PCB net: _INT6')&&text.includes('P1B · pin 22'),text);},
  release:async page=>{const id=await finger(page,22);await near(page,id);await clickAt(page,id);assert((await panel(page)).startsWith(NOTHING));}},
 {n:7,side:'BOT',...(()=>{const other=async page=>{const id=await page.evaluate(()=>PCB_BOARD.pads.find(p=>p.name==='U1'&&p.layer==='BOT'&&/^36\b/.test(p.pinInfo)).id);await find(page,'U1',id);assert((await panel(page)).includes('PCB net: A_8'));
   return page.evaluate(()=>{const el=testArt.el('click_BOT_CONNB30')||testArt.el('click_TOP_CONNB30');return testArt.inPage(()=>getComputedStyle(el).visibility)==='visible'&&el.classList.contains('net-selected');});};
  return {fixed:async page=>assert(await other(page),'P1B pin 30 is not lit'),release:async page=>assert(!await other(page),'P1B pin 30 is lit')};})()},
 {n:8,side:'BOT',...(()=>{const each=async(page,right)=>{for(const [pin,net] of [[12,'GROUND'],[20,'Not connected (N/C)'],[86,'D_5']]){const id=await finger(page,pin);await near(page,id);await clickAt(page,id);const text=await panel(page);await shot(page,'pin-'+pin+(right(text,pin,net)?'':'-failed'));assert(right(text,pin,net),'pin '+pin+': '+text);}};
  return {fixed:page=>each(page,(text,pin,net)=>text.includes('P1B · pin '+pin)&&text.includes(net)),release:async page=>{for(const pin of [12,20,86]){const id=await finger(page,pin);await near(page,id);await clickAt(page,id);const text=await panel(page);assert(text.startsWith(NOTHING),'pin '+pin+': '+text);}}};})()},
 {n:9,side:'TOP',...same(async page=>{await near(page,'click_TOP_CONNT31');await clickAt(page,'click_TOP_CONNT31');const text=await panel(page);assert(text.includes('P1A · pin 31')&&text.includes('LINE457'),text);})},
 {n:10,side:'TOP',...same(async page=>{const id=await finger(page,6);await near(page,id);await clickAt(page,id);const text=await panel(page);assert(text.includes('P1A · pin 5')&&!text.includes('P1B'),text);})},
 {n:11,side:'BOT',fixed:async page=>{
   await page.locator('#projects').click();const win=page.locator('#projectsDialog');await win.getByRole('button',{name:'New project',exact:true}).click();
   await win.locator('input').first().fill('P1B check');await page.keyboard.press('Enter');await win.waitFor({state:'hidden'});
   await page.locator('#projectTab').click();await page.locator('.project-sections [role=tab][title="Components"]').click();
   await page.locator('#projectBody').getByRole('button',{name:'Set a component\u2019s status',exact:true}).click();
   const list=win.locator('label',{hasText:'Component'}).locator('select').first(),label=(await list.locator('option').allTextContents()).find(text=>/^P1B\b/.test(text));assert(label,'P1B is not in the list');
   await list.selectOption({label});await win.locator('label',{hasText:'Condition'}).locator('select').selectOption({index:1});
   await win.getByRole('button',{name:/^(Save|Set status|Add|Save status)$/}).click();await win.waitFor({state:'hidden'});
   if(await page.locator('#showVerified').getAttribute('aria-pressed')==='false')await page.locator('#showVerified').click();
   await page.locator('#fit').click();await viewDrawn(page);await page.locator('#partMarks .part-mark').first().waitFor({state:'attached'});await shot(page,'new-outline');
   const [box,first,last]=await page.evaluate(()=>{const r=document.querySelector('#partMarks .part-line').getBoundingClientRect();return [[r.top,r.bottom,r.left,r.right],testArt.centre('click_BOT_CONNB06'),testArt.centre('click_BOT_CONNB84')];});
   assert(box[0]<first.y&&box[1]>last.y&&box[2]<first.x&&box[3]>first.x,'the outline is not round P1B: '+JSON.stringify([box,first,last]));},
  release:async page=>assert.equal(await page.locator('#projects').count(),0)},
 {n:12,board:'a600-rev2a',side:'TOP',...same(async page=>{const pad=await page.evaluate(()=>{const p=PCB_BOARD.pads.find(p=>p.name==='U2'&&p.layer==='TOP'&&!PCB_BOARD.isGroundLine(p.traceId));return {id:p.id,net:p.traceId};});await near(page,pad.id);await clickAt(page,pad.id);const text=await panel(page);assert(text.includes('· '+pad.net)&&text.includes('U2 ·'),text);})},
 {n:13,side:'TOP',...(()=>{const click=async page=>{await near(page,'flash_TOP_3300');await clickAt(page,'flash_TOP_3300');return panel(page);};
  return {fixed:async page=>{const text=await click(page);await shot(page,'p9-pin-1');assert(text.includes('PCB net: VCC')&&text.includes('P9 · pin 1'),text);},release:async page=>{const text=await click(page);assert(text.startsWith(NOTHING),text);}};})()},
 // The 13 fingers that the owner marked: 11 on GROUND and two not connected.
 ...[[14,[1,3,13,25,37,49,61,73,85,2,4],'GROUND'],[15,[9,11],'Not connected (N/C)']].map(([n,pins,net])=>{
  const each=async(page,name,right)=>{let side='';for(const pin of pins){const on=pin%2?'TOP':'BOT';if(on!==side){await showSide(page,on);side=on;}
   await clear(page);await near(page,mask(pin));await clickAt(page,mask(pin));const text=await panel(page);await shot(page,name+'-finger-'+pin);assert(right(text,pin),'pin '+pin+': '+text);}};
  return {n,side:'TOP',fixed:page=>each(page,'new',(text,pin)=>text.includes((pin%2?'P1A':'P1B')+' \u00b7 pin '+pin+' ')&&text.includes(net)),release:page=>each(page,'release',text=>/^Click a component pad (on the PCB|or trace)/.test(text))};}),
 // The six vias with no record in the source: one on both sides, and the bottom of five in jumper pads.
 {n:16,side:'TOP',...(()=>{const VIAS=[['TOP','click_TOP_1063','N$7022'],['BOT','click_BOT_7557','N$7022'],['BOT','click_BOT_7337','_BRAS_1'],['BOT','click_BOT_7338','N$7844'],['BOT','click_BOT_8214','AUDIN'],['BOT','click_BOT_8215','N$7327'],['BOT','click_BOT_9552','N$7564']];
  const each=async(page,name,right)=>{let side='';for(const [on,id,net] of VIAS){if(on!==side){await showSide(page,on);side=on;}
   await clear(page);await near(page,id);await clickAt(page,id);const text=await panel(page);await shot(page,name+'-via-'+id);assert(right(text,net),id+': '+text);}};
  return {fixed:page=>each(page,'new',(text,net)=>text.includes('PCB net: '+net)),release:page=>each(page,'release',text=>/^Click a component pad (on the PCB|or trace)/.test(text))};})()}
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
 for(const check of CHECKS.filter(c=>!only.length||only.includes(String(c.n)))){
  jobs.push({check,slot:'new',root:control?release:branch,run:check.fixed});
  if(!control)jobs.push({check,slot:'release',root:release,run:check.release});
 }
 // Three at a time, so that a laptop is not overloaded.
 const queue=[...jobs];await Promise.all([1,2,3].map(async()=>{for(let job;(job=queue.shift());)job.result=await walk(browser,job.root,job.check,job.run);}));
 await browser.close();
 for(const slot of control?['new']:['new','release'])console.log((control?'control: release in the new slot':slot)+'  '+jobs.filter(j=>j.slot===slot).map(j=>j.check.n+':'+j.result).join(' '));
 if(!control&&jobs.some(j=>j.result!=='Pass'))process.exitCode=1;
})();
