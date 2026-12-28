'use strict';
// Issue #314 manual test sheet walk: the pin that keeps a trace, and the pad tooltip.
// It follows each check of the owner's sheet, in a fresh page opened from disk, on the new version and on the
// latest release, and prints one result per check and version. A pass means that version did what the sheet's
// expected column for it says.
//
// Usage: node docs/testing/issue_314_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control runs only the new version's checks, on the release, to show that they tell the versions apart.
const assert=require('node:assert/strict');
const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_314_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};

const U13={id:'click_TOP_1083',label:'U13 · Pin 17'},U2={id:'click_TOP_1136',label:'U2 · Pin 77'},CN15={id:'click_TOP_3368',label:'CN15 · Pin 68'};
const open=async(page,version,board)=>{await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+board);
 await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',board,{timeout:60000});};
// The middle of a pad on the screen.
const where=(page,pad)=>page.evaluate(id=>{const b=viewBounds(artworkBounds(artworkElement(id))),r=viewerRect(),s=viewScale(vb,r);return {x:r.left+(b.x-vb.x-vb.w/2)*s+r.width/2,y:r.top+(b.y-vb.y-vb.h/2)*s+r.height/2};},pad.id);
// Where the pin is: from the pad, and against the tooltip.
const look=(page,at)=>page.evaluate(at=>{const pin=document.getElementById('tracePin'),tip=document.getElementById('padTooltip'),p=pin.getBoundingClientRect(),o=tip.getBoundingClientRect();
 return {pin:!pin.hidden,tip:tip.hidden?'':tip.innerText,covered:!pin.hidden&&!tip.hidden&&p.left<o.right&&p.right>o.left&&p.top<o.bottom&&p.bottom>o.top,
  corner:(p.y+p.height/2<at.y?'above':'below')+(p.x+p.width/2<at.x?' left':' right'),tipCorner:(o.y+o.height/2<at.y?'above':'below')+(o.x+o.width/2<at.x?' left':' right'),
  x:Math.round(p.x),y:Math.round(p.y),cards:document.querySelectorAll('.trace-card-open').length};},at);
async function click(page,pad){
 const at=await where(page,pad);await page.mouse.move(at.x,at.y);await page.mouse.click(at.x,at.y);
 const seen=await look(page,at);assert(seen.pin&&seen.tip.startsWith(pad.label),'no pin and tooltip for '+pad.label+': '+JSON.stringify(seen));
 return {at,...seen};
}
// Drags the board, as the owner would, until the pad is at the given place in the window.
async function bring(page,pad,to){
 const from=await where(page,pad),viewer=await page.evaluate(()=>{const r=viewerRect();return {x:r.left+r.width/2,y:r.top+r.height/2};});
 await page.mouse.move(viewer.x,viewer.y);await page.mouse.down();await page.mouse.move(viewer.x+to.x-from.x,viewer.y+to.y-from.y,{steps:8});await page.mouse.up();
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
}
const edges=page=>page.evaluate(()=>{const r=viewerRect();return {left:r.left,top:r.top,right:Math.min(r.right,innerWidth),bottom:Math.min(r.bottom,innerHeight)};});
const say=s=>`pin ${s.corner}, tooltip ${s.tipCorner}, ${s.covered?'the tooltip covers the pin':'clear of each other'}`;
const clear=s=>{assert(!s.covered&&s.corner!==s.tipCorner,say(s));return say(s);};
const covered=s=>{assert(s.covered,say(s));return say(s);};
const clicked=(board,pad)=>({board,async branch(page){return clear(await click(page,pad));},async release(page){return covered(await click(page,pad));}});
// A pad dragged to an edge. The release is only recorded: whether it covers the pin depends on the pads nearby.
const atEdge=(to,tipCorner,hidePanel)=>{const run=async page=>{if(hidePanel)await page.locator('#panelCollapse').click();await bring(page,U13,to(await edges(page)));const s=await click(page,U13);assert.equal(s.tipCorner,tipCorner);return s;};
 return {board:'a500-rev8a',async branch(page){return clear(await run(page));},async release(page){return say(await run(page));}};};

async function pinClicked(page){
 await click(page,U13);const p=await page.locator('#tracePin').boundingBox();
 await page.mouse.move(p.x+p.width/2,p.y+p.height/2,{steps:10});await page.mouse.down();await page.mouse.up();
 assert.equal(await page.locator('.trace-card-open').count(),1);return 'the pointer reached the pin and the click made a card';
}
async function tapped(page){
 const at=await where(page,U13);await page.touchscreen.tap(at.x,at.y);const s=await look(page,at);assert(s.pin&&!s.tip,JSON.stringify(s));return `pin ${s.corner} at ${s.x},${s.y}, no tooltip`;
}
const checks=[
 {id:1,...clicked('a500-rev8a',U13)},
 {id:2,...clicked('a600-rev2a',CN15)},
 {id:3,...clicked('a500-rev8a',U2)},
 {id:4,board:'a500-rev8a',branch:pinClicked,release:pinClicked},
 {id:5,...atEdge(e=>({x:e.right-40,y:(e.top+e.bottom)/2}),'below left',true)},
 {id:6,...atEdge(e=>({x:(e.left+e.right)/2,y:e.bottom-20}),'above right')},
 {id:7,...atEdge(e=>({x:e.left+20,y:e.top+20}),'below right')},
 {id:8,board:'a500-rev8a',touch:true,branch:tapped,release:tapped}
];

(async()=>{
 const browser=await playwright.chromium.launch(),lines=[],places={};
 try{
  for(const check of checks)for(const version of control?['branch']:['branch','release']){
   const context=await browser.newContext({viewport:{width:1280,height:800},hasTouch:!!check.touch}),errors=[];let pass=true,detail;
   try{const page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
    await open(page,version,check.board);
    detail=await check[version](page);if(errors.length){pass=false;detail+='; page errors: '+errors.join(' | ');}
    if(check.touch){places[version]=detail;if(places.branch&&places.release)assert.equal(places.branch,places.release,'a tap should put the pin where the release does');}
   }catch(error){pass=false;detail='Error: '+String(error.message||error).split('\n')[0];}
   finally{await context.close();}
   lines.push({pass,text:`check ${check.id} ${version} chromium ${browser.version()} ${pass?'Pass':'Fail'} — ${detail}`});
  }
 }finally{await browser.close();}
 for(const line of lines)console.log(line.text);
 const failures=lines.filter(l=>!l.pass).length;
 console.log(`${lines.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
