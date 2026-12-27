'use strict';
// Issue #295 manual test sheet walk: pin names on the ReAmiga 4000CR. It follows each check of the owner's sheet on main
// from before the change and on the new version, each in a fresh browser profile opened from disk with the network off, and
// prints one result per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. --json writes out the sheet's wording with the
// results. The latest release, v0.30.00, does not have this board, so main is the comparison version.
//
// Usage: node docs/testing/issue_295_manual_sheet_walk.js <main dir> [new version dir] [--json=<file>] [--control]
// Make the comparison copy with: git archive d09618f | tar -x -C <main dir>
// --control puts main in the new version's slot, to show that the checks tell the versions apart. Chromium only.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7);
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_295_manual_sheet_walk.js <main dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const main=path.resolve(args[0]),versions={main,branch:control?main:path.resolve(args[1]||'.')};
const ID='reamiga-4000cr',START='Choose ReAmiga 4000CR in the board menu and press Esc. ',SAME='The same as before.';
const clean=text=>text.replace(/\s+/g,' ').trim();
const panel=async page=>clean(await page.locator('#selectedInfo').innerText());
const heading=async page=>clean(await page.locator('#selectedInfo .signal-name').innerText());
const list=async page=>clean(await page.locator('#connectedPads').innerText());
// Types in the search box and picks the first result that starts with this text.
async function pick(page,text,result){
 await page.locator('#search').fill(text);await page.locator('#searchResults button[data-dot]').first().waitFor();
 const id=await page.evaluate(result=>[...document.querySelectorAll('#searchResults button[data-dot]')].find(b=>{const t=b.innerText.replace(/\s+/g,' ');return t.startsWith(result)&&!/^\d/.test(t.slice(result.length));})?.dataset.dot,result);
 if(!id)throw new Error('No search result starts with '+result);
 await page.locator(`#searchResults button[data-dot="${id}"]`).click();
}
const shows=(text,wanted,unwanted=[])=>({pass:wanted.every(w=>text.includes(w))&&!unwanted.some(w=>text.includes(w)),detail:text.slice(0,230)});
const NOTE='comes from the same pin on the Amiga 4000D Rev 2';
const pin=(part,number)=>({steps:`${START}Type ${part} in the search box and choose ${part} · TOP · pin ${number}.`,go:page=>pick(page,part,`${part} · TOP · pin ${number}`)});
const both=(id,name,at,expected,wanted,unwanted,large)=>({id,name,yourCheck:false,steps:at.steps,main:expected,branch:SAME,run:async page=>{await at.go(page);const r=shows(await panel(page)+' || '+await list(page),wanted,unwanted),head=await heading(page);return {pass:r.pass&&(!large||head===large),detail:`large text: ${head}; ${r.detail}`};}});

const named=(id,name,part,number,pinName,net)=>({id,name,yourCheck:false,steps:pin(part,number).steps,main:`In the Pin column of Connected pads, ${part} has ${number}, with no name.`,branch:`The panel shows ${pinName} in large text, and PCB net: ${net} under it. In the Pin column of Connected pads, ${part} has ${number} (${pinName}).`,
 run:async(page,version)=>{await pin(part,number).go(page);const text=await panel(page),at=await list(page),has=at.includes(`${number} (${pinName})`),head=await heading(page);return {pass:text.includes('PCB net: '+net)&&(version==='main'?!has&&!text.includes('pin function:'):has&&head===pinName&&text.includes('pin function: '+pinName)),detail:`large text: ${head}; ${text.slice(0,160)}; pin list has ${number} (${pinName}): ${has}`};}});

const checks=[
 {id:1,name:'A chip pin shows its name (the reported fault)',yourCheck:true,...pin('U400','24'),main:'The panel shows RGA_6. In the Pin column of Connected pads, U400 has 24, with no name.',branch:'The panel shows RGA6 in large text, and PCB net: RGA_6 under it. In the Pin column of Connected pads, U400 has 24 (RGA6).',
  async run(page,version){await this.go(page);const text=await panel(page)+' || '+await list(page);return version==='main'?shows(text,['PCB net: RGA_6','PAULA 24'],['(RGA6)']):shows(text,['PCB net: RGA_6','pin function: RGA6','PAULA 24 (RGA6)']);}},
 {id:2,name:'Searching for a pin name finds the chip',yourCheck:false,steps:START+'Type RGA6 in the search box.',main:'Nothing is found.',branch:'The results include U400 · TOP · pin 24.',
  async run(page,version){await page.locator('#search').fill('RGA6');await page.waitForFunction(()=>document.querySelector('#searchResults').innerText.trim());const text=clean(await page.locator('#searchResults').innerText());return version==='main'?shows(text,[],['U400']):shows(text,['U400 · TOP · pin 24']);}},
 {id:3,name:'A chip that takes its names from another of the same type',yourCheck:false,...pin('U300','37'),main:'In the Pin column of Connected pads, U300 has 37, with no name.',branch:'In the Pin column of Connected pads, U300 has 37 (/RESET).',
  async run(page,version){await this.go(page);const text=await list(page);const at=text.slice(Math.max(0,text.indexOf('U300')));return version==='main'?shows(at,['37'],['(/RESET)']):shows(at,['37 (/RESET)']);}},
 {id:4,name:'An unlabelled signal has a name and a note',yourCheck:false,...pin('U402','4'),main:'The panel shows PCB net: Unlabelled source net.',branch:'The panel shows PCB net: +AV. A note says that the name comes from the same pin on the Amiga 4000D Rev 2.',
  async run(page,version){await this.go(page);return version==='main'?shows(await panel(page),['PCB net: Unlabelled source net'],[NOTE]):shows((await panel(page)).replace(/^.*?PCB net/,'PCB net'),['PCB net: +AV',NOTE]);}},
 {id:5,name:'An unlabelled signal on a single pin',yourCheck:false,...pin('U150','58'),main:'The panel shows PCB net: Unlabelled source net.',branch:'The panel shows PCB net: _UDS, with the same kind of note.',
  async run(page,version){await this.go(page);return version==='main'?shows(await panel(page),['PCB net: Unlabelled source net'],[NOTE]):shows(await panel(page),['PCB net: _UDS',NOTE]);}},
 {id:6,name:'The data quality report counts the names',yourCheck:false,steps:START+'Open Settings and choose the data quality report.',main:'The top of the report has 696 connections with a name, and no count of pins with a name.',branch:'The top of the report has 715 connections with a name and 2,746 pins with a name. Lower down, Signal names from the Amiga 4000D Rev 2 lists 19 names, and Pin names from datasheets and the schematic lists 16 sources.',
  async run(page,version){await page.locator('#settingsToggle').click();await page.locator('#qualityReportLink').click();await page.locator('#report .summary-card').first().waitFor();
   const text=clean(await page.locator('#report .summary').innerText()),rows=await page.evaluate(()=>[...document.querySelectorAll('#report .section')].find(s=>s.querySelector('h2').textContent.startsWith('Signal names from'))?.querySelectorAll('tbody tr').length||0),sources=await page.evaluate(()=>[...document.querySelectorAll('#report .section')].find(s=>s.querySelector('h2').textContent.startsWith('Pin names from'))?.querySelectorAll('tbody tr').length||0);
   const r=version==='main'?shows(text,['696 Connections with a name'],['Pins with a name']):shows(text,['715 Connections with a name','2,746 Pins with a name']);return {pass:r.pass&&rows===(version==='main'?0:19)&&sources===(version==='main'?0:16),detail:`${r.detail}; signal names listed: ${rows}; sources listed: ${sources}`};}},
 both(7,'A name that could not be confirmed is still missing',pin('U402','10'),'The panel shows PCB net: Unlabelled source net. Only that line decides.',['PCB net: Unlabelled source net'],[NOTE]),
 named(8,'The processor has pin names','U100','64','/RESET','_CPURST'),
 both(9,'A pin with no name is headed by its signal',pin('CN900','37'),'The panel shows _IDE_CS1 in large text, and CN900 · pin 37 with no name after it.',['PCB net: _IDE_CS1','CN900 · pin 37'],['pin function:'],'_IDE_CS1'),
 both(10,'The same signal reaches the same pads (control)',pin('U400','14'),'The panel shows PCB net: _CIPL_1, 5 connected component pads and 32 vias.',['PCB net: _CIPL_1','5 connected component pads','32 vias']),
 {id:11,name:'Another board is unchanged (control)',yourCheck:false,steps:'Choose Amiga 4000D Rev 2 in the board menu and press Esc. Type U400 in the search box and choose U400 · TOP · pin 24.',main:'The panel shows RGA6 in large text and PCB net: RGA_6.',branch:SAME,
  async run(page){await switchBoard(page,'a4000d-rev2');await pick(page,'U400','U400 · TOP · pin 24');return shows(await panel(page),['PCB net: RGA_6','pin function: RGA6']);}},
 {id:12,name:'A pin with no name on another board is headed by its signal',yourCheck:false,steps:'Choose Amiga 2000 Remake Rev 1.7 in the board menu and press Esc. Type IBM_EXPB_LA17 in the search box and choose the first result that starts with CN706.',main:'The panel shows 1 in large text, which is the name of a pin on another part.',branch:'The panel shows IBM_EXPB_LA17 in large text.',
  async run(page,version){await switchBoard(page,'a2000-rev6a');await pick(page,'IBM_EXPB_LA17','CN706');const head=await heading(page),text=await panel(page);return {pass:head===(version==='main'?'1':'IBM_EXPB_LA17')&&text.includes('CN706'),detail:`large text: ${head}; ${text.slice(0,200)}`};}},
 named(13,'The video chip has pin names','U460','26','RED','ARED'),
 named(14,'The chip RAM has pin names','U260','23','/CAS','_CCAS0'),
 {id:15,name:'The maths chip has pin numbers and names',yourCheck:false,steps:START+'Type U101 in the search box and choose the first result.',main:'The panel shows U101 with no pin number.',branch:'The search results give each U101 pad a pin number and name, such as U101 · TOP · pin 1, with D2 under it.',
  async run(page,version){await page.locator('#search').fill('U101');await page.locator('#searchResults button[data-dot]').first().waitFor();const text=clean(await page.locator('#searchResults').innerText()),numbered=/U101 · TOP · pin 1 \S+ · D2 · D2/.test(text);return {pass:version==='main'?!/U101 · TOP · pin \d/.test(text):numbered,detail:text.slice(0,230)};}},
 {id:16,name:'The delay line shows which package a pin belongs to',yourCheck:false,steps:START+'Type TAP2 in the search box.',main:'No U102 pin is found.',branch:'The results include U102 pins DIP-4 and SO-2.',
  async run(page,version){await page.locator('#search').fill('TAP2');await page.waitForFunction(()=>document.querySelector('#searchResults').innerText.trim());const text=clean(await page.locator('#searchResults').innerText());return version==='main'?shows(text,[],['U102']):shows(text,['U102 · TOP · pin DIP-4','U102 · TOP · pin SO-2']);}},
 both(17,'An oscillator pin with no source is still unnamed',pin('U104','1'),'The panel shows U104 · pin 1 with no name after it.',['U104 · pin 1'],['pin function:']),
 named(18,'The processor slot has pin names','CN651','136','_OCS','_OCS'),
 named(19,'The expansion riser has pin names','CN600','35','MS_2','MB_2'),
 named(20,'The video riser has pin names','CN452','5','ARED','ARED')
];

async function runCheck(browser,item,version){
 const context=await boardContext(browser,{viewport:{width:1440,height:900},offline:true}),errors=[],outside=[];
 context.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))outside.push(r.url());});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let r;
 try{await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await waitForApp(page);await switchBoard(page,ID);r=await item.run(page,version);
  if(errors.length||outside.length)r={pass:false,detail:`${r.detail}; page errors: ${errors.join(' | ')||'none'}; network requests: ${outside.length}`};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:item.id,version,browser:'chromium',browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}
(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),results=[],jobs=checks.flatMap(item=>['main','branch'].map(version=>[item,version]));let next=0;
 try{await Promise.all([1,2,3].map(async()=>{while(next<jobs.length)results.push(await runCheck(browser,...jobs[next++]));}));}finally{await browser.close();}
 results.sort((a,b)=>a.id-b.id||(a.version==='main'?-1:1));
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: main is in the new version\'s slot)':''}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),control,checks:checks.map(({id,name,yourCheck,steps,main,branch})=>({id,name,yourCheck,steps,main,branch})),results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
