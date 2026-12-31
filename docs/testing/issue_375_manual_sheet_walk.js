'use strict';
// Walks the checks of the manual test sheet for issue #375 (open faults on the board, and a failing Good component) in
// headless Chromium, on the comparison version and on the new one, and reports Pass or Fail for each.
//   node docs/testing/issue_375_manual_sheet_walk.js <comparison version dir> [new version dir] [--shots=<folder>]
// Giving the comparison version as both directories shows that the script tells the two apart.
const path=require('node:path'),{pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {waitForApp}=require('./ui_helpers.js');
const args=process.argv.slice(2),[oldDir,newDir='.']=args.filter(a=>!a.startsWith('--')),shots=args.find(a=>a.startsWith('--shots='))?.slice(8);
if(!oldDir)throw new Error('Give the comparison version\'s folder');

const win=p=>p.locator('#projectsDialog'),press=(p,name)=>win(p).getByRole('button',{name,exact:true}).click(),closed=p=>win(p).waitFor({state:'hidden'});
const inTab=(p,name)=>p.locator('#projectBody').getByRole('button',{name,exact:true}).click(),section=(p,name)=>p.locator('#project-'+name).click();
const choose=(p,label,value)=>win(p).locator('label',{hasText:label}).locator('select').selectOption(value);
async function status(p,label,condition){
 await section(p,'parts');await inTab(p,'Set a component\u2019s status');
 const value=await win(p).locator('label',{hasText:'Component'}).locator('select').evaluate((el,label)=>[...el.options].find(o=>o.text===label||o.text.startsWith(label+' ')).value,label);
 await choose(p,'Component',value);await choose(p,'Condition',condition);
}
const save=async p=>{await press(p,'Save');await closed(p);};
async function fault(p,where){await section(p,'repairs');await inTab(p,'Add a fault');await win(p).locator('[role=combobox]').fill(where);await win(p).locator('[role=combobox]').blur();await press(p,'Add fault');await closed(p);}
const count=(p,look)=>p.locator('#partMarks .part-mark.'+look+':not(.is-place)').count();
const legend=async p=>(await p.locator('.part-legend').innerText()).replace(/\s+/g,' ').trim();
const chip=(p,name)=>p.locator('.record-item:visible',{hasText:name}).locator('.test-chip').last().innerText();
const warning=p=>win(p).locator('.backup-info.is-warning:visible');
// A failed test on one pin of Q232, and passes on its other two, saved as the app would.
async function failOnePin(p){
 await p.evaluate(async()=>{
  const rules=PCBContinuity.create(BOARD),own=BOARD.pads.filter(x=>x.name==='Q232'),done=new Set();let n=0,at=Date.parse('2026-12-20T10:00:00Z');
  const tests=own.flatMap(pad=>{const net=rules.netOf(pad.id);if(!net||done.has(net.id))return [];done.add(net.id);const other=[...net.pins.values()].map(ids=>ids[0]).find(id=>BOARD.pads.find(x=>x.id===id).name!=='Q232');
   return rules.results(n++===1?{start:pad.id,bad:[other]}:{start:pad.id,good:[other]});}).map((test,i)=>({id:'walk'+i,name:null,note:'',testedAt:new Date(at+=60000).toISOString(),withdrawnAt:null,ic:null,...test}));
  const record=(await PCBStorage.getAll('projects')).find(one=>one.kind==='repairProject');await PCBStorage.saveProject(record,{tests:PCBBackupFormat.storedParts(record,tests)});
 });
 await p.reload({waitUntil:'load'});await waitForApp(p,60000);await p.locator('#projectTab').click();
}
// id and what must be seen in the new version. The checks of one walk follow on from each other, in one project.
const CHECKS=[
 ['fault outline',async p=>{await fault(p,'C214');return await count(p,'is-fault')===1&&/1 open fault/.test(await legend(p));}],
 ['net fault',async p=>{await fault(p,'_RESET');return await count(p,'is-fault')===1&&/2 open faults/.test(await legend(p));}],
 ['good with fault',async p=>{await status(p,'C214','Good');const warned=/C214 has an open fault/.test(await warning(p).innerText({timeout:3000}));await save(p);
  return warned&&await count(p,'is-suspect')===1&&/open fault/.test(await chip(p,'C214'))&&/good, but failing/.test(await legend(p));}],
 ['fault fixed',async p=>{await section(p,'repairs');await p.locator('.record-item:visible',{hasText:'C214'}).getByRole('button',{name:/^Change/}).click();await choose(p,'It is','Fixed');await save(p);
  return await count(p,'is-fault')===0&&await count(p,'is-good')===1&&/1 open fault/.test(await legend(p));}],
 ['good with failed pin',async p=>{await failOnePin(p);await status(p,'Q232','Good');const warned=/1 pin of Q232 has a failed test/.test(await warning(p).innerText({timeout:3000}));await save(p);
  return warned&&await count(p,'is-suspect')===1&&await p.locator('#partMarks .is-place.is-good').count()===0&&/Good \u00b7 1 pin failed/.test(await chip(p,'Q232'));}],
 ['bad unchanged',async p=>{await status(p,'Q231','Bad');const quiet=await warning(p).count()===0;await save(p);return quiet&&await count(p,'is-bad')===1&&(await chip(p,'Q231')).trim()==='\u00d7 Bad';}],
 ['switch off',async p=>{await section(p,'parts');await p.locator('.record-item:visible',{hasText:'Q232'}).locator('.test-open').click();await p.locator('#showVerified').click();
  const none=await p.locator('#partMarks .part-mark').count()===0&&await p.locator('.part-legend').isHidden();await p.locator('#showVerified').click();return none;}],
 ['back after test',async p=>{
  const view=()=>p.evaluate(()=>[side,...[vb.x,vb.y,vb.w,vb.h].map(Math.round)].join());
  await section(p,'parts');await inTab(p,'Test the pins of an IC');await p.getByLabel('Search the ICs').fill('U12');await p.locator('.ic-choice',{hasText:'U12'}).first().click();await p.locator('.ic-body .is-primary').first().waitFor();await p.waitForTimeout(800);
  const was=await view();await p.locator('.ic-body .is-primary').first().click();await p.locator('.test-run b').waitFor();await p.waitForTimeout(800);
  await p.evaluate(()=>{vb={...vb,x:vb.x+900,y:vb.y+600};setViewBox();});await p.getByRole('button',{name:'Stop and save'}).click();await p.waitForTimeout(800);return await view()===was;}],
];
(async()=>{
 const browser=await chromium.launch(),results={};
 console.log('Chromium '+browser.version());
 for(const [version,dir] of [['new',newDir],['comparison',oldDir]]){
  const context=await browser.newContext({viewport:{width:1360,height:850}}),page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve(dir,'index.html')).href+'?board=a600-rev2a');await waitForApp(page,60000);page.setDefaultTimeout(8000);
  let ready=true;
  try{await page.locator('#projects').click();await press(page,'New project');await win(page).locator('input').fill('Walk 375');await page.keyboard.press('Enter');await closed(page);await page.locator('#projectTab').click();}
  catch(error){ready=false;console.log(version,'has no repair projects:',error.message.split('\n')[0]);}
  for(const [id,wanted] of CHECKS){
   let result='Fail';
   if(ready)try{result=await wanted(page)&&!errors.length?'Pass':'Fail';if(shots)await page.screenshot({path:path.join(shots,version+' '+id+'.png')});}
   catch(error){result='Fail ('+error.message.split('\n')[0]+')';await page.keyboard.press('Escape');}
   console.log(`${version.padEnd(10)} ${id.padEnd(21)} ${result}`);(results[id]??={})[version]=result;
  }
  await context.close();
 }
 await browser.close();
 if(!Object.values(results).every(r=>r.new==='Pass'))process.exit(1);
})().catch(error=>{console.error(error.message);process.exit(1);});
