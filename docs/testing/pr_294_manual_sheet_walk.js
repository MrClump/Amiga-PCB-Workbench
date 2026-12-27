'use strict';
// PR #294 manual test sheet walk: the tabs that hide and show the connection panel. It follows each check of the
// owner's sheet, in a fresh page opened from disk, on the latest release and on the new version, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says.
//
// Usage: node docs/testing/pr_294_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {resizeWindow}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/pr_294_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const WIDE={viewport:{width:1280,height:720}},NARROW={viewport:{width:600,height:900}};

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
const box=(page,selector)=>page.locator(selector).boundingBox();
const size=b=>`${Math.round(b.width)}x${Math.round(b.height)}`;
// Both tabs' sizes, the panel open and then hidden. The panel is left open.
const tabs=async page=>{const hide=await box(page,'#panelCollapse');await page.locator('#panelCollapse').click();const show=await box(page,'#panelExpand');await page.locator('#panelExpand').click();return {hide:size(hide),show:size(show)};};
const sizes=(oldHide,oldShow,both)=>async(page,version)=>{const t=await tabs(page),want=version==='release'?[oldHide,oldShow]:[both,both];return {pass:t.hide===want[0]&&t.show===want[1],detail:`hide tab ${t.hide}, show tab ${t.show}`};};
// How far the card starts to the right of the hide tab's edge; negative when the tab covers it.
const gap=async page=>Math.round((await box(page,'.connection-card')).x-((await box(page,'#panelCollapse')).x+(await box(page,'#panelCollapse')).width));
const fits=page=>page.evaluate(()=>{const side=document.querySelector('.side'),card=document.querySelector('.connection-card').getBoundingClientRect();
 return side.scrollWidth<=side.clientWidth&&[...document.querySelectorAll('.panel-bar button')].filter(b=>b.offsetWidth).every(b=>{const r=b.getBoundingClientRect();return r.left>=card.left&&r.right<=card.right;});});

const checks=[
 {id:1,device:WIDE,async run(page,version){const g=await gap(page);return {pass:version==='release'?g<0:g>0,detail:`card edge to tab edge: ${g} px`};}},
 {id:2,device:WIDE,run:sizes('18x48','24x72','18x72')},
 {id:3,device:WIDE,async run(page){await page.locator('#panelCollapse').click();await page.waitForTimeout(1000); // Saving is not instant.
   await page.reload();await ready(page);const hidden=!await page.locator('.side').isVisible();await page.locator('#panelExpand').click();const back=await page.locator('.side').isVisible();
   return {pass:hidden&&back,detail:`hidden after reload: ${hidden}, shown again: ${back}`};}},
 {id:4,device:WIDE,async run(page){await page.locator('#search').fill('GND');await page.locator('#searchResults [role=option]').first().click();
   await page.waitForFunction(()=>!document.getElementById('connectedPads').textContent.includes('No connection selected'));
   const ok=await fits(page);return {pass:ok,detail:`GND selected, contents inside the card and the panel: ${ok}`};}},
 {id:5,device:NARROW,run:sizes('40x22','48x24','40x24')},
 {id:6,device:NARROW,async run(page){const tab=await box(page,'#panelCollapse');const covered=await page.evaluate(t=>[...document.querySelectorAll('.panel-bar button')].filter(b=>b.offsetWidth).some(b=>{const r=b.getBoundingClientRect();return r.right>t.x&&r.left<t.x+t.width&&r.bottom>t.y&&r.top<t.y+t.height;}),tab);
   return {pass:!covered,detail:`a title bar button covered: ${covered}`};}},
 {id:7,device:WIDE,async run(page){await page.locator('#panelUndock').click();const hidden=!await page.locator('#panelCollapse').isVisible(),ok=await page.locator('.connection-card').isVisible();return {pass:hidden&&ok,detail:`no hide tab when undocked: ${hidden}`};}}
];

(async()=>{
 const browser=await playwright.chromium.launch(),results=[];
 try{for(const check of checks)for(const version of ['release','branch']){
  const context=await browser.newContext(check.device),errors=[];let r;
  try{const page=await context.newPage();page.setDefaultTimeout(5000);page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await ready(page);
   r=await check.run(page,version);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
  }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
  finally{await context.close();}
  results.push(r);console.log(`check ${check.id} ${version} chromium ${browser.version()} ${r.pass?'Pass':'Fail'} — ${r.detail}`);
 }}finally{await browser.close();}
 const failures=results.filter(r=>!r.pass).length;
 console.log(`${results.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
