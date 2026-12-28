'use strict';
// Issue #302, in a real browser with index.html opened from disk: search results are one row per pin
// under headings that open and close.
// - Parts are grouped by type, open; every via is in one group, closed until opened.
// - A pin with more than one side is picked only from a side button, with a mouse or a finger, or with
//   ← → and Enter; a row with one side picks from anywhere on it, and Enter alone picks it.
// - Headings open and close with a click, Enter and ← →, stay as left while typing, and are reset
//   when the search box is emptied.
// - A board with inner layers gives a pin a button for each of its four layers.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,switchBoard}=require('./ui_helpers.js');

const selected=page=>page.evaluate(()=>typeof selectedDot==='undefined'?null:selectedDot);
const open=page=>page.locator('#searchResults').evaluate(e=>e.classList.contains('is-open'));
const headings=page=>page.locator('.search-group').evaluateAll(all=>all.map(e=>`${e.getAttribute('aria-expanded')==='true'?'open':'closed'} ${e.children[1].textContent} ${e.children[2].textContent}`));
const row=(page,name,pin)=>page.locator('.search-row').filter({hasText:new RegExp(`^${name} · pin ${pin}(?!\\d)`)});
const lit=page=>page.locator('.search-side.is-active').allInnerTexts();
const record=(page,id)=>page.evaluate(id=>{const p=DOT_MAP.get(id);return p&&{name:p.name,layer:p.layer,pin:String(p.pinInfo).split(' ')[0]};},id);
async function search(page,text){await page.locator('#search').fill(text);}
const press=async(page,...keys)=>{for(const key of keys)await page.keyboard.press(key);};
// ↓ until the highlight is on the element.
async function highlight(page,locator){
 const id=await locator.getAttribute('id');
 for(let i=0;i<80;i++){
  if((await page.locator('#search').getAttribute('aria-activedescendant'))===id)return;
  await page.keyboard.press('ArrowDown');
 }
 assert.fail(`the highlight never reached ${id}`);
}

async function start(browser,options){
 const context=await boardContext(browser,options),page=await context.newPage(),errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto(pathToFileURL(path.resolve('index.html')).href);
 await waitForApp(page,60000);
 await switchBoard(page,'a600-rev2a');
 return {context,page,errors};
}

async function run(browserName){
 const browser=await playwright[browserName].launch({headless:true});
 try{
  const {page,errors}=await start(browser,{viewport:{width:1440,height:900}});
  await page.locator('#search').click();await search(page,'csync');
  const atFirst=['open ICs 5','open Connectors 1','open Capacitors 1','open Resistors 2','closed Vias 8'];
  assert.deepEqual(await headings(page),atFirst);
  assert.equal(await page.locator('.search-row').count(),9,'the rows of a closed group must not be shown');

  // Two sides: the row itself picks nothing; its buttons do.
  await row(page,'CN9',10).locator('.search-text').click();
  assert.equal(await selected(page),null,'a click on a row with two sides must pick nothing');
  assert.equal(await open(page),true);
  assert.deepEqual(await row(page,'CN9',10).locator('.search-side').allInnerTexts(),['Top','Bottom']);
  await row(page,'CN9',10).locator('.search-side',{hasText:'Bottom'}).click();
  assert.deepEqual(await record(page,await selected(page)),{name:'CN9',layer:'BOT',pin:'10'});
  assert.equal(await page.locator('#sideToggle').getAttribute('data-side'),'BOT');
  assert.equal(await open(page),false,'the results must close after a pick');
  // One side: anywhere on the row picks it.
  await page.locator('#search').click();
  await row(page,'U4',35).locator('.search-text').click();
  assert.deepEqual(await record(page,await selected(page)),{name:'U4',layer:'TOP',pin:'35'});

  // Headings, by click: the vias open together, each row with its net, and stay open while typing.
  await page.locator('#search').click();
  const vias=page.locator('.search-group[data-group="Vias"]');
  await vias.click();
  assert.equal(await page.locator('.search-row').count(),17);
  assert.equal(await page.evaluate(()=>document.activeElement.id),'search','the cursor must stay in the search box');
  const viaRow=page.locator('.search-row').filter({hasText:/^Via /}).first();
  assert.match(await viaRow.innerText(),/_CSYNC/);
  assert.deepEqual(await viaRow.locator('.search-side').allInnerTexts(),['Top','Bottom']);
  await search(page,'csyn');
  assert.equal(await vias.getAttribute('aria-expanded'),'true','an opened group must stay open while typing');
  await search(page,'');await search(page,'csync');
  assert.deepEqual(await headings(page),atFirst,'emptying the box must reset the groups');

  // Headings, by keyboard.
  await highlight(page,vias);
  await press(page,'ArrowRight');assert.equal(await vias.getAttribute('aria-expanded'),'true','→ must open a group');
  await press(page,'ArrowLeft');assert.equal(await vias.getAttribute('aria-expanded'),'false','← must close a group');
  await press(page,'Enter');assert.equal(await vias.getAttribute('aria-expanded'),'true','Enter must open a group');
  await press(page,'Enter');assert.equal(await vias.getAttribute('aria-expanded'),'false','Enter must close a group');
  assert.equal(await page.locator('#search').getAttribute('aria-activedescendant'),await vias.getAttribute('id'));

  // A side is chosen with ← →; Enter alone picks nothing.
  await search(page,'csync');
  const before=await selected(page);
  await highlight(page,row(page,'CN9',10));
  assert.deepEqual(await lit(page),[],'no side of two may be chosen for the user');
  await press(page,'Enter');
  assert.equal(await selected(page),before);assert.equal(await open(page),true);
  await press(page,'ArrowRight');assert.deepEqual(await lit(page),['Bottom']);
  await press(page,'ArrowLeft');assert.deepEqual(await lit(page),['Top']);
  // Past the Capacitors heading to its row, and back.
  await press(page,'ArrowDown','ArrowDown');
  assert.deepEqual(await lit(page),['Bottom'],'a row with one side shows it chosen');
  await press(page,'ArrowUp','ArrowUp');assert.deepEqual(await lit(page),[],'the choice must not be remembered from row to row');
  await press(page,'ArrowLeft','Enter');
  assert.deepEqual(await record(page,await selected(page)),{name:'CN9',layer:'TOP',pin:'10'});

  // An only result: picked by Enter when it has one side, and not when it has two, even under Vias.
  await page.locator('#search').click();
  const via=await page.evaluate(()=>PCB_BOARD.pads.find(p=>p.name==='Via'&&p.signal==='_CSYNC').value);
  await search(page,via);
  assert.deepEqual(await headings(page),['closed Vias 1']);
  const kept=await selected(page);
  await press(page,'Enter');
  assert.equal(await selected(page),kept,'Enter must not choose a side of the only result');
  await highlight(page,vias);await press(page,'Enter','ArrowDown','ArrowRight','Enter');
  assert.equal((await record(page,await selected(page))).layer,'BOT');
  assert.equal(errors.length,0,errors.join('\n'));

  // A board with inner layers: a through pin has four sides.
  await switchBoard(page,'reamiga-4000cr');
  await page.locator('#search').click();await search(page,'CN175');
  const wide=page.locator('.search-row.is-wide').first();
  assert.deepEqual(await wide.locator('.search-side').allInnerTexts(),['Top','Inner 1','Inner 2','Bottom']);
  const fits=await wide.evaluate(el=>{const box=document.getElementById('searchResults');return box.scrollWidth<=box.clientWidth&&[...el.querySelectorAll('button')].every(b=>b.getBoundingClientRect().right<=box.getBoundingClientRect().right);});
  assert(fits,'the four side buttons must fit the list');
  await wide.locator('.search-side',{hasText:'Inner 2'}).click();
  assert.equal((await record(page,await selected(page))).layer,'IN2');
  assert.equal(await page.locator('#sideToggle').getAttribute('data-side'),'IN2');
  assert.equal(errors.length,0,errors.join('\n'));
  await page.context().close();

  // A finger, on a phone.
  const phone=await start(browser,{viewport:{width:390,height:780},hasTouch:true});
  await phone.page.locator('#search').tap();await search(phone.page,'csync');
  await row(phone.page,'CN9',10).locator('.search-text').tap();
  assert.equal(await selected(phone.page),null);
  const button=row(phone.page,'CN9',10).locator('.search-side',{hasText:'Top'});
  await button.tap();
  assert.deepEqual(await record(phone.page,await selected(phone.page)),{name:'CN9',layer:'TOP',pin:'10'});
  assert.equal(phone.errors.length,0,phone.errors.join('\n'));
 }finally{await browser.close();}
 console.log(`PASS Grouped search results (issue #302): ${browserName}`);
}

(async()=>{
 const browsers=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium').slice('--browsers='.length).split(',');
 for(const name of browsers)await run(name);
})().catch(error=>{console.error(error);process.exit(1);});
