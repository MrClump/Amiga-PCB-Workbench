'use strict';
// Issue #64 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the v0.17.02 release and on the branch, both opened from disk, and prints one
// Pass / Fail / Not automatable result per check and version. A pass means that version did what the
// sheet's expected column for that version says. The sheet's Automated columns are filled from this
// output, never by judgement. Each check carries its own sheet wording (steps and expected results),
// so the sheet and the walk cannot drift apart: --json writes them out.
//
// "Band" is the strip of board colour between the board outline and black, in screen pixels, on each
// side (top, left, right, bottom). It is measured from the outline's bounding box to the nearest of:
// the edge of the board area, the source frame rect and, on the branch, the backdrop clip. Pixels are
// also sampled from a screenshot, so a pass shows what the browser actually painted.
//
// Usage: node docs/testing/issue_64_manual_sheet_walk.js <v0.17.02-dir> [branch-dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// --control puts the release in the branch's slot, to show that the checks tell the versions apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
if(!args[0]){console.error('Usage: node docs/testing/issue_64_manual_sheet_walk.js <v0.17.02-dir> [branch-dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const control=process.argv.includes('--control');
const versions={release:path.resolve(args[0]),branch:path.resolve(control?args[0]:(args[1]||'.'))};
const browsers=(flag('browsers')||'chromium').split(',');

const WIDE={width:1440,height:900},TALL={width:1100,height:1200};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// The release has separate Top and Bottom buttons; the branch has one side control that cycles.
async function chooseSide(page,key){
 if(await page.locator('#sideToggle').count()){
  for(let i=0;i<4&&await page.locator('#sideToggle').getAttribute('data-side')!==key;i++)await page.locator('#sideToggle').click();
 }else await page.locator(key==='TOP'?'#front':'#back').click();
 await sleep(150);
 if(await page.evaluate(()=>side)!==key)throw new Error('could not show side '+key);
}
async function openBoard(page,id){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);}
async function fit(page){await page.locator('#fit').click();await sleep(250);}

// Geometry on screen: outline box, fit-view box, painted backdrop box and the band on each side.
const geometry=page=>page.evaluate(()=>{
 const b=window.PCB_BOARD.manifest,svg=document.getElementById('pcbSvg'),outlineGroup=svg.querySelector('#'+CSS.escape(b.svg.outlineId));
 // The outline's box comes from the manifest's path data: Firefox gives getBBox() of a path inside a <clipPath>, which is not rendered, as empty.
 const pathBox=d=>{const t=d.match(/[MLHVZ]|-?\d*\.?\d+(?:e[-+]?\d+)?/gi);let c=null,x=0,y=0;const xs=[],ys=[];for(let i=0;i<t.length;){if(/^[A-Za-z]$/.test(t[i])){c=t[i++].toUpperCase();if(c==='Z')continue;}if(c==='M'||c==='L'){x=+t[i++];y=+t[i++];}else if(c==='H')x=+t[i++];else if(c==='V')y=+t[i++];else throw new Error('Unsupported outline path: '+d);xs.push(x);ys.push(y);}const l=Math.min(...xs),tp=Math.min(...ys);return {x:l,y:tp,width:Math.max(...xs)-l,height:Math.max(...ys)-tp};};
 const M=svg.querySelector('#svg_drawbox').getScreenCTM();
 const box=(x,y,w,h)=>{const p=new DOMPoint(x,y).matrixTransform(M),q=new DOMPoint(x+w,y+h).matrixTransform(M);return {l:Math.min(p.x,q.x),r:Math.max(p.x,q.x),t:Math.min(p.y,q.y),b:Math.max(p.y,q.y)};};
 const s=svg.getBoundingClientRect(),f=outlineGroup.querySelector('rect').getBoundingClientRect();
 const clipId=(outlineGroup.getAttribute('clip-path')||'').match(/^url\(#(.+)\)$/)?.[1],rect=clipId&&document.getElementById(clipId)?.querySelector('rect');
 const c=rect?box(...['x','y','width','height'].map(a=>Number(rect.getAttribute(a)))):null;
 const v=b.viewBox,fitBox=box(Number(v.x),Number(v.y),Number(v.width),Number(v.height));
 const paint={l:Math.max(s.left,f.left,c?c.l:-1e9),r:Math.min(s.right,f.right,c?c.r:1e9),t:Math.max(s.top,f.top,c?c.t:-1e9),b:Math.min(s.bottom,f.bottom,c?c.b:1e9)};
 let outline=null,band=null;
 if(b.viewportClip){const g=pathBox(b.viewportClip.d);outline=box(g.x,g.y,g.width,g.height);band=[outline.t-paint.t,outline.l-paint.l,paint.r-outline.r,paint.b-outline.b];}
 const frameColour=getComputedStyle(outlineGroup.querySelector('rect')).fill;
 return {svg:{l:s.left,r:s.right,t:s.top,b:s.bottom},frame:{l:f.left,r:f.right,t:f.top,b:f.bottom},fit:fitBox,paint,outline,band,frameColour,clipped:Boolean(c)};
});
// Colours actually painted at screen points, read back from a screenshot.
async function pixels(page,points){
 const shot=(await page.screenshot()).toString('base64');
 return page.evaluate(async({shot,points})=>{
  const img=new Image();img.src='data:image/png;base64,'+shot;await img.decode();
  const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const g=c.getContext('2d');g.drawImage(img,0,0);
  return points.map(([x,y])=>Array.from(g.getImageData(Math.round(x),Math.round(y),1,1).data.slice(0,3)));
 },{shot,points});
}
const rgb=s=>(s.match(/\d+/g)||[]).slice(0,3).map(Number);
const same=(a,b,t=4)=>a.every((v,i)=>Math.abs(v-b[i])<=t);
const BLACK=[0,0,0];
const fmt=band=>band?band.map(x=>Math.round(x)).join(' / '):'none';
const even=band=>Math.max(...band)-Math.min(...band)<=1&&Math.min(...band)>0;
// Pixel proof of the band: the middle of each band strip is board colour, and (where the board area
// extends past it) a point 4 px beyond the painted edge is black.
async function bandPaint(page,g){
 const o=g.outline,p=g.paint,cx=(o.l+o.r)/2,cy=(o.t+o.b)/2,inside=[[cx,(o.t+p.t)/2],[(o.l+p.l)/2,cy],[(o.r+p.r)/2,cy],[cx,(o.b+p.b)/2]];
 const beyond=[[cx,p.t-4],[p.l-4,cy],[p.r+4,cy],[cx,p.b+4]].filter(([x,y])=>x>g.svg.l+1&&x<g.svg.r-1&&y>g.svg.t+1&&y<g.svg.b-1);
 const px=await pixels(page,[...inside,...beyond]),colour=rgb(g.frameColour);
 return {bandColour:px.slice(0,4).every(c=>same(c,colour)),beyondBlack:px.slice(4).every(c=>same(c,BLACK)),beyondPoints:beyond.length};
}
async function bandCheck(page,id,sides,sizes){
 const out=[];let allEven=true,anyUneven=false,paintOk=true;
 for(const size of sizes){await page.setViewportSize(size);for(const key of sides){
  await chooseSide(page,key);await fit(page);const g=await geometry(page),p=await bandPaint(page,g);
  const ok=even(g.band);allEven=allEven&&ok;anyUneven=anyUneven||!ok;paintOk=paintOk&&p.bandColour&&p.beyondBlack;
  out.push(`${size.width}x${size.height} ${key==='TOP'?'Top':'Bottom'} ${fmt(g.band)}`);
 }}
 return {allEven,anyUneven,paintOk,detail:'band px (top / left / right / bottom): '+out.join('; ')+(paintOk?'':'; painted pixels do not match the band')};
}
const BOTH=['TOP','BOT'];

const checks=[
 {id:1,name:'Amiga 2000 Remake, wide window: even band (reported case)',
  steps:'Use a browser window wider than it is tall (for example maximised on a desktop screen). Choose Amiga 2000 Remake — Rev 1.7 in the board menu, show the Top side and press Fit. Look at the strip of board colour (darker than the board) between the board edge and the black.',
  release:'The strip is uneven: much deeper below the board than above it or at the sides (97 px below and 11 px above in a 1440 × 900 window).',
  branch:'The strip is the same width on all four sides (12 px in a 1440 × 900 window), with black beyond it.',
  yourCheck:true,
  async run(page,v){await page.setViewportSize(WIDE);await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');await fit(page);
   const g=await geometry(page),p=await bandPaint(page,g);
   return {pass:v==='release'?g.band[3]-g.band[0]>40:even(g.band)&&p.bandColour&&p.beyondBlack,detail:`band px (top / left / right / bottom) ${fmt(g.band)}; band painted in board colour ${p.bandColour}; black beyond ${p.beyondBlack} (${p.beyondPoints} points)`};}},
 {id:2,name:'Amiga 2000 Remake, tall window: even band',
  steps:'Make the browser window taller than it is wide (for example about 1100 × 1200 pixels, or Firefox\'s Responsive Design Mode, Ctrl+Shift+M). Choose Amiga 2000 Remake — Rev 1.7, show the Top side and press Fit.',
  release:'The strip is uneven: about 8 times deeper below the board than above it (84 px below and 10 px above in a 1100 × 1200 window).',
  branch:'The strip is the same width on all four sides (9 px in a 1100 × 1200 window), with black above and below it.',
  async run(page,v){await page.setViewportSize(TALL);await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');await fit(page);
   const g=await geometry(page),p=await bandPaint(page,g);
   return {pass:v==='release'?g.band[3]-g.band[0]>40:even(g.band)&&p.bandColour&&p.beyondBlack,detail:`band px ${fmt(g.band)}; band painted in board colour ${p.bandColour}; black beyond ${p.beyondBlack}`};}},
 {id:3,name:'Amiga 2000 Remake: the Bottom view lines up with the Top view',
  steps:'In a wide window, choose Amiga 2000 Remake — Rev 1.7. Show the Top side and press Fit, and note where the left and right edges of the board are. Then show the Bottom side (it is mirrored) and press Fit.',
  release:'The board shifts slightly sideways when you switch sides (by about 3 px in a 1440 px window); the strips at the left and right swap widths.',
  branch:'The board edges stay in the same place on screen; the strip stays even.',
  async run(page,v){await page.setViewportSize(WIDE);await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');await fit(page);const t=(await geometry(page)).outline;
   await chooseSide(page,'BOT');await fit(page);const g=await geometry(page),b=g.outline,shift=Math.max(Math.abs(t.l-b.l),Math.abs(t.r-b.r));
   return {pass:v==='release'?shift>3:shift<=1&&even(g.band),detail:`outline moved ${shift.toFixed(1)} px between Top and Bottom; Bottom band px ${fmt(g.band)}`};}},
 ...[['a600-rev2a','Amiga 600 — Rev 2A','deeper above the board and at the right (in a 1440 × 900 window 42 px above, 68 px right, 19 px left and below)'],
     ['cd32-rev3','CD32 — Rev 3','deeper above and at the right (in a 1440 × 900 window 58 px above, 67 px right, 22 px left, 41 px below)'],
     ['cd32-rev4-1','CD32 — Rev 4.1','deeper at the right and below than at the left'],
     ['a1200-rev1d1','Amiga 1200 — Rev 1D.1','deeper below than at the sides (in a 1440 × 900 window 36 px above, 17 px at the sides, 46 px below)']].map(([id,label,was],i)=>({
  id:4+i,name:label.replace(' — ',' ')+': even band, both sides, wide and tall windows',
  steps:`Choose ${label}. In a wide window, show the Top side and press Fit, then the Bottom side (mirrored) and press Fit. Then make the window tall and do the same.`,
  release:`The strip is uneven: ${was}. On the Bottom side the left and right strips swap.`,
  branch:'On both sides and in both window shapes the strip is the same width on all four sides, with black beyond it.',
  async run(page,v){await openBoard(page,id);const r=await bandCheck(page,id,BOTH,[WIDE,TALL]);
   return {pass:v==='release'?r.anyUneven:r.allEven&&r.paintOk,detail:r.detail};}})),
 {id:8,name:'Amiga 500 Rev 8A: unchanged (control)',
  steps:'Choose Amiga 500 — Rev 8A. In a wide window, show the Top side and press Fit, then the Bottom side and press Fit.',
  release:'Board colour fills the whole source canvas: a strip at the top and left, and a large area right of the lower half of the board.',
  branch:'The same as the release. (This board\'s source has no board outline, so its view is not cropped.)',
  async run(page){await page.setViewportSize(WIDE);await openBoard(page,'a500-rev8a');const out=[];let ok=true;
   for(const key of BOTH){await chooseSide(page,key);await fit(page);const g=await geometry(page);
    const full=['l','r','t','b'].every(k=>Math.abs(g.paint[k]-(k==='l'||k==='t'?Math.max(g.svg[k],g.frame[k]):Math.min(g.svg[k],g.frame[k])))<0.5);
    const fitIsFrame=['l','r','t','b'].every(k=>Math.abs(g.fit[k]-g.frame[k])<0.5);ok=ok&&full&&fitIsFrame;out.push(`${key} painted = whole frame ${full}; fit view = frame ${fitIsFrame}`);}
   return {pass:ok,detail:out.join('; ')};}},
 {id:9,name:'Zoomed out past the fit: black beyond the band',
  steps:'In a wide window, choose Amiga 2000 Remake — Rev 1.7, show the Top side, press Fit, then press Zoom out (the magnifier with −) twice. Look below the board.',
  release:'Below the thin strip of board colour round the board there is a deep area of board colour (the rest of the source canvas) before the black.',
  branch:'Round the board there is only the even strip of board colour; beyond it everything is black, below the board too. This is a deliberate change: the area outside the fitted view is now black, not board colour.',
  yourCheck:true,
  async run(page,v){await page.setViewportSize(WIDE);await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');await fit(page);
   await page.locator('#zoomOut').click();await sleep(150);await page.locator('#zoomOut').click();await sleep(250);
   // Sample below the board at the top strip's width plus 8 px: inside an uneven deep strip, beyond an even one.
   const g=await geometry(page),cx=(g.outline.l+g.outline.r)/2,below=[cx,g.outline.b+g.band[0]+8],[c]=await pixels(page,[below]);
   const colour=rgb(g.frameColour);
   return {pass:v==='release'?same(c,colour):same(c,BLACK)&&even(g.band),detail:`pixel at the top strip's width + 8 px below the board is rgb(${c.join(',')}) (board colour rgb(${colour.join(',')})); band px ${fmt(g.band)}`};}},
 {id:10,name:'Palettes: the band follows the PCB colour',
  steps:'In a wide window, choose Amiga 2000 Remake — Rev 1.7, show the Top side and press Fit. Change the PCB colour (the colour menu in the toolbar) to Black, then White, then back to Green.',
  release:'The strip round the board takes the palette\'s board colour each time (and stays uneven).',
  branch:'The strip takes the palette\'s board colour each time and stays even; beyond it stays black.',
  async run(page,v){await page.setViewportSize(WIDE);await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');await fit(page);const out=[];let ok=true;
   for(const theme of ['black','white','green']){await page.locator('#pcbColour').selectOption(theme);await sleep(250);const g=await geometry(page),p=await bandPaint(page,g);
    ok=ok&&p.bandColour&&(v==='release'||even(g.band)&&p.beyondBlack);out.push(`${theme}: band px ${fmt(g.band)}, band in ${g.frameColour} ${p.bandColour}, black beyond ${p.beyondBlack}`);}
   return {pass:ok,detail:out.join('; ')};}},
 {id:11,name:'Zoom and reload: the saved view is still restored',
  steps:'In a wide window, choose Amiga 2000 Remake — Rev 1.7, show the Top side, press Fit, then press Zoom in (the magnifier with +) twice. Press F5.',
  release:'After the reload the board is still zoomed in, in the same place.',
  branch:'The same as the release.',
  async run(page){await page.setViewportSize(WIDE);await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');await fit(page);
   await page.locator('#zoomIn').click();await sleep(150);await page.locator('#zoomIn').click();await sleep(1200);
   const before=await page.evaluate(()=>document.getElementById('pcbSvg').getAttribute('viewBox'));
   await page.reload();await waitForApp(page,60000);await sleep(500);
   const after=await page.evaluate(()=>document.getElementById('pcbSvg').getAttribute('viewBox'));
   const a=before.split(' ').map(Number),b=after.split(' ').map(Number);
   return {pass:a.every((x,i)=>Math.abs(x-b[i])<0.01),detail:`view before ${before}; after F5 ${after}`};}},
 {id:12,name:'Tablet or touch screen',manual:true,yourCheck:true,
  steps:'On a tablet, if you can: choose Amiga 2000 Remake — Rev 1.7, show the Top side and tap Fit, with the tablet upright and then turned sideways. Then pinch to zoom out.',
  release:'Upright, the strip of board colour below the board is much deeper than above it.',
  branch:'In both orientations the strip is the same width on all four sides; zoomed out, everything beyond it is black.'},
];

async function walk(browserName,version,root){
 const browser=await playwright[browserName].launch({headless:true});const browserVersion=browser.version();const results=[];
 try{
  for(const check of checks){
   if(check.manual){results.push({id:check.id,version,browser:browserName,browserVersion,result:'Not automatable',detail:'Needs a touch screen'});continue;}
   const ctx=await browser.newContext({viewport:WIDE});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let r;
   try{
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);
    r=await check.run(page,version);
    if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
   }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
   finally{await ctx.close();}
   results.push({id:check.id,version,browser:browserName,browserVersion,result:r.pass?'Pass':'Fail',detail:r.detail});
  }
 }finally{await browser.close();}
 return results;
}

(async()=>{
 const all=[];for(const b of browsers)for(const [version,root] of Object.entries(versions))all.push(...await walk(b,version,root));
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the branch slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck,manual})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck),manual:Boolean(manual)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,versions,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
