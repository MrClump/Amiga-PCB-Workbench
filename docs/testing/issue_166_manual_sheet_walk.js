'use strict';
// Issue #166 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one Pass / Fail /
// Not automatable result per check and version. A pass means that version did what the sheet's expected
// column for it says. The sheet's Automated columns are filled from this output, never by judgement.
// Each check carries its own sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_166_manual_sheet_walk.js <release folder> <new version folder>
//          [--browsers=chromium] [--json=<file>] [--control]
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')).map(folder=>path.resolve(folder));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(args.length!==2){console.error('Usage: node docs/testing/issue_166_manual_sheet_walk.js <release folder> <new version folder> [--browsers=chromium] [--json=<file>] [--control]');process.exit(2);}
const folders={release:args[0],branch:control?args[0]:args[1]};
const EATX='a2000-eatx-r31',LABEL='Amiga 2000 EATX — Rev 3.1',OTHERS=['a600-rev2a','a1200-rev1d1','cd32-rev3','cd32-rev4-1','a500-rev8a','a2000-rev6a'];
const NONE='Not available: the release has no EATX board.',SAME='The same as the latest release.',CHOOSE='Choose '+LABEL+' in the board list. ';
const home=version=>pathToFileURL(path.join(folders[version],'index.html')).href;

const boardId=page=>page.evaluate(()=>window.PCB_BOARD.manifest.id);
const choose=async(page,id)=>{
 if(!await page.locator(`#boardSelect option[value="${id}"]`).count())throw new Error(id+' is not in the board list');
 if(await boardId(page)!==id)await switchBoard(page,id);
};
const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ').trim();
const sideOf=page=>page.locator('#sideToggle').getAttribute('data-side');
// Types in the search box and clicks the first result whose first line starts with the given text.
async function pick(page,query,starts){
 await page.locator('#search').fill(query);
 await page.locator('#searchResults button[data-dot]').first().waitFor({timeout:10000});
 const ms=await page.evaluate(starts=>{
  const button=[...document.querySelectorAll('#searchResults button[data-dot]')].find(el=>{const line=el.innerText.trim().split('\n')[0];return line.startsWith(starts)&&!/^\d/.test(line.slice(starts.length));});
  if(!button)return null;
  const t=performance.now();button.click();document.getElementById('pcbSvg').getBoundingClientRect();return performance.now()-t;
 },starts);
 if(ms===null)throw new Error('No search result starts with '+starts);
 return Math.round(ms);
}
// Selected artwork outside the side in view, by side.
const ghosts=page=>page.evaluate(()=>[...new Set([...document.querySelectorAll('#pcbSvg .net-selected.opposite-side-ghost')].map(el=>el.parentNode.id.split('_')[1]))].sort().join('+')||'none');
const has=(text,parts)=>{const missing=parts.filter(part=>!text.includes(part));return {pass:!missing.length,detail:missing.length?'missing: '+missing.join(', ')+' in: '+text.slice(0,160):'panel shows '+parts.join(', ')};};
const noBoard=async page=>{const found=await page.locator('#boardSelect option').filter({hasText:'EATX'}).count();return {pass:!found,detail:found?'the EATX is in the list':'no EATX in the board list'};};
// A check of the new board: the release passes by not having it.
const eatx=run=>async(page,version,context)=>{if(version==='release')return noBoard(page);await choose(page,EATX);return run(page,version,context);};
const look='Not automatable';

const checks=[
 {id:1,name:'The board is in the list',steps:'Open the board list.',
  release:'Six boards. There is no EATX.',branch:'Seven boards. The last is '+LABEL+', after Amiga 2000 Remake — Rev 1.7.',
  async run(page,version){const names=(await page.locator('#boardSelect option').allInnerTexts()).map(t=>t.trim());
   return {pass:version==='release'?names.length===6&&!names.some(n=>n.includes('EATX')):names.length===7&&names[6]===LABEL&&names[5]==='Amiga 2000 Remake — Rev 1.7',detail:`${names.length} boards; last: ${names.at(-1)}`};}},
 {id:2,name:'The Top view looks right',yourCheck:true,look,
  steps:CHOOSE+'Press Fit, then zoom in on a few areas: the title at the top left, the Zorro slots, the CPU slot and the Agnus socket.',
  release:NONE,branch:'The title reads AMIGA B2000 EATX, REV 3.1. Lettering, outlines, pads, tracks and copper areas are sharp and in place, with nothing missing, doubled or spilling over the board edge.'},
 {id:3,name:'The side button steps through four views',yourCheck:true,
  steps:CHOOSE+'Click the side button (the arrow to the left of the layers icon) four times, pausing on each view.',
  release:NONE,branch:'From Top: Inner 1, Inner 2, Bottom, then Top again. The icon is an up arrow for Top, 1 and 2 between lines for the inner views, and a down arrow for Bottom. The icons are easy to tell apart.',
  run:eatx(async page=>{const toggle=page.locator('#sideToggle'),seen=[],icons=new Set();
   for(let i=0;i<5;i++){seen.push((await toggle.getAttribute('aria-label')).replace(' view (switch side)',''));icons.add(await toggle.locator('.side-direction').getAttribute('d'));if(i<4)await toggle.click();}
   return {pass:seen.join()==='Top,Inner 1,Inner 2,Bottom,Top'&&icons.size===4,detail:`${seen.join(', ')}; ${icons.size} different icons`};})},
 {id:4,name:'The inner views look right',yourCheck:true,look,
  steps:CHOOSE+'Click the side button once for Inner 1 and look at the whole board. Click it again for Inner 2.',
  release:NONE,branch:'Inner 1 is almost all one copper area, with a few tracks near the top right. Inner 2 is copper split into areas by thin gaps. Neither shows component lettering. The holes line up with the Top view.'},
 {id:5,name:'The Bottom view looks right',yourCheck:true,look,
  steps:CHOOSE+'Click the side button until the icon is a down arrow. Press Fit, then zoom in on the group of small parts near the middle of the board.',
  release:NONE,branch:'The board is mirrored, as if turned over: the Zorro slots are now on the right. The lettering beside the small parts reads normally, not backwards.'},
 {id:6,name:'A signal is followed through all four layers',
  steps:CHOOSE+'Type CN600 in the search box and click the result that starts with CN600 · TOP · pin 36.',
  release:NONE,branch:'The panel shows A11, PCB net: A11 · NET53, CN600 · pin 36, 25 connected component pads and 16 vias, on Top, Inner 1, Inner 2 and Bottom.',
  run:eatx(async page=>{await pick(page,'CN600','CN600 · TOP · pin 36');const text=await panel(page),r=has(text,['PCB net: A11 · NET53','CN600 · pin 36','25 connected component pads','16 vias']);
   const sides=await page.evaluate(()=>[...new Set([...document.querySelectorAll('#pcbSvg .net-selected')].map(el=>el.parentNode.id.split('_')[1]))].filter(s=>['TOP','IN1','IN2','BOT'].includes(s)).length);
   return {pass:r.pass&&sides===4,detail:`${r.detail}; selected artwork on ${sides} layers`};})},
 {id:7,name:'Ground selects quickly',yourCheck:true,
  steps:CHOOSE+'Type CN600 in the search box and click the result that starts with CN600 · TOP · pin 1. Then drag the board and zoom in and out.',
  release:NONE,branch:'The panel shows PCB net: GROUND · NET1, 1329 connected component pads and 472 vias. The ground copper lights up without a noticeable wait, and dragging and zooming stay smooth.',
  run:eatx(async page=>{const ms=await pick(page,'CN600','CN600 · TOP · pin 1'),r=has(await panel(page),['PCB net: GROUND · NET1','1329 connected component pads','472 vias']);
   return {pass:r.pass&&ms<1000,detail:`${r.detail}; selected in ${ms} ms. Smoothness was not judged`};})},
 {id:8,name:'Clicking bare inner copper selects its net',
  steps:CHOOSE+'Show Inner 1 and press Fit. Click plain copper near the middle of the board, away from any pad. Then show Inner 2 and do the same.',
  release:NONE,branch:'Inner 1 shows PCB net: GROUND. Inner 2 shows a supply net, such as +5V.',
  run:eatx(async page=>{const nets=[];
   for(const side of ['IN1','IN2']){await showSide(page,side);await page.locator('#fit').click();
    const at=await page.evaluate(()=>{const s=document.getElementById('pcbSvg').getBoundingClientRect();for(let y=.4;y<.6;y+=.01)for(let x=.4;x<.6;x+=.01){const px=s.left+s.width*x,py=s.top+s.height*y;if(document.elementFromPoint(px,py)?.classList.contains('zone'))return {px,py};}return null;});
    if(!at)return {pass:false,detail:side+': no plain copper found'};
    await page.mouse.click(at.px,at.py);nets.push(/PCB net: (\S+)/.exec(await panel(page))?.[1]||'none');}
   return {pass:nets[0]==='GROUND'&&/^[+-]\d+V/.test(nets[1]),detail:`Inner 1: ${nets[0]}; Inner 2: ${nets[1]}`};})},
 {id:9,name:'Show opposite works with four layers',yourCheck:true,
  steps:CHOOSE+'Type CN600 in the search box and click the result that starts with CN600 · TOP · pin 36. Click the layers icon to turn Show opposite on. Then click the side button to go through the views.',
  release:NONE,branch:'Top also shows the Bottom part of the signal in the fainter ghost style, and Bottom shows the Top part. Inner 1 and Inner 2 show both the Top and Bottom parts. The ghosts are easy to tell from the copper in view.',
  run:eatx(async page=>{await pick(page,'CN600','CN600 · TOP · pin 36');await page.locator('label.opposite-control').click();const seen=[];
   for(const side of ['TOP','IN1','IN2','BOT']){await showSide(page,side);seen.push(side+': '+await ghosts(page));}
   return {pass:seen.join()==='TOP: BOT,IN1: BOT+TOP,IN2: BOT+TOP,BOT: TOP',detail:'ghosts drawn on '+seen.join(', ')};})},
 {id:10,name:'A bridged solder jumper has a note',
  steps:CHOOSE+'Type J503 in the search box and click the result for pin 1.',
  release:NONE,branch:'The panel shows PCB net: +5V, and a note that solder jumper J503 is bridged on the board, joining this connection to Mcc.',
  run:eatx(async page=>{await pick(page,'J503','J503 · TOP · pin 1');return has(await panel(page),['PCB net: +5V','Solder jumper J503 is bridged on the board, joining this connection to Mcc']);})},
 {id:11,name:'A pad with no net is shown on its own',
  steps:CHOOSE+'Type U108 in the search box and click the result that starts with U108 · TOP · pin 1.',
  release:NONE,branch:'The panel says No net in the KiCad board · isolated endpoint, and only that pad lights up.',
  run:eatx(async page=>{await pick(page,'U108','U108 · TOP · pin 1');const lit=await page.locator('#pcbSvg .net-selected').evaluateAll(els=>new Set(els.map(el=>el.parentNode.id.split('_')[1])).size),r=has(await panel(page),['No net in the KiCad board · isolated endpoint','1 source endpoint record(s)']);
   return {pass:r.pass&&lit===1,detail:`${r.detail}; lit on ${lit} layer`};})},
 {id:12,name:'Slot pins respond to the pointer',
  steps:CHOOSE+'Press Fit. Rest the pointer on pins along the CPU slot (CN600) and a Zorro slot (CN601).',
  release:NONE,branch:'Each pin lights up under the pointer, and the panel names the slot and that pin.',
  run:eatx(async page=>{await page.locator('#fit').click();
   const pins=await page.evaluate(()=>['CN600','CN601'].flatMap(name=>window.PCB_BOARD.pads.filter(p=>p.name===name&&p.layer==='TOP').map(p=>{const r=document.getElementById(p.id).getBoundingClientRect();return {id:p.id,name,pin:p.pinInfo.split(' ')[0],x:r.x+r.width/2,y:r.y+r.height/2};})));
   const missed=[];for(const p of pins){await page.mouse.move(p.x,p.y);const lit=await page.locator('.pad-hover').evaluateAll(els=>els.map(el=>el.id).join());if(lit!==p.id||!(await panel(page)).includes(`${p.name} · pin ${p.pin}`))missed.push(p.name+' pin '+p.pin);}
   return {pass:pins.length>150&&!missed.length,detail:missed.length?'missed: '+missed.slice(0,8).join(', '):`all ${pins.length} pins respond`};})},
 {id:13,name:'The view and selection come back',
  steps:CHOOSE+'Type J503 in the search box and click the result for pin 1. Click the side button once, for Inner 1. Choose Amiga 2000 Remake — Rev 1.7, then choose the EATX again.',
  release:NONE,branch:'The Remake shows neither J503 nor Inner 1. Back on the EATX, Inner 1 is in view and J503 is still selected.',
  run:eatx(async page=>{await pick(page,'J503','J503 · TOP · pin 1');await showSide(page,'IN1');await page.waitForTimeout(800);
   await switchBoard(page,'a2000-rev6a');const away=await sideOf(page),leaked=(await panel(page)).includes('J503');await switchBoard(page,EATX);
   const side=await sideOf(page),kept=(await panel(page)).includes('J503 · pin 1');
   return {pass:away!=='IN1'&&!leaked&&side==='IN1'&&kept,detail:`Remake view ${away}, J503 shown there: ${leaked}; back on the EATX: view ${side}, J503 selected: ${kept}`};})},
 {id:14,name:'Every board colour looks right',yourCheck:true,look,
  steps:CHOOSE+'Try each colour in the colour list on the Top view, then on Inner 1.',
  release:NONE,branch:'Copper areas, tracks, pads and lettering can be told apart in every colour, much as on the other boards.'},
 {id:15,name:'It works on the tablet',yourCheck:true,look,
  steps:'Open the new version on the tablet you normally use. '+CHOOSE+'Pinch to zoom, drag, tap a pin on a slot, and use the side button.',
  release:NONE,branch:'The board loads. Zooming, dragging and tapping respond as they do on the other boards.'},
 {id:16,name:'The data-quality report describes the board',
  steps:CHOOSE+'Click Settings (the gear), then Data quality report. Read the top of the report, then close it with the cross.',
  release:NONE,branch:'The report opens in a window over the app. It is headed Amiga 2000 EATX Rev 3.1. It credits jasonsbeer, names the GPL-3.0 licence, and gives 614 components, 3,726 physical pads and 1,212 vias.',
  run:eatx(async page=>{await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').getByText('Data quality report').click();
   await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length>0);const text=(await page.locator('#reportDialog').innerText()).replace(/\s+/g,' ');
   const r=has(text,['Amiga 2000 EATX Rev 3.1','jasonsbeer','GPL-3.0','614 Components','3,726 Physical pads','1,212 Vias']);
   await page.locator('#reportClose').click();const closed=!await page.locator('#reportDialog').evaluate(d=>d.open);
   return {pass:r.pass&&closed,detail:r.detail.replace('panel','report')+`; the cross closes it: ${closed}`};})},
 {id:17,name:'The licence is with the app',
  steps:'Open the version\'s folder and look for licenses, then a2000-eatx-r31.',
  release:'There is no licenses folder.',branch:'The folder holds GPL-3.0.txt and NOTICE.txt. The notice names jasonsbeer.',
  async run(page,version){const folder=path.join(folders[version],'licenses',EATX);if(version==='release'){const found=fs.existsSync(path.dirname(folder));return {pass:!found,detail:found?'licenses folder found':'no licenses folder'};}
   const files=fs.existsSync(folder)?fs.readdirSync(folder).sort():[],credited=files.includes('NOTICE.txt')&&fs.readFileSync(path.join(folder,'NOTICE.txt'),'utf8').includes('jasonsbeer');
   return {pass:files.join()==='GPL-3.0.txt,NOTICE.txt'&&credited,detail:`${files.join(', ')||'nothing'}; jasonsbeer named: ${credited}`};}},
 {id:18,name:'The other six boards look the same',
  steps:'Choose each of the other boards in turn. Select any pin, turn Show opposite on, and look at the Top and Bottom views.',
  release:'Each board, selection and ghost looks as it always has.',branch:SAME,
  // The script selects the same pin in both versions and compares the two pictures of the board exactly.
  async run(page,version){if(version==='release')return {pass:true,detail:'the pictures the new version is compared with'};
   // Each version has a browser context of its own, so that neither picks up the other's saved view.
   const own=await page.context().browser().newContext({viewport:page.viewportSize(),offline:true}),other=await own.newPage();await other.goto(home('release'));await waitForApp(other,60000);const differ=[];let pictures=0;
   const photograph=async(tab,id)=>{const shots=[];await choose(tab,id);await tab.locator('#fit').click();
    const pad=await tab.evaluate(()=>{const b=window.PCB_BOARD,rows=b.pads.filter(p=>p.name&&p.name!=='Via'&&document.getElementById(p.id)),p=rows[Math.floor(rows.length/3)];
     const box=document.getElementById('search');box.value=p.name;box.dispatchEvent(new Event('input',{bubbles:true}));return p.id;});
    await tab.locator(`#searchResults button[data-dot="${pad}"]`).click();await tab.locator('#fit').click();
    if(!await tab.locator('label.opposite-control input').isChecked())await tab.locator('label.opposite-control').click();
    for(const side of ['TOP','BOT']){await showSide(tab,side);await tab.mouse.move(2,2);await tab.waitForTimeout(150);shots.push(await tab.locator('#pcbSvg').screenshot({animations:'disabled'}));}
    return shots;};
   for(const id of OTHERS){const shots=(await Promise.all([other,page].map(tab=>photograph(tab,id)))).flat();
    ['Top','Bottom'].forEach((side,i)=>{pictures++;if(!shots[i].equals(shots[i+2]))differ.push(id+' '+side);});}
   await own.close();
   return {pass:!differ.length,detail:differ.length?'different: '+differ.join(', '):`${pictures} pictures identical to the release`};}},
 {id:19,name:'An ordinary signal still selects',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){await choose(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await pick(page,'LINE321','U6');const lit=await page.locator('.net-selected').count(),r=has(await panel(page),['U6 · pin 13','_ROMEN · LINE321']);
   return {pass:r.pass&&lit>0,detail:`${r.detail}; ${lit} items highlighted`};}}
];

async function runCheck(browser,browserName,check,version){
 const row={id:check.id,version,browser:browserName,browserVersion:browser.version()};
 if(check.look&&version==='branch')return {...row,result:'Not automatable',detail:'A judgement of how it looks or feels'};
 const context=await browser.newContext({viewport:{width:1440,height:900},offline:true}),errors=[],outside=[];
 context.on('request',request=>{if(!/^(file|data|blob):/.test(request.url()))outside.push(request.url());});
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 let r;
 try{await page.goto(home(version));await waitForApp(page,60000);r=await (check.look?noBoard(page):check.run(page,version));
  if(errors.length||outside.length)r={pass:false,detail:r.detail+`; page errors: ${errors.join(' | ')||'none'}; network requests: ${outside.length}`};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...row,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true});
  // The slowest check goes first, so that the others run beside it.
  const jobs=checks.flatMap(check=>['release','branch'].map(version=>[check,version])).sort((a,b)=>(b[0].id===18)-(a[0].id===18)),results=[];let next=0;
  try{await Promise.all([1,2,3].map(async()=>{while(next<jobs.length)results.push(await runCheck(browser,name,...jobs[next++]));}));}finally{await browser.close();}
  all.push(...results.sort((a,b)=>a.id-b.id||(a.version==='release'?-1:1)));
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
