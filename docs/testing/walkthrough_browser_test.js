'use strict';
// The walkthrough, "Take the tour" (issue #335). Checks in a real browser, from disk, that:
// - Settings and the Projects window open it in a window of the app, which closes again; a phone is offered neither;
// - it plays a step with the voice, under the app's content policy, and Forward flashes only when it can be pressed,
//   and not for a device that asks for reduced motion;
// - a copy without the walkthrough, as in the default ZIP, offers it nowhere (issue #353);
// - the last step leads to "End of the demo", and a screen held upright has the card under the picture.
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');const {pathToFileURL}=require('node:url');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
const address=file=>pathToFileURL(path.join(root,file)).href;
function assert(ok,message,detail){if(!ok)throw new Error(message+(detail===undefined?'':': '+JSON.stringify(detail)));}

async function open(browser,file,options={}){
 const context=await browser.newContext({viewport:{width:1366,height:768},...options});
 // What the page's content policy refused, and the steps cut to nothing: the holds of the slides are reading time.
 await context.addInitScript(()=>{
  window.refused=[];addEventListener('securitypolicyviolation',e=>window.refused.push(e.violatedDirective+' '+e.blockedURI));
  {const later=window.setTimeout;window.setTimeout=(run,ms,...rest)=>later(run,Math.min(ms,20),...rest);HTMLMediaElement.prototype.play=function(){this.muted=true;return Promise.reject(new Error('not in a test'));};}
 });
 const page=await context.newPage(),errors=[];
 page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
 await page.goto(address(file));
 return {context,page,errors};
}
// The app wires its menus once the board has loaded.
const ready=page=>page.waitForFunction(()=>Boolean(window.PCB_BOARD?.manifest)&&document.getElementById('status')?.textContent!=='Loading board data…',null,{timeout:90000});
const forward=page=>page.locator('.walk-buttons button.is-main');
const animation=page=>forward(page).evaluate(el=>getComputedStyle(el).animationName);

const openTour=async(page,opener,button)=>{await page.locator(opener).click();await page.locator(button).click();await page.locator('#tourDialog[open] .walk-start:visible').waitFor();};
const shut=page=>page.waitForFunction(()=>!document.getElementById('tourDialog').open);

async function entries(browser){
 const {context,page,errors}=await open(browser,'index.html');
 await ready(page);
 await openTour(page,'#settingsToggle','#takeTour');
 await page.locator('#tourClose').click();await shut(page);
 await openTour(page,'#projects','#projectsDialog .tour-open');
 assert(!await page.locator('#projectsDialog').isVisible(),'the Projects window gives way to the tour');
 await page.keyboard.press('Escape');await shut(page);
 assert(!errors.length,'errors in the app',errors);await context.close();
}

async function slides(browser){
 const {context,page,errors}=await open(browser,'index.html');
 await ready(page);
 await openTour(page,'#settingsToggle','#takeTour');
 assert(await page.locator('#walkChapters button').count()===6&&await page.locator('#walkChapters button:enabled').count()===6,'all six chapters can be chosen');
 // The voice loads under the app's content policy.
 const sound=await page.evaluate(()=>new Promise(done=>{const a=new Audio('tour-slides/chapter-1/fable-1.mp3');a.onloadeddata=()=>done('loaded');a.onerror=()=>done('refused');a.load();}));
 assert(sound==='loaded','the voice does not load',sound);
 await page.locator('.walk-start-quiet').click();
 assert(await page.locator('.walk-sound').getAttribute('aria-pressed')==='true','Start without sound starts muted');
 // Sent to the button itself: with the holds cut to nothing, the card it is on is still moving.
 await page.locator('.walk-sound').dispatchEvent('click');
 assert(await page.locator('.walk-sound').getAttribute('aria-pressed')==='false','the sound can be put on after the start');
 await page.locator('#tourClose').click();await shut(page);
 await openTour(page,'#settingsToggle','#takeTour');
 await page.locator('#walkChapters button').nth(2).click();
 await page.locator('.walk-start-quiet:visible').waitFor();
 assert(!await page.locator('.walk-card').isVisible(),'choosing a chapter does not start it');
 await page.locator('#walkChapters button').nth(0).click();
 await page.locator('.walk-start:visible').click();
 assert(await page.locator('.walk-sound').getAttribute('aria-pressed')==='false','Start with sound starts with it');
 await page.locator('.walk-buttons button.is-main:enabled').waitFor();
 assert((await page.locator('.walk-card small').textContent()).startsWith('CHAPTER 1 '),'the card has the number the script gives the chapter');
 assert(await animation(page)==='walk-flash','Forward should flash');
 await page.emulateMedia({reducedMotion:'reduce'});
 assert(await animation(page)==='none','Forward should stay still with reduced motion');
 const steps=Number((await page.locator('.walk-card small').textContent()).split(' OF ')[1]);
 for(let n=1;n<=steps;n++){
  await forward(page).click();
  if(n<steps)await page.locator('.walk-card small',{hasText:'STEP '+(n+1)+' OF'}).waitFor();
  if(n<steps)await page.locator('.walk-buttons button.is-main:enabled').waitFor();
 }
 await page.locator('.walk-card h3',{hasText:'End of the demo'}).waitFor();
 assert(await forward(page).isDisabled(),'there is nothing after the end');
 assert(await animation(page)==='none','Forward should not flash when it cannot be pressed');
 await page.setViewportSize({width:820,height:1180});
 await page.waitForFunction(()=>{const card=document.querySelector('.walk-card').getBoundingClientRect(),picture=document.getElementById('walkScreen').getBoundingClientRect();return card.top>=picture.bottom&&card.bottom<=innerHeight;});
 const refused=await page.evaluate(()=>window.refused);
 assert(!refused.length,'the content policy refused something',refused);
 assert(!errors.length,'errors in the walkthrough',errors);
 await page.locator('.walk-buttons button',{hasText:'Exit'}).click();
 await page.locator('.walk-start:visible').waitFor();
 assert(await page.locator('#tourDialog').isVisible(),'Exit leaves the chapter, not the window');
 await context.close();
}

async function phone(browser){
 const {context,page}=await open(browser,'index.html',{viewport:{width:390,height:844},userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile/15E148'});
 await ready(page);
 await page.locator('#settingsToggle').click();
 await page.locator('#openReadme').waitFor();
 assert(!await page.locator('#takeTour').isVisible()&&!await page.locator('#projects').isVisible(),'a phone is offered the tour');
 await context.close();
}

// The default ZIP has everything but tour-slides/ (issue #353).
async function without(browser){
 const copy=fs.mkdtempSync(path.join(os.tmpdir(),'pcb-no-tour-'));
 try{
  for(const name of ['index.html','assets','css','js','data'])fs.cpSync(path.join(root,name),path.join(copy,name),{recursive:true});
  const context=await browser.newContext({viewport:{width:1366,height:768}}),page=await context.newPage(),errors=[];
  page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
  await page.goto(pathToFileURL(path.join(copy,'index.html')).href);
  await ready(page);
  await page.locator('#settingsToggle').click();
  await page.locator('#openReadme').waitFor();
  assert(!await page.locator('#takeTour').isVisible(),'Settings offers a walkthrough that is not there');
  await page.keyboard.press('Escape');
  await page.locator('#projects').click();
  await page.locator('#projectsDialog[open] .backup-box, #projectsDialog[open] .project-row').first().waitFor();
  assert(!await page.locator('#projectsDialog .tour-open').count(),'the Projects window offers a walkthrough that is not there');
  assert(!errors.length,'errors without the walkthrough',errors);await context.close();
 }finally{fs.rmSync(copy,{recursive:true,force:true});}
}

(async()=>{
 const results=[];
 for(const name of option('browsers','chromium,firefox').split(',')){
  assert(engines[name],'Unknown browser: '+name);
  const browser=await engines[name].launch({headless:true});
  try{for(const check of [entries,slides,phone,without])await check(browser);}finally{await browser.close();}
  results.push(name);
 }
 console.log('Walkthrough: passed in '+results.join(' and '));
})().catch(error=>{console.error(error);process.exit(1);});
