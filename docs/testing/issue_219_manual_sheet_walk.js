'use strict';
// Issue #219 manual test sheet walk: middle click and long press. It follows each check of the owner's sheet
// as worded, in a fresh page opened from disk, on the latest release and on the new version, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says.
// The sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_219_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// The mouse is real input. The tablet checks use Chromium's emulated touch screen, so they need Chromium and
// say nothing about Firefox's own long press or a real finger. Autoscroll does not show in a headless browser.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_219_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const DESKTOP={width:1400,height:900},TABLET={width:1280,height:800};
const SAME='The same as v0.19.00.',A500='Amiga 500 — Rev 8A',A1200='Amiga 1200 — Rev 1D.1',A4000D='Amiga 4000D — Rev 2',A4000T='Amiga 4000T — Rev 4';
const absent=name=>name+' is not in the board menu.';

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
// What the owner would see: the view, the panel, and whether all that is drawn of the connection is in view.
const look=async page=>{await frames(page);return page.evaluate(()=>{
 const r=document.getElementById('pcbSvg').getBoundingClientRect(),m=testArt.shapeMatrix(),fit=window.PCB_BOARD.manifest.viewBox,box=document.getElementById('showOppositeSide');
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;const lit=testArt.all('.net-selected').filter(e=>!e.classList.contains('draw2'));
 for(const e of lit){const b=testArt.bounds(e);if(!b.width&&!b.height)continue;for(const [x,y] of [[b.x,b.y],[b.x+b.width,b.y+b.height]]){const p=new DOMPoint(x,y).matrixTransform(m);x0=Math.min(x0,p.x);y0=Math.min(y0,p.y);x1=Math.max(x1,p.x);y1=Math.max(y1,p.y);}}
 const scale=testArt.matrix().a;
 return {lit:lit.length,ghosts:lit.filter(e=>e.classList.contains('opposite-side-ghost')).length,opposite:box.checked,title:box.closest('label').title,
  view:testArt.viewText(),zoom:scale/Math.min(r.width/fit.width,r.height/fit.height),all:lit.length>0&&x0>=r.left-1&&y0>=r.top-1&&x1<=r.right+1&&y1<=r.bottom+1,
  fills:Math.max((x1-x0)/r.width,(y1-y0)/r.height),x:r.left+r.width/2,y:r.top+r.height/2,panel:document.getElementById('selectedInfo').innerText.replace(/\s+/g,' ')};
});};
const open=async(page,label,side)=>{const id=await page.locator('#boardSelect option').evaluateAll((all,label)=>all.find(o=>o.textContent.trim()===label)?.value,label);if(!id)throw new Error(label+' is not in the board menu');
 if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);await showSide(page,side);};
// Searches for a part and picks the result for one pad, as a person would. The view then has it in the middle.
async function pick(page,part,shows,tap){
 await page.locator('#search').fill(part);const wanted=page.locator('#searchResults button[data-dot]').filter({hasText:new RegExp('^\\s*'+shows.replace(/ · /g,'\\s*·\\s*')+'(?!\\d)')}).first();
 await wanted.waitFor();const id=await wanted.getAttribute('data-dot');if(tap)await wanted.tap();else await wanted.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));await page.waitForTimeout(300);return id;
}
async function middle(page,id){const at=await look(page);const hit=await page.evaluate(({x,y})=>testArt.hit(x,y)?.id,at);if(hit!==id)throw new Error(`the pad is not in the middle: ${hit} is`);return at;}
const clear=async(page,tap)=>{const b=page.locator('#clearTrace');if(tap)await b.tap();else await b.click();};
const wheelButton=(page,at)=>page.mouse.click(at.x,at.y,{button:'middle'});
// A place in view, on the board, with no pad or track within a few pixels.
const plain=page=>page.evaluate(()=>{const r=document.getElementById('pcbSvg').getBoundingClientRect(),lines=id=>id&&(ELEMENT_TO_LINE.has(id)||DOT_MAP.has(id));
 for(let d=20;d<400;d+=10)for(let a=0;a<16;a++){const x=Math.round(r.left+r.width/2+d*Math.cos(a*Math.PI/8)),y=Math.round(r.top+r.height/2+d*Math.sin(a*Math.PI/8));if([[0,0],[6,0],[-6,0],[0,6],[0,-6]].every(([i,j])=>!lines(testArt.hit(x+i,y+j)?.id)))return {x,y};}return null;});
const touch=async page=>{const cdp=await page.context().newCDPSession(page);return (type,...points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id:id+1}))});};
const hold=async(page,at,ms=800)=>{const send=await touch(page);await send('touchStart',[at.x,at.y]);await page.waitForTimeout(ms);const held=await look(page);await send('touchEnd');await page.waitForTimeout(400);return held;};
const times=v=>v.zoom.toFixed(1)+'× the fitted size',say=(a,b)=>`${times(a)} before, ${times(b)} after; ${b.lit?`${b.lit} shapes lit, ${b.ghosts} of them on other sides, ${b.all?'all':'not all'} in view`:'nothing selected'}`;
const still=(a,b)=>a.view===b.view;
// The whole connection in view, filling most of it, and the other sides drawn.
const whole=b=>b.all&&b.fills>.8&&b.opposite&&b.ghosts>0;
const nothing=(a,b)=>still(a,b)&&!b.lit&&!b.opposite;

const FIND=(board,side,part,result)=>`Choose ${board} and show the ${side} side. Type ${part} in the search box and click the result ${result}.`;
const TAPFIND=`Choose ${A500} and show the Top side. Type U6 in the search box and tap the result U6 · TOP · pin 16.`;
const NOTHING='Nothing is selected, and the view does not change.';
// Clears the selection, middle-clicks the pad in the middle, and expects the whole connection.
const pressed=(board,side,part,shows,wanted)=>async(page,version)=>{
 if(version==='release'&&!await page.locator('#boardSelect option',{hasText:board}).count())return {pass:true,detail:'the board is not listed'};
 await open(page,board,side);const id=await pick(page,part,shows);await clear(page);const a=await middle(page,id);await wheelButton(page,a);const b=await look(page);
 return {pass:version==='release'?nothing(a,b):whole(b)&&b.zoom<a.zoom&&wanted.every(w=>b.panel.includes(w)||b.title.includes(w)),detail:say(a,b)+'; '+b.title};
};

const checks=[
 {id:1,name:'Press and hold on the tablet (the main risk)',yourCheck:true,touch:true,
  steps:`On your Android tablet, open the development site in Firefox. ${TAPFIND} Tap Clear selection. The pad is now in the middle of the board area. Press and hold it with one finger until the picture changes, then lift your finger.`,
  release:'The view does not zoom.',branch:'After about half a second the view zooms out to show the whole connection, with a little space round it, and faint tracks of the Bottom side. The panel says U6 · pin 16. It all stays when you lift your finger, and Firefox opens no menu of its own.',
  async run(page,version){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 16',true);await clear(page,true);const a=await middle(page,id),held=await hold(page,a),b=await look(page);
   return {pass:version==='release'?still(a,b):whole(held)&&whole(b)&&still(held,b)&&b.zoom<a.zoom&&b.panel.includes('U6 · pin 16'),detail:say(a,b)};}},
 {id:2,name:'How long the press takes',yourCheck:true,automatic:'needs a person to judge',
  steps:`On your Android tablet, open the development site in Firefox. Choose ${A500} and tap Fit. Pinch to zoom in until the pins of a chip are easy to touch. Press and hold a pin until the picture changes, then zoom in again and do the same on four other pins. Hold your finger as you naturally would.`,
  release:'A press and hold does not zoom.',branch:'All five zoom to their connection. Half a second feels right: you are not left waiting, and it does not go off by accident. In Notes, say if it should be longer or shorter, and if a press ever did nothing.'},
 {id:3,name:'Drag, pinch and tap on the tablet are unchanged',yourCheck:true,touch:true,
  steps:`On your Android tablet, open the development site in Firefox. ${TAPFIND} Tap Clear selection. Drag the board a little way with one finger and lift it. Pinch with two fingers to zoom in a little and lift them. Then tap any pad quickly.`,
  release:'The drag moves the board and the pinch zooms, and neither selects anything. The tap selects the pad\'s connection without zooming.',branch:SAME,
  async run(page){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 16',true);await clear(page,true);const a=await middle(page,id),send=await touch(page);
   await send('touchStart',[a.x,a.y]);for(let i=1;i<=10;i++){await send('touchMove',[a.x-6*i,a.y]);await page.waitForTimeout(70);}await send('touchEnd');await page.waitForTimeout(400);const b=await look(page);
   await send('touchStart',[a.x-80,a.y],[a.x+80,a.y]);for(let i=1;i<=10;i++){await send('touchMove',[a.x-80-3*i,a.y],[a.x+80+3*i,a.y]);await page.waitForTimeout(70);}await send('touchEnd');await page.waitForTimeout(400);const c=await look(page);
   const pad=await page.evaluate(()=>{const r=document.getElementById('pcbSvg').getBoundingClientRect();for(const p of BOARD.pads){if(p.layer!=='TOP'||p.name==='Via'||BOARD.isGroundLine(p.traceId))continue;const at=testArt.centre(p.id);if(at.x>r.left+60&&at.x<r.right-60&&at.y>r.top+60&&at.y<r.bottom-60&&testArt.reach(p.id))return testArt.reach(p.id);}return null;});
   await send('touchStart',[pad.x,pad.y]);await page.waitForTimeout(60);await send('touchEnd');await page.waitForTimeout(700);const d=await look(page);
   return {pass:!still(a,b)&&Math.abs(b.zoom/a.zoom-1)<1e-6&&!b.lit&&c.zoom>b.zoom*1.1&&!c.lit&&d.lit>0&&still(c,d)&&!d.opposite,detail:`drag moved: ${!still(a,b)}; ${times(b)}, ${times(c)} after the pinch, nothing selected: ${!b.lit&&!c.lit}; tap: ${d.lit} shapes lit, view unchanged: ${still(c,d)}`};}},
 {id:4,name:'Middle click with a real mouse',yourCheck:true,
  steps:`On your desktop, in Firefox: ${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Click Clear selection. The pad is now in the middle of the board area. Point at it and press the mouse wheel down once, like a button.`,
  release:NOTHING,branch:'The view zooms out to show the whole connection, with a little space round it, and faint tracks of the Bottom side. The panel says U6 · pin 16. The Show opposite button turns blue. No round scrolling marker appears.',
  run:pressed(A500,'TOP','U6','U6 · TOP · pin 16',['U6 · pin 16'])},
 {id:5,name:'Middle click on a plain part of the board',yourCheck:true,
  steps:`On your desktop, in Firefox: ${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Point at a plain part of the board near the pad, where there is no pad or track, and press the mouse wheel down once. Then move the mouse about.`,
  release:'The connection stays selected, and the view does not change.',branch:'The same as v0.19.00. No round scrolling marker appears, and nothing scrolls when you move the mouse.',
  async run(page){await open(page,A500,'TOP');await pick(page,'U6','U6 · TOP · pin 16');const at=await plain(page),a=await look(page);await wheelButton(page,at);await page.mouse.move(at.x+90,at.y+40,{steps:5});const b=await look(page);
   return {pass:still(a,b)&&b.lit===a.lit&&b.lit>0&&!b.opposite,detail:say(a,b)};}},
 {id:6,name:'Middle click on a connection that is already selected',
  steps:`${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Do not clear the selection. Middle-click the pad in the middle of the board area, then middle-click the same pad again.`,
  release:'The connection stays selected, and the view does not change.',branch:'The first middle click zooms out to the whole connection. The second changes nothing. It stays selected both times.',
  async run(page,version){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 16'),a=await middle(page,id);await wheelButton(page,a);const b=await look(page),again=await page.evaluate(id=>testArt.reach(id),id);await wheelButton(page,again);const c=await look(page);
   return {pass:version==='release'?still(a,c)&&c.lit>0:whole(b)&&b.zoom<a.zoom&&still(b,c)&&c.lit===b.lit,detail:say(a,c)};}},
 {id:7,name:'Left click is unchanged',
  steps:`${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Click Clear selection. Left-click the pad in the middle of the board area, then left-click it again.`,
  release:'The first click selects the connection without zooming. The second clears it.',branch:SAME,
  async run(page){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 16');await clear(page);const a=await middle(page,id);await page.mouse.click(a.x,a.y);const b=await look(page);await page.mouse.click(a.x,a.y);const c=await look(page);
   return {pass:b.lit>0&&still(a,b)&&!b.opposite&&!c.lit&&still(a,c),detail:`first click: ${b.lit} shapes lit; second: ${c.lit}; view unchanged: ${still(a,c)}`};}},
 {id:8,name:'Show opposite stays on',
  steps:`${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Middle-click the pad in the middle of the board area. Press F5, and look at the Show opposite button when the board has loaded.`,
  release:'The button is off.',branch:'The button is on (blue).',
  async run(page,version){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 16');await wheelButton(page,await middle(page,id));await page.waitForTimeout(600);await page.reload();await ready(page);const b=await look(page);
   return {pass:b.opposite===(version!=='release'),detail:'after F5 the button is '+(b.opposite?'on':'off')};}},
 {id:9,name:'Middle click on a track',
  steps:`${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Click Clear selection. Middle-click the track that leads away from the pad in the middle of the board area.`,
  release:NOTHING,branch:'The connection is selected, and the view shows all of it.',
  async run(page,version){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 16');await clear(page);const a=await middle(page,id);
   const at=await page.evaluate(id=>{const line=DOT_MAP.get(id).traceId,r=document.getElementById('pcbSvg').getBoundingClientRect();for(const [t,l] of ELEMENT_TO_LINE){if(l!==line)continue;const e=testArt.el(t);if(e?.localName!=='path')continue;const m=testArt.shapeMatrix(),n=e.getTotalLength();for(let i=0;i<=200;i++){const q=e.getPointAtLength(n*i/200),p=new DOMPoint(q.x,q.y).matrixTransform(m),x=Math.round(p.x),y=Math.round(p.y);if(x>r.left+5&&x<r.right-5&&y>r.top+5&&y<r.bottom-5&&testArt.hit(x,y)===e)return {x,y};}}return null;},id);
   if(!at)throw new Error('no track in view');await wheelButton(page,at);const b=await look(page);return {pass:version==='release'?nothing(a,b):whole(b)&&b.zoom<a.zoom,detail:say(a,b)};}},
 {id:10,name:'A short connection is not brought too close',
  steps:`${FIND(A500,'Top','U5','U5 · TOP · pin 25')} Click Fit. Middle-click the same pad: it is on U5, just left of the middle of the board and a little above it.`,
  release:'The view does not change.',branch:'The view zooms in on the connection, no closer than the search result did.',
  async run(page,version){await open(page,A500,'TOP');const id=await pick(page,'U5','U5 · TOP · pin 25'),near=await look(page);await page.locator('#fit').click();const a=await look(page),at=await page.evaluate(id=>testArt.reach(id),id);if(!at)throw new Error('the pad cannot be pointed at');await wheelButton(page,at);const b=await look(page);
   return {pass:version==='release'?still(a,b):b.all&&b.zoom>a.zoom*2&&b.zoom<=near.zoom*1.001,detail:say(a,b)+`; the search result was ${times(near)}`};}},
 {id:11,name:'Ground shows the whole board',
  steps:`${FIND(A500,'Top','U6','U6 · TOP · pin 31')} Click Clear selection. Middle-click the pad in the middle of the board area.`,
  release:NOTHING,branch:'GROUND is selected, and the whole board is in view, as after Fit.',
  async run(page,version){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 31');await clear(page);const a=await middle(page,id);await wheelButton(page,a);const b=await look(page);
   return {pass:version==='release'?nothing(a,b):b.all&&Math.abs(b.zoom-1)<1e-3&&b.opposite&&/GROUND/.test(b.panel),detail:say(a,b)};}},
 {id:12,name:'The Bottom side, which is shown mirrored',
  steps:`${FIND(A1200,'Bottom','U6B','U6B · BOT · pin 2')} Click Clear selection. Middle-click the pad in the middle of the board area.`,
  release:NOTHING,branch:'The view zooms out to show the whole connection, still on the Bottom side, with faint tracks of the Top side.',run:pressed(A1200,'BOT','U6B','U6B · BOT · pin 2',['U6B · pin 2'])},
 {id:13,name:'A board that is shown turned on its side',
  steps:`${FIND(A4000D,'Bottom','CN651','CN651 · BOT · pin 4')} Click Clear selection. Middle-click the pad in the middle of the board area.`,
  release:absent(A4000D),branch:'The view zooms out to show the whole connection, still on the Bottom side, with faint tracks of the Top side.',run:pressed(A4000D,'BOT','CN651','CN651 · BOT · pin 4',['CN651 · pin 4'])},
 {id:14,name:'A board with inner layers',
  steps:`${FIND(A4000T,'Top','CN752','CN752 · TOP · pin 65')} Click Clear selection. Middle-click the pad in the middle of the board area. Then point at the Show opposite button to read its tooltip.`,
  release:absent(A4000T),branch:'The view zooms out to show the whole connection, with faint tracks of the other layers. The tooltip says Show opposite and inner traces/pads: Bottom, Inner 1 and Inner 2.',run:pressed(A4000T,'TOP','CN752','CN752 · TOP · pin 65',['CN752 · pin 65','Show opposite and inner traces/pads: Bottom, Inner 1 and Inner 2'])},
 {id:15,name:'Accelerated rendering off',
  steps:`Click Settings and untick Accelerated rendering (v0.19.00 has no such setting and always draws this way). When the page has reloaded: ${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Click Clear selection. Middle-click the pad in the middle of the board area.`,
  release:NOTHING,branch:'The view zooms out to show the whole connection, with faint tracks of the Bottom side.',
  async run(page,version){if(await page.locator('#acceleratedRendering').count()){await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);await ready(page);if(await page.evaluate(()=>testArt.drawnAs())!=='svg')throw new Error('still drawn on a canvas');await page.evaluate(()=>{testArt.drawing='svg';});await page.addInitScript(()=>{window.testArt.drawing='svg';});}
   return pressed(A500,'TOP','U6','U6 · TOP · pin 16',['U6 · pin 16'])(page,version);}},
 {id:16,name:'Right click, and a drag with the wheel button',
  steps:`${FIND(A500,'Top','U6','U6 · TOP · pin 16')} Right-click a plain part of the board, then press Esc once to close the browser's menu. Then hold the mouse wheel down on the pad in the middle, move the mouse about 2 cm, and let go.`,
  release:'The connection stays selected, and the view does not change.',branch:SAME,
  // A headless browser has no menu, so Esc is not pressed: it would reach the app, and clear the selection.
  async run(page){await open(page,A500,'TOP');const id=await pick(page,'U6','U6 · TOP · pin 16'),a=await middle(page,id),at=await plain(page);await page.mouse.click(at.x,at.y,{button:'right'});const c=await look(page);
   await page.mouse.move(a.x,a.y);await page.mouse.down({button:'middle'});await page.mouse.move(a.x+75,a.y,{steps:5});await page.mouse.up({button:'middle'});const b=await look(page);return {pass:still(a,c)&&still(a,b)&&b.lit===a.lit&&!b.opposite,detail:say(a,b)};}}
];

async function runCheck(browser,browserName,check,version){
 const about={id:check.id,version,browser:browserName,browserVersion:browser.version()};
 if(check.automatic)return {...about,result:'Not automatable',detail:check.automatic};
 const context=await browser.newContext({viewport:check.touch?TABLET:DESKTOP,hasTouch:Boolean(check.touch)}),errors=[];let r;
 // v0.19.00 has only the SVG drawing.
 const svg=!fs.existsSync(path.join(versions[version],'js/canvas-renderer.js'));
 try{await context.addInitScript(pageTools,'canvas');const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  if(svg)await page.addInitScript(()=>{window.testArt.drawing='svg';});
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await ready(page);
  r=await check.run(page,version);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...about,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),jobs=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),results=[];
  // Each check has a browser profile of its own, so two can run at a time.
  try{let next=0;await Promise.all([1,2].map(async()=>{for(let i;(i=next++)<jobs.length;)results[i]=await runCheck(browser,name,jobs[i].check,jobs[i].version);}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
