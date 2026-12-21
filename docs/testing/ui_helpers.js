'use strict';
// Shared browser-test helpers for the refreshed interface (issue #140).

// The app has finished starting: the board package is loaded, the PCB SVG is drawn, and init()
// has replaced the initial "Loading board data…" in #status (with nothing, or a storage warning).
// Before #140 tests waited for the statistics line in #status; that line was removed.
// Also true for releases before #140, whose #status started with the same text.
async function waitForApp(page,timeout=30000){
 await page.waitForFunction(()=>Boolean(window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg'))&&
  document.getElementById('status')?.textContent!=='Loading board data…',null,{timeout});
}

// The single PCB side control (#sideToggle) cycles through the board manifest's sides and
// records the side in view in data-side. A test asks for a side by its manifest key (TOP, BOT)
// and the control is clicked only when needed. It replaces the separate #front and #back buttons.
async function showSide(page,key){
 const toggle=page.locator('#sideToggle');
 for(let clicks=0;clicks<4;clicks++){
  if(await toggle.getAttribute('data-side')===key)return;
  await toggle.click();
 }
 throw new Error(`The side control did not reach side ${key}`);
}

// Choose another board and wait for the new page. Changing board reloads the document, and
// straight after the change the old page already shows the new board in the selector with its
// SVG still drawn, so waiting on those alone can pass before the reload starts.
async function switchBoard(page,id,timeout=60000){
 await Promise.all([page.waitForEvent('load',{timeout}),page.locator('#boardSelect').selectOption(id)]);
 await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,id,{timeout});
 await waitForApp(page,timeout);
}

module.exports={waitForApp,showSide,switchBoard};
