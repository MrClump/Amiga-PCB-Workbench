'use strict';
// Issue #189: the "Accelerated rendering" tick box in Settings, opened from disk in a real browser.
// - It is ticked by default, and the board is drawn on a canvas.
// - Changing it, by mouse or keyboard, reloads the page with the other drawing, and the board, side, view,
//   selected pad and colour come back.
// - The choice is remembered by a later page, applies to every board, and "Reset view settings" leaves it alone.
// - Where the browser has no storage, the choice is carried through the address, which is then tidied.
// - The note at the foot of the menu says what draws the board and why. It is there while Canvas is new.
// - The tick box can be reached and pressed on a phone.
// - ?benchmark in the address opens the benchmark, and nothing else does. It fills in its table, switches
//   between the three ways of drawing without changing the saved choice, and closes.
// What happens when Canvas fails, and the Firefox on Android rule, are in canvas_renderer_browser_test.js.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {chooseColour,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');
const address=pathToFileURL(path.resolve('index.html')).href;
const NOTES={canvas:'Rendering: Canvas, GPU (default)',svg:'Rendering: SVG (accelerated off)'};

const state=page=>page.evaluate(()=>({drawing:renderer?'canvas':'svg',canvases:document.querySelectorAll('#svgHost canvas').length,artworkInPage:!!document.getElementById('svg_drawbox'),
 ticked:document.getElementById('acceleratedRendering').checked,note:document.getElementById('renderingNote').textContent,status:document.getElementById('status').textContent,
 place:{board:BOARD.manifest.id,side,view:[vb.x,vb.y,vb.w,vb.h].map(v=>+v.toFixed(4)),pad:selectedDot,colour:document.querySelector('#pcbColour input:checked').value}}));
async function drawnAs(page,drawing,where){
 const s=await state(page);
 assert.equal(s.drawing,drawing,where+': drawing');assert.equal(s.canvases>0,drawing==='canvas',where+': canvases in the page');assert.equal(s.artworkInPage,drawing==='svg',where+': artwork in the page');
 assert.equal(s.ticked,drawing==='canvas',where+': tick box');assert.equal(s.note,NOTES[drawing],where+': note');
 return s;
}
// Presses the tick box as a person would, and waits for the page to load again.
async function change(page,press=box=>box.click()){
 await page.locator('#settingsToggle').click();const box=page.getByLabel('Accelerated rendering');
 await Promise.all([page.waitForEvent('load',{timeout:60000}),press(box)]);await waitForApp(page,60000);
}
async function open(context,errors){
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(address);await waitForApp(page,60000);return page;
}
async function saved(browser,errors){
 const context=await browser.newContext({viewport:{width:1300,height:900}});await context.setOffline(true);
 let page=await open(context,errors);
 await drawnAs(page,'canvas','first start');
 await switchBoard(page,'cd32-rev3');await showSide(page,'BOT');await chooseColour(page,'black');
 await page.evaluate(()=>selectDot(BOARD.pads.find(p=>p.name!=='Via'&&BOARD.manifest.layerToSide[p.layer]===side).id,true));
 await page.locator('#zoomIn').click();
 const before=(await state(page)).place;assert(before.pad);
 await change(page);
 const off=await drawnAs(page,'svg','after unticking');
 assert.deepEqual(off.place,before,'after unticking: the board, side, view, pad and colour come back');
 // Every board, and a page opened later.
 await switchBoard(page,'a600-rev2a');await drawnAs(page,'svg','another board');
 await page.close();page=await open(context,errors);await drawnAs(page,'svg','a page opened later');
 page.once('dialog',dialog=>dialog.accept());
 await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();await page.waitForFunction(()=>document.activeElement.id==='settingsToggle');
 await page.reload();await waitForApp(page,60000);await drawnAs(page,'svg','after Reset view settings');
 await change(page,async box=>{await box.focus();await page.keyboard.press('Space');});
 await drawnAs(page,'canvas','after ticking by keyboard');
 await page.reload();await waitForApp(page,60000);await drawnAs(page,'canvas','ticked and reloaded');
 await context.close();
}
async function withoutStorage(browser,errors){
 const context=await browser.newContext({viewport:{width:1300,height:900}});
 await context.addInitScript(()=>{for(const name of ['indexedDB','localStorage','sessionStorage'])Object.defineProperty(window,name,{configurable:true,value:undefined});});
 const page=await open(context,errors);
 assert.equal(await page.evaluate(()=>window.PCBStorage.describe().mode),'memory','no storage');
 await drawnAs(page,'canvas','no storage');
 await switchBoard(page,'cd32-rev3');await change(page);
 const query=()=>page.evaluate(()=>location.search);
 assert.equal((await drawnAs(page,'svg','no storage, unticked')).place.board,'cd32-rev3','no storage: the board is kept');assert.equal(await query(),'?board=cd32-rev3','no storage: the address is tidied');
 await switchBoard(page,'a600-rev2a');await drawnAs(page,'svg','no storage, another board');assert.equal(await query(),'?board=a600-rev2a');
 await change(page);await drawnAs(page,'canvas','no storage, ticked');assert.equal(await query(),'?board=a600-rev2a');
 await context.close();
}
async function onPhone(browser,name,errors){
 // Firefox cannot imitate a phone, but it can be given a phone's window.
 const context=await browser.newContext({viewport:{width:360,height:720},...(name==='firefox'?{}:{isMobile:true,hasTouch:true})}),page=await open(context,errors);
 await page.locator('#settingsToggle').click();
 const box=await page.evaluate(()=>{const r=id=>{const b=document.getElementById(id).getBoundingClientRect();return {l:b.left,r:b.right,t:b.top,b:b.bottom};},row=document.getElementById('acceleratedRendering').closest('label').getBoundingClientRect();
  return {menu:r('settingsMenu'),tick:r('acceleratedRendering'),note:r('renderingNote'),row:row.height,window:[innerWidth,innerHeight],size:parseFloat(getComputedStyle(document.getElementById('renderingNote')).fontSize)};});
 for(const part of ['tick','note'])assert(box[part].l>=box.menu.l&&box[part].r<=box.menu.r&&box[part].b<=box.menu.b&&box[part].r<=box.window[0]&&box[part].l>=0,`phone: ${part} fits the menu: ${JSON.stringify(box)}`);
 assert(box.row>=36,`phone: the row is ${box.row} px high`);assert(box.note.t>=box.tick.b,'phone: the note is at the foot of the menu');
 await Promise.all([page.waitForEvent('load',{timeout:60000}),name==='firefox'?page.getByText('Accelerated rendering').click():page.getByText('Accelerated rendering').tap()]);
 await waitForApp(page,60000);await drawnAs(page,'svg','phone, pressed on its label');
 await context.close();
}
async function benchmark(browser,errors){
 const context=await browser.newContext({viewport:{width:1300,height:900}});await context.setOffline(true);
 const page=await open(context,errors),panel=page.locator('#benchmark'),search=()=>page.evaluate(()=>location.search);
 assert.equal(await panel.count(),0,'benchmark: not there without the address option');
 assert.equal(await page.locator('script[src*="benchmark"]').count(),0,'benchmark: its code is not loaded either');
 await page.goto(address+'?benchmark');await waitForApp(page,60000);await panel.waitFor();
 await drawnAs(page,'canvas','plain ?benchmark');
 assert.equal(await panel.locator('div').first().textContent(),(await page.locator('#boardSelect option:checked').textContent())+'. Now drawn with: Canvas, GPU.','benchmark: names the board');
 await page.evaluate(()=>selectDot(BOARD.pads.find(p=>p.name!=='Via'&&BOARD.manifest.layerToSide[p.layer]===side).id,true));
 const before=(await state(page)).place;
 await page.locator('#benchmarkStart').click();await page.getByRole('button',{name:'Start again'}).waitFor({timeout:120000});
 const column=index=>panel.locator('tr td:nth-child('+index+')').allTextContents(),results=await column(3);
 assert.equal(results.length,7);for(const [i,text] of results.entries())assert.match(text,i<4?/^\d+ fps \(worst \d+ ms\)$/:/^\d+ ms$/,'benchmark: result '+i);
 assert.deepEqual((await state(page)).place,before,'benchmark: the view and the selected pad come back');
 const press=async name=>{await Promise.all([page.waitForEvent('load',{timeout:60000}),panel.getByRole('button',{name}).click()]);await waitForApp(page,60000);};
 for(const [name,drawing,note] of [['Switch to SVG','svg','SVG (benchmark)'],['Switch to Canvas, CPU','canvas','Canvas, CPU (benchmark)'],['Switch to Canvas, GPU','canvas','Canvas, GPU (benchmark)']]){
  await press(name);await panel.waitFor();const s=await state(page);
  assert.equal(s.drawing,drawing,name);assert.equal(s.note,'Rendering: '+note,name);assert.equal(s.ticked,true,name+': the saved choice is not changed');
  assert.equal(await page.locator('#acceleratedRendering').isDisabled(),true,name+': the tick box waits');
  assert.deepEqual(s.place,before,name+': the place on the board is kept');assert.deepEqual(await column(3),results,name+': the results are kept');
 }
 await press('Switch to SVG');await press('Close');
 assert.equal(await panel.count(),0,'benchmark: closed');assert.doesNotMatch(await search(),/benchmark/);await drawnAs(page,'canvas','benchmark closed');
 await page.goto(address+'?benchmark=other');await waitForApp(page,60000);await panel.waitFor();await drawnAs(page,'canvas','an unknown choice');
 await context.close();
}
(async()=>{
 const wanted=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice(11).split(',').filter(Boolean);
 for(const name of wanted){
  if(!['chromium','firefox'].includes(name))throw new Error('Unknown browser: '+name);
  const browser=await playwright[name].launch({headless:true}),errors=[];
  try{for(const run of [()=>saved(browser,errors),()=>withoutStorage(browser,errors),()=>onPhone(browser,name,errors),()=>benchmark(browser,errors)])await run();}finally{await browser.close();}
  assert.deepEqual(errors,[],name+': page errors');
  console.log('PASS Accelerated rendering setting (#189) — '+name);
 }
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
