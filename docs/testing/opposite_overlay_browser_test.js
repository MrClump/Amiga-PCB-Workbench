'use strict';
// Issue #58: "Opposite Transparency", the whole opposite layer drawn over the side in view, opened from disk.
// On every board and side:
// - it is off to begin with, and turning it on and off again leaves the same picture as before;
// - turned on, the picture is the one the browser paints when the opposite groups are laid over the side in
//   view as live SVG, built here from the manifest and not by the app;
// - the pad or track under the pointer is the same with it on and off.
// Then, on a few boards: it and "Show opposite" do not affect each other; a selected net stays in it; each
// board keeps its own value, and a damaged one means off; the reset; browsers with less storage; the button
// is gone while the board is drawn as SVG, by choice or after a failure; mouse, keyboard and touch use; and
// that the toolbar and the panel fit.
// It checks both drawings itself, so CI does not run it again with --drawing=svg.
const assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,showSide,switchBoard,viewSaved}=require('./ui_helpers.js');
const index=pathToFileURL(path.resolve('index.html')).href;
global.window={};require(path.resolve('js/board-registry.js'));
// --boards=<ids> compares the drawing on only those boards. The checks on a few boards always run.
const boardArg=(process.argv.find(a=>a.startsWith('--boards='))||'').slice('--boards='.length).split(',').filter(Boolean);
const REGISTERED=window.PCB_BOARD_REGISTRY.map(board=>board.id),BOARDS=boardArg.length?boardArg:REGISTERED;
for(const id of BOARDS)assert(REGISTERED.includes(id),'Unknown board: '+id);
const DESKTOP={width:1300,height:900},OPACITY=.35;
// The largest share of the picture, in per cent, that may clearly differ from the live SVG. The fitted view
// has tracks a pixel wide, whose edges the two smooth differently.
const LIMIT=.5;

async function open(context,board,errors,tools){
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 if(tools)await page.addInitScript(pageTools,tools);
 await page.goto(index+(board?'?board='+board:''));await waitForApp(page,60000);return page;
}
const state=page=>page.evaluate(()=>({board:BOARD.manifest.id,drawing:renderer?'canvas':'svg',opacity:overlayOpacity,shown:!overlayToggle.parentElement.hidden,open:!overlayPanel.hidden&&!overlayToggle.parentElement.hidden,expanded:overlayToggle.getAttribute('aria-expanded'),
 title:overlayToggle.title,name:overlayToggle.getAttribute('aria-label'),lit:overlayToggle.classList.contains('is-on'),value:overlayValue.textContent,spoken:overlayOpacityInput().getAttribute('aria-valuetext'),slider:Number(overlayOpacityInput().value),
 opposite:showOppositeSide.checked,side,selected:selectedLine,focus:document.activeElement.id}));
// The app's variable overlayOpacity hides the global that the browser makes for the slider's ID.
const helpers=()=>{window.overlayOpacityInput=()=>document.getElementById('overlayOpacity');};
const context=async(browser,options={})=>{const c=await browser.newContext({viewport:DESKTOP,reducedMotion:'reduce',...options});await c.addInitScript(helpers);await c.setOffline(true);return c;};
const set=(page,percent)=>page.evaluate(percent=>{const slider=overlayOpacityInput();slider.value=String(percent);slider.dispatchEvent(new Event('input',{bubbles:true}));slider.dispatchEvent(new Event('change',{bubbles:true}));},percent);
async function shows(page,percent,where){
 const s=await state(page),text=percent?percent+'%':'Off';
 assert.deepEqual([Math.round(s.opacity*100),s.shown,s.title,s.name,s.lit,s.value,s.spoken,s.slider],[percent,true,'Opposite Transparency: '+text.toLowerCase(),'Opposite Transparency: '+text.toLowerCase(),percent>0,text,text,percent],where);
 return s;
}
const settle=page=>page.evaluate(()=>new Promise(done=>{const wait=()=>document.getElementById('pcbSvg').classList.contains('viewport-moving')?setTimeout(wait,20):requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)));wait();}));
const shot=async page=>{await settle(page);return page.locator('.boardarea').screenshot();};
// The share of pixels with nothing close in colour within one pixel of the place in the other picture.
const compare=(judge,a,b)=>judge.evaluate(async images=>{
 const read=async data=>{const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const c=canvas.getContext('2d',{willReadFrequently:true});c.drawImage(image,0,0);return {w:image.width,h:image.height,d:c.getImageData(0,0,image.width,image.height).data};};
 const [p,q]=await Promise.all(images.map(read));if(p.w!==q.w||p.h!==q.h)return 100;
 const far=(x,i,y,j)=>Math.abs(x[i]-y[j])>48||Math.abs(x[i+1]-y[j+1])>48||Math.abs(x[i+2]-y[j+2])>48;
 const lonely=(x,y,px,py)=>{const i=(py*p.w+px)*4;for(let ny=Math.max(0,py-1);ny<=Math.min(p.h-1,py+1);ny++)for(let nx=Math.max(0,px-1);nx<=Math.min(p.w-1,px+1);nx++)if(!far(x,i,y,(ny*p.w+nx)*4))return false;return true;};
 let count=0;for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){const i=(y*p.w+x)*4;if(far(p.d,i,q.d,i)&&(lonely(p.d,q.d,x,y)||lonely(q.d,p.d,x,y)))count++;}
 return 100*count/(p.w*p.h);
},[a.toString('base64'),b.toString('base64')]);

async function boards(browser,name,errors,waiting){
 for(let board;(board=waiting.shift());){
  const c=await context(browser),judge=await c.newPage(),page=await open(c,board,errors),plain=await open(c,board,errors,'svg');let worst=0;
  const sides=await page.evaluate(()=>Object.keys(BOARD.manifest.sides));
  await shows(page,0,board+': off to begin with');
  for(const side of sides){
   const where=`${name} ${board} ${side}`;
   await showSide(page,side);await showSide(plain,side);
   const before=await shot(page),points=()=>page.evaluate(()=>{const box=document.getElementById('pcbSvg').getBoundingClientRect(),found=[];for(let i=0;i<300;i++)found.push(renderer.elementAt(box.left+box.width*((i*.61803)%1),box.top+box.height*((i*.75488)%1))?.id||null);return found;}),under=await points();
   await set(page,OPACITY*100);
   assert.deepEqual(await points(),under,where+': the pointer finds something else with the overlay on');
   // The same thing as live SVG: the groups of the opposite sides that this side does not show, in one
   // see-through group, before the first group that every side shows.
   const laid=await plain.evaluate(opacity=>{
    const all=BOARD.manifest.sides,here=all[side].groups,opposite=all[side].opposite||Object.keys(all).filter(key=>key!==side);
    const drawbox=document.getElementById('svg_drawbox'),groups=[...drawbox.children],on=(key,id)=>all[key].groups[id];
    const over=document.createElementNS('http://www.w3.org/2000/svg','g');over.id='testOverlay';over.setAttribute('opacity',opacity);
    for(const group of groups)if(!here[group.id]&&opposite.some(key=>on(key,group.id))){const copy=group.cloneNode(true);copy.setAttribute('visibility','visible');copy.style.setProperty('--trace','#ff9a3c');over.append(copy);}
    const shared=groups.find(group=>group.childElementCount&&Object.keys(all).every(key=>on(key,group.id)));
    drawbox.insertBefore(over,shared);return {groups:over.children.length,before:shared?.id};
   },OPACITY);
   assert(laid.groups>0&&laid.before,where+': nothing to lay over it: '+JSON.stringify(laid));
   const after=await shot(page),off=await compare(judge,after,await shot(plain));worst=Math.max(worst,off);
   assert(off<=LIMIT,`${where}: ${off.toFixed(2)}% of the picture differs from the live SVG`);
   // At 100%, because planes on both faces of a board differ too little in colour through a faint overlay.
   await set(page,100);assert(await compare(judge,before,await shot(page))>5,where+': the overlay hardly shows');
   await plain.evaluate(()=>document.getElementById('testOverlay').remove());
   await set(page,0);
   assert.equal(await compare(judge,before,await shot(page)),0,where+': turned off again, the picture is not as before');
  }
  await c.close();
  console.log(`${name} ${board}: ${sides.length} sides, at most ${worst.toFixed(2)}% different from live SVG`);
 }
}

// It and "Show opposite" are separate: neither changes the other's control, ghosts or drawing.
async function withShowOpposite(browser,name,errors){
 const c=await context(browser),page=await open(c,'cd32-rev3',errors);
 const tip=page.locator('.opposite-control');assert.equal(await tip.getAttribute('title'),'Show opposite traces/pads');assert.equal(await tip.getAttribute('aria-label'),'Show opposite traces/pads');
 assert.equal(await page.getByRole('checkbox',{name:'Show opposite traces/pads'}).count(),1,'the accessible name of Show opposite');
 const ghosts=()=>page.evaluate(()=>[...renderer.element('svg_drawbox').querySelectorAll('.opposite-side-ghost,.opposite-side-ground-ghost')].map(el=>el.id).sort());
 const nets=await page.evaluate(()=>({ground:Object.keys(LINE_BY_ID).find(id=>BOARD.isGroundLine(id)&&BOARD.canonicalTraceId(id)===id),signal:[...PADS_BY_LINE].find(([id,pads])=>!BOARD.isGroundLine(id)&&pads.length>5&&pads.length<40&&new Set(pads.map(p=>BOARD.manifest.layerToSide[p.layer])).size>1)[0]}));
 for(const [kind,net] of Object.entries(nets)){
  await page.evaluate(net=>traceLine(net),net);
  for(const side of ['TOP','BOT']){
   await showSide(page,side);const seen={};
   for(const percent of [0,40])for(const ticked of [false,true]){
    await set(page,percent);if(await page.locator('#showOppositeSide').isChecked()!==ticked)await tip.click();
    const s=await shows(page,percent,`${kind} ${side}: Show opposite ${ticked}`);assert.equal(s.opposite,ticked,'the overlay changed Show opposite');assert.equal(s.selected,net,'the selection was lost');
    const key=String(ticked),list=await ghosts();assert.equal(list.length>0,ticked,`${kind} ${side}: ghosts with Show opposite ${ticked}`);
    if(seen[key])assert.deepEqual(list,seen[key],`${kind} ${side}: the overlay changed the ghosts`);seen[key]=list;
   }
  }
 }
 await c.close();
}
// A selected net is still drawn in the overlay, though "Show opposite" is off. A point on an opposite track
// with nothing over it is plain orange at 100%, before and after its net is selected.
// The connector fingers are left out: silver contacts cover them (issue #217).
async function selectedNetStays(browser,name,errors){
 const c=await context(browser),judge=await c.newPage(),page=await open(c,'cd32-rev3',errors);await set(page,100);
 // The app's content security policy does not allow data: pictures, so a blank page reads them.
 const pixel=async at=>{await settle(page);const png=await page.screenshot({clip:{x:at.x-2,y:at.y-2,width:5,height:5}});return judge.evaluate(async data=>{const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();const canvas=document.createElement('canvas');canvas.width=canvas.height=5;const x=canvas.getContext('2d');x.drawImage(image,0,0);return [...x.getImageData(2,2,1,1).data.slice(0,3)];},png.toString('base64'));};
 const orange=colour=>[255,154,60].every((v,i)=>Math.abs(v-colour[i])<=12);
 const tracks=await page.evaluate(()=>[...renderer.element('svg_drawbox').querySelectorAll('path.draw')].filter(el=>getElementSide(el)==='BOT'&&ELEMENT_TO_LINE.has(el.id)&&!BOARD.isGroundLine(ELEMENT_TO_LINE.get(el.id))&&!hoverablePadGeometryLine(el,el.id)).map(el=>({id:el.id,length:Math.max(renderer.bounds(el).width,renderer.bounds(el).height)})).filter(t=>t.length>60).slice(0,40).map(t=>t.id));
 let tried=0;
 for(const id of tracks){
  const at=await page.evaluate(id=>{clearTrace();centerOnSvgElement(id,2);const el=renderer.element(id),p=el.getPointAtLength(el.getTotalLength()/2),box=document.getElementById('pcbSvg').getBoundingClientRect(),k=viewScale(vb,box);return {x:Math.round(box.left+box.width/2+(p.x-vb.x-vb.w/2)*k),y:Math.round(box.top+box.height/2+(p.y-vb.y-vb.h/2)*k)};},id);
  if(!orange(await pixel(at)))continue;
  await page.evaluate(id=>traceLine(ELEMENT_TO_LINE.get(id)),id);
  assert(await page.evaluate(id=>renderer.element(id).classList.contains('net-selected'),id),'the track was not selected');
  // Selecting a net may move the view, so look at the same place again.
  await page.evaluate(id=>centerOnSvgElement(id,2),id);
  const colour=await pixel(at);assert(orange(colour),`${id}: selected, its place in the overlay is ${colour}`);
  if(++tried===3)break;
 }
 assert.equal(tried,3,'too few opposite tracks to look at');await c.close();
}

// Each exact revision keeps its own value; the CD32s are two revisions of one model.
async function eachBoard(browser,name,errors){
 const c=await context(browser);let page=await open(c,null,errors);
 await switchBoard(page,'cd32-rev3');await set(page,40);await switchBoard(page,'cd32-rev4-1');await shows(page,0,'the other CD32 starts off');await set(page,75);
 await switchBoard(page,'a600-rev2a');await shows(page,0,'a board never set is off');
 await switchBoard(page,'cd32-rev3');await shows(page,40,'CD32 Rev 3 comes back');await showSide(page,'BOT');await shows(page,40,'on the other side');
 await page.reload();await waitForApp(page);await shows(page,40,'after a reload');
 assert.equal(await page.evaluate(()=>window.PCBStorage.describe().mode),'indexeddb');assert.equal(await page.evaluate(async()=>(await window.PCBStorage.getBoardView('cd32-rev3')).oppositeLayerOpacity),.4,'saved in IndexedDB');
 // The reset asks first, and is for the board in view only.
 let asked='',answer=false;page.on('dialog',dialog=>{asked=dialog.message();return answer?dialog.accept():dialog.dismiss();});
 const reset=async()=>{await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();
  // Both are true only once the reset has finished. The focus alone can still be there from before the click.
  if(answer)await page.waitForFunction(()=>overlayOpacity===0&&document.activeElement.id==='settingsToggle').catch(async error=>{
   const now=await page.evaluate(()=>({overlayOpacity,focus:document.activeElement.id||document.activeElement.nodeName,menuOpen:!document.getElementById('settingsMenu').hidden}));
   throw new Error('The reset did not finish: '+JSON.stringify({...now,asked,errors})+'\n'+error.stack);
  });};
 await reset();await shows(page,40,'reset refused');assert.equal(asked,'Reset all view settings to their defaults? This will reset the current board view and connection panel layout, and turn off this board\'s opposite transparency.');
 await page.keyboard.press('Escape');answer=true;await reset();await shows(page,0,'reset');
 await page.reload();await waitForApp(page);await shows(page,0,'reset, then reloaded');
 await switchBoard(page,'cd32-rev4-1');await shows(page,75,'the reset left the other board alone');
 // Values that cannot be right, written while another board is open so that nothing puts them right.
 const write=async change=>{await page.evaluate(async change=>{const view=await window.PCBStorage.getBoardView('cd32-rev3');await window.PCBStorage.setBoardView('cd32-rev3',{...view,...change});},change);const other=await open(c,'cd32-rev3',errors);return other;};
 for(const bad of ['0.4',5,-1,null,{},true]){const other=await write({oppositeLayerOpacity:bad});await shows(other,0,'saved as '+JSON.stringify(bad));await other.close();}
 const revised=await write({oppositeLayerOpacity:.4,viewBoxRevision:999});await shows(revised,40,'a changed fit view keeps the setting');
 await c.close();
}
async function lessStorage(browser,name,errors){
 for(const [mode,gone] of [['localStorage',['indexedDB']],['memory',['indexedDB','localStorage','sessionStorage']]]){
  const c=await context(browser);await c.addInitScript(gone=>{for(const name of gone)Object.defineProperty(window,name,{configurable:true,value:undefined});},gone);
  const page=await open(c,'cd32-rev3',errors);assert.equal(await page.evaluate(()=>window.PCBStorage.describe().mode),mode);
  await set(page,40);await shows(page,40,mode);await viewSaved(page);await page.reload();await waitForApp(page);await shows(page,mode==='memory'?0:40,mode+', reloaded');
  await c.close();
 }
}

// The space between Show opposite and Fullscreen, or the overlay button between them.
const gaps=page=>page.evaluate(()=>{const shown=[...document.getElementById('toolbar').children].map(el=>el.getBoundingClientRect()).filter(box=>box.width);return shown.slice(1).map((box,i)=>Math.round(box.left-shown[i].right));});
async function drawnAsSvg(browser,name,errors){
 const c=await context(browser),page=await open(c,'cd32-rev3',errors);await set(page,40);
 const change=async()=>{await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load',{timeout:60000}),page.getByLabel('Accelerated rendering').click()]);await waitForApp(page,60000);};
 const wide=await gaps(page);await change();
 let s=await state(page);assert.deepEqual([s.drawing,s.shown,s.open,s.opacity],['svg',false,false,.4],'drawn as SVG by choice');
 const closed=await gaps(page);assert.equal(closed.length,wide.length-1,'one control fewer');assert.deepEqual(closed,wide.slice(0,-1),'the others close the gap');    // the divider after Projects, with its wider gaps, comes before the hidden button
 await showSide(page,'BOT');await page.locator('#zoomIn').click();
 await change();await shows(page,40,'back on Canvas');
 // Canvas fails while the panel is open.
 await page.locator('#overlayToggle').click();assert((await state(page)).open);
 await page.evaluate(()=>{CanvasRenderingContext2D.prototype.fill=()=>{throw new Error('forced failure');};document.getElementById('zoomIn').click();});
 await page.waitForFunction(()=>!renderer);
 s=await state(page);assert.deepEqual([s.shown,s.open,s.expanded,s.opacity],[false,false,'false',.4],'after Canvas failed');
 assert.match(await page.locator('#status').textContent(),/drawn as SVG/);
 await viewSaved(page);await page.reload();await waitForApp(page);await shows(page,40,'Canvas again after the failure');
 await c.close();
}

async function controls(browser,name,errors){
 const c=await context(browser),page=await open(c,'cd32-rev3',errors),button=page.locator('#overlayToggle'),slider=page.locator('#overlayOpacity');
 assert.equal((await state(page)).open,false,'the panel is closed to begin with');
 await button.click();let s=await state(page);assert.deepEqual([s.open,s.expanded,s.focus],[true,'true','overlayOpacity'],'opened by mouse');
 assert.equal((await page.locator('#overlayPanel').innerText()).replace(/\s+/g,' ').trim(),'Opposite Transparency Off','the panel says only what was agreed');
 const box=await slider.boundingBox();await page.mouse.click(box.x+box.width/2,box.y+box.height/2);await shows(page,50,'slider pressed in the middle');
 await button.click();assert.equal((await state(page)).open,false,'the button closes it');
 await button.click();await page.mouse.click(300,600);assert.equal((await state(page)).open,false,'a press elsewhere closes it');
 // Keyboard. Space and Esc have other jobs on the board.
 await page.evaluate(()=>{clearTrace();selectDot(BOARD.pads.find(p=>p.name!=='Via'&&BOARD.manifest.layerToSide[p.layer]===side).id,true);});
 await button.focus();await page.keyboard.press('Enter');await page.keyboard.press('Home');await shows(page,0,'Home');
 for(let i=0;i<3;i++)await page.keyboard.press('ArrowRight');await shows(page,15,'steps of 5');await page.keyboard.press('End');await shows(page,100,'End');
 await page.keyboard.press('Space');s=await state(page);assert.deepEqual([s.side,s.open],['TOP',true],'Space on the slider does not switch side');
 await page.keyboard.press('Escape');s=await state(page);assert.deepEqual([s.open,s.focus,!!s.selected],[false,'overlayToggle',true],'Esc closes the panel first');
 await page.keyboard.press('Escape');assert.equal((await state(page)).selected,null,'then clears the selection');
 await c.close();
 if(name==='firefox')return; // It cannot imitate a phone.
 const phone=await context(browser,{viewport:{width:360,height:720},isMobile:true,hasTouch:true}),small=await open(phone,'cd32-rev3',errors);
 await small.locator('#overlayToggle').tap();const track=await small.locator('#overlayOpacity').boundingBox();assert(track.height>=36,'the slider is tall enough to touch');
 await small.touchscreen.tap(track.x+track.width/2,track.y+track.height/2);await shows(small,50,'slider touched');
 await small.touchscreen.tap(180,track.y+track.height+120);assert.equal((await state(small)).open,false,'a touch elsewhere closes it');
 await phone.close();
}
async function layout(browser,name,errors){
 const c=await context(browser),page=await open(c,'cd32-rev3',errors);
 for(const shown of [true,false]){
  // Drawn as SVG the button is hidden; the layout is the same as hiding it here.
  await page.evaluate(shown=>{document.querySelector('.overlay-wrap').hidden=!shown;},shown);
  for(const [width,height] of [...[1920,1400,1240,1161,1160,1101,1100,1024,900,800,559,420,360].map(w=>[w,900]),[800,360]]){
   await page.setViewportSize({width,height});const where=`${width} x ${height}, button ${shown?'shown':'hidden'}`;
   const r=await page.evaluate(shown=>{const bar=document.getElementById('toolbar').getBoundingClientRect(),boxes=[...document.getElementById('toolbar').children].map(el=>el.getBoundingClientRect()).filter(b=>b.width),last=Math.max(...boxes.map(b=>b.bottom)),panel=document.getElementById('overlayPanel');
    const out={end:Math.round(bar.right-Math.max(...boxes.filter(b=>Math.abs(b.bottom-last)<12).map(b=>b.right))),off:Math.max(...boxes.map(b=>b.right))>innerWidth};
    if(shown){panel.hidden=false;const p=panel.getBoundingClientRect(),b=document.getElementById('overlayToggle').getBoundingClientRect();out.panel=p.left>=0&&p.right<=innerWidth&&p.top>=b.bottom&&p.bottom<=innerHeight;panel.hidden=true;}return out;},shown);
   assert(r.end<=1&&!r.off,`${where}: the last toolbar row ends ${r.end} px short`);if(shown)assert(r.panel,where+': the panel is off screen or over its button');
  }
 }
 await c.close();
}

(async()=>{
 const wanted=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').slice(11).split(',').filter(Boolean);
 for(const name of wanted){
  if(!['chromium','firefox'].includes(name))throw new Error('Unknown browser: '+name);
  // The boards are compared two at a time, beside the checks that use the controls. Those have a browser of
  // their own: in Playwright's Firefox, a click or mouse move in one page takes the keyboard focus from
  // another page of that browser, and the app then cannot give it to a control (issue #212).
  const [browser,comparing]=await Promise.all([1,2].map(()=>playwright[name].launch({headless:true}))),errors=[];
  const inTurn=async()=>{for(const run of [controls,layout,withShowOpposite,selectedNetStays,eachBoard,lessStorage,drawnAsSvg]){const start=Date.now();await run(browser,name,errors);console.log(`${name}: ${run.name}, ${((Date.now()-start)/1000).toFixed(0)} s`);}};
  const waiting=[...BOARDS];
  try{await Promise.all([inTurn(),boards(comparing,name,errors,waiting),boards(comparing,name,errors,waiting)]);}finally{await Promise.all([browser.close(),comparing.close()]);}
  assert.deepEqual(errors,[],name+': page errors');
  console.log('PASS Opposite Transparency (#58) — '+name);
 }
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
