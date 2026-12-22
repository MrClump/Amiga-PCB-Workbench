'use strict';
// Issue #149 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the v0.18.00 release and on the new version's extracted ZIP, both opened from disk with the
// network off, and prints one Pass / Fail / Not automatable result per check and version. A pass means
// that version did what the sheet's expected column for it says. The sheet's Automated columns are
// filled from this output, never by judgement. Each check carries its own sheet wording: --json writes
// it out with the results.
//
// Usage: node docs/testing/issue_149_manual_sheet_walk.js <v0.18.00 dir> <extracted new ZIP>
//          [--browsers=chromium] [--json=<file>] [--control]
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
if(args.length!==2){console.error('Usage: node docs/testing/issue_149_manual_sheet_walk.js <v0.18.00 dir> <extracted new ZIP> [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const control=process.argv.includes('--control');
const versions={release:path.resolve(args[0]),branch:path.resolve(control?args[0]:args[1])};
const browsers=(flag('browsers')||'chromium').split(',');
const SAME='The same as the release.';
const INJECT="document.body.append(Object.assign(document.createElement('script'),{textContent:\"document.title='INJECTED'\"}))";

const openBoard=async(page,id)=>{if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);};
const info=page=>page.locator('#selectedInfo').innerText();
// Search for the net, choose the named part's result, and read the panel and the highlighted pads.
async function selectPad(page,board,net,part,expected){
 await openBoard(page,board);await showSide(page,'TOP');await page.locator('#fit').click();
 await page.locator('#search').fill(net);
 const result=page.locator('#searchResults button[data-dot]').filter({hasText:new RegExp('^\\s*'+part+'\\b')}).first();
 await result.waitFor();await result.click();
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
 const text=await info(page),lit=()=>page.evaluate(()=>[...document.querySelectorAll('.net-selected')].filter(e=>e.getClientRects().length&&getComputedStyle(e).visibility==='visible').length);
 const top=await lit();await showSide(page,'BOT');await page.waitForTimeout(300);const bottom=await lit();
 return {pass:expected.every(part=>text.includes(part))&&top>0&&bottom>0,detail:`panel shows ${expected.filter(part=>text.includes(part)).join(', ')||'none of the expected text'}; highlighted items on screen: ${top} on Top, ${bottom} on Bottom`};
}

const checks=[
 {id:1,name:'Every board opens with the network off',yourCheck:true,
  steps:'Turn off Wi-Fi or unplug the network. Double-click index.html. Choose each of the six boards in turn in the board menu.',
  release:'Each board is drawn, and its name is in the browser tab.',branch:SAME+' Nothing should look different.',
  async run(page){const seen=[];
   for(const id of await page.evaluate(()=>window.PCB_BOARD_REGISTRY.map(board=>board.id))){await openBoard(page,id);
    const drawn=await page.evaluate(()=>{const box=document.getElementById('pcb_board')||document.getElementById('pcbSvg');return box.getBoundingClientRect().width>100&&document.title.includes(window.PCB_BOARD.manifest.revision);});seen.push(id+(drawn?'':' NOT DRAWN'));}
   return {pass:seen.length===6&&!seen.some(text=>text.includes('NOT')),detail:seen.join(', ')};}},
 {id:2,name:'Amiga 500: select a pad and see its net',yourCheck:true,
  steps:'Choose Amiga 500 — Rev 8A, show the Top side and press Fit. Type LINE321 in the search box and click the result that starts with U6. Then switch to the Bottom side (it is mirrored).',
  release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321. The net is highlighted on both sides.',branch:SAME,
  run:page=>selectPad(page,'a500-rev8a','LINE321','U6',['U6 · pin 13','_ROMEN · LINE321'])},
 {id:3,name:'Amiga 1200: select a pad and see its net',yourCheck:true,
  steps:'Choose Amiga 1200 — Rev 1D.1, show the Top side and press Fit. Type LINE1218 in the search box and click the result that starts with U30. Then switch to the Bottom side (it is mirrored).',
  release:'The panel shows U30 · pin 18 and PCB net: N$25046 · LINE1218. The net is highlighted on both sides.',branch:SAME,
  run:page=>selectPad(page,'a1200-rev1d1','LINE1218','U30',['U30 · pin 18','N$25046 · LINE1218'])},
 {id:4,name:'The new protection: a script slipped into the page does not run',yourCheck:true,
  steps:`Open index.html and wait for the board. Press F12 and choose Console. Paste this line and press Enter: ${INJECT} — then look at the page's name in the browser tab. (Firefox may ask you to type "allow pasting" first.) Press F5 when finished.`,
  release:'The name in the tab changes to INJECTED: the script ran.',
  branch:'The name in the tab does not change: the browser refused to run the script. The console also shows a message about the Content Security Policy; its wording differs between browsers.',
  async run(page,version){const before=await page.title();await page.evaluate(INJECT+';0');await page.waitForTimeout(200);const after=await page.title();
   return {pass:version==='release'?after==='INJECTED':after===before&&after!=='INJECTED',detail:`tab name before "${before}", after "${after}"`};}},
 {id:5,name:'The five data-quality reports open',
  steps:'For each of Amiga 600, Amiga 1200, CD32 Rev 3, CD32 Rev 4.1 and Amiga 2000 Remake: choose the board, then open Settings and click Data quality report.',
  release:'Each report opens with its tables filled in and a dark or coloured page heading.',branch:SAME,
  async run(page,version,root){const files=fs.readdirSync(root).filter(name=>/^data-quality.*\.html$/.test(name)),seen=[];
   for(const id of ['a600-rev2a','a1200-rev1d1','cd32-rev3','cd32-rev4-1','a2000-rev6a']){await openBoard(page,id);await page.locator('#settingsToggle').click();
    const link=page.locator('#settingsMenu a').filter({hasText:'Data quality report'}),[report]=await Promise.all([page.context().waitForEvent('page'),link.click()]);
    await report.waitForFunction(()=>document.getElementById('report')?.childElementCount>1);
    const styled=await report.evaluate(()=>getComputedStyle(document.querySelector('header')).backgroundColor!=='rgba(0, 0, 0, 0)');
    seen.push(path.posix.basename(new URL(report.url()).pathname)+(styled?'':' NOT STYLED'));await report.close();await page.keyboard.press('Escape');}
   return {pass:files.length===5&&new Set(seen).size===5&&!seen.some(text=>text.includes('NOT')),detail:seen.join(', ')};}},
 {id:6,name:'Your settings are remembered',
  steps:'Choose CD32 — Rev 3, change the PCB colour to Black and switch to the Bottom side. Wait two seconds, then press F5.',
  release:'After the reload the CD32 — Rev 3 is still shown, in Black, from the Bottom side.',branch:SAME,
  async run(page){await openBoard(page,'cd32-rev3');await page.locator('#pcbColour').selectOption('black');await showSide(page,'BOT');await page.waitForTimeout(2000);
   await page.reload();await waitForApp(page,60000);
   const state=await page.evaluate(()=>[window.PCB_BOARD.manifest.id,document.getElementById('pcbColour').value,document.getElementById('sideToggle').dataset.side].join(' / '));
   return {pass:state==='cd32-rev3 / black / BOT',detail:'after reload: '+state};}},
 {id:7,name:'The GitHub link still works',
  steps:'Turn the network back on. Open Settings and click GitHub project.',
  release:'The project page on GitHub opens in a new tab.',branch:SAME,
  async run(page){await page.locator('#settingsToggle').click();
   const [opened]=await Promise.all([page.context().waitForEvent('request',request=>request.isNavigationRequest()&&/^https:/.test(request.url())),page.locator('#settingsMenu a').filter({hasText:'GitHub project'}).click()]);
   return {pass:opened.url().startsWith('https://github.com/MrClump/Amiga-PCB-Workbench'),detail:'the browser asked for '+opened.url()+' (network off in this run, so the page itself was not fetched)'};}},
 {id:8,name:'Tablet, or Safari on any device',manual:true,yourCheck:true,
  steps:'On a tablet or in Safari, if you can: open index.html, choose Amiga 500 — Rev 8A and tap a pad on a chip, then do the same on Amiga 1200 — Rev 1D.1. Write the device and browser version in Notes.',
  release:'The board is drawn normally, and tapping a pad shows its details and highlights its net.',
  branch:SAME+' If the artwork looks different or a tap picks the wrong thing, mark Fail: an older Safari may not understand one part of the new protection.'},
];

async function walk(browserName,version,root){
 const browser=await playwright[browserName].launch({headless:true}),browserVersion=browser.version(),results=[];
 try{
  for(const check of checks){
   if(check.manual){results.push({id:check.id,version,browser:browserName,browserVersion,result:'Not automatable',detail:'Needs a tablet or Safari'});continue;}
   const context=await browser.newContext({viewport:{width:1440,height:900}}),page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await context.setOffline(true);
   let r;
   try{
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);
    r=await check.run(page,version,root);
    if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
   }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
   finally{await context.close();}
   results.push({id:check.id,version,browser:browserName,browserVersion,result:r.pass?'Pass':'Fail',detail:r.detail});
  }
 }finally{await browser.close();}
 return results;
}

(async()=>{
 const all=(await Promise.all(browsers.flatMap(name=>Object.entries(versions).map(([version,root])=>walk(name,version,root))))).flat();
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck,manual})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck),manual:Boolean(manual)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,versions,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
