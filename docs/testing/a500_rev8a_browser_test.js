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
 await page.waitForFunction(expected=>window.PCB_BOARD?.manifest?.id===expected,id,{timeout:30000});
 await page.waitForSelector('#pcbSvg',{timeout:30000});
 // The UI refresh removed the old #status statistics line. The loaded board manifest
 // plus the rendered PCB SVG are the readiness conditions for this browser test.
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  await waitBoard(page,'a600-rev2a');
  await page.locator('#boardSelect').selectOption('a500-rev8a');
  await waitBoard(page,'a500-rev8a');
  const source=await page.evaluate(()=>{
   const b=window.PCB_BOARD;
   const pad=b.pads.find(p=>p.layer==='TOP'&&p.name!=='Via'&&p.traceId!=='LINE1'&&
    document.getElementById(p.id)&&((b.traces[p.traceId]?.topCopper?.length||0)+(b.traces[p.traceId]?.bottomCopper?.length||0)>0));
   const hoverPad=b.pads.find(p=>p.layer==='BOT'&&p.name!=='Via'&&p.traceId!=='LINE1'&&document.getElementById(p.id));
   return {id:pad?.id,name:pad?.name,traceId:pad?.traceId,hoverId:hoverPad?.id,selector:Array.from(document.querySelectorAll('#boardSelect option')).map(o=>({value:o.value,label:o.textContent}))};
  });
  assert(source.id,'Could not find a selectable A500 top-side pad with source copper geometry');
  assert(source.selector.some(o=>o.value==='a500-rev8a'&&o.label==='Amiga 500 — Rev 8A'),'A500 Rev 8A selector label is incorrect');
  await page.locator('[id="'+source.id+'"]').click();
  await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('PCB net:'),null,{timeout:10000});
  await page.locator('#back').click();
  await page.waitForFunction(()=>document.getElementById('layer_bot')?.getAttribute('visibility')==='visible',null,{timeout:5000});
  assert(source.hoverId,'Could not find a bottom-side A500 pad target for hover-state testing');
  await page.locator('#'+source.hoverId).hover();
  await page.waitForFunction(id=>document.getElementById(id)?.classList.contains('pad-hover'),source.hoverId,{timeout:5000});
  await page.locator('#search').fill('C1');
  await page.waitForFunction(()=>document.getElementById('searchResults')?.classList.contains('is-open'),null,{timeout:5000});
  await page.locator('#boardSelect').selectOption('a600-rev2a');
  await waitBoard(page,'a600-rev2a');
  const cleared=await page.evaluate(()=>({
   search:document.getElementById('search').value,
   searchOpen:document.getElementById('searchResults').classList.contains('is-open'),
   hoverCount:document.querySelectorAll('.net-hover,.pad-hover').length,
   selected:document.getElementById('selectedInfo').textContent
  }));
  assert(cleared.search===''&&!cleared.searchOpen,'Search state survived switching away from A500');
  assert(cleared.hoverCount===0,'Hover state survived switching away from A500');
  assert(!cleared.selected.includes('PCB net:'),'A500 selection leaked into A600');
  await page.locator('#boardSelect').selectOption('a500-rev8a');
  await waitBoard(page,'a500-rev8a');
  const restored=await page.evaluate(()=>({
   bottomVisible:document.getElementById('layer_bot').getAttribute('visibility')==='visible',
   topHidden:document.getElementById('layer_top').getAttribute('visibility')==='hidden',
   selected:document.getElementById('selectedInfo').textContent,
   search:document.getElementById('search').value,
   hoverCount:document.querySelectorAll('.net-hover,.pad-hover').length
  }));
  assert(restored.bottomVisible&&restored.topHidden,'A500 bottom-side view was not restored after switching back');
  assert(restored.selected.includes(source.name),'A500 saved pad selection was not restored');
  assert(restored.search===''&&restored.hoverCount===0,'Transient search/hover state was restored on A500');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',board:'a500-rev8a',selectedPad:source.id,sideRestored:'BOT',selectionRestored:true,transientStateCleared:true};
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
