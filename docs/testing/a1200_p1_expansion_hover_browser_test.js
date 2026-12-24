'use strict';
const http=require('node:http');
const {boardContext,waitForApp,showSide}=require('./ui_helpers.js');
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
async function testSide(page,side,field){
 await showSide(page,side);
 const target=await page.evaluate(field=>{
  const board=window.PCB_BOARD,geometry=board.manifest.hoverablePadGeometry;
  for(const [net,row] of Object.entries(board.traces)){
   for(const id of row[field]||[]){
    const el=testArt.el(id);
    if(!el||el.tagName.toLowerCase()!=='path')continue;
    const values=(el.getAttribute('d')||'').match(/[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g);
    if(!values||values.length!==4)continue;
    const [x1,y1,x2,y2]=values.map(Number);
    const pitch=(y1-geometry.yFirst)/geometry.pitch;
    if(Math.abs(x1-geometry.x1)<=geometry.tolerance&&Math.abs(x2-geometry.x2)<=geometry.tolerance&&
       Math.abs(y1-y2)<=geometry.tolerance&&y1>=geometry.yFirst-geometry.tolerance&&
       y1<=geometry.yLast+geometry.tolerance&&Math.abs(pitch-Math.round(pitch))<=0.01)
      return {id,net};
   }
  }
  return null;
 },field);
 if(!target)throw new Error('No P1 finger path found for '+side);
 const diagnostic=await page.evaluate(id=>{
  const el=testArt.el(id),c=testArt.centre(id);
  const found=testArt.inPage(()=>{
  const r=el.getBoundingClientRect(),svg=el.ownerSVGElement,group=el.parentElement;
  return {rect:{x:r.x,y:r.y,width:r.width,height:r.height},computed:{display:getComputedStyle(el).display,visibility:getComputedStyle(el).visibility,pointerEvents:getComputedStyle(el).pointerEvents,stroke:getComputedStyle(el).stroke,opacity:getComputedStyle(el).opacity},parent:{id:group?.id,visibility:group?getComputedStyle(group).visibility:null},svgRect:svg?.getBoundingClientRect().toJSON(),viewBox:svg?.getAttribute('viewBox')};
  });
  const hit=testArt.hit(c.x,c.y);return {...found,at:c,hit:hit?{tag:hit.tagName,id:hit.id}:null};
 },target.id);
 await page.mouse.move(diagnostic.at.x,diagnostic.at.y);
 await page.waitForFunction(id=>testArt.has(id,'net-hover'),target.id,{timeout:20000}).catch(()=>{throw new Error(side+' P1 hover did not trigger; diagnostic: '+JSON.stringify(diagnostic));});
 const state=await page.evaluate(id=>({tag:testArt.el(id).tagName,netHover:testArt.has(id,'net-hover'),padHover:testArt.has(id,'pad-hover')}),target.id);
 if(state.tag.toLowerCase()!=='path'||!state.netHover||state.padHover)throw new Error(side+' P1 path did not receive net-only hover feedback: '+JSON.stringify({state,diagnostic}));
 const highlighted=await page.evaluate(()=>testArt.all('.net-hover').length);
 if(highlighted<1)throw new Error(side+' P1 net produced no highlighted geometry');
 await page.mouse.move(8,8);
 await page.waitForFunction(id=>!testArt.has(id,'net-hover'),target.id,{timeout:20000});
 return {side,pathId:target.id,net:target.net,highlightedGeometryCount:highlighted,cleared:true};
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
  const top=await testSide(page,'TOP','topCopper');
  const bottom=await testSide(page,'BOT','bottomCopper');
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
