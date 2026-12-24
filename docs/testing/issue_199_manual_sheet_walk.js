'use strict';
// Issue #199 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// browser profile, on the latest release and on the new version, and prints one Pass / Fail result per
// check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. Each check carries its own
// sheet wording: --json writes it out with the results.
//
// Usage: node docs/testing/issue_199_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// Both versions are opened from disk with no network. The address options work the same on the websites.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_199_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const SAME='The same as v0.19.00.';
const NAMES={'a1200-rev1d1':'Amiga 1200 — Rev 1D.1','a500-rev8a':'Amiga 500 — Rev 8A','cd32-rev3':'CD32 — Rev 3'};

const look=page=>page.evaluate(()=>{const s=document.getElementById('boardSelect');return {board:window.PCB_BOARD.manifest.id,selector:s.value,name:s.selectedOptions[0].textContent.trim(),search:location.search};});
// Loads the app with this after its address, as typing it in the address bar and pressing Enter does.
async function open(page,version,rest){await page.goto('about:blank');await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+rest);await waitForApp(page,60000);return look(page);}
async function choose(page,id){await Promise.all([page.waitForEvent('load',{timeout:60000}),page.locator('#boardSelect').selectOption(id)]);await waitForApp(page,60000);return look(page);}
async function reload(page){await page.reload();await waitForApp(page,60000);return look(page);}
const is=(v,board,search)=>v.board===board&&v.selector===board&&v.name===NAMES[board]&&v.search===search;
const say=v=>`${v.name}, address ends ${v.search||'without options'}`;
const A1200='?board=a1200-rev1d1',A500='?board=a500-rev8a';

const checks=[
 {id:1,name:'Choosing another board when the address names one (the reported case)',yourCheck:true,
  steps:'Add ?board=a1200-rev1d1 to the end of the address and press Enter. When the Amiga 1200 has loaded, choose Amiga 500 — Rev 8A in the board selector.',
  release:'The page reloads and still shows the Amiga 1200. The address still ends ?board=a1200-rev1d1.',branch:'The Amiga 500 opens. The address now ends ?board=a500-rev8a.',
  async run(page,version){const a=await open(page,version,A1200),b=await choose(page,'a500-rev8a');
   return {pass:is(a,'a1200-rev1d1',A1200)&&(version==='release'?is(b,'a1200-rev1d1',A1200):is(b,'a500-rev8a',A500)),detail:say(b)};}},
 {id:2,name:'Reloading keeps the new board',
  steps:'Add ?board=a1200-rev1d1 to the end of the address and press Enter. When the Amiga 1200 has loaded, choose Amiga 500 — Rev 8A in the board selector. Press F5.',
  release:'The Amiga 1200 is shown.',branch:'The Amiga 500 is shown, and the address still ends ?board=a500-rev8a.',
  async run(page,version){await open(page,version,A1200);await choose(page,'a500-rev8a');const b=await reload(page);
   return {pass:version==='release'?is(b,'a1200-rev1d1',A1200):is(b,'a500-rev8a',A500),detail:say(b)};}},
 {id:3,name:'Choosing a board with an ordinary address',
  steps:'Open the app with nothing added to its address. Choose Amiga 500 — Rev 8A in the board selector, then CD32 — Rev 3.',
  release:'Each board opens when it is chosen, and nothing is added to the address.',branch:SAME,
  async run(page,version){await open(page,version,'');const a=await choose(page,'a500-rev8a'),b=await choose(page,'cd32-rev3');
   return {pass:is(a,'a500-rev8a','')&&is(b,'cd32-rev3',''),detail:say(a)+'; then '+say(b)};}},
 {id:4,name:'A link still opens the board it names',
  steps:'Open the app with nothing added to its address and choose CD32 — Rev 3. Then add ?board=a1200-rev1d1 to the end of the address and press Enter.',
  release:'The Amiga 1200 opens, although the CD32 was used last.',branch:SAME,
  async run(page,version){await open(page,version,'');const a=await choose(page,'cd32-rev3'),b=await open(page,version,A1200);
   return {pass:is(a,'cd32-rev3','')&&is(b,'a1200-rev1d1',A1200),detail:say(b)};}},
 {id:5,name:'Other options in the address are kept',
  steps:'Add ?board=a1200-rev1d1&benchmark=svg to the end of the address and press Enter. When the Amiga 1200 has loaded, choose Amiga 500 — Rev 8A in the board selector.',
  release:'The Amiga 1200 is still shown, and the address is unchanged. This version has no benchmark panel.',branch:'The Amiga 500 opens with the benchmark panel still there. The address ends ?board=a500-rev8a&benchmark=svg.',
  async run(page,version){await open(page,version,A1200+'&benchmark=svg');const b=await choose(page,'a500-rev8a');
   if(version==='branch')await page.locator('#benchmark').waitFor({timeout:10000});const panel=await page.locator('#benchmark').count();
   return {pass:version==='release'?is(b,'a1200-rev1d1',A1200+'&benchmark=svg')&&!panel:is(b,'a500-rev8a',A500+'&benchmark=svg')&&panel===1,detail:say(b)+`; benchmark panel: ${panel?'yes':'no'}`};}}
];

async function runCheck(browser,browserName,check,version){
 const about={id:check.id,version,browser:browserName,browserVersion:browser.version()};
 const context=await browser.newContext({viewport:{width:1400,height:900}}),errors=[];let r;await context.setOffline(true);
 try{const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
  r=await check.run(page,version);
  if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {...about,result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const all=[];
 for(const name of (flag('browsers')||'chromium').split(',')){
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
