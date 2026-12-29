'use strict';
// The list of tests, renaming, withdrawing, retests and the history (issue #283, js/test-list.js, js/project-history.js).
// What a saved test is worth is checked without a browser in continuity_test.js. This checks in a real browser, from disk:
// - list: what the list says of each test, renaming in place, a test opened in its card, one test by itself, clear of an undocked panel, withdrawing, and a change
//   made in another tab at the same time; names and notes are only ever text;
// - retest: the message in the strip, the note and the explanation, and doing the test again;
// - cards: the square on the cards over the board;
// - history: lines for each day and net, what opens, the filters, and withdrawn tests;
// - ground: a pass that does not count now, and a long list; phone: that it all fits a small screen.
const path=require('node:path');
const {waitForApp,drawing}=require('./ui_helpers.js');
const {key,assert,equal,openPage,done,project,seed,select,settle,press,next,held,saved,message}=require('./guided_test_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const HOSTILE='<img src=x onerror=alert(1)>';

const flat=text=>text.replace(/\s+/g,' ').trim();
// What each card says, with the name of its square at the end.
const items=async page=>(await page.locator('.test-list .test-item').evaluateAll(all=>all.map(el=>el.innerText+' ['+el.querySelector('.result-mark').title+']'))).map(flat);
const marked=(page,name)=>page.locator('.test-list .test-item').filter({has:page.locator('.result-mark[title='+name+']')});
const shows=card=>card.locator('.test-actions').evaluate(el=>getComputedStyle(el).display!=='none'&&getComputedStyle(el).opacity==='1');
const item=(page,text)=>page.locator('.test-list .test-item',{hasText:text});
const chips=async page=>flat(await page.locator('.test-list>.test-chips').innerText());
const legend=async page=>flat(await page.locator('.verified-tools').innerText()).replace(/× ?/,'');
const section=(page,name)=>page.locator('#project-'+name).click();
const lines=async page=>(await page.locator('.history-line').allInnerTexts()).map(flat);
const records=async page=>{await page.waitForFunction(()=>!/Saving|Not saved/.test(document.querySelector('.project-state').textContent));return page.evaluate(async()=>Object.fromEntries((await PCBStorage.getAll('verifiedTraces')).map(one=>[one.id.split(':').at(-1),one])));};
// Presses a card at its top left, as a person would, and gives what it says once it is open. closeCard() does it again.
const closeCard=(page,text)=>item(page,text).click({position:{x:6,y:6}});
const openCard=async(page,text)=>{await closeCard(page,text);await item(page,text).locator('.test-info').waitFor();assert(!await page.locator('dialog[open]').count(),'no window opens');return flat(await item(page,text).innerText());};
const inCard=(page,text,name)=>item(page,text).getByRole('button',{name,exact:true}).click();
const rename=async(page,text,to,key='Enter')=>{await item(page,text).getByRole('button',{name:/^Rename/}).click();await page.locator('.test-item input').fill(to);await page.keyboard.press(key);};
const start=async(browser,make,options)=>{const at=await openPage(browser,root,'a600-rev2a',options);await project(at.page);if(make)await seed(at.page,make);await at.page.locator('#projectTab').click();return at;};

// Five nets with three pads or more: 0 is whole; 1 has a pass and then a fail with a note; 2 is a pass that a second one
// replaces; 3 is withdrawn; 4 has a hostile name.
const FEW=(rules,nets)=>{
 const [a,b,c,d,e]=nets.filter(pads=>pads.length>2);
 return [...rules.results({start:a[0],good:a.slice(1)}),...rules.results({start:b[0],good:[b[1]]}),{...rules.results({start:b[0],bad:[b[2]]})[0],note:'Reads open. <b>Not bold</b>\n'+'A long note about this pad. '.repeat(30)},
  ...rules.results({start:c[0],good:[c[1]]}),...rules.results({start:c[0],good:[c[1]]}),{...rules.results({start:d[0],good:[d[1]]})[0],withdrawnAt:'2026-12-21T09:00:00.000Z'},{...rules.results({start:e[0],good:[e[1]]})[0],name:'<img src=x onerror=alert(1)>'}];
};
async function checkList(browser){
 const at=await start(browser),{page}=at;let dialogs=0;page.on('dialog',one=>{dialogs++;one.dismiss();});
 assert(/No tests yet/.test(await page.locator('.test-list').innerText()),'an empty project says what to do');
 await page.getByRole('button',{name:'Go to Connection details'}).click();assert(await page.locator('#connectionBody').isVisible(),'its button goes there');
 await seed(page,FEW);await page.locator('#projectTab').click();
 // What is listed: the newest first, without the withdrawn one.
 let all=await items(page);equal([all.length,await chips(page)],[6,'4 verified 1 failed'],'the list and the counts');
 // The counts are filters. A replaced test is in neither, and a second press shows all.
 const filter=name=>page.locator('.test-list>.test-chips').getByRole('button',{name});await filter('1 failed').click();equal([(await items(page)).map(one=>one.slice(-6)),await filter('1 failed').getAttribute('aria-pressed')],[['[Fail]'],'true'],'only the failed one');
 await filter('4 verified').click();const passed=await items(page);assert(passed.length===4&&passed.every(one=>one.endsWith('[Pass]')&&!one.includes('Replaced')),'then only the verified ones',passed);await filter('4 verified').click();equal([(await items(page)).length,await filter('Show all tests').count()],[6,0],'a second press shows all');
 await filter('1 failed').click();const cross=page.locator('.test-chips .backup-icon');equal(await cross.innerText(),'','the cross has no words');await cross.click();equal([(await items(page)).length,await cross.count()],[6,0],'the cross shows all too, and goes');
 assert(await page.locator('#projectBody').evaluate(el=>el.scrollWidth<=el.clientWidth),'the tab does not scroll sideways');
 assert(all[0].startsWith(HOSTILE)&&await page.locator('#projectBody img,#projectBody b:text("Not bold")').count()===0&&!dialogs,'names and notes are text',all[0]);
 assert(/\[Pass\]/.test(all[1])&&!/Replaced/.test(all[1])&&/Replaced by a later test/.test(all[2])&&/\[Fail\]/.test(all[3])&&/Whole net, \d+ pads .*10:01|Whole net, \d+ pads/.test(all[5]),'what each one says',all);
 // A long note is cut short until the card is open.
 const note=item(page,'Reads open'),cut=()=>note.locator('.test-item-small').evaluate(el=>el.scrollHeight>el.clientHeight+1);
 assert(await cut(),'the note is cut short');await openCard(page,'Reads open');assert(!await cut(),'and whole in the open card');await closeCard(page,'Reads open');assert(await cut()&&!await note.locator('.test-info').count(),'a second press closes it');
 // Renaming in place. Keys go to the box and not to the board.
 const title=flat(await page.locator('.test-list .test-name').last().innerText()),side=await page.evaluate(()=>side),before=await records(page);
 await page.locator('.test-list .test-rename').last().click();equal(await page.locator('.test-item input').inputValue(),title,'the box has the name of the net');
 await page.keyboard.type('Clock f');await page.keyboard.press('Escape');equal([await page.locator('.test-item input').count(),(await records(page)).seed0.name,await page.evaluate(()=>side)],[0,null,side],'Esc leaves it');
 await rename(page,'Whole net','  Clock\u202e line ');await message(page,'Renamed.');
 equal([(await records(page)).seed0.name,flat(await page.locator('.test-list .test-name').last().innerText())],['Clock line','Clock line'],'the name is saved without hidden characters');
 equal(await page.evaluate(()=>document.activeElement.className),'test-rename','the focus is back on the pencil');assert((await items(page)).at(-1).includes(title+' ·'),'the net is still named');
 const only=({name,...rest})=>Object.entries(rest).sort();equal(only((await records(page)).seed0),only(before.seed0),'nothing else in the record has changed');
 await page.reload({waitUntil:'load'});await waitForApp(page,90000);await item(page,'Clock line').waitFor();
 await rename(page,'Clock line','');await message(page,'name of its net');equal((await records(page)).seed0.name,null,'an empty name gives back that of the net');
 // What each kind says when it is open. Only one is open at a time.
 let text=await openCard(page,'Whole net');assert(/The whole net is shown in green/.test(text),'a whole net',text);await closeCard(page,'Whole net');
 text=await openCard(page,'Replaced by');assert(/A later test has taken the place/.test(text),'a replaced one',text);
 await page.locator('#projectBody').evaluate(el=>{el.scrollTop=el.scrollHeight;});const place=()=>item(page,'Whole net').evaluate(el=>Math.round(el.getBoundingClientRect().top)),was=await place();await openCard(page,'Whole net');assert(Math.abs(await place()-was)<=1,'a card stays where it was pressed when one above it closes',[was,await place()]);equal(await page.locator('.test-item.is-open').count(),1,'and the other closes');await closeCard(page,'Whole net');
 // With a mouse, the icons are there while it is over a card, open or not, or while a key has the focus in it.
 const card=item(page,'Whole net');await page.mouse.move(5,5);assert(!await shows(card),'no icons until the mouse is over the card');const high=await card.evaluate(el=>el.offsetHeight);await card.hover({position:{x:6,y:6}});assert(await shows(card)&&await card.evaluate(el=>el.offsetHeight)===high&&!await shows(item(page,'Reads open')),'then only that one has them, and does not move');
 await page.mouse.move(5,5);await card.locator('.test-open').focus();await page.keyboard.press('Tab');assert(await shows(card),'the keyboard shows them too');
 equal(await page.evaluate(()=>['Pass','Fail'].map(name=>getComputedStyle(document.querySelector('.test-list .result-mark[title='+name+']')).backgroundColor)),await page.evaluate(()=>[...document.querySelectorAll('.verified-legend i')].slice(0,2).map(el=>getComputedStyle(el).backgroundColor)),'the squares have the colours of the board’s legend');
 text=await openCard(page,'Reads open');assert(/Only its pads are marked on the board, with a red cross/.test(text)&&/<b>Not bold<\/b>/.test(text),'a failed one',text);
 // One test by itself.
 await inCard(page,'Reads open','Show it on the board');equal([await legend(page),await item(page,'Reads open').getAttribute('aria-current')],['One failed test','true'],'only that one is shown');
 await inCard(page,'Reads open','Show all again');equal(await legend(page),'4 verified 1 failed','its button shows all again');
 await openCard(page,'Whole net');await inCard(page,'Whole net','Show it on the board');equal(await legend(page),'One verified test','another takes its place');
 const inView=await page.evaluate(async()=>{const {padIds}=(await PCBStorage.getAll('verifiedTraces')).find(one=>one.id.endsWith(':seed0'));return padIds.every(id=>{const b=viewBounds(artworkBounds(artworkElement(id)));return b.x>vb.x&&b.x<vb.x+vb.w&&b.y>vb.y&&b.y<vb.y+vb.h;});});assert(inView,'all its pads are in view');
 // With the panel undocked, none of them is under it.
 await page.locator('.verified-tools button').click();await page.locator('#panelUndock').click();await inCard(page,'Whole net','Show it on the board');
 const clear=await page.evaluate(async()=>{const {padIds}=(await PCBStorage.getAll('verifiedTraces')).find(one=>one.id.endsWith(':seed0')),r=svg.getBoundingClientRect(),p=infoPanel.getBoundingClientRect(),s=viewScale(vb,r);return document.querySelector('main').classList.contains('panel-floating')&&padIds.every(id=>{const b=viewBounds(artworkBounds(artworkElement(id))),x=r.x+r.width/2+(b.x-vb.x-vb.w/2)*s,y=r.y+r.height/2+(b.y-vb.y-vb.h/2)*s;return x>r.left&&x<r.right&&y>r.top&&y<r.bottom&&!(x>p.left&&x<p.right&&y>p.top&&y<p.bottom);});});assert(clear,'the undocked panel hides none of its pads');
 await page.locator('#panelUndock').click();
 await page.locator('.verified-tools button').click();equal([await legend(page),await page.locator('.test-item[aria-current]').count()],['4 verified 1 failed',0],'all are shown again');
 await page.locator('#showVerified').uncheck();await inCard(page,'Whole net','Show it on the board');assert(await page.locator('.verified-legend').isVisible(),'it can be shown with the switch off');
 await page.locator('.verified-tools button').click();assert(!await page.locator('.verified-legend').isVisible(),'which stays off');await page.locator('#showVerified').check();
 // Withdrawing the later of the two brings the earlier one back.
 const later=marked(page,'Pass').nth(1);await later.click({position:{x:6,y:6}});const bin=()=>later.getByRole('button',{name:'Withdraw this test'});
 await bin().dblclick();assert(await later.locator('.test-info').count()===1&&!(await records(page)).seed4.withdrawnAt,'a double press withdraws nothing, and leaves the card open');
 if(await later.locator('.is-danger').count())await later.getByRole('button',{name:'Keep this test'}).click();
 await bin().click();assert(/Withdraw this test\? .*This cannot be undone/.test(flat(await later.innerText())),'it asks first, in the card');equal(await page.evaluate(()=>document.activeElement.title),'Keep this test','with the focus on the safe one');
 await page.keyboard.press('Escape');assert(!await later.locator('.is-danger').count()&&!(await records(page)).seed4.withdrawnAt,'Escape keeps it');
 await bin().click();await bin().click();await message(page,'It stays in the history');
 all=await items(page);equal([all.length,await chips(page),all.some(one=>/Replaced/.test(one))],[5,'4 verified 1 failed',false],'it is gone, and the one before counts again');assert((await records(page)).seed4.withdrawnAt,'it is only marked as withdrawn');
 // Another tab withdraws a test while this one renames it: both changes are kept.
 await page.evaluate(async()=>{const record=(await PCBStorage.getAll('projects')).find(one=>one.kind==='repairProject'),test=(await PCBStorage.getAll('verifiedTraces')).find(one=>one.id.endsWith(':seed0'));await PCBStorage.saveProject(record,{tests:[{...test,withdrawnAt:'2026-12-22T09:00:00.000Z'}]});});
 await rename(page,'Whole net','Both');await page.getByRole('button',{name:'Load the newer version and add my change'}).click();await saved(page);
 const both=(await records(page)).seed0;equal([both.name,both.withdrawnAt,(await items(page)).length],['Both','2026-12-22T09:00:00.000Z',4],'neither change is lost');
 // The tests on the net in view, which go while it is tested.
 const pads=await page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces')).find(one=>one.id.endsWith(':seed2')).padIds);
 await select(page,pads[0]);const net=page.locator('#netTests .net-tests');await net.waitFor();equal(await net.locator('.test-item').count(),2,'both tests of the net are under its pads');
 await page.locator('#testBegin').click();await settle(page);assert(!await net.isVisible(),'but not during a test');
 assert(!dialogs,'nothing in a name or note was run');await done(at);
}

async function checkRetest(browser){
 const at=await start(browser,(rules,nets)=>{const [a,b]=nets.filter(pads=>pads.length>3);return [...rules.results({start:a[0],good:a.slice(1)}),{...rules.results({start:b[0],good:[b[3]]})[0],netFingerprint:'1-0000000000000000'}];}),{page}=at,strip=page.locator('#projectStrip');
 await page.locator('#connectionTab').click();assert(/The data for this board has changed\. 1 test needs a retest\./.test(await strip.innerText()),'the strip says so',await strip.innerText());
 await strip.getByRole('button',{name:'Show',exact:true}).click();const note=await page.locator('.project-note').innerText();assert(/1 result may no longer be valid and is marked Retest/.test(note),'the note says how many',note);
 equal(await chips(page),'1 verified 0 failed 1 to retest','the counts');assert(!await page.locator('.test-list .test-info').count(),'it is explained once');
 await page.locator('.project-note').getByRole('button',{name:'Dismiss'}).click();assert(!/retest/.test(await strip.innerText())&&await page.locator('.test-list .test-info').isVisible(),'without the note, the strip is quiet and the list explains it');
 equal(await marked(page,'Retest').count(),1,'its square says retest');const text=await openCard(page,'10:02');assert(/Board data changed: retest The app’s data for this net has changed since this test, for example because a mistake in it was corrected\. The result may no longer be valid\. Test it again to be sure\./.test(text),'the owner’s explanation',text);
 await page.locator('.test-list>.test-chips').getByRole('button',{name:'1 to retest'}).click();equal((await items(page)).length,1,'its count shows only that one');await item(page,'10:02').click({position:{x:6,y:6}});
 // It can be seen on the board, as amber squares and not in green.
 // The board is drawn on a canvas, so its colours are read from a picture, in a page whose policy allows that.
 const judge=await at.page.context().newPage(),near=(r,g,b)=>async()=>{
  await settle(page);const png=(await page.locator('.boardarea').screenshot({style:'.boardarea>:not(#svgHost){visibility:hidden!important}'})).toString('base64');
  return judge.evaluate(async([png,rgb])=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const g=c.getContext('2d');g.drawImage(image,0,0);const {data}=g.getImageData(0,0,c.width,c.height);let n=0;for(let i=0;i<data.length;i+=4)if(rgb.every((v,k)=>Math.abs(data[i+k]-v)<12))n++;return n;},[png,[r,g,b]]);
 },amber=near(0xf0,0xa9,0x2e),green=near(0x7d,0xff,0x5a);
 assert(await amber()===0&&await green()>20,'with all tests shown, only the verified one is marked');await inCard(page,'10:02','Show it on the board');equal(await legend(page),'One test to retest','the legend says what it is');const seen=[await amber(),await green()];assert(seen[0]>100&&seen[1]===0,'its pads have amber squares, and nothing is green',seen);
 await inCard(page,'10:02','Show all again');equal([await legend(page),await amber()],['1 verified',0],'and all are shown again');await judge.close();
 // Testing it again begins with its own pads, although others are closer.
 const wanted=text;await inCard(page,'10:02','Test it again');await settle(page);
 const pair=[await held(page),await next(page)];assert(pair.every(name=>wanted.includes(name)),'its pads come first',{pair,wanted});
 await press(page,'Pass');await page.locator('#testSave').click();await saved(page);assert(await page.locator('.test-list').isVisible(),'saving goes back to the list');
 equal([await chips(page),(await items(page)).length,await page.locator('.test-list>.test-chips button').last().isDisabled()],['2 verified 0 failed',3,true],'nothing is left to test again, so all are shown');assert((await items(page)).some(one=>/Replaced by a later test/.test(one)),'the old one has been replaced',await items(page));
 await done(at);
}

// Any test can be done again from its card. The new result then takes its place.
async function checkAgain(browser){
 const at=await start(browser,(rules,nets)=>{const [a,b]=nets.filter(pads=>pads.length>4);return [...rules.results({start:a[0],good:a.slice(1)}),...rules.results({start:b[0],bad:[b[3]]})];}),{page}=at;
 const icons=await page.locator('.test-list .test-actions').evaluateAll(all=>all.map(el=>[...el.children].map(one=>one.title).join()));equal(new Set(icons).size,1,'a pass and a fail have the same icons');
 const card=marked(page,'Fail');await card.hover({position:{x:6,y:6}});
 const wanted=(await items(page))[0],again=async()=>{await card.getByRole('button',{name:'Test it again'}).click();await settle(page);};
 await again();await page.getByRole('button',{name:'Close test'}).click();assert(await page.locator('.test-list').isVisible(),'closing it goes back to the list too');
 // A test that is started from Connection details stays there. A pad skipped in it comes first again after that.
 await page.locator('#connectionTab').click();await page.locator('#testBegin').click();await settle(page);await press(page,'Skip');await page.getByRole('button',{name:'Close test'}).click();assert(await page.locator('#testBegin').isVisible(),'one started there ends there');
 await page.locator('#projectTab').click();await again();
 const pair=[await held(page),await next(page)];assert(pair.every(name=>wanted.includes(name)),'its pads come first',{pair,wanted});
 await press(page,'Pass');await page.locator('#testSave').click();await saved(page);assert(await page.locator('.test-list').isVisible(),'saving goes back to the list');
 equal(await chips(page),'2 verified 0 failed','the pass counts now');assert(/Replaced by a later test \[Fail\]/.test((await items(page))[1]),'and the fail is kept, as replaced',await items(page));
 // A whole net that passed, although it has nothing left to test.
 const whole=item(page,'Whole net');await whole.hover({position:{x:6,y:6}});await whole.getByRole('button',{name:'Test it again'}).click();await settle(page);
 assert(await next(page)!==null,'a net that has passed is tested from the start');for(let left=20;left&&await next(page)!==null;left--)await key(page,'p');
 await page.locator('#testSave').click();await saved(page);equal([await chips(page),(await items(page)).filter(one=>/Whole net/.test(one)).map(one=>/Replaced/.test(one))],['2 verified 0 failed',[false,true]],'the new result takes the place of the old one');await done(at);
}

async function checkHistory(browser){
 // On 20 December: a run of four nets, then one net with a fail and a pass, and a withdrawn test. One net on the 19th.
 const at=await start(browser,(rules,nets)=>{
  const wide=nets.filter(pads=>pads.length>2),on=(time,list,more)=>list.map(one=>({...one,testedAt:`2026-12-${time}:00.000Z`,...more})),whole=pads=>rules.results({start:pads[0],good:pads.slice(1)});
  return [...on('19T12:00',whole(wide[9])),...[0,1,2,3].flatMap(n=>on('20T12:0'+n,whole(wide[n]))),...on('20T12:10',rules.results({start:wide[4][0],good:[wide[4][1]],bad:[wide[4][2]]})),...on('20T12:20',whole(wide[5]),{withdrawnAt:'2026-12-20T12:30:00.000Z'})];
 }),{page}=at;
 await section(page,'history');let all=await lines(page);
 equal((await page.locator('.history-day').allInnerTexts()).slice(-2),['20 Dec 2026','19 Dec 2026'],'a heading for each day');
 assert(all[0].includes('Project created')&&/Withdrawn 20 Dec 2026/.test(all[1])&&/1 failed, 1 passed/.test(all[2])&&/ to /.test(all[3])&&/4 nets passed/.test(all[4])&&/Whole net/.test(all[5])&&all.length===6,'the lines',all);
 equal(await page.locator('.history-line.is-gone').evaluate(el=>el.tagName),'DIV','a withdrawn test cannot be shown');
 // The keyboard opens a line and keeps the focus on it.
 const run=page.locator('.history-line',{hasText:'4 nets passed'});await run.focus();await page.keyboard.press('Enter');equal([(await lines(page)).length,await run.getAttribute('aria-expanded'),await page.evaluate(()=>document.activeElement.innerText.includes('4 nets'))],[10,'true',true],'the run opens');
 await page.locator('.history-line.is-run').first().click();equal(await legend(page),'One verified test','one of them can be shown by itself');
 await page.locator('.history-line.is-run').first().click();equal(await legend(page),'6 verified 1 failed','and a second press shows all');
 await page.getByRole('button',{name:'Failures'}).click();equal((await lines(page)).length,1,'only the fail');await page.getByRole('button',{name:'Passes'}).click();equal((await lines(page)).length,7,'every pass has its own line, the withdrawn one too');
 await page.getByRole('button',{name:'Passes'}).click();equal((await lines(page)).length,10,'a second press shows everything');
 // The arrow keys move between the sections.
 await page.locator('#project-history').focus();await page.keyboard.press('ArrowRight');assert(await page.locator('.test-list').isVisible()&&!await page.locator('.project-history').isVisible(),'from the last to the first');
 await done(at);
}

async function checkGround(browser){
 // On ground, u passed only from t, which then failed. Fifty nets more, so that the list is cut.
 const at=await start(browser,(rules,nets)=>{
  const net=BOARD.pads.map(pad=>rules.netOf(pad.id)).find(net=>net?.points?.verified),[t,u]=[...net.pins.keys()].filter(pin=>!net.points.pins.includes(pin)).map(pin=>net.pins.get(pin)[0]),root=net.pins.get(net.points.pins.find(pin=>net.pins.has(pin)))[0];
  return [...rules.results({net,start:root,good:[t]}),...rules.results({net,start:t,good:[u]}),...rules.results({net,start:root,bad:[t]}),...nets.slice(0,50).flatMap(pads=>rules.results({start:pads[0],good:pads.slice(1)}))];
 }),{page}=at;
 equal([(await items(page)).length,await page.locator('.test-list .test-add').innerText()],[20,'Show 33 more'],'a long list is cut');await page.locator('.test-list .test-add').click();const all=await items(page);equal(all.length,53,'and shows the rest');
 assert(all.slice(-3).every(one=>one.startsWith('GROUND'))&&/\[Fail\]/.test(all[50])&&/Does not count now/.test(all[51])&&/Replaced by a later test/.test(all[52]),'what became of each on ground',all.slice(-3));
 let text=await openCard(page,'Does not count now');assert(/a pad that it was tested from has not passed/.test(text),'why it does not count',text);
 text=await openCard(page,/GROUND(?!.*(Does not count|Replaced))/s);assert(/Only the pad that failed is marked/.test(text),'the failed one',text);
 await marked(page,'Fail').getByRole('button',{name:'Test it again'}).click();await settle(page);
 assert(text.includes(await next(page)),'testing it again starts with the pad that failed',{text,next:await next(page)});await done(at);
}

// The cards over the board: a pass, a fail, a retest and a net without a test, in that order.
async function checkCards(browser){
 const at=await start(browser,(rules,nets)=>{const [a,b,c]=nets.filter(pads=>pads.length>3);return [...rules.results({start:a[0],good:a.slice(1)}),...rules.results({start:b[0],good:[b[1]]}),...rules.results({start:b[0],bad:[b[2]]}),{...rules.results({start:c[0],good:[c[1]]})[0],netFingerprint:'1-0000000000000000'}];}),{page}=at;
 const squares=()=>page.locator('.trace-card:not(.trace-card-clear)').evaluateAll(all=>all.map(card=>card.querySelector('.result-mark')?.title||null));
 const tested=await page.evaluate(async()=>[...new Map((await PCBStorage.getAll('verifiedTraces')).sort((a,b)=>a.id.localeCompare(b.id,'en',{numeric:true})).map(one=>[canonicalLineId(DOT_MAP.get(one.padIds[0]).traceId),one.padIds[0]])).values()]);assert(tested.length===3,'three nets have tests',tested);
 await page.evaluate(tested=>{const own=new Set(tested.map(id=>canonicalLineId(DOT_MAP.get(id).traceId))),other=[...PADS_BY_LINE].find(([line,pads])=>line&&!own.has(line)&&pads.length>2&&pads.length<9)[1][0].id;document.querySelector('#multiSelect').click();for(const id of [...tested,other])selectDot(id,false);},tested);await settle(page);
 equal(await squares(),['Pass','Fail','Retest',null],'each says how its net stands, and an untested net has no square');
 const inside=await page.locator('.trace-card .result-mark').evaluateAll(all=>all.every(mark=>{const a=mark.getBoundingClientRect(),b=mark.parentElement.getBoundingClientRect(),x=mark.nextElementSibling.getBoundingClientRect();return a.width===14&&a.left>b.left&&a.right<=x.left+.5&&a.top>b.top&&a.bottom<b.bottom;}));assert(inside,'the squares are in the cards, before the cross');
 await page.locator('.trace-card .result-mark').first().click();await settle(page);equal(await page.locator('.trace-card').first().evaluate(el=>el.classList.contains('is-active')),true,'a press on it is a press on the card');
 // It follows what happens to the tests: the failed one is withdrawn, then the project is closed.
 await page.locator('#projectTab').click();const bin=marked(page,'Fail');await bin.hover({position:{x:6,y:6}});await bin.getByRole('button',{name:'Withdraw this test'}).click();await settle(page);await marked(page,'Fail').getByRole('button',{name:'Withdraw this test'}).click();await message(page,'It stays in the history');await settle(page);
 equal(await squares(),['Pass','Pass','Retest',null],'without its fail, the net has a pass left');
 await page.locator('#projectStrip').getByRole('button',{name:'Exit project'}).click();await page.waitForFunction(()=>!document.querySelector('.trace-card .result-mark'));await done(at);
}

async function checkPhone(browser){
 const at=await start(browser,FEW,{viewport:{width:360,height:740},hasTouch:true,...(browser.browserType().name()==='chromium'?{isMobile:true}:{})}),{page}=at,fits=what=>page.evaluate(what=>[...document.querySelectorAll(what)].every(el=>{const r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth+.5;})&&document.documentElement.scrollWidth<=innerWidth,what);
 assert(await fits('.project-sections button,.test-item,.test-item *'),'the list fits');
 // Without a mouse, a touch on the card brings its icons. Playwright's Firefox cannot be a phone, so it always has a mouse.
 const mouse=await page.evaluate(()=>matchMedia('(hover:hover)').matches),card=item(page,'Reads open');if(!mouse)assert(!await shows(card),'no icons before a touch');await openCard(page,'Reads open');assert(await shows(card),'and icons after it');assert(await fits('.test-item,.test-item *'),'so does an open card');
 await inCard(page,'Reads open','Show it on the board');assert(await fits('.verified-tools *'),'and the buttons over the board');await section(page,'history');assert(await fits('.history-filter button,.history-line,.history-line *'),'and the history');await done(at);
}

(async()=>{
 const names=option('browsers','chromium').split(','),part=option('part',''),parts={list:checkList,retest:checkRetest,again:checkAgain,cards:checkCards,history:checkHistory,ground:checkGround,phone:checkPhone};
 for(const name of names){
  const browser=await engines[name].launch();
  for(const [id,run] of Object.entries(parts)){
   if(part&&part!==id)continue;const began=Date.now();
   try{await run(browser);if(process.env.STEPS)console.log(name,id,Date.now()-began+' ms');}catch(error){error.message=`${name}, ${id}: ${error.message}`;throw error;}
  }
  await browser.close();
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:names}));
})().catch(error=>{console.error('List of tests browser test FAILED:',error);process.exit(1);});
