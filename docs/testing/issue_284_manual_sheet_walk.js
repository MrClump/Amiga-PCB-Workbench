'use strict';
// Issue #284 manual test sheet walk: faults, repairs, component statuses and notes, testing the pins of an IC, the
// project report, the green tooltip and phones. It follows each check of the owner's sheet on the latest release and on
// the new version, each in a fresh browser opened from disk, and prints one result per check and version. A pass means
// that version did what the sheet's expected column for it says. The sheet's Automated columns are filled from this
// output, never by judgement. --json=<file> writes the sheet's wording with them.
//
// Usage: node docs/testing/issue_284_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=<file>] [--control]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell the versions apart. Chromium only;
// it emulates the phone and the tablet. Two run at a time.
const fs=require('node:fs');const path=require('node:path');
const {chromium}=require('playwright');
const h=require('./guided_test_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
const only=(process.argv.find(a=>a.startsWith('--only='))||'').slice(7);
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_284_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};

const BOARD_STEP='Choose Amiga 600 — Rev 2A in the board menu.';
const NEW=name=>`${BOARD_STEP} Click the orange folder, then the folder with a plus, type ${name} and press Enter.`;
const TAB=(title)=>`Click the Project tab, then the ${title} button (its tooltip names it).`;
const OPEN_IC=`${TAB('Components')} Click Test the pins of an IC, type U15 and click U15.`;
const NONE='The toolbar has no orange folder in this version, so this cannot be done.';

const flat=s=>s.replace(/\s+/g,' ').trim();
const words=async(page,selector)=>flat(await page.locator(selector).first().innerText());
const win=page=>page.locator('#projectsDialog');
const press=(page,name)=>win(page).getByRole('button',{name,exact:true}).click();
const closed=page=>win(page).waitFor({state:'hidden'});
const inTab=(page,name)=>page.locator('#projectBody').getByRole('button',{name,exact:true}).click();
const choose=async(page,label,text)=>{const select=win(page).locator('label',{hasText:label}).locator('select');const value=await select.locator('option').evaluateAll((all,text)=>all.find(o=>o.text===text||o.text.startsWith(text+' '))?.value,text);await select.selectOption(value);};
const section=async(page,name)=>{await page.locator('#projectTab').click();await page.locator('#project-'+name).click();await h.settle(page);};
const cards=async(page,name)=>flat((await page.locator(`#project-${name}-section .record-item`).allInnerTexts()).join(' | '));
async function fault(page,where='U15'){await section(page,'repairs');await inTab(page,'Add a fault');await win(page).locator('[role=combobox]').fill(where);await win(page).locator('textarea').fill('No beep');await page.keyboard.press('Tab');await press(page,'Add fault');await closed(page);await h.saved(page);}
async function status(page,part,condition){await section(page,'parts');await inTab(page,'Set a component\u2019s status');await choose(page,'Component',part);await choose(page,'Condition',condition);await press(page,'Save');await closed(page);await h.saved(page);}
async function note(page,text){await section(page,'notes');await inTab(page,'Add a note');await win(page).locator('textarea').fill(text);await press(page,'Add note');await closed(page);await h.saved(page);}
async function openIc(page){await section(page,'parts');await inTab(page,'Test the pins of an IC');await page.getByLabel('Search the ICs').fill('U15');await page.locator('.ic-choice[data-key="U15"]').click();await page.locator('.ic-box').waitFor();await h.settle(page);}
const nextPin=page=>page.locator('.ic-body .is-primary');
async function startPins(page){await openIc(page);await nextPin(page).click();await page.locator('.test-box').waitFor();await h.settle(page);}
const answer=async(page,key)=>{await h.key(page,key);await h.settle(page);await h.saved(page);};
async function testSome(page,keys=['p','p','x']){await startPins(page);for(const k of keys)await answer(page,k);await page.getByRole('button',{name:'Stop and save'}).click();await h.saved(page);await page.locator('.test-box').waitFor({state:'hidden'});await h.settle(page);}
const stored=(page,store)=>page.evaluate(store=>PCBStorage.getAll(store),store);
async function report(page){await page.locator('#projectTab').click();await page.locator('#projectReport').click();await page.locator('.report-preview .paper').waitFor();await h.settle(page);}
async function saveReport(page){
 await page.evaluate(()=>{window.showSaveFilePicker=undefined;});await report(page);
 const [download]=await Promise.all([page.waitForEvent('download'),press(page,'Save report')]);
 return fs.readFileSync(await download.path(),'utf8');
}

// The latest release has no repair projects at all.
const absent=async page=>{const n=await page.locator('#projects').count();return {pass:!n,detail:`orange folder buttons in the toolbar: ${n}`};};
const check=(yourCheck,name,steps,expected,run,more={})=>({name,yourCheck,steps,release:NONE,branch:expected,run:(app,version)=>version==='release'?absent(app.page):run(app),...more});
const PHONE={options:{viewport:{width:412,height:915},hasTouch:true,isMobile:true,userAgent:'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Mobile Safari/537.36'}};
const TABLET={options:{viewport:{width:1180,height:820},hasTouch:true,isMobile:true,userAgent:'Mozilla/5.0 (Linux; Android 14; SM-X700) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'}};

const checks=[
 check(true,'How testing the pins of an IC looks',`${NEW('Look')} ${OPEN_IC} Click Test the next pin. Press P twice and X once, then click Stop and save.`,
  'The list of pins, the filled pads, the probes and the tick and cross at U15 are clear and easy to read. Tested pins are marked in the list, with green or red on their pads.',
  async({page})=>{await h.project(page,'Look');await testSome(page);const t=await words(page,'.ic-box');return {pass:/pins verified/.test(t)&&/failed/i.test(t),detail:t.slice(0,160)+' How it looks is not checked.'};}),
 check(true,'The report in your own browser and printed',`${NEW('Report')} ${TAB('Faults and repairs')} Click Add a fault, type U15 and click Add fault. Click Create a report, then Save report. Open the saved file, then print it to PDF.`,
  'The file opens with no network, looks tidy on screen and in the print preview, and no text or table is cut off.',
  async({page})=>{await h.project(page,'Report');await fault(page);const html=await saveReport(page);return {pass:/Open faults/.test(html)&&/U15/.test(html)&&!/<script/i.test(html),detail:`saved ${Math.round(html.length/1024)} KB with no script. Looks and printing are not checked.`};}),
 check(true,'How records look on the board',`${NEW('Records')} ${TAB('Components')} Click Set a component’s status, choose U15, then Bad, and Save. Do the same for U21 with Suspect. Then click the U15 card.`,
  'U15 is outlined in red and U21 in amber, a count of each is at the foot of the board, and the outlines suit the board colour.',
  async({page})=>{await h.project(page,'Records');await status(page,'U15','Bad');await status(page,'U21','Suspect');const marks=await page.locator('#partMarks .part-mark').count(),legend=await words(page,'.part-legend');return {pass:marks>=2&&/1 suspect/i.test(legend)&&/1 bad/i.test(legend),detail:`${marks} outlines; ${legend}. How they look is not checked.`};}),
 check(true,'A phone has no projects',`On your phone, open the development site. Look at the toolbar, then open the Settings menu.`,
  'There is no orange folder, and the Settings menu says that repair projects need a computer, a tablet or your browser’s desktop site.',
  async({page})=>{const folder=await page.locator('#projects').isVisible();await page.locator('#settingsToggle').click();const note=await page.locator('#projectsNote').isVisible();return {pass:!folder&&note,detail:`folder shown: ${folder}; note shown: ${note}. An emulated phone, opened from disk.`};},PHONE),
 check(true,'Tablet',`On your tablet: ${NEW('Tablet')} ${OPEN_IC} Tap Test the next pin, tap Pass twice, then Stop and save.`,
  'The pin list and the buttons fit the screen and are easy to tap, and the two pins are marked as verified.',
  async({page})=>{await h.project(page,'Tablet');await openIc(page);await nextPin(page).tap();await page.locator('.test-box').waitFor();await h.settle(page);for(let i=0;i<2;i++){await page.locator('.test-box').getByRole('button',{name:/Pass/}).first().tap();await h.settle(page);await h.saved(page);}await page.getByRole('button',{name:'Stop and save'}).tap();await h.saved(page);await h.settle(page);const n=(await stored(page,'verifiedTraces')).length;return {pass:n>=2,detail:`${n} results saved. An emulated tablet; the look and the tap size are not checked.`};},TABLET),

 check(false,'Add a fault and record its repair',`${NEW('Fault')} ${TAB('Faults and repairs')} Click Add a fault, type U15, type No beep as the note and click Add fault. Click Record its repair, choose Wire link and click Add repair, then Done.`,
  'The fault’s card says Fixed, a Wire link card is listed under Repairs, and no test is added.',
  async({page})=>{await h.project(page,'Fault');await fault(page);await inTab(page,'Record its repair');await choose(page,'What you did','Wire link');await press(page,'Add repair');await press(page,'Done');await closed(page);await h.saved(page);const t=await cards(page,'repairs'),n=(await stored(page,'verifiedTraces')).length;return {pass:/Fixed/.test(t)&&/Wire link/.test(t)&&n===0,detail:`${t.slice(0,160)}; tests: ${n}`};}),
 check(false,'Add and change a note',`${NEW('Note')} ${TAB('Notes')} Click Add a note, type Recapped and click Add note. Click the pencil on the card, change the text to Recapped in May and click Save. Click the clock button.`,
  'The card shows the new text, and the history lists both the note and its change.',
  async({page})=>{await h.project(page,'Note');await note(page,'Recapped');await page.locator('#project-notes-section .record-item').getByRole('button',{name:/^Change/}).click();await win(page).locator('textarea').fill('Recapped in May');await press(page,'Save');await closed(page);await h.saved(page);const t=await cards(page,'notes');await section(page,'history');const lines=(await page.locator('.history-line').allInnerTexts()).map(flat);return {pass:/Recapped in May/.test(t)&&lines.filter(l=>/Recapped/.test(l)).length===2,detail:`${t}; ${lines.join(' / ').slice(0,200)}`};}),
 check(false,'Each answer at a pin is saved at once',`${NEW('Saved')} ${OPEN_IC} Click Test the next pin. Press P, then press F5.`,
  'After reloading, the project still holds that result: the list of pins shows it as verified.',
  async({page})=>{await h.project(page,'Saved');await startPins(page);await answer(page,'p');const a=(await stored(page,'verifiedTraces')).length;await page.reload({waitUntil:'load'});await require('./ui_helpers.js').waitForApp(page,90000);const b=(await stored(page,'verifiedTraces')).length;await openIc(page);const t=await words(page,'.ic-box');return {pass:a>0&&a===b&&/[1-9]\d* of \d+ pins verified/.test(t),detail:`${a} results before and ${b} after; ${t.slice(0,90)}`};}),
 check(false,'Skip and undo a pin',`${NEW('Skip')} ${OPEN_IC} Click Test the next pin. Click Skip pin, then press P, then U.`,
  'Skip pin moves to the next pin. After P and then U, that pin is being asked for again and its result is gone.',
  async({page})=>{await h.project(page,'Skip');await startPins(page);const run=page.locator('.test-run b'),a=await run.innerText();await page.locator('.test-box').getByRole('button',{name:'Skip pin'}).click();await h.settle(page);const b=await run.innerText();await answer(page,'p');await answer(page,'u');const c=await run.innerText(),n=(await stored(page,'verifiedTraces')).filter(t=>!t.withdrawnAt).length;return {pass:a!==b&&b===c&&n===0,detail:`${a} -> ${b} -> ${c}; results: ${n}`};}),
 check(false,'A tested IC is listed under Components',`${NEW('Listed')} ${OPEN_IC} Click Test the next pin, press P twice and X once, click Stop and save, then go back to Components.`,
  'U15 is listed with a date, how many pins are verified and how many failed.',
  async({page})=>{await h.project(page,'Listed');await testSome(page);await section(page,'parts');await page.locator('.ic-back,.back-link').first().click({timeout:1000}).catch(()=>page.locator('#projectBody').getByRole('button',{name:/Components/}).first().click());await h.settle(page);const t=await cards(page,'parts');return {pass:/U15/.test(t)&&/pins verified/.test(t)&&/1 failed/.test(t),detail:t};}),
 check(false,'Clear the results of an IC',`${NEW('Clear')} ${OPEN_IC} Click Test the next pin, press P twice, click Stop and save, then the bin at the top of the pin list and Clear results.`,
  'It asks first, saying how many results are deleted. Afterwards every pin of U15 is untested.',
  async({page})=>{await h.project(page,'Clear');await testSome(page,['p','p']);await page.locator('#pinClear').click();const ask=await words(page,'#projectsDialog');await press(page,'Clear results');await closed(page);await h.saved(page);const n=(await stored(page,'verifiedTraces')).length;return {pass:/deletes \d+ results?/.test(ask)&&n===0,detail:`${ask.slice(0,140)}; results left: ${n}`};}),
 check(false,'Transistors and diodes in the list',`${NEW('Parts')} ${TAB('Components')} Click Test the pins of an IC and type Q321, then D.`,
  'Q321 is listed. No diode with two pins is listed.',
  async({page})=>{await h.project(page,'Parts');await section(page,'parts');await inTab(page,'Test the pins of an IC');await page.getByLabel('Search the ICs').fill('Q321');const q=await page.locator('.ic-choice[data-key="Q321"]').count();const two=await page.evaluate(()=>PCBIcPins.create({board:BOARD,rules:PCBContinuity.create(BOARD),parts:PCBComponentParts.create(BOARD)}).all().filter(p=>/^D\d/.test(p.label)&&new Set(p.pads.map(id=>{const x=BOARD.pads.find(y=>y.id===id);return x.pinNumber??x.pin;})).size<3).length);return {pass:q===1&&two===0,detail:`Q321: ${q}; two-pin diodes listed: ${two}`};}),
 check(false,'Choose what goes in the report',`${NEW('Choose')} ${TAB('Notes')} Add the note Recapped. Click Create a report and untick Notes and History.`,
  'The preview shows the note, and no longer shows it when both are unticked.',
  async({page})=>{await h.project(page,'Choose');await note(page,'Recapped');await report(page);const a=/Recapped/.test(await words(page,'.report-preview .paper'));await win(page).getByRole('checkbox',{name:'Notes'}).uncheck();await win(page).getByRole('checkbox',{name:'History'}).uncheck();await h.settle(page);const b=/Recapped/.test(await words(page,'.report-preview .paper'));return {pass:a&&!b,detail:`shown: ${a}; after unticking: ${b}`};}),
 check(false,'A net that passed says so over its pads',`${NEW('Green')} In the search box, type CN9 and choose Top beside pin 3, RED. Click Test this net, press P twice, then Enter. Move the pointer over CN9 pin 3.`,
  'The label over the pad is green and says Net verified under the usual text.',
  async({page})=>{await h.project(page,'Green');await page.locator('#search').fill('CN9');await page.locator('.search-row').filter({hasText:/^CN9 · pin 3(?!\d)/}).first().locator('.search-side',{hasText:'Top'}).click();await h.settle(page);await h.begin(page);await h.key(page,'p');await h.key(page,'p');await page.keyboard.press('Enter');await h.saved(page);await page.locator('.test-box').waitFor({state:'hidden'});await h.settle(page);
   const id=await page.evaluate(async()=>(await PCBStorage.getAll('verifiedTraces'))[0].padIds[0]),at=await page.evaluate(id=>testArt.centre(id),id);await page.mouse.move(at.x,at.y,{steps:3});await page.locator('#padTooltip').waitFor({state:'visible'});const t=await words(page,'#padTooltip'),green=await page.locator('#padTooltip.is-verified').count();return {pass:/Net verified/.test(t)&&green===1,detail:t};}),
 {name:'With no project, selecting a pin is as before',yourCheck:false,same:true,steps:`${BOARD_STEP} With no project open, type CN16 in the search box and choose pin 35 on the top.`,release:'Connection details lists the pads connected to CN16 pin 35.',branch:'The same list of pads as in the release.',
  run:async({page},version)=>{await page.locator('#search').fill('CN16');if(!await page.locator('.search-row').count())await page.locator('#search').press('End').then(()=>page.locator('button.result').filter({hasText:/CN16 · TOP · pin 35(?!\d)/}).click());else await page.locator('.search-row').filter({hasText:/^CN16 · pin 35(?!\d)/}).first().locator('.search-side',{hasText:'Top'}).click();await h.settle(page);
   const rows=await page.locator('#connectedPads tbody tr').evaluateAll(a=>a.map(r=>[...r.cells].slice(0,2).map(c=>c.textContent.trim()).join(' ')).sort());return {pass:rows.length>0,pads:rows,detail:`pads: ${rows.join(', ')}`};}}
];
// The phone check differs: the release has no projects anywhere, and so no note about them.
Object.assign(checks[3],{release:'There is no orange folder, and the Settings menu has no note about projects.',run:async({page},version)=>{
 const folder=await page.locator('#projects').isVisible();await page.locator('#settingsToggle').click();const note=await page.locator('#projectsNote').isVisible();
 return {pass:!folder&&note===(version==='branch'),detail:`folder shown: ${folder}; note shown: ${note}. An emulated phone, opened from disk.`};}});

async function walk(browser,version,item){
let at;
 try{at=await h.openPage(browser,versions[version],'a600-rev2a',item.options||{});const got=await item.run(at,version);if(at.errors.length)return {pass:false,detail:'page errors: '+at.errors.join('; ')};return got;}
 catch(error){return {pass:false,detail:String(error.message).split('\n').slice(0,3).join(' ')};}
 finally{await at?.context.close();}
}
(async()=>{
 const browser=await chromium.launch(),out=checks.map((c,n)=>({n:n+1,name:c.name,yourCheck:c.yourCheck?'Needed':'Not needed',steps:c.steps,release:c.release,branch:c.branch}));
 const jobs=checks.flatMap((c,n)=>['release','branch'].map(v=>({c,n,v}))).filter(j=>!only||only.split(',').includes(String(j.n+1)));
 let next=0;await Promise.all([0,1].map(async()=>{while(next<jobs.length){const j=jobs[next++];out[j.n][j.v+'Result']=await walk(browser,j.v,j.c);}}));
 const version=browser.version();await browser.close();
 for(const [n,c] of checks.entries())if(c.same){const a=out[n].releaseResult,b=out[n].branchResult;if(a&&b&&JSON.stringify(a.pads)!==JSON.stringify(b.pads)){b.pass=false;b.detail+=' Differs from the release.';}}
 for(const r of out)for(const v of ['release','branch'])if(r[v+'Result'])console.log(r.n,v,r[v+'Result'].pass?'PASS':'FAIL',r[v+'Result'].detail.slice(0,230));
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({chromium:version,date:new Date().toISOString().slice(0,10),control,checks:out},null,1));
})().catch(error=>{console.error(error);process.exit(1);});
