'use strict';
const http=require('node:http');
const {boardContext,waitForApp,showSide,clickShape}=require('./ui_helpers.js');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;
  try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end('Bad request');return;}
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
  const filename=path.resolve(root,relative);
  if(!filename.startsWith(root+path.sep)&&filename!==path.join(root,'index.html')){res.writeHead(403).end('Forbidden');return;}
  fs.readFile(filename,(error,bytes)=>{
   if(error){res.writeHead(404).end('Not found');return;}
   res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream'});res.end(bytes);
  });
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
// Every mapped finger on a side, not one representative (docs/development/ADDING_A_BOARD.md, issue #217).
// The pointer goes to the outer half of the finger, on the connector tab, which is what the outline can cut off.
const HOVER_TIMEOUT=20000;
async function testSide(page,side,field,expected){
 await showSide(page,side);
 const targets=await page.evaluate(field=>{
  const board=window.PCB_BOARD,g=board.manifest.hoverablePadGeometry,found=[];
  for(const [net,row] of Object.entries(board.traces)){
   for(const id of row[field]||[]){
    const el=testArt.el(id);
    if(!el||el.tagName.toLowerCase()!=='path')continue;
    const values=(el.getAttribute('d')||'').match(/[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g);
    if(!values||values.length!==4)continue;
    const [x1,y1,x2,y2]=values.map(Number),pitch=(y1-g.yFirst)/g.pitch;
    if(Math.abs(x1-g.x1)<=g.tolerance&&Math.abs(x2-g.x2)<=g.tolerance&&Math.abs(y1-y2)<=g.tolerance&&
       y1>=g.yFirst-g.tolerance&&y1<=g.yLast+g.tolerance&&Math.abs(pitch-Math.round(pitch))<=0.01)
      found.push({id,net,y:y1});
   }
  }
  return found.sort((a,b)=>a.y-b.y);
 },field);
 if(targets.length!==expected)throw new Error(side+' expected '+expected+' mapped P1 fingers, found '+targets.length);
 for(const target of targets){
  const name=side+' P1 finger at y '+target.y.toFixed(1)+' ('+target.net+')';
  const at=await page.evaluate(id=>{
   const el=testArt.el(id),p=el.getPointAtLength(el.getTotalLength()*.75),s=new DOMPoint(p.x,p.y).matrixTransform(testArt.shapeMatrix());
   const hit=testArt.hit(s.x,s.y);return {x:s.x,y:s.y,hit:hit?.id||hit?.tagName||null};
  },target.id);
  if(at.hit!==target.id)throw new Error(name+' cannot be pointed at: '+JSON.stringify(at));
  await page.mouse.move(at.x,at.y);
  await page.waitForFunction(id=>testArt.has(id,'net-hover'),target.id,{timeout:HOVER_TIMEOUT}).catch(()=>{throw new Error(name+' did not light up on hover');});
  const contact='contact_'+side+'_'+((side==='TOP'?150:149)-2*(Math.round((target.y-762.4)/10)-(target.y>1262?2:0)));
  await page.waitForFunction(id=>testArt.has(id,'net-hover'),contact,{timeout:HOVER_TIMEOUT}).catch(()=>{throw new Error(name+': its contact shape '+contact+' did not light up');});
  if(await page.evaluate(id=>testArt.has(id,'pad-hover'),target.id))throw new Error(name+' received pad hover, not net hover');
  await page.mouse.move(8,8);
  await page.waitForFunction(id=>!testArt.has(id,'net-hover'),target.id,{timeout:HOVER_TIMEOUT}).catch(()=>{throw new Error(name+' stayed lit after the pointer left');});
 }
 // The end finger, pin 150 (Top) or 149 (Bottom), can also be clicked to select its net.
 const end=targets[0];
 if(Math.abs(end.y-762.4)>.05)throw new Error(side+' first finger is at y '+end.y+', not 762.4');
 await page.evaluate(()=>{window.diag=[];const note=e=>{const hit=testArt.hit(e.clientX,e.clientY);window.diag.push([e.type,e.clientX,e.clientY,e.target.id||e.target.tagName,hit?.id||hit?.tagName,JSON.stringify(testArt.view().map(Math.round))].join(' '));};
  for(const type of ['pointerdown','pointerup','pointercancel','click','dragstart','selectstart'])window.addEventListener(type,note,true);});
 const before=await page.evaluate(id=>testArt.centre(id),end.id);
 await clickShape(page,end.id);
 await page.waitForFunction(id=>testArt.has(id,'net-selected'),end.id,{timeout:HOVER_TIMEOUT}).catch(async()=>{
  const state=await page.evaluate(id=>({after:testArt.centre(id),events:window.diag,classes:testArt.el(id).getAttribute('class'),panel:document.getElementById('selectedInfo').innerText.slice(0,200)}),end.id);
  throw new Error(side+' end finger was not selected: '+JSON.stringify({before,...state}));
 });
 const info=(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ');
 const signal=side==='TOP'?'-12V':'+12V';
 if(!info.includes(signal))throw new Error(side+' end finger panel lacks '+signal+': '+info.slice(0,200));
 await page.locator('#clearTrace').click();
 return {side,fingersTested:targets.length,endFinger:{id:end.id,net:end.net,signal},cleared:true};
}
async function testBrowser(name,type,base){
 const browser=await type.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html?board=a1200-rev1d1',{waitUntil:'load'});
  await page.waitForSelector('#pcbSvg',{timeout:30000});await waitForApp(page);
  await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.hoverablePadGeometry,{timeout:30000});
  const top=await testSide(page,'TOP','topCopper',67);
  const bottom=await testSide(page,'BOT','bottomCopper',73);
  if(errors.length)throw new Error(name+' page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',top,bottom,pageErrors:errors};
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
   results.push(await testBrowser(engines[key][0],engines[key][1],base));
  }
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
