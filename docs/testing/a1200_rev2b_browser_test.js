'use strict';
// Real-browser (Playwright: Chromium and Firefox) regression for Amiga 1200 Rev 2B (issue #28):
// - every trapdoor connector pin is topmost, hovers and clears; the real pointer hovers a sample;
// - the corrected pins, C2A pin 2, the via above U30, R205 and the via beside C214 select the right net;
// - VCC after FB401 stays separate; an unconnected pin says N/C and selects only itself;
// - R954C is found by its proper name; the fit view shows pins 149 and 150 inside the outline;
// - state is kept across a board switch, and the panel's link opens the net's row in the report.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {boardContext,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.'),ID='a1200-rev2b';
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
const finger=pin=>'click_'+(pin%2?'BOT_CONNB':'TOP_CONNT')+pin;
// The fingers are ordinary pad records, so as for the A2000 (issue #75) each is checked inside the page and
// the real pointer hovers a sample: the first, middle and last, a ground pin and each kind of corrected pin.
const SAMPLE={TOP:[2,10,74,102,142,148],BOT:[1,9,75,91,113,135,149]};
async function checkFingers(page,side){
 await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(2,2);
 const result=await page.evaluate(side=>{
  const hovered=testArt.el('svg_drawbox').getElementsByClassName('pad-hover'),panel=document.getElementById('selectedInfo'),failures=[],at={};
  for(const p of PCB_BOARD.pads.filter(p=>/^P1[AB]$/.test(p.name)&&p.layer===side)){
   const el=testArt.el(p.id),{x,y}=testArt.centre(p.id);at[parseInt(p.pinInfo,10)]={x,y};
   if(testArt.hit(x,y)!==el)failures.push(p.id+' is not topmost');
   testArt.receiver(el).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,clientX:x,clientY:y,pointerType:'mouse'}));
   if(hovered.length!==1||hovered[0]!==el||!panel.textContent.includes(p.name))failures.push(p.id+' did not hover');
  }
  document.getElementById('pcbSvg').dispatchEvent(new PointerEvent('pointerleave',{bubbles:false,pointerType:'mouse'}));
  return {failures,at};
 },side);
 assert.deepEqual(result.failures.slice(0,8),[],side+' fingers');
 assert.equal(Object.keys(result.at).length,side==='TOP'?74:75,side+' finger count');
 for(const pin of SAMPLE[side]){
  await page.mouse.move(result.at[pin].x,result.at[pin].y);
  assert.deepEqual(await page.evaluate(()=>testArt.all('.pad-hover').map(e=>e.id)),[finger(pin)],'real pointer on pin '+pin);
 }
 await page.mouse.move(2,2);
 await page.waitForFunction(()=>testArt.all('.pad-hover,.net-hover').length===0,null,{timeout:5000});
 return Object.keys(result.at).length;
}
// Selects a pad and checks that exactly the pads of its net are highlighted.
async function select(page,id,net,count,texts,absent=[]){
 await page.evaluate(id=>{clearTrace();selectDot(id,true);},id);
 await page.waitForFunction(id=>testArt.has(id,'net-selected'),id,{timeout:30000});
 const got=await page.evaluate(net=>{
  const b=PCB_BOARD,lines=b.relatedTraceIds(net),lit=new Set(testArt.all('.net-selected').map(e=>e.id));
  const wanted=b.pads.filter(p=>lines.includes(p.traceId)).map(p=>p.id);
  return {wanted:wanted.length,missing:wanted.filter(i=>!lit.has(i)).length,extra:b.pads.filter(p=>lit.has(p.id)&&!lines.includes(p.traceId)).map(p=>p.id)};
 },net);
 assert.deepEqual(got,{wanted:count,missing:0,extra:[]},id+' on '+net);
 const text=(await info(page)).replace(/\s+/g,' ');
 for(const t of texts)assert(text.includes(t),id+' panel lacks "'+t+'": '+text.slice(0,500));
 for(const t of absent)assert(!text.includes(t),id+' panel has "'+t+'"');
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(page);await switchBoard(page,ID);
  assert.equal(await page.locator('#boardSelect option:checked').innerText(),'Amiga 1200 — Rev 2B');
  const fingers={TOP:await checkFingers(page,'TOP'),BOT:await checkFingers(page,'BOT')};
  // Pins 149 and 150 are inside the outline that masks the artwork.
  assert.deepEqual(await page.evaluate(()=>['click_BOT_CONNB149','click_TOP_CONNT150'].map(id=>{
   const b=testArt.bounds(testArt.el(id)),clip=new Path2D(PCB_BOARD.manifest.viewportClip.d),c=document.createElement('canvas').getContext('2d');
   return c.isPointInPath(clip,b.x+1,b.y)&&c.isPointInPath(clip,b.x+b.width,b.y+b.height);})),[true,true],'pins 149 and 150 outside the outline');

  const inner='Part of this connection is on an inner layer, which is not shown.';
  await select(page,finger(10),'PLANE:VCC',606,['PCB net: VCC · PLANE:VCC','P1A · pin 10','11 trapdoor connector pins are recorded on GROUND'],['PCB net: GROUND']);
  await select(page,'click_BOT_13842','PLANE:VCC',606,['C2A · pin 2','C2A pin 2 joins VCC without a source label']);
  await select(page,'click_TOP_8084','PLANE:VCC',606,['The via above U30','issue #113']);
  await select(page,'click_TOP_6972','LINE639',43,['VCC (after FB401)','output side of ferrites',inner],['PLANE:VCC']);
  await select(page,'click_TOP_7025','LINE1',1164,['PCB net: GROUND','R205 pin 1 (LINE903) joins GROUND']);
  await select(page,'click_TOP_7896','LINE768',8,['PCB net: MONO','The via beside C214']);
  await select(page,finger(91),'LINE589',25,['PCB net: _AS','pin 91 is recorded on _DS'],[inner]);
  await select(page,finger(1),'NULL_PAD:'+finger(1),1,['N/C','No track, via or hole in the artwork','Not connected (N/C)'],['GROUND · LINE1']);
  await page.locator('#search').fill('R954C');
  assert.deepEqual((await page.locator('#searchResults button strong').allInnerTexts()),['R954C','R954C'],'search for R954C');
  await page.locator('#search').fill('');

  // The view and selection come back after another board; hover and search do not.
  await select(page,'click_TOP_7896','LINE768',8,['MONO']);await showSide(page,'BOT');await page.waitForTimeout(800);
  const kept=await info(page);
  await switchBoard(page,'a1200-rev1d1');
  assert(!(await info(page)).includes('LINE768'),'Rev 2B state leaked into Rev 1D.1');
  await switchBoard(page,ID);
  assert.deepEqual([await page.locator('#sideToggle').getAttribute('data-side'),await info(page),await page.locator('#search').inputValue()],['BOT',kept,''],'state not restored');

  await page.locator('#selectedInfo .report-link').click();
  await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length===8,null,{timeout:10000});
  assert.equal(await page.locator('#report [id="line-LINE768"]').count(),1,'the report has no row for MONO');
  assert.equal(await page.evaluate(()=>{const ids=[...document.querySelectorAll('#report [id]')].map(e=>e.id);return ids.length-new Set(ids).size;}),0,'duplicate row IDs in the report');
  assert.deepEqual(errors,[],name+' page errors');
  await context.close();
  return {browser:name,status:'PASS',fingers};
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
})().catch(error=>{console.error('A1200 Rev 2B browser test FAILED:',error.stack||error);process.exitCode=1;});
