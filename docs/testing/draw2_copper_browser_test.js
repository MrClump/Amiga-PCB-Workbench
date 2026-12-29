'use strict';
// Issue #71: the A1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1 sources store some inner-layer copper, with
// the class `draw2`, in the artwork of the outer sides. With no style for it the browser filled it black.
// It is not on the surface, so the app hides it. On every registered board and side, drawn on a canvas or,
// with --drawing=svg, as live SVG, this real-browser regression checks that:
// - no `draw2` shape is shown or takes the pointer: as loaded, with its net selected, hovered and shown as
//   an opposite-side ghost (ground too), as the origin of a selection, and in the opposite layer overlay;
// - in the picture, the places those shapes would fill are not black;
// - ordinary `draw` copper is shown, and lights up when a net that also has `draw2` shapes is selected;
// - the connection details of a net that uses `draw2` say that part of it is not shown, and link to its entry
//   in the data quality report; a net without it has no such note;
// - the boards known to have `draw2` still do, so the checks do not pass on nothing.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {chooseColour,drawing,boardContext,waitForApp,showSide,switchBoard,viewDrawn}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
// --boards=<ids> checks only those boards.
const boardArg=(process.argv.find(a=>a.startsWith('--boards='))||'').slice('--boards='.length).split(',').filter(Boolean);
const browserArg=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice('--browsers='.length).split(',').filter(Boolean);
const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.md':'text/markdown; charset=utf-8'};
// Boards whose artwork has `draw2`, with the smallest count expected.
const EXPECTED_DRAW2={'a1200-rev1d1':400,'a1200-rev2b':400,'a4000d-rev2':400,'cd32-rev3':100,'cd32-rev4-1':100};
const STATES=['net-selected','net-hover','opposite-side-ghost','opposite-side-ghost opposite-side-ground-ghost','net-selected origin-pulse'];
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
// The share, in per cent, of points inside `draw2` outlines on the side in view that are black on screen.
// Points off the board or at its edge, and points in or beside a hole or the clearance circle that a source draws
// round one (class `board`), are left out, because all of those are black. The board is green, because the white
// board's silkscreen is dark too.
async function blackShare(page,judge){
 await viewDrawn(page);
 const box=await page.locator('#pcbSvg').boundingBox(),png=(await page.screenshot({clip:box})).toString('base64');
 const points=await page.evaluate(box=>testArt.inPage(()=>{
  const m=testArt.shapeMatrix(),shown=BOARD.manifest.sides[side].groups,found=[];
  const edge=new Path2D(BOARD.manifest.boardEdge||BOARD.manifest.viewportClip.d),pen=document.createElement('canvas').getContext('2d');
  const onBoard=(x,y)=>[[-4,-4],[4,-4],[-4,4],[4,4]].every(([dx,dy])=>pen.isPointInPath(edge,x+dx,y+dy));
  const holes=testArt.all('.hole,circle.board').map(el=>{const b=el.getBBox();return [b.x+b.width/2,b.y+b.height/2,Math.max(b.width,b.height)/2+4];});
  for(const el of testArt.all('path.draw2')){if(!shown[el.parentNode.id])continue;const b=el.getBBox(),step=Math.max(5,Math.sqrt(b.width*b.height)/12);
   for(let x=b.x+step/2;x<b.x+b.width;x+=step)for(let y=b.y+step/2;y<b.y+b.height;y+=step){
    if(!el.isPointInFill(new DOMPoint(x,y))||!onBoard(x,y)||holes.some(([hx,hy,r])=>Math.hypot(hx-x,hy-y)<r))continue;
    const p=new DOMPoint(x,y).matrixTransform(m);if(p.x>box.x+2&&p.y>box.y+2&&p.x<box.x+box.width-2&&p.y<box.y+box.height-2)found.push([Math.round(p.x-box.x),Math.round(p.y-box.y)]);}}
  return found;}),box);
 if(!points.length)return {points:0,black:0};
 const black=await judge.evaluate(async([png,points])=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0);const d=c.getImageData(0,0,image.width,image.height).data;
  return points.filter(([x,y])=>{const i=(y*image.width+x)*4;return d[i]<40&&d[i+1]<40&&d[i+2]<40;}).length;},[png,points]);
 return {points:points.length,black:100*black/points.length};
}
async function checkBoard(page,judge,boardId){
 const count=await page.evaluate(()=>testArt.all('.draw2').length),expected=EXPECTED_DRAW2[boardId];
 if(expected)assert(count>=expected,boardId+': expected at least '+expected+' draw2 shapes, found '+count);
 if(!count)return {board:boardId,status:'PASS',draw2:0};
 const sides=await page.evaluate(()=>Object.keys(BOARD.manifest.sides)),pictures={};
 await chooseColour(page,'green');
 for(const key of sides){
  await showSide(page,key);await page.locator('#fit').click();
  // Each state is put on copies' classes directly, so that every shape is seen in every state.
  const bad=await page.evaluate(states=>testArt.inPage(()=>{
   const els=testArt.all('.draw2'),bad=[];
   for(const overlay of [false,true])for(const state of ['',...states])for(const el of els){
    const copy=el.cloneNode(false),group=el.parentNode.cloneNode(false);copy.removeAttribute('id');group.removeAttribute('id');
    if(state)copy.classList.add(...state.split(' '));if(overlay){group.classList.add('opposite-layer-overlay');group.setAttribute('visibility','visible');}
    group.append(copy);el.parentNode.parentNode.append(group);const c=getComputedStyle(copy);
    if(c.visibility!=='hidden'||c.pointerEvents!=='none')bad.push([el.id,state||'plain',overlay?'overlay':'',c.visibility,c.pointerEvents].join(' '));group.remove();}
   const plain=BOARD.manifest.sides[side].groups,draw=testArt.all('path.draw').find(el=>plain[el.parentNode.id]);
   if(getComputedStyle(draw).visibility!=='visible')bad.push('ordinary copper is hidden');
   return bad;}),STATES);
  assert(!bad.length,`${boardId} ${key}: ${bad.length} draw2 shapes shown or clickable, e.g. ${bad.slice(0,3).join(' | ')}`);
  const hits=await page.evaluate(()=>testArt.all('path.draw2').filter(el=>{const p=el.getPointAtLength(el.getTotalLength()/2),q=new DOMPoint(p.x,p.y).matrixTransform(testArt.shapeMatrix());return testArt.hit(q.x,q.y)?.classList?.contains('draw2');}).length);
  assert(!hits,`${boardId} ${key}: the pointer finds ${hits} draw2 shapes`);
  const seen=await blackShare(page,judge);pictures[key]=`${seen.black.toFixed(2)}% of ${seen.points}`;
  assert(seen.black<1,`${boardId} ${key}: ${pictures[key]} points inside draw2 outlines are black`);
 }
 // A net with both kinds: its surface copper lights up and its inner copper stays hidden.
 const line=await page.evaluate(()=>{const lines=sel=>new Set(testArt.all(sel).map(el=>ELEMENT_TO_LINE.get(el.id)).filter(Boolean));const outer=lines('path.draw');return [...lines('path.draw2')].find(id=>outer.has(id)&&!BOARD.isGroundLine(id));});
 assert(line,boardId+': no net has both draw and draw2 copper');
 await page.evaluate(line=>traceLine(line),line);
 await page.waitForFunction(()=>testArt.all('path.draw.net-selected').length>0,null,{timeout:5000});
 await viewDrawn(page);
 // The connection details say that part of it is not shown, and the report has an entry for it.
 const note='Part of this connection is on an inner layer, which is not shown.',details=()=>page.locator('#selectedInfo').innerText();
 assert((await details()).includes(note),boardId+': no inner-layer note with '+line+' selected');
 const target=await page.evaluate(()=>document.querySelector('#selectedInfo [data-report-line]').dataset.reportLine);
 await page.locator('#selectedInfo [data-report-line]').click();await page.locator('#line-'+target.replace(/[^\w-]/g,'\\$&')).waitFor({state:'visible',timeout:5000});
 const twice=await page.evaluate(()=>{const ids=[...document.querySelectorAll('#report [id]')].map(el=>el.id);return ids.filter((id,i)=>ids.indexOf(id)!==i);});
 assert(!twice.length,boardId+': repeated ids in the report: '+twice.slice(0,3).join(', '));
 await page.locator('#reportClose').click();
 const lit=await page.evaluate(()=>testArt.inPage(()=>testArt.all('.draw2').filter(el=>getComputedStyle(el).visibility!=='hidden').length));
 assert(!lit,boardId+': '+lit+' draw2 shapes shown with '+line+' selected');
 // A net with none of it has no such note.
 const plain=await page.evaluate(()=>{const inner=new Set(testArt.all('.draw2').map(el=>el.id));return Object.keys(BOARD.traces).find(id=>BOARD.canonicalTraceId(id)===id&&!BOARD.isGroundLine(id)&&BOARD.traces[id].topCopper.length&&!BOARD.relatedTraceIds(id).some(l=>Object.values(BOARD.traces[l]).some(ids=>ids.some(x=>inner.has(x)))));});
 await page.evaluate(line=>traceLine(line),plain);await page.waitForFunction(id=>selectedLine===id,plain,{timeout:5000});
 assert(!(await details()).includes(note),boardId+': inner-layer note on '+plain+', which has none');
 await page.locator('#clearTrace').click();
 return {board:boardId,status:'PASS',draw2:count,black:pictures,line};
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),judge=await context.newPage(),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(page,60000);
  const registered=await page.evaluate(()=>Array.from(document.querySelectorAll('#boardSelect option')).map(o=>o.value)),boards=boardArg.length?boardArg:registered;
  for(const id of Object.keys(EXPECTED_DRAW2))assert(registered.includes(id),'Board not registered: '+id);
  for(const id of boards)assert(registered.includes(id),'Unknown board: '+id);
  const results=[];
  for(const id of boards){
   if(await page.evaluate(()=>window.PCB_BOARD?.manifest?.id)!==id)await switchBoard(page,id);
   results.push(await checkBoard(page,judge,id));
  }
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,drawing,boards:results};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
  for(const key of browserArg){const engine=engines[key];assert(engine,'Unknown browser: '+key);results.push(await runBrowser(engine[0],engine[1],base));}
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('draw2 browser test FAILED:',error.stack||error);process.exitCode=1;});
