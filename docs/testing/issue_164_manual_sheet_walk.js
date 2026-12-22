'use strict';
// Issue #164 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page opened from disk, on the latest release and on the new version, and prints one Pass / Fail result
// per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_164_manual_sheet_walk.js <extracted v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length){console.error('Usage: node docs/testing/issue_164_manual_sheet_walk.js <extracted v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),dirs={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as the latest release.';
const BOARDS={'a600-rev2a':'A600 Rev 2A','a1200-rev1d1':'A1200 Rev 1D.1','a2000-rev6a':'Amiga 2000 Remake Rev 1.7','cd32-rev3':'CD32 Rev 3','cd32-rev4-1':'CD32 Rev 4.1'};

const board=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);};
const item=(page,name)=>page.locator('#settingsMenu .settings-link').filter({hasText:name});
const openMenu=async page=>{await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();};
// Clicks something and says whether a tab or the window opened, with what it shows.
async function follow(page,click){
 const tab=page.context().waitForEvent('page',{timeout:4000}).catch(()=>null);await click();
 const shown=await Promise.race([tab.then(t=>t&&'tab'),page.waitForFunction(()=>document.getElementById('reportDialog')?.open,null,{timeout:4000}).then(()=>'window',()=>null)])||await tab.then(t=>t&&'tab');
 if(shown==='tab'){const t=await tab;await t.waitForLoadState('load');return {shown,tab:t,file:path.basename(new URL(t.url()).pathname),hash:decodeURIComponent(new URL(t.url()).hash),text:await t.locator('body').innerText()};}
 if(!shown)return {shown:'nothing',text:''};
 await page.waitForFunction(()=>[...document.querySelectorAll('.report-body')].some(e=>e.offsetHeight&&e.childElementCount>1));
 return {shown,title:await page.locator('#reportTitle').innerText(),text:await page.locator('#reportDialog').innerText()};
}
const view=page=>page.evaluate(()=>JSON.stringify([document.getElementById('pcbSvg').getAttribute('viewBox'),selectedDot,document.getElementById('sideToggle').dataset.side]));
const settled=async page=>{let last;for(let i=0;i<40;i++){const now=await view(page);if(now===last)return now;last=now;await page.waitForTimeout(150);}return last;};
const isOpen=page=>page.evaluate(()=>Boolean(document.getElementById('reportDialog')?.open));
async function search(page,text,first){
 await page.locator('#search').fill(text);const result=page.locator('#searchResults button[data-dot]').filter({hasText:first}).first();await result.waitFor();await result.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
}

const checks=[
 {id:1,name:'The report opens in a window (reported case)',yourCheck:true,
  steps:'Choose Amiga 1200 — Rev 1D.1. Open Settings (the gear) and click Data quality report.',
  release:'The report opens in a new tab. Its top right corner has a link, Back to PCB Explorer.',
  branch:'The report opens in a window over the board, headed A1200 Rev 1D.1 — Data Quality Report, with a close cross at the top right. There is no Back to PCB Explorer link.',
  async run(page,v){await board(page,'a1200-rev1d1');await openMenu(page);const r=await follow(page,()=>item(page,'Data quality report').click()),old=r.text.includes('PCB Explorer');
   return {pass:v==='release'?r.shown==='tab'&&old:r.shown==='window'&&!old&&r.title==='A1200 Rev 1D.1 — Data Quality Report'&&await page.locator('#reportClose').isVisible(),detail:`opened a ${r.shown}; old name shown: ${old}`};}},
 {id:2,name:'A net note opens the report at its row',yourCheck:true,
  steps:'Choose Amiga 600 — Rev 2A. Type R236 in the search box and click the result R236 · BOT · pin 2. In the panel on the right, scroll to Source-data note for this connection and click View details in data quality report.',
  release:'The report opens in a new tab with the LINE249 row highlighted.',branch:'The report opens in the window with the LINE249 row highlighted.',
  async run(page,v){await board(page,'a600-rev2a');await search(page,'R236',/^\s*R236 · BOT · pin 2/);const line=await page.locator('#selectedInfo .net-id').innerText();
   const r=await follow(page,()=>page.getByText('View details in data quality report').click()),where=r.tab||page;
   const row=await where.evaluate(()=>{const e=document.querySelector('#report .is-target, tr:target');if(!e)return null;const b=e.getBoundingClientRect();return {id:e.id,seen:b.top>=0&&b.bottom<=innerHeight};});
   return {pass:/LINE249$/.test(line.trim())&&r.shown===(v==='release'?'tab':'window')&&row?.id==='line-LINE249'&&row.seen,detail:`${line.trim()}; opened a ${r.shown}; highlighted ${row?row.id+(row.seen?', on screen':', off screen'):'nothing'}`};}},
 {id:3,name:'Closing returns to the same view',yourCheck:true,
  steps:'Choose CD32 — Rev 3, type C641 in the search box and click the result C641 · BOT · pin 1. Press the zoom out button twice. Open Settings and click Data quality report. Close it with the cross. Open it again and press Esc. Open it again and click the dark area to the left of the window.',
  release:'There is no window: the report opens in its own tab.',branch:'Each of the three ways closes the window. The board, its zoom and the highlighted net are unchanged each time.',
  async run(page,v){await board(page,'cd32-rev3');await search(page,'C641',/^\s*C641 · BOT · pin 1/);for(let i=0;i<2;i++)await page.locator('#zoomOut').click();const before=await settled(page);
   const open=async()=>{await openMenu(page);return follow(page,()=>item(page,'Data quality report').click());};
   const first=await open();if(v==='release'||first.shown!=='window')return {pass:v==='release'&&first.shown==='tab',detail:`opened a ${first.shown}`};
   const results=[];for(const [name,close] of [['cross',()=>page.locator('#reportClose').click()],['Esc',()=>page.keyboard.press('Escape')],['click outside',()=>page.mouse.click(20,450)]]){
    if(!await isOpen(page))await open();await close();results.push([name,!await isOpen(page)&&await settled(page)===before]);}
   return {pass:results.every(r=>r[1]),detail:results.map(([n,ok])=>`${n}: ${ok?'closed, view unchanged':'wrong'}`).join('; ')};}},
 {id:4,name:'The README opens in the window',yourCheck:true,
  steps:'Open Settings and click README. Scroll through it and look at the pictures and tables. Then, under Documentation, click Changelog.',
  release:'README.md opens in a new tab as plain text, or is downloaded, depending on the browser.',branch:'A formatted README opens in the window with its seven pictures. The Changelog link changes the window to the changelog.',
  async run(page,v){await openMenu(page);
   if(v==='release'){const link=item(page,'README');return {pass:await link.getAttribute('href')==='README.md'&&await link.getAttribute('target')==='_blank',detail:'the item is a link to README.md for a new tab'};}
   const r=await follow(page,()=>item(page,'README').click());if(r.shown!=='window')return {pass:false,detail:`opened a ${r.shown}`};
   const loaded=await page.locator('#readmeDocument img').evaluateAll(l=>Promise.all(l.map(async i=>{i.loading='eager';await i.decode().catch(()=>{});return i.naturalWidth>0;})));
   await page.locator('#readmeDocument a').filter({hasText:/^Changelog$/}).click();const title=await page.locator('#reportTitle').innerText();
   return {pass:loaded.length===7&&loaded.every(Boolean)&&title==='Changelog',detail:`${loaded.filter(Boolean).length} of ${loaded.length} pictures loaded; the link shows ${title}`};}},
 {id:5,name:'The changelog opens in the window',
  steps:'Open Settings and click Changelog.',release:'CHANGELOG.md opens in a new tab as plain text, or is downloaded, depending on the browser.',branch:'A formatted changelog opens in the window, starting with Unreleased.',
  async run(page,v){await openMenu(page);
   if(v==='release'){const link=item(page,'Changelog');return {pass:await link.getAttribute('href')==='CHANGELOG.md'&&await link.getAttribute('target')==='_blank',detail:'the item is a link to CHANGELOG.md for a new tab'};}
   const r=await follow(page,()=>item(page,'Changelog').click()),first=r.shown==='window'?await page.locator('#changelogDocument h3').first().innerText():'';
   return {pass:r.title==='Changelog'&&first==='Unreleased',detail:`opened a ${r.shown}; first heading: ${first}`};}},
 {id:6,name:'The Amiga 500 has no report item',yourCheck:true,
  steps:'Choose Amiga 500 — Rev 8A, open Settings and read the menu.',release:'Data quality report is in the menu. Clicking it opens the Amiga 600 report.',branch:'There is no Data quality report item.',
  async run(page,v){await board(page,'a500-rev8a');await openMenu(page);const link=item(page,'Data quality report'),seen=await link.isVisible();
   if(v!=='release'||!seen)return {pass:v!=='release'&&!seen,detail:`item visible: ${seen}`};
   const r=await follow(page,()=>link.click());return {pass:r.text.includes('A600 Rev 2A'),detail:`item visible; it opens ${r.file}, headed A600 Rev 2A`};}},
 {id:7,name:'The window on a phone or tablet',yourCheck:true,
  steps:'On a phone or tablet, open README, Changelog and a board\'s Data quality report from Settings. Scroll each to the end by touch, then close it with the cross.',
  release:'Each opens in its own tab.',branch:'Each fits the screen without sideways scrolling, scrolls to its end and closes.',
  async run(page,v){await page.setViewportSize({width:390,height:800});const notes=[];
   for(const name of ['README','Changelog','Data quality report']){await openMenu(page);
    if(v==='release'){notes.push([name,await item(page,name).getAttribute('target')!==null]);await page.keyboard.press('Escape');continue;}
    const r=await follow(page,()=>item(page,name).click());if(r.shown!=='window'){notes.push([name,false]);break;}
    notes.push([name,await page.evaluate(()=>{const e=[...document.querySelectorAll('.report-body')].find(x=>x.offsetHeight);e.scrollTop=1e9;return e.scrollWidth<=e.clientWidth&&e.scrollTop+e.clientHeight>=e.scrollHeight-2;})]);await page.locator('#reportClose').click();}
   return {pass:notes.length===3&&notes.every(n=>n[1]),detail:notes.map(([n,ok])=>`${n}: ${ok?'as expected':'wrong'}`).join('; ')+' (390 x 800, without touch)'};}},
 {id:8,name:'All five reports open',
  steps:'For each board except the Amiga 500: choose it, open Settings and click Data quality report.',release:"Each board's own report opens in a new tab.",branch:"Each board's own report opens in the window, with the board's name in its heading.",
  async run(page,v){const wrong=[];for(const [id,name] of Object.entries(BOARDS)){await board(page,id);await openMenu(page);const r=await follow(page,()=>item(page,'Data quality report').click());
    if(r.shown!==(v==='release'?'tab':'window')||!r.text.includes(name+' — Data Quality Report'))wrong.push(name);if(r.tab)await r.tab.close();else await page.keyboard.press('Escape');}
   return {pass:!wrong.length,detail:wrong.length?'wrong: '+wrong.join(', '):'five of five'};}},
 {id:9,name:'Control: an ordinary signal still selects',
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){await board(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await search(page,'LINE321',/^\s*U6\b/);
   const text=await page.locator('#selectedInfo').innerText(),lit=await page.locator('.net-selected').count(),ok=text.includes('U6 · pin 13')&&text.includes('_ROMEN · LINE321');
   return {pass:ok&&lit>0,detail:`panel text ${ok?'as expected':'wrong'}; ${lit} items highlighted`};}},
 {id:10,name:'Control: the Keyboard shortcuts window',
  steps:'Press ? on the keyboard, then Esc.',release:'The Keyboard shortcuts window opens, then closes.',branch:SAME,
  async run(page){const open=()=>page.locator('#shortcutsDialog').evaluate(d=>d.open);await page.keyboard.press('?');const a=await open();await page.keyboard.press('Escape');const b=await open();return {pass:a&&!b,detail:`opened: ${a}; closed: ${!b}`};}}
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
  try{await Promise.all([1,2,3].map(async()=>{while(next<jobs.length){const i=next++;results[i]=await runCheck(browser,name,...jobs[i]);}}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;console.log(`${all.length} results, ${failures} failed${control?" (control run: the release is in the new version's slot)":''}`);
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:checks.map(({run,yourCheck,...c})=>({...c,yourCheck:Boolean(yourCheck)})),results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
