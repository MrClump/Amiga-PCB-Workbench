'use strict';
// Issue #197 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one Pass / Fail result
// per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_197_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// Sizes are the browser's own: the board's fit area on screen, from getScreenCTM(). The phone checks use
// an emulated touch screen. Fullscreen cannot be tested without a screen, so it is Not automatable.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_197_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as v0.19.00.';
const DESKTOP={width:1400,height:900},PHONE={width:412,height:915};

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
// The board's fit area on screen: its width, how far its middle is from the viewer's, and whether it is all in view.
const look=async page=>{await frames(page);return page.evaluate(()=>{
 const m=testArt.matrix(),v=window.PCB_BOARD.manifest.viewBox,r=document.getElementById('pcbSvg').getBoundingClientRect();
 const a=new DOMPoint(v.x,v.y).matrixTransform(m),b=new DOMPoint(v.x+v.width,v.y+v.height).matrixTransform(m);
 return {width:b.x-a.x,room:{width:r.width,height:r.height,x:r.left,y:r.top},off:Math.hypot((a.x+b.x)/2-r.left-r.width/2,(a.y+b.y)/2-r.top-r.height/2),
  full:Math.min(r.width/(b.x-a.x),r.height/(b.y-a.y)),all:a.x>r.left-1&&a.y>r.top-1&&b.x<r.right+1&&b.y<r.bottom+1};
});};
const px=v=>Math.round(v.width)+' px wide',near=(a,b)=>Math.abs(a/b-1)<.002;
// The whole board, as large as fits and in the middle: what Fit shows.
const fitted=v=>near(v.full,1)&&v.off<1&&v.all;
const board=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);await showSide(page,'TOP');await page.locator('#fit').click();return look(page);};
const at=(v,x,y)=>({x:Math.round(v.room.x+v.room.width*x),y:Math.round(v.room.y+v.room.height*y)});
const wheel=async(page,ticks,direction)=>{for(let i=0;i<ticks;i++){await page.mouse.wheel(0,direction*120);await page.waitForTimeout(40);}};
async function pinch(page,v,from,to){
 const cdp=await page.context().newCDPSession(page),c=at(v,.5,.5),send=(type,d)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:d===null?[]:[{x:c.x-d,y:c.y,id:1},{x:c.x+d,y:c.y,id:2}]});
 await send('touchStart',from);for(let i=1;i<=10;i++)await send('touchMove',from+(to-from)*i/10);await send('touchEnd',null);
}

const checks=[
 {id:1,name:'Zooming out stops at the whole board (the reported case)',yourCheck:true,
  steps:'Choose CD32 — Rev 3 and click Fit. Click Zoom out 10 times.',
  release:'The board gets smaller with every click, until it is tiny in the middle of a black screen.',branch:'Nothing changes: the board stays as large as fits.',
  async run(page,version){const a=await board(page,'cd32-rev3');for(let i=0;i<10;i++)await page.locator('#zoomOut').click();const b=await look(page);
   return {pass:version==='release'?b.width<a.width*.15:fitted(b)&&near(a.width,b.width),detail:`${px(a)} after Fit, ${px(b)} after 10 clicks`};}},
 {id:2,name:'Zooming out with the mouse wheel from a corner',yourCheck:true,
  steps:'Choose Amiga 1200 — Rev 1D.1 and click Fit. Put the pointer near the board\'s top left corner and roll the wheel to zoom in 10 steps. Drag the board down and to the right, so that the corner is near the middle of the screen. Then put the pointer near the bottom right of the board area and roll the wheel back slowly, 30 steps, watching the board.',
  release:'The board shrinks to a tiny shape, off to one side of the middle.',branch:'The board slides back towards the middle as it shrinks, with no sudden jump. It stops when the whole board is in view, in the middle, as after Fit.',
  async run(page,version){const a=await board(page,'a1200-rev1d1'),near1=at(a,.08,.3),far=at(a,.85,.85),mid=at(a,.5,.5);
   await page.mouse.move(near1.x,near1.y);await wheel(page,10,-1);await page.mouse.down();await page.mouse.move(mid.x,mid.y,{steps:5});await page.mouse.up();
   await page.mouse.move(far.x,far.y);await wheel(page,30,1);const b=await look(page);
   return {pass:version==='release'?b.width<a.width*.2&&b.off>50:fitted(b),detail:`${px(a)} after Fit, ${px(b)} at the end, ${Math.round(b.off)} px off the middle`};}},
 {id:3,name:'Pinch on a phone or tablet stops at the whole board',yourCheck:true,viewport:PHONE,touch:true,
  steps:'On your phone or tablet, open each version (see Setup), wait for the board and tap Fit. Pinch two fingers together on the board, twice.',
  release:'The board shrinks to a small shape.',branch:'The board stays as large as fits.',
  async run(page,version){await page.locator('#fit').click();const a=await look(page);for(let i=0;i<2;i++)await pinch(page,a,150,50);const b=await look(page);
   return {pass:version==='release'?b.width<a.width*.2:fitted(b)&&near(a.width,b.width),detail:`${px(a)} after Fit, ${px(b)} after two pinches`};}},
 {id:4,name:'Turning a phone or tablet keeps the zoom',yourCheck:true,viewport:PHONE,touch:true,
  steps:'On your phone or tablet, open each version, hold it upright, wait for the board and tap Fit. Turn it on its side, and look at the size of the board. Turn it upright again.',
  release:'The board changes size to fit the new shape of the screen, and changes back when you turn it upright.',branch:'The board stays the same size on screen, with the same part in the middle. On its side, some of the board may be out of view, or there may be space round it. Upright again, it looks as it did to begin with.',
  async run(page,version){await page.locator('#fit').click();const a=await look(page);await page.setViewportSize({width:PHONE.height,height:PHONE.width});const b=await look(page);await page.setViewportSize(PHONE);const c=await look(page);
   return {pass:near(a.width,c.width)&&fitted(c)&&(version==='release'?!near(a.width,b.width):near(a.width,b.width)&&b.off<1),detail:`${px(a)} upright, ${px(b)} on its side, ${px(c)} upright again`};}},
 {id:5,name:'Resizing the window keeps the zoom',yourCheck:true,
  steps:'In a maximised window, choose CD32 — Rev 3 and click Fit. Click the window\'s Restore Down button and drag the edges until the window is about half as wide as the screen.',
  release:'The board shrinks with the window, so all of it stays in view.',branch:'The board stays the same size on screen, with the same part in the middle, and its left and right sides go out of view.',
  async run(page,version){const a=await board(page,'cd32-rev3');await page.setViewportSize({width:DESKTOP.width/2,height:850});const b=await look(page);
   return {pass:version==='release'?b.width<a.width*.9&&b.all:near(a.width,b.width)&&!b.all&&b.off<1,detail:`${px(a)} before, ${px(b)} after; all in view: ${b.all}`};}},
 {id:6,name:'Going fullscreen keeps the zoom',yourCheck:true,automatic:false,
  steps:'Choose CD32 — Rev 3 and click Fit. Click the Fullscreen button, look at the size of the board, then click the button again.',
  release:'The board grows to fit the larger area, and shrinks back afterwards.',branch:'The board stays the same size on screen, with more space round it. Afterwards it looks as it did to begin with.'},
 {id:7,name:'Zooming out in a window that has grown',
  steps:'In a window about half as wide as the screen, choose CD32 — Rev 3 and click Fit. Maximise the window. Click Zoom out 3 times, then click Fit.',
  release:'The board grows with the window. Zoom out makes it smaller. Fit makes it as large as fits.',branch:'The board stays the same size when the window grows, and Zoom out does not change it. Fit makes it as large as fits.',
  viewport:{width:DESKTOP.width/2,height:850},
  async run(page,version){const a=await board(page,'cd32-rev3');await page.setViewportSize(DESKTOP);const b=await look(page);for(let i=0;i<3;i++)await page.locator('#zoomOut').click();const c=await look(page);await page.locator('#fit').click();const d=await look(page);
   return {pass:fitted(d)&&(version==='release'?b.width>a.width*1.1&&c.width<b.width*.6:near(a.width,b.width)&&near(b.width,c.width)&&d.width>c.width*1.1),detail:`${px(a)}, ${px(b)} maximised, ${px(c)} after Zoom out, ${px(d)} after Fit`};}},
 {id:8,name:'Hiding the connection details keeps the zoom',
  steps:'Choose Amiga 1200 — Rev 1D.1 and click Fit. Click the arrow on the left edge of the connection details to hide them.',
  release:'The board grows into the space.',branch:'The board stays the same size and moves to the middle of the larger area.',
  async run(page,version){const a=await board(page,'a1200-rev1d1');await page.locator('#panelCollapse').click();const b=await look(page);
   return {pass:b.off<1&&b.room.width>a.room.width&&(version==='release'?b.width>a.width*1.1:near(a.width,b.width)),detail:`${px(a)} before, ${px(b)} after`};}},
 {id:9,name:'Zooming in is unchanged',
  steps:'Choose Amiga 500 — Rev 8A and click Fit. Click Zoom in 3 times.',
  release:'The board gets larger with every click, about the middle of the screen.',branch:SAME,
  async run(page){const a=await board(page,'a500-rev8a');for(let i=0;i<3;i++)await page.locator('#zoomIn').click();const b=await look(page);
   return {pass:near(b.width,a.width/.8**3)&&b.off<1,detail:`${px(a)} after Fit, ${px(b)} after 3 clicks`};}},
 {id:10,name:'An ordinary signal still selects',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the view moves close in on the pad.',branch:SAME,
  async run(page){const a=await board(page,'a500-rev8a');await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),b=await look(page),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2&&b.width>a.width*3,detail:`panel shows ${named.join(', ')||'none of the expected text'}; the board is ${(b.width/a.width).toFixed(1)} times as large`};}}
];

async function runCheck(browser,browserName,check,version){
 const about={id:check.id,version,browser:browserName,browserVersion:browser.version()};
 if(check.automatic===false)return {...about,result:'Not automatable',detail:'needs a real screen'};
 const context=await browser.newContext({viewport:check.viewport||DESKTOP,hasTouch:Boolean(check.touch)}),errors=[];let r;
 // The release draws only as SVG; the new version draws as it does by default.
 await context.addInitScript(pageTools,version==='release'||control?'svg':'canvas');
 try{const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await waitForApp(page,60000);
  r=await check.run(page,version);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...about,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),waiting=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),done=[];
  try{await Promise.all([1,2,3,4].map(async()=>{for(let next;next=waiting.shift();)done.push(await runCheck(browser,name,next.check,next.version));}));}finally{await browser.close();}
  all.push(...done.sort((a,b)=>a.id-b.id||b.version.localeCompare(a.version)));
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
