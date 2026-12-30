'use strict';
// Walks the checks of the manual test sheet for issue #360 in headless Chromium, on the new website and on the release's.
//   node docs/testing/issue_360_manual_sheet_walk.js --new=<built site> --old=<built site of the release>
// Build each with scripts/build_online.js. Check 1 (the look of the tile) is the owner's: only its presence is walked.
const fs=require('node:fs');const path=require('node:path');
const {chromium}=require('playwright');
const option=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').slice(name.length+3);
const SITE='https://amigapcbworkbench.app/';
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.jpg':'image/jpeg','.png':'image/png','.svg':'image/svg+xml','.webp':'image/webp','.wav':'audio/wav'};
const PHONE={viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'};
const TABLET={viewport:{width:1180,height:820},hasTouch:true,userAgent:'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) Mobile/15E148'};

async function run(browser,root,check,isNew){
 const context=await browser.newContext({viewport:{width:1366,height:768},...check.context});
 await context.route(/^https?:\/\//,route=>{
  const url=new URL(route.request().url()),file=path.join(root,url.pathname.slice(1).replace(/(^|\/)$/,'$1index.html'));
  return url.href.startsWith(SITE)&&fs.existsSync(file)?route.fulfill({body:fs.readFileSync(file),contentType:TYPES[path.extname(file)]}):route.fulfill({status:404,body:''});
 });
 const page=await context.newPage();page.setDefaultTimeout(30000);
 try{await page.clock.setFixedTime(new Date(check.when||'2027-01-15T12:00:00'));await page.goto(SITE);await page.waitForLoadState('load');return await check.walk(page,isNew);}
 catch(error){console.error(error.message);return false;}finally{await context.close();}
}
const tile=page=>page.locator('#projectsTour');
const tourOpens=async(page,board)=>{await page.locator('#tourDialog[open] .walk-start').waitFor({timeout:90000});return new URL(page.url()).pathname===`/board/${board}/`&&!page.url().includes('?');};
const opens=async(page,isNew)=>{if(!isNew)return await tile(page).count()===0;await tile(page).click();return tourOpens(page,'a500-rev8a');};
const hidden=async page=>!(await tile(page).isVisible());
const CHECKS=[
 {n:1,walk:async(page,isNew)=>isNew?await tile(page).isVisible()&&(await page.locator('nav.boards a').first().getAttribute('id'))==='projectsTour'&&(await tile(page).innerText()).trim()==='Projects tour':await tile(page).count()===0},
 {n:2,context:TABLET,walk:opens},
 {n:3,walk:opens},
 {n:4,walk:async(page,isNew)=>{await page.click('.board[href="board/a600-rev2a/"]');await page.waitForFunction(()=>Boolean(window.PCB_BOARD?.manifest),null,{timeout:90000});await page.waitForLoadState('load');
  await page.evaluate(async()=>{await window.PCBStorage.init();await window.PCBStorage.setPreference('testBarrier',1);});await page.goto(SITE);await page.locator('#continueBoard').waitFor();
  if(!isNew)return await tile(page).count()===0;await tile(page).click();return tourOpens(page,'a600-rev2a');}},
 {n:5,context:PHONE,walk:hidden},
 {n:6,walk:async(page,isNew)=>{await page.click('.board[href="board/a600-rev2a/"]');await page.waitForFunction(()=>Boolean(window.PCB_BOARD?.manifest),null,{timeout:90000});await page.waitForLoadState('load');
  await page.click('#boardSelect');await page.locator('#boardMenu').waitFor();if(!isNew)return await page.locator('#boardMenuTour').count()===0;
  await page.click('#boardMenuTour');return tourOpens(page,'a600-rev2a');}},
 {n:7,when:'2027-04-01T12:00:00',walk:hidden},
];
(async()=>{
 const browser=await chromium.launch();
 for(const check of CHECKS)console.log(check.n,'new',await run(browser,option('new'),check,true)?'Pass':'Fail','| old',await run(browser,option('old'),check,false)?'Pass':'Fail');
 console.log('Chromium',browser.version());await browser.close();
})();
