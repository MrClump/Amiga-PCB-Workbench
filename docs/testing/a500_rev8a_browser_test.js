'use strict';
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {boardContext,hoverShape,clickShape,waitForApp,showSide,viewDrawn}=require('./ui_helpers.js');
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
 await page.waitForFunction(expected=>window.PCB_BOARD?.manifest?.id===expected,id,{timeout:30000});
 await page.waitForSelector('#pcbSvg',{timeout:30000});
 await waitForApp(page);
}
// Edge connector P1 (issue #321): P1A is on the top and P1B on the bottom, at the same places. They are ordinary pads, so
// every one is checked in the page, and a sample with the real pointer (see the edge-connector check in ADDING_A_BOARD.md).
async function checkEdgeConnector(page,side,name,count){
 await showSide(page,side);await page.locator('#fit').click();await viewDrawn(page);await page.mouse.move(2,2);
 const found=await page.evaluate(({side,name})=>{
  const b=window.PCB_BOARD,all=b.pads.filter(p=>/^P1[AB]$/.test(p.name)),pads=all.filter(p=>p.name===name),failures=[],info=document.getElementById('selectedInfo');
  if(pads.some(p=>p.layer!==side))failures.push('a pad is on the wrong side');
  const at=new Map(pads.map(p=>[p.id,testArt.centre(p.id)]));
  // The other side's pads are at the same places, and must not be reached.
  for(const p of all){const c=testArt.centre(p.id),hit=testArt.hit(c.x,c.y)?.id;if((hit===p.id)!==(p.name===name))failures.push(p.id+' finds '+hit);}
  for(const p of pads){
   const {x,y}=at.get(p.id),el=testArt.el(p.id);
   testArt.receiver(el).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'mouse'}));
   const lit=testArt.all('.pad-hover').map(e=>e.id);
   if(lit.join()!==p.id)failures.push(p.id+' hover lights '+lit);
   if(!info.textContent.includes(name))failures.push(p.id+' hover does not show '+name);
  }
  document.getElementById('pcbSvg').dispatchEvent(new PointerEvent('pointerleave',{bubbles:false,pointerType:'mouse'}));
  const part=PCBComponentParts.create(b).all().find(p=>p.id===name);
  return {failures,ids:pads.map(p=>p.id),left:testArt.all('.pad-hover,.net-hover').length,outlined:Boolean(part?.box)&&part.pads.length===pads.length};
 },{side,name});
 assert(found.ids.length===count,name+': expected '+count+' pads, found '+found.ids.length);
 assert(!found.failures.length,name+': '+found.failures.slice(0,8).join('; '));
 assert(found.left===0,name+': the hover did not clear');assert(found.outlined,name+' has no outline');
 // Pin 22's net names its shape differently from the others; the source has no records for the others here.
 const sample=[...new Set([found.ids[0],found.ids[count>>1],found.ids[count-1],...found.ids.filter(id=>/^click_(BOT_CONNB(04|12|20|22|86)|TOP_CONNT(09|11|13))$/.test(id))])];
 for(const id of sample){
  // The pin label that a click leaves for a moment can cover the next pad.
  if(await page.locator('#clearTrace').isEnabled())await page.locator('#clearTrace').click();
  await page.locator('#tracePin').waitFor({state:'hidden'});
  await hoverShape(page,id);await page.waitForFunction(id=>testArt.has(id,'pad-hover'),id,{timeout:5000});
  await clickShape(page,id);
  await page.waitForFunction(({id,name})=>selectedDot===id&&testArt.has(id,'net-selected')&&document.getElementById('selectedInfo').textContent.includes(name),{id,name},{timeout:5000});
 }
 await page.mouse.move(2,2);await page.locator('#clearTrace').click();
 return {name,pads:count,clicked:sample.length};
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  // The app opens on the A500 (issue #289), so move to another board first.
  await waitBoard(page,'a500-rev8a');
  await page.locator('#boardSelect').selectOption('a600-rev2a');
  await waitBoard(page,'a600-rev2a');
  await page.locator('#boardSelect').selectOption('a500-rev8a');
  await waitBoard(page,'a500-rev8a');
  // P9 pin 1's top shape is a copy of its bottom one.
  await showSide(page,'TOP');await clickShape(page,'click_TOP_3300');
  await page.waitForFunction(()=>selectedDot==='click_TOP_3300'&&document.getElementById('selectedInfo').textContent.includes('VCC'),null,{timeout:5000});await page.locator('#clearTrace').click();
  // Vias the source has no record for: one on both sides, and one under a jumper pad (issue #321).
  for(const [side,id,text] of [['TOP','click_TOP_1063','N$7022'],['BOT','click_BOT_7557','N$7022'],['BOT','click_BOT_8214','AUDIN']]){
   await showSide(page,side);await clickShape(page,id);
   await page.waitForFunction(({id,text})=>selectedDot===id&&document.getElementById('selectedInfo').textContent.includes(text),{id,text},{timeout:5000});await page.locator('#clearTrace').click();
  }
  const connectors=[await checkEdgeConnector(page,'BOT','P1B',43),await checkEdgeConnector(page,'TOP','P1A',43)];
  // Three P1A fingers are on the net of their copper, not the source's (issue #364): each lights with its CPU pin, and not with the source's net.
  for(const [pin,net,wrong] of [[65,'D_14','LINE243'],[67,'D_13','LINE340'],[69,'D_12','LINE397']]){
   const id='click_TOP_CONNT'+pin;await clickShape(page,id);
   await page.waitForFunction(({id,net})=>selectedDot===id&&testArt.has(id,'net-selected')&&document.getElementById('selectedInfo').textContent.includes('PCB net: '+net),{id,net},{timeout:5000});
   const cpu=await page.evaluate(id=>{const b=PCB_BOARD,line=b.pads.find(p=>p.id===id).traceId,u1=b.pads.find(p=>p.name==='U1'&&p.layer==='TOP'&&p.traceId===line);return Boolean(u1)&&testArt.has(u1.id,'net-selected');},id);
   assert(cpu,'P1A pin '+pin+' does not light its CPU pin');await page.locator('#clearTrace').click();
   const other=await page.evaluate(line=>PCB_BOARD.pads.find(p=>p.name==='U2'&&p.layer==='TOP'&&p.traceId===line).id,wrong);await clickShape(page,other);
   await page.waitForFunction(id=>selectedDot===id&&testArt.has(id,'net-selected'),other,{timeout:5000});
   assert(!await page.evaluate(id=>testArt.has(id,'net-selected'),id),'P1A pin '+pin+' still lights with DR'+net);await page.locator('#clearTrace').click();
  }
  const source=await page.evaluate(()=>{
   const b=window.PCB_BOARD;
   const pad=b.pads.find(p=>p.layer==='TOP'&&p.name!=='Via'&&p.traceId!=='LINE1'&&
    testArt.el(p.id)&&((b.traces[p.traceId]?.topCopper?.length||0)+(b.traces[p.traceId]?.bottomCopper?.length||0)>0));
   const hoverPad=b.pads.find(p=>p.layer==='BOT'&&p.name!=='Via'&&p.traceId!=='LINE1'&&testArt.el(p.id));
   return {id:pad?.id,name:pad?.name,traceId:pad?.traceId,hoverId:hoverPad?.id,selector:Array.from(document.querySelectorAll('#boardSelect option')).map(o=>({value:o.value,label:o.textContent}))};
  });
  assert(source.id,'Could not find a selectable A500 top-side pad with source copper geometry');
  assert(source.selector.some(o=>o.value==='a500-rev8a'&&o.label==='Amiga 500 — Rev 8A'),'A500 Rev 8A selector label is incorrect');
  await clickShape(page,source.id);
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB net:'),null,{timeout:10000});
  await showSide(page,'BOT');
  await page.waitForFunction(()=>testArt.el('layer_bot')?.getAttribute('visibility')==='visible',null,{timeout:5000});
  assert(source.hoverId,'Could not find a bottom-side A500 pad target for hover-state testing');
  await hoverShape(page,source.hoverId);
  await page.waitForFunction(id=>testArt.has(id,'pad-hover'),source.hoverId,{timeout:5000});
  await page.locator('#search').fill('C1');
  await page.waitForFunction(()=>document.getElementById('searchResults')?.classList.contains('is-open'),null,{timeout:5000});
  await page.locator('#boardSelect').selectOption('a600-rev2a');
  await waitBoard(page,'a600-rev2a');
  const cleared=await page.evaluate(()=>({
   search:document.getElementById('search').value,
   searchOpen:document.getElementById('searchResults').classList.contains('is-open'),
   hoverCount:testArt.all('.net-hover,.pad-hover').length,
   selected:document.getElementById('selectedInfo').textContent
  }));
  assert(cleared.search===''&&!cleared.searchOpen,'Search state survived switching away from A500');
  assert(cleared.hoverCount===0,'Hover state survived switching away from A500');
  assert(!cleared.selected.includes('PCB net:'),'A500 selection leaked into A600');
  await page.locator('#boardSelect').selectOption('a500-rev8a');
  await waitBoard(page,'a500-rev8a');
  const restored=await page.evaluate(()=>({
   bottomVisible:testArt.el('layer_bot').getAttribute('visibility')==='visible',
   topHidden:testArt.el('layer_top').getAttribute('visibility')==='hidden',
   selected:document.getElementById('selectedInfo').textContent,
   search:document.getElementById('search').value,
   hoverCount:testArt.all('.net-hover,.pad-hover').length
  }));
  assert(restored.bottomVisible&&restored.topHidden,'A500 bottom-side view was not restored after switching back');
  assert(restored.selected.includes(source.name),'A500 saved pad selection was not restored');
  assert(restored.search===''&&restored.hoverCount===0,'Transient search/hover state was restored on A500');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',board:'a500-rev8a',connectors,selectedPad:source.id,sideRestored:'BOT',selectionRestored:true,transientStateCleared:true};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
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
})().catch(error=>{console.error('A500 Rev 8A browser test FAILED:',error.stack||error);process.exitCode=1;});
