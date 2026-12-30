'use strict';
// Selecting several traces at once (issue #236). Checks in a real browser, on one board from disk, that:
// - an ordinary click still selects one trace, shows no card and keeps the palette's own highlight colour, and a
//   second click or a click on empty board still clears it;
// - the pin beside the pad, and the one in Connection details, save the trace without turning multi-select on;
//   the pin fades, and goes when the view moves or the side changes;
// - with saved traces, an ordinary click shows one more that the next click replaces, and a click on a saved
//   trace makes it the active one;
// - the toolbar button and the held key add traces, a second click removes only that one, the key does nothing
//   in the search box and is let go when the window loses focus; search, middle click and Connected pads;
// - the cards: text, active card, panel, closing one, colours kept, a second click soon after the first, the
//   pulse (over the trace, others dimmed, steady with reduced motion), Clear all, Esc and Clear selection;
// - only the active trace glows; twelve traces at most; a shape two traces share stays lit; no class is left;
// - the set survives a change of side and, drawn on a canvas, Canvas failing and "Accelerated rendering" being
//   changed both ways; each board gets its own set back after a change of board, a reload and closing the app, as
//   does a trace picked by its track; damaged stored values and older saved views are handled (issue #254);
// - on a phone the cards are slim and stay on screen, and a tap pulses the trace.
// And on a board shown turned (--turned=<id>), that the pin, the pulse and the return to the pad are in place.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {chooseColour,boardContext,waitForApp,switchBoard,viewSaved,drawing}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const pictures=option('pictures',''),turned=option('turned','a4000d-rev2');
const address=board=>pathToFileURL(path.join(root,'index.html')).href+'?board='+board;
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}
// Trace and part of thirteen connections on the A500 Rev 8A, one more than the limit.
const NETS=[['LINE471','U1'],['LINE190','U2'],['LINE314','U7'],['LINE401','U4'],['LINE407','U3'],['LINE200','U8'],['LINE371','U4'],['LINE356','U8'],['LINE379','U3'],['LINE158','U6'],['LINE417','U1'],['LINE426','U5'],['LINE311','U5']];

function tools(page,touch=false){
 const t={
  frames:()=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)))),
  state:()=>page.evaluate(()=>{
   const shown=id=>{const el=document.getElementById(id);return !el.hidden&&el.getClientRects().length>0;};
   return {lines:selections.map(s=>s.line),saved:selections.filter(s=>s.saved).map(s=>s.line),colours:selections.map(s=>s.colour),active:activeSelection?.line||null,selectedLine,multiSelect,held:multiSelectHeld,
    on:document.getElementById('multiSelect').getAttribute('aria-pressed')==='true',cards:[...document.querySelectorAll('.trace-card-open')].map(c=>c.innerText.replace(/\s+/g,' ').trim()),activeCards:document.querySelectorAll('.trace-card.is-active').length,
    pin:shown('tracePin'),keep:shown('keepTrace'),clearAll:shown('clearAllTraces'),message:shown('boardMessage'),pulsing:!!pulsingTrace,info:document.getElementById('selectedInfo').innerText,pads:document.getElementById('connectedPads').innerText,view:{...vb},side};
  }),
  pad:n=>page.evaluate(([line,part])=>{const pads=PADS_BY_LINE.get(line).filter(p=>p.name===part),here=pads.find(p=>(BOARD.manifest.layerToSide[p.layer]||BOARD.manifest.defaultSide)===side);return (here||pads[0]).id;},NETS[n]),
  async click(n,options={}){const at=await page.evaluate(id=>testArt.centre(id),await t.pad(n));if(touch)await page.touchscreen.tap(at.x,at.y);else await page.mouse.click(at.x,at.y,options);await t.frames();return t.state();},
  async empty(){const r=await page.locator('.boardarea').boundingBox(),x=r.x+r.width*.8,y=r.y+r.height*.85;if(touch)await page.touchscreen.tap(x,y);else await page.mouse.click(x,y);await t.frames();return t.state();},
  async press(selector,n=0){const at=page.locator(selector).nth(n);if(touch)await at.tap();else await at.click();await t.frames();return t.state();},
  // The pin lasts five seconds, which can pass between two steps on a slow computer drawing as SVG. So this starts
  // its time again, in the same step as measuring it. checkSingle checks that a click alone shows it.
  async onPin(){const at=await page.evaluate(()=>{if(activeSelection&&!activeSelection.saved)showTracePin(activeSelection);const r=document.getElementById('tracePin').getBoundingClientRect();return r.width?{x:r.x+r.width/2,y:r.y+r.height/2}:null;});assert(at,'there should be a pin to point at');await page.mouse.move(at.x,at.y);return at;},
  async pressPin(){const at=await t.onPin();await page.mouse.click(at.x,at.y);await t.frames();return t.state();},
  // Two real clicks on a card. Playwright's Firefox gives the second its time only when the page has finished with the
  // first, so on a slow computer drawing as SVG they can seem further apart than the half second the app allows. So the
  // second, once the browser itself counts it as a double click, is given a time 100 ms after the first.
  async twice(n){
   await page.evaluate(()=>{let first=0;const near=ev=>{if(ev.detail===1){first=ev.timeStamp;return;}Object.defineProperty(ev,'timeStamp',{value:first+100});window.removeEventListener('click',near,true);};window.addEventListener('click',near,true);});
   await page.locator('.trace-card-open').nth(n).dblclick();await t.frames();return t.state();
  },
  // Waits for the pulse to start or stop. A fixed time can be too short on a slow computer drawing as SVG.
  pulse:(on,what)=>page.waitForFunction(on=>!!pulsingTrace===on,on).catch(()=>{throw new Error(what);}),
  // Every highlighted shape, and whether its trace is the only one that glows, asked of the stylesheet.
  glow:()=>page.evaluate(()=>testArt.inPage(()=>{
   const glows=el=>getComputedStyle(el).filter!=='none',plain=el=>/^(circle|rect)$/.test(el.localName)&&el.classList.contains('draw')||el.classList.contains('pads')||el.localName==='path'&&el.classList.contains('draw');
   return {active:activeSelection.els.filter(plain).every(glows),others:selections.filter(s=>s!==activeSelection).flatMap(s=>s.els).filter(el=>!activeSelection.ids.has(el.id)).some(glows)};
  })),
  colours:(...lines)=>page.evaluate(lines=>testArt.inPage(()=>lines.map(line=>getComputedStyle(selections.find(s=>s.line===line).els.find(e=>e.localName==='path'&&e.classList.contains('draw'))).stroke)),lines),
  colour:async line=>(await t.colours(line))[0],
  leftovers:()=>page.evaluate(()=>testArt.all('[class*="trace-"],.net-selected,.opposite-side-ghost,.opposite-side-ground-ghost,.origin-pulse').length),
  picture:async name=>{if(pictures)await page.screenshot({path:path.join(pictures,name+'.png')});},
  // How far the pad or track first clicked is from the middle of the view, in view units.
  fromMiddle:n=>page.evaluate(n=>{const b=viewBounds(artworkBounds(artworkElement(selections[n].home)));return Math.hypot(b.x-vb.x-vb.w/2,b.y-vb.y-vb.h/2);},n),
  // How far the pulse is drawn from the trace, in pixels, at one pad.
  pulseOffset:()=>page.evaluate(()=>{const pad=pulsingTrace.els.find(e=>/^(circle|rect)$/.test(e.localName)),place=e=>['cx','cy','x','y','r','width','class'].map(n=>n==='class'?e.classList[0]:e.getAttribute(n)).join(),copy=[...document.querySelectorAll('#tracePulse circle,#tracePulse rect')].find(e=>place(e)===place(pad)),r=copy.getBoundingClientRect(),c=testArt.centre(pad.id);return Math.hypot(r.x+r.width/2-c.x,r.y+r.height/2-c.y);})
 };
 return t;
}
async function open(browser,board,options={}){
 const context=await boardContext(browser,{viewport:{width:1440,height:860},...options}),page=await context.newPage(),errors=[];
 page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address(board),{waitUntil:'load'});await waitForApp(page,60000);
 return {context,page,errors,t:tools(page,options.hasTouch)};
}

// Issue #250: the pin in Connection details is under Clear selection, at its size, and takes no width from the details.
async function pinUnderClear(page,where){
 const s=await page.evaluate(()=>{
  const box=id=>{const r=document.getElementById(id).getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,bottom:r.bottom};},keep=document.getElementById('keepTrace');
  const pin=box('keepTrace'),clear=box('clearTrace'),info=box('selectedInfo'),divider=document.querySelector('.connection-divider').getBoundingClientRect().top;
  const seen=document.elementFromPoint(pin.x+pin.w/2,pin.y+pin.h/2)?.closest('button')===keep;
  keep.hidden=true;const without={info:box('selectedInfo'),clear:box('clearTrace')};keep.hidden=false;
  return {pin,clear,info,without,divider,seen};
 });
 assert(s.pin.x===s.clear.x&&s.pin.y>=s.clear.bottom&&s.pin.w===s.clear.w&&s.pin.h===s.clear.h&&s.seen&&s.pin.bottom<=s.divider,'the pin should be under Clear selection '+where,s);
 assert(s.info.w===s.without.info.w&&s.clear.x===s.without.clear.x&&s.clear.y===s.without.clear.y,'the pin should take no width and not move Clear selection '+where,s);
}
// Issue #314: the pad's tooltip is drawn over the pin, so the pin keeps off the tooltip's side of the pad, whichever
// side that is. The real tooltip is checked after a click, then one is placed on each of the four sides in turn.
async function pinClearOfTooltip(page,id){
 const s=await page.evaluate(id=>{
  const tip=document.getElementById('padTooltip'),pin=document.getElementById('tracePin'),c=testArt.centre(id);
  const measure=()=>{const p=pin.getBoundingClientRect(),o=tip.getBoundingClientRect(),h=Math.sign(o.x+o.width/2-c.x),v=Math.sign(o.y+o.height/2-c.y);
   return {shown:!pin.hidden&&!tip.hidden,overlap:p.left<o.right&&p.right>o.left&&p.top<o.bottom&&p.bottom>o.top,sameCorner:Math.sign(p.x+p.width/2-c.x)===h&&Math.sign(p.y+p.height/2-c.y)===v,h,v};};
  const clicked=measure(),placed=[];
  for(const h of [1,-1])for(const v of [1,-1]){
   const o=tip.getBoundingClientRect();tip.style.left=c.x+(h>0?14:-14-o.width)+'px';tip.style.top=c.y+(v>0?14:-14-o.height)+'px';
   showTracePin(activeSelection,c);placed.push(measure());
  }
  tip.hidden=true;
  return {clicked,placed};
 },id);
 assert([s.clicked,...s.placed].every(r=>r.shown&&!r.overlap&&!r.sameCorner),'the pin should keep off the side of the pad tooltip',s);
}
async function checkSingle({page,t}){
 let s=await t.click(0);
 assert(s.lines.length===1&&!s.saved.length&&!s.cards.length&&s.pin&&s.keep&&!s.on,'an ordinary click should select one trace, with a pin and no card',s);
 assert(await t.colour(NETS[0][0])==='rgb(255, 240, 0)','a single trace should keep the highlight colour of the palette');
 await t.picture('pin');await pinClearOfTooltip(page,await t.pad(0));await pinUnderClear(page,'on a desktop');
 // The pin is beside the pad, inside the viewer.
 const gap=await page.evaluate(id=>{showTracePin(activeSelection);const p=document.getElementById('tracePin').getBoundingClientRect(),c=testArt.centre(id),v=viewerRect();return {far:Math.hypot(p.x+p.width/2-c.x,p.y+p.height/2-c.y),inside:p.left>=v.left&&p.top>=v.top&&p.right<=v.right&&p.bottom<=v.bottom};},await t.pad(0));
 assert(gap.far<70&&gap.inside,'the pin should be beside the pad',gap);
 s=await t.click(0);assert(!s.lines.length&&!s.pin&&!s.keep&&await page.locator('#clearTrace').isDisabled(),'a second click should clear it',s);
 await t.click(0);s=await t.click(1);assert(s.lines.join()===NETS[1][0],'another click should replace it',s);
 s=await t.empty();assert(!s.lines.length,'a click on empty board should clear it',s);
 await t.click(0);await page.mouse.move(900,700);await page.mouse.wheel(0,-100);await t.frames();s=await t.state();assert(!s.pin&&s.keep,'the pin should go when the view moves, and the one in the panel stay',s);
 await page.locator('#fit').click();await t.empty();
 // It fades by itself, but not while it is pointed at.
 // fixed wait: longer than the five seconds after which it would fade
 await t.click(0);await t.onPin();await page.waitForTimeout(5700);assert((await t.state()).pin,'the pin should stay while it is pointed at');
 const left=Date.now();await page.mouse.move(900,700);await page.waitForFunction(()=>document.getElementById('tracePin').hidden,null,{timeout:15000});assert(Date.now()-left>=5000,'the pin should stay for five seconds',Date.now()-left); // Or more on a slow page.
 await t.empty();
}
async function checkSaved({page,t}){
 await t.click(0);let s=await t.pressPin();
 assert(s.saved.join()===NETS[0][0]&&!s.on&&!s.pin&&!s.keep&&s.cards.length===1&&!s.clearAll,'the pin should save the trace and leave multi-select off',s);
 s=await t.click(1);assert(s.lines.length===2&&s.saved.length===1&&s.active===NETS[1][0]&&s.cards.length===1,'the next click should be an ordinary selection',s);
 s=await t.click(4);assert(s.lines.length===2&&s.active===NETS[4][0],'and be replaced by the one after',s);
 s=await t.empty();assert(s.lines.join()===NETS[0][0]&&s.active===NETS[0][0]&&s.selectedLine===NETS[0][0],'empty board should clear only the ordinary one',s);
 s=await t.empty();assert(s.lines.length===1,'empty board should never clear a saved trace',s);
 await t.click(1);s=await t.press('#keepTrace');assert(s.saved.length===2&&s.clearAll,'the pin in Connection details should save too',s);
 s=await t.click(0);assert(s.lines.length===2&&s.active===NETS[0][0]&&s.activeCards===1&&/_AS/.test(s.info),'a click on a saved trace should make it active',s);
}
async function checkSeveral({page,t}){
 await t.click(4);let s=await t.press('#multiSelect');
 assert(s.on&&s.saved.length===3&&!s.pin,'turning multi-select on should save the ordinary selection',s);
 s=await t.empty();assert(s.lines.length===3,'empty board should do nothing while it is on',s);
 s=await t.click(4);assert(s.lines.length===2&&!s.lines.includes(NETS[4][0]),'a second click should remove only that trace',s);
 s=await t.click(2);assert(s.cards.some(c=>/^U7 · pin \d+ TICK$/.test(c)),'a card should show the pin function instead of a made-up net name',s.cards);
 assert(s.colours.join()==='0,1,2','a freed colour should be used again',s);
 s=await t.press('#multiSelect');assert(!s.on&&s.saved.length===3,'turning it off should keep the traces',s);
 // The held key.
 const key=await page.evaluate(()=>PCBKeyboard.multiSelectKey(navigator.platform).key);
 await page.keyboard.down(key);assert((await t.state()).on,'holding the key should turn it on');
 s=await t.click(4,);assert(s.saved.length===4,'a click with the key held should add a trace',s);
 await page.keyboard.up(key);assert(!(await t.state()).on,'letting go should turn it off');
 await page.keyboard.down(key);await page.evaluate(()=>window.dispatchEvent(new Event('blur')));assert(!(await t.state()).on,'losing focus should turn it off');await page.keyboard.up(key);
 await page.locator('#search').focus();await page.keyboard.down(key);assert(!(await t.state()).on,'the key should do nothing in the search box');await page.keyboard.up(key);
 // Search: a selected trace is shown, not removed.
 const wide=(await t.state()).view.w;
 await page.evaluate(id=>selectDot(id,true),await t.pad(1));s=await t.state();assert(s.saved.length===4&&s.active===NETS[1][0]&&s.view.w<wide,'a search result on a saved trace should show it',s);
 await page.locator('#fit').click();
 s=await t.click(0,{button:'middle'});assert(s.lines.length===4&&s.active===NETS[0][0]&&s.view.w<wide,'a middle click on a saved trace should zoom to it and keep the rest',s);
 await page.locator('#fit').click();await page.evaluate(()=>{if(ghostOpposite)document.getElementById('showOppositeSide').click();});
 // A row in Connected pads moves within the active trace.
 const colours=s.colours.join();await page.locator('#connectedPads tr[data-dot]').first().click();await t.frames();s=await t.state();
 assert(s.lines.length===4&&s.active===NETS[0][0]&&s.colours.join()===colours&&s.cards.length===4,'Connected pads should not change the set',s);
 await page.locator('#fit').click();
}
async function checkCards({page,t}){
 const before=await t.state();let s=await t.press('.trace-card-open',1);
 assert(s.active===NETS[1][0]&&s.activeCards===1&&/A_1/.test(s.info)&&/U2/.test(s.pads)&&JSON.stringify(s.view)===JSON.stringify(before.view),'a card should switch the panel and leave the view',s);
 await page.mouse.move(900,700);await t.pulse(false,'a card no longer pointed at should not pulse');
 await page.locator('.trace-card-open').first().hover();await t.pulse(true,'pointing at a card should pulse its trace');s=await t.state();
 assert(s.pulsing&&s.active===NETS[1][0],'pointing at a card should pulse its trace and leave the panel',s);
 const off=await t.pulseOffset();assert(off<1.5,'the pulse should lie over the trace',off);
 assert(await page.evaluate(()=>testArt.all('.trace-dim').length>0&&!testArt.all('.trace-dim').some(el=>pulsingTrace.ids.has(el.id))),'the other traces should dim');
 await t.picture('pulse');
 await page.mouse.move(900,700);await t.pulse(false,'the pulse should stop');assert(await page.evaluate(()=>!testArt.all('.trace-dim').length),'and dim nothing');
 // Tab does the same.
 await page.locator('.trace-card-close').first().focus();await page.keyboard.press('Tab');assert((await t.state()).pulsing,'reaching a card with Tab should pulse its trace');await page.evaluate(()=>document.activeElement.blur());assert(!(await t.state()).pulsing,'leaving the card should stop the pulse');
 // Twice in a row: back to the first pad, on its own side, at the same zoom.
 await page.locator('#zoomIn').click();const home=await page.evaluate(()=>getElementSide(artworkElement(selections[1].home)));if((await t.state()).side===home)await page.locator('#sideToggle').click();
 const zoom=(await t.state()).view.w;assert((await t.state()).side!==home,'the test should start on the other side');
 s=await t.twice(1);
 assert(await t.fromMiddle(1)<.5&&Math.abs(s.view.w-zoom)<.01&&s.side===home,'two clicks on a card should bring back the pad first clicked',s);
 // The coloured edge is part of the card.
 const edge=await page.locator('.trace-card').first().boundingBox();await page.mouse.click(edge.x+2,edge.y+edge.height/2);await t.frames();s=await t.state();
 assert(s.active===NETS[0][0]&&s.activeCards===1,'one click on a card\'s coloured edge should select its trace',s);
 // Middle click: the same view as a middle click on the board gives, and nothing added or removed.
 const count=s.lines.length;await page.locator('.trace-card-open').nth(1).click({button:'middle'});await t.frames();s=await t.state();
 const whole=await page.evaluate(()=>{const v=viewBounds(selectionBounds()),view={...vb};zoomToSelection();return {fits:(()=>{const r=viewerRect(),k=viewScale(view,r),w=r.width/k,h=r.height/k,cx=view.x+view.w/2,cy=view.y+view.h/2;return Math.abs(v.x-cx)+v.width/2<=w/2&&Math.abs(v.y-cy)+v.height/2<=h/2;})(),same:JSON.stringify(view)===JSON.stringify(vb),opposite:ghostOpposite};});
 assert(s.active===NETS[1][0]&&s.lines.length===count&&s.view.w!==zoom&&whole.fits&&whole.same&&whole.opposite,'a middle click on a card should select its trace and zoom to all of it',{s,whole});
 await page.locator('.trace-card-close').nth(1).click({button:'middle'});assert((await t.state()).lines.length===count,'a middle click on the cross should do nothing');
 await page.evaluate(()=>{const box=document.getElementById('showOppositeSide');if(box.checked)box.click();});
 await page.mouse.move(900,700);await page.locator('#fit').click();
 // Closing one keeps the rest as they were, and shows the last one used.
 const colour=await t.colour(NETS[2][0]);s=await t.press('.trace-card-close',1);
 assert(s.lines.length===3&&!s.lines.includes(NETS[1][0])&&s.active===NETS[0][0]&&await t.colour(NETS[2][0])===colour,'closing a card should remove only its trace',s);
 await page.locator('#sideToggle').click();await t.frames();assert((await t.state()).lines.length===3,'the set should survive a change of side');await page.locator('#sideToggle').click();
 assert(await page.evaluate(()=>document.querySelector('#clearAllTraces svg').innerHTML===document.querySelector('#clearTrace svg').innerHTML),'Clear all should have the eraser');
 s=await t.press('#clearAllTraces');assert(!s.lines.length&&!s.cards.length&&!s.clearAll&&await t.leftovers()===0,'Clear all should clear everything',s);
}
async function checkLimit({page,t}){
 await t.press('#multiSelect');
 for(let n=0;n<NETS.length;n++)await page.evaluate(id=>selectDot(id,false,false,true),await t.pad(n));
 let s=await t.state();assert(s.lines.length===12&&new Set(s.colours).size===12&&s.message&&!s.lines.includes(NETS[12][0]),'there should be twelve traces at most, with a message',s);
 await t.picture('twelve');
 let glow=await t.glow();assert(glow.active&&!glow.others,'only the active trace should glow',glow);
 await t.press('.trace-card-open',2);glow=await t.glow();assert(glow.active&&!glow.others,'the glow should follow the card',glow);
 const twelve=NETS.slice(0,12).map(([line])=>line);let shades=new Set(await t.colours(...twelve));assert(shades.size===12,'twelve traces should have twelve colours',[...shades]);
 await chooseColour(page,'white');await t.frames();shades=new Set(await t.colours(...twelve));
 assert(shades.size===12&&shades.has('rgb(0, 71, 171)'),'the White palette should have its own twelve colours',[...shades]);await t.picture('twelve-white');await chooseColour(page,'green');
 // A shape that two traces share stays lit when one of them goes.
 const shared=await page.evaluate(()=>{const [a,b]=selections,el=b.els[0];a.els.push(el);a.ids.add(el.id);removeSelection(a);const lit=el.classList.contains('net-selected')&&el.classList.contains('trace-colour-2')&&!el.classList.contains('trace-colour-1');return lit;});
 assert(shared,'a shared shape should stay highlighted in the other trace\'s colour');
 await page.mouse.move(900,700);await page.keyboard.press('Escape');s=await t.state();assert(!s.lines.length&&await t.leftovers()===0,'Esc should clear everything and leave no class behind',s);
 await t.press('#multiSelect');
}
const settled=s=>JSON.stringify({...s,pin:0,pulsing:0,message:0,view:Object.values(s.view).map(v=>Math.round(v*100))});
async function checkDrawingChanges({page,t}){
 await t.click(0);await t.pressPin();await t.click(1);await t.press('#keepTrace');await t.click(4);await t.press('.trace-card-open',0);
 const change=async()=>{
  await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);
  await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&typeof selections!=='undefined'&&selections.length);await t.frames();
 };
 // First with an ordinary selection beside the saved ones, then with multi-select on.
 for(const to of ['svg','canvas']){
  if(to==='canvas')await t.press('#multiSelect');
  const before=settled(await t.state());await change();const after=settled(await t.state());
  assert(await page.evaluate(()=>testArt.drawnAs())===to&&before===after,'the set should survive a change to '+to,{before,after});
 }
 let s=await t.state();assert(s.on,'multi-select should still be on');
 // Damaged values, read as at the start of a page.
 const entry=over=>({rawLine:'LINE190',dot:null,origin:null,home:null,colour:1,saved:true,used:1,...over});
 for(const [what,value,lines] of [['nothing',null,0],['text','{',0],['no list',{items:'x'},0],['an empty list',{items:[]},0],['good entries',{active:0,items:[entry(),entry({rawLine:'LINE471',colour:0})]},2],['a repeated trace and colour',{items:[entry(),entry({colour:5}),entry({rawLine:'LINE471'})]},1],['bad entries',{active:9,items:[null,entry({rawLine:'constructor'}),entry({rawLine:7}),entry({colour:'1'}),entry({colour:99}),entry({dot:'<b>',home:'',origin:{}})]},1]]){
  await page.evaluate(value=>{
   clearTrace();restoreSelections(value);
  },value);
  s=await t.state();assert(s.lines.length===lines&&(!lines||s.lines[0]==='LINE190'),'stored '+what+' should be handled',s);
 }
 await page.evaluate(()=>clearTrace());await t.click(0);
 // Canvas failing: the board goes back to SVG in the same page.
 await t.pressPin();await t.click(1);await t.press('#keepTrace');
 await page.evaluate(()=>{const broken=()=>{throw new Error('forced by the test');};for(const name of ['fill','stroke','drawImage'])CanvasRenderingContext2D.prototype[name]=broken;vb.x+=1;setViewBox();});
 await page.waitForFunction(()=>testArt.drawnAs()==='svg');s=await t.state();assert(s.saved.length===2&&s.cards.length===2&&await page.evaluate(()=>testArt.all('.net-selected').every(el=>document.contains(el))),'the set should survive Canvas failing',s);
 s=await t.click(4);assert(s.lines.length===3,'and go on working as SVG',s);s=await t.press('#clearTrace');assert(!s.lines.length&&await t.leftovers()===0,'and be cleared',s);
}
// Issue #254: each board keeps its own set.
async function checkKept(browser){
 let {context,page,errors,t}=await open(browser,'a500-rev8a');
 const same=async(before,what)=>{await t.frames();const after=settled(await t.state());assert(before===after,'the set should survive '+what,{before,after});};
 await t.press('#multiSelect');for(const n of [0,1,2])await t.click(n);await t.press('.trace-card-open',1);
 const several=settled(await t.state());
 await switchBoard(page,'a600-rev2a');let s=await t.state();assert(!s.lines.length&&!s.on,'another board should not get the set',s);
 // The other board has a set of its own: a trace picked by its track, not kept.
 const track=await page.evaluate(()=>[...ELEMENT_TO_LINE].find(([id,line])=>{const el=artworkElement(id),n=(PADS_BY_LINE.get(canonicalLineId(line))||[]).length;return el?.localName==='path'&&getElementSide(el)===side&&n>1&&n<20&&testArt.reach(id);})[0]);
 const at=await page.evaluate(id=>testArt.reach(id),track);await page.mouse.click(at.x,at.y);await t.frames();s=await t.state();
 assert(s.lines.length===1&&!s.saved.length&&await page.evaluate(id=>selectedDot===null&&activeSelection.origin===id,track),'the track should be selected',s);
 const single=settled(s);
 await switchBoard(page,'a500-rev8a');await same(several,'a change of board and back');
 await switchBoard(page,'a600-rev2a');await same(single,'a change of board, when picked by a track');
 assert(await page.evaluate(id=>artworkElement(id).classList.contains('origin-pulse'),track),'the track picked should be marked again');
 await switchBoard(page,'a500-rev8a');
 // Each kind of change is saved by itself: one trace removed, multi-select off, one trace kept.
 await t.press('.trace-card-close',0);await viewSaved(page);await t.press('#multiSelect');await viewSaved(page);await t.click(4);await t.press('#keepTrace');await viewSaved(page);
 const changed=settled(await t.state());await page.reload();await waitForApp(page,60000);await same(changed,'a reload');
 // Closing the app: a new page in the same browser.
 await page.close();page=await context.newPage();page.setDefaultTimeout(20000);page.on('pageerror',e=>errors.push(e.message));t=tools(page);
 await page.goto(address('a500-rev8a'),{waitUntil:'load'});await waitForApp(page,60000);await same(changed,'closing the app');
 // A pad that a later version has on another trace comes back with the trace it is on now.
 const moved=await page.evaluate(id=>{clearTrace();restoreSelections({items:[{rawLine:'LINE190',dot:id,home:id,colour:0,saved:true,used:1}]});return selections.map(item=>item.line).join();},await t.pad(0));
 assert(moved===NETS[0][0],'the board should decide which trace a stored pad is on',moved);
 // Multi-select comes back with nothing selected, Clear all is remembered, and Reset view settings turns it off.
 await page.evaluate(()=>clearTrace());await t.press('#multiSelect');await viewSaved(page);await page.reload();await waitForApp(page,60000);s=await t.state();
 assert(s.on&&!s.lines.length&&!s.cards.length,'an empty set should come back empty, with multi-select as it was',s);
 page.once('dialog',d=>d.accept());await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();await page.waitForFunction(()=>!multiSelect);await viewSaved(page);
 // The reset saves the view at once, and again 250 ms after its last change. That second save would replace the view written
 // below, if it came before the reload, so wait until none is due. A change of the viewer's size is only seen in the next frame.
 await t.frames();await page.waitForFunction(()=>boardViewSaveTimer===null);
 // A view saved by an earlier version has only a pad.
 await page.evaluate(async id=>{const view=await PCBStorage.getBoardView(BOARD.manifest.id);delete view.selections;await PCBStorage.setBoardView(BOARD.manifest.id,{...view,lastSelectedPad:id});},await t.pad(0));
 await page.reload();await waitForApp(page,60000);s=await t.state();assert(s.lines.join()===NETS[0][0]&&!s.saved.length&&!s.on,'the pad in an older saved view should come back',s);
 assert(!errors.length,'page errors: '+errors.join('; '));await context.close();
}
async function checkPhone(browser){
 const {context,page,errors,t}=await open(browser,'a500-rev8a',{viewport:{width:390,height:800},hasTouch:true});
 await page.evaluate(id=>selectDot(id,false),await t.pad(0));await pinUnderClear(page,'on a phone');await page.evaluate(()=>clearTrace());
 await page.evaluate(ids=>ids.forEach(id=>{selectDot(id,false,false,true);saveSelection();}),await Promise.all([0,1,2,3,5,6].map(n=>t.pad(n))));
 await t.picture('phone');
 const cards=await page.evaluate(()=>{const area=document.querySelector('.boardarea').getBoundingClientRect();return [...document.querySelectorAll('.trace-card')].map(c=>c.getBoundingClientRect()).map(r=>({height:r.height,inside:r.left>=area.left&&r.right<=area.right}));});
 assert(cards.length===7&&cards.every(c=>c.height<=28&&c.inside),'the cards on a phone should be slim and wrap',cards);
 // The pulse lasts three seconds, which can pass before the next step, so it is noted as it starts.
 await page.evaluate(()=>{const start=pulseTrace;window.pulsed=null;pulseTrace=(...given)=>{start(...given);window.pulsed=pulsingTrace?.line||null;};});
 let s=await t.press('.trace-card-open',1);assert(s.active===NETS[1][0]&&await page.evaluate(()=>window.pulsed)===NETS[1][0],'a tap on a card should switch the panel and pulse the trace',s);
 await t.pulse(false,'the pulse after a tap should end');
 assert(!errors.length,'page errors on a phone: '+errors.join('; '));await context.close();
}
async function checkTurned(browser){
 const {context,page,errors,t}=await open(browser,turned,{reducedMotion:'reduce'});
 const id=await page.evaluate(()=>{const v=viewerRect();return BOARD.pads.find(p=>{const line=canonicalLineId(p.traceId),n=(PADS_BY_LINE.get(line)||[]).length;if(p.name==='Via'||n<4||n>20||!LINE_BY_ID[line]||BOARD.isGroundLine(line))return false;const c=testArt.centre(p.id);return testArt.hit(c.x,c.y)===testArt.el(p.id)&&c.x>v.left+300&&c.y>v.top+200;}).id;});
 const at=await page.evaluate(id=>testArt.centre(id),id);await page.mouse.click(at.x,at.y);await t.frames();
 const far=await page.evaluate(({x,y})=>{showTracePin(activeSelection);const p=document.getElementById('tracePin').getBoundingClientRect();return Math.hypot(p.x+p.width/2-x,p.y+p.height/2-y);},at);assert(far>5&&far<70,'the pin should be beside the pad on a turned board',far);
 await t.pressPin();await page.locator('.trace-card-open').hover();await t.pulse(true,'pointing at a card should pulse its trace on a turned board');
 const off=await t.pulseOffset();assert(off<1.5,'the pulse should lie over the trace on a turned board',off);
 assert(await page.evaluate(()=>{const s=getComputedStyle(document.getElementById('tracePulse'));return s.animationName==='none'&&Number(s.opacity)>.5;}),'with reduced motion the trace should stay bright');
 await page.locator('#zoomIn').click();await t.twice(0);assert(await t.fromMiddle(0)<.5,'two clicks on a card should centre the pad on a turned board');
 assert(!errors.length,'page errors on a turned board: '+errors.join('; '));await context.close();
}
// Each group has a page of its own, and two groups run at a time, each in a browser of its own: in Firefox, using one
// page takes the focus from the others in the same browser, and a card that loses the focus stops the pulse.
async function checkAll(engine){
 const group=(...checks)=>async browser=>{
  const at=await open(browser,'a500-rev8a');
  for(const check of checks){const start=Date.now();await check(at);if(process.env.STEPS)console.error(check.name+' '+(Date.now()-start)+' ms');}
  assert(!at.errors.length,'page errors: '+at.errors.join('; '));await at.context.close();
 };
 const groups=[group(checkSingle),group(checkSaved,checkSeveral,checkCards),...(drawing==='canvas'?[group(checkDrawingChanges)]:[]),group(checkLimit),checkKept,checkPhone,checkTurned];
 const lane=async()=>{const browser=await engine.launch({headless:true});try{for(let next;(next=groups.shift());)await next(browser);}finally{await browser.close();}};
 await Promise.all([lane(),lane()]);
}
(async()=>{
 const results=[];
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);await checkAll(engines[name]);results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results}));
})().catch(error=>{console.error('Trace multi-select browser test FAILED:',error.stack||error);process.exitCode=1;});
