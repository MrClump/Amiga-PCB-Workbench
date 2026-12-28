'use strict';
// Issue #293: the board menu as a grid of pictures, opened from disk with no network.
// - With a mouse, the menu opens as a grid in registry order, with the current board marked and every
//   picture loaded in the PCB colour in use; a change of colour changes the pictures.
// - A click or Enter on a board opens it; arrow keys move; Escape and a press outside close the grid,
//   and the board's keyboard shortcuts do not act while it is open. A press outside selects nothing.
// - A tablet gets the grid too, by touch, and it stays open when the tablet is turned. A phone, held upright
//   or sideways, and a narrow window keep the browser's list; a phone asking for the desktop site does not.
//   An emulated tablet has no list of its own to show, so this checks that the tap it would open on is prevented.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,chooseColour,resizeWindow,viewDrawn}=require('./ui_helpers.js');
const address=pathToFileURL(path.resolve('index.html')).href;

const grid=page=>page.locator('#boardMenu');
const item=(page,id)=>page.locator(`#boardMenu [data-board="${id}"]`);
const focused=page=>page.evaluate(()=>document.activeElement.dataset.board||document.activeElement.id);
async function pictures(page,colour){
 await page.waitForFunction(()=>[...document.querySelectorAll('#boardMenu img')].every(img=>img.complete&&img.naturalWidth));
 const sources=await page.locator('#boardMenu img').evaluateAll(all=>all.map(img=>img.getAttribute('src')));
 assert.ok(sources.every(src=>src.startsWith(`assets/boards/${colour}/`)),colour+' pictures: '+sources[0]);
}

// What real devices say they are. The page can tell a phone from a tablet only by this.
const AGENTS={
 iPad:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
 iPadMobileSite:'Mozilla/5.0 (iPad; CPU OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
 androidTablet:'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
 firefoxTablet:'Mozilla/5.0 (Android 14; Tablet; rv:140.0) Gecko/140.0 Firefox/140.0',
 iPhone:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1',
 androidPhone:'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
 firefoxPhone:'Mozilla/5.0 (Android 14; Mobile; rv:140.0) Gecko/140.0 Firefox/140.0',
 phoneDesktopSite:'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36',
};
const PHONES=['iPhone','androidPhone','firefoxPhone'];
// Where to press a pad at the left edge of the Amiga 500, clear of the open grid. The grid's backdrop is over it, so
// that is out of the way for a moment. One known pad, because a search is very slow in Firefox with SVG drawing.
const PAD='click_TOP_3074';
const padOutside=page=>page.evaluate(id=>{
 const backdrop=document.querySelector('.board-menu-backdrop'),was=backdrop.hidden;
 backdrop.hidden=true;try{return testArt.reach(id);}finally{backdrop.hidden=was;}
},PAD);
const selection=page=>page.locator('#selectedInfo').innerText();
// With the grid shut, the same press selects the pad. Then it is cleared: its pulse makes the rest of the test very
// slow in Firefox with SVG drawing.
async function selectedThenCleared(page,nothing){
 await page.waitForFunction(before=>document.getElementById('selectedInfo').innerText!==before,nothing);
 await page.keyboard.press('Escape');
 await page.waitForFunction(before=>document.getElementById('selectedInfo').innerText===before,nothing);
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
 const pad=await padOutside(page),nothing=await selection(page);assert.ok(pad,'a pad clear of the grid');
 await page.mouse.click(pad.x,pad.y);await grid(page).waitFor({state:'hidden'});
 assert.equal(await selection(page),nothing,'a press outside only closes the grid');
 await page.mouse.click(pad.x,pad.y);await selectedThenCleared(page,nothing);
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
async function touchPage(browser,errors,agent,viewport){
 const context=await boardContext(browser,{viewport,hasTouch:true,isMobile:true,userAgent:AGENTS[agent]});await context.setOffline(true);
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(address+'?board=a500-rev8a');await waitForApp(page);
 // Which presses on the menu reach the browser, and so could open its own list.
 await page.evaluate(()=>{window.presses=[];for(const type of ['touchend','mousedown'])window.addEventListener(type,event=>{if(event.target.id==='boardSelect')presses.push(type+(event.defaultPrevented?' prevented':''));});});
 return {context,page,select:page.locator('#boardSelect')};
}
async function tablet(browser,errors){
 const {context,page,select}=await touchPage(browser,errors,'iPad',{width:768,height:1024});
 for(const [name,agent] of Object.entries(AGENTS))assert.equal(await page.evaluate(agent=>PCBBoardMenu.isPhone(agent),agent),PHONES.includes(name),name);
 const ring=()=>page.evaluate(()=>getComputedStyle(document.activeElement).outlineStyle);
 await select.tap();await grid(page).waitFor();await pictures(page,'green');
 assert.deepEqual(await page.evaluate(()=>presses),['touchend prevented'],'the tap does not reach the browser');
 assert.equal(await page.locator('#boardMenu [data-board]').evaluateAll(all=>new Set(all.map(e=>e.offsetLeft)).size),4,'four across, held upright');
 assert.equal(await focused(page),'a500-rev8a');assert.equal(await ring(),'none','no focus ring after a tap');
 // Turned with the grid open, it stays open and inside the page.
 await resizeWindow(page,{width:1024,height:768});
 const box=await grid(page).boundingBox();assert.ok(box&&box.x>=0&&box.x+box.width<=1024&&box.y+box.height<=768,'turned: '+JSON.stringify(box));
 await viewDrawn(page);
 const pad=await padOutside(page),nothing=await selection(page);assert.ok(pad,'a pad clear of the grid');
 await page.touchscreen.tap(pad.x,pad.y);await grid(page).waitFor({state:'hidden'});
 assert.equal(await selection(page),nothing,'a tap outside only closes the grid');
 assert.notEqual(await focused(page),'boardSelect','the menu is not focused after a tap');
 await page.touchscreen.tap(pad.x,pad.y);await selectedThenCleared(page,nothing);
 // A finger scrolls the grid without choosing a board or moving the one behind.
 await resizeWindow(page,{width:1024,height:450});await viewDrawn(page);
 await select.tap();await grid(page).waitFor();const view=await page.evaluate(()=>testArt.viewText());
 const devtools=await context.newCDPSession(page);
 const finger=(type,y)=>devtools.send('Input.dispatchTouchEvent',{type,touchPoints:type==='touchEnd'?[]:[{x:500,y}]});
 await finger('touchStart',350);for(let y=340;y>=180;y-=10)await finger('touchMove',y);await finger('touchEnd');
 await page.waitForFunction(()=>document.getElementById('boardMenu').scrollTop>0);
 assert.ok(await grid(page).isVisible(),'the scroll chooses nothing');
 assert.equal(await page.evaluate(()=>testArt.viewText()),view,'the board does not move');
 // A keyboard brings back the ring, and Escape the focus.
 await page.keyboard.press('ArrowRight');assert.equal(await ring(),'solid');
 await page.keyboard.press('Escape');assert.equal(await focused(page),'boardSelect');
 await select.tap();await grid(page).waitFor();await resizeWindow(page,{width:650,height:900});await grid(page).waitFor({state:'hidden'});
 await resizeWindow(page,{width:1024,height:768});await select.tap();
 await Promise.all([page.waitForEvent('load'),item(page,'a600-rev2a').tap()]);
 await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a600-rev2a');
 await context.close();
}
async function opensGrid(browser,errors,agent,viewport){
 const {context,page,select}=await touchPage(browser,errors,agent,viewport);
 await select.tap();await grid(page).waitFor();await context.close();
}
async function phone(browser,errors){
 const {context,page,select}=await touchPage(browser,errors,'iPhone',{width:932,height:430});
 for(const viewport of [{width:932,height:430},{width:430,height:932}]){
  await resizeWindow(page,viewport);await page.evaluate(()=>{presses.length=0;});await select.tap();
  await page.waitForFunction(()=>presses.includes('mousedown'));
  assert.deepEqual(await page.evaluate(()=>presses),['touchend','mousedown'],'a phone keeps its own list, '+viewport.width+' wide');
  assert.equal(await grid(page).count(),0);
 }
 await context.close();
}
async function touch(browser,name,errors){
 // Firefox has no isMobile; a touch screen there cannot be emulated, so only Chromium checks this.
 if(name!=='chromium')return;
 await tablet(browser,errors);
 await phone(browser,errors);
 await opensGrid(browser,errors,'androidTablet',{width:800,height:1280});
 await opensGrid(browser,errors,'phoneDesktopSite',{width:980,height:2000});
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
