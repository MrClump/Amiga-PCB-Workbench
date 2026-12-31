'use strict';
// Walks the checks of the manual test sheet for issue #373 (the other built-in circuits) in headless Chromium, on the
// comparison version and on the new one, and reports Pass or Fail for each.
//   node docs/testing/issue_373_manual_sheet_walk.js <comparison version dir> [new version dir] [--shots=<folder>]
// Giving the comparison version as both directories shows that the script tells the two apart.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {waitForApp,viewDrawn}=require('./ui_helpers.js');
const args=process.argv.slice(2),[oldDir,newDir='.']=args.filter(a=>!a.startsWith('--')),shots=args.find(a=>a.startsWith('--shots='))?.slice(8);
if(!oldDir)throw new Error('Give the comparison version\'s folder');

// Nets in each circuit, in menu order. The boards with two oscillators have CPU clock second after _RESET.
const NAMES=['_RESET','Clocks','RED','GREEN','BLUE','_HSYNC','_VSYNC','_CSYNC','Keyboard','Audio left','Audio right'];
const COUNTS={
 'a500-rev8a':[10,9,2,2,2,2,2,4,5,10,10],'a600-rev2a':[8,12,5,5,5,2,2,3,3,11,11],'a1200-rev1d1':[9,12,3,3,3,2,2,3,3,9,10],
 'a1200-rev2b':[7,12,3,3,3,2,2,3,3,9,10],'a2000-rev6a':[12,5,1,1,1,1,1,2,3,8,8],'a2000-eatx-r31':[12,8,2,2,2,5,4,2,5,8,8],
 'a4000d-rev2':[8,10,12,2,2,2,2,2,4,6,11,11],'a4000t-rev4':[10,10,12,1,1,1,1,1,3,6,4,4],'reamiga-4000cr':[8,10,12,2,2,2,3,3,4,6,11,11],
 'cd32-rev3':[7,12,4,4,4,1,1,1,4,12,12],'cd32-rev4-1':[6,12,7,7,7,1,1,4,4,12,12],
};
const names=board=>COUNTS[board].length>NAMES.length?[NAMES[0],NAMES[1],'CPU clock',...NAMES.slice(2)]:NAMES;
const openMenu=async p=>{await p.locator('#savedTraces').click();await p.locator('#savedMenu').waitFor({state:'visible'});};
const builtIn=p=>p.locator('[data-saved^="builtIn:"]');
const row=(p,name)=>builtIn(p).filter({has:p.locator('.saved-name',{hasText:new RegExp('^'+name+'$')})});
const show=async(p,locator)=>{await openMenu(p);await locator.locator('.saved-open').click();await p.locator('#savedMenu').waitFor({state:'hidden'});await viewDrawn(p);};
const cards=p=>p.locator('.trace-card-open').count();
// The names in the list, with a line where one crosses the whole menu.
const list=p=>p.locator('.saved-group').evaluateAll(all=>all.flatMap(g=>[...(parseFloat(getComputedStyle(g).borderTopWidth)>0&&g.getBoundingClientRect().width>=g.closest('#savedMenu').clientWidth-1?['line']:[]),...[...g.querySelectorAll('.saved-name')].map(n=>n.textContent)]));
// Selects the two ends of red video on the Amiga 1200 Rev 2B by hand.
const select=p=>p.evaluate(()=>{clearTrace();if(!multiSelect)document.getElementById('multiSelect').click();for(const [part,pin] of [['CN9',3],['U30',26]])selectDot(BOARD.pads.find(x=>x.name===part&&parseInt(x.pinInfo,10)===pin&&x.layer==='TOP').id,false,false,true);});
const save=async(p,name)=>{
 await select(p);await openMenu(p);await p.locator('.saved-row input').fill(name);await p.locator('.saved-row button').click();await p.locator('.saved-delete').first().waitFor();await p.keyboard.press('Escape');
};
const own=async p=>{await openMenu(p);const all=await list(p);await p.keyboard.press('Escape');return all;};
// The comparison version has the menu, or not even that, but no built-in circuit.
const none=async p=>{if(!await p.locator('#savedTraces').count())return true;await openMenu(p);return !await builtIn(p).count();};
// id, board, what the new version must do, what the comparison version must do, and the window.
const CHECKS=[
 ...Object.entries(COUNTS).map(([board,counts])=>['board '+board,board,async p=>{
  await openMenu(p);const got=await builtIn(p).locator('.saved-name').allInnerTexts();await p.keyboard.press('Escape');
  if(got.join('|')!==names(board).join('|'))return false;
  for(const [i,name] of names(board).entries()){
   await show(p,row(p,name));if(await cards(p)!==counts[i])throw new Error(name+' shows '+await cards(p));
   await openMenu(p);const marked=/Shown now/.test(await row(p,name).innerText());await p.keyboard.press('Escape');if(!marked)throw new Error(name+' is not marked');
  }
  return true;},none]),
 ['order','a1200-rev2b',async p=>{
  await save(p,'My red');const all=await own(p);await openMenu(p);
  const oneLine=await builtIn(p).evaluateAll(rows=>rows.every(r=>r.offsetHeight<=42));if(shots)await p.screenshot({path:path.join(shots,'menu.png')});
  return all.join('|')===['My red','line',...NAMES].join('|')&&oneLine;},none],
 ['delete own','a1200-rev2b',async p=>{
  await save(p,'RED');await openMenu(p);const two=await p.locator('.saved-delete').count()===1;await p.locator('.saved-delete').click();await p.locator('.saved-ask .is-danger').click();
  await p.waitForFunction(()=>!document.querySelector('.saved-delete,.saved-ask'));return two&&(await list(p)).join('|')===NAMES.join('|');},none],
 ['long list','a1200-rev2b',async p=>{
  await save(p,'Set 0');for(let i=1;i<8;i++)await save(p,'Set '+i);await openMenu(p);
  return p.evaluate(()=>{const l=document.querySelector('.saved-list'),bottom=l.getBoundingClientRect().bottom;return !l.scrollTop&&[...l.querySelectorAll('.saved-item')].filter(r=>!r.dataset.saved.startsWith('builtIn:')).every(r=>r.getBoundingClientRect().bottom<=bottom);});},none],
 ['by hand','a1200-rev2b',async p=>{await select(p);await viewDrawn(p);return await cards(p)===2;},async p=>{await select(p);await viewDrawn(p);return await cards(p)===2;}],
 ['not exported','a1200-rev2b',async p=>{await show(p,row(p,'Clocks'));await p.locator('#settingsToggle').click();await p.getByText('Save and Import').first().click();await p.getByText('Nothing saved yet').waitFor();return true;},none],
 ['phone','a1200-rev2b',async p=>{
  await p.locator('#savedTraces').tap();await p.locator('#savedMenu').waitFor({state:'visible'});
  const ok=await p.evaluate(()=>{const r=document.getElementById('savedMenu').getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight&&[...document.querySelectorAll('.is-built-in .saved-open')].every(b=>b.offsetHeight>=40);});
  if(shots)await p.screenshot({path:path.join(shots,'phone.png')});return ok&&await builtIn(p).count()===NAMES.length;},none,{viewport:{width:390,height:844},hasTouch:true,isMobile:true}],
];
(async()=>{
 const browser=await chromium.launch(),results={};
 console.log('Chromium '+browser.version());
 for(const [version,dir] of [['new',newDir],['comparison',oldDir]]){
  const waiting=[...CHECKS],run=async()=>{
   for(let check;(check=waiting.shift());){
    const [id,board,wanted,before,options]=check,context=await browser.newContext(options||{viewport:{width:1360,height:850}}),page=await context.newPage(),errors=[];
    page.on('pageerror',e=>errors.push(e.message));let result;
    try{
     await page.goto(pathToFileURL(path.resolve(dir,'index.html')).href+'?board='+board);await waitForApp(page,60000);page.setDefaultTimeout(15000);
     // The ReAmiga is not in the comparison version, which then opens another board.
     result=await (version==='new'?wanted:before)(page)&&!errors.length?'Pass':'Fail'+(errors.length?' ('+errors[0]+')':'');
    }catch(error){result='Fail ('+error.message.split('\n')[0]+')';}
    console.log(`${version.padEnd(10)} ${id.padEnd(21)} ${result}`);(results[id]??={})[version]=result;await context.close();
   }
  };
  await Promise.all([run(),run(),run()]);
 }
 await browser.close();
 assert(Object.values(results).every(r=>r.new==='Pass'&&r.comparison==='Pass'),'Not every check passed');
})().catch(error=>{console.error(error.message);process.exit(1);});
