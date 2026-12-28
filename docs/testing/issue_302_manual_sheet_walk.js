'use strict';
// Issue #302 manual test sheet walk: grouped search results with a side to choose.
// It follows each check of the owner's sheet, in a fresh page opened from disk, on the new version and on the
// latest release, and prints one result per check and version. A pass means that version did what the sheet's
// expected column for it says. Three checks run at a time.
//
// Usage: node docs/testing/issue_302_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control runs only the new version's checks, on the release, to show that they tell the versions apart.
const assert=require('node:assert/strict');
const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_302_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};

const open=async(page,version,board)=>{await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+board);
 await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',board,{timeout:60000});};
const type=async(page,text)=>{await page.locator('#search').click();await page.locator('#search').fill(text);await page.waitForFunction(()=>document.getElementById('searchResults').childElementCount>0);};
const press=async(page,...keys)=>{for(const key of keys)await page.keyboard.press(key);};
const flat=text=>text.replace(/\s+/g,' ').trim();
// The new list.
const headings=page=>page.locator('.search-group').evaluateAll(all=>all.map(e=>`${e.children[1].textContent} ${e.children[2].textContent} ${e.getAttribute('aria-expanded')==='true'?'open':'closed'}`));
const rows=page=>page.locator('.search-row');
const row=(page,name,pin)=>rows(page).filter({hasText:new RegExp(`^${name} · pin ${pin}(?!\\d)`)});
const buttons=locator=>locator.locator('.search-side').allInnerTexts();
const heading=(page,name)=>page.locator(`.search-group[data-group="${name}"]`);
const lit=page=>page.locator('.search-side.is-active').allInnerTexts();
async function highlight(page,locator){const id=await locator.getAttribute('id');for(let i=0;i<80;i++){if((await page.locator('#search').getAttribute('aria-activedescendant'))===id)return;await page.keyboard.press('ArrowDown');}throw new Error('the highlight never reached the row');}
// The release's flat list.
const old=page=>page.locator('#searchResults [role=option]');
const oldTexts=async page=>(await old(page).allInnerTexts()).map(flat);
// What is selected: the pad and the side in view, as the page shows them.
const picked=page=>page.evaluate(()=>{const id=typeof selectedDot==='undefined'?null:selectedDot,p=id&&DOT_MAP.get(id);return p?`${p.name} ${String(p.pinInfo).split(' ')[0]} ${p.layer}`:'nothing';});
const shown=page=>page.locator('#sideToggle').getAttribute('data-side');
const openList=page=>page.locator('#searchResults').evaluate(e=>e.classList.contains('is-open'));

const checks=[
 // 1-3 are the owner's: a headless browser can run their steps but not judge how they look or feel.
 {id:1,board:'a600-rev2a',
  async branch(page){await type(page,'csync');assert.equal(await rows(page).count(),9);assert.equal(await page.locator('.search-group').count(),5);return 'steps run: 5 headings, 9 rows; the look is for the owner';}},
 {id:2,board:'a4000t-rev4',
  async branch(page){await type(page,'CN550');assert.deepEqual(await buttons(row(page,'CN550',35)),['Top','Inner 1','Inner 2','Bottom']);const fits=await page.locator('#searchResults').evaluate(e=>e.scrollWidth<=e.clientWidth);assert(fits);return 'steps run: four buttons, no sideways scroll; the look is for the owner';}},
 {id:3,board:'a600-rev2a',touch:true,
  async branch(page){await type(page,'csync');await heading(page,'ICs').tap();assert.equal(await rows(page).count(),4);await heading(page,'ICs').tap();await row(page,'CN9',10).locator('.search-text').tap();assert.equal(await picked(page),'nothing');await row(page,'CN9',10).locator('.search-side',{hasText:'Bottom'}).tap();assert.equal(await picked(page),'CN9 10 BOT');return 'emulated touch: a heading closed and opened, the row picked nothing, Bottom picked CN9 pin 10';}},
 {id:4,board:'a600-rev2a',
  async branch(page){await type(page,'csync');assert.deepEqual(await headings(page),['ICs 5 open','Connectors 1 open','Capacitors 1 open','Resistors 2 open','Vias 8 closed']);assert.equal(await rows(page).count(),9);return 'ICs 5, Connectors 1, Capacitors 1, Resistors 2 open; Vias 8 closed; 9 rows';},
  async release(page){await type(page,'csync');const all=await oldTexts(page);assert.equal(all.length,22);assert.equal(await page.locator('.search-group').count(),0);assert.equal(all.filter(t=>t.startsWith('Via ·')).length,16);return 'a flat list of 22, 16 of them vias';}},
 {id:5,board:'a600-rev2a',
  async branch(page){await type(page,'csync');assert.deepEqual(await buttons(row(page,'CN9',10)),['Top','Bottom']);await row(page,'CN9',10).locator('.search-text').click();assert.equal(await picked(page),'nothing');assert(await openList(page));
   await row(page,'CN9',10).locator('.search-side',{hasText:'Bottom'}).click();assert.equal(await picked(page),'CN9 10 BOT');assert.equal(await shown(page),'BOT');return 'the row picked nothing; Bottom picked CN9 pin 10 on the bottom';},
  async release(page){await type(page,'CN9');const all=(await oldTexts(page)).filter(t=>/^CN9 · \w+ · pin (pin ?)?10(?!\d)/.test(t));assert.equal(all.length,2,all.join(' | '));return 'CN9 pin 10 is listed twice, BOT and TOP';}},
 {id:6,board:'a600-rev2a',
  async branch(page){await type(page,'csync');assert.deepEqual(await buttons(row(page,'U4',35)),['Top']);await row(page,'U4',35).locator('.search-text').click();assert.equal(await picked(page),'U4 35 TOP');return 'a click on the row picked U4 pin 35';},
  async release(page){await type(page,'csync');await old(page).filter({hasText:/^U4 · TOP · pin 35/}).click();assert.equal(await picked(page),'U4 35 TOP');return 'a click on the result picked U4 pin 35';}},
 {id:7,board:'a600-rev2a',
  async branch(page){await type(page,'csync');await heading(page,'Vias').click();assert.equal(await rows(page).count(),17);const vias=rows(page).filter({hasText:/^Via /});assert.equal(await vias.count(),8);
   const texts=(await vias.allInnerTexts()).map(flat);assert(texts.every(t=>/_CSYNC(_B)? Top Bottom$/.test(t)),texts.join(' | '));await heading(page,'Vias').click();assert.equal(await rows(page).count(),9);return '8 via rows, each with its net, Top and Bottom; closed again';},
  async release(page){await type(page,'csync');assert.equal(await page.locator('.search-group').count(),0);assert.equal((await oldTexts(page)).filter(t=>t.startsWith('Via ·')).length,16);return 'no heading; 16 via results in the list';}},
 {id:8,board:'a600-rev2a',
  async branch(page){await type(page,'csync');await highlight(page,row(page,'CN9',10));assert.deepEqual(await lit(page),[]);await press(page,'Enter');assert.equal(await picked(page),'nothing');
   await press(page,'ArrowLeft');assert.deepEqual(await lit(page),['Top']);await press(page,'ArrowRight');assert.deepEqual(await lit(page),['Bottom']);await press(page,'Enter');assert.equal(await picked(page),'CN9 10 BOT');return 'Enter alone did nothing; ← Top, → Bottom, Enter picked the bottom';},
  async release(page){await type(page,'csync');await press(page,'ArrowDown','Enter');assert.notEqual(await picked(page),'nothing');return '↓ and Enter pick the first result';}},
 {id:9,board:'a600-rev2a',
  async branch(page){await type(page,'csync');await highlight(page,heading(page,'Vias'));const at=()=>heading(page,'Vias').getAttribute('aria-expanded');
   await press(page,'ArrowRight');assert.equal(await at(),'true');await press(page,'ArrowLeft');assert.equal(await at(),'false');await press(page,'Enter');assert.equal(await at(),'true');await press(page,'Enter');assert.equal(await at(),'false');return '→ opened, ← closed, Enter opened and closed';},
  async release(page){await type(page,'csync');assert.equal(await page.locator('.search-group').count(),0);return 'no headings';}},
 {id:10,board:'a600-rev2a',
  async branch(page){await type(page,'csyn');await heading(page,'Vias').click();await page.locator('#search').pressSequentially('c');assert.equal(await heading(page,'Vias').getAttribute('aria-expanded'),'true');
   await page.locator('#search').fill('');await type(page,'csync');assert.equal(await heading(page,'Vias').getAttribute('aria-expanded'),'false');return 'stayed open while typing; closed again after the box was emptied';},
  async release(page){await type(page,'csync');assert.equal(await page.locator('.search-group').count(),0);return 'no headings';}},
 {id:11,board:'a600-rev2a',
  async branch(page){await type(page,'#3615');assert.deepEqual(await headings(page),['Vias 1 closed']);await press(page,'Enter');assert.equal(await picked(page),'nothing');return 'Vias 1, closed; Enter picked nothing';},
  async release(page){await type(page,'#3615');assert.equal(await old(page).count(),2);await press(page,'Enter');assert.equal(await picked(page),'nothing');return '2 results; Enter picked nothing';}},
 {id:12,board:'a600-rev2a',
  async branch(page){await type(page,'cs_in');assert.equal(await rows(page).count(),1);await press(page,'Enter');assert.equal(await picked(page),'U12 10 TOP');return 'one row; Enter picked U12 pin 10';},
  async release(page){await type(page,'cs_in');assert.equal(await old(page).count(),1);await press(page,'Enter');assert.equal(await picked(page),'U12 10 TOP');return 'one result; Enter picked U12 pin 10';}},
 {id:13,board:'a4000t-rev4',
  async branch(page){await type(page,'CN550');const one=row(page,'CN550',35);assert.deepEqual(await buttons(one),['Top','Inner 1','Inner 2','Bottom']);await one.locator('.search-side',{hasText:'Inner 2'}).click();assert.equal(await picked(page),'CN550 35 IN2');assert.equal(await shown(page),'IN2');return 'four buttons; Inner 2 picked and shown';},
  async release(page){await type(page,'CN550');const all=(await oldTexts(page)).filter(t=>/^CN550 · \w+ · pin (pin ?)?35(?!\d)/.test(t));assert.equal(all.length,4,all.join(' | '));return 'pin 35 is listed four times';}},
 {id:14,board:'a4000t-rev4',
  async branch(page){const start=Date.now();await type(page,'ground');assert(await rows(page).count()>100);assert.equal(await heading(page,'Vias').getAttribute('aria-expanded'),'false');const ms=Date.now()-start;assert(ms<3000,ms+' ms');return `the list appeared in ${ms} ms, Vias closed`;},
  async release(page){const start=Date.now();await type(page,'ground');assert(await old(page).count()>100);return `the list appeared in ${Date.now()-start} ms`;}},
 {id:15,board:'a600-rev2a',
  async branch(page){await type(page,'csync');await row(page,'U4',35).locator('.search-text').click();const text=flat(await page.locator('.connection-card').first().innerText());assert(text.includes('_CSYNC'),text);return 'Connection details shows _CSYNC';},
  async release(page){await type(page,'csync');await old(page).filter({hasText:/^U4 · TOP · pin 35/}).click();const text=flat(await page.locator('.connection-card').first().innerText());assert(text.includes('_CSYNC'),text);return 'Connection details shows _CSYNC';}},
 {id:16,board:'a600-rev2a',
  async branch(page){await press(page,'?');const all=(await page.locator('#shortcutsSearch tr').allInnerTexts()).map(flat);assert.equal(all.length,4);assert(all[1].startsWith('← →'));return all[1];},
  async release(page){await press(page,'?');const all=await page.locator('#shortcutsSearch tr').allInnerTexts();assert.equal(all.length,3);return 'three search keys, no ← →';}}
];

(async()=>{
 const browser=await playwright.chromium.launch(),jobs=checks.flatMap(check=>(control||!check.release?['branch']:['branch','release']).map(version=>({check,version}))),lines=[];
 const work=async()=>{for(let job;(job=queue.shift());){
  const {check,version}=job,context=await browser.newContext({viewport:{width:1280,height:900},hasTouch:!!check.touch}),errors=[];let pass=true,detail;
  try{const page=await context.newPage();page.setDefaultTimeout(10000);page.on('pageerror',e=>errors.push(e.message));
   await open(page,version,check.board);
   detail=await check[version](page);if(errors.length){pass=false;detail+='; page errors: '+errors.join(' | ');}
  }catch(error){pass=false;detail='Error: '+String(error.message||error).split('\n')[0];}
  finally{await context.close();}
  lines[jobs.indexOf(job)]={pass,text:`check ${check.id} ${version} chromium ${browser.version()} ${pass?'Pass':'Fail'} — ${detail}`};
 }};
 const queue=[...jobs];
 try{await Promise.all([work(),work(),work()]);}finally{await browser.close();}
 for(const line of lines)console.log(line.text);
 const failures=lines.filter(l=>!l.pass).length;
 console.log(`${lines.length} results, ${failures} failed${control?' (control run: the release is in the new version\'s slot)':''}`);
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
