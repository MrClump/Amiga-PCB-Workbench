'use strict';
// Issue #217 manual test sheet walk: Rev 1D.1 trapdoor pins and silver connector contacts. It follows each
// check of the owner's sheet, in a fresh page opened from disk, on the latest release and on the new version,
// and prints one result per check and version. A pass means that version did what the sheet's expected column
// for it says. The sheet's Automated columns are filled from this output, never by judgement. --json writes
// the sheet wording out with the results.
//
// Usage: node docs/testing/issue_217_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,showSide,switchBoard,waitForApp}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_217_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const A='a1200-rev1d1',R3='cd32-rev3',R4='cd32-rev4-1';
const SAME='The same as v0.19.00.';
// Where the connector fingers run, in board units: horizontal on the A1200, vertical on the CD32 boards.
const FINGERS={[A]:{axis:'x',from:1984,to:2054},[R3]:{axis:'y',from:201.2,to:131.2},[R4]:{axis:'y',from:148.7,to:78.7}};

async function goTo(page,board){
 if(await page.locator('#boardSelect').inputValue()!==board)await switchBoard(page,board);
}
async function open(page,board,side){
 await goTo(page,board);await showSide(page,side);
}
// Every finger on the side in view, sorted along the connector: its path ID and where it lies across it.
const fingers=(page,board,side)=>page.evaluate(({g,side})=>{
 const found=[];
 for(const el of testArt.el(side==='TOP'?'layer_top':'layer_bot').querySelectorAll('path.draw')){
  const v=(el.getAttribute('d')||'').match(/-?\d+(?:\.\d+)?/g)?.map(Number);if(!v||v.length!==4||Math.abs(+el.getAttribute('stroke-width')-7)>.01)continue;
  const [x1,y1,x2,y2]=v,[a,b,c,d]=g.axis==='x'?[x1,x2,y1,y2]:[y1,y2,x1,x2];
  if(Math.abs(a-g.from)<.05&&Math.abs(b-g.to)<.05&&Math.abs(c-d)<.05)found.push({id:el.id,across:c,line:window.PCB_BOARD&&Object.entries(PCB_BOARD.traces).find(([,r])=>r[side==='TOP'?'topCopper':'bottomCopper'].includes(el.id))?.[0]||null});
 }
 return found.sort((a,b)=>a.across-b.across);
},{g:FINGERS[board],side});
// Zooms to a box in the artwork's own coordinates, as a person would pinch or wheel to it.
async function zoomTo(page,id){await page.evaluate(id=>centerOnSvgElement(id,6),id);await page.waitForTimeout(500);}
// The screen point a fraction of the way from the finger's inner end to its outer end (the board edge).
const point=(page,id,along)=>page.evaluate(({id,along})=>{const el=testArt.el(id),p=el.getPointAtLength(el.getTotalLength()*along),s=new DOMPoint(p.x,p.y).matrixTransform(testArt.shapeMatrix());return {x:s.x,y:s.y};},{id,along});
const lit=(page,id)=>page.evaluate(id=>testArt.has(id,'net-selected'),id);
const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ');
// The colour of the picture at a screen point.
async function colourAt(page,judge,at){
 await page.mouse.move(4,4);await page.waitForTimeout(150);
 const png=(await page.screenshot({clip:{x:Math.floor(at.x),y:Math.floor(at.y),width:1,height:1}})).toString('base64');
 return judge.evaluate(async png=>{const i=new Image();i.src='data:image/png;base64,'+png;await i.decode();const c=document.createElement('canvas');c.width=c.height=1;const x=c.getContext('2d');x.drawImage(i,0,0);return [...x.getImageData(0,0,1,1).data].slice(0,3);},png);
}
// The colour the board's pads are drawn in, in the board colour now chosen.
const padColour=page=>page.evaluate(()=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(document.getElementById('pcbSvg')).getPropertyValue('--pad-fill').trim();x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].slice(0,3);});
const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=6);
// Every finger of both sides, in all three board colours: silver on the new version, not on the release.
async function contacts(page,board,version){
 const seen=[],judge=await page.context().newPage();await page.bringToFront();
 for(const theme of ['green','black','white']){
  await page.locator('#pcbColour').selectOption(theme);
  const pads=await padColour(page);
  for(const side of ['TOP','BOT']){
   await showSide(page,side);await page.locator('#fit').click();
   const list=await fingers(page,board,side);
   // Zoomed to a few fingers at a time, so that each is several pixels wide.
   for(let i=0;i<list.length;i++){
    if(i%8===0)await zoomTo(page,list[Math.min(i+4,list.length-1)].id);
    const colour=await colourAt(page,judge,await point(page,list[i].id,.5));
    seen.push({theme,side,id:list[i].id,silver:near(colour,pads),colour});
   }
  }
 }
 const wrong=seen.filter(s=>s.silver!==(version==='branch'));
 return {pass:!wrong.length&&seen.length>0,detail:`${seen.filter(s=>s.silver).length} of ${seen.length} finger samples in the pads' silver${wrong.length?'; first unexpected: '+JSON.stringify(wrong[0]):''}`};
}
// Points at, then clicks, the outer half of one finger, chosen by its position across the connector.
async function pin(page,board,side,across,wanted){
 await open(page,board,side);
 const all=await fingers(page,board,side),target=all.find(f=>Math.abs(f.across-across)<.1);if(!target)throw new Error('no finger at '+across);
 await zoomTo(page,target.id);
 const at=await point(page,target.id,.75),hit=await page.evaluate(p=>testArt.hit(p.x,p.y)?.id||null,at);
 await page.mouse.click(at.x,at.y);await page.waitForTimeout(700);
 const selected=await lit(page,target.id),text=await panel(page);
 const contact=await page.evaluate(id=>testArt.all('rect[id^="contact_"]').some(e=>e.classList.contains('net-selected')),target.id);
 return {hit:hit===target.id,selected,text,contact,ok:selected&&hit===target.id&&text.includes(wanted)};
}
const endPin=(side,wanted)=>async(page,version)=>{
 const r=await pin(page,A,side,762.4,wanted);
 if(version==='release')return {pass:!r.hit&&!r.selected,detail:`outer half ${r.hit?'can':'cannot'} be pointed at; ${r.selected?'selected':'nothing selected'}`};
 return {pass:r.ok&&r.contact,detail:`${r.ok?'panel shows '+wanted:'panel: '+r.text.slice(0,120)}; contact ${r.contact?'lit':'not lit'}`};
};
const cd32Pin=(board,wanted)=>async(page,version)=>{
 const r=await pin(page,board,'TOP',1271.46,wanted);
 return {pass:r.ok&&(version==='release'?!r.contact:r.contact),detail:`${r.ok?'panel shows '+wanted:'panel: '+r.text.slice(0,120)}; contact ${r.contact?'lit':'not there'}`};
};
async function shape(page,version){
 await open(page,A,'TOP');
 const [slot,pin150]=await page.evaluate(()=>{const c=document.createElement('canvas').getContext('2d'),clip=new Path2D(PCB_BOARD.manifest.viewportClip.d);return [[2019,1267],[2019,762.4]].map(([x,y])=>c.isPointInPath(clip,x,y));});
 const want=version==='branch';
 return {pass:slot===!want&&pin150===want,detail:`key slot ${slot?'not cut out':'cut out'}; pin 150 ${pin150?'inside':'outside'} the outline`};
}
// Points at every mapped finger but the two end ones on the A1200: it lights up and clears.
async function others(page){
 const counts=[];let bad=null;
 for(const board of [A,R3,R4]){
  await open(page,board,'TOP');
  for(const side of ['TOP','BOT']){
   await showSide(page,side);await page.locator('#fit').click();
   const list=(await fingers(page,board,side)).filter(f=>f.line&&!(board===A&&Math.abs(f.across-762.4)<.1));
   for(const f of list){
    const at=await point(page,f.id,.75);await page.mouse.move(at.x,at.y);
    const on=await page.waitForFunction(id=>testArt.has(id,'net-hover'),f.id,{timeout:10000}).then(()=>true,()=>false);
    await page.mouse.move(4,4);
    const off=await page.waitForFunction(id=>!testArt.has(id,'net-hover'),f.id,{timeout:10000}).then(()=>true,()=>false);
    if(!on||!off)bad=bad||`${board} ${side} finger at ${f.across}`;
   }
   counts.push(`${board} ${side} ${list.length}`);
  }
 }
 return {pass:!bad,detail:(bad?'first failure: '+bad+'; ':'')+counts.join(', ')};
}
// Pin 8 on the A1200 (row 73 of its fingers) and pin 84 on each CD32 (row 51) have no line in the source.
async function noNet(page){
 const got=[];
 for(const [board,across] of [[A,1492.4],[R3,1781.46],[R4,1781.46]]){
  await open(page,board,'TOP');const before=await panel(page);
  const all=await page.evaluate(({g,across})=>{for(const el of testArt.el('layer_top').querySelectorAll('path.draw')){const v=(el.getAttribute('d')||'').match(/-?\d+(?:\.\d+)?/g)?.map(Number);if(v?.length===4&&Math.abs((g.axis==='x'?v[1]:v[0])-across)<.1&&Math.abs((g.axis==='x'?v[0]:v[1])-g.from)<.05)return el.id;}return null;},{g:FINGERS[board],across});
  if(!all)throw new Error(board+': no finger at '+across);
  await zoomTo(page,all);const at=await point(page,all,.5);await page.mouse.click(at.x,at.y);await page.waitForTimeout(500);
  const selected=await page.evaluate(()=>testArt.all('.net-selected').length);
  got.push({board,selected,same:(await panel(page))===before});
 }
 return {pass:got.every(g=>!g.selected&&g.same),detail:got.map(g=>`${g.board}: ${g.selected} shapes selected`).join(', ')};
}
async function toSvg(page){
 await page.addInitScript(()=>{window.testArt.drawing='svg';});
 await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').uncheck()]);
 await waitForApp(page);
}
async function svgDrawing(page,version){
 if(version==='release')return {pass:!await page.locator('#acceleratedRendering').count(),detail:'no Accelerated rendering setting'};
 await toSvg(page);
 const results=[await endPin('TOP','PCB net: -12V · LINE902')(page,version),await endPin('BOT','PCB net: +12V · PLANE:+12V')(page,version),await cd32Pin(R3,'PCB net: RIGHT · LINE847')(page,version)];
 return {pass:results.every(r=>r.pass),detail:results.map(r=>r.detail).join(' / ')};
}
async function reports(page,version){
 const got=[];
 for(const [board,title] of [[A,'Trapdoor connector contacts'],[R3,'Expansion connector contacts'],[R4,'Expansion connector contacts']]){
  await open(page,board,'TOP');await page.locator('#settingsToggle').click();
  const link=page.locator('#qualityReportLink');let found;
  if(await page.locator('#reportDialog').count()){await link.click();await page.locator('#report h2').first().waitFor();found=await page.locator('#report h2').filter({hasText:title}).count();await page.locator('#reportClose').click();}
  else{const [tab]=await Promise.all([page.context().waitForEvent('page'),page.locator('#settingsMenu a').filter({hasText:/data.quality/i}).click()]);await tab.waitForLoadState();found=await tab.locator('h2').filter({hasText:title}).count();await tab.close();}
  got.push(found);
 }
 return {pass:got.every(n=>n===(version==='branch'?1:0)),detail:'contacts section found on '+got.filter(Boolean).length+' of 3 boards'};
}
const pictures={};
async function control600(page,version){
 await goTo(page,'a600-rev2a');
 if(await page.locator('#acceleratedRendering').count())await toSvg(page);
 const shots=[];
 for(const side of ['TOP','BOT']){await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(4,4);await page.waitForTimeout(800);shots.push((await page.locator('#pcbSvg').screenshot()).toString('base64'));}
 pictures[version]=shots;
 if(version==='release')return {pass:true,detail:'pictures taken for comparison'};
 while(!pictures.release)await page.waitForTimeout(500);
 const differ=await page.evaluate(async([a,b])=>{const load=async s=>{const i=new Image();i.src='data:image/png;base64,'+s;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return x.getImageData(0,0,i.width,i.height).data;};
  const out=[];for(let s=0;s<2;s++){const p=await load(a[s]),q=await load(b[s]);let n=p.length===q.length?0:-1;for(let i=0;n>=0&&i<p.length;i+=4)if(p[i]!==q[i]||p[i+1]!==q[i+1]||p[i+2]!==q[i+2])n++;out.push(n);}return out;},[pictures.release,shots]);
 return {pass:differ.every(n=>n===0),detail:`pixels that differ: Top ${differ[0]}, Bottom ${differ[1]}`};
}

const checks=[
 {id:1,yourCheck:true,name:'Rev 1D.1 pin 150, Top (the reported case)',steps:'Choose Amiga 1200 — Rev 1D.1 and show the Top side. Zoom in on the printed "150" at the top of the trapdoor connector. Point at the outer half of the finger beside it, then click it.',
  release:'The finger stops at the board edge. Pointing and clicking there do nothing.',branch:'The finger is as long as those below it. It lights up, and the panel says PCB net: -12V · LINE902.',run:endPin('TOP','PCB net: -12V · LINE902')},
 {id:2,yourCheck:true,name:'Rev 1D.1 pin 149, Bottom',steps:'Show the Bottom side, which is mirrored. Zoom in on the printed "149". Point at the outer half of the finger beside it, then click it.',
  release:'The same fault as on the Top side.',branch:'The finger is full length. It lights up, and the panel says PCB net: +12V · PLANE:+12V.',run:endPin('BOT','PCB net: +12V · PLANE:+12V')},
 {id:3,yourCheck:true,name:'Rev 1D.1 silver contacts',steps:'Choose Amiga 1200 — Rev 1D.1. Look along the whole connector on both sides. Then set the colour menu to White and to Black and look again.',
  release:'The fingers are the colour of the tracks.',branch:'All the fingers are silver in all three colours, like the board\'s other pads.',async run(page,v){await open(page,A,'TOP');return contacts(page,A,v);}},
 {id:4,yourCheck:true,name:'Rev 1D.1 key slot and shape',steps:'Zoom in between the printed "52" and "50" on the Top side, then "51" and "49" on the Bottom side. Then look at the top end of the connector.',
  release:'White marks show where the slot is, but it is not cut out. The tab starts one finger too low.',branch:'The slot is cut out. The tab starts just above pins 149 and 150. No stray artwork shows beside it.',run:shape},
 {id:5,yourCheck:true,name:'CD32 Rev 3 silver contacts',steps:'Choose CD32 — Rev 3 and look along the whole expansion connector on both sides, in all three board colours.',
  release:'The fingers are the colour of the tracks.',branch:'All the fingers are silver, right up to both ends and beside the key slot.',async run(page,v){await open(page,R3,'TOP');return contacts(page,R3,v);}},
 {id:6,yourCheck:true,name:'CD32 Rev 3 pin 182',steps:'Choose CD32 — Rev 3, show the Top side and zoom in on the printed "182" at the left end of the connector. Point at the finger above it, then click it.',
  release:'It lights up, and the panel says PCB net: RIGHT · LINE847.',branch:'The same, and the whole silver contact lights up.',run:cd32Pin(R3,'PCB net: RIGHT · LINE847')},
 {id:7,yourCheck:true,name:'CD32 Rev 4.1 silver contacts',steps:'Choose CD32 — Rev 4.1 and look along the whole expansion connector on both sides, in all three board colours.',
  release:'The fingers are the colour of the tracks.',branch:'All the fingers are silver, right up to both ends and beside the key slot.',async run(page,v){await open(page,R4,'TOP');return contacts(page,R4,v);}},
 {id:8,name:'CD32 Rev 4.1 pin 182',steps:'Repeat check 6 on CD32 — Rev 4.1.',release:'It lights up, and the panel says PCB net: RIGHT · LINE165.',branch:'The same, and the whole silver contact lights up.',run:cd32Pin(R4,'PCB net: RIGHT · LINE165')},
 {id:9,yourCheck:true,name:'Tablet',steps:'On your tablet, open the development site and choose Amiga 1200 — Rev 1D.1. Show the Top side, pinch to zoom in on "150" and tap the outer half of the finger. Then choose CD32 — Rev 3 and tap the finger above "182".',
  release:'Tapping pin 150 there selects nothing. Tapping pin 182 selects RIGHT.',branch:'Pin 150 selects -12V, and pin 182 selects RIGHT.',run:null},
 {id:10,name:'The other fingers, all three boards',steps:'Point at every other mapped finger on both sides of all three boards.',release:'Each lights up and clears.',branch:'Each lights up over its whole length and clears.',run:others},
 {id:11,name:'Fingers with no net',steps:'Click pin 8 on the Rev 1D.1\'s Top side, then pin 84 on the Top side of each CD32.',release:'Nothing is selected.',branch:'The fingers are silver. Nothing is selected.',run:noNet},
 {id:12,name:'Accelerated rendering off',steps:'In Settings, untick Accelerated rendering. Repeat checks 1, 2 and 6.',release:'Not available in v0.19.00.',branch:'As checks 1, 2 and 6.',run:svgDrawing},
 {id:13,name:'Data quality reports',steps:'On each of the three boards, open Settings, then Data quality report. Find Trapdoor connector contacts or Expansion connector contacts.',release:'There is no such section.',branch:'It says that the contacts are generated, for appearance only.',run:reports},
 {id:14,name:'Control: Amiga 600',steps:'Compare pictures of both sides of the Amiga 600, both drawn as SVG.',release:'—',branch:SAME,run:control600}
];

async function runCheck(browser,check,version){
 if(!check.run)return {id:check.id,version,result:'Not automatable',detail:'needs a real tablet'};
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
 return {id:check.id,version,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),results=[];
 try{for(const check of checks)for(const version of ['release','branch']){const r=await runCheck(browser,check,version);results.push(r);console.log(`check ${r.id} ${r.version} chromium ${browser.version()} ${r.result} — ${r.detail}`);}}
 finally{await browser.close();}
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,browser:browser.version(),checks:sheet,results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
