'use strict';
// Issue #63 manual test sheet walk. It follows each check of the owner's sheet as worded, in a fresh
// page, on the v0.17.02 release and on the branch, both opened from disk, and prints one
// Pass / Fail / Not automatable result per check and version. A pass means that version did what the
// sheet's expected column for that version says. The sheet's Automated columns are filled from this
// output, never by judgement. Each check carries its own sheet wording (steps and expected results),
// so the sheet and the walk cannot drift apart: --json writes them out.
//
// "Drawn" below means the element's computed visibility is visible: the browser paints it. Whether
// it can be seen on screen (it may lie under other artwork) is a separate question, noted per check.
//
// Usage: node docs/testing/issue_63_manual_sheet_walk.js <v0.17.02-dir> [branch-dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// --control puts the release in the branch's slot, to show that the checks tell the versions apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
if(!args[0]){console.error('Usage: node docs/testing/issue_63_manual_sheet_walk.js <v0.17.02-dir> [branch-dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const control=process.argv.includes('--control');
const versions={release:path.resolve(args[0]),branch:path.resolve(control?args[0]:(args[1]||'.'))};
const browsers=(flag('browsers')||'chromium').split(',');

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// The release has separate Top and Bottom buttons; the branch has one side control that cycles.
async function chooseSide(page,key){
 if(await page.locator('#sideToggle').count()){
  for(let i=0;i<4&&await page.locator('#sideToggle').getAttribute('data-side')!==key;i++)await page.locator('#sideToggle').click();
 }else await page.locator(key==='TOP'?'#front':'#back').click();
 await sleep(150);
 if(await page.evaluate(()=>side)!==key)throw new Error('could not show side '+key);
}
async function openBoard(page,id){if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);await page.locator('#fit').click();}
// Counts of drawn elements, for the side in view.
const drawn=page=>page.evaluate(()=>{
 const vis=el=>getComputedStyle(el).visibility==='visible',count=(sel)=>Array.from(document.querySelectorAll(sel)).filter(vis).length;
 let hidden=0,ghosts=0;
 for(const g of document.querySelectorAll('#pcbSvg .pcb-side-layer[visibility="hidden"]'))for(const el of g.querySelectorAll('*'))if(vis(el)){if(el.classList.contains('opposite-side-ghost'))ghosts++;else hidden++;}
 return {hidden,ghosts,topSilk:count('#layer_top .silk'),top:count('#layer_top *'),bot:count('#layer_bot *'),cpt:count('#layer_CPT *'),cptFingers:count('#layer_CPT rect.pads')};
});
const OTHERS=[['a600-rev2a','Amiga 600 Rev 2A'],['a1200-rev1d1','Amiga 1200 Rev 1D.1'],['cd32-rev3','CD32 Rev 3'],['cd32-rev4-1','CD32 Rev 4.1']];
// Counts taken from the built packages (the branch's own regression reads the same numbers).
const A2000_TOP_SILK=6755,A2000_BOT_DRAWN=17135,A500_CPT=64;

const checks=[
 {id:1,name:'A2000 Remake Bottom view: no top silkscreen (reported case)',
  steps:'Choose Amiga 2000 Remake — Rev 1.7 in the board menu. Show the Bottom side (release: the Bottom button; new version: the side button until its tooltip says Bottom), then press Fit. Look at the left half of the board.',
  release:'White chip outlines and chip names are drawn over the bottom copper, reading backwards: for example PAULA and DENISE left of centre, and FATLADY above the large square socket in the middle. (The bug: this is the top silkscreen, mirrored.)',
  branch:'No white chip outlines or names anywhere: only the bottom copper (green traces), pads and holes. PAULA, DENISE and FATLADY are gone.',
  yourCheck:true,
  async run(page,v){await openBoard(page,'a2000-rev6a');await chooseSide(page,'BOT');const d=await drawn(page);
   return {pass:v==='release'?d.topSilk===A2000_TOP_SILK:d.topSilk===0&&d.hidden===0,detail:`top silk drawn ${d.topSilk}; other hidden-side elements drawn ${d.hidden-d.topSilk>0?d.hidden-d.topSilk:0}`};}},
 {id:2,name:'A2000 Remake Top view: silkscreen unchanged',
  steps:'Choose Amiga 2000 Remake — Rev 1.7. Show the Top side and press Fit.',
  release:'White chip outlines and names over the top copper, reading normally: for example PAULA, DENISE and FATLADY right of centre, and the "Amiga 2000 Remake Rev 1 7" credit at the bottom right.',
  branch:'The same as the release.',
  async run(page){await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');const d=await drawn(page);
   return {pass:d.topSilk===A2000_TOP_SILK&&d.hidden===0,detail:`top silk drawn ${d.topSilk}; hidden-side elements drawn ${d.hidden}`};}},
 {id:3,name:'A2000 Remake Bottom view: bottom copper and pads unchanged',
  steps:'Choose Amiga 2000 Remake — Rev 1.7. Show the Bottom side and press Fit. Hover over a few pads.',
  release:'Bottom copper traces, pads and holes are drawn, mirrored; hovering a pad shows its tooltip.',
  branch:'The same as the release.',
  async run(page){await openBoard(page,'a2000-rev6a');await chooseSide(page,'BOT');const d=await drawn(page);
   return {pass:d.bot===A2000_BOT_DRAWN,detail:`bottom-layer elements drawn ${d.bot} (expected ${A2000_BOT_DRAWN})`};}},
 {id:4,name:'A2000 Remake: Show opposite still shows the other side\'s geometry',
  steps:'Choose Amiga 2000 Remake — Rev 1.7 and show the Top side. Turn Show opposite on (release: the Show opposite checkbox; new version: the stacked-layers icon). Type IBM_EXPB_LA20 in the search box and click the result CN704 · TOP · pin C5. Then show the Bottom side. Afterwards turn Show opposite off again.',
  release:'On the Bottom side the selected net\'s top-side geometry is shown faded (ghosted) as well as its bottom copper. The top silkscreen is also drawn (the bug in check 1).',
  branch:'On the Bottom side the selected net\'s top-side geometry is shown faded (ghosted) as well as its bottom copper, as in the release. No top silkscreen.',
  async run(page,v){await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');
   await page.locator('label:has(#showOppositeSide)').click();if(!await page.locator('#showOppositeSide').isChecked())throw new Error('Show opposite did not turn on');
   await page.locator('#search').fill('IBM_EXPB_LA20');await page.locator('#searchResults button[data-dot="click_TOP_0000"]').click();await sleep(200);
   await chooseSide(page,'BOT');const d=await drawn(page);const total=await page.locator('#pcbSvg .opposite-side-ghost').count();
   await page.locator('label:has(#showOppositeSide)').click();
   return {pass:d.ghosts>0&&d.ghosts===total&&(v==='release'?d.topSilk===A2000_TOP_SILK:d.hidden===0),detail:`ghosts drawn ${d.ghosts} of ${total}; top silk drawn ${d.topSilk}; all hidden-side elements drawn (silk included) ${d.hidden}`};}},
 {id:5,name:'A2000 Remake: with Show opposite off, the top side stays hidden',
  steps:'Choose Amiga 2000 Remake — Rev 1.7, show the Top side and make sure Show opposite is off. Type IBM_EXPB_LA20 in the search box and click the result CN704 · TOP · pin C5. Then show the Bottom side.',
  release:'Only the selected net\'s bottom copper is highlighted; its top geometry is not shown. The top silkscreen is drawn (the bug in check 1).',
  branch:'Only the selected net\'s bottom copper is highlighted; its top geometry is not shown. No top silkscreen.',
  async run(page,v){await openBoard(page,'a2000-rev6a');await chooseSide(page,'TOP');if(await page.locator('#showOppositeSide').isChecked())throw new Error('Show opposite is on');
   await page.locator('#search').fill('IBM_EXPB_LA20');await page.locator('#searchResults button[data-dot="click_TOP_0000"]').click();await sleep(200);
   await chooseSide(page,'BOT');const d=await drawn(page),selTop=await page.evaluate(()=>Array.from(document.querySelectorAll('#layer_top .net-selected')).filter(el=>getComputedStyle(el).visibility==='visible').length);
   return {pass:d.ghosts===0&&selTop===0&&(v==='release'?d.topSilk===A2000_TOP_SILK:d.hidden===0),detail:`ghosts ${d.ghosts}; selected top elements drawn ${selTop}; top silk drawn ${d.topSilk}; all hidden-side elements drawn (silk included) ${d.hidden}`};}},
 {id:6,name:'A500 Rev 8A Bottom view: top edge-connector fingers no longer drawn',
  steps:'Choose Amiga 500 Rev 8A. Show the Bottom side, press Fit and look at the edge connector on the right-hand edge.',
  release:'The edge connector looks normal. Hidden underneath: the 32 top-side fingers (and their 32 invisible click targets) are also drawn, exactly over the bottom fingers, so they cannot be seen.',
  branch:'The edge connector looks exactly as in the release. The top-side fingers are no longer drawn.',
  async run(page,v){await openBoard(page,'a500-rev8a');await chooseSide(page,'BOT');const d=await drawn(page);
   return {pass:v==='release'?d.cpt===A500_CPT&&d.cptFingers===32:d.cpt===0&&d.hidden===0,detail:`top connector elements drawn ${d.cpt} (fingers ${d.cptFingers}); hidden-side elements drawn ${d.hidden}`};}},
 {id:7,name:'A500 Rev 8A Top view: edge-connector fingers unchanged',
  steps:'Choose Amiga 500 Rev 8A. Show the Top side, press Fit and look at the edge connector on the left-hand edge.',
  release:'The 32 top fingers are drawn.',
  branch:'The same as the release.',
  async run(page){await openBoard(page,'a500-rev8a');await chooseSide(page,'TOP');const d=await drawn(page);
   return {pass:d.cpt===A500_CPT&&d.hidden===0,detail:`top connector elements drawn ${d.cpt}; hidden-side elements drawn ${d.hidden}`};}},
 {id:8,name:'Other boards unchanged: A600, A1200, CD32 Rev 3, CD32 Rev 4.1',
  steps:'For each of Amiga 600 Rev 2A, Amiga 1200 Rev 1D.1, CD32 Rev 3 and CD32 Rev 4.1: show the Top side, then the Bottom side.',
  release:'Each side shows only its own artwork; nothing from the other side shows through.',
  branch:'The same as the release.',
  async run(page){const out=[];let ok=true;
   for(const [id] of OTHERS){await openBoard(page,id);for(const key of ['TOP','BOT']){await chooseSide(page,key);const d=await drawn(page);ok=ok&&d.hidden===0&&d.ghosts===0;out.push(`${id} ${key} ${d.hidden}`);}}
   return {pass:ok,detail:'hidden-side elements drawn: '+out.join(', ')};}},
 {id:9,name:'Tablet or touch screen',manual:true,yourCheck:true,
  steps:'On a tablet, if you can: choose Amiga 2000 Remake — Rev 1.7, tap the side button to show the Bottom side, then pinch-zoom into the left half of the board.',
  release:'White chip outlines and names reading backwards (PAULA, DENISE) are drawn.',
  branch:'No white chip outlines or names; only bottom copper, pads and holes.'},
];

async function walk(browserName,version,root){
 const browser=await playwright[browserName].launch({headless:true});const browserVersion=browser.version();const results=[];
 try{
  for(const check of checks){
   if(check.manual){results.push({id:check.id,version,browser:browserName,browserVersion,result:'Not automatable',detail:'Needs a touch screen'});continue;}
   const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let r;
   try{
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);
    r=await check.run(page,version);
    if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
   }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
   finally{await ctx.close();}
   results.push({id:check.id,version,browser:browserName,browserVersion,result:r.pass?'Pass':'Fail',detail:r.detail});
  }
 }finally{await browser.close();}
 return results;
}

(async()=>{
 const all=[];for(const b of browsers)for(const [version,root] of Object.entries(versions))all.push(...await walk(b,version,root));
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the branch slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck,manual})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck),manual:Boolean(manual)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,versions,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
