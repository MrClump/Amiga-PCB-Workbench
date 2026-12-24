'use strict';
// Issue #31 manual test sheet walk: Amiga 4000D Rev 2. It follows each check of the owner's sheet as worded,
// in a fresh page opened from disk, on the latest release and on the new version, and prints one result per
// check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. Each check carries its own sheet
// wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_31_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_31_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const ID='a4000d-rev2',B='Amiga 4000D — Rev 2',ABSENT=`${B} is not in the board menu.`,SAME='The same as v0.19.00.',INNER='Part of this connection is on an inner layer, which is not shown.';
const has=page=>page.locator(`#boardSelect option[value="${ID}"]`).count();
const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ');
// Searches for a component and clicks the result for one pad, as a person would.
async function pick(page,query,pad,shows){
 await page.locator('#search').fill(query);const result=page.locator(`#searchResults button[data-dot="${pad}"]`);await result.waitFor();
 const text=(await result.innerText()).replace(/\s+/g,' ');if(!text.includes(shows))throw new Error(`the result says "${text}"`);
 await result.click();await page.waitForTimeout(700);
}
// A check on the new board: v0.19.00 passes if the board is not in its menu.
const onBoard=(side,run)=>async(page,version)=>{
 if(version==='release'){const n=await has(page);return {pass:!n,detail:n?'the board is listed':'the board is not listed'};}
 const label=(await page.locator(`#boardSelect option[value="${ID}"]`).textContent({timeout:5000})).trim();if(label!==B)throw new Error(`the board is listed as "${label}"`);
 await switchBoard(page,ID);await showSide(page,side);return run(page);
};
// Reads the panel and counts the highlighted pads and vias.
async function expectPanel(page,wanted,absent=[]){
 const text=await panel(page),missing=wanted.filter(w=>!text.includes(w)),wrong=absent.filter(w=>text.includes(w));
 return {pass:!missing.length&&!wrong.length,detail:missing.length||wrong.length?`missing: ${missing.join(' | ')||'nothing'}; unexpected: ${wrong.join(' | ')||'nothing'}`:'panel shows '+wanted.slice(0,3).join(', ')};
}
const selecting=(side,query,pad,shows,wanted,absent)=>onBoard(side,async page=>{await pick(page,query,pad,shows);return expectPanel(page,wanted,absent);});
// How much of the picture inside the board's outline is black: holes only, a few per cent, if no hidden artwork
// shows. The empty screen beside the board must not be counted.
async function blackShare(page){
 await page.waitForTimeout(500);
 const clip=await page.evaluate(()=>testArt.inPage(()=>{const m=testArt.shapeMatrix(),a=new DOMPoint(60,150).matrixTransform(m),b=new DOMPoint(1954,2842).matrixTransform(m);return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)};}));
 const png=(await page.screenshot({clip})).toString('base64'),judge=await page.context().newPage();
 const share=await judge.evaluate(async png=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);
  const d=x.getImageData(0,0,image.width,image.height).data;let black=0;for(let i=0;i<d.length;i+=4)if(d[i]<30&&d[i+1]<30&&d[i+2]<30)black++;return 400*black/d.length;},png);
 await judge.close();return share;
}
const wholeSide=side=>onBoard(side,async page=>{
 await page.locator('#fit').click();const share=await blackShare(page);
 const hidden=await page.evaluate(()=>testArt.inPage(()=>{const all=testArt.all('.draw2');return {all:all.length,shown:all.filter(e=>getComputedStyle(e).visibility!=='hidden').length};}));
 return {pass:share<3&&hidden.all===459&&!hidden.shown,detail:`${share.toFixed(2)}% of the picture black (holes); ${hidden.shown} of ${hidden.all} inner-layer shapes shown`};
});
const GND=['PCB net: GROUND · LINE1','716 connected component pads','506 vias'],V5=['PCB net: +5V · PLANE:+5V','475 connected component pads','464 vias'];

const checks=[
 {id:1,name:'The whole board, Top side',yourCheck:true,
  steps:`Choose ${B}, show the Top side and click Fit. Look over the whole board: the outline, the connectors, the chips and the printing. Then set the colour menu to White and to Black and look each time.`,
  release:ABSENT,branch:'The board lies on its side, with the CPU slot CN651 along the bottom and the rear connectors at the right. It looks right in all three colours, with an even border on all four sides. There are no black patches; drilled holes and the rings round them are black, as on the Amiga 1200. The audio sockets CN402 and CN403, at the top right, stop at the board edge.',run:wholeSide('TOP')},
 {id:2,name:'The whole board, Bottom side',yourCheck:true,
  steps:`Choose ${B}, show the Bottom side and click Fit. Look over the whole board.`,
  release:ABSENT,branch:'The board looks right, turned over from top to bottom, so R311 is at the bottom left and the rear connectors are still at the right. No black patches apart from the holes and their rings, and no lettering outside the board.',run:wholeSide('BOT')},
 {id:3,name:'Phone or tablet: loading, zoom and ground',yourCheck:true,
  steps:`On your phone or tablet, open the development site and choose ${B}. Pinch to zoom and drag the board on both sides. Then type J500 in the search box, tap the result J500 · TOP · pin 1, and tap Clear selection.`,
  release:ABSENT,branch:'The board loads, zooms and drags about as well as the Amiga 1200 — Rev 2B. The panel says GROUND, and the large areas of ground copper light up without a long wait.',
  run:onBoard('TOP',async page=>{const start=Date.now();await pick(page,'J500','click_TOP_11466','J500 · TOP · pin 1');const lit=await page.evaluate(()=>testArt.all('.net-selected').length),r=await expectPanel(page,GND);return {pass:r.pass&&lit>12000,detail:r.detail+`; ${lit} items lit; ${Date.now()-start-700} ms on a desktop. Touch and phone speed are for the owner`};})},
 {id:4,name:'An unconnected CPU slot pin that the source lists as ground',
  steps:`Choose ${B} and show the Top side. Type click_TOP_7712 in the search box and click the result CN651 · TOP · pin 100. Read the connection panel.`,
  release:ABSENT,branch:'The panel says N/C, not GROUND, and that the source records the pin on GROUND with the signal name _ECS. Only that pin is highlighted, on both sides of the board.',
  run:onBoard('TOP',async page=>{await pick(page,'click_TOP_7712','click_TOP_7712','CN651 · TOP · pin 100');const lit=await page.evaluate(()=>testArt.all('.net-selected').map(e=>e.id).sort().join()),r=await expectPanel(page,['CN651 · pin 100','N/C','Not connected (N/C).','with the signal name _ECS'],['GROUND · LINE1']);return {pass:r.pass&&lit==='click_BOT_17492,click_TOP_7712',detail:r.detail+'; highlighted: '+lit};})},
 {id:5,name:'U700 pin 11, which Rev B boards wire differently',
  steps:`Choose ${B} and show the Top side. Type DSACK0 in the search box and click the result U700 · TOP · pin 11.`,
  release:ABSENT,branch:'The panel says PCB net: _DSACK0, with a note that on Rev B boards the pin is wired to _CCS instead.',
  run:selecting('TOP','DSACK0','click_TOP_11973','U700 · TOP · pin 11',['PCB net: _DSACK0 · LINE881','On Rev B boards, U700 pin 11 is wired to _CCS instead.'])},
 {id:6,name:'A VIDEO pin that is really ground',
  steps:`Choose ${B} and show the Top side. Type REFWHT in the search box and click the result U460 · TOP · pin 26.`,
  release:ABSENT,branch:'The panel says PCB net: GROUND, with a note that 19 short source lines join GROUND.',
  run:selecting('TOP','REFWHT','click_TOP_12250','U460 · TOP · pin 26',[...GND,'19 short source lines join GROUND.'])},
 {id:7,name:'The whole of +5V',
  steps:`Choose ${B} and show the Bottom side. Type C456B in the search box and click the result C456B · BOT · pin 2.`,
  release:ABSENT,branch:'The panel says PCB net: +5V, assembled from 42 source LINE fragments, with 475 connected component pads.',
  run:selecting('BOT','C456B','click_BOT_21718','C456B · BOT · pin 2',[...V5,'Plane net assembled from 42 source LINE fragments.'])},
 {id:8,name:'The +5V pad that the source labels _CWE',
  steps:`Choose ${B} and show the Bottom side. Type 21677 in the search box and click the result Via · BOT with #21677.`,
  release:ABSENT,branch:'The panel says PCB net: +5V, and a note says that LINE117 is recorded as _CWE in the source.',
  run:selecting('BOT','21677','click_BOT_21677','#21677',[...V5,'LINE117 is recorded as _CWE in the source.'])},
 {id:9,name:'Audio ground is a net of its own',
  steps:`Choose ${B} and show the Top side. Type A_GND in the search box and click the first result.`,
  release:ABSENT,branch:'The panel says PCB net: AUDIO, not GROUND, with 30 connected component pads.',
  run:onBoard('TOP',async page=>{await page.locator('#search').fill('A_GND');const result=page.locator('#searchResults button[data-dot]').first();await result.waitFor();await result.click();await page.waitForTimeout(700);return expectPanel(page,['PCB net: AUDIO · PLANE:AUDIO','30 connected component pads','24 vias'],['PCB net: GROUND']);})},
 {id:10,name:'The +AVID supply',
  steps:`Choose ${B} and show the Top side. Type VAA2 in the search box and click the result U460 · TOP · pin 34.`,
  release:ABSENT,branch:'The panel says PCB net: +AVID, with 14 connected component pads.',
  run:selecting('TOP','VAA2','click_TOP_11828','U460 · TOP · pin 34',['PCB net: +AVID · PLANE:+AVID','14 connected component pads','17 vias'])},
 {id:11,name:'Clicking the ground copper',
  steps:`Choose ${B}, show the Top side and click Fit. Click the large plain area of copper in the middle of U890, near the bottom left of the board.`,
  release:ABSENT,branch:'All of GROUND is selected.',
  run:onBoard('TOP',async page=>{await page.locator('#fit').click();await page.waitForTimeout(400);const at=await page.evaluate(()=>{const inside=PCB_BOARD.pads.filter(p=>p.name==='U890'&&p.layer==='TOP').map(p=>testArt.centre(p.id));return {x:inside.reduce((a,b)=>a+b.x,0)/inside.length,y:inside.reduce((a,b)=>a+b.y,0)/inside.length};});await page.mouse.click(at.x,at.y);await page.waitForTimeout(900);return expectPanel(page,GND);})},
 {id:12,name:'The hidden inner-layer note',
  steps:`Choose ${B} and show the Top side. Type RTCWR in the search box and click the result U150 · TOP · pin 50.`,
  release:ABSENT,branch:'The panel says PCB net: _RTCW, with the note: '+INNER,
  run:selecting('TOP','RTCWR','click_TOP_11992','U150 · TOP · pin 50',['PCB net: _RTCW · LINE182',INNER])},
 {id:13,name:'Hovering the CPU slot',
  steps:`Choose ${B}, show the Top side and click Fit. Zoom in on the CPU slot CN651, along the bottom edge, and move the pointer slowly along its pins without clicking. Then do the same on the Bottom side.`,
  release:ABSENT,branch:'Every pin lights up as the pointer crosses it, with its number in the tooltip, and goes out when the pointer leaves.',
  run:onBoard('TOP',async page=>{const counts={};let bad=0;for(const side of ['TOP','BOT']){await showSide(page,side);await page.locator('#fit').click();const at=await page.evaluate(side=>PCB_BOARD.pads.filter(p=>p.name==='CN651'&&p.layer===side).map(p=>({id:p.id,...testArt.centre(p.id)})),side);counts[side]=at.length;
    for(const p of at){await page.mouse.move(p.x,p.y);if(await page.evaluate(()=>testArt.all('.pad-hover').map(e=>e.id).join())!==p.id)bad++;}await page.mouse.move(3,3);await page.waitForTimeout(200);if(await page.evaluate(()=>testArt.all('.pad-hover,.net-hover').length))bad++;}
   return {pass:!bad&&counts.TOP===200&&counts.BOT===200,detail:`${counts.TOP} Top and ${counts.BOT} Bottom pins hovered with a real pointer; ${bad} failed`};})},
 {id:14,name:'Show opposite traces/pads and Opposite Transparency',
  steps:`Choose ${B} and show the Bottom side. Click Show opposite traces/pads. Type C456B in the search box and click the result C456B · BOT · pin 2. Then click the button with a solid square in front of a dashed one and drag its slider to 100%.`,
  release:ABSENT,branch:'The Top side\'s +5V pads show faintly, then the Top side\'s copper shows in orange. No black patches either way.',
  run:onBoard('BOT',async page=>{await page.locator('.opposite-control').click();await pick(page,'C456B','click_BOT_21718','C456B · BOT · pin 2');const ghosts=await page.evaluate(()=>testArt.all('.opposite-side-ghost').length);await page.locator('#overlayToggle').click();await page.locator('#overlayOpacity').focus();await page.keyboard.press('End');const value=await page.locator('#overlayValue').textContent();await page.keyboard.press('Escape');await page.locator('#fit').click();const share=await blackShare(page);return {pass:ghosts>0&&value==='100%'&&share<3,detail:`${ghosts} faint items; slider at ${value}; ${share.toFixed(2)}% black (holes)`};})},
 {id:15,name:'Accelerated rendering off',
  steps:`Choose ${B}. Click Settings and untick Accelerated rendering. When the page has reloaded, show the Top side, type REFWHT in the search box and click the result U460 · TOP · pin 26. Then tick Accelerated rendering again.`,
  release:ABSENT,branch:'The board looks the same, and the pin shows GROUND as before.',
  run:onBoard('TOP',async page=>{await page.addInitScript(()=>{window.testArt.drawing='svg';});await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
   const drawn=await page.evaluate(()=>testArt.drawnAs());await showSide(page,'TOP');await page.locator('#fit').click();const share=await blackShare(page);await pick(page,'REFWHT','click_TOP_12250','U460 · TOP · pin 26');const r=await expectPanel(page,GND);return {pass:r.pass&&drawn==='svg'&&share<3,detail:`drawn as ${drawn}; ${share.toFixed(2)}% black (holes); ${r.detail}`};})},
 {id:16,name:'Changing boards keeps your place',
  steps:`Choose ${B} and show the Bottom side. Type C456B in the search box and click the result C456B · BOT · pin 2. Choose Amiga 1200 — Rev 2B, then choose ${B} again.`,
  release:ABSENT,branch:'The Amiga 1200 does not show C456B pin 2 of the Amiga 4000D. Back on the Amiga 4000D, the Bottom side and C456B pin 2 are as you left them, and the search box is empty.',
  run:onBoard('BOT',async page=>{await pick(page,'C456B','click_BOT_21718','C456B · BOT · pin 2');await page.waitForTimeout(800);await switchBoard(page,'a1200-rev2b');const other=await panel(page);await switchBoard(page,ID);const side=await page.locator('#sideToggle').getAttribute('data-side'),search=await page.locator('#search').inputValue(),r=await expectPanel(page,['C456B · pin 2',...V5]);return {pass:r.pass&&side==='BOT'&&!search&&!other.includes('C456B · pin 2'),detail:`${r.detail}; side ${side}; search box "${search}"`};})},
 {id:17,name:'The data quality report',
  steps:`Choose ${B} and show the Top side. Type click_TOP_7712 in the search box and click the result CN651 · TOP · pin 100. In the connection panel, click View details in data quality report.`,
  release:ABSENT,branch:'The report opens at the row for CN651 pin 100, in the list headed Pads shown as not connected.',
  run:onBoard('TOP',async page=>{await pick(page,'click_TOP_7712','click_TOP_7712','CN651 · TOP · pin 100');await page.locator('#selectedInfo .report-link').click();const entry=page.locator('[id="line-NULL_PAD:click_TOP_7712"]');await entry.waitFor();await page.waitForTimeout(500);const heading=await entry.evaluate(el=>el.closest('section').querySelector('h2').textContent),box=await entry.boundingBox();return {pass:heading==='Pads shown as not connected'&&box.y>0&&box.y<900,detail:`the report shows ${(await entry.innerText()).replace(/\s+/g,' ')} under ${heading}`};})},
 {id:18,name:'VCC on the Amiga 1200 Rev 1D.1 is unchanged',
  steps:'Choose Amiga 1200 — Rev 1D.1 and show the Top side. Type U49 in the search box and click the result U49 · TOP · pin 2.',
  release:'The panel says PCB net: VCC · PLANE:VCC, with 172 source LINE fragments.',branch:SAME,
  async run(page){await switchBoard(page,'a1200-rev1d1');await showSide(page,'TOP');await pick(page,'U49','click_TOP_7234','U49 · TOP · pin 2');return expectPanel(page,['PCB net: VCC · PLANE:VCC','Plane net assembled from 172 source LINE fragments']);}},
 {id:19,name:'An ordinary signal on another board',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){await switchBoard(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));return expectPanel(page,['U6 · pin 13','PCB net: _ROMEN · LINE321']);}}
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
