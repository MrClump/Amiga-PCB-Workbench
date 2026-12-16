'use strict';
// Issue #44: a side marked `mirrored` in a board manifest is drawn flipped side
// to side, as the physical board looks when turned over. For every registered
// board with a mirrored side, this real-browser regression checks that:
// - the artwork is mirrored on that side and not on the other;
// - a pad on the mirrored side is drawn at its mirrored position and is the
//   topmost hit-test target there, and real pointer hover activates it;
// - wheel zoom keeps the point under the pointer fixed, and drag-pan follows
//   the pointer;
// - switching sides shows the same area from the other side: a selected pad
//   keeps its place on screen, and with nothing selected the view centre stays
//   fixed;
// - a reload restores the mirrored side and the same view.
// It does not check that silkscreen text "reads correctly": that is a visual
// judgement for manual acceptance.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const browserArg=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice('--browsers='.length).split(',').filter(Boolean);
const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.md':'text/markdown; charset=utf-8'};
const TOL=1.5;
function assert(ok,message){if(!ok)throw new Error(message);}
function near(a,b,tol=TOL){return Math.abs(a-b)<=tol;}
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end('Bad request');return;}
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/,''),filename=path.resolve(root,relative);
  if(!filename.startsWith(root+path.sep)&&filename!==path.join(root,'index.html')){res.writeHead(403).end('Forbidden');return;}
  fs.readFile(filename,(err,bytes)=>{if(err){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream'});res.end(bytes);});
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
async function waitBoard(page,id){
 await page.waitForFunction(expected=>window.PCB_BOARD?.manifest?.id===expected,id,{timeout:60000});
 await page.waitForSelector('#pcbSvg',{timeout:60000});
 await page.waitForFunction(()=>document.getElementById('status')?.textContent.includes('components'),null,{timeout:60000});
}
const readViewBox=page=>page.evaluate(()=>document.getElementById('pcbSvg').getAttribute('viewBox').split(/\s+/).map(Number));
// Screen centre of an element, and the centre of its unmirrored bounding box
// mapped into the root SVG's view coordinates.
const padGeometry=(page,id)=>page.evaluate(id=>{
 const el=document.getElementById(id),svg=document.getElementById('pcbSvg');
 const r=el.getBoundingClientRect(),b=el.getBBox();
 const inv=svg.getScreenCTM().inverse(),pt=svg.createSVGPoint();pt.x=r.x+r.width/2;pt.y=r.y+r.height/2;const view=pt.matrixTransform(inv);
 let hit=document.elementFromPoint(pt.x,pt.y);while(hit&&!hit.id)hit=hit.parentNode;
 const sr=svg.getBoundingClientRect();
 return {svgCentre:{x:sr.x+sr.width/2,y:sr.y+sr.height/2},screen:{x:pt.x,y:pt.y},view:{x:view.x,y:view.y},board:{x:b.x+b.width/2,y:b.y+b.height/2},hitId:hit?.id||null};
},id);
async function checkBoard(page,boardId){
 const info=await page.evaluate(()=>{
  const m=window.PCB_BOARD.manifest,entries=Object.entries(m.sides||{});
  const mirrored=entries.find(([,c])=>c.mirrored===true),plain=entries.find(([,c])=>c.mirrored!==true);
  const v=m.viewBox;return {mirroredKey:mirrored?.[0],mirroredButton:mirrored?.[1].button,plainKey:plain?.[0],plainButton:plain?.[1].button,axis:2*Number(v.x||0)+Number(v.w??v.width)};
 });
 if(!info.mirroredKey)return {board:boardId,status:'SKIP',reason:'no mirrored side'};
 assert(info.plainKey,boardId+': expected one unmirrored side');
 await page.locator('#'+info.plainButton).click();
 await page.locator('#fit').click();
 const plainTransform=await page.evaluate(()=>document.getElementById('svg_drawbox').getAttribute('transform')||'');
 assert(!/matrix\(-1/.test(plainTransform),boardId+': unmirrored side has a mirror transform: '+plainTransform);
 await page.locator('#'+info.mirroredButton).click();
 const mirrored=await page.evaluate(()=>({t:document.getElementById('svg_drawbox').getAttribute('transform')||'',cls:document.getElementById('pcbSvg').classList.contains('pcb-side-mirrored')}));
 assert(/matrix\(-1 0 0 1 /.test(mirrored.t)&&mirrored.cls,boardId+': mirrored side is not flipped: '+mirrored.t);
 // Pick a pad target on the mirrored side that sits inside the visible area,
 // away from the edges, and that is the topmost element at its centre.
 const padId=await page.evaluate(side=>{
  const svg=document.getElementById('pcbSvg'),s=svg.getBoundingClientRect(),board=window.PCB_BOARD;
  const rows=board.pads.filter(p=>(board.manifest.layerToSide[p.layer]||board.manifest.defaultSide)===side&&p.name!=='Via');
  const candidates=[];
  for(const p of rows){const el=document.getElementById(p.id);if(!el)continue;const r=el.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;
   if(r.width<2||x<s.x+s.width*.3||x>s.x+s.width*.7||y<s.y+s.height*.3||y>s.y+s.height*.7)continue;
   let hit=document.elementFromPoint(x,y);while(hit&&!hit.id)hit=hit.parentNode;if(hit===el)candidates.push(p.id);if(candidates.length>40)break;}
  return candidates[Math.floor(candidates.length/2)]||null;
 },info.mirroredKey);
 assert(padId,boardId+': no hit-testable pad found on the mirrored side');
 const fitted=await padGeometry(page,padId);
 assert(near(fitted.view.x,info.axis-fitted.board.x)&&near(fitted.view.y,fitted.board.y),boardId+': pad '+padId+' is not drawn at its mirrored position: '+JSON.stringify(fitted));
 assert(fitted.hitId===padId,boardId+': pad '+padId+' is not the hit-test target at its drawn position (got '+fitted.hitId+')');
 await page.mouse.move(fitted.screen.x,fitted.screen.y);
 await page.waitForFunction(id=>document.getElementById(id)?.classList.contains('pad-hover'),padId,{timeout:5000});
 // In the fitted view, flipping with a pad selected keeps the whole board in
 // view: the board must not be pushed sideways to hold the pad in place.
 await page.mouse.click(fitted.screen.x,fitted.screen.y);
 await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB'),null,{timeout:10000});
 const fittedView=await readViewBox(page);
 await page.locator('#'+info.plainButton).click();
 const fittedFlipView=await readViewBox(page);
 assert(fittedFlipView.every((v,i)=>near(v,fittedView[i],0.01)),boardId+': flipping the fitted view with a pad selected moved the board: '+JSON.stringify({fittedView,fittedFlipView}));
 await page.locator('#'+info.mirroredButton).click();
 await page.locator('#clearTrace').click();
 // Selecting the pad from a search result centres it on the mirrored side. The
 // centred view matches the screen's aspect ratio, so it is not letterboxed and
 // pointer positions map exactly onto the viewBox on both axes.
 const name=await page.evaluate(id=>window.PCB_BOARD.pads.find(p=>p.id===id).name,padId);
 await page.locator('#search').fill(name);
 await page.locator('#searchResults button[data-dot="'+padId+'"]').click();
 await page.waitForTimeout(150);
 const centred=await padGeometry(page,padId);
 assert(near(centred.screen.x,centred.svgCentre.x,2)&&near(centred.screen.y,centred.svgCentre.y,2),boardId+': search selection did not centre the pad on the mirrored side: '+JSON.stringify(centred));
 // Wheel zoom anchored on the pad keeps it under the pointer.
 await page.mouse.move(centred.screen.x+70,centred.screen.y+40);
 const offset=await padGeometry(page,padId);
 for(let i=0;i<3;i++){await page.mouse.wheel(0,-120);await page.waitForTimeout(60);}
 await page.waitForTimeout(150);
 const anchor={x:centred.screen.x+70,y:centred.screen.y+40};
 const zoomed=await padGeometry(page,padId);
 const scale=0.88**3;
 const expected={x:anchor.x+(offset.screen.x-anchor.x)/scale,y:anchor.y+(offset.screen.y-anchor.y)/scale};
 assert(near(zoomed.screen.x,expected.x,3)&&near(zoomed.screen.y,expected.y,3),boardId+': wheel zoom did not stay anchored on the pointer: '+JSON.stringify({anchor,before:offset.screen,expected,zoomed:zoomed.screen}));
 // Drag-pan moves the artwork with the pointer.
 const dx=-90,dy=-60;
 await page.mouse.move(zoomed.screen.x,zoomed.screen.y);await page.mouse.down();
 await page.mouse.move(zoomed.screen.x+dx/2,zoomed.screen.y+dy/2,{steps:4});await page.mouse.move(zoomed.screen.x+dx,zoomed.screen.y+dy,{steps:4});await page.mouse.up();
 await page.waitForTimeout(150);
 const panned=await padGeometry(page,padId);
 assert(near(panned.screen.x,zoomed.screen.x+dx,3)&&near(panned.screen.y,zoomed.screen.y+dy,3),boardId+': drag-pan did not follow the pointer: '+JSON.stringify({before:zoomed.screen,after:panned.screen,dx,dy}));
 // Switching sides shows the same area from the other side. The selected pad
 // (still selected from the search result, and off-centre after the drag)
 // keeps its place on screen.
 const mirroredView=await readViewBox(page);
 await page.locator('#'+info.plainButton).click();
 const plainView=await readViewBox(page);
 const flipped=await padGeometry(page,padId);
 assert(near(flipped.screen.x,panned.screen.x)&&near(flipped.screen.y,panned.screen.y),boardId+': selected pad moved on screen when the board was flipped: '+JSON.stringify({before:panned.screen,after:flipped.screen}));
 assert(near(plainView[1],mirroredView[1],0.01)&&near(plainView[2],mirroredView[2],0.01)&&near(plainView[3],mirroredView[3],0.01),boardId+': flipping changed the zoom or vertical position: '+JSON.stringify({mirroredView,plainView}));
 await page.locator('#'+info.mirroredButton).click();
 const backView=await readViewBox(page);
 assert(backView.every((v,i)=>near(v,mirroredView[i],0.01)),boardId+': switching back did not restore the view: '+JSON.stringify({mirroredView,backView}));
 const back=await padGeometry(page,padId);
 assert(near(back.screen.x,panned.screen.x)&&near(back.screen.y,panned.screen.y),boardId+': pad moved after switching sides and back');
 // With nothing selected, the centre of the view stays fixed.
 await page.locator('#clearTrace').click();
 await page.locator('#'+info.plainButton).click();
 const unselectedView=await readViewBox(page);
 assert(near(unselectedView[0],info.axis-mirroredView[0]-mirroredView[2],0.01)&&near(unselectedView[1],mirroredView[1],0.01)&&near(unselectedView[2],mirroredView[2],0.01),boardId+': with no selection, flipping did not keep the view centre: '+JSON.stringify({mirroredView,unselectedView}));
 await page.locator('#'+info.mirroredButton).click();
 const restoredView=await readViewBox(page);
 assert(restoredView.every((v,i)=>near(v,mirroredView[i],0.01)),boardId+': with no selection, switching back did not restore the view: '+JSON.stringify({mirroredView,restoredView}));
 // A reload restores the mirrored side and the same view.
 await page.waitForTimeout(800);
 await page.reload({waitUntil:'load'});
 await waitBoard(page,boardId);
 const reloaded=await page.evaluate(()=>({t:document.getElementById('svg_drawbox').getAttribute('transform')||''}));
 assert(/matrix\(-1 0 0 1 /.test(reloaded.t),boardId+': mirrored side was not restored after reload');
 const reloadedView=await readViewBox(page);
 assert(reloadedView.every((v,i)=>near(v,mirroredView[i],0.01)),boardId+': view was not restored after reload: '+JSON.stringify({mirroredView,reloadedView}));
 return {board:boardId,status:'PASS',pad:padId};
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  await page.waitForSelector('#boardSelect option',{state:'attached',timeout:30000});
  const boards=await page.evaluate(()=>Array.from(document.querySelectorAll('#boardSelect option')).map(o=>o.value));
  const results=[];
  for(const id of boards){
   const current=await page.evaluate(()=>window.PCB_BOARD?.manifest?.id);
   if(current!==id)await page.locator('#boardSelect').selectOption(id);
   await waitBoard(page,id);
   results.push(await checkBoard(page,id));
  }
  assert(results.filter(r=>r.status==='PASS').length>0,'No board has a mirrored side');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,boards:results};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
  for(const key of browserArg){const engine=engines[key];assert(engine,'Unknown browser: '+key);results.push(await runBrowser(engine[0],engine[1],base));}
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('Bottom-side mirror browser test FAILED:',error.stack||error);process.exitCode=1;});
