'use strict';
// Issues #93 and #124: search-result keyboard navigation and Loupe's keyboard shortcuts, in a real
// browser, with index.html opened from disk.
// - Search: ↓/↑ move a highlight while the cursor stays in the search box; the highlight scrolls
//   into view in a long list; Enter picks the highlighted result, or the only result, as a click
//   does; with several results and none highlighted Enter does nothing; "No matching…" is not a
//   result; after a pick the cursor leaves the search box and the text stays.
// - Shortcuts: Space, F, + (and =), −, Esc, / and ?; Space does not scroll the page; no shortcut
//   while the search box or a drop-down menu has the cursor, or with Ctrl, Alt or Cmd held; on a
//   focused button Space presses that button only; Esc in the Settings menu only closes the menu.
// - The Keyboard shortcuts panel opens from the Settings menu and from ?, lists every shortcut,
//   closes with Esc, its close button or a click outside, and returns focus.
// - Tooltips name their keys; accessible names are unchanged.
// Issue #230, with the device's touch screen and main pointer set by the test: Settings offers Keyboard
// shortcuts without a touch screen, Touch controls on a touch device, and both once a real key is pressed
// or with a mouse as the main pointer. Typing in the search box does not count. The Touch controls panel
// opens, lists its gestures, ignores board keys, closes each way and returns focus.
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');

const viewBox=page=>page.evaluate(()=>testArt.viewText());
const activeId=page=>page.evaluate(()=>document.activeElement?.id||document.activeElement?.tagName||'');
const selectedDot=page=>page.evaluate(()=>typeof selectedDot==='undefined'?null:selectedDot);
const resultsOpen=page=>page.locator('#searchResults').evaluate(e=>e.classList.contains('is-open'));
// A query that matches exactly `want` pads by the same fields Loupe searches (showSearchResults).
async function queryWithCount(page,test){
 return page.evaluate(test=>{
  const fields=r=>[r.name,r.value,r.pinInfo,r.signal,r.signalLabel,r.traceId].join(' ').toLowerCase();
  const all=window.PCB_BOARD.pads.map(fields),counts=new Map();
  for(const r of window.PCB_BOARD.pads){const q=String(r.traceId||'').toLowerCase();if(q.length>=4&&!counts.has(q))counts.set(q,0);}
  for(const q of counts.keys())counts.set(q,all.filter(f=>f.includes(q)).length);
  const ok=test==='one'?(n=>n===1):test==='few'?(n=>n>=3&&n<=8):(n=>n>=60);
  for(const [q,n] of counts)if(ok(n))return {q,n};
  return null;
 },test);
}
async function typeSearch(page,text){await page.locator('#search').fill(text);await page.waitForFunction(()=>document.getElementById('searchResults').childElementCount>0);}

async function run(browserName){
 const browser=await playwright[browserName].launch({headless:true});
 try{
 const page=await(await boardContext(browser,{viewport:{width:1440,height:900}})).newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(pathToFileURL(path.resolve('index.html')).href);
 await waitForApp(page,60000);
 // The CD32 Rev 3 has Top and Bottom sides and long search lists.
 await switchBoard(page,'cd32-rev3');

 // Tooltips name their keys; accessible names are unchanged.
 assert.equal(await page.locator('#fit').getAttribute('title'),'Fit board (F)');
 assert.equal(await page.locator('#zoomIn').getAttribute('title'),'Zoom in (+)');
 assert.equal(await page.locator('#zoomOut').getAttribute('title'),'Zoom out (−)');
 assert.equal(await page.locator('#clearTrace').getAttribute('title'),'Clear selection (Esc)');
 assert.equal(await page.locator('#fit').getAttribute('aria-label'),'Fit board');
 await showSide(page,'TOP');
 assert.equal(await page.locator('#sideToggle').getAttribute('title'),'Top view (switch side: Space)');
 assert.equal(await page.locator('#sideToggle').getAttribute('aria-label'),'Top view (switch side)');
 assert.equal(await page.locator('#sideToggle').getAttribute('aria-keyshortcuts'),'Space');
 assert.match(await page.locator('#search').getAttribute('placeholder'),/\(\/\)$/);

 // --- Search (#93) ---
 const few=await queryWithCount(page,'few');assert(few,'no query with 3–8 results on this board');
 await page.locator('#search').click();await typeSearch(page,few.q);
 assert.equal(await page.locator('#searchResults button[data-dot]').count(),few.n);
 // Several results, none highlighted: Enter does nothing.
 await page.keyboard.press('Enter');
 assert.equal(await resultsOpen(page),true,'Enter with several results and none highlighted must leave the results open');
 assert.equal(await selectedDot(page),null,'Enter with several results and none highlighted must select nothing');
 // ↓ highlights the first result; the cursor stays in the search box.
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowDown');
 assert.equal(await activeId(page),'search','the cursor must stay in the search box while arrowing');
 assert.equal(await page.locator('#search').getAttribute('aria-activedescendant'),'searchResult-1');
 assert.equal(await page.locator('#searchResult-1').getAttribute('aria-selected'),'true');
 assert.equal(await page.locator('#searchResults .is-active').count(),1);
 assert.equal(await page.locator('#search').inputValue(),few.q,'arrow keys must not change the search text');
 // ↑ stops at the first result, ↓ at the last.
 for(let i=0;i<few.n+2;i++)await page.keyboard.press('ArrowUp');
 assert.equal(await page.locator('#search').getAttribute('aria-activedescendant'),'searchResult-0');
 for(let i=0;i<few.n+2;i++)await page.keyboard.press('ArrowDown');
 assert.equal(await page.locator('#search').getAttribute('aria-activedescendant'),`searchResult-${few.n-1}`);
 // Enter picks the highlighted result, as a click does.
 const wanted=await page.locator(`#searchResult-${few.n-1}`).getAttribute('data-dot');
 await page.keyboard.press('Enter');
 assert.equal(await selectedDot(page),wanted,'Enter must select the highlighted result');
 assert.equal(await resultsOpen(page),false,'the results must close after a pick');
 assert.notEqual(await activeId(page),'search','the cursor must leave the search box after a pick');
 assert.equal(await page.locator('#search').inputValue(),few.q,'the search text must stay after a pick');
 assert.equal(await page.locator('#search').getAttribute('aria-expanded'),'false');

 // A single result: Enter picks it without arrowing.
 const one=await queryWithCount(page,'one');assert(one,'no query with exactly one result on this board');
 await page.keyboard.press('/');
 assert.equal(await activeId(page),'search','/ must move the cursor to the search box');
 assert.equal(await page.locator('#search').inputValue(),few.q,'/ must not type into the search box');
 await typeSearch(page,one.q);
 const only=await page.locator('#searchResults button[data-dot]').getAttribute('data-dot');
 await page.keyboard.press('Enter');
 assert.equal(await selectedDot(page),only,'Enter must select the only result');
 // A click picks too, and also leaves the search box.
 await page.locator('#search').click();await typeSearch(page,few.q);
 const clicked=await page.locator('#searchResult-0').getAttribute('data-dot');
 await page.locator('#searchResult-0').click();
 assert.equal(await selectedDot(page),clicked);
 // "No matching…" is not a result: arrows and Enter do nothing.
 await page.locator('#search').click();await typeSearch(page,'zzqqxx-no-such-thing');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
 assert.equal(await page.locator('#search').getAttribute('aria-activedescendant'),null);
 assert.equal(await selectedDot(page),clicked,'Enter on "No matching…" must not change the selection');
 // Esc closes the results; Enter then picks nothing; ↓ reopens them.
 await typeSearch(page,one.q);await page.keyboard.press('Escape');
 assert.equal(await resultsOpen(page),false);
 assert.equal(await page.locator('#search').inputValue(),one.q,'Esc must not clear the search text');
 await page.keyboard.press('Enter');assert.equal(await selectedDot(page),clicked,'Enter on closed results must do nothing');
 await page.keyboard.press('ArrowDown');assert.equal(await resultsOpen(page),true,'↓ must reopen closed results');
 await page.keyboard.press('Escape');
 // Typing in the search box: letters and Space type, they do not act on the board.
 const box0=await viewBox(page),side0=await page.locator('#sideToggle').getAttribute('data-side');
 await page.locator('#search').fill('');await page.keyboard.type('f +- ?/');
 assert.equal(await page.locator('#search').inputValue(),'f +- ?/');
 assert.equal(await viewBox(page),box0,'keys typed in the search box must not zoom or fit');
 assert.equal(await page.locator('#sideToggle').getAttribute('data-side'),side0,'Space typed in the search box must not switch side');
 assert.equal(await page.locator('#shortcutsDialog').evaluate(d=>d.open),false);
 await page.keyboard.press('Escape');

 // Long list: the highlight scrolls into view.
 const many=await queryWithCount(page,'many');assert(many,'no query with 60 or more results on this board');
 await page.locator('#search').click();await typeSearch(page,many.q);
 for(let i=0;i<40;i++)await page.keyboard.press('ArrowDown');
 const inView=await page.evaluate(()=>{const box=document.getElementById('searchResults').getBoundingClientRect(),r=document.getElementById('searchResult-39').getBoundingClientRect();return r.top>=box.top-1&&r.bottom<=box.bottom+1;});
 assert.equal(inView,true,'the highlighted result must be scrolled into view');
 await page.keyboard.press('Escape');await page.locator('#search').evaluate(e=>e.blur());

 // --- Board shortcuts (#124) ---
 await page.evaluate(()=>document.activeElement?.blur());
 const scrollBefore=await page.evaluate(()=>[window.scrollY,document.scrollingElement.scrollTop]);
 await showSide(page,'TOP');await page.evaluate(()=>document.activeElement?.blur());
 await page.keyboard.press('Space');
 assert.equal(await page.locator('#sideToggle').getAttribute('data-side'),'BOT','Space must switch to the bottom');
 assert.deepEqual(await page.evaluate(()=>[window.scrollY,document.scrollingElement.scrollTop]),scrollBefore,'Space must not scroll the page');
 await page.keyboard.press('Space');
 assert.equal(await page.locator('#sideToggle').getAttribute('data-side'),'TOP','Space must switch back to the top');
 const fitted=await (async()=>{await page.locator('#fit').click();await page.evaluate(()=>document.activeElement?.blur());return viewBox(page);})();
 await page.keyboard.press('+');const zoomedIn=await viewBox(page);
 assert.notEqual(zoomedIn,fitted,'+ must zoom in');
 assert(Number(zoomedIn.split(' ')[2])<Number(fitted.split(' ')[2]),'+ must make the view narrower');
 await page.keyboard.press('=');assert(Number((await viewBox(page)).split(' ')[2])<Number(zoomedIn.split(' ')[2]),'= must also zoom in');
 await page.keyboard.press('-');await page.keyboard.press('-');
 assert(Number((await viewBox(page)).split(' ')[2])>Number(zoomedIn.split(' ')[2]),'- must zoom out');
 await page.keyboard.press('f');assert.equal(await viewBox(page),fitted,'F must fit the board');
 await page.keyboard.press('+');await page.keyboard.press('Shift+F');assert.equal(await viewBox(page),fitted,'Shift+F must fit the board too');
 // Ctrl, Alt or Cmd held: no shortcut (Ctrl/Cmd + and − belong to the browser's own zoom).
 await page.keyboard.press('Alt+f');assert.equal(await viewBox(page),fitted,'Alt+F must not act on the board');
 // On a focused button, letters still work and Space presses that button only.
 await page.locator('#zoomIn').focus();await page.keyboard.press('f');
 assert.equal(await viewBox(page),fitted,'F must work while a toolbar button has focus');
 await page.keyboard.press('Space');
 assert.equal(await page.locator('#sideToggle').getAttribute('data-side'),'TOP','Space on a focused button must not switch side');
 assert(Number((await viewBox(page)).split(' ')[2])<Number(fitted.split(' ')[2]),'Space on the focused Zoom in button must press it');
 // A drop-down menu with focus: no shortcut.
 await page.locator('#pcbColour').focus();const colourBox=await viewBox(page);await page.keyboard.press('f');
 assert.equal(await viewBox(page),colourBox,'F must not act while a drop-down has focus');
 await page.evaluate(()=>document.activeElement?.blur());
 // Esc clears the selection.
 assert.notEqual(await selectedDot(page),null);
 assert.equal(await page.locator('#clearTrace').isDisabled(),false);
 await page.keyboard.press('Escape');
 assert.equal(await selectedDot(page),null,'Esc must clear the selection');
 assert.equal(await page.locator('#clearTrace').isDisabled(),true);
 // Esc in the Settings menu closes the menu and leaves the selection.
 await page.keyboard.press('/');await typeSearch(page,one.q);await page.keyboard.press('Enter');
 assert.equal(await selectedDot(page),only);
 await page.locator('#settingsToggle').click();await page.keyboard.press('Escape');
 assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 assert.equal(await selectedDot(page),only,'Esc that closes the Settings menu must not also clear the selection');

 // --- Keyboard shortcuts panel ---
 const dialog=page.locator('#shortcutsDialog');
 await page.locator('#settingsToggle').click();await page.locator('#openShortcuts').click();
 assert.equal(await dialog.evaluate(d=>d.open),true,'the Settings menu item must open the panel');
 assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 assert.equal(await activeId(page),'shortcutsClose','focus must move into the panel');
 const boardRows=await page.locator('#shortcutsBoard tr').allInnerTexts();
 assert.equal(boardRows.length,7);
 for(const key of ['Space','F','+','−','Esc','/','?'])assert(boardRows.some(row=>row.startsWith(key)),`the panel must list ${key}`);
 const searchRows=await page.locator('#shortcutsSearch tr').allInnerTexts();
 assert.equal(searchRows.length,3);assert(searchRows[0].includes('↑')&&searchRows[0].includes('↓'));
 // Board keys do nothing while the panel is open.
 const panelBox=await viewBox(page);await page.keyboard.press('f');assert.equal(await viewBox(page),panelBox);
 await page.keyboard.press('Escape');
 assert.equal(await dialog.evaluate(d=>d.open),false,'Esc must close the panel');
 // The app puts the focus back when the browser reports the panel closed, which can be a moment later.
 await page.waitForFunction(()=>document.activeElement?.id==='settingsToggle',null,{timeout:5000}).catch(()=>{});
 assert.equal(await activeId(page),'settingsToggle','focus must return to Settings');
 assert.equal(await selectedDot(page),only,'Esc that closes the panel must not also clear the selection');
 // ? opens it; the close button and a click outside close it.
 await page.evaluate(()=>document.activeElement?.blur());
 await page.keyboard.press('?');assert.equal(await dialog.evaluate(d=>d.open),true,'? must open the panel');
 await page.locator('#shortcutsClose').click();assert.equal(await dialog.evaluate(d=>d.open),false,'the close button must close the panel');
 await page.keyboard.press('?');assert.equal(await dialog.evaluate(d=>d.open),true);
 await page.mouse.click(5,890);assert.equal(await dialog.evaluate(d=>d.open),false,'a click outside must close the panel');
 // ? typed in the search box does not open it.
 await page.locator('#search').click();await page.keyboard.press('?');
 assert.equal(await dialog.evaluate(d=>d.open),false);

 // A one-sided board would hide the side control; every current board has two sides, so check
 // that a hidden control ignores Space.
 await page.evaluate(()=>{document.activeElement?.blur();document.getElementById('sideToggle').hidden=true;});
 const hiddenSide=await page.locator('#sideToggle').getAttribute('data-side');
 await page.keyboard.press('Space');
 assert.equal(await page.locator('#sideToggle').getAttribute('data-side'),hiddenSide,'Space must do nothing when the side control is hidden');
 await page.evaluate(()=>{document.getElementById('sideToggle').hidden=false;});

 assert.equal(errors.length,0,'page errors: '+errors.join('; '));
 }finally{await browser.close();}
}
// The pointers are set here, because Firefox cannot emulate a phone.
async function runTouch(browserName){
 const browser=await playwright[browserName].launch({headless:true});
 try{
  const open=async(touch,fine)=>{
   const context=await boardContext(browser,{viewport:{width:412,height:800}});
   await context.addInitScript(({touch,fine})=>{
    Object.defineProperty(Navigator.prototype,'maxTouchPoints',{configurable:true,get:()=>touch?5:0});
    const ask=window.matchMedia.bind(window),answers={'(pointer: fine)':fine,'(any-pointer: coarse)':touch};
    window.matchMedia=query=>query in answers?{matches:answers[query],media:query,addEventListener(){},removeEventListener(){}}:ask(query);
   },{touch,fine});
   const page=await context.newPage(),errors=[];page.on('pageerror',error=>errors.push(error.message));
   await page.goto(pathToFileURL(path.resolve('index.html')).href);await waitForApp(page,60000);
   return {page,errors,close:()=>context.close()};
  };
  const offered=async page=>{
   await page.locator('#settingsToggle').click();
   const shown=[];for(const id of ['openShortcuts','openTouchControls'])if(await page.locator('#'+id).isVisible())shown.push(id);
   await page.locator('#settingsToggle').click();return shown;
  };
  for(const [touch,fine,want] of [[false,true,['openShortcuts']],[true,true,['openShortcuts','openTouchControls']]]){
   const {page,errors,close}=await open(touch,fine);
   assert.deepEqual(await offered(page),want,`touch ${touch}, mouse ${fine}`);assert.deepEqual(errors,[]);await close();
  }
  const {page,errors,close}=await open(true,false),dialog=page.locator('#touchDialog');
  assert.deepEqual(await offered(page),['openTouchControls'],'a touch device has the touch controls instead');
  await page.locator('#search').click();await page.keyboard.type('u6');await page.keyboard.press('Escape');await page.locator('#search').evaluate(e=>e.blur());
  assert.deepEqual(await offered(page),['openTouchControls'],'typing in the search box does not show a real keyboard');
  const openPanel=async()=>{await page.locator('#settingsToggle').click();await page.locator('#openTouchControls').click();assert.equal(await dialog.evaluate(d=>d.open),true);};
  await openPanel();
  assert.equal(await page.locator('#settingsMenu').isHidden(),true);assert.equal(await activeId(page),'touchClose');
  assert.deepEqual(await page.locator('#touchControls tr').evaluateAll(rows=>rows.map(r=>[...r.cells].map(c=>c.textContent))),await page.evaluate(()=>PCBKeyboard.TOUCH_CONTROLS.map(t=>[t.gesture,t.label])));
  const fits=await dialog.evaluate(d=>{const r=d.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&d.scrollWidth<=d.clientWidth;});
  assert.equal(fits,true,'the panel must fit a phone');
  await page.locator('#touchClose').click();assert.equal(await dialog.evaluate(d=>d.open),false);
  await page.waitForFunction(()=>document.activeElement?.id==='settingsToggle',null,{timeout:5000});
  await openPanel();await page.mouse.click(5,790);assert.equal(await dialog.evaluate(d=>d.open),false,'a tap outside must close the panel');
  await openPanel();const before=await viewBox(page);await page.keyboard.press('+');
  assert.equal(await viewBox(page),before,'board keys do nothing while the panel is open');
  await page.keyboard.press('Escape');assert.equal(await dialog.evaluate(d=>d.open),false);
  assert.deepEqual(await offered(page),['openShortcuts','openTouchControls'],'a real key press must bring the shortcuts back');
  assert.deepEqual(errors,[]);await close();
 }finally{await browser.close();}
}
(async()=>{const names=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').split('=')[1].split(',');for(const name of names){await run(name);console.log('PASS Keyboard navigation and shortcuts (#93, #124) — '+name);await runTouch(name);console.log('PASS Touch controls panel (#230) — '+name);}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
