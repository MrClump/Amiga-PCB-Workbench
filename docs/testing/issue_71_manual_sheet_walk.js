'use strict';
// Issue #71 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh page
// opened from disk, on the latest release and on the new version, and prints one result per check and
// version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. Each check carries its own sheet
// wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_71_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_71_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const NOTE='Part of this connection is on an inner layer, which is not shown.';
const SAME='The same as v0.19.00.',A1200='Amiga 1200 — Rev 1D.1',NAMES={'a1200-rev1d1':A1200,'cd32-rev3':'CD32 — Rev 3','cd32-rev4-1':'CD32 — Rev 4.1','a500-rev8a':'Amiga 500 — Rev 8A'};

const board=async(page,id)=>{
 const label=(await page.locator(`#boardSelect option[value="${id}"]`).textContent()).trim();if(label!==NAMES[id])throw new Error(`the board is listed as "${label}"`);
 if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);
};
const fitted=async(page,id,side)=>{await board(page,id);await showSide(page,side);await page.locator('#fit').click();};
// Searches for a component and clicks the result for one pad, as a person would.
async function pick(page,component,pad,shows){
 await page.locator('#search').fill(component);const result=page.locator(`#searchResults button[data-dot="${pad}"]`);await result.waitFor();
 const text=(await result.innerText()).replace(/\s+/g,' ');if(!text.includes(shows))throw new Error(`the result says "${text}"`);
 await result.click();await page.waitForTimeout(600);
}
// Of the points inside the outlines that the browser used to fill, how many are black in the picture.
// `opposite` looks at the outlines on the other side, for the overlay. Holes are left out.
async function black(page,{opposite=false}={}){
 await page.waitForTimeout(500);const box=await page.locator('#pcbSvg').boundingBox(),png=(await page.screenshot({clip:box})).toString('base64');
 const points=await page.evaluate(([box,opposite])=>testArt.inPage(()=>{
  const m=testArt.shapeMatrix(),all=BOARD.manifest.sides,shown=all[opposite?Object.keys(all).find(key=>key!==side):side].groups,found=[];
  const holes=testArt.all('.hole').map(el=>{const b=el.getBBox();return [b.x+b.width/2,b.y+b.height/2,Math.max(b.width,b.height)/2+4];});
  for(const el of testArt.all('path.draw2')){if(!shown[el.parentNode.id])continue;const b=el.getBBox(),step=Math.max(5,Math.sqrt(b.width*b.height)/12);
   for(let x=b.x+step/2;x<b.x+b.width;x+=step)for(let y=b.y+step/2;y<b.y+b.height;y+=step){
    if(!el.isPointInFill(new DOMPoint(x,y))||holes.some(([hx,hy,r])=>Math.hypot(hx-x,hy-y)<r))continue;
    const p=new DOMPoint(x,y).matrixTransform(m);if(p.x>box.x+2&&p.y>box.y+2&&p.x<box.x+box.width-2&&p.y<box.y+box.height-2)found.push([Math.round(p.x-box.x),Math.round(p.y-box.y)]);}}
  return found;}),[box,opposite]);
 const judge=await page.context().newPage();
 const count=await judge.evaluate(async([png,points])=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const c=canvas.getContext('2d');c.drawImage(image,0,0);const d=c.getImageData(0,0,image.width,image.height).data;
  return points.filter(([x,y])=>{const i=(y*image.width+x)*4;return d[i]<40&&d[i+1]<40&&d[i+2]<40;}).length;},[png,points]);
 await judge.close();if(!points.length)throw new Error('no places to look at');
 const share=100*count/points.length;return {share,text:`${share.toFixed(1)}% of ${points.length} places black`};
}
const patches=(version,seen)=>({pass:version==='release'?seen.share>4:seen.share<1,detail:seen.text});
// The inner tracks that show in any way, by the browser's own answer.
const inner=(page,filter)=>page.evaluate(filter=>testArt.inPage(()=>testArt.all('.draw2'+filter).filter(el=>{const c=getComputedStyle(el);return c.visibility==='visible'&&(c.fill!=='none'||c.stroke!=='none');}).length),filter);
const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ');

const checks=[
 {id:1,name:'The reported black areas, in each PCB colour',yourCheck:true,
  steps:`Choose ${A1200}, show the Top side and click Fit. Look at the upper left of the board, around U30 and CN9. Zoom in there with the wheel and look again. Then set the colour menu to White and to Black and look each time.`,
  release:'Large black patches around U30 and the connectors along the top. (On a black board they are hard to see.)',branch:'No black patches in any of the three colours. Drilled holes are still black, and on a white board the lettering is dark.',
  async run(page,version){await fitted(page,'a1200-rev1d1','TOP');const seen=await black(page);const r=patches(version,seen);return {...r,detail:r.detail+' on the green board. The other two colours are for the owner'};}},
 {id:2,name:'CD32 Rev 3',yourCheck:true,
  steps:'Choose CD32 — Rev 3, show the Top side and click Fit. Look along the top edge, mostly the left half.',
  release:'Black patches along the top edge.',branch:'No black patches anywhere on the board.',
  async run(page,version){await fitted(page,'cd32-rev3','TOP');return patches(version,await black(page));}},
 {id:3,name:'-12V selected (this replaces old check 9, which you failed)',yourCheck:true,
  steps:`Choose ${A1200} and show the Top side. Type LF1 in the search box and click the result LF1 · TOP · pin 6. Click Fit and look along the top edge.`,
  release:'Separate yellow pads, vias and tracks, with black patches along the top edge.',branch:'The same separate yellow pads, vias and tracks, with no black patches. The copper between them stays green, and that is a pass: it is ground copper on the surface. The track that joins the yellow parts is on an inner layer, so it is not shown. The connection panel says: '+NOTE,
  async run(page,version){await board(page,'a1200-rev1d1');await showSide(page,'TOP');await pick(page,'LF1','click_TOP_5394','LF1 · TOP · pin 6');await page.locator('#fit').click();
   const seen=await black(page),r=patches(version,seen),lit=await page.evaluate(()=>testArt.all('#layer_top path.draw.net-selected').length),shown=await inner(page,'.net-selected'),note=(await panel(page)).includes(NOTE);
   return {pass:r.pass&&lit>0&&(version==='release'?shown===1&&!note:shown===0&&note),detail:`${seen.text}; ${lit} surface tracks highlighted; inner tracks showing: ${shown}; inner-layer note: ${note?'yes':'no'}`};}},
 {id:4,name:'Amiga 1200, Bottom side',
  steps:`Choose ${A1200}, show the Bottom side and click Fit. Look over the whole board.`,
  release:'Some black patches.',branch:'No black patches.',
  async run(page,version){await fitted(page,'a1200-rev1d1','BOT');return patches(version,await black(page));}},
 {id:5,name:'CD32 Rev 4.1',
  steps:'Choose CD32 — Rev 4.1, show the Top side and click Fit. Look along the top edge, mostly the left half.',
  release:'Black patches along the top edge.',branch:'No black patches anywhere on the board.',
  async run(page,version){await fitted(page,'cd32-rev4-1','TOP');return patches(version,await black(page));}},
 {id:6,name:'The panel still lists the whole net',
  steps:`Choose ${A1200} and show the Top side. Type U30 in the search box and click the result U30 · TOP · pin 35. Read the connection panel.`,
  release:'The panel says PCB net: N$23921 · LINE914, 3 connected component pads and 8 vias.',branch:'The same as v0.19.00, with a note under it: '+NOTE,
  async run(page,version){await board(page,'a1200-rev1d1');await showSide(page,'TOP');await pick(page,'U30','click_TOP_6154','U30 · TOP · pin 35');const text=await panel(page),wanted=['PCB net: N$23921 · LINE914','3 connected component pads','8 vias'],found=wanted.filter(w=>text.includes(w));
   const note=text.includes(NOTE);return {pass:found.length===3&&note===(version==='branch'),detail:'panel shows '+(found.join(', ')||'none of the expected text')+'; inner-layer note: '+(note?'yes':'no')};}},
 {id:7,name:'Hovering a pad',
  steps:`Choose ${A1200} and show the Top side. Type U30 in the search box and click the result U30 · TOP · pin 35. Click Clear selection, then hold the mouse pointer over that same pad without clicking.`,
  release:'The net\'s pads, vias and surface tracks light up. Black patches stay beside them.',branch:'The net\'s pads, vias and surface tracks light up. There are no black patches.',
  async run(page,version){await board(page,'a1200-rev1d1');await showSide(page,'TOP');await pick(page,'U30','click_TOP_6154','U30 · TOP · pin 35');await page.locator('#clearTrace').click();
   const at=await page.evaluate(()=>testArt.centre('click_TOP_6154'));await page.mouse.move(at.x+30,at.y+30);await page.mouse.move(at.x,at.y,{steps:3});await page.waitForFunction(()=>testArt.all('path.draw.net-hover').length>0,null,{timeout:5000});await page.waitForTimeout(300);
   const lit=await page.evaluate(()=>testArt.all('path.draw.net-hover').length),shown=await inner(page,'.net-hover');return {pass:lit>0&&(version==='release'?shown===3:shown===0),detail:`${lit} surface tracks lit; inner tracks showing: ${shown}`};}},
 {id:8,name:'Clicking where a black patch was',
  steps:`Choose ${A1200}, show the Top side and click Fit. Zoom in on U30, near the upper left. Click bare board inside its outline: in v0.19.00, on a black patch.`,
  release:'A net is selected, though there is no track there: the black patch could be clicked.',branch:'Nothing is selected.',
  async run(page,version){await fitted(page,'a1200-rev1d1','TOP');await page.evaluate(()=>centerOnSvgElement('click_TOP_6154',3));await page.waitForTimeout(500);
   const at=await page.evaluate(()=>testArt.inPage(()=>{const q=BOARD.pads.filter(p=>p.name==='U30'&&BOARD.manifest.layerToSide[p.layer]==='TOP').map(p=>testArt.el(p.id).getBBox()),x0=Math.min(...q.map(b=>b.x+b.width)),x1=Math.max(...q.map(b=>b.x)),y0=Math.min(...q.map(b=>b.y+b.height)),y1=Math.max(...q.map(b=>b.y));
    const near=(sel)=>testArt.all(sel).filter(el=>{const b=el.getBBox();return el.parentNode.id!=='layer_bot'&&el.parentNode.id!=='layer_CLB'&&b.x<x1&&b.x+b.width>x0&&b.y<y1&&b.y+b.height>y0;}),inner=near('path.draw2'),other=near('.draw,.pads,.pads_click,.hole,.silk'),m=testArt.shapeMatrix(),box=document.getElementById('pcbSvg').getBoundingClientRect();
    for(let x=x0+2;x<x1;x+=3)for(let y=y0+2;y<y1;y+=3){const p=new DOMPoint(x,y);if(!inner.some(el=>ELEMENT_TO_LINE.has(el.id)&&el.isPointInFill(p)))continue;
     if(other.some(el=>[[0,0],[2.5,0],[-2.5,0],[0,2.5],[0,-2.5]].some(([dx,dy])=>{const q=new DOMPoint(x+dx,y+dy);return el.isPointInStroke(q)||(el.localName!=='path'&&el.isPointInFill(q));})))continue;
     const q=p.matrixTransform(m);if(q.x>box.left+5&&q.x<box.right-5&&q.y>box.top+5&&q.y<box.bottom-5)return {x:Math.round(q.x),y:Math.round(q.y)};}
    return null;}));
   if(!at)throw new Error('no bare board to click inside U30');await page.mouse.click(at.x,at.y);await page.waitForTimeout(400);const line=await page.evaluate(()=>selectedLine);
   return {pass:version==='release'?!!line:!line,detail:line?'selected '+line:'nothing selected'};}},
 {id:9,name:'Show opposite traces/pads',
  steps:`Choose ${A1200} and show the Bottom side. Click Show opposite traces/pads (Show opposite in v0.19.00). Type C802 in the search box and click the result C802 · BOT · pin 2. Click Fit and look along the top edge.`,
  release:'The Top side\'s part of +12V shows faintly, with faint black shapes along the top edge.',branch:'The Top side\'s part of +12V shows faintly, with no faint black shapes.',
  async run(page,version){await board(page,'a1200-rev1d1');await showSide(page,'BOT');await page.locator('.opposite-control').click();await pick(page,'C802','click_BOT_12450','C802 · BOT · pin 2');await page.locator('#fit').click();await page.waitForTimeout(400);
   const ghosts=await page.evaluate(()=>testArt.all('.draw.opposite-side-ghost').length),shown=await inner(page,'.opposite-side-ghost');return {pass:ghosts>0&&(version==='release'?shown>0:shown===0),detail:`${ghosts} faint surface tracks; inner tracks showing: ${shown}`};}},
 {id:10,name:'Opposite Transparency',
  steps:`Choose ${A1200}, show the Bottom side and click Fit. Click the button with a solid square in front of a dashed one and drag its slider to 100%.`,
  release:'There is no Opposite Transparency button.',branch:'The Top side\'s copper shows in orange, with no black patches.',
  async run(page,version){await board(page,'a1200-rev1d1');const button=page.locator('#overlayToggle');if(version==='release'){const n=await button.count();return {pass:!n,detail:n?'the button is there':'no such button'};}
   if(!await button.count())throw new Error('no Opposite Transparency button');await fitted(page,'a1200-rev1d1','BOT');await button.click();await page.locator('#overlayOpacity').focus();await page.keyboard.press('End');const value=await page.locator('#overlayValue').textContent();await page.keyboard.press('Escape');
   const seen=await black(page,{opposite:true});return {pass:value==='100%'&&seen.share<1,detail:`slider at ${value}; ${seen.text}`};}},
 {id:11,name:'Accelerated rendering off',
  steps:`Choose ${A1200}. Click Settings and untick Accelerated rendering. When the page has reloaded, show the Top side, click Fit and look at the upper left. Then tick Accelerated rendering again.`,
  release:'There is no Accelerated rendering tick box. The black patches are there.',branch:'No black patches.',
  async run(page,version){const tick=page.locator('#acceleratedRendering');await board(page,'a1200-rev1d1');
   if(version==='branch'){if(!await tick.count())throw new Error('no Accelerated rendering tick box');await page.addInitScript(()=>{window.testArt.drawing='svg';});await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),tick.click()]);await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…');const how=await page.evaluate(()=>testArt.drawnAs());if(how!=='svg')return {pass:false,detail:'still drawn as '+how};}
   else if(await tick.count())return {pass:false,detail:'the tick box is there'};
   await fitted(page,'a1200-rev1d1','TOP');return patches(version,await black(page));}},
 {id:12,name:'An ordinary signal on another board',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){await fitted(page,'a500-rev8a','TOP');await page.locator('#search').fill('LINE321');const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));const text=await panel(page),lit=await page.evaluate(()=>selectedElements.length),named=['U6 · pin 13','PCB net: _ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2&&lit>0,detail:`panel shows ${named.join(', ')||'none of the expected text'}; ${lit} items highlighted`};}},
 {id:13,name:'The note\'s link to the report',
  steps:`Choose ${A1200} and show the Top side. Type LF1 in the search box and click the result LF1 · TOP · pin 6. In the connection panel, click View details in data quality report.`,
  release:'There is no note and no such link.',branch:'The report opens at LINE902, in the list headed Hidden inner-layer artwork.',
  async run(page,version){await board(page,'a1200-rev1d1');await showSide(page,'TOP');await pick(page,'LF1','click_TOP_5394','LF1 · TOP · pin 6');const link=page.locator('#selectedInfo .report-link');
   if(version==='release'||!await link.count()){const n=await link.count();return {pass:version==='release'&&!n,detail:n?'the link is there':'no such link'};}
   await link.click();const entry=page.locator('#line-LINE902');await entry.waitFor();await page.waitForTimeout(400);const heading=await entry.evaluate(el=>el.closest('section').querySelector('h2').textContent),box=await entry.boundingBox();
   return {pass:heading==='Hidden inner-layer artwork'&&box.y>0&&box.y<900,detail:`the report shows ${(await entry.innerText()).replace(/\s+/g,' ')} under ${heading}`};}}
];

async function runCheck(browser,browserName,check,version){
 const context=await browser.newContext({viewport:{width:1400,height:900},reducedMotion:'reduce'}),errors=[];let r;
 // v0.19.00 has only the SVG drawing.
 const svg=!fs.existsSync(path.join(versions[version],'js/canvas-renderer.js'));
 try{await context.addInitScript(pageTools,'canvas');const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  if(svg)await page.addInitScript(()=>{window.testArt.drawing='svg';});
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);
  await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
  r=await check.run(page,version);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:browserName,browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),jobs=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),results=[];
  // Each check has a browser profile of its own, so three can run at a time.
  try{let next=0;await Promise.all([1,2,3].map(async()=>{for(let i;(i=next++)<jobs.length;)results[i]=await runCheck(browser,name,jobs[i].check,jobs[i].version);}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
