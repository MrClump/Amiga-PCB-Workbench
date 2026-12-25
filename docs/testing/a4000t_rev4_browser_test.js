'use strict';
// Real-browser (Playwright: Chromium and Firefox) regression for Amiga 4000T Rev 4 (issue #27):
// - the side control steps through the four views, and each draws only its own layer and the holes;
// - the middle of every pad and via, on every layer, reaches its own net;
// - every connector pad is topmost, hovers and clears on all four layers; the real pointer hovers a sample;
// - ground, +5V, AUDIO, the swapped capacitor pads and a via that nothing joins each select exactly their net, with its note;
// - a click on an inner track selects its net, and a click on the ground copper that no source line lists selects ground;
// - "Show opposite" steps through opposite, inner and both, ghosts those layers, and is kept across a reload, a board
//   switch and a reset; a slot pin joined only on Inner 1 shows its tracks from the bottom; and nothing the source draws outside the board edge shows;
// - state is kept across a board switch, and the panel's link opens the net's row in the report.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {drawing,boardContext,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.'),ID='a4000t-rev4',SIDES=['TOP','IN1','IN2','BOT'];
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
// Clears a track selected with a click. Drawn as SVG, Chromium takes 12 to 24 seconds here to repaint the pulsing
// selection, and a real click waits for that, so on a slow computer it can pass its 30 seconds. So the click is then
// sent in the page.
const clearSelected=page=>drawing==='svg'?page.evaluate(()=>document.getElementById('clearTrace').click()):page.locator('#clearTrace').click();
const info=page=>page.locator('#selectedInfo').innerText();
// CN160 has records on the top only, and one pin of CN752 has none there.
const CONNECTOR_PADS={TOP:1537,IN1:1538,IN2:1538,BOT:1526};
// The pins are ordinary pad records, so as for the A2000 (issue #75) each is checked inside the page and the real
// pointer hovers a sample: the first and last pin of each connector.
async function checkConnectors(page,side){
 await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(2,2);
 const result=await page.evaluate(side=>{
  const panel=document.getElementById('selectedInfo'),failures=[],at={};let count=0,last=null;
  // Hovering does not move the view, so every centre is worked out first. One at a time is far slower.
  const pads=PCB_BOARD.pads.filter(p=>p.name.startsWith('CN')&&p.layer===side),matrix=testArt.shapeMatrix();
  const centres=pads.map(p=>{const b=testArt.bounds(testArt.el(p.id));return new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(matrix);});
  for(const [i,p] of pads.entries()){
   const el=testArt.el(p.id),{x,y}=centres[i];count++;(at[p.name]||=[]).push({id:p.id,x,y});
   if(testArt.hit(x,y)!==el)failures.push(p.id+' is not topmost');
   testArt.receiver(el).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'mouse'}));
   if(!el.classList.contains('pad-hover')||!panel.textContent.includes(p.name))failures.push(p.id+' did not hover');
   if(last?.classList.contains('pad-hover'))failures.push(last.id+' stayed lit after '+p.id);
   last=el;
  }
  // Searching the whole board is slow, so it is done once: only the last pad may be lit.
  const lit=testArt.all('.pad-hover').map(e=>e.id);if(lit.join()!==last.id)failures.push('still lit at the end: '+lit);
  document.getElementById('pcbSvg').dispatchEvent(new PointerEvent('pointerleave',{bubbles:false,pointerType:'mouse'}));
  return {failures,count,sample:Object.values(at).flatMap(x=>[x[0],x.at(-1)])};
 },side);
 assert.deepEqual(result.failures.slice(0,8),[],side+' connector pads');
 assert.equal(result.count,CONNECTOR_PADS[side],side+' connector pad count');
 for(const {id,x,y} of result.sample){
  await page.mouse.move(x,y);
  assert.deepEqual(await page.evaluate(()=>testArt.all('.pad-hover').map(e=>e.id)),[id],'real pointer on '+id);
 }
 await page.mouse.move(2,2);
 await page.waitForFunction(()=>testArt.all('.pad-hover,.net-hover').length===0,null,{timeout:5000});
 return result.count;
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
// Counts the ghosts of the selected net by layer.
const ghosts=page=>page.evaluate(()=>{const layer={layer_top:'TOP',layer_CLT:'TOP',layer_IN1:'IN1',layer_CLIN1:'IN1',layer_IN2:'IN2',layer_CLIN2:'IN2',layer_bot:'BOT',layer_CLB:'BOT'};return [...new Set(testArt.all('.net-selected.opposite-side-ghost').map(e=>layer[e.parentNode.id]))].sort().join();});
// Each click on "Show opposite" shows the next choice of layers, on every side. The button names them.
const control=page=>page.locator('label.opposite-control');
const NAME='Show opposite and inner traces/pads: ';
async function checkShowOpposite(page){
 const steps=[
  {TOP:['BOT','Bottom'],IN1:['BOT,TOP','Top and Bottom'],IN2:['BOT,TOP','Top and Bottom'],BOT:['TOP','Top']},
  {TOP:['IN1,IN2','Inner 1 and Inner 2'],IN1:['IN2','Inner 2'],IN2:['IN1','Inner 1'],BOT:['IN1,IN2','Inner 1 and Inner 2']},
  {TOP:['BOT,IN1,IN2','Bottom, Inner 1 and Inner 2'],IN1:['BOT,IN2,TOP','Top, Bottom and Inner 2'],IN2:['BOT,IN1,TOP','Top, Bottom and Inner 1'],BOT:['IN1,IN2,TOP','Top, Inner 1 and Inner 2']},
  {TOP:['','off'],IN1:['','off'],IN2:['','off'],BOT:['','off']}];
 assert.equal(await control(page).getAttribute('title'),NAME+'off');
 for(const step of steps){
  await control(page).click();
  for(const side of SIDES){await showSide(page,side);assert.deepEqual([await ghosts(page),await control(page).getAttribute('title')],[step[side][0],NAME+step[side][1]],side);}
 }
 // Pin 59 of the slots: its tracks between them are on Inner 1 only, and must be drawn, not just marked.
 await select(page,await pad(page,'CN761',59,'BOT'),'LINE1525',16,['PCB net:']);await showSide(page,'BOT');
 const drawn=()=>page.evaluate(()=>testArt.inPage(()=>PCB_BOARD.traces.LINE1525.inner1Copper.filter(id=>getComputedStyle(testArt.el(id)).visibility==='visible').length));
 const seen=[];for(let i=0;i<4;i++){seen.push(await drawn());await control(page).click();}
 assert.deepEqual(seen,[0,0,2,2],'inner tracks drawn when off, opposite, inner and both');
}
// The choice is kept across a reload. A two-sided board shows only its own part of it, and leaves the rest alone.
async function checkShowOppositeKept(page){
 const box=()=>page.locator('#showOppositeSide').evaluate(b=>[b.checked,b.indeterminate]);
 await control(page).click();await control(page).click();assert.deepEqual(await box(),[true,true]);
 await page.waitForTimeout(600);await page.reload();await waitForApp(page,ID);
 assert((await control(page).getAttribute('title')).includes('Inner'),'inner is kept across a reload');
 await switchBoard(page,'cd32-rev3');
 assert.deepEqual([await control(page).getAttribute('title'),...await box()],['Show opposite traces/pads',false,false]);
 await control(page).click();assert.deepEqual(await box(),[true,false]);await page.waitForTimeout(600);
 await switchBoard(page,ID);assert.deepEqual(await box(),[true,false],'both, after opposite was turned on elsewhere');
 page.once('dialog',d=>d.accept());await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();
 await page.waitForFunction(()=>!document.getElementById('showOppositeSide').checked);
 assert.equal(await control(page).getAttribute('title'),NAME+'off','reset turns it off');
}
// Colours in the band between the board edge and the edge of the view. The source draws crop marks and frame lines there.
async function coloursOutside(page){
 const box=await page.evaluate(()=>testArt.inPage(()=>{const m=testArt.shapeMatrix(),a=new DOMPoint(300,3).matrixTransform(m),b=new DOMPoint(2400,38).matrixTransform(m);return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)};}));
 // The app's content security policy does not allow this image, so an empty page reads it.
 const png=(await page.screenshot({clip:box})).toString('base64'),judge=await page.context().newPage();
 const found=await judge.evaluate(async png=>{const i=new Image();i.src='data:image/png;base64,'+png;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);
  const d=x.getImageData(0,2,i.width,i.height-4).data,seen=new Set();for(let k=0;k<d.length;k+=4)seen.add(d[k]+','+d[k+1]+','+d[k+2]);return {colours:seen.size,pixels:d.length/4};},png);
 await judge.close();return found;
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(page);await switchBoard(page,ID);
  assert.equal(await page.locator('#boardSelect option:checked').innerText(),'Amiga 4000T — Rev 4');

  // The side control steps through all four views.
  const toggle=page.locator('#sideToggle'),drawnOn={TOP:'layer_CLT,layer_all,layer_top',IN1:'layer_CLIN1,layer_IN1,layer_all',IN2:'layer_CLIN2,layer_IN2,layer_all',BOT:'layer_CLB,layer_all,layer_bot'};
  for(const [i,label] of ['Top','Inner 1','Inner 2','Bottom'].entries()){
   assert.deepEqual([await toggle.getAttribute('data-side'),await toggle.getAttribute('aria-label')],[SIDES[i],label+' view (switch side)']);
   const drawn=await page.evaluate(()=>[...testArt.el('svg_drawbox').children].filter(g=>g.childElementCount&&g.id!=='pcb_board'&&g.getAttribute('visibility')==='visible').map(g=>g.id).sort().join());
   assert.equal(drawn,drawnOn[SIDES[i]],label);
   await page.locator('#fit').click();await page.waitForTimeout(300);
   const band=await coloursOutside(page);assert(band.pixels>5000&&band.colours===1,label+': artwork shows outside the board edge: '+JSON.stringify(band));
   await toggle.click();
  }
  assert.equal(await toggle.getAttribute('data-side'),'TOP');

  // A click on the middle of any pad or via reaches a pad of its own net. The source draws some click targets
  // over others, which the builder puts underneath.
  for(const side of SIDES){
   await showSide(page,side);await page.locator('#fit').click();await page.waitForTimeout(300);
   const wrong=await page.evaluate(side=>{const matrix=testArt.shapeMatrix(),byId=new Map(PCB_BOARD.pads.map(p=>[p.id,p])),net=p=>p&&PCB_BOARD.canonicalTraceId(p.traceId);
    return PCB_BOARD.pads.filter(p=>p.layer===side).filter(p=>{const b=testArt.bounds(testArt.el(p.id)),c=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(matrix);return net(byId.get(testArt.hit(c.x,c.y)?.id))!==net(p);}).map(p=>p.id+' '+p.name);},side);
   assert.deepEqual(wrong,[],side+': pads whose middle does not reach their own net');
  }

  // The layers do not depend on each other, so each is checked on a page of its own, two at a time.
  const connectors={},waiting=[...SIDES],checkLayer=async side=>{
   const own=await boardContext(browser,{viewport:{width:1500,height:1000}}),tab=await own.newPage();
   tab.on('pageerror',e=>errors.push(side+': '+e.message));
   try{
    await tab.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(tab);await switchBoard(tab,ID);
    connectors[side]=await checkConnectors(tab,side);
   }finally{await own.close();}
  };
  await Promise.all([1,2].map(async()=>{while(waiting.length)await checkLayer(waiting.shift());}));

  await showSide(page,'TOP');
  await select(page,await page.evaluate(()=>PCB_BOARD.pads.find(p=>p.name==='CN800'&&PCB_BOARD.isGroundLine(p.traceId)).id),'LINE1',2648,['PCB net: GROUND · LINE1','287 short source lines join GROUND','125 vias that the source records on GROUND are shown as not connected']);
  await select(page,await pad(page,'CN160',12,'TOP'),'PLANE:+5V',1738,['PCB net: +5V · PLANE:+5V','66 source LINE fragments','a copy of the ground plane']);
  await select(page,await page.evaluate(()=>PCB_BOARD.pads.find(p=>p.traceId==='LINE1126'&&p.name==='CN450').id),'LINE1126',38,['PCB net: AUDIO','joined only inside the board']);
  await select(page,await pad(page,'C163B',2,'BOT'),'LINE1540',111,['PCB net: -5V','Pad 2 of C163B is shown on -5V'],['PCB net: GROUND']);
  await select(page,await pad(page,'C165A',1,'BOT'),'LINE768',10,['PCB net: POWER_GOOD','Pad 1 of C165A is shown on POWER_GOOD','Joined with LINE351'],['PCB net: GROUND']);
  await select(page,await pad(page,'U600',19,'TOP'),'PLANE:+5V',1738,['PCB net: +5V']);
  const lone=await page.evaluate(()=>PCB_BOARD.qa.unconnected.find(e=>e.hole).trace);
  await select(page,lone.replace('NULL_PAD:',''),lone,4,['N/C','Nothing joins this via in the artwork','Not connected (N/C)','clearance around its hole'],['GROUND · LINE1']);

  // A selection made on an inner layer, and which layers "Show opposite" ghosts.
  await select(page,await pad(page,'U300',6,'TOP'),'LINE1466',32,['PCB net: _DSACK0','on no line in the source']);
  await checkShowOpposite(page);
  const inner={};
  for(const [side,field] of [['IN1','inner1Copper'],['IN2','inner2Copper']]){
   await clearSelected(page);await showSide(page,side);await page.locator('#fit').click();await page.waitForTimeout(400);
   const found=await page.evaluate(field=>{for(const [line,t] of Object.entries(PCB_BOARD.traces))for(const id of t[field]){const at=testArt.reach(id);if(at)return {line,id,...at};}return null;},field);
   assert(found,side+': no track can be clicked');await page.mouse.click(found.x,found.y);
   await page.waitForFunction(id=>testArt.has(id,'net-selected'),found.id,{timeout:30000});inner[side]=found.line;
  }

  // A click on ground copper that only this package places on a net.
  await clearSelected(page);await showSide(page,'TOP');await page.locator('#fit').click();await page.waitForTimeout(400);
  const spot=await page.evaluate(()=>{for(const id of PCB_BOARD.traces['POUR:GROUND'].topCopper){const at=testArt.reach(id);if(at)return at;}return null;});
  assert(spot,'no ground copper can be clicked');await page.mouse.click(spot.x,spot.y);
  await page.waitForFunction(()=>testArt.all('.net-selected').length>1000,null,{timeout:30000});
  await expectNet(page,'ground copper','LINE1',2648,['PCB net: GROUND · LINE1']);

  // The view and selection come back after another board; hover and search do not.
  await select(page,await pad(page,'C165A',1,'BOT'),'LINE768',10,['POWER_GOOD']);await showSide(page,'IN2');await page.waitForTimeout(800);
  const kept=await info(page);
  await switchBoard(page,'a4000d-rev2');
  assert(await toggle.getAttribute('data-side')!=='IN2'&&!(await info(page)).includes('LINE768'),'A4000T state leaked into the A4000D');
  await switchBoard(page,ID);
  assert.deepEqual([await page.locator('#sideToggle').getAttribute('data-side'),await info(page),await page.locator('#search').inputValue()],['IN2',kept,''],'state not restored');

  await page.locator('#selectedInfo .report-link').click();
  await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length===8,null,{timeout:10000});
  assert.equal(await page.locator('#report [id="line-LINE768"]').count(),1,'the report has no row for LINE768');
  assert.equal(await page.evaluate(()=>{const ids=[...document.querySelectorAll('#report [id]')].map(e=>e.id);return ids.length-new Set(ids).size;}),0,'duplicate row IDs in the report');
  await page.locator('#reportClose').click();await checkShowOppositeKept(page);
  assert.deepEqual(errors,[],name+' page errors');
  await context.close();
  return {browser:name,status:'PASS',connectors,inner};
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
})().catch(error=>{console.error('A4000T Rev 4 browser test FAILED:',error.stack||error);process.exitCode=1;});
