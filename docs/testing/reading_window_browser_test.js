'use strict';
// Issue #164: the window that shows the data-quality report, the README and the changelog, in a real
// browser, with index.html opened from disk and the network off.
// - Every board with a report opens it from Settings and from a net's source-data note, at that net's
//   row. The Amiga 500, which has none, has no menu item for it.
// - The close cross, Esc and a click outside close the window. The view, selection, side and address are
//   unchanged, focus returns, and board shortcuts do nothing while the window is open.
// - Only one page shows at a time and it fills the window. Links to other sites open in a new tab; links
//   within the pages stay in the window.
const assert=require('node:assert/strict');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {boardContext,waitForApp,switchBoard,resizeWindow}=require('./ui_helpers.js');

const isOpen=page=>page.locator('#reportDialog').evaluate(d=>d.open);
const state=page=>page.evaluate(()=>JSON.stringify([testArt.viewText(),selectedDot,document.getElementById('sideToggle').dataset.side,location.href]));
// fixed wait: between two looks
const settled=async page=>{let last;for(let i=0;i<40;i++){const now=await state(page);if(now===last)return now;last=now;await page.waitForTimeout(150);}throw new Error('the view did not settle');};
// The browser reports that a window has closed, and focus moves, just after it has gone.
const focusReturns=(page,id,where)=>page.waitForFunction(id=>document.activeElement.id===id,id,{timeout:5000}).catch(()=>{throw new Error(where+': focus does not return to #'+id);});
async function openItem(page,item,body){
 await page.locator('#settingsToggle').click();await page.locator(item).click();
 await page.waitForFunction(id=>document.getElementById(id).childElementCount>1,body);
 assert.equal(await page.locator('#settingsMenu').isHidden(),true,item+': the menu closes');
 const layout=await page.evaluate(()=>{const shown=[...document.querySelectorAll('.report-body')].filter(e=>e.offsetHeight),r=shown[0].getBoundingClientRect(),d=document.getElementById('reportDialog').getBoundingClientRect(),h=document.querySelector('.report-head').getBoundingClientRect();
  return {ids:shown.map(e=>e.id),gap:Math.abs(r.top-h.bottom)+Math.abs(d.bottom-r.bottom),wide:shown[0].scrollWidth-shown[0].clientWidth,top:shown[0].scrollTop,outside:[...shown[0].querySelectorAll('a[href^="http"]')].every(a=>a.target==='_blank'&&a.rel.includes('noopener'))};});
 assert.deepEqual(layout.ids,[body],item+': only its own page shows');assert.ok(layout.gap<4,item+': the page fills the window');
 assert.ok(layout.wide<=0,item+': no sideways scrolling');assert.equal(layout.top,0,item+': opens at the top');assert.ok(layout.outside,item+': other sites open in a new tab');
}

async function run(name){
 const browser=await playwright[name].launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1440,height:900}});await context.setOffline(true);
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.resolve('index.html')).href);await waitForApp(page,60000);
  const boards=await page.evaluate(()=>window.PCB_BOARD_REGISTRY.map(b=>b.id));let reports=0;
  for(const id of boards){
   if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);
   if(id==='a500-rev8a'){
    await page.locator('#settingsToggle').click();assert.equal(await page.locator('#qualityReportLink').isVisible(),false,'A500: no report item');await page.keyboard.press('Escape');
    // The board has no report, so its empty page must not take space from the README.
    await openItem(page,'#openReadme','readmeDocument');await page.keyboard.press('Escape');continue;
   }
   reports++;
   await openItem(page,'#qualityReportLink','report');
   assert.match(await page.locator('#reportTitle').innerText(),/— Data Quality Report$/);
   // The source credit names Chris's own site, which is not this app's old name. Only that exact phrase is allowed (issue #60).
   const reportText=(await page.locator('#reportDialog').innerText()).replace('the original Amiga PCB Explorer at amigapcb.org','');
   assert.doesNotMatch(reportText,/PCB Explorer|the Explorer/,id+': old application name');
   await page.keyboard.press('Escape');assert.equal(await isOpen(page),false,id+': Esc closes');
   await focusReturns(page,'settingsToggle',id);
   // A net whose note has its own row in the report.
   const net=await page.evaluate(()=>{const seen=new Set();for(const [dot,row] of DOT_MAP){const line=canonicalLineId(row.traceId);if(seen.has(line))continue;seen.add(line);
    if(document.getElementById('line-'+line)&&window.PCB_BOARD.traceWarnings(line,[line]).length)return {dot,line};}return null;});
   assert.ok(net,id+': a net with a note and a report row');
   await page.evaluate(dot=>selectDot(dot,true),net.dot);const before=await settled(page);
   const link=page.locator('#selectedInfo [data-report-line]');
   await link.click();
   const target=await page.evaluate(()=>{const row=document.querySelector('#report .is-target');if(!row)return null;const a=row.getBoundingClientRect(),b=document.getElementById('report').getBoundingClientRect();return {id:row.id,seen:a.bottom>b.top&&a.top<b.bottom};});
   assert.deepEqual(target,{id:'line-'+net.line,seen:true},id+': opens at the net\'s row');
   await page.locator('#report').focus();for(const key of ['f','+','Space','?'])await page.keyboard.press(key);
   assert.equal(await page.locator('#shortcutsDialog').evaluate(d=>d.open),false,id+': shortcuts do nothing behind the window');
   await page.locator('#reportClose').click();assert.equal(await isOpen(page),false,id+': the cross closes');
   assert.equal(await settled(page),before,id+': view, selection, side and address unchanged');
   await link.click();await page.mouse.click(5,450);assert.equal(await isOpen(page),false,id+': a click outside closes');
   assert.equal(await settled(page),before,id+': a click outside does not reach the board');
  }
  assert.equal(reports,10);

  // README and changelog.
  const before=await settled(page);
  await openItem(page,'#openReadme','readmeDocument');
  await page.locator('#readmeDocument a[href^="#"]').first().click();
  assert.ok(await page.locator('#readmeDocument').evaluate(e=>e.scrollTop)>0,'a link within the README moves to its heading');
  // Pictures load as they come into view and move the text below them, so the link must stop moving before the click.
  const changelogLink=page.locator('#readmeDocument a[data-document="changelog"]');await changelogLink.scrollIntoViewIfNeeded();
  await changelogLink.evaluate(async a=>{let last,since=performance.now();const end=since+10000;
   while(performance.now()-since<500){if(performance.now()>end)throw new Error('the Changelog link keeps moving');
    await new Promise(r=>setTimeout(r,50));const top=a.getBoundingClientRect().top;if(top!==last){last=top;since=performance.now();}}});
  await changelogLink.click();
  await page.waitForFunction(()=>document.getElementById('changelogDocument').childElementCount>1);
  assert.equal(await page.locator('#reportTitle').innerText(),'Changelog');assert.equal(await page.locator('#readmeDocument').isVisible(),false);
  await page.keyboard.press('Escape');assert.equal(await settled(page),before,'README and changelog leave the board and address alone');
  await openItem(page,'#openChangelog','changelogDocument');await page.keyboard.press('Escape');
  // On a phone.
  await resizeWindow(page,{width:390,height:800});
  await openItem(page,'#openReadme','readmeDocument');await page.locator('#reportClose').click();
  await openItem(page,'#openChangelog','changelogDocument');await page.locator('#reportClose').click();
  assert.deepEqual(errors,[],'page errors');
 }finally{await browser.close();}
}
(async()=>{const names=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').split('=')[1].split(',');for(const name of names){await run(name);console.log('PASS Report, README and changelog window (issue #164) — '+name);}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
