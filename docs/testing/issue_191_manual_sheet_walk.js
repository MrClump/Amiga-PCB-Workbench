'use strict';
// Issue #191 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// browser, on the latest release and on the new version, and prints one Pass / Fail result per check and
// version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. --json writes the wording and results.
//
// Usage: node docs/testing/issue_191_manual_sheet_walk.js <release online output> <new online output>
//          <extracted release ZIP> <extracted new ZIP> [--browsers=chromium] [--json=<file>] [--control]
// Both online outputs are served by Playwright at the development address, where the owner tests.
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(args.length!==4){console.error('Usage: node docs/testing/issue_191_manual_sheet_walk.js <release online output> <new online output> <extracted release ZIP> <extracted new ZIP> [--control] [--browsers=chromium] [--json=file]');process.exit(2);}
const [releaseSite,newSite,releaseZip,newZip]=args.map(folder=>path.resolve(folder));
const browsers=(flag('browsers')||'chromium').split(',');
const configured={window:{}};vm.runInNewContext(fs.readFileSync(path.join(newSite,'js/site-config.js'),'utf8'),configured);
const ORIGIN=configured.window.PCB_SITE_CONFIG.developmentOrigin;
const versions={release:{site:releaseSite,zip:releaseZip},branch:{site:control?releaseSite:newSite,zip:control?releaseZip:newZip}};
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.md':'text/plain'};
const LINE="PCBStorage.setPreference('lastUsedVersion', '0.18.00')";
const TEXT='Amiga PCB Workbench has been updated to v0.19.00.';
const NOTHING='No message.';
const SAME='The same as the latest release.';

const notice=page=>page.locator('#updateNotice');
const reload=async page=>{await page.reload();await waitForApp(page,60000);await page.waitForLoadState('load');await page.waitForTimeout(1500);};
const paste=(page,line)=>page.evaluate(line); // As typed into the browser console.
const openChangelogShown=page=>page.waitForFunction(()=>document.getElementById('changelogDocument').childElementCount>1);
const shown=async page=>(await notice(page).count())?(await notice(page).locator('[role=status]').innerText()):null;
const centred=page=>notice(page).evaluate(element=>{const r=element.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&Math.abs(r.left+r.right-innerWidth)<=2&&Math.abs(r.top+r.bottom-innerHeight)<=2;});
// Runs the console line and F5, and reports what the message then says.
const bringUp=async(page,line=LINE)=>{await paste(page,line);await reload(page);return shown(page);};
const nothing=text=>({pass:text===null,detail:text===null?'no message':'message: '+text});
// For the checks that need the message: the release passes if there is none.
const withMessage=(run)=>async(page,version)=>{const text=await bringUp(page);
 if(version==='release')return nothing(text);
 if(text!==TEXT)return {pass:false,detail:text===null?'no message':'message: '+text};
 return run(page);};

const checks=[
 {id:1,name:'The message appears, in the middle of the page',yourCheck:true,
  steps:`Open the development site in desktop Firefox and wait for the board. Press F12, choose Console, paste ${LINE} and press Enter. (If Firefox asks, type "allow pasting" first.) Close the console and press F5. Look at the middle of the page.`,
  release:NOTHING,branch:`A small box in the middle of the page says "${TEXT}" and has View changelog and Dismiss buttons. It looks right to you.`,
  run:withMessage(async page=>{const buttons=await notice(page).locator('button').allInnerTexts(),middle=await centred(page);
   return {pass:middle&&buttons.join()==='View changelog,Dismiss',detail:`message shown; buttons: ${buttons.join(', ')}; centred: ${middle}`};})},
 {id:2,name:'View changelog opens the changelog',yourCheck:true,
  steps:`Paste ${LINE} in the console again, close it and press F5. Click View changelog. Then close the changelog.`,
  release:NOTHING,branch:'The changelog opens in a window over the app, the same one as from Settings. After closing it the message is gone.',
  run:withMessage(async page=>{await page.locator('#updateNoticeChangelog').click();await openChangelogShown(page);await page.locator('#reportClose').click();
   const left=await notice(page).count();return {pass:!left,detail:`changelog opened; messages left after closing it: ${left}`};})},
 {id:3,name:'It appears once only',
  steps:`Paste ${LINE}, press F5, and when the message is there press F5 again without clicking it.`,
  release:NOTHING,branch:'The message is there after the first F5 and gone after the second.',
  run:withMessage(async page=>{await reload(page);return nothing(await shown(page));})},
 {id:4,name:'Dismiss closes it',
  steps:`Paste ${LINE}, press F5 and click Dismiss.`,
  release:NOTHING,branch:'The message closes and nothing else happens.',
  run:withMessage(async page=>{const before=await page.locator('#selectedInfo').innerText();await page.locator('#updateNoticeDismiss').click();
   const left=await notice(page).count(),same=before===await page.locator('#selectedInfo').innerText();
   return {pass:!left&&same,detail:`messages left: ${left}; connection panel unchanged: ${same}`};})},
 {id:5,name:'Changelog from Settings also closes it',
  steps:`Paste ${LINE} and press F5. Leave the message, click Settings (the gear), then Changelog, then close the changelog.`,
  release:NOTHING,branch:'The message is gone after closing the changelog.',
  run:withMessage(async page=>{await page.locator('#settingsToggle').click();await page.locator('#openChangelog').click();await openChangelogShown(page);await page.locator('#reportClose').click();
   const left=await notice(page).count();return {pass:!left,detail:'messages left: '+left};})},
 {id:6,name:'A first visit shows nothing',
  steps:'Open the development site in a new private window and wait for the board.',
  release:NOTHING,branch:NOTHING,
  async run(page){await page.waitForTimeout(1500);return nothing(await shown(page));}},
 {id:7,name:'No message after going back a version',
  steps:"Paste PCBStorage.setPreference('lastUsedVersion', '9.0.0') in the console, close it and press F5.",
  release:NOTHING,branch:NOTHING,
  async run(page){return nothing(await bringUp(page,"PCBStorage.setPreference('lastUsedVersion', '9.0.0')"));}},
 {id:8,name:'The message fits a tablet and a phone',yourCheck:true,
  steps:`In desktop Firefox press Ctrl+Shift+M (Responsive Design Mode) and choose 768 x 1024. Paste ${LINE}, press F5 and look. Repeat the paste and F5 at 360 x 640.`,
  release:NOTHING,branch:'At both sizes the whole message and both buttons are on screen, in the middle.',
  async run(page,version){const seen=[];
   for(const [width,height] of [[768,1024],[360,640]]){await page.setViewportSize({width,height});const text=await bringUp(page);
    if(version==='release'){if(text!==null)return nothing(text);continue;}
    if(text!==TEXT||!await centred(page))return {pass:false,detail:`${width} x ${height}: ${text===null?'no message':'not centred on screen'}`};
    seen.push(width+' x '+height);}
   return {pass:true,detail:version==='release'?'no message at either size':'on screen and centred at '+seen.join(' and ')};}},
 {id:9,name:'The offline app has no message',disk:true,
  steps:`Open index.html from the extracted ZIP, or from the branch's folder. Paste ${LINE} in the console, close it and press F5.`,
  release:NOTHING,branch:NOTHING,
  async run(page,version,{requests}){const text=await bringUp(page),outside=requests.filter(url=>!/^(file|data|blob):/.test(url)).length,code=fs.existsSync(path.join(versions[version].zip,'online-only'));
   return {pass:text===null&&!outside&&!code,detail:`${text===null?'no message':'message shown'}; network requests: ${outside}; website-only code in the ZIP: ${code?'yes':'no'}`};}},
 {id:10,name:'An ordinary signal still selects',
  steps:'On the development site, choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6.',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321, and the net is highlighted.',branch:SAME,
  async run(page){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!=='a500-rev8a')await switchBoard(page,'a500-rev8a');
   await showSide(page,'TOP');await page.locator('#fit').click();await page.locator('#search').fill('LINE321');
   const result=page.locator('#searchResults button[data-dot]').filter({hasText:/^\s*U6\b/}).first();await result.waitFor();await result.click();
   await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
   const text=await page.locator('#selectedInfo').innerText(),named=['U6 · pin 13','_ROMEN · LINE321'].filter(part=>text.includes(part));
   return {pass:named.length===2,detail:'panel shows '+(named.join(', ')||'none of the expected text')};}}
];

async function runCheck(browser,browserName,check,version){
 const row={id:check.id,version,browser:browserName,browserVersion:browser.version()},{site,zip}=versions[version];
 const context=await browser.newContext({viewport:{width:1440,height:900}}),requests=[],errors=[];
 await context.route(url=>url.origin===ORIGIN,route=>{const {pathname}=new URL(route.request().url()),file=path.join(site,pathname==='/'?'index.html':decodeURIComponent(pathname));
  return fs.existsSync(file)?route.fulfill({contentType:TYPES[path.extname(file)]||'application/octet-stream',body:fs.readFileSync(file)}):route.fulfill({status:404,body:'Not found'});});
 context.on('request',request=>requests.push(request.url()));
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 let r;
 try{await page.goto(check.disk?pathToFileURL(path.join(zip,'index.html')).href:ORIGIN+'/');await waitForApp(page,60000);await page.waitForLoadState('load');
  await page.waitForTimeout(1500);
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
  try{for(const check of checks)for(const version of ['release','branch'])all.push(await runCheck(browser,name,check,version));}finally{await browser.close();}
 }
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;
 console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
