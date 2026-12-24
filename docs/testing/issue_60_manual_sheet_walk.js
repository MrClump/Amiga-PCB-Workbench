'use strict';
// Issue #60 manual test sheet walk: licences, notices and credits. It follows each check of the owner's
// sheet as worded, in a fresh page opened from disk with the network off, on the latest release and on the
// new version, and prints one Pass / Fail result per check and version. A pass means that version did what
// the sheet's expected column for it says. The Automated columns are filled from this output only.
//
// Usage: node docs/testing/issue_60_manual_sheet_walk.js <extracted v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length){console.error('Usage: node docs/testing/issue_60_manual_sheet_walk.js <extracted v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),dirs={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as the latest release.';
const CHRIS='Chris (Scrat)',COMMODORE=['a600-rev2a','a1200-rev1d1','a1200-rev2b','a4000d-rev2','a4000t-rev4','cd32-rev3','cd32-rev4-1'];
const OLD_REPORTS=['a600-rev2a','a1200-rev1d1','a2000-rev6a','cd32-rev3','cd32-rev4-1'];

const board=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);};
const item=(page,name)=>page.locator('#settingsMenu .settings-link').filter({hasText:name});
// Opens a Settings item, in the window (new version) or in a tab (v0.19.00).
async function open(page,click){
 const tab=page.context().waitForEvent('page',{timeout:5000}).catch(()=>null);await click();
 const inWindow=page.waitForFunction(()=>document.getElementById('reportDialog')?.open,null,{timeout:5000}).then(()=>'window',()=>null);
 const first=await Promise.race([tab.then(t=>t&&'tab'),inWindow])||await inWindow||(await tab&&'tab');
 if(first==='tab'){const t=await tab;await t.waitForLoadState('load');return {shown:'tab',where:t};}
 if(!first)return {shown:'nothing',where:page};
 await page.waitForFunction(()=>[...document.querySelectorAll('.report-body')].some(e=>e.offsetHeight&&e.childElementCount>1));
 return {shown:'window',where:page};
}
const fromMenu=async(page,name)=>{await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();return open(page,()=>item(page,name).click());};
const section=async where=>{const s=where.locator('#source-and-licence');return await s.count()?s.innerText():'';};
async function search(page,text,first){
 await page.locator('#search').fill(text);const result=page.locator('#searchResults button[data-dot]').filter({hasText:first}).first();await result.waitFor();await result.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
}
const file=(version,name)=>path.join(dirs[version],name);

const checks=[
 {id:1,name:'The README sets out the licences',yourCheck:true,
  steps:'Open Settings (the gear) and click README. Scroll down to the heading Licences, near the end, and read that section.',
  release:'The README has no Licences section.',
  branch:'The section starts by saying this is an unofficial project and that it claims no rights in Commodore\'s original board designs. A table then gives four rows: the application, the Commodore boards, the Amiga 2000 Remake and the Amiga 2000 EATX. You are happy with the wording.',
  async run(page,v){
   if(v==='release'){const has=/^## Licences$/m.test(fs.readFileSync(file(v,'README.md'),'utf8'));return {pass:!has,detail:`Licences section in README.md: ${has}`};}
   const r=await fromMenu(page,'README'),h=page.locator('#readmeDocument h3').filter({hasText:/^Licences$/});
   if(r.shown!=='window'||!await h.count())return {pass:false,detail:`opened a ${r.shown}; no Licences heading`};
   await h.scrollIntoViewIfNeeded();const s=await h.evaluate(e=>{let text='',rows=0;for(let n=e.nextElementSibling;n&&n.tagName!=='H3';n=n.nextElementSibling){text+=n.innerText+'\n';rows+=n.querySelectorAll('tbody tr').length;}return {text,rows};});
   return {pass:s.rows===4&&/unofficial project/.test(s.text.slice(0,200))&&s.text.includes('claims no rights in those designs'),detail:`${s.rows} table rows; statement present`};}},
 {id:2,name:'A report names its source and licence',yourCheck:true,
  steps:'Choose Amiga 1200 — Rev 1D.1. Open Settings and click Data quality report. Read the section Source and licence, at the top.',
  release:'The report has no Source and licence section.',
  branch:'The section credits Chris (Scrat), Stefan Skotte, benur75 and John Hertell, and names CC BY-SA 4.0. It is laid out like the rest of the report.',
  async run(page,v){await board(page,'a1200-rev1d1');const r=await fromMenu(page,'Data quality report'),t=await section(r.where);
   return {pass:v==='release'?r.shown!=='nothing'&&!t:[CHRIS,'Stefan Skotte','benur75','John Hertell','CC BY-SA 4.0'].every(x=>t.includes(x)),detail:t?`section of ${t.length} characters`:'no section'};}},
 {id:3,name:'Every report names its source and licence',
  steps:'For each board except the Amiga 500: choose it, open Settings and click Data quality report. Look for Source and licence.',
  release:'Only the Amiga 2000 Remake\'s report has the section, of five reports.',
  branch:'All nine reports have it. Seven credit Chris under CC BY-SA 4.0, the Amiga 2000 Remake credits Floppie209 under CC0-1.0, and the Amiga 2000 EATX credits jasonsbeer under GPL-3.0.',
  async run(page,v){const list=v==='release'||control?OLD_REPORTS:[...COMMODORE,'a2000-rev6a','a2000-eatx-r31'],bad=[];
   for(const id of list){await board(page,id);const r=await fromMenu(page,'Data quality report'),t=await section(r.where);
    const want=v==='release'?(id==='a2000-rev6a'?['CC0-1.0']:null):id==='a2000-rev6a'?['Floppie209','CC0-1.0','benur75']:id==='a2000-eatx-r31'?['jasonsbeer','GPL-3.0']:[CHRIS,'CC BY-SA 4.0','benur75'];
    if(want?!want.every(x=>t.includes(x)):t)bad.push(id);if(r.shown==='tab')await r.where.close();else await page.keyboard.press('Escape');}
   return {pass:!bad.length,detail:bad.length?'wrong: '+bad.join(', '):`${list.length} of ${list.length} as expected`};}},
 {id:4,name:'Links in the section open in a new tab',
  steps:'Choose CD32 — Rev 3. Open Settings and click Data quality report. In Source and licence, click CC BY-SA 4.0.',
  release:'There is no Source and licence section to click in.',branch:'The licence\'s page at creativecommons.org opens in a new tab. The app stays open behind it.',
  async run(page,v){await board(page,'cd32-rev3');const r=await fromMenu(page,'Data quality report'),link=r.where.locator('#source-and-licence a').filter({hasText:'CC BY-SA 4.0'});
   if(!await link.count())return {pass:v==='release',detail:'no such link'};
   const a=await link.evaluate(e=>[e.href,e.target]);const before=page.url(),tab=page.context().waitForEvent('page',{timeout:5000}).catch(()=>null);await link.click();const opened=Boolean(await tab);
   return {pass:v!=='release'&&a[0]==='https://creativecommons.org/licenses/by-sa/4.0/'&&opened&&page.url()===before,detail:`${a[0]}, new tab: ${opened} (network off, so the page itself was not loaded)`};}},
 {id:5,name:'The licence files are in the download',
  steps:'Open the version\'s folder and look in licenses.',
  release:'There is no licenses folder.',branch:'It holds four folders: application, commodore-boards, a2000-rev6a and a2000-eatx-r31. Each has a NOTICE.txt.',
  async run(page,v){const dir=file(v,'licenses'),names=fs.existsSync(dir)?fs.readdirSync(dir).filter(n=>fs.existsSync(path.join(dir,n,'NOTICE.txt'))).sort():[];
   return {pass:v==='release'?!fs.existsSync(dir):names.join()==='a2000-eatx-r31,a2000-rev6a,application,commodore-boards',detail:names.join(', ')||'no licenses folder'};}},
 {id:6,name:'The changelog records the change',
  steps:'Open Settings and click Changelog. Under Unreleased, Changes, look for The project now has licences.',
  release:'The changelog has no such entry.',branch:'The entry is there, followed by one about crediting the original authors.',
  async run(page,v){if(v==='release'){const has=fs.readFileSync(file(v,'CHANGELOG.md'),'utf8').includes('The project now has licences');return {pass:!has,detail:`entry in CHANGELOG.md: ${has}`};}
   const r=await fromMenu(page,'Changelog'),n=r.shown==='window'?await page.locator('#changelogDocument li').filter({hasText:'The project now has licences'}).count():0;return {pass:n===1,detail:`${n} entry`};}},
 {id:7,name:'The section fits a phone',
  steps:'On a phone held upright, choose Amiga 1200 — Rev 1D.1, open Settings and click Data quality report. Read Source and licence.',
  release:'The report has no Source and licence section.',branch:'The text wraps to fit. Nothing is cut off, and the section does not scroll sideways.',
  async run(page,v){await board(page,'a1200-rev1d1');await page.setViewportSize({width:390,height:800});const r=await fromMenu(page,'Data quality report');
   if(!await r.where.locator('#source-and-licence').count())return {pass:v==='release',detail:'no section'};
   const fit=await r.where.locator('#source-and-licence').evaluate(e=>({fits:e.scrollWidth<=e.clientWidth+1&&[...e.querySelectorAll('p,a,code')].every(x=>x.getBoundingClientRect().right<=innerWidth),w:e.clientWidth}));
   return {pass:v!=='release'&&fit.fits,detail:`fits: ${fit.fits}, ${fit.w} px wide (390 x 800, without touch)`};}},
 {id:8,name:'Control: a net note still opens the report at its row',
  steps:'Choose Amiga 600 — Rev 2A. Type R236 in the search box and click the result R236 · BOT · pin 2. In the panel on the right, scroll to Source-data note for this connection and click View details in data quality report.',
  release:'The report opens in a new tab with the LINE249 row highlighted.',branch:'The report opens in a window with the LINE249 row highlighted and on screen.',
  async run(page,v){await board(page,'a600-rev2a');await search(page,'R236',/^\s*R236 · BOT · pin 2/);const r=await open(page,()=>page.getByText('View details in data quality report').click());
   const row=await r.where.evaluate(()=>{const e=document.querySelector('#report .is-target, tr:target');if(!e)return null;const b=e.getBoundingClientRect();return {id:e.id,seen:b.top>=0&&b.bottom<=innerHeight};});
   return {pass:r.shown===(v==='release'?'tab':'window')&&row?.id==='line-LINE249'&&row.seen,detail:`opened a ${r.shown}; ${row?row.id+(row.seen?', on screen':', off screen'):'no row highlighted'}`};}},
 {id:9,name:'Control: an ordinary signal still selects',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){await board(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await search(page,'LINE321',/^\s*U6\b/);
   const text=await page.locator('#selectedInfo').innerText(),ok=text.includes('U6 · pin 13')&&text.includes('_ROMEN · LINE321');return {pass:ok,detail:`panel text ${ok?'as expected':'wrong'}`};}}
];

async function runCheck(browser,name,check,version){
 const context=await browser.newContext({viewport:{width:1440,height:900}}),errors=[];await context.setOffline(true);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let r;
 try{await page.goto(pathToFileURL(path.join(dirs[version],'index.html')).href);await waitForApp(page,60000);r=await check.run(page,version);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:name,browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}
(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
  const browser=await playwright[name].launch({headless:true}),jobs=checks.flatMap(c=>['release','branch'].map(v=>[c,v])),results=new Array(jobs.length);let next=0;
  try{await Promise.all([1,2].map(async()=>{while(next<jobs.length){const i=next++;results[i]=await runCheck(browser,name,...jobs[i]);}}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;console.log(`${all.length} results, ${failures} failed${control?" (control run: the release is in the new version's slot)":''}`);
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:checks.map(({run,yourCheck,...c})=>({...c,yourCheck:Boolean(yourCheck)})),results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
