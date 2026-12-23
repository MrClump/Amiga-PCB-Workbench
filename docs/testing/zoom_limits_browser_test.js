'use strict';
// Issue #197: zooming out stops once the whole board shows, and changing the size of the viewer does not
// change the zoom. This checks in a real browser, on every registered board, that:
// - from the fitted view, the button, the key, the wheel and a pinch all leave the view as it is;
// - from close in on a corner, each of them ends at exactly the fitted view, never beyond it, and the
//   board comes back to the middle without a jump;
// - a window made smaller, larger or turned on its side, and a collapsed panel, leave the board the same
//   size on screen with the same point in the middle, also during a drag;
// - zooming out does nothing while the board is smaller than it could be, and Fit fits it to the new size;
// - a view saved by an earlier version with a tiny board opens fitted, and one saved close in is kept.
// Sizes and positions come from the browser's own getScreenCTM(), not from Loupe's maths. The wheel, the
// keys and the drag are real input. The pinch is made of events dispatched in the page, so it runs Loupe's
// handlers but is not a test of a touch screen. --boards=<ids> checks only those boards.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,switchBoard}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const list=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).split('=')[1].split(',').filter(Boolean);
const START={width:1500,height:1000},TOL=.75;
function assert(ok,message){if(!ok)throw new Error(message);}

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
// The scale, the board point in the middle of the viewer, and how far the fitted area is from being all in view.
const look=async page=>{await frames(page);return page.evaluate(()=>{
 const m=testArt.matrix(),r=document.getElementById('pcbSvg').getBoundingClientRect(),fit=readBoardViewBox();
 const c=new DOMPoint(r.left+r.width/2,r.top+r.height/2).matrixTransform(m.inverse()),a=new DOMPoint(fit.x,fit.y).matrixTransform(m),b=new DOMPoint(fit.x+fit.w,fit.y+fit.h).matrixTransform(m);
 return {scale:m.a,centre:[c.x,c.y],fitScale:Math.min(r.width/fit.w,r.height/fit.h),hidden:Math.max(0,r.left-a.x,r.top-a.y,b.x-r.right,b.y-r.bottom),
  offCentre:Math.hypot((a.x+b.x)/2-(r.left+r.width/2),(a.y+b.y)/2-(r.top+r.height/2)),box:{x:r.left,y:r.top,width:r.width,height:r.height},view:testArt.viewText()};
});};
const same=(a,b)=>Math.abs(a/b-1)<1e-6;
const apart=(a,b)=>Math.hypot(a.centre[0]-b.centre[0],a.centre[1]-b.centre[1])*b.scale;
const fit=async page=>{await page.locator('#fit').click();return look(page);};
const isFitted=(at,where)=>assert(same(at.scale,at.fitScale)&&at.hidden<TOL&&at.offCentre<TOL,`${where}: not the fitted view: ${JSON.stringify(at)}`);

// Two fingers that move together or apart about a point, until they are `ratio` times as far apart.
const pinch=(page,at,ratio)=>page.evaluate(({at,ratio})=>{
 const svg=document.getElementById('pcbSvg'),start=ratio<1?150:30;
 const send=(type,id,x)=>svg.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',isPrimary:id===101,clientX:x,clientY:at.y,bubbles:true,cancelable:true}));
 send('pointerdown',101,at.x-start);send('pointerdown',102,at.x+start);
 for(let i=1;i<=10;i++){const d=start*(1+(ratio-1)*i/10);send('pointermove',101,at.x-d);send('pointermove',102,at.x+d);}
 send('pointerup',101,at.x-start*ratio);send('pointerup',102,at.x+start*ratio);
},{at,ratio});
// Each way to zoom out by one step, with the pointer off centre where there is one.
const point=box=>({x:Math.round(box.x+box.width*.3),y:Math.round(box.y+box.height*.7)});
const ways={
 button:page=>page.locator('#zoomOut').click(),
 key:async page=>{await page.evaluate(()=>document.activeElement?.blur());await page.keyboard.press('-');},
 wheel:async(page,box)=>{const p=point(box);await page.mouse.move(p.x,p.y);
  await page.evaluate(()=>{window.wheeled=new Promise(done=>document.getElementById('pcbSvg').addEventListener('wheel',()=>done(),{once:true}));});
  await page.mouse.wheel(0,120);await page.evaluate(()=>window.wheeled);},
 pinch:(page,box)=>pinch(page,point(box),.8)
};
// Close in on the board's corner, so most of the view is beyond the board.
const corner=page=>page.evaluate(()=>{const f=readBoardViewBox();vb={x:f.x-f.w*.05,y:f.y-f.h*.05,w:f.w*.1,h:f.h*.1};setViewBox();});

async function checkLimit(page,board){
 for(const [name,out] of Object.entries(ways)){
  const where=`${board}, ${name}`,fitted=await fit(page);isFitted(fitted,where+', after Fit');
  await out(page,fitted.box);let now=await look(page);
  assert(now.view===fitted.view,where+': zoomed out beyond the fitted view: '+now.view+' from '+fitted.view);
  await corner(page);let before=await look(page),steps=0;
  while(!same(before.scale,before.fitScale)){
   await out(page,before.box);now=await look(page);
   assert(now.scale<before.scale&&now.scale>=now.fitScale*(1-1e-6),`${where}: step ${steps+1} went from scale ${before.scale} to ${now.scale}; the limit is ${now.fitScale}`);
   // A step moves things by up to about a fifth of their distance from the pointer; a jump would be more.
   assert(apart(before,now)<Math.hypot(now.box.width,now.box.height)*.3,`${where}: step ${steps+1} made the board jump by ${apart(before,now).toFixed(0)} px`);
   before=now;assert(++steps<40,where+': never reached the limit');
  }
  assert(steps>5,where+': reached the limit too soon');isFitted(now,where+', at the limit');
 }
}
async function checkResize(page,board){
 const keeps=async(where,before,action)=>{await action();const now=await look(page);
  assert(now.box.width!==before.box.width||now.box.height!==before.box.height,where+': the viewer did not change size');
  assert(same(now.scale,before.scale),`${where}: the zoom changed from ${before.scale} to ${now.scale}`);
  assert(apart(before,now)<TOL,`${where}: the middle of the view moved by ${apart(before,now).toFixed(1)} px`);return now;};
 const size=(width,height)=>()=>page.setViewportSize({width,height});
 const fitted=await fit(page);
 const small=await keeps(board+', window made smaller',fitted,size(1100,700));
 assert(small.hidden>TOL,board+': the smaller window should hide part of the board');
 for(let i=0;i<4;i++)await ways.button(page);
 isFitted(await look(page),board+', zoomed out in the smaller window');
 const large=await keeps(board+', window made larger',await look(page),size(1500,1000));
 assert(large.scale<large.fitScale,board+': the board should be smaller than it could be');
 for(const [name,out] of Object.entries(ways)){await out(page,large.box);assert((await look(page)).view===large.view,`${board}, ${name}: zoomed out although the whole board shows`);}
 await page.locator('#zoomIn').click();assert(same((await look(page)).scale,large.scale/.8),board+': cannot zoom in on a board smaller than it could be');
 await fit(page);isFitted(await look(page),board+', Fit in the larger window');
 await page.locator('#zoomIn').click();
 await keeps(board+', panel collapsed',await look(page),()=>page.locator('#panelCollapse').click());
 await keeps(board+', panel opened',await look(page),()=>page.locator('#panelExpand').click());
 await size(412,915)();const upright=await fit(page);
 await keeps(board+', turned on its side',upright,size(915,412));
 const again=await keeps(board+', turned back',await look(page),size(412,915));isFitted(again,board+', turned back');
 // With the pointer down, the drag goes on from the resized view.
 await size(1500,1000)();await fit(page);await page.locator('#zoomIn').click();const before=await look(page),p=point(before.box);
 await page.mouse.move(p.x,p.y);await page.mouse.down();await page.mouse.move(p.x+40,p.y-30,{steps:3});
 const dragged=await look(page),turned=await keeps(board+', during a drag',dragged,size(1300,900));
 await page.mouse.move(p.x+60,p.y-30,{steps:3});await page.mouse.up();const after=await look(page);
 assert(same(after.scale,turned.scale)&&Math.abs(apart(turned,after)-20)<TOL,`${board}: a drag of 20 px after a resize moved the board by ${apart(turned,after).toFixed(1)} px`);
 await size(START.width,START.height)();await fit(page);
}
async function checkSaved(page,board){
 const reopen=async change=>{await page.evaluate(async change=>{const f=readBoardViewBox();vb={x:f.x+f.w*change.x,y:f.y+f.h*change.y,w:f.w*change.size,h:f.h*change.size};setViewBox();await persistBoardViewNow();},change);
  const before=await look(page);await page.reload({waitUntil:'load'});await waitForApp(page,60000);return [before,await look(page)];};
 isFitted((await reopen({x:-6,y:-6,size:12}))[1],board+', opened with a tiny board saved');
 const [before,after]=await reopen({x:.3,y:.3,size:.25});
 assert(before.view===after.view,board+': a view saved close in was not kept: '+after.view+' from '+before.view);
}
(async()=>{
 const results=[];
 for(const name of list('browsers','chromium,firefox')){
  assert(engines[name],'Unknown browser: '+name);const browser=await engines[name].launch({headless:true});
  try{
   const errors=[],open=async()=>{const page=await(await boardContext(browser,{viewport:START})).newPage();page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.join(root,'index.html')).href,{waitUntil:'load'});await waitForApp(page,60000);return page;};
   const page=await open();
   const registered=await page.evaluate(()=>[...document.querySelectorAll('#boardSelect option')].map(o=>o.value)),asked=list('boards',''),boards=asked.length?asked:registered;
   for(const id of boards)assert(registered.includes(id),'Unknown board: '+id);
   // Two boards at a time, each in a browser context of its own, so with its own storage.
   const waiting=[...boards];
   await Promise.all([page,await open()].map(async page=>{for(let id;id=waiting.shift();){
    if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);
    await checkLimit(page,id);await checkResize(page,id);await checkSaved(page,id);
   }}));
   assert(errors.length===0,name+' page errors: '+errors.join('; '));results.push({browser:name,boards});
  }finally{await browser.close();}
 }
 console.log(JSON.stringify({status:'PASS',tests:results}));
})().catch(error=>{console.error('Zoom limits browser test FAILED:',error.stack||error);process.exitCode=1;});
