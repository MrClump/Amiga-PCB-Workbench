'use strict';
// Walks the checks of the manual test sheet for issue #353 in headless Chromium, on both new ZIPs and on the release.
//   node docs/testing/issue_353_manual_sheet_walk.js --full=<extracted ZIP with the walkthrough> --plain=<extracted default ZIP> --old=<folder with v0.30.00>
// Checks 1 and 2 (the voice and look, and a tablet) are the owner's, and are not walked.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const option=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').slice(name.length+3);
const PHONE={viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'};
const CHAPTERS='Saved circuits|Start a repair project|Test a connection|Test every pin of an IC|Record what you find and fix|Reports, exports and imports';

async function run(browser,root,check,isNew){
 const context=await browser.newContext({viewport:{width:1366,height:768},...check.context});
 // The holds of the slides are reading time, so they are cut to nothing, and the voice is refused as if muted.
 await context.addInitScript(()=>{const later=window.setTimeout;window.setTimeout=(f,ms,...rest)=>later(f,Math.min(ms,20),...rest);HTMLMediaElement.prototype.play=()=>Promise.reject(new Error('no sound'));});
 const page=await context.newPage();page.setDefaultTimeout(30000);
 try{
  await page.goto(pathToFileURL(path.resolve(root,'index.html')).href+(check.query||'?board=a600-rev2a'));
  await page.waitForFunction(()=>Boolean(window.PCB_BOARD?.manifest)&&document.getElementById('status')?.textContent!=='Loading board data…',null,{timeout:90000});
  return await (isNew?check.walk(page):(check.release||check.walk)(page));
 }catch(error){console.error(check.n+': '+error.message.split('\n')[0]);return false;}finally{await context.close();}
}
const settings=async page=>{await page.click('#settingsToggle');await page.locator('#openReadme').waitFor();};
const offered=async page=>{await settings(page);return page.locator('#takeTour').isVisible();};
const projects=async page=>{await page.click('#projects');await page.locator('#projectsDialog[open] .project-row, #projectsDialog[open] .backup-box').first().waitFor();};
const openTour=async page=>{await settings(page);await page.click('#takeTour');await page.locator('#tourDialog[open] .walk-start:visible').waitFor();};
async function play(page,n){
 await page.locator('#walkChapters button').nth(n).click();
 await page.locator('.walk-start-quiet:visible').click();
 const next=page.locator('.walk-buttons button.is-main:enabled');await next.waitFor();
 const steps=Number((await page.locator('.walk-card small').textContent()).split(' OF ').pop()); // a chapter's title can contain "of"
 // Each step is waited for, and the click sent to the button itself: with the holds cut to nothing, its card is still moving.
 for(let i=1;i<=steps;i++){
  await page.locator('.walk-card small',{hasText:'STEP '+i+' OF'}).waitFor();
  await next.dispatchEvent('click');
 }
 await page.locator('.walk-card h3',{hasText:'End of the demo'}).waitFor();
}
// What the release is expected to show, where that differs: it has no walkthrough and no repair projects.
const noTour=async page=>{await settings(page);return await page.locator('#takeTour').count()===0;};
const noProjects=async page=>await page.locator('#projects').count()===0;
// Each check says on which copy it is walked: the ZIP with the walkthrough, or the default one.
const CHECKS=[
 {n:3,copy:'full',release:noTour,walk:async page=>{await openTour(page);return true;}},
 {n:4,copy:'full',release:noProjects,walk:async page=>{await projects(page);await page.click('#projectsDialog .tour-open');await page.locator('#tourDialog[open]').waitFor();return true;}},
 {n:5,copy:'full',release:noTour,walk:async page=>{await openTour(page);const names=await page.locator('#walkChapters li span').evaluateAll(all=>all.map(el=>el.firstChild.textContent));
  return names.join('|')===CHAPTERS&&await page.locator('#walkChapters button:enabled').count()===6;}},
 {n:6,copy:'full',release:noTour,walk:async page=>{await openTour(page);for(let n=0;n<6;n++)try{await play(page,n);}catch(error){throw new Error('chapter '+(n+1)+': '+(await page.locator('.walk-card').textContent()).slice(0,90)+' / '+error.message.split('\n')[0]);}return true;}},
 {n:7,copy:'plain',walk:async page=>!await offered(page)},
 {n:8,copy:'plain',release:noProjects,walk:async page=>{await projects(page);return await page.locator('#projectsDialog .tour-open').count()===0;}},
 {n:9,copy:'plain',release:noProjects,walk:async page=>{await projects(page);await page.getByRole('button',{name:'New project'}).click();await page.locator('#projectsDialog input').first().fill('Sheet check');
  await page.getByRole('button',{name:'Create and open'}).click();
  await page.waitForFunction(()=>!document.getElementById('projectsDialog').open&&document.body.textContent.includes('Sheet check'));return true;}},
 {n:10,copy:'full',context:PHONE,walk:async page=>!await offered(page)&&!await page.locator('#projects').isVisible()},
 // The address that used to start the live demo now opens the ordinary app: nothing of a demo is on the page.
 {n:11,copy:'full',query:'?board=a600-rev2a&tour=2',walk:async page=>{await page.waitForTimeout(2000);return await page.locator('.tour-card').count()===0;}},
 {n:12,copy:'full',release:async page=>{await settings(page);await page.click('#openReadme');const text=page.locator('dialog[open]');await text.getByText('How to run').first().waitFor();return await text.getByText('_with_walkthrough.zip').count()===0;},walk:async page=>{await settings(page);await page.click('#openReadme');const text=page.locator('dialog[open]');await text.waitFor();await text.getByText('_with_walkthrough.zip').first().waitFor();return true;}}
];
(async()=>{
 const browser=await chromium.launch();
 console.log('Chromium '+browser.version());
 const full=option('full'),plain=option('plain'),old=option('old');
 for(const [label,roots,isNew] of [['new',{full,plain},true],['release',{full:old,plain:old},false],['control: release in the new slot',{full:old,plain:old},true]]){
  if(!roots.full)continue;
  const results=[];for(const check of CHECKS)results.push(check.n+':'+(await run(browser,roots[check.copy],check,isNew)?'Pass':'Fail'));
  console.log(label+'  '+results.join(' '));
 }
 await browser.close();
})();
