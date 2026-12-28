'use strict';
// The guided continuity test (issue #283, js/guided-test.js). Checks in a real browser, from disk, that:
// - it is offered only in an open project, on a connection with two pads or more, with the pad that was clicked as the first;
// - it names the next pad, and Good, Fail, Skip, the tick and cross on the board, and a click on a pad all do what they say;
// - results are kept at once, and are there after a reload, until the test is saved;
// - what is saved is right: the good pads are one pass, or the whole net, and each failed pad is a fail of its own;
// - moving the fixed probe never makes a result count for a pad that was not tested, and asks before it clears any;
// - marking the rest asks first; a refused save stays on screen; closing, other connections and the Project tab hide the marks;
// - the board turns over by itself for a pad on the other side, and stays as the user turns it after that;
// - the marks are over their pads on both sides of the board, after the view moves, and with the board turned over;
// - notes are never read as HTML, and it works with the keyboard and on a phone.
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
const press=async(page,name)=>{await page.locator('#testPanel').getByRole('button',{name}).click();await settle(page);};
// Clicks a pad on the board, with the board turned over first if the pad is on the other side.
const clickPad=async(page,id)=>{await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),id));await sendClick(page,id);await settle(page);};
const next=page=>page.evaluate(()=>document.querySelector('.test-next').hidden?null:document.querySelector('.test-next-name b').textContent);
const progress=page=>page.locator('.test-bar+p').textContent();
const saved=page=>page.waitForFunction(()=>document.querySelector('.project-state').textContent==='Saved');
const kept=async page=>{await saved(page);return page.evaluate(async()=>(await PCBStorage.getAll('projects')).find(r=>r.kind==='repairProject').unsavedTests);};
const stored=async page=>{await saved(page);return page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).sort((a,b)=>a.testedAt<b.testedAt?-1:1).map(({scope,result,padIds,note})=>({scope,result,padIds,note})));};
const nameOf=(page,id)=>page.evaluate(id=>{const p=BOARD.pads.find(p=>p.id===id);return p.name+' pin '+p.pinInfo.replace(/\s*\(/,' (');},id);
// How far, in pixels, the middle of each mark is from the middle of its pad, as the viewer places it.
const marks=page=>page.evaluate(()=>[...document.querySelectorAll('#testMarks .test-mark')].map(g=>({kind:g.classList[1],text:g.querySelector('text')?.textContent||'',dashed:Boolean(g.querySelector(':scope>[stroke-dasharray]'))})));
async function markOffset(page,kind,id){
 return page.evaluate(([kind,id])=>{
  const shape=document.querySelector('#testMarks .is-'+kind+'>[stroke-width]:not(.test-halo)').getBoundingClientRect(),b=viewBounds(artworkBounds(artworkElement(id))),r=document.querySelector('.boardarea').getBoundingClientRect(),s=viewScale(vb,r);
  return Math.hypot(shape.x+shape.width/2-(r.x+r.width/2+(b.x-vb.x-vb.w/2)*s),shape.y+shape.height/2-(r.y+r.height/2+(b.y-vb.y-vb.h/2)*s));
 },[kind,id]);
}

async function checkTest(browser){
 const at=await open(browser),{page,ids}=at,[cn,r,u5,u43]=ids.map(pads=>pads[0]),names=await Promise.all([cn,r,u5,u43].map(id=>nameOf(page,id))),panel=page.locator('#testPanel');
 await select(page,u5);assert(await panel.isHidden(),'without a project there is no test');
 await project(page);assert(await page.locator('#testBegin').isVisible(),'the connection that was selected before should have the test');
 equal(await page.locator('.test-chips').first().innerText(),'Not tested','nothing has been tested yet');
 assert(!await page.locator('#testMarks').isVisible(),'no marks until the test is open');
 await page.locator('#testBegin').click();await settle(page);
 equal(await page.locator('#testFirstPad option').count(),4,'a pin through the board is one choice');
 equal(await page.locator('#testFirstPad option:checked').textContent(),names[2],'the pad that was selected is the first');
 assert(await page.locator('#testSave').isDisabled(),'there is nothing to save yet');
 equal((await marks(page)).map(m=>m.kind).sort(),['is-first','is-next'],'the first pad and the next are marked');
 assert(await markOffset(page,'first',u5)<1.5,'the mark should be over its pad',await markOffset(page,'first',u5));
 equal(await page.locator('#connectedPads tbody tr').first().getAttribute('data-dot'),u5,'the first pad is at the top of the list');
 const one=await next(page);assert(names.includes(one)&&one!==names[2],'the next pad should be another one of the net',one);
 // Skip, and round to it again.
 await press(page,'Skip');const two=await next(page);assert(two!==one,'Skip should go on to another pad');await press(page,'Skip');const three=await next(page);await press(page,'Skip');
 equal(await next(page),one,'the skipped pads come round again, in the same order');
 // Good with the button, Fail with the cross on the board.
 await press(page,/Good/);equal(await next(page),two,'then the next');await page.locator('.test-choice.is-bad').click();await settle(page);
 equal([await next(page),await progress(page)],[three,'3 of 4 pads, 1 failed'],'one good and one failed');
 assert(await page.locator('.test-cross').count()<=1,'only the failed pad has a cross');
 assert(await panel.getByRole('button',{name:'Skip'}).isDisabled(),'the last pad cannot be skipped');
 const id=name=>[cn,r,u5,u43][names.indexOf(name)];let now=(await kept(page))[0];
 const pinOf=pad=>ids.findIndex(pads=>pads.includes(pad)),pins=list=>list.map(pinOf);
 equal([pinOf(now.start),pins(now.good),pins(now.bad),pins(now.skipped)],[2,[names.indexOf(one)],[names.indexOf(two)],[names.indexOf(three)]],'each result is kept at once');
 // A reload in the middle.
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);await page.locator('.project-name b',{hasText:'No green'}).waitFor();
 equal(await page.locator('#testBegin').textContent(),'Carry on testing this net: 3 of 4 pads','the results are still there after a reload');
 await page.locator('#testBegin').click();await settle(page);equal(await next(page),three,'and it goes on where it was');
 // A click on a pad with a result goes back to it, and a second click clears it. A click on the net, the first pad or an empty place changes nothing.
 await clickPad(page,id(two));equal(await next(page),two,'a click on a pad goes to it');equal(await page.locator('.test-next .test-chip').first().textContent(),'\u00d7 Failed','and shows its result');
 await clickPad(page,id(two));equal([await next(page),await progress(page)],[two,'2 of 4 pads'],'a second click clears it');
 await clickPad(page,u5);equal(await next(page),two,'the first pad stays the first');
 await page.evaluate(()=>projectPanel.lineClicked(null));assert(await page.evaluate(()=>selections.length===1),'the connection stays selected');
 await press(page,/Fail/);
 // A note, never read as HTML, and the save.
 await page.locator('#testNote').fill('<img src=x onerror=alert(1)> No beep');await page.locator('#testNote').blur();
 equal((await kept(page))[0].note,'<img src=x onerror=alert(1)> No beep','the note is kept too');
 equal(await page.locator('#testSave').textContent(),'Save test: \u00d7 1 failed, 1 checked','the button says what will be saved');
 await page.locator('#testSave').click();await page.locator('#boardMessage',{hasText:'Saved: 1 failed, 1 checked.'}).waitFor();
 equal(await kept(page),[],'nothing is left unsaved');let tests=await stored(page);
 equal(tests.map(t=>[t.scope,t.result,pins(t.padIds),t.note]).sort(),[['connection','fail',[2,names.indexOf(two)],'<img src=x onerror=alert(1)> No beep'],['connection','pass',[2,names.indexOf(one)],'<img src=x onerror=alert(1)> No beep']],'one pass and one fail, both back to the first pad');
 equal([await page.locator('#testNote').inputValue(),await progress(page)],['','1 of 4 pads'],'the next test starts empty');equal(await page.locator('#testPanel img').count(),0,'a note is only text');
 equal((await page.locator('.test-chips').first().innerText()).split('\n'),['\u00d7 Has a failed test','Partly verified'],'the net says how it stands');
 equal(await next(page),three,'the pad that has not been tested comes first now');
 // The rest at once, after asking: the whole net.
 await page.locator('#testRest').click();const dialog=page.locator('#projectsDialog');assert(/you tested the other 3 pads on/.test(await dialog.innerText()),'it says what is claimed',await dialog.innerText());
 await dialog.getByRole('button',{name:'Cancel'}).click();equal((await stored(page)).length,2,'Cancel saves nothing');await settle(page);
 await page.locator('#testRest').click();await dialog.getByRole('button',{name:'Yes, they checked out'}).click();await page.locator('#boardMessage',{hasText:'Saved. The whole net passed.'}).waitFor();
 tests=await stored(page);equal([tests.length,tests[2].scope,tests[2].result,pins(tests[2].padIds).sort()],[3,'net','pass',[0,1,2,3]],'every pad good is the whole net');
 equal(await page.locator('.test-chips').first().innerText(),'\u2713 Whole net verified','and the net says so');
 // Closed, the project tab, another connection and no project.
 await panel.getByRole('button',{name:'Close test'}).click();assert(!await page.locator('#testMarks').isVisible()&&await page.locator('#testBegin').isVisible(),'closing takes the marks away');
 assert(!await page.locator('#connectedPads .test-link,#connectedPads .is-tested').count(),'and those in the list');
 await page.locator('#testBegin').click();await page.locator('#projectTab').click();assert(!await page.locator('#testMarks').isVisible(),'the marks go with the panel');
 await page.locator('#connectionTab').click();assert(await page.locator('#testMarks').isVisible(),'and come back with it');
 await page.locator('.project-strip .backup-icon').click();await panel.waitFor({state:'hidden'});assert(!await page.locator('#testMarks').isVisible(),'leaving the project ends the test');
 await done(at);
}

// Results are for pads tested back to the first one, so what happens when that changes matters most.
async function checkFirstPad(browser){
 const at=await open(browser),{page,ids}=at,[cn,r,u5,u43]=ids.map(pads=>pads[0]),dialog=page.locator('#projectsDialog'),choose=async id=>{const name=await nameOf(page,id);await page.locator('#testFirstPad').selectOption({label:name});};
 const pins=list=>list.map(id=>ids.findIndex(pads=>pads.includes(id))).sort(),one=async()=>{const [now]=await kept(page);return now&&[pins([now.start]),pins(now.good),pins(now.bad)];};
 const tick=async(id,name)=>{await clickPad(page,id);await press(page,name);};
 await project(page);await select(page,u5);await page.locator('#testBegin').click();await settle(page);
 await choose(r);equal(await kept(page),[],'a first pad with no results needs no question');equal(await page.locator('#testFirstPad option:checked').textContent(),await nameOf(page,r),'and is chosen');
 await choose(u5);await tick(u43,/Good/);await tick(r,/Good/);
 await choose(u43);equal(await one(),[[3],[1,2],[]],'a good pad as the first: the others are joined to it through the old one');
 await choose(u5);await tick(cn,/Fail/);
 // With a fail, moving to a good pad would lose the fail; moving to a pad that was not good would lose everything.
 await choose(r);assert(/1 result that you have not saved was tested back to/.test(await dialog.innerText()),'it says what would be lost',await dialog.innerText());
 await dialog.getByRole('button',{name:'Cancel'}).click();equal(await one(),[[2],[1,3],[0]],'Cancel changes nothing');equal(await page.locator('#testFirstPad option:checked').textContent(),await nameOf(page,u5),'nor the choice');
 await choose(cn);assert(/3 results/.test(await dialog.innerText()),'all of them would be lost');await dialog.getByRole('button',{name:'Clear and change'}).click();
 equal([await kept(page),await page.locator('#testFirstPad option:checked').textContent(),await progress(page)],[[],await nameOf(page,cn),'1 of 4 pads'],'no result is carried to a pad that was not tested');
 await choose(u5);await tick(cn,/Fail/);await choose(r);await dialog.getByRole('button',{name:'Save the results first'}).click();await page.waitForFunction(()=>!document.getElementById('projectsDialog').open);
 const tests=await stored(page);equal([tests.map(t=>[t.result,pins(t.padIds)]),await kept(page),await page.locator('#testFirstPad option:checked').textContent()],[[['fail',[0,2]]],[],await nameOf(page,r)],'saved, then changed');
 // A save that the browser refuses stays on screen, and is not lost.
 await page.evaluate(()=>{window.refuse=true;window.refused=0;const put=IDBObjectStore.prototype.put;IDBObjectStore.prototype.put=function(...a){if(window.refuse&&this.name==='projects'&&++window.refused)throw new DOMException('full','QuotaExceededError');return put.apply(this,a);};});
 await tick(u5,/Good/);await page.locator('.project-state',{hasText:'Not saved'}).waitFor();equal(await progress(page),'2 of 4 pads','the result is still on screen');
 await page.locator('#testSave').click();equal(await progress(page),'1 of 4 pads','the test can be saved too');await page.waitForFunction(()=>window.refused>1);await page.locator('.project-state',{hasText:'Not saved'}).waitFor();await page.evaluate(()=>{window.refuse=false;});
 await page.locator('.project-strip').getByRole('button',{name:'Try again'}).click();equal((await stored(page)).map(t=>[t.result,pins(t.padIds)]),[['fail',[0,2]],['pass',[1,2]]],'and both are stored once it can be');
 await done(at);
}

// Both sides, the view, the keyboard, other connections and a large net.
async function checkBoard(browser){
 const at=await open(browser),{page,ids}=at,[cn,r,u5]=ids.map(pads=>pads[0]);
 await project(page);await select(page,u5);await page.locator('#testBegin').click();await settle(page);
 const sides=await page.evaluate(ids=>ids.map(pads=>pads.map(id=>getElementSide(artworkElement(id)))),ids);assert(sides[0].length===2&&new Set(sides[0]).size===2,'CN16 has a pad on each side',sides);
 // The pin through the board is marked on whichever side is in view, and the others are dashed on the wrong one.
 await clickPad(page,ids[0][sides[0].indexOf(await page.evaluate(()=>side))]);const start=await page.evaluate(()=>side);
 for(const turned of [false,true]){
  if(turned)await page.evaluate(()=>setSide(Object.keys(BOARD.manifest.sides).find(key=>key!==side)));
  const here=await page.evaluate(()=>side),pad=ids[0][sides[0].indexOf(here)];
  assert(await markOffset(page,'next',pad)<1.5&&await markOffset(page,'first',u5)<1.5,'the marks should be over their pads, turned over: '+turned);
  const drawn=await marks(page);equal([drawn.find(m=>m.kind==='is-next').dashed,drawn.find(m=>m.kind==='is-first').dashed],[false,sides[2][0]!==here],'a pad on the other side is dashed');
  assert(await page.getByRole('button',{name:'Turn the board over'}).isHidden(),'there is no need to turn it for a pin through the board');
 }
 const other=await page.evaluate(()=>side);assert(other!==start,'the board was turned over');
 await clickPad(page,ids[0][sides[0].indexOf(other)]);
 if(sides[1][0]!==other){await page.locator('#connectedPads tr[data-dot="'+r+'"] .test-link').press('Enter');equal([await next(page),await page.evaluate(()=>side)],[await nameOf(page,r),sides[1][0]],'a name in the list shows its pad and tests it next, with the keyboard too');}
 // The board turns over by itself for the next pad, once, and there is a button if the user has turned it back.
 const turn=page.getByRole('button',{name:'Turn the board over'}),inView=()=>page.evaluate(()=>side),away=sides[1][0],back=sides[2][0];assert(away!==back,'R715G and U5 are on different sides',sides);
 await showSide(page,back);await clickPad(page,ids[3][0]);equal(await inView(),back,'a pad on the side in view does not turn the board');
 for(let n=0;n<3&&await next(page)!==await nameOf(page,r);n++)await press(page,'Skip');
 equal([await next(page),await inView(),await turn.isVisible()],[await nameOf(page,r),away,false],'the board turns over for a pad on the other side');
 assert(await markOffset(page,'next',r)<1.5,'and its mark is over it');
 await showSide(page,back);equal([await inView(),await turn.isVisible()],[back,true],'the user can turn it back');await turn.click();equal(await inView(),away,'and over again with the button');
 await page.locator('#connectedPads tr[data-dot="'+ids[3][0]+'"] .test-link').click();await settle(page);equal(await inView(),sides[3][0],'and it is on the side of the pad again');
 // Only the whole panel scrolls during a test, docked or not.
 const scrolls=()=>page.evaluate(()=>['.selected-wrap','#selectedInfo','#connectedPads','#connectedPads .tablewrap'].filter(s=>getComputedStyle(document.querySelector(s)).overflowY!=='visible'));
 equal(await scrolls(),[],'no part of the panel should scroll by itself');await page.locator('#panelUndock').click();equal(await scrolls(),[],'nor when it is undocked');await page.locator('#panelUndock').click();
 // Pointing at a row of the list rings its pad on the board, with its name.
 await page.locator('#connectedPads tr[data-dot="'+u5+'"]').hover();assert((await page.locator('#testMarks .test-lit text').textContent()).startsWith(await nameOf(page,u5)),'the pad of the row should be ringed');
 assert(await page.evaluate(()=>hoverLine===null),'and nothing else is highlighted');await page.mouse.move(5,5);await page.waitForFunction(()=>!document.querySelector('#testMarks .test-lit'));
 // The list is written again and the test drawn in the same moment: no row of the old list may come into the new one.
 const listed=await page.evaluate(id=>{const rows=()=>[...document.querySelectorAll('#connectedPads tr[data-dot]')].map(row=>row.dataset.dot),before=rows().length,dot=selectedDot;clearTrace();selectDot(dot,false);return {before,after:rows(),first:id};},u5);
 equal([listed.after.length,new Set(listed.after).size,listed.after[0]],[listed.before,listed.before,u5],'each pad should be in the list once, the first pad at the top');
 // The marks follow the view, and zooming works over the tick.
 await page.evaluate(()=>{vb={x:vb.x+30,y:vb.y-20,w:vb.w*1.3,h:vb.h*1.3};setViewBox();});assert(await markOffset(page,'first',u5)<1.5,'the marks move with the view');
 const spot=await page.locator('.test-choice.is-good .test-face').boundingBox(),wide=await page.evaluate(()=>vb.w);await page.mouse.move(spot.x+spot.width/2,spot.y+spot.height/2);await page.mouse.wheel(0,-120);await page.waitForFunction(was=>vb.w<was,wide);
 // Another net while testing goes on with that one, and the results of the first are kept.
 await press(page,/Good/);const first=await kept(page),ground=await page.evaluate(()=>BOARD.pads.find(p=>p.name!=='Via'&&BOARD.isGroundLine(canonicalLineId(p.traceId))).id);
 await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),ground));await sendClick(page,ground);await page.waitForFunction(id=>selectedDot===id,ground);await settle(page);
 equal(await page.locator('#testFirstPad option:checked').textContent(),await nameOf(page,ground),'the pad that was clicked is the first of the new net');
 assert(await page.locator('#testFirstPad option').count()>100,'the ground net has many pads');
 const took=await page.evaluate(()=>{const from=performance.now();[...document.querySelectorAll('#testPanel button')].find(b=>/Good/.test(b.textContent)).click();return performance.now()-from;});assert(took<1500,'a result on a large net should not hold up the app',Math.round(took));
 equal((await kept(page)).length,2,'each net has its own results');await settle(page);
 await select(page,u5);equal((await kept(page)).find(one=>one.start===first[0].start),first[0],'and those of the first are as they were');
 // A pad that is alone has nothing to test.
 const lone=await page.evaluate(()=>BOARD.pads.find(p=>p.name!=='Via'&&BOARD.isUnconnectedTrace?.(canonicalLineId(p.traceId))&&LINE_BY_ID[canonicalLineId(p.traceId)])?.id||null);
 if(lone){await select(page,lone);assert(await page.locator('#testPanel').isHidden(),'a pad with no net has no test');}
 await done(at);
}

async function checkPhone(browser,engine){
 const at=await open(browser,{viewport:{width:360,height:740},hasTouch:true,...(engine==='chromium'?{isMobile:true}:{})}),{page,ids}=at;
 await project(page);await select(page,ids[2][0]);await page.locator('#testBegin').tap();await settle(page);
 const small=await page.evaluate(()=>[...document.querySelectorAll('#testPanel button:not(.test-link),#testPanel select,#testPanel input')].filter(el=>el.getClientRects().length).map(el=>{const r=el.getBoundingClientRect();return [el.textContent.slice(0,20),Math.round(r.height),r.left>=0&&r.right<=innerWidth];}).filter(([,height,inside])=>!inside||(matchMedia('(pointer:coarse)').matches&&height<44)));
 equal(small,[],'every control should fit, and be large enough for a finger');assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'nothing should be wider than the phone');
 await page.locator('#testPanel').getByRole('button',{name:/Good/}).scrollIntoViewIfNeeded();await page.locator('#testPanel').getByRole('button',{name:/Good/}).tap();equal(await progress(page),'2 of 4 pads','and it works by touch');
 await settle(page);await page.locator('.test-choice.is-good').tap();equal(await progress(page),'3 of 4 pads','on the board too');
 await done(at);
}

(async()=>{
 // --part=<names> runs only those checks, for work on one of them.
 const results=[],part=option('part','');
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  for(const [label,check] of [['test',checkTest],['first pad',checkFirstPad],['board',checkBoard],['phone',b=>checkPhone(b,name)]].filter(([label])=>!part||part.split(',').includes(label))){
   const browser=await engines[name].launch({headless:true}),start=Date.now();
   try{await check(browser);}catch(error){error.message=name+', '+label+': '+error.message;throw error;}finally{await browser.close();}
   if(process.env.STEPS)console.error(name+' '+label+' '+(Date.now()-start)+' ms');
  }
  results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results}));
})().catch(error=>{console.error('Guided test browser test FAILED:',error.stack||error);process.exitCode=1;});
