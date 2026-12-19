'use strict';
// Issue #71: some boards' artwork has copper drawn with the class `draw2` as
// well as `draw` (A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1). With no style
// for `draw2`, the browser used the SVG defaults, a black fill and no stroke:
// the open `draw2` paths were filled into black wedges and polygons, and the
// `draw2` flashes were black dots. This real-browser regression checks, on
// every registered board, that:
// - every stylesheet rule for `.draw` copper has a `.draw2` twin, so copper,
//   net selection, hover, the opposite-side ground ghost and the origin pulse
//   all cover `draw2`;
// - every `draw2` path is unfilled and stroked in the copper colour, and every
//   `draw2` circle or rect is filled in the copper colour, as `.draw` is, and
//   takes pointer events the same way;
// - the boards known to use `draw2` still have it (so the checks above are not
//   passing on nothing);
// - a real click on the stroke of a `draw2` path in a net selects the net and
//   shows the path in the highlight colour, and the net's hover state does too
//   (track hover itself is disabled in the app, so that state is set directly).
// The colours come from the page's own `.draw` elements and the `--highlight`
// variable, so the test holds for every PCB colour theme.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const browserArg=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice('--browsers='.length).split(',').filter(Boolean);
const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.md':'text/markdown; charset=utf-8'};
// Boards whose artwork uses `draw2`, with the smallest count expected.
const EXPECTED_DRAW2={'a1200-rev1d1':400,'cd32-rev3':100,'cd32-rev4-1':100};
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
 await page.waitForFunction(expected=>window.PCB_BOARD?.manifest?.id===expected,id,{timeout:60000});
 await page.waitForSelector('#pcbSvg',{timeout:60000});
 await page.waitForFunction(()=>document.getElementById('status')?.textContent.includes('components'),null,{timeout:60000});
}
// Every selector in the stylesheets that names `.draw` copper must have the
// same selector with `.draw2` in the same rule.
async function checkStylesheet(page){
 const missing=await page.evaluate(()=>{
  const out=[];
  for(const sheet of document.styleSheets){let rules;try{rules=sheet.cssRules;}catch{continue;}
   for(const rule of rules){if(!rule.selectorText)continue;
    const selectors=rule.selectorText.split(',').map(s=>s.trim());
    for(const s of selectors)if(/\.draw(?![\w-])/.test(s)&&!selectors.includes(s.replace(/\.draw(?![\w-])/g,'.draw2')))out.push(s);}}
  return out;
 });
 assert(missing.length===0,'Stylesheet rules for .draw without a .draw2 twin: '+missing.join(' | '));
}
async function checkBoard(page,boardId){
 const info=await page.evaluate(()=>{
  const svg=document.getElementById('pcbSvg'),style=el=>{const c=getComputedStyle(el);return {fill:c.fill,stroke:c.stroke,pe:c.pointerEvents};};
  // Compare each draw2 element with `.draw` copper in the same layer group:
  // the hidden side's group turns pointer events off for all of its copper.
  const refs=new Map(),refFor=el=>{const g=el.closest('g[id^="layer_"]')||svg;
   if(!refs.has(g)){const p=g.querySelector('path.draw'),f=g.querySelector('circle.draw,rect.draw');refs.set(g,{path:p&&style(p),flash:f&&style(f)});}
   return refs.get(g);};
  const els=[...svg.querySelectorAll('.draw2')],bad=[];
  const first=svg.querySelector('path.draw'),firstFlash=svg.querySelector('circle.draw,rect.draw');
  const copper=first?style(first).stroke:null,copperFill=firstFlash?style(firstFlash).fill:null;
  for(const el of els){const s=style(el),tag=el.tagName.toLowerCase(),ref=refFor(el);
   if(tag==='path'){if(!ref.path||s.fill!=='none'||s.stroke!==copper||s.pe!==ref.path.pe)bad.push({id:el.id,tag,...s,refPe:ref.path?.pe});}
   else if(tag==='circle'||tag==='rect'){if(!ref.flash||s.fill!==copperFill||s.stroke!=='none'||s.pe!==ref.flash.pe)bad.push({id:el.id,tag,...s,refPe:ref.flash?.pe});}
   else bad.push({id:el.id,tag,reason:'unexpected element type'});}
  return {count:els.length,inNets:els.filter(el=>ELEMENT_TO_LINE.has(el.id)).length,copper,copperFill,bad:bad.slice(0,5),badCount:bad.length};
 });
 const expected=EXPECTED_DRAW2[boardId];
 if(expected)assert(info.count>=expected,boardId+': expected at least '+expected+' draw2 elements, found '+info.count);
 if(!info.count)return {board:boardId,status:'PASS',draw2:0};
 assert(info.copper&&info.copper!=='none'&&info.copperFill&&info.copperFill!=='none','could not read the copper colour from .draw elements');
 assert(info.badCount===0,boardId+': '+info.badCount+' draw2 elements not styled as copper (copper '+info.copper+'), e.g. '+JSON.stringify(info.bad));
 assert(info.inNets>0,boardId+': no draw2 element belongs to a net');
 // Real pointer hover and click on the stroke of a draw2 path that belongs to
 // a net. (On the current boards only draw2 paths are in nets.) Each
 // candidate's midpoint is zoomed in on with the wheel, which keeps the point
 // under the pointer fixed, until it is the topmost element there.
 const sides=await page.evaluate(()=>Object.entries(window.PCB_BOARD.manifest.sides||{}).map(([key,c])=>({button:c.button,groups:Object.entries(c.groups||{}).filter(([,v])=>v).map(([g])=>g)})));
 const midpoint=id=>page.evaluate(id=>{
  const el=document.getElementById(id),s=document.getElementById('pcbSvg').getBoundingClientRect();
  // Whole pixels: Firefox delivers pointer events at rounded coordinates.
  const p=el.getPointAtLength(el.getTotalLength()/2),q=new DOMPoint(p.x,p.y).matrixTransform(el.getScreenCTM()),pt={x:Math.round(q.x),y:Math.round(q.y)};
  return {x:pt.x,y:pt.y,inside:pt.x>s.x+4&&pt.y>s.y+4&&pt.x<s.right-4&&pt.y<s.bottom-4,top:document.elementFromPoint(pt.x,pt.y)===el};
 },id);
 let target=null;
 for(const side of sides){
  const candidates=await page.evaluate(groups=>[...document.querySelectorAll('#pcbSvg path.draw2')]
   .filter(el=>ELEMENT_TO_LINE.has(el.id)&&groups.includes(el.closest('g[id^="layer_"]')?.id)&&el.getTotalLength()>2)
   .sort((a,b)=>Number(b.getAttribute('stroke-width')||0)-Number(a.getAttribute('stroke-width')||0)).slice(0,12).map(el=>el.id),side.groups);
  for(const id of candidates){
   await page.locator('#'+side.button).click();
   await page.locator('#fit').click();
   let at=await midpoint(id);
   for(let i=0;i<8&&at.inside&&!at.top;i++){await page.mouse.move(at.x,at.y);await page.mouse.wheel(0,-400);await page.waitForTimeout(80);at=await midpoint(id);}
   // Let the view settle: the position must hold still between two reads.
   for(let i=0;i<20;i++){await page.waitForTimeout(100);const next=await midpoint(id);const still=next.x===at.x&&next.y===at.y;at=next;if(still)break;}
   if(at.inside&&at.top){target={id,x:at.x,y:at.y};break;}
  }
  if(target)break;
 }
 assert(target,boardId+': no hit-testable draw2 path in a net on any side');
 await page.mouse.move(2,2);
 const highlight=await page.evaluate(()=>{const probe=document.createElement('div');probe.style.color='var(--highlight)';document.body.appendChild(probe);const c=getComputedStyle(probe).color;probe.remove();return c;});
 // The colour a path shows is its stroke; a flash's is its fill.
 const state=id=>page.evaluate(id=>{const el=document.getElementById(id),c=getComputedStyle(el);return {colour:el.tagName.toLowerCase()==='path'?c.stroke:c.fill,hover:el.classList.contains('net-hover'),selected:el.classList.contains('net-selected'),line:ELEMENT_TO_LINE.get(id)};},id);
 // A real click on the path's stroke selects its net and highlights it.
 await page.evaluate(()=>{window.__draw2Click=null;document.getElementById('pcbSvg').addEventListener('click',ev=>{let t=ev.target;while(t&&!t.id)t=t.parentNode;window.__draw2Click={id:t?.id,tag:ev.target.tagName,x:ev.clientX,y:ev.clientY};},{capture:true,once:true});});
 await page.mouse.click(target.x,target.y);
 await page.mouse.move(2,2);
 await page.waitForFunction(id=>document.getElementById(id).classList.contains('net-selected'),target.id,{timeout:5000})
  .catch(async()=>{throw new Error(boardId+': clicking draw2 '+target.id+' did not select it: '+JSON.stringify({target,now:await midpoint(target.id),selected:await page.evaluate(()=>[...document.querySelectorAll('#pcbSvg .net-selected')].length),clicked:await page.evaluate(()=>window.__draw2Click)}));});
 const selected=await state(target.id);
 assert(selected.colour===highlight,boardId+': selected draw2 '+target.id+' colour '+selected.colour+', expected highlight '+highlight);
 assert(await page.evaluate(()=>document.getElementById('clearTrace').disabled)===false,boardId+': clicking draw2 '+target.id+' did not select its net');
 await page.locator('#clearTrace').click();
 // Hovering a track does not preview its net (only pads do), so the hover
 // style is checked by putting the path's net into the app's hover state,
 // which the app renders in chunks over animation frames.
 await page.evaluate(line=>traceLine(line,null,false,'hover'),selected.line);
 await page.waitForFunction(id=>document.getElementById(id).classList.contains('net-hover'),target.id,{timeout:5000});
 const hovered=await state(target.id);
 assert(hovered.hover&&hovered.colour===highlight,boardId+': hovered draw2 '+target.id+' '+JSON.stringify(hovered)+', expected highlight '+highlight);
 await page.evaluate(()=>clearHover());
 return {board:boardId,status:'PASS',draw2:info.count,inNets:info.inNets,clicked:target.id,line:selected.line};
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});
  await page.waitForSelector('#boardSelect option',{state:'attached',timeout:30000});
  const boards=await page.evaluate(()=>Array.from(document.querySelectorAll('#boardSelect option')).map(o=>o.value));
  for(const id of Object.keys(EXPECTED_DRAW2))assert(boards.includes(id),'Board not registered: '+id);
  const results=[];
  for(const id of boards){
   const current=await page.evaluate(()=>window.PCB_BOARD?.manifest?.id);
   if(current!==id)await page.locator('#boardSelect').selectOption(id);
   await waitBoard(page,id);
   if(!results.length)await checkStylesheet(page);
   results.push(await checkBoard(page,id));
  }
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,boards:results};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
  for(const key of browserArg){const engine=engines[key];assert(engine,'Unknown browser: '+key);results.push(await runBrowser(engine[0],engine[1],base));}
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('draw2 copper browser test FAILED:',error.stack||error);process.exitCode=1;});
