'use strict';
// Real-browser (Playwright: Chromium and Firefox) regression for Amiga 4000D Rev 2 (issue #31):
// - every pad of the nine largest connectors is topmost, hovers and clears on both sides; the real pointer hovers a sample;
// - ground, +5V, +AVID, AUDIO, U700 pin 11 and an unconnected CPU slot pin each select exactly their net, with its note;
// - a click on the ground copper that no source line lists selects ground;
// - the audio sockets' outlines, which overhang the board edge in the source, do not show outside it;
// - state is kept across a board switch, and the panel's link opens the net's row in the report.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {boardContext,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.'),ID='a4000d-rev2';
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.png':'image/png'};
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end('Bad request');return;}
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/,''),filename=path.resolve(root,relative);
  if(!filename.startsWith(root+path.sep)&&filename!==path.join(root,'index.html')){res.writeHead(403).end('Forbidden');return;}
  fs.readFile(filename,(err,bytes)=>{if(err){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream'});res.end(bytes);});
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
const info=page=>page.locator('#selectedInfo').innerText();
const CONNECTORS={CN651:200,CN600:100,CN452:100,CN900:40,CN351:34,CN300:27,CN350:27,CN352:25,CN450:25};
// The pins are ordinary pad records, so as for the A2000 (issue #75) each is checked inside the page and the real
// pointer hovers a sample: the first and last pin of each connector.
async function checkConnectors(page,side){
 await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(2,2);
 const result=await page.evaluate(({side,names})=>{
  const hovered=testArt.el('svg_drawbox').getElementsByClassName('pad-hover'),panel=document.getElementById('selectedInfo'),failures=[],counts={},at={};
  for(const p of PCB_BOARD.pads.filter(p=>names.includes(p.name)&&p.layer===side)){
   const el=testArt.el(p.id),{x,y}=testArt.centre(p.id);counts[p.name]=(counts[p.name]||0)+1;(at[p.name]||=[]).push({id:p.id,x,y});
   if(testArt.hit(x,y)!==el)failures.push(p.id+' is not topmost');
   testArt.receiver(el).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'mouse'}));
   if(hovered.length!==1||hovered[0]!==el||!panel.textContent.includes(p.name))failures.push(p.id+' did not hover');
  }
  document.getElementById('pcbSvg').dispatchEvent(new PointerEvent('pointerleave',{bubbles:false,pointerType:'mouse'}));
  return {failures,counts,sample:Object.values(at).flatMap(x=>[x[0],x.at(-1)])};
 },{side,names:Object.keys(CONNECTORS)});
 assert.deepEqual(result.failures.slice(0,8),[],side+' connector pads');
 assert.deepEqual(result.counts,CONNECTORS,side+' connector pad counts');
 for(const {id,x,y} of result.sample){
  await page.mouse.move(x,y);
  assert.deepEqual(await page.evaluate(()=>testArt.all('.pad-hover').map(e=>e.id)),[id],'real pointer on '+id);
 }
 await page.mouse.move(2,2);
 await page.waitForFunction(()=>testArt.all('.pad-hover,.net-hover').length===0,null,{timeout:5000});
 return Object.values(result.counts).reduce((a,b)=>a+b,0);
}
const pad=(page,part,pin,layer)=>page.evaluate(([part,pin,layer])=>PCB_BOARD.pads.find(p=>p.name===part&&p.layer===layer&&p.pinInfo.startsWith(pin+' ')).id,[part,pin,layer]);
// Checks that exactly the pads of a net are highlighted, and what the panel says.
async function expectNet(page,what,net,count,texts,absent=[]){
 const got=await page.evaluate(net=>{
  const b=PCB_BOARD,lines=b.relatedTraceIds(net),lit=new Set(testArt.all('.net-selected').map(e=>e.id));
  const wanted=b.pads.filter(p=>lines.includes(p.traceId)).map(p=>p.id);
  return {wanted:wanted.length,missing:wanted.filter(i=>!lit.has(i)).length,extra:b.pads.filter(p=>lit.has(p.id)&&!lines.includes(p.traceId)).map(p=>p.id)};
 },net);
 assert.deepEqual(got,{wanted:count,missing:0,extra:[]},what+' on '+net);
 const text=(await info(page)).replace(/\s+/g,' ');
 for(const t of texts)assert(text.includes(t),what+' panel lacks "'+t+'": '+text.slice(0,500));
 for(const t of absent)assert(!text.includes(t),what+' panel has "'+t+'"');
}
async function select(page,id,...rest){
 await page.evaluate(id=>{clearTrace();selectDot(id,true);},id);
 await page.waitForFunction(id=>testArt.has(id,'net-selected'),id,{timeout:30000});
 await expectNet(page,id,...rest);
}
// White pixels in the strip between the edge of the view and the board edge, beside CN402 and CN403.
// The points are in the source's own coordinates, where the strip is at the top.
async function letteringAboveSockets(page){
 const box=await page.evaluate(()=>testArt.inPage(()=>{const m=testArt.shapeMatrix(),a=new DOMPoint(215,82).matrixTransform(m),b=new DOMPoint(420,126).matrixTransform(m);return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)};}));
 // The app's content security policy does not allow this image, so an empty page reads it.
 const png=(await page.screenshot({clip:box})).toString('base64'),judge=await page.context().newPage();
 const found=await judge.evaluate(async png=>{const i=new Image();i.src='data:image/png;base64,'+png;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);
  const d=x.getImageData(0,0,i.width,i.height).data;let white=0;for(let k=0;k<d.length;k+=4)if(d[k]>170&&d[k+1]>170&&d[k+2]>170)white++;return {white,all:d.length/4};},png);
 await judge.close();return found;
}
// The board is shown a quarter turn clockwise from its source, and flips from left to right: the CPU slot is
// along the bottom of the screen on both sides.
async function checkBottomEdge(page,side,part){
 await showSide(page,side);await page.locator('#fit').click();await page.waitForTimeout(400);
 const at=await page.evaluate(([side,part])=>{
  const r=document.getElementById('pcbSvg').getBoundingClientRect(),ys=PCB_BOARD.pads.filter(p=>p.layer===side).map(p=>({part:p.name,y:testArt.centre(p.id).y}));
  const all=ys.map(p=>p.y),low=Math.min(...all),high=Math.max(...all),own=ys.filter(p=>p.part===part).map(p=>(p.y-low)/(high-low));
  return {pads:own.length,least:Math.min(...own),onScreen:low>=r.top&&high<=r.bottom};
 },[side,part]);
 assert(at.pads>0&&at.least>.9&&at.onScreen,part+' is not along the bottom of '+side+': '+JSON.stringify(at));
 return at;
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(page);await switchBoard(page,ID);
  assert.equal(await page.locator('#boardSelect option:checked').innerText(),'Amiga 4000D — Rev 2');
  const bottomEdge={TOP:await checkBottomEdge(page,'TOP','CN651'),BOT:await checkBottomEdge(page,'BOT','CN651')};
  const connectors={TOP:await checkConnectors(page,'TOP'),BOT:await checkConnectors(page,'BOT')};
  await showSide(page,'TOP');await page.locator('#fit').click();await page.waitForTimeout(400);
  const strip=await letteringAboveSockets(page);assert(strip.all>400&&strip.white===0,'lettering outside the board edge: '+JSON.stringify(strip));

  const inner='Part of this connection is on an inner layer, which is not shown.';
  await select(page,await pad(page,'U460',26,'TOP'),'LINE1',1222,['PCB net: GROUND · LINE1','19 short source lines join GROUND','191 pads that the source records on GROUND are shown as not connected'],[inner]);
  await select(page,'click_BOT_21677','PLANE:+5V',939,['PCB net: +5V · PLANE:+5V','LINE117 is recorded as _CWE']);
  await select(page,await pad(page,'U460',34,'TOP'),'PLANE:+AVID',31,['PCB net: +AVID']);
  await select(page,await pad(page,'CN452',74,'TOP'),'PLANE:AUDIO',54,['PCB net: AUDIO','AUDIO is the audio ground']);
  await select(page,await pad(page,'U700',11,'TOP'),'LINE881',24,['PCB net: _DSACK0','On Rev B boards, U700 pin 11 is wired to _CCS instead'],['PCB net: _CCS']);
  const slot=await pad(page,'CN651',100,'TOP');
  await select(page,slot,'NULL_PAD:'+slot,2,['N/C','Nothing joins this pad in the artwork','Not connected (N/C)','with the signal name _ECS'],['GROUND · LINE1']);
  const hidden=await page.evaluate(()=>Object.keys(PCB_BOARD.qa.innerLayerArtwork.lines)[0]);
  await page.evaluate(line=>{const p=PCB_BOARD.pads.find(p=>p.traceId===line);clearTrace();selectDot(p.id,true);},hidden);
  assert((await info(page)).includes(inner),hidden+' has no hidden-artwork note');

  // A click on ground copper that only this package places on a net.
  await page.locator('#clearTrace').click();await showSide(page,'TOP');await page.locator('#fit').click();await page.waitForTimeout(400);
  const spot=await page.evaluate(()=>{for(const id of PCB_BOARD.traces['POUR:GROUND'].topCopper){const el=testArt.el(id);if(el.localName!=='path')continue;const at=testArt.reach(id);if(at)return at;}return null;});
  assert(spot,'no ground copper can be clicked');await page.mouse.click(spot.x,spot.y);
  await page.waitForFunction(()=>testArt.all('.net-selected').length>1000,null,{timeout:30000});
  await expectNet(page,'ground copper','LINE1',1222,['PCB net: GROUND · LINE1']);

  // The view and selection come back after another board; hover and search do not.
  await select(page,await pad(page,'U700',11,'TOP'),'LINE881',24,['_DSACK0']);await showSide(page,'BOT');await page.waitForTimeout(800);
  const kept=await info(page);
  await switchBoard(page,'a1200-rev2b');
  assert(!(await info(page)).includes('LINE881 '),'A4000D state leaked into the A1200 Rev 2B');
  await switchBoard(page,ID);
  assert.deepEqual([await page.locator('#sideToggle').getAttribute('data-side'),await info(page),await page.locator('#search').inputValue()],['BOT',kept,''],'state not restored');

  await page.locator('#selectedInfo .report-link').click();
  await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length===8,null,{timeout:10000});
  assert.equal(await page.locator('#report [id="line-LINE881"]').count(),1,'the report has no row for U700 pin 11');
  assert.equal(await page.evaluate(()=>{const ids=[...document.querySelectorAll('#report [id]')].map(e=>e.id);return ids.length-new Set(ids).size;}),0,'duplicate row IDs in the report');
  assert.deepEqual(errors,[],name+' page errors');
  await context.close();
  return {browser:name,status:'PASS',connectors};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
  const arg=process.argv.find(x=>x.startsWith('--browsers='));
  const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
  for(const key of (arg?arg.slice('--browsers='.length):'chromium,firefox').split(',').filter(Boolean)){
   assert(engines[key],'Unknown browser '+key);results.push(await runBrowser(engines[key][0],engines[key][1],base));
  }
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('A4000D Rev 2 browser test FAILED:',error.stack||error);process.exitCode=1;});
