'use strict';
// Saved traces (issue #278). Checks in a real browser, from disk, that:
// - the menu asks for two or more traces, then saves them under a name and lists them by name;
// - a name used before replaces that set, whatever its capitals, and Delete asks first;
// - clicking a set replaces the selection, with the same traces, colours and cards, all of them in view;
// - sets last through a reload and Reset view settings, and belong to one board;
// - the list grows to the bottom of the screen before it scrolls;
// - Esc closes the menu and leaves the selection alone;
// - damaged records are left out, names are never read as HTML, and a trace that is gone is reported;
// - without IndexedDB, or when saving fails, the menu says so;
// - the board's built-in circuits are listed below the user's, one line each, cannot be deleted or stored, and work
//   without IndexedDB (issues #371 and #373);
// - it works with the panel undocked and, by touch, on a phone.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,switchBoard,viewDrawn,viewSaved,resizeWindow,drawing}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const BOARD_ID='a1200-rev2b',address=pathToFileURL(path.join(root,'index.html')).href+'?board='+BOARD_ID;
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// The green and red video circuits, from the RGB port to the encoder, by part and pin.
const GREEN=[['CN9','4 (GREEN)'],['E259R','1 (IN)'],['U30','25 (IOG)'],['U12','3 (G_IN)']],RED=[['CN9','3 (RED)'],['E260R','1 (IN)'],['U30','26 (IOR)']];

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
// Selects the pads, on the top side, as clicks on them do, with Select several traces on.
async function select(page,pins){
 await page.evaluate(pins=>{
  clearTrace();if(!multiSelect)document.getElementById('multiSelect').click();
  for(const [part,pin] of pins){const pad=BOARD.pads.find(p=>p.name===part&&p.pinInfo===pin&&p.layer==='TOP');selectDot(pad.id,false,false,true);}
 },pins);
 await frames(page);
}
const chosen=page=>page.evaluate(()=>({traces:selections.map(item=>item.line+' '+item.colour+(item.saved?' card':'')),cards:document.querySelectorAll('.trace-card-open').length,active:activeSelection?.line||null,several:multiSelect}));
const menu=page=>page.evaluate(()=>{
 const box=document.getElementById('savedMenu'),list=box.querySelector('.saved-list'),r=box.getBoundingClientRect();
 // The user's own sets, without the board's built-in ones.
 const own=what=>[...box.querySelectorAll(what)].filter(n=>!n.closest('[data-saved^="builtIn:"]')).map(n=>n.textContent);
 return {open:!box.hidden,expanded:document.getElementById('savedTraces').getAttribute('aria-expanded'),names:own('.saved-name'),shown:own('.is-shown .saved-name'),builtIn:[...box.querySelectorAll('[data-saved^="builtIn:"]')].map(row=>({name:row.querySelector('.saved-name').textContent,about:row.querySelector('.saved-about').textContent,shown:row.classList.contains('is-shown'),buttons:row.querySelectorAll('button').length})),headings:box.querySelectorAll('.saved-list h3').length,
  // Each group by its name for a screen reader, with * if a line as wide as the menu is above it.
  groups:[...box.querySelectorAll('.saved-group')].map(g=>g.getAttribute('aria-label')+(parseFloat(getComputedStyle(g).borderTopWidth)>0&&g.getBoundingClientRect().width>=box.clientWidth-1?'*':'')),
  about:own('.saved-about'),form:Boolean(box.querySelector('form')),text:box.querySelector('.saved-new')?.innerText||'',scrolls:Boolean(list)&&list.scrollHeight>list.clientHeight+1,
  top:Math.round(r.top),bottom:Math.round(r.bottom),left:Math.round(r.left),right:Math.round(r.right),width:innerWidth,height:innerHeight};
});
async function openMenu(page,tap=false){
 const button=page.locator('#savedTraces');if(tap)await button.tap();else await button.click();
 await page.locator('#savedMenu').waitFor({state:'visible'});await frames(page);return menu(page);
}
async function closeMenu(page){await page.keyboard.press('Escape');await page.locator('#savedMenu').waitFor({state:'hidden'});}
// The box is drawn again once the set is stored, so it is empty.
async function save(page,name){
 await page.locator('.saved-row input').fill(name);await page.keyboard.press('Enter');
 await page.waitForFunction(()=>document.querySelector('.saved-row input')?.value==='');return menu(page);
}
const stored=page=>page.evaluate(()=>PCBStorage.getAll('projects'));
// viewBounds() gives the middle of a box and its size.
const allInView=page=>page.evaluate(()=>{const b=viewBounds(selectionBounds(selections.flatMap(item=>item.els)));return b.x-b.width/2>=vb.x&&b.y-b.height/2>=vb.y&&b.x+b.width/2<=vb.x+vb.w&&b.y+b.height/2<=vb.y+vb.h;});
async function load(page,name,tap=false){
 const row=page.locator('.saved-open',{hasText:name}).first();if(tap)await row.tap();else await row.click();
 await page.locator('#savedMenu').waitFor({state:'hidden'});await viewDrawn(page);return chosen(page);
}
async function open(browser,options={},before){
 const context=await boardContext(browser,{viewport:{width:1360,height:800},...options});if(before)await context.addInitScript(before);
 const page=await context.newPage(),errors=[];page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address,{waitUntil:'load'});await waitForApp(page,90000);await frames(page);return {context,page,errors};
}
async function done({context,errors}){assert(!errors.length,'page errors: '+errors.join('; '));await context.close();}

async function checkDesktop(browser){
 const at=await open(browser),{page}=at;
 assert(await page.evaluate(()=>document.getElementById('savedTraces').nextElementSibling.id)==='panelUndock','the icon should be just left of the undock icon');
 let m=await openMenu(page);
 assert(m.expanded==='true'&&!m.form&&!m.names.length&&/Select two or more circuits/.test(m.text),'with nothing selected it should ask for circuits',m);
 await closeMenu(page);
 await select(page,GREEN.slice(0,1));m=await openMenu(page);assert(!m.form,'one trace should not be enough',m);await closeMenu(page);

 await select(page,GREEN);const green=await chosen(page);
 assert(green.cards===4,'four cards should be there',green);
 m=await openMenu(page);assert(m.form&&/4 circuits selected/.test(m.text),'four traces should be ready to save',m);
 assert(await page.locator('.saved-row button').isDisabled(),'a name should be needed');
 await page.locator('.saved-row input').fill('   ');assert(await page.locator('.saved-row button').isDisabled(),'spaces should not count as a name');
 await closeMenu(page);
 assert(same(await chosen(page),green),'Esc should close the menu and leave the selection alone',await chosen(page));
 assert(await page.evaluate(()=>document.activeElement.id)==='savedTraces','Esc should give the focus back to the icon');
 await openMenu(page);m=await save(page,'  Green video 10 ');
 assert(same(m.names,['Green video 10'])&&same(m.shown,['Green video 10'])&&/^4 circuits · .*Shown now$/.test(m.about[0]),'the set should be listed as the one shown',m);
 m=await save(page,'green video 2');m=await save(page,'Audio');
 assert(same(m.names,['Audio','green video 2','Green video 10']),'the list should be in order of name',m);
 await closeMenu(page);

 await select(page,RED);const red=await chosen(page);await openMenu(page);await page.locator('.saved-row input').fill('AUDIO');
 assert(await page.locator('.saved-row button').innerText()==='Replace'&&/“Audio” is already saved\. Replace it with these 3 circuits\?/.test((await menu(page)).text),'a name used before should offer to replace it',await menu(page));
 const id=(await stored(page)).find(r=>r.name==='Audio').id;m=await save(page,'AUDIO');
 assert(same(m.names,['AUDIO','green video 2','Green video 10'])&&/^3 circuits/.test(m.about[0])&&(await stored(page)).find(r=>r.name==='AUDIO').id===id,'it should be replaced, not added',m);

 // From the other side and a close view, everything should come back into sight.
 await closeMenu(page);await page.evaluate(()=>{clearTrace();setSide('BOT');vb={x:0,y:0,w:130,h:90};setViewBox();if(multiSelect)document.getElementById('multiSelect').click();});
 await openMenu(page);let now=await load(page,'Green video 10');
 assert(same(now,green),'the same traces, colours, cards and mode should come back',{green,now});
 assert(await page.evaluate(()=>side)==='TOP','it should show the side the traces were picked on');
 assert(await allInView(page),'the whole circuit should be in view');
 assert(await page.evaluate(()=>testArt.all('.net-selected').length>0&&selections.every(item=>item.els.every(el=>el.classList.contains('net-selected')))),'every trace should be lit');
 await openMenu(page);now=await load(page,'AUDIO');assert(same(now,red),'the selection should be replaced, not added to',{red,now});

 await openMenu(page);await page.locator('.saved-item',{hasText:'green video 2'}).locator('.saved-delete').click();
 await page.locator('.saved-ask button',{hasText:'Cancel'}).click();assert((await menu(page)).names.length===3,'Cancel should keep it');
 await page.locator('.saved-item',{hasText:'green video 2'}).locator('.saved-delete').click();await page.locator('.saved-ask .is-danger').click();
 await page.waitForFunction(()=>document.querySelectorAll('.saved-delete').length===2);
 m=await menu(page);assert(same(m.names,['AUDIO','Green video 10'])&&(await stored(page)).length===2,'Delete should remove that one only',m);
 await page.mouse.click(300,500);await page.locator('#savedMenu').waitFor({state:'hidden'});

 await page.locator('#settingsToggle').click();page.once('dialog',d=>d.accept());await page.locator('#resetViewSettings').click();
 await page.waitForFunction(()=>!selections.length);await viewSaved(page);
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);
 m=await openMenu(page);assert(same(m.names,['AUDIO','Green video 10']),'sets should last through a reset and a reload',m);await closeMenu(page);
 await switchBoard(page,'a600-rev2a');m=await openMenu(page);assert(!m.names.length,'another board should have none of them',m);await closeMenu(page);
 await switchBoard(page,BOARD_ID);m=await openMenu(page);assert(m.names.length===2,'they should be there on the way back',m);now=await load(page,'Green video 10');assert(same(now,green),'and still work',now);
 await done(at);
}

async function checkLists(browser){
 const at=await open(browser),{page}=at;
 // An ordinary selection beside a card counts, and comes back as a card.
 await page.evaluate(pins=>{const pad=([part,pin])=>BOARD.pads.find(p=>p.name===part&&p.pinInfo===pin).id;selectDot(pad(pins[0]));saveSelection();selectDot(pad(pins[1]));},GREEN);
 await openMenu(page);let m=await save(page,'Pair');assert(/^2 circuits/.test(m.about[0]),'a card and an ordinary selection are two traces',m);await closeMenu(page);
 await openMenu(page);const pair=await load(page,'Pair');assert(pair.cards===2&&!pair.several,'both should come back as cards',pair);

 const good=(await stored(page))[0];
 const more=(from,to)=>page.evaluate(async([good,from,to])=>{for(let i=from;i<to;i++)await PCBStorage.put('projects',{...good,id:'many-'+i,name:'Set '+i});},[good,from,to]);
 // The built-in circuits are below the user's, so the list can scroll while all of the user's sets are on the screen.
 await more(0,7);m=await openMenu(page);assert(m.names.length===8&&await page.evaluate(()=>{const list=document.querySelector('.saved-list'),bottom=list.getBoundingClientRect().bottom;return !list.scrollTop&&[...list.querySelectorAll('.saved-item')].filter(row=>!row.dataset.saved.startsWith('builtIn:')).every(row=>row.getBoundingClientRect().bottom<=bottom);}),'the user\'s sets should be on the screen without scrolling',m);await closeMenu(page);
 await more(7,40);m=await openMenu(page);assert(m.names.length===41&&m.scrolls&&Math.abs(m.bottom-(m.height-8))<=1,'a long list should reach the bottom of the screen and then scroll',m);
 m=await save(page,'Zorro');assert(await page.evaluate(()=>{const row=[...document.querySelectorAll('.saved-item')].filter(item=>!item.dataset.saved.startsWith('builtIn:')).pop().getBoundingClientRect(),list=document.querySelector('.saved-list').getBoundingClientRect();return row.bottom<=list.bottom+1&&row.top>=list.top;}),'a new set should be scrolled to',m);
 await resizeWindow(page,{width:1360,height:600});m=await menu(page);assert(m.bottom<=600,'it should fit a window made smaller',m);await closeMenu(page);
 await resizeWindow(page,{width:1360,height:800});

 await page.evaluate(async good=>{
  for(const {id} of await PCBStorage.getAll('projects'))await PCBStorage.remove('projects',id);
  const put=(id,more)=>PCBStorage.put('projects',{...good,id,...more});
  await put('html',{name:'<img src=x onerror=window.hacked=1>'});
  await put('part',{name:'Part gone',updatedAt:'never',traces:{...good.traces,items:[good.traces.items[0],{...good.traces.items[1],rawLine:'NOT A LINE',dot:'gone',origin:'gone',home:'gone'}]}});
  
  // Neither a pad nor a track to go to, as for the few pads that are not in a board's artwork.
  await put('no-pad',{name:'No pad',traces:{...good.traces,items:good.traces.items.map(item=>({...item,dot:null,origin:null,home:null}))}});
  await put('other-kind',{kind:'project',name:'A project'});await put('no-name',{name:7});await put('blank',{name:'  '});await put('no-traces',{name:'No traces',traces:null});await put('bad-items',{name:'Bad items',traces:{items:[null,5,{rawLine:3}]}});
 },good);
 m=await openMenu(page);assert(same(m.names,['<img src=x onerror=window.hacked=1>','No pad','Part gone']),'only the records that can be shown should be listed',m);
 assert(await page.evaluate(()=>!document.querySelector('#savedMenu img')&&!window.hacked),'a name should never be read as HTML');
 assert(m.about[2]==='2 circuits','a date that cannot be read should be left out',m);
 const part=await load(page,'Part gone');assert(part.cards===1&&/^1 of the 2 circuits in “Part gone” could not be found on this board\.$/.test(await page.locator('#boardMessage').innerText()),'a trace that is gone should be reported',part);

 await openMenu(page);const noPad=await load(page,'No pad');assert(noPad.cards===2,'traces without a pad should still be shown',noPad);

 // The panel must not move when the icon on its bar is pressed.
 await page.locator('#panelUndock').click();await frames(page);const bar=()=>page.locator('#panelBar').boundingBox(),before=await bar();
 const icon=await page.locator('#savedTraces').boundingBox();await page.mouse.move(icon.x+15,icon.y+15);await page.mouse.down();await page.mouse.move(icon.x+12,icon.y+18);await page.mouse.up();await page.locator('#savedMenu').waitFor({state:'visible'});
 assert(same(await bar(),before),'pressing the icon should not drag the panel');await closeMenu(page);

 await select(page,GREEN);await page.evaluate(()=>{IDBObjectStore.prototype.put=()=>{throw new DOMException('full','QuotaExceededError');};});
 await openMenu(page);await page.locator('.saved-row input').fill('No room');await page.keyboard.press('Enter');
 await page.locator('#savedMenu [role=alert]').waitFor();m=await menu(page);assert(/could not be saved/.test(m.text)&&!m.names.includes('No room'),'a failure to save should be reported',m);
 await done(at);
}
// The board's own circuits (issues #371 and #373), with the number of nets in each on the Amiga 1200 Rev 2B.
const BUILT_IN=[['_RESET',7],['Clocks',12],['RED',3],['GREEN',3],['BLUE',3],['_HSYNC',2],['_VSYNC',2],['_CSYNC',3],['Keyboard',3],['Audio left',9],['Audio right',10]];
const RESET_PINS=['U49 1','U13 38','U5 40','R116 1','U5 39','R117 1','U32 18'];
const resetPins=page=>page.evaluate(()=>selections.map(({dot})=>{const p=DOT_MAP.get(dot);return p.name+' '+parseInt(p.pinInfo,10);}));
async function checkBuiltIn(browser){
 const at=await open(browser),{page}=at;
 let m=await openMenu(page);const rows=BUILT_IN.map(([name,count])=>({name,about:count+' circuits',shown:false,buttons:1}));
 assert(same(m.builtIn,rows)&&same(m.groups,['Built-in circuits'])&&!m.headings&&!m.names.length,'the built-in circuits should be there from the start, in order, with no Delete',m);
 const lines=await page.locator('[data-saved^="builtIn:"]').evaluateAll(all=>all.map(row=>row.querySelector('.saved-name').getBoundingClientRect().bottom>=row.querySelector('.saved-dots').getBoundingClientRect().top));
 assert(lines.every(Boolean),'each built-in circuit should take one line',lines);
 let now=await load(page,'_RESET');
 assert(now.cards===7&&!now.several&&same(await resetPins(page),RESET_PINS),'it should show the reset circuit, in order',[now,await resetPins(page)]);
 assert(await allInView(page),'the whole circuit should be in view');
 m=await openMenu(page);assert(m.builtIn[0].shown&&/Shown now$/.test(m.builtIn[0].about)&&m.builtIn.filter(one=>one.shown).length===1&&m.form,'it should be marked as shown, and be ready to save',m);
 assert(!(await stored(page)).length,'showing it should store nothing');
 // A copy under the same name is the user's own: it is listed first and can be deleted, and the built-in one stays.
 m=await save(page,'_RESET');assert(same(m.names,['_RESET'])&&m.builtIn.length===BUILT_IN.length&&same(m.groups,['Your saved circuits','Built-in circuits*'])&&!m.headings&&(await stored(page)).length===1,'a copy should be listed above the built-in ones, with a line between',m);
 await page.locator('.saved-delete').click();await page.locator('.saved-ask .is-danger').click();await page.waitForFunction(()=>!document.querySelector('.saved-delete,.saved-ask'));
 m=await menu(page);assert(!m.names.length&&m.builtIn.length===BUILT_IN.length&&!(await stored(page)).length,'deleting the copy should leave the built-in one',m);
 // It leaves Select several traces as it was, and takes the place of what was selected.
 await closeMenu(page);await select(page,GREEN);await openMenu(page);now=await load(page,'_RESET');
 assert(now.several&&now.cards===7,'it should replace the selection and leave Select several traces on',now);
 await viewSaved(page);await page.reload({waitUntil:'load'});await waitForApp(page,90000);assert(same(await resetPins(page),RESET_PINS),'it should last through a reload');
 // The Amiga 2000 has twelve nets, the most that can be shown.
 await switchBoard(page,'a2000-rev6a');m=await openMenu(page);assert(m.builtIn[0]?.about==='12 circuits','each board should have its own',m);
 assert((await load(page,'_RESET')).cards===12,'all twelve should be shown');
 // RED is one net on this board, and is still shown and marked.
 await openMenu(page);assert((await load(page,'RED')).cards===1,'a circuit of one net should show');
 m=await openMenu(page);assert(same(m.builtIn.filter(one=>one.shown).map(one=>one.name),['RED']),'and be marked as shown',m);
 await done(at);
}
async function checkNoStorage(browser){
 const at=await open(browser,{},()=>Object.defineProperty(window,'indexedDB',{value:undefined})),{page}=at;
 await select(page,GREEN);const m=await openMenu(page);
 assert(!m.form&&/does not let the app store saved circuits/.test(m.text),'without IndexedDB it should say that nothing can be saved',m);
 assert((await load(page,'_RESET')).cards===7,'the built-in circuit should work without it');
 await done(at);
}
async function checkPhone(browser,engine){
 const at=await open(browser,{viewport:{width:390,height:844},hasTouch:true,...(engine==='chromium'?{isMobile:true}:{})}),{page}=at;
 await select(page,GREEN);const green=await chosen(page);let m=await openMenu(page,true);
 const inside=m=>m.left>=0&&m.right<=m.width&&m.top>=0&&m.bottom<=m.height;assert(inside(m)&&m.form,'the menu should be on the screen',m);
 await page.locator('.saved-row input').fill('Green video');await page.locator('.saved-row button').tap();await page.locator('.saved-delete').waitFor();
 const good=(await stored(page))[0];await page.evaluate(async good=>{for(let i=0;i<30;i++)await PCBStorage.put('projects',{...good,id:'many-'+i,name:'Set '+i});},good);
 await closeMenu(page);m=await openMenu(page,true);assert(inside(m)&&m.scrolls&&m.names.length===31,'a long list should stay on the screen and scroll',m);
 await closeMenu(page);await page.evaluate(()=>clearTrace());await openMenu(page,true);
 assert(same(await load(page,'Green video',true),green)&&await allInView(page),'a tap should bring the circuit back');
 await done(at);
}

(async()=>{
 const results=[];
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  for(const [label,check] of [['desktop',checkDesktop],['lists',checkLists],['built in',checkBuiltIn],['no storage',checkNoStorage],['phone',b=>checkPhone(b,name)]]){
   const browser=await engines[name].launch({headless:true}),start=Date.now();
   try{await check(browser);}catch(error){error.message=name+', '+label+': '+error.message;throw error;}finally{await browser.close();}
   if(process.env.STEPS)console.error(name+' '+label+' '+(Date.now()-start)+' ms');
  }
  results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results}));
})().catch(error=>{console.error('Saved traces browser test FAILED:',error.stack||error);process.exitCode=1;});
