'use strict';
// The undockable connection panel (issue #251). Checks in a real browser, from disk, that:
// - undocking makes the panel smaller and widens the board, and docking restores both and the view;
// - the panel is dragged by its bar and cannot be lost off the window; the wheel over it leaves the board alone;
// - its list can be hidden, a long one scrolls, and a row can still be clicked;
// - the cards of kept traces stay clear of it, wherever it is at either side;
// - it is remembered after a reload and a change of board, also without browser storage;
// - a narrower window keeps it on the screen, and Reset view settings docks it;
// - on tablet and phone sizes it undocks, and in Chromium is dragged by touch.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,switchBoard,resizeWindow,drawing}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const address=board=>pathToFileURL(path.join(root,'index.html')).href+'?board='+board;
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}
// Trace and part of twelve connections on the A500 Rev 8A, the most that can be kept.
const NETS=[['LINE471','U1'],['LINE190','U2'],['LINE314','U7'],['LINE401','U4'],['LINE407','U3'],['LINE200','U8'],['LINE371','U4'],['LINE356','U8'],['LINE379','U3'],['LINE158','U6'],['LINE417','U1'],['LINE426','U5']];

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
const state=page=>page.evaluate(()=>{
 const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),w:Math.round(r.width),h:Math.round(r.height),right:Math.round(r.right),bottom:Math.round(r.bottom)};};
 const main=document.querySelector('main').getBoundingClientRect(),button=document.getElementById('panelUndock'),list=document.getElementById('connectedPads');
 return {panel:box('infoPanel'),bar:box('panelBar'),board:box('svgHost'),main:{x:Math.round(main.x),y:Math.round(main.y),right:Math.round(main.right),bottom:Math.round(main.bottom)},
  floating:document.querySelector('main').classList.contains('panel-floating'),pressed:button.getAttribute('aria-pressed'),title:button.title,
  list:list.getClientRects().length>0,listScrolls:list.scrollHeight>list.clientHeight+1,view:testArt.view().map(n=>Math.round(n))};
});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
async function press(page,selector){await page.locator(selector).click();await frames(page);return state(page);}
// The pointer stops at the window's edges: Firefox only partly follows a move to a point far outside it.
async function drag(page,dx,dy){
 const s=await state(page),x=s.bar.x+40,y=s.bar.y+s.bar.h/2,size=page.viewportSize(),within=(value,most)=>Math.max(0,Math.min(most-1,value));
 await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(within(x+dx,size.width),within(y+dy,size.height),{steps:5});await page.mouse.up();await frames(page);
 return state(page);
}
// Waits until the place and choices are in browser storage, so that a reload cannot come first.
const saved=(page,want)=>page.waitForFunction(async want=>{
 const prefs=await window.PCBStorage.getPreferences();
 return Object.entries(want).every(([key,value])=>JSON.stringify(prefs[key])===JSON.stringify(value));
},want);
const place=s=>({x:s.panel.x-s.main.x,y:s.panel.y-s.main.y});
function onScreen(s,message){
 assert(s.bar.x>=s.main.x&&s.bar.right<=s.main.right+1&&s.bar.y>=s.main.y&&s.bar.bottom<=s.main.bottom+1,message,s);
}
async function selectLine(page,[line,part]){
 const id=await page.evaluate(([line,part])=>{const pads=PADS_BY_LINE.get(line).filter(p=>p.name===part);return (pads.find(p=>(BOARD.manifest.layerToSide[p.layer]||BOARD.manifest.defaultSide)===side)||pads[0]).id;},[line,part]);
 const at=await page.evaluate(id=>testArt.centre(id),id);await page.mouse.click(at.x,at.y);await frames(page);
}
// Selects the first pad of the ground net, whose long list of pads has to scroll.
async function selectGround(page){
 await page.evaluate(()=>{const row=BOARD.pads.find(p=>p.name!=='Via'&&BOARD.isGroundLine(canonicalLineId(p.traceId)));testArt.receiver(testArt.el(row.id)).dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window,clientX:testArt.centre(row.id).x,clientY:testArt.centre(row.id).y}));});
 await frames(page);
}
const listShown=page=>page.evaluate(()=>{const list=document.getElementById('connectedPads'),r=list.getBoundingClientRect(),over=document.getElementById('infoPanel').getBoundingClientRect();return {height:Math.round(Math.min(r.bottom,over.bottom,innerHeight)-r.top),scrolled:list.scrollTop};});
const hiddenCards=page=>page.evaluate(()=>{
 const over=document.getElementById('infoPanel').getBoundingClientRect();
 const cards=[...document.querySelectorAll('#traceCards>*')].filter(c=>c.getClientRects().length);
 return {cards:cards.length,hidden:cards.filter(c=>{const r=c.getBoundingClientRect();return r.left<over.right&&r.right>over.left&&r.top<over.bottom&&r.bottom>over.top;}).length};
});
async function open(browser,board,options={},before){
 const context=await boardContext(browser,{viewport:{width:1440,height:900},...options});
 if(before)await context.addInitScript(before);
 const page=await context.newPage(),errors=[];
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address(board),{waitUntil:'load'});await waitForApp(page,90000);await frames(page);
 return {context,page,errors};
}
async function done({context,errors}){assert(!errors.length,'page errors: '+errors.join('; '));await context.close();}

async function checkDesktop(browser){
 const at=await open(browser,'a1200-rev2b'),{page}=at;
 const docked=await state(page);
 assert(!docked.floating&&docked.pressed==='false'&&docked.title==='Undock panel','the panel should start docked',docked);
 let s=await press(page,'#panelUndock');
 assert(s.floating&&s.pressed==='true'&&s.title==='Dock panel','the icon should undock the panel',s);
 assert(s.panel.w===docked.panel.w-24&&s.panel.h<docked.panel.h&&s.board.w>docked.board.w,'the panel should shrink and the board widen',{docked,s});
 s=await press(page,'#panelUndock');
 assert(same([s.panel,s.board,s.view],[docked.panel,docked.board,docked.view]),'docking should restore the panel, board and view',{docked,s});

 s=await press(page,'#panelUndock');
 const before=place(s);s=await drag(page,-300,120);
 assert(Math.abs(place(s).x-(before.x-300))<=1&&Math.abs(place(s).y-(before.y+120))<=1,'the panel should follow the pointer',{before,after:place(s)});
 s=await drag(page,-3000,-3000);onScreen(s,'the bar should stay on the screen at the top left');
 assert(same(place(s),{x:0,y:0}),'the panel should stop at the top left corner',place(s));
 s=await drag(page,3000,3000);onScreen(s,'the bar should stay on the screen at the bottom right');
 s=await drag(page,-500,-600);
 const view=s.view;
 await page.mouse.move(s.panel.x+60,s.panel.y+80);await page.mouse.wheel(0,-300);await frames(page);
 assert(same((await state(page)).view,view),'the wheel over the panel should not zoom the board');

 await selectGround(page);s=await state(page);
// Low on the screen, where the details of the net alone would fill the panel, the list must stay in reach.
 assert(s.list&&s.listScrolls&&s.panel.bottom<=s.main.bottom+1,'a long list should scroll inside the window',s);
 for(const y of [400,600,3000]){
  await drag(page,0,y-(await state(page)).bar.y);
  if(y===3000)await drag(page,0,(await state(page)).main.bottom-250-(await state(page)).panel.y);
  const shown=await listShown(page);assert(shown.height>=80,'the list should stay in view when the panel is low',{y,shown,s:await state(page)});
  const box=await page.locator('#connectedPads').boundingBox();await page.mouse.move(box.x+60,box.y+50);await page.mouse.wheel(0,200);
  await page.waitForFunction(before=>document.getElementById('connectedPads').scrollTop>before,shown.scrolled);
 }
 // Back to the top, so that hiding the list can make the panel shorter. The pointer stays inside the window.
 s=await state(page);s=await drag(page,0,s.main.y+10-s.bar.y);
 assert(place(s).y<=20,'the panel should be back at the top',place(s));
 const row=page.locator('#connectedPads tr[data-dot]').nth(3),dot=await row.getAttribute('data-dot');
 await row.click();await frames(page);
 assert(await page.evaluate(()=>selectedDot)===dot,'a click on a row should select that pad');
 const tall=(await state(page)).panel.h;
 s=await press(page,'#padsToggle');
 assert(!s.list&&s.panel.h<tall&&await page.locator('#padsToggle').getAttribute('aria-expanded')==='false','the list should be hidden',s);

 const kept=place(s);
 await saved(page,{panelUndocked:true,panelPosition:kept,padsCollapsed:true});
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);await frames(page);
 s=await state(page);assert(s.floating&&!s.list&&same(place(s),kept),'a reload should keep the panel',{kept,s});
 await switchBoard(page,'a500-rev8a',90000);await frames(page);
 s=await state(page);assert(s.floating&&!s.list&&same(place(s),kept),'another board should keep the panel',{kept,s});

 for(const size of [{width:700,height:900},{width:390,height:700},{width:1440,height:900}]){
  await resizeWindow(page,size);await frames(page);s=await state(page);
  assert(s.floating,'a resize should leave the panel undocked',s);onScreen(s,'the panel should stay on the screen at '+size.width+' × '+size.height);
 }
 s=await press(page,'#panelUndock');
 assert(!s.floating&&s.list,'the list should always show when docked',s);
 await press(page,'#panelUndock');
 await page.locator('#settingsToggle').click();page.once('dialog',dialog=>dialog.accept());
 await page.locator('#resetViewSettings').click();
 await page.waitForFunction(()=>!document.querySelector('main').classList.contains('panel-floating'));await frames(page);
 s=await state(page);assert(!s.floating&&s.list&&s.pressed==='false','Reset view settings should dock the panel',s);
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);
 assert(!(await state(page)).floating,'the panel should stay docked after Reset view settings');
 await done(at);
}

async function checkCards(browser){
 const at=await open(browser,'a500-rev8a'),{page}=at;
 await page.locator('#multiSelect').click();
 for(const net of NETS)await selectLine(page,net);
 await press(page,'#panelUndock');
 let c=await hiddenCards(page);assert(c.cards===13&&!c.hidden,'no card should be under the panel where it undocks',c);
 let s=await drag(page,-3000,0);c=await hiddenCards(page);assert(!c.hidden,'no card should be under the panel at the left',{c,s});
 s=await drag(page,3000,500);c=await hiddenCards(page);assert(!c.hidden,'no card should be under the panel lower at the right',{c,s});
 assert(Math.abs((await page.locator('#traceCards').boundingBox()).width-(s.board.w-20))<=1,'the cards should use the full width when clear of the panel',{cards:await page.locator('#traceCards').boundingBox(),s});
 await press(page,'#panelUndock');
 assert(await page.evaluate(()=>{const box=document.getElementById('traceCards');return !box.style.left&&!box.style.right;}),'docking should leave the cards as they were');
 await done(at);
}

// With every kind of browser storage refused, a change of board carries the panel in the address.
function blockStorage(){
 for(const key of ['indexedDB','localStorage','sessionStorage'])Object.defineProperty(window,key,{configurable:true,get(){throw new Error('blocked for this test');}});
}
async function checkNoStorage(browser){
 const at=await open(browser,'a1200-rev2b',{},blockStorage),{page}=at;
 await press(page,'#panelUndock');await drag(page,-250,90);
 const kept=place(await press(page,'#padsToggle'));
 await switchBoard(page,'a500-rev8a',90000);await frames(page);
 const s=await state(page);
 assert(s.floating&&!s.list&&same(place(s),kept),'the panel should be kept without browser storage',{kept,s});
 assert(!/panel|padsCollapsed/.test(page.url()),'the address should be tidied',page.url());
 await done(at);
}

async function checkTouch(browser,engine,viewport){
 // Firefox has no phone emulation, and only Chromium can be sent a finger's drag.
 const at=await open(browser,'a1200-rev2b',{viewport,hasTouch:true,...(engine==='chromium'?{isMobile:true}:{})}),{page}=at;
 const docked=await state(page);
 await page.locator('#panelUndock').tap();await frames(page);
 let s=await state(page);assert(s.floating,'a tap should undock the panel',s);onScreen(s,'the undocked panel should be on the screen');
 // By search: on a small screen a ground pad can be too small to click.
 await page.locator('#search').fill('GND');await page.locator('#searchResults [role=option]').first().click();
 await page.locator('#connectedPads tbody tr').nth(3).waitFor({state:'attached'});await frames(page);const shown=await listShown(page);
 // On a phone held sideways there is less room, and the area under the bar scrolls.
 assert(shown.height>=(viewport.height<500?40:80),'the list of a large net should be in view',{shown,s:await state(page)});
 // Bringing a row into view, as a click on it can, must not push the title bar out of the panel.
 await page.locator('#connectedPads tbody tr').nth(3).evaluate(row=>row.scrollIntoView({block:'end'}));await frames(page);
 s=await state(page);assert(Math.abs(s.bar.y-s.panel.y)<=2,'the title bar should stay at the top of the panel',s);
 if(engine==='chromium'){
  const session=await at.context.newCDPSession(page),x=s.bar.x+60,y=s.bar.y+s.bar.h/2,before=place(s),step=before.y<200?30:-30;
  const touch=(type,points)=>session.send('Input.dispatchTouchEvent',{type,touchPoints:points});
  await touch('touchStart',[{x,y}]);
  for(let i=1;i<=5;i++)await touch('touchMove',[{x,y:y+i*step}]);
  await touch('touchEnd',[]);await frames(page);
  s=await state(page);assert(Math.abs(place(s).y-(before.y+5*step))<=2,'a finger should drag the panel',{before,after:place(s)});
  // A tap soon after a flick was once ignored.
  await page.waitForTimeout(300);
 }
 await page.locator('#panelUndock').tap();await frames(page);
 s=await state(page);assert(!s.floating&&same(s.panel,docked.panel),'a tap should dock the panel at its size',{docked,s});
 await done(at);
}

(async()=>{
 const results=[];
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  const browser=await engines[name].launch({headless:true});
  try{
   for(const [label,check] of [['desktop',checkDesktop],['cards',checkCards],['no storage',checkNoStorage],
    ['tablet across',b=>checkTouch(b,name,{width:1180,height:820})],['tablet upright',b=>checkTouch(b,name,{width:820,height:1180})],['phone',b=>checkTouch(b,name,{width:390,height:844})],
    ['phone sideways',b=>checkTouch(b,name,{width:667,height:375})]]){
    const start=Date.now();await check(browser);if(process.env.STEPS)console.error(name+' '+label+' '+(Date.now()-start)+' ms');
   }
  }finally{await browser.close();}
  results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results}));
})().catch(error=>{console.error('Undock panel browser test FAILED:',error.stack||error);process.exitCode=1;});
