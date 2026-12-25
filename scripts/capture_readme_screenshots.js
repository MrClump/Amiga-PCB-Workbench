#!/usr/bin/env node
'use strict';
// Takes the README's screenshots (issue #162) from the app in this working tree, opened from disk
// in Chromium, and writes them to assets/readme/. Run it again whenever the interface changes:
//   node scripts/capture_readme_screenshots.js [--out=<directory>]
// It needs the development dependencies (npm ci) and Playwright's Chromium. The app itself does not
// use this script. Check every picture by eye before committing it; the captions are in README.md.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {boardContext,waitForApp,showSide,switchBoard}=require('../docs/testing/ui_helpers.js');

const root=path.resolve(__dirname,'..');
const out=path.resolve((process.argv.find(a=>a.startsWith('--out='))||'').slice(6)||path.join(root,'assets','readme'));
const FULL=10/9; // whole-window pictures: a 1440-pixel-wide window saved 1600 pixels wide
const settle=page=>page.waitForTimeout(600); // longer than the viewport's moving state and the batched redraws

// Every picture starts from a new browser profile, so no saved view or preference carries over.
async function openBoard(browser,board,{width,height,scale=1}){
 const context=await boardContext(browser,{viewport:{width,height},deviceScaleFactor:scale});
 const page=await context.newPage();
 await page.goto(pathToFileURL(path.join(root,'index.html')).href);
 await waitForApp(page);
 if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==board)await switchBoard(page,board);
 return page;
}
async function searchAndSelect(page,text,dot){
 await page.locator('#search').fill(text);
 await page.locator(`#searchResults button[data-dot="${dot}"]`).click();
 await settle(page);
}
// Selecting a search result zooms in close; zoom out about the same point to show the neighbouring chips.
async function zoomOut(page,clicks=5){
 for(let i=0;i<clicks;i++)await page.locator('#zoomOut').click();
 await settle(page);
}
async function save(page,name,options={}){
 await settle(page);
 // The selected pad pulses. Hold it halfway, where it stands out most, so every run looks the same.
 await page.evaluate(()=>{for(const a of document.getAnimations()){a.pause();a.currentTime=a.effect.getComputedTiming().duration/2;}});
 await page.screenshot({path:path.join(out,name),...options});
 await page.context().close();
 console.log(`Wrote ${name}`);
}

const pictures={
 // The whole A1200 with the CCK net traced from U4 pin 10, and the opposite side shown.
 async 'a1200-overview.png'(browser,name){
  const page=await openBoard(browser,'a1200-rev1d1',{width:1440,height:720,scale:FULL});
  await page.locator('#showOppositeSide').check({force:true});
  await searchAndSelect(page,'cck','click_TOP_6180');
  await page.locator('#fit').click();
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // The open results list for /cas, close up.
 async 'a500-search.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1490,height:900,scale:2});
  await page.locator('#search').fill('/cas');
  const board=await page.locator('#boardSelect').boundingBox();
  await save(page,name,{clip:{x:Math.round(board.x)-10,y:0,width:750,height:550}});
 },
 // The tooltip and net preview for U16 pin 14, close up, with nothing selected.
 async 'a500-pad-tooltip.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1440,height:900,scale:2});
  await searchAndSelect(page,'U16','click_TOP_698');
  await zoomOut(page);
  await page.locator('#clearTrace').click();
  const {x,y}=await page.evaluate(()=>testArt.centre('click_TOP_698'));
  await page.mouse.move(x,y,{steps:3});
  await page.locator('#padTooltip').waitFor({state:'visible'});
  await save(page,name,{clip:{x:Math.round(x)-360,y:Math.round(y)-200,width:720,height:400}});
 },
 // The /CAS net traced from U16 pin 17, zoomed out to show the RAM bank.
 async 'a500-net-trace.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1440,height:900,scale:FULL});
  await searchAndSelect(page,'/cas','click_TOP_695');
  await zoomOut(page);
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // Four nets chosen with "Select several traces", the last one in the panel.
 async 'a500-several-traces.png'(browser,name){
  const page=await openBoard(browser,'a500-rev8a',{width:1440,height:900,scale:FULL});
  await page.locator('#multiSelect').click();
  // One pad of each trace, given to the app's own selection so that no other pad can be in the way.
  await page.evaluate(()=>{for(const [line,part] of [['LINE471','U1'],['LINE190','U2'],['LINE314','U7'],['LINE401','U4']])selectDot(PADS_BY_LINE.get(line).find(pad=>pad.name===part).id,false,false,true);});
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // The whole CD32 Rev 4.1 bottom side in black.
 async 'cd32-bottom-black.png'(browser,name){
  const page=await openBoard(browser,'cd32-rev4-1',{width:1440,height:900,scale:FULL});
  await page.locator('#pcbColour').selectOption('black');
  await showSide(page,'BOT');
  await page.locator('#fit').click();
  await page.mouse.move(0,0);
  await save(page,name);
 },
 // The top of the A1200's data-quality report, in its window.
 async 'a1200-data-quality.png'(browser,name){
  const page=await openBoard(browser,'a1200-rev1d1',{width:1440,height:670,scale:FULL});
  await page.locator('#settingsToggle').click();await page.locator('#qualityReportLink').click();
  await page.locator('#report .summary').waitFor();await page.mouse.move(0,0);
  await save(page,name);
 }
};

(async()=>{
 fs.mkdirSync(out,{recursive:true});
 const browser=await chromium.launch();
 try{for(const [name,take] of Object.entries(pictures))await take(browser,name);}
 finally{await browser.close();}
})().catch(error=>{console.error(error);process.exit(1);});
