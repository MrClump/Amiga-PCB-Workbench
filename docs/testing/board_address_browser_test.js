'use strict';
// Issue #199: the board selector and the ?board= address option, opened from disk with no network.
// - With ?board= in the address, choosing another board opens it, and the address names the new board.
//   It stays after a reload, and so does the next choice.
// - Without ?board=, choosing a board works and adds nothing to the address.
// - An address that names a board opens that board, whichever was used last; an unknown name opens the
//   default board, and the selector works from there.
// - Other address options, such as ?benchmark, and the part after # are kept.
// Browsers with no storage always carry the board in the address: see accelerated_rendering_browser_test.js.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,switchBoard}=require('./ui_helpers.js');
const address=pathToFileURL(path.resolve('index.html')).href;

async function shows(page,board,options,where){
 const s=await page.evaluate(()=>({board:BOARD.manifest.id,selector:document.getElementById('boardSelect').value,storage:window.PCBStorage.describe().mode,
  options:[...new URLSearchParams(location.search)],hash:location.hash}));
 assert.notEqual(s.storage,'memory',where+': this test needs browser storage');
 assert.equal(s.board,board,where+': board');assert.equal(s.selector,board,where+': selector');
 assert.deepEqual(s.options,options,where+': address options');return s;
}
const open=async(page,rest)=>{await page.goto('about:blank');await page.goto(address+rest);await waitForApp(page,60000);};
const reload=async page=>{await page.reload();await waitForApp(page,60000);};
// Not switchBoard(): it waits for the chosen board, so the fault would show only as a timeout.
async function choose(page,id){
 await Promise.all([page.waitForEvent('load',{timeout:60000}),page.locator('#boardSelect').selectOption(id)]);
 await waitForApp(page,60000);
}

async function run(browser,errors){
 const context=await boardContext(browser,{viewport:{width:1300,height:900}});await context.setOffline(true);
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 // The reported case.
 await open(page,'?board=a1200-rev1d1');await shows(page,'a1200-rev1d1',[['board','a1200-rev1d1']],'opened with a board');
 await choose(page,'a500-rev8a');await shows(page,'a500-rev8a',[['board','a500-rev8a']],'another board chosen');
 await reload(page);await shows(page,'a500-rev8a',[['board','a500-rev8a']],'reloaded');
 await choose(page,'cd32-rev3');await shows(page,'cd32-rev3',[['board','cd32-rev3']],'a third board chosen');
 // Without the option: the last board used opens, and the address stays clean.
 await open(page,'');await shows(page,'cd32-rev3',[],'opened without a board');
 await switchBoard(page,'a600-rev2a');await shows(page,'a600-rev2a',[],'chosen without a board in the address');
 await reload(page);await shows(page,'a600-rev2a',[],'reloaded without a board in the address');
 // A link still wins over the last board used.
 await open(page,'?board=a500-rev8a');await shows(page,'a500-rev8a',[['board','a500-rev8a']],'a link to a board');
 // Other options and the part after # stay.
 await open(page,'?benchmark=other&board=a500-rev8a&more=1#place');await choose(page,'a600-rev2a');
 const s=await shows(page,'a600-rev2a',[['benchmark','other'],['board','a600-rev2a'],['more','1']],'other options');
 assert.equal(s.hash,'#place','the part after # is kept');await page.locator('#benchmark').waitFor();
 await open(page,'?benchmark');await choose(page,'a500-rev8a');await shows(page,'a500-rev8a',[['benchmark','']],'?benchmark alone');await page.locator('#benchmark').waitFor();
 // A name that is not a board.
 await open(page,'?board=not-a-board');const start=await page.evaluate(()=>BOARD.manifest.id);assert.equal(start,'a600-rev2a','an unknown name opens the default board');
 await choose(page,'a500-rev8a');await shows(page,'a500-rev8a',[['board','a500-rev8a']],'chosen after an unknown name');
 await context.close();
}
(async()=>{
 const wanted=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice(11).split(',').filter(Boolean);
 for(const name of wanted){
  if(!['chromium','firefox'].includes(name))throw new Error('Unknown browser: '+name);
  const browser=await playwright[name].launch({headless:true}),errors=[];
  try{await run(browser,errors);}finally{await browser.close();}
  assert.deepEqual(errors,[],name+': page errors');
  console.log('PASS Board selector and ?board= (#199) — '+name);
 }
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
