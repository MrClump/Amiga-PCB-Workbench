'use strict';
// Issue #149: the offline ZIP and the online output, in a real browser. Both are built from HEAD
// with the project's own scripts, and the ZIP is extracted; the repository's files are not opened.
// - From disk with the network off: all boards, data-quality reports, the README and the changelog work, with no page error,
//   security-policy violation or network request, and the inline styles in the artwork apply.
// - Online output at each approved address (answered from disk by Playwright, as in the #148 test):
//   ONLINE, and the loader is requested once. At localhost: OFFLINE, and nothing more is loaded.
// - The development notice (#150) is in the Settings menu at the development address and nowhere else, and says
//   which branch and commit the site shows (#206), as text and inside the menu, whatever the branch is called.
// - The release links and the analytics notice (#151) are in the Settings menu at the public address and
//   nowhere else, and the whole menu can be reached on a phone held sideways. The not-found page shows its logo.
// - The landing page (#268) leads to every board, also in a subfolder and without scripts; the board selector, the
//   logo, Back, a reload, old ?board= links and the Continue button go to the right address.
// - Cloudflare's analytics script, added to the page as its host would add it, runs and reports on the
//   website; the app works when it is blocked; the offline policy refuses it.
// - The feedback form and privacy statement (#323) are on the websites only, send only when asked, to the
//   Worker, which is stood in for, and keep what was typed when sending fails.
// - The same steps give the same results in both.
// - The policy blocks an external script, image and fetch, and an inline script.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {chooseColour,pageTools,drawing,clickShape,waitForApp,showSide,switchBoard,resizeWindow,viewDrawn,preferencesSaved}=require('./ui_helpers.js');
const {LOADER,readZip}=require('../../scripts/online_build.js');
const {buildOnline}=require('../../scripts/build_online.js');
const {buildReleaseZip}=require('../../scripts/build_release_zip.js');

const root=path.resolve(process.argv[2]||'.');
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const EXTERNAL='https://external.example',PROBE=EXTERNAL+'/probe.js';

function buildBoth(work){
 const offline=path.join(work,'offline'),online=path.join(work,'online');
 const {outFile,commit}=buildReleaseZip({root,version:'v0.0',outDir:work});
 for(const [file,bytes] of readZip(fs.readFileSync(outFile))){
  const target=path.join(offline,file);fs.mkdirSync(path.dirname(target),{recursive:true});fs.writeFileSync(target,bytes);
 }
 buildOnline({root,out:online,commit});
 return {offline,online,commit};
}
function valueFrom(folder,file,name){
 const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(folder,file),'utf8'),context);return context.window[name];
}

// A page that records errors, policy violations and requests. With `site`, http(s) requests are
// answered from that folder; the external address always answers, so only the policy can stop it.
// `answer` may deal with a request first, by returning true. `viewport` is the window size.
async function open(browser,{site,networkOff=false,answer,viewport={width:1440,height:900},reducedMotion,userAgent}={}){
 const context=await browser.newContext({viewport,reducedMotion,userAgent}),requests=[],errors=[],violations=[];
 await context.addInitScript(pageTools,drawing);
 await context.exposeBinding('__violation',(source,text)=>{violations.push(text);});
 await context.addInitScript(()=>document.addEventListener('securitypolicyviolation',event=>window.__violation(event.effectiveDirective+' '+event.blockedURI)));
 if(!networkOff)await context.route(/^https?:\/\//,async route=>{
  if(answer&&await answer(route))return;
  const url=new URL(route.request().url()),file=decodeURIComponent(url.pathname).slice(1).replace(/(^|\/)$/,'$1index.html');
  if(url.origin===EXTERNAL)return route.fulfill({headers:{'access-control-allow-origin':'*'},contentType:TYPES[path.extname(file)],
   body:file.endsWith('.svg')?'<svg xmlns="http://www.w3.org/2000/svg" width="1" height="1"/>':'window.__externalRan=true;'});
  const full=site&&path.join(site,file);
  return full&&fs.existsSync(full)?route.fulfill({body:fs.readFileSync(full),contentType:TYPES[path.extname(file)]}):route.fulfill({status:404,body:''});
 });
 const page=await context.newPage();
 context.on('request',request=>{if(request.url()!==PROBE)requests.push(request.url());});
 page.on('pageerror',error=>errors.push(error.message));
 if(networkOff)await context.setOffline(true);
 return {context,page,requests,errors,violations};
}
// Browsers report a violation separately from blocking the request, and Firefox sometimes much later,
// so wait for the report itself and never for a fixed time.
async function waitForViolation(tab,wanted,label){
 for(const end=Date.now()+15000;!tab.violations.some(wanted);){
  assert.ok(Date.now()<end,`${label}: no such violation reported, only ${JSON.stringify(tab.violations)}`);
  // fixed wait: between two looks
  await tab.page.waitForTimeout(20);
 }
}
// Makes one deliberate violation and waits for its report, so that any earlier one has arrived too.
async function flushViolations(tab,label){
 await tab.page.evaluate(url=>fetch(url).catch(()=>{}),PROBE);
 await waitForViolation(tab,text=>text.endsWith(PROBE),label+': probe');
 tab.violations.splice(0,tab.violations.length,...tab.violations.filter(text=>!text.endsWith(PROBE)));
}
async function close(tab,label){
 await flushViolations(tab,label);
 assert.deepEqual(tab.errors,[],label+': page errors');
 assert.deepEqual([...new Set(tab.violations)],[],label+': policy violations');
 await tab.context.close();
}
// Where a site has the viewer: at each board's own address (#268), or at the top level without a landing page.
const hasBoardPages=folder=>fs.existsSync(path.join(folder,'board'));
const viewerPath=(folder,id='a600-rev2a')=>hasBoardPages(folder)?`/board/${id}/`:'/';
const diskUrl=(folder,file)=>pathToFileURL(path.join(folder,file)).href;
const fromNetwork=requests=>requests.filter(url=>!/^(file|data|blob):/.test(url));
const flag=page=>page.evaluate(()=>window.PCB_ENVIRONMENT);
const NOTICE='online-only/online-development-notice.js';
const NOTICE_TEXT='Development site, for testing. Features may be incomplete, experimental or change without notice.';
// Opens the Settings menu and returns the development notice in it, or null, then closes the menu.
async function developmentNotice(page){
 await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();
 const found=await page.locator('#settingsMenu #developmentNotice').count(),text=await page.evaluate(()=>document.body.innerText.includes('Development site'));
 assert.equal(text,found>0,'the notice may be only in the Settings menu');
 const notice=found?(await page.locator('#developmentNotice').innerText()).trim():null;
 if(found){
  assert.equal(found,1);
  const box=await page.evaluate(()=>{const inner=document.getElementById('developmentNotice').getBoundingClientRect(),outer=document.getElementById('settingsMenu').getBoundingClientRect();
   return {inside:inner.left>=outer.left&&inner.right<=outer.right&&inner.top>=outer.top&&inner.bottom<=outer.bottom,colour:getComputedStyle(document.getElementById('developmentNotice')).borderTopColor};});
  assert.deepEqual(box,{inside:true,colour:'rgb(229, 189, 114)'},'the notice is inside the menu, with its style applied');
 }
 await page.keyboard.press('Escape');
 return notice;
}

const RELEASES='https://github.com/MrClump/Amiga-PCB-Workbench/releases';
// What online-public-site.js adds, in menu order. The link to a new issue is on every website (#183).
const PUBLIC_IDS=['reportIssue','downloadOffline','downloadWalkthrough','releaseNotes','analyticsNotice'];
const NEW_ISSUE='https://github.com/MrClump/Amiga-PCB-Workbench/issues/new';
const ANALYTICS_TEXT='This site counts visits, including which board is opened, with Cloudflare Web Analytics. It uses no cookies and does not track individual visitors.';
const publicItems=page=>page.evaluate(ids=>ids.filter(id=>document.getElementById(id)),PUBLIC_IDS);
// A copy of the online output that says it is a release, as the public website's always does.
function asRelease(folder,release){
 return async route=>{
  if(new URL(route.request().url()).pathname!=='/js/version.js')return false;
  const source=fs.readFileSync(path.join(folder,'js/version.js'),'utf8'),changed=source.replace(/const APP_VERSION = \{[^}]*\};/,`const APP_VERSION = { release: '${release}', development: false };`);
  assert.ok(changed.includes(`release: '${release}', development: false`));
  await route.fulfill({contentType:'text/javascript',body:changed});return true;
 };
}
// Someone hosting their own copy may have no development site and no analytics (either is then null).
async function publicSite(browser,folder){
 const {approvedOnlineOrigins:approved,developmentOrigin,webAnalyticsOrigin}=valueFrom(folder,'js/site-config.js','PCB_SITE_CONFIG');
 const publicOrigins=approved.filter(origin=>origin!==developmentOrigin),itemsAt=origin=>PUBLIC_IDS.filter(id=>id!=='analyticsNotice'||origin===webAnalyticsOrigin);
 const waitForItems=async(page,ids)=>{for(const id of ids)await page.locator('#'+id).waitFor({state:'attached'});};
 for(const [origin,expected] of [...publicOrigins.map(origin=>[origin,itemsAt(origin)]),...(developmentOrigin?[[developmentOrigin,['reportIssue']]]:[]),['http://localhost:8000',[]]]){
  const tab=await open(browser,{site:folder,answer:asRelease(folder,'9.8.7'),viewport:{width:740,height:360}}),{page}=tab;
  await page.goto(origin+viewerPath(folder));await waitForApp(page,60000);await page.waitForLoadState('load');
  await waitForItems(page,expected);
  assert.deepEqual(await publicItems(page),expected,origin+': public site items');
  if(expected.length){
   const issue=await page.evaluate(()=>{const link=document.getElementById('reportIssue');return {text:link.firstChild.textContent.trim(),href:link.href,target:link.target,rel:link.rel,after:link.previousElementSibling.textContent.trim()};});
   assert.deepEqual(issue,{text:'Raise GitHub Issue',href:NEW_ISSUE,target:'_blank',rel:'noopener noreferrer',after:'GitHub project ↗'},origin+': link to a new issue');
   if(expected.includes('downloadOffline')){
    assert.equal(await page.locator('#downloadOffline').getAttribute('href'),RELEASES+'/download/v9.8.7/Amiga_PCB_Workbench_v9.8.7.zip');
    assert.equal(await page.locator('#downloadWalkthrough').getAttribute('href'),RELEASES+'/download/v9.8.7/Amiga_PCB_Workbench_v9.8.7_with_walkthrough.zip');
    assert.equal(await page.locator('#releaseNotes').getAttribute('href'),RELEASES+'/tag/v9.8.7');
   }
   if(expected.includes('analyticsNotice'))assert.equal((await page.locator('#analyticsNotice').textContent()).trim(),ANALYTICS_TEXT);
   for(const [held,viewport] of [['sideways',{width:740,height:360}],['upright',{width:360,height:640}]]){
    await resizeWindow(page,viewport);
    await page.locator('#settingsToggle').click();await page.locator('#settingsMenu').waitFor();
    const reach=await page.evaluate(()=>{const menu=document.getElementById('settingsMenu'),box=menu.getBoundingClientRect();
     // scrollTop, not scrollIntoView, which could also scroll a menu that the visitor cannot.
     const scrolls=['auto','scroll'].includes(getComputedStyle(menu).overflowY);
     return {onScreen:box.top>=0&&box.bottom<=innerHeight,unreachable:[...menu.children].filter(item=>{if(item.hidden)return false;if(scrolls)menu.scrollTop+=item.getBoundingClientRect().top-box.top;const r=item.getBoundingClientRect();return r.top<box.top-1||r.bottom>box.bottom+1;}).map(item=>item.textContent.trim()),sideways:menu.scrollWidth>menu.clientWidth};});
    assert.deepEqual(reach,{onScreen:true,unreachable:[],sideways:false},`${origin}: phone held ${held}: every item can be scrolled into view`);
    await page.keyboard.press('Escape');
   }
  }
  await close(tab,origin+': public site items');
 }
 // The not-found page, as a host shows it for a missing address several folders down.
 const missing=await open(browser,{site:folder,answer:async route=>{
  if(new URL(route.request().url()).pathname!=='/no/such/page')return false;
  await route.fulfill({status:404,contentType:'text/html',body:fs.readFileSync(path.join(folder,'404.html'))});return true;
 }});
 await missing.page.goto(approved[0]+'/no/such/page');
 assert.equal(await missing.page.locator('h1').innerText(),'Page not found');
 assert.ok(await missing.page.evaluate(()=>{const logo=document.querySelector('img[alt="Amiga PCB Workbench"]');return logo.complete&&logo.naturalWidth>0;}),'not-found page: the logo is shown');
 assert.equal(await missing.page.locator('main a, a').first().innerText(),'See all boards');
 await close(missing,'not-found page');
 // A development build has no release to link to.
 for(const origin of publicOrigins){
  const expected=itemsAt(origin).filter(id=>id==='analyticsNotice'||id==='reportIssue'||!valueFrom(folder,'js/version.js','APP_VERSION').development);
  const tab=await open(browser,{site:folder});await tab.page.goto(origin+viewerPath(folder));await waitForApp(tab.page,60000);await tab.page.waitForLoadState('load');
  await waitForItems(tab.page,expected);
  assert.deepEqual(await publicItems(tab.page),expected,'release links only in a release');
  await close(tab,origin+': unreleased build');
 }
}

// The landing page, the boards' own addresses and the ways between them (#268), also in a subfolder.
async function landingPage(browser,folder){
 const {approvedOnlineOrigins,developmentOrigin,webAnalyticsOrigin}=valueFrom(folder,'js/site-config.js','PCB_SITE_CONFIG'),boards=[...valueFrom(folder,'js/board-registry.js','PCB_BOARD_REGISTRY')];
 const site=approvedOnlineOrigins.find(origin=>origin!==developmentOrigin)||approvedOnlineOrigins[0],[first,second]=['cd32-rev3','a600-rev2a'],name=id=>boards.find(board=>board.id===id).label;
 const at=page=>{const url=new URL(page.url());return url.pathname+url.search+url.hash;};
 const viewer=async(page,id)=>{await page.waitForURL(url=>url.pathname.endsWith(`/board/${id}/`));await waitForApp(page,60000);await page.waitForLoadState('load');assert.equal(await page.evaluate(()=>window.PCB_BOARD.manifest.id),id);};
 const home=async page=>{await page.locator('#landing').waitFor();await page.waitForLoadState('load');};
 const goOn=page=>page.locator('#continueBoard');
 // Resolves once the page has read the last board used, so that a button it wrongly shows is there to be seen. The
 // page starts that read before it has loaded, and a write to the same store waits for the reads before it.
 const lastBoardRead=async page=>{await page.evaluate(()=>window.PCBStorage.init());await page.evaluate(()=>window.PCBStorage.setPreference('testBarrier',1));};
 for(const base of ['/','/some/folder/']){
  const label='landing page at '+base,answer=base==='/'?asRelease(folder,'9.8.7'):async route=>{
   const {pathname}=new URL(route.request().url());if(!pathname.startsWith(base))return false;
   const file=path.join(folder,pathname.slice(base.length).replace(/(^|\/)$/,'$1index.html'));if(!fs.existsSync(file))return false;
   await route.fulfill({body:fs.readFileSync(file),contentType:TYPES[path.extname(file)]});return true;
  };
  const tab=await open(browser,{site:base==='/'?folder:undefined,answer}),{page}=tab;
  await page.goto(site+base);await home(page);
  assert.deepEqual(await page.locator('.board').evaluateAll(cards=>cards.map(card=>[card.getAttribute('href'),card.innerText.replace(/\s+/g,' ').trim()])),boards.map(({id,label})=>[`board/${id}/`,label]),label+': a link to each board, in order');
  await page.waitForFunction(()=>[...document.images].every(image=>image.complete)); // the next feature's is fetched after the page has loaded
  assert.ok(await page.evaluate(()=>[...document.images].every(image=>image.naturalWidth>0)),label+': every picture loads');
  await lastBoardRead(page);assert.equal(await goOn(page).isVisible(),false,label+': nothing to continue on a first visit');
  await page.locator(`.board[href="board/${first}/"]`).click();await viewer(page,first);
  assert.equal(at(page),`${base}board/${first}/`);assert.equal(await page.title(),name(first).replace(' — ',' ')+' | Amiga PCB Workbench');
  await switchBoard(page,second);await viewer(page,second);assert.equal(at(page),`${base}board/${second}/`,label+': the board selector goes to the board\'s address');
  await page.reload();await viewer(page,second);
  // A change of board is not a step of its own: Back returns to the landing page, not to the board before.
  await page.goBack();await home(page);assert.equal(at(page),base,label+': Back after a change of board');
  await page.goForward();await viewer(page,second);
  assert.deepEqual(await page.evaluate(()=>[document.getElementById('boardSelect').value,document.getElementById('boardSelect').disabled]),[second,false],label+': the board selector after Forward');
  // The README's pictures and the pages loaded later must be found from a board's address too.
  await page.locator('#settingsToggle').click();await page.locator('#openReadme').click();
  await page.waitForFunction(()=>document.querySelectorAll('#readmeDocument img').length>0);
  assert.ok(await page.locator('#readmeDocument img').evaluateAll(images=>Promise.all(images.map(async image=>{image.loading='eager';await image.decode().catch(()=>{});return image.naturalWidth>0;}))).then(seen=>seen.every(Boolean)),label+': the README\'s pictures');
  // The window gives the focus back to Settings just after it closes, which could take it from the logo below.
  await page.locator('#reportClose').click();await page.waitForFunction(()=>document.activeElement.id==='settingsToggle');
  const logo=page.getByRole('link',{name:'App homepage',exact:true});
  assert.equal(await logo.getAttribute('title'),'App homepage');await logo.focus();assert.equal(await logo.evaluate(link=>document.activeElement===link),true,label+': the logo can be reached with the keyboard');
  await logo.click();await home(page);assert.equal(at(page),base);
  await goOn(page).waitFor();assert.equal((await goOn(page).innerText()).replace(/\s+/g,' ').trim(),'Continue with '+name(second));
  await goOn(page).click();await viewer(page,second);
  // Links from before the landing page, and the board's address winning over ?board=.
  await page.goto(`${site}${base}?board=${first}&other=1#x`);await viewer(page,first);assert.equal(at(page),`${base}board/${first}/?other=1#x`,label+': an old link');
  await page.goto(`${site}${base}board/${second}/?board=${first}`);await viewer(page,second);
  for(const bad of ['none','%3Cimg%20src=x%3E','..%2F..','__proto__']){
   await page.goto(`${site}${base}?board=${bad}`);await home(page);
   assert.equal(await page.locator('#unknownBoard').innerText(),'That address names a board that is not here. Choose one below.',bad);
  }
  // Deleting all saved data on a board's own page goes to the landing page, which has no board to continue with (#280).
  await page.goto(`${site}${base}board/${second}/#x`);await viewer(page,second);
  if(await page.locator('#openBackup').count()){
   await page.locator('#settingsToggle').click();await page.locator('#openBackup').click();
   await page.getByRole('button',{name:'Delete saved data'}).click();
   assert.doesNotMatch(await page.locator('#backupDialog').innerText(),/Other copies of the app/,label+': only copies opened from disk share their storage');
   await page.getByRole('button',{name:'Delete everything'}).click();await home(page);
   assert.equal(at(page),base,label+': after deleting everything');await lastBoardRead(page);assert.equal(await goOn(page).isVisible(),false,label+': nothing to continue after deleting everything');
  }
  await page.evaluate(()=>window.PCBStorage.setPreference('lastBoardId','../../x'));await page.goto(site+base);await home(page);await lastBoardRead(page);
  assert.equal(await goOn(page).isVisible(),false,label+': a stored board that is not in the registry');
  await close(tab,label);
 }
 // The notes at the foot, the development notice, and the width of a phone.
 for(const origin of [...approvedOnlineOrigins,'http://localhost:8000']){
  const tab=await open(browser,{site:folder,answer:asRelease(folder,'9.8.7'),viewport:{width:360,height:640}}),{page}=tab;
  const development=origin===developmentOrigin,online=approvedOnlineOrigins.includes(origin);
  await page.goto(origin+'/');await home(page);
  if(online)await page.locator('#reportIssue').waitFor();
  assert.deepEqual(await publicItems(page),PUBLIC_IDS.filter(id=>online&&(id==='reportIssue'||(id==='analyticsNotice'?origin===webAnalyticsOrigin:!development))),origin+': links and notes');
  if(development)assert.equal((await page.locator('#developmentNotice').innerText()).trim(),NOTICE_TEXT);else assert.equal(await page.locator('#developmentNotice').count(),0);
  assert.equal(await page.locator('#appVersion').textContent(),'v9.8.7');
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,origin+': nothing is wider than a phone');
  await close(tab,origin+': landing page');
 }
 // The "Projects tour" tile (#360): up to the end of 31 March 2027 it opens a board with the walkthrough; then it is
 // hidden, and on a phone it always is. A build made after that day has none.
 if(fs.readFileSync(path.join(folder,'index.html'),'utf8').includes('id="projectsTour"')){
  for(const [why,when,options,shown] of [['its last day','2027-03-31T23:00:00',{},true],['the day after','2027-04-01T01:00:00',{},false],['a phone','2027-03-01T12:00:00',{viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'},false]]){
   const tab=await open(browser,{site:folder,answer:asRelease(folder,'9.8.7'),...options}),{page}=tab,tile=page.locator('#projectsTour');
   await page.clock.setFixedTime(new Date(when));await page.goto(site+'/');await home(page);await lastBoardRead(page);
   if(!shown){assert.equal(await tile.isVisible(),false,why+': no tile');await close(tab,'Projects tour tile, '+why);continue;}
   assert.equal((await tile.innerText()).trim(),'Projects tour');
   await tile.click();await viewer(page,boards[0].id);
   await page.locator('#tourDialog[open] .walk-start').waitFor();
   assert.equal(at(page),`/board/${boards[0].id}/`,'the word that opened the walkthrough is taken out of the address');
   await page.goto(site+'/');await home(page);await lastBoardRead(page);
   await page.waitForFunction(id=>document.getElementById('projectsTour').getAttribute('href')===`board/${id}/?tour`,boards[0].id);
   // The same entry, first in the app's board menu: there until the day ends, and opening the tour where it is.
   await page.goto(`${site}/board/${boards[1].id}/`);await viewer(page,boards[1].id);
   await page.locator('#boardSelect').click();await page.locator('#boardMenuTour').click();
   await page.locator('#tourDialog[open] .walk-start').waitFor();
   assert.equal(at(page),`/board/${boards[1].id}/`);
   await page.locator('#tourClose').click();
   await page.clock.setFixedTime(new Date('2027-04-01T01:00:00'));
   await page.locator('#boardSelect').click();await page.locator('#boardMenu').waitFor();
   assert.equal(await page.locator('#boardMenuTour').count(),0,'no entry in the menu after its last day');
   await page.keyboard.press('Escape');
   await close(tab,'Projects tour tile, '+why);
  }
 }
 // The pictures of the features change by themselves, in order and round again, and there is nothing to press. The
 // page's clock is wound on instead of waited for.
 const features=async options=>{
  const tab=await open(browser,{site:folder,answer:asRelease(folder,'9.8.7'),...options}),{page}=tab,fetched=[];
  page.on('request',request=>{const name=(request.url().match(/\/features\/(.+)\.jpg$/)||[])[1];if(name)fetched.push(name);});
  await page.clock.install();await page.goto(site+'/');await home(page);
  const showing=()=>page.evaluate(()=>[...document.querySelectorAll('#features img.shown')].map(image=>[image.src.match(/([a-z]+)\.jpg$/)[1],image.alt!=='',document.getElementById('featureCaption').textContent]));
  return {tab,page,fetched,showing};
 };
 {
  const {tab,page,fetched,showing}=await features({}),seen=[];
  for(let turn=0;turn<=10;turn++){
   seen.push(...await showing());
   await page.waitForFunction(()=>[...document.querySelectorAll('#features img')].every(image=>image.complete)&&document.querySelectorAll('#features img').length>1);
   await page.clock.runFor(5000);
  }
  const names=['trace','several','pin','overlay','inner','opposite','black','white','underside','value'];
  assert.deepEqual(seen.map(([name])=>name),[...names,'trace'],'the pictures of the features, in turn');
  assert.ok(seen.every(([,described,caption])=>described&&caption),'each has a description and a caption');assert.equal(new Set(seen.map(([,,caption])=>caption)).size,10);
  assert.deepEqual(fetched,names,'each picture is fetched once');
  assert.equal(await page.locator('#features').locator('button,a,input').count(),0,'no controls over the pictures');
  await close(tab,'pictures of the features');
 }
 for(const [why,options,first] of [['less movement asked for',{reducedMotion:'reduce'},['trace']],['a phone',{viewport:{width:360,height:640}},[]]]){
  const {tab,page,fetched,showing}=await features(options);
  await page.clock.runFor(20000);assert.equal((await showing())[0][0],'trace',why+': the picture does not change');assert.deepEqual(fetched,first,why+': pictures fetched');
  await close(tab,why);
 }
 // Without scripts the boards can still be found; the viewer itself needs them.
 const context=await browser.newContext({javaScriptEnabled:false});
 await context.route(/^https?:\/\//,route=>{const file=path.join(folder,new URL(route.request().url()).pathname.slice(1)||'index.html');return fs.existsSync(file)?route.fulfill({body:fs.readFileSync(file),contentType:TYPES[path.extname(file)]}):route.fulfill({status:404,body:''});});
 const plain=await context.newPage();await plain.goto(site+'/');assert.equal(await plain.locator('.board').count(),boards.length);await context.close();
}

// The message about a new version (#191). The version served changes between loads of one browser context.
async function updateNotice(browser,folder){
 const {approvedOnlineOrigins}=valueFrom(folder,'js/site-config.js','PCB_SITE_CONFIG');
 for(const origin of approvedOnlineOrigins){
  let release='9.8.0';
  const tab=await open(browser,{site:folder,answer:route=>asRelease(folder,release)(route),viewport:{width:360,height:640}}),{page}=tab;
  const stored=()=>page.evaluate(()=>window.PCBStorage.getPreference('lastUsedVersion',null));
  const waitForStored=value=>preferencesSaved(page,{lastUsedVersion:value});
  const load=async()=>{await page.goto(origin+viewerPath(folder));await waitForApp(page,60000);await page.waitForLoadState('load');};
  const notice=page.locator('#updateNotice');
  await load();await waitForStored('9.8.0');assert.equal(await notice.count(),0,origin+': no message on a first visit');
  release='9.10.0';await load();await notice.waitFor(); // 9.10 is newer than 9.8, though not as text.
  assert.equal(await notice.locator('[role=status]').innerText(),'Amiga PCB Workbench has been updated to v9.10.0.');
  const box=await notice.evaluate(element=>{const r=element.getBoundingClientRect();return {inside:r.left>=0&&r.right<=innerWidth&&r.bottom<=innerHeight,centred:Math.abs(r.left+r.right-innerWidth)<=2&&Math.abs(r.top+r.bottom-innerHeight)<=2,sideways:document.documentElement.scrollWidth>innerWidth};});
  assert.deepEqual(box,{inside:true,centred:true,sideways:false},origin+': the message fits a phone and is centred');
  assert.equal(await stored(),'9.10.0',origin+': recorded as soon as the message is shown');
  await page.locator('#updateNoticeChangelog').click();
  await page.waitForFunction(()=>document.getElementById('changelogDocument').childElementCount>1);
  assert.equal(await notice.count(),0,origin+': opening the changelog closes the message');
  release='9.9.0';await load();await waitForStored('9.9.0');assert.equal(await notice.count(),0,origin+': no message after a rollback');
  release='9.10.0';await load();await notice.waitFor();await page.locator('#updateNoticeDismiss').click();assert.equal(await notice.count(),0);
  // Shown once only: unanswered, it does not come back when choosing another board reloads the page.
  release='9.11.0';await load();await notice.waitFor();
  await switchBoard(page,'cd32-rev3');await page.waitForLoadState('load');
  // fixed wait: the message must not appear
  await page.waitForTimeout(500);assert.equal(await notice.count(),0,origin+': the message is shown once only');
  for(const bad of ['9.0.0 or not',{release:'9.0.0'},9]){
   await page.evaluate(value=>window.PCBStorage.setPreference('lastUsedVersion',value),bad);
   await load();await waitForStored('9.11.0');assert.equal(await notice.count(),0,origin+': unreadable stored version');
  }
  await close(tab,origin+': new version message');
 }
 const local=await open(browser,{site:folder});
 await local.page.goto('http://localhost:8000'+viewerPath(folder));await waitForApp(local.page,60000);await local.page.waitForLoadState('load');
 assert.equal(await local.page.evaluate(()=>window.PCBStorage.getPreference('lastUsedVersion',null)),null,'OFFLINE: nothing stored');
 await close(local,'localhost: new version message');
}

// Stands in for Cloudflare: adds its script tag to the page as served, and answers for its two hosts.
const BEACON='https://static.cloudflareinsights.com/beacon.min.js',REPORT='https://cloudflareinsights.com/cdn-cgi/rum';
async function analytics(browser,{offline,online}){
 // The website's policy is the same at every address, so without an analytics address any other will do.
 const {approvedOnlineOrigins,webAnalyticsOrigin}=valueFrom(online,'js/site-config.js','PCB_SITE_CONFIG'),origin=webAnalyticsOrigin||approvedOnlineOrigins[0];
 for(const [label,site,blocked,ran] of [['allowed',online,false,true],['blocked by the visitor',online,true,false],['offline policy',offline,false,false]]){
  const reports=[],answer=async route=>{
   const url=route.request().url(),{pathname}=new URL(url);
   if(url===BEACON){blocked?await route.abort():await route.fulfill({contentType:'text/javascript',headers:{'access-control-allow-origin':'*'},body:`window.__beaconRan=true;for(const url of ['${REPORT}','/cdn-cgi/rum'])fetch(url,{method:'POST',body:'{}'}).catch(()=>{});`});return true;}
   if(url===REPORT||pathname==='/cdn-cgi/rum'){reports.push(url);await route.fulfill({status:204,headers:{'access-control-allow-origin':'*'},body:''});return true;}
   if(pathname!==viewerPath(site))return false;
   const html=fs.readFileSync(path.join(site,pathname,'index.html'),'utf8'),end='</body>';assert.equal(html.split(end).length,2);
   await route.fulfill({contentType:'text/html',body:html.replace(end,`<script defer src="${BEACON}" data-cf-beacon='{"token":"test"}'></script>${end}`)});return true;
  };
  const tab=await open(browser,{site,answer}),{page}=tab;
  await page.goto(origin+viewerPath(site));await waitForApp(page,60000);
  // fixed wait: between two looks
  if(ran)for(const end=Date.now()+15000;reports.length<2;){assert.ok(Date.now()<end,'analytics reports: '+reports);await page.waitForTimeout(20);}
  if(site===offline){await waitForViolation(tab,text=>text.includes('cloudflareinsights'),label);tab.violations.length=0;}
  assert.equal(await page.evaluate(()=>Boolean(window.__beaconRan)),ran,label);
  assert.equal(reports.length,ran?2:0,label);
  await page.locator('#search').fill('C1');await page.locator('#searchResults button[data-dot]').first().click();
  await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
  await close(tab,'analytics '+label);
 }
}

// When a policy blocks style="…", the attribute stays but its declarations are empty.
// The side that is not shown is hidden and takes no pointer, whatever its shapes' own styles say (css/explorer.css).
const inlineStyles=page=>page.evaluate(()=>testArt.inPage(()=>{
 const styled=[...document.querySelectorAll('#pcbSvg[style],#pcbSvg [style]')].filter(element=>element.getAttribute('style').trim());
 const wrong=[];let checked=0;
 for(const element of styled){
  if(!element.style.length)wrong.push((element.id||element.tagName)+' style ignored');
  for(const property of ['visibility','pointer-events']){
   const own=element.style.getPropertyValue(property);if(!own)continue;
   const value=element.closest('.pcb-side-layer[visibility="hidden"]')?{visibility:'hidden','pointer-events':'none'}[property]:own;
   checked++;const computed=getComputedStyle(element).getPropertyValue(property);
   if(computed!==value)wrong.push(`${element.id||element.tagName} ${property}: ${computed}, not ${value}`);
  }
 }
 return {count:styled.length,checked,wrong};
}));

async function offlineBoards(browser,folder){
 const tab=await open(browser,{networkOff:true});
 await tab.page.goto(diskUrl(folder,'index.html'));await waitForApp(tab.page,60000);
 for(const {id} of valueFrom(folder,'js/board-registry.js','PCB_BOARD_REGISTRY')){
  if(await tab.page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(tab.page,id);
  assert.equal(await flag(tab.page),'OFFLINE',id);
  const styles=await inlineStyles(tab.page);
  assert.ok(styles.count>0,id+': the artwork has inline styles');
  assert.deepEqual(styles.wrong,[],id+': inline styles in the artwork must apply');
  await flushViolations(tab,id); // Before the next board reloads the page.
  if(id==='a500-rev8a'){
   assert.ok(styles.checked>100,'A500: inline visibility and pointer-events checked: '+styles.checked);
   // Its edge connector has such styles on both sides, so the bottom is checked as well (issue #321).
   await showSide(tab.page,'BOT');assert.deepEqual((await inlineStyles(tab.page)).wrong,[],'A500, bottom: inline styles in the artwork must apply');await showSide(tab.page,'TOP');
  }
 }
 assert.equal(await developmentNotice(tab.page),null,'offline ZIP: no development notice');
 assert.deepEqual(await publicItems(tab.page),[],'offline ZIP: no public site items');
 assert.deepEqual(fromNetwork(tab.requests),[],'offline ZIP: network requests');
 assert.deepEqual(tab.requests.filter(url=>url.includes('online-only')),[],'offline ZIP: online-only requests');
 await close(tab,'offline ZIP, boards');
}

async function offlineReports(browser,folder){
 const tab=await open(browser,{networkOff:true}),{page}=tab;let reports=0;
 const show=async(item,body)=>{
  await page.locator('#settingsToggle').click();await page.locator(item).click();
  await page.waitForFunction(id=>document.getElementById(id).childElementCount>1,body);
  assert.notEqual(await page.evaluate(()=>getComputedStyle(document.querySelector('.report-head')).backgroundColor),'rgba(0, 0, 0, 0)',item+': style sheet applied');
  const pictures=await page.locator('#'+body+' img').evaluateAll(images=>Promise.all(images.map(async image=>{image.loading='eager';await image.decode().catch(()=>{});return image.naturalWidth>0;})));
  assert.ok(pictures.every(Boolean),item+': every picture loads');
  await flushViolations(tab,item);await page.locator('#reportClose').click();return pictures.length;
 };
 await page.goto(diskUrl(folder,'index.html'));await waitForApp(page,60000);
 for(const {id} of valueFrom(folder,'js/board-registry.js','PCB_BOARD_REGISTRY')){
  if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);
  if(await page.evaluate(()=>Boolean(window.PCB_BOARD.manifest.dataQualityReport))){await show('#qualityReportLink','report');reports++;}
 }
 assert.equal(reports,10,'boards with a data-quality report');
 assert.ok(await show('#openReadme','readmeDocument')>0,'the README has pictures');
 await show('#openChangelog','changelogDocument');
 assert.deepEqual(fromNetwork(tab.requests),[],'reports, README and changelog: network requests');
 await close(tab,'offline ZIP, reports, README and changelog');
}

async function onlineAddresses(browser,folder,hasLoader){
 const {approvedOnlineOrigins:approved,developmentOrigin}=valueFrom(folder,'js/site-config.js','PCB_SITE_CONFIG');
 const hasNotice=fs.existsSync(path.join(folder,NOTICE));
 for(const [origin,expected] of [...approved.map(origin=>[origin,'ONLINE']),['http://localhost:8000','OFFLINE']]){
  const tab=await open(browser,{site:folder});
  await tab.page.goto(origin+viewerPath(folder)+'index.html');await waitForApp(tab.page,60000);
  assert.equal(await flag(tab.page),expected,origin);
  const paths=tab.requests.map(url=>new URL(url).pathname.slice(1));
  assert.equal(paths.filter(file=>file===LOADER).length,hasLoader?1:0,origin+': the loader is requested once');
  if(expected==='OFFLINE')assert.deepEqual(paths.filter(file=>file.startsWith('online-only/')&&file!==LOADER),[],origin+': the loader must load nothing');
  if(expected==='ONLINE'&&hasNotice){
   assert.equal(paths.filter(file=>file===NOTICE).length,1,origin+': the notice script is requested once');
   await tab.page.waitForLoadState('load');
   if(origin===developmentOrigin)await tab.page.locator('#developmentNotice').waitFor({state:'attached'});
  }
  assert.equal(await developmentNotice(tab.page),hasNotice&&origin===developmentOrigin?NOTICE_TEXT:null,origin+': development notice');
  assert.deepEqual(fromNetwork(tab.requests).filter(url=>new URL(url).origin!==origin),[],origin+': external requests');
  await close(tab,origin);
 }
}

// The development site built from a branch whose name is as awkward as Git allows (#206), on a phone.
async function developmentSource(browser,work,commit){
 const folder=path.join(work,'sourced'),branch='fix/<img/src=x/onerror=window.__ran=1>&"\''+'x'.repeat(120);
 if(!fs.existsSync(folder))buildOnline({root,out:folder,commit,noIndex:true,developmentSource:'pull request #7, branch '+branch});
 const {approvedOnlineOrigins,developmentOrigin}=valueFrom(folder,'js/site-config.js','PCB_SITE_CONFIG');
 for(const origin of approvedOnlineOrigins){
  const tab=await open(browser,{site:folder,viewport:{width:360,height:640}}),{page}=tab;
  await page.goto(origin+viewerPath(folder));await waitForApp(page,60000);await page.waitForLoadState('load');
  if(origin!==developmentOrigin)assert.equal(await page.locator('#developmentSource').count(),0,origin+': no source');
  else{
   await page.locator('#settingsToggle').click();await page.locator('#developmentSource').waitFor();
   assert.equal(await page.locator('#developmentSource').textContent(),`Showing pull request #7, branch ${branch}, commit ${commit.slice(0,7)}.`);
   const seen=await page.evaluate(()=>{const line=document.getElementById('developmentSource'),a=line.getBoundingClientRect(),b=document.getElementById('settingsMenu').getBoundingClientRect();
    return {children:line.childElementCount,ran:'__ran' in window,inside:a.left>=b.left&&a.right<=b.right,fits:line.scrollWidth<=line.clientWidth,sideways:document.documentElement.scrollWidth>innerWidth};});
   assert.deepEqual(seen,{children:0,ran:false,inside:true,fits:true,sideways:false},origin+': the branch name is text and wraps');
  }
  await close(tab,origin+': source');
 }
}

// The same steps in either output. Returns what the application showed after each one.
async function journey(browser,options,url){
 const tab=await open(browser,options),{page}=tab,seen={};
 const settle=async()=>{await page.mouse.move(2,2);await page.waitForFunction(()=>!pendingHoverFrame&&!testArt.all('.net-hover,.pad-hover').length);await viewDrawn(page);};
 const record=async name=>{await settle();seen[name]=await page.evaluate(()=>{
  const classes={};
  for(const element of testArt.all('[class]'))for(const token of element.classList)classes[token]=(classes[token]||0)+1;
  return {board:window.PCB_BOARD.manifest.id,side:document.getElementById('sideToggle').dataset.side,colour:document.querySelector('#pcbColour input:checked').value,
   view:testArt.viewText(),selected:document.getElementById('selectedInfo').textContent,status:document.getElementById('status').textContent,classes};
 });};
 await page.goto(url);await waitForApp(page,60000);
 // The website's page is the A600's own; the offline app opens on the A500 (issue #289).
 if(await page.evaluate(()=>window.PCB_BOARD.manifest.id)!=='a600-rev2a')await switchBoard(page,'a600-rev2a');
 await record('start');
 const pad=await page.evaluate(()=>window.PCB_BOARD.pads.find(p=>p.layer==='TOP'&&p.name!=='Via'&&p.traceId!=='LINE1'&&testArt.el(p.id)&&window.PCB_BOARD.traces[p.traceId]?.topCopper?.length).id);
 await clickShape(page,pad);
 await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));await record('pad selected');
 await page.locator('#search').fill('C1');
 await page.waitForFunction(()=>document.querySelectorAll('#searchResults button[data-dot]').length>1);
 seen.results=await page.locator('#searchResults').innerText();
 await page.locator('#searchResults button[data-dot]').nth(1).click();await record('search result chosen');
 await showSide(page,'BOT');await record('bottom side');
 await page.locator('#fit').click();await settle();await page.locator('#zoomIn').click();await record('zoomed in');
 await switchBoard(page,'cd32-rev3');await record('board changed');
 await chooseColour(page,'black');await record('colour changed');
 await preferencesSaved(page,{pcbColour:'black'}); // The view has not changed on this board, so it has not been saved.
 await page.reload();await waitForApp(page,60000);await record('reloaded');
 await switchBoard(page,'a600-rev2a');await record('first board again');
 assert.notEqual(seen['bottom side'].side,seen.start.side);
 assert.notEqual(seen['zoomed in'].view,seen['bottom side'].view);
 assert.notEqual(seen['pad selected'].selected,seen.start.selected);
 assert.equal(seen.reloaded.board,'cd32-rev3');assert.equal(seen.reloaded.colour,'black');
 assert.equal(seen['first board again'].side,'BOT','the first board\'s side is restored');
 assert.equal(seen['first board again'].view,seen['zoomed in'].view,'the first board\'s view is restored');
 await close(tab,url+': steps');
 return seen;
}

// The feedback form and the privacy statement (#323). The Worker is stood in for, so nothing is sent.
const FEEDBACK='https://api.amigapcbworkbench.app/feedback';
async function feedbackForm(browser,folder){
 const {approvedOnlineOrigins}=valueFrom(folder,'js/site-config.js','PCB_SITE_CONFIG'),version=valueFrom(folder,'js/version.js','APP_VERSION').label;
 const boards=[...valueFrom(folder,'js/board-registry.js','PCB_BOARD_REGISTRY')];
 for(const origin of approvedOnlineOrigins){
  const sent=[];let reply={status:200,body:{ok:true}};
  const answer=async route=>{
   const request=route.request();
   if(request.url()!==FEEDBACK)return false;
   sent.push({method:request.method(),origin:await request.headerValue('origin'),type:await request.headerValue('content-type'),body:request.postDataJSON()});
   if(!reply)await route.abort();
   else await route.fulfill({status:reply.status,contentType:'application/json',headers:{'access-control-allow-origin':origin},body:JSON.stringify(reply.body)});
   return true;
  };
  const tab=await open(browser,{site:folder,answer,viewport:{width:360,height:640}}),{page}=tab;
  await page.goto(origin+viewerPath(folder));await waitForApp(page,60000);await page.waitForLoadState('load');
  const send=page.locator('#fbSend'),message=page.locator('#fbMessage'),status=page.locator('#feedbackDialog [role=status]');
  const openFrom=async id=>{await page.locator('#settingsToggle').click();await page.locator('#'+id).click();};
  const says=text=>page.waitForFunction(text=>document.querySelector('#feedbackDialog [role=status]').textContent.startsWith(text),text);
  await openFrom('sendFeedback');
  assert.equal(await page.locator('#settingsMenu').isVisible(),false,origin+': the menu closes');
  assert.equal(await page.locator('#fbBoard').inputValue(),'a600-rev2a',origin+': the open board is chosen');
  assert.deepEqual(await page.locator('#fbBoard option').allTextContents(),['Not applicable',...boards.map(board=>board.label)]);
  assert.ok((await page.locator('#feedbackDialog .fb-notice').textContent()).includes(`app version (${version})`));
  const fits=await page.evaluate(()=>{const box=document.getElementById('feedbackDialog').getBoundingClientRect();return box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight;});
  assert.ok(fits,origin+': the window fits a phone');
  // Board shortcuts do nothing behind the window.
  const view=await page.evaluate(()=>testArt.viewText()+document.getElementById('sideToggle').dataset.side);
  await page.locator('#feedbackDialog h2').press('Space');await page.keyboard.press('+');await viewDrawn(page);
  assert.equal(await page.evaluate(()=>testArt.viewText()+document.getElementById('sideToggle').dataset.side),view,origin+': shortcuts');
  await send.click();await says('Please write a message.');
  await message.fill('A message\nof two lines');await page.locator('#fbEmail').fill('nobody');await send.click();await says('Please check the email address.');
  assert.equal(sent.length,0,origin+': nothing is sent until it can be');
  await page.locator('#fbEmail').fill('visitor@example.com');
  // Every failure says why and keeps what was typed.
  for(const [answered,words] of [[{status:429,body:{error:'rate-limited'}},'Please wait a minute'],[{status:413,body:{error:'too-long'}},'The message is too long.'],
   [{status:400,body:{error:'invalid',field:'email'}},'Please check the email address.'],[{status:502,body:{error:'send-failed'}},'The message could not be sent. Please try again later.'],
   [null,'The message could not be sent. Check your connection']]){
   reply=answered;await send.click();await says(words);
   assert.equal(await message.inputValue(),'A message\nof two lines',origin+': kept after '+words);
  }
  // The statement opens over the form, which keeps what was typed; Esc closes one window at a time.
  await page.locator('#fbPrivacy').click();await page.locator('#privacyDialog[open]').waitFor();
  assert.ok((await page.locator('#privacyDialog').innerText()).includes('up to 6 months'));
  await page.keyboard.press('Escape');await page.locator('#privacyDialog[open]').waitFor({state:'detached'});
  assert.equal(await page.locator('#feedbackDialog').evaluate(dialog=>dialog.open),true);
  await page.keyboard.press('Escape');await page.locator('#feedbackDialog[open]').waitFor({state:'detached'});
  await page.waitForFunction(()=>document.activeElement.id==='settingsToggle'); // focus returns, after the close event
  await openFrom('sendFeedback');
  assert.equal(await message.inputValue(),'A message\nof two lines',origin+': kept after closing');
  sent.length=0;reply={status:200,body:{ok:true}};
  await send.click();await says('Thank you.');
  assert.equal(await message.inputValue(),'');
  assert.deepEqual(sent,[{method:'POST',origin,type:'application/json',body:{type:'bug',message:'A message\nof two lines',version,board:'Amiga 600 — Rev 2A',email:'visitor@example.com',website:''}}]);
  assert.equal((await status.textContent()).trim(),'Thank you. Your message has been sent.');
  await page.keyboard.press('Escape');
  await openFrom('openPrivacy');await page.locator('#privacyDialog[open]').waitFor();
  await page.locator('#privacyDialog .fb-close').click();
  assert.deepEqual(await page.locator('#settingsMenu #reportIssue ~ button.settings-link[id]').evaluateAll(items=>items.map(item=>item.id).slice(0,2)),['sendFeedback','openPrivacy']);
  await close(tab,origin+': feedback');
  // The landing page has both, and no board is chosen there.
  if(!hasBoardPages(folder))continue;
  const landing=await open(browser,{site:folder,answer});
  await landing.page.goto(origin+'/');await landing.page.locator('#siteLinks #sendFeedback').click();
  assert.equal(await landing.page.locator('#fbBoard').inputValue(),'',origin+': not applicable');
  assert.equal(await landing.page.locator('#feedbackDialog').evaluate(dialog=>getComputedStyle(dialog).backgroundColor),'rgb(23, 33, 43)',origin+': styled');
  await landing.page.keyboard.press('Escape');await landing.page.locator('#siteLinks #openPrivacy').click();await landing.page.locator('#privacyDialog[open]').waitFor();
  await close(landing,origin+': feedback from the landing page');
 }
 // Elsewhere there is neither.
 const local=await open(browser,{site:folder});
 await local.page.goto('http://localhost:8000'+viewerPath(folder));await waitForApp(local.page,60000);await local.page.waitForLoadState('load');
 assert.equal(await local.page.locator('#sendFeedback, #openPrivacy, #feedbackDialog').count(),0,'OFFLINE: no feedback form');
 await close(local,'localhost: feedback');
}

async function blocked(browser,options,url){
 const tab=await open(browser,options);
 await tab.page.goto(url);await waitForApp(tab.page,60000);
 await flushViolations(tab,url);
 assert.deepEqual(tab.violations,[]);
 const result=await tab.page.evaluate(async external=>{
  const load=(tag,src)=>new Promise(resolve=>{const element=document.createElement(tag);element.onload=()=>resolve('loaded');element.onerror=()=>resolve('blocked');element.src=src;document.body.append(element);});
  const inline=document.createElement('script');inline.textContent='window.__inlineRan=true;';document.body.append(inline);
  return {script:await load('script',external+'/a.js'),image:await load('img',external+'/a.svg'),
   fetch:await fetch(external+'/a.js').then(()=>'loaded',()=>'blocked'),ran:Boolean(window.__externalRan||window.__inlineRan)};
 },EXTERNAL);
 assert.deepEqual(result,{script:'blocked',image:'blocked',fetch:'blocked',ran:false},url);
 for(const directive of ['script-src-elem','img-src','connect-src'])await waitForViolation(tab,text=>text.startsWith(directive+' '),`${url}: ${directive}`);
 await tab.context.close();
}

async function run(browserName,{offline,online,commit}){
 const browser=await playwright[browserName].launch({headless:true});
 const disk=diskUrl(offline,'index.html'),site=valueFrom(online,'js/site-config.js','PCB_SITE_CONFIG').approvedOnlineOrigins[0]+viewerPath(online)+'index.html';
 try{
  await offlineBoards(browser,offline);
  await offlineReports(browser,offline);
  await onlineAddresses(browser,online,fs.existsSync(path.join(online,LOADER)));
  if(fs.existsSync(path.join(online,NOTICE)))await developmentSource(browser,path.dirname(online),commit);
  if(fs.existsSync(path.join(online,'online-only/online-public-site.js'))){await publicSite(browser,online);await analytics(browser,{offline,online});}
  if(hasBoardPages(online))await landingPage(browser,online);
  if(fs.existsSync(path.join(online,'online-only/online-update-notice.js')))await updateNotice(browser,online);
  if(fs.existsSync(path.join(online,'online-only/online-feedback.js')))await feedbackForm(browser,online);
  // Each journey has a browser of its own, because in Firefox using one page takes the focus from another (issue #212).
  const second=await playwright[browserName].launch({headless:true});let fromDisk,fromSite;
  try{[fromDisk,fromSite]=await Promise.all([journey(browser,{networkOff:true},disk),journey(second,{site:online},site)]);}finally{await second.close();}
  assert.deepEqual(fromSite,fromDisk,'the same steps must give the same results in both');
  await blocked(browser,{},disk);
  await blocked(browser,{site:online},site);
 }finally{await browser.close();}
}

(async()=>{
 const work=fs.mkdtempSync(path.join(os.tmpdir(),'pcb-distributions-browser-'));
 try{
  const built=buildBoth(work);console.log('Built from '+built.commit);
  const names=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').split('=')[1].split(',');
  for(const name of names){await run(name,built);console.log('PASS Offline and online distributions (#149) — '+name);}
 }finally{fs.rmSync(work,{recursive:true,force:true,maxRetries:5});}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
