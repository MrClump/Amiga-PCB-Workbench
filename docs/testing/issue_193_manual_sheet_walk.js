'use strict';
// Issue #193 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one Pass / Fail result
// per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_193_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot. Only the report changes, so only the report checks
// can fail then. To test the others, damage a copy of the new version's data/a600-rev2a/ and give that copy
// as the new version.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_193_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as v0.19.00.',A600='a600-rev2a',CHOOSE='Choose Amiga 600 — Rev 2A. ';
// Clicking a result on the net that is already selected clears the selection, in both versions.
const AGAIN=' If the panel goes blank, ground was already selected: click the result again.';

const open=async(context,dir)=>{const page=await context.newPage();await page.goto(pathToFileURL(path.join(dir,'index.html')).href);await waitForApp(page,60000);return page;};
const board=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);await showSide(page,'TOP');await page.locator('#fit').click();};
const flat=text=>text.replace(/\s+/g,' ').trim();
// Type in the search box and click the result whose text starts as given. Returns what the panel says.
async function find(page,query,starts){
 await page.locator('#search').fill(query);
 const results=page.locator('#searchResults button[data-dot]');
 const result=results.filter({hasText:new RegExp('^\\s*'+starts.replace(/\s+/g,'\\s+')+'(?!\\d)')}).first();
 await result.waitFor({timeout:10000});const found=(await results.allInnerTexts()).map(flat),dot=await result.getAttribute('data-dot');await result.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
 return {dot,found,side:await page.locator('#sideToggle').getAttribute('data-side'),info:flat(await page.locator('#selectedInfo').innerText()),
  rows:await page.locator('#connectedPads tr[data-dot]').count(),table:flat(await page.locator('#connectedPads').innerText()),
  shapes:await page.evaluate(()=>testArt.all('.net-selected').length)};
}
// Passes if the right pad is found on the right side and the panel shows every expected part.
function judge(seen,{dot,side,parts,rows,shapes,found}){
 const all=seen.info+' '+seen.table,missing=parts.filter(part=>!all.includes(part)),listed=found===undefined||seen.found.length===found;
 return {pass:seen.dot===dot&&seen.side===side&&!missing.length&&seen.rows===rows&&seen.shapes===shapes&&listed,
  detail:`${seen.dot} on ${seen.side}, ${seen.found.length} search results, ${seen.rows} connected pads, ${seen.shapes} shapes highlighted`+(missing.length?'; missing: '+missing.join(', '):'')};
}
const GROUND={parts:['PCB net: GROUND · LINE1','528 connected component pads','493 vias','35 via records','3 additional ground overlay targets','also assigned to LINE659'],rows:528,shapes:13007};
// The whole A600 as fitted, one picture a side.
async function pictures(page){
 await board(page,A600);const shots=[];
 for(const side of ['TOP','BOT']){await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(1,1);await page.waitForTimeout(500);shots.push(await page.locator('#svgHost').screenshot());}
 return shots;
}
// The report opens in a tab in v0.19.00, and in a window over the app since #164.
async function report(page,inTab){
 await board(page,A600);await page.locator('#settingsToggle').click();
 const item=page.locator('#settingsMenu .settings-link').filter({hasText:'Data quality report'}).first();let root=page;
 if(inTab)[root]=await Promise.all([page.context().waitForEvent('page'),item.click()]);else await item.click();
 await root.locator('#report .summary-card').first().waitFor();
 return root.evaluate(()=>{const r=document.getElementById('report'),text=e=>e.textContent.replace(/\s+/g,' ').trim(),sections=[...r.querySelectorAll('.section')];
  const items=[...sections.find(s=>s.querySelector('h2').textContent==='Application-side corrections').querySelectorAll('li')].map(text);
  return {cards:[...r.querySelectorAll('.summary-card')].map(c=>text(c.querySelector('strong'))+' '+text(c.querySelector('span'))),
   tables:[...r.querySelectorAll('table')].map(t=>[...t.querySelectorAll('tr')].map(text)),
   added:items.find(i=>i.startsWith('Component index supplements:')),otherItems:items.filter(i=>!i.startsWith('Component index supplements:')),
   totals:text(sections.at(-1).querySelector('p'))};});
}
const inTab=version=>version==='release'||control;
const NONE='no body outline in source';
const FIRST=[['U7',NONE],['X2',NONE],['R951F','body outline available'],['E524R',NONE]];
const NEW=['P9A','P9B',...[1,2,3,4,5,6,7].map(n=>'MT'+n),...Array.from({length:17},(_,i)=>'V'+(i+1))].map(ref=>[ref,NONE]);
const list=entries=>'Component index supplements: '+entries.map(([ref,outline])=>`${ref} (${outline})`).join('; ')+'.';

const checks=[
 {id:1,name:'The report counts the added parts',yourCheck:true,
  steps:CHOOSE+'Open Settings and click Data quality report. Read the last of the counts at the top, Component index additions. Then scroll to Dataset totals at the bottom and read the first number.',
  release:'The report opens in a new tab. Component index additions is 4, and Dataset totals starts with 586 component-index entries.',
  branch:'The report opens in a window over the app, which is an earlier change (#164). Component index additions is 30, and Dataset totals starts with 612 component-index entries.',
  async run(page,version){const r=await report(page,inTab(version)),[additions,entries]=version==='release'?[4,586]:[30,612];
   return {pass:r.cards.at(-1)===additions+' Component index additions'&&r.totals.startsWith(entries+' component-index entries; '),detail:`${r.cards.at(-1)}; ${r.totals.split(';')[0]}`};}},
 {id:2,name:'The report lists the added parts',yourCheck:true,
  steps:CHOOSE+'Open Settings and click Data quality report. Scroll to Application-side corrections, just above Dataset totals, and read its last item, Component index supplements.',
  release:'It lists four parts: U7, X2, R951F and E524R.',
  branch:'It lists 30 parts: U7, X2, R951F, E524R, P9A, P9B, MT1 to MT7 and V1 to V17. Each of the 26 new ones says "no body outline in source". The longer list is easy enough to read.',
  async run(page,version){const r=await report(page,inTab(version)),want=list(version==='release'?FIRST:[...FIRST,...NEW]);
   return {pass:r.added===want,detail:`${(r.added.match(/\(/g)||[]).length} parts listed; exactly as expected: ${r.added===want}`};}},
 {id:3,name:'The rest of the report is unchanged',
  steps:CHOOSE+'Open Settings and click Data quality report. Read the first eight counts at the top, the tables, the other items under Application-side corrections and the rest of Dataset totals.',
  release:'The first eight counts are 57, 39, 2, 1, 3, 3, 70 and 60. The totals go on: 5,844 pad/via records, 660 line records, 57 one-sided via IDs and 39 single-pad nets without copper strokes.',branch:'The same counts, tables, items and totals as v0.19.00.',
  async run(page,version,context){const r=await report(page,inTab(version)),other=await open(context,release),theirs=await report(other,true);
   const counts=r.cards.slice(0,8).map(c=>parseInt(c,10)).join()==='57,39,2,1,3,3,70,60'&&r.cards.length===9;
   const totals=r.totals.split('; ').slice(1).join('; ')==='5,844 pad/via records; 660 line records; 57 one-sided via IDs; 39 single-pad nets without copper strokes.';
   const same=r.tables.length>0&&['tables','otherItems'].every(k=>JSON.stringify(r[k])===JSON.stringify(theirs[k]));
   return {pass:counts&&totals&&same,detail:`first eight counts as expected: ${counts}; rest of the totals as expected: ${totals}; ${r.tables.length} tables and ${r.otherItems.length} other items, same as v0.19.00: ${same}`};}},
 {id:4,name:'An added part, top side: P9A pin 10',
  steps:CHOOSE+'Type P9A in the search box and click P9A · TOP · pin 10 (click_TOP_CONNT10).',
  release:'The panel shows DRD_5, PCB net: DRD_5 · LINE177 and P9A · pin 10 · CONN, with 7 connected component pads and 10 vias. The connected pads are on P9A, U16, U17, U2, U22, U3 and U4.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'P9A','P9A · TOP · pin 10'),{dot:'click_TOP_CONNT10',side:'TOP',found:40,rows:7,shapes:51,
   parts:['PCB net: DRD_5 · LINE177','P9A · pin 10 · CONN','7 connected component pads','10 vias','TOP P9A CONN 10','TOP U16 IC 256KX16 8 (D5)','TOP U17 IC 256KX16 8 (D5)','TOP U2 IC 8375 9 (DRD5)','TOP U22 IC 74LS245 4 (A3)','TOP U3 IC 8364 4 (DRD5)','TOP U4 IC 8373 2 (DRD5)']});}},
 {id:5,name:'An added part on both sides: MT5',
  steps:CHOOSE+'Type MT5 in the search box. Two results are listed. Click MT5 · BOT · pin 1 (click_BOT_11864).'+AGAIN,
  release:'The Bottom view opens. The panel shows PCB net: GROUND · LINE1 and MT5 · pin 1 · Mounting hole, with 528 connected component pads and 493 vias.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'MT5','MT5 · BOT · pin 1'),{...GROUND,dot:'click_BOT_11864',side:'BOT',found:2,parts:[...GROUND.parts,'MT5 · pin 1 · Mounting hole']});}},
 {id:6,name:'An added part, bottom side: P9B pin 5',
  steps:CHOOSE+'Type P9B in the search box and click P9B · BOT · pin 5 (click_BOT_CONNB5).',
  release:'The Bottom view opens. The panel shows DRD_0, PCB net: DRD_0 · LINE193 and P9B · pin 5 · CONN, with 7 connected component pads and 10 vias. The connected pads are on P9B, U16, U17, U2, U22, U3 and U4.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'P9B','P9B · BOT · pin 5'),{dot:'click_BOT_CONNB5',side:'BOT',found:39,rows:7,shapes:50,
   parts:['PCB net: DRD_0 · LINE193','P9B · pin 5 · CONN','7 connected component pads','10 vias','BOT P9B CONN 5','TOP U16 IC 256KX16 2 (D0)','TOP U17 IC 256KX16 2 (D0)','TOP U2 IC 8375 14 (DRD0)','TOP U22 IC 74LS245 9 (A8)','TOP U3 IC 8364 10 (DRD0)','TOP U4 IC 8373 8 (DRD0)']});}},
 {id:7,name:'An added pin: V17',
  steps:CHOOSE+'Type V17 in the search box. Two results are listed. Click V17 · TOP · pin 1 (click_TOP_3863).'+AGAIN,
  release:'The Top view is shown. The panel shows PCB net: GROUND · LINE1 and V17 · pin 1 · PIN, with 528 connected component pads and 493 vias.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'V17','V17 · TOP · pin 1'),{...GROUND,dot:'click_TOP_3863',side:'TOP',found:2,parts:[...GROUND.parts,'V17 · pin 1 · PIN']});}},
 {id:8,name:'An ordinary signal: U12 pin 17',
  steps:CHOOSE+'Type U12 in the search box and click U12 · TOP · pin 17 (click_TOP_5526).',
  release:'The panel shows CHROMA_IN and PCB net: N$18543 · LINE574. The connected pads are C222 pin 2 on the bottom and U12 pin 17 on the top, with 2 vias.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'U12','U12 · TOP · pin 17'),{dot:'click_TOP_5526',side:'TOP',parts:['CHROMA_IN','PCB net: N$18543 · LINE574','U12 · pin 17 · IC CXA1145','2 vias','BOT C222 Capacitor 100nF 2 (POS)'],rows:2,shapes:13});}},
 {id:9,name:'The Amiga 600 looks the same',drawing:'svg',
  steps:CHOOSE+'Click Fit and look over the board. Click the side button for the Bottom view and look again.',
  release:'The whole board is drawn on both sides.',branch:'The same board as v0.19.00: no outline or lettering has been added for the 26 parts.',
  async run(page,version,context){const mine=await pictures(page),other=await open(context,release),theirs=await pictures(other);
   const same=mine.map((shot,i)=>shot.equals(theirs[i])),different=!mine[0].equals(mine[1]);
   return {pass:same.every(Boolean)&&different,detail:`picture identical to v0.19.00, both drawn as SVG: Top ${same[0]}, Bottom ${same[1]}`};}},
 {id:10,name:'Another board is unchanged',
  steps:'Choose Amiga 500 — Rev 8A. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321.',branch:SAME,
  async run(page){await board(page,'a500-rev8a');const seen=await find(page,'LINE321','U6 ·'),parts=['U6 · pin 13','_ROMEN · LINE321'];return {pass:parts.every(part=>seen.info.includes(part)),detail:seen.info.slice(0,140)};}}
];

async function runCheck(browser,browserName,check,version){
 const about={id:check.id,version,browser:browserName,browserVersion:browser.version()};
 const context=await browser.newContext({viewport:{width:1400,height:900}}),errors=[];let r;
 // The release draws only as SVG; the new version draws as it does by default, except for the pictures.
 await context.addInitScript(pageTools,check.drawing||(inTab(version)?'svg':'canvas'));
 // Pages of the release that a check opens for comparison draw as SVG whatever the setting.
 if(!check.drawing&&!inTab(version))await context.addInitScript(dir=>{if(decodeURIComponent(location.pathname).startsWith(dir)&&window.testArt)testArt.drawing='svg';},decodeURIComponent(pathToFileURL(release+path.sep).pathname));
 try{const page=await open(context,versions[version]);page.on('pageerror',error=>errors.push(error.message));
  r=await check.run(page,version,context);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...about,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),waiting=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),done=[];
  try{await Promise.all([1,2,3,4].map(async()=>{for(let next;next=waiting.shift();)done.push(await runCheck(browser,name,next.check,next.version));}));}finally{await browser.close();}
  all.push(...done.sort((a,b)=>a.id-b.id||b.version.localeCompare(a.version)));
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
