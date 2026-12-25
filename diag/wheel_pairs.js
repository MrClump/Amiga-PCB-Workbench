'use strict';
// DIAGNOSIS ONLY (issue #227). Two pages wheel in pairs: at once, or `gap` ms apart. Which event is lost?
const path=require('node:path'),{pathToFileURL}=require('node:url');
const {boardContext,waitForApp,switchBoard}=require('../docs/testing/ui_helpers.js');
const engines=require('playwright');const NAME=process.env.BROWSER||'firefox',DRAW=process.env.PAGE||'app',PAIRS=Number(process.env.PAIRS||400);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const open=async b=>{const c=await boardContext(b,{viewport:{width:1500,height:1000}});
 await c.addInitScript(()=>{window.seen=[];addEventListener('wheel',e=>seen.push(e.deltaY),{capture:true,passive:true});});const p=await c.newPage();
 if(DRAW==='app'){await p.goto(pathToFileURL(path.resolve('index.html')).href,{waitUntil:'load'});await waitForApp(p,60000);if(await p.evaluate(()=>window.PCB_BOARD.manifest.id)!=='a1200-rev1d1')await switchBoard(p,'a1200-rev1d1',120000);}
 else await p.goto('data:text/html,<body style="height:100vh;margin:0;background:green">plain');
 await p.mouse.move(333,720);return p;};
const seen=p=>p.evaluate(()=>seen.splice(0));
const wait=async p=>{for(let i=0;i<100;i++){if(await p.evaluate(()=>seen.length))return;await sleep(10);}};
async function run(label,a,b,gap){let lostA=0,lostB=0,swapped=0,both=0;
 for(let i=0;i<PAIRS;i++){
  // Different amounts, so an event that arrives on the wrong page would show.
  await Promise.all([a.mouse.wheel(0,i%2?100:-100),sleep(gap).then(()=>b.mouse.wheel(0,i%2?60:-60))]);await Promise.all([wait(a),wait(b)]);await sleep(20);
  const [x,y]=[await seen(a),await seen(b)];if(!x.length)lostA++;if(!y.length)lostB++;if(!x.length&&!y.length)both++;
  if(x.some(d=>Math.abs(d)!==100)||y.some(d=>Math.abs(d)!==60)||x.length>1||y.length>1){if(swapped++<5)console.log('  odd',label,i,JSON.stringify([x,y]));}
 }
 console.log('RESULT',NAME,DRAW,label,'pairs',PAIRS,'lost A',lostA,'lost B',lostB,'both',both,'on the wrong page',swapped);}
(async()=>{const one=await engines[NAME].launch({headless:true}),two=await engines[NAME].launch({headless:true});
 const a=await open(one),b=await open(one),c=await open(two);
 await run('same browser, at once',a,b,0);await run('same browser, 100 ms apart',a,b,100);await run('two browsers, at once',a,c,0);await run('same browser, at once, again',a,b,0);
 await one.close();await two.close();
})().catch(e=>{console.error('STRESS FAILED',e);process.exit(1);});
