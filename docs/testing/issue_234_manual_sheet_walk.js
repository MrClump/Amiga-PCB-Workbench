'use strict';
// Issue #234 manual test sheet walk: the Clear selection icon beside the selected net's name, and the pad list that
// scrolls inside the panel. It follows each check of the owner's sheet as worded, in a fresh page opened from
// disk, on the latest release and on the new version, and prints one result per check and version. A pass means
// that version did what the sheet's expected column for it says. The sheet's Automated columns are filled from
// this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_234_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.20.00 | tar -x -C <v0.20.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// Chromium only: it emulates the phone and the tablet.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_234_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const touch=(width,height)=>({viewport:{width,height},hasTouch:true,isMobile:true});
const DEVICES={desktop:{viewport:{width:1280,height:760}},phone:touch(412,840),sideways:touch(844,390),tablet:touch(800,1280)};
const SAME='The same as v0.20.00.';

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
async function pick(page,text){
 await page.locator('#search').fill(text);await page.locator('#searchResults [role=option]').first().click();
 await page.waitForFunction(()=>!document.getElementById('clearTrace').disabled);
}
// Where the button is: its words, whether it can be seen and pressed without scrolling, and what it covers.
const look=page=>page.evaluate(()=>{
 const button=document.getElementById('clearTrace'),b=button.getBoundingClientRect(),name=document.querySelector('#selectedInfo .signal-name');let covers=false;
 if(name){const range=document.createRange();range.selectNodeContents(name);const n=range.getBoundingClientRect();covers=n.right>b.left&&n.bottom>b.top&&n.top<b.bottom;}
 const box=e=>{const r=e.getBoundingClientRect(),i=e.querySelector('svg')?.getBoundingClientRect();return [r.width,r.height,i?.width,i?.height].map(n=>Math.round(n)).join('/');};
 return {size:box(button),toolbar:box(document.getElementById('zoomIn')),label:button.getAttribute('aria-label')||button.textContent.trim(),text:button.textContent.trim(),icon:Boolean(button.querySelector('svg')),disabled:button.disabled,seen:Boolean(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('#clearTrace')),top:Math.round(b.top),covers,name:name?.textContent||'',rows:document.querySelectorAll('#connectedPads tbody tr').length};});
const say=s=>`${s.icon?`icon ${s.size} px`:'button'} "${s.text}", ${s.seen?'in view':'out of view'} at ${s.top} px${s.covers?', covering the net name':''}; ${s.name||'nothing selected'}, ${s.rows} pads`;
const good=s=>s.text===''&&s.icon&&s.label==='Clear selection'&&s.size==='40/40/21/21'&&s.seen&&!s.covers;
// Scrolls whatever holds the last row, as a wheel or a finger would, until that row is in view.
const toEnd=page=>page.evaluate(()=>{const row=document.querySelector('#connectedPads tbody tr:last-child');row.scrollIntoView({block:'end'});const r=row.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight+1;});
const cleared=page=>page.evaluate(()=>/No connection selected/.test(document.getElementById('connectedPads').textContent)&&selectedLine===null&&document.getElementById('clearTrace').disabled);
const ground=(tap)=>async(page,version)=>{
 await pick(page,'GND');const s=await look(page);
 if(version==='release')return {pass:s.rows===528&&!s.seen,detail:say(s)};
 await page.locator('#clearTrace')[tap]();const off=await cleared(page);
 return {pass:s.rows===528&&good(s)&&off&&(tap==='tap'||s.size===s.toolbar),detail:`${say(s)}; cleared: ${off}`};};
const PICK='On the Amiga 600, type GND in the search box and choose the first result (U6, pin 12).';
const FAR='The Clear selection button is not on screen. It is at the bottom of the panel, below all 528 pads.';

const checks=[
 {id:1,name:'Clear a large net',yourCheck:true,device:'desktop',
  steps:PICK+' Without scrolling, look at the right of the net name GROUND in the connection panel. Then click the button there.',
  release:FAR,branch:'An eraser icon with no text is beside GROUND, the same size as the icons in the top bar. It is easy to see and looks right. Clicking it clears the selection.',run:ground('click')},
 {id:2,name:'Clear a large net on your phone',yourCheck:true,device:'phone',
  steps:'Hold your phone upright. '+PICK+' Look at the panel under the board, scroll the list of pads with a finger, then tap the eraser icon.',
  release:FAR,branch:'The eraser icon is beside GROUND and stays there while the list scrolls. At least two pads show in the list. Tapping the icon clears the selection.',
  async run(page,version){
   if(version==='release')return ground('tap')(page,version);
   await pick(page,'GND');const before=await look(page),shown=await page.evaluate(()=>{const l=document.getElementById('connectedPads').getBoundingClientRect(),h=document.querySelector('#connectedPads thead').getBoundingClientRect();return [...document.querySelectorAll('#connectedPads tbody tr')].slice(0,20).filter(r=>{const b=r.getBoundingClientRect();return b.top>=h.bottom-1&&b.bottom<=l.bottom+1;}).length;});
   const end=await toEnd(page),after=await look(page);await page.locator('#clearTrace').tap();const off=await cleared(page);
   return {pass:good(before)&&good(after)&&after.top===before.top&&shown>=2&&end&&off,detail:`${say(before)}; ${shown} whole pads showing; after scrolling ${after.top} px; cleared: ${off}`};}},
 {id:3,name:'Scroll the pad list to its end',device:'desktop',
  steps:PICK+' Scroll the list of connected pads down to the last pad.',
  release:'The whole panel scrolls, so the net name GROUND goes off the top.',branch:'Only the list scrolls. GROUND, the eraser icon and the Connected pads heading stay where they are.',
  async run(page,version){await pick(page,'GND');
   const at=()=>page.evaluate(()=>['.signal-name','#clearTrace','.connected-heading'].map(q=>Math.round(document.querySelector(q).getBoundingClientRect().top)));
   const before=await at(),end=await toEnd(page),after=await at(),same=JSON.stringify(before)===JSON.stringify(after);
   return {pass:end&&(version==='release'?after[0]<0:same&&good(await look(page))),detail:`net name, button and heading at ${before.join('/')} px, then ${after.join('/')} px`};}},
 {id:4,name:'Nothing selected',device:'desktop',
  steps:'Open the Amiga 600 with nothing selected and look at the connection panel.',
  release:'A dimmed Clear selection button is under "No connection selected."',branch:'A dimmed eraser icon with no text is at the top right of the panel\'s text, and the text does not run under it.',
  async run(page,version){const s=await look(page),clear=await page.evaluate(()=>{const b=document.getElementById('clearTrace').getBoundingClientRect(),r=document.createRange();r.selectNodeContents(document.getElementById('selectedInfo'));return [...r.getClientRects()].every(t=>t.right<=b.left||t.left>=b.right||t.bottom<=b.top||t.top>=b.bottom);});
   return {pass:s.disabled&&clear&&(version==='release'?s.text==='Clear selection':s.text===''&&s.icon),detail:`${say(s)}; dimmed: ${s.disabled}; clear of the text: ${clear}`};}},
 {id:5,name:'Keyboard and tooltip',device:'desktop',
  steps:PICK+' Rest the pointer on the button, or read its tooltip, then press Esc.',
  release:'The tooltip is "Clear selection (Esc)", and Esc clears the selection.',branch:SAME,
  async run(page){await pick(page,'GND');const title=await page.locator('#clearTrace').getAttribute('title');await page.keyboard.press('Escape');const off=await cleared(page);return {pass:title==='Clear selection (Esc)'&&off,detail:`"${title}"; cleared: ${off}`};}},
 {id:6,name:'A phone held sideways',device:'sideways',steps:'Turn your phone on its side. '+PICK,release:FAR,branch:'The eraser icon is beside GROUND, on screen. Tapping it clears the selection.',run:ground('tap')},
 {id:7,name:'A tablet held upright',device:'tablet',steps:'Hold a tablet upright. '+PICK,release:FAR,branch:'The eraser icon is beside GROUND, on screen. Tapping it clears the selection.',run:ground('tap')},
 {id:8,name:'A small net',device:'desktop',
  steps:'On the Amiga 600, type _CC_BUSY_IREQ in the search box and choose the first result (CN15, pin 16). Click the button that clears the selection.',
  release:'The panel lists 4 connected pads, and the button clears the selection.',branch:SAME,
  async run(page){await pick(page,'_CC_BUSY_IREQ');const s=await look(page);await page.locator('#clearTrace').click();const off=await cleared(page);return {pass:s.rows===4&&s.seen&&off,detail:`${say(s)}; cleared: ${off}`};}},
 {id:9,name:'Go to a pad from the list',device:'desktop',
  steps:PICK+' Click the first pad in the list, C12A.',release:'The board moves to C12A, and GROUND stays selected with 528 pads listed.',branch:SAME,
  async run(page){await pick(page,'GND');const view=()=>page.evaluate(()=>[vb.x,vb.y].join());const from=await view();await page.locator('#connectedPads tbody tr').first().click();await page.waitForTimeout(400);const s=await look(page),info=await page.locator('#selectedInfo').innerText(),moved=await view()!==from;return {pass:moved&&s.rows===528&&/C12A/.test(info)&&/GROUND/.test(info),detail:`moved: ${moved}; ${s.rows} pads; ${info.replace(/\s+/g,' ').slice(0,90)}`};}}
];

async function runCheck(browser,check,version){
 const context=await browser.newContext(DEVICES[check.device]),errors=[];let r;
 try{
  const page=await context.newPage();page.setDefaultTimeout(5000); // Loading has its own limit, in ready().
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await ready(page);
  r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:'chromium',browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),jobs=checks.flatMap(check=>['release','branch'].map(version=>({check,version}))),results=[];
 // Each check has a browser profile of its own, so two can run at a time.
 try{let next=0;await Promise.all([1,2].map(async()=>{for(let i;(i=next++)<jobs.length;)results[i]=await runCheck(browser,jobs[i].check,jobs[i].version);}));}finally{await browser.close();}
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),control,checks:sheet,results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
