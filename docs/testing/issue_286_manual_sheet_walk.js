'use strict';
// Walks the checks of the manual test sheet for issue #286 (PCB colour in the Settings menu) in headless
// Chromium, on the comparison version and on the new one, and reports Pass or Fail for each.
//   node docs/testing/issue_286_manual_sheet_walk.js <comparison version dir> [new version dir]
// Each check reads what the app does and compares it with the sheet's "Expected" wording for that version.
// Giving the comparison version as both directories shows that the script tells the two apart.
const fs=require('node:fs'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {waitForApp,switchBoard,preferencesSaved,resizeWindow}=require('./ui_helpers.js');
const [oldDir,newDir='.']=process.argv.slice(2);
if(!oldDir)throw new Error('Give the comparison version\'s folder');

const colour=page=>page.evaluate(()=>document.body.dataset.pcbColour);
const menuOpen=page=>page.locator('#settingsMenu').isVisible();
const openMenu=async page=>{if(!await menuOpen(page))await page.locator('#settingsToggle').click();};
// The new version has squares in the menu; the comparison version has a list in the toolbar.
const squares=async page=>await page.locator('#pcbColour input').count()===3;
async function choose(page,name){
 if(await squares(page)){await openMenu(page);await page.locator(`#pcbColour input[value="${name}"]`).check();}
 else await page.locator('#pcbColour').selectOption(name);
}
async function reload(page){await page.reload();await waitForApp(page,60000);}
async function reset(page){
 let asked='';page.once('dialog',d=>{asked=d.message();d.accept();});
 await openMenu(page);await page.locator('#resetViewSettings').click();
 await page.waitForFunction(()=>document.activeElement?.id==='settingsToggle');
 return asked;
}
const where=page=>page.evaluate(()=>({inToolbar:Boolean(document.querySelector('#toolbar > label #pcbColour')),
 inMenu:Boolean(document.querySelector('#settingsMenu #pcbColour')),
 first:document.getElementById('settingsMenu').firstElementChild.id==='pcbColour'}));
async function menuFit(page){
 await resizeWindow(page,{width:844,height:390});await openMenu(page);
 // With the mouse wheel, as a person would: a script's own scrolling also moves what a person cannot.
 await page.locator('#resetViewSettings').hover();await page.mouse.wheel(0,2000);
 await page.waitForTimeout(500); // the wheel's scroll has no event to wait for when nothing can scroll
 return page.evaluate(()=>document.querySelector('.settings-version').getBoundingClientRect().bottom<=innerHeight);
}

// id, then what the new version must do and what the comparison version must do.
const CHECKS=[
 ['1 where the colour is',
  async p=>{const w=await where(p);await openMenu(p);return !w.inToolbar&&w.inMenu&&w.first&&await squares(p)&&await p.locator('#pcbColour input:checked').getAttribute('value')==='green';},
  async p=>{const w=await where(p);return w.inToolbar&&!w.inMenu;}],
 ['2 black',
  async p=>{await choose(p,'black');return await colour(p)==='black'&&await menuOpen(p);},
  async p=>{await choose(p,'black');return await colour(p)==='black';}],
 ['3 white then green',
  async p=>{await choose(p,'white');const white=await colour(p);await choose(p,'green');return white==='white'&&await colour(p)==='green'&&await menuOpen(p);},
  async p=>{await choose(p,'white');const white=await colour(p);await choose(p,'green');return white==='white'&&await colour(p)==='green';}],
 ['4 names',
  async p=>{await openMenu(p);return (await p.locator('#pcbColour label').evaluateAll(all=>all.map(l=>l.title).join())) ==='Green,Black,White';},
  async p=>(await p.locator('#pcbColour option').allTextContents()).join()==='Green,Black,White'],
 ['5 kept after reload and board change',
  async p=>{await choose(p,'black');await preferencesSaved(p,{pcbColour:'black'});await reload(p);const a=await colour(p);await switchBoard(p,'cd32-rev3');return a==='black'&&await colour(p)==='black';},
  'same'],
 ['6 reset view settings',
  async p=>{await choose(p,'black');const asked=await reset(p);return Boolean(asked)&&!asked.includes('PCB colour')&&await colour(p)==='black';},
  async p=>{await choose(p,'black');const asked=await reset(p);return asked.includes('PCB colour')&&await colour(p)==='green';}],
 ['7 keyboard',
  async p=>{await openMenu(p);await p.locator('#pcbColour input:checked').focus();await p.keyboard.press('ArrowRight');const moved=await colour(p);await p.keyboard.press('Escape');return moved==='black'&&!await menuOpen(p)&&await p.evaluate(()=>document.activeElement.id)==='settingsToggle';},
  async p=>{await p.locator('#pcbColour').focus();await p.keyboard.press('ArrowDown');return await colour(p)==='black';}],,
 ['8 selection keeps through a colour change',
  async p=>highlightStays(p),async p=>highlightStays(p)],
 ['9 short window',async p=>menuFit(p),async p=>!await menuFit(p)],
 ['10 keyboard shortcuts note',
  async p=>!/colour menu/.test(await p.locator('.shortcuts-note').textContent()),
  async p=>/colour menu/.test(await p.locator('.shortcuts-note').textContent())]
];
async function highlightStays(page){
 await page.locator('#search').fill('U1');await page.locator('#searchResults button[data-dot]').first().click();
 const before=await page.locator('#selectedInfo').innerText();await choose(page,'white');
 return await colour(page)==='white'&&await page.locator('#selectedInfo').innerText()===before;
}

(async()=>{
 const browser=await chromium.launch(),results={browser:`Chromium ${browser.version()}`,checks:{}};
 for(const [label,dir,index] of [['new',newDir,1],['comparison',oldDir,2]]){
  if(!fs.existsSync(path.join(dir,'index.html')))throw new Error('No index.html in '+dir);
  for(const check of CHECKS){
   const run=check[index]==='same'?check[1]:check[index];if(!run)continue;
   const context=await browser.newContext({viewport:{width:1366,height:768}}),page=await context.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   await page.goto(pathToFileURL(path.resolve(dir,'index.html')).href);await waitForApp(page,60000);
   let pass=false;try{pass=await run(page)&&!errors.length;}catch(e){errors.push(e.message.split('\n')[0]);}
   (results.checks[check[0]]??={})[label]=pass?'Pass':'Fail';
   if(errors.length)console.error(label,check[0],errors.join(' | '));
   await context.close();
  }
 }
 await browser.close();
 console.log(JSON.stringify(results,null,1));
})();
