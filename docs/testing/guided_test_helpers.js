'use strict';
// What the browser tests of the guided continuity test share (issue #283): opening the app from disk, a project, and what
// the test in the panel and the project has. Used by guided_test_browser_test.js, guided_supply_browser_test.js,
// show_verified_browser_test.js and test_list_browser_test.js.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,sendClick,showSide}=require('./ui_helpers.js');
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}
const equal=(got,wanted,message)=>assert(JSON.stringify(got)===JSON.stringify(wanted),message,{got,wanted});

async function openPage(browser,root,board,{drawing,...options}={}){
 const context=await boardContext(browser,{viewport:{width:1280,height:800},reducedMotion:'reduce',...options},drawing),page=await context.newPage(),errors=[];
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(pathToFileURL(path.join(root,'index.html')).href+'?board='+board,{waitUntil:'load'});await waitForApp(page,90000);
 return {context,page,errors};
}
async function done({context,errors}){assert(!errors.length,'page errors: '+errors.join('; '));await context.close();}
async function project(page,name='No green'){
 await page.locator('#projects').click();await page.locator('#projectsDialog').getByRole('button',{name:'New project',exact:true}).click();
 await page.locator('#projectsDialog input').fill(name);await page.keyboard.press('Enter');await page.locator('#projectsDialog').waitFor({state:'hidden'});
 await page.locator('#connectionTab').click();
}
// Puts tests in the open project as if they had been saved, and loads the page again. In the page, make(rules, nets) gives
// what js/continuity.js would save; nets are the ordinary ones, each as a list with one pad for each pin.
async function seed(page,make){
 const made=await page.evaluate(async make=>{
  const rules=PCBContinuity.create(BOARD),nets=new Map();for(const {id} of BOARD.pads){const net=rules.netOf(id);if(net&&!net.large&&net.pins.size>1)nets.set(net.id,net);}
  let at=Date.parse('2026-12-20T10:00:00Z');const lists=[...nets.values()].map(net=>[...net.pins.values()].map(ids=>ids[0]));
  const tests=(0,eval)('('+make+')')(rules,lists).map((test,n)=>({id:'seed'+n,name:null,note:'',testedAt:new Date(at+=60000).toISOString(),withdrawnAt:null,ic:null,...test}));
  const record=(await PCBStorage.getAll('projects')).find(one=>one.kind==='repairProject');await PCBStorage.saveProject(record,{tests:PCBBackupFormat.storedParts(record,tests)});return tests;
 },make.toString());
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);await page.locator('.project-name b',{hasText:'No green'}).waitFor();return made;
}
const select=(page,id)=>page.evaluate(id=>{if(selectedDot!==id){clearTrace();selectDot(id,false);}},id);
// A second press within 400 ms of the last one being drawn is taken for a double click, so each one waits until that time has passed.
const settle=async page=>{const after=await page.evaluate(()=>new Promise(drawn=>requestAnimationFrame(()=>setTimeout(()=>drawn(performance.now()+410)))));await page.waitForFunction(time=>performance.now()>time,after);};
const press=async(page,name)=>{await page.locator('.test-box').getByRole('button',{name}).click();await settle(page);};
// Clicks a pad on the board, with the board turned over first if the pad is on the other side.
const clickPad=async(page,id)=>{await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),id));await sendClick(page,id);await settle(page);};
// Saves the test: with Save test once nothing is left to test, and with the link under the map before that.
const save=page=>page.locator('#testSave:visible,#testSavePart:visible').click();
const next=page=>page.evaluate(()=>document.querySelector('.test-next').classList.contains('is-done')?null:document.querySelector('.test-next-name b').textContent);
const progress=page=>page.locator('.test-progress').textContent();
const held=page=>page.locator('#testFirstPad option:checked').textContent();
const saved=page=>page.waitForFunction(()=>document.querySelector('.project-state').textContent==='Saved');
const kept=async page=>{await saved(page);return page.evaluate(async()=>{const {unsavedTests=[],probes=[]}=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');return {unsavedTests,probes};});};
const stored=async page=>{await saved(page);return page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).map(({scope,result,padIds,note})=>({scope,result,padIds,note})));};
const key=async(page,name)=>{await page.keyboard.press(name);await settle(page);};
const message=(page,text)=>page.locator('#boardMessage',{hasText:text}).waitFor();
const begin=async page=>{await page.locator('#testBegin').click();await settle(page);};
// How far, in pixels, the middle of a mark is from the middle of its pad, as the viewer places it.
async function markOffset(page,kind,id){
 return page.evaluate(([kind,id])=>{
  const shape=document.querySelector('#testMarks .test-mark.is-'+kind+'>[stroke-width]:not(.test-halo)').getBoundingClientRect(),b=viewBounds(artworkBounds(artworkElement(id))),r=document.querySelector('.boardarea').getBoundingClientRect(),s=viewScale(vb,r);
  return Math.hypot(shape.x+shape.width/2-(r.x+r.width/2+(b.x-vb.x-vb.w/2)*s),shape.y+shape.height/2-(r.y+r.height/2+(b.y-vb.y-vb.h/2)*s));
 },[kind,id]);
}

// A picture of the board alone, without what lies over it. The app's policy blocks the style option of screenshot(), without
// a word, so the rule goes in as a style sheet object, which it allows.
const boardPicture=async page=>{
 const only=on=>page.evaluate(on=>{const own=new CSSStyleSheet();if(on)own.replaceSync('.boardarea>:not(#svgHost){visibility:hidden!important}');document.adoptedStyleSheets=[own];},on);
 await only(true);assert(await page.locator('.boardarea>:not(#svgHost)').evaluateAll(all=>all.length>0&&all.every(el=>getComputedStyle(el).visibility==='hidden')),'nothing lies over the board');
 try{return await page.locator('.boardarea').screenshot();}finally{await only(false);}
};
module.exports={boardPicture,assert,equal,openPage,done,project,seed,select,settle,press,clickPad,next,progress,held,saved,kept,stored,key,message,begin,save,markOffset};
