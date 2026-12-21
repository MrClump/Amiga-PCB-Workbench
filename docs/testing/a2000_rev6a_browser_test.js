'use strict';
// Real-browser (Playwright: Chromium and Firefox) regression for Amiga 2000 Remake Rev 1.7 (internal ID a2000-rev6a).
// Checks every connector pad on both PCB sides (in-page hover for every pad,
// real pointer hover on a sample; see checkConnectorPads), then clipping, isolated
// blank-LINE endpoints, the LINE1 ground convention and board-switch state.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {waitForApp,showSide}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.md':'text/markdown; charset=utf-8','.png':'image/png'};
function assert(ok,message){if(!ok)throw new Error(message);}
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
 await waitForApp(page);
}
// Connector-pad coverage (issue #75). The A2000 connectors are ordinary pad
// records: every pad goes through the same engine hover code, and the adapter
// declares no board-specific finger geometry. So:
// - every connector pad, on each side, is checked inside the page: it must be
//   the topmost element at its centre, and a pointermove dispatched on it must
//   run the app's hover code, highlighting that pad only, clearing the previous
//   one and showing its connection details (isolated pads highlight nothing
//   else);
// - a real pointer hover is then made on a sample: the first, middle and last
//   pad of each connector, every isolated pad and one ground pad per connector.
// Hovering every finger with the real pointer remains required for boards whose
// fingers use board-specific geometry (A1200 P1 and the CD32 adapters).
async function checkConnectorPads(page,side){
 await showSide(page,side);
 await page.waitForFunction(side=>document.getElementById(side==='TOP'?'layer_CLT':'layer_CLB')?.getAttribute('visibility')==='visible',side,{timeout:5000});
 await page.mouse.move(2,2);
 const t0=Date.now();
 const inPage=await page.evaluate(side=>{
  const b=window.PCB_BOARD,connectorIds=new Set(b.qa.connectors.map(c=>c.id)),svg=document.getElementById('pcbSvg');
  const pads=b.pads.filter(p=>p.layer===side&&connectorIds.has(p.name));
  // Live class collections avoid a full-document selector scan per pad.
  const padHover=document.getElementsByClassName('pad-hover'),netHover=document.getElementsByClassName('net-hover'),info=document.getElementById('selectedInfo');
  const failures=[],targets=[];let previous=null;
  // Pass 1: geometry and hit-testing for every pad, before any hover changes
  // the DOM (each change would force a style and layout recalculation).
  const hits=new Map();
  for(const p of pads){
   const el=document.getElementById(p.id),r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;
   const hit=document.elementFromPoint(x,y);
   const isolated=b.isUnconnectedTrace(p.traceId),ground=!isolated&&b.isGroundLine(p.traceId);
   targets.push({id:p.id,name:p.name,traceId:p.traceId,isolated,ground,x,y});
   hits.set(p.id,hit===el);
   if(hit!==el)failures.push(p.name+' pad '+p.id+' is not the topmost element at its centre (found '+(hit?.id||null)+')');
  }
  // Pass 2: run the app's hover code on every pad.
  for(const t of targets){
   if(!hits.get(t.id))continue;
   const p=t,el=document.getElementById(p.id),x=t.x,y=t.y,isolated=t.isolated;
   el.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'mouse'}));
   if(!el.classList.contains('pad-hover'))failures.push(p.name+' pad '+p.id+' ('+p.traceId+') did not activate hover');
   if(previous&&previous!==el&&previous.classList.contains('pad-hover'))failures.push('hover from '+previous.id+' did not clear when moving to '+p.id);
   if(padHover.length!==1)failures.push('more than one pad highlighted while hovering '+p.id);
   if(!info.textContent.includes(p.name))failures.push(p.name+' pad '+p.id+' hover did not show its connection details');
   if(isolated&&netHover.length>1)failures.push('isolated pad '+p.id+' highlighted other elements');
   previous=el;
   if(failures.length>20)break;
  }
  svg.dispatchEvent(new PointerEvent('pointerleave',{bubbles:false,pointerType:'mouse'}));
  return {failures,targets,connectors:new Set(pads.map(p=>p.name)).size};
 },side);
 assert(inPage.targets.length===1290,side+': expected 1290 connector pads, found '+inPage.targets.length);
 assert(inPage.failures.length===0,side+' connector pad check failed: '+inPage.failures.slice(0,10).join('; '));
 await page.waitForFunction(()=>document.querySelectorAll('.pad-hover,.net-hover').length===0,null,{timeout:5000})
  .catch(()=>{throw new Error(side+' hover did not clear after the in-page connector check');});
 const inPageMs=Date.now()-t0,t1=Date.now();
 // Real pointer hover on a sample.
 const byConnector=new Map();
 for(const t of inPage.targets){if(!byConnector.has(t.name))byConnector.set(t.name,[]);byConnector.get(t.name).push(t);}
 const sample=new Map();
 for(const list of byConnector.values()){
  for(const t of [list[0],list[Math.floor(list.length/2)],list[list.length-1]])sample.set(t.id,t);
  const ground=list.find(t=>t.ground);if(ground)sample.set(ground.id,ground);
 }
 for(const t of inPage.targets)if(t.isolated)sample.set(t.id,t);
 let previous=null;
 for(const target of sample.values()){
  await page.mouse.move(target.x,target.y);
  const state=await page.evaluate(([id,prev,name])=>({
   hovered:document.getElementById(id).classList.contains('pad-hover'),
   prevCleared:!prev||prev===id||!document.getElementById(prev).classList.contains('pad-hover'),
   padHoverCount:document.querySelectorAll('.pad-hover').length,
   netHoverCount:document.querySelectorAll('.net-hover').length,
   info:document.getElementById('selectedInfo').textContent.includes(name)
  }),[target.id,previous,target.name]);
  assert(state.hovered,side+' '+target.name+' pad '+target.id+' ('+target.traceId+') did not activate hover with the real pointer');
  assert(state.prevCleared&&state.padHoverCount===1,side+' real-pointer hover from '+previous+' did not clear when moving to '+target.id);
  assert(state.info,side+' '+target.name+' pad '+target.id+' real-pointer hover did not show its connection details');
  if(target.isolated)assert(state.netHoverCount<=1,side+' isolated pad '+target.id+' highlighted other elements');
  previous=target.id;
 }
 await page.mouse.move(2,2);
 await page.waitForFunction(()=>document.querySelectorAll('.pad-hover,.net-hover').length===0,null,{timeout:5000})
  .catch(()=>{throw new Error(side+' hover did not clear after leaving the last connector pad');});
 return {side,padsChecked:inPage.targets.length,connectors:inPage.connectors,isolatedConnectorPads:inPage.targets.filter(t=>t.isolated).length,realPointerSample:sample.size,inPageMs,realPointerMs:Date.now()-t1,allActivated:true,allCleared:true};
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  await waitBoard(page,'a600-rev2a');
  await page.locator('#boardSelect').selectOption('a2000-rev6a');
  await waitBoard(page,'a2000-rev6a');

  const setup=await page.evaluate(()=>{
   const b=window.PCB_BOARD,svg=document.getElementById('pcbSvg'),drawbox=svg.querySelector('#svg_drawbox');
   const clip=svg.querySelector('#pcb-viewport-clip-a2000-rev6a');
   const groups=Array.from(drawbox.children).filter(e=>e.localName==='g'&&e.id!=='pcb_board');
   const offCanvas=b.qa.offCanvasArtwork.ids.slice(0,5).concat(b.qa.offCanvasArtwork.ids.slice(-5)).map(id=>{const r=document.getElementById(id).getBBox();return r.y+r.height;});
   const isolated=b.pads.filter(p=>p.layer==='TOP'&&b.isUnconnectedTrace(p.traceId)&&p.name==='CN305').slice(0,2).map(p=>({id:p.id,name:p.name}));
   const ground=b.pads.find(p=>p.layer==='TOP'&&p.traceId==='LINE1'&&p.name!=='Via');
   const normal=b.pads.find(p=>p.layer==='BOT'&&p.name==='CN601'&&!b.isUnconnectedTrace(p.traceId)&&p.traceId!=='LINE1');
   const hoverPad=b.pads.find(p=>p.layer==='BOT'&&p.name==='U100'&&p.traceId!=='LINE1');
   return {
    selector:Array.from(document.querySelectorAll('#boardSelect option')).map(o=>({value:o.value,label:o.textContent})),
    title:document.title,versionBadgePresent:Boolean(document.getElementById('boardVersion')),viewBox:svg.getAttribute('viewBox'),
    clipD:clip?.querySelector('path')?.getAttribute('d'),expectedClip:b.manifest.viewportClip.d,
    clipped:groups.length>0&&groups.every(g=>g.getAttribute('clip-path')==='url(#pcb-viewport-clip-a2000-rev6a)'),
    offCanvasMaxBottom:Math.max(...offCanvas),isolated,
    ground:ground&&{id:ground.id,name:ground.name},normal:normal&&{id:normal.id,name:normal.name},hoverPad:hoverPad&&{id:hoverPad.id}
   };
  });
  assert(setup.selector.some(o=>o.value==='a2000-rev6a'&&o.label==='Amiga 2000 Remake — Rev 1.7'),'Amiga 2000 Remake Rev 1.7 missing from the board selector');
  assert(setup.title.includes('Amiga 2000 Remake Rev 1.7'),'Document title does not name the board');
  assert(setup.versionBadgePresent===false,'Separate board-version badge should be removed from the UI');
  // Issue #64: the fitted view is the outline plus an even 40-unit margin, not the 3350 x 3050 source canvas.
  const FIT_VIEWBOX='59.6 6.384 3218 2686.85';
  assert(setup.viewBox===FIT_VIEWBOX,'Fitted view is not the cropped outline view: '+setup.viewBox);
  assert(setup.clipD===setup.expectedClip&&setup.clipped,'Source-outline viewport clip was not applied to every artwork layer');
  assert(setup.offCanvasMaxBottom<0,'Off-canvas source rects are not wholly above the SVG canvas');
  assert(setup.isolated.length===2&&setup.ground&&setup.normal&&setup.hoverPad,'Could not find representative pads');

  const top=await checkConnectorPads(page,'TOP');
  const bottom=await checkConnectorPads(page,'BOT');
  // The crop is centred on the outline, so the mirrored Bottom view fits to exactly the same box (issue #64).
  await page.locator('#fit').click();
  const bottomFit=await page.evaluate(()=>document.getElementById('pcbSvg').getAttribute('viewBox'));
  assert(bottomFit===FIT_VIEWBOX,'Fitted Bottom view does not match the Top view: '+bottomFit);

  await showSide(page,'TOP');
  for(const pad of setup.isolated){
   await page.locator('[id="'+pad.id+'"]').click({force:true});
   await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('Source label (not a PCB net)'),null,{timeout:5000});
   const text=await page.locator('#selectedInfo').innerText();
   assert(text.includes('No LINE record · isolated endpoint')&&!text.includes('LINE0'),'Isolated endpoint is labelled incorrectly: '+text.slice(0,200));
   assert(text.includes('1 source endpoint record(s)'),'Blank-LINE pad '+pad.id+' was merged with other pads');
  }
  await page.locator('[id="'+setup.ground.id+'"]').click({force:true});
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('GROUND'),null,{timeout:10000});

  // Board switch: saved side and selection are per board; transient state is cleared.
  // The saved pad is on the bottom side: the engine restores a saved pad on its own side.
  await showSide(page,'BOT');
  await page.waitForFunction(()=>document.getElementById('layer_bot')?.getAttribute('visibility')==='visible',null,{timeout:5000});
  await page.locator('[id="'+setup.normal.id+'"]').click({force:true});
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB net:'),null,{timeout:10000});
  await page.locator('[id="'+setup.hoverPad.id+'"]').hover({force:true});
  await page.waitForFunction(id=>document.getElementById(id)?.classList.contains('pad-hover'),setup.hoverPad.id,{timeout:5000});
  await page.locator('#search').fill('CN601');
  await page.waitForFunction(()=>document.getElementById('searchResults')?.classList.contains('is-open'),null,{timeout:5000});
  await page.locator('#boardSelect').selectOption('a500-rev8a');
  await waitBoard(page,'a500-rev8a');
  const cleared=await page.evaluate(()=>({search:document.getElementById('search').value,searchOpen:document.getElementById('searchResults').classList.contains('is-open'),hoverCount:document.querySelectorAll('.net-hover,.pad-hover').length,selected:document.getElementById('selectedInfo').textContent}));
  assert(cleared.search===''&&!cleared.searchOpen,'Search state survived switching away from A2000');
  assert(cleared.hoverCount===0,'Hover state survived switching away from A2000');
  assert(!cleared.selected.includes('CN601'),'A2000 selection leaked into A500');
  await page.locator('#boardSelect').selectOption('a2000-rev6a');
  await waitBoard(page,'a2000-rev6a');
  const restored=await page.evaluate(()=>({bottomVisible:document.getElementById('layer_bot').getAttribute('visibility')==='visible',topHidden:document.getElementById('layer_top').getAttribute('visibility')==='hidden',selected:document.getElementById('selectedInfo').textContent,search:document.getElementById('search').value,hoverCount:document.querySelectorAll('.net-hover,.pad-hover').length}));
  assert(restored.bottomVisible&&restored.topHidden,'A2000 bottom-side view was not restored');
  assert(restored.selected.includes(setup.normal.name),'A2000 saved pad selection was not restored');
  assert(restored.search===''&&restored.hoverCount===0,'Transient search/hover state was restored on A2000');

  const report=await context.newPage();
  report.on('pageerror',e=>errors.push('report: '+e.message));
  await report.goto(base+'/data-quality-a2000-rev6a.html',{waitUntil:'load'});
  await report.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length===8,null,{timeout:10000});
  const notice=await report.evaluate(()=>{const s=document.getElementById('source-and-licence');return s&&{text:s.textContent,href:s.querySelector('a')?.getAttribute('href')};});
  assert(notice&&notice.href==='https://github.com/Floppie209/Amiga2000-remake'&&notice.text.includes('CC0-1.0')&&notice.text.includes('Rev 1.7'),'Data-quality report source and licence notice missing');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',connectorHover:{top,bottom},isolatedEndpoints:setup.isolated.map(p=>p.id),clipApplied:true,sideRestored:'BOT',selectionRestored:true,transientStateCleared:true,dataQualityReport:'PASS',sourceNotice:'PASS'};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
  const arg=process.argv.find(x=>x.startsWith('--browsers='));
  const wanted=(arg?arg.slice('--browsers='.length):'chromium,firefox').split(',').map(x=>x.trim()).filter(Boolean);
  const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
  for(const key of wanted){
   assert(engines[key],'Unknown browser '+key);
   const result=await runBrowser(engines[key][0],engines[key][1],base);
   console.error(engines[key][0]+': PASS');
   results.push(result);
  }
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('A2000 Remake Rev 1.7 browser test FAILED:',error.stack||error);process.exitCode=1;});
