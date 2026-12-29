'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {boardContext,hoverShape,clickShape,sendClick,waitForApp,showSide,viewDrawn}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.md':'text/markdown; charset=utf-8'};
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
 await page.waitForFunction(expected=>window.PCB_BOARD?.manifest?.id===expected, id,{timeout:30000});
 await page.waitForSelector('#pcbSvg',{timeout:30000});
 await waitForApp(page,30000);
}
// Some fingers belong to a ground or power net of thousands of items. SVG drawing lights those up a batch at
// a time, which can take a slow computer more than 5 seconds.
const HOVER_TIMEOUT=20000;
async function testExpansionConnectorHover(page,side,field,expectedCount){
 await showSide(page,side);
 const targets=await page.evaluate(field=>{
  const b=window.PCB_BOARD,g=b.manifest.hoverablePadGeometry,found=[];
  for(const [net,row] of Object.entries(b.traces)){
   for(const id of row[field]||[]){
    const el=testArt.el(id);
    if(!el||el.tagName.toLowerCase()!=='path')continue;
    const values=(el.getAttribute('d')||'').match(/[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g);
    if(!values||values.length!==4)continue;
    const [x1,y1,x2,y2]=values.map(Number),pitchIndex=(x1-g.xFirst)/g.pitch,t=g.tolerance;
    if(Math.abs(x1-x2)<=t&&Math.abs(y1-g.y1)<=t&&Math.abs(y2-g.y2)<=t&&
       x1>=g.xFirst-t&&x1<=g.xLast+t&&Math.abs(pitchIndex-Math.round(pitchIndex))<=0.01)
      found.push({id,net,x:x1});
   }
  }
  return found.sort((a,b)=>a.x-b.x);
 },field);
 assert(targets.length===expectedCount,side+' expected '+expectedCount+' mapped expansion connector fingers, found '+targets.length);
 for(const target of targets){
  const point=await page.evaluate(id=>{
   const el=testArt.el(id),p=el.getPointAtLength(el.getTotalLength()/2),screen=new DOMPoint(p.x,p.y).matrixTransform(testArt.shapeMatrix());
   const hit=testArt.hit(screen.x,screen.y);
   return {x:screen.x,y:screen.y,hit:hit?{id:hit.id,tag:hit.tagName}:null};
  },target.id);
  assert(point.hit?.id===target.id,side+' finger at source x='+target.x+' is obscured: '+JSON.stringify(point));
  await page.mouse.move(point.x,point.y);
  await page.waitForFunction(id=>testArt.has(id,'net-hover'),target.id,{timeout:HOVER_TIMEOUT})
   .catch(()=>{throw new Error(side+' expansion connector hover failed at source x='+target.x+' ('+target.id+', '+target.net+')');});
  // The silver contact over the finger lights up with it (issue #217).
  await page.waitForFunction(([side,x])=>testArt.all('rect[id^="contact_'+side+'_"]').some(e=>Math.abs(+e.getAttribute('x')+3.5-x)<.05&&e.classList.contains('net-hover')),[side,target.x],{timeout:HOVER_TIMEOUT}).catch(()=>{throw new Error(side+' contact at source x='+target.x+' did not light up');});
  assert(await page.evaluate(id=>testArt.has(id,'net-hover'),target.id),
   side+' finger at source x='+target.x+' did not receive net hover');
  await page.mouse.move(5,5);
  await page.waitForFunction(id=>!testArt.has(id,'net-hover'),target.id,{timeout:HOVER_TIMEOUT});
 }
 return {side,fingersTested:targets.length,firstX:targets[0].x,lastX:targets.at(-1).x,allHighlighted:true,allCleared:true};
}
// Issues #56 and #89: LINE0 pads that follow a unique LINE target, and plane nets built from evidence.
async function selectedState(page){
 return page.evaluate(()=>({info:document.getElementById('selectedInfo').innerText,selected:testArt.all('.net-selected').map(e=>e.id)}));
}
async function clickPad(page,id){
 const t0=Date.now();
 await clickShape(page,id);
 await page.waitForFunction(id=>testArt.has(id,'net-selected'),id,{timeout:15000});
 return Date.now()-t0;
}
async function testPlaneNets(page){
 const b=await page.evaluate(()=>{const b=window.PCB_BOARD,q=b.qa.planeNets.planes;
  return {line94:b.traces.LINE94.bottomCopper.concat(b.traces.LINE94.topCopper),vccLines:q['PLANE:VCC'].lines,
   gndFragments:q['PLANE:GND'].lines.map(l=>({line:l,copper:b.traces[l].topCopper[0]})).filter(x=>x.copper),line65:b.traces.LINE65.topCopper.concat(b.traces.LINE65.bottomCopper)};});
 await showSide(page,'TOP');
 // U2 pin 15 (VCC1) selects the whole VCC group, including copper from another VCC fragment.
 await clickPad(page,'click_TOP_5586');
 let state=await selectedState(page);
 assert(state.info.includes('PLANE:VCC')&&state.info.includes('VCC'),'U2 pin 15 is not shown on the VCC plane net: '+state.info.slice(0,200));
 assert(state.info.includes('source signal label VCC'),'VCC plane evidence warning missing');
 // The tracks from U2 pin 15 to its via and C2B pin 2 have no source LINE; they are attached to VCC from Locator2 (#89 manual check 1).
 assert(['f0d592a89e0f258d91b77426daf7040c','cd73f6324a8fd569a473e8fb6be23670','249c40dcb792975f643fd80f54ddb270','click_TOP_5779'].every(id=>state.selected.includes(id)),'U2 pin 15 did not highlight its tracks and C2B pin 2');
 const vccCopper=await page.evaluate(lines=>lines.map(l=>window.PCB_BOARD.traces[l].topCopper.concat(window.PCB_BOARD.traces[l].bottomCopper)[0]).filter(Boolean),b.vccLines);
 assert(vccCopper.length>1&&vccCopper.every(id=>state.selected.includes(id)),'VCC selection does not include copper from every VCC fragment');
 await page.locator('#clearTrace').click();
 await showSide(page,'BOT');
 // #89 section A: C18A pin 2 is LINE0 in the source but listed by LINE94, which sits on VCC.
 await clickPad(page,'click_BOT_10674');
 state=await selectedState(page);
 assert(b.line94.length&&b.line94.every(id=>state.selected.includes(id)),'C18A pin 2 did not highlight LINE94 copper');
 assert(state.info.includes('Source assignment conflict')&&state.info.includes('does not establish physical continuity'),'Source-conflict warning missing for C18A pin 2');
 await page.locator('#clearTrace').click();
 // C6A pin 1 "(NEG)" is VCC; C6A pin 2 "(POS)" is GND. The pin labels do not reflect polarity.
 await clickPad(page,'click_BOT_10667');
 state=await selectedState(page);
 assert(state.info.includes('PLANE:VCC')&&!state.info.includes('PLANE:GND'),'C6A pin 1 is not on VCC');
 await page.locator('#clearTrace').click();
 const gndPadMs=await clickPad(page,'click_BOT_10668');
 state=await selectedState(page);
 assert(state.info.includes('GROUND')&&state.info.includes('PLANE:GND'),'C6A pin 2 is not on the GND plane net');
 assert(state.info.includes('source signal label GROUND'),'GND plane evidence warning missing');
 assert(state.selected.includes('click_TOP_5355'),'GND selection does not include U2 pin 82');
 assert(state.selected.length>7000,'GND plane selection is too small: '+state.selected.length);
 const gndElements=state.selected.length;
 await page.locator('#clearTrace').click();
 // R238 pin 1 is on Locator2's separate GND net 234 (LINE65) and stays out of the GND plane (decision 3 on #56).
 await clickPad(page,'click_BOT_11140');
 state=await selectedState(page);
 assert(!state.info.includes('PLANE:GND')&&!state.selected.includes('click_BOT_10668'),'R238 pin 1 was joined to the GND plane');
 assert(b.line65.every(id=>state.selected.includes(id)),'R238 pin 1 did not highlight LINE65');
 await page.locator('#clearTrace').click();
 // FB301B pin 2 (LINE445) is on Locator2's AUDIO net; its two stray vias do not keep it out (manual check 10).
 await showSide(page,'TOP');
 await clickPad(page,'click_TOP_5827');
 state=await selectedState(page);
 assert(state.info.includes('PLANE:AUDIO')&&state.selected.includes('click_BOT_10655'),'FB301B pin 2 is not joined to AUDIO with C305 pin 1');
 assert(state.info.includes('LINE445 is included although Locator2 puts 4 of its pads (vias)'),'FB301B pin 2 stray-via note missing');
 await page.locator('#clearTrace').click();
 await showSide(page,'TOP');
 // A click on one GND fragment's copper selects the whole GND group, including C6A pin 2.
 const t0=Date.now();
 const clicked=await sendClick(page,...b.gndFragments.map(x=>x.copper));
 await page.waitForFunction(()=>testArt.has('click_BOT_10668','net-selected'),null,{timeout:15000});
 const gndCopperMs=Date.now()-t0;
 state=await selectedState(page);
 assert(state.info.includes('GROUND'),'GND fragment copper click is not shown as ground');
 // After a copper click Loupe pulses the clicked track; over a net this large, headless Chromium's software
 // rendering then takes seconds per frame (A1200 GROUND behaves the same), so Playwright's actionability wait
 // can time out. Clear with a dispatched click, as the selection above was made, and confirm it cleared.
 await page.locator('#clearTrace').evaluate(el=>el.click());
 await page.waitForFunction(()=>!testArt.all('.net-selected').length,null,{timeout:30000});
 return {u2Pin15:'PLANE:VCC',c18aPin2:'LINE94',c6aPin1:'VCC',c6aPin2:'GND',r238Pin1:'LINE65, outside GND',fb301bPin2:'PLANE:AUDIO',gndFragment:b.gndFragments.find(x=>x.copper===clicked).line,gndSelectedElements:gndElements,gndPadSelectMs:gndPadMs,gndCopperSelectMs:gndCopperMs};
}
// An isolated LINE0 endpoint shows exactly one record: one pad, or (for the vias that remain isolated) one via.
const isolatedText=(text,name)=>name==='Via'?text.includes('0 source endpoint record(s)')&&text.includes('1 vias'):text.includes('1 source endpoint record(s)')&&text.includes('0 vias');
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  await waitBoard(page,'a500-rev8a');
  await page.locator('#boardSelect').selectOption('cd32-rev4-1');
  await waitBoard(page,'cd32-rev4-1');
  const data=await page.evaluate(()=>{
   const b=window.PCB_BOARD;
   const normal=b.pads.find(p=>p.layer==='BOT'&&p.name!=='Via'&&!p.traceId.startsWith('NULL_PAD:')&&
    ((b.traces[p.traceId]?.topCopper?.length||0)+(b.traces[p.traceId]?.bottomCopper?.length||0)>0));
   const nullPads=b.pads.filter(p=>p.layer==='BOT'&&p.traceId.startsWith('NULL_PAD:'));
   const other=normal&&b.pads.find(p=>p.layer==='BOT'&&p.name!=='Via'&&p.traceId!==normal.traceId&&!p.traceId.startsWith('NULL_PAD:')&&
    ((b.traces[p.traceId]?.topCopper?.length||0)+(b.traces[p.traceId]?.bottomCopper?.length||0)>0));
   return {normal:normal&&{id:normal.id,name:normal.name,traceId:normal.traceId},nullPads:nullPads.slice(0,2).map(p=>({id:p.id,name:p.name,traceId:p.traceId})),other:other&&{id:other.id,traceId:other.traceId},selector:Array.from(document.querySelectorAll('#boardSelect option')).map(o=>({value:o.value,label:o.textContent}))};
  });
  assert(data.normal&&data.other,'Could not find representative bottom-side connected pads');
  assert(data.nullPads.length===2,'Could not find two bottom-side LINE0 endpoint records');
  const connectorTop=await testExpansionConnectorHover(page,'TOP','topCopper',80); // 79 from source LINEs + 1 attached from Locator2
  const connectorBottom=await testExpansionConnectorHover(page,'BOT','bottomCopper',82); // 80 from source LINEs + 2 attached from Locator2
  const planeNets=await testPlaneNets(page);
  const clipped=await page.evaluate(()=>{
   const svg=document.getElementById('pcbSvg'),r=svg.getBoundingClientRect();return testArt.inPage(()=>{
   const qa=window.PCB_BOARD.qa,out=qa.outOfBoundsArtwork;
    const bounds=id=>{const b=document.getElementById(id).getBBox();return {x:b.x,y:b.y,width:b.width,height:b.height};};
    return {viewBox:svg.getAttribute('viewBox'),targets:qa.unmatchedSvgClickTargets.filter(x=>Number(x.cx)<0||Number(x.cx)>2350.5||Number(x.cy)<0||Number(x.cy)>1327.5).map(x=>{const e=document.getElementById(x.id),b=e.getBoundingClientRect();return {id:x.id,intersects:b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom};}),outOfBounds:{counts:{top:out.paths.bySide.TOP.count,bottom:out.paths.bySide.BOT.count,circles:out.circles.count},top:out.paths.bySide.TOP.ids.map(bounds),bottom:out.paths.bySide.BOT.ids.slice(0,3).concat(out.paths.bySide.BOT.ids.slice(-3)).map(bounds),circles:out.circles.ids.slice(0,6).map(bounds)}};});
  });
  assert(clipped.viewBox==='40 67.5 2170 1177.8','CD32 fit viewBox (outline plus 10, issue #313) is incorrect: '+clipped.viewBox);
  const clipState=await page.evaluate(()=>{
   const svg=document.getElementById('pcbSvg'),drawbox=testArt.el('svg_drawbox');
   const groups=Array.from(drawbox.children).filter(e=>e.localName==='g'&&e.id!=='pcb_board');
   const clip=svg.querySelector('#pcb-viewport-clip-cd32-rev4-1');
   return {clipPath:!!clip,shape:clip?.querySelector('path')?.getAttribute('d'),groups:groups.map(g=>({id:g.id,clip:g.getAttribute('clip-path')}))};
  });
  assert(clipState.clipPath&&clipState.shape?.startsWith('M50 77.5 H1190'),'CD32 physical-edge clip path was not installed');
  assert(clipState.groups.length>0&&clipState.groups.every(g=>g.clip==='url(#pcb-viewport-clip-cd32-rev4-1)'),'CD32 artwork layers are not all clipped: '+JSON.stringify(clipState.groups));
  assert(clipped.targets.length===5&&clipped.targets.every(x=>!x.intersects),'Out-of-frame SVG click targets are not clipped by the source viewBox');
   assert(clipped.outOfBounds.top.length===2&&clipped.outOfBounds.top.every(b=>b.x<0&&b.x+b.width>50),'Top-side silk artwork crossing the left board edge was not identified for clipping');
   assert(clipped.outOfBounds.counts.bottom===409&&clipped.outOfBounds.bottom.length===6&&clipped.outOfBounds.bottom.every(b=>b.y>=1327.5),'Bottom-side out-of-frame silk paths are not outside the viewBox');
   assert(clipped.outOfBounds.counts.circles===27&&clipped.outOfBounds.circles.length===6&&clipped.outOfBounds.circles.every(b=>b.x+b.width<=0||b.y+b.height<=0||b.x>=2350.5||b.y>=1327.5),'Out-of-frame SVG circles are not fully outside the source viewBox');
  assert(data.selector.some(x=>x.value==='cd32-rev4-1'&&x.label==='Amiga CD32 — Rev 4.1'),'CD32 Rev 4.1 missing from board selector');
  await showSide(page,'BOT');
  assert(await page.evaluate(()=>testArt.el('layer_bot').getAttribute('visibility'))==='visible','Bottom-side group not shown');
  assert(await page.evaluate(()=>testArt.el('layer_top').getAttribute('visibility'))==='hidden','Top-side group remained visible on bottom view');
  await clickShape(page,data.normal.id);
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB net:'),null,{timeout:5000});
  await clickShape(page,data.nullPads[0].id);
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('Source label (not a PCB net)'),null,{timeout:5000});
  const nullText1=await page.locator('#selectedInfo').innerText();
  assert(isolatedText(nullText1,data.nullPads[0].name),'LINE0 endpoint count was not isolated: '+nullText1.slice(0,300));
  await clickShape(page,data.nullPads[1].id);
  const nullText2=await page.locator('#selectedInfo').innerText();
  assert(isolatedText(nullText2,data.nullPads[1].name)&&nullText2.includes(data.nullPads[1].name),'Second LINE0 pad was merged with or toggled off by the first');
  await clickShape(page,data.normal.id);
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB net:'),null,{timeout:5000});
  await showSide(page,'BOT');
  await viewDrawn(page);
  await hoverShape(page,data.other.id);
  await page.waitForFunction(()=>testArt.all('.net-hover,.pad-hover').length,null,{timeout:HOVER_TIMEOUT});
  await page.locator('#search').fill('VCC');
  await page.waitForFunction(()=>document.getElementById('searchResults')?.classList.contains('is-open'),null,{timeout:5000});
  await page.locator('#boardSelect').selectOption('a600-rev2a');
  await waitBoard(page,'a600-rev2a');
  const afterSwitch=await page.evaluate(()=>({
   search:document.getElementById('search').value,
   searchOpen:document.getElementById('searchResults').classList.contains('is-open'),
   hoverCount:testArt.all('.net-hover,.pad-hover').length,
   selected:document.getElementById('selectedInfo').textContent
  }));
  assert(afterSwitch.search===''&&!afterSwitch.searchOpen,'Search state survived board switch');
  assert(afterSwitch.hoverCount===0,'Transient hover state survived board switch');
  assert(!afterSwitch.selected.includes('PCB net:')&&!afterSwitch.selected.includes('Source label (not a PCB net)'),'CD32 selection leaked into A600');
  await page.locator('#boardSelect').selectOption('cd32-rev4-1');
  await waitBoard(page,'cd32-rev4-1');
  const restored=await page.evaluate(id=>({
   bottomVisible:testArt.el('layer_bot').getAttribute('visibility')==='visible',
   topHidden:testArt.el('layer_top').getAttribute('visibility')==='hidden',
   selected:document.getElementById('selectedInfo').textContent,
   search:document.getElementById('search').value,
   hoverCount:testArt.all('.net-hover,.pad-hover').length,
   padId:id
  }),data.normal.id);
  assert(restored.bottomVisible&&restored.topHidden,'CD32 per-board bottom view was not restored');
  assert(restored.selected.includes(data.normal.name),'CD32 saved pad selection was not restored');
  assert(restored.search===''&&restored.hoverCount===0,'Transient state was restored across board switch');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',normalPad:data.normal.id,nullEndpoints:data.nullPads.map(p=>p.id),expansionConnector:{top:connectorTop,bottom:connectorBottom},planeNets,restoredBoardSide:'BOT',selectionRestored:true,transientStateCleared:true};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const results=[];
  const arg=process.argv.find(x=>x.startsWith('--browsers='));
  const wanted=(arg?arg.slice('--browsers='.length):'chromium,firefox').split(',').map(x=>x.trim()).filter(Boolean);
  const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
  if(!wanted.length)throw new Error('No browsers requested');
  for(const key of wanted){
   if(!engines[key])throw new Error('Unknown browser '+key);
   results.push(await runBrowser(engines[key][0],engines[key][1],base));
  }
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('CD32 browser test FAILED:',error.stack||error);process.exitCode=1;});
