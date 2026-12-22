'use strict';
// Issue #148: the ONLINE/OFFLINE flag and the online-only loader, in a real browser.
// ONLINE is forced only here: Playwright answers every http(s) request with files read from disk,
// so a page appears to be at an approved address and nothing reaches the network. The application
// has no override. Two files are changed only as they are served: index.html gets the loader's
// script tag (the online build of #149 will add it), and the loader's empty list gets one fixture
// script that counts its runs.
// - Each approved origin is ONLINE and the fixture runs once.
// - Other origins, localhost, disk, URL parameters, stored values and a sandboxed frame are
//   OFFLINE, and the fixture is never requested.
// - The flag and the origin list cannot be changed.
// - A missing online-only folder leaves the app working; a broken configuration means OFFLINE.
// If the online-only folder has been removed, the loader cases are skipped.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {waitForApp}=require('./ui_helpers.js');

const root=path.resolve(process.argv[2]||'.');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const config={window:{}};vm.runInNewContext(read('js/site-config.js'),config);
const approved=[...config.window.PCB_SITE_CONFIG.approvedOnlineOrigins];
const LOADER='online-only/online-loader.js',FIXTURE='online-only/online-fixture.js';
const hasOnlineOnly=fs.existsSync(path.join(root,LOADER));
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
const EMPTY_LIST='ONLINE_ONLY_SCRIPTS = [];';

function replaceOnce(source,find,replacement){
 assert.equal(source.split(find).length,2,`expected exactly one "${find}"`);
 return source.replace(find,()=>replacement);
}

// The body served for a path, or null for a 404. `changes` maps a path to other content, or to null.
function served(file,changes){
 if(Object.hasOwn(changes,file))return changes[file];
 if(file==='frame.html')return '<!doctype html><iframe sandbox="allow-scripts" src="/index.html"></iframe>';
 if(file===FIXTURE)return 'window.__onlineFixtureRuns=(window.__onlineFixtureRuns||0)+1;';
 const full=path.resolve(root,file);
 if(!full.startsWith(root+path.sep)||!fs.existsSync(full)||!fs.statSync(full).isFile())return null;
 if(file==='index.html')return replaceOnce(read(file),'</body>',`<script src="${LOADER}"></script>\n</body>`);
 if(file===LOADER)return replaceOnce(read(file),EMPTY_LIST,`ONLINE_ONLY_SCRIPTS = ['${FIXTURE}'];`);
 return fs.readFileSync(full);
}

// A fresh browser context and page. Collects requested paths and page errors.
async function open(browser,changes={}){
 const context=await browser.newContext();
 await context.route(/^https?:\/\//,route=>{
  const file=decodeURIComponent(new URL(route.request().url()).pathname).slice(1)||'index.html';
  const body=served(file,changes);
  return body===null?route.fulfill({status:404,body:''}):route.fulfill({body,contentType:TYPES[path.extname(file)]||'application/octet-stream'});
 });
 const page=await context.newPage(),requests=[],errors=[];
 context.on('request',request=>requests.push(request.url()));
 page.on('pageerror',error=>errors.push(error.message));
 return {context,page,requests,errors};
}
const flag=target=>target.evaluate(()=>window.PCB_ENVIRONMENT);
const runs=target=>target.evaluate(()=>window.__onlineFixtureRuns||0);
const requested=(requests,file)=>requests.filter(url=>new URL(url).pathname.endsWith('/'+file)).length;

async function load(tab,url){
 await tab.page.goto(url,{waitUntil:'load'});
 await waitForApp(tab.page,60000);
}

async function expectOnline(browser,origin){
 const tab=await open(browser);
 await load(tab,origin+'/index.html');
 assert.equal(await flag(tab.page),'ONLINE',origin);
 if(hasOnlineOnly){
  await tab.page.waitForFunction(()=>window.__onlineFixtureRuns>0);
  assert.equal(await runs(tab.page),1,origin+': the online-only script must run once');
  assert.equal(requested(tab.requests,FIXTURE),1);
 }
 assert.deepEqual(tab.errors,[],origin);
 await tab.context.close();
}

async function expectOffline(tab,url,label){
 await load(tab,url);
 assert.equal(await flag(tab.page),'OFFLINE',label);
 if(hasOnlineOnly&&url.startsWith('http')){
  assert.equal(requested(tab.requests,LOADER),1,label+': the loader itself must have been served');
 }
 assert.equal(await runs(tab.page),0,label);
 assert.equal(requested(tab.requests,FIXTURE),0,label+': no online-only script may be requested');
 assert.deepEqual(tab.errors,[],label);
}

// Tries to turn the flag on, and to widen the list, from page script.
async function tamper(page){
 return page.evaluate(()=>{
  const attempt=change=>{try{change();}catch(error){}};
  const before=window.PCB_ENVIRONMENT,list=[...window.PCB_SITE_CONFIG.approvedOnlineOrigins];
  attempt(()=>{window.PCB_ENVIRONMENT='ONLINE';});
  attempt(()=>Object.defineProperty(window,'PCB_ENVIRONMENT',{value:'ONLINE'}));
  attempt(()=>{delete window.PCB_ENVIRONMENT;});
  attempt(()=>window.PCB_SITE_CONFIG.approvedOnlineOrigins.push(location.origin));
  attempt(()=>{window.PCB_SITE_CONFIG.approvedOnlineOrigins=[location.origin];});
  return {same:window.PCB_ENVIRONMENT===before,
   listSame:JSON.stringify(window.PCB_SITE_CONFIG.approvedOnlineOrigins)===JSON.stringify(list)};
 });
}

async function run(browserName){
 const browser=await playwright[browserName].launch({headless:true});
 try{
 for(const origin of approved)await expectOnline(browser,origin);

 const {host}=new URL(approved[0]);
 const others=[`http://${host}`,`https://www.${host}`,`https://${host}:8443`,`https://${host}.`,
  `https://${host}.example.com`,'https://amiga-pcb-workbench.pages.dev','http://localhost:8000','http://127.0.0.1:8000'];
 for(const origin of others){
  const tab=await open(browser);
  if(origin===`http://${host}`){
   // .app is on the browsers' HTTPS-only list, so a browser may move this address to https before
   // any page runs. Then it is the approved origin; otherwise it must be OFFLINE.
   await load(tab,origin+'/index.html');
   const reached=await tab.page.evaluate(()=>location.origin);
   assert.equal(await flag(tab.page),reached===approved[0]?'ONLINE':'OFFLINE',origin+' reached '+reached);
  }else await expectOffline(tab,origin+'/index.html',origin);
  await tab.context.close();
 }

 // Opened from disk, unmodified.
 const disk=pathToFileURL(path.join(root,'index.html')).href;
 for(const url of [disk,disk+'?environment=ONLINE&PCB_ENVIRONMENT=ONLINE&online=1#ONLINE']){
  const tab=await open(browser);
  await expectOffline(tab,url,url);
  assert.deepEqual(tab.requests.filter(request=>request.includes('online-only')||!/^(file|data|blob):/.test(request)),[],
   'from disk: no online-only or network request');
  assert.deepEqual(await tamper(tab.page),{same:true,listSame:true},'from disk: flag and list must not change');
  await tab.context.close();
 }

 // Stored values naming ONLINE are ignored, and page script cannot turn ONLINE on.
 {
  const tab=await open(browser);
  await tab.context.addInitScript(()=>{
   for(const key of ['PCB_ENVIRONMENT','environment']){localStorage.setItem(key,'ONLINE');sessionStorage.setItem(key,'ONLINE');}
   window.name='ONLINE';
  });
  await expectOffline(tab,'http://localhost:8000/index.html','stored values');
  assert.deepEqual(await tamper(tab.page),{same:true,listSame:true},'localhost: flag and list must not change');
  await tab.context.close();
 }
 // The same on an approved origin.
 {
  const tab=await open(browser);
  await load(tab,approved[0]+'/index.html');
  assert.deepEqual(await tamper(tab.page),{same:true,listSame:true},'approved origin: flag and list must not change');
  await tab.context.close();
 }

 // The online-only folder missing: ONLINE, and the board still loads.
 {
  const tab=await open(browser,{[LOADER]:null,[FIXTURE]:null});
  await load(tab,approved[0]+'/index.html');
  assert.equal(await flag(tab.page),'ONLINE');
  assert.deepEqual(tab.errors,[],'missing folder');
  await tab.context.close();
 }

 // A broken configuration means OFFLINE, and the board still loads.
 for(const [label,content] of [['configuration missing',null],
  ['list is not a list',`window.PCB_SITE_CONFIG={approvedOnlineOrigins:'${approved[0]}'};`]]){
  const tab=await open(browser,{'js/site-config.js':content});
  await expectOffline(tab,approved[0]+'/index.html',label);
  await tab.context.close();
 }

 // A sandboxed frame at an approved address has an opaque origin.
 {
  const tab=await open(browser);
  await tab.page.goto(approved[0]+'/frame.html',{waitUntil:'load'});
  const frame=tab.page.frames().find(child=>child!==tab.page.mainFrame());
  await frame.waitForFunction(()=>window.PCB_ENVIRONMENT!==undefined);
  assert.equal(await flag(frame),'OFFLINE','sandboxed frame');
  assert.equal(await runs(frame),0);
  assert.equal(requested(tab.requests,FIXTURE),0,'sandboxed frame: no online-only script may be requested');
  await tab.context.close();
 }
 }finally{await browser.close();}
}

if(!hasOnlineOnly)console.log('No online-only folder: the loader cases are skipped');
(async()=>{const names=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').split('=')[1].split(',');for(const name of names){await run(name);console.log('PASS Online/offline environment (#148) — '+name);}})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
