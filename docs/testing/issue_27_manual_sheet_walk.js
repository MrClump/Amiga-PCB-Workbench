'use strict';
// Issue #27 manual test sheet walk: Amiga 4000T Rev 4. It follows each check of the owner's sheet as worded,
// in a fresh page opened from disk, on the latest release and on the new version, and prints one result per
// check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. Each check carries its own sheet
// wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_27_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_27_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const ID='a4000t-rev4',B='Amiga 4000T — Rev 4',ABSENT=`${B} is not in the board menu.`,SAME='The same as v0.19.00.',SIDES=['TOP','IN1','IN2','BOT'];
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
 const clip=await page.evaluate(()=>testArt.inPage(()=>{const m=testArt.shapeMatrix(),a=new DOMPoint(130,80).matrixTransform(m),b=new DOMPoint(2570,2620).matrixTransform(m);return {x:Math.min(a.x,b.x),y:Math.min(a.y,b.y),width:Math.abs(b.x-a.x),height:Math.abs(b.y-a.y)};}));
 const png=(await page.screenshot({clip})).toString('base64'),judge=await page.context().newPage();
 const share=await judge.evaluate(async png=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);
  const d=x.getImageData(0,0,image.width,image.height).data;let black=0;for(let i=0;i<d.length;i+=4)if(d[i]<30&&d[i+1]<30&&d[i+2]<30)black++;return 400*black/d.length;},png);
 await judge.close();return share;
}
const LIMIT=3;
const wholeSide=side=>onBoard(side,async page=>{
 await page.locator('#fit').click();const share=await blackShare(page);
 const hidden=await page.evaluate(()=>testArt.inPage(()=>{const all=testArt.all('.draw2');return {all:all.length,shown:all.filter(e=>getComputedStyle(e).visibility!=='hidden').length};}));
 return {pass:share<LIMIT&&!hidden.all,detail:`${side}: ${share.toFixed(2)}% of the picture black (holes); ${hidden.all} hidden inner-layer shapes`};
});
const GND=['PCB net: GROUND · LINE1','1584 connected component pads','1064 vias'],V5=['PCB net: +5V · PLANE:+5V','771 connected component pads','967 vias'];
// Tracks and pads of the selected net that the side in view draws, by layer.
const litOn=page=>page.evaluate(()=>{const layer={layer_top:'TOP',layer_CLT:'TOP',layer_IN1:'IN1',layer_CLIN1:'IN1',layer_IN2:'IN2',layer_CLIN2:'IN2',layer_bot:'BOT',layer_CLB:'BOT'},n={};for(const e of testArt.all('.net-selected')){const l=layer[e.parentNode.id];n[l]=(n[l]||0)+1;}return n;});

const checks=[
 {id:1,name:'The whole board, Top side',yourCheck:true,
  steps:`Choose ${B}, show the Top side and click Fit. Look over the whole board: the outline, the connectors, the chips and the printing. Then set the colour menu to White and to Black and look each time.`,
  release:ABSENT,branch:'The board looks right in all three colours, with an even border on all four sides. A4000T is printed at the bottom left. There are no black patches; drilled holes are black.',run:wholeSide('TOP')},
 {id:2,name:'The whole board, Bottom side',yourCheck:true,
  steps:`Choose ${B}, show the Bottom side and click Fit. Look over the whole board.`,
  release:ABSENT,branch:'The board looks right, turned over from left to right. No black patches apart from the holes, and nothing outside the board edge.',run:wholeSide('BOT')},
 {id:3,name:'The two inner layers',yourCheck:true,
  steps:`Choose ${B} and show the Top side. Click the side button once for Inner 1 and once more for Inner 2, and click Fit each time. Look over each one.`,
  release:ABSENT,branch:'Each inner view shows thin tracks and small round pads, with no chips and no printing. The button shows 1, then 2. The two views have different tracks, and the holes are in the same places as on the Top side.',
  run:onBoard('TOP',async page=>{const seen=[];let pass=true;for(const [side,label] of [['IN1','Inner 1'],['IN2','Inner 2']]){await page.locator('#sideToggle').click();const name=await page.locator('#sideToggle').getAttribute('aria-label');await page.locator('#fit').click();const share=await blackShare(page),drawn=await page.evaluate(()=>[...testArt.el('svg_drawbox').children].filter(g=>g.childElementCount&&/^layer_/.test(g.id)&&g.getAttribute('visibility')==='visible').map(g=>g.id).sort().join());pass&&=name.startsWith(label+' view')&&share<LIMIT&&drawn===`layer_CL${side},layer_${side},layer_all`;seen.push(`${name}: draws ${drawn}, ${share.toFixed(2)}% black (holes)`);}return {pass,detail:seen.join('; ')};})},
 {id:4,name:'Phone or tablet: loading, zoom and ground',yourCheck:true,
  steps:`On your phone or tablet, open the development site and choose ${B}. Pinch to zoom and drag the board on the Top side and on Inner 1. Go back to the Top side, type J500 in the search box and tap the result J500 · TOP · pin 1. Then tap Clear selection.`,
  release:ABSENT,branch:'The board loads, zooms and drags well enough to use, compared with the Amiga 4000D — Rev 2. The panel says GROUND, and the large areas of ground copper light up without a long wait. Say in Notes if it feels slow: that decides whether the board data should be made smaller.',
  run:onBoard('TOP',async page=>{const start=Date.now();await pick(page,'J500','click_TOP_14341','J500 · TOP · pin 1');const lit=await litOn(page),r=await expectPanel(page,GND);return {pass:r.pass&&lit.TOP>10000,detail:r.detail+`; ${lit.TOP} items lit on Top; ${Date.now()-start-700} ms on a desktop. Touch and tablet speed are for the owner`};})},
 {id:5,name:'The whole of +5V',
  steps:`Choose ${B} and show the Top side. Type CN160 in the search box and click the result CN160 · TOP · pin 12.`,
  release:ABSENT,branch:'The panel says PCB net: +5V, assembled from 66 source LINE fragments, with 771 connected component pads.',
  run:selecting('TOP','CN160','click_TOP_11679','CN160 · TOP · pin 12',[...V5,'Plane net assembled from 66 source LINE fragments.'])},
 {id:6,name:'A via that the source lists as ground but nothing joins',
  steps:`Choose ${B} and show the Top side. Type click_TOP_10349 in the search box and click the result Via · TOP with #10349. Read the connection panel.`,
  release:ABSENT,branch:'The panel says N/C, not GROUND, and that the ground plane has clearance around its hole.',
  run:selecting('TOP','click_TOP_10349','click_TOP_10349','#10349',['N/C','Not connected (N/C).','the ground plane has clearance around its hole'],['GROUND · LINE1'])},
 {id:7,name:'A capacitor whose two labels are swapped: the -5V pad',
  steps:`Choose ${B} and show the Bottom side. Type C163B in the search box and click the result C163B · BOT · pin 2.`,
  release:ABSENT,branch:'The panel says PCB net: -5V, with a note that the source labels the pad GROUND and that the two labels are swapped.',
  run:selecting('BOT','C163B','click_BOT_36890','C163B · BOT · pin 2',['PCB net: -5V · LINE1540','54 connected component pads','Pad 2 of C163B is shown on -5V.'],['PCB net: GROUND'])},
 {id:8,name:'The other pad of that capacitor',
  steps:`Choose ${B} and show the Bottom side. Type C163B in the search box and click the result C163B · BOT · pin 1.`,
  release:ABSENT,branch:'The panel says PCB net: GROUND, with 1584 connected component pads.',
  run:selecting('BOT','C163B','click_BOT_36891','C163B · BOT · pin 1',GND)},
 {id:9,name:'The other capacitor with swapped labels',
  steps:`Choose ${B} and show the Bottom side. Type C165A in the search box and click the result C165A · BOT · pin 1.`,
  release:ABSENT,branch:'The panel says PCB net: POWER_GOOD, with a note that the source labels the pad GROUND.',
  run:selecting('BOT','C165A','click_BOT_36995','C165A · BOT · pin 1',['PCB net: POWER_GOOD · LINE768','Pad 1 of C165A is shown on POWER_GOOD.'],['PCB net: GROUND'])},
 {id:10,name:'Audio ground is a net of its own',
  steps:`Choose ${B} and show the Bottom side. Type CN453 in the search box and click the result CN453 · BOT · pin 36.`,
  release:ABSENT,branch:'The panel says PCB net: AUDIO, not GROUND, with 34 connected component pads.',
  run:selecting('BOT','CN453','click_BOT_32288','CN453 · BOT · pin 36',['PCB net: AUDIO · LINE1126','34 connected component pads','joined only inside the board'],['PCB net: GROUND'])},
 {id:11,name:'A pin that lies under its neighbour\'s oversized pad',
  steps:`Choose ${B} and show the Top side. Type U600 in the search box and click the result U600 · TOP · pin 18. Zoom in on that pin and click the middle of it.`,
  release:ABSENT,branch:'Both times, the panel says U600 · pin 18 and PCB net: A_27, not +5V.',
  run:onBoard('TOP',async page=>{await pick(page,'U600','click_TOP_15866','U600 · TOP · pin 18');const first=await expectPanel(page,['U600 · pin 18','PCB net: A_27 · LINE1357']);await page.locator('#clearTrace').click();await page.evaluate(()=>centerOnSvgElement('click_TOP_15866',20));await page.waitForTimeout(500);const at=await page.evaluate(()=>testArt.centre('click_TOP_15866'));await page.mouse.click(at.x,at.y);await page.waitForTimeout(700);const r=await expectPanel(page,['U600 · pin 18','PCB net: A_27 · LINE1357'],['PCB net: +5V']);return {pass:first.pass&&r.pass,detail:'searched, then clicked: '+r.detail};})},
 {id:12,name:'Clicking the ground copper',
  steps:`Choose ${B}, show the Top side and click Fit. Click the plain area of copper just to the right of the printing SPKR, between the A4000T name and the slots above it.`,
  release:ABSENT,branch:'All of GROUND is selected.',
  run:onBoard('TOP',async page=>{await page.locator('#fit').click();await page.waitForTimeout(400);const at=await page.evaluate(()=>{const m=testArt.shapeMatrix(),p=new DOMPoint(220,2330).matrixTransform(m);return {x:p.x,y:p.y};});await page.mouse.click(at.x,at.y);await page.waitForTimeout(900);return expectPanel(page,GND);})},
 {id:13,name:'One connection on all four layers',
  steps:`Choose ${B} and show the Top side. Type U180 in the search box and click the result U180 · TOP · pin 11. Click the side button three times, looking at each view.`,
  release:ABSENT,branch:'The panel says PCB net: D_16. Tracks of that connection are lit on Inner 1 and on Inner 2 as well as on the outer sides.',
  run:onBoard('TOP',async page=>{const id=await page.evaluate(()=>PCB_BOARD.pads.find(p=>p.name==='U180'&&p.layer==='TOP'&&p.pinInfo.split(' ')[0]==='11').id);await pick(page,'U180',id,'U180 · TOP · pin 11');const r=await expectPanel(page,['PCB net: D_16 · LINE1041','22 connected component pads']),n={};for(const side of SIDES){if(side!=='TOP')await page.locator('#sideToggle').click();n[side]=await page.evaluate(side=>testArt.all('.net-selected').filter(e=>e.localName==='path'&&e.parentNode.id===({TOP:'layer_top',IN1:'layer_IN1',IN2:'layer_IN2',BOT:'layer_bot'})[side]).length,side);}return {pass:r.pass&&SIDES.every(s=>n[s]>0),detail:r.detail+'; tracks lit: '+JSON.stringify(n)};})},
 {id:14,name:'Hovering a slot on every layer',
  steps:`Choose ${B}, show the Top side and click Fit. Zoom in on the slot CN755 and move the pointer slowly along its pins without clicking. Then do the same on Inner 1, Inner 2 and the Bottom side.`,
  release:ABSENT,branch:'Every pin lights up as the pointer crosses it, with its number in the tooltip, and goes out when the pointer leaves.',
  run:onBoard('TOP',async page=>{const counts={};let bad=0;for(const side of SIDES){await showSide(page,side);await page.locator('#fit').click();const at=await page.evaluate(side=>PCB_BOARD.pads.filter(p=>p.name==='CN755'&&p.layer===side).map(p=>({id:p.id,...testArt.centre(p.id)})),side);counts[side]=at.length;
    for(const p of at){await page.mouse.move(p.x,p.y);if(await page.evaluate(()=>testArt.all('.pad-hover').map(e=>e.id).join())!==p.id)bad++;}await page.mouse.move(3,3);await page.waitForTimeout(200);if(await page.evaluate(()=>testArt.all('.pad-hover,.net-hover').length))bad++;}
   return {pass:!bad&&SIDES.every(s=>counts[s]===100),detail:`pins hovered with a real pointer: ${JSON.stringify(counts)}; ${bad} failed`};})},
 {id:15,name:'Show opposite and Opposite Transparency on an inner layer',
  steps:`Choose ${B} and show Inner 1. Click Show opposite and inner traces/pads once. Type CN160 in the search box and click the result CN160 · TOP · pin 12, then show Inner 1 again. Then click the button with a solid square in front of a dashed one and drag its slider to 100%.`,
  release:ABSENT,branch:'The +5V pads of the Top and Bottom sides show faintly, then the copper of both sides shows in orange. No black patches either way.',
  run:onBoard('IN1',async page=>{await page.locator('.opposite-control').click();await pick(page,'CN160','click_TOP_11679','CN160 · TOP · pin 12');await showSide(page,'IN1');const ghosts=await page.evaluate(()=>[...new Set(testArt.all('.opposite-side-ghost').map(e=>e.parentNode.id))].sort().join());await page.locator('#overlayToggle').click();await page.locator('#overlayOpacity').focus();await page.keyboard.press('End');const value=await page.locator('#overlayValue').textContent();await page.keyboard.press('Escape');await page.locator('#fit').click();const share=await blackShare(page);return {pass:/layer_CLB/.test(ghosts)&&/layer_CLT/.test(ghosts)&&value==='100%'&&share<LIMIT,detail:`faint items on ${ghosts}; slider at ${value}; ${share.toFixed(2)}% black (holes)`};})},
 {id:16,name:'Accelerated rendering off',
  steps:`Choose ${B}. Click Settings and untick Accelerated rendering. When the page has reloaded, show the Top side, type J500 in the search box and click the result J500 · TOP · pin 1. Then tick Accelerated rendering again.`,
  release:ABSENT,branch:'The board looks the same, and the pin shows GROUND as before.',
  run:onBoard('TOP',async page=>{await page.addInitScript(()=>{window.testArt.drawing='svg';});await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
   const drawn=await page.evaluate(()=>testArt.drawnAs());await showSide(page,'TOP');await page.locator('#fit').click();const share=await blackShare(page);await pick(page,'J500','click_TOP_14341','J500 · TOP · pin 1');const r=await expectPanel(page,GND);return {pass:r.pass&&drawn==='svg'&&share<LIMIT,detail:`drawn as ${drawn}; ${share.toFixed(2)}% black (holes); ${r.detail}`};})},
 {id:17,name:'Changing boards keeps your place',
  steps:`Choose ${B} and show the Bottom side. Type C165A in the search box and click the result C165A · BOT · pin 1. Show Inner 2. Choose Amiga 1200 — Rev 1D.1, then choose ${B} again.`,
  release:ABSENT,branch:'The Amiga 1200 does not show C165A of the Amiga 4000T. Back on the Amiga 4000T, Inner 2 and C165A pin 1 are as you left them, and the search box is empty.',
  run:onBoard('BOT',async page=>{await pick(page,'C165A','click_BOT_36995','C165A · BOT · pin 1');await showSide(page,'IN2');await page.waitForTimeout(800);await switchBoard(page,'a1200-rev1d1');const other=await panel(page);await switchBoard(page,ID);const side=await page.locator('#sideToggle').getAttribute('data-side'),search=await page.locator('#search').inputValue(),r=await expectPanel(page,['C165A · pin 1','PCB net: POWER_GOOD · LINE768']);return {pass:r.pass&&side==='IN2'&&!search&&!other.includes('C165A · pin 1'),detail:`${r.detail}; side ${side}; search box "${search}"`};})},
 {id:18,name:'The data quality report',
  steps:`Choose ${B} and show the Bottom side. Type C165A in the search box and click the result C165A · BOT · pin 1. In the connection panel, click the first View details in data quality report.`,
  release:ABSENT,branch:'The report opens at a row for LINE768 that names C165A.',
  run:onBoard('BOT',async page=>{await pick(page,'C165A','click_BOT_36995','C165A · BOT · pin 1');await page.locator('#selectedInfo .report-link').first().click();const entry=page.locator('[id="line-LINE768"]');await entry.waitFor();await page.waitForTimeout(500);const text=(await entry.innerText()).replace(/\s+/g,' '),box=await entry.boundingBox();return {pass:text.includes('C165A')&&box.y>0&&box.y<900,detail:'the report shows '+text.slice(0,140)};})},
 {id:19,name:'VCC on the Amiga 1200 Rev 1D.1 is unchanged',
  steps:'Choose Amiga 1200 — Rev 1D.1 and show the Top side. Type U49 in the search box and click the result U49 · TOP · pin 2.',
  release:'The panel says PCB net: VCC · PLANE:VCC, with 172 source LINE fragments.',branch:SAME,
  async run(page){await switchBoard(page,'a1200-rev1d1');await showSide(page,'TOP');await pick(page,'U49','click_TOP_7234','U49 · TOP · pin 2');return expectPanel(page,['PCB net: VCC · PLANE:VCC','Plane net assembled from 172 source LINE fragments']);}},
 {id:20,name:'An ordinary signal on another board',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and click Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){await switchBoard(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));return expectPanel(page,['U6 · pin 13','PCB net: _ROMEN · LINE321']);}},
 {id:21,name:'Show opposite and inner traces/pads, step by step',
  steps:`Choose ${B} and show the Bottom side. Type CN761 in the search box and click the result CN761 · BOT · pin 59. Click Show opposite and inner traces/pads four times, and look at the four slots after each click.`,
  release:ABSENT,branch:'The tooltip names the layers shown: Top, then Inner 1 and Inner 2, then Top, Inner 1 and Inner 2, then off. After the second and third clicks, faint tracks join the lit pins of the four slots. After the first and fourth there are none.',
  run:onBoard('BOT',async page=>{const id=await page.evaluate(()=>PCB_BOARD.pads.find(p=>p.name==='CN761'&&p.layer==='BOT'&&p.pinInfo.startsWith('59 ')).id);await pick(page,'CN761',id,'CN761 · BOT · pin 59');const seen=[];
   for(let i=0;i<4;i++){await page.locator('.opposite-control').click();seen.push((await page.locator('.opposite-control').getAttribute('title')).split(': ')[1]+' = '+await page.evaluate(()=>testArt.all('.net-selected.opposite-side-ghost').filter(e=>e.localName==='path'&&/^layer_IN/.test(e.parentNode.id)).length));}
   return {pass:seen.join('; ')==='Top = 0; Inner 1 and Inner 2 = 2; Top, Inner 1 and Inner 2 = 2; off = 0',detail:'layers named = inner tracks shown: '+seen.join('; ')};})}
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
