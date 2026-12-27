'use strict';
// Issue #293: the board menu as a grid of pictures, opened from disk with no network.
// - With a mouse, the menu opens as a grid in registry order, with the current board marked and every
//   picture loaded in the PCB colour in use; a change of colour changes the pictures.
// - A click or Enter on a board opens it; arrow keys move; Escape and a press outside close the grid,
//   and the board's keyboard shortcuts do not act while it is open.
// - On a touch screen, and in a narrow window, the grid stays out of the way of the browser's list.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,chooseColour,resizeWindow}=require('./ui_helpers.js');
const address=pathToFileURL(path.resolve('index.html')).href;

const grid=page=>page.locator('#boardMenu');
const item=(page,id)=>page.locator(`#boardMenu [data-board="${id}"]`);
const focused=page=>page.evaluate(()=>document.activeElement.dataset.board||document.activeElement.id);
async function pictures(page,colour){
 await page.waitForFunction(()=>[...document.querySelectorAll('#boardMenu img')].every(img=>img.complete&&img.naturalWidth));
 const sources=await page.locator('#boardMenu img').evaluateAll(all=>all.map(img=>img.getAttribute('src')));
 assert.ok(sources.every(src=>src.startsWith(`assets/boards/${colour}/`)),colour+' pictures: '+sources[0]);
}

async function desktop(browser,errors){
 const context=await boardContext(browser,{viewport:{width:1300,height:900}});await context.setOffline(true);
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(address+'?board=a500-rev8a');await waitForApp(page);
 const select=page.locator('#boardSelect');
 assert.equal(await page.locator('#boardMenu img[src]').count(),0,'no picture is loaded until the menu is opened');
 await select.click();await grid(page).waitFor();
 const shown=await page.locator('#boardMenu [data-board]').evaluateAll(all=>all.map(e=>e.dataset.board));
 assert.deepEqual(shown,await page.evaluate(()=>window.PCB_BOARD_REGISTRY.map(b=>b.id)),'every board, in order');
 assert.equal(await item(page,'a500-rev8a').getAttribute('aria-selected'),'true');
 assert.equal(await focused(page),'a500-rev8a','the current board has the focus');
 await pictures(page,'green');
 await page.keyboard.press('ArrowRight');assert.equal(await focused(page),'a600-rev2a');
 await page.keyboard.press('ArrowDown');assert.equal(await focused(page),'a2000-rev6a','a row down, same column');
 await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowLeft');assert.equal(await focused(page),'a500-rev8a');
 await page.keyboard.press('End');assert.equal(await focused(page),'reamiga-4000cr');
 const side=await page.locator('#sideToggle').getAttribute('title');
 await page.keyboard.press('f');await page.keyboard.press('?');
 assert.equal(await page.locator('#shortcutsDialog[open]').count(),0,'no board shortcut from the grid');
 assert.equal(await page.locator('#sideToggle').getAttribute('title'),side);
 await page.keyboard.press('Escape');await grid(page).waitFor({state:'hidden'});
 assert.equal(await focused(page),'boardSelect','Escape returns to the menu');
 await select.press('Enter');await grid(page).waitFor();
 await page.mouse.click(5,600);await grid(page).waitFor({state:'hidden'});
 await select.click();await item(page,'a500-rev8a').click();await grid(page).waitFor({state:'hidden'});
 assert.equal(await page.evaluate(()=>BOARD.manifest.id),'a500-rev8a','the current board does not reload');
 await chooseColour(page,'black');await select.click();await pictures(page,'black');
 await Promise.all([page.waitForEvent('load'),item(page,'a600-rev2a').click()]);
 await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a600-rev2a');await waitForApp(page);
 assert.equal(await select.inputValue(),'a600-rev2a');
 await select.click();await grid(page).waitFor();
 await resizeWindow(page,{width:600,height:900});await grid(page).waitFor({state:'hidden'});
 await select.press('ArrowDown');assert.equal(await grid(page).isVisible(),false,'a narrow window keeps the list');
 await context.close();
}
async function touch(browser,name,errors){
 // Firefox has no isMobile; a touch screen there cannot be emulated, so only Chromium checks this.
 if(name!=='chromium')return;
 const context=await boardContext(browser,{viewport:{width:1024,height:768},hasTouch:true,isMobile:true});await context.setOffline(true);
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(address+'?board=a500-rev8a');await waitForApp(page);
 await page.locator('#boardSelect').tap();
 assert.equal(await grid(page).isVisible(),false,'a tablet keeps the list');
 assert.equal(await page.locator('#boardMenu img[src]').count(),0);
 await context.close();
}
(async()=>{
 const wanted=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice(11).split(',').filter(Boolean);
 for(const name of wanted){
  if(!['chromium','firefox'].includes(name))throw new Error('Unknown browser: '+name);
  const browser=await playwright[name].launch({headless:true}),errors=[];
  try{await desktop(browser,errors);await touch(browser,name,errors);assert.deepEqual(errors,[],name+': page errors');}
  finally{await browser.close();}
  console.log(JSON.stringify({status:'PASS',browser:name}));
 }
})().catch(error=>{console.error(error);process.exit(1);});
