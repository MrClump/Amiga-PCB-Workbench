'use strict';
// Issue #283 manual test sheet walk: continuity tests, Show verified and the list of tests. It follows each check of the
// owner's sheet on the latest release and on the new version, each in a fresh browser opened from disk, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says. The sheet's
// Automated columns are filled from this output, never by judgement. --json=<file> writes the sheet's wording with them.
//
// Usage: node docs/testing/issue_283_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only;
// it emulates the tablet. Two run at a time.
const fs=require('node:fs');const path=require('node:path');
const {chromium}=require('playwright');
const h=require('./guided_test_helpers.js');
const {waitForApp,preferencesSaved}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
const only=(process.argv.find(a=>a.startsWith('--only='))||'').slice(7);
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_283_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};

const NONE='The toolbar has no orange folder in this version, so this cannot be done.';
const BOARD_STEP='Choose Amiga 600 — Rev 2A in the board menu.';
const NEW=name=>`${BOARD_STEP} Click the orange folder, then the folder with a plus, type ${name} and press Enter.`;
const PIN=(pin,signal)=>`In the search box, type CN9 and choose Top beside pin ${pin}, ${signal}.`;
const START=`${PIN(3,'RED')} Click Test this net.`;
const PASS_RED=`${START} Press P twice, then Enter.`;                       // both other pads pass, then save
const FAIL_GREEN=`${PIN(4,'GREEN')} Click Test this net. Press X once and P once, then Enter.`;
const CONSOLE='Press F12, open the Console tab (in Firefox type allow pasting first), paste this line and press Enter:';
const CHANGED_DATA="PCBStorage.getAll('verifiedTraces').then(a=>Promise.all(a.map(t=>PCBStorage.put('verifiedTraces',{...t,netFingerprint:'1-0000000000000000'}))))";

const words=async(page,selector)=>(await page.locator(selector).innerText()).replace(/\s+/g,' ').trim();
const project=(page,name)=>h.project(page,name);
async function pin(page,number){
 await page.locator('#search').fill('CN9');await page.locator('.search-row').filter({hasText:new RegExp(`^CN9 · pin ${number}(?!\\d)`)}).first().locator('.search-side',{hasText:'Top'}).click();await h.settle(page);
}
const start=async(page,number)=>{await pin(page,number);await h.begin(page);};
const keys=async(page,...names)=>{for(const name of names)await h.key(page,name);};
const saveKey=async page=>{await page.keyboard.press('Enter');await h.saved(page);await page.locator('.test-box').waitFor({state:'hidden'});await h.settle(page);};
const passRed=async page=>{await start(page,3);await keys(page,'p','p');await saveKey(page);};
const failGreen=async page=>{await start(page,4);await keys(page,'x','p');await saveKey(page);};
const tab=page=>page.locator('#projectTab').click();
const tests=page=>page.locator('.test-list .test-item');
const legend=page=>words(page,'.verified-tools').then(t=>t.replace(/× ?/,''));
const reload=async page=>{await page.reload({waitUntil:'load'});await waitForApp(page,90000);};
const card=(page,name)=>tests(page).filter({hasText:name});

const absent=async page=>{const n=await page.locator('#projects').count();return {pass:!n,detail:`orange folder buttons in the toolbar: ${n}`};};
const check=(yourCheck,name,steps,expected,run,more={})=>({name,yourCheck,steps,release:NONE,branch:expected,run:(app,version)=>version==='release'?absent(app.page):run(app),...more});
const TABLET={options:{viewport:{width:1180,height:820},hasTouch:true,isMobile:true}};

const checks=[
 check(true,'How a test looks',`${NEW('Looks')} ${START}`,'A black HOLD probe is on CN9 pin 3 and a red TOUCH probe on E260R pin 2, each with a label. The panel has Pass, Fail and Skip. All of it is clear and easy to read.',
  async({page})=>{await project(page,'Looks');await start(page,3);const t=await words(page,'#testPanel');return {pass:/HOLDKeep one probe on CN9 pin 3 \(RED\).*TOUCHNow touch the other probe to E260R pin 2 \(OUT\)/.test(t)&&/Pass.*Fail.*Skip/.test(t),detail:t+' How it looks is not checked.'};}),
 check(true,'How Show verified and the coloured cards look',`${NEW('Colours')} ${PASS_RED} ${FAIL_GREEN} Click Select several traces in the toolbar. ${PIN(3,'RED')} ${PIN(4,'GREEN')} Zoom out to see the pads. In Settings, choose the black and then the white PCB colour.`,
  'The board is dimmed with the verified copper in bright green, the failed pad has a red square with a cross, and it says 2 verified, 1 failed. The card for pin 3 is green and the card for pin 4 is red. All three board colours look right and the card text is readable.',
  async({page})=>{await project(page,'Colours');await passRed(page);await failGreen(page);await page.locator('#multiSelect').click();await pin(page,3);await pin(page,4);const colours=await page.locator('.trace-card:not(.trace-card-clear)').evaluateAll(a=>a.map(c=>c.innerText.match(/pin \d+/)[0]+' '+(c.dataset.result||'')).sort());const l=await legend(page);
   return {pass:colours.join()==='pin 3 pass,pin 4 fail'&&l==='2 verified 1 failed',detail:`cards: ${colours.join(', ')}; ${l}. How they look is not checked.`};}),
 check(true,'Tablet',`On your tablet: ${NEW('Tablet')} ${PIN(3,'RED')} Tap Test this net, tap Pass twice, then tap Save test. Tap the Project tab, then tap the test's card.`,
  'The test fits the screen and the buttons are easy to tap. After saving, the card for RED shows on the Project tab, and tapping it shows its icons.',
  async({page})=>{await project(page,'Tablet');await pin(page,3);await page.locator('#testBegin').tap();await h.settle(page);for(let i=0;i<2;i++){await page.locator('.test-box').getByRole('button',{name:/Pass/}).first().tap();await h.settle(page);}await page.locator('#testSave').tap();await h.saved(page);await h.settle(page);await page.locator('#projectTab').tap();await card(page,'RED').tap({position:{x:6,y:6}});await card(page,'RED').locator('.test-info').waitFor();
   const icons=await card(page,'RED').locator('.test-actions button').count();return {pass:icons===3,detail:`saved; ${icons} icons on the card. An emulated tablet; the look and the tap size are not checked.`};},TABLET),

 check(false,'Test a net and save it',`${NEW('Pass')} ${PASS_RED}`,'The panel says ✓ Whole net verified and the message Saved. The whole net passed. shows. The Project tab lists RED, Whole net, 3 pads, and the board says 1 verified.',
  async({page})=>{await project(page,'Pass');await start(page,3);await keys(page,'p','p');await page.keyboard.press('Enter');await h.message(page,'Saved. The whole net passed.');await h.saved(page);const chip=await words(page,'#testPanel').catch(()=>'');const info=await words(page,'#connectionBody');await tab(page);const list=await words(page,'.test-list');const l=await legend(page);
   return {pass:/Whole net verified/.test(info)&&/RED Whole net, 3 pads/.test(list)&&l==='1 verified',detail:`${list}; ${l}`};}),
 check(false,'A failed pad',`${NEW('Fail')} ${FAIL_GREEN} Click the Project tab.`,'The list has a passed test and a failed test for GREEN, the failed one with a red square and a cross, and the board says 1 failed.',
  async({page})=>{await project(page,'Fail');await failGreen(page);await tab(page);const marks=await tests(page).evaluateAll(a=>a.map(c=>c.querySelector('.result-mark').title+' '+c.querySelector('.test-item-name').textContent));const l=await legend(page);
   return {pass:marks.includes('Fail GREEN')&&/1 failed/.test(l),detail:`${marks.join('; ')}; ${l}`};}),
 check(false,'The U key takes a result back',`${NEW('Undo')} ${START} Press P, then U.`,'After P the panel says 2 of 3 pads; after U it says 1 of 3 pads again, and the red probe is back on the same pad.',
  async({page})=>{await project(page,'Undo');await start(page,3);const first=await h.next(page),a=await h.progress(page);await h.key(page,'p');const b=await h.progress(page);await h.key(page,'u');const c=await h.progress(page),again=await h.next(page);
   return {pass:/^1 of 3/.test(a)&&/^2 of 3/.test(b)&&/^1 of 3/.test(c)&&first===again,detail:`${a}; ${b}; ${c}; ${first} then ${again}`};}),
 check(false,'An open test is kept over a reload',`${NEW('Reload')} ${START} Press P. Press F5.`,'The test is still open, showing 2 of 3 pads.',
  async({page})=>{await project(page,'Reload');await start(page,3);await h.key(page,'p');await h.saved(page);await reload(page);await page.locator('.test-box').waitFor();const p=await h.progress(page);return {pass:/^2 of 3/.test(p),detail:p};}),
 check(false,'Ground is tested one part at a time',`${NEW('Ground')} In the search box, type E260C and choose the button beside pin 2. Click Test E260C’s ground pins. Press P.`,'The black probe goes on MT5 pin 1, the red one on E260C pin 2. After P it says E260C’s ground pins are done.',
  async({page})=>{await project(page,'Ground');await page.locator('#search').fill('E260C');await page.locator('.search-row').filter({hasText:/^E260C · pin 2(?!\d)/}).first().locator('.search-side').first().click();await h.settle(page);const label=await page.locator('#testBegin').textContent();await h.begin(page);const a=await words(page,'#testPanel');await h.key(page,'p');const b=await words(page,'#testPanel');
   return {pass:label==='Test E260C’s ground pins'&&/HOLDKeep one probe on MT5 pin 1/.test(a)&&/TOUCHNow touch the other probe to E260C pin 2/.test(a)&&/E260C’s ground pins are done/.test(b),detail:`${label}; ${b}`};}),
 check(false,'Verified Ground and Power',`${NEW('Points')} Click the Project tab, then the lightning icon.`,'It lists Ground (4) with MT5, MT6, MT7 and a via by U45, and +5 V (0) with None yet.',
  async({page})=>{await project(page,'Points');await tab(page);await page.locator('#project-power').click();const t=await words(page,'#projectBody');return {pass:/Ground \(4\).*MT5.*MT6.*MT7.*U45.*\+5 V \(0\).*None yet/.test(t),detail:t};}),
 check(false,'Show verified stays off after a reload',`${NEW('Off')} ${PASS_RED} Turn Show verified off in the strip. Press F5.`,'The switch is still off and the board is at full brightness.',
  async({page})=>{await project(page,'Off');await passRed(page);await page.locator('#showVerified').uncheck();await preferencesSaved(page,{showVerified:false});await reload(page);await page.locator('#showVerified').waitFor({state:'attached'});const on=await page.locator('#showVerified').isChecked();return {pass:!on,detail:`switch on: ${on}`};}),
 check(false,'The counts filter the list',`${NEW('Filter')} ${PASS_RED} ${FAIL_GREEN} Click the Project tab, click 1 failed, then click the cross beside the counts.`,'With 1 failed pressed only the failed GREEN test is listed; the cross shows all three again.',
  async({page})=>{await project(page,'Filter');await passRed(page);await failGreen(page);await tab(page);await page.locator('.test-chips button',{hasText:'1 failed'}).click();const a=await tests(page).evaluateAll(x=>x.map(c=>c.querySelector('.test-item-name').textContent));await page.locator('.test-chips .backup-icon').click();const b=await tests(page).count();return {pass:a.join()==='GREEN'&&b===3,detail:`filtered: ${a.join(', ')}; after the cross: ${b}`};}),
 check(false,'Rename and withdraw a test',`${NEW('Edit')} ${PASS_RED} Click the Project tab. Click the pencil beside RED, type Video red and press Enter. Click the card, then the bin, then Withdraw in the card.`,'The name changes to Video red. Withdrawing asks first, then the card goes and the message says It stays in the history.',
  async({page})=>{await project(page,'Edit');await passRed(page);await tab(page);await card(page,'RED').hover({position:{x:6,y:6}});await page.getByRole('button',{name:/^Rename/}).first().click();await page.locator('.test-item input').fill('Video red');await page.keyboard.press('Enter');await h.settle(page);const renamed=await card(page,'Video red').count();await card(page,'Video red').click({position:{x:6,y:6}});await page.getByRole('button',{name:'Withdraw this test'}).click();const ask=await words(page,'.test-list');await page.getByRole('button',{name:'Withdraw this test'}).click();await h.message(page,'It stays in the history');const left=await tests(page).count();
   return {pass:renamed===1&&/Withdraw this test\?/.test(ask)&&left===0,detail:`renamed: ${renamed}; asked first: ${/Withdraw this test\?/.test(ask)}; cards left: ${left}`};}),
 check(false,'Test it again from the list',`${NEW('Again')} ${PASS_RED} Click the Project tab, click the RED card, then the test again icon (the continuity symbol). Press P twice, then Enter.`,'The test opens in Connection details, and after saving you are back on the Project tab.',
  async({page})=>{await project(page,'Again');await passRed(page);await tab(page);await card(page,'RED').click({position:{x:6,y:6}});await card(page,'RED').getByRole('button',{name:'Test it again'}).click();await h.settle(page);const open=await page.locator('#testPanel').isVisible();await keys(page,'p','p');await page.keyboard.press('Enter');await h.saved(page);await page.locator('.test-list').waitFor();return {pass:open&&await page.locator('#projectBody').isVisible(),detail:`test opened: ${open}; on the Project tab after saving`};}),
 check(false,'History',`${NEW('History')} ${PASS_RED} ${FAIL_GREEN} Click the Project tab, then the clock icon.`,'The history lists GREEN (1 failed, 1 passed) above RED, with Project created at the bottom.',
  async({page})=>{await project(page,'History');await passRed(page);await failGreen(page);await tab(page);await page.locator('#project-history').click();const t=(await page.locator('.history-line').allInnerTexts()).map(s=>s.replace(/\s+/g,' '));const g=t.findIndex(x=>/GREEN · 1 failed, 1 passed/.test(x)),d=t.findIndex(x=>/RED/.test(x));return {pass:g>=0&&d>g&&/Project created/.test(t.at(-1)),detail:t.join(' | ')};}),
 check(false,'A test whose board data changed',`${NEW('Retest')} ${PASS_RED} ${CONSOLE} ${CHANGED_DATA} Close the console and press F5. Click the Project tab.`,'The card has an amber square, the counts say 1 to retest, and nothing is shown in green.',
  async({page})=>{await project(page,'Retest');await passRed(page);await page.evaluate(CHANGED_DATA);await reload(page);await page.locator('.project-name b').waitFor();await tab(page);const chips=await words(page,'.test-list>.test-chips'),mark=await tests(page).first().locator('.result-mark').getAttribute('title'),l=await legend(page).catch(()=>'');return {pass:/1 to retest/.test(chips)&&mark==='Retest'&&/0 verified/.test(chips),detail:`${chips}; square: ${mark}; ${l}`};}),
 {name:'The pin and continuity buttons stay 5 seconds',yourCheck:false,steps:`${BOARD_STEP} ${PIN(3,'RED')} Then click any other pad of CN9 on the board itself and watch the pin beside it for 4 seconds.`,release:'The pin beside the pad has gone after about 3 seconds.',branch:'The pin is still there after 4 seconds, and goes after about 5.',
  run:async({page},version)=>{await h.select(page,await page.evaluate(()=>BOARD.pads.find(p=>p.name==='CN9'&&String(p.pinNumber??p.pin)==='3')?.id||BOARD.pads.find(p=>p.name==='CN9').id));await page.locator('#search').fill('');const id=await page.evaluate(()=>selectedDot);await page.evaluate(()=>clearTrace());await h.clickPad(page,id);await page.waitForTimeout(3600);const at4=await page.locator('#tracePin').isVisible();await page.waitForTimeout(1800);const at6=await page.locator('#tracePin').isVisible();return {pass:version==='release'?!at4:at4&&!at6,detail:`about 4 s: ${at4?'shown':'gone'}; about 6 s: ${at6?'shown':'gone'}`};}},
 {name:'The Settings button icon',yourCheck:false,steps:`${BOARD_STEP} Look at the last button in the toolbar, then click it.`,release:'It is a cog, and it opens the Settings menu.',branch:'It is three horizontal lines, and it opens the Settings menu.',
  run:async({page},version)=>{const d=await page.locator('#settingsToggle svg path').first().getAttribute('d'),lines=d==='M4 7h16M4 12h16M4 17h16';await page.locator('#settingsToggle').click();const open=await page.locator('#settingsMenu').isVisible();return {pass:open&&lines===(version==='branch'),detail:`icon: ${lines?'three lines':'cog'}; menu opens: ${open}`};}},
 {name:'With no project, selecting a pin is as before',yourCheck:false,same:true,steps:`${BOARD_STEP} With no project open, type CN16 in the search box and choose pin 35 on the top.`,release:'Connection details lists the pads connected to CN16 pin 35.',branch:'The same list of pads as in the release, with no Project tab and no coloured card.',
  run:async({page},version)=>{await page.locator('#search').fill('CN16');if(version==='release')await page.locator('#search').press('End').then(()=>page.locator('button.result').filter({hasText:/CN16 · TOP · pin 35(?!\d)/}).click());else await page.locator('.search-row').filter({hasText:/^CN16 · pin 35(?!\d)/}).first().locator('.search-side',{hasText:'Top'}).click();await h.settle(page);
   const rows=await page.locator('#connectedPads tbody tr').evaluateAll(a=>a.map(r=>[...r.cells].slice(0,2).map(c=>c.textContent.trim()).join(' ')).sort()),tabs=await page.locator('#projectTab').isVisible().catch(()=>false),coloured=await page.locator('.trace-card[data-result]').count();
   return {pass:rows.length>0&&!tabs&&!coloured,pads:rows,detail:`pads: ${rows.join(', ')}; Project tab: ${tabs}; coloured cards: ${coloured}`};}}
];

async function walk(browser,version,item){
 const at=await h.openPage(browser,versions[version],'a600-rev2a',item.options||{});
 try{const got=await item.run(at,version);if(at.errors.length)return {pass:false,detail:'page errors: '+at.errors.join('; ')};return got;}
 catch(error){return {pass:false,detail:String(error.message).split('\n')[0]};}
 finally{await at.context.close();}
}
(async()=>{
 const browser=await chromium.launch(),out=checks.map((c,n)=>({n:n+1,name:c.name,yourCheck:c.yourCheck?'Needed':'Not needed',steps:c.steps,release:c.release,branch:c.branch}));
 const jobs=checks.flatMap((c,n)=>['release','branch'].map(v=>({c,n,v}))).filter(j=>!only||only.split(',').includes(String(j.n+1)));
 let next=0;await Promise.all([0,1].map(async()=>{while(next<jobs.length){const j=jobs[next++];out[j.n][j.v+'Result']=await walk(browser,j.v,j.c);}}));
 const version=browser.version();await browser.close();
 for(const [n,c] of checks.entries())if(c.same){const a=out[n].releaseResult,b=out[n].branchResult;if(a&&b&&JSON.stringify(a.pads)!==JSON.stringify(b.pads)){b.pass=false;b.detail+=' Differs from the release.';}}
 for(const r of out)for(const v of ['release','branch'])if(r[v+'Result'])console.log(r.n,v,r[v+'Result'].pass?'PASS':'FAIL',r[v+'Result'].detail.slice(0,260));
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({chromium:version,date:new Date().toISOString().slice(0,10),control,checks:out},null,1));
})().catch(error=>{console.error(error);process.exit(1);});
