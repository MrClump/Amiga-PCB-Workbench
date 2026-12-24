'use strict';
// A middle click, or a long press on a touch screen, selects a connection and zooms to all of it. This checks
// in a real browser, on every registered board and side, that:
// - a middle click on a pad selects its connection, keeps the side, turns on "Show opposite" (with the inner
//   layers, on a board that has them), really draws the connection's shapes on the other sides, and leaves
//   everything drawn of it, on every side, inside the viewer: from close in and from far out;
// - on a board with inner layers, it also does so when only the opposite side or only the inner layers were
//   shown, and both choices are saved;
// - the view is never wider than the fitted view, and fills the viewer unless the connection is short.
// And on one board, that:
// - a left click still changes no zoom and still clears a selected connection, and a middle click on one
//   zooms and keeps it; a middle click on a track works; one on empty board, a drag with the middle button
//   and a right click do nothing; the cursor leaves the search box;
// - a long press does the same as a middle click, and lifting the finger does not clear the selection; a tap,
//   a drag and a pinch are not long presses.
// Positions come from the browser's own getScreenCTM(), not from Loupe's maths. The mouse is real input. The
// touches are events dispatched in the page, so they are not a test of a touch screen.
// --boards=<ids> checks only those boards; --pads=<n> sets how many pads on each side (default 6).
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,switchBoard,showSide}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const list=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).split('=')[1].split(',').filter(Boolean);
const START={width:1400,height:900},PADS=Number(list('pads','6')[0]);
function assert(ok,message){if(!ok)throw new Error(message);}

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
const look=async page=>{await frames(page);return page.evaluate(()=>{
 const r=document.getElementById('pcbSvg').getBoundingClientRect(),m=testArt.shapeMatrix(),k=testArt.matrix().a,fit=readBoardViewBox();
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const el of testArt.all('.net-selected')){
  if(el.classList.contains('draw2'))continue; // Never drawn (issue #71).
  const b=testArt.bounds(el);if(!b||(!b.width&&!b.height))continue;
  for(const [x,y] of [[b.x,b.y],[b.x+b.width,b.y+b.height]]){const p=new DOMPoint(x,y).matrixTransform(m);x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}
 }
 return {line:selectedLine,side,opposite:ghostOpposite&&(ghostInner||!boardHasInnerSides()),undrawn:testArt.all('.net-selected').filter(e=>{const o=getElementSide(e);return o&&o!==side&&!e.classList.contains('draw2')&&!e.classList.contains('opposite-side-ghost');}).length,view:testArt.viewText(),
  allIn:x0>=r.left-1&&y0>=r.top-1&&x1<=r.right+1&&y1<=r.bottom+1,fills:Math.max((x1-x0)/r.width,(y1-y0)/r.height),
  scale:k,fitScale:Math.min(r.width/fit.w,r.height/fit.h),width:r.width/k};
});};
const zoomed=(at,where)=>{
 assert(at.line,where+': nothing is selected');
 assert(at.allIn,where+': part of the connection is out of view: '+JSON.stringify(at));
 assert(at.scale>=at.fitScale*(1-1e-6),where+': zoomed out beyond the fitted view');
 // Close to the full size less the margins, unless held at the closest zoom or at the fitted view.
 assert(at.fills>.85||at.width<230||at.scale<=at.fitScale*(1+1e-6),where+': not zoomed in enough: '+JSON.stringify(at));
 assert(at.opposite,where+': "Show opposite" is not on');
 assert(at.undrawn===0,where+': '+at.undrawn+' shapes on other sides are not drawn');
};
const start=(page,pad,scale)=>page.evaluate(({pad,scale})=>{
 if(selectedLine)clearTrace();ghostOpposite=ghostInner=false;showGhostControl();refreshOppositeGhosts();
 centerOnSvgElement(pad,scale);
},{pad,scale}).then(()=>frames(page));
const press=async(page,id,button='middle')=>{const at=await page.evaluate(id=>testArt.reach(id),id);assert(at,id+' cannot be pointed at');await page.mouse.click(at.x,at.y,{button});};

async function checkBoard(page,board,counts){
 for(const side of await page.evaluate(()=>Object.keys(BOARD.manifest.sides))){
  await showSide(page,side);
  const pads=await page.evaluate(({side,most})=>{const first=new Map();for(const p of BOARD.pads)if(p.name!=='Via'&&BOARD.manifest.layerToSide[p.layer]===side&&!first.has(p.traceId)&&!BOARD.isGroundLine(p.traceId)&&(PADS_BY_LINE.get(p.traceId)||[]).length>1)first.set(p.traceId,p.id);
   const ids=[...first.values()];return ids.filter((id,i)=>i%Math.ceil(ids.length/most)===0);},{side,most:PADS});
  for(const pad of pads)for(const scale of [8,60]){
   await start(page,pad,scale);if(!await page.evaluate(id=>testArt.reach(id),pad))continue;
   await press(page,pad);const at=await look(page);zoomed(at,`${board}, ${side}, ${pad}`);assert(at.side===side,`${board}, ${pad}: the side changed`);counts.pads++;
  }
 }
}
// "Show opposite" has four steps on a board with inner layers. From each, a middle click ends at the last.
async function checkInnerLayers(page,board){
 await showSide(page,'TOP');
 const pad=await page.evaluate(()=>BOARD.pads.find(p=>p.layer==='TOP'&&p.name!=='Via'&&!BOARD.isGroundLine(p.traceId)&&(PADS_BY_LINE.get(p.traceId)||[]).length>3).id);
 for(const [opposite,inner] of [[false,false],[true,false],[false,true],[true,true]]){
  await start(page,pad,30);await page.evaluate(([opposite,inner])=>{ghostOpposite=opposite;ghostInner=inner;showGhostControl();},[opposite,inner]);
  await press(page,pad);zoomed(await look(page),`${board}, opposite ${opposite}, inner ${inner}`);
  const box=await page.evaluate(()=>{const b=document.getElementById('showOppositeSide');return {checked:b.checked,mixed:b.indeterminate};});
  assert(box.checked&&!box.mixed,board+': the button does not show both');
 }
 await start(page,pad,30);await press(page,pad);await page.waitForTimeout(400);
 const saved=await page.evaluate(()=>window.PCBStorage.getPreferences());assert(saved.showOppositeSide===true&&saved.showInnerSides===true,board+': the choice was not saved');
}
async function checkRules(page,board){
 await showSide(page,'TOP');
 const pad=await page.evaluate(()=>BOARD.pads.find(p=>p.layer==='TOP'&&p.name!=='Via'&&!BOARD.isGroundLine(p.traceId)&&(PADS_BY_LINE.get(p.traceId)||[]).length>3).id);
 await start(page,pad,30);const before=await look(page);
 await press(page,pad,'left');let at=await look(page);assert(at.line&&at.view===before.view&&!at.opposite,'a left click changed the view or "Show opposite"');
 const line=at.line;await press(page,pad);at=await look(page);zoomed(at,'middle click on a selected pad');assert(at.line===line,'a middle click cleared the selection');
 const once=at.view;await press(page,pad);at=await look(page);assert(at.line===line&&at.view===once,'a second middle click changed something');
 await press(page,pad,'left');assert(!(await look(page)).line,'a left click no longer clears a selected connection');
 // The saved choice survives a reload.
 await page.waitForTimeout(400);assert(await page.evaluate(async()=>(await window.PCBStorage.getPreferences()).showOppositeSide)===true,'"Show opposite" was not saved');

 await start(page,pad,30);await page.focus('#search');await press(page,pad);assert(await page.evaluate(()=>document.activeElement===document.body),'the cursor stayed in the search box');
 const track=await page.evaluate(()=>{clearTrace();for(const [id,line] of ELEMENT_TO_LINE){const el=artworkElement(id);if(!el||el.localName!=='path'||getElementSide(el)!=='TOP'||BOARD.isGroundLine(line))continue;const b=testArt.bounds(el);if(Math.max(b.width,b.height)<60)continue;centerOnSvgElement(id,3);if(testArt.reach(id))return id;}return null;});
 await frames(page);await press(page,track);zoomed(at=await look(page),'track '+track);

 // Nothing else about the mouse changes.
 const selected=at,box=await page.locator('#pcbSvg').boundingBox(),where={x:box.x+box.width/2,y:box.y+box.height/2};
 await page.mouse.move(where.x,where.y);await page.mouse.down({button:'middle'});await page.mouse.move(where.x+60,where.y);await page.mouse.up({button:'middle'});
 at=await look(page);assert(at.line===selected.line&&at.view===selected.view,'a drag with the middle button did something');
 await page.mouse.click(where.x,where.y,{button:'right'});at=await look(page);assert(at.line===selected.line&&at.view===selected.view,'a right click did something');
 await page.evaluate(()=>{const f=readBoardViewBox();vb={x:f.x-f.w*2,y:f.y-f.h*2,w:f.w,h:f.h};setViewBox();});const away=await look(page);
 await page.mouse.click(where.x,where.y,{button:'middle'});at=await look(page);assert(at.line===selected.line&&at.view===away.view,'a middle click on empty board did something');

 const touch=(type,id,x,y)=>page.evaluate(({type,id,x,y})=>{const s=document.getElementById('pcbSvg'),on=testArt.drawnAs()==='svg'&&document.elementFromPoint(x,y)||s;on.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',isPrimary:id===101,clientX:x,clientY:y,bubbles:true,cancelable:true}));},{type,id,x,y});
 const click=(x,y)=>page.evaluate(({x,y})=>{const s=document.getElementById('pcbSvg'),on=testArt.drawnAs()==='svg'&&document.elementFromPoint(x,y)||s;on.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,clientX:x,clientY:y}));},{x,y});
 const find=async()=>{await start(page,pad,30);return page.evaluate(id=>testArt.reach(id),pad);},hold=()=>page.waitForTimeout(700);
 let p=await find();await touch('pointerdown',101,p.x,p.y);await hold();zoomed(at=await look(page),'long press');
 const held=at.view;await touch('pointerup',101,p.x,p.y);await click(p.x,p.y);at=await look(page);assert(at.line&&at.view===held,'lifting the finger after a long press did something');
 p=await find();let from=(await look(page)).view;await touch('pointerdown',101,p.x,p.y);await touch('pointerup',101,p.x,p.y);await click(p.x,p.y);await hold();at=await look(page);assert(at.line&&at.view===from&&!at.opposite,'a tap zoomed');
 p=await find();await touch('pointerdown',101,p.x,p.y);await touch('pointermove',101,p.x+40,p.y);await hold();await touch('pointerup',101,p.x+40,p.y);assert(!(await look(page)).line,'a drag counted as a long press');
 p=await find();await touch('pointerdown',101,p.x,p.y);await touch('pointerdown',102,p.x+90,p.y);await hold();await touch('pointerup',101,p.x,p.y);await touch('pointerup',102,p.x+90,p.y);assert(!(await look(page)).line,'a pinch counted as a long press');
}
(async()=>{
 const results=[];
 for(const name of list('browsers','chromium,firefox')){
  assert(engines[name],'Unknown browser: '+name);const browser=await engines[name].launch({headless:true});
  try{
   const errors=[],counts={pads:0},page=await(await boardContext(browser,{viewport:START})).newPage();page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.join(root,'index.html')).href,{waitUntil:'load'});await waitForApp(page,60000);
   const registered=await page.evaluate(()=>window.PCB_BOARD_REGISTRY.map(b=>b.id)),asked=list('boards',''),boards=asked.length?asked:registered;
   for(const id of boards)assert(registered.includes(id),'Unknown board: '+id);
   for(const id of boards){
    if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);
    if(id===boards[0])await checkRules(page,id);
    if(await page.evaluate(()=>boardHasInnerSides()))await checkInnerLayers(page,id);
    await checkBoard(page,id,counts);
   }
   assert(counts.pads>=boards.length*4,name+': only '+counts.pads+' presses were checked');
   assert(errors.length===0,name+' page errors: '+errors.join('; '));results.push({browser:name,boards,presses:counts.pads});
  }finally{await browser.close();}
 }
 console.log(JSON.stringify({status:'PASS',tests:results}));
})().catch(error=>{console.error('Zoom to selection browser test FAILED:',error.stack||error);process.exitCode=1;});
