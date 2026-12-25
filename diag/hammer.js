'use strict';
// Diagnosis only, issue #238. hammer.js <page> <how> <minutes> [pages]. Resizes and clicks as fast as the browser takes them.
// page: svg | canvas (the app) or plain (a page with a large SVG and a button, nothing of the app).
// how: race (resize and click sent together), after (click after the resize is answered), frames (a redraw between), move (pointer moves only), none (resizes only)
const path=require('node:path'),fs=require('node:fs'),os=require('node:os'),{pathToFileURL}=require('node:url'),{execSync}=require('node:child_process');
const [kind,how,mins,count]=[process.argv[2],process.argv[3],Number(process.argv[4]),Number(process.argv[5]||2)];
if(kind==='svg')process.argv.push('--drawing=svg');
const {boardContext,waitForApp,switchBoard}=require('../docs/testing/ui_helpers.js');const {chromium}=require('playwright');
const wait=ms=>new Promise(r=>setTimeout(r,ms)),end=Date.now()+mins*60000;
const none=(p,ms)=>Promise.race([Promise.resolve(p).then(()=>false,()=>false),wait(ms).then(()=>true)]);
const sh=c=>{try{return execSync(c,{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim();}catch{return '';}};
const plain=path.join(os.tmpdir(),'plain.html');
{let s='';for(let i=0;i<9000;i++){const x=i%120*10,y=(i/120|0)*10;s+=`<path d="M${x} ${y}h${3+i%6}l3 4v${i%5}" stroke="#4a4" fill="none" stroke-width="1.5"/><circle cx="${x}" cy="${y}" r="2.5" fill="#cc8"/>`;}
fs.writeFileSync(plain,`<!doctype html><meta name=viewport content="width=device-width"><style>html,body{margin:0;height:100%}body{display:flex;flex-direction:column}svg{flex:1;min-height:0;width:100%;background:#000}@media(max-width:700px){header{padding:20px}}</style><header><button id=fit>Fit</button></header><svg id=s viewBox="0 0 1200 760">${s}</svg><script>let n=0;fit.onclick=()=>s.setAttribute('viewBox','0 0 '+(1200+(n++%9))+' 760');new ResizeObserver(()=>s.setAttribute('viewBox',(n++%9)+' 0 1200 760')).observe(s)</script>`);}
const SIZES=[[412,915],[915,412],[412,915],[1500,1000],[1100,700],[1500,1000]];
let n=0,frozen=0;const started=Date.now();
async function round(){
 const browser=await chromium.launch({headless:true}),stop=Math.min(end,Date.now()+90000);let dead=false;if(!n)console.log(kind,how,browser.version(),'cpus',os.cpus().length,os.cpus()[0].model);
 await Promise.all(Array.from({length:count},async(_,k)=>{
  const context=kind==='plain'?await browser.newContext({viewport:{width:1500,height:1000}}):await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage();
  await page.goto(pathToFileURL(kind==='plain'?plain:path.resolve('index.html')).href);let id='plain';
  if(kind!=='plain'){await waitForApp(page,60000);const ids=await page.evaluate(()=>[...document.querySelectorAll('#boardSelect option')].map(o=>o.value));id=ids[Math.floor(Math.random()*ids.length)];if(await page.evaluate(()=>PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);}
  for(let i=0;Date.now()<stop&&!dead;i++){
   const [width,height]=SIZES[i%SIZES.length],at=await page.evaluate(()=>{const r=document.getElementById('fit').getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2];}).catch(()=>[20,20]);
   const act=(async()=>{const size=page.setViewportSize({width,height});if(how!=='race')await size;
    if(how==='frames')await page.evaluate(()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(d)))));
    if(how==='move')for(let m=0;m<4;m++)await page.mouse.move(at[0]+m*30,at[1]+m*30);
    else if(how!=='none')await page.mouse.click(at[0],at[1]);
    await size;})();
   if(await none(act,12000)&&!dead&&await none(page.evaluate(()=>1),12000)&&!dead){dead=true;frozen++;
    const pids=sh(`pgrep -f -- '--type=renderer'`).split('\n').filter(p=>fs.existsSync(`/proc/${p}/stat`)),cpu=p=>{const r=fs.readFileSync(`/proc/${p}/stat`,'utf8').split(') ')[1].split(' ');return +r[11]+ +r[12];},a=pids.map(cpu);await wait(2000);
    console.log(`FROZEN ${kind} ${how} ${id} page ${k} step ${i} to ${width}x${height}, ${n} steps, ${((Date.now()-started)/1000).toFixed(0)} s; renderers' CPU: ${pids.map((p,j)=>((cpu(p)-a[j])/2).toFixed(0)+'%').join(' ')}`);}
   n++;
  }
 })).catch(e=>{if(!dead)throw e;});
 if(dead)sh('pkill -9 -f chrome-headless-shell');else await browser.close();
}
(async()=>{while(Date.now()<end-15000)await round();console.log('TOTAL',kind,how,JSON.stringify({steps:n,frozen}));process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
