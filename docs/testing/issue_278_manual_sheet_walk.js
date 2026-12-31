'use strict';
// Issue #278 manual test sheet walk: saved traces. It follows each check of the owner's sheet, on the latest release and
// on the new version, each in a fresh browser profile opened from disk, and prints one result per check and version. A
// pass means that version did what the sheet's expected column for it says. The sheet's Automated columns are filled
// from this output, never by judgement. --json writes out the sheet's wording with the results.
//
// Usage: node docs/testing/issue_278_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only;
// it emulates the tablet. Three checks run at a time.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,waitForApp,switchBoard,resizeWindow,viewDrawn,viewSaved}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_278_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const A1200='a1200-rev2b',A600='a600-rev2a';
const NONE='There is no bookmark icon in this version, so this cannot be done.';
const SELECT='Choose Amiga 1200 Rev 2B in the board menu. Click the Select several traces icon in the top bar. In the search box, type E259R and choose pin 2, then type E259R again and choose pin 1. Type IOG and choose U30 pin 25. Type G_IN and choose U12 pin 3. There are now four cards.';
const SAVE=`${SELECT} Click the bookmark icon at the right of the Connection details title bar, type Green video output and press Enter.`;
const TWO='Then click the eraser after the cards, type E260R in the search box and choose pin 2, then type E260R again and choose pin 1. Click the bookmark icon';
const SAVED='The list has one entry, Green video output, with four coloured dots, "4 traces", today\'s date and "Shown now".';

const frames=page=>page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done))));
async function pick(page,text,result){await page.locator('#search').fill(text);await page.locator('#searchResults [role=option]',{hasText:result}).first().click();await frames(page);}
async function green(page){await page.locator('#multiSelect').click();await pick(page,'E259R','pin 2');await pick(page,'E259R','pin 1');await pick(page,'IOG','U30');await pick(page,'G_IN','U12');}
async function red(page){await page.locator('#clearAllTraces').click();await pick(page,'E260R','pin 2');await pick(page,'E260R','pin 1');}
async function openMenu(page){await page.locator('#savedTraces').click();await page.locator('#savedMenu').waitFor({state:'visible'});await frames(page);}
async function save(page,name){await page.locator('.saved-row input').fill(name);await page.keyboard.press('Enter');await page.waitForFunction(()=>document.querySelector('.saved-row input')?.value==='');}
async function saveGreen(page,name='Green video output'){await green(page);await openMenu(page);await save(page,name);}
const escape=async page=>{await page.keyboard.press('Escape');await page.locator('#savedMenu').waitFor({state:'hidden'});};
const look=page=>page.evaluate(()=>{
 const box=document.getElementById('savedMenu'),list=box?.querySelector('.saved-list'),r=box?.getBoundingClientRect(),all=viewBoundsOf(selections);
 function viewBoundsOf(items){if(!items.length)return true;let ok=true;for(const item of items)for(const el of item.els){if(el.classList.contains('draw2'))continue;const b=viewBounds(artworkBounds(el));if(b.x<vb.x||b.x>vb.x+vb.w||b.y<vb.y||b.y>vb.y+vb.h)ok=false;}return ok;}
 return {cards:[...document.querySelectorAll('.trace-card-open')].map(c=>c.innerText.replace(/\s+/g,' ').trim()+' '+c.parentElement.className.match(/trace-colour-\d+/)[0]),
  menu:Boolean(box)&&!box.hidden,names:[...box?.querySelectorAll('.saved-item:not([data-saved^="builtIn:"]) .saved-name')||[]].map(n=>n.textContent),about:[...box?.querySelectorAll('.saved-item:not([data-saved^="builtIn:"]) .saved-about')||[]].map(n=>n.textContent),
  text:box?.querySelector('.saved-new')?.innerText.replace(/\s+/g,' ')||'',form:Boolean(box?.querySelector('form')),scrolls:Boolean(list)&&list.scrollHeight>list.clientHeight+1,
  bottom:Math.round(r?.bottom||0),top:Math.round(r?.top||0),height:innerHeight,inView:all};});
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
const say=s=>`${s.cards.length} cards [${s.cards.join('; ')}], menu ${s.menu?'open':'closed'}, saved [${s.names.map((n,i)=>n+' ('+s.about[i]+')').join('; ')}]`;
const today=new Date().toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'});
const load=async(page,name)=>{await page.locator('.saved-open',{hasText:name}).first().click();await page.locator('#savedMenu').waitFor({state:'hidden'});await viewDrawn(page);return look(page);};
const absent=async page=>{const there=await page.locator('#savedTraces').count();return {pass:!there,detail:`bookmark icons: ${there}`};};
const check=(id,name,yourCheck,steps,expected,run,more={})=>({id,name,yourCheck,steps,release:NONE,branch:expected,run:(app,version)=>version==='release'?absent(app.page):run(app),...more});
const bringBack=async({page})=>{
 await saveGreen(page);await escape(page);const before=await look(page);await page.locator('#clearAllTraces').click();await page.locator('#fit').click();const cleared=await look(page);
 await openMenu(page);const after=await load(page,'Green video output');
 return {pass:before.cards.length===4&&!cleared.cards.length&&same(before.cards,after.cards)&&after.inView,detail:`before: ${say(before)}; cleared: ${cleared.cards.length} cards; after: ${say(after)}, all in view: ${after.inView}`};};

const checks=[
 check(1,'Save the green video circuit',true,SAVE,SAVED,async({page})=>{await saveGreen(page);const s=await look(page);
  return {pass:s.menu&&s.cards.length===4&&same(s.names,['Green video output'])&&s.about[0]===`4 traces · ${today}Shown now`&&await page.locator('.saved-about .saved-dots i').count()===4,detail:say(s)};}),
 check(2,'Bring it back',true,`${SAVE} Press Esc, then click the eraser after the cards, and the Fit icon in the top bar. Click the bookmark icon, then Green video output in the list.`,
  'The eraser removes all the cards. After you click the name, the menu closes, the same four cards are back in the same colours, and the board zooms so that the whole circuit is in view.',bringBack),
 check(3,'Close the browser and open the app again',true,`${SAVE} Close the whole browser. Open it and the app again, and click the bookmark icon.`,'Green video output is still in the list.',
  async app=>{await saveGreen(app.page);await app.reopen();await openMenu(app.page);const s=await look(app.page);return {pass:same(s.names,['Green video output']),detail:say(s)};}),
 check(4,'Fewer than two traces',false,'Choose Amiga 1200 Rev 2B. Click the bookmark icon. Press Esc. Type IOG in the search box, choose U30 pin 25, and click the bookmark icon again.','Both times the menu says "Select two or more traces to save them together under a name.", with no box for a name.',
  async({page})=>{const wanted=s=>s.menu&&!s.form&&s.text.endsWith('Select two or more traces to save them together under a name.');await openMenu(page);const a=await look(page);await escape(page);await pick(page,'IOG','U30');await openMenu(page);const b=await look(page);return {pass:wanted(a)&&wanted(b),detail:`nothing selected: ${a.text}; one selected: ${b.text}`};}),
 check(5,'The list is in order of name',false,`${SELECT} Click the bookmark icon. Save the traces four times, as Video 10, video 2, Red and audio.`,'The list reads: audio, Red, video 2, Video 10.',
  async({page})=>{await saveGreen(page,'Video 10');for(const name of ['video 2','Red','audio'])await save(page,name);const s=await look(page);return {pass:same(s.names,['audio','Red','video 2','Video 10']),detail:say(s)};}),
 check(6,'Use a name again',false,`${SAVE} Press Esc. ${TWO}, type green VIDEO output, and press Enter.`,'As you type, the button changes to Replace, and a line says that "Green video output" is already saved. After Enter there is still one entry, with 2 traces.',
  async({page})=>{await saveGreen(page);await escape(page);await red(page);await openMenu(page);await page.locator('.saved-row input').fill('green VIDEO output');const button=await page.locator('.saved-row button').innerText(),note=await page.locator('.saved-note').innerText();await save(page,'green VIDEO output');const s=await look(page);
   return {pass:button==='Replace'&&/^“Green video output” is already saved\./.test(note)&&s.names.length===1&&/^2 traces/.test(s.about[0]),detail:`button ${button}; ${note}; ${say(s)}`};}),
 check(7,'Delete a set',false,`${SAVE} Click the bin at the right of Green video output, then Cancel. Click the bin again, then Delete.`,'It asks before deleting. Cancel keeps the entry. Delete removes it, and the four cards stay.',
  async({page})=>{await saveGreen(page);await page.locator('.saved-delete').click();const ask=await page.locator('.saved-ask span').innerText();await page.locator('.saved-ask button',{hasText:'Cancel'}).click();const kept=await look(page);await page.locator('.saved-delete').click();await page.locator('.saved-ask .is-danger').click();await page.locator('.saved-item').waitFor({state:'detached'});const s=await look(page);
   return {pass:ask==='Delete “Green video output”?'&&kept.names.length===1&&!s.names.length&&s.cards.length===4,detail:`${ask}; after Cancel: ${say(kept)}; after Delete: ${say(s)}`};}),
 check(8,'A long list',true,`${SELECT} Click the bookmark icon. Save the traces five times, as One, Two, Three, Four and Five. Then make the browser window shorter, bit by bit, until the list no longer fits.`,'With room for it, the whole list shows and has no scroll bar. Once the menu reaches the bottom of the window, the list gets a scroll bar, and the box for the name stays in place above it.',
  async({page})=>{await saveGreen(page,'One');for(const name of ['Two','Three','Four','Five'])await save(page,name);const tall=await look(page);await resizeWindow(page,{width:1440,height:420});const low=await look(page),form=await page.locator('.saved-row input').isVisible();
   return {pass:!tall.scrolls&&tall.bottom<tall.height-8&&low.scrolls&&Math.abs(low.bottom-(low.height-8))<=1&&form,detail:`900 high: menu ends at ${tall.bottom}, scrolls ${tall.scrolls}; 420 high: menu ends at ${low.bottom}, scrolls ${low.scrolls}`};}),
 check(9,'Esc closes only the menu',false,`${SAVE} Press Esc.`,'The menu closes. The four cards stay.',async({page})=>{await saveGreen(page);await escape(page);const s=await look(page);return {pass:!s.menu&&s.cards.length===4,detail:say(s)};}),
 check(10,'Each board has its own list',false,`${SAVE} Choose Amiga 600 Rev 2A and click the bookmark icon. Choose Amiga 1200 Rev 2B and click it again.`,'The Amiga 600 has no saved traces. Green video output is there on the Amiga 1200.',
  async({page})=>{await saveGreen(page);await escape(page);await switchBoard(page,A600);await openMenu(page);const a=await look(page);await escape(page);await switchBoard(page,A1200);await openMenu(page);const b=await look(page);return {pass:!a.names.length&&same(b.names,['Green video output']),detail:`Amiga 600: ${say(a)}; Amiga 1200: ${say(b)}`};}),
 check(11,'Reset view settings',false,`${SAVE} Press Esc. Open Settings, choose Reset view settings and confirm. Wait a second, press F5 and click the bookmark icon.`,'The cards are gone. Green video output is still in the list.',
  async({page})=>{await saveGreen(page);await escape(page);await page.locator('#settingsToggle').click();page.once('dialog',d=>d.accept());await page.locator('#resetViewSettings').click();await page.waitForFunction(()=>!selections.length);await viewSaved(page);await page.reload();await waitForApp(page,90000);await openMenu(page);const s=await look(page);return {pass:!s.cards.length&&same(s.names,['Green video output']),detail:say(s)};}),
 check(12,'With the panel undocked',false,`${SAVE} Press Esc. Click the undock icon, at the right of the bookmark. Drag the panel by its title bar to the middle of the board. Click the bookmark icon.`,'The panel stays where it is, and the menu opens under the icon with Green video output in it.',
  async({page})=>{await saveGreen(page);await escape(page);await page.locator('#panelUndock').click();const bar=await page.locator('#panelBar').boundingBox();await page.mouse.move(bar.x+40,bar.y+15);await page.mouse.down();await page.mouse.move(bar.x-460,bar.y+115,{steps:5});await page.mouse.up();await frames(page);
   const a=await page.locator('#panelBar').boundingBox();await openMenu(page);const b=await page.locator('#panelBar').boundingBox(),icon=await page.locator('#savedTraces').boundingBox(),s=await look(page);return {pass:a.x<bar.x-400&&same(a,b)&&s.names.length===1&&s.top>=icon.y+icon.height&&s.top<icon.y+icon.height+12,detail:`panel at ${Math.round(a.x)}, ${Math.round(a.y)} before and ${Math.round(b.x)}, ${Math.round(b.y)} after; menu ${Math.round(s.top-icon.y-icon.height)} px under the icon`};}),
 check(13,'How it looks',true,`${SAVE} Look at the icon and the menu. Then choose White and Black in the colour menu, clicking the bookmark icon each time.`,'The icon matches the undock icon beside it. The menu is easy to read, and its dots have the colours of the cards, with each board colour.',
  async({page})=>{await saveGreen(page);await escape(page);const seen=[];for(const colour of ['green','white','black']){await page.locator('#pcbColour').selectOption(colour);await openMenu(page);seen.push(await page.evaluate(()=>{const cards=[...document.querySelectorAll('.trace-card-open')].map(c=>getComputedStyle(c.parentElement).getPropertyValue('--card-edge').trim());return {cards,dots:[...document.querySelectorAll('.saved-about .saved-dots i')].map(d=>getComputedStyle(d).getPropertyValue('--card-edge').trim())};}));await escape(page);}
   return {pass:seen.every(s=>s.cards.length===4&&same(s.cards,s.dots)),detail:'dots and cards: '+seen.map(s=>s.dots.join(' ')+(same(s.cards,s.dots)?' (same)':' (different)')).join('; ')+'. How it looks is not checked.'};}),
 check(14,'Tablet',true,`On your tablet: ${SAVE.replace('press Enter','tap Save')} Tap the board, then the eraser after the cards. Tap the bookmark icon, then Green video output.`,'The menu fits on the screen and is easy to tap. The four cards come back, with the whole circuit in view.',
  async({page})=>{await green(page);const before=await look(page);await page.locator('#savedTraces').tap();await page.locator('.saved-row input').fill('Green video output');await page.locator('.saved-row button').tap();await page.locator('.saved-open').waitFor();const menu=await look(page);await page.touchscreen.tap(20,400);await page.locator('#savedMenu').waitFor({state:'hidden'});await page.locator('#clearAllTraces').tap();await page.locator('#savedTraces').tap();await page.locator('.saved-open').tap();await page.locator('#savedMenu').waitFor({state:'hidden'});await viewDrawn(page);const after=await look(page);
   return {pass:before.cards.length===4&&menu.bottom<=menu.height&&menu.top>=0&&same(before.cards,after.cards)&&after.inView,detail:`before: ${say(before)}; after: ${say(after)}, all in view: ${after.inView}`};},{options:{viewport:{width:1180,height:820},hasTouch:true,isMobile:true}}),
 {id:15,name:'Undocking still works (control)',yourCheck:false,steps:'Choose Amiga 1200 Rev 2B. Click the undock icon at the right of the Connection details title bar, then click it again.',release:'The panel floats over the board, then goes back to its place at the same size.',branch:'The same as v0.30.00.',
  async run({page}){const box=()=>page.locator('#infoPanel').boundingBox(),floating=()=>page.evaluate(()=>document.querySelector('main').classList.contains('panel-floating'));const a=await box();await page.locator('#panelUndock').click();const on=await floating(),b=await box();await page.locator('#panelUndock').click();const c=await box();return {pass:on&&b.width<a.width&&!await floating()&&same(a,c),detail:`${Math.round(a.width)} px wide docked, ${Math.round(b.width)} undocked, ${Math.round(c.width)} docked again`};}}
];

(async()=>{
 const results=[];let browserVersion='';
 const walk=async one=>{
  const row={id:one.id,name:one.name,yourCheck:one.yourCheck,steps:one.steps,expected:{release:one.release,branch:one.branch},automated:{}};
  for(const version of ['release','branch']){
   // A profile on disk, so that closing the browser is a real close.
   const profile=fs.mkdtempSync(path.join(os.tmpdir(),'walk-278-')),errors=[],app={};let context,outcome;
   const start=async()=>{
    context=await playwright.chromium.launchPersistentContext(profile,{viewport:{width:1440,height:900},...one.options});browserVersion=context.browser()?.version()||browserVersion;
    await context.addInitScript(pageTools,'canvas');app.page=context.pages()[0]||await context.newPage();app.page.setDefaultTimeout(15000);app.page.on('pageerror',e=>errors.push(e.message));
    await app.page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+A1200);await waitForApp(app.page,60000);
   };
   app.reopen=async()=>{await context.close();await start();};
   try{await start();outcome=await one.run(app,version);}catch(error){outcome={pass:false,detail:error.message.split('\n')[0]};}
   if(errors.length)outcome={pass:false,detail:'page errors: '+errors.join('; ')};
   row.automated[version]={result:outcome.pass?'Pass':'Fail',detail:outcome.detail};await context?.close();fs.rmSync(profile,{recursive:true,force:true});
  }
  results.push(row);
 };
 const waiting=[...checks];await Promise.all([1,2,3].map(async()=>{while(waiting.length)await walk(waiting.shift());}));
 results.sort((a,b)=>a.id-b.id);
 for(const row of results)console.log(`${String(row.id).padStart(2)} ${row.name}\n   release: ${row.automated.release.result} — ${row.automated.release.detail}\n   new:     ${row.automated.branch.result} — ${row.automated.branch.detail}`);
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({browser:browserVersion,control,checks:results},null,1));
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
