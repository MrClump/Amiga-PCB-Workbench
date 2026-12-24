'use strict';
// Issue #28 manual test sheet walk: Amiga 1200 Rev 2B. It follows each check of the owner's sheet as worded,
// in a fresh page opened from disk, on the latest release and on the new version, and prints one result per
// check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. Each check carries its own sheet
// wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_28_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_28_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const ID='a1200-rev2b',B='Amiga 1200 — Rev 2B',ABSENT=`${B} is not in the board menu.`,SAME='The same as v0.19.00.',INNER='Part of this connection is on an inner layer, which is not shown.';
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
// How much of the board picture is black: holes only, a few per cent, if no hidden artwork shows.
async function blackShare(page){
 await page.waitForTimeout(500);const png=(await page.screenshot({clip:await page.locator('#pcbSvg').boundingBox()})).toString('base64'),judge=await page.context().newPage();
 const share=await judge.evaluate(async png=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const x=c.getContext('2d');x.drawImage(image,0,0);
  const d=x.getImageData(0,0,image.width,image.height).data,green=[];let black=0,all=0;for(let y=0;y<image.height;y++){let row=0;for(let i=y*image.width*4;i<(y+1)*image.width*4;i+=4)if(d[i+1]>70)row++;green.push(row>image.width/2);}
  const top=green.indexOf(true),bottom=green.lastIndexOf(true);for(let y=top;y<=bottom;y++)for(let i=y*image.width*4;i<(y+1)*image.width*4;i+=4){all++;if(d[i]<30&&d[i+1]<30&&d[i+2]<30)black++;}return 100*black/all;},png);
 await judge.close();return share;
}
const wholeSide=side=>onBoard(side,async page=>{
 await page.locator('#fit').click();const share=await blackShare(page);
 const pins=await page.evaluate(()=>testArt.inPage(()=>['click_TOP_CONNT150','click_TOP_CONNT148','click_BOT_CONNB149'].map(id=>{const b=testArt.el(id).getBBox(),c=document.createElement('canvas').getContext('2d');return c.isPointInPath(new Path2D(PCB_BOARD.manifest.viewportClip.d),b.x+b.width/2,b.y+b.height/2);})));
 return {pass:share<3&&pins.every(Boolean),detail:`${share.toFixed(2)}% of the picture black (holes); trapdoor pins 148 to 150 inside the outline: ${pins.every(Boolean)?'yes':'no'}`};
});
const VCC=['PCB net: VCC · PLANE:VCC','282 connected component pads','324 vias'];

const checks=[
 {id:1,name:'The whole board, Top side',yourCheck:true,
  steps:`Choose ${B}, show the Top side and click Fit. Compare it with your real Rev 2B board: the outline, the connectors, the chips and the printing. Then set the colour menu to White and to Black and look each time.`,
  release:ABSENT,branch:'The board looks right in all three colours, with an even border on all four sides. There are no black patches; drilled holes are black. The trapdoor connector has pins right up to the printed 150.',run:wholeSide('TOP')},
 {id:2,name:'The whole board, Bottom side',yourCheck:true,
  steps:`Choose ${B}, show the Bottom side and click Fit. Compare it with the underside of your real board.`,
  release:ABSENT,branch:'The board looks right, turned over as if in your hand, so it is mirrored left to right. No black patches, and no lettering outside the board.',run:wholeSide('BOT')},
 {id:3,name:'C2A pin 2 is on VCC (question 4 from the planning chat)',yourCheck:true,
  steps:`Choose ${B} and show the Bottom side. Type C2A in the search box and click the result C2A · BOT · pin 2. Look at the pin: one short track runs from it to a via. Click Clear selection, then do the same with C2B · BOT · pin 2 and compare. If you like, look at the same two parts on your real board.`,
  release:ABSENT,branch:'Both look alike: one short track to one via, and all of VCC is highlighted. For C2A the panel says C2A pin 2 joins VCC without a source label. This is the check you asked for when you agreed to join C2A to VCC, on 24 December 2026. The picture from that question is A1200-Rev-2B-C2A-and-C2B.png.',
  run:onBoard('BOT',async page=>{await pick(page,'C2A','click_BOT_13842','C2A · BOT · pin 2');const r=await expectPanel(page,[...VCC,'C2A pin 2 joins VCC without a source label.']);await page.locator('#clearTrace').click();await pick(page,'C2B','click_BOT_13870','C2B · BOT · pin 2');const other=await expectPanel(page,VCC);return {pass:r.pass&&other.pass,detail:'C2A: '+r.detail+'; C2B: '+other.detail};})},
 {id:4,name:'A trapdoor VCC pin that the source lists as ground',yourCheck:true,
  steps:`Choose ${B} and show the Top side. Type P1A in the search box and click the result P1A · TOP · pin 10. Read the connection panel.`,
  release:ABSENT,branch:'The panel says PCB net: VCC · PLANE:VCC, not GROUND, and its notes say that 11 trapdoor connector pins are recorded on GROUND in the source.',
  run:selecting('TOP','P1A','click_TOP_CONNT10','P1A · TOP · pin 10',[...VCC,'11 trapdoor connector pins are recorded on GROUND in the source.'],['PCB net: GROUND'])},
 {id:5,name:'Tablet: loading, zoom and ground',yourCheck:true,
  steps:`On your tablet, open the development site and choose ${B}. Pinch to zoom and drag the board on both sides. Then type P1B in the search box, tap the result P1B · BOT · pin 9, and tap Clear selection.`,
  release:ABSENT,branch:'The board loads, zooms and drags about as well as the Amiga 1200 — Rev 1D.1. The panel says GROUND, and the wait for ground to light up is no worse than on that board.',
  run:onBoard('BOT',async page=>{const start=Date.now();await pick(page,'P1B','click_BOT_CONNB9','P1B · BOT · pin 9');const r=await expectPanel(page,['PCB net: GROUND · LINE1','655 connected component pads','509 vias']);return {...r,detail:r.detail+`; ${Date.now()-start-700} ms on a desktop. Touch and tablet speed are for the owner`};})},
 {id:6,name:'An unconnected trapdoor pin',
  steps:`Choose ${B} and show the Bottom side. Type P1B in the search box and click the result P1B · BOT · pin 1.`,
  release:ABSENT,branch:'Only that pin is highlighted. The panel says N/C, and that no track or via joins the pin.',
  run:onBoard('BOT',async page=>{await pick(page,'P1B','click_BOT_CONNB1','P1B · BOT · pin 1');const lit=await page.evaluate(()=>testArt.all('.net-selected').length),r=await expectPanel(page,['N/C','Not connected (N/C).','No track or via joins this pin'],['GROUND · LINE1']);return {pass:r.pass&&lit===1,detail:r.detail+`; ${lit} item highlighted`};})},
 {id:7,name:'Trapdoor pins 91 and 135',
  steps:`Choose ${B} and show the Bottom side. Type P1B in the search box and click the result P1B · BOT · pin 91. Then do the same for pin 135.`,
  release:ABSENT,branch:'Pin 91 says _AS and pin 135 says _ZORRO. Each has a note that the source records it on another signal.',
  run:onBoard('BOT',async page=>{await pick(page,'P1B','click_BOT_CONNB91','P1B · BOT · pin 91');const a=await expectPanel(page,['PCB net: _AS · LINE589','pin 91 is recorded on _DS']);await pick(page,'P1B','click_BOT_CONNB135','P1B · BOT · pin 135');const b=await expectPanel(page,['PCB net: _ZORRO · LINE842','pin 135 is recorded on _WIDE']);return {pass:a.pass&&b.pass,detail:a.detail+'; '+b.detail};})},
 {id:8,name:'The VCC supply after FB401',
  steps:`Choose ${B} and show the Top side. Type FB401A in the search box and click the result FB401A · TOP · pin 2, then the result for pin 1.`,
  release:ABSENT,branch:'Pin 2 is on VCC (after FB401), a smaller net of its own with 17 component pads. Pin 1 is on the main VCC net.',
  run:onBoard('TOP',async page=>{await pick(page,'FB401A','click_TOP_6972','FB401A · TOP · pin 2');const a=await expectPanel(page,['VCC (after FB401) · LINE639','17 connected component pads',INNER],['PLANE:VCC']);await pick(page,'FB401A','click_TOP_6973','FB401A · TOP · pin 1');const b=await expectPanel(page,VCC);return {pass:a.pass&&b.pass,detail:'pin 2: '+a.detail+'; pin 1: '+b.detail};})},
 {id:9,name:'The via above U30, still to be tested with a meter (#113)',
  steps:`Choose ${B} and show the Top side. Type 8084 in the search box and click the result Via · TOP with #8084.`,
  release:ABSENT,branch:'The panel says VCC, and a note says the via is still to be checked on a real board (issue #113).',
  run:selecting('TOP','8084','click_TOP_8084','#8084',[...VCC,'The via above U30','issue #113'])},
 {id:10,name:'R205 pin 1 is on ground',
  steps:`Choose ${B} and show the Top side. Type R205 in the search box and click the result R205 · TOP · pin 1.`,
  release:ABSENT,branch:'The panel says PCB net: GROUND, with a note that R205 pin 1 joins GROUND.',
  run:selecting('TOP','R205','click_TOP_7025','R205 · TOP · pin 1',['PCB net: GROUND · LINE1','R205 pin 1 (LINE903) joins GROUND.'])},
 {id:11,name:'MONO, with the via beside C214',
  steps:`Choose ${B} and show the Top side. Type C214 in the search box and click the result C214 · TOP · pin 1.`,
  release:ABSENT,branch:'The panel says PCB net: MONO with 4 connected component pads and 4 vias. The via at the end of the pad lights up with it.',
  run:onBoard('TOP',async page=>{await pick(page,'C214','click_TOP_7131','C214 · TOP · pin 1');const lit=await page.evaluate(()=>testArt.has('click_TOP_7896','net-selected')),r=await expectPanel(page,['PCB net: MONO · LINE768','4 connected component pads','4 vias']);return {pass:r.pass&&lit,detail:r.detail+'; the via '+(lit?'lights up':'does not light up')};})},
 {id:12,name:'R954C has its proper name',
  steps:`Choose ${B} and show the Top side. Type R954C in the search box and click the result R954C · TOP · pin 1.`,
  release:ABSENT,branch:'Both results are named R954C with Resistor 1k\u2126. Pin 1 is on _ZORRO.',
  run:selecting('TOP','R954C','click_TOP_5905','R954C · TOP · pin 1 Resistor 1k\u2126',['R954C · pin 1','PCB net: _ZORRO · LINE842'])},
 {id:13,name:'Hovering the trapdoor connector',
  steps:`Choose ${B}, show the Top side and click Fit. Zoom in on the trapdoor connector and move the pointer slowly down all its pins without clicking. Then do the same on the Bottom side.`,
  release:ABSENT,branch:'Every pin lights up as the pointer crosses it, with its number in the tooltip, and goes out when the pointer leaves. Pin 150 does not: the source has no record for it.',
  run:onBoard('TOP',async page=>{const counts={};let bad=0;for(const side of ['TOP','BOT']){await showSide(page,side);await page.locator('#fit').click();const at=await page.evaluate(side=>PCB_BOARD.pads.filter(p=>/^P1[AB]$/.test(p.name)&&p.layer===side).map(p=>({id:p.id,...testArt.centre(p.id)})),side);counts[side]=at.length;
    for(const p of at){await page.mouse.move(p.x,p.y);if(await page.evaluate(()=>testArt.all('.pad-hover').map(e=>e.id).join())!==p.id)bad++;}await page.mouse.move(3,3);await page.waitForTimeout(200);if(await page.evaluate(()=>testArt.all('.pad-hover,.net-hover').length))bad++;}
   return {pass:!bad&&counts.TOP===74&&counts.BOT===75,detail:`${counts.TOP} Top and ${counts.BOT} Bottom pins hovered with a real pointer; ${bad} failed`};})},
 {id:14,name:'The hidden inner-layer note',
  steps:`Choose ${B} and show the Top side. Type LF1 in the search box and click the result LF1 · TOP · pin 6. Click Fit.`,
  release:ABSENT,branch:'The panel says PCB net: -12V, with the note: '+INNER,
  run:selecting('TOP','LF1','click_TOP_5834','LF1 · TOP · pin 6',['PCB net: -12V · LINE542',INNER])},
 {id:15,name:'Show opposite traces/pads and Opposite Transparency',
  steps:`Choose ${B} and show the Bottom side. Click Show opposite traces/pads. Type C2A in the search box and click the result C2A · BOT · pin 2. Then click the button with a solid square in front of a dashed one and drag its slider to 100%.`,
  release:ABSENT,branch:'The Top side\'s VCC pads show faintly, then the Top side\'s copper shows in orange. No black patches either way.',
  run:onBoard('BOT',async page=>{await page.locator('.opposite-control').click();await pick(page,'C2A','click_BOT_13842','C2A · BOT · pin 2');const ghosts=await page.evaluate(()=>testArt.all('.opposite-side-ghost').length);await page.locator('#overlayToggle').click();await page.locator('#overlayOpacity').focus();await page.keyboard.press('End');const value=await page.locator('#overlayValue').textContent();await page.keyboard.press('Escape');await page.locator('#fit').click();const share=await blackShare(page);return {pass:ghosts>0&&value==='100%'&&share<3,detail:`${ghosts} faint items; slider at ${value}; ${share.toFixed(2)}% black (holes)`};})},
 {id:16,name:'Accelerated rendering off',
  steps:`Choose ${B}. Click Settings and untick Accelerated rendering. When the page has reloaded, show the Top side, type P1A in the search box and click the result P1A · TOP · pin 10. Then tick Accelerated rendering again.`,
  release:ABSENT,branch:'The board looks the same, and the pin shows VCC as before.',
  run:onBoard('TOP',async page=>{await page.addInitScript(()=>{window.testArt.drawing='svg';});await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
   const drawn=await page.evaluate(()=>testArt.drawnAs());await showSide(page,'TOP');await page.locator('#fit').click();const share=await blackShare(page);await pick(page,'P1A','click_TOP_CONNT10','P1A · TOP · pin 10');const r=await expectPanel(page,VCC);return {pass:r.pass&&drawn==='svg'&&share<3,detail:`drawn as ${drawn}; ${share.toFixed(2)}% black (holes); ${r.detail}`};})},
 {id:17,name:'Changing boards keeps your place',
  steps:`Choose ${B} and show the Bottom side. Type C2A in the search box and click the result C2A · BOT · pin 2. Choose Amiga 1200 — Rev 1D.1, then choose ${B} again.`,
  release:ABSENT,branch:'Rev 1D.1 does not show C2A pin 2 of the Rev 2B. Back on the Rev 2B, the Bottom side and C2A pin 2 are as you left them, and the search box is empty.',
  run:onBoard('BOT',async page=>{await pick(page,'C2A','click_BOT_13842','C2A · BOT · pin 2');await page.waitForTimeout(800);await switchBoard(page,'a1200-rev1d1');const other=await panel(page);await switchBoard(page,ID);const side=await page.locator('#sideToggle').getAttribute('data-side'),search=await page.locator('#search').inputValue(),r=await expectPanel(page,['C2A · pin 2',...VCC]);return {pass:r.pass&&side==='BOT'&&!search&&!other.includes('C2A · pin 2'),detail:`${r.detail}; side ${side}; search box "${search}"`};})},
 {id:18,name:'The data quality report',
  steps:`Choose ${B} and show the Bottom side. Type P1B in the search box and click the result P1B · BOT · pin 1. In the connection panel, click View details in data quality report.`,
  release:ABSENT,branch:'The report opens at the row for P1B pin 1, in the list headed Corrected pads.',
  run:onBoard('BOT',async page=>{await pick(page,'P1B','click_BOT_CONNB1','P1B · BOT · pin 1');await page.locator('#selectedInfo .report-link').click();const entry=page.locator('[id="line-NULL_PAD:click_BOT_CONNB1"]');await entry.waitFor();await page.waitForTimeout(500);const heading=await entry.evaluate(el=>el.closest('section').querySelector('h2').textContent),box=await entry.boundingBox();return {pass:heading==='Corrected pads'&&box.y>0&&box.y<900,detail:`the report shows ${(await entry.innerText()).replace(/\s+/g,' ')} under ${heading}`};})},
 {id:19,name:'VCC on the Rev 1D.1 is unchanged',
  steps:'Choose Amiga 1200 — Rev 1D.1 and show the Top side. Type U49 in the search box and click the result U49 · TOP · pin 2.',
  release:'The panel says PCB net: VCC · PLANE:VCC, with 172 source LINE fragments.',branch:SAME,
  async run(page){await switchBoard(page,'a1200-rev1d1');await showSide(page,'TOP');await pick(page,'U49','click_TOP_7234','U49 · TOP · pin 2');return expectPanel(page,['PCB net: VCC · PLANE:VCC','Plane net assembled from 172 source LINE fragments']);}},
 {id:20,name:'An ordinary signal on another board',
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
