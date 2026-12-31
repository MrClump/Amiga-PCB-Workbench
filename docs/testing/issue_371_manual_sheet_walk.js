'use strict';
// Walks the checks of the manual test sheet for issue #371 (the built-in _RESET circuit) in headless Chromium, on the
// comparison version and on the new one, and reports Pass or Fail for each.
//   node docs/testing/issue_371_manual_sheet_walk.js <comparison version dir> [new version dir] [--shots=<folder>]
// Giving the comparison version as both directories shows that the script tells the two apart.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {waitForApp,viewDrawn}=require('./ui_helpers.js');
const args=process.argv.slice(2),[oldDir,newDir='.']=args.filter(a=>!a.startsWith('--')),shots=args.find(a=>a.startsWith('--shots='))?.slice(8);
if(!oldDir)throw new Error('Give the comparison version\'s folder');

const COUNTS={'a500-rev8a':10,'a600-rev2a':8,'a1200-rev1d1':9,'a1200-rev2b':7,'a2000-rev6a':12,'a2000-eatx-r31':12,'a4000d-rev2':8,'a4000t-rev4':10,'cd32-rev3':7,'cd32-rev4-1':6,'reamiga-4000cr':8};
const openMenu=async p=>{await p.locator('#savedTraces').click();await p.locator('#savedMenu').waitFor({state:'visible'});};
const headings=p=>p.locator('#savedMenu h3').allInnerTexts();
// The names in the list, with a line where one crosses the whole menu.
const list=p=>p.locator('.saved-group').evaluateAll(all=>all.flatMap(g=>[...(parseFloat(getComputedStyle(g).borderTopWidth)>0&&g.getBoundingClientRect().width>=g.closest('#savedMenu').clientWidth-1?['line']:[]),...[...g.querySelectorAll('.saved-name')].map(n=>n.textContent)]).join('|'));
const reset=p=>p.locator('.saved-open',{hasText:'_RESET'});
const show=async p=>{await openMenu(p);await reset(p).first().click();await p.locator('#savedMenu').waitFor({state:'hidden'});await viewDrawn(p);};
const cards=p=>p.locator('.trace-card-open').count();
// The comparison version has the menu, or not even that, but no built-in circuit.
const none=async p=>{if(!await p.locator('#savedTraces').count())return true;await openMenu(p);return !await p.locator('[data-saved^="builtIn:"]').count();};
// id, board, what the new version must do, and what the comparison version must do.
const CHECKS=[
 ...Object.entries(COUNTS).map(([board,count])=>['board '+board,board,async p=>{
  await openMenu(p);const about=await reset(p).locator('.saved-about').innerText();await p.keyboard.press('Escape');await show(p);
  if(shots)await p.screenshot({path:path.join(shots,board+'.png')});
  return about.trim()===count+' circuits'&&await cards(p)===count;}]),
 ['menu','a500-rev8a',async p=>{await openMenu(p);const ok=(await headings(p)).join('|')==='Save selected circuits'&&await list(p)==='_RESET'&&!await p.locator('.saved-delete').count();if(shots)await p.screenshot({path:path.join(shots,'menu.png')});return ok;}],
 ['shown now','a500-rev8a',async p=>{await show(p);await openMenu(p);return /Shown now/.test(await reset(p).innerText());}],
 ['own copy','a500-rev8a',async p=>{
  await show(p);await openMenu(p);await p.locator('.saved-row input').fill('My reset');await p.locator('.saved-row button').click();await p.locator('.saved-delete').waitFor();
  const both=(await headings(p)).join('|')==='Save selected circuits'&&await list(p)==='_RESET|line|My reset';if(shots)await p.screenshot({path:path.join(shots,'copy.png')});
  await p.locator('.saved-delete').click();await p.locator('.saved-ask .is-danger').click();await p.waitForFunction(()=>!document.querySelector('.saved-ask'));
  return both&&(await p.locator('.saved-name').allInnerTexts()).join()==='_RESET';}],
 ['not exported','a500-rev8a',async p=>{await show(p);await p.locator('#settingsToggle').click();await p.getByText('Save and Import').first().click();await p.getByText('Nothing saved yet').waitFor();return true;}],
];
(async()=>{
 const browser=await chromium.launch(),results={};
 console.log('Chromium '+browser.version());
 for(const [version,dir] of [['new',newDir],['comparison',oldDir]]){
  const waiting=[...CHECKS],run=async()=>{
   for(let check;(check=waiting.shift());){
    const [id,board,wanted]=check,context=await browser.newContext({viewport:{width:1360,height:850}}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));let result;
    try{
     await page.goto(pathToFileURL(path.resolve(dir,'index.html')).href+'?board='+board);await waitForApp(page,60000);page.setDefaultTimeout(15000);
     // The ReAmiga is not in the comparison version, which then opens another board.
     result=await (version==='new'?wanted:none)(page)&&!errors.length?'Pass':'Fail'+(errors.length?' ('+errors[0]+')':'');
    }catch(error){result='Fail ('+error.message.split('\n')[0]+')';}
    console.log(`${version.padEnd(10)} ${id.padEnd(21)} ${result}`);(results[id]??={})[version]=result;await context.close();
   }
  };
  await Promise.all([run(),run(),run()]);
 }
 await browser.close();
 assert(Object.values(results).every(r=>r.new==='Pass'&&r.comparison==='Pass'),'Not every check passed');
})().catch(error=>{console.error(error.message);process.exit(1);});
