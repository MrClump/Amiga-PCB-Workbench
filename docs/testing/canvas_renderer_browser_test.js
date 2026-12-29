'use strict';
// Issue #189: the Canvas 2D renderer (js/canvas-renderer.js) must show and do what the live SVG does.
// Every registered board is opened from disk, with the network off, once with each renderer, and the
// two pages are taken through the same steps. For each board this compares:
// - the picture: every side fitted, in all three colours, with a net selected, with ground selected and
//   Show opposite on, with a hovered net, and zoomed in;
// - the element found under random points on every side, fitted and zoomed;
// - the panel, the tooltip and the view for pads hovered and clicked with a real pointer, and for a
//   click on the bare board;
// - the view after wheel zoom, drag, pinch, Fit, search and a side change;
// - that the moved pictures line up with the view while the board is moving.
// Once for each browser it also checks that the board falls back to SVG when Canvas is unavailable, fails
// in its first drawing or fails later; the Firefox on Android rule; a click between whole pixels; and the
// path reader.
//
// The browsers here have no graphics chip, so this cannot catch the misplaced tiles seen in Firefox on
// Android. The pinch is dispatched events, not a touch screen. One glow round a whole net, instead of one
// for each track, is an agreed difference: selections are compared strictly with the glow turned off in
// both pages, and again, with a wider allowance, with it on.
//
// --part=<n>/<of> checks a share of the boards, so that the parts can be run at the same time; the last
// part has the once-for-each-browser checks. A new board joins a part by itself. --boards=<ids> checks
// only those boards, shared between the parts in the same way, and --no-fallback leaves out the once-for-each-browser checks. --save=<folder>
// keeps the pictures of every view that differs too much.
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chooseColour,pageTools,waitForApp,showSide}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,fallback='')=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+fallback).slice(name.length+3);
const browserArg=option('browsers','chromium,firefox').split(',').filter(Boolean),boardArg=option('boards').split(',').filter(Boolean),saveTo=option('save');
const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
const VIEWPORT={width:1300,height:900},POINTS=300;
// The largest share of the picture, in per cent, that may clearly differ.
// Close up, hardly anything may. In a fitted view tracks are a pixel or two wide, and the browser smooths
// the edges of overlapping tracks one at a time, where Canvas smooths them together: most on the A500,
// whose ground area is 44,000 short strokes.
const LIMITS={close:.05,fitted:.5,selected:2,glow:3,'ground glow':30};
const failures=[];
const check=(ok,message)=>{if(!ok)failures.push(message);return ok;};
const address=query=>pathToFileURL(path.join(root,'index.html')).href+'?'+query;

async function open(context,query,drawing='canvas'){
 const page=await context.newPage(),problems=[];if(drawing==='svg')await page.addInitScript(pageTools,'svg');
 page.on('pageerror',error=>problems.push(String(error)));
 page.on('console',message=>{if(message.type()==='error')problems.push(message.text());});
 page.on('request',request=>{if(!/^(file|data|blob|about):/.test(request.url()))problems.push('network request '+request.url());});
 await page.goto(address(query));await waitForApp(page,60000);
 return Object.assign(page,{problems});
}
// Two animation frames after the board has stopped moving, so that both renderers have finished.
const settle=page=>page.evaluate(()=>new Promise(done=>{
 const wait=()=>document.getElementById('pcbSvg').classList.contains('viewport-moving')?setTimeout(wait,20):requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)));wait();}));
// The glow comes from the stylesheet, so a rule turns it off for both renderers.
const glow=(pages,on)=>both(pages,page=>page.evaluate(on=>{const sheet=new CSSStyleSheet();sheet.replaceSync('.pcb-board-svg.pcb-board-svg.pcb-board-svg *{filter:none!important}');document.adoptedStyleSheets=on?[]:[sheet];renderer?.stylesChanged();},on));
const both=(pages,run)=>Promise.all(pages.map(run));

// The mouse is used in one page at a time: Firefox can send one window's drag to another.
const each=async(pages,run)=>{for(const page of pages)await run(page);};

// The share of pixels that clearly differ: no pixel of the other picture within one pixel of the place
// is close in colour, either way round. That ignores edges smoothed a little differently.
// With `blends`, neither is a pixel whose colour lies between those round the place in the other picture,
// which is an edge covered a little more or less; that is for close views, where shapes are wider than that.
async function compare(judge,a,b,blends=false){
 return judge.evaluate(async({images,blends})=>{
  const read=async data=>{const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0);return {w:image.width,h:image.height,d:c.getImageData(0,0,image.width,image.height).data};};
  const [p,q]=await Promise.all(images.map(read));if(p.w!==q.w||p.h!==q.h)return {percent:100,at:'different sizes'};
  const far=(x,i,y,j)=>Math.abs(x[i]-y[j])>48||Math.abs(x[i+1]-y[j+1])>48||Math.abs(x[i+2]-y[j+2])>48;
  const lonely=(x,y,px,py)=>{const i=(py*p.w+px)*4;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){const nx=px+dx,ny=py+dy;if(nx<0||ny<0||nx>=p.w||ny>=p.h)continue;if(!far(x,i,y,(ny*p.w+nx)*4))return false;}return true;};
  const between=(x,y,px,py)=>{const i=(py*p.w+px)*4;for(let c=0;c<3;c++){let lo=255,hi=0;for(let ny=Math.max(0,py-1);ny<=Math.min(p.h-1,py+1);ny++)for(let nx=Math.max(0,px-1);nx<=Math.min(p.w-1,px+1);nx++){const v=y[(ny*p.w+nx)*4+c];if(v<lo)lo=v;if(v>hi)hi=v;}if(x[i+c]<lo-48||x[i+c]>hi+48)return false;}return true;};
  let count=0,at=null,ink=0;
  for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){const i=(y*p.w+x)*4;if(p.d[i]+p.d[i+1]+p.d[i+2]>30)ink++;if(!far(p.d,i,q.d,i))continue;if((lonely(p.d,q.d,x,y)&&!(blends&&between(p.d,q.d,x,y)))||(lonely(q.d,p.d,x,y)&&!(blends&&between(q.d,p.d,x,y)))){count++;if(!at)at=x+','+y;}}
  return {percent:100*count/(p.w*p.h),at,ink:100*ink/(p.w*p.h)};
 },{images:[a.toString('base64'),b.toString('base64')],blends});
}
// Loupe's own state, read from the page: the view, the side, the panel and the tooltip.
const state=page=>page.evaluate(()=>{const tip=document.getElementById('padTooltip');return {view:[vb.x,vb.y,vb.w,vb.h],side,selected:selectedLine,dot:selectedDot,marked:selectedElements.length,hovered:hoverElements.length,info:document.getElementById('selectedInfo').innerText,pads:document.getElementById('connectedPads').innerText,tip:tip.hidden?'':tip.innerText};});
function sameState(where,[a,b]){
 for(const key of Object.keys(a)){
  if(key==='view'){const worst=Math.max(...a.view.map((v,i)=>Math.abs(v-b.view[i])));check(worst<=a.view[2]*1e-4,`${where}: the view differs: ${a.view} and ${b.view}`);}
  else check(a[key]===b[key],`${where}: ${key} differs: SVG ${JSON.stringify(a[key]).slice(0,160)}, Canvas ${JSON.stringify(b[key]).slice(0,160)}`);
 }
}
// Random points of the viewer, the same in both pages, and what each page finds there. Two answers that
// are not the same are still no difference if either page finds the other's answer one pixel away, which
// is the edge of a shape; or if the shape Canvas finds is above the one the browser reports for the SVG
// and the browser's own geometry says the point is inside it (Firefox misses a few in large areas).
async function samePointer(pages,where,seed){
 const [svgHits,canvasHits]=await both(pages,page=>page.evaluate(({seed,count})=>{
  const svg=document.getElementById('pcbSvg'),box=svg.getBoundingClientRect(),found=[];let n=seed;
  const random=()=>{n=(n*1103515245+12345)%2147483648;return n/2147483648;};
  for(let i=0;i<count;i++){
   const x=Math.round(box.left+4+random()*(box.width-8)),y=Math.round(box.top+4+random()*(box.height-8));
   let el=renderer?renderer.elementAt(x,y):document.elementFromPoint(x,y);
   while(el&&el!==svg&&!el.id)el=el.parentNode;
   found.push([el?el.id:'(none)',x,y]);
  }
  return found;
 },{seed,count:POINTS}));
 const other=svgHits.map((hit,i)=>[hit,canvasHits[i]]).filter(([a,b])=>a[0]!==b[0]);
 const nearby=(page,answers)=>page.evaluate(answers=>answers.map(([id,x,y])=>[-1,0,1].some(dx=>[-1,0,1].some(dy=>{const svg=document.getElementById('pcbSvg');let el=renderer?renderer.elementAt(x+dx,y+dy):document.elementFromPoint(x+dx,y+dy);while(el&&el!==svg&&!el.id)el=el.parentNode;return el?.id===id;}))),answers);
 const inside=await pages[0].evaluate(pairs=>pairs.map(([[under,x,y],[id]])=>{
  const el=document.getElementById(id),below=document.getElementById(under);if(!el?.isPointInFill||!below||!(below.compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)||getComputedStyle(el).fill==='none')return false;
  return el.isPointInFill(new DOMPoint(x,y).matrixTransform(el.getScreenCTM().inverse()));
 }),other);
 const onSvg=await nearby(pages[0],other.map(pair=>pair[1])),onCanvas=await nearby(pages[1],other.map(pair=>pair[0])),edge=other.map((pair,i)=>onSvg[i]||onCanvas[i]||inside[i]);
 const wrong=other.filter((pair,i)=>!edge[i]);
 check(other.length<=POINTS*.03,`${where}: ${other.length} of ${POINTS} points are on an edge that the two place differently`);
 check(!wrong.length,`${where}: ${wrong.length} of ${POINTS} points find another element, first at ${wrong[0]?.[0].slice(1)}: SVG ${wrong[0]?.[0][0]}, Canvas ${wrong[0]?.[1][0]}`);
 return wrong.length;
}
// The pin beside a clicked pad (issue #236) fades by itself after three seconds, which can be between the two pictures.
const hidePin=page=>page.evaluate(()=>hideTracePin());
async function samePicture(judge,pages,name,where,kind){
 await both(pages,settle);await both(pages,hidePin);
 const shots=await both(pages,page=>page.locator('.boardarea').screenshot());
 const result=await compare(judge,shots[0],shots[1],kind==='close');
 check(result.ink>5,`${where}: the picture is almost empty`);
 if(!check(result.percent<=LIMITS[kind],`${where}: ${result.percent.toFixed(2)}% of the picture differs, first at ${result.at}`)&&saveTo){
  fs.mkdirSync(saveTo,{recursive:true});const file=(name+' '+where).replace(/[^\w-]+/g,'_');
  shots.forEach((shot,i)=>fs.writeFileSync(path.join(saveTo,`${file}_${i?'canvas':'svg'}.png`),shot));
 }
 return result.percent;
}
// Where a pad is on screen, from Loupe's own view. The same sum works for both renderers.
const padPosition=(page,id)=>page.evaluate(id=>{const b=viewBounds(artworkBounds(artworkElement(id))),box=document.getElementById('pcbSvg').getBoundingClientRect(),k=viewScale(vb,box);return {x:box.left+box.width/2+(b.x-vb.x-vb.w/2)*k,y:box.top+box.height/2+(b.y-vb.y-vb.h/2)*k};},id);

async function checkBoard(browser,name,board){
 const started=Date.now(),where=text=>`${name} ${board}: ${text}`,worst=Object.fromEntries(Object.keys(LIMITS).map(kind=>[kind,0])),shot=async(judge,pages,text,kind)=>{worst[kind]=Math.max(worst[kind],await samePicture(judge,pages,name,where(text),kind));};
 // Reduced motion holds the pulsing pad still, so that pictures can be compared.
 const context=await browser.newContext({viewport:VIEWPORT,reducedMotion:'reduce'});
 const judge=await context.newPage();await judge.goto('about:blank');await context.setOffline(true);
 const pages=[await open(context,'board='+board,'svg'),await open(context,'board='+board)];
 check(await pages[0].evaluate(()=>renderer===null&&!!document.getElementById('svg_drawbox')),where('the SVG page is not drawn as SVG'));
 if(!check(await pages[1].evaluate(()=>!!renderer&&!document.getElementById('svg_drawbox')),where('Canvas drawing did not start: '+pages[1].problems.join('; ')))){await context.close();return;}
 // One net of a middling size and one pad of it for each side, spread out, and the ground net.
 const plan=await pages[0].evaluate(()=>{
  const sides=Object.keys(BOARD.manifest.sides),result={sides,themes:Object.keys(THEMES),ground:Object.keys(LINE_BY_ID).find(id=>BOARD.isGroundLine(id)&&BOARD.canonicalTraceId(id)===id),pads:{},nets:{}};
  const inside=p=>{const b=document.getElementById(p.id)?.getBBox(),v=readBoardViewBox();return b&&b.x>v.x+60&&b.y>v.y+60&&b.x+b.width<v.x+v.w-60&&b.y+b.height<v.y+v.h-60;};
  for(const key of sides){
   const own=BOARD.pads.filter(p=>p.name!=='Via'&&BOARD.manifest.layerToSide[p.layer]===key&&inside(p));
   const net=own.filter(p=>{const n=(PADS_BY_LINE.get(p.traceId)||[]).length;return n>=6&&n<=60&&!BOARD.isGroundLine(p.traceId)&&!BOARD.isUnconnectedTrace?.(p.traceId);});
   const count=sides.length>2?2:3;
   result.pads[key]=Array.from({length:count},(_,i)=>own[Math.floor((i+.5)*own.length/count)].id);
   result.nets[key]=(net[Math.floor(net.length/2)]||own[0]).id;
  }
  return result;
 });
 let missed=0;await glow(pages,false);
 for(const key of plan.sides){
  await both(pages,page=>showSide(page,key));await both(pages,page=>page.locator('#fit').click());
  for(const theme of plan.themes){
   await both(pages,page=>chooseColour(page,theme));
   await shot(judge,pages,`${key}, fitted, ${theme}`,'fitted');
  }
  // Each quarter of the board, close up.
  for(const [column,row] of [[0,0],[1,0],[0,1],[1,1]]){
   await both(pages,page=>page.evaluate(([column,row])=>{const v=readBoardViewBox();vb={x:v.x+column*v.w/2,y:v.y+row*v.h/2,w:v.w/2,h:v.h/2};setViewBox();},[column,row]));
   await shot(judge,pages,`${key}, quarter ${column+2*row+1}`,'close');
  }
  await both(pages,page=>page.locator('#fit').click());await both(pages,settle);
  missed+=await samePointer(pages,where(`${key}, fitted`),11);
  // The net is also shown in the last colour, white, whose highlight differs most from the others.
  await both(pages,page=>page.evaluate(id=>selectDot(id,false),plan.nets[key]));
  await shot(judge,pages,`${key}, net selected, white`,'selected');
  await both(pages,page=>chooseColour(page,'green'));
  await shot(judge,pages,`${key}, net selected, green`,'selected');
  // Zoomed in on the selected pad, close enough for the board to be drawn by tile.
  await both(pages,page=>page.evaluate(id=>centerOnSvgElement(id,30),plan.nets[key]));
  await shot(judge,pages,`${key}, zoomed in on a selected net`,'selected');
  await glow(pages,true);await shot(judge,pages,`${key}, zoomed in on a selected net, glowing`,'glow');await glow(pages,false);
  missed+=await samePointer(pages,where(`${key}, zoomed in on a selected net`),23);
  await both(pages,page=>page.locator('#clearTrace').click());
  await shot(judge,pages,`${key}, zoomed in`,'close');
  // Real pointer: hover, then click, then click again to clear.
  await both(pages,page=>page.locator('#fit').click());await both(pages,settle);
  for(const pad of plan.pads[key]){
   await both(pages,page=>page.evaluate(id=>{centerOnSvgElement(id,20);},pad));await both(pages,settle);
   const at=await padPosition(pages[0],pad);
   await each(pages,async page=>{await page.mouse.move(at.x-3,at.y-3);await page.mouse.move(at.x,at.y);});
   // The SVG marks a large hovered net in steps, one for each frame.
   await both(pages,page=>page.waitForFunction(()=>!pendingHoverFrame));
   sameState(where(`${key}, hover ${pad}`),await both(pages,state));
   check(await pages[1].evaluate(()=>getComputedStyle(document.getElementById('pcbSvg')).cursor)==='pointer',where(`${key}, hover ${pad}: no hand cursor`));
   if(pad===plan.pads[key][0])await shot(judge,pages,`${key}, hovered net`,'selected');
   await each(pages,page=>page.mouse.click(at.x,at.y));
   const now=await both(pages,state);sameState(where(`${key}, click ${pad}`),now);
   check(now[1].marked>0,where(`${key}, click ${pad}: nothing was selected`));
   await each(pages,page=>page.mouse.click(at.x,at.y));
   sameState(where(`${key}, second click ${pad}`),await both(pages,state));
  }
  await each(pages,page=>page.mouse.move(5,5));
 }
 // Ground on the first and last sides, and any inner ones, with the other sides showing through.
 // With every layer that "Show opposite" can show: three clicks on a board with inner layers, one on the others.
 await both(pages,page=>page.evaluate(()=>{const box=document.getElementById('showOppositeSide');do box.click();while(box.indeterminate||!box.checked);}));
 await both(pages,page=>page.evaluate(id=>traceLine(id),plan.ground));
 for(const key of plan.sides){
  await both(pages,page=>showSide(page,key));await both(pages,page=>page.locator('#fit').click());
  await shot(judge,pages,`${key}, ground with Show opposite`,'selected');
 }
 await both(pages,page=>page.evaluate(()=>document.getElementById('showOppositeSide').click()));
 await shot(judge,pages,`${plan.sides.at(-1)}, ground`,'selected');
 await glow(pages,true);await shot(judge,pages,`${plan.sides.at(-1)}, ground, glowing`,'ground glow');
 // A click on the bare board clears the selection.
 await both(pages,page=>page.locator('#fit').click());await both(pages,settle);
 const bare=await pages[0].evaluate(()=>{const box=document.getElementById('pcbSvg').getBoundingClientRect(),outline=BOARD.manifest.svg.outlineId;for(let y=.02;y<1;y+=.013)for(let x=.02;x<1;x+=.017){const p={x:box.left+box.width*x,y:box.top+box.height*y};let el=document.elementFromPoint(p.x,p.y);while(el&&!el.id)el=el.parentNode;if(el&&(el.id===outline||el.id==='pcbSvg'))return p;}return null;});
 if(bare){await each(pages,page=>page.mouse.click(bare.x,bare.y));const now=await both(pages,state);sameState(where('click on the bare board'),now);check(now[1].selected===null,where('a click on the bare board did not clear the selection'));}
 // The view, after each way of changing it.
 const steps={
  'wheel zoom':async page=>{await page.mouse.move(500,400);for(let i=0;i<4;i++)await page.mouse.wheel(0,-120);await page.waitForFunction(()=>vb.w<readBoardViewBox().w*.62);},
  // After the drag the pointer leaves the board and the panel is reset: a canvas looks up what is under the pointer
  // before the view has moved, so it can light a net that the SVG does not, which changes what the idle panel says.
  drag:async page=>{await page.mouse.move(500,400);await page.mouse.down();await page.mouse.move(380,470,{steps:4});await page.mouse.up();await page.mouse.move(5,5);await page.evaluate(()=>clearTrace());},
  pinch:page=>page.evaluate(()=>{const svg=document.getElementById('pcbSvg'),targets={},send=(type,id,x,y)=>(targets[id]||(targets[id]=document.elementFromPoint(x,y))).dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true}));send('pointerdown',7,400,400);send('pointerdown',8,500,420);send('pointermove',7,340,380);send('pointermove',8,580,460);send('pointerup',7,340,380);send('pointerup',8,580,460);}),
  Fit:page=>page.locator('#fit').click(),
  'zoom button':page=>page.locator('#zoomIn').click(),
  search:async page=>{const pad=await page.evaluate(id=>DOT_MAP.get(id).name,plan.pads[plan.sides[0]][0]);await page.locator('#search').fill(pad);await page.locator('#searchResults button[data-dot]').first().click();},
  'side change':page=>page.locator('#sideToggle').click()
 };
 for(const [step,run] of Object.entries(steps)){await each(pages,run);await both(pages,settle);sameState(where('after '+step),await both(pages,state));}
 await glow(pages,false);await shot(judge,pages,'after every kind of movement','selected');
 // While moving, a board point is where the moved picture shows it.
 const offsets=await pages[1].evaluate(async()=>{
  const frame=()=>new Promise(requestAnimationFrame),svg=document.getElementById('pcbSvg'),box=svg.getBoundingClientRect(),out=[];
  document.getElementById('fit').click();await frame();await frame();
  // The small picture of the whole board is drawn when the browser is idle, which a busy machine delays.
  const ready=()=>{const now=renderer.describe();return now.overviewReady&&!now.waiting&&!svg.classList.contains('viewport-moving');},limit=performance.now()+15000;
  while(!ready()&&performance.now()<limit)await new Promise(done=>setTimeout(done,50));
  if(!ready())return {late:true};
  const fit=()=>{const k=viewScale(vb,box);return {k,x:(box.width-vb.w*k)/2-vb.x*k,y:(box.height-vb.h*k)/2-vb.y*k};},first=fit(),canvases=[...document.querySelectorAll('#svgHost canvas')],draws=renderer.describe().draws;
  for(let i=0;i<4;i++){
   svg.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,clientX:box.left+200,clientY:box.top+150,bubbles:true,cancelable:true}));await frame();await frame();
   const now=fit(),m=new DOMMatrix(getComputedStyle(canvases[1]).transform),x=readBoardViewBox().x+500,y=readBoardViewBox().y+400;
   const drawnAt=new DOMPoint(x*first.k+first.x,y*first.k+first.y).matrixTransform(m);
   out.push(Math.hypot(drawnAt.x-(x*now.k+now.x),drawnAt.y-(y*now.k+now.y)));
   const o=new DOMMatrix(getComputedStyle(canvases[0]).transform),v=readBoardViewBox(),k=canvases[0].width/v.w;
   if(getComputedStyle(canvases[0]).visibility!=='visible')out.push(NaN);
   const small=new DOMPoint((x-v.x)*k,(y-v.y)*k).matrixTransform(o);
   out.push(Math.hypot(small.x-(x*now.k+now.x),small.y-(y*now.k+now.y)));
  }
  return {out,redrawn:renderer.describe().draws-draws};
 });
 if(check(!offsets.late,where('the small picture of the whole board was not ready after 15 seconds'))){
  check(offsets.out.every(d=>d<1.5),where('the moving pictures are out of place by '+offsets.out.map(d=>d.toFixed(2)).join(', ')+' px'));
  check(offsets.redrawn===0,where(`the board was redrawn ${offsets.redrawn} times during a short movement`));
 }
 for(const page of pages)check(!page.problems.length,where('page problems: '+page.problems.join('; ')));
 const about=await pages[1].evaluate(()=>renderer?.describe());
 await context.close();
 console.log(`${name} ${board}: largest picture difference ${Object.entries(worst).map(([kind,percent])=>percent.toFixed(2)+'% '+kind).join(', ')}; ${missed} pointer differences; ${about?.runs} runs, ${((Date.now()-started)/1000).toFixed(0)} s`);
}

// A board that cannot be drawn on a canvas is still a working SVG board.
async function checkFallback(browser,name){
 const breakages={
  'Canvas unavailable':{init:()=>{HTMLCanvasElement.prototype.getContext=()=>null;}},
  'an error in the first drawing':{init:()=>{let calls=0;const stroke=CanvasRenderingContext2D.prototype.stroke;CanvasRenderingContext2D.prototype.stroke=function(...args){if(++calls>3)throw new Error('forced failure');return stroke.apply(this,args);};}},
  'an error after the board is showing':{later:()=>{CanvasRenderingContext2D.prototype.fill=()=>{throw new Error('forced failure');};document.getElementById('zoomIn').click();}}
 };
 await Promise.all(Object.entries(breakages).map(async([what,{init,later}])=>{
  const where=text=>`${name} fallback, ${what}: ${text}`,context=await browser.newContext({viewport:VIEWPORT,reducedMotion:'reduce'});
  const judge=await context.newPage();await judge.goto('about:blank');
  const plain=await open(context,'board=cd32-rev3','svg');if(init)await context.addInitScript(init);
  const page=await open(context,'board=cd32-rev3');
  if(later){check(await page.evaluate(()=>!!renderer),where('Canvas was not in use to begin with'));await page.evaluate(later);await plain.locator('#zoomIn').click();}
  await both([plain,page],settle);
  const after=await page.evaluate(()=>({off:renderer===null,artwork:document.getElementById('svg_drawbox')?.parentNode===document.getElementById('pcbSvg'),canvases:document.querySelectorAll('#svgHost canvas').length,note:document.getElementById('renderingNote').textContent,ticked:document.getElementById('acceleratedRendering').checked,svgs:document.querySelectorAll('body>svg').length,status:document.getElementById('status').textContent}));
  check(after.off&&after.artwork&&after.canvases===0&&after.svgs===0,where('the page was not put back: '+JSON.stringify(after)));
  check(/drawn as SVG/.test(after.status),where('no message: '+after.status));
  check(after.note==='Rendering: SVG (Canvas failed)',where('the Settings menu says: '+after.note));
  // A failure must not change the person's choice, or Canvas would never be tried again.
  check(after.ticked&&await page.evaluate(async()=>(await window.PCBStorage.getPreference('acceleratedRendering',null))===null),where('the saved choice was changed'));
  // The message takes room from the board, so it goes before the pictures are compared.
  await page.evaluate(()=>{document.getElementById('status').textContent='';});
  const pages=[plain,page],pad=await plain.evaluate(()=>BOARD.pads.find(p=>p.name!=='Via'&&BOARD.manifest.layerToSide[p.layer]===side&&(PADS_BY_LINE.get(p.traceId)||[]).length>6).id);
  await both(pages,p=>p.evaluate(id=>centerOnSvgElement(id,20),pad));await both(pages,settle);
  const at=await padPosition(plain,pad);await each(pages,p=>p.mouse.click(at.x,at.y));
  const now=await both(pages,state);sameState(where('click'),now);check(now[1].marked>0,where('a click selected nothing'));
  const shots=await both(pages,async p=>{await settle(p);await hidePin(p);return p.locator('#svgHost').screenshot();}),result=await compare(judge,...shots);
  check(result.percent<.05,where(`${result.percent.toFixed(2)}% of the picture differs from the SVG`));
  await context.close();
 }));
}
async function checkRules(browser,name){
 const context=await browser.newContext({viewport:VIEWPORT}),page=await open(context,'board=cd32-rev3');
 const result=await page.evaluate(async()=>{
  const {isFirefoxOnAndroid:android,readPath}=window.PCBCanvasRenderer,frame=()=>new Promise(requestAnimationFrame);
  const agents=[['Mozilla/5.0 (Android 15; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0',5,true],['Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0',5,true],['Mozilla/5.0 (X11; Linux x86_64; rv:162.0) Gecko/20100101 Firefox/162.0',0,false],['Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:162.0) Gecko/20100101 Firefox/162.0',10,false],['Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/161.0.0.0 Safari/537.36',5,false]];
  const out={agents:agents.filter(([userAgent,maxTouchPoints,expected])=>android({userAgent,maxTouchPoints})!==expected).map(a=>a[0]),paths:[]};
  // Bounds against the browser's own, for every command the reader knows apart from curves.
  const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');document.body.appendChild(svg);
  for(const d of ['M10 10L20 30','m10 10 5 5-3 8','M1,2l3-4h5v6H2V1z','m5 5h10v10h-10zl-3-3','M0 0A10 5 30 0 1 20 10','M0 0a10 10 0 1 0 5 5','m1575 7a7.7392 7.7392 0 0 0-15.478 0 7.7392 7.7392 0 0 0 15.478 0','M0 0a5 5 0 01 5 5','M.5.5-1-1','M1e1 2E+1L3e-1 4']){
   const el=document.createElementNS(ns,'path'),r=readPath(d);el.setAttribute('d',d);svg.appendChild(el);const b=el.getBBox();
   if(!r.join||Math.max(Math.abs(b.x-r.box[0]),Math.abs(b.y-r.box[1]),Math.abs(b.x+b.width-r.box[2]),Math.abs(b.y+b.height-r.box[3]))>.05)out.paths.push(d);
   // Joined after another path, it is still the same shape.
   const alone=el.getTotalLength();el.setAttribute('d','M500 500L501 500 '+r.join);if(Math.abs(el.getTotalLength()-alone-1)>.05)out.paths.push('joined '+d);
  }
  for(const d of ['m141.28.075.58h8.631','M10','L5 5','M0 0L1 1x','M0 0a5 5 0 2 0 1 1',''])if(readPath(d).join)out.paths.push('accepted '+d);
  svg.remove();
  // Without reduced motion, the pad clicked pulses: a copy of it is a live element over the canvas.
  const pad=BOARD.pads.find(p=>p.name!=='Via'&&BOARD.manifest.layerToSide[p.layer]===side);selectDot(pad.id,true);await frame();await frame();
  const copy=document.querySelector('#svgHost div .origin-pulse');out.pulse=copy?getComputedStyle(copy).animationName:'no pulsing copy';
  const box=copy?.getBoundingClientRect(),host=document.getElementById('svgHost').getBoundingClientRect();out.pulseOffset=box?Math.hypot(box.x+box.width/2-host.x-host.width/2,box.y+box.height/2-host.y-host.height/2):-1;
  clearTrace();await frame();await frame();out.pulseGone=!document.querySelector('#svgHost div .origin-pulse');
  out.drawnBy=renderer.describe().drawnBy;out.note=document.getElementById('renderingNote').textContent;
  return out;
 });
 check(!result.agents.length,`${name}: Firefox on Android is recognised wrongly for ${result.agents.join('; ')}`);
 check(!result.paths.length,`${name}: the path reader is wrong for ${result.paths.join('; ')}`);
 check(result.pulse==='originTargetPulse'&&result.pulseOffset<3&&result.pulseGone,`${name}: the pulsing pad is wrong: ${JSON.stringify(result)}`);
 check(result.drawnBy==='graphics',`${name}: a desktop browser draws on the ${result.drawnBy}`);
 check(result.note==='Rendering: Canvas, GPU (default)',`${name}: the Settings menu says ${result.note}`);
 // A click is reported at whole pixels, which can miss a thin track that the pointer is on. Firefox reports
 // every position at whole pixels, so there is nothing to tell apart there.
 if(name==='Chromium'){
  const at=await page.evaluate(()=>{
   fitBoard();const area=document.getElementById('pcbSvg').getBoundingClientRect();
   for(let i=0;i<40000;i++){const x=area.left+area.width*(.2+.6*((i*.61803)%1))+.9,y=area.top+area.height*(.2+.6*((i*.75488)%1))+.9,on=renderer.elementAt(x,y);if(on&&ELEMENT_TO_LINE.has(on.id)&&!DOT_MAP.has(on.id)&&renderer.elementAt(Math.floor(x),Math.floor(y))!==on)return {x,y,id:on.id};}
   return null;});
  if(check(at,'no thin track to click')){await page.mouse.click(at.x,at.y);check(await page.evaluate(id=>renderer.element(id).classList.contains('net-selected'),at.id),name+': a click between whole pixels missed the track under it');}
 }
 check(!page.problems.length,`${name}: page problems: ${page.problems.join('; ')}`);
 await context.close();
 // A browser that calls itself Firefox on Android draws on the processor, and says so.
 const phone=await browser.newContext({viewport:VIEWPORT,userAgent:'Mozilla/5.0 (Android 16; Mobile; rv:162.0) Gecko/162.0 Firefox/162.0'}),android=await open(phone,'board=cd32-rev3');
 const seen=await android.evaluate(()=>({by:renderer?.describe().drawnBy,note:document.getElementById('renderingNote').textContent}));
 check(seen.by==='processor'&&seen.note==='Rendering: Canvas, CPU (Firefox on Android)',`${name}: Firefox on Android is drawn wrongly: ${JSON.stringify(seen)}`);
 check(!android.problems.length,`${name}: page problems on Android: ${android.problems.join('; ')}`);
 await phone.close();
}
(async()=>{
 global.window={};require(path.join(root,'js/board-registry.js'));
 const boards=window.PCB_BOARD_REGISTRY.map(board=>board.id);
 const [part,parts]=option('part','1/1').split('/').map(Number);if(!(part>=1&&part<=parts))throw new Error('Malformed --part');
 const chosen=(boardArg.length?boardArg:boards).filter((id,i)=>i%parts===part-1);
 for(const id of boardArg)if(!boards.includes(id))throw new Error('Unknown board: '+id);
 for(const key of browserArg){
  const engine=engines[key];if(!engine)throw new Error('Unknown browser: '+key);
  const [name,type]=engine,browser=await type.launch();
  try{
   if(part===parts&&!process.argv.includes('--no-fallback')){await checkFallback(browser,name);await checkRules(browser,name);}
   if(!process.argv.includes('--no-boards'))for(const board of chosen)await checkBoard(browser,name,board);
  }finally{await browser.close();}
 }
 if(failures.length){console.error(`FAIL: ${failures.length} difference(s)\n- `+failures.join('\n- '));process.exit(1);}
 console.log('Canvas renderer comparison: PASS');
})().catch(error=>{console.error(error.stack||error);if(failures.length)console.error('Before that:\n- '+failures.join('\n- '));process.exit(1);});
