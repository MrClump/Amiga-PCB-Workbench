'use strict';
// Faults, repairs, components and notes in the Project tab (issue #284). What they amount to is checked without a browser in
// repair_records_test.js. This checks in a real browser, from disk:
// - records: each kind recorded, changed and withdrawn, with the keyboard in the place box; the repair that fixes a fault, and
//   the test after it; long notes; names and notes are only ever text; everything is still there after the app is loaded again;
// - board: components outlined in their colours and counted, with "Show verified", on each side of the board; choosing one by
//   clicking it; the place of a record shown from the lists; a fault from a failed test;
// - history: the lines, filters and withdrawn records; phone: that it all fits a small screen.
const path=require('node:path');
const {waitForApp,showSide,drawing}=require('./ui_helpers.js');
const {assert,equal,openPage,done,project,seed,saved,message}=require('./guided_test_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const shots=option('shots','');
const HOSTILE='<img src=x onerror=alert(1)>';

const flat=text=>text.replace(/\s+/g,' ').trim();
const win=page=>page.locator('#projectsDialog');
const title=(page,text)=>page.locator('#projectsTitle',{hasText:text}).waitFor();
const press=(page,name)=>win(page).getByRole('button',{name,exact:true}).click();
const closed=page=>win(page).waitFor({state:'hidden'});
const section=(page,name)=>page.locator('#project-'+name).click();
const inTab=(page,name)=>page.locator('#projectBody').getByRole('button',{name,exact:true}).click();
const choose=(page,label,value)=>win(page).locator('label',{hasText:label}).locator('select').selectOption(value);
const place=page=>win(page).locator('[role=combobox]'),note=page=>win(page).locator('textarea');
const cards=async(page,name)=>(await page.locator('#project-'+name+'-section .record-item').allInnerTexts()).map(flat);
const card=(page,text)=>page.locator('.record-item:visible',{hasText:text});
const events=async page=>{await saved(page);return page.evaluate(async types=>(await PCBStorage.getAll('projectEvents')).filter(one=>types.includes(one.type)).sort((a,b)=>a.createdAt<b.createdAt?-1:1),['fault','repair','component','note']);};
const lines=async page=>(await page.locator('.history-line').allInnerTexts()).map(flat);
const picture=async(page,name)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')});};
// Each outline over the board: its look, and how far its middle is from that of the component's pads, in pixels.
const outlines=(page,ids)=>page.evaluate(ids=>{
 const f=viewScale(vb,viewerRect()),area=document.querySelector('.boardarea').getBoundingClientRect();
 return [...document.querySelectorAll('#partMarks .part-mark')].map(el=>{const r=el.querySelector('.part-line').getBoundingClientRect(),x=r.x+r.width/2-area.x,y=r.y+r.height/2-area.y;
  const near=ids.map(id=>{const boxes=BOARD.pads.filter(p=>p.name===id&&BOARD.manifest.layerToSide[p.layer]===side).map(p=>viewBounds(artworkBounds(artworkElement(p.id))));if(!boxes.length)return [id,1e9];const mid=(k,s)=>(Math.min(...boxes.map(b=>b[k]-b[s]/2))+Math.max(...boxes.map(b=>b[k]+b[s]/2)))/2;return [id,Math.hypot(x-((mid('x','width')-vb.x-vb.w/2)*f+area.width/2),y-((mid('y','height')-vb.y-vb.h/2)*f+area.height/2))];}).sort((a,b)=>a[1]-b[1])[0];
  return near[0]+' '+el.getAttribute('class').replace('part-mark ','')+(near[1]<25?'':' far '+Math.round(near[1]));}).sort();
},ids);
const legend=async page=>flat(await page.locator('.part-legend').innerText());
const start=async(browser,make,options)=>{const at=await openPage(browser,root,'a600-rev2a',options);await project(at.page);if(make)await seed(at.page,make);await at.page.locator('#projectTab').click();return at;};
async function component(page,label,condition,fitted){await inTab(page,'Set a component\u2019s status');await title(page,'component');await choose(page,'Component',{label});await choose(page,'Condition',condition);if(fitted)await choose(page,'Part fitted',fitted);}
// Two components on top of the board and one under it, as the list in the window names them.
const some=page=>page.evaluate(()=>{const all=PCBComponentParts.create(BOARD).all().filter(p=>p.box),on=side=>all.filter(p=>p.sides.join()===side&&/^[A-Z]+\d+[A-Z]?$/.test(p.id)&&p.pads.length>1).sort((a,b)=>b.pads.length-a.pads.length),name=p=>({id:p.id,label:p.label+(p.detail?' \u00b7 '+p.detail:'')});return {top:on('TOP').slice(0,2).map(name),under:on('BOT').slice(0,1).map(name)};});

async function checkRecords(browser){
 const at=await start(browser),{page}=at;let dialogs=0;page.on('dialog',one=>{dialogs++;one.dismiss();});
 equal(await page.locator('.project-sections [role=tab]').evaluateAll(all=>all.map(el=>el.title)),['Tests','Verified Ground and Power','Faults and repairs','Components','Notes','History'],'the sections of the tab');
 // A fault. The place box suggests names, which the arrow keys choose, and any words can be used.
 await section(page,'repairs');await inTab(page,'Add a fault');await title(page,'Add a fault');
 equal(await win(page).locator('select').evaluate(el=>[el.value,el.options.length,el.options[0].text,el.options[el.options.length-1].text]),['Open circuit',19,'Broken track','Other'],'the kinds of fault');
 await press(page,'Add fault');assert(/Say where/.test(await win(page).innerText()),'a fault needs a place');
 const pins=await page.evaluate(()=>{const rules=PCBContinuity.create(BOARD),net=BOARD.pads.map(p=>rules.netOf(p.id)).find(net=>net&&!net.large&&net.pins.size>2);return [...net.pins.values()].slice(0,2).map(ids=>ids[0]).map(id=>{const p=BOARD.pads.find(p=>p.id===id);return {id,name:p.name};});});
 await place(page).pressSequentially(pins[0].name.toLowerCase());await win(page).locator('.place-option').first().waitFor();equal(await win(page).locator('.place-option b').first().innerText(),pins[0].name,'the component itself comes first');
 await page.keyboard.press('Escape');assert(await win(page).locator('.place-list').isHidden()&&await win(page).isVisible(),'Esc closes the list and not the window');
 await page.keyboard.press('ArrowDown');await page.keyboard.press('ArrowDown');equal(await place(page).getAttribute('aria-activedescendant'),await win(page).locator('.place-option[aria-selected=true]').getAttribute('id'),'a screen reader knows which is chosen');
 await page.keyboard.press('Enter');equal(await place(page).inputValue(),pins[0].name,'Enter takes it');
 await place(page).fill(pins[0].name+', behind the '+HOSTILE+' socket');await note(page).fill('First line\n'+HOSTILE+' A long note about this fault. '.repeat(30));await picture(page,'fault');await press(page,'Add fault');await closed(page);await message(page,'Added.');
 let all=await events(page);equal([all.length,all[0].details.kind,all[0].details.open,all[0].refs.components.map(one=>one.id),all[0].refs.pads],[1,'Open circuit',true,[pins[0].name],[]],'the fault is saved, with the component that it names');
 let text=(await cards(page,'repairs'))[0];assert(/^Open circuit Open /.test(text)&&text.includes(HOSTILE)&&await page.locator('#projectBody img').count()===0&&!dialogs,'the card says so, as text',text);
 // A long note is cut to five lines, with a button that opens it.
 const more=card(page,'Open circuit').locator('.show-more'),lineCount=()=>card(page,'Open circuit').locator('.long-text').evaluate(el=>Math.round(el.clientHeight/parseFloat(getComputedStyle(el).lineHeight)));
 equal([await more.innerText(),await lineCount()],['Show more',5],'five lines');await more.click();assert(await more.innerText()==='Show less'&&await lineCount()>5,'then all of it');await more.click();
 // Its repair, and the test after it.
 await inTab(page,'Record its repair');await title(page,'Add a repair');equal([await place(page).inputValue(),await win(page).locator('label',{hasText:'Fault it fixes'}).locator('option:checked').innerText()],[pins[0].name+', behind the '+HOSTILE+' socket','Open circuit: '+pins[0].name+', behind the '+HOSTILE+' socket'],'the window is filled in');
 await choose(page,'What you did','Wire link');await press(page,'Add repair');await title(page,'Repair added');assert(/does not count as a test/.test(await win(page).innerText()),'it says to test again');await press(page,'Done');await closed(page);
 all=await events(page);equal([all.length,all[1].details.fixes!==null,(await page.evaluate(()=>PCBStorage.getAll('verifiedTraces'))).length],[2,true,0],'the repair is saved, and nothing is tested');
 text=(await cards(page,'repairs')).join('|');assert(/Open circuit \u2713 Fixed/.test(text)&&/Fixed \d/.test(text)&&!await page.getByRole('button',{name:'Record its repair'}).count(),'the fault is fixed',text);
 // A change keeps what is not in it, and a withdrawn repair opens the fault again.
 await card(page,'Wire link').getByRole('button',{name:/^Change/}).click();await title(page,'Change this repair');await note(page).fill('0.2 mm wire');await press(page,'Save');await closed(page);
 text=(await cards(page,'repairs')).join('|');assert(/Wire link.*0\.2 mm wire/.test(text)&&/\u2713 Fixed/.test(text),'the change is shown',text);
 await card(page,'Open circuit').getByRole('button',{name:/^Change/}).click();await choose(page,'What is wrong','Lifted pad');await press(page,'Save');await closed(page);assert(/Lifted pad \u2713 Fixed/.test((await cards(page,'repairs')).join('|')),'a changed fault is still fixed');
 await card(page,'Wire link').getByRole('button',{name:/^Change/}).click();await press(page,'Withdraw');await title(page,'Withdraw this repair?');assert(/open again/.test(await win(page).innerText()),'it says what that does');await press(page,'Withdraw this repair');await closed(page);
 text=(await cards(page,'repairs')).join('|');assert(/Lifted pad Open/.test(text)&&!/Wire link/.test(text),'the repair is gone and the fault is open',text);
 // The test after a repair, for a fault between two pads.
 const names=await page.evaluate(ids=>{const text=id=>{const p=BOARD.pads.find(p=>p.id===id),pin=String(p.pinInfo||'').replace(/^pin(?=\d)/i,'').replace(/\s*\(/,' (').replace(/\s+/g,' ').trim();return pin?p.name+' pin '+pin:p.name;};return ids.map(text);},pins.map(p=>p.id));
 await inTab(page,'Add a fault');await place(page).fill(names.join(' to '));await press(page,'Add fault');await closed(page);await card(page,names[0]).getByRole('button',{name:'Record its repair'}).click();await press(page,'Add repair');await title(page,'Repair added');await press(page,'Go to the test');
 await page.locator('#testFirstPad:visible').waitFor();equal(await page.locator('#testFirstPad option:checked').textContent(),names[0],'the test is of the pads of the fault');
 await page.keyboard.press('Escape');await page.locator('#projectTab').click();
 // A note.
 await section(page,'notes');await inTab(page,'Add a note');await title(page,'Add a note');await press(page,'Add note');assert(/Write the note/.test(await win(page).innerText()),'an empty note is not saved');
 await note(page).fill('Bought as faulty.');await press(page,'Add note');await closed(page);assert(/Bought as faulty/.test((await cards(page,'notes'))[0]),'the note is listed');
 const before=await cards(page,'notes');await page.reload({waitUntil:'load'});await waitForApp(page,90000);await section(page,'notes');await card(page,'Bought').waitFor();equal(await cards(page,'notes'),before,'and is there after a reload');
 await done(at);
}

async function checkBoard(browser){
 // One net with a test that failed.
 const at=await start(browser,(rules,nets)=>rules.results({start:nets.find(p=>p.length>2)[0],bad:[nets.find(p=>p.length>2)[1]]})),{page}=at,{top,under}=await some(page),[a,b]=top,[c]=under,ids=[a.id,b.id,c.id];
 await section(page,'parts');assert(await page.locator('.part-legend').isHidden()&&!await page.locator('#partMarks *').count(),'nothing is marked to begin with');
 await component(page,a.label,'Good','Replaced');await picture(page,'component');await press(page,'Save');await closed(page);
 // What was just set is shown by itself, until something else is.
 equal(await outlines(page,ids),[a.id+' is-good',a.id+' is-place is-good'],'the component is outlined, and shown');
 await component(page,b.label,'Bad');await press(page,'Save');await closed(page);await component(page,c.label,'Suspect');await press(page,'Save');await closed(page);
 equal([await legend(page),(await cards(page,'parts')).map(one=>one.split(' ').slice(0,3).join(' '))],['Components \u27131 good ?1 suspect \u00d71 bad',[c.id+' Original ?',b.id+' Original \u00d7',a.id+' Replaced \u2713']],'they are counted and listed');
 await page.locator('#fit').click();await showSide(page,'TOP');equal((await outlines(page,ids)).filter(one=>!one.includes('is-place')),[a.id+' is-good',b.id+' is-bad'].sort(),'on top');await picture(page,'outlines');
 await showSide(page,'BOT');assert((await outlines(page,ids)).includes(c.id+' is-suspect'),'and on the bottom, which is mirrored',await outlines(page,ids));
 // They go with "Show verified", and stay the same size on the screen however far the board is zoomed.
 await showSide(page,'TOP');await page.locator('#showVerified').click();equal([(await outlines(page,ids)).filter(one=>!one.includes('is-place')),await page.locator('.part-legend').isHidden()],[[],true],'without "Show verified" there are none');await page.locator('#showVerified').click();
 // A click in the list turns the board over, and a second one takes the mark away.
 await card(page,c.id).locator('.test-open').click();if(await card(page,c.id).getAttribute('aria-current')!=='true')await card(page,c.id).locator('.test-open').click();
 equal([await page.evaluate(()=>side),(await outlines(page,ids)).includes(c.id+' is-place is-suspect')],['BOT',true],'a click in the list shows it on its side');
 await card(page,c.id).locator('.test-open').click();assert(!(await outlines(page,ids)).some(one=>one.includes('is-place')),'a second one leaves only the outline');
 // Choosing one by clicking it. The form is as it was, and Esc gives up.
 await showSide(page,'TOP');await page.locator('#fit').click();await section(page,'repairs');await inTab(page,'Add a fault');await choose(page,'What is wrong','Overheating');await press(page,'Pick a component on the board');await closed(page);await page.locator('.part-picking').waitFor();
 const middle=await page.evaluate(id=>{const p=PCBComponentParts.create(BOARD).all().find(p=>p.id===id),[x0,y0,x1,y1]=p.box,b=viewBounds({x:x0,y:y0,width:x1-x0,height:y1-y0}),r=viewerRect(),s=viewScale(vb,r);return {x:r.left+r.width/2+(b.x-vb.x-vb.w/2)*s,y:r.top+r.height/2+(b.y-vb.y-vb.h/2)*s};},a.id);
 await page.mouse.move(middle.x,middle.y);await page.locator('.part-picking',{hasText:a.id}).waitFor();await picture(page,'picking');await page.mouse.click(middle.x,middle.y);await title(page,'Add a fault');
 equal([await win(page).locator('select').first().inputValue(),await place(page).inputValue(),await page.evaluate(()=>selectedDot)],['Overheating',a.id,null],'the component is in the form, and nothing was selected');
 await press(page,'Pick a component on the board');await page.locator('.part-picking').waitFor();await page.keyboard.press('Escape');await title(page,'Add a fault');equal(await place(page).inputValue(),a.id,'Esc goes back to the form');await press(page,'Cancel');await closed(page);
 // A fault from a failed test.
 await section(page,'tests');await page.locator('.test-list .test-open').first().click();await inTab(page,'Start a fault from this');await title(page,'Add a fault');assert(/From your failed test/.test(await win(page).innerText())&&/: .+ to .+/.test(await place(page).inputValue()),'it is filled in',await place(page).inputValue());
 await press(page,'Add fault');await closed(page);assert(await page.locator('#project-repairs-section').isVisible(),'the list of faults is in view');const own=(await events(page)).at(-1);equal(own.refs.pads.length,2,'with the pads of the test');
 await card(page,'Open circuit').locator('.test-open').click();equal(await page.locator('#partMarks .is-place').count()>0,true,'its pads are shown');
 // The same on the white board, where the colours are darker.
 await showSide(page,'TOP');await page.evaluate(()=>{document.body.setAttribute('data-pcb-colour','white');});equal(await page.locator('#partMarks .is-good:not(.is-place) .part-line').first().evaluate(el=>getComputedStyle(el).stroke),'rgb(22, 128, 60)','green on white');
 await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await page.waitForFunction(()=>!document.querySelector('#partMarks *'));await done(at);
}

async function checkHistory(browser,options){
 const at=await start(browser,null,options),{page}=at,{top:[a]}=await some(page),phone=Boolean(options);
 await section(page,'repairs');await inTab(page,'Add a fault');await place(page).fill(a.id);if(phone){const fits=await win(page).evaluate(el=>el.scrollWidth<=el.clientWidth+1);assert(fits,'the window fits');}await press(page,'Add fault');await closed(page);
 await inTab(page,'Record its repair');await press(page,'Add repair');await title(page,'Repair added');await win(page).locator('.backup-actions button').first().click();await closed(page);
 await section(page,'parts');await component(page,a.label,'Good','Replaced');await press(page,'Save');await closed(page);
 await section(page,'notes');await inTab(page,'Add a note');await note(page).fill('A note. '.repeat(120));await press(page,'Add note');await closed(page);
 await card(page,'A note').getByRole('button',{name:/^Change/}).click();await note(page).fill('Short');await press(page,'Save');await closed(page);
 await section(page,'history');const all=(await lines(page)).map(one=>one.replace(/^\d\d:\d\d /,''));
 equal([all.length,all[0],all[2],all[3],all[4],all[5]],[6,'Short Changed',a.id+' \u00b7 Good Replaced','Repaired track \u00b7 Fixed open circuit '+a.id,'Open circuit '+a.id,'Project created'],'the lines',all);
 equal(await page.locator('.history-line .show-more:visible').count(),1,'only the long note is cut short');await picture(page,phone?'history-phone':'history');
 if(phone){assert(await page.evaluate(()=>[...document.querySelectorAll('.history-filter button,.history-line,.history-line *')].every(el=>{const r=el.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1;})),'the history fits');await done(at);return;}
 for(const [kind,n] of [['fault',1],['repairs',1],['parts',1],['notes',2]]){await page.locator('.history-filter .is-'+kind).click();equal((await lines(page)).length,n,'only '+kind);}
 await page.locator('.history-filter .is-all').click();const line=page.locator('button.history-line',{hasText:'Open circuit'}).last();await line.click();equal([await line.getAttribute('aria-current'),await page.locator('#partMarks .is-place').count()],['true',1],'a line shows its place');
 await section(page,'notes');await card(page,'Short').getByRole('button',{name:/^Change/}).click();await press(page,'Withdraw');await press(page,'Withdraw this note');await closed(page);equal(await cards(page,'notes'),[],'a withdrawn note leaves the list');
 await section(page,'history');equal(await page.locator('.history-line.is-gone').count(),2,'and stays in the history');assert(/Withdrawn \d/.test((await lines(page))[0]),'with the date');await done(at);
}
const checkPhone=browser=>checkHistory(browser,{viewport:{width:360,height:740},hasTouch:true,...(browser.browserType().name()==='chromium'?{isMobile:true}:{})});

(async()=>{
 const names=option('browsers','chromium').split(','),part=option('part',''),parts={records:checkRecords,board:checkBoard,history:checkHistory,phone:checkPhone};
 for(const name of names){
  const browser=await engines[name].launch();
  for(const [id,run] of Object.entries(parts)){
   if(part&&part!==id)continue;const began=Date.now();
   try{await run(browser);if(process.env.STEPS)console.log(name,id,Date.now()-began+' ms');}catch(error){error.message=`${name}, ${id}: ${error.message}`;throw error;}
  }
  await browser.close();
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:names}));
})().catch(error=>{console.error('Repair records browser test FAILED:',error);process.exit(1);});
