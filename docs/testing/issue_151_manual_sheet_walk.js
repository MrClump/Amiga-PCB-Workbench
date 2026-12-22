'use strict';
// Issue #151 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the offline app (the release's extracted ZIP, opened from disk) and on the live public
// website, and prints one Pass / Fail / Not automatable result per check and version. A pass means that
// version did what the sheet's expected column for it says. The sheet's Automated columns are filled
// from this output, never by judgement. Each check carries its own sheet wording: --json writes it out
// with the results.
//
// Usage: node docs/testing/issue_151_manual_sheet_walk.js <extracted ZIP> [--browsers=chromium] [--json=<file>] [--control]
// It uses the network. Cloudflare's analytics script is always blocked, so a run is never counted as a visit.
// --control puts the offline app in the website's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
if(args.length!==1){console.error('Usage: node docs/testing/issue_151_manual_sheet_walk.js <extracted ZIP> [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const zip=path.resolve(args[0]),control=process.argv.includes('--control');
const browsers=(flag('browsers')||'chromium').split(',');
const read=file=>{const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(zip,file),'utf8'),context);return context.window;};
const {webAnalyticsOrigin:SITE,developmentOrigin:DEV}=read('js/site-config.js').PCB_SITE_CONFIG;
const VERSION=read('js/version.js').APP_VERSION.label,ZIP=`Amiga_PCB_Workbench_${VERSION}.zip`;
const DISK=pathToFileURL(path.join(zip,'index.html')).href;
const START={offline:DISK,website:control?DISK:SITE+'/'};
const SCRIPT='https://static.cloudflareinsights.com';
const SAME='The same as the offline app.',NONE='Does not apply.';
const NOTICE='This site counts visits with Cloudflare Web Analytics. It uses no cookies and does not track individual visitors.';

const openBoard=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);};
const openMenu=async page=>{await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();};
const menuLink=(page,text)=>page.locator('#settingsMenu a').filter({hasText:text});

const checks=[
 {id:1,name:'The website shows its version, links and notice',yourCheck:true,
  steps:`Open ${SITE}/ and wait for the board. Click the Settings button (the gear) and read the menu.`,
  offline:`The menu shows ${VERSION}. It has no Download offline version link, no Release notes link and no notice about visits.`,
  website:`The menu shows ${VERSION}, has Download offline version and Release notes under GitHub project, and ends with: "${NOTICE}" All of it is easy to read.`,
  async run(page,version){await openMenu(page);const text=(await page.locator('#settingsMenu').innerText()).replace(/\s+/g,' ').trim();
   const extras=['Download offline version','Release notes',NOTICE].filter(part=>text.includes(part)),shown=await page.locator('#appVersion').innerText();
   return {pass:shown===VERSION&&extras.length===(version==='website'?3:0),detail:`version ${shown}; ${extras.length} of the 3 website-only items shown`};}},
 {id:2,name:'The app works on the website',yourCheck:true,
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6. Then switch to the Bottom side (it is mirrored).',
  offline:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321. The net is highlighted on both sides.',website:SAME,
  async run(page){await openBoard(page,'a500-rev8a');await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),lit=()=>page.evaluate(()=>[...document.querySelectorAll('.net-selected')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').length);
   const top=await lit();await showSide(page,'BOT');await page.waitForTimeout(300);const bottom=await lit(),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2&&top>0&&bottom>0,detail:`panel shows ${named.join(', ')||'none of the expected text'}; highlighted items on screen: ${top} on Top, ${bottom} on Bottom`};}},
 {id:3,name:'Download offline version downloads this release',
  steps:'Open Settings and click Download offline version.',
  offline:'There is no such link.',website:`The browser downloads ${ZIP}.`,
  async run(page,version){await openMenu(page);const link=menuLink(page,'Download offline version'),count=await link.count();
   if(version==='offline'||!count)return {pass:version==='offline'&&!count,detail:count?'the link is there':'no such link'};
   // The link opens a new tab, but the browser reports the download on the page that was clicked.
   const [download]=await Promise.all([page.waitForEvent('download',{timeout:60000}),link.click()]);
   const size=fs.statSync(await download.path()).size;
   return {pass:download.suggestedFilename()===ZIP&&size>1e6,detail:`downloaded ${download.suggestedFilename()}, ${size} bytes`};}},
 {id:4,name:'Release notes opens this release',
  steps:'Open Settings and click Release notes.',
  offline:'There is no such link.',website:`The ${VERSION} release page opens on GitHub in a new tab.`,
  async run(page,version){await openMenu(page);const link=menuLink(page,'Release notes'),count=await link.count();
   if(version==='offline'||!count)return {pass:version==='offline'&&!count,detail:count?'the link is there':'no such link'};
   const [tab]=await Promise.all([page.context().waitForEvent('page'),link.click()]);await tab.waitForLoadState('domcontentloaded');
   const response=await page.context().request.get(tab.url());
   return {pass:tab.url().endsWith('/releases/tag/'+VERSION)&&response.status()===200,detail:`opened ${tab.url()}, status ${response.status()}`};}},
 {id:5,name:'Every board and report opens',
  steps:'Choose each of the six boards in turn. For each one except Amiga 500, open Settings and click Data quality report.',
  offline:'Each board is drawn, and each report opens with its tables filled in.',website:SAME,
  async run(page){const seen=[];let reports=0;
   for(const id of await page.evaluate(()=>window.PCB_BOARD_REGISTRY.map(board=>board.id))){await openBoard(page,id);
    seen.push(id+(await page.evaluate(()=>document.getElementById('pcbSvg').getBoundingClientRect().width>100)?'':' NOT DRAWN'));
    if(id==='a500-rev8a')continue;
    await openMenu(page);const [report]=await Promise.all([page.context().waitForEvent('page'),page.locator('#qualityReportLink').click()]);
    await report.waitForFunction(()=>document.getElementById('report')?.childElementCount>1);reports++;await report.close();await page.keyboard.press('Escape');}
   return {pass:seen.length===6&&reports===5&&!seen.some(text=>text.includes('NOT')),detail:`${seen.join(', ')}; ${reports} reports opened`};}},
 {id:6,name:'An address that does not exist',websiteOnly:true,
  steps:`Open ${SITE}/no/such/page in the browser.`,
  offline:NONE,website:'A page headed "Page not found" opens, not the app.',
  async run(page){const response=await page.goto(SITE+'/no/such/page'),heading=await page.locator('h1').first().innerText();
   return {pass:response.status()===404&&/not found/i.test(heading),detail:`status ${response.status()}, heading "${heading}"`};}},
 {id:7,name:'Plain http goes to https',websiteOnly:true,
  steps:`Type ${SITE.replace('https','http')}/ in the address bar and press Enter.`,
  offline:NONE,website:'The site opens, and its address starts with https.',
  async run(page){const response=await page.context().request.get(SITE.replace('https','http')+'/',{maxRedirects:0}),to=response.headers().location||'';
   return {pass:response.status()===301&&to.startsWith(SITE),detail:`status ${response.status()}, sent to ${to||'nowhere'}`};}},
 {id:8,name:'Analytics is only on the public website, and the app works without it',
  steps:`Press F12, choose Network, open ${SITE}/ and look at the Domain column. Then do the same at ${DEV}/. An ad blocker may block the script; the app must still work.`,
  offline:'Nothing is requested from any website.',
  website:'The only other address is static.cloudflareinsights.com. The development site has no other address at all.',
  async run(page,version,{requests}){const other=(list,home)=>[...new Set(list.map(url=>new URL(url)).filter(url=>/^http/.test(url.protocol)&&url.origin!==home).map(url=>url.origin))];
   const here=other(requests,SITE),cookies=(await page.context().cookies()).length,drawn=await page.evaluate(()=>document.querySelectorAll('#pcbSvg *').length);
   if(version==='offline')return {pass:!here.length&&drawn>1000,detail:`other addresses: ${here.join(', ')||'none'}`};
   const from=requests.length;await page.goto(DEV+'/');await waitForApp(page,120000);const dev=other(requests.slice(from),DEV);
   return {pass:here.join()===SCRIPT&&!dev.length&&!cookies&&drawn>1000,detail:`public site: ${here.join(', ')||'none'}; development site: ${dev.join(', ')||'none'}; cookies: ${cookies}; the board was drawn with the script blocked`};}},
 {id:9,name:'Your visit is counted',manual:'Needs a network that does not block Cloudflare\'s analytics, and the owner\'s Cloudflare account',yourCheck:true,
  steps:`On a phone with Wi-Fi off (mobile data) and no ad blocker, open ${SITE}/ and wait for the board. Some minutes later, sign in to Cloudflare, open Web Analytics and choose the site.`,
  offline:NONE,website:'Your visit is in the counts for today. If it is not, look again after an hour before you mark Fail.'},
 {id:10,name:'The website on a phone or tablet',manual:'Needs a phone or tablet',yourCheck:true,
  steps:`Open ${SITE}/ on a phone or tablet. Tap Settings and read to the end of the menu, first held upright and then sideways. Close the menu and tap a pad on a chip. Write the device and browser in Notes.`,
  offline:NONE,website:'The whole menu, down to the notice about visits, can be read both ways up, by scrolling it if needed. Tapping a pad shows its details and highlights its net.'}
];

async function runCheck(browser,browserName,check,version){
 const row={id:check.id,version,browser:browserName,browserVersion:browser.version()};
 if(check.manual)return {...row,result:'Not automatable',detail:check.manual};
 if(check.websiteOnly&&version==='offline')return {...row,result:'Not automatable',detail:'Does not apply to the offline app'};
 const context=await browser.newContext({viewport:{width:1440,height:900}}),requests=[],errors=[];
 await context.route(url=>url.origin===SCRIPT,route=>route.abort());
 context.on('request',request=>requests.push(request.url()));
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 page.on('console',message=>{if(/content security policy/i.test(message.text()))errors.push(message.text());});
 let r;
 try{await page.goto(START[version]);await waitForApp(page,120000);r=await check.run(page,version,{requests});
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...row,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of browsers){
  const browser=await playwright[name].launch({headless:true});
  const jobs=checks.flatMap(check=>['offline','website'].map(version=>[check,version])),results=new Array(jobs.length);let next=0;
  try{await Promise.all([1,2,3].map(async()=>{while(next<jobs.length){const i=next++;results[i]=await runCheck(browser,name,...jobs[i]);}}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the offline app is in the website\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,offline,website,yourCheck,manual})=>({id,name,steps,offline,website,yourCheck:Boolean(yourCheck),manual:Boolean(manual)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,version:VERSION,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
