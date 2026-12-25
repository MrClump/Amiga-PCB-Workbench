'use strict';
// Diagnosis only, issue #238. freeze.js <variant> <minutes>. Repeats rounds of: narrow window, wide window, click Fit.
// A page that stops answering ends the round, after a look at what its process is doing.
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url'),{execSync}=require('node:child_process');
const [variant,mins]=[process.argv[2],Number(process.argv[3]||12)],root=path.resolve('.');
if(variant!=='seq-canvas')process.argv.push('--drawing=svg');
const {boardContext,waitForApp,switchBoard}=require('../docs/testing/ui_helpers.js');
const {chromium}=require('playwright');
const wait=ms=>new Promise(r=>setTimeout(r,ms)),end=Date.now()+mins*60000;
const within=(p,ms)=>Promise.race([Promise.resolve(p).then(v=>({answer:v}),e=>({error:e.message.split('\n')[0]})),wait(ms).then(()=>({none:true}))]);
const sh=c=>{try{return execSync(c,{encoding:'utf8',maxBuffer:1e8,stdio:['ignore','pipe','pipe']});}catch(e){return 'failed: '+(e.stderr||e.message).slice(0,300);}};
const frames=page=>page.evaluate(()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(d)))));
const threads=pid=>Object.fromEntries(fs.readdirSync(`/proc/${pid}/task`).map(t=>{try{const s=fs.readFileSync(`/proc/${pid}/task/${t}/stat`,'utf8'),r=s.slice(s.lastIndexOf(')')+2).split(' ');return [t,{name:s.slice(s.indexOf('(')+1,s.lastIndexOf(')')),state:r[0],cpu:Number(r[11])+Number(r[12])}];}catch{return [t,null];}}));
function named(){
 for(const p of sh(`pgrep -f -- '--type=renderer'`).trim().split('\n').filter(p=>fs.existsSync(`/proc/${p}/task`))){
  const bt=(what)=>sh(`sudo timeout 900 gdb -p ${p} -batch -iex 'set debuginfod enabled off' -ex 'set print frame-arguments none' -ex 'set pagination off' -ex '${what}' 2>/dev/null`).split('\n').filter(l=>/^(Thread|#)/.test(l)).map(l=>l.slice(0,210)).join('\n');
  const main=bt('thread apply 1 bt 60');console.log(`NAMED main thread of ${p}\n${main}`);
  if(/WaitForCommitCompletion|CompletionEvent/.test(main))console.log(`NAMED every thread of the frozen page, ${p}\n${bt('thread apply all bt 14').slice(0,30000)}`);
 }
}
async function look(cdp,browserPid){
 if(variant==='seq-chrome'){named();return;}
 const pids=sh(`pgrep -f -- '--type=renderer'`).trim().split('\n').concat(sh(`pgrep -f -- '--type=gpu-process'`).trim().split('\n')).filter(p=>p&&fs.existsSync(`/proc/${p}/task`));
 const a=pids.map(p=>threads(p));await wait(3000);
 pids.forEach((p,i)=>{const b=threads(p);console.log(' process',p,sh(`tr '\\0' ' ' </proc/${p}/cmdline`).match(/--type=\S+/)?.[0],Object.entries(b).map(([t,v])=>v&&{...v,t,used:v.cpu-(a[i][t]?.cpu||0)}).filter(v=>v&&(v.t===p||v.used>3||v.name==='Compositor')).map(v=>`${v.name}:${v.state}:${(v.used/3).toFixed(0)}%:${sh(`sudo cat /proc/${p}/task/${v.t}/wchan`)}`).join('  '));});
 // Answered from another thread, by interrupting script. No answer means the page is not running script.
 if(variant!=='seq-debug'){const ended=await within(cdp.send('Runtime.terminateExecution'),5000);console.log(' stop any script:',JSON.stringify(ended));}
 let paused;cdp.on('Debugger.paused',e=>{paused=e.callFrames.map(f=>`${f.functionName}@${f.url.split('/').pop()}:${f.location.lineNumber+1}`);});
 cdp.send('Debugger.pause').catch(()=>{});await wait(3000);console.log(' script stack:',paused?paused.join(' < '):'none, not running script');
 const main=pids.filter(p=>/renderer/.test(sh(`tr '\\0' ' ' </proc/${p}/cmdline`)));
 for(const p of main){const exe=sh(`sudo readlink /proc/${p}/exe`).trim(),maps=sh(`sudo cat /proc/${p}/maps`).split('\n').filter(l=>l.endsWith(exe)).map(l=>{const [r,m,o]=l.split(' '),[f,t]=r.split('-').map(x=>BigInt('0x'+x));return {f,t,x:m.includes('x'),o:BigInt('0x'+o)};}),base=maps[0]?.f;
  const words=[...sh(`sudo timeout 60 gdb -p ${p} -batch -ex 'thread find ${p}' -ex 'thread 1' -ex 'x/700gx $sp' 2>/dev/null`).matchAll(/\t(0x[0-9a-f]+)/g)].map(m=>BigInt(m[1])),code=words.filter(w=>maps.some(m=>m.x&&w>=m.f&&w<m.t)).map(w=>'0x'+(w-base).toString(16));
  console.log(` main thread of ${p}, ${exe.split('/').pop()}: ${code.length} code addresses on its stack: ${code.slice(0,60).join(' ')}`);}
}
let n=0,bad=0,looked=0,worst=0;
async function round(){
 const browser=await chromium.launch({headless:true,...(variant==='seq-full'?{channel:'chromium'}:variant==='seq-chrome'?{channel:'chrome'}:{}),args:variant==='seq-nobest'?['--disable-best-effort-tasks']:[]}),t0=Date.now(),stop=Math.min(end,t0+120000);let frozen=false;
 if(!n)console.log(variant,browser.version());
 await Promise.all([0,1].map(async k=>{
  const page=await(await boardContext(browser,{viewport:{width:1500,height:1000}})).newPage(),cdp=await page.context().newCDPSession(page);
  page.on('pageerror',e=>console.log('page error',e.message));
  await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);if(variant==='seq-debug')await cdp.send('Debugger.enable');
  const ids=await page.evaluate(()=>[...document.querySelectorAll('#boardSelect option')].map(o=>o.value));
  const step=async(what,p)=>{const s=Date.now(),r=await within(p,15000);worst=Math.max(worst,Date.now()-s);if(r.none&&!frozen){
    const alive=await within(page.evaluate(()=>1),10000);if(!alive.none){console.log('SLOW, not frozen:',what);return p;}
    frozen=true;bad++;console.log(`FROZEN round started ${((Date.now()-t0)/1000).toFixed(0)} s ago, page ${k}, in: ${what}, after ${n} repeats`);if(looked++<(variant==='seq-chrome'?1:3)){await look(cdp);console.log(' answers after the look:',JSON.stringify(await within(page.evaluate(()=>1),5000)));}}
   if(r.error&&!frozen)throw new Error(what+': '+r.error);};
  for(let i=Math.floor(Math.random()*ids.length);Date.now()<stop&&!frozen;i++){
   const id=ids[i%ids.length];if(await page.evaluate(()=>PCB_BOARD.manifest.id)!==id)await step('switch to '+id,switchBoard(page,id));
   if(frozen)return;await page.evaluate(()=>{window.ev=[];for(const t of ['pointermove','mousemove','pointerdown','mousedown','pointerup','mouseup','click'])window.addEventListener(t,e=>{ev.push([t,e.clientX,e.clientY]);if(ev.length>50)ev.length=0;},true);});
   for(let j=0;j<12&&Date.now()<stop&&!frozen;j++){
    const size=async(w,h)=>{await step(`${id} ${w}x${h}`,page.setViewportSize({width:w,height:h}));if(variant==='seq-settled')await step(`${id} frames after ${w}x${h}`,frames(page));},fit=what=>step(id+' Fit '+what,page.locator('#fit').click({timeout:0}));
    await size(412,915);await fit('narrow');
    if(variant!=='seq-noflip'){await size(915,412);await step(id+' frames on its side',frames(page));}
    await size(412,915);await step(id+' frames turned back',frames(page));
    await size(1500,1000);if(variant==='seq-frames')await step(id+' frames after wide',frames(page));
    await fit('wide');
    n++;
   }
  }
 })).catch(e=>{if(!frozen)throw e;});
 if(frozen)sh(`pkill -9 -f 'ms-playwright|/opt/google/chrome/'`);else await browser.close();
}
(async()=>{while(Date.now()<end-20000)await round();console.log('TOTAL',variant,JSON.stringify({repeats:n,frozen:bad,worst}));process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
