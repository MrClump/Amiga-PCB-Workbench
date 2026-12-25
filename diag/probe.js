'use strict';
// Diagnosis only (issue #227): node -r ./probe.js <test>. Logs what each page is waiting for.
const pw=require(require.resolve('playwright',{paths:[process.cwd()]}));
const {execSync}=require('node:child_process');
const t0=Date.now(),now=()=>((Date.now()-t0)/1000).toFixed(1).padStart(7);
const log=(...a)=>process.stdout.write('['+now()+'] '+a.join(' ')+'\n');
const live=new Map();let seq=0,reported=false,ring=[],frozen=null,pages=[],count=0;
const LIMIT=Number(process.env.STUCK||90);
const brief=a=>{try{return a.map(x=>typeof x==='function'?x.toString():x&&typeof x==='object'?JSON.stringify(x):String(x)).join(', ').replace(/\s+/g,' ').slice(0,170);}catch{return '?';}};
function wrap(obj,names,tag){for(const n of names){const was=obj[n];if(typeof was!=='function'||was.__w)continue;
 const f=function(...a){const id=++seq,who=typeof tag==='function'?tag(this):tag;const e={id,who,what:n+'('+brief(a)+')',at:Date.now()};live.set(id,e);count++;ring.push([now(),who,'>',e.what.slice(0,110)]);if(ring.length>400)ring.shift();
  let r;try{r=was.apply(this,a);}catch(x){live.delete(id);throw x;}
  if(r&&typeof r.then==='function'){const end=(ok,x)=>{live.delete(id);if(!reported)ring.push([now(),who,'<',e.what.slice(0,40)]);const d=Date.now()-e.at;if(!ok)log('REJECT',who,e.what,'after',d+'ms:',String(x&&x.message).split('\n')[0]);else if(d>5000)log('SLOW',d+'ms',who,e.what);};r.then(()=>end(true),x=>end(false,x));}else live.delete(id);
  return r;};f.__w=true;obj[n]=f;}}
let locDone=false;
function hookPage(page){const i=pages.push(page);const tag='page'+i;page.__tag=tag;
 wrap(page,['evaluate','goto','reload','waitForFunction','waitForEvent','setViewportSize','waitForTimeout'],tag);
 wrap(page.mouse,['move','down','up','click','wheel'],tag+'.mouse');wrap(page.keyboard,['press'],tag+'.keyboard');
 if(!locDone){locDone=true;wrap(Object.getPrototypeOf(page.locator('body')),['click','selectOption','boundingBox','getAttribute'],l=>'locator '+l);}
 page.on('crash',()=>log('CRASH',tag));page.on('pageerror',e=>log('PAGEERROR',tag,e.message));
 page.on('load',()=>{page.evaluate(()=>window.PCB_BOARD?.manifest?.id).then(b=>log('LOAD',tag,b),()=>{});});
}
for(const name of ['firefox','chromium']){const type=pw[name],launch=type.launch.bind(type);type.launch=async o=>{const b=await launch(o);b.on('disconnected',()=>log('DISCONNECTED'));
 wrap(b,['close'],'browser');const nc=b.newContext.bind(b);b.newContext=async o=>{const c=await nc(o);const np=c.newPage.bind(c);c.newPage=async()=>{const p=await np();await p.addInitScript(()=>{window.wheelLog=[];addEventListener('wheel',e=>wheelLog.push([Math.round(performance.now()),e.clientX,e.clientY,e.deltaY,e.target.id||e.target.tagName]),{capture:true,passive:true});});hookPage(p);return p;};return c;};log('LAUNCHED',name,b.version());return b;};}
const sh=c=>{try{return execSync(c,{encoding:'utf8',timeout:20000});}catch(e){return String(e.message).slice(0,200);}};
let last=0;
setInterval(()=>{if(frozen)return;for(const e of live.values())if(e.what.includes('window.wheeled)')&&Date.now()-e.at>3000){frozen=true;log('=== WHEEL LOST, sent at about',((e.at-t0)/1000).toFixed(1),e.who);
  for(const r of ring.filter(r=>Number(r[0])>(e.at-t0)/1000-1.5&&Number(r[0])<(e.at-t0)/1000+.6))log('   ',r.join(' '));
  for(const p of pages)p.evaluate(()=>[window.wheelLog?.slice(-4),Math.round(performance.now()),window.wheelLog?.length]).then(x=>log(p.__tag,'wheels seen',JSON.stringify(x)),()=>{});}},200).unref();
setInterval(async()=>{
 const rate=count-last;last=count;log('tick calls='+rate,'mem',sh("free -m | awk '/Mem/{print $3\"/\"$2\" used\"} /Swap/{print \" swap \"$3}'").replace(/\n/g,''),'| load',sh('cut -d" " -f1-3 /proc/loadavg').trim());
 const old=[...live.values()].filter(e=>Date.now()-e.at>15000);for(const e of old)log('  WAITING',((Date.now()-e.at)/1000).toFixed(0)+'s',e.who,e.what);
 if(!reported&&old.some(e=>Date.now()-e.at>LIMIT*1000)){reported=true;log('=== STUCK ===');
  log(sh('top -b -n2 -d3 -w200 | tail -25'));
  for(const p of pages){const race=(q,ms=20000)=>Promise.race([q.catch(e=>'rejected '+e.message.split('\n')[0]),new Promise(r=>setTimeout(()=>r('NO ANSWER in '+ms),ms))]);
   log(p.__tag,'plain evaluate:',JSON.stringify(await race(p.evaluate(()=>({board:window.PCB_BOARD?.manifest?.id,vis:document.visibilityState,focus:document.hasFocus(),size:[innerWidth,innerHeight],view:testArt.viewText(),frame:viewBoxFrame,fs:Boolean(document.fullscreenElement),now:performance.now()})))));
   log(p.__tag,'one frame:',JSON.stringify(await race(p.evaluate(()=>{const a=performance.timeOrigin+Date.now();return new Promise(r=>requestAnimationFrame(()=>r('frame ok')));}))));
   log(p.__tag,'timer:',JSON.stringify(await race(p.evaluate(()=>new Promise(r=>setTimeout(()=>r('timer ok'),50))))));
   log(p.__tag,'wheeled:',JSON.stringify(await race(p.evaluate(()=>window.wheeled?Promise.race([window.wheeled.then(()=>'settled'),new Promise(r=>setTimeout(()=>r('PENDING'),50))]):'none'))));
  }
  log('=== END ===');setTimeout(()=>{log('giving up');process.exit(3);},45000);}
},Number(process.env.TICK||15)*1000).unref();
