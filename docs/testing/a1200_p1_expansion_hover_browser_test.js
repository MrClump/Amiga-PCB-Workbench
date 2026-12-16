'use strict';
const http=require('node:http');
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
 if(side==='BOT')await page.locator('#back').click();else await page.locator('#front').click();
 const target=await page.evaluate(field=>{
  const board=window.PCB_BOARD,geometry=board.manifest.hoverablePadGeometry;
  for(const [net,row] of Object.entries(board.traces)){
   for(const id of row[field]||[]){
    const el=document.getElementById(id);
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
 const locator=page.locator('[id="'+target.id+'"]');
 const diagnostic=await locator.evaluate(el=>{
  const r=el.getBoundingClientRect(),svg=el.ownerSVGElement,group=el.parentElement;
  const x=r.left+r.width/2,y=r.top+r.height/2,hit=document.elementFromPoint(x,y);
  return {rect:{x:r.x,y:r.y,width:r.width,height:r.height},computed:{display:getComputedStyle(el).display,visibility:getComputedStyle(el).visibility,pointerEvents:getComputedStyle(el).pointerEvents,stroke:getComputedStyle(el).stroke,opacity:getComputedStyle(el).opacity},parent:{id:group?.id,visibility:group?getComputedStyle(group).visibility:null},svgRect:svg?.getBoundingClientRect().toJSON(),viewBox:svg?.getAttribute('viewBox'),hit:hit?{tag:hit.tagName,id:hit.id}:null};
 });
 await page.mouse.move(diagnostic.rect.x+diagnostic.rect.width/2,diagnostic.rect.y+diagnostic.rect.height/2);
 await page.waitForFunction(id=>document.getElementById(id)?.classList.contains('net-hover'),target.id,{timeout:5000}).catch(()=>{throw new Error(side+' P1 hover did not trigger; diagnostic: '+JSON.stringify(diagnostic));});
 const state=await locator.evaluate(el=>({tag:el.tagName,netHover:el.classList.contains('net-hover'),padHover:el.classList.contains('pad-hover')}));
 if(state.tag.toLowerCase()!=='path'||!state.netHover||state.padHover)throw new Error(side+' P1 path did not receive net-only hover feedback: '+JSON.stringify({state,diagnostic}));
 const highlighted=await page.evaluate(()=>document.querySelectorAll('.net-hover').length);
 if(highlighted<1)throw new Error(side+' P1 net produced no highlighted geometry');
 await page.mouse.move(8,8);
 await page.waitForFunction(id=>!document.getElementById(id)?.classList.contains('net-hover'),target.id,{timeout:5000});
 return {side,pathId:target.id,net:target.net,highlightedGeometryCount:highlighted,cleared:true};
}
async function testBrowser(name,type,base){
 const browser=await type.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html?board=a1200-rev1d1',{waitUntil:'load'});
  await page.waitForSelector('#pcbSvg',{timeout:30000});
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
