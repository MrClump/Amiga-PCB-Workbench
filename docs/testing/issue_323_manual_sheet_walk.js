'use strict';
// Issue #323 manual test sheet walk: the websites' feedback form, the privacy statement and the renamed link. It
// follows each check of the owner's sheet on the latest release's website and on the new one, each in a fresh
// browser, and prints one result per check and version. A pass means that version did what the sheet's expected
// column for it says. The sheet's Automated columns are filled from this output, never by judgement.
//
// Each version is its website as scripts/build_online.js builds it, answered from disk at the development site's
// address. The Worker is stood in for, so nothing is sent; what only the real one can show is left to the owner.
// Usage: node docs/testing/issue_323_manual_sheet_walk.js <release site dir> <new site dir> [--json=<file>] [--control]
// Make each site with: node scripts/build_online.js --out=<dir>, the release's in a worktree of its tag.
// --control puts the release in the new version's slot, to show that the checks tell the versions apart.
const fs=require('node:fs');const path=require('node:path');
const {chromium}=require('playwright');
const {waitForApp}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const jsonFile=(process.argv.find(a=>a.startsWith('--json='))||'').slice(7),control=process.argv.includes('--control');
if(args.length!==2){console.error('Usage: node docs/testing/issue_323_manual_sheet_walk.js <release site dir> <new site dir> [--json=file] [--control]');process.exit(2);}
const versions={release:path.resolve(args[0]),branch:path.resolve(args[control?0:1])};
const SITE='https://dev.amigapcbworkbench.app',WORKER='https://api.amigapcbworkbench.app/feedback';
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg'};
const BOARD=`On the development site, open Amiga 600 — Rev 2A.`;
const MENU=name=>`${BOARD} Click the Settings button (three lines, top right), then ${name}.`;
const NONE='There is no such item: the website has no feedback form or privacy statement.';

async function open(browser,folder,address,{viewport={width:1280,height:800},hasTouch=false}={}){
 const context=await browser.newContext({viewport,hasTouch,isMobile:hasTouch}),sent=[],errors=[],reply={status:200};
 await context.route(/^https:\/\//,async route=>{
  const url=new URL(route.request().url());
  if(url.href===WORKER){
   sent.push(route.request().postDataJSON());
   if(reply.status===0)return route.abort();
   return route.fulfill({status:reply.status,contentType:'application/json',headers:{'access-control-allow-origin':SITE},body:'{}'});
  }
  const file=path.join(folder,url.pathname.replace(/(^|\/)$/,'$1index.html'));
  return url.origin===SITE&&fs.existsSync(file)?route.fulfill({body:fs.readFileSync(file),contentType:TYPES[path.extname(file)]}):route.fulfill({status:404,body:''});
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.goto(SITE+address);
 if(address.startsWith('/board/'))await waitForApp(page,60000);
 await page.waitForLoadState('load');
 return {context,page,sent,errors,reply};
}
const menuText=async page=>{await page.locator('#settingsToggle').click();return (await page.locator('#settingsMenu').innerText()).replace(/\s+/g,' ');};
const choose=async(page,id)=>{await page.locator('#settingsToggle').click();await page.locator('#'+id).click();};
const status=page=>page.locator('#feedbackDialog [role=status]').innerText();
const says=async(page,start)=>{await page.waitForFunction(start=>document.querySelector('#feedbackDialog [role=status]').textContent.startsWith(start),start);return status(page);};
const isOpen=(page,id)=>page.evaluate(id=>Boolean(document.getElementById(id)?.open),id);
// The release's website has no form to use.
const absent=async page=>{const n=await page.locator('#sendFeedback, #openPrivacy').count();return {pass:!n,detail:`Send feedback or Privacy items: ${n}`};};
const check=(yourCheck,name,steps,expected,run,more={})=>({yourCheck,name,steps,release:NONE,branch:expected,address:'/board/a600-rev2a/',run:(app,version)=>version==='release'?absent(app.page):run(app),...more});

const checks=[
 check(true,'A real message arrives',`${MENU('Send feedback')} Choose Idea, type Test 1 in Message, put an email address of yours in the address box and click Send. Then look in the mailbox the messages go to, and start a reply to the message (no need to send it).`,
  'The form says Thank you. Your message has been sent. An email arrives with the subject Feedback: Idea, giving the address you typed, the app version, the board Amiga 600 — Rev 2A and Test 1. The reply is addressed to the address you typed.',
  async({page,sent})=>{await choose(page,'sendFeedback');await page.getByLabel('Idea').check();await page.locator('#fbMessage').fill('Test 1');await page.locator('#fbEmail').fill('owner@example.com');await page.locator('#fbSend').click();await says(page,'Thank you.');
   const [m]=sent;return {pass:sent.length===1&&m.type==='idea'&&m.message==='Test 1'&&m.board==='Amiga 600 — Rev 2A'&&m.email==='owner@example.com'&&/^v\d/.test(m.version),detail:`sent to a stand-in: ${JSON.stringify(m)}. That an email arrives is not automatable.`};}),
 check(true,'How the form and the privacy statement look, and the wording',`${MENU('Send feedback')} Look at the form, then click Privacy statement and read it all.`,
  'Both windows are tidy and easy to read in your browser, and you are content to publish every sentence of the statement as it stands.',
  async({page})=>{await choose(page,'sendFeedback');await page.locator('#fbPrivacy').click();const t=await page.locator('#privacyDialog').innerText();return {pass:await isOpen(page,'privacyDialog')&&t.includes('up to 6 months'),detail:'Both windows open and the statement gives 6 months. Looks and wording are not automatable.'};}),
 check(true,'The form on your phone',`On your phone, open the development site. At the foot of the front page, tap Send feedback. Tap in Message, type a few words and scroll to the Send button. Do not send.`,
  'The form fits the screen, can be scrolled to Send with the keyboard open, and the Board says Not applicable.',
  async({page})=>{await page.locator('#siteLinks #sendFeedback').tap();await page.locator('#fbMessage').fill('A few words');await page.locator('#fbSend').scrollIntoViewIfNeeded();const board=await page.locator('#fbBoard').inputValue(),fits=await page.evaluate(()=>{const b=document.getElementById('feedbackDialog').getBoundingClientRect();return b.left>=0&&b.right<=innerWidth;});return {pass:board===''&&fits,detail:`emulated phone: fits the width: ${fits}; board value: "${board}". The keyboard is not automatable.`};},
  {address:'/',options:{viewport:{width:390,height:780},hasTouch:true}}),

 {yourCheck:false,name:'The Settings menu',address:'/board/a600-rev2a/',steps:MENU('look at the links in the menu'),
  release:'The links include GitHub project, then Report an issue.',branch:'The links include GitHub project, Raise GitHub Issue, Send feedback and Privacy, in that order.',
  run:async({page},version)=>{const t=await menuText(page),wanted=version==='release'?/GitHub project.*Report an issue/:/GitHub project.*Raise GitHub Issue.*Send feedback.*Privacy/,extra=version==='release'?/Send feedback|Privacy/:/Report an issue/;return {pass:wanted.test(t)&&!extra.test(t),detail:(t.match(/GitHub project.{0,80}/)||[t.slice(-80)])[0]};}},
 check(false,'The board starts as the open one and can be changed',`${MENU('Send feedback')} Look at Board, then open the list.`,
  'Board shows Amiga 600 — Rev 2A. The list starts with Not applicable and then has every board.',
  async({page})=>{await choose(page,'sendFeedback');const value=await page.locator('#fbBoard').inputValue(),list=await page.locator('#fbBoard option').allTextContents();return {pass:value==='a600-rev2a'&&list[0]==='Not applicable'&&list.length>10,detail:`chosen: ${value}; ${list.length} entries, first ${list[0]}`};}),
 check(false,'No message, or a mistyped address',`${MENU('Send feedback')} Click Send with the message empty. Then type Test in Message, type abc as the email address and click Send.`,
  'First it says Please write a message. Then it says Please check the email address. Nothing is sent.',
  async({page,sent})=>{await choose(page,'sendFeedback');await page.locator('#fbSend').click();const a=await says(page,'Please write');await page.locator('#fbMessage').fill('Test');await page.locator('#fbEmail').fill('abc');await page.locator('#fbSend').click();const b=await says(page,'Please check');return {pass:!sent.length,detail:`${a} / ${b} Requests: ${sent.length}`};}),
 check(false,'Sending while offline keeps the message',`${MENU('Send feedback')} Type Test in Message, disconnect your computer from the network and click Send.`,
  'It says The message could not be sent. Check your connection and try again. Your message is still there.',
  async({page,reply})=>{await choose(page,'sendFeedback');await page.locator('#fbMessage').fill('Test');reply.status=0;await page.locator('#fbSend').click();const t=await says(page,'The message could not'),kept=await page.locator('#fbMessage').inputValue();return {pass:/Check your connection/.test(t)&&kept==='Test',detail:`${t} Kept: ${kept}`};}),
 check(false,'A second message within a minute',`${MENU('Send feedback')} Send a message, then at once send another.`,
  'It asks you to wait a minute, and the second message is still there. Cloudflare counts only approximately, so the real service may sometimes let it through.',
  async({page,reply})=>{await choose(page,'sendFeedback');reply.status=429;await page.locator('#fbMessage').fill('Again');await page.locator('#fbSend').click();const t=await says(page,'Please wait'),kept=await page.locator('#fbMessage').inputValue();return {pass:kept==='Again',detail:`with a stand-in that refuses: ${t} Kept: ${kept}`};}),
 check(false,'Closing keeps what was typed, and the board ignores the keys',`${MENU('Send feedback')} Type Half written. Click the Type heading, press Space and +, then press Esc. Open Send feedback again.`,
  'The board does not turn over or zoom behind the form, Esc closes it, and Half written is still there.',
  async({page})=>{const view=()=>page.evaluate(()=>document.getElementById('sideToggle').dataset.side+document.getElementById('status').textContent);await choose(page,'sendFeedback');await page.locator('#fbMessage').fill('Half written');const before=await view();await page.locator('#feedbackDialog legend').click();await page.keyboard.press('Space');await page.keyboard.press('+');const after=await view();await page.keyboard.press('Escape');const shut=!await isOpen(page,'feedbackDialog');await choose(page,'sendFeedback');const kept=await page.locator('#fbMessage').inputValue();return {pass:before===after&&shut&&kept==='Half written',detail:`board unchanged: ${before===after}; closed: ${shut}; kept: ${kept}`};}),
 check(false,'Privacy from the menu',`${MENU('Privacy')} Then click outside the window.`,
  'The statement opens in a window over the board, not as a new page, and a click outside closes it.',
  async({page})=>{const address=page.url();await choose(page,'openPrivacy');const shown=await isOpen(page,'privacyDialog');await page.mouse.click(10,400);await page.locator('#privacyDialog[open]').waitFor({state:'detached'});return {pass:shown&&page.url()===address&&page.context().pages().length===1,detail:`opened: ${shown}; same page: ${page.url()===address}; closed by a click outside`};}),
 check(false,'The front page',`Open the development site's front page and click Privacy at its foot, close it, then click Send feedback.`,
  'Both open over the front page, and Board says Not applicable.',
  async({page})=>{await page.locator('#siteLinks #openPrivacy').click();const a=await isOpen(page,'privacyDialog');await page.locator('#privacyDialog .fb-close').click();await page.locator('#siteLinks #sendFeedback').click();const b=await isOpen(page,'feedbackDialog'),board=await page.locator('#fbBoard').inputValue();return {pass:a&&b&&board==='',detail:`privacy: ${a}; form: ${b}; board value: "${board}"`};},{address:'/'})
];

async function walk(browser,version,item){
 let app;
 try{app=await open(browser,versions[version],item.address,item.options);const got=await item.run(app,version);return app.errors.length?{pass:false,detail:'page errors: '+app.errors.join('; ')}:got;}
 catch(error){return {pass:false,detail:String(error.message).split('\n').slice(0,3).join(' ')};}
 finally{await app?.context.close();}
}
(async()=>{
 const browser=await chromium.launch(),out=checks.map((c,n)=>({n:n+1,name:c.name,yourCheck:c.yourCheck?'Needed':'Not needed',steps:c.steps,release:c.release,branch:c.branch}));
 for(const [n,c] of checks.entries())for(const v of ['release','branch']){const got=out[n][v+'Result']=await walk(browser,v,c);console.log(n+1,v,got.pass?'PASS':'FAIL',got.detail.slice(0,230));}
 const version=browser.version();await browser.close();
 if(jsonFile)fs.writeFileSync(jsonFile,JSON.stringify({chromium:version,date:new Date().toISOString().slice(0,10),control,checks:out},null,1));
})().catch(error=>{console.error(error);process.exit(1);});
