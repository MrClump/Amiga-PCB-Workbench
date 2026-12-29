'use strict';
// Walks the checks of the manual test sheet for issue #329 (the background colour behind the board) in headless
// Chromium, on the comparison version and on the new one, and reports Pass or Fail for each.
//   node docs/testing/issue_329_manual_sheet_walk.js <comparison version dir> [new version dir]
// Each check reads what the app does and compares it with the sheet's "Expected" wording for that version.
// Giving the comparison version as both directories shows that the script tells the two apart.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {waitForApp,switchBoard,preferencesSaved}=require('./ui_helpers.js');
const [oldDir,newDir='.']=process.argv.slice(2);
if(!oldDir)throw new Error('Give the comparison version\'s folder');

const COLOURS={black:'#101010','near-black':'#121418',charcoal:'#1c222b',slate:'#2b323c',green:'#107010',white:'#eeeeea'};
const openMenu=async page=>{if(!await page.locator('#settingsMenu').isVisible())await page.locator('#settingsToggle').click();};
const hasRow=page=>page.locator('#backgroundColour').count();
// The comparison version may still have PCB colour as a list in the toolbar, not as squares in the menu.
async function pcb(page,name){
 if(await page.locator('select#pcbColour').count())return page.locator('#pcbColour').selectOption(name);
 await openMenu(page);await page.locator(`#pcbColour input[value="${name}"]`).check();
}
async function background(page,name){await openMenu(page);await page.locator(`#backgroundColour input[value="${name}"]`).check();}
// The colour painted at the corner of the viewport, outside the fitted board: from the canvas, or the page's style.
async function corner(page){
 await page.waitForTimeout(300); // The canvas redraws on the next frame.
 return page.evaluate(()=>{
  const canvas=document.querySelector('#svgHost [data-renderer] canvas:nth-of-type(2)');
  const rgb=canvas?[...canvas.getContext('2d').getImageData(1,1,1,1).data].slice(0,3):getComputedStyle(document.getElementById('pcbSvg')).backgroundColor.match(/\d+/g).slice(0,3).map(Number);
  return '#'+rgb.map(v=>v.toString(16).padStart(2,'0')).join('');
 });
}
const shows=async(page,name)=>await corner(page)===COLOURS[name]&&await page.locator('#backgroundColour input:checked').getAttribute('value')===name;
const greyed=page=>page.locator('#backgroundColour input:disabled').evaluateAll(all=>all.map(i=>i.value).join());
const pureBlack=async page=>!await hasRow(page)&&await corner(page)==='#000000';
async function reload(page){await page.reload();await waitForApp(page,60000);}

// id, then what the new version must do and what the comparison version must do.
const CHECKS=[
 ['row', async p=>{await openMenu(p);return p.evaluate(()=>{
   const pcbRow=document.getElementById('pcbColour'),row=document.getElementById('backgroundColour'),tops=[...row.querySelectorAll('label')].map(l=>l.getBoundingClientRect().top);
   return pcbRow.nextElementSibling===row&&tops.length===6&&new Set(tops).size===1&&[...row.querySelectorAll('label')].map(l=>l.title).join()==='Green (same as the PCB colour),Black,White,Near black,Charcoal,Slate';});},
  async p=>!await hasRow(p)],
 ['shades', async p=>{for(const name of ['near-black','charcoal','slate','white','black']){await background(p,name);if(!await shows(p,name)||!await p.locator('#settingsMenu').isVisible())return false;}return true;},
  pureBlack],
 ['moving', async p=>{await background(p,'white');await p.keyboard.press('Escape');for(let i=0;i<3;i++)await p.locator('#zoomOut').click();return shows(p,'white');},
  async p=>{for(let i=0;i<3;i++)await p.locator('#zoomOut').click();return pureBlack(p);}],
 ['defaults', async p=>{if(!await shows(p,'black')||await greyed(p)!=='green')return false;await pcb(p,'black');if(!await shows(p,'charcoal')||await greyed(p)!=='black')return false;await pcb(p,'white');return await shows(p,'black')&&await greyed(p)==='white';},
  async p=>{for(const name of ['green','black','white']){await pcb(p,name);if(!await pureBlack(p))return false;}return true;}],
 ['clash', async p=>{await background(p,'white');await pcb(p,'white');if(!await shows(p,'black'))return false;await pcb(p,'green');return shows(p,'black');},
  async p=>{await pcb(p,'white');return pureBlack(p);}],
 ['kept', async p=>{await background(p,'slate');await pcb(p,'black');if(!await shows(p,'slate'))return false;await preferencesSaved(p,{backgroundColour:'slate',pcbColour:'black'});await reload(p);const after=await shows(p,'slate');await switchBoard(p,'cd32-rev3');return after&&await shows(p,'slate');},
  async p=>{await pcb(p,'black');await preferencesSaved(p,{pcbColour:'black'});await reload(p);return pureBlack(p);}],
 ['reset', async p=>{await background(p,'slate');p.once('dialog',d=>d.accept());await openMenu(p);await p.locator('#resetViewSettings').click();await p.waitForFunction(()=>document.activeElement?.id==='settingsToggle');return shows(p,'slate');},
  async p=>{p.once('dialog',d=>d.accept());await openMenu(p);await p.locator('#resetViewSettings').click();await p.waitForFunction(()=>document.activeElement?.id==='settingsToggle');return pureBlack(p);}],
 ['keyboard', async p=>{await openMenu(p);await p.locator('#backgroundColour input:checked').focus();await p.keyboard.press('ArrowRight');if(!await shows(p,'white'))return false;await p.keyboard.press('ArrowLeft');await p.keyboard.press('ArrowLeft');if(!await shows(p,'slate'))return false;await p.keyboard.press('Escape');return !await p.locator('#settingsMenu').isVisible();},
  async p=>!await hasRow(p)],
 ['drawing', async p=>{await background(p,'slate');await preferencesSaved(p,{backgroundColour:'slate'});await Promise.all([p.waitForEvent('load'),p.locator('#acceleratedRendering').click()]);await waitForApp(p,60000);return await p.locator('#svgHost canvas').count()===0&&shows(p,'slate');},
  async p=>{await openMenu(p);await Promise.all([p.waitForEvent('load'),p.locator('#acceleratedRendering').click()]);await waitForApp(p,60000);return pureBlack(p);}]
];

(async()=>{
 const browser=await chromium.launch(),results={};
 console.log('Chromium '+browser.version());
 for(const [version,dir,index] of [['new',newDir,1],['comparison',oldDir,2]]){
  for(const check of CHECKS){
   const context=await browser.newContext({viewport:{width:1200,height:760}}),page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   let result;
   try{
    await page.goto(pathToFileURL(path.resolve(dir,'index.html')).href);await waitForApp(page,60000);
    const run=check[index]??check[1];
    result=await run(page)&&!errors.length?'Pass':'Fail';
   }catch(error){result='Fail ('+error.message.split('\n')[0]+')';}
   console.log(`${version.padEnd(10)} ${check[0].padEnd(9)} ${result}`);
   (results[check[0]]??={})[version]=result;
   await context.close();
  }
 }
 await browser.close();
 assert(Object.values(results).every(r=>r.new==='Pass'&&r.comparison==='Pass'),'Not every check passed');
})().catch(error=>{console.error(error.message);process.exit(1);});
