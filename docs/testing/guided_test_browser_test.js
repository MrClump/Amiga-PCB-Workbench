'use strict';
// The guided continuity test (issue #283, js/guided-test.js and the files it uses). The rules for what a result means are
// checked without a browser in test_steps_test.js and continuity_test.js. This checks in a real browser, from disk, that:
// - the button beside the pin starts a test, and asks for a project if none is open;
// - Pass, Fail, Skip and Undo work with the buttons, the keys, the marks on the board and the list, and the project has
//   each result at once, also after a reload, until the test is saved or discarded;
// - what is saved is right, a refused save stays on screen, and marking the rest or holding another pad asks first;
// - the held probe is moved to a pad that has passed when the next one is on the other side, and results that no longer
//   lead to the first pad are shown as not joined, never as passed;
// - no other net, key or click ends a test by accident;
// - the marks are over their pads on both sides, the map shows what has passed, and the two windows stay over the board;
// - notes are never read as HTML, and it works on a phone.
const path=require('node:path');const {pathToFileURL}=require('node:url');
const {boardContext,waitForApp,sendClick,showSide,drawing}=require('./ui_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const address=pathToFileURL(path.join(root,'index.html')).href+'?board=a600-rev2a';
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}
const equal=(got,wanted,message)=>assert(JSON.stringify(got)===JSON.stringify(wanted),message,{got,wanted});
// /WAIT: CN16 pin 27, which goes through the board, R715G, U5 and U43.
const NET=[['CN16','27'],['R715G','2'],['U5','81'],['U43','9']];

async function open(browser,options={}){
 const context=await boardContext(browser,{viewport:{width:1280,height:800},reducedMotion:'reduce',...options}),page=await context.newPage(),errors=[];
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address,{waitUntil:'load'});await waitForApp(page,90000);
 const ids=await page.evaluate(net=>net.map(([name,pin])=>BOARD.pads.filter(p=>p.name===name&&new RegExp('^'+pin+'\\b').test(p.pinInfo)).map(p=>p.id)),NET);
 return {context,page,errors,ids};
}
async function done({context,errors}){assert(!errors.length,'page errors: '+errors.join('; '));await context.close();}
async function project(page,name='No green'){
 await page.locator('#projects').click();await page.locator('#projectsDialog').getByRole('button',{name:'New project',exact:true}).click();
 await page.locator('#projectsDialog input').fill(name);await page.keyboard.press('Enter');await page.locator('#projectsDialog').waitFor({state:'hidden'});
 await page.locator('#connectionTab').click();
}
const select=(page,id)=>page.evaluate(id=>{if(selectedDot!==id){clearTrace();selectDot(id,false);}},id);
// A second press within 400 ms is taken for a double click, so each one waits until that time has passed.
const settle=async page=>{const after=await page.evaluate(()=>performance.now()+410);await page.waitForFunction(time=>performance.now()>time,after);};
const press=async(page,name)=>{await page.locator('.test-box').getByRole('button',{name}).click();await settle(page);};
// Clicks a pad on the board, with the board turned over first if the pad is on the other side.
const clickPad=async(page,id)=>{await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),id));await sendClick(page,id);await settle(page);};
const next=page=>page.evaluate(()=>document.querySelector('.test-next').classList.contains('is-done')?null:document.querySelector('.test-next-name b').textContent);
const progress=page=>page.locator('.test-progress').textContent();
const held=page=>page.locator('#testFirstPad option:checked').textContent();
const saved=page=>page.waitForFunction(()=>document.querySelector('.project-state').textContent==='Saved');
const kept=async page=>{await saved(page);return page.evaluate(async()=>{const {unsavedTests=[],probes=[]}=(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject');return {unsavedTests,probes};});};
const stored=async page=>{await saved(page);return page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).map(({scope,result,padIds,note})=>({scope,result,padIds,note})));};
const key=async(page,name)=>{await page.keyboard.press(name);await settle(page);};
const message=(page,text)=>page.locator('#boardMessage',{hasText:text}).waitFor();
const begin=async page=>{await page.locator('#testBegin').click();await settle(page);};
const inView=page=>page.evaluate(()=>side);
const reload=async page=>{await page.reload({waitUntil:'load'});await waitForApp(page,90000);await page.locator('.project-name b',{hasText:'No green'}).waitFor();};
const nameOf=(page,id)=>page.evaluate(id=>{const p=BOARD.pads.find(p=>p.id===id);return p.name+' pin '+p.pinInfo.replace(/\s*\(/,' (');},id);
// How far, in pixels, the middle of each mark is from the middle of its pad, as the viewer places it.
const marks=page=>page.evaluate(()=>[...document.querySelectorAll('#testMarks .test-mark')].map(g=>g.classList[1]+(g.querySelector(':scope>[stroke-dasharray]')?' dashed':'')).sort());
async function markOffset(page,kind,id){
 return page.evaluate(([kind,id])=>{
  const shape=document.querySelector('#testMarks .test-mark.is-'+kind+'>[stroke-width]:not(.test-halo)').getBoundingClientRect(),b=viewBounds(artworkBounds(artworkElement(id))),r=document.querySelector('.boardarea').getBoundingClientRect(),s=viewScale(vb,r);
  return Math.hypot(shape.x+shape.width/2-(r.x+r.width/2+(b.x-vb.x-vb.w/2)*s),shape.y+shape.height/2-(r.y+r.height/2+(b.y-vb.y-vb.h/2)*s));
 },[kind,id]);
}

// Starting, giving results in every way, a reload, and saving.
async function checkTest(browser){
 const at=await open(browser),{page,ids}=at,[cn,r,u5,u43]=ids.map(pads=>pads[0]),names=await Promise.all([cn,r,u5,u43].map(id=>nameOf(page,id))),panel=page.locator('#testPanel'),dialog=page.locator('#projectsDialog');
 const pinOf=pad=>ids.findIndex(pads=>pads.includes(pad)),pins=list=>list.map(pinOf);
 // The button beside the pin asks for a project, and goes on once there is one.
 await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),u43));await sendClick(page,u43);
 const quick=page.locator('#traceTest');await quick.waitFor();equal(await quick.getAttribute('aria-label'),'Test this net from this pad','the button should say what it does');
 assert(await panel.isHidden(),'without a project there is no test in the panel');await quick.click();
 await dialog.getByText('A project keeps your continuity tests').waitFor();await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
 await project(page);assert(await page.locator('.test-box').isHidden(),'a project that is made later does not start the test that was given up');
 equal(await page.locator('.test-chips').first().innerText(),'Not tested','nothing has been tested yet');assert(!await page.locator('#testMarks').isVisible(),'no marks until the test is open');
 await page.locator('.project-strip .backup-icon').click();await panel.waitFor({state:'hidden'});await page.evaluate(()=>clearTrace());await settle(page);
 await sendClick(page,u43);await quick.waitFor();await quick.click();await dialog.getByRole('button',{name:'Open a project'}).click();await dialog.getByRole('button',{name:'Open No green'}).click();
 await page.locator('.test-box').waitFor();await settle(page);
 equal([await page.locator('#testFirstPad option').count(),await held(page),await page.locator('#testSave').isDisabled()],[4,names[3],true],'the test is open: a pin through the board is one choice, and the pad that was clicked is held');
 equal(await page.locator('#connectedPads tbody tr').first().getAttribute('data-dot'),u43,'the held pad is at the top of the list');
 // Skip, and round to it again.
 const one=await next(page);assert(names.includes(one)&&one!==names[3],'the next pad should be another one of the net',one);
 await press(page,'Skip');const two=await next(page);assert(two!==one,'Skip should go on to another pad');await press(page,'Skip');const three=await next(page);await press(page,'Skip');
 equal(await next(page),one,'the skipped pads come round again, in the same order');const id=name=>[cn,r,u5,u43][names.indexOf(name)];
 // The button, a double click on it, the cross on the board, and the keys.
 await page.locator('.test-give .is-pass').dblclick();await settle(page);equal([await next(page),await progress(page)],[two,'2 of 4 pads'],'a double click gives one result');
 await page.locator('.test-choice.is-fail').click();await settle(page);equal([await next(page),await progress(page)],[three,'3 of 4 pads, 1 failed'],'one passed and one failed');
 assert(await page.getByRole('button',{name:'Skip'}).isDisabled(),'the last pad cannot be skipped');
 let {unsavedTests:[now]}=await kept(page);equal([pinOf(now.start),now.results.map(({pad,result})=>[pinOf(pad),result]),pins(now.skipped)],[3,[[names.indexOf(one),'pass'],[names.indexOf(two),'fail']],[names.indexOf(three)]],'each result is kept at once, in order');
 await key(page,'u');equal([await next(page),await progress(page)],[two,'2 of 4 pads'],'U takes the last one back and asks for it again');
 await key(page,'Backspace');equal(await progress(page),'2 of 4 pads','Backspace does nothing');await key(page,'x');equal(await progress(page),'3 of 4 pads, 1 failed','X is Fail');
 await key(page,'Enter');equal(await stored(page),[],'Enter does not save before every pad has been tested');
 // Escape, another net, an empty place and the arrow of the browser leave the test as it is.
 const other=await page.evaluate(id=>BOARD.pads.find(p=>p.name==='U5'&&getElementSide(artworkElement(p.id))===side&&canonicalLineId(p.traceId)!==canonicalLineId(DOT_MAP.get(id).traceId)&&!BOARD.isUnconnectedTrace?.(canonicalLineId(p.traceId)))?.id,u5);
 for(const act of [()=>page.keyboard.press('Escape'),...(other?[()=>sendClick(page,other)]:[])]){await act();await message(page,'You are testing a net. Close the test to choose another one.');await settle(page);}
 await page.evaluate(()=>projectPanel.lineClicked(null));equal([await page.evaluate(()=>[selections.length,selectedDot]),await progress(page)],[[1,u43],'3 of 4 pads, 1 failed'],'the connection stays selected');
 // A reload in the middle.
 await page.locator('#testAddNote').click();await page.keyboard.type('<img src=x onerror=alert(1)> px');await page.keyboard.press('Enter');
 equal([(await kept(page)).unsavedTests[0].note,await progress(page)],['<img src=x onerror=alert(1)> px','3 of 4 pads, 1 failed'],'the note is kept, and typing it gives no result');
 await reload(page);await page.locator('.test-box').waitFor();await settle(page);
 equal([await next(page),await progress(page),await page.locator('#testNote').inputValue()],[three,'3 of 4 pads, 1 failed','<img src=x onerror=alert(1)> px'],'the test is open again where it was');equal(await page.locator('.test-box img').count(),0,'a note is only text');
 // A pad with a result: its Undo in the list, a click on it, and a second click.
 await clickPad(page,id(two));equal([await next(page),await page.locator('.test-next .test-chip').first().textContent()],[two,'\u00d7 Failed'],'a click on a pad goes to it and shows its result');
 await clickPad(page,id(two));equal([await next(page),await progress(page)],[two,'2 of 4 pads'],'a second click takes it back');await key(page,'x');
 await page.locator('#connectedPads tr[data-dot="'+id(one)+'"] .test-take').click();await settle(page);equal([await next(page),await progress(page)],[one,'2 of 4 pads, 1 failed'],'Undo in the list is for that pad');await key(page,'p');
 // Every pad has its result: Enter saves, and closes the test.
 await key(page,'P');await page.mouse.move(5,5);equal([await next(page),await page.locator('#testSave').innerText()],[null,'Save test: \u00d7 1 failed, 2 checkedEnter'],'the button says what will be saved');
 assert(await page.locator('.test-give .is-pass').isDisabled(),'there is nothing left to pass');await page.keyboard.press('Enter');await message(page,'Saved: 1 failed, 2 checked.');
 assert(await page.locator('.test-box').isHidden()&&!await page.locator('#testMarks').isVisible(),'saving closes the test');equal(await kept(page),{unsavedTests:[],probes:[]},'nothing is left unsaved');
 let tests=await stored(page);const failed=tests.find(t=>t.result==='fail'),good=tests.find(t=>t.result==='pass');
 equal([tests.length,failed.padIds.length,pinOf(failed.padIds[1]),good.scope,pins(good.padIds).sort(),good.note],[2,2,names.indexOf(two),'connection',[0,1,2,3].filter(n=>n!==names.indexOf(two)),'<img src=x onerror=alert(1)> px'],'one fail and one pass');
 equal((await page.locator('.test-chips').first().innerText()).split('\n'),['\u00d7 Has a failed test','Partly verified'],'the net says how it stands');
 // The rest at once, after asking: the whole net.
 await begin(page);equal([await progress(page),await page.locator('#testNote').inputValue()],['1 of 4 pads',''],'the next test starts empty');
 await page.locator('#testRest').click();assert(/you tested the other 3 pads on/.test(await dialog.innerText()),'it says what is claimed',await dialog.innerText());
 await dialog.getByRole('button',{name:'Cancel'}).click();equal((await stored(page)).length,2,'Cancel saves nothing');await settle(page);
 await page.locator('#testRest').click();await dialog.getByRole('button',{name:'Yes, they checked out'}).click();await message(page,'Saved. The whole net passed.');
 tests=(await stored(page)).filter(t=>t.scope==='net');equal([tests.length,pins(tests[0].padIds).sort()],[1,[0,1,2,3]],'every pad good is the whole net');equal(await page.locator('.test-chips').first().innerText(),'\u2713 Whole net verified','and the net says so');
 // Discard asks first, and leaves saved tests alone.
 await begin(page);assert(await page.locator('#testDiscard').isHidden(),'there is nothing to discard yet');await key(page,'x');await page.locator('#testDiscard').click();await dialog.getByRole('button',{name:'Cancel'}).click();equal(await progress(page),'2 of 4 pads, 1 failed','Cancel keeps it');
 await page.locator('#testDiscard').click();await dialog.getByRole('button',{name:'Discard test'}).click();await message(page,'Test discarded. Nothing was saved.');equal([await kept(page),(await stored(page)).length],[{unsavedTests:[],probes:[]},3],'only the results that were not saved are gone');
 // Closed with a result, the project tab, and no project.
 await begin(page);await key(page,'p');await page.getByRole('button',{name:'Close test'}).click();await message(page,'Your results are kept');equal(await page.locator('#testBegin').textContent(),'Carry on testing this net: 2 of 4 pads','the results are kept');
 assert(!await page.locator('#connectedPads .test-link,#connectedPads .is-tested').count(),'the list is as it was');await begin(page);
 await page.locator('#projectTab').click();assert(!await page.locator('#testMarks').isVisible(),'the marks go with the panel');await page.keyboard.press('p');await page.locator('#connectionTab').click();
 equal([await page.locator('#testMarks').isVisible(),await progress(page)],[true,'2 of 4 pads'],'and come back with it, and no key counted while it was hidden');
 await page.locator('.project-strip .backup-icon').click();await panel.waitFor({state:'hidden'});assert(!await page.locator('#testMarks').isVisible(),'leaving the project ends the test');
 await done(at);
}

const tested=([results])=>results.map(([pin])=>pin);
// The held probe, and results that no longer lead to the first pad.
async function checkHeld(browser){
 const at=await open(browser),{page,ids}=at,[cn,r,u5,u43]=ids.map(pads=>pads[0]),dialog=page.locator('#projectsDialog'),choose=async id=>{await page.locator('#testFirstPad').selectOption({label:await nameOf(page,id)});};
 const pinOf=pad=>ids.findIndex(pads=>pads.includes(pad)),given=async()=>{const {unsavedTests:[now],probes:[probe]}=await kept(page);return [now?now.results.map(({pad,from,result})=>[pinOf(pad),pinOf(from),result]):null,probe?.held?pinOf(probe.held):null];};
 const tick=async(id,name)=>{await clickPad(page,id);await key(page,name);};
 await project(page);await select(page,u5);await begin(page);
 await choose(r);equal([(await kept(page)).unsavedTests,await held(page)],[[],await nameOf(page,r)],'another pad with no results needs no question');await choose(u5);
 // R715G is on the other side, so the held probe has to move there, to the pin that goes through.
 await tick(cn,'p');equal(await held(page),await nameOf(page,u5),'nothing moves for a pad on the same side');
 await page.locator('#connectedPads tr[data-dot="'+r+'"] .test-link').press('Enter');await settle(page);
 equal([await held(page),await page.locator('.is-move b').textContent(),await page.locator('.test-label.is-new .test-tag').textContent()],[await nameOf(page,cn),'Move the fixed probe to '+await nameOf(page,cn),'MOVE TO'],'the held probe moves to a pad that has passed');
 assert(/Both probes can now be on the/.test(await page.locator('.is-move p').textContent()),'and it says why');await key(page,'p');
 equal(await given(),[[[0,2,'pass'],[1,0,'pass']],0],'the result is back to the pad that was held');
 await reload(page);await page.locator('.test-box').waitFor();await settle(page);equal(await held(page),await nameOf(page,cn),'the held probe is kept too');
 // Its Undo on the board. What was tested from it is not joined to the rest until it passes again.
 await clickPad(page,cn);await page.locator('.test-choice.is-undo').click();await settle(page);
 equal([await held(page),await next(page),await progress(page)],[await nameOf(page,u5),await nameOf(page,cn),'1 of 4 pads, 1 not joined'],'the held probe goes back');
 assert(/^Move the fixed probe back to /.test(await page.locator('.is-move b').textContent())&&/Pass CN16 pin 27[^.]* again and it counts again/.test(await page.locator('.is-adrift').textContent()),'and it says what to do',await page.locator('.is-adrift').textContent());
 equal([await page.locator('#connectedPads tr[data-dot="'+r+'"] .test-state').textContent(),await page.locator('#testSave').textContent()],['? Not joined','Save test: 0 checked, 1 not joined'],'it does not count as checked');
 await key(page,'x');equal(await progress(page),'2 of 4 pads, 1 failed, 1 not joined','nor if it fails');await key(page,'u');await key(page,'p');equal(await progress(page),'3 of 4 pads','and once it passes both count');
 // Any other pad asks, because the results say nothing about it.
 await choose(cn);await tick(u43,'x');await choose(u43);assert(/3 results that you have not saved were tested back to/.test(await dialog.innerText()),'it says what would be lost',await dialog.innerText());
 await dialog.getByRole('button',{name:'Cancel'}).click();equal([(await given())[0].length,await held(page)],[3,await nameOf(page,cn)],'Cancel changes nothing');await settle(page);
 await choose(u43);await dialog.getByRole('button',{name:'Save the results first'}).click();await page.waitForFunction(()=>!document.getElementById('projectsDialog').open);
 let tests=await stored(page);equal([tests.map(t=>[t.result,pinOf(t.padIds[0]),t.padIds.slice(1).map(pinOf).sort()]).sort(),await held(page),(await kept(page)).unsavedTests],[[['fail',0,[3]],['pass',2,[0,1]]],await nameOf(page,u43),[]],'saved, each back to the pad that was held, then changed');
 await key(page,'p');await key(page,'x');const seen=tested(await given()),last=ids[[0,1,2].find(n=>!seen.includes(n))][0];await choose(last);await dialog.getByRole('button',{name:'Clear and change'}).click();await settle(page);
 equal([(await kept(page)).unsavedTests,await held(page),await progress(page)],[[],await nameOf(page,last),'1 of 4 pads'],'no result is carried to a pad that was not tested');
 // A save that the browser refuses stays on screen, and is not lost.
 await page.evaluate(()=>{window.refuse=true;window.refused=0;const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(window.refuse&&this.name==='projects'&&++window.refused)throw new DOMException('full','QuotaExceededError');return put.apply(this,a);};});
 await key(page,'p');await page.locator('.project-state',{hasText:'Not saved'}).waitFor();equal(await progress(page),'2 of 4 pads','the result is still on screen');
 await page.locator('#testSave').click();await page.waitForFunction(()=>window.refused>1);await page.locator('.project-state',{hasText:'Not saved'}).waitFor();await page.evaluate(()=>{window.refuse=false;});
 await page.locator('.project-strip').getByRole('button',{name:'Try again'}).click();tests=await stored(page);equal([tests.length,(await kept(page)).unsavedTests],[3,[]],'and both are stored once it can be');
 await done(at);
}

// Both sides, the marks, the map, the windows and a large net.
async function checkBoard(browser){
 const at=await open(browser),{page,ids}=at,[cn,r,u5,u43]=ids.map(pads=>pads[0]),sides=await page.evaluate(ids=>ids.map(pads=>pads.map(id=>getElementSide(artworkElement(id)))),ids),[here]=sides[2],away=sides[1][0];
 assert(new Set(sides[0]).size===2&&here!==away,'CN16 goes through the board, and R715G is on the other side to U5',sides);
 await project(page);await select(page,u5);await begin(page);await clickPad(page,ids[0][sides[0].indexOf(here)]);
 // The pin through the board is marked on whichever side is in view, and the others are dashed on the wrong one.
 for(const turned of [false,true]){
  if(turned)await showSide(page,away);const pad=ids[0][sides[0].indexOf(turned?away:here)];
  assert(await markOffset(page,'next',pad)<1.5&&await markOffset(page,'held',u5)<1.5,'the marks should be over their pads, turned over: '+turned);
  equal(await marks(page),[turned?'is-held dashed':'is-held','is-next'],'a pad on the other side is dashed');
  assert(await page.getByRole('button',{name:'Turn the board over'}).isHidden(),'there is no need to turn it for a pin through the board');
 }
 // The board turns over by itself for the next pad, once, and there is a button if the user has turned it back.
 const turn=page.getByRole('button',{name:'Turn the board over'});await showSide(page,here);
 await page.locator('#connectedPads tr[data-dot="'+u43+'"] .test-link').click();await settle(page);for(let n=0;n<3&&await next(page)!==await nameOf(page,r);n++)await press(page,'Skip');
 equal([await next(page),await inView(page),await turn.isVisible()],[await nameOf(page,r),away,false],'the board turns over for a pad on the other side');assert(await markOffset(page,'next',r)<1.5,'and its mark is over it');
 assert(/One probe on each side, just for this test/.test(await page.locator('.is-apart').textContent()),'and it says that a probe is needed on each side');
 await showSide(page,here);equal([await inView(page),await turn.isVisible()],[here,true],'the user can turn it back');await turn.click();equal(await inView(page),away,'and over again with the button');
 // The view moves to a pad that is out of it, and not otherwise.
 await showSide(page,here);await clickPad(page,ids[0][sides[0].indexOf(here)]);await key(page,'p');await key(page,'u');const calm=await page.evaluate(()=>[vb.x,vb.y,vb.w]);await key(page,'p');await key(page,'u');equal(await page.evaluate(()=>[vb.x,vb.y,vb.w]),calm,'the view stays when both pads are in it');
 await page.evaluate(()=>{vb={x:0,y:0,w:vb.w*.2,h:vb.h*.2};setViewBox();});await page.locator('#connectedPads tr[data-dot="'+u43+'"] .test-link').click();await settle(page);
 const seen=()=>page.evaluate(()=>[...document.querySelectorAll('#testMarks .test-mark')].every(g=>{const m=g.getBoundingClientRect(),a=document.querySelector('.boardarea').getBoundingClientRect();return m.left>=a.left&&m.right<=a.right&&m.top>=a.top&&m.bottom<=a.bottom;}));
 assert(await seen(),'both pads should come into view');
 // The labels of the probes cover neither pad.
 const covered=()=>page.evaluate(()=>{const box=el=>el.getBoundingClientRect(),labels=[...document.querySelectorAll('.test-label>rect:first-child')].map(box),pads=[...document.querySelectorAll('.test-mark.is-held>:last-child,.test-mark.is-next>:last-child')].map(box);return [labels.length,labels.some(l=>pads.some(p=>p.left+p.width/2>l.left&&p.left+p.width/2<l.right&&p.top+p.height/2>l.top&&p.top+p.height/2<l.bottom))];});
 equal(await covered(),[2,false],'each probe has a label, and none is over the pads');
 // Pointing at a row of the list rings its pad on the board, with its name.
 await page.locator('#connectedPads tr[data-dot="'+u5+'"]').hover();assert((await page.locator('#testMarks .test-lit text').textContent()).startsWith(await nameOf(page,u5)),'the pad of the row should be ringed');
 assert(await page.evaluate(()=>hoverLine===null),'and nothing else is highlighted');await page.mouse.move(5,5);await page.waitForFunction(()=>!document.querySelector('#testMarks .test-lit'));
 // The list is written again and the test drawn in the same moment: no row of the old list may come into the new one.
 const listed=await page.evaluate(()=>{const rows=()=>[...document.querySelectorAll('#connectedPads tr[data-dot]')].map(row=>row.dataset.dot),before=rows().length,dot=selectedDot;clearTrace();selectDot(dot,false);return {before,after:rows()};});
 equal([listed.after.length,new Set(listed.after).size,listed.after[0]],[listed.before,listed.before,u5],'each pad should be in the list once, the held one at the top');
 // The marks follow the view, and zooming works over the tick.
 await page.evaluate(()=>{vb={x:vb.x+vb.w*.02,y:vb.y,w:vb.w*1.3,h:vb.h*1.3};setViewBox();});assert(await markOffset(page,'held',u5)<1.5,'the marks move with the view');
 const spot=await page.locator('.test-choice.is-pass .test-face').boundingBox(),wide=await page.evaluate(()=>vb.w);await page.mouse.move(spot.x+spot.width/2,spot.y+spot.height/2);await page.mouse.wheel(0,-120);await page.waitForFunction(was=>vb.w<was,wide);
 // The map: red at first, each pad as it stands, and all green once every pad has passed.
 const map=()=>page.evaluate(()=>({pads:[...document.querySelectorAll('.map-pad')].map(p=>p.classList[1]||'red').sort(),green:Boolean(document.querySelector('.map-line.is-pass')),label:document.getElementById('testMap').getAttribute('aria-label')}));
 equal(await map(),{pads:['red','red','red','red'],green:false,label:'Map of the net: 0 of 4 pads green'},'nothing is green at the start');
 await key(page,'p');await key(page,'x');equal((await map()).pads,['is-fail','is-pass','is-pass','red'],'each pad has its own colour');
 await key(page,'u');while(await next(page))await key(page,'p');equal([(await map()).pads,(await map()).green],[['is-pass','is-pass','is-pass','is-pass'],true],'and then all of it');
 // The windows: moved, sized, never off the board, and still there after a reload.
 const area=()=>page.evaluate(()=>{const a=document.querySelector('.boardarea').getBoundingClientRect();return ['testWindow','testMapWindow'].map(id=>{const w=document.getElementById(id),r=w.getBoundingClientRect();return w.hidden?null:{x:Math.round(r.x-a.x),y:Math.round(r.y-a.y),w:Math.round(r.width),inside:r.left>=a.left&&r.top>=a.top&&r.right<=a.right&&r.bottom<=a.bottom};});});
 equal(await area(),[null,null],'both start in the panel');await page.locator('#testUndock').click();await page.locator('#testMapUndock').click();await settle(page);
 let [test,mapAt]=await area();assert(test.inside&&mapAt.inside,'both windows should be over the board',{test,mapAt});
 const drag=async(selector,dx,dy)=>{const b=await page.locator(selector).boundingBox(),x=b.x+Math.min(30,b.width/2),y=b.y+b.height/2;await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+dx,y+dy,{steps:3});await page.mouse.up();};
 await drag('#testWindow .test-head',-60,20);equal((await area())[0].x,test.x-60,'a window moves with its title bar');await drag('#testMapWindow .test-corner',40,0);equal((await area())[1].w,mapAt.w+40,'and is sized by its corner');
 await drag('#testWindow .test-head',-3000,-3000);assert((await area())[0].inside,'it cannot be moved off the board');await saved(page);const places=await area();
 await page.waitForFunction(async was=>(await PCBStorage.getPreference('testWindow'))?.x===was,places[0].x);await reload(page);await page.locator('#testWindow').waitFor();equal(await area(),places,'both are where they were after a reload');
 await page.setViewportSize({width:900,height:620});await page.waitForFunction(()=>{const a=document.querySelector('.boardarea').getBoundingClientRect();return ['testWindow','testMapWindow'].every(id=>{const w=document.getElementById(id),r=w.getBoundingClientRect();return w.hidden||r.right<=a.right&&r.bottom<=a.bottom;});});
 await page.setViewportSize({width:1280,height:800});await settle(page);await page.locator('#testUndock').click();await page.locator('#testMapUndock').click();equal(await area(),[null,null],'and they go back into the panel');
 assert(await page.locator('#testPanel #testMap').isVisible(),'with what was in them');
 // Only the whole panel scrolls during a test.
 equal(await page.evaluate(()=>['.selected-wrap','#selectedInfo','#connectedPads','#connectedPads .tablewrap'].filter(s=>getComputedStyle(document.querySelector(s)).overflowY!=='visible')),[],'no part of the panel should scroll by itself');
 // Another net once the test is closed; the results of the first are kept. A large net has no guided test yet.
 const first=(await kept(page)).unsavedTests;await page.getByRole('button',{name:'Close test'}).click();await select(page,await page.evaluate(()=>BOARD.pads.find(p=>p.name!=='Via'&&BOARD.isGroundLine(canonicalLineId(p.traceId))).id));
 assert(await page.locator('#testBegin').isHidden()&&/not built yet/.test(await page.locator('#testPanel').innerText()),'ground is not offered yet');await select(page,u5);equal([(await kept(page)).unsavedTests,await page.locator('#testBegin').isVisible()],[first,true],'the results of the first net are as they were');
 const lone=await page.evaluate(()=>BOARD.pads.find(p=>p.name!=='Via'&&BOARD.isUnconnectedTrace?.(canonicalLineId(p.traceId))&&LINE_BY_ID[canonicalLineId(p.traceId)])?.id||null);if(lone){await select(page,lone);assert(await page.locator('#testPanel').isHidden(),'a pad with no net has no test');}
 await done(at);
}

async function checkPhone(browser,engine){
 const at=await open(browser,{viewport:{width:360,height:740},hasTouch:true,...(engine==='chromium'?{isMobile:true}:{})}),{page,ids}=at;
 await project(page);await select(page,ids[2][0]);await page.locator('#testBegin').tap();await settle(page);await page.locator('#testAddNote').tap();
 const small=await page.evaluate(()=>[...document.querySelectorAll('#testPanel button:not(.test-link),#testPanel select,#testPanel input')].filter(el=>el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return [el.id||el.textContent.slice(0,20),Math.round(r.height),r.left>=0&&r.right<=innerWidth];}).filter(([,height,inside])=>!inside||(matchMedia('(pointer:coarse)').matches&&height<40)));
 equal(small,[],'every control should fit, and be large enough for a finger');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'nothing should be wider than the phone');
 assert(await page.locator('#testUndock').isHidden(),'there is no room for the test over the board');await page.locator('#testNoteClose').tap();
 const pass=page.locator('.test-give .is-pass');await pass.scrollIntoViewIfNeeded();await pass.tap();equal(await progress(page),'2 of 4 pads','and it works by touch');
 await settle(page);await page.locator('.test-choice.is-pass').tap();equal(await progress(page),'3 of 4 pads','on the board too');
 await done(at);
}

(async()=>{
 // --part=<names> runs only those checks, for work on one of them.
 const results=[],part=option('part','');
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  for(const [label,check] of [['test',checkTest],['held',checkHeld],['board',checkBoard],['phone',b=>checkPhone(b,name)]].filter(([label])=>!part||part.split(',').includes(label))){
   const browser=await engines[name].launch({headless:true}),start=Date.now();
   try{await check(browser);}catch(error){error.message=name+', '+label+': '+error.message;throw error;}finally{await browser.close();}
   if(process.env.STEPS)console.error(name+' '+label+' '+(Date.now()-start)+' ms');
  }
  results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results}));
})().catch(error=>{console.error('Guided test browser test FAILED:',error.stack||error);process.exitCode=1;});
