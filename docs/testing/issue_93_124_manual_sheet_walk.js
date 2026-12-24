'use strict';
// Issues #93 and #124 manual test sheet walk. It follows each check of the owner's sheet as worded,
// in a fresh page, on the v0.17.02 release and on the branch, both opened from disk, and prints one
// Pass / Fail / Not automatable result per check and version. A pass means that version did what
// the sheet's expected column for that version says. The sheet's Automated columns are filled from
// this output, never by judgement. Each check carries its own sheet wording (steps and expected
// results), so the sheet and the walk cannot drift apart: --json writes them out.
//
// Usage: node docs/testing/issue_93_124_manual_sheet_walk.js <v0.17.02-dir> [branch-dir]
//          [--browsers=chromium] [--json=<file>] [--control]
// --control puts the release in the branch's slot, to show that the checks tell the versions apart.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
if(!args[0]){console.error('Usage: node docs/testing/issue_93_124_manual_sheet_walk.js <v0.17.02-dir> [branch-dir] [--browsers=chromium] [--json=file] [--control]');process.exit(2);}
const control=process.argv.includes('--control');
const versions={release:path.resolve(args[0]),branch:path.resolve(control?args[0]:(args[1]||'.'))};
const browsers=(flag('browsers')||'chromium').split(',');

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const focusId=page=>page.evaluate(()=>document.activeElement?.id||'');
const inSearch=async page=>(await focusId(page))==='search';
const selected=page=>page.evaluate(()=>typeof selectedDot==='undefined'?null:selectedDot);
const resultsOpen=page=>page.locator('#searchResults').evaluate(e=>e.classList.contains('is-open'));
const highlighted=page=>page.locator('#searchResults .is-active').count();
const viewBox=page=>page.evaluate(()=>document.getElementById('pcbSvg').getAttribute('viewBox'));
// Loupe's own record of the side in view: the release has Top and Bottom buttons, the branch one side button.
const side=page=>page.evaluate(()=>side);
const dialogOpen=page=>page.evaluate(()=>Boolean(document.getElementById('shortcutsDialog')?.open));
const info=page=>page.locator('#selectedInfo').innerText().then(t=>t.replace(/\s+/g,' ').trim());
// "Click the words Connected pads": takes the cursor off any control without selecting anything. Both
// versions show that heading in the connection panel (the release as a card title).
const clickHeading=page=>page.getByText('Connected pads',{exact:true}).click();
const hasSettings=async page=>(await page.locator('#settingsToggle').count())>0;
async function search(page,text){await page.locator('#search').click();await page.locator('#search').fill('');await page.keyboard.type(text);await page.waitForFunction(()=>document.getElementById('searchResults').childElementCount>0);}
const resultLabel=(page,n)=>page.locator('#searchResults button[data-dot]').nth(n).innerText().then(t=>t.replace(/\s+/g,' ').trim());
const FLASH='click_TOP_5279'; // A600 U5 pin 11 (/FLASH), Top: the only result for _FLASH.

const checks=[
 {id:1,name:'Arrow keys highlight a search result',
  steps:'Click the search box, type CN15, then press ↓ three times.',
  release:'No result is highlighted (↓ only moves the text cursor). The cursor stays in the search box.',
  branch:'The third result (CN15 · BOT · pin 3) is highlighted with a green bar on its left. The cursor stays in the search box; the text is still CN15.',
  async run(page,v){await search(page,'CN15');for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown');
   const h=await highlighted(page),third=await resultLabel(page,2),thirdOn=await page.locator('#searchResults button[data-dot]').nth(2).evaluate(e=>e.classList.contains('is-active')),cur=await inSearch(page),text=await page.locator('#search').inputValue();
   return {pass:v==='release'?h===0&&cur:h===1&&thirdOn&&cur&&text==='CN15',detail:`${h} highlighted; third result "${third}" highlighted ${thirdOn}; cursor in search box ${cur}; text "${text}"`};}},
 {id:2,name:'Enter selects the highlighted result (reported case)',
  steps:'Click the search box, type CN15, press ↓ three times, then press Enter.',
  release:'Nothing happens: nothing is selected and the results stay open.',
  branch:'CN15 pin 3 is selected, as if clicked: the view switches to the bottom side, the connection panel shows CN15 pin 3 (net CC_D_4) and the results close. The cursor leaves the search box; the text CN15 stays.',
  yourCheck:true,
  async run(page,v){await search(page,'CN15');for(let i=0;i<3;i++)await page.keyboard.press('ArrowDown');const want=await page.locator('#searchResults button[data-dot]').nth(2).getAttribute('data-dot');await page.keyboard.press('Enter');await sleep(200);
   const s=await selected(page),open=await resultsOpen(page),cur=await inSearch(page),text=await page.locator('#search').inputValue(),i=await info(page);
   return {pass:v==='release'?s===null&&open:s===want&&!open&&!cur&&text==='CN15',detail:`selected ${s} (third result ${want}); results open ${open}; cursor in search box ${cur}; text "${text}"; panel "${i.slice(0,60)}"`};}},
 {id:3,name:'Enter selects the only result (reported case)',
  steps:'Click the search box, type _FLASH (one result: U5 · TOP · pin 11), then press Enter.',
  release:'Nothing happens.',
  branch:'U5 pin 11 (/FLASH) is selected, as if clicked, and the results close.',
  yourCheck:true,
  async run(page,v){await search(page,'_FLASH');const n=await page.locator('#searchResults button[data-dot]').count();await page.keyboard.press('Enter');await sleep(200);const s=await selected(page);
   return {pass:n===1&&(v==='release'?s===null:s===FLASH),detail:`${n} result; selected ${s}`};}},
 {id:4,name:'Enter does nothing with several results and none highlighted',
  steps:'Click the search box, type _CAS (13 results), then press Enter without using the arrow keys.',
  release:'Nothing happens: nothing is selected and the results stay open.',
  branch:'The same as the release: nothing is selected and the results stay open.',
  async run(page){await search(page,'_CAS');const n=await page.locator('#searchResults button[data-dot]').count();await page.keyboard.press('Enter');await sleep(150);const s=await selected(page),open=await resultsOpen(page);
   return {pass:n===13&&s===null&&open,detail:`${n} results; selected ${s}; results open ${open}`};}},
 {id:5,name:'Long list: the highlight scrolls into view and stops at the ends',
  steps:'Click the search box, type CN15 (140 results), press ↓ 30 times, then press ↑ 40 times.',
  release:'No result is highlighted and the list does not scroll.',
  branch:'After the ↓ presses the 30th result is highlighted and the list has scrolled to keep it in view. After the ↑ presses the first result is highlighted (↑ stops there; it does not wrap round to the end).',
  async run(page,v){await search(page,'CN15');for(let i=0;i<30;i++)await page.keyboard.press('ArrowDown');
   const at30=await page.evaluate(()=>{const box=document.getElementById('searchResults'),b=box.querySelectorAll('button[data-dot]')[29],r=b.getBoundingClientRect(),o=box.getBoundingClientRect();return {on:b.classList.contains('is-active'),inView:r.top>=o.top-1&&r.bottom<=o.bottom+1,scrolled:box.scrollTop>0};});
   for(let i=0;i<40;i++)await page.keyboard.press('ArrowUp');const first=await page.locator('#searchResults button[data-dot]').first().evaluate(e=>e.classList.contains('is-active')),h=await highlighted(page);
   return {pass:v==='release'?h===0&&!at30.on:at30.on&&at30.inView&&at30.scrolled&&first&&h===1,detail:`30th highlighted ${at30.on}, in view ${at30.inView}, list scrolled ${at30.scrolled}; after ↑×40 first highlighted ${first}, ${h} highlighted`};}},
 {id:6,name:'Esc closes the results and keeps the text',
  steps:'Click the search box, type _CAS, then press Esc.',
  release:'The results close; the text _CAS stays.',
  branch:'The same as the release.',
  async run(page){await search(page,'_CAS');await page.keyboard.press('Escape');const open=await resultsOpen(page),text=await page.locator('#search').inputValue();return {pass:!open&&text==='_CAS',detail:`results open ${open}; text "${text}"`};}},
 {id:7,name:'Keys typed in the search box only type',
  steps:'Click the search box, delete any text, and type: f +-?/ (f, space, plus, minus, question mark, slash).',
  release:'The search box shows "f +-?/". The board does not move, zoom or change side.',
  branch:'The same as the release, and no Keyboard shortcuts panel opens.',
  async run(page){const vb=await viewBox(page),sd=await side(page);await page.locator('#search').click();await page.keyboard.type('f +-?/');await sleep(150);
   const text=await page.locator('#search').inputValue(),same=await viewBox(page)===vb&&await side(page)===sd,dlg=await dialogOpen(page);return {pass:text==='f +-?/'&&same&&!dlg,detail:`text "${text}"; board unchanged ${same}; panel open ${dlg}`};}},
 {id:8,name:'Clicking a result still selects it',
  steps:'Click the search box, type _CAS, then click the first result.',
  release:'That pad is selected and the results close.',
  branch:'The same as the release, and the cursor is no longer in the search box.',
  async run(page,v){await search(page,'_CAS');const want=await page.locator('#searchResults button[data-dot]').first().getAttribute('data-dot');await page.locator('#searchResults button[data-dot]').first().click();await sleep(200);
   const s=await selected(page),open=await resultsOpen(page),cur=await inSearch(page);return {pass:s===want&&!open&&(v==='release'||!cur),detail:`selected ${s} (wanted ${want}); results open ${open}; cursor in search box ${cur}`};}},
 {id:9,name:'Space switches side',
  steps:'Press F5. Click the words "Connected pads" in the connection panel, then press Space.',
  release:'Nothing happens: the top side stays in view.',
  branch:'The bottom side appears (shown flipped, as on the bench) and the side button\'s arrow points down. The page does not scroll. Press Space again: the top side returns.',
  yourCheck:true,
  async run(page,v){await clickHeading(page);const s0=await side(page),y0=await page.evaluate(()=>document.scrollingElement.scrollTop);await page.keyboard.press('Space');await sleep(200);const s1=await side(page),y1=await page.evaluate(()=>document.scrollingElement.scrollTop);await page.keyboard.press('Space');await sleep(200);const s2=await side(page);
   return {pass:v==='release'?s1===s0:s0==='TOP'&&s1==='BOT'&&s2==='TOP'&&y1===y0,detail:`side ${s0} → ${s1} → ${s2}; page scroll ${y0} → ${y1}`};}},
 {id:10,name:'F fits the board',
  steps:'Press F5. Click the Zoom in button (Zoom + in v0.17.02) twice, click the words "Connected pads", then press F.',
  release:'Nothing happens: the board stays zoomed in.',
  branch:'The whole board fits the window again, exactly as the Fit board button does.',
  async run(page,v){await page.locator('#fit').click();const fitted=await viewBox(page);await page.locator('#zoomIn').click();await page.locator('#zoomIn').click();const zoomed=await viewBox(page);await clickHeading(page);await page.keyboard.press('f');await sleep(150);const after=await viewBox(page);
   return {pass:v==='release'?after===zoomed:after===fitted,detail:`zoomed ${zoomed}; after F ${after}; fitted ${fitted}`};}},
 {id:11,name:'+ and − zoom',
  steps:'Press F5. Click the words "Connected pads", press + twice, then press − once. (+ may need Shift; the = key also zooms in.)',
  release:'Nothing happens.',
  branch:'Each + zooms in on the middle of the view, like the Zoom in button; − zooms back out one step.',
  async run(page,v){await clickHeading(page);const w=async()=>Number((await viewBox(page)).split(/\s+/)[2]);const w0=await w();await page.keyboard.press('+');await page.keyboard.press('+');const w1=await w();await page.keyboard.press('-');const w2=await w();
   return {pass:v==='release'?w1===w0&&w2===w0:w1<w0&&w2>w1&&w2<w0,detail:`view width ${Math.round(w0)} → ${Math.round(w1)} after ++ → ${Math.round(w2)} after −`};}},
 {id:12,name:'Esc clears the selection',
  steps:'Click the search box, type _FLASH, click the result, click the words "Connected pads", then press Esc.',
  release:'Nothing happens: U5 pin 11 stays selected.',
  branch:'The selection clears: the panel says "No connection selected." and Clear selection is greyed out.',
  async run(page,v){await search(page,'_FLASH');await page.locator('#searchResults button[data-dot]').first().click();await sleep(150);await clickHeading(page);await page.keyboard.press('Escape');await sleep(150);
   const s=await selected(page),pads=(await page.locator('#connectedPads').innerText()).trim(),dis=await page.locator('#clearTrace').isDisabled();
   return {pass:v==='release'?s===FLASH:s===null&&/No connection selected/.test(pads)&&dis,detail:`selected ${s}; panel "${pads.slice(0,40)}"; Clear selection disabled ${dis}`};}},
 {id:13,name:'/ goes to the search box',
  steps:'Click the search box, type CN15, click the first result, click the words "Connected pads", then press /.',
  release:'In Chromium, nothing happens. In Firefox, / opens the browser\'s Quick Find bar at the bottom of the window instead.',
  branch:'The cursor goes to the search box with CN15 already selected, and the results reopen. No "/" is typed, and Firefox\'s Quick Find bar does not open.',
  yourCheck:true,
  async run(page,v){await search(page,'CN15');await page.locator('#searchResults button[data-dot]').first().click();await sleep(150);await clickHeading(page);await page.keyboard.press('/');await sleep(150);
   const cur=await inSearch(page),text=await page.locator('#search').inputValue(),sel=await page.evaluate(()=>{const i=document.getElementById('search');return i.selectionStart===0&&i.selectionEnd===i.value.length;}),open=await resultsOpen(page);
   return {pass:v==='release'?!cur&&text==='CN15':cur&&text==='CN15'&&sel&&open,detail:`cursor in search box ${cur}; text "${text}"; all selected ${sel}; results open ${open}`};}},
 {id:14,name:'? shows the keyboard shortcuts',
  steps:'Press F5. Click the words "Connected pads", then press ? (Shift + /).',
  release:'Nothing happens.',
  branch:'A "Keyboard shortcuts" panel opens over a darkened page. Under Board it lists Space, F, +, −, Esc, / and ?; under Search box it lists ↑ ↓, Enter and Esc. The cursor is on its close (×) button.',
  async run(page,v){await clickHeading(page);await page.keyboard.press('Shift+Slash');await sleep(150);const open=await dialogOpen(page);if(v==='release')return {pass:!open,detail:`panel open ${open}`};
   const board=await page.locator('#shortcutsBoard tr td:first-child').allInnerTexts(),srch=await page.locator('#shortcutsSearch tr td:first-child').allInnerTexts(),f=await focusId(page);
   return {pass:open&&board.join('|')==='Space|F|+|−|Esc|/|?'&&srch.join('|')==='↑ ↓|Enter|Esc'&&f==='shortcutsClose',detail:`panel open ${open}; board keys ${board.join(' ')}; search keys ${srch.join(', ')}; focus #${f}`};}},
 {id:15,name:'Settings → Keyboard shortcuts, closed with Esc',
  steps:'Click the search box, type _FLASH, click the result. Open Settings (the gear button). Click "Keyboard shortcuts", then press Esc.',
  release:'There is no Settings menu (v0.17.02 has README and Changelog links in the header instead), so there is nothing to open.',
  branch:'The Settings menu has a "Keyboard shortcuts ?" item. It closes the menu and opens the panel. Esc closes the panel, the Settings button gets the keyboard focus ring, and U5 pin 11 is still selected.',
  async run(page,v){await search(page,'_FLASH');await page.locator('#searchResults button[data-dot]').first().click();await sleep(150);if(v!=='release')await page.locator('#settingsToggle').click();if(v==='release'){const menu=await hasSettings(page);return {pass:!menu&&await page.locator('#openShortcuts').count()===0,detail:`Settings menu present ${menu}`};}
   await page.locator('#openShortcuts').click();await sleep(100);const open=await dialogOpen(page),menuHidden=await page.locator('#settingsMenu').isHidden();await page.keyboard.press('Escape');await sleep(100);const closed=!await dialogOpen(page),f=await focusId(page),s=await selected(page);
   return {pass:open&&menuHidden&&closed&&f==='settingsToggle'&&s===FLASH,detail:`panel opened ${open}; menu closed ${menuHidden}; Esc closed panel ${closed}; focus #${f}; selected ${s}`};}},
 {id:16,name:'The panel closes with × and with a click outside',
  steps:'Press F5. Click the words "Connected pads", press ?, then click the × button. Press ? again, then click the darkened page outside the panel (for example bottom left).',
  release:'Nothing opens.',
  branch:'The × button closes the panel. The second time, the click outside closes it.',
  async run(page,v){await clickHeading(page);await page.keyboard.press('Shift+Slash');await sleep(100);const o1=await dialogOpen(page);if(v==='release')return {pass:!o1,detail:`panel open ${o1}`};
   await page.locator('#shortcutsClose').click();const c1=!await dialogOpen(page);await page.keyboard.press('Shift+Slash');await sleep(100);const o2=await dialogOpen(page);await page.mouse.click(10,890);await sleep(100);const c2=!await dialogOpen(page);
   return {pass:o1&&c1&&o2&&c2,detail:`opened ${o1}, × closed ${c1}; opened ${o2}, outside click closed ${c2}`};}},
 {id:17,name:'Tooltips and the search box name their keys',
  steps:'Rest the pointer on Fit board, Zoom in, Zoom out, the side button and Clear selection, and read each tooltip. Read the empty search box\'s grey text.',
  release:'The buttons are labelled with words (Fit board, Zoom +, Zoom −, Top, Bottom) and have no tooltips; the search box says "Search components, pin functions or net IDs…".',
  branch:'"Fit board (F)", "Zoom in (+)", "Zoom out (−)", "Top view (switch side: Space)", "Clear selection (Esc)"; "Search components, pins or nets… (/)".',
  async run(page,v){const t=await page.evaluate(()=>['fit','zoomIn','zoomOut',document.getElementById('sideToggle')?'sideToggle':'front','clearTrace'].map(id=>document.getElementById(id).title)),ph=await page.locator('#search').getAttribute('placeholder');
   const want=v==='release'?[['','','','',''],'Search components, pin functions or net IDs…']:[['Fit board (F)','Zoom in (+)','Zoom out (−)','Top view (switch side: Space)','Clear selection (Esc)'],'Search components, pins or nets… (/)'];
   return {pass:t.join('|')===want[0].join('|')&&ph===want[1],detail:`tooltips "${t.join('", "')}"; placeholder "${ph}"`};}},
 {id:18,name:'A focused button: F works, Space presses the button',
  steps:'Press F5. Click the Zoom in button (Zoom + in v0.17.02) once, so that it keeps the focus, press F, then press Space.',
  release:'F does nothing (the board stays zoomed in). Space presses Zoom in again, zooming in one more step; the side does not change.',
  branch:'F fits the board. Space then presses Zoom in, zooming in one step; the side does not change.',
  yourCheck:true,
  async run(page,v){await page.locator('#fit').click();const fitted=await viewBox(page);await page.locator('#zoomIn').click();const zoomed=await viewBox(page);await page.keyboard.press('f');await sleep(100);const afterF=await viewBox(page);await page.keyboard.press('Space');await sleep(150);const afterSpace=await viewBox(page),sd=await side(page),w=s=>Number(s.split(/\s+/)[2]);
   return {pass:(v==='release'?afterF===zoomed:afterF===fitted)&&w(afterSpace)<w(afterF)&&sd==='TOP',detail:`after F ${afterF===fitted?'fitted':afterF===zoomed?'still zoomed':afterF}; Space zoomed in ${w(afterSpace)<w(afterF)}; side ${sd}`};}},
 {id:19,name:'A drop-down menu with focus: no shortcuts',
  steps:'Press F5. Click Zoom in (Zoom + in v0.17.02), then click the PCB colour menu and press Esc to close its list, then press F.',
  release:'Nothing happens to the board; the colour stays Green.',
  branch:'The same as the release: F does not fit the board while the colour menu has the focus.',
  async run(page){await page.locator('#zoomIn').click();const zoomed=await viewBox(page);await page.locator('#pcbColour').click();await page.keyboard.press('Escape');await page.keyboard.press('f');await sleep(100);const after=await viewBox(page),c=await page.locator('#pcbColour').inputValue();
   return {pass:after===zoomed&&c==='green',detail:`board unchanged ${after===zoomed}; colour ${c}`};}},
 {id:20,name:'Esc in the Settings menu only closes the menu',
  steps:'Click the search box, type _FLASH, click the result. Open Settings, then press Esc.',
  release:'There is no Settings menu in v0.17.02. Press Esc anyway: U5 pin 11 stays selected (Esc does nothing there).',
  branch:'Esc closes the Settings menu and does not clear the selection: U5 pin 11 stays selected.',
  async run(page,v){await search(page,'_FLASH');await page.locator('#searchResults button[data-dot]').first().click();await sleep(150);if(v==='release'&&!await hasSettings(page)){await page.keyboard.press('Escape');await sleep(100);const s=await selected(page);return {pass:s===FLASH,detail:`no Settings menu; after Esc selected ${s}`};}await page.locator('#settingsToggle').click();await page.keyboard.press('Escape');await sleep(100);const hidden=await page.locator('#settingsMenu').isHidden(),s=await selected(page);
   return {pass:hidden&&s===FLASH,detail:`menu closed ${hidden}; selected ${s}`};}},
 {id:21,name:'Another board: Amiga 500 Rev 8A',
  steps:'Choose Amiga 500 — Rev 8A in the board menu. Click the words "Connected pads", press Space, then click Zoom in and "Connected pads" again and press F.',
  release:'Nothing happens to the board.',
  branch:'Space shows the A500 bottom side; F fits the board.',
  async run(page,v){await switchBoard(page,'a500-rev8a');await page.locator('#fit').click();const fitted=await viewBox(page);await clickHeading(page);const s0=await side(page);await page.keyboard.press('Space');await sleep(200);const s1=await side(page);await page.locator('#zoomIn').click();const zoomed=await viewBox(page);await clickHeading(page);await page.keyboard.press('f');await sleep(150);const after=await viewBox(page);
   return {pass:v==='release'?s1===s0&&after===zoomed:s0!==s1&&s1==='BOT'&&after===fitted,detail:`side ${s0} → ${s1}; after F ${after===fitted?'fitted':'not fitted'}`};}},
 {id:22,name:'Appearance of the highlight and the panel',manual:true,yourCheck:true,
  steps:'Search CN15 and press ↓ a few times; open Settings; press ? on the board.',
  release:'No highlight, menu item or panel.',
  branch:'The highlighted result is clear and readable, with a green bar on its left. The Settings item shows a small ? key. The shortcuts panel is readable, matches the app\'s dark style, and its × button has a visible focus ring.'},
 {id:23,name:'Tablet or touch screen',manual:true,yourCheck:true,
  steps:'On a tablet: search, tap a result, use the toolbar buttons, then open Settings → Keyboard shortcuts and close it with × and by tapping outside it.',
  release:'Search and the toolbar work by touch. No Keyboard shortcuts item.',
  branch:'Search and the toolbar work exactly as in the release. The Keyboard shortcuts panel opens, fits the screen, and closes with × and by tapping outside it.'},
];

async function walk(browserName,version,root){
 const browser=await playwright[browserName].launch({headless:true});const browserVersion=browser.version();const results=[];
 try{
  for(const check of checks){
   if(check.manual){results.push({id:check.id,version,browser:browserName,browserVersion,result:'Not automatable',detail:'Needs judgement or a touch screen'});continue;}
   const ctx=await browser.newContext({viewport:{width:1440,height:900}});const page=await ctx.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   let r;
   try{
    await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);
    r=await check.run(page,version);
    if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};
   }catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
   finally{await ctx.close();}
   results.push({id:check.id,version,browser:browserName,browserVersion,result:r.pass?'Pass':'Fail',detail:r.detail});
  }
 }finally{await browser.close();}
 return results;
}

(async()=>{
 const all=[];for(const b of browsers)for(const [version,root] of Object.entries(versions))all.push(...await walk(b,version,root));
 for(const r of all)console.log(`check ${r.id} ${r.version} ${r.browser} ${r.browserVersion} ${r.result} — ${r.detail}`);
 const failures=all.filter(r=>r.result==='Fail').length;console.log(`${all.length} results, ${failures} failed${control?' (control run: the release is in the branch slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck,manual})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck),manual:Boolean(manual)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,versions,checks:sheet,results:all},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(e=>{console.error(e.stack||e);process.exitCode=1;});
