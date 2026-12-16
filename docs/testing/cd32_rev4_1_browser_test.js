'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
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
 await page.waitForFunction(()=>document.getElementById('status')?.textContent.includes('components'),null,{timeout:30000});
}
async function testExpansionConnectorHover(page,side,field,expectedCount){
 await page.locator(side==='TOP'?'#front':'#back').click();
 const targets=await page.evaluate(field=>{
  const b=window.PCB_BOARD,g=b.manifest.hoverablePadGeometry,found=[];
  for(const [net,row] of Object.entries(b.traces)){
   for(const id of row[field]||[]){
    const el=document.getElementById(id);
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
  const point=await page.locator('[id="'+target.id+'"]').evaluate(el=>{
   const p=el.getPointAtLength(el.getTotalLength()/2),m=el.getScreenCTM(),screen=p.matrixTransform(m);
   const hit=document.elementFromPoint(screen.x,screen.y);
   return {x:screen.x,y:screen.y,hit:hit?{id:hit.id,tag:hit.tagName}:null};
  });
  assert(point.hit?.id===target.id,side+' finger at source x='+target.x+' is obscured: '+JSON.stringify(point));
  await page.mouse.move(point.x,point.y);
  await page.waitForFunction(id=>document.getElementById(id)?.classList.contains('net-hover'),target.id,{timeout:5000})
   .catch(()=>{throw new Error(side+' expansion connector hover failed at source x='+target.x+' ('+target.id+', '+target.net+')');});
  assert(await page.locator('[id="'+target.id+'"]').evaluate(el=>el.classList.contains('net-hover')),
   side+' finger at source x='+target.x+' did not receive net hover');
  await page.mouse.move(5,5);
  await page.waitForFunction(id=>!document.getElementById(id)?.classList.contains('net-hover'),target.id,{timeout:5000});
 }
 return {side,fingersTested:targets.length,firstX:targets[0].x,lastX:targets.at(-1).x,allHighlighted:true,allCleared:true};
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  await waitBoard(page,'a600-rev2a');
  await page.locator('#boardSelect').selectOption('cd32-rev4-1');
  await waitBoard(page,'cd32-rev4-1');
  const data=await page.evaluate(()=>{
   const b=window.PCB_BOARD;
   const normal=b.pads.find(p=>p.layer==='BOT'&&p.name!=='Via'&&!p.traceId.startsWith('NULL_PAD:')&&
    ((b.traces[p.traceId]?.topCopper?.length||0)+(b.traces[p.traceId]?.bottomCopper?.length||0)>0));
   const nullPads=b.pads.filter(p=>p.layer==='BOT'&&p.name!=='Via'&&p.traceId.startsWith('NULL_PAD:'));
   const other=normal&&b.pads.find(p=>p.layer==='BOT'&&p.name!=='Via'&&p.traceId!==normal.traceId&&!p.traceId.startsWith('NULL_PAD:')&&
    ((b.traces[p.traceId]?.topCopper?.length||0)+(b.traces[p.traceId]?.bottomCopper?.length||0)>0));
   return {normal:normal&&{id:normal.id,name:normal.name,traceId:normal.traceId},nullPads:nullPads.slice(0,2).map(p=>({id:p.id,name:p.name,traceId:p.traceId})),other:other&&{id:other.id,traceId:other.traceId},selector:Array.from(document.querySelectorAll('#boardSelect option')).map(o=>({value:o.value,label:o.textContent}))};
  });
  assert(data.normal&&data.other,'Could not find representative bottom-side connected pads');
  assert(data.nullPads.length===2,'Could not find two bottom-side LINE0 endpoint records');
  const connectorTop=await testExpansionConnectorHover(page,'TOP','topCopper',79);
  const connectorBottom=await testExpansionConnectorHover(page,'BOT','bottomCopper',80);
  const clipped=await page.evaluate(()=>{
   const svg=document.getElementById('pcbSvg'),r=svg.getBoundingClientRect();
   const qa=window.PCB_BOARD.qa,out=qa.outOfBoundsArtwork;
    const bounds=id=>{const b=document.getElementById(id).getBBox();return {x:b.x,y:b.y,width:b.width,height:b.height};};
    return {viewBox:svg.getAttribute('viewBox'),targets:qa.unmatchedSvgClickTargets.filter(x=>Number(x.cx)<0||Number(x.cx)>2350.5||Number(x.cy)<0||Number(x.cy)>1327.5).map(x=>{const e=document.getElementById(x.id),b=e.getBoundingClientRect();return {id:x.id,intersects:b.right>r.left&&b.left<r.right&&b.bottom>r.top&&b.top<r.bottom};}),outOfBounds:{counts:{top:out.paths.bySide.TOP.count,bottom:out.paths.bySide.BOT.count,circles:out.circles.count},top:out.paths.bySide.TOP.ids.map(bounds),bottom:out.paths.bySide.BOT.ids.slice(0,3).concat(out.paths.bySide.BOT.ids.slice(-3)).map(bounds),circles:out.circles.ids.slice(0,6).map(bounds)}};
  });
  assert(clipped.viewBox==='0 0 2350.5 1327.5','CD32 source frame viewBox is incorrect: '+clipped.viewBox);
  const clipState=await page.evaluate(()=>{
   const svg=document.getElementById('pcbSvg'),drawbox=svg.querySelector('#svg_drawbox');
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
  assert(data.selector.some(x=>x.value==='cd32-rev4-1'&&x.label==='CD32 — Rev 4.1'),'CD32 Rev 4.1 missing from board selector');
  await page.locator('#back').click();
  assert(await page.locator('#layer_bot').getAttribute('visibility')==='visible','Bottom-side group not shown');
  assert(await page.locator('#layer_top').getAttribute('visibility')==='hidden','Top-side group remained visible on bottom view');
  await page.locator('#'+data.normal.id).click();
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB net:'),null,{timeout:5000});
  await page.locator('#'+data.nullPads[0].id).click();
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('Source label (not a PCB net)'),null,{timeout:5000});
  const nullText1=await page.locator('#selectedInfo').innerText();
  assert(nullText1.includes('1 source endpoint record(s)'),'LINE0 endpoint count was not isolated');
  await page.locator('#'+data.nullPads[1].id).click();
  const nullText2=await page.locator('#selectedInfo').innerText();
  assert(nullText2.includes('1 source endpoint record(s)')&&nullText2.includes(data.nullPads[1].name),'Second LINE0 pad was merged with or toggled off by the first');
  await page.locator('#'+data.normal.id).click();
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB net:'),null,{timeout:5000});
  await page.locator('#back').click();
  await page.waitForTimeout(400);
  await page.locator('#'+data.other.id).hover();
  await page.waitForFunction(()=>document.querySelector('.net-hover,.pad-hover'),null,{timeout:5000});
  await page.locator('#search').fill('VCC');
  await page.waitForFunction(()=>document.getElementById('searchResults')?.classList.contains('is-open'),null,{timeout:5000});
  await page.locator('#boardSelect').selectOption('a600-rev2a');
  await waitBoard(page,'a600-rev2a');
  const afterSwitch=await page.evaluate(()=>({
   search:document.getElementById('search').value,
   searchOpen:document.getElementById('searchResults').classList.contains('is-open'),
   hoverCount:document.querySelectorAll('.net-hover,.pad-hover').length,
   selected:document.getElementById('selectedInfo').textContent
  }));
  assert(afterSwitch.search===''&&!afterSwitch.searchOpen,'Search state survived board switch');
  assert(afterSwitch.hoverCount===0,'Transient hover state survived board switch');
  assert(!afterSwitch.selected.includes('PCB net:')&&!afterSwitch.selected.includes('Source label (not a PCB net)'),'CD32 selection leaked into A600');
  await page.locator('#boardSelect').selectOption('cd32-rev4-1');
  await waitBoard(page,'cd32-rev4-1');
  const restored=await page.evaluate(id=>({
   bottomVisible:document.getElementById('layer_bot').getAttribute('visibility')==='visible',
   topHidden:document.getElementById('layer_top').getAttribute('visibility')==='hidden',
   selected:document.getElementById('selectedInfo').textContent,
   search:document.getElementById('search').value,
   hoverCount:document.querySelectorAll('.net-hover,.pad-hover').length,
   padId:id
  }),data.normal.id);
  assert(restored.bottomVisible&&restored.topHidden,'CD32 per-board bottom view was not restored');
  assert(restored.selected.includes(data.normal.name),'CD32 saved pad selection was not restored');
  assert(restored.search===''&&restored.hoverCount===0,'Transient state was restored across board switch');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',normalPad:data.normal.id,nullEndpoints:data.nullPads.map(p=>p.id),expansionConnector:{top:connectorTop,bottom:connectorBottom},restoredBoardSide:'BOT',selectionRestored:true,transientStateCleared:true};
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
