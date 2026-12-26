'use strict';
// Issue #250 manual test sheet walk: the pin in Connection details is under Clear selection. It follows each check of
// the owner's sheet as worded, in a fresh page opened from disk, on the latest release and on the new version, and
// prints one result per check and version. A pass means that version did what the sheet's expected column for it says.
// The sheet's Automated columns are filled from this output, never by judgement. --json writes out the sheet's wording
// with the results.
//
// Usage: node docs/testing/issue_250_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=<file>]
// Make the release copy with: git archive v0.20.00 | tar -x -C <v0.20.00 dir>
// For the control, give a copy of main before #250 (80acd4f) as the new version: checks 1 to 5 must fail.
// Chromium only: it emulates the phone.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7);
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_250_manual_sheet_walk.js <v0.20.00 dir> [new version dir] [--json=file]');process.exit(2);}
const versions={release:path.resolve(args[0]),branch:path.resolve(args[1]||'.')};
const touch=(width,height)=>({viewport:{width,height},hasTouch:true,isMobile:true});
const DEVICES={desktop:{viewport:{width:1280,height:760}},phone:touch(412,840),sideways:touch(844,390)};
const PICK='Choose Amiga 600 Rev 2A. Type GND in the search box and choose the first result (U6, pin 12).';
const OLD='There is no pin in this version. The Clear selection button is below the list of 528 pads.';

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
async function pick(page){
 await page.locator('#boardSelect').selectOption('a600-rev2a');await ready(page);
 await page.locator('#search').fill('GND');await page.locator('#searchResults [role=option]').first().click();
 await page.waitForFunction(()=>!document.getElementById('clearTrace').disabled);
}
const look=page=>page.evaluate(()=>{
 const box=el=>{if(!el||!el.getClientRects().length)return null;const r=el.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),seen:document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')===el};};
 const at=id=>box(document.getElementById(id)),list=document.getElementById('connectedPads').getBoundingClientRect(),rows=[...document.querySelectorAll('#connectedPads tbody tr')];
 return {pin:at('keepTrace'),clear:at('clearTrace'),info:at('selectedInfo'),rows:rows.length,name:document.querySelector('#selectedInfo .signal-name')?.textContent||'nothing',
  whole:rows.filter(r=>{const b=r.getBoundingClientRect();return b.top>=list.top&&b.bottom<=list.bottom+1;}).length,cards:document.querySelectorAll('.trace-card-open').length};
});
const place=b=>b?`${b.w}×${b.h} at ${b.x},${b.y}${b.seen?'':' (covered or off screen)'}`:'none';
const say=s=>`${s.name}, ${s.rows} pads, ${s.whole} whole rows showing; eraser ${place(s.clear)}; pin ${place(s.pin)}; details ${s.info.w} px wide; ${s.cards} cards`;
const under=s=>Boolean(s.pin&&s.pin.seen&&s.clear.seen&&s.pin.x===s.clear.x&&s.pin.y>=s.clear.y+s.clear.h&&s.pin.w===s.clear.w&&s.pin.h===s.clear.h);
const old=async page=>{const s=await look(page);return {pass:!s.pin&&s.rows===528&&!s.clear.seen,detail:say(s)};};
// Selects ground, then keeps it with the pin in the panel.
const keep=(press,rows=0)=>async(page,version)=>{
 await pick(page);if(version==='release')return old(page);
 const before=await look(page),good=under(before);await page.locator('#keepTrace')[press]();const after=await look(page);
 return {pass:good&&before.whole>=rows&&after.cards===1&&!after.pin&&after.clear.seen&&after.clear.x===before.clear.x&&after.clear.y===before.clear.y&&after.info.w===before.info.w,detail:`before: ${say(before)}; after: ${say(after)}`};};
const RESULT='The pin is directly under the eraser, the same size, and both look right. Pressing the pin gives GROUND a card over the board. The pin then goes, and the eraser and the text stay where they are.';

const checks=[
 {id:1,name:'Pin under the eraser',yourCheck:true,device:'desktop',steps:PICK+' Look to the right of the name GROUND in Connection details. Then click the pin there.',release:OLD,branch:RESULT,run:keep('click')},
 {id:2,name:'Pin under the eraser on your phone',yourCheck:true,device:'phone',steps:'Hold your phone upright. '+PICK+' Look to the right of the name GROUND in Connection details. Then tap the pin there.',release:OLD,branch:RESULT+' Before you tap it, at least two pads show in the list.',run:keep('tap',2)},
 {id:3,name:'A phone held sideways',device:'sideways',steps:'Turn your phone on its side. '+PICK+' Look to the right of the name GROUND in Connection details. Then tap the pin there.',release:OLD,branch:RESULT,run:keep('tap')},
 {id:4,name:'Undocked panel',device:'desktop',steps:PICK+' Click the Undock panel icon at the right of the Connection details title bar. Look to the right of the name GROUND.',release:'There is no Undock panel icon in this version, so this cannot be done.',branch:'The pin is directly under the eraser, the same size.',
  async run(page,version){await pick(page);if(version==='release'){const n=await page.locator('#panelUndock').count();return {pass:!n,detail:`Undock panel icons: ${n}`};}
   await page.locator('#panelUndock').click();await page.waitForTimeout(400);const floating=await page.locator('main.panel-floating').count(),s=await look(page);return {pass:floating===1&&under(s),detail:`undocked: ${floating===1}; ${say(s)}`};}},
 {id:5,name:'Keyboard order',device:'desktop',steps:PICK+' Press Tab until the eraser has the outline. Press Tab once more.',release:'There is no pin in this version, so the outline goes elsewhere.',branch:'The outline goes from the eraser down to the pin.',
  async run(page,version){await pick(page);const at=()=>page.evaluate(()=>document.activeElement.id);for(let n=0;n<700&&await at()!=='clearTrace';n++)await page.keyboard.press('Tab');if(await at()!=='clearTrace')return {pass:false,detail:'Tab never reached the eraser'};await page.keyboard.press('Tab');const id=await page.evaluate(()=>document.activeElement.id||document.activeElement.tagName);return {pass:version==='release'?id!=='keepTrace':id==='keepTrace',detail:`after the eraser: ${id}`};}},
 {id:6,name:'Clear selection (control)',device:'desktop',steps:PICK+' Click Clear selection.',release:'The selection is cleared: the panel says "No connection selected."',branch:'The same as v0.20.00, and no pin shows.',
  async run(page){await pick(page);await page.locator('#clearTrace').click();const s=await look(page),text=await page.locator('#connectedPads').innerText();return {pass:/No connection selected/.test(text)&&!s.pin&&!s.cards,detail:`"${text.trim()}"; pin ${place(s.pin)}`};}}
];

async function runCheck(browser,check,version){
 const context=await browser.newContext(DEVICES[check.device]),errors=[];let r;
 try{
  const page=await context.newPage();page.setDefaultTimeout(15000);page.on('pageerror',error=>errors.push(error.message));
  await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await ready(page);
  r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
 }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await context.close();}
 return {id:check.id,version,browser:'chromium',browserVersion:browser.version(),result:r.pass?'Pass':'Fail',detail:r.detail};
}

(async()=>{
 const browser=await playwright.chromium.launch({headless:true}),results=[];
 try{for(const check of checks)for(const version of ['release','branch'])results.push(await runCheck(browser,check,version));}finally{await browser.close();}
 for(const r of results)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=results.filter(r=>r.result==='Fail').length;console.log(`${results.length} results, ${failures} failed`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({date:new Date().toISOString(),checks:sheet,results},null,1));
 if(failures)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
