'use strict';
// Issue #73 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the v0.19.00 release and on the new version, both opened from disk, and prints one
// Pass / Fail / Not automatable result per check and version. A pass means that version did what the
// sheet's expected column for that version says, so a pass for the release shows the bug. The sheet's
// Automated columns are filled from this output, never by judgement. Each check carries its own sheet
// wording, so the sheet and the walk cannot drift apart: --json writes them out.
//
// "Off" is how far, in screen pixels (x, y), the pad's centre ends up from where it should be: at the
// pointer. The browser rounds the pointer to a whole pixel, so it starts up to half a pixel from the
// centre, and zooming enlarges that distance with everything else; "off" allows for exactly that. The
// mouse steps are real mouse input. The pinch is Chromium's own touch input on an emulated touch
// screen, which is not a real tablet.
//
// Usage: node docs/testing/issue_73_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--json=<file>] [--control]
// --control puts the release in the new version's slot, to show that the checks tell the versions apart.
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');
const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice('--json='.length);
if(!args[0]){console.error('Usage: node docs/testing/issue_73_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const control=process.argv.includes('--control');
const versions={release:path.resolve(args[0]),new:path.resolve(control?args[0]:(args[1]||'.'))};
const WIDE={width:1920,height:1000},NARROW={width:1100,height:1000},AT_ONCE=4;

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const view=page=>page.evaluate(()=>document.getElementById('pcbSvg').getAttribute('viewBox').split(/\s+/).map(Number));
// A pad's centre on screen, and the ID of the topmost element at a point.
const centre=(page,id)=>page.evaluate(id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};},id);
const topmost=(page,p)=>page.evaluate(p=>{let e=document.elementFromPoint(p.x,p.y);while(e&&!e.id)e=e.parentNode;return e?.id||null;},p);
async function open(page,board,side='TOP'){
 if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==board)await switchBoard(page,board);
 await showSide(page,side);await page.locator('#fit').click();await frames(page);
}
// Point at the pad's centre and check that the tooltip names it, as the sheet tells the owner to.
async function pointAt(page,id,label){
 const c=await centre(page,id),p={x:Math.round(c.x),y:Math.round(c.y)};p.start={x:c.x-p.x,y:c.y-p.y,width:(await view(page))[2]};await page.mouse.move(p.x,p.y);
 await page.waitForFunction(label=>{const t=document.getElementById('padTooltip');return t&&t.getClientRects().length&&t.innerText.startsWith(label);},label,{timeout:5000}).catch(()=>{throw new Error('the tooltip does not say '+label);});
 return p;
}
async function scroll(page,ticks,direction){
 for(let i=0;i<ticks;i++){
  const w=(await view(page))[2];await page.mouse.wheel(0,direction*120);
  await page.waitForFunction(({w,direction})=>{const n=Number(document.getElementById('pcbSvg').getAttribute('viewBox').split(/\s+/)[2]);return direction<0?n<w*.9:n>w*1.1;},{w,direction},{timeout:5000});
 }
 await frames(page);
}
async function dragTo(page,from,to){await page.mouse.move(from.x,from.y);await page.mouse.down();await page.mouse.move(to.x,to.y,{steps:8});await page.mouse.up();await frames(page);}
async function off(page,id,pointer,start=pointer.start){const c=await centre(page,id),k=start?start.width/(await view(page))[2]:0;return {x:c.x-pointer.x-(start?start.x*k:0),y:c.y-pointer.y-(start?start.y*k:0),under:await topmost(page,pointer)===id};}
const fmt=o=>`off ${o.x.toFixed(1)}, ${o.y.toFixed(1)} px; pad under the pointer: ${o.under}`;
const onIt=o=>Math.abs(o.x)<=1&&Math.abs(o.y)<=1&&o.under;
// The release's fault: a clear drift on the axis with the margins, and none on the other.
const drifted=(o,axis,sign)=>o[axis]*sign>=15&&Math.abs(o[axis==='x'?'y':'x'])<=1&&!o.under;
const judge=(v,o,axis,sign)=>({pass:v==='release'?drifted(o,axis,sign):onIt(o),detail:fmt(o)});
const wheelCheck=(board,side,id,label,ticks,direction,axis,sign,size=WIDE)=>async(page,v)=>{
 await page.setViewportSize(size);await open(page,board,side);
 const p=await pointAt(page,id,label);await scroll(page,ticks,direction);
 return judge(v,await off(page,id,p),axis,sign);
};
const dragCheck=(board,id,label,dx,dy,axis)=>async(page,v)=>{
 await open(page,board);const p=await pointAt(page,id,label),to={x:p.x+dx,y:p.y+dy};await dragTo(page,p,to);
 return judge(v,await off(page,id,to,p.start),axis,-1);
};
// Search for CN6, pick pin 26 and drag it from the middle towards the top left.
async function searchAndDrag(page){
 await open(page,'a1200-rev1d1');await page.locator('#search').fill('CN6');
 await page.locator('#searchResults button[data-dot="click_TOP_5699"]').click();await frames(page);
 const p=await centre(page,'click_TOP_5699'),to={x:p.x-300,y:p.y-250};await dragTo(page,p,to);
 return {to,drag:await off(page,'click_TOP_5699',to)};
}
const SAME='The same as v0.19.00.';
const MAX='In a maximised browser window on a desktop screen, ';
const other=(n,board,label,id,pad)=>({id:n,name:`${label}: wheel zoom near the top edge`,
 steps:`Make the browser window about 1100 pixels wide and 1000 tall. Choose ${label}, show the Top side and press Fit. Point at ${pad} (${id}), one of the large pads near the top edge of the board; the tooltip names it. Without moving the mouse, scroll 6 steps to zoom in.`,
 release:'The pad slides up, away from the pointer.',new:'The pad stays under the pointer.',
 run:wheelCheck(board,'TOP',id,pad.replace(' pin ',' · Pin '),6,-1,'y',-1,NARROW)});

const checks=[
 {id:1,yourCheck:true,name:'Amiga 1200: wheel zoom near the top edge (reported case)',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Point at CN6 pin 26 (click_TOP_5699), a large round pad near the middle of the top edge; the tooltip says "CN6 · Pin 26". Without moving the mouse, scroll 6 steps to zoom in.',
  release:'The pad slides up, away from the pointer.',new:'The pad stays under the pointer.',
  run:wheelCheck('a1200-rev1d1','TOP','click_TOP_5699','CN6 · Pin 26',6,-1,'y',-1)},
 {id:2,yourCheck:true,name:'Amiga 1200: drag down',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Point at CN6 pin 26 (click_TOP_5699), near the middle of the top edge; the tooltip names it. Hold the left mouse button, drag straight down about a third of the screen, and stop before letting go.',
  release:'The pad lags behind: it is above the pointer when you stop.',new:'The pad is still under the pointer when you stop.',
  run:dragCheck('a1200-rev1d1','click_TOP_5699','CN6 · Pin 26',0,300,'y')},
 {id:3,name:'Amiga 1200: wheel zoom out',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Point at CN6 pin 26 (click_TOP_5699), near the middle of the top edge. Without moving the mouse, scroll 4 steps to zoom out.',
  release:'The pad slides down, away from the pointer.',new:'The pad stays under the pointer.',
  run:wheelCheck('a1200-rev1d1','TOP','click_TOP_5699','CN6 · Pin 26',4,1,'y',1)},
 {id:4,name:'Amiga 1200, Bottom side: wheel zoom near the top edge',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Bottom side (it is mirrored) and press Fit. Point at CN6 pin 26 (click_BOT_12914), near the middle of the top edge; the tooltip names it. Without moving the mouse, scroll 6 steps to zoom in.',
  release:'The pad slides up, away from the pointer.',new:'The pad stays under the pointer.',
  run:wheelCheck('a1200-rev1d1','BOT','click_BOT_12914','CN6 · Pin 26',6,-1,'y',-1)},
 {id:5,name:'Amiga 1200: wheel zoom at the left edge, halfway down (control)',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Point at C821 pin 1 (click_TOP_6790), a small pad at the left edge about halfway down; the tooltip says "C821 · Pin 1 (+) · 47µF". Without moving the mouse, scroll 6 steps to zoom in.',
  release:'The pad stays within a few pixels of the pointer: there is no blank margin at the sides, and halfway down the drift is close to nothing.',new:'The pad stays under the pointer.',
  run:async(page,v)=>{await open(page,'a1200-rev1d1');const p=await pointAt(page,'click_TOP_6790','C821 · Pin 1');await scroll(page,6,-1);const o=await off(page,'click_TOP_6790',p);
   return {pass:v==='release'?Math.abs(o.x)<=1&&Math.abs(o.y)<=8:onIt(o),detail:fmt(o)};}},
 {id:6,yourCheck:true,name:'Amiga 2000 Remake: wheel zoom near the left edge',
  steps:MAX+'choose Amiga 2000 Remake Rev 1.7, show the Top side and press Fit. Point at CN704 pin D1 (click_TOP_91087), a small pad at the top of the slot connector nearest the left edge; the tooltip says "CN704 · Pin pin D1". Without moving the mouse, scroll 6 steps to zoom in.',
  release:'The pad slides left, away from the pointer.',new:'The pad stays under the pointer.',
  run:wheelCheck('a2000-rev6a','TOP','click_TOP_91087','CN704 · Pin pin D1',6,-1,'x',-1)},
 {id:7,name:'Amiga 2000 Remake: drag sideways',
  steps:MAX+'choose Amiga 2000 Remake Rev 1.7, show the Top side and press Fit. Point at CN704 pin D1 (click_TOP_91087), at the top of the slot connector nearest the left edge. Hold the left mouse button, drag straight to the right about a quarter of the screen, and stop before letting go.',
  release:'The pad lags behind: it is to the left of the pointer when you stop.',new:'The pad is still under the pointer when you stop.',
  run:dragCheck('a2000-rev6a','click_TOP_91087','CN704 · Pin pin D1',400,0,'x')},
 other(8,'a600-rev2a','Amiga 600 Rev 2A','click_TOP_4127','CN7 pin 26'),
 other(9,'a500-rev8a','Amiga 500 Rev 8A','click_TOP_3353','CN6 pin 27'),
 other(10,'cd32-rev3','CD32 Rev 3','click_TOP_3656','CN8 pin 7'),
 other(11,'cd32-rev4-1','CD32 Rev 4.1','click_TOP_3754','CN8 pin 7'),
 {id:12,name:'After choosing a pad from search (control)',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Type CN6 in the search box and click the result for pin 26 (click_TOP_5699); the view zooms in on it. Drag that pad towards the top left of the board area. Then, with the pointer on it, scroll 4 steps to zoom in.',
  release:'The pad stays under the pointer during the drag and the zoom: the view fills the board area, so there are no margins.',new:SAME,
  run:async page=>{const {to,drag}=await searchAndDrag(page);await scroll(page,4,-1);const o=await off(page,'click_TOP_5699',to);return {pass:onIt(drag)&&onIt(o),detail:`after the drag ${fmt(drag)}; after the zoom ${fmt(o)}`};}},
 {id:13,name:'After the window changes shape',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Type CN6 in the search box, click the result for pin 26 (click_TOP_5699) and drag that pad towards the top left of the board area. Then make the window about 1100 pixels wide, keeping its height. Point at the middle of the pad again and scroll 4 steps to zoom in.',
  release:'The pad slides up: the pointer is no longer at its middle, though it may still be on the pad, which is large by now.',new:'The pointer stays at the middle of the pad.',
  run:async(page,v)=>{await searchAndDrag(page);await page.setViewportSize(NARROW);await frames(page);const p=await pointAt(page,'click_TOP_5699','CN6 · Pin 26');await scroll(page,4,-1);const o=await off(page,'click_TOP_5699',p);return {pass:v==='release'?o.y<=-15&&Math.abs(o.x)<=1:onIt(o),detail:fmt(o)};}},
 {id:14,name:'Zoom buttons and Fit (control)',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Press Zoom in (the magnifier with +) twice, then Fit.',
  release:'Each press zooms in on the middle of the view. Fit shows the whole board again.',new:SAME,
  run:async page=>{await open(page,'a1200-rev1d1');const a=await view(page);await page.locator('#zoomIn').click();await page.locator('#zoomIn').click();await frames(page);const b=await view(page);await page.locator('#fit').click();await frames(page);const c=await view(page);
   const mid=v=>[v[0]+v[2]/2,v[1]+v[3]/2],same=mid(a).every((x,i)=>Math.abs(x-mid(b)[i])<.01);
   return {pass:same&&b[2]<a[2]&&a.every((x,i)=>Math.abs(x-c[i])<.01),detail:`middle unchanged ${same}; view width ${a[2]} -> ${b[2].toFixed(1)} -> ${c[2]}`};}},
 {id:15,name:'Reload keeps the view (control)',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Point at the board, scroll 4 steps to zoom in, wait two seconds, then press F5.',
  release:'After the reload the board is zoomed in at the same place as before.',new:SAME,
  run:async page=>{await open(page,'a1200-rev1d1');await pointAt(page,'click_TOP_5699','CN6 · Pin 26');await scroll(page,4,-1);await page.waitForTimeout(2000);const a=await view(page);await page.reload();await waitForApp(page,60000);await frames(page);const b=await view(page);
   return {pass:a.every((x,i)=>Math.abs(x-b[i])<.01),detail:`view ${a.map(x=>x.toFixed(2)).join(' ')} -> ${b.map(x=>x.toFixed(2)).join(' ')}`};}},
 {id:16,name:'Clicking still selects after a drag and a zoom (control)',
  steps:MAX+'choose Amiga 1200 Rev 1D.1, show the Top side and press Fit. Drag the board down a little, scroll 4 steps to zoom in, then click CN6 pin 26 (click_TOP_5699). Look at the connection details in the side panel.',
  release:'The drag selects nothing. The click selects the pad, and the side panel names CN6.',new:SAME,
  run:async page=>{await open(page,'a1200-rev1d1');const p=await pointAt(page,'click_TOP_5699','CN6 · Pin 26');await dragTo(page,p,{x:p.x,y:p.y+100});const info=()=>page.evaluate(()=>document.getElementById('selectedInfo').innerText);
   const afterDrag=await info();await scroll(page,4,-1);const q=await centre(page,'click_TOP_5699');await page.mouse.click(q.x,q.y);await page.waitForFunction(()=>/CN6/.test(document.getElementById('selectedInfo').innerText),null,{timeout:10000}).catch(()=>{});
   const afterClick=await info();return {pass:!/CN6/.test(afterDrag)&&/CN6/.test(afterClick),detail:`panel names CN6 after the drag ${/CN6/.test(afterDrag)}, after the click ${/CN6/.test(afterClick)}`};}},
 {id:17,name:'Amiga 2000 EATX: wheel zoom (new board)',
  steps:'Make the browser window about 1100 pixels wide and 1000 tall. Open the board menu. If Amiga 2000 EATX Rev 3.1 is listed, choose it, show the Top side and press Fit. Point at a feature near the top edge of the board and, without moving the mouse, scroll 6 steps to zoom in.',
  release:'The board is not in the menu: it was added after this release.',new:'The feature stays under the pointer.',
  run:async(page,v)=>{const listed=await page.evaluate(()=>[...document.querySelectorAll('#boardSelect option')].some(o=>o.value==='a2000-eatx-r31'));if(v==='release'||!listed)return {pass:v==='release'&&!listed,detail:'board listed '+listed};
   await page.setViewportSize(NARROW);await open(page,'a2000-eatx-r31');
   const spot=await page.evaluate(()=>{const m=document.getElementById('pcbSvg').getScreenCTM(),v=window.PCB_BOARD.manifest.viewBox,q=new DOMPoint(+v.x+v.width*.4,+v.y+v.height*.1).matrixTransform(m);return {x:Math.round(q.x),y:Math.round(q.y)};});
   const map=(p,inverse)=>page.evaluate(({p,inverse})=>{const m=document.getElementById('pcbSvg').getScreenCTM(),q=new DOMPoint(p.x,p.y).matrixTransform(inverse?m.inverse():m);return {x:q.x,y:q.y};},{p,inverse});
   const point=await map(spot,true);await page.mouse.move(spot.x,spot.y);await scroll(page,6,-1);const now=await map(point,false),dx=now.x-spot.x,dy=now.y-spot.y;
   return {pass:Math.abs(dx)<=1&&Math.abs(dy)<=1,detail:`board point off ${dx.toFixed(1)}, ${dy.toFixed(1)} px`};}},
 {id:18,yourCheck:true,touch:true,name:'Tablet: two-finger pinch near the top edge',
  steps:'On a tablet, choose Amiga 1200 Rev 1D.1, show the Top side and tap Fit. Hold the tablet so that there is black above and below the board. Put two fingers close together, one each side of CN6 pin 26 (click_TOP_5699), a large round pad near the middle of the top edge. Spread both fingers apart evenly, so the point midway between them stays still.',
  release:'The pad slides up, away from the point midway between your fingers.',new:'The pad stays midway between your fingers.',
  run:async(page,v)=>{await open(page,'a1200-rev1d1');const p=await centre(page,'click_TOP_5699'),cdp=await page.context().newCDPSession(page),w=(await view(page))[2];
   const send=(type,d)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:d?[{x:p.x-d,y:p.y,id:1},{x:p.x+d,y:p.y,id:2}]:[]});
   await send('touchStart',40);for(let d=45;d<=80;d+=5)await send('touchMove',d);await send('touchEnd',0);await frames(page);
   const zoomed=w/(await view(page))[2],o=await off(page,'click_TOP_5699',p),r=judge(v,o,'y',-1);return {pass:r.pass&&Math.abs(zoomed-2)<.01,detail:`zoomed ${zoomed.toFixed(2)} times; ${r.detail}`};}},
];

(async()=>{
 const browser=await chromium.launch({headless:true}),results=[],jobs=[];
 for(const [version,root] of Object.entries(versions))for(const check of checks)jobs.push({version,root,check});
 let next=0;
 const worker=async()=>{while(next<jobs.length){
  const {version,root,check}=jobs[next++];let r;
  const context=await browser.newContext({viewport:WIDE,hasTouch:Boolean(check.touch)}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  try{await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};}
  catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
  finally{await context.close();}
  results.push({id:check.id,version,result:r.pass?'Pass':'Fail',detail:r.detail});
 }};
 try{await Promise.all(Array.from({length:AT_ONCE},worker));}finally{await browser.close();}
 results.sort((a,b)=>a.id-b.id||(a.version==='release'?-1:1));
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.result} — ${r.detail}`);
 const failed=results.filter(r=>r.result==='Fail').length;
 console.log(`Chromium ${browser.version()}: ${results.length} results, ${failed} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),browser:'Chromium '+browser.version(),control,checks:checks.map(({run,...c})=>c),results},null,1));
 if(failed&&!control)process.exitCode=1;
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
