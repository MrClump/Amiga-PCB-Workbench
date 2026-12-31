'use strict';
// Faults, repairs, components and notes in the Project tab (issue #284). What they amount to is checked without a browser in
// repair_records_test.js. This checks in a real browser, from disk:
// - records: each kind recorded, changed and withdrawn, with the keyboard in the place box; the repair that fixes a fault, and
//   the test after it; long notes; names and notes are only ever text; everything is still there after the app is loaded again;
// - board: components outlined in their colours and counted, with "Show verified", on each side of the board; choosing one by
//   clicking it; the place of a record shown from the lists; a fault from a failed test;
// - doubts (issue #375): open faults outlined, and a good component with a failed pin or an open fault shown in amber;
// - pins: choosing an IC, testing its pins one after another from the list and from the board, what each result makes of a pin,
//   skipping, and the window that the list can be taken out into;
// - report: the preview, leaving a section out, the saved file, which opens by itself with its pictures and runs nothing, and the
//   colours of the pictures on both sides; nothing in it is of the browser or its user;
// - history: the lines, filters and withdrawn records; phone: that it all fits a small screen.
const path=require('node:path');
const {waitForApp,sendClick,hoverShape,viewDrawn,showSide,drawing}=require('./ui_helpers.js');
const T=require('./guided_test_helpers.js'),{assert,equal,openPage,done,project,seed,saved,message}=T;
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
 // The app finds out whether a note is cut short in the frame that first shows the list, before it is painted, and only then
 // takes "Show more" away. The text can be read before that, so wait for the button to go.
 const before=await cards(page,'notes');await page.reload({waitUntil:'load'});await waitForApp(page,90000);await section(page,'notes');await card(page,'Bought').waitFor();await card(page,'Bought').locator('.show-more').waitFor({state:'hidden'});equal(await cards(page,'notes'),before,'and is there after a reload');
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

// Issue #375: open faults are outlined, and a good component with a failed pin or an open fault is amber.
async function checkDoubts(browser){
 // Every net of the first transistor passes but one, which fails.
 const at=await start(browser,rules=>{
  const own=BOARD.pads.filter(p=>p.name==='Q232'),done=new Set();let n=0;
  return own.flatMap(pad=>{const net=rules.netOf(pad.id);if(!net||done.has(net.id))return [];done.add(net.id);
   const other=[...net.pins.values()].map(ids=>ids[0]).find(id=>BOARD.pads.find(p=>p.id===id).name!=='Q232');return rules.results(n++===1?{start:pad.id,bad:[other]}:{start:pad.id,good:[other]});});
 }),{page}=at,looks=async()=>(await page.locator('#partMarks .part-mark:not(.is-place)').evaluateAll(all=>all.map(el=>el.getAttribute('class').replace('part-mark ','')))).sort();
 const warning=()=>win(page).locator('.backup-info.is-warning'),chip=text=>card(page,text).locator('.test-chip').last();
 await section(page,'parts');await inTab(page,'Set a component\u2019s status');await title(page,'component');await choose(page,'Component',{label:'Q232 \u00b7 2N3904'});
 assert(await warning().isHidden(),'no warning until Good is chosen');await choose(page,'Condition','Good');
 assert(/^1 pin of Q232 has a failed test\..*until the pin passes\.$/.test(await warning().innerText()),'the window warns',await warning().innerText());
 await choose(page,'Condition','Bad');assert(await warning().isHidden(),'and only for Good');await choose(page,'Condition','Good');await press(page,'Save');await closed(page);
 equal([await chip('Q232').innerText(),await looks()],['\u2713 Good \u00b7 1 pin failed',['is-suspect']],'it is saved, and shown in amber');
 equal([await page.locator('#partMarks .is-place.is-suspect').count(),await page.locator('#partMarks .is-good').count()],[1,0],'and so is what is shown of it, with no green');
 // An open fault is outlined, and counts against a good component. A net has no outline, but is counted.
 await component(page,await page.evaluate(()=>{const part=PCBComponentParts.create(BOARD).all().find(p=>p.label==='C214');return part.label+(part.detail?' \u00b7 '+part.detail:'');}),'Good');await press(page,'Save');await closed(page);equal(await looks(),['is-good','is-suspect'],'nothing speaks against the other yet');
 await section(page,'repairs');await inTab(page,'Add a fault');await place(page).fill('C214');await note(page).click();await press(page,'Add fault');await closed(page);
 equal(await looks(),['is-fault is-bad','is-suspect','is-suspect'],'the fault is outlined and the component is amber');
 equal(await legend(page),'Components !2 good, but failing 1 open fault','the count over the board');
 await section(page,'parts');equal(await chip('C214').innerText(),'\u2713 Good \u00b7 open fault','the list says why');await picture(page,'doubts');
 await page.locator('#showVerified').click();equal(await looks(),[],'without "Show verified" there are no outlines');await page.locator('#showVerified').click();
 // Fixing the fault takes its outline away.
 await section(page,'repairs');await card(page,'C214').getByRole('button',{name:/^Change/}).click();await choose(page,'It is','Fixed');await press(page,'Save');await closed(page);
 equal([await looks(),await legend(page)],[['is-good','is-suspect'],'Components \u27131 good !1 good, but failing'],'a fixed fault has no mark');
 // Without "Show verified" nothing is outlined in a status colour, not even what a card shows of a component.
 await section(page,'parts');await card(page,'Q232').locator('.test-open').click();equal(await page.locator('#partMarks .is-place.is-suspect').count(),1,'a click shows it');
 await page.locator('#showVerified').click();equal(await page.locator('#partMarks .part-mark').count(),0,'and switching off leaves the board clear');await page.locator('#showVerified').click();
 // A finished test goes back to where it began: the pins of an IC, and one net.
 const view=()=>page.evaluate(()=>[side,...[vb.x,vb.y,vb.w,vb.h].map(Math.round)].join()),away=()=>page.evaluate(()=>{vb={...vb,x:vb.x+900,y:vb.y+600};setViewBox();});
 const back=async(was,why)=>{await page.waitForFunction(was=>[side,...[vb.x,vb.y,vb.w,vb.h].map(Math.round)].join()===was,was,{timeout:5000}).catch(async()=>equal(await view(),was,why));};
 await inTab(page,'Test the pins of an IC');await page.getByLabel('Search the ICs').fill('Q231');await page.locator('.ic-choice',{hasText:'Q231'}).click();await page.locator('.ic-body .is-primary').first().waitFor();await T.settle(page);
 let was=await view();await page.locator('.ic-body .is-primary').first().click();await page.locator('.test-run b').waitFor();await T.settle(page);await away();
 await page.getByRole('button',{name:'Stop and save'}).click();await back(was,'after the pins of an IC');
 const pad=await page.evaluate(()=>{const rules=PCBContinuity.create(BOARD);return BOARD.pads.find(p=>p.name==='U12'&&rules.netOf(p.id)&&!rules.netOf(p.id).large&&rules.netOf(p.id).pins.size>2&&getElementSide(artworkElement(p.id))===side).id;});
 await page.locator('#connectionTab').click();await T.select(page,pad);await T.settle(page);was=await view();await T.begin(page);await away();await T.press(page,/Pass/);await T.save(page);await back(was,'after a test of a net');
 equal(await page.evaluate(()=>selectedDot),pad,'and the pad that it began at is selected');
 await done(at);
}
async function checkHistory(browser,options){
 const at=await start(browser,null,options),{page}=at,{top:[a]}=await some(page),phone=Boolean(options);
 await section(page,'repairs');await inTab(page,'Add a fault');await place(page).fill(a.id);assert(await win(page).evaluate(el=>el.querySelector('.place-list').getBoundingClientRect().bottom<=el.querySelector('.backup-actions').getBoundingClientRect().top),'the list does not cover the buttons');if(phone){const fits=await win(page).evaluate(el=>el.scrollWidth<=el.clientWidth+1);assert(fits,'the window fits');}await press(page,'Add fault');await closed(page);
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
// How the list of pins has a pin, by its number: [its state, whether it is the one that is next].
const pinRow=(page,number)=>page.locator('.ic-body .ic-pin').filter({has:page.locator('b',{hasText:new RegExp('^'+number+'$')})});
const pinState=async(page,number)=>flat(await pinRow(page,number).locator('.ic-state').innerText()).replace(/^\W+/,'');
const pinTip=(page,number)=>pinRow(page,number).locator('.ic-state').getAttribute('title');
const sums=async page=>flat(await page.locator('.ic-sum').innerText());
async function checkPins(browser){
 const at=await start(browser),{page}=at,list=page.locator('.ic-box'),nextButton=page.locator('.ic-body .is-primary');
 // An IC with ground, a supply, a pin with nothing to test to, and three signal pins on ordinary nets.
 const ic=await page.evaluate(()=>{
  const rules=PCBContinuity.create(BOARD),ics=PCBIcPins.create({board:BOARD,rules,parts:PCBComponentParts.create(BOARD)});
  for(const part of ics.all()){
   const {pins,total}=ics.read(part,[]),signals=pins.filter(p=>p.state==='untested'&&!p.supply).sort((a,b)=>a.across-b.across),supplies=pins.filter(p=>p.supply),none=pins.find(p=>p.state==='none'),big=signals.find(p=>p.others.size>1&&p.pins.size===1&&p.net.pins.size===p.others.size+1);
   if(total<40&&signals.filter(p=>!p.across).length>4&&signals.at(-1).across&&supplies.length>1&&none&&big)return {label:part.label,total,pads:part.pads,supplies:supplies.map(p=>p.number),signals:signals.map(p=>p.number),none:[none.number,none.pads[0]],big:big.number,pad:Object.fromEntries(signals.map(p=>[p.number,p.pads[0]]))};
  }
 });assert(ic,'the board has such an IC');
 await section(page,'parts');await inTab(page,'Test the pins of an IC');await page.getByLabel('Search the ICs').fill('zzz');equal(await page.locator('.ic-list').innerText(),'No IC matches.','searching');
 await page.getByLabel('Search the ICs').fill(ic.label);const choice=page.locator('.ic-choice').filter({has:page.locator('b',{hasText:new RegExp('^'+ic.label+'$')})});equal(flat(await choice.locator('small').innerText()),`0 of ${ic.total} pins verified`,'how the IC stands');await picture(page,'pins-choose');await choice.click();
 await list.waitFor();equal([await sums(page),await page.locator('#partMarks .is-place').count(),await page.locator('#project-parts-section .record-list').isVisible()],[`0 of ${ic.total} pins verified`,1,false],'its pins are listed, and it is shown on the board');
 assert((await nextButton.innerText()).startsWith('Test the next pin: '+ic.supplies[0]),'ground and supply come first',await nextButton.innerText());equal([await pinRow(page,ic.none[0]).evaluate(el=>el.tagName),await pinState(page,ic.none[0])],['DIV','Not connected'],'a pin with nothing to test to');
 // One pin after another, each to its first connection: ground and supply first. Nothing has to be pressed between them.
 const run=page.locator('.test-run b'),onPin=number=>page.locator('.test-run b',{hasText:new RegExp('^Pin '+number+'( |$)')}).waitFor(),stop=page.getByRole('button',{name:'Stop and save'}),order=[...ic.supplies,...ic.signals];
 // Where the two probes go, once the view has been still for two frames: both have to be on the board that can be seen.
 const inSight=async why=>{const at=await page.evaluate(async()=>{
  let was='';for(let same=0;same<2;){await new Promise(requestAnimationFrame);const now=JSON.stringify(vb);same=now===was?same+1:0;was=now;}
  const area=document.querySelector('.boardarea').getBoundingClientRect();return ['held','next'].map(kind=>{const r=document.querySelector('#testMarks .is-'+kind+'>[stroke-width]').getBoundingClientRect(),x=r.x+r.width/2-area.x,y=r.y+r.height/2-area.y;return x>0&&y>0&&x<area.width&&y<area.height?'in view':[kind,Math.round(x),Math.round(y)];});
 });equal(at,['in view','in view'],'both places to touch, '+why);};
 // The tick and the cross are on the label of the pin of the IC, whichever probe is on it.
 const answersAt=async(tag,number)=>{const all=await page.locator('#testMarks .test-label').evaluateAll(all=>all.map(el=>[[...el.querySelectorAll('text')].map(t=>t.textContent).join(' '),el.querySelectorAll('[data-result]').length]));equal(all.filter(one=>one[1]).map(([text,n])=>[text.startsWith(tag+' '+ic.label+' pin '+number),n]),[[true,2]],'the answer is given at the IC: '+JSON.stringify(all));};
 // Presses Pass until the app is on another pin: on a supply the pad to hold may have to be proved first.
 const passPin=async()=>{const was=await run.innerText();for(let i=0;i<5&&await run.isVisible()&&await run.innerText()===was;i++)await T.press(page,/Pass/);};
 await nextButton.click();await onPin(order[0]);await T.settle(page);equal(await page.locator('#testSavePart:visible,#testRest:visible').count(),0,'there is one way to stop');await picture(page,'pins-run');
 for(let n=0;n<ic.supplies.length;n++){await onPin(order[n]);await inSight('supply '+order[n]);if((await T.next(page)).startsWith(ic.label+' '))await answersAt('TOUCH',order[n]);await passPin();}
 await onPin(ic.signals[0]);assert((await T.held(page)).startsWith(ic.label+' pin '+ic.signals[0]),'the probe is on the pin',await T.held(page));assert(!(await T.next(page)).startsWith(ic.label+' '),'and the other one goes to another part');
 // One press is enough for a signal pin, on the tick beside the IC. The last one can be undone, and is asked for again.
 await inSight('the first signal');await answersAt('HOLD',ic.signals[0]);await picture(page,'pins-answer');await page.locator('#testMarks .test-choice.is-pass').click();await T.settle(page);await onPin(ic.signals[1]);await inSight('the pin that follows');await T.press(page,/Undo last test/);await onPin(ic.signals[0]);await T.press(page,/Pass/);await onPin(ic.signals[1]);
 await T.press(page,/Skip pin/);await onPin(ic.signals[2]);await T.press(page,/Fail/);await onPin(ic.signals[3]);
 // The pads of the pins that have a result are filled in, but for the one on test.
 const filled=()=>page.evaluate(()=>Object.fromEntries([...document.querySelectorAll('#testMarks .test-ic-pad')].map(el=>[el.dataset.pad,el.classList.contains('is-pass')?'pass':'fail'])));
 const colours=await filled();equal([colours[ic.pad[ic.signals[0]]],colours[ic.pad[ic.signals[1]]],colours[ic.pad[ic.signals[2]]],colours[ic.pad[ic.signals[3]]]],['pass',undefined,'fail',undefined],'the pads show how far it has got');await picture(page,'pins-filled');
 // A failed pad is filled in red, with nothing over it, as a verified one is filled in green.
 const failMarks=()=>page.evaluate(()=>[boardExtras.over.some(g=>g.childElementCount>0),boardExtras.under.some(g=>g.matches('.verified-fails')&&g.childElementCount>0)]);
 equal(await failMarks(),[false,true],'a failed pin is a plain fill');
 // A click on another pin of the IC goes to that one.
 const last=ic.signals[ic.signals.length-1];await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),ic.pad[last]));await sendClick(page,ic.pad[last]);await onPin(last);await T.settle(page);
 // That one can only be tested from the other side of the board, and the app says that it has turned it over.
 await message(page,/^Board turned over: now showing the (top|bottom) side\. Touch .+\. Keep the first probe on .+, on the (top|bottom) side\.$/);
 // Stopping keeps every result, and goes back to the list.
 await stop.click();await list.waitFor();await message(page,/^Stopped\. Results for \d+ pins saved\.$/);await T.saved(page);await page.waitForFunction(id=>document.querySelector(`#testMarks .test-ic-pad[data-pad="${id}"]`),ic.pad[ic.signals[0]]);equal([(await filled())[ic.pad[ic.signals[0]]],(await filled())[ic.pad[ic.signals[2]]]],['pass','fail'],'the pads stay filled in while its pins are listed');
 for(const number of ic.supplies)equal(await pinState(page,number),'Fully verified','one pass is enough for pin '+number);
 const net1=await page.evaluate(id=>PCBContinuity.create(BOARD).netOf(id).pins.size,ic.pad[ic.signals[0]]);equal(await pinState(page,ic.signals[0]),net1===2?'Fully verified':'Part verified','its first connection');
 equal([await pinState(page,ic.signals[1]),await pinState(page,ic.signals[2]),await pinTip(page,ic.signals[2])],['Untested','Failed','A test of this pin failed, and it has not passed since.'],'the skipped pin and the failed one');assert(/ 1 failed /.test(await sums(page)),'and it is counted',await sums(page));
 equal((await T.stored(page)).filter(one=>one.padIds.some(id=>ic.pads.includes(id))).length,ic.supplies.length+3,'a test for each result, and the one that was undone');
 equal([await pinTip(page,ic.supplies[0]),await pinTip(page,ic.none[0]),await pinTip(page,last)],['This pin has passed. On ground and supply, one pass is enough.','The board data shows no other part to test this pin to, so it is not counted.','This pin has no result yet.'],'what a state means');
 // The same from the list, where sendClick() has not put the view back.
 await pinRow(page,last).click();await onPin(last);await T.settle(page);await inSight('a pin on the other side');await picture(page,'pins-turned');await stop.click();await list.waitFor();
 // To the end. The skipped pin comes last, and then the rest of a net can be tested.
 if(await pinState(page,ic.big)==='Untested'){await pinRow(page,ic.big).click();await onPin(ic.big);await T.settle(page);await T.press(page,/Pass/);}else{await nextButton.click();await T.settle(page);}
 let seen='';for(let i=0;i<ic.total+5&&await run.isVisible();i++){seen=await run.innerText();await T.press(page,/Pass/);}
 assert(seen.startsWith('Pin '+ic.signals[1]),'the skipped pin is last',seen);await list.waitFor();await page.locator('.ic-done').waitFor();equal(await pinState(page,ic.big),ic.big===ic.signals[2]?'Failed':'Part verified','every pin has a result');
 const whole=await nextButton.innerText();assert(whole.startsWith('Test the whole net of pin '),'the whole nets come after that',whole);await picture(page,'pins-list');const number=/pin (\S+)/.exec(whole)[1];equal(await pinTip(page,number),'This pin has passed to at least one other part, but not to every pad on its net.','a pass to one pad');
 await nextButton.click();await page.locator('.test-box').waitFor();await T.settle(page);assert(await stop.isHidden(),'an ordinary test');for(let i=0;i<40&&await T.next(page)!==null;i++)await T.press(page,/Pass/);await T.save(page);await list.waitFor();await T.saved(page);equal([await pinState(page,number),await pinTip(page,number)],['Fully verified','Every pad on this pin\u2019s net has passed.'],'the whole net');
 // A pin that failed to one pad is tested to that pad again, not to a closer one that has passed, and the pass clears it.
 await pinRow(page,number).click();await page.locator('.test-box').waitFor();await T.settle(page);await inSight('a whole net');await answersAt('HOLD',number);const near=await T.next(page);await T.press(page,/^Skip$/);const farther=await T.next(page);assert(farther!==near,'another pad',farther);
 await T.press(page,/Fail/);await T.save(page);await list.waitFor();await T.saved(page);equal(await pinState(page,number),'Failed','it failed to that one');
 await pinRow(page,number).click();await onPin(number);await T.settle(page);equal(await T.next(page),farther,'the connection that failed comes first');await inSight('a failed pin');await T.press(page,/Pass/);await list.waitFor();await T.saved(page);equal(await pinState(page,number),'Part verified','a pass clears it');
 await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),ic.none[1]));await sendClick(page,ic.none[1]);await message(page,'has no other part to test to');
 // A test of the net that was left part done from another pad: what it has is saved, and the pin itself is held.
 const left=await page.evaluate(({pad,own})=>{const rules=PCBContinuity.create(BOARD),net=rules.netOf(pad),pins=[...net.pins.values()].filter(ids=>!ids.some(id=>own.includes(id))).map(ids=>ids[0]),name=id=>{const p=BOARD.pads.find(p=>p.id===id);return p.name;};return pins.map(id=>({id,name:name(id)}))[0];},{pad:ic.pad[number],own:Object.values(ic.pad)});
 const wasSaved=(await T.stored(page)).length;await T.select(page,left.id);await T.begin(page);assert((await T.held(page)).startsWith(left.name),'a test from the other end');await T.press(page,/Pass/);equal((await T.kept(page)).unsavedTests.length,1,'it is part done');
 await page.locator('#projectTab').click();await pinRow(page,number).click();await page.locator('.test-box').waitFor();await T.settle(page);assert((await T.held(page)).startsWith(ic.label+' pin '+number),'the pin that is tested is held',await T.held(page));await message(page,'you had not saved from');
 equal([(await T.stored(page)).length,(await T.kept(page)).unsavedTests.length],[wasSaved+1,0],'and nothing was lost');await page.locator('#projectTab').click();await list.waitFor();
 // The window over the board.
 await page.getByRole('button',{name:'Undock pins'}).click();const own2=page.locator('#pinWindow');await own2.locator('.ic-box').waitFor();equal([await page.locator('#project-parts-section .record-list').isVisible(),await page.getByRole('button',{name:'Undock pins'}).getAttribute('aria-pressed')],[true,'true'],'the list of components is back in the tab');await page.locator('#partMarks .is-place').waitFor({state:'attached'});
 const clear=await page.evaluate(()=>{const a=document.querySelector('#partMarks .is-place').getBoundingClientRect(),b=document.querySelector('#pinWindow').getBoundingClientRect();return a.left>=b.right||a.right<=b.left||a.top>=b.bottom||a.bottom<=b.top;});assert(clear,'the IC is in view beside the window');await picture(page,'pins-window');
 const before=await own2.boundingBox(),grip=await own2.locator('.ic-head').boundingBox();await page.mouse.move(grip.x+grip.width/2,grip.y+grip.height/2);await page.mouse.down();await page.mouse.move(grip.x+grip.width/2+60,grip.y+grip.height/2+40,{steps:3});await page.mouse.up();const after=await own2.boundingBox();equal([Math.round(after.x-before.x),Math.round(after.y-before.y)],[60,40],'it moves by its bar');
 await page.locator('#connectionTab').click();assert(await own2.isVisible(),'it stays with the other tab');await pinRow(page,ic.signals[2]).click();await onPin(ic.signals[2]);await T.settle(page);await T.press(page,/Pass/);await page.waitForFunction(number=>[...document.querySelectorAll('#pinWindow .ic-pin')].some(el=>el.querySelector('b').textContent===number&&/verified/.test(el.textContent)),ic.signals[2]);assert(await run.isHidden(),'with nothing left it ends by itself');
 await page.getByRole('button',{name:'Close the list of pins'}).click();assert(await own2.isHidden(),'it closes');
 // From the card of a component, in the window again, and back into the tab.
 await page.locator('#projectTab').click();await section(page,'parts');
 // An IC that was tested is listed with its results, also before it has a status.
 const own=page.locator('#project-parts-section .record-item').filter({has:page.getByRole('button',{name:'Test connections of '+ic.label,exact:true})});equal(await own.count(),1,'the IC that was tested is listed');assert(new RegExp('^'+ic.label+'\\b.* pins verified').test(flat(await own.innerText())),'with its results',await own.innerText());await picture(page,'pins-listed');
 await component(page,await page.evaluate(label=>{const p=PCBComponentParts.create(BOARD).all().find(p=>p.label===label);return p.label+(p.detail?' \u00b7 '+p.detail:'');},ic.label),'Suspect');await press(page,'Save');await closed(page);
 equal(await own.count(),1,'it is listed once');
 await inTab(page,'Create a report');await title(page,'Create a report');const paper=page.locator('.report-preview .paper');await paper.waitFor();assert(new RegExp('ICs tested IC Pins verified .*'+ic.label+'\\b[^|]*? \\d+ of '+ic.total+'\\b').test(flat(await paper.innerText())),'the report has the IC that was tested',flat(await paper.innerText()).slice(0,900));
 await paper.locator('h2',{hasText:'ICs tested'}).scrollIntoViewIfNeeded();await picture(page,'pins-report');await win(page).getByRole('checkbox',{name:'Components'}).uncheck();assert(!/ICs tested/.test(await paper.innerText()),'it goes with the components');await press(page,'Close');await closed(page);
 assert(/pins verified/.test(await own.innerText()),'with a status, and its results');await own.getByRole('button',{name:'Test connections of '}).click();await own2.locator('.ic-box').waitFor();equal(flat(await own2.locator('.ic-name .test-chip').innerText()),'? Suspect','with the condition of the IC');await page.getByRole('button',{name:'Undock pins'}).click();assert(await own2.isHidden()&&await page.locator('#project-parts-section .ic-box').isVisible(),'docked again');
 await page.getByRole('button',{name:/Components$/}).last().click();assert(await page.locator('#project-parts-section .record-list').isVisible()&&await list.isHidden(),'back to the components');equal([await page.locator('#partMarks .is-place').count(),await filled()],[0,{}],'and the IC is not shown any more');
 // Clearing its results, from its card and from its list. Tests of a whole net were not made pin by pin, so they are kept.
 const tests=()=>page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).map(one=>one.ic)),made=(await tests()).filter(Boolean).length,others=(await tests()).length-made;assert(made>10&&others>1,'there are both kinds',[made,others]);
 await page.getByRole('button',{name:'Clear the test results of '+ic.label}).click();await title(page,'Clear the results of '+ic.label+'?');assert(new RegExp('deletes '+made+' results .*cannot undo.* will still have a result').test(flat(await win(page).innerText())),'it says what goes and what stays',await win(page).innerText());
 // Another IC that these tests reached loses results, and it says which one.
 const warned=flat(await win(page).locator('.backup-info').innerText()),losing=await page.evaluate(async label=>{const rules=PCBContinuity.create(BOARD),parts=PCBComponentParts.create(BOARD),ics=PCBIcPins.create({board:BOARD,rules,parts}),all=await PCBStorage.getAll('verifiedTraces'),own=ics.all().find(one=>one.label===label),of=tests=>{const rows=rules.review(tests);return ics.all().filter(one=>one!==own).map(one=>[one.label,ics.read(one,rows).pins.map(pin=>pin.state)]);},before=of(all),after=of(all.filter(one=>!one.ic));return before.map(([name,was],n)=>[name,was.filter((state,i)=>state!==after[n][1][i]).length]).filter(([,n])=>n).map(([name,n])=>`${name} (${n} pin${n===1?'':'s'})`).join(', ');},ic.label);
 assert(losing&&/will lose results too/.test(warned)&&warned.endsWith(': '+losing+'.'),'it names the other ICs that lose results',[warned,losing]);await picture(page,'pins-clear-warning');await press(page,'Cancel');await closed(page);equal((await tests()).length,made+others,'nothing has gone yet');
 await page.getByRole('button',{name:'Test connections of '}).last().click();await list.waitFor();await page.getByRole('button',{name:'Clear the results of this IC'}).click();await title(page,'Clear the results of ');await picture(page,'pins-clear');await press(page,'Clear results');await closed(page);await message(page,'have been cleared');await T.saved(page);
 equal([(await tests()).filter(Boolean).length,(await tests()).length,await pinState(page,ic.supplies[0]),(await filled())[ic.pad[ic.signals.find(n=>n!==number)]]],[0,others,'Untested',undefined],'only its own results are gone, for good');assert(await pinState(page,number)!=='Untested','a pin that a test of its net covers still has a result');
 // What other tests say of it cannot be cleared here, and the greyed icon says why.
 const grey=page.locator('#pinClear');equal([await grey.isVisible(),await grey.getAttribute('aria-disabled')],[true,'true'],'the icon is greyed out');assert(/separate net tests.*Withdraw them in the Tests tab/.test(await grey.getAttribute('title')),'its tooltip says why');await grey.click({force:true});await message(page,'separate net tests');assert(!await page.locator('dialog[open]').count(),'and it clears nothing');
 await page.getByRole('button',{name:/Components$/}).last().click();
 await page.getByRole('button',{name:'Test connections of '}).last().click();await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await page.waitForFunction(()=>!document.querySelector('#partMarks *'));assert(await list.isHidden(),'it goes with the project');await done(at);
}
// The colour of a picture at the middle of a pad, as the report shows that side.
const colourAt=(page,id)=>page.evaluate(id=>{
 const canvas=document.querySelector('.report-preview').shadowRoot.querySelectorAll('canvas')[BOARD.pads.find(p=>p.id===id).layer==='TOP'?0:1],{x,y,width:w,height:h}=BOARD.manifest.viewBox,b=artworkBounds(artworkElement(id)),s=canvas.width/w,at=b.x+b.width/2-x,mirrored=BOARD.pads.find(p=>p.id===id).layer==='BOT';
 return [...canvas.getContext('2d').getImageData(Math.round((mirrored?w-at:at)*s),Math.round((b.y+b.height/2-y)*s),1,1).data].slice(0,3);
},id);
const zoomTo=async(page,id)=>{await page.evaluate(id=>{const b=artworkBounds(artworkElement(id)),w=Math.max(b.width,b.height)*30,h=w*vb.h/vb.w;vb={x:b.x+b.width/2-w/2,y:b.y+b.height/2-h/2,w,h};writeViewBox();},id);await viewDrawn(page);};
// What the pointer says over a pad: green with "Net verified" once its whole net has passed, and as ever over any other.
async function checkHover(page){
 const ids=await page.evaluate(async()=>{const rules=PCBContinuity.create(BOARD),tests=await PCBStorage.getAll('verifiedTraces'),of=new Set(tests.map(t=>rules.netOf(t.padIds[0]).id)),side=getElementSide(artworkElement(tests[0].padIds[0])),other=BOARD.pads.find(p=>{const net=rules.netOf(p.id);return net&&p.name!=='Via'&&!of.has(net.id)&&getElementSide(artworkElement(p.id))===side;});return [tests[0].padIds[0],other.id];});
 await showSide(page,await page.evaluate(id=>getElementSide(artworkElement(id)),ids[0]));const tip=page.locator('#padTooltip'),say=async id=>{
  await zoomTo(page,id);await hoverShape(page,id);await page.waitForFunction(()=>!document.querySelector('#padTooltip').hidden);return [(await tip.innerText()).split('\n').at(-1)==='Net verified',await tip.evaluate(el=>getComputedStyle(el).backgroundColor)];};
 equal(await say(ids[0]),[true,'rgb(11, 90, 43)'],'the net of this pad is verified');await picture(page,'tooltip-verified');equal(await say(ids[1]),[false,'rgb(16, 24, 32)'],'and that of this one is not');
}
// A part that was not tested by itself is listed once separate tests have given every one of its pins a result.
async function checkCovered(browser){
 const at=await start(browser,(rules,nets)=>{
  const parts=PCBComponentParts.create(BOARD),ics=PCBIcPins.create({board:BOARD,rules,parts}),ready=ics.all().map(part=>({part,pins:ics.read(part,[]).pins.filter(pin=>pin.state!=='none')})).filter(one=>one.pins.length>1&&one.pins.every(pin=>!pin.supply));
  return [...new Set(ready.sort((a,b)=>a.pins.length-b.pins.length)[0].pins.map(pin=>pin.net))].flatMap(net=>{const [first,...rest]=[...net.pins.values()].map(ids=>ids[0]);return rules.results({start:first,good:rest});});
 }),{page}=at;
 const wanted=await page.evaluate(async()=>{const rules=PCBContinuity.create(BOARD),parts=PCBComponentParts.create(BOARD),ics=PCBIcPins.create({board:BOARD,rules,parts}),rows=rules.review(await PCBStorage.getAll('verifiedTraces'));return ics.all().filter(part=>{const {total,untested}=ics.read(part,rows);return total&&!untested;}).map(part=>part.label).sort();});
 await page.locator('#projectTab').click();await section(page,'parts');const cards=page.locator('#project-parts-section .record-item'),bins=cards.getByRole('button',{name:/^Clear the test results of /});assert(wanted.length>0,'a part is covered');
 equal([(await bins.evaluateAll(all=>all.map(b=>b.getAttribute('aria-label').replace('Clear the test results of ',''))).then(l=>l.sort())),await cards.count()],[wanted,wanted.length],'the parts that are covered, and no others');
 const bin=bins.first();equal([await bin.getAttribute('aria-disabled'),await bin.evaluate(el=>getComputedStyle(el).opacity)],['true','0.38'],'the icon is greyed out');assert(/^These results come from separate net tests/.test(await bin.getAttribute('title')),'and says why');await picture(page,'pins-covered');
 await bin.click({force:true});await message(page,'separate net tests');assert(!await page.locator('dialog[open]').count(),'it clears nothing');
 await checkHover(page);
 await inTab(page,'Create a report');await title(page,'Create a report');const paper=page.locator('.report-preview .paper');await paper.waitFor();assert(flat(await paper.innerText()).includes('ICs tested IC Pins verified'),'the report has them too');await done(at);
}
async function checkReport(browser){
 // A net passes whole, one fails, and one is on the bottom of the board.
 const at=await start(browser,(rules,nets)=>{const own=new Map(BOARD.pads.map(p=>[p.id,p])),pins=new Map(),pin=p=>p.name+'|'+p.pinInfo;for(const p of BOARD.pads)pins.set(pin(p),(pins.get(pin(p))||0)+1);const side=id=>own.get(id).layer,smd=id=>pins.get(pin(own.get(id)))===1,all=s=>nets.filter(p=>p.length>1&&p.every(id=>side(id)===s&&smd(id))),[a,b]=all('TOP').filter((_,n,l)=>n===0||n===l.length-1),[c]=all('BOT');
  return [...rules.results({start:a[0],good:a.slice(1)}),{...rules.results({start:b[0],bad:[b[1]]})[0],note:'<img src=x onerror=alert(1)>'},...rules.results({start:c[0],good:c.slice(1)})];},{acceptDownloads:true}),{page,context}=at;
 await page.evaluate(()=>{delete window.showSaveFilePicker;window.showSaveFilePicker=undefined;});
 const pads=await page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).map(t=>[t.id.split(':').at(-1),t.result,t.padIds]).sort());
 await inTab(page,'Create a report');await title(page,'Create a report');const paper=page.locator('.report-preview .paper');await paper.waitFor();
 let text=flat(await paper.innerText());assert(/^No green Amiga 600/.test(text)&&/2 tests passed 1 failed 0 to retest 0 open faults/.test(text)&&text.includes('<img src=x'),'the preview says what is in the project',text.slice(0,300));
 equal([await paper.locator('canvas').count(),await paper.evaluate(el=>getComputedStyle(el).backgroundColor),await paper.locator('h1').evaluate(el=>getComputedStyle(el).fontSize)],[2,'rgb(255, 255, 255)','28px'],'with its pictures, and its own look');
 const near=(got,wanted)=>got.every((n,i)=>Math.abs(n-wanted[i])<30),colours=[];for(const [,,ids] of pads)colours.push(await colourAt(page,ids[1]));
 assert(near(colours[0],[0,166,60])&&near(colours[2],[0,166,60])&&(near(colours[1],[211,18,42])||near(colours[1],[255,255,255])),'green on both sides, and the fail in red with a white cross',colours);
 await picture(page,'report');
 await win(page).getByRole('checkbox',{name:'History'}).uncheck();assert(!/History/.test(await paper.innerText()),'a section can be left out');
 await win(page).getByRole('checkbox',{name:/black and white/}).check();assert(await paper.evaluate(el=>/grayscale/.test(getComputedStyle(el).filter)),'and shown in grey');
 const [download]=await Promise.all([page.waitForEvent('download'),press(page,'Save report')]);equal(download.suggestedFilename(),'no-green-report.html','the name of the file');await win(page).locator('.backup-status',{hasText:'no-green-report.html'}).waitFor();
 const fs=require('node:fs'),os=require('node:os'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'report-')),file=path.join(dir,'no-green-report.html');await download.saveAs(file);if(shots)fs.copyFileSync(file,path.join(shots,'report.html'));
 // The file by itself, with no app beside it.
 const html=fs.readFileSync(file,'utf8'),own=await context.newPage(),wanted=[],problems=[];own.on('request',one=>{if(!/^(file|data):/.test(one.url()))wanted.push(one.url());});own.on('pageerror',e=>problems.push(e.message));own.on('dialog',one=>{problems.push('dialog');one.dismiss();});
 await own.goto(require('node:url').pathToFileURL(file).href,{waitUntil:'load'});
 const found=await own.evaluate(()=>({images:[...document.images].map(i=>[i.complete,i.naturalWidth]),scripts:document.scripts.length,filter:getComputedStyle(document.querySelector('.paper')).filter,title:document.title}));
 equal([found,wanted,problems],[{images:[[true,2000],[true,2000]],scripts:0,filter:'none',title:'No green: repair report'},[],[]],'the file opens by itself, with both pictures, in colour');
 text=flat(await own.locator('body').innerText());assert(!/History/.test(text)&&text.includes('<img src=x')&&/Whole net, \d+ pads Pass/.test(text),'and says the same',text.slice(0,300));
 assert(!/Mozilla|Chrome|Windows|file:\/\/|C:\\/.test(html),'nothing of the browser or the computer');if(process.env.STEPS)console.log('report file',Math.round(html.length/1024)+' KB');
 if(shots){await own.setViewportSize({width:1000,height:1300});await own.screenshot({path:path.join(shots,'report-file.png'),fullPage:true});}
 fs.rmSync(dir,{recursive:true,force:true});await done(at);
}
// A phone has no projects, whatever is stored: nothing leads to them, and Settings says where they are. On its desktop site,
// where it does not say that it is a phone, they are there again. Both pages have the same storage.
async function checkHidden(browser){
 const at=await start(browser,(rules,nets)=>{const [first,...rest]=nets.find(net=>net.length===3&&net.every(id=>BOARD.pads.find(p=>p.id===id).layer==='TOP'));return rules.results({start:first,good:rest});}),{context,page,errors}=at,stored=await page.evaluate(async()=>JSON.stringify([await PCBStorage.getAll('projects'),await PCBStorage.getAll('verifiedTraces')]));
 const pad=await page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces'))[0].padIds[0]),phone=await context.newPage();phone.on('pageerror',e=>errors.push(e.message));
 await phone.addInitScript(()=>Object.defineProperty(navigator,'userAgent',{get:()=>'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36'}));
 await phone.setViewportSize({width:1000,height:700});await phone.goto(page.url(),{waitUntil:'load'});await waitForApp(phone,90000);
 await showSide(phone,await phone.evaluate(id=>getElementSide(artworkElement(id)),pad));await zoomTo(phone,pad);await hoverShape(phone,pad);await phone.waitForFunction(()=>!document.querySelector('#padTooltip').hidden);
 assert(!/verified/i.test(await phone.locator('#padTooltip').innerText()),'the tooltip is the ordinary one');await sendClick(phone,pad);await phone.locator('#connectedPads table').waitFor();
 const shown=()=>['#projects','#projectStrip','#panelTabs','#projectBody','#testBegin','.verified-switch','#testMarks *','#projectsNote'].filter(what=>[...document.querySelectorAll(what)].some(el=>el.getClientRects().length));
 await phone.locator('#settingsToggle').click();equal(await phone.evaluate(shown),['#projectsNote'],'nothing leads to projects, and Settings says why');await picture(phone,'phone-settings');
 equal(await phone.evaluate(async()=>JSON.stringify([await PCBStorage.getAll('projects'),await PCBStorage.getAll('verifiedTraces')])),stored,'what is stored is as it was');await phone.close();
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);await page.locator('.project-name b',{hasText:'No green'}).waitFor();await page.locator('#settingsToggle').click();assert(await page.locator('#projectsNote').isHidden()&&await page.locator('#projects').isVisible(),'the desktop site has them');await done(at);
}
const checkPhone=browser=>checkHistory(browser,{viewport:{width:360,height:740},hasTouch:true,...(browser.browserType().name()==='chromium'?{isMobile:true}:{})});

(async()=>{
 const names=option('browsers','chromium').split(','),part=option('part',''),parts={records:checkRecords,board:checkBoard,doubts:checkDoubts,pins:checkPins,covered:checkCovered,report:checkReport,history:checkHistory,phone:checkPhone,hidden:checkHidden};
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
