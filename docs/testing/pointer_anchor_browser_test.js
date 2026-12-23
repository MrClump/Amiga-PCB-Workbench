'use strict';
// Issue #73: when the view is not the same shape as the viewer, for example straight after Fit, the
// board has blank margins on two sides. Zooming and dragging must follow the pointer there too.
// From the fitted view, with the pointer a quarter of the way in from a corner, this checks in a real
// browser that:
// - wheel zoom, in and out, keeps the board point under the pointer where it is;
// - so does a burst of wheel events sent before the next animation frame, when the viewBox on the
//   page is behind the view Loupe has worked out;
// - a drag moves the board as far as the pointer, on both axes;
// - a two-finger pinch keeps the board point midway between the fingers where it is.
// Every registered board is checked on its last side, which is mirrored, in a landscape window. The maths
// depends only on the shapes of the view and the viewer, so the first side, a portrait window, and a view
// that filled the viewer until the window changed shape are checked on a wide and a nearly square board.
// Positions come from the browser's own getScreenCTM(), not from Loupe's maths. The wheel and drag are
// real mouse input. The burst and the pinch are events dispatched in the page, so they run Loupe's
// handlers but are not a test of a touch screen.
// Every drift found is reported, not only the first. --boards=<ids> checks only those boards, so that
// boards can be run at the same time.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const browserArg=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice('--browsers='.length).split(',').filter(Boolean);
const boardArg=(process.argv.find(a=>a.startsWith('--boards='))||'').slice('--boards='.length).split(',').filter(Boolean);
const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
const LANDSCAPE={width:1500,height:1000},PORTRAIT={width:900,height:1200},TOL=1,failures=[];
const FULL=['a1200-rev1d1','a2000-rev6a'];
function assert(ok,message){if(!ok)throw new Error(message);}
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end('Bad request');return;}
  const filename=path.resolve(root,pathname==='/'?'index.html':pathname.replace(/^\/+/,''));
  if(!filename.startsWith(root+path.sep)){res.writeHead(403).end('Forbidden');return;}
  fs.readFile(filename,(err,bytes)=>{if(err){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream'});res.end(bytes);});
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
// The blank margins, and whole-pixel pointer positions a quarter of the way into the drawn view from
// its top-left and bottom-right corners.
const layout=page=>page.evaluate(()=>{
 const svg=document.getElementById('pcbSvg'),r=svg.getBoundingClientRect(),m=svg.getScreenCTM(),[x,y,w,h]=svg.getAttribute('viewBox').split(/\s+/).map(Number);
 const a=new DOMPoint(x,y).matrixTransform(m),b=new DOMPoint(x+w,y+h).matrixTransform(m),at=t=>({x:Math.round(a.x+(b.x-a.x)*t),y:Math.round(a.y+(b.y-a.y)*t)});
 return {margin:{x:a.x-r.left,y:a.y-r.top},near:at(.25),far:at(.75)};
});
const toView=(page,p)=>page.evaluate(p=>{const q=new DOMPoint(p.x,p.y).matrixTransform(document.getElementById('pcbSvg').getScreenCTM().inverse());return {x:q.x,y:q.y};},p);
const toScreen=(page,p)=>page.evaluate(p=>{const q=new DOMPoint(p.x,p.y).matrixTransform(document.getElementById('pcbSvg').getScreenCTM());return {x:q.x,y:q.y};},p);
const viewWidth=page=>page.evaluate(()=>Number(document.getElementById('pcbSvg').getAttribute('viewBox').split(/\s+/)[2]));
const nextFrames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
async function fit(page){await page.locator('#fit').click();await nextFrames(page);return layout(page);}
// Runs an action and checks that the board point at `from` has ended up at `to`.
async function follows(page,where,what,from,to,action){
 const point=await toView(page,from);
 await action();
 const now=await toScreen(page,point),dx=now.x-to.x,dy=now.y-to.y;
 if(!(Math.abs(dx)<=TOL&&Math.abs(dy)<=TOL))failures.push(`${where}: ${what}: the board point under the pointer is ${dx.toFixed(1)}, ${dy.toFixed(1)} px (x, y) from it`);
 return Math.max(Math.abs(dx),Math.abs(dy));
}
async function wheel(page,at,ticks,direction){
 await page.mouse.move(at.x,at.y);
 for(let i=0;i<ticks;i++){
  const width=await viewWidth(page);
  await page.mouse.wheel(0,direction*120);
  await page.waitForFunction(({width,direction})=>{const w=Number(document.getElementById('pcbSvg').getAttribute('viewBox').split(/\s+/)[2]);return direction<0?w<width*.9:w>width*1.1;},{width,direction},{timeout:5000}).catch(()=>{throw new Error('wheel tick '+(i+1)+' did not zoom the view');});
 }
}
async function burst(page,at){
 const before=await viewWidth(page);
 const during=await page.evaluate(at=>{const svg=document.getElementById('pcbSvg');for(let i=0;i<5;i++)svg.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,clientX:at.x,clientY:at.y,bubbles:true,cancelable:true}));return Number(svg.getAttribute('viewBox').split(/\s+/)[2]);},at);
 assert(during===before,'the burst of wheel events was not sent within one frame');
 await nextFrames(page);
 assert(Math.abs(await viewWidth(page)/before-.88**5)<1e-6,'the burst did not zoom by five steps');
}
async function drag(page,from,to){
 await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:3});await page.mouse.up();
 await nextFrames(page);
}
// Two fingers either side of `at` move apart evenly, so the midpoint stays put.
async function pinch(page,at){
 const before=await viewWidth(page);
 await page.evaluate(at=>{
  const svg=document.getElementById('pcbSvg');
  const send=(type,id,x)=>svg.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',isPrimary:id===101,clientX:x,clientY:at.y,bubbles:true,cancelable:true}));
  send('pointerdown',101,at.x-30);send('pointerdown',102,at.x+30);
  for(let d=35;d<=60;d+=5){send('pointermove',101,at.x-d);send('pointermove',102,at.x+d);}
  send('pointerup',101,at.x-60);send('pointerup',102,at.x+60);
 },at);
 await nextFrames(page);
 assert(Math.abs(await viewWidth(page)/before-.5)<1e-6,'the pinch did not zoom to twice the size');
}
async function checkView(page,where){
 let worst=0;const check=async(...args)=>{worst=Math.max(worst,await follows(page,where,...args));};
 let l=await fit(page);const margin=l.margin;
 await check('wheel in',l.near,l.near,()=>wheel(page,l.near,4,-1));
 await check('wheel out',l.near,l.near,()=>wheel(page,l.near,2,1));
 l=await fit(page);
 await check('wheel out from the fitted view',l.far,l.far,()=>wheel(page,l.far,2,1));
 l=await fit(page);
 await check('burst of wheel events',l.far,l.far,()=>burst(page,l.far));
 l=await fit(page);const to={x:l.near.x+110,y:l.near.y+90};
 await check('drag',l.near,to,()=>drag(page,l.near,to));
 l=await fit(page);
 await check('pinch',l.near,l.near,()=>pinch(page,l.near));
 return {view:where,margin:[margin.x,margin.y].map(v=>+v.toFixed(1)),worstPx:+worst.toFixed(3)};
}
// A search selection makes the view the viewer's shape. Changing the window's shape brings margins back.
async function checkResized(page,board){
 await page.setViewportSize(LANDSCAPE);await fit(page);
 const pad=await page.evaluate(()=>{const b=window.PCB_BOARD,side=document.getElementById('sideToggle').dataset.side;return b.pads.find(p=>p.name&&p.name!=='Via'&&b.manifest.layerToSide[p.layer]===side&&document.getElementById(p.id));});
 await page.locator('#search').fill(pad.name);
 await page.locator('#searchResults button[data-dot]').first().click();await nextFrames(page);
 const filled=(await layout(page)).margin;
 assert(Math.max(Math.abs(filled.x),Math.abs(filled.y))<1,board+': a search selection should fill the viewer: '+JSON.stringify(filled));
 await page.setViewportSize(PORTRAIT);await nextFrames(page);
 const l=await layout(page),where=board+' after the window changed shape';
 assert(Math.max(l.margin.x,l.margin.y)>5,where+': expected blank margins');
 await follows(page,where,'wheel in',l.near,l.near,()=>wheel(page,l.near,3,-1));
 const to={x:l.near.x+60,y:l.near.y+80};
 await follows(page,where,'drag',l.near,to,()=>drag(page,l.near,to));
 await page.locator('#search').fill('');
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const page=await(await browser.newContext({viewport:LANDSCAPE})).newPage(),errors=[],views=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(page,60000);
  const registered=await page.evaluate(()=>Array.from(document.querySelectorAll('#boardSelect option')).map(o=>o.value));
  for(const id of boardArg)assert(registered.includes(id),'Unknown board: '+id);
  const boards=boardArg.length?boardArg:registered;
  assert(boards.length>0,'no boards to check');
  for(const id of boards){
   await page.setViewportSize(LANDSCAPE);
   if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);
   const sides=await page.evaluate(()=>Object.keys(window.PCB_BOARD.manifest.sides));
   for(const size of FULL.includes(id)?[LANDSCAPE,PORTRAIT]:[LANDSCAPE]){
    await page.setViewportSize(size);
    for(const side of FULL.includes(id)?[sides[0],sides[sides.length-1]]:[sides[sides.length-1]]){await showSide(page,side);views.push(await checkView(page,`${id} ${side} ${size.width}x${size.height}`));}
   }
   if(FULL.includes(id))await checkResized(page,id);
  }
  for(const id of FULL)assert(registered.includes(id),'Board no longer registered: '+id);
  // Both kinds of margin have been covered: left and right, and above and below. A few boards are nearly the
  // window's shape, so this is asked of the whole run, not of each view.
  if(!boardArg.length)assert(views.some(v=>v.margin[0]>5)&&views.some(v=>v.margin[1]>5),'the views did not cover margins on both axes');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  return {browser:name,views};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
  for(const key of browserArg){const engine=engines[key];assert(engine,'Unknown browser: '+key);results.push(await runBrowser(engine[0],engine[1],base));}
  assert(!failures.length,failures.length+' drift(s):\n'+failures.join('\n'));
  console.log(JSON.stringify({status:'PASS',tests:results},null,1));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('Pointer anchor browser test FAILED:',error.stack||error);process.exitCode=1;});
