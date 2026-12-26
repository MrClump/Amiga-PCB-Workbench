'use strict';
// Issue #268 manual test sheet walk: the website's landing page and an address for each board. It follows each check
// of the owner's sheet on the latest release and on the new version, each in a fresh browser profile, and prints one
// result per check and version. A pass means that version did what the sheet's expected column for it says. The
// sheet's Automated columns are filled from this output, never by judgement. --json writes out the sheet's wording
// with the results.
//
// Usage: node docs/testing/issue_268_manual_sheet_walk.js [new commit] [--only=<numbers>] [--json=<file>] [--control]
// Checks 3, 5 and 18 to 21 cover what the owner asked for after the first sheet; --only=3,5,18,19,20,21 walks those.
// It builds the website from v0.20.00 and from the new commit (default HEAD) with scripts/build_online.js, and
// answers for the websites' addresses from those folders, so nothing reaches the network. --control puts the
// release in the new version's slot, to show that the checks tell them apart.
// Chromium only: it emulates the phone. How things look, and Back in the owner's browser, are left to the owner.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const {isDeepStrictEqual:same}=require('node:util');
const playwright=require('playwright');
const {buildOnline}=require('../../scripts/build_online.js');

const RELEASE='v0.20.00',PUBLIC='https://amigapcbworkbench.app',DEV='https://dev.amigapcbworkbench.app',OTHER='https://other.example/';
const commit=process.argv.slice(2).find(a=>!a.startsWith('--'))||'HEAD';
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
const only=(process.argv.find(a=>a.startsWith('--only='))||'').slice(7).split(',').filter(Boolean).map(Number);
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const DEVICES={desktop:{viewport:{width:1440,height:900}},phone:{viewport:{width:390,height:844},hasTouch:true,isMobile:true}};
const NOTICE='This site counts visits, including which board is opened, with Cloudflare Web Analytics. It uses no cookies and does not track individual visitors.';
const OLD_NOTICE='This site counts visits with Cloudflare Web Analytics. It uses no cookies and does not track individual visitors.';
const UNKNOWN='That address names a board that is not here. Choose one below.';
const NONE='There is no landing page, so this cannot be done.';

// The board that is open, once it is ready, or null on a page without the viewer.
async function viewer(page){
 await page.waitForLoadState('load');
 if(!await page.locator('#boardSelect').count())return null;
 await page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
 return page.evaluate(()=>window.PCB_BOARD.manifest.id);
}
const address=page=>{const url=new URL(page.url());return url.pathname+url.search;};
const at=async page=>`${address(page)} shows ${await viewer(page)||(await page.locator('#landing').count()?'the landing page':'another page')}`;
async function choose(page,id){await Promise.all([page.waitForEvent('load'),page.locator('#boardSelect').selectOption(id)]);await viewer(page);}
async function follow(page,locator,how='click'){await Promise.all([page.waitForEvent('load'),locator[how]()]);await viewer(page);}
const card=(page,id)=>page.locator(`.board[href="board/${id}/"]`);
const text=locator=>locator.innerText().then(words=>words.replace(/\s+/g,' ').trim());
// Without these the release has nothing to do the step with; where that is all a check expects, it is the check.
const absent=async page=>{const seen={landing:await page.locator('#landing').count(),link:await page.locator('#allBoards').count()};return {pass:!seen.landing&&!seen.link,detail:await at(page)};};
const check=(id,name,yourCheck,steps,release,branch,runs,more={})=>({id,name,yourCheck,device:'desktop',steps,release,branch,runs,...more});

const allChecks=[
 check(1,'First visit',true,'Open https://dev.amigapcbworkbench.app/ in a private window.',
  'The Amiga 600 Rev 2A opens in the viewer.','A page opens with the large logo, “Interactive Amiga PCB viewer” and its overview, and “Choose a board” with ten pictures. There is no green Continue button. The layout looks right and the pictures are sharp and match their names.',
  {release:async page=>({pass:await viewer(page)==='a600-rev2a',detail:await at(page)}),
   branch:async page=>{const cards=await page.locator('.board').count(),pictures=await page.waitForFunction(()=>[...document.images].every(i=>i.complete)).then(()=>page.evaluate(()=>[...document.images].every(i=>i.naturalWidth>0))),go=await page.locator('#continueBoard').isVisible().catch(()=>null);
    return {pass:cards===10&&pictures&&go===false&&await text(page.locator('h1'))==='Interactive Amiga PCB viewer',detail:`${cards} boards, every picture loads: ${pictures}, Continue button: ${go}`};}}),
 check(2,'Open a board',true,'On that page, click Amiga 1200 — Rev 2B.',NONE,
  'The Amiga 1200 Rev 2B opens. The address ends /board/a1200-rev2b/ and the browser tab says “Amiga 1200 Rev 2B | Amiga PCB Workbench”.',
  {branch:async page=>{await follow(page,card(page,'a1200-rev2b'));const title=await page.title();return {pass:await viewer(page)==='a1200-rev2b'&&address(page)==='/board/a1200-rev2b/'&&title==='Amiga 1200 Rev 2B | Amiga PCB Workbench',detail:`${await at(page)}, tab “${title}”`};}}),
 check(3,'The way back',true,'With a board open, rest the mouse on the logo at the top left, then click it.',
  'The logo is only a picture: no label, and a click does nothing.','A small “App homepage” label appears, with no outline round the logo. The click opens the page with all the boards.',
  {release:async page=>{await viewer(page);const before=address(page);await page.locator('#appLogo').click();await page.waitForTimeout(500);const linked=await page.locator('a #appLogo').count();return {pass:!linked&&address(page)===before,detail:`logo is a link: ${Boolean(linked)}`};},
   branch:async page=>{await follow(page,card(page,'cd32-rev3'));const logo=page.locator('#allBoards');await logo.hover();const title=await logo.getAttribute('title'),outline=await logo.evaluate(e=>getComputedStyle(e).outlineStyle);await follow(page,logo);
    return {pass:title==='App homepage'&&outline==='none'&&address(page)==='/'&&await page.locator('#landing').count()===1,detail:`label “${title}”, outline ${outline}, then ${await at(page)}`};}}),
 check(4,'Continue with the last board',true,'On the page with all the boards, open Amiga 500 — Rev 8A, click the logo, then click the green button at the right of “Choose a board”.',
  'There is no such page. Opening the site again opens the last board by itself.','The button says “Continue with Amiga 500 — Rev 8A” and has a small picture of that board. It opens the Amiga 500.',
  {release:async page=>{await viewer(page);await choose(page,'a500-rev8a');await page.goto(PUBLIC+'/');return {pass:await viewer(page)==='a500-rev8a',detail:await at(page)};},
   branch:async page=>{await follow(page,card(page,'a500-rev8a'));await follow(page,page.locator('#allBoards'));const go=page.locator('#continueBoard');await go.waitFor();const words=await text(go);await follow(page,go);
    return {pass:words==='Continue with Amiga 500 — Rev 8A'&&await viewer(page)==='a500-rev8a',detail:`“${words}”, then ${await at(page)}`};}}),
 check(5,'The browser’s Back button',true,'On the page with all the boards, open CD32 — Rev 3. In the board menu choose Amiga 600 — Rev 2A. In the board menu choose Amiga 1200 — Rev 2B. Press the browser’s Back button once.',
  'Changing board does not change the address. Back opens the Amiga 1200 again.','The page with all the boards opens, not the Amiga 600 or the CD32. The green button says “Continue with Amiga 1200 — Rev 2B”.',
  {release:async page=>{await viewer(page);for(const id of ['cd32-rev3','a600-rev2a','a1200-rev2b'])await choose(page,id);await page.goBack();return {pass:address(page)==='/'&&await viewer(page)==='a1200-rev2b',detail:'Back: '+await at(page)};},
   branch:async page=>{await follow(page,card(page,'cd32-rev3'));await choose(page,'a600-rev2a');await choose(page,'a1200-rev2b');await page.goBack();const go=page.locator('#continueBoard');await go.waitFor();const words=await text(go);
    return {pass:address(page)==='/'&&words==='Continue with Amiga 1200 — Rev 2B',detail:`Back: ${await at(page)}, “${words}”`};}}),
 check(6,'The landing page on a phone',true,'On a phone, open https://dev.amigapcbworkbench.app/ in a private tab. Look at it upright and sideways, and scroll to the bottom.',NONE,
  'The boards are in two columns when upright. Nothing runs off the side, the text is easy to read, and the links and text at the bottom are centred.',
  {branch:async page=>{const seen=[];for(const [width,height] of [[390,844],[844,390]]){await page.setViewportSize({width,height});seen.push(await page.evaluate(()=>({columns:new Set([...document.querySelectorAll('.board')].map(e=>Math.round(e.getBoundingClientRect().x))).size,wide:document.documentElement.scrollWidth>innerWidth,foot:document.querySelector('.foot')&&getComputedStyle(document.querySelector('.foot')).textAlign})));}
    return {pass:seen[0].columns===2&&seen.every(s=>!s.wide&&s.foot==='center'),detail:`upright ${seen[0].columns} columns, sideways ${seen[1].columns}; runs off the side: ${seen.some(s=>s.wide)}; foot ${seen[0].foot}`};}},{device:'phone'}),
 check(7,'There and back on a phone',true,'On the phone, tap CD32 — Rev 3, then tap the logo at the top.',NONE,
  'The board opens and works as usual. The logo takes you back, and the Continue button is now there, below “Choose a board”.',
  {branch:async page=>{await follow(page,card(page,'cd32-rev3'),'tap');const board=await viewer(page);await follow(page,page.locator('#allBoards'),'tap');await page.locator('#continueBoard').waitFor();
    const below=await page.evaluate(()=>document.getElementById('continueBoard').getBoundingClientRect().top>=document.getElementById('chooseTitle').getBoundingClientRect().bottom);return {pass:board==='cd32-rev3'&&address(page)==='/'&&below,detail:`${board}, then ${await at(page)}, button below the heading: ${below}`};}},{device:'phone'}),
 check(8,'The board menu and reload',false,'On the page with all the boards, open CD32 — Rev 3. In the board menu choose Amiga 600 — Rev 2A, then press F5.',
  'The Amiga 600 opens and stays after F5. The address does not change.','The Amiga 600 opens and stays after F5. The address ends /board/a600-rev2a/.',
  Object.fromEntries(['release','branch'].map(version=>[version,async page=>{if(version==='release'){await viewer(page);await choose(page,'cd32-rev3');}else await follow(page,card(page,'cd32-rev3'));
   await choose(page,'a600-rev2a');await page.reload();return {pass:await viewer(page)==='a600-rev2a'&&address(page)===(version==='release'?'/':'/board/a600-rev2a/'),detail:await at(page)};}]))),
 check(9,'An old link to a board',false,'Open https://dev.amigapcbworkbench.app/?board=cd32-rev3',
  'The CD32 Rev 3 opens. The address keeps ?board=cd32-rev3.','The CD32 Rev 3 opens. The address becomes /board/cd32-rev3/.',
  Object.fromEntries([['release','/?board=cd32-rev3'],['branch','/board/cd32-rev3/']].map(([version,wanted])=>[version,async(page,site)=>{await page.goto(site+'/?board=cd32-rev3');await page.waitForURL(url=>url.pathname+url.search===wanted,{timeout:10000}).catch(()=>{});return {pass:await viewer(page)==='cd32-rev3'&&address(page)===wanted,detail:await at(page)};}]))),
 check(10,'An old link to a board that does not exist',false,'In a private window, open https://dev.amigapcbworkbench.app/?board=nothing',
  'The Amiga 600 Rev 2A opens, with no message.',`The page with all the boards opens, and says “${UNKNOWN}”`,
  {release:async(page,site)=>{await page.goto(site+'/?board=nothing');return {pass:await viewer(page)==='a600-rev2a',detail:await at(page)};},
   branch:async(page,site)=>{await page.goto(site+'/?board=nothing');await page.waitForLoadState('load');const message=page.locator('#unknownBoard'),words=await message.count()?await text(message):'no message';return {pass:words===UNKNOWN,detail:`“${words}”`};}}),
 check(11,'An address that does not exist',false,'Open https://dev.amigapcbworkbench.app/nothing',
  '“Page not found”, with the link “Open Amiga PCB Workbench”.','“Page not found”, with the link “See all boards”.',
  Object.fromEntries([['release','Open Amiga PCB Workbench'],['branch','See all boards']].map(([version,wanted])=>[version,async(page,site)=>{await page.goto(site+'/nothing');const seen=[await text(page.locator('h1')),await text(page.locator('a').first())];return {pass:same(seen,['Page not found',wanted]),detail:seen.join(', ')};}]))),
 check(12,'The development notice',false,'On the development site, look at the top of the landing page. Then open a board and look at the top of the Settings menu.',
  'The notice is in the Settings menu.','The notice is in both places, and says which pull request, branch and commit is shown.',
  {release:async page=>{await viewer(page);await page.locator('#developmentNotice').waitFor({state:'attached'});return {pass:await page.locator('#settingsMenu #developmentNotice').count()===1,detail:'in the Settings menu'};},
   branch:async page=>{const wanted=/^Development site, for testing\..*Showing the walk of issue 268, commit [0-9a-f]{7}\.$/,home=page.locator('#landingNotices #developmentNotice');const first=await home.count()?await text(home):'none';if(first!=='none')await follow(page,card(page,'cd32-rev3'));
    await page.locator('#settingsToggle').click();const menu=await text(page.locator('#settingsMenu #developmentNotice'));return {pass:wanted.test(first)&&wanted.test(menu),detail:`landing page “${first}”; menu “${menu}”`};}},{site:DEV}),
 check(13,'Links and analytics notice on the public site',false,'This shows only on the public site, so you cannot see it until a release. Look at the bottom of the landing page. Then open a board and look at the end of the Settings menu.',
  `The Settings menu says “${OLD_NOTICE}”`,`Both say “${NOTICE}” The landing page has Download offline version, Release notes, GitHub project and Report an issue.`,
  {release:async page=>{await viewer(page);const words=(await page.locator('#analyticsNotice').textContent()).trim();return {pass:words===OLD_NOTICE,detail:`“${words}”`};},
   branch:async page=>{const links=await page.locator('#siteLinks a').evaluateAll(all=>all.map(a=>a.firstChild.textContent.trim())),first=await page.locator('#siteNotes #analyticsNotice').count()?await text(page.locator('#analyticsNotice')):'none';if(first!=='none')await follow(page,card(page,'cd32-rev3'));
    const menu=(await page.locator('#settingsMenu #analyticsNotice').textContent()).trim();return {pass:first===NOTICE&&menu===NOTICE&&same(links,['Download offline version','Release notes','GitHub project','Report an issue']),detail:`links ${links.join(', ')||'none'}; landing page “${first}”; menu “${menu}”`};}},{site:PUBLIC}),
 check(14,'The keyboard',false,'Open a board. Press Tab once, then Enter.','Tab does not stop at the logo.','Tab puts an outline round the logo, and Enter opens the page with all the boards.',
  {release:async page=>{await viewer(page);await page.keyboard.press('Tab');const id=await page.evaluate(()=>document.activeElement.id);return {pass:!await page.locator('a #appLogo').count(),detail:'focus on '+id};},
   branch:async page=>{await follow(page,card(page,'cd32-rev3'));await page.keyboard.press('Tab');const seen=await page.evaluate(()=>[document.activeElement.id,getComputedStyle(document.activeElement).outlineStyle]);await Promise.all([page.waitForEvent('load'),page.keyboard.press('Enter')]);
    return {pass:seen[0]==='allBoards'&&seen[1]!=='none'&&address(page)==='/',detail:`focus on ${seen[0]}, outline ${seen[1]}, then ${await at(page)}`};}}),
 check(15,'Unchanged: README pictures',false,'Open a board, then Settings, then README.','The same.','The README opens with its pictures.',
  Object.fromEntries(['release','branch'].map(version=>[version,async page=>{if(version==='branch')await follow(page,card(page,'cd32-rev3'));else await viewer(page);await page.locator('#settingsToggle').click();await page.locator('#openReadme').click();await page.waitForFunction(()=>document.querySelectorAll('#readmeDocument img').length>0);
   const seen=await page.locator('#readmeDocument img').evaluateAll(all=>Promise.all(all.map(async i=>{i.loading='eager';await i.decode().catch(()=>{});return i.naturalWidth>0;})));return {pass:seen.every(Boolean),detail:`${seen.filter(Boolean).length} of ${seen.length} pictures load`};}]))),
 check(16,'Unchanged: selecting a net',false,'Open Amiga 1200 — Rev 2B. Type CCK in the search box and choose the first result.','The same.','The Connection details panel lists the six pads of the CCK net.',
  Object.fromEntries(['release','branch'].map(version=>[version,async page=>{if(version==='branch')await follow(page,card(page,'a1200-rev2b'));else{await viewer(page);await choose(page,'a1200-rev2b');}await page.locator('#search').fill('CCK');await page.locator('#searchResults [role=option]').first().click();
   await page.waitForFunction(()=>document.querySelectorAll('#connectedPads tbody tr').length>0);const rows=await page.locator('#connectedPads tbody tr').count();return {pass:rows===6,detail:rows+' pads'};}]))),
 check(17,'Unchanged: the offline app',false,'Open index.html from the folder on your computer, not from the website.','The same.','The viewer opens at once, with no landing page.',
  Object.fromEntries(['release','branch'].map(version=>[version,async(page,site,folder)=>{await page.goto(pathToFileURL(path.join(folder,'offline','index.html')).href);const board=await viewer(page);return {pass:board==='a600-rev2a'&&!await page.locator('#landing,#allBoards').count(),detail:'opens '+(board||'another page')};}]))),
 check(18,'Pictures of the features',true,'Open https://dev.amigapcbworkbench.app/ and watch the picture beside the introduction for a minute.',NONE,
  'It changes by itself every five seconds, through ten close-ups of boards, each with a short caption, and then starts again. There are no buttons over it. The pictures are sharp, and the captions are easy to read and match what you see.',
  {branch:async page=>{const seen=[];const start=Date.now();
    while(seen.length<11&&Date.now()-start<70000){const words=await text(page.locator('#featureCaption'));if(words!==seen.at(-1))seen.push(words);await page.waitForFunction(old=>document.getElementById('featureCaption').textContent!==old,words,{timeout:20000});}
    const buttons=await page.locator('#features').locator('a,button,input').count(),broken=await page.evaluate(()=>[...document.querySelectorAll('#features img')].filter(i=>!i.naturalWidth).length);
    return {pass:new Set(seen).size===10&&seen[10]===seen[0]&&!buttons&&!broken,detail:`${new Set(seen).size} captions, then “${seen[10]}” again; ${buttons} controls; ${broken} broken pictures; ${((Date.now()-start)/10000).toFixed(1)} s each`};}}),
 check(19,'Pictures when less movement is asked for',false,'Set your device to reduce motion (in Windows: Settings, Accessibility, Visual effects, Animation effects off). Open the landing page.',NONE,
  'The first picture stays and does not change.',
  {branch:async page=>{await page.emulateMedia({reducedMotion:'reduce'});const before=await text(page.locator('#featureCaption'));const changed=await page.waitForFunction(old=>document.getElementById('featureCaption').textContent!==old,before,{timeout:11000}).then(()=>true,()=>false);return {pass:!changed&&before==='Highlight a whole connection',detail:`“${before}”, changed in 11 s: ${changed}`};}}),
 check(20,'Back on a phone',true,'On your phone, open the landing page. Tap CD32 — Rev 3. In the board menu choose Amiga 600 — Rev 2A. Go back, with the phone’s back gesture or button.',NONE,
  'The page with all the boards opens. On an upright phone it has no picture beside the introduction, as before.',
  {branch:async page=>{const picture=await page.locator('#features').isVisible();await follow(page,card(page,'cd32-rev3'),'tap');await choose(page,'a600-rev2a');await page.goBack();return {pass:address(page)==='/'&&await page.locator('#landing').count()===1&&!picture,detail:`${await at(page)}; picture: ${picture}`};}},{device:'phone'}),
 check(21,'Back after a link from another site',false,'On another website, follow a link to https://dev.amigapcbworkbench.app/board/cd32-rev3/. In the board menu choose Amiga 600 — Rev 2A. Press Back.',NONE,
  'The other website opens again.',
  {branch:async(page,site)=>{await page.goto(OTHER);await follow(page,page.locator('a'));await choose(page,'a600-rev2a');await page.goBack();return {pass:page.url()===OTHER,detail:'Back: '+page.url()};}})
];
const checks=allChecks.filter(item=>!only.length||only.includes(item.id));

async function runOne(browser,item,version,folder){
 const site=item.site||(version==='release'?PUBLIC:DEV),context=await browser.newContext(DEVICES[item.device]),errors=[];
 context.setDefaultTimeout(control?8000:20000); // In the control most steps cannot be done, and each waits this long.
 await context.route(/^https?:\/\//,route=>{
  const url=new URL(route.request().url());if(url.href===OTHER)return route.fulfill({contentType:'text/html',body:`<a href="${site}/board/cd32-rev3/">CD32</a>`});
  if(url.origin!==PUBLIC&&url.origin!==DEV)return route.abort();
  let file=decodeURIComponent(url.pathname).slice(1);if(!file||file.endsWith('/'))file+='index.html';
  const full=path.join(folder,'online',file);
  if(!fs.existsSync(full)||!fs.statSync(full).isFile())return route.fulfill({status:404,contentType:'text/html',body:fs.readFileSync(path.join(folder,'online','404.html'))});
  let body=fs.readFileSync(full);
  // The public site always serves a release, so the new version says that it is one there.
  if(file==='js/version.js'&&url.origin===PUBLIC)body=body.toString('utf8').replace(/development: true \}/,'development: false }');
  return route.fulfill({body,contentType:TYPES[path.extname(file)]||'application/octet-stream'});
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 let result;
 try{
  await page.goto(site+'/');await page.waitForLoadState('load');
  // A check that says only that the release cannot do it has no steps of its own there.
  result=await (item.runs[version]||absent)(page,site,folder);
 }catch(error){result={pass:false,detail:'could not be done: '+error.message.split('\n')[0]};}
 await context.close();
 return errors.length?{pass:false,detail:`${result.detail}; page errors: ${errors.join('; ')}`}:result;
}

(async()=>{
 const root=path.resolve(__dirname,'../..'),work=fs.mkdtempSync(path.join(os.tmpdir(),'pcb-268-walk-'));let browser;
 try{
  const make=(name,reference)=>{const folder=path.join(work,name),{contents,commit:sha}=buildOnline({root,out:path.join(folder,'online'),commit:reference,noIndex:true,developmentSource:'the walk of issue 268'});
   // The offline app is the repository's own pages and the same other files.
   const git=file=>require('node:child_process').execFileSync('git',['show',`${sha}:${file}`],{cwd:root,maxBuffer:1<<26});
   for(const [file,bytes] of contents){if(/^(?:online-only|board)\/|^(?:404\.html|_headers|sitemap\.xml)$/.test(file))continue;const to=path.join(folder,'offline',file);fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,file.endsWith('.html')?git(file):bytes);}
   return {folder,sha};};
  const release=make('release',RELEASE),branch=control?release:make('branch',commit);
  browser=await playwright.chromium.launch({headless:true});
  console.log(`Chromium ${browser.version()}; release ${RELEASE} (${release.sha.slice(0,7)}); new version ${branch.sha.slice(0,7)}${control?' (control: the release)':''}`);
  const jobs=checks.flatMap(item=>['release','branch'].map(version=>({item,version}))),results=new Map();
  const worker=async()=>{for(let job;(job=jobs.shift());)results.set(job.item.id+job.version,await runOne(browser,job.item,job.version,(job.version==='release'?release:branch).folder));};
  await Promise.all([worker(),worker(),worker()]);
  let failed=0;
  for(const item of checks)for(const version of ['release','branch']){const result=item[version+'Result']=results.get(item.id+version);if(!result.pass)failed++;console.log(`${result.pass?'PASS':'FAIL'} ${item.id} ${version==='release'?RELEASE:'new version'}: ${item.name} — ${result.detail}`);}
  if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({chromium:browser.version(),release:RELEASE,commit:branch.sha,checks:checks.map(({runs,...rest})=>rest)},null,1));
  console.log(`${checks.length*2-failed} passed, ${failed} failed`);process.exitCode=failed?1:0;
 }finally{if(browser)await browser.close();fs.rmSync(work,{recursive:true,force:true,maxRetries:5});}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
