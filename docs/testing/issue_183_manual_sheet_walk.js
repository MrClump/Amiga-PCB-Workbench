'use strict';
// Issue #183 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the latest release and on the new version, and prints one Pass / Fail / Not automatable result
// per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_183_manual_sheet_walk.js <release online output> <new online output>
//          <extracted release ZIP> <extracted new ZIP> [--live] [--browsers=chromium] [--json=<file>] [--control]
// The release is compared at the public address and the new version at the development address, as the
// owner sees them. Playwright answers those addresses from the folders; with --live they are the real
// websites, with analytics blocked so that a run is never counted as a visit. Check 2 opens GitHub.
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const live=process.argv.includes('--live'),control=process.argv.includes('--control');
if(args.length!==4||(live&&control)){console.error('Usage: node docs/testing/issue_183_manual_sheet_walk.js <release online output> <new online output> <extracted release ZIP> <extracted new ZIP> [--live | --control] [--browsers=chromium] [--json=file]');process.exit(2);}
const [releaseSite,newSite,releaseZip,newZip]=args.map(folder=>path.resolve(folder));
const browsers=(flag('browsers')||'chromium').split(',');
const configured={window:{}};vm.runInNewContext(fs.readFileSync(path.join(newSite,'js/site-config.js'),'utf8'),configured);
const {webAnalyticsOrigin:PUBLIC,developmentOrigin:DEV}=configured.window.PCB_SITE_CONFIG;
const versions={release:{origin:PUBLIC,site:releaseSite,zip:releaseZip},branch:{origin:DEV,site:control?releaseSite:newSite,zip:control?releaseZip:newZip}};
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.md':'text/plain'};
const PROJECT='https://github.com/MrClump/Amiga-PCB-Workbench',NEW_ISSUE=PROJECT+'/issues/new';
const SAME='The same as the latest release.';

const openMenu=async page=>{await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();};
const menuLinks=page=>page.locator('#settingsMenu a').evaluateAll(links=>links.map(link=>link.textContent.replace('↗','').trim()));
const reportLink=page=>page.locator('#settingsMenu a').filter({hasText:'Report an issue'});
// Scrolls the open menu as a visitor could, and returns the items that never come fully into view.
const outOfReach=page=>page.evaluate(()=>{const menu=document.getElementById('settingsMenu'),box=menu.getBoundingClientRect(),scrolls=['auto','scroll'].includes(getComputedStyle(menu).overflowY);
 return [...menu.children].filter(item=>{if(scrolls)menu.scrollTop+=item.getBoundingClientRect().top-box.top;const r=item.getBoundingClientRect();return r.top<box.top-1||r.bottom>Math.min(innerHeight,box.bottom+1);}).map(item=>item.textContent.replace(/\s+/g,' ').trim());});

const checks=[
 {id:1,name:'The website menu has the new link',yourCheck:true,
  steps:'Open the website and wait for the board. Click the Settings button (the gear) and look below GitHub project.',
  release:'There is no Report an issue link.',branch:'Report an issue is directly below GitHub project and looks like the other links.',
  async run(page,version){await openMenu(page);const links=await menuLinks(page),at=links.indexOf('Report an issue');
   return {pass:version==='release'?at<0:at>0&&links[at-1]==='GitHub project',detail:'links: '+links.join(', ')};}},
 {id:2,name:'The link opens a blank issue',yourCheck:true,
  steps:'Sign in to GitHub first. On the website, open Settings and click Report an issue. Close the new tab without submitting anything.',
  release:'There is no such link.',branch:'A new tab opens on GitHub, headed "Create new issue" and "Blank issue", with empty Title and Description boxes. It is not the Add a board form or a list of templates. The app stays open in its own tab and its Settings menu has closed.',
  // The test browser is not signed in, so GitHub asks it to sign in and keeps the address to return to.
  async run(page,version){await openMenu(page);const link=reportLink(page),count=await link.count();
   if(version==='release'||!count)return {pass:version==='release'&&!count,detail:count?'the link is there':'no such link'};
   const [tab]=await Promise.all([page.context().waitForEvent('page'),link.click()]);await tab.waitForLoadState('domcontentloaded');
   const url=new URL(tab.url()),to=url.pathname==='/login'?url.searchParams.get('return_to'):tab.url(),closed=await page.locator('#settingsMenu').isHidden();
   return {pass:to===NEW_ISSUE&&closed,detail:`opened ${url.origin+url.pathname}${url.pathname==='/login'?', which returns to '+to:''}; menu closed: ${closed}. Not signed in, so the form itself was not seen`};}},
 {id:3,name:'The whole menu can be read on a phone',yourCheck:true,
  steps:'Open the website on a phone. Tap Settings and read to the end of the menu (Application version), held upright and then sideways. Close and reopen the menu after turning the phone.',
  release:'Every item can be read, by scrolling the menu if needed.',branch:'Every item can be read, by scrolling the menu if needed, from the development notice to Application version.',
  async run(page){const missed=[];
   for(const [held,viewport] of [['upright',{width:360,height:640}],['sideways',{width:740,height:360}]]){await page.setViewportSize(viewport);await openMenu(page);
    missed.push(...(await outOfReach(page)).map(item=>`${held}: ${item}`));await page.keyboard.press('Escape');}
   return {pass:!missed.length,detail:missed.length?'out of reach: '+missed.join('; '):'every item reached at 360 x 640 and 740 x 360'};}},
 {id:4,name:'The offline app is unchanged',disk:true,
  steps:'Open index.html from the extracted ZIP. Click Settings and read the menu.',
  release:'The links are README, Changelog, Data quality report and GitHub project. There is no Report an issue link.',branch:SAME,
  async run(page,version,{requests}){await openMenu(page);const links=await menuLinks(page),outside=requests.filter(url=>!/^(file|data|blob):/.test(url)).length;
   const code=fs.existsSync(path.join(versions[version].zip,'online-only'));
   return {pass:links.join()==='README,Changelog,Data quality report,GitHub project'&&!outside&&!code,detail:`links: ${links.join(', ')}; network requests: ${outside}; website-only code in the ZIP: ${code?'yes':'no'}`};}},
 {id:5,name:'The other menu links still work',
  steps:'On the website, open Settings and click Changelog. Then open Settings again and look at where GitHub project leads.',
  release:'The changelog opens in a new tab. GitHub project leads to '+PROJECT+'.',branch:SAME,
  async run(page){await openMenu(page);const project=await page.locator('#settingsMenu a').filter({hasText:'GitHub project'}).getAttribute('href');
   const [tab]=await Promise.all([page.context().waitForEvent('page'),page.locator('#settingsMenu a').filter({hasText:'Changelog'}).click()]);await tab.waitForLoadState('domcontentloaded');
   const opened=new URL(tab.url()).pathname;return {pass:opened.endsWith('CHANGELOG.md')&&project===PROJECT,detail:`opened ${opened}; GitHub project leads to ${project}`};}},
 {id:6,name:'An ordinary signal still selects',
  steps:'On the website, choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!=='a500-rev8a')await switchBoard(page,'a500-rev8a');
   await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),lit=await page.locator('.net-selected').count(),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2&&lit>0,detail:`panel shows ${named.join(', ')||'none of the expected text'}; ${lit} items highlighted`};}}
];

async function runCheck(browser,browserName,check,version){
 const row={id:check.id,version,browser:browserName,browserVersion:browser.version()},{origin,site,zip}=versions[version];
 const context=await browser.newContext({viewport:{width:1440,height:900}}),requests=[],errors=[];
 if(live)await context.route(url=>/(^|\.)cloudflareinsights\.com$/.test(url.hostname),route=>route.abort());
 else await context.route(url=>url.origin===origin,route=>{const {pathname}=new URL(route.request().url()),file=path.join(site,pathname==='/'?'index.html':decodeURIComponent(pathname));
  return fs.existsSync(file)?route.fulfill({contentType:TYPES[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:'Not found'});});
 context.on('request',request=>requests.push(request.url()));
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 let r;
 try{await page.goto(check.disk?pathToFileURL(path.join(zip,'index.html')).href:origin+'/');await waitForApp(page,60000);await page.waitForLoadState('load');
  // The website's items are added by a script that loads after the page's own; it also adds the scrolling.
  if(!check.disk)await page.waitForFunction(()=>document.getElementById('reportIssue')||document.getElementById('developmentNotice')||document.getElementById('downloadOffline'));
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
  try{await Promise.all([1,2,3].map(async()=>{while(next<jobs.length){const i=next++;results[i]=await runCheck(browser,name,...jobs[i]);}}));}finally{await browser.close();}
  all.push(...results);
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),live,control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
