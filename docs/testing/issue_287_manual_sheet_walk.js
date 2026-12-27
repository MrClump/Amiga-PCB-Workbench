'use strict';
// Issue #287 manual test sheet walk: the ReAmiga 4000CR. It follows each check of the owner's sheet, on the latest
// release and on the new version, each in a fresh browser profile opened from disk with the network off, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_287_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--pictures=<dir>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --only=<n,n> walks only these checks. --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only.
// Three checks run at a time. --pictures=<dir> saves close views of the board, so that how it looks can be judged too.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {buildOnline}=require('../../scripts/build_online.js');
const {boardContext,waitForApp,showSide,switchBoard,viewDrawn,viewSaved}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
const pictures=(process.argv.find(a=>a.startsWith('--pictures='))||'').slice(11);if(pictures)fs.mkdirSync(pictures,{recursive:true});
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_287_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const ID='reamiga-4000cr',LABEL='ReAmiga 4000CR';
const OTHERS=['a600-rev2a','a1200-rev1d1','a1200-rev2b','cd32-rev3','cd32-rev4-1','a500-rev8a','a2000-rev6a','a2000-eatx-r31','a4000d-rev2','a4000t-rev4'];
const NONE='The board is not in this version.',START=`Choose ${LABEL} in the board menu and press Esc. `;
const home=version=>pathToFileURL(path.join(versions[version],'index.html')).href;

const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ').trim();
const boardId=page=>page.evaluate(()=>window.PCB_BOARD.manifest.id);
const sideOf=page=>page.locator('#sideToggle').getAttribute('data-side');
const choose=async(page,id)=>{if(await boardId(page)!==id)await switchBoard(page,id);};
// Types in the search box and picks the first result with this text in it.
async function pick(page,text,result){
 await page.locator('#search').fill(text);await page.locator('#searchResults button[data-dot]').first().waitFor();
 const ms=await page.evaluate(result=>{const b=[...document.querySelectorAll('#searchResults button[data-dot]')].find(b=>{const t=b.innerText.replace(/\s+/g,' '),i=t.indexOf(result);return i===0&&!/^\d/.test(t.slice(result.length));});if(!b)return null;const t=performance.now();b.click();document.getElementById('pcbSvg').getBoundingClientRect();return performance.now()-t;},result);
 if(ms===null)throw new Error('No search result starts with '+result);
 return Math.round(ms);
}
// A picture of the viewer as it is, or close up on a part.
async function picture(page,name,part){
 if(!pictures)return;
 if(part)await page.evaluate(([name,layer])=>centerOnSvgElement(PCB_BOARD.pads.find(p=>p.name===name&&p.layer===layer).id,22),part);
 await page.mouse.move(2,2);await viewDrawn(page);await page.locator('#pcbSvg').screenshot({path:path.join(pictures,name+'.png'),animations:'disabled'});
}
// Where the pads of some parts are in the fitted view: 0 is the left or top of the board, 1 the right or bottom.
async function places(page,side,parts){
 await showSide(page,side);await page.locator('#fit').click();await viewDrawn(page);
 return page.evaluate(([side,parts])=>{
  const m=testArt.shapeMatrix(),b=testArt.bounds(testArt.all('#pcb_board *')[0]),ends=[[b.x,b.y],[b.x+b.width,b.y+b.height]].map(([x,y])=>new DOMPoint(x,y).matrixTransform(m)),x0=Math.min(ends[0].x,ends[1].x),y0=Math.min(ends[0].y,ends[1].y),w=Math.abs(ends[0].x-ends[1].x),h=Math.abs(ends[0].y-ends[1].y);
  return Object.fromEntries(parts.map(name=>{const at=PCB_BOARD.pads.filter(p=>p.name===name&&p.layer===side).map(p=>testArt.centre(p.id));return [name,at.length?{left:(Math.min(...at.map(p=>p.x))-x0)/w,right:(Math.max(...at.map(p=>p.x))-x0)/w,top:(Math.min(...at.map(p=>p.y))-y0)/h,bottom:(Math.max(...at.map(p=>p.y))-y0)/h}:null];}));
 },[side,parts]);
}
const SOCKETS=['U850','U852','U853','U854'];
// The time between frames while the board is dragged and zoomed with its largest net selected.
async function frameTime(page){
 await page.evaluate(()=>{let best=null;for(const p of PCB_BOARD.pads)if(p.layer==='TOP'&&/^(GROUND|GND)$/i.test(p.signal||'')){best=p;break;}if(best)selectDot(best.id,false);});await page.locator('#fit').click();await page.locator('#zoomIn').click();await viewDrawn(page);
 await page.evaluate(()=>{window.frameTimes=[];let last=performance.now();const tick=now=>{if(!window.frameTimes)return;frameTimes.push(now-last);last=now;requestAnimationFrame(tick);};requestAnimationFrame(tick);});
 await page.mouse.move(600,450);await page.mouse.down();for(let i=1;i<=30;i++)await page.mouse.move(600+i*6,450+i*3);await page.mouse.up();
 for(let i=0;i<10;i++){await page.mouse.wheel(0,i<5?-120:120);await page.waitForTimeout(16);}
 return page.evaluate(()=>{const t=window.frameTimes.sort((a,b)=>a-b);window.frameTimes=null;return Math.round(t[Math.floor(t.length/2)]);});
}
const has=(text,parts)=>{const missing=parts.filter(p=>!text.includes(p));return {pass:!missing.length,detail:missing.length?`missing: ${missing.join(', ')} in: ${text.slice(0,200)}`:`shows ${parts.join('; ')}`};};
const absent=async page=>{const n=await page.locator(`#boardSelect option[value="${ID}"]`).count();return {pass:!n,detail:n?'the board is in the menu':'the board is not in the menu'};};
const check=(id,name,yourCheck,steps,expected,run,more={})=>({id,name,yourCheck,steps:START+steps,release:NONE,branch:expected,run:async(page,version,browser)=>{
 if(version==='release')return absent(page);
 if((await absent(page)).pass)throw new Error(LABEL+' is not in the board menu');
 await choose(page,ID);await page.keyboard.press('Escape');return run(page,browser);},...more});

const checks=[
 {id:1,name:'The board is in the menu',yourCheck:false,steps:'Open the board menu.',release:'Ten boards. There is no ReAmiga.',branch:`Eleven boards. The last is ${LABEL}. Choosing it shows the board.`,
  async run(page,version){const names=(await page.locator('#boardSelect option').allInnerTexts()).map(t=>t.trim());
   if(version==='release')return {pass:names.length===10&&!names.some(n=>n.includes('ReAmiga')),detail:`${names.length} boards; last: ${names.at(-1)}`};
   if(names.at(-1)!==LABEL)return {pass:false,detail:`${names.length} boards; last: ${names.at(-1)}`};
   await choose(page,ID);return {pass:names.length===11&&await boardId(page)===ID,detail:`${names.length} boards; last: ${names.at(-1)}; it opens`};}},
 check(2,'The Top view looks right',false,'Press the Fit icon, then zoom in on the title and the four memory sockets near the top left, the processor (U100) and the connectors along the right-hand edge.','The board lies on its side: the processor slot (CN651) is along the bottom, as on the Amiga 4000D. The title reads REAMIGA 4000 CR. Lettering, outlines, pads and tracks are sharp and in place, with nothing missing, doubled or spilling over the board edge.',async page=>{
  const at=await places(page,'TOP',['CN651','U100',...SOCKETS]);await picture(page,'top');
  const outside=await page.evaluate(()=>{const b=testArt.bounds(testArt.all('#pcb_board path.board')[0]);let n=0,out=0;for(const el of testArt.all('[id^=pads_TOP] *,[id^=copper_TOP] *,#holes *')){if(!el.getBBox)continue;const s=testArt.bounds(el);if(!s||!s.width&&!s.height)continue;n++;if(s.x<b.x-1||s.y<b.y-1||s.x+s.width>b.x+b.width+1||s.y+s.height>b.y+b.height+1)out++;}return {n,out};});
  for(const part of ['U854','U100','CN175'])await picture(page,'top-'+part,[part,'TOP']);
  const slot=at.CN651.top>.85,sockets=SOCKETS.every(s=>at[s].right<.4&&at[s].bottom<.4);
  return {pass:slot&&sockets&&outside.n>5000&&!outside.out,detail:`slot along the bottom: ${slot}; sockets at the top left: ${sockets}; ${outside.out} of ${outside.n} tracks, pads and holes beyond the board edge`};}),
 check(3,'The side button steps through four views',false,'Click the side button (the arrow in the top bar) four times.','From Top: Inner 1, Inner 2, Bottom, then Top again. The button has a different icon for each.',async page=>{
  const toggle=page.locator('#sideToggle'),seen=[],icons=new Set();
  for(let i=0;i<5;i++){seen.push(await sideOf(page));icons.add(await toggle.locator('.side-direction').getAttribute('d'));if(i<4){await toggle.click();await viewDrawn(page);}}
  return {pass:seen.join()==='TOP,IN1,IN2,BOT,TOP'&&icons.size===4,detail:`${seen.join(', ')}; ${icons.size} different icons`};}),
 check(4,'The inner views look right',false,'Click the side button once for Inner 1 and look at the whole board. Click it again for Inner 2.','Both are almost all copper, with thin dark lines around a few tracks. Neither shows part names. The holes are in the same places as in the Top view.',async page=>{const seen=[],holes=()=>page.evaluate(()=>testArt.all('#holes *').filter(e=>e.id||e.classList.contains('hole')).map(e=>{const b=testArt.bounds(e),p=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(testArt.shapeMatrix());return p.x.toFixed(1)+','+p.y.toFixed(1);}).join(' '));
  await showSide(page,'TOP');await page.locator('#fit').click();await viewDrawn(page);const top=await holes();let pass=top.split(' ').length>3000;
  for(const side of ['IN1','IN2']){await showSide(page,side);await page.locator('#fit').click();await viewDrawn(page);await picture(page,side);
   const r=await page.evaluate(()=>{const s=document.getElementById('pcbSvg').getBoundingClientRect();let n=0,plane=0;for(let y=.02;y<1;y+=.02)for(let x=.02;x<1;x+=.02){const el=testArt.hit(Math.round(s.left+s.width*x),Math.round(s.top+s.height*y));if(!el||el.id==='pcbSvg')continue;n++;if(el.id!=='pcb_board'&&el.parentNode?.id!=='pcb_board')plane++;}
    return {copper:Math.round(100*plane/n),names:testArt.all('[id^=silk_]').filter(g=>g.getAttribute('visibility')==='visible').length};}),same=await holes()===top;
   pass=pass&&same&&!r.names&&r.copper>=80;seen.push(`${side}: ${r.copper}% copper, part names shown: ${r.names>0}, holes as in Top: ${same}`);await picture(page,side+'-close',['U100','TOP']);}
  return {pass,detail:seen.join('; ')};}),
 check(5,'The Bottom view looks right',false,'Click the side button until its icon is a down arrow. Press the Fit icon, then zoom in on a group of small parts.','The board is mirrored, as if turned over: the memory sockets are now at the top right, and the processor slot is still along the bottom. The lettering beside the small parts reads normally, not backwards.',async page=>{
  const at=await places(page,'BOT',['CN651',...SOCKETS]),mirrored=await page.evaluate(()=>{const m=testArt.shapeMatrix();return m.a*m.d-m.b*m.c<0;});await picture(page,'bottom');
  const part=await page.evaluate(()=>{const top=new Set(PCB_BOARD.pads.filter(p=>p.layer==='TOP').map(p=>p.name));return PCB_BOARD.pads.filter(p=>p.layer==='BOT'&&!top.has(p.name)&&/^[RC]\d/.test(p.name)).map(p=>p.name);});
  for(const [i,name] of [part[0],part[Math.floor(part.length/2)]].entries())await picture(page,'bottom-close-'+(i+1),[name,'BOT']);
  const slot=at.CN651.top>.85,sockets=SOCKETS.every(s=>at[s].left>.6&&at[s].bottom<.4);
  return {pass:slot&&sockets&&mirrored,detail:`mirrored: ${mirrored}; sockets at the top right: ${sockets}; slot along the bottom: ${slot}`};}),
 check(6,'A signal is followed through the board',false,'Type U400 in the search box and choose U400 · TOP · pin 14.','The panel shows PCB net: _CIPL_1, U400 · pin 14, 5 connected component pads and 32 vias, on TOP and BOT.',async page=>{
  await pick(page,'U400','U400 · TOP · pin 14');return has(await panel(page),['PCB net: _CIPL_1','U400 · pin 14','TOPBOT5 connected component pads','32 vias']);}),
 check(7,'Ground selects quickly',false,'Type CN160 in the search box and choose CN160 · TOP · pin 5. Then drag the board and zoom in and out.','The panel shows PCB net: GROUND, 1201 connected component pads and 1092 vias. The ground lights up without a noticeable wait, and dragging and zooming stay smooth.',async page=>{
  const ms=await pick(page,'CN160','CN160 · TOP · pin 5'),r=has(await panel(page),['PCB net: GROUND','1201 connected component pads','1092 vias']);
  const own=await frameTime(page);await choose(page,'a4000d-rev2');const other=await frameTime(page);
  return {pass:r.pass&&ms<1000&&own<=Math.max(other*1.5,34),detail:`${r.detail}; selected in ${ms} ms; dragging and zooming, ${own} ms a frame, and ${other} ms on the Amiga 4000D`};}),
 check(8,'Clicking plain inner copper selects its net',false,'Show Inner 1 and press the Fit icon. Click plain copper near the middle of the board, away from any hole or track. Press Esc, then do the same on Inner 2.','Inner 1 shows PCB net: +5V. Inner 2 shows PCB net: GROUND.',async page=>{const nets=[];
  for(const side of ['IN1','IN2']){await showSide(page,side);await page.locator('#fit').click();await viewDrawn(page);
   const at=await page.evaluate(()=>{const s=document.getElementById('pcbSvg').getBoundingClientRect(),zone=(x,y)=>testArt.hit(x,y)?.classList?.contains('zone');
    for(let y=.4;y<.6;y+=.01)for(let x=.45;x<.55;x+=.005){const px=Math.round(s.left+s.width*x),py=Math.round(s.top+s.height*y);if([[0,0],[4,0],[-4,0],[0,4],[0,-4]].every(([a,b])=>zone(px+a,py+b)))return {px,py};}return null;});
   if(!at)return {pass:false,detail:side+': no plain copper found'};
   await page.mouse.click(at.px,at.py);nets.push(/PCB net: (\S+)/.exec(await panel(page))?.[1]||'none');await page.keyboard.press('Escape');}
  return {pass:nets.join()==='+5V,GROUND',detail:`Inner 1: ${nets[0]}; Inner 2: ${nets[1]}`};}),
 check(9,'Show opposite works with four layers',false,'Type U400 in the search box and choose U400 · TOP · pin 14. Turn Show opposite on. Then click the side button to go through the views.','Top also shows the Bottom part of the signal, fainter. Bottom shows the Top part. Inner 1 and Inner 2 show both.',async page=>{
  await pick(page,'U400','U400 · TOP · pin 14');await page.locator('label.opposite-control').click();const seen=[];
  for(const side of ['TOP','IN1','IN2','BOT']){await showSide(page,side);await viewDrawn(page);seen.push(side+': '+await page.evaluate(()=>[...new Set(testArt.all('.net-selected.opposite-side-ghost').map(el=>el.parentNode.id.split('_')[1]))].sort().join('+')||'none'));}
  return {pass:seen.join()==='TOP: BOT,IN1: BOT+TOP,IN2: BOT+TOP,BOT: TOP',detail:'fainter parts: '+seen.join(', ')};}),
 check(10,'Labels that disagree have a note',false,'Type D306 in the search box and choose the result with PPOUT.','The panel says that the source labels disagree on this connection, and names D306.',async page=>{
  await page.locator('#search').fill('D306');await page.locator('#searchResults button[data-dot]',{hasText:'PPOUT'}).first().click();return has(await panel(page),['PCB net: PPOUT','The source labels disagree on this connection','D306 at']);}),
 check(11,'A pin that could not be confirmed has no number',false,'Type CN175 in the search box and choose the first result.','The search result says pin —. The panel names CN175 · KEYBOARD, with no pin number.',async page=>{
  await page.locator('#search').fill('CN175');const first=page.locator('#searchResults button[data-dot]').first(),line=(await first.innerText()).replace(/\s+/g,' ');await first.click();const r=has(await panel(page),['CN175 · KEYBOARD']);
  return {pass:r.pass&&line.includes('pin —')&&!/CN175 · pin/.test(await panel(page)),detail:`result: ${line}; panel ${r.detail}`};}),
 check(12,'Slot pins respond to the pointer',false,'Press the Fit icon. Rest the pointer on pins of the processor slot (CN651, along the bottom) and the riser slot (CN452, across the middle).','Each pin lights up under the pointer, and the panel names the slot and that pin.',async page=>{
  await page.locator('#fit').click();await viewDrawn(page);
  const pins=await page.evaluate(()=>window.PCB_BOARD.pads.filter(p=>['CN651','CN452'].includes(p.name)&&p.layer==='TOP'&&p.pinInfo).map(p=>({id:p.id,label:`${p.name} · pin ${p.pinInfo}`,...testArt.centre(p.id)}))),missed=[];
  for(const p of pins){await page.mouse.move(p.x,p.y);const lit=await page.evaluate(()=>testArt.all('.pad-hover').map(el=>el.id).join());if(lit!==p.id||!(await panel(page)).includes(p.label))missed.push(p.label);}
  return {pass:pins.length===300&&!missed.length,detail:missed.length?`${missed.length} of ${pins.length} missed: ${missed.slice(0,6).join(', ')}`:`all ${pins.length} pins respond`};}),
 check(13,'The view and selection come back',false,'Type U400 in the search box and choose U400 · TOP · pin 14. Click the side button once, for Inner 1. Wait a second. Choose Amiga 4000D Rev 2, then choose the ReAmiga again.','The Amiga 4000D shows neither U400 pin 14 nor Inner 1. Back on the ReAmiga, Inner 1 is in view and U400 pin 14 is still selected.',async page=>{
  await pick(page,'U400','U400 · TOP · pin 14');await showSide(page,'IN1');await viewSaved(page);await switchBoard(page,'a4000d-rev2');const away=await sideOf(page),leaked=(await panel(page)).includes('U400');
  await switchBoard(page,ID);const side=await sideOf(page),kept=(await panel(page)).includes('U400 · pin 14');
  return {pass:away!=='IN1'&&!leaked&&side==='IN1'&&kept,detail:`Amiga 4000D: ${away}, U400 shown: ${leaked}; back on the ReAmiga: ${side}, U400 pin 14 selected: ${kept}`};}),
 check(14,'Every board colour looks right',false,'Try each colour in the colour menu on the Top view, then on Inner 1.','Copper, tracks, pads and lettering can be told apart in every colour, much as on the other boards.',async page=>{
  const colours=()=>page.evaluate(()=>testArt.inPage(()=>{const side=document.getElementById('sideToggle').dataset.side,first=(group,selector)=>testArt.el(group)?.querySelector(selector),look=(el,part)=>el?getComputedStyle(el)[part]:'none';
    const copper=testArt.el('copper_'+side)||testArt.all('g').find(g=>g.getAttribute('visibility')==='visible'&&g.querySelector('.draw'));
    return {board:look(testArt.all('.frame')[0],'fill'),track:look(copper.querySelector('path.draw'),'stroke'),pad:look(testArt.all('circle.pads')[0],'fill'),lettering:look(testArt.all('.silk')[0],'stroke')};}));
  const all=async()=>{const got={},names=await page.locator('#pcbColour option').evaluateAll(o=>o.map(x=>x.value));for(const side of ['TOP','IN1']){await showSide(page,side);await page.locator('#fit').click();for(const name of names){await page.locator('#pcbColour').selectOption(name);await viewDrawn(page);got[side+' '+name]=await colours();if(await boardId(page)===ID)await picture(page,'colour-'+name+'-'+side);}}return got;};
  const own=await all();await choose(page,'a2000-eatx-r31');const other=await all(),keys=Object.keys(own);
  const same=keys.every(k=>JSON.stringify(own[k])===JSON.stringify(other[k])),apart=keys.every(k=>new Set([own[k].board,own[k].track,own[k].pad]).size===3&&own[k].lettering!==own[k].board&&own[k].lettering!==own[k].track);
  return {pass:keys.length>=6&&same&&apart,detail:`${keys.length/2} colours on two views; board, tracks, pads and lettering differ: ${apart}; the same colours as on the Amiga 2000 EATX: ${same}`};}),
 {...check(15,'It works on the tablet',true,'Pinch to zoom, drag, tap a pin on a slot, and use the side button.','The board loads. Zooming, dragging and tapping respond as they do on the other boards.',async page=>{
  await page.locator('#fit').click();await viewDrawn(page);const cdp=await page.context().newCDPSession(page),width=async()=>(await page.evaluate(()=>testArt.view()))[2],box=await page.locator('#pcbSvg').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  const send=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  const before=await width();await send('touchStart',[[x-40,y],[x+40,y]]);for(let d=45;d<=80;d+=5)await send('touchMove',[[x-d,y],[x+d,y]]);await send('touchEnd',[]);await viewDrawn(page);const zoomed=before/await width();
  const from=await page.evaluate(()=>testArt.view());await send('touchStart',[[x,y]]);for(let d=10;d<=100;d+=10)await send('touchMove',[[x+d,y]]);await send('touchEnd',[]);await viewDrawn(page);const to=await page.evaluate(()=>testArt.view()),moved=(from[0]-to[0])*box.width/to[2];
  const pin=await page.evaluate(()=>{const p=PCB_BOARD.pads.find(p=>p.name==='CN651'&&p.layer==='TOP'&&p.pinInfo==='100');centerOnSvgElement(p.id,10);return p.id;});await viewDrawn(page);const at=await page.evaluate(id=>testArt.centre(id),pin);await page.touchscreen.tap(at.x,at.y);const named=(await panel(page)).includes('CN651 · pin 100');
  await page.locator('#sideToggle').tap();await viewDrawn(page);const side=await sideOf(page);
  return {pass:Math.abs(zoomed-2)<.05&&Math.abs(moved)>60&&named&&side==='IN1',detail:`simulated fingers: pinch zoomed ${zoomed.toFixed(2)} times; drag moved the board ${Math.round(Math.abs(moved))} of 100 px; tap selects CN651 pin 100: ${named}; side button: ${side}. A real tablet was not used`};},{touch:true}),steps:`On your tablet, open the development site. Choose ${LABEL} in the board menu. Pinch to zoom, drag, tap a pin on a slot, and use the side button.`},
 {...check(16,'The picture on the front page',false,'','The last picture is the ReAmiga 4000CR. It is as sharp as the others, and clicking it opens the board.',async(page,browser)=>{
  // The website, built from the commit checked out, with nothing fetched from the real one.
  const work=fs.mkdtempSync(path.join(os.tmpdir(),'pcb-287-walk-')),site='https://dev.amigapcbworkbench.app',types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'},own=await boardContext(browser,{viewport:page.viewportSize()});
  try{buildOnline({root:versions.branch,out:path.join(work,'site'),commit:'HEAD',noIndex:true});
   await own.route(/^https?:/,route=>{const url=new URL(route.request().url());if(url.origin!==site)return route.abort();let file=decodeURIComponent(url.pathname).slice(1);if(!file||file.endsWith('/'))file+='index.html';const full=path.join(work,'site',file);return fs.existsSync(full)?route.fulfill({body:fs.readFileSync(full),contentType:types[path.extname(full)]||'application/octet-stream'}):route.fulfill({status:404,body:''});});
   const tab=await own.newPage();await tab.goto(site+'/');await tab.waitForLoadState('load');const cards=tab.locator('.board');await cards.last().scrollIntoViewIfNeeded();await tab.waitForFunction(()=>[...document.querySelectorAll('.board img')].at(-1).naturalWidth>0);
   const r=await cards.evaluateAll(all=>all.map(c=>{const i=c.querySelector('img'),b=i.getBoundingClientRect();return {href:c.getAttribute('href'),label:c.innerText.replace(/\s+/g,' ').trim(),sharp:i.naturalWidth/b.width,width:Math.round(b.width)};})),last=r.at(-1);
   if(pictures){await tab.evaluate(()=>Promise.all([...document.querySelectorAll('.board img')].map(i=>{i.loading='eager';return i.decode().catch(()=>{});})));await tab.screenshot({path:path.join(pictures,'front-page.png')});}
   await Promise.all([tab.waitForEvent('load'),cards.last().click()]);await waitForApp(tab);const opened=await boardId(tab);
   return {pass:r.length===11&&last.href==='board/'+ID+'/'&&last.sharp>=1&&last.sharp>=.9*Math.min(...r.slice(0,-1).filter(c=>c.sharp>0).map(c=>c.sharp))&&opened===ID,detail:`${r.length} pictures; last: ${last.label}, ${last.sharp.toFixed(1)} picture pixels for each on the screen; it opens ${opened}`};
  }finally{await own.close();fs.rmSync(work,{recursive:true,force:true});}}),steps:'Open the development site and look at the pictures of the boards. Click the last one.'},
 check(17,'The data-quality report gives the terms',false,'Click Settings (the gear), then Data quality report. Read the top of the report, then close it with the cross.','It is headed ReAmiga 4000CR. It credits John Hertell and Róbert Tihanyi, says that AmigaKit is not allowed to sell the board data, and gives 823 components, 4,435 component pads and 3,210 vias.',async page=>{
  await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').getByText('Data quality report').click();await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length>0);
  const r=has((await page.locator('#reportDialog').innerText()).replace(/\s+/g,' '),['ReAmiga 4000CR','John Hertell and Róbert Tihanyi','AmigaKit is not allowed to sell','823 Components','4,435 Component pads','3,210 Vias']);
  await page.locator('#reportClose').click();const closed=!await page.locator('#reportDialog').evaluate(d=>d.open);return {pass:r.pass&&closed,detail:`${r.detail}; the cross closes it: ${closed}`};}),
 {id:18,name:'The terms are with the app',yourCheck:false,steps:'Open the version\'s folder and look for licenses, then reamiga-4000cr.',release:'There is no reamiga-4000cr folder.',branch:'The folder holds AboutThis.txt and NOTICE.txt. The notice names AmigaKit.',
  async run(page,version){const folder=path.join(versions[version],'licenses',ID),files=fs.existsSync(folder)?fs.readdirSync(folder).sort():[];
   if(version==='release')return {pass:!files.length,detail:files.join(', ')||'no such folder'};
   const named=files.includes('NOTICE.txt')&&fs.readFileSync(path.join(folder,'NOTICE.txt'),'utf8').includes('AmigaKit');return {pass:files.join()==='AboutThis.txt,NOTICE.txt'&&named,detail:`${files.join(', ')||'nothing'}; AmigaKit named: ${named}`};}},
 {id:19,name:'The other ten boards look the same (control)',yourCheck:false,steps:'Choose each of the other boards in turn. Look at the Top and Bottom views.',release:'Each board looks as it always has.',branch:'The same as v0.30.00.',first:true,
  async run(page,version,browser){if(version==='release')return {pass:true,detail:'the pictures the new version is compared with'};
   const own=await boardContext(browser,{viewport:page.viewportSize(),offline:true}),other=await own.newPage(),differ=[];let pictures=0;
   try{await other.goto(home('release'));await waitForApp(other);
    const photograph=async(tab,id)=>{const shots=[];await choose(tab,id);for(const side of ['TOP','BOT']){await showSide(tab,side);await tab.locator('#fit').click();await tab.mouse.move(2,2);await viewDrawn(tab);shots.push(await tab.locator('#pcbSvg').screenshot({animations:'disabled'}));}return shots;};
    for(const id of OTHERS){const [a,b]=await Promise.all([other,page].map(tab=>photograph(tab,id)));['Top','Bottom'].forEach((side,i)=>{pictures++;if(!a[i].equals(b[i]))differ.push(id+' '+side);});}
   }finally{await own.close();}
   return {pass:!differ.length,detail:differ.length?'different: '+differ.join(', '):`${pictures} pictures identical to v0.30.00`};}},
 {id:20,name:'An ordinary signal still selects (control)',yourCheck:false,steps:'Choose Amiga 500 Rev 8A. Type LINE321 in the search box and choose U6 · TOP · pin 13.',release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321.',branch:'The same as v0.30.00.',
  async run(page){await choose(page,'a500-rev8a');await pick(page,'LINE321','U6 · TOP · pin 13');return has(await panel(page),['U6 · pin 13','PCB net: _ROMEN · LINE321']);}}
];

async function runCheck(browser,item,version){
 const row={id:item.id,version,browser:'chromium',browserVersion:browser.version()},context=await boardContext(browser,{viewport:{width:1440,height:900},offline:true,hasTouch:Boolean(item.touch)}),errors=[],outside=[];
 context.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))outside.push(r.url());});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let r;
 try{await page.goto(home(version));await waitForApp(page);r=await item.run(page,version,browser);
  if(errors.length||outside.length)r={pass:false,detail:`${r.detail}; page errors: ${errors.join(' | ')||'none'}; network requests: ${outside.length}`};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...row,result:r.pass?'Pass':'Fail',detail:r.detail};
}
(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),results=[];
 // The slowest check goes first, so that the others run beside it.
 const only=(process.argv.find(a=>a.startsWith('--only='))||'').slice(7).split(',').filter(Boolean).map(Number);
 const jobs=checks.filter(item=>!only.length||only.includes(item.id)).flatMap(item=>['release','branch'].map(version=>[item,version])).sort((a,b)=>Boolean(b[0].first)-Boolean(a[0].first));let next=0;
 try{await Promise.all([1,2,3].map(async()=>{while(next<jobs.length)results.push(await runCheck(browser,...jobs[next++]));}));}finally{await browser.close();}
 results.sort((a,b)=>a.id-b.id||(a.version==='release'?-1:1));
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),control,checks:checks.map(({id,name,yourCheck,steps,release,branch})=>({id,name,yourCheck,steps,release,branch})),results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
