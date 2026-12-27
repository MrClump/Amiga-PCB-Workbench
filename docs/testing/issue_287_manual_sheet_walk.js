'use strict';
// Issue #287 manual test sheet walk: the ReAmiga 4000CR. It follows each check of the owner's sheet, on the latest
// release and on the new version, each in a fresh browser profile opened from disk with the network off, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_287_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only.
// Three checks run at a time.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,showSide,switchBoard,viewDrawn,viewSaved}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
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
const has=(text,parts)=>{const missing=parts.filter(p=>!text.includes(p));return {pass:!missing.length,detail:missing.length?`missing: ${missing.join(', ')} in: ${text.slice(0,200)}`:`shows ${parts.join('; ')}`};};
const absent=async page=>{const n=await page.locator(`#boardSelect option[value="${ID}"]`).count();return {pass:!n,detail:n?'the board is in the menu':'the board is not in the menu'};};
const check=(id,name,yourCheck,steps,expected,run,more={})=>({id,name,yourCheck,steps:START+steps,release:NONE,branch:expected,run:async(page,version)=>{
 if(version==='release')return absent(page);
 if((await absent(page)).pass)throw new Error(LABEL+' is not in the board menu');
 if(!run)return null; // for the owner to judge
 await choose(page,ID);await page.keyboard.press('Escape');return run(page);},...more});

const checks=[
 {id:1,name:'The board is in the menu',yourCheck:true,steps:'Open the board menu.',release:'Ten boards. There is no ReAmiga.',branch:`Eleven boards. The last is ${LABEL}. Choosing it shows the board.`,
  async run(page,version){const names=(await page.locator('#boardSelect option').allInnerTexts()).map(t=>t.trim());
   if(version==='release')return {pass:names.length===10&&!names.some(n=>n.includes('ReAmiga')),detail:`${names.length} boards; last: ${names.at(-1)}`};
   if(names.at(-1)!==LABEL)return {pass:false,detail:`${names.length} boards; last: ${names.at(-1)}`};
   await choose(page,ID);return {pass:names.length===11&&await boardId(page)===ID,detail:`${names.length} boards; last: ${names.at(-1)}; it opens`};}},
 check(2,'The Top view looks right',true,'Press the Fit icon, then zoom in on the title and the four memory sockets near the top left, the processor (U100) and the connectors along the right-hand edge.','The board lies on its side: the processor slot (CN651) is along the bottom, as on the Amiga 4000D. The title reads REAMIGA 4000 CR. Lettering, outlines, pads and tracks are sharp and in place, with nothing missing, doubled or spilling over the board edge.'),
 check(3,'The side button steps through four views',false,'Click the side button (the arrow in the top bar) four times.','From Top: Inner 1, Inner 2, Bottom, then Top again. The button has a different icon for each.',async page=>{
  const toggle=page.locator('#sideToggle'),seen=[],icons=new Set();
  for(let i=0;i<5;i++){seen.push(await sideOf(page));icons.add(await toggle.locator('.side-direction').getAttribute('d'));if(i<4){await toggle.click();await viewDrawn(page);}}
  return {pass:seen.join()==='TOP,IN1,IN2,BOT,TOP'&&icons.size===4,detail:`${seen.join(', ')}; ${icons.size} different icons`};}),
 check(4,'The inner views look right',true,'Click the side button once for Inner 1 and look at the whole board. Click it again for Inner 2.','Both are almost all copper, with thin dark lines around a few tracks. Neither shows part names. The holes are in the same places as in the Top view.'),
 check(5,'The Bottom view looks right',true,'Click the side button until its icon is a down arrow. Press the Fit icon, then zoom in on a group of small parts.','The board is mirrored, as if turned over: the memory sockets are now at the top right, and the processor slot is still along the bottom. The lettering beside the small parts reads normally, not backwards.'),
 check(6,'A signal is followed through the board',false,'Type U400 in the search box and choose U400 · TOP · pin 14.','The panel shows PCB net: _CIPL_1, U400 · pin 14, 5 connected component pads and 32 vias, on TOP and BOT.',async page=>{
  await pick(page,'U400','U400 · TOP · pin 14');return has(await panel(page),['PCB net: _CIPL_1','U400 · pin 14','TOPBOT5 connected component pads','32 vias']);}),
 check(7,'Ground selects quickly',true,'Type CN160 in the search box and choose CN160 · TOP · pin 5. Then drag the board and zoom in and out.','The panel shows PCB net: GROUND, 1201 connected component pads and 1092 vias. The ground lights up without a noticeable wait, and dragging and zooming stay smooth.',async page=>{
  const ms=await pick(page,'CN160','CN160 · TOP · pin 5'),r=has(await panel(page),['PCB net: GROUND','1201 connected component pads','1092 vias']);
  return {pass:r.pass&&ms<1000,detail:`${r.detail}; selected in ${ms} ms. Smoothness was not judged`};}),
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
 check(14,'Every board colour looks right',true,'Try each colour in the colour menu on the Top view, then on Inner 1.','Copper, tracks, pads and lettering can be told apart in every colour, much as on the other boards.'),
 {...check(15,'It works on the tablet',true,'Pinch to zoom, drag, tap a pin on a slot, and use the side button.','The board loads. Zooming, dragging and tapping respond as they do on the other boards.'),steps:`On your tablet, open the development site. Choose ${LABEL} in the board menu. Pinch to zoom, drag, tap a pin on a slot, and use the side button.`},
 {...check(16,'The picture on the front page',true,'','The last picture is the ReAmiga 4000CR. It is as sharp as the others, and clicking it opens the board.'),steps:'Open the development site and look at the pictures of the boards. Click the last one.'},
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
 const row={id:item.id,version,browser:'chromium',browserVersion:browser.version()},context=await boardContext(browser,{viewport:{width:1440,height:900},offline:true}),errors=[],outside=[];
 context.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))outside.push(r.url());});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let r;
 try{await page.goto(home(version));await waitForApp(page);r=await item.run(page,version,browser);
  if(!r)return {...row,result:'Not automatable',detail:'A judgement of how it looks or feels'};
  if(errors.length||outside.length)r={pass:false,detail:`${r.detail}; page errors: ${errors.join(' | ')||'none'}; network requests: ${outside.length}`};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...row,result:r.pass?'Pass':'Fail',detail:r.detail};
}
(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),results=[];
 // The slowest check goes first, so that the others run beside it.
 const jobs=checks.flatMap(item=>['release','branch'].map(version=>[item,version])).sort((a,b)=>Boolean(b[0].first)-Boolean(a[0].first));let next=0;
 try{await Promise.all([1,2,3].map(async()=>{while(next<jobs.length)results.push(await runCheck(browser,...jobs[next++]));}));}finally{await browser.close();}
 results.sort((a,b)=>a.id-b.id||(a.version==='release'?-1:1));
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),control,checks:checks.map(({id,name,yourCheck,steps,release,branch})=>({id,name,yourCheck,steps,release,branch})),results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
