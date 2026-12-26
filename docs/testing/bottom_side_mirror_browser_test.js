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
// A board whose manifest sets `rotation` (issue #31) is drawn turned by that much on every side, before the
// flip, so the flip is from left to right of the screen on every board.
// Issue #63, for every registered board and each side: nothing inside a side
// group the viewer has hidden is drawn, even where the source gives elements
// their own visibility="visible" (the A2000 Remake's top silk), while the side
// in view stays drawn and opposite-side ghosts on the hidden side stay visible.
// It does not check that silkscreen text "reads correctly": that is a visual
// judgement for manual acceptance.
// Issue #64, for every registered board, each side and a landscape and a portrait
// window: the board-colour backdrop is clipped to the manifest fit viewBox, and after
// Fit the band of board colour round the outline is the same width on all four sides
// on screen (boards with a source outline), with black beyond it.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {boardContext,waitForApp,showSide,resizeWindow,viewDrawn,viewSaved,pressDuringPulse}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
// --boards=<ids> checks only those boards.
const boardArg=(process.argv.find(a=>a.startsWith('--boards='))||'').slice('--boards='.length).split(',').filter(Boolean);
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
 await waitForApp(page,60000);
}
const readViewBox=page=>page.evaluate(()=>testArt.view());
// Where a point of the artwork must be drawn, in view coordinates, worked out here from the manifest alone.
const place=(info,p,mirrored)=>{
 const x=p.x-info.cx,y=p.y-info.cy,[dx,dy]={0:[x,y],90:[-y,x],180:[-x,-y],270:[y,-x]}[info.rotation];
 return {x:info.cx+dx*(mirrored?-1:1),y:info.cy+dy};
};
// Screen centre of an element, and the centre of its unmirrored bounding box
// mapped into the root SVG's view coordinates.
const padGeometry=(page,id)=>page.evaluate(id=>{
 const el=testArt.el(id),svg=document.getElementById('pcbSvg');
 // The browser's own position for the shape, with the artwork in the page.
 const {pt,b,view}=testArt.inPage(()=>{const r=el.getBoundingClientRect(),pt=new DOMPoint(r.x+r.width/2,r.y+r.height/2);return {pt,b:el.getBBox(),view:pt.matrixTransform(svg.getScreenCTM().inverse())};});
 let hit=testArt.hit(pt.x,pt.y);while(hit&&!hit.id)hit=hit.parentNode;
 const sr=svg.getBoundingClientRect();
 return {svgCentre:{x:sr.x+sr.width/2,y:sr.y+sr.height/2},screen:{x:pt.x,y:pt.y},view:{x:view.x,y:view.y},board:{x:b.x+b.width/2,y:b.y+b.height/2},hitId:hit?.id||null};
},id);
// Issue #63. Counts, for the side in view, the drawn descendants of hidden and
// shown side groups. An opposite-side ghost is meant to be drawn on the hidden
// side, so it is counted apart.
const sideVisibility=page=>page.evaluate(()=>testArt.inPage(()=>{
 const out={hiddenDrawn:0,hiddenGhosts:0,shownDrawn:0,examples:[],topSilkDrawn:null,hiddenGroups:[]};
 for(const group of document.querySelectorAll('#pcbSvg .pcb-side-layer')){
  const hidden=group.getAttribute('visibility')==='hidden';
  if(hidden)out.hiddenGroups.push(group.id);
  for(const el of group.querySelectorAll('*')){
   if(getComputedStyle(el).visibility!=='visible')continue;
   if(!hidden)out.shownDrawn++;
   else if(el.classList.contains('opposite-side-ghost'))out.hiddenGhosts++;
   else{out.hiddenDrawn++;if(out.examples.length<3)out.examples.push(group.id+' > '+el.tagName+'.'+el.getAttribute('class')+'#'+el.id);}
  }
 }
 const top=document.getElementById('layer_top');
 if(top)out.topSilkDrawn=Array.from(top.querySelectorAll('.silk')).filter(el=>getComputedStyle(el).visibility==='visible').length;
 return out;
}));
async function checkHiddenSides(page,boardId){
 const keys=await page.evaluate(()=>Object.keys(window.PCB_BOARD.manifest.sides||{}));
 // Two sides, or four on a board with inner copper layers (issue #166).
 assert(keys.length===2||keys.length===4,boardId+': expected two or four sides, got '+keys.join(','));
 const counts={};
 for(const key of keys){
  await showSide(page,key);
  const v=await sideVisibility(page);
  assert(v.hiddenGroups.length>0,boardId+': side '+key+' hides no side group');
  assert(v.hiddenDrawn===0,boardId+': side '+key+' still draws '+v.hiddenDrawn+' element(s) inside a hidden side group, e.g. '+v.examples.join('; '));
  assert(v.shownDrawn>0,boardId+': side '+key+' draws nothing in its own side group');
  counts[key]={shown:v.shownDrawn,topSilk:v.topSilkDrawn};
 }
 if(boardId==='a2000-rev6a'){
  // The A2000 source's 6,755 top silk elements carry visibility="visible".
  assert(counts.TOP?.topSilk===6755,boardId+': expected 6,755 top silk elements drawn in the Top view, got '+counts.TOP?.topSilk);
  assert(counts.BOT?.topSilk===0,boardId+': top silk drawn in the Bottom view: '+counts.BOT?.topSilk);
 }
 // With "Show opposite" on, a net selected on one side shows its geometry on
 // the other side as ghosts, inside the hidden group, and they are drawn.
 const first=keys[0],second=keys[keys.length-1];
 await showSide(page,first);
 await page.locator('#fit').click();
 const candidates=await page.evaluate(side=>{const b=window.PCB_BOARD;return b.pads.filter(p=>(b.manifest.layerToSide[p.layer]||b.manifest.defaultSide)===side&&p.name&&p.name!=='Via'&&testArt.el(p.id)).filter((p,i)=>i%97===0).slice(0,12).map(p=>({id:p.id,name:p.name}));},first);
 const opposite=page.locator('#showOppositeSide');
 if(!await opposite.isChecked())await page.locator('label.opposite-control').click();
 assert(await opposite.isChecked(),boardId+': could not turn on Show opposite');
 let ghost=null;
 try{
  for(const pad of candidates){
   await showSide(page,first);
   await page.locator('#search').fill(pad.name);
   const result=page.locator('#searchResults button[data-dot="'+pad.id+'"]');
   if(!await result.count())continue;
   await result.first().click();
   await showSide(page,second);
   const v=await sideVisibility(page);
   if(v.hiddenGhosts===0)continue;
   const ghosts=await page.evaluate(()=>testArt.inPage(()=>{const all=testArt.all('.opposite-side-ghost');return {total:all.length,drawn:all.filter(el=>getComputedStyle(el).visibility==='visible').length};}));
   assert(v.hiddenDrawn===0,boardId+': with Show opposite on, '+v.hiddenDrawn+' non-ghost element(s) drawn inside a hidden side group, e.g. '+v.examples.join('; '));
   assert(ghosts.drawn===ghosts.total,boardId+': only '+ghosts.drawn+' of '+ghosts.total+' opposite-side ghosts are drawn');
   ghost={pad:pad.id,ghosts:ghosts.total};
   break;
  }
 }finally{
  for(let i=0;i<3&&await opposite.evaluate(box=>box.checked);i++)await pressDuringPulse(page,'label.opposite-control'); // Three clicks turn it off on a board with inner layers.
  await page.locator('#search').fill('');
  if(await page.locator('#clearTrace').isEnabled())await pressDuringPulse(page,'#clearTrace');
 }
 assert(ghost,boardId+': no selected net from side '+first+' showed opposite-side ghosts on side '+second);
 return {sides:counts,ghost};
}
// Board-colour band on screen after Fit: from the outline's bounding box to the edge of what the
// backdrop paints (the SVG viewport, the frame rect and the backdrop clip, whichever is nearest).
async function checkBackdrop(page,boardId){
 const out=[];
 for(const size of [{width:1500,height:1000},{width:900,height:1200}]){
  await resizeWindow(page,size);
  for(const key of await page.evaluate(()=>Object.keys(window.PCB_BOARD.manifest.sides))){
   await showSide(page,key);await page.locator('#fit').click();await viewDrawn(page);
   const m=await page.evaluate(()=>testArt.inPage(()=>{
    const b=window.PCB_BOARD.manifest,svg=document.getElementById('pcbSvg'),outline=svg.querySelector('#'+CSS.escape(b.svg.outlineId));
    const clipId=(outline.getAttribute('clip-path')||'').match(/^url\(#(.+)\)$/)?.[1],rect=clipId&&document.getElementById(clipId)?.querySelector('rect');
    const r=rect?['x','y','width','height'].map(a=>Number(rect.getAttribute(a))):null,v=b.viewBox;
    // The outline's box comes from the manifest's path data: Firefox gives getBBox() of a path inside a <clipPath>, which is not rendered, as empty.
    const pathBox=d=>{const t=d.match(/[MLHVZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);let c=null,x=0,y=0;const xs=[],ys=[];for(let i=0;i<t.length;){if(/^[A-Za-z]$/.test(t[i])){c=t[i++].toUpperCase();if(c==='Z')continue;}if(c==='M'||c==='L'){x=+t[i++];y=+t[i++];}else if(c==='H')x=+t[i++];else if(c==='V')y=+t[i++];else throw new Error('Unsupported outline path: '+d);xs.push(x);ys.push(y);}const l=Math.min(...xs),tp=Math.min(...ys);return {x:l,y:tp,width:Math.max(...xs)-l,height:Math.max(...ys)-tp};};
    const M=svg.querySelector('#svg_drawbox').getScreenCTM(),box=(x,y,w,h)=>{const p=new DOMPoint(x,y).matrixTransform(M),q=new DOMPoint(x+w,y+h).matrixTransform(M);return {l:Math.min(p.x,q.x),r:Math.max(p.x,q.x),t:Math.min(p.y,q.y),b:Math.max(p.y,q.y)};};
    const s=svg.getBoundingClientRect(),f=outline.querySelector('rect').getBoundingClientRect(),c=r?box(...r):{l:-1e9,r:1e9,t:-1e9,b:1e9};
    const paint={l:Math.max(s.left,f.left,c.l),r:Math.min(s.right,f.right,c.r),t:Math.max(s.top,f.top,c.t),b:Math.min(s.bottom,f.bottom,c.b)};
    let band=null;
    if(b.viewportClip){const g=pathBox(b.viewportClip.d),o=box(g.x,g.y,g.width,g.height);band=[o.t-paint.t,o.l-paint.l,paint.r-o.r,paint.b-o.b];}
    return {clipMatchesFit:Boolean(r)&&r[0]===v.x&&r[1]===v.y&&r[2]===v.width&&r[3]===v.height,band};
   }));
   assert(m.clipMatchesFit,boardId+': the board-colour backdrop is not clipped to the fit viewBox');
   if(m.band){
    assert(Math.max(...m.band)-Math.min(...m.band)<=1&&Math.min(...m.band)>0,boardId+' '+key+' at '+size.width+'x'+size.height+': board-colour band round the board is uneven (top, left, right, bottom px): '+m.band.map(x=>x.toFixed(1)).join(', '));
   }
   out.push({size:size.width+'x'+size.height,side:key,band:m.band&&m.band.map(x=>+x.toFixed(1))});
  }
 }
 await resizeWindow(page,{width:1500,height:1000});
 return out;
}
async function checkBoard(page,boardId){
 const info=await page.evaluate(()=>{
  const m=window.PCB_BOARD.manifest,entries=Object.entries(m.sides||{});
  const mirrored=entries.find(([,c])=>c.mirrored===true),plain=entries.find(([,c])=>c.mirrored!==true);
  const v=m.viewBox;return {mirroredKey:mirrored?.[0],plainKey:plain?.[0],rotation:m.rotation||0,cx:Number(v.x||0)+Number(v.w??v.width)/2,cy:Number(v.y||0)+Number(v.h??v.height)/2};
 });
 if(!info.mirroredKey)return {board:boardId,status:'SKIP',reason:'no mirrored side'};
 assert(info.plainKey,boardId+': expected one unmirrored side');
 await showSide(page,info.plainKey);
 await page.locator('#fit').click();
 const plainTransform=await page.evaluate(()=>testArt.el('svg_drawbox').getAttribute('transform')||'');
 assert(plainTransform.includes('rotate(')===(info.rotation!==0),boardId+': rotation '+info.rotation+' but the transform is: '+plainTransform);
 assert(!/matrix\(-1/.test(plainTransform),boardId+': unmirrored side has a mirror transform: '+plainTransform);
 await showSide(page,info.mirroredKey);
 const mirrored=await page.evaluate(()=>({t:testArt.el('svg_drawbox').getAttribute('transform')||'',cls:document.getElementById('pcbSvg').classList.contains('pcb-side-mirrored')}));
 assert(/matrix\(-1 0 0 1 /.test(mirrored.t)&&mirrored.cls,boardId+': mirrored side is not flipped: '+mirrored.t);
 // Pick a pad target on the mirrored side that sits inside the visible area,
 // away from the edges, and that is the topmost element at its centre.
 const padId=await page.evaluate(side=>{
  const svg=document.getElementById('pcbSvg'),s=svg.getBoundingClientRect(),board=window.PCB_BOARD;
  const rows=board.pads.filter(p=>(board.manifest.layerToSide[p.layer]||board.manifest.defaultSide)===side&&p.name!=='Via');
  const candidates=[],m=testArt.shapeMatrix();
  for(const p of rows){const el=testArt.el(p.id);if(!el)continue;const {x,y}=testArt.centre(p.id),width=testArt.bounds(el).width*Math.hypot(m.a,m.b);
   if(width<2||x<s.x+s.width*.3||x>s.x+s.width*.7||y<s.y+s.height*.3||y>s.y+s.height*.7)continue;
   let hit=testArt.hit(x,y);while(hit&&!hit.id)hit=hit.parentNode;if(hit===el)candidates.push(p.id);if(candidates.length>40)break;}
  return candidates[Math.floor(candidates.length/2)]||null;
 },info.mirroredKey);
 assert(padId,boardId+': no hit-testable pad found on the mirrored side');
 const fitted=await padGeometry(page,padId);
 const drawn=place(info,fitted.board,true);
 assert(near(fitted.view.x,drawn.x)&&near(fitted.view.y,drawn.y),boardId+': pad '+padId+' is not drawn at its mirrored position: '+JSON.stringify(fitted));
 assert(fitted.hitId===padId,boardId+': pad '+padId+' is not the hit-test target at its drawn position (got '+fitted.hitId+')');
 await page.mouse.move(fitted.screen.x,fitted.screen.y);
 await page.waitForFunction(id=>testArt.has(id,'pad-hover'),padId,{timeout:5000});
 // In the fitted view, flipping with a pad selected keeps the whole board in
 // view: the board must not be pushed sideways to hold the pad in place.
 await page.mouse.click(fitted.screen.x,fitted.screen.y);
 await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB'),null,{timeout:10000});
 const fittedView=await readViewBox(page);
 await showSide(page,info.plainKey);
 const fittedFlipView=await readViewBox(page);
 assert(fittedFlipView.every((v,i)=>near(v,fittedView[i],0.01)),boardId+': flipping the fitted view with a pad selected moved the board: '+JSON.stringify({fittedView,fittedFlipView}));
 await showSide(page,info.mirroredKey);
 await page.locator('#clearTrace').click();
 // Selecting the pad from a search result centres it on the mirrored side. The
 // centred view matches the screen's aspect ratio, so it is not letterboxed and
 // pointer positions map exactly onto the viewBox on both axes.
 const name=await page.evaluate(id=>window.PCB_BOARD.pads.find(p=>p.id===id).name,padId);
 await page.locator('#search').fill(name);
 await page.locator('#searchResults button[data-dot="'+padId+'"]').click();
 await viewDrawn(page);
 const centred=await padGeometry(page,padId);
 assert(near(centred.screen.x,centred.svgCentre.x,2)&&near(centred.screen.y,centred.svgCentre.y,2),boardId+': search selection did not centre the pad on the mirrored side: '+JSON.stringify(centred));
 // Wheel zoom anchored on the pad keeps it under the pointer.
 await page.mouse.move(centred.screen.x+70,centred.screen.y+40);
 const offset=await padGeometry(page,padId);
 // Each tick waits until the page has received the wheel event and the view has
 // zoomed by one step, rather than a fixed pause. Under load, Firefox CI could
 // deliver a tick after the fixed wait had ended (#157). The two waits fail with
 // different messages, so a tick lost before Loupe is told apart from one Loupe
 // received but did not apply.
 await page.evaluate(()=>{window.__wheelTicks=0;document.getElementById('pcbSvg').addEventListener('wheel',()=>{window.__wheelTicks++;},{capture:true,passive:true});});
 for(let i=0;i<3;i++){
  const width=(await readViewBox(page))[2];
  await page.mouse.wheel(0,-120);
  await page.waitForFunction(n=>window.__wheelTicks>=n,i+1,{timeout:5000}).catch(()=>{throw new Error(boardId+': wheel tick '+(i+1)+' never reached the board view');});
  await page.waitForFunction(w=>testArt.view()[2]<=w*0.88*1.001,width,{timeout:5000}).catch(()=>{throw new Error(boardId+': the app received wheel tick '+(i+1)+' but the view did not zoom');});
 }
 const anchor={x:centred.screen.x+70,y:centred.screen.y+40};
 const zoomed=await padGeometry(page,padId);
 const scale=0.88**3;
 const expected={x:anchor.x+(offset.screen.x-anchor.x)/scale,y:anchor.y+(offset.screen.y-anchor.y)/scale};
 assert(near(zoomed.screen.x,expected.x,3)&&near(zoomed.screen.y,expected.y,3),boardId+': wheel zoom did not stay anchored on the pointer: '+JSON.stringify({anchor,before:offset.screen,expected,zoomed:zoomed.screen}));
 // Drag-pan moves the artwork with the pointer.
 const dx=-90,dy=-60;
 await page.mouse.move(zoomed.screen.x,zoomed.screen.y);await page.mouse.down();
 await page.mouse.move(zoomed.screen.x+dx/2,zoomed.screen.y+dy/2,{steps:4});await page.mouse.move(zoomed.screen.x+dx,zoomed.screen.y+dy,{steps:4});await page.mouse.up();
 await page.waitForFunction(()=>!drag&&!pointers.size);await viewDrawn(page);
 const panned=await padGeometry(page,padId);
 assert(near(panned.screen.x,zoomed.screen.x+dx,3)&&near(panned.screen.y,zoomed.screen.y+dy,3),boardId+': drag-pan did not follow the pointer: '+JSON.stringify({before:zoomed.screen,after:panned.screen,dx,dy}));
 // Switching sides shows the same area from the other side. The selected pad
 // (still selected from the search result, and off-centre after the drag)
 // keeps its place on screen.
 const mirroredView=await readViewBox(page);
 await showSide(page,info.plainKey);
 const plainView=await readViewBox(page);
 const flipped=await padGeometry(page,padId);
 assert(near(flipped.screen.x,panned.screen.x)&&near(flipped.screen.y,panned.screen.y),boardId+': selected pad moved on screen when the board was flipped: '+JSON.stringify({before:panned.screen,after:flipped.screen}));
 assert(near(plainView[1],mirroredView[1],0.01)&&near(plainView[2],mirroredView[2],0.01)&&near(plainView[3],mirroredView[3],0.01),boardId+': flipping changed the zoom or vertical position: '+JSON.stringify({mirroredView,plainView}));
 await showSide(page,info.mirroredKey);
 const backView=await readViewBox(page);
 assert(backView.every((v,i)=>near(v,mirroredView[i],0.01)),boardId+': switching back did not restore the view: '+JSON.stringify({mirroredView,backView}));
 const back=await padGeometry(page,padId);
 assert(near(back.screen.x,panned.screen.x)&&near(back.screen.y,panned.screen.y),boardId+': pad moved after switching sides and back');
 // With nothing selected, the centre of the view stays fixed.
 await page.locator('#clearTrace').click();
 await showSide(page,info.plainKey);
 const unselectedView=await readViewBox(page);
 assert(near(unselectedView[0],2*info.cx-mirroredView[0]-mirroredView[2],0.01)&&near(unselectedView[1],mirroredView[1],0.01)&&near(unselectedView[2],mirroredView[2],0.01),boardId+': with no selection, flipping did not keep the view centre: '+JSON.stringify({mirroredView,unselectedView}));
 await showSide(page,info.mirroredKey);
 const restoredView=await readViewBox(page);
 assert(restoredView.every((v,i)=>near(v,mirroredView[i],0.01)),boardId+': with no selection, switching back did not restore the view: '+JSON.stringify({mirroredView,restoredView}));
 // A reload restores the mirrored side and the same view.
 await viewSaved(page);
 await page.reload({waitUntil:'load'});
 await waitBoard(page,boardId);
 const reloaded=await page.evaluate(()=>({t:testArt.el('svg_drawbox').getAttribute('transform')||''}));
 assert(/matrix\(-1 0 0 1 /.test(reloaded.t),boardId+': mirrored side was not restored after reload');
 const reloadedView=await readViewBox(page);
 assert(reloadedView.every((v,i)=>near(v,mirroredView[i],0.01)),boardId+': view was not restored after reload: '+JSON.stringify({mirroredView,reloadedView}));
 return {board:boardId,status:'PASS',pad:padId};
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  await page.waitForSelector('#boardSelect option',{state:'attached',timeout:30000});
  const registered=await page.evaluate(()=>Array.from(document.querySelectorAll('#boardSelect option')).map(o=>o.value)),boards=boardArg.length?boardArg:registered;
  for(const id of boards)assert(registered.includes(id),'Unknown board: '+id);
  const results=[];
  for(const id of boards){
   const current=await page.evaluate(()=>window.PCB_BOARD?.manifest?.id);
   if(current!==id)await page.locator('#boardSelect').selectOption(id);
   await waitBoard(page,id);
   const hiddenSides=await checkHiddenSides(page,id);
   const backdrop=await checkBackdrop(page,id);
   results.push({...await checkBoard(page,id),hiddenSides,backdrop});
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
