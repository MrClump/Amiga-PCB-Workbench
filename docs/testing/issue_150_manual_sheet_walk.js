'use strict';
// Issue #150 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the development site as it was before the change and as it is after it, and prints one
// Pass / Fail / Not automatable result per check and version. A pass means that version did what the
// sheet's expected column for it says. The sheet's Automated columns are filled from this output, never
// by judgement. Each check carries its own sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_150_manual_sheet_walk.js <before dir> <online output> <extracted new ZIP>
//          [--live] [--browsers=chromium] [--json=<file>] [--control]
// <before dir> is all the files of main before the change, which is what the site used to serve:
//   git archive ee173b4 | tar -x -C <before dir>
// Playwright answers requests to the development address from the folders, so nothing reaches the
// network. With --live the new version is the real website, and <online output> says what it should hold.
// --control puts the old site in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const live=process.argv.includes('--live'),control=process.argv.includes('--control');
if(args.length!==3||(live&&control)){console.error('Usage: node docs/testing/issue_150_manual_sheet_walk.js <before dir> <online output> <extracted new ZIP> [--live | --control] [--browsers=chromium] [--json=file]');process.exit(2);}
const [before,online,zip]=args.map(folder=>path.resolve(folder));
const versions={before:{site:before,disk:before},after:control?{site:before,disk:before}:{site:online,disk:zip,live}};
const browsers=(flag('browsers')||'chromium').split(',');
const configured={window:{}};vm.runInNewContext(fs.readFileSync(path.join(online,'js/site-config.js'),'utf8'),configured);
const SITE=configured.window.PCB_SITE_CONFIG.developmentOrigin;
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.md':'text/plain'};
const SAME='The same as before.';
const NOTICE='Development site, for testing. Features may be incomplete, experimental or change without notice.';

const openBoard=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);};
async function menuText(page){
 await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();
 const text=(await page.locator('#settingsMenu').innerText()).replace(/\s+/g,' ').trim();await page.keyboard.press('Escape');return text;
}

const checks=[
 {id:1,name:'The site says it is the development site',yourCheck:true,
  steps:`Open ${SITE}/ and wait for the board. Press F5 once. Click the Settings button (the gear) and look at the top of the menu.`,
  before:'The menu starts with Reset view settings. There is no notice.',
  after:`The menu starts with a notice in a yellow box: "${NOTICE}" It is easy to read.`,
  async run(page,version){await page.reload();await waitForApp(page,60000);const text=await menuText(page);
   return {pass:text.startsWith(version==='before'?'Reset view settings':NOTICE)&&(version==='after')===text.includes('Development site'),detail:`menu starts "${text.slice(0,60)}…"`};}},
 {id:2,name:'The app works on the site',yourCheck:true,
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6. Then switch to the Bottom side (it is mirrored).',
  before:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321. The net is highlighted on both sides.',after:SAME,
  async run(page){await openBoard(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),lit=()=>page.evaluate(()=>[...document.querySelectorAll('.net-selected')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').length);
   const top=await lit();await showSide(page,'BOT');await page.waitForTimeout(300);const bottom=await lit(),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2&&top>0&&bottom>0,detail:`panel shows ${named.join(', ')||'none of the expected text'}; highlighted items on screen: ${top} on Top, ${bottom} on Bottom`};}},
 {id:3,name:'The rest of the repository is no longer on the site',yourCheck:true,
  steps:`Open ${SITE}/docs/AI_DEVELOPMENT_GUIDE.md in the browser.`,
  before:'The document opens, or the browser offers to download it.',after:'A "404 File not found" page from GitHub Pages.',
  async run(page,version){const seen=[];
   for(const file of ['docs/AI_DEVELOPMENT_GUIDE.md','CLAUDE.md','package.json','scripts/build_online.js'])seen.push([file,await statusOf(page,SITE+'/'+file)]);
   return {pass:seen.every(([,status])=>status===(version==='before'?200:404)),detail:seen.map(([file,status])=>`${file}: ${status}`).join(', ')};}},
 {id:4,name:'Every board and report opens',
  steps:'Choose each of the six boards in turn. For each one except Amiga 500, open Settings and click Data quality report.',
  before:'Each board is drawn, and each report opens with its tables filled in.',after:SAME,
  async run(page){const seen=[];
   for(const id of await page.evaluate(()=>window.PCB_BOARD_REGISTRY.map(board=>board.id))){await openBoard(page,id);
    const drawn=await page.evaluate(()=>document.getElementById('pcbSvg').getBoundingClientRect().width>100);seen.push(id+(drawn?'':' NOT DRAWN'));
    if(id==='a500-rev8a')continue;
    await page.locator('#settingsToggle').click();const [report]=await Promise.all([page.context().waitForEvent('page'),page.locator('#qualityReportLink').click()]);
    await report.waitForFunction(()=>document.getElementById('report')?.childElementCount>1);await report.close();await page.keyboard.press('Escape');}
   return {pass:seen.length===6&&!seen.some(text=>text.includes('NOT')),detail:seen.join(', ')+'; 5 reports opened'};}},
 {id:5,name:'README and Changelog are on the site',
  steps:'Open Settings and click README, then Changelog.',before:'Each opens in a new tab as plain text, or the browser offers to download it.',after:SAME,
  async run(page){const seen=[];for(const file of ['README.md','CHANGELOG.md'])seen.push([file,await statusOf(page,SITE+'/'+file)]);
   return {pass:seen.every(([,status])=>status===200),detail:seen.map(([file,status])=>`${file}: ${status}`).join(', ')};}},
 {id:6,name:'The site contacts no other address, so it has no analytics',
  steps:`Press F12, choose Network, open ${SITE}/ and look at the Domain column.`,
  before:'Every request is to the development address.',after:SAME,
  async run(page,version,{requests}){const other=[...new Set(requests.map(url=>new URL(url)).filter(url=>/^http/.test(url.protocol)&&url.origin!==SITE).map(url=>url.origin))];
   const cookies=await page.context().cookies();
   return {pass:requests.length>0&&!other.length&&!cookies.length,detail:`${requests.length} requests; other addresses: ${other.join(', ')||'none'}; cookies: ${cookies.length}`};}},
 {id:7,name:'The offline app does not show the notice',disk:true,
  steps:'Open index.html from the extracted ZIP, from disk. Open Settings.',
  before:'The menu starts with Reset view settings. There is no notice.',after:SAME,
  async run(page){const text=await menuText(page);return {pass:text.startsWith('Reset view settings')&&!text.includes('Development site'),detail:`menu starts "${text.slice(0,40)}…"`};}},
 {id:8,name:'The notice on a phone or tablet',manual:true,yourCheck:true,
  steps:`On a phone or tablet, if you can: open ${SITE}/, tap the Settings button and read the top of the menu. Write the device and browser in Notes.`,
  before:'There is no notice.',after:'The whole notice is on screen and easy to read, and the rest of the menu can still be reached.'}
];

// The status a visitor gets for an address, by opening it in a new tab. A download counts as served.
async function statusOf(page,url){
 const tab=await page.context().newPage();let status=null;
 tab.on('response',response=>{if(response.url()===url)status=response.status();});
 try{await tab.goto(url);}catch(error){if(!/Download is starting|ERR_ABORTED/.test(error.message))throw error;}
 await tab.close();return status;
}

async function walk(browserName,version,source){
 const browser=await playwright[browserName].launch({headless:true}),browserVersion=browser.version(),results=[];
 try{
  for(const check of checks){
   if(check.manual){results.push({id:check.id,version,browser:browserName,browserVersion,result:'Not automatable',detail:'Needs a phone or tablet'});continue;}
   const context=await browser.newContext({viewport:{width:1440,height:900}}),requests=[],errors=[];
   if(!source.live)await context.route(/^https?:\/\//,route=>{
    const url=new URL(route.request().url()),full=path.join(source.site,decodeURIComponent(url.pathname).slice(1)||'index.html');
    return url.origin===SITE&&fs.existsSync(full)?route.fulfill({body:fs.readFileSync(full),contentType:TYPES[path.extname(full)]||'text/plain'}):route.fulfill({status:404,contentType:'text/html',body:'404'});
   });
   context.on('request',request=>requests.push(request.url()));
   const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
   let r;
   try{
    await page.goto(check.disk?pathToFileURL(path.join(source.disk,'index.html')).href:SITE+'/');await waitForApp(page,120000);
    r=await check.run(page,version,{requests});
    if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
   }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
   finally{await context.close();}
   results.push({id:check.id,version,browser:browserName,browserVersion,result:r.pass?'Pass':'Fail',detail:r.detail});
  }
 }finally{await browser.close();}
 return results;
}

(async()=>{
 const all=(await Promise.all(browsers.flatMap(name=>Object.entries(versions).map(([version,source])=>walk(name,version,source))))).flat();
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed; new version: ${control?'the old site (control run)':live?'the live website':'the online output, served by the test'}`);
 const sheet=checks.map(({id,name,steps,before,after,yourCheck,manual})=>({id,name,steps,before,after,yourCheck:Boolean(yourCheck),manual:Boolean(manual)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),live,control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
