'use strict';
// Shared browser-test helpers for the refreshed interface (issue #140).

// The board is drawn on a canvas, or as live SVG with "Accelerated rendering" off (issue #189). On a
// canvas its shapes are kept in memory, out of the page, so tests find, measure and point at them with
// window.testArt, which works with either. --drawing=svg runs a test with SVG; the default is Canvas.
const drawing=(process.argv.find(a=>a.startsWith('--drawing='))||'--drawing=canvas').slice('--drawing='.length);
if(!['canvas','svg'].includes(drawing))throw new Error('Unknown drawing: '+drawing);

// Runs in the page before the app does, at every load.
function pageTools(drawing){
 // As if the choice had been saved. The tick box has a test of its own.
 if(drawing==='svg'){let settings;Object.defineProperty(window,'PCB_APP_SETTINGS',{configurable:true,get:()=>settings,set:value=>{value.preferences.acceleratedRendering=false;settings=value;}});}
 const onCanvas=()=>typeof renderer!=='undefined'&&renderer?renderer:null,svg=()=>document.getElementById('pcbSvg');
 const art={
  drawing,
  drawnAs:()=>onCanvas()?'canvas':'svg',
  el:id=>onCanvas()?.element(id)||document.getElementById(id),
  all:selector=>[...art.el('svg_drawbox').querySelectorAll(selector)],
  has:(id,name)=>Boolean(art.el(id)?.classList.contains(name)),
  // The view as [x, y, width, height]. The SVG has it in its viewBox, written once a frame.
  view:()=>onCanvas()?[vb.x,vb.y,vb.w,vb.h]:svg().getAttribute('viewBox').split(/\s+/).map(Number),
  viewText:()=>art.view().join(' '),
  // Runs fn with the artwork in the page and the view on the SVG, then puts both back before the browser
  // paints. So styles, boxes and positions are always the browser's own answers, not the app's.
  inPage(fn){
   if(!onCanvas())return fn();
   const root=svg(),box=art.el('svg_drawbox'),before=root.getAttribute('viewBox');
   root.setAttribute('viewBox',art.viewText());root.appendChild(box);
   try{return fn();}finally{box.remove();if(before===null)root.removeAttribute('viewBox');else root.setAttribute('viewBox',before);}
  },
  // From view coordinates to the screen, worked out by the browser from the view.
  matrix(){
   const root=svg();if(!onCanvas())return DOMMatrix.fromMatrix(root.getScreenCTM());
   const before=root.getAttribute('viewBox');root.setAttribute('viewBox',art.viewText());
   const m=DOMMatrix.fromMatrix(root.getScreenCTM());
   if(before===null)root.removeAttribute('viewBox');else root.setAttribute('viewBox',before);
   return m;
  },
  // From a shape's own coordinates to the screen: also through the mirroring of the Bottom view.
  shapeMatrix(){let m=art.matrix();for(const t of art.el('svg_drawbox').transform.baseVal)m=m.multiply(DOMMatrix.fromMatrix(t.matrix));return m;},
  bounds:el=>onCanvas()?onCanvas().bounds(el):el.getBBox(),
  centre(id){const b=art.bounds(art.el(id)),p=new DOMPoint(b.x+b.width/2,b.y+b.height/2).matrixTransform(art.shapeMatrix());return {x:p.x,y:p.y};},
  // The shape a pointer there would act on, or whatever else of the page is on top.
  hit(x,y){const found=document.elementFromPoint(x,y);return onCanvas()&&found===svg()?onCanvas().elementAt(x,y)||found:found;},
  // Where the app's handlers receive a pointer event meant for this shape.
  receiver:el=>onCanvas()?svg():el,
  // A point of the shape that a click event can reach: its centre or, for a track, somewhere along it.
  // Whole pixels, because a browser rounds the position of a click.
  reach(id){
   const el=art.el(id),points=[art.centre(id)];
   if(el.localName==='path'){const m=art.shapeMatrix(),length=el.getTotalLength();for(let i=0;i<=100;i++){const at=el.getPointAtLength(length*i/100),p=new DOMPoint(at.x,at.y).matrixTransform(m);points.push({x:p.x,y:p.y});}}
   return points.map(p=>({x:Math.round(p.x),y:Math.round(p.y)})).find(p=>art.hit(p.x,p.y)===el)||null;
  }
 };
 window.testArt=art;
}
// A browser context for a test that looks at the board.
async function boardContext(browser,options={},how=drawing){
 const context=await browser.newContext(options);await context.addInitScript(pageTools,how);
 return context;
}
async function pointAt(page,id,force){
 const at=await page.evaluate(id=>{const c=testArt.centre(id),hit=testArt.hit(c.x,c.y);return {...c,ok:hit===testArt.el(id),found:hit?.id||hit?.tagName||null};},id);
 if(!at.ok&&!force)throw new Error('Shape '+id+' cannot be pointed at: '+JSON.stringify(at));
 return at;
}
// Points at or clicks the middle of a pad or via with the real pointer. `force` allows something on top.
async function hoverShape(page,id,{force=false}={}){const at=await pointAt(page,id,force);await page.mouse.move(at.x,at.y);}
async function clickShape(page,id,{force=false}={}){const at=await pointAt(page,id,force);await page.mouse.click(at.x,at.y);}
// Clicks a shape with an event sent in the page, for nets so large that a real click could time out.
// Given several shapes, it clicks the first one that is not covered by others, and returns its id. Shapes
// too small to point at are brought closer for the click, and the view put back after it.
async function sendClick(page,...ids){
 const sent=await page.evaluate(ids=>{
  const before={...vb};let id,at;
  for(id of ids)if(at=testArt.reach(id))break;
  if(!at)for(id of ids){centerOnSvgElement(id,20);if(at=testArt.reach(id))break;}
  const back=()=>{if(['x','y','w','h'].some(k=>vb[k]!==before[k])){vb={...before};setViewBox();}};
  if(!at){back();return null;}
  testArt.receiver(testArt.el(id)).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window,clientX:at.x,clientY:at.y}));
  back();return id;
 },ids);
 if(!sent)throw new Error('No part of '+ids.join(', ')+' can be pointed at');
 return sent;
}

// The app has finished starting: the board package is loaded, the PCB SVG is drawn, and init()
// has replaced the initial "Loading board data…" in #status (with nothing, or a storage warning).
// Before #140 tests waited for the statistics line in #status; that line was removed.
// Also true for releases before #140, whose #status started with the same text.
async function waitForApp(page,timeout=30000){
 await page.waitForFunction(()=>Boolean(window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg'))&&
  document.getElementById('status')?.textContent!=='Loading board data…',null,{timeout});
 // A board that quietly fell back to SVG, or ignored the choice, would pass most tests.
 const wrong=await page.evaluate(()=>window.testArt&&testArt.drawnAs()!==testArt.drawing?testArt.drawnAs():null);
 if(wrong)throw new Error('The board is drawn as '+wrong+', not as this test asked');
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

// Changes the size of the window, then waits for the page to be drawn at the new size. Use it wherever the
// mouse or keyboard follows. With a board drawn as SVG, Chromium can freeze the page for good when a click
// comes straight after a resize: the page's main thread waits inside the browser and never wakes (issue #238).
async function resizeWindow(page,size){
 await page.setViewportSize(size);
 await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)))));
}

// The waits below are for the thing itself, not for a fixed time that a slow computer can pass (issue #248).
// Waits until the board has stopped moving and has been drawn where it is now.
async function viewDrawn(page){
 await page.evaluate(()=>new Promise(done=>{const wait=()=>document.getElementById('pcbSvg').classList.contains('viewport-moving')?setTimeout(wait,20):requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)));wait();}));
}
// It asks with page.evaluate(), which waits for a promise. page.waitForFunction() does not: it takes the promise itself
// as a yes, and ends at once (issue #257).
async function saved(page,check,wanted,what){
 // fixed wait: between two looks
 for(const end=Date.now()+15000;Date.now()<end;await page.waitForTimeout(50))if(await page.evaluate(check,wanted))return;
 throw new Error(what+' was not saved within 15 seconds');
}
// Waits until the board's side, view and selection are in browser storage, which the app does 250 ms after the
// last change. Use it before reloading the page, but only after a
// change on this board: a board that was only opened has nothing saved. Changing board needs no wait: the app saves first.
const viewSaved=page=>saved(page,async()=>{
 const now=currentBoardView(),kept=await PCBStorage.getBoardView(BOARD.manifest.id);
 return Boolean(kept)&&Object.keys(now).every(key=>JSON.stringify(kept[key])===JSON.stringify(now[key]));
},null,'The board view');
// Waits until these preferences have these values in browser storage.
const preferencesSaved=(page,wanted)=>saved(page,async wanted=>{
 const kept=await PCBStorage.getPreferences();return Object.keys(wanted).every(key=>JSON.stringify(kept[key])===JSON.stringify(wanted[key]));
},wanted,'The preference '+Object.keys(wanted).join(', '));
// Presses a control while a selection is pulsing. Drawn as SVG, Chromium can take 12 to 24 seconds to repaint some
// of them, and a real click waits for that, so on a slow computer it can pass its 30 seconds (PR #249, issue #248).
// So the click is then sent in the page.
async function pressDuringPulse(page,selector){
 if(drawing==='svg')await page.evaluate(selector=>document.querySelector(selector).click(),selector);
 else await page.locator(selector).click();
}

// The PCB colour is in the Settings menu (issue #286). Chooses one there and puts the menu away, leaving the
// focus on nothing, as it was for a test that had not used the menu.
async function chooseColour(page,colour){
 const menu=page.locator('#settingsMenu');
 if(await menu.isHidden())await page.locator('#settingsToggle').click();
 await page.locator(`#pcbColour input[value="${colour}"]`).check();
 await page.locator('#settingsToggle').click();
 await page.evaluate(()=>document.activeElement?.blur());
}

module.exports={chooseColour,drawing,pageTools,boardContext,hoverShape,clickShape,sendClick,waitForApp,showSide,switchBoard,resizeWindow,viewDrawn,viewSaved,preferencesSaved,pressDuringPulse};
