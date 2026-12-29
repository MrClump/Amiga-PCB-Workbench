'use strict';
// The guided continuity test on ground and the main supplies (issue #283), where a net is tested one part at a time from a
// pad that is known to be good. What counts as proved is checked without a browser in supply_steps_test.js and
// continuity_test.js. This checks in a real browser, from disk, that:
// - on 5 V the held pad is checked against the power input first, one that fails is not used, and a slipped probe is asked about;
// - on ground the verified points are held at once, the probe can be moved to others, and one that fails is used no more;
// - the points are listed in the Project tab, and can be shown on the board and held from there;
// - a fail on the CD32's audio ground says that a bead can be the cause;
// - on every board, a part on each of its supplies can be tested and saved, with the marks over their pads.
const path=require('node:path');
const {waitForApp,sendClick,showSide,drawing}=require('./ui_helpers.js');
const {equal,assert,openPage,done,project,select,settle,press,clickPad,next,progress,held,kept,stored,key,message,begin,markOffset}=require('./guided_test_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const BOARDS=['a500-rev8a','a600-rev2a','a1200-rev1d1','a1200-rev2b','a2000-eatx-r31','a2000-rev6a','a4000d-rev2','a4000t-rev4','cd32-rev3','cd32-rev4-1','reamiga-4000cr'];

// The pads of a part that are on a net of board.probePoints, by its place in that list.
const padsOf=(page,name,supply)=>page.evaluate(([name,supply])=>{const {net}=BOARD.probePoints[supply];return BOARD.pads.filter(p=>p.name===name&&p.traceId&&BOARD.canonicalTraceId(p.traceId)===net).map(p=>p.id);},[name,supply]);
const text=(page,where)=>page.locator(where).innerText();
const says=async(page,where,words,why)=>assert((await text(page,where)).includes(words),why,{wanted:words,got:await text(page,where)});
const row=(page,id)=>page.locator('#connectedPads tr[data-dot="'+id+'"]');
const seen=(page,id)=>page.evaluate(id=>{const b=viewBounds(artworkBounds(artworkElement(id)));return Math.abs(b.x-vb.x-vb.w/2)<vb.w/2&&Math.abs(b.y-vb.y-vb.h/2)<vb.h/2;},id);
const GROUND=0,SUPPLY=1,AUDIO=2;

// 5 V on the Amiga 500: it comes in at LF1 pin 7, and U6 has two pins on it. C814 and then C6 are the closest to hold.
async function checkSupply(browser){
 const at=await openPage(browser,root,'a500-rev8a'),{page}=at,[u6]=await padsOf(page,'U6',SUPPLY),[lf1]=await padsOf(page,'LF1',SUPPLY),[c814]=await padsOf(page,'C814',SUPPLY),dialog=page.locator('#projectsDialog');
 await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),u6));await sendClick(page,u6);const quick=page.locator('#traceTest');await quick.waitFor();
 equal(await quick.getAttribute('aria-label'),'Test U6\u2019s pins','the button names the part');await quick.click();
 await dialog.getByRole('button',{name:'New project',exact:true}).click();await dialog.locator('input').fill('No green');await page.keyboard.press('Enter');await page.locator('.test-box').waitFor();await settle(page);
 assert(await page.evaluate(()=>document.activeElement.id!=='projects'),'Enter is for the test, and does not open the projects again');
 equal([await held(page),await next(page),await text(page,'.test-next-name .test-chip')],['C814 pin 1 (+)','LF1 pin 7 (OUT1)','Power input'],'the held pad is checked first');
 await says(page,'.is-apart','from the power socket, CN8, reaches the board here','and it says where the supply comes from');assert(await page.getByRole('button',{name:'Skip'}).isDisabled(),'which cannot be skipped');
 await clickPad(page,lf1);equal(await next(page),'LF1 pin 7 (OUT1)','a click on the power input changes nothing');
 // It fails: nothing may be tested from it.
 await key(page,'x');await says(page,'.test-next','C814 pin 1 (+) is not joined to the power input','a held pad that fails is a fault');assert(await page.locator('.test-give .is-pass').isDisabled(),'nothing can be passed from it');
 await key(page,'p');equal(await text(page,'#testSave'),'Save test: \u00d7 1 failedEnter','P gives no result');equal(await text(page,'#testSwap'),'Hold C6 pin 2 (POS) instead','another pad is offered');
 await press(page,/^Hold C6/);equal([await held(page),await next(page)],['C6 pin 2 (POS)','LF1 pin 7 (OUT1)'],'which is checked first as well');await key(page,'p');
 await says(page,'#testHeld','\u2713 Verified back to the power input, LF1 pin 7 (OUT1).','then it is proved');assert((await next(page)).startsWith('U6 pin'),'and the part is tested');
 // A fail on one pin, and a reload in the middle.
 await key(page,'p');await key(page,'x');await says(page,'.test-next','U6\u2019s pins are done','both pins have a result');
 const {probes}=await kept(page);equal(probes.length,1,'where the probes are is kept');await page.reload({waitUntil:'load'});await waitForApp(page,90000);await page.locator('.test-box').waitFor();await settle(page);
 equal([await held(page),await progress(page)],['C6 pin 2 (POS) \u2713','U6: 2 of 2 pinsThis test: 2 pads checked, 2 failed'],'the test goes on after a reload');
 await key(page,'Enter');await message(page,'Saved: 2 failed, 2 checked.');equal([(await stored(page)).map(t=>[t.scope,t.result,t.padIds.length]).sort(),await kept(page)],[[['connection','fail',2],['connection','fail',2],['connection','pass',2],['connection','pass',2]],{unsavedTests:[],probes:[]}],'each result is saved with the pad that it was tested from');
 equal(await page.locator('.test-chips').first().locator('.test-chip').allInnerTexts(),['\u00d7 2 pads failed','\u2713 2 pads checked'],'the panel says what is known');equal(await text(page,'#testBegin'),'Test U6\u2019s pins again','and what the button does');
 // The points in the Project tab, and on the board.
 await page.locator('#projectTab').click();await page.locator('#project-power').click();const group=page.locator('.power-group',{hasText:'+5 V (1)'});assert((await group.innerText()).includes('Do not use'),'the pad that failed is listed as one not to use');
 assert(!await page.locator('#testMarks .is-point').count(),'the points are not on the board until they are asked for');await page.locator('#powerPointsShown').check();
 await page.evaluate(()=>{fitBoard();});equal(await page.locator('#testMarks .is-point').count(),8,'six ground points, one that passed and one that failed');equal(await page.locator('#testMarks .is-point.is-bad').textContent(),'\u00d7 +5V','the one that failed has a cross');
 await group.getByRole('button',{name:'C814 pin 1 (+)',exact:true}).click();assert(await page.locator('#testMarks .test-lit').isVisible()&&await page.locator('.power-points').isVisible(),'a click on its name shows it, and the tab stays');
 await group.getByRole('button',{name:'Check it: C814 pin 1 (+)'}).click();await settle(page);equal([await held(page),await next(page)],['C814 pin 1 (+) \u00d7','LF1 pin 7 (OUT1)'],'it can be checked again');
 await key(page,'p');await says(page,'#testHeld','\u2713 Verified back','and used once it passes');equal(await page.locator('.map-between').count(),0,'on a supply only the pads are green');
 // Two fails in a row can be the held probe: until that pad passes again they do not count, and cannot be saved.
 await clickPad(page,u6);await press(page,'Test it again');await key(page,'x');const other=(await padsOf(page,'U6',SUPPLY)).find(id=>id!==u6);await row(page,other).locator('.test-link').first().click();await settle(page);
 if(await page.locator('#testRedo').isVisible())await press(page,/Test it again/);await key(page,'x');await says(page,'#testSuspect','Check the pad you are holding','the held probe is doubted');
 await press(page,'Check it again');equal([await next(page),await page.locator('#testSave').isDisabled()],['LF1 pin 7 (OUT1)',true],'nothing is saved while it is in doubt');await says(page,'.is-adrift','2 results do not count yet','and the results are marked');
 await key(page,'p');equal([await page.locator('.is-adrift').isVisible(),await page.locator('#testSave').isDisabled()],[false,false],'they count again once it passes');
 // A row for the other side chooses the pad and turns the board over before the view moves, so both probes are in its middle.
 const [was,far]=await page.evaluate(()=>[side,BOARD.pads.find(p=>/^U/.test(p.name)&&p.name!=='U6'&&p.traceId&&canonicalLineId(p.traceId)===BOARD.probePoints[1].net&&artworkElement(p.id)&&getElementSide(artworkElement(p.id))!==side).id]);
 await page.evaluate(()=>{vb.w/=6;vb.h/=6;setViewBox();});await row(page,far).locator('.test-link').first().click();await settle(page);
 const middle=await page.evaluate(()=>{const at=kind=>{const r=document.querySelector('#testMarks .test-mark.is-'+kind+'>[stroke-width]:not(.test-halo)').getBoundingClientRect();return r.x+r.width/2;},area=document.querySelector('.boardarea').getBoundingClientRect();return {side,off:Math.abs((at('held')+at('next'))/2-area.x-area.width/2)};});
 assert(middle.side!==was&&middle.off<3,'the board turns over and the view is centred on both probes',middle);
 await page.locator('#testDiscard').click();await dialog.getByRole('button',{name:'Discard test'}).click();await message(page,'Test discarded');equal([(await stored(page)).length,await kept(page)],[4,{unsavedTests:[],probes:[]}],'the saved tests stay');
 await done(at);
}

// Ground on the Amiga 500, from the mounting points.
async function checkGround(browser){
 const at=await openPage(browser,root,'a500-rev8a'),{page}=at,[u6]=await padsOf(page,'U6',GROUND),[c19]=await padsOf(page,'C19',GROUND),mount=Object.fromEntries(await Promise.all(['MT1','MT4','MT5'].map(async name=>[name,(await padsOf(page,name,GROUND))[0]])));
 const via=await page.evaluate(()=>{const {net}=BOARD.probePoints[0],near=viewBounds(artworkBounds(artworkElement(BOARD.pads.find(p=>p.name==='MT4').id))),far=p=>{const b=viewBounds(artworkBounds(artworkElement(p.id)));return Math.hypot(b.x-near.x,b.y-near.y);};return BOARD.pads.filter(p=>p.name==='Via'&&p.traceId&&BOARD.canonicalTraceId(p.traceId)===net).sort((a,b)=>far(a)-far(b))[0].id;});
 await project(page);await select(page,u6);equal(await text(page,'#testBegin'),'Test U6\u2019s ground pins','the button names the part');await begin(page);
 equal(await held(page),'MT4 pin 1 (PIN) \u2713','the closest verified point is held');assert((await next(page)).startsWith('U6 pin'),'and the part is tested at once');await says(page,'#testHeld','\u2713 Verified ground point.','with nothing to check first');
 assert(await page.locator('#testRest').isHidden(),'the rest cannot be marked as checked');await key(page,'p');
 // Only the board's own points are offered, and none but the closest on the board. The list has the others.
 const pin=await next(page),list=page.locator('#testFirstPad'),offered=async()=>(await list.locator('option').allTextContents()).map(one=>one.split(' ')[0]).sort();await page.evaluate(()=>fitBoard());
 equal([await page.locator('.test-switch').count(),await offered()],[0,['MT1','MT2','MT4','MT5','MT6','MT7','Pick']],'only the verified points can be chosen');await list.selectOption({label:'MT5 pin 1 (PIN) \u2713'});await settle(page);
 equal([await held(page),await next(page),(await progress(page)).startsWith('U6: 1 of 3')],['MT5 pin 1 (PIN) \u2713',pin,true],'the probe is held on the other point, and the same pad is next');
 await list.selectOption('');await says(page,'#testHeld','Click the ground pad to hold the probe on','a pad can be picked');
 await clickPad(page,u6);await message(page,'is not easy to hold a probe on');await clickPad(page,via);await message(page,'can be held once it has passed a test');await page.keyboard.press('Escape');assert(!(await text(page,'#testHeld')).includes('Click the'),'Esc stops that');
 await list.selectOption('');await clickPad(page,c19);equal([(await held(page)).startsWith('C19'),await text(page,'.test-next-name .test-chip')],[true,'Verified ground point'],'an unverified pad is checked against a verified point');await key(page,'p');await says(page,'#testHeld','\u2713 Verified back to a verified ground point.','and then used');
 // A via is a part by itself, named after what it is close to. What has passed is not suggested, but can be picked.
 await clickPad(page,via);assert(/^Via #\d+ by \S+/.test(await next(page)),'a via has a name that helps to find it',await next(page));await key(page,'p');
 await clickPad(page,u6);equal([(await held(page)).split(' ')[0],await offered()],['MT4',['MT1','MT2','MT4','MT5','MT6','MT7','Pick']],'the probe goes back to the closest point');await list.selectOption('');await clickPad(page,via);assert((await held(page)).startsWith('Via #'),'a via that has passed can be picked');await list.selectOption({label:'MT4 pin 1 (PIN) \u2713'});await settle(page);
 // On the map, copper is green between two neighbouring parts once both have passed. U6 and E103 are side by side.
 const green=()=>page.evaluate(()=>[...(document.querySelector('#testMapBetween path')?.getAttribute('d')||'').matchAll(/h(\d+)v/g)].reduce((n,[,w])=>n+Number(w),0)),[e103]=await padsOf(page,'E103',GROUND);
 while(await next(page))await key(page,'p');const before=await green();await clickPad(page,e103);await key(page,'x');equal(await green(),before,'a part that fails turns nothing green');
 await key(page,'u');await key(page,'p');assert(await green()>before,'one that passes does, up to its neighbour',[before,await green()]);await says(page,'.test-map-note','neighbouring parts that have both passed','and the map says what green means');await clickPad(page,u6);
 // A verified point that fails is used no more. The list tests it; a click on the board would hold it.
 await row(page,mount.MT5).locator('.test-link').first().click();await settle(page);equal(await next(page),'MT5 pin 1 (PIN)','the list tests a verified point');await key(page,'x');
 assert(!(await page.locator('#testFirstPad option').allTextContents()).some(one=>one.startsWith('MT5')&&one.endsWith('\u2713')),'one that failed is not offered');await key(page,'Enter');await message(page,'Saved: 1 failed');
 await page.locator('#projectTab').click();await page.locator('#project-power').click();const group=page.locator('.power-group',{hasText:'Ground ('});assert(/Do not use\s+MT5 pin 1/.test((await group.innerText()).replace(/\n+/g,' ')),'the Project tab says not to use it',await group.innerText());
 // The others are only shown on the board: a test holds the closest one by itself.
 const listed=await group.innerText();assert(await page.getByRole('heading',{name:'Verified Ground and Power'}).count()===1&&/MT1 pin 1/.test(listed)&&!/from the start|Hold this/.test(listed)&&await group.locator('li button:not(.test-link)').count()===1,'only the one that failed has a button',listed);
 await page.evaluate(()=>{vb={...vb,w:vb.w*.1,h:vb.h*.1};setViewBox();});await group.getByRole('button',{name:'MT1 pin 1 (PIN)',exact:true}).click();await settle(page);assert(await seen(page,mount.MT1),'its name shows it on the board');
 // A point that the user chooses in the test is kept.
 await page.locator('#connectionTab').click();await page.locator('#testBegin').click();await settle(page);await page.locator('#testFirstPad').selectOption({label:(await page.locator('#testFirstPad option').allTextContents()).find(one=>one.startsWith('MT1 '))});await settle(page);
 await clickPad(page,u6);equal((await held(page)).split(' ')[0],'MT1','it stays there for the part that is chosen');await page.getByRole('button',{name:'Close test'}).click();equal(await kept(page),{unsavedTests:[],probes:[]},'nothing is left of a test with no result');
 await done(at);
}

// The CD32's audio ground is joined to the main ground through beads, and is tested from the main ground's points.
async function checkAudio(browser){
 const at=await openPage(browser,root,'cd32-rev3'),{page}=at,part=await page.evaluate(()=>{const {net}=BOARD.probePoints[2],own=BOARD.pads.filter(p=>/^U/.test(p.name)&&p.traceId&&BOARD.canonicalTraceId(p.traceId)===net);return own[0].id;});
 const [outside]=await page.evaluate(()=>BOARD.probePoints[2].pads);await project(page);await select(page,part);await says(page,'#testBegin','audio ground pins','it is called audio ground');await begin(page);
 await says(page,'#testHeld','\u2713 Verified ground point.','a point on the main ground is held');const at0=await held(page);
 await key(page,'x');await says(page,'#testSuspect','FB301, FB301A and FB301B','a fail can be a bead');await key(page,'u');assert(await page.locator('#testSuspect').isHidden(),'which is not said without a fail');
 await key(page,'p');equal((await text(page,'.test-sum')),'This test: 1 pad checked','a pass counts');await clickPad(page,outside);assert((await held(page)).endsWith('\u2713')&&at0.endsWith('\u2713'),'a click on a point of the main ground is for the held probe');
 await page.locator('#testSave').click();await message(page,'Saved: 1 checked.');equal((await stored(page)).map(t=>[t.result,t.padIds.length]),[['pass',2]],'with the pad on the main ground that it was tested from');
 await done(at);
}

// A chip on each supply of a board: two pads pass, and are saved.
async function checkBoard(browser,board){
 const at=await openPage(browser,root,board),{page}=at;await project(page);
 const list=await page.evaluate(()=>BOARD.probePoints.map(({net,verified,from})=>{
  const all=BOARD.pads.filter(p=>p.traceId&&BOARD.canonicalTraceId(p.traceId)===net&&artworkElement(p.id)),chip=all.filter(p=>/^U\d/.test(p.name)&&BOARD.easyToHold(p)===false);
  return {verified:Boolean(verified),from:from||'',pad:(chip[Math.floor(chip.length/2)]||all.find(p=>BOARD.easyToHold(p)===false)).id};
 }));
 for(const {verified,from,pad} of list){
  await select(page,pad);await begin(page);const where=board+' '+pad,tag=await page.locator('.test-next-name .test-chip').allInnerTexts();
  const spots=()=>page.evaluate(()=>{const name=pin=>document.querySelector('#testMarks .is-'+pin)?.dataset.pin;return [name('held'),name('next')];});
  equal(tag.includes('Power input'),!verified,where+': only a supply has its held pad checked first');if(from)await says(page,'.is-apart',from,where+': where the supply comes from');
  const pins=await spots();assert(pins[0]&&pins[1]&&pins[0]!==pins[1],where+': both probes are on the board',pins);
  const over=await page.evaluate(pins=>pins.map(pin=>pin.split(',').filter(id=>DOT_MAP.has(id))),pins);
  for(const [i,kind] of ['held','next'].entries())if(over[i].length)assert(Math.min(...await Promise.all(over[i].map(id=>markOffset(page,kind,id))))<1.5,where+': the '+kind+' mark is over its pad');
  if(!verified){await key(page,'p');await says(page,'#testHeld','\u2713 Verified back to the power input',where+': the held pad is proved');}
  assert(!/undefined|null|NaN|pin pin/.test(await text(page,'.test-box')),where+': the panel reads well',await text(page,'.test-box'));
  await key(page,'p');const before=(await stored(page)).length;await page.locator('#testSave').click();await message(page,`Saved: ${verified?1:2} checked.`);
  const now=await stored(page);equal(now.length-before,verified?1:2,where+': each result is saved');assert(now.every(t=>t.result==='pass'),where+': as a pass');await settle(page);
 }
 await page.locator('#projectTab').click();await page.locator('#project-power').click();const groups=await page.locator('.power-group').allInnerTexts();equal(groups.length,list.length,board+': each supply is listed');assert(!groups.some(one=>/undefined|null/.test(one)||one.includes('(0)')&&!one.startsWith('Audio')),board+': with a point to hold on ground and 5 V',groups);
 await done(at);
}

(async()=>{
 // --part=<names> runs only those checks, and --boards=<ids> only those boards.
 const results=[],part=option('part',''),boards=option('boards',BOARDS.join(',')).split(',');for(const board of boards)assert(BOARDS.includes(board),'Unknown board: '+board);
 const checks=[['supply',checkSupply],['ground',checkGround],['audio',checkAudio],...boards.map(board=>['board',browser=>checkBoard(browser,board),board])].filter(([label])=>!part||part.split(',').includes(label));
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  for(const [label,check,board=''] of checks){
   const browser=await engines[name].launch({headless:true}),start=Date.now();
   try{await check(browser);}catch(error){error.message=[name,label,board].filter(Boolean).join(', ')+': '+error.message;throw error;}finally{await browser.close();}
   if(process.env.STEPS)console.error([name,label,board,Date.now()-start,'ms'].join(' '));
  }
  results.push(name);
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:results,boards:boards.length}));
})().catch(error=>{console.error('Guided supply test FAILED:',error.stack||error);process.exitCode=1;});
