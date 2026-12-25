'use strict';
// Diagnosis only, issue #238. freeze.js <variant> <minutes>. Repeats rounds of: narrow window, wide window, click Fit.
// A page that stops answering ends the round, after a look at what its process is doing.
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),{execSync}=require('node:child_process');
const [variant,mins]=[process.argv[2],Number(process.argv[3]||12)],root=path.resolve('.');
if(variant!=='canvas')process.argv.push('--drawing=svg');
const {boardContext,waitForApp,switchBoard}=require('../docs/testing/ui_helpers.js');
const {chromium}=require('playwright');
const wait=ms=>new Promise(r=>setTimeout(r,ms)),end=Date.now()+mins*60000;
const within=(p,ms)=>Promise.race([Promise.resolve(p).then(v=>({answer:v}),e=>({error:e.message.split('\n')[0]})),wait(ms).then(()=>({none:true}))]);
const sh=c=>{try{return execSync(c,{encoding:'utf8',maxBuffer:1e8,stdio:['ignore','pipe','pipe']});}catch(e){return 'failed: '+(e.stderr||e.message).slice(0,300);}};
const frames=page=>page.evaluate(()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(d)))));
const threads=pid=>Object.fromEntries(fs.readdirSync(`/proc/${pid}/task`).map(t=>{try{const s=fs.readFileSync(`/proc/${pid}/task/${t}/stat`,'utf8'),r=s.slice(s.lastIndexOf(')')+2).split(' ');return [t,{name:s.slice(s.indexOf('(')+1,s.lastIndexOf(')')),state:r[0],cpu:Number(r[11])+Number(r[12])}];}catch{return [t,null];}}));
async function look(cdp,browserPid){
 const pids=sh(`pgrep -f -- '--type=renderer'`).trim().split('\n').concat(sh(`pgrep -f -- '--type=gpu-process'`).trim().split('\n')).filter(p=>p&&fs.existsSync(`/proc/${p}/task`));
 const a=pids.map(p=>threads(p));await wait(3000);
 pids.forEach((p,i)=>{const b=threads(p);console.log(' process',p,sh(`tr '\\0' ' ' </proc/${p}/cmdline`).match(/--type=\S+/)?.[0],Object.entries(b).map(([t,v])=>v&&{...v,t,used:v.cpu-(a[i][t]?.cpu||0)}).filter(v=>v&&(v.t===p||v.used>3||v.name==='Compositor')).map(v=>`${v.name}:${v.state}:${(v.used/3).toFixed(0)}%:${sh(`sudo cat /proc/${p}/task/${v.t}/wchan`)}`).join('  '));});
 // Answered from another thread, by interrupting script. No answer means the page is not running script.
 let paused;cdp.on('Debugger.paused',e=>{paused=e.callFrames.map(f=>`${f.functionName}@${f.url.split('/').pop()}:${f.location.lineNumber+1}`);});
 cdp.send('Debugger.pause').catch(()=>{});await wait(3000);console.log(' script stack:',paused?paused.join(' < '):'none, not running script');
 const main=pids.filter(p=>/renderer/.test(sh(`tr '\\0' ' ' </proc/${p}/cmdline`)));
 for(const p of main)console.log(` stacks of ${p}\n`+sh(`sudo timeout 60 gdb -p ${p} -batch -ex 'set pagination off' -ex 'thread apply all bt 45' 2>/dev/null`).split('\n').filter(l=>/^(Thread|#)/.test(l)).map(l=>l.slice(0,170)).join('\n').slice(0,14000));
}
let n=0,bad=0,looked=0,worst=0;
async function round(){
 const browser=await chromium.launch({headless:true}),t0=Date.now(),stop=Math.min(end,t0+120000);let frozen=false;
 if(!n)console.log(variant,browser.version());
 await Promise.all([0,1].map(async k=>{
  const page=await(await boardContext(browser,{viewport:{width:1500,height:1000}})).newPage(),cdp=await page.context().newCDPSession(page);
  page.on('pageerror',e=>console.log('page error',e.message));
  await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);await cdp.send('Debugger.enable');await cdp.send('Debugger.setSkipAllPauses',{skip:false});
  const ids=await page.evaluate(()=>[...document.querySelectorAll('#boardSelect option')].map(o=>o.value));
  const step=async(what,p)=>{const s=Date.now(),r=await within(p,15000);worst=Math.max(worst,Date.now()-s);if(r.none&&!frozen){
    const alive=await within(page.evaluate(()=>1),10000);if(!alive.none){console.log('SLOW, not frozen:',what);return p;}
    frozen=true;bad++;console.log(`FROZEN round started ${((Date.now()-t0)/1000).toFixed(0)} s ago, page ${k}, in: ${what}, after ${n} repeats`);if(looked++<2)await look(cdp);}
   if(r.error&&!frozen)throw new Error(what+': '+r.error);};
  for(let i=Math.floor(Math.random()*ids.length);Date.now()<stop&&!frozen;i++){
   const id=ids[i%ids.length];if(await page.evaluate(()=>PCB_BOARD.manifest.id)!==id)await step('switch to '+id,switchBoard(page,id));
   for(let j=0;j<12&&Date.now()<stop&&!frozen;j++){
    if(variant!=='no-resize'){await step(id+' narrow',page.setViewportSize({width:412,height:915}));await step(id+' frames',frames(page));}
    if(variant!=='no-resize')await step(id+' wide',page.setViewportSize({width:1500,height:1000}));
    if(variant==='frames-first')await step(id+' frames after wide',frames(page));
    if(variant!=='no-click')await step(id+' Fit',page.locator('#fit').click({timeout:0}));
    await step(id+' frames at end',frames(page));n++;
   }
  }
 })).catch(e=>{if(!frozen)throw e;});
 if(frozen)sh(`pkill -9 -f chrome-headless-shell`);else await browser.close();
}
(async()=>{while(Date.now()<end-20000)await round();console.log('TOTAL',variant,JSON.stringify({repeats:n,frozen:bad,worst}));process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
