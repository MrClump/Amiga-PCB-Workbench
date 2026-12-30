'use strict';
const assert=require('node:assert/strict');
const {boardContext,clickShape,waitForApp,switchBoard,resizeWindow,preferencesSaved}=require('./ui_helpers.js');
const path=require('node:path');
const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
// Node.DOCUMENT_POSITION_FOLLOWING exists only in the browser; this is its value, for checks run in Node.
const DOCUMENT_POSITION_FOLLOWING=4;
// With the connection panel collapsed, the board area and the PCB SVG fill the whole of main (#142).
async function assertBoardFillsMain(page,where){
 const s=await page.evaluate(()=>{const r=e=>e.getBoundingClientRect().toJSON();return {main:r(document.querySelector('main')),board:r(document.querySelector('.boardarea')),svg:r(document.getElementById('pcbSvg')),panelHidden:getComputedStyle(document.getElementById('infoPanel')).display==='none'};});
 assert.equal(s.panelHidden,true,`${where}: collapsed panel must be hidden`);
 for(const [name,b] of [['board area',s.board],['PCB SVG',s.svg]]){
  assert(Math.abs(b.height-s.main.height)<=2,`${where}: ${name} must fill main's height when the panel is collapsed (${Math.round(b.height)} of ${Math.round(s.main.height)} px)`);
  assert(Math.abs(b.width-s.main.width)<=2,`${where}: ${name} must fill main's width when the panel is collapsed (${Math.round(b.width)} of ${Math.round(s.main.width)} px)`);
 }
 return s;
}
// Issue #194: toolbar controls that wrap go to the right, with no gap between them, so the Settings menu,
// which lines up with its button's right edge, stays on screen. The menu's bottom edge is not checked.
async function assertToolbarOnRight(page,width,height){
 const where=`${width} × ${height}`;
 await resizeWindow(page,{width,height});
 await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();
 const s=await page.evaluate(()=>{const r=e=>e.getBoundingClientRect(),bar=r(document.getElementById('toolbar')),menu=r(document.getElementById('settingsMenu')),rows=[];
  for(const box of [...document.getElementById('toolbar').children].map(r).filter(box=>box.width)){const middle=(box.top+box.bottom)/2,row=rows.find(row=>Math.abs(row.middle-middle)<12);if(row)row.boxes.push(box);else rows.push({middle,boxes:[box]});}
  return {bar:bar.right,ends:rows.map(row=>Math.max(...row.boxes.map(b=>b.right))),gap:Math.max(0,...rows.flatMap(row=>row.boxes.slice(1).map((b,i)=>b.left-row.boxes[i].right))),left:menu.left,right:menu.right,window:innerWidth};});
 for(const end of s.ends)assert(Math.abs(s.bar-end)<=1,`${where}: every toolbar row must reach the right edge (${Math.round(end)} of ${Math.round(s.bar)} px)`);
 assert(s.gap<=10,`${where}: controls in a toolbar row must sit together (${Math.round(s.gap)} px gap)`);
 assert(s.left>=0&&s.right<=s.window,`${where}: the Settings menu must be on screen across the window (${Math.round(s.left)} to ${Math.round(s.right)} of ${s.window} px)`);
 await page.keyboard.press('Escape');
}
// Issue #214: the logo stays at the top left, level with the toolbar's first row, however many rows there are.
async function assertLogoAtTopLeft(page,width,height,wrapped){
 const where=`${width} × ${height}`;
 await resizeWindow(page,{width,height});
 const s=await page.evaluate(()=>{const r=e=>e.getBoundingClientRect(),header=r(document.querySelector('header')),logo=r(document.getElementById('appLogo')),first=r(document.getElementById('boardSelect')),last=r(document.getElementById('settingsToggle'));
  return {wrapped:last.top>=first.bottom-1,left:logo.left-header.left,top:logo.top-header.top,low:(logo.top+logo.bottom-first.top-first.bottom)/2,beside:logo.right<=first.left};});
 assert.equal(s.wrapped,wrapped,`${where}: the toolbar must ${wrapped?'wrap':'fit on one row'} for this check to mean anything`);
 assert(s.beside&&s.left>=0&&s.left<=12&&s.top>=0,`${where}: the logo must be at the left of the toolbar, inside the header`);
 assert(Math.abs(s.low)<=1,`${where}: the logo must be level with the toolbar's first row (${s.low.toFixed(1)} px too low)`);
}
// Issue #231: on a touch phone held upright, the icons and Settings share one row. Everywhere else
// the icons keep their size. Firefox has no phone emulation, so a preference makes its main pointer a finger (1).
// Issue #234: with a large net selected, Clear stays in view and uncovered, before and after the pad list
// is scrolled to its end. The list, not the whole panel, scrolls.
async function assertClearInView(browserName){
 const browser=await playwright[browserName].launch({headless:true});
 try{
  const page=await browser.newPage({viewport:{width:1280,height:760}});
  await page.goto(pathToFileURL(path.resolve(__dirname,'../../index.html')).href);await waitForApp(page,60000);
  assert.equal(await page.locator('#clearTrace').isDisabled(),true,'Clear must be off with nothing selected');
  // It is an icon with no words, so its name comes from its label, and it matches the toolbar's icons.
  const icon=await page.evaluate(()=>{const size=id=>{const b=document.getElementById(id),r=b.getBoundingClientRect(),s=b.querySelector('svg').getBoundingClientRect();return [r.width,r.height,s.width,s.height];},b=document.getElementById('clearTrace');return {text:b.textContent.trim(),label:b.getAttribute('aria-label'),size:size('clearTrace'),toolbar:size('zoomIn')};});
  assert.equal(await page.evaluate(()=>document.getElementById('selectedInfo').getBoundingClientRect().right<=document.getElementById('clearTrace').getBoundingClientRect().left),true,'with nothing selected, no text may go under or below Clear');
  assert.equal(icon.text,'');assert.equal(icon.label,'Clear selection');assert.deepEqual(icon.size,icon.toolbar,'Clear must be the size of the toolbar icons');
  await page.locator('#search').fill('GND');await page.locator('#searchResults button[data-dot]').first().click();
  await page.waitForFunction(()=>document.querySelectorAll('#connectedPads tbody tr').length>500,null,{timeout:10000});
  for(const [width,height] of [[1280,760],[820,1180],[390,844],[844,390]]){
   await resizeWindow(page,{width,height});
   for(const end of [false,true]){
    const s=await page.evaluate(end=>{const list=document.getElementById('connectedPads'),panel=document.getElementById('infoPanel');list.scrollTop=end?list.scrollHeight:0;const b=document.getElementById('clearTrace').getBoundingClientRect(),l=list.getBoundingClientRect(),p=panel.getBoundingClientRect(),text=document.createRange();text.selectNodeContents(document.getElementById('selectedInfo'));const right=Math.max(document.getElementById('selectedInfo').getBoundingClientRect().right,...[...text.getClientRects()].map(t=>t.right));
     return {top:Boolean(document.elementFromPoint(b.left+b.width/2,b.top+b.height/2)?.closest('#clearTrace')),inPanel:b.top>=p.top&&b.bottom<=p.bottom,scrolled:list.scrollTop,list:l.height,listInPanel:l.bottom<=p.bottom+1,panelScroll:panel.scrollHeight-panel.clientHeight,overlap:right>b.left};},end);
    const where=`${width} × ${height}, list ${end?'at its end':'at the top'}`;
    assert(s.top&&s.inPanel,`${where}: Clear must be in view and clickable`);assert.equal(s.overlap,false,`${where}: no text may go under or below Clear`);
    assert(s.list>=60&&s.listInPanel&&s.panelScroll<=1,`${where}: the pad list must scroll inside the panel (${JSON.stringify(s)})`);
    if(end)assert(s.scrolled>1000,`${where}: the pad list must scroll`);
   }
  }
  await page.locator('#clearTrace').click();
  assert.match(await page.locator('#connectedPads').innerText(),/No connection selected/);assert.equal(await page.locator('#clearTrace').isDisabled(),true);
 }finally{await browser.close();}
}
async function assertPhoneToolbar(browserName){
 const browser=await playwright[browserName].launch({headless:true,...(browserName==='firefox'?{firefoxUserPrefs:{'ui.primaryPointerCapabilities':1,'ui.allPointerCapabilities':1}}:{})});
 try{
  const page=await(await boardContext(browser,{viewport:{width:412,height:840},hasTouch:true,...(browserName==='firefox'?{}:{isMobile:true})})).newPage();
  await page.goto(pathToFileURL(path.resolve('index.html')).href);await waitForApp(page,60000);
  assert.equal(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches),true,'the main pointer must be a finger for these checks to mean anything');
  const measure=()=>page.evaluate(()=>{const r=e=>e.getBoundingClientRect(),bar=document.getElementById('toolbar'),icons=[...bar.querySelectorAll('.icon-button')].map(r).filter(b=>b.width),all=icons;
   return {count:icons.length,tops:all.map(b=>b.top),bottoms:all.map(b=>b.bottom),widths:icons.map(b=>b.width),left:Math.min(...all.map(b=>b.left)),right:Math.max(...all.map(b=>b.right)),search:r(document.getElementById('search')).bottom,window:innerWidth,overflow:document.documentElement.scrollWidth>innerWidth};});
  // 360 × 300 is a phone held upright with the on-screen keyboard open, in a browser that shortens the page for it.
  for(const [width,height] of [[320,640],[360,740],[390,844],[412,840],[430,932],[559,900],[360,300]])for(const hidden of [false,true]){
   const where=`touch phone ${width} × ${height}, Opposite Transparency ${hidden?'hidden':'shown'}`;
   await page.locator('.overlay-wrap').evaluate((e,hidden)=>{e.hidden=hidden;},hidden);await resizeWindow(page,{width,height});
   const s=await measure();
   assert.equal(s.count,hidden?9:10,`${where}: every icon must be there`);
   assert(Math.max(...s.tops)-Math.min(...s.tops)<=1&&Math.max(...s.bottoms)-Math.min(...s.bottoms)<=1,`${where}: the icons must be on one row, at one height`);
   assert(Math.min(...s.tops)>=s.search,`${where}: the search box must keep its own row`);
   assert(Math.min(...s.widths)>=24&&Math.min(...s.bottoms)-Math.max(...s.tops)>=24,`${where}: every icon must be at least 24 × 24 px (${Math.min(...s.widths).toFixed(1)} px wide)`);
   assert(s.left>=0&&s.right<=s.window&&!s.overflow,`${where}: nothing may be cut off or scroll sideways`);
  }
  await page.locator('.overlay-wrap').evaluate(e=>{e.hidden=false;});
  for(const [width,height] of [[320,640],[412,840]]){
   await assertToolbarOnRight(page,width,height);
   await page.locator('#overlayToggle').click();
   const panel=await page.locator('#overlayPanel').boundingBox();
   assert(panel&&panel.x>=0&&panel.x+panel.width<=width&&panel.y+panel.height<=height,`touch phone ${width} × ${height}: the Opposite Transparency panel must open fully on screen`);
   await page.locator('#overlayToggle').click();
  }
  for(const [width,height] of [[640,360],[844,390],[600,960],[820,1180]]){
   await resizeWindow(page,{width,height});const widths=[...new Set((await measure()).widths)].sort();
   assert.deepEqual(widths,[40,42],`touch screen ${width} × ${height}: the icons must keep their size`);
  }
 }finally{await browser.close();}
}
async function run(browserName){
 const browser=await playwright[browserName].launch({headless:true});
 // Close the browser on failure too, or the process never exits and the CI job hangs.
 try{
 const page=await(await boardContext(browser,{viewport:{width:1440,height:900}})).newPage();
 const errors=[];page.on('pageerror',error=>errors.push(error.message));
 await page.goto(pathToFileURL(path.resolve('index.html')).href);
 await waitForApp(page,60000);
 // The pads and nets below are the Amiga 600's, which is not the board the app opens on.
 await switchBoard(page,'a600-rev2a');
 assert.equal(await page.locator('#toolbarToggle').count(),0);
 assert.equal(await page.locator('#boardVersion').count(),0);
 assert.equal(await page.locator('#infoPanel .card').count(),1);
 assert.equal(await page.locator('#appVersion').evaluate(e=>e.closest('#settingsMenu')!==null),true);
 assert.equal(await page.locator('#settingsMenu .settings-link').count(),10);assert.equal(await page.locator('#acceleratedRendering').locator('xpath=../following-sibling::*[1]').innerText(),'Save and Import');assert.equal(await page.locator('#resetViewSettings').count(),1);
 await page.locator('#settingsToggle').click();assert.equal(await page.locator('#settingsMenu').isVisible(),true);
 await page.locator('#search').click();assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 await page.locator('#settingsToggle').click();await page.keyboard.press('Escape');assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 await page.locator('#settingsToggle').click();await page.locator('#openChangelog').click();assert.equal(await page.locator('#settingsMenu').isHidden(),true);await page.locator('#reportClose').click();
 await page.locator('.opposite-control').click();assert.equal(await page.locator('#showOppositeSide').isChecked(),true);await page.locator('.opposite-control').click();
 // Owner chose icon C for Fit board (magnifier around a board), so it cannot be mistaken for Fullscreen.
 assert.equal(await page.locator('#fit svg circle').count(),1,'Fit board icon must be the magnifier (option C)');
 assert.notEqual(await page.locator('#fit svg').innerHTML(),await page.locator('#fullscreenToggle svg').innerHTML(),'Fit board and Fullscreen icons must differ');
 await page.locator('#fit').click();await page.locator('#zoomIn').click();await page.locator('#zoomOut').click();
 const sideToggle=page.locator('#sideToggle'),sideArrow=sideToggle.locator('.side-direction');
 assert.equal(await sideToggle.isVisible(),true);
 assert.equal(await sideToggle.locator('svg path').count(),1,'side control must contain only a simple arrow, not a PCB/layer graphic');
 const topArrow=await sideArrow.getAttribute('d');assert.match(topArrow,/M12 19V5/,'Top view arrow must point up');
 await sideToggle.click();await page.waitForFunction(()=>testArt.el('layer_bot')?.getAttribute('visibility')==='visible',null,{timeout:5000});
 const bottomArrow=await sideArrow.getAttribute('d');assert.match(bottomArrow,/M12 5v14/,'Bottom view arrow must point down');assert.notEqual(bottomArrow,topArrow,'arrow must reverse to indicate switching back to Top');
 await sideToggle.click();await page.waitForFunction(()=>testArt.el('layer_top')?.getAttribute('visibility')==='visible',null,{timeout:5000});
 assert.equal(await sideArrow.getAttribute('d'),topArrow,'arrow must reverse again when Top is restored');
 // The control must follow side changes made elsewhere (a search result or connected-pad jump calls setSide()).
 await page.evaluate(()=>setSide('BOT'));
 assert.equal(await sideToggle.getAttribute('data-side'),'BOT','side control must follow a side change made outside the control');
 assert.equal(await sideArrow.getAttribute('d'),bottomArrow,'arrow must point down after an outside change to Bottom');
 assert.equal(await sideToggle.getAttribute('aria-label'),'Bottom view (switch side)','side control label must come from the manifest side label');
 await page.evaluate(()=>setSide('TOP'));
 assert.equal(await sideToggle.getAttribute('aria-label'),'Top view (switch side)');
 // PCB colour is in the Settings menu, first in it, and not in the toolbar (issue #286).
 assert(await page.evaluate(()=>document.getElementById('settingsMenu').firstElementChild.id==='pcbColour'),'PCB colour must be first in the Settings menu');
 const chosen=()=>page.evaluate(()=>[document.querySelector('#pcbColour input:checked').value,document.body.dataset.pcbColour]);
 await page.locator('#settingsToggle').click();
 for(const colour of ['black','white','green']){
  await page.locator(`#pcbColour input[value="${colour}"]`).check();
  assert.deepEqual(await chosen(),[colour,colour],`choosing ${colour} must recolour the board`);
  assert.equal(await page.locator('#settingsMenu').isVisible(),true,'the menu must stay open, to compare colours');
 }
 // By keyboard: an arrow moves to the next colour, and Escape closes the menu.
 await page.keyboard.press('ArrowRight');assert.deepEqual(await chosen(),['black','black']);
 await page.keyboard.press('Escape');assert.equal(await page.locator('#settingsMenu').isHidden(),true);
 await preferencesSaved(page,{pcbColour:'black'});
 // The background round the board (issue #329): a checked square, the viewport's colour and the square that cannot be chosen.
 const background=()=>page.evaluate(()=>[document.querySelector('#backgroundColour input:checked').value,getComputedStyle(document.querySelector('.boardarea')).backgroundColor,[...document.querySelectorAll('#backgroundColour input:disabled')].map(input=>input.value).join()]);
 const choose=(row,value)=>page.locator(`#${row} input[value="${value}"]`).check();
 await page.locator('#settingsToggle').click();
 assert.deepEqual(await background(),['charcoal','rgb(28, 34, 43)','black'],'with no choice, a black board has charcoal behind it');
 await choose('backgroundColour','white');assert.deepEqual(await background(),['white','rgb(238, 238, 234)','black']);
 await preferencesSaved(page,{backgroundColour:'white'});
 await choose('pcbColour','white');assert.deepEqual(await background(),['black','rgb(16, 16, 16)','white'],'the PCB colour must put a matching background back to the default');
 await preferencesSaved(page,{backgroundColour:null});
 await choose('pcbColour','green');assert.deepEqual(await background(),['black','rgb(16, 16, 16)','green'],'the forgotten background must not come back');
 await choose('backgroundColour','slate');await choose('pcbColour','black');
 assert.deepEqual(await background(),['slate','rgb(43, 50, 60)','black'],'a background that does not match must be kept');
 assert.equal(await page.locator('#settingsMenu').isVisible(),true,'the menu must stay open, to compare backgrounds');
 await preferencesSaved(page,{backgroundColour:'slate',pcbColour:'black'});
 await page.keyboard.press('Escape');
 // The canvas paints the background itself: its corner, outside the fitted board.
 await page.locator('#fit').click();
 await page.waitForFunction(()=>{const canvas=document.querySelector('#svgHost [data-renderer] canvas:nth-of-type(2)');return !canvas||canvas.getContext('2d').getImageData(1,1,1,1).data.slice(0,3).join()==='43,50,60';},null,{timeout:10000}).catch(()=>{throw new Error('The canvas must be painted in the background colour');});
 // A window too short for the menu: it stops at the bottom and scrolls.
 const size=page.viewportSize();await resizeWindow(page,{width:844,height:390});
 await page.locator('#settingsToggle').click();await page.locator('#renderingNote').scrollIntoViewIfNeeded();
 const fit=await page.evaluate(()=>{const menu=document.getElementById('settingsMenu'),r=menu.getBoundingClientRect();return {bottom:r.bottom,window:innerHeight,scrolls:menu.scrollHeight>menu.clientHeight,last:document.getElementById('renderingNote').getBoundingClientRect().bottom};});
 assert(fit.scrolls&&fit.bottom<=fit.window&&fit.last<=fit.window,`844 × 390: the Settings menu must scroll to its end (${JSON.stringify(fit)})`);
 await page.locator('#settingsToggle').click();await resizeWindow(page,size);
 // Reset view settings leaves the colour alone.
 let asked='';page.once('dialog',dialog=>{asked=dialog.message();dialog.accept();});await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();
 assert(asked&&!/colour/i.test(asked),'the reset question must not mention colour');
 assert.deepEqual(await chosen(),['black','black'],'Reset view settings must leave the PCB colour alone');
 assert.equal((await background())[0],'slate','Reset view settings must leave the background alone');
 assert.equal(await page.locator('#showOppositeSide').isChecked(),false);
 assert.equal(await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed')),false);
 assert.equal(await page.locator('main').evaluate(e=>e.style.getPropertyValue('--panel-width')),'');assert.equal(await page.locator('main').evaluate(e=>e.style.getPropertyValue('--panel-height')),'');
 // The reset saves as it goes. It ends by clearing the selection and moving the focus to Settings.
 await page.waitForFunction(()=>document.activeElement?.id==='settingsToggle',null,{timeout:10000}).catch(()=>{throw new Error('Reset view settings did not finish with the focus on Settings');});
 await clickShape(page,'click_BOT_10051',{force:true});
 await page.waitForFunction(()=>document.getElementById('selectedInfo')?.textContent.includes('_CC_CD_1'),null,{timeout:10000});
 assert.notEqual((await page.locator('#connectedPads').innerText()).trim(),'No connection selected.');
 await page.locator('#clearTrace').click();
 assert.match(await page.locator('#connectedPads').innerText(),/No connection selected/);
 const supports=await page.evaluate(()=>typeof document.documentElement.requestFullscreen==='function'&&document.fullscreenEnabled!==false);
 if(supports){await page.locator('#fullscreenToggle').click();await page.waitForFunction(()=>Boolean(document.fullscreenElement),null,{timeout:5000});assert.equal(await page.locator('#fullscreenToggle').getAttribute('aria-pressed'),'true');await page.locator('#fullscreenToggle').click();await page.waitForFunction(()=>!document.fullscreenElement,null,{timeout:5000});}else{assert.equal(await page.locator('#fullscreenToggle').isDisabled(),true,'unsupported fullscreen must be disabled gracefully');}
 const desktopPanel=page.locator('#infoPanel'),desktopGrip=page.locator('#panelResize');
 await page.locator('#panelCollapse').click();assert.equal(await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed')),true);
 await assertBoardFillsMain(page,'desktop 1440 × 900');
 await page.locator('#panelExpand').click();assert.equal(await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed')),false);
 const desktopWidth=await desktopPanel.evaluate(e=>e.getBoundingClientRect().width),desktopGripBox=await desktopGrip.boundingBox();
 // Grab the grip a quarter of the way down: the panel's collapse button covers its midpoint.
 await page.mouse.move(desktopGripBox.x+desktopGripBox.width/2,desktopGripBox.y+desktopGripBox.height/4);await page.mouse.down();await page.mouse.move(desktopGripBox.x-45,desktopGripBox.y+desktopGripBox.height/4);await page.mouse.up();
 const resizedWidth=await desktopPanel.evaluate(e=>e.getBoundingClientRect().width);assert(resizedWidth>desktopWidth+20,'desktop connection panel must resize horizontally');
 const savedDesktopWidth=resizedWidth;
 await switchBoard(page,'a500-rev8a');
 const switchedDesktopWidth=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().width);
 assert(Math.abs(switchedDesktopWidth-savedDesktopWidth)<3,'desktop panel width must be shared across board switches');
 await switchBoard(page,'a600-rev2a');
 await resizeWindow(page,{width:600,height:900});
 const phone=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect(),board:document.querySelector('.boardarea').getBoundingClientRect(),cursor:getComputedStyle(document.getElementById('panelResize')).cursor}));
 assert.equal(phone.overflow,false);assert(phone.panel.width>0&&phone.panel.height>0);assert(phone.board.height>0);assert.equal(phone.cursor,'ns-resize');
 const mobileGrip=await page.locator('#panelResize').boundingBox(),mobileHeight=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().height);
 await page.mouse.move(mobileGrip.x+mobileGrip.width/2,mobileGrip.y+mobileGrip.height/2);await page.mouse.down();await page.mouse.move(mobileGrip.x+mobileGrip.width/2,mobileGrip.y+mobileGrip.height/2-45);await page.mouse.up();
 const mobileResized=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().height);assert(mobileResized>mobileHeight+20,'phone connection panel must resize vertically');
 const savedMobileHeight=mobileResized;
 await switchBoard(page,'a500-rev8a');
 const switchedMobileHeight=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().height);
 assert(Math.abs(switchedMobileHeight-savedMobileHeight)<3,'mobile panel height must be shared across board switches');
 await switchBoard(page,'a600-rev2a');
 await resizeWindow(page,{width:820,height:1180});
 const tablet=await page.evaluate(()=>({overflow:document.documentElement.scrollWidth>innerWidth,panel:document.getElementById('infoPanel').getBoundingClientRect()}));
 assert.equal(tablet.overflow,false);assert(tablet.panel.width>0&&tablet.panel.height>0);assert.equal(await page.locator('#panelResize').evaluate(e=>getComputedStyle(e).cursor),'ns-resize','portrait tablet panel grip must resize vertically');
 // Issue #142: in the stacked layout the panel is a grid row under the board. Collapsing it must
 // remove that row, so the board fills main instead of keeping its height above an empty band.
 const stackedBoardHeight=await page.locator('.boardarea').evaluate(e=>e.getBoundingClientRect().height);
 await page.locator('#panelCollapse').click();
 const tabletCollapsed=await assertBoardFillsMain(page,'portrait tablet 820 × 1180');
 assert(tabletCollapsed.board.height>stackedBoardHeight+150,'collapsing the stacked panel must make the board taller');
 // A saved collapsed panel applies the same layout on load.
 await preferencesSaved(page,{panelCollapsed:true}); // Saving is not instant.
 await page.reload();await waitForApp(page,60000);
 assert.equal(await page.locator('main').evaluate(e=>e.classList.contains('panel-collapsed')),true,'collapsed panel must be restored on reload');
 await assertBoardFillsMain(page,'portrait tablet 820 × 1180 after reload');
 // The reported case: an Android phone in portrait (1080 × 2400 at 2.625 device pixels per CSS pixel).
 await resizeWindow(page,{width:412,height:915});
 await assertBoardFillsMain(page,'phone 412 × 915');
 await page.locator('#panelExpand').click();
 const phoneExpanded=await page.evaluate(()=>({board:document.querySelector('.boardarea').getBoundingClientRect().toJSON(),panel:document.getElementById('infoPanel').getBoundingClientRect().toJSON(),main:document.querySelector('main').getBoundingClientRect().toJSON()}));
 assert(phoneExpanded.panel.height>0&&phoneExpanded.panel.top>=phoneExpanded.board.bottom-1,'expanding on a phone must put the panel back under the board');
 assert(phoneExpanded.board.height<phoneExpanded.main.height-100,'expanding on a phone must give the panel its row back');
 // A phone held sideways (844 × 390): the stacked header and two rows would push the panel off the
 // screen, so short landscape screens use the side-by-side layout, and the grip resizes sideways.
 await resizeWindow(page,{width:844,height:390});
 const landscape=await page.evaluate(()=>{const r=e=>e.getBoundingClientRect().toJSON();return {overflow:document.documentElement.scrollWidth>innerWidth,header:r(document.querySelector('header')),board:r(document.querySelector('.boardarea')),panel:r(document.getElementById('infoPanel')),cursor:getComputedStyle(document.getElementById('panelResize')).cursor,h:innerHeight};});
 assert.equal(landscape.overflow,false,'sideways phone: no sideways scrolling');
 assert(landscape.header.height<=110,`sideways phone: header must leave room for the board (${Math.round(landscape.header.height)} px)`);
 assert(landscape.panel.left>=landscape.board.right-1&&landscape.panel.bottom<=landscape.h+1,'sideways phone: the panel must sit beside the board, on screen');
 assert.equal(landscape.cursor,'ew-resize','sideways phone: the panel grip must resize sideways');
 const landscapeGrip=await page.locator('#panelResize').boundingBox();
 await page.mouse.move(landscapeGrip.x+landscapeGrip.width/2,landscapeGrip.y+landscapeGrip.height/4);await page.mouse.down();await page.mouse.move(landscapeGrip.x+landscapeGrip.width/2+40,landscapeGrip.y+landscapeGrip.height/4,{steps:4});await page.mouse.up();
 const landscapeWidth=await page.locator('#infoPanel').evaluate(e=>e.getBoundingClientRect().width);
 // The panel may already be at its cap (45% of the width), so the drag narrows it.
 assert(landscapeWidth<landscape.panel.width-20,`sideways phone: dragging the grip right must narrow the panel (${Math.round(landscape.panel.width)} → ${Math.round(landscapeWidth)} px)`);
 await page.locator('#panelCollapse').click();
 await assertBoardFillsMain(page,'sideways phone 844 × 390');
 await page.locator('#panelExpand').click();
 for(const [width,height] of [[360,800],[390,844],[412,915],[430,932],[600,960],[820,1180],[901,700],[940,700],[808,271]])await assertToolbarOnRight(page,width,height);
 for(const [width,height,wrapped] of [[580,320,true],[640,360,true],[808,271,true],[900,412,true],[901,700,false],[1100,700,false],[1440,900,false]])await assertLogoAtTopLeft(page,width,height,wrapped);
 // Issue #231: a narrow desktop window, with a mouse, keeps the icons' size.
 await resizeWindow(page,{width:412,height:840});
 assert.deepEqual(await page.locator('#toolbar .icon-button').evaluateAll(all=>[...new Set(all.map(e=>e.getBoundingClientRect().width).filter(Boolean))].sort()),[38,42],'narrow desktop window: the icons must keep their size');
 assert.equal(errors.length,0,'page errors: '+errors.join('; '));
 return browserName;
 }finally{await browser.close();}
}
(async()=>{const names=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium').split('=')[1].split(',');for(const name of names){await run(name);await assertPhoneToolbar(name);await assertClearInView(name);console.log('PASS Issue #140 UI regression — '+name);}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
