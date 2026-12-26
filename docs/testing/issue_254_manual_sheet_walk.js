'use strict';
// Issue #254 manual test sheet walk: each board keeps its own selected traces. It follows each check of the owner's
// sheet, on the latest release and on the new version, each in a fresh browser profile opened from disk, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_254_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.20.00 | tar -x -C <v0.20.00 dir>
// --control puts the first folder in the new version's slot. Give it a copy of main before #254 (01592bf), which has
// Select several traces, to show that the checks find the fault. Chromium only; it emulates the tablet.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_254_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const A500='a500-rev8a',A600='a600-rev2a',TRACK='LINE190';
const NONE='There is no Select several traces icon in this version, so this cannot be done.';
const THREE='Choose Amiga 500 Rev 8A in the board menu. Click the Select several traces icon in the top bar. In the search box, type _AS and choose the first result, then do the same with TICK and with _INT2. There are now three cards. Click the first card.';
const BACK='The same three cards are there, in the same colours, with the first one active and its trace in Connection details. Select several traces is still on.';

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
async function pick(page,text){await page.locator('#search').fill(text);await page.locator('#searchResults [role=option]').first().click();await frames(page);}
const look=async page=>{await frames(page);return page.evaluate(()=>({
 cards:[...document.querySelectorAll('.trace-card-open')].map(c=>c.innerText.replace(/\s+/g,' ').trim()+' '+c.parentElement.className.match(/trace-colour-\d+/)[0]+(c.parentElement.classList.contains('is-active')?' active':'')),
 several:document.getElementById('multiSelect')?.getAttribute('aria-pressed')==='true',line:selectedLine,lit:testArt.all('.net-selected').length,
 title:document.querySelector('#selectedInfo .signal-name')?.innerText||'nothing',side:document.getElementById('sideToggle').dataset.side}));};
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const say=s=>`${s.cards.length} cards [${s.cards.join('; ')}], several ${s.several?'on':'off'}, panel ${s.title}, ${s.lit} shapes lit`;
async function three(page){await page.locator('#multiSelect').click();for(const text of ['_AS','TICK','_INT2'])await pick(page,text);await page.locator('.trace-card-open').first().click();return look(page);}
const isThree=s=>s.cards.length===3&&/active/.test(s.cards[0])&&s.several;
const kept=(before,after)=>({pass:isThree(before)&&same(before,after),detail:`before: ${say(before)}; after: ${say(after)}`});
const absent=async page=>{const there=await page.locator('#multiSelect').count();return {pass:!there,detail:`Select several traces icons: ${there}`};};
const settle=page=>page.waitForTimeout(1000);
const check=(id,name,yourCheck,steps,expected,run,more={})=>({id,name,yourCheck,steps,release:NONE,branch:expected,run:(app,version)=>version==='release'?absent(app.page):run(app),...more});
const away=async app=>{const before=await three(app.page);await switchBoard(app.page,A600);const other=await look(app.page);await switchBoard(app.page,A500);const result=kept(before,await look(app.page));return {pass:result.pass&&!other.cards.length&&!other.lit,detail:result.detail+`; Amiga 600: ${say(other)}`};};

const checks=[
 check(1,'Change board and come back',true,`${THREE} Choose Amiga 600 Rev 2A, then Amiga 500 Rev 8A again.`,`The Amiga 600 has no cards. Back on the Amiga 500: ${BACK}`,away),
 check(2,'Reload the page',false,`${THREE} Wait a second, then press F5.`,BACK,async({page})=>{const before=await three(page);await settle(page);await page.reload();await waitForApp(page,90000);return kept(before,await look(page));}),
 check(3,'Close the browser and open the app again',true,`${THREE} Wait a second, then close the whole browser. Open it and the app again.`,BACK,async app=>{const before=await three(app.page);await settle(app.page);await app.reopen();return kept(before,await look(app.page));}),
 {id:4,name:'One trace picked by its track',yourCheck:false,
  steps:`Choose Amiga 500 Rev 8A. Click a bare stretch of track, away from any pad (the script uses ${TRACK}, net A_1). Choose Amiga 600 Rev 2A, then Amiga 500 Rev 8A again.`,
  release:'Nothing is selected on the Amiga 500.',branch:'The same trace is selected again, and Connection details shows it.',
  async run({page},version){
   const at=await page.evaluate(line=>{for(const [id,own] of ELEMENT_TO_LINE){const el=testArt.el(id);if(own===line&&el?.localName==='path'){const at=testArt.reach(id);if(at)return at;}}return null;},TRACK);
   await page.mouse.click(at.x,at.y);const before=await look(page);await switchBoard(page,A600);await switchBoard(page,A500);const after=await look(page);
   return {pass:before.line===TRACK&&before.lit>0&&(version==='release'?!after.lit&&after.line===null:same(before,after)),detail:`before: ${say(before)}; after: ${say(after)}`};}},
 check(5,'Two boards, each with its own traces',false,`${THREE} Choose Amiga 600 Rev 2A, click the Select several traces icon, type _AS in the search box and choose the first result, then the same with _INT2. Choose Amiga 500 Rev 8A, then Amiga 600 Rev 2A.`,'The Amiga 500 has its own three cards, and the Amiga 600 its own two.',
  async({page})=>{const a=await three(page);await switchBoard(page,A600);await page.locator('#multiSelect').click();await pick(page,'_AS');await pick(page,'_INT2');const b=await look(page);await switchBoard(page,A500);const c=await look(page);await switchBoard(page,A600);const d=await look(page);
   return {pass:isThree(a)&&b.cards.length===2&&same(a,c)&&same(b,d),detail:`Amiga 500: ${say(c)}; Amiga 600: ${say(d)}`};}),
 check(6,'Cleared traces stay cleared',false,`${THREE} Click the eraser after the cards. Choose Amiga 600 Rev 2A, then Amiga 500 Rev 8A again.`,'No cards and nothing selected on the Amiga 500.',
  async({page})=>{const a=await three(page);await page.locator('#clearAllTraces').click();await switchBoard(page,A600);await switchBoard(page,A500);const b=await look(page);return {pass:isThree(a)&&!b.cards.length&&!b.lit&&b.line===null,detail:`after: ${say(b)}`};}),
 check(7,'Change Accelerated rendering',false,`${THREE} Open Settings and untick Accelerated rendering. Tick it again afterwards.`,BACK,
  async({page})=>{const before=await three(page);await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);
   await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…');const drawn=await page.evaluate(()=>testArt.drawnAs()),result=kept(before,await look(page));return {pass:result.pass&&drawn==='svg',detail:`drawn as ${drawn}; ${result.detail}`};}),
 check(8,'Reset view settings',false,`${THREE} Open Settings, choose Reset view settings and confirm. Wait a second, then press F5.`,'After the reset, and again after F5, there are no cards, nothing is selected and Select several traces is off.',
  async({page})=>{const a=await three(page);await page.locator('#settingsToggle').click();page.once('dialog',d=>d.accept());await page.locator('#resetViewSettings').click();await settle(page);const b=await look(page);await page.reload();await waitForApp(page,90000);const c=await look(page);
   const clear=s=>!s.cards.length&&!s.lit&&!s.several;return {pass:isThree(a)&&clear(b)&&clear(c),detail:`after the reset: ${say(b)}; after F5: ${say(c)}`};}),
 {id:9,name:'One pad, picked by an ordinary click (control)',yourCheck:false,steps:'Choose Amiga 500 Rev 8A. Type _AS in the search box and choose the first result. Choose Amiga 600 Rev 2A, then Amiga 500 Rev 8A again.',
  release:'The same trace is selected again.',branch:'The same as v0.20.00, with no card.',
  async run({page}){await pick(page,'_AS');const a=await look(page);await switchBoard(page,A600);await switchBoard(page,A500);const b=await look(page);return {pass:a.lit>0&&!a.cards.length&&same(a,b),detail:`before: ${say(a)}; after: ${say(b)}`};}},
 check(10,'Tablet',true,`On your tablet: ${THREE} Choose Amiga 600 Rev 2A, then Amiga 500 Rev 8A again.`,BACK,away,{options:{viewport:{width:1180,height:820},hasTouch:true,isMobile:true}})
];

(async()=>{
 const results=[];let browserVersion='';
 for(const one of checks){
  const row={id:one.id,name:one.name,yourCheck:one.yourCheck,steps:one.steps,expected:{release:one.release,branch:one.branch},automated:{}};
  for(const version of ['release','branch']){
   // A profile on disk, so that closing the browser is a real close.
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'walk-254-')),errors=[],app={};let context,outcome;
   const start=async()=>{
    context=await playwright.chromium.launchPersistentContext(profile,{viewport:{width:1440,height:900},...one.options});browserVersion=context.browser()?.version()||browserVersion;
    await context.addInitScript(pageTools,'canvas');app.page=context.pages()[0]||await context.newPage();app.page.setDefaultTimeout(90000);app.page.on('pageerror',e=>errors.push(e.message));
    await app.page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+A500);await waitForApp(app.page,90000);
   };
   app.reopen=async()=>{await context.close();await start();};
   try{await start();outcome=await one.run(app,version);}catch(error){outcome={pass:false,detail:error.message.split('\n')[0]};}
   if(errors.length)outcome={pass:false,detail:'page errors: '+errors.join('; ')};
   row.automated[version]={result:outcome.pass?'Pass':'Fail',detail:outcome.detail};await context?.close();fs.rmSync(profile,{recursive:true,force:true});
  }
  results.push(row);
  console.log(`${String(one.id).padStart(2)} ${one.name}\n   release: ${row.automated.release.result} — ${row.automated.release.detail}\n   new:     ${row.automated.branch.result} — ${row.automated.branch.detail}`);
 }
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({browser:browserVersion,control,checks:results},null,1));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
