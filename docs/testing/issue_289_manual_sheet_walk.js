'use strict';
// Issue #289 manual test sheet walk: the order of the boards. It follows each check of the owner's sheet, on the latest
// release and on the new version, each in a fresh browser profile, and prints one result per check and version. A pass
// means that version did what the sheet's expected column for it says. The sheet's Automated columns are filled from
// this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_289_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// The app is opened from disk with the network off. The website is built from this repository, at the tag for the release
// and at HEAD for the new version, so run it in a clean checkout of the branch. Nothing is fetched from the real website.
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {buildOnline}=require('../../scripts/build_online.js');
const {boardContext,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_289_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const root=path.resolve(__dirname,'..','..'),release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const commits={release:'v0.30.00',branch:control?'v0.30.00':'HEAD'};
const SITE='https://dev.amigapcbworkbench.app',TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const NEW=['Amiga 500 — Rev 8A','Amiga 600 — Rev 2A','Amiga 1200 — Rev 1D.1','Amiga 1200 — Rev 2B','Amiga 2000 EATX — Rev 3.1','Amiga 2000 Remake — Rev 1.7','Amiga 4000D — Rev 2','Amiga 4000T — Rev 4','Amiga CD32 — Rev 3','Amiga CD32 — Rev 4.1','ReAmiga 4000CR'];
const OLD=['Amiga 600 — Rev 2A','Amiga 1200 — Rev 1D.1','Amiga 1200 — Rev 2B','CD32 — Rev 3','CD32 — Rev 4.1','Amiga 500 — Rev 8A','Amiga 2000 Remake — Rev 1.7','Amiga 2000 EATX — Rev 3.1','Amiga 4000D — Rev 2','Amiga 4000T — Rev 4'];
const home=version=>pathToFileURL(path.join(versions[version],'index.html')).href;
const menu=page=>page.locator('#boardSelect option').allTextContents();
const chosen=page=>page.locator('#boardSelect').evaluate(s=>s.options[s.selectedIndex].text);
const boardId=page=>page.evaluate(()=>window.PCB_BOARD.manifest.id);
const same=(got,wanted)=>({pass:got.join('|')===wanted.join('|'),detail:got.join(', ')});

// The website built from a commit, served to a browser of its own.
async function website(browser,version,run){
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'pcb-289-walk-')),context=await boardContext(browser,{viewport:{width:1440,height:900}});
 try{buildOnline({root,out:path.join(work,'site'),commit:commits[version],noIndex:true});
  await context.route(/^https?:/,route=>{const url=new URL(route.request().url());if(url.origin!==SITE)return route.abort();let file=decodeURIComponent(url.pathname).slice(1);if(!file||file.endsWith('/'))file+='index.html';const full=path.join(work,'site',file);return fs.existsSync(full)?route.fulfill({body:fs.readFileSync(full),contentType:TYPES[path.extname(full)]||'application/octet-stream'}):route.fulfill({status:404,body:''});});
  return await run(await context.newPage());
 }finally{await context.close();fs.rmSync(work,{recursive:true,force:true});}
}

const checks=[
 {id:1,name:'The order of the board menu',yourCheck:true,steps:'Open the version\'s index.html. Click the board menu at the top left and read the list from top to bottom.',
  release:'Ten boards: Amiga 600, Amiga 1200 Rev 1D.1, Amiga 1200 Rev 2B, CD32 Rev 3, CD32 Rev 4.1, Amiga 500, Amiga 2000 Remake, Amiga 2000 EATX, Amiga 4000D, Amiga 4000T.',
  branch:'Eleven boards: Amiga 500, Amiga 600, Amiga 1200 Rev 1D.1, Amiga 1200 Rev 2B, Amiga 2000 EATX, Amiga 2000 Remake, Amiga 4000D, Amiga 4000T, Amiga CD32 Rev 3, Amiga CD32 Rev 4.1, ReAmiga 4000CR.',
  async run(page,version){return same(await menu(page),version==='release'?OLD:NEW);}},
 {id:2,name:'The first board opened',yourCheck:true,steps:'Open the version in a private window, with nothing remembered.',release:'The Amiga 600 Rev 2A opens.',branch:'The Amiga 500 Rev 8A opens.',
  async run(page,version){const got=await chosen(page),[label,id]=version==='release'?[OLD[0],'a600-rev2a']:[NEW[0],'a500-rev8a'];return {pass:got===label&&await boardId(page)===id,detail:got};}},
 {id:3,name:'Every board in the menu opens itself',yourCheck:false,steps:'Choose each board in the menu in turn, from top to bottom.',release:'Each opens the board named.',branch:'The same as v0.30.00.',
  async run(page){const wrong=[];const options=await page.locator('#boardSelect option').evaluateAll(all=>all.map(o=>({id:o.value,label:o.text})));
   for(const o of options){if(await boardId(page)!==o.id)await switchBoard(page,o.id);if(await boardId(page)!==o.id||await chosen(page)!==o.label)wrong.push(o.label);}
   return {pass:!wrong.length,detail:wrong.length?'wrong: '+wrong.join(', '):options.length+' boards, each opened the one named'};}},
 {id:4,name:'The last board used is remembered',yourCheck:false,steps:'Choose Amiga 4000D. Press F5.',release:'The Amiga 4000D is still open.',branch:'The same as v0.30.00.',
  async run(page){await switchBoard(page,'a4000d-rev2');await page.reload();await waitForApp(page);const got=await chosen(page);return {pass:got==='Amiga 4000D — Rev 2',detail:got};}},
 {id:5,name:'A saved view comes back',yourCheck:false,steps:'Choose Amiga 600, press Space for the Bottom view. Choose Amiga 500, then Amiga 600 again.',release:'The Amiga 600 is still on its Bottom view.',branch:'The same as v0.30.00.',
  async run(page){if(await boardId(page)!=='a600-rev2a')await switchBoard(page,'a600-rev2a');await showSide(page,'BOT');await switchBoard(page,'a500-rev8a');await switchBoard(page,'a600-rev2a');const side=await page.locator('#sideToggle').getAttribute('data-side');return {pass:side==='BOT',detail:'side: '+side};}},
 {id:6,name:'The order of the front page',yourCheck:true,steps:'Open the website (the development site for the new version). Read the board pictures left to right, row by row.',
  release:'In the same order as the v0.30.00 menu.',branch:'In the same order as the new menu in check 1: Amiga 500 first, ReAmiga 4000CR last. Each picture matches its name.',
  async run(page,version,browser){return website(browser,version,async tab=>{await tab.goto(SITE+'/');
   const cards=await tab.locator('.board').evaluateAll(all=>all.map(c=>({name:c.querySelector('.name').innerText.replace(/\s+/g,' ').trim(),id:c.getAttribute('href').split('/')[1],picture:c.querySelector('img').getAttribute('src')})));
   const wanted=version==='release'?OLD:NEW,plain=s=>s.replace(/[^A-Za-z0-9.]/g,'');
   const matched=cards.every(c=>c.picture.endsWith('/'+c.id+'.jpg'));
   return {pass:matched&&cards.map(c=>plain(c.name)).join('|')===wanted.map(plain).join('|'),detail:cards.map(c=>c.name).join(', ')+'; pictures match their links: '+matched};});}},
 {id:7,name:'A board\'s own address is unchanged',yourCheck:false,steps:'Open the website\'s address ending board/a600-rev2a/.',release:'The Amiga 600 opens.',branch:'The same as v0.30.00.',
  async run(page,version,browser){return website(browser,version,async tab=>{await tab.goto(SITE+'/board/a600-rev2a/');await waitForApp(tab,60000);const got=await chosen(tab);return {pass:got===OLD[0],detail:got};});}},
 {id:8,name:'The CD32 addresses are unchanged',yourCheck:false,steps:'Open the website\'s addresses ending board/cd32-rev3/ and board/cd32-rev4-1/.',release:'CD32 Rev 3 and CD32 Rev 4.1 open.',branch:'The same boards open, named Amiga CD32.',
  async run(page,version,browser){return website(browser,version,async tab=>{const got=[];for(const id of ['cd32-rev3','cd32-rev4-1']){await tab.goto(SITE+'/board/'+id+'/');await waitForApp(tab,60000);got.push(await chosen(tab));}
   return {pass:got.join('|')===(version==='release'?[OLD[3],OLD[4]]:[NEW[8],NEW[9]]).join('|'),detail:got.join(', ')};});}},
 {id:9,name:'The CD32 name on the page and in the report',yourCheck:false,steps:'Choose CD32 Rev 3 and look at the browser tab\'s title. Click Settings, then Data quality report, and read its heading.',release:'Both say CD32 Rev 3.',branch:'Both say Amiga CD32 Rev 3.',
  async run(page,version){await switchBoard(page,'cd32-rev3');const title=await page.title();await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').getByText('Data quality report').click();
   await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length>0);const text=(await page.locator('#reportDialog').innerText()).replace(/\s+/g,' ');
   const name=(version==='release'?'':'Amiga ')+'CD32 Rev 3';return {pass:title==='Amiga PCB Workbench — '+name&&text.includes(name+' — Data Quality Report'),detail:title+'; report: '+text.slice(0,60)};}}
];

async function runCheck(browser,item,version){
 const row={id:item.id,version,browser:'chromium',browserVersion:browser.version()},context=await boardContext(browser,{viewport:{width:1440,height:900},offline:true}),errors=[],outside=[];
 context.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))outside.push(r.url());});
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));let r;
 try{await page.goto(home(version));await waitForApp(page);r=await item.run(page,version,browser);
  if(errors.length||outside.length)r={pass:false,detail:`${r.detail}; page errors: ${errors.join(' | ')||'none'}; network requests: ${outside.length}`};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...row,result:r.pass?'Pass':'Fail',detail:r.detail};
}
(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),results=[];
 try{for(const item of checks)for(const version of ['release','branch'])results.push(await runCheck(browser,item,version));}finally{await browser.close();}
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),control,checks:checks.map(({id,name,yourCheck,steps,release,branch})=>({id,name,yourCheck,steps,release,branch})),results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
