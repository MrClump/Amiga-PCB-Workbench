'use strict';
// Issue #98 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one Pass / Fail result
// per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_98_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot. The A600 must be the same in both versions, so
// only the README check and how the report opens can tell them apart. To test the others, damage a copy of the new version's
// data/a600-rev2a/ and give that copy as the new version.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_98_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as v0.19.00.',A600='a600-rev2a';

const open=async(context,dir)=>{const page=await context.newPage();await page.goto(pathToFileURL(path.join(dir,'index.html')).href);await waitForApp(page,60000);return page;};
const board=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);await showSide(page,'TOP');await page.locator('#fit').click();};
const flat=text=>text.replace(/\s+/g,' ').trim();
// The source writes ohms as U+2126, which looks like the Greek letter U+03A9 but is not equal to it.
// Type in the search box and click the result whose text starts as given. Returns what the panel says.
async function find(page,query,starts){
 await page.locator('#search').fill(query);
 const result=page.locator('#searchResults button[data-dot]').filter({hasText:new RegExp('^\\s*'+starts.replace(/\s+/g,'\\s+')+'(?!\\d)')}).first();
 await result.waitFor({timeout:10000});const dot=await result.getAttribute('data-dot');await result.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
 return {dot,side:await page.locator('#sideToggle').getAttribute('data-side'),info:flat(await page.locator('#selectedInfo').innerText()),
  rows:await page.locator('#connectedPads tr[data-dot]').count(),table:flat(await page.locator('#connectedPads').innerText()),
  shapes:await page.evaluate(()=>testArt.all('.net-selected').length)};
}
// Passes if the panel shows every expected part, the right pad is found, and nothing that must be absent is there.
function judge(seen,{dot,side,parts,rows,shapes,absent=[]}){
 const all=seen.info+' '+seen.table,missing=parts.filter(part=>!all.includes(part)),extra=absent.filter(part=>all.includes(part));
 return {pass:seen.dot===dot&&seen.side===side&&!missing.length&&!extra.length&&seen.rows===rows&&seen.shapes===shapes,
  detail:`${seen.dot} on ${seen.side}, ${seen.rows} connected pads, ${seen.shapes} shapes highlighted`+(missing.length?'; missing: '+missing.join(', '):'')+(extra.length?'; not expected: '+extra.join(', '):'')};
}
// The whole A600 as fitted, one picture a side.
async function pictures(page){
 await board(page,A600);const shots=[];
 for(const side of ['TOP','BOT']){await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(1,1);await page.waitForTimeout(500);shots.push(await page.locator('#svgHost').screenshot());}
 return shots;
}
const menuItem=async(page,name)=>{await page.locator('#settingsToggle').click();return page.locator('#settingsMenu .settings-link').filter({hasText:name}).first();};
// The report opens in a tab in v0.19.00, and in a window over the app since #164.
async function report(page,version){
 const item=await menuItem(page,'Data quality report');let root=page,shown='window';
 if(version==='release'||control){[root]=await Promise.all([page.context().waitForEvent('page'),item.click()]);await root.waitForLoadState();shown='tab';}else await item.click();
 await root.locator('#report .summary-card').first().waitFor();
 return {shown,...await root.evaluate(()=>{const r=document.getElementById('report'),text=e=>e.textContent.replace(/\s+/g,' ').trim();
  return {cards:[...r.querySelectorAll('.summary-card')].map(c=>text(c.querySelector('strong'))+' '+text(c.querySelector('span'))),
   tables:[...r.querySelectorAll('table')].map(t=>[...t.querySelectorAll('tr')].map(text)),totals:text([...r.querySelectorAll('.section')].at(-1).querySelector('p'))};})};
}
const CARDS=['57 Unpaired via IDs','39 Single-pad nets without strokes','2 ACE-reviewed no-route entries','1 Shared geometry conflicts','3 Orphan pad overlays','3 Extra ground overlays','70 P9 pad highlights restored','60 Ground pad highlights restored','4 Component index additions'];

const checks=[
 {id:1,name:'The Amiga 600 looks right on both sides',yourCheck:true,drawing:'svg',
  steps:'Choose Amiga 600 — Rev 2A and click Fit. Look over the board, then click the side button for the Bottom view and look again. Zoom in on a few areas on each side.',
  release:'The whole board is drawn: tracks, pads, vias, outlines and lettering, with nothing missing or out of place.',branch:'The same board as v0.19.00, with nothing missing or out of place. Since v0.19.00 the board is drawn in a new way (#189), so edges may look very slightly different close up.',
  async run(page,version,context){const mine=await pictures(page),other=await open(context,release),theirs=await pictures(other);await other.close();
   const same=mine.map((shot,i)=>shot.equals(theirs[i])),different=!mine[0].equals(mine[1]);
   return {pass:same.every(Boolean)&&different,detail:`picture identical to v0.19.00, both drawn as SVG: Top ${same[0]}, Bottom ${same[1]}`};}},
 {id:2,name:'An ordinary signal: U12 pin 17',yourCheck:true,
  steps:'Choose Amiga 600 — Rev 2A. Type U12 in the search box and click U12 · TOP · pin 17 (click_TOP_5526).',
  release:'The panel shows CHROMA_IN and PCB net: N$18543 · LINE574. The connected pads are C222 pin 2 on the bottom and U12 pin 17 on the top, with 2 vias.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'U12','U12 · TOP · pin 17'),{dot:'click_TOP_5526',side:'TOP',parts:['CHROMA_IN','PCB net: N$18543 · LINE574','U12 · pin 17 · IC CXA1145','2 vias','BOT C222 Capacitor 100nF 2 (POS)'],rows:2,shapes:13});}},
 {id:3,name:'A corrected part: E588C pin 1',
  steps:'Choose Amiga 600 — Rev 2A. Type E588C in the search box and click E588C · BOT · pin 1 (click_BOT_12196).',
  release:'The Bottom view opens. The panel shows PCB net: N$14567 · LINE143, with 6 connected pads: CN11 pin 28 and CN5 pin 14 on both sides, E588C pin 1 and E588R pin 2.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'E588C','E588C · BOT · pin 1'),{dot:'click_BOT_12196',side:'BOT',parts:['PCB net: N$14567 · LINE143','E588C · pin 1 · Capacitor 100pF','BOT CN11 CONNECTOR 28 (28)','TOP CN11 CONNECTOR 28 (28)','BOT CN5 DB23S 14 (14)','TOP CN5 DB23S 14 (14)','TOP E588R Resistor 68\u2126 2 (POS)'],rows:6,shapes:16});}},
 {id:4,name:'The whole ground net: U7 pin 1',
  steps:'Choose Amiga 600 — Rev 2A. Type U7 in the search box and click U7 · TOP · pin 1 (click_TOP_5381).',
  release:'The panel shows GROUND and PCB net: GROUND · LINE1, with 528 connected component pads and 493 vias, and ground is highlighted all over the board. The source-data note lists 35 via records, 3 additional ground overlay targets and a conflict with LINE659.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'U7','U7 · TOP · pin 1'),{dot:'click_TOP_5381',side:'TOP',parts:['PCB net: GROUND · LINE1','528 connected component pads','493 vias','35 via records','3 additional ground overlay targets','also assigned to LINE659'],rows:528,shapes:13007});}},
 {id:5,name:'A part added by hand, and a net checked against ACE: U7 pin 2',
  steps:'Choose Amiga 600 — Rev 2A. Type U7 in the search box and click U7 · TOP · pin 2 (click_TOP_5380).',
  release:'The panel shows IC 8520, PA0 and PCB net: N$17013 · LINE10, with 1 connected pad. There is no source-data note.',branch:SAME,
  async run(page){await board(page,A600);return judge(await find(page,'U7','U7 · TOP · pin 2'),{dot:'click_TOP_5380',side:'TOP',parts:['PCB net: N$17013 · LINE10','U7 · pin 2 · IC 8520','PA0'],rows:1,shapes:3,absent:['Source-data note','No routed copper']});}},
 {id:6,name:'The ohm sign: R951F',
  steps:'Choose Amiga 600 — Rev 2A. Type R951F in the search box and click R951F · BOT · pin 2 (click_BOT_12057).',
  release:'The panel shows R951F · pin 2 · Resistor 4.7kΩ on the VCC net.',branch:SAME,
  async run(page){await board(page,A600);const seen=await find(page,'R951F','R951F · BOT · pin 2');
   const parts=['R951F · pin 2 · Resistor 4.7k\u2126','VCC'];return {pass:seen.dot==='click_BOT_12057'&&seen.side==='BOT'&&parts.every(part=>seen.info.includes(part)),detail:`${seen.dot} on ${seen.side}: ${seen.info.slice(0,140)}`};}},
 {id:7,name:'The Amiga 600 data quality report',
  steps:'Choose Amiga 600 — Rev 2A, open Settings and click Data quality report. Read the counts at the top and the Dataset totals at the bottom.',
  release:'The report opens in a new tab. The counts are 57, 39, 2, 1, 3, 3, 70, 60 and 4. The totals start with 586 component-index entries, 5,844 pad/via records and 660 line records.',
  branch:'The same counts, tables and totals. The report opens in a window over the app instead of a tab, which is an earlier change (#164).',
  async run(page,version,context){await board(page,A600);const r=await report(page,version),other=await open(context,release);await board(other,A600);
   // Compared with the release's own report, table by table.
   const item=await menuItem(other,'Data quality report'),[tab]=await Promise.all([context.waitForEvent('page'),item.click()]);await tab.locator('#report .summary-card').first().waitFor();
   const tables=await tab.evaluate(()=>[...document.querySelectorAll('#report table')].map(t=>[...t.querySelectorAll('tr')].map(e=>e.textContent.replace(/\s+/g,' ').trim())));
   const same=JSON.stringify(tables)===JSON.stringify(r.tables),counts=JSON.stringify(r.cards)===JSON.stringify(CARDS),totals=r.totals.startsWith('586 component-index entries; 5,844 pad/via records; 660 line records');
   return {pass:same&&counts&&totals&&tables.length>0&&r.shown===(version==='release'?'tab':'window'),detail:`opened a ${r.shown}; counts as expected: ${counts}; ${r.tables.length} tables, same rows as v0.19.00: ${same}; totals as expected: ${totals}`};}},
 {id:8,name:'Changing board and back',
  steps:'Choose Amiga 600 — Rev 2A. Type E588C in the search box and click E588C · BOT · pin 1. Choose Amiga 1200 — Rev 1D.1 and wait for it. Choose Amiga 600 — Rev 2A again.',
  release:'The Amiga 1200 loads. Back on the Amiga 600, the Bottom view is shown at the same place, with E588C pin 1 still selected.',branch:SAME,
  async run(page){await board(page,A600);await find(page,'E588C','E588C · BOT · pin 1');await page.waitForTimeout(800);const before=await page.evaluate(()=>testArt.view());
   await switchBoard(page,'a1200-rev1d1');const title=await page.evaluate(()=>window.PCB_BOARD.manifest.name);await switchBoard(page,A600);await page.waitForTimeout(500);
   const after=await page.evaluate(()=>testArt.view()),info=flat(await page.locator('#selectedInfo').innerText()),side=await page.locator('#sideToggle').getAttribute('data-side');
   const same=before.every((n,i)=>Math.abs(n-after[i])<.5);
   return {pass:title==='Amiga 1200'&&same&&side==='BOT'&&info.includes('E588C · pin 1')&&info.includes('N$14567 · LINE143'),detail:`${title} loaded; back on side ${side}, same view: ${same}; E588C still selected: ${info.includes('E588C · pin 1')}`};}},
 {id:9,name:'Another board is unchanged',
  steps:'Choose Amiga 500 — Rev 8A. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321.',branch:SAME,
  async run(page){await board(page,'a500-rev8a');const seen=await find(page,'LINE321','U6 ·'),parts=['U6 · pin 13','_ROMEN · LINE321'];return {pass:parts.every(part=>seen.info.includes(part)),detail:seen.info.slice(0,140)};}},
 {id:10,name:'The README names the Amiga 600 builder',yourCheck:true,
  steps:'Open Settings and click README. Find the sentence in italics that starts "Each board\'s original data comes in its own format", under the diagram. Then find the Board datapacks table and read the Amiga 600 Rev 2A row.',
  release:'README.md opens in a new tab as plain text, or is downloaded, depending on the browser. The sentence says "most are built by a reproducible script", and the row says "None yet; see #98".',
  branch:'The README opens in a window over the app. The sentence says "all are built by a reproducible script", and the row names scripts/build_a600_rev2a.py.',
  async run(page,version){const item=await menuItem(page,'README');let text,where;
   if(version==='release'||control){const href=await item.getAttribute('href');where='a link to '+href;text=fs.readFileSync(path.join(versions[version],href),'utf8');}
   else{await item.click();await page.locator('#readmeDocument table').first().waitFor();where='a window';text=await page.locator('#readmeDocument').innerText();}
   const row=text.split(/\r?\n/).find(line=>line.includes('Amiga 600 Rev 2A')&&line.includes('data/a600-rev2a/'))||'',word=(text.match(/(\w+) are built by a reproducible script/)||[])[1];
   const old=word==='most'&&row.includes('None yet; see'),now=word==='all'&&row.includes('scripts/build_a600_rev2a.py')&&!row.includes('None yet');
   return {pass:version==='release'?old:now,detail:`${where}; "${word} are built"; row: ${flat(row).slice(0,120)}`};}}
];

async function runCheck(browser,browserName,check,version){
 const about={id:check.id,version,browser:browserName,browserVersion:browser.version()};
 const context=await browser.newContext({viewport:{width:1400,height:900}}),errors=[];let r;
 // The release draws only as SVG; the new version draws as it does by default, except for the pictures.
 await context.addInitScript(pageTools,check.drawing||(version==='release'||control?'svg':'canvas'));
 // Pages of the release that a check opens for comparison draw as SVG whatever the setting.
 if(!check.drawing&&version==='branch'&&!control)await context.addInitScript(dir=>{if(decodeURIComponent(location.pathname).startsWith(dir)&&window.testArt)testArt.drawing='svg';},decodeURIComponent(pathToFileURL(release+path.sep).pathname));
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
