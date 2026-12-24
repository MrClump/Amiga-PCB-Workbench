'use strict';
// Issue #206 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the latest release and on the new version, and prints one Pass / Fail result per check and
// version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. Each check carries its own sheet
// wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_206_manual_sheet_walk.js <release output> <new output showing main>
//          <new output showing a branch> <extracted release ZIP> <extracted new ZIP>
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the first three with scripts/build_online.js --noindex, and the second and third also with
// --development-source=main and --development-source="pull request #7, branch fix/issue-7-example".
// Playwright answers the development and public addresses from the folders, so this does not test the live
// site, or that GitHub switches it. --control puts the release in the new version's slot, to show that the
// checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(args.length!==5){console.error('Usage: node docs/testing/issue_206_manual_sheet_walk.js <release output> <new output showing main> <new output showing a branch> <extracted release ZIP> <extracted new ZIP> [--control] [--browsers=chromium] [--json=<file>]');process.exit(2);}
const [releaseSite,mainSite,branchSite,releaseZip,newZip]=args.map(folder=>path.resolve(folder));
const browsers=(flag('browsers')||'chromium').split(',');
const configured={window:{}};vm.runInNewContext(fs.readFileSync(path.join(mainSite,'js/site-config.js'),'utf8'),configured);
const {approvedOnlineOrigins,developmentOrigin:DEV}=configured.window.PCB_SITE_CONFIG,PUBLIC=approvedOnlineOrigins.find(origin=>origin!==DEV);
const release={main:releaseSite,branch:releaseSite,zip:releaseZip};
const versions={release,branch:control?release:{main:mainSite,branch:branchSite,zip:newZip}};
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
const SAME='The same as the latest release.';
const NOTICE='Development site, for testing. Features may be incomplete, experimental or change without notice.';

const openMenu=async page=>{await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();};
const notice=async page=>{await openMenu(page);const found=page.locator('#developmentNotice');return await found.count()?(await found.innerText()).replace(/\s*\n\s*/g,' | ').trim():'none';};
const outOfReach=page=>page.evaluate(()=>{const menu=document.getElementById('settingsMenu'),box=menu.getBoundingClientRect(),scrolls=['auto','scroll'].includes(getComputedStyle(menu).overflowY);
 return [...menu.children].filter(item=>{if(scrolls)menu.scrollTop+=item.getBoundingClientRect().top-box.top;const r=item.getBoundingClientRect();return r.top<box.top-1||r.bottom>Math.min(innerHeight,box.bottom+1);}).map(item=>item.textContent.trim().slice(0,40));});
const showing=(text,what)=>text.startsWith(NOTICE+' | Showing ')&&new RegExp(`Showing ${what}, commit [0-9a-f]{7}\\.$`).test(text);

const checks=[
 {id:1,name:'The Settings menu says what the site shows',yourCheck:true,site:'main',
  steps:'Open https://dev.amigapcbworkbench.app/ when no pull request has the label "test on dev site". Click the Settings button (the gear) and read the notice at the top of the menu.',
  release:'The notice says only that this is the development site, for testing.',branch:'Below that, the notice says "Showing main, commit" and seven letters and numbers.',
  async run(page,version){const text=await notice(page);return {pass:version==='release'?text===NOTICE:showing(text,'main'),detail:text};}},
 {id:2,name:'It names the branch being tested',yourCheck:true,site:'branch',
  steps:'Do this when a pull request has the label "test on dev site" and the site has updated, a few minutes after the label is added. Refresh the site on the tablet, open Settings and read the notice.',
  release:'The notice says only that this is the development site, for testing.',branch:'Below that, the notice says "Showing pull request", then its number, its branch and a commit. The number is that of the pull request with the label.',
  async run(page,version){const text=await notice(page);return {pass:version==='release'?text===NOTICE:showing(text,'pull request #7, branch fix/issue-7-example'),detail:text};}},
 {id:3,name:'The whole menu can be read on a phone',yourCheck:true,site:'branch',
  steps:'Open the development site on a phone. Tap Settings and read to the end of the menu, held upright and then sideways. Close and reopen the menu after turning the phone.',
  release:'Not compared: v0.19.00 could not be scrolled to the end here, which was fixed later (#183).',branch:'Every item can be read, by scrolling the menu if needed, from the development notice to the end.',
  async run(page,version){const missed=[];
   for(const [held,viewport] of [['upright',{width:360,height:640}],['sideways',{width:740,height:360}]]){await page.setViewportSize(viewport);await openMenu(page);missed.push(...(await outOfReach(page)).map(item=>`${held}: ${item}`));await page.keyboard.press('Escape');}
   const read=!missed.length;return {pass:version==='release'?!read:read,detail:read?'every item reached at 360 x 640 and 740 x 360':'out of reach: '+missed.join('; ')};}},
 {id:4,name:'The public website has no notice',site:'branch',origin:PUBLIC,
  steps:'Open https://amigapcbworkbench.app/ and click Settings.',
  release:'There is no development notice, and nothing says which branch is shown.',branch:SAME,
  async run(page){const text=await notice(page),line=await page.locator('#developmentSource').count();return {pass:text==='none'&&!line,detail:`notice: ${text}; source: ${line}`};}},
 {id:5,name:'The offline app is unchanged',disk:true,
  steps:'Open index.html from the extracted ZIP. Click Settings and read the menu.',
  release:'There is no development notice, and nothing says which branch is shown.',branch:SAME,
  async run(page,version,{requests}){const text=await notice(page),outside=requests.filter(url=>!/^(file|data|blob):/.test(url)).length,folder=versions[version].zip;
   const code=fs.existsSync(path.join(folder,'online-only'))||fs.readFileSync(path.join(folder,'index.html'),'utf8').includes('development-source');
   return {pass:text==='none'&&!outside&&!code,detail:`notice: ${text}; network requests: ${outside}; website-only code in the ZIP: ${code?'yes':'no'}`};}},
 {id:6,name:'An ordinary signal still selects',site:'branch',
  steps:'On the development site, choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321.',branch:SAME,
  async run(page){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!=='a500-rev8a')await switchBoard(page,'a500-rev8a');
   await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2,detail:`panel shows ${named.join(', ')||'none of the expected text'}`};}}
];

async function runCheck(browser,browserName,check,version){
 const row={id:check.id,version,browser:browserName,browserVersion:browser.version()},origin=check.origin||DEV,site=versions[version][check.site];
 const context=await browser.newContext({viewport:{width:1440,height:900}}),requests=[],errors=[];
 await context.route(url=>url.origin===origin,route=>{const {pathname}=new URL(route.request().url()),file=path.join(site,pathname==='/'?'index.html':decodeURIComponent(pathname));
  return fs.existsSync(file)?route.fulfill({contentType:TYPES[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:'Not found'});});
 context.on('request',request=>requests.push(request.url()));
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 let r;
 try{await page.goto(check.disk?pathToFileURL(path.join(versions[version].zip,'index.html')).href:origin+'/');await waitForApp(page,60000);await page.waitForLoadState('load');
  // Added by a script that loads after the page's own.
  if(!check.disk&&origin===DEV)await page.locator('#developmentNotice').waitFor({state:'attached'});
  r=await check.run(page,version,{requests});
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...row,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of browsers){
  const browser=await playwright[name].launch({headless:true});
  const jobs=checks.flatMap(check=>['release','branch'].map(version=>[check,version])),results=new Array(jobs.length);let next=0;
  try{await Promise.all([1,2].map(async()=>{while(next<jobs.length){const i=next++;results[i]=await runCheck(browser,name,...jobs[i]);}}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
