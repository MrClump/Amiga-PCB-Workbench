'use strict';
// Walks the checks of the manual test sheet for issue #335 in headless Chromium, on the new version and on the release.
//   node docs/testing/issue_335_manual_sheet_walk.js --new=. --old=<folder with v0.30.00>
// Checks 1 to 3 (voice, look and tablets) are the owner's, and are not walked.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const option=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').slice(name.length+3);
const PHONE={viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'};

async function run(browser,root,isNew,check){
 const context=await browser.newContext({viewport:{width:1366,height:768},...check.context});
 // The holds of the slides are reading time, so they are cut to nothing, and the voice is refused as if muted.
 await context.addInitScript(()=>{if(/tour-slides/.test(location.pathname)){const later=window.setTimeout;window.setTimeout=(f,ms,...rest)=>later(f,Math.min(ms,20),...rest);HTMLMediaElement.prototype.play=()=>Promise.reject(new Error('no sound'));}});
 const page=await context.newPage();page.setDefaultTimeout(20000);
 try{
  await page.goto(pathToFileURL(path.resolve(root,'index.html')).href+'?board=a600-rev2a');
  await page.waitForFunction(()=>Boolean(window.PCB_BOARD?.manifest)&&document.getElementById('status')?.textContent!=='Loading board data…',null,{timeout:90000});
  return await check.walk(page,isNew);
 }catch(error){console.error(error.message);return false;}finally{await context.close();}
}
const openTour=async page=>{await page.click('#settingsToggle');await page.click('#takeTour');await page.waitForURL(/tour-slides/);};
const count=(page,selector)=>page.locator(selector).count();
const CHECKS=[
 {n:4,walk:async(page,isNew)=>{await page.click('#settingsToggle');if(!isNew)return await count(page,'#takeTour')===0;await page.click('#takeTour');await page.waitForURL(/tour-slides/);return true;}},
 {n:5,walk:async(page,isNew)=>{if(!isNew)return await count(page,'#projects')===0;await page.click('#projects');await page.locator('#projectsDialog[open] .project-row, #projectsDialog[open] .backup-box').first().waitFor();await page.click('#projectsDialog .tour-open');await page.waitForURL(/tour-slides/);return true;}},
 {n:6,walk:async(page,isNew)=>{if(!isNew){await page.click('#settingsToggle');return await count(page,'#takeTour')===0;}await openTour(page);
  const names=await page.locator('#chapters li span').evaluateAll(all=>all.map(el=>el.firstChild.textContent));
  return names.join('|')==='Saved circuits|Start a repair project|Test a connection|Test every pin of an IC|Record what you find and fix|Share it and keep it safe'&&await count(page,'#chapters button:enabled')===1;}},
 {n:7,walk:async(page,isNew)=>{if(!isNew){await page.click('#settingsToggle');return await count(page,'#takeTour')===0;}await openTour(page);await page.click('.tour-start');
  const next=page.locator('.tour-card button.is-main:enabled');for(let i=0;i<6;i++)await next.click();
  await page.locator('.tour-card h2',{hasText:'End of the demo'}).waitFor();return true;}},
 {n:8,walk:async(page,isNew)=>{if(!isNew){await page.click('#settingsToggle');return await count(page,'#takeTour')===0;}await openTour(page);await page.click('#leave');await page.locator('#boardSelect, #settingsToggle').first().waitFor();return !page.url().includes('tour-slides');}},
 {n:9,walk:async(page,isNew)=>{if(!isNew){await page.click('#settingsToggle');return await count(page,'#takeTour')===0;}await openTour(page);await page.click('.tour-start');await page.locator('.tour-card button.is-main:enabled').waitFor();
  await page.emulateMedia({reducedMotion:'reduce'});return await page.locator('.tour-card button.is-main').evaluate(el=>getComputedStyle(el).animationName)==='none';}},
 {n:10,context:PHONE,walk:async page=>{await page.click('#settingsToggle');await page.locator('#openReadme').waitFor();return !await page.locator('#takeTour').isVisible()&&!await page.locator('#projects').isVisible();}},
 {n:11,walk:async page=>{await page.click('#settingsToggle');await page.click('#openReadme');await page.locator('dialog[open]').waitFor();return true;}}
];
(async()=>{
 const browser=await chromium.launch();
 console.log('Chromium '+browser.version());
 for(const [label,root,isNew] of [['new',option('new')||'.',true],['release',option('old'),false],['control: release in the new slot',option('old'),true]]){
  if(!root)continue;
  const results=[];for(const check of CHECKS)results.push(check.n+':'+(await run(browser,root,isNew,check)?'Pass':'Fail'));
  console.log(label+'  '+results.join(' '));
 }
 await browser.close();
})();
