'use strict';
// DIAGNOSIS ONLY (issue #227). Counts wheel events sent to and received by each page.
// MODE: one | two (both wheel) | twomove (the other only moves the mouse) | twoidle | twobusy (the other redraws) | twobrowsers
const path=require('node:path'),{pathToFileURL}=require('node:url');
const {boardContext,waitForApp,switchBoard}=require('../docs/testing/ui_helpers.js');
const engines=require('playwright');
const MODE=process.env.MODE||'two',SECONDS=Number(process.env.SECONDS||240),NAME=process.env.BROWSER||'firefox',BOARDS=(process.env.BOARDS||'a1200-rev1d1,cd32-rev4-1').split(',');
const t0=Date.now(),log=(...a)=>console.log('['+((Date.now()-t0)/1000).toFixed(2)+']',...a),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const frames=p=>p.evaluate(()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(d)))));
(async()=>{
 const launch=()=>engines[NAME].launch({headless:true});const browser=await launch(),second=MODE==='twobrowsers'?await launch():browser;
 const open=async(b,board)=>{const c=await boardContext(b,{viewport:{width:1500,height:1000}});
  await c.addInitScript(()=>{window.got=0;window.gotAt=[];addEventListener('wheel',e=>{got++;gotAt.push([Math.round(performance.now()),e.clientX,e.clientY,e.deltaY,e.target.id||e.target.tagName]);},{capture:true,passive:true});});
  const p=await c.newPage();await p.goto(pathToFileURL(path.resolve('index.html')).href,{waitUntil:'load'});await waitForApp(p,60000);
  if(await p.evaluate(()=>window.PCB_BOARD.manifest.id)!==board)await switchBoard(p,board,120000);await p.evaluate(()=>{got=0;gotAt=[];});return {p,board,sent:0,lost:0,late:0,last:''};};
 const a=await open(browser,BOARDS[0]),b=MODE==='one'?null:await open(second,BOARDS[1]);
 const stop=Date.now()+SECONDS*1000;log(NAME,MODE,'ready');
 const wheelLoop=async(me,other)=>{const {p}=me;const box=await p.locator('#pcbSvg').boundingBox(),x=Math.round(box.x+box.width*.3),y=Math.round(box.y+box.height*.7);
  while(Date.now()<stop){
   await p.evaluate(()=>{const f=readBoardViewBox();vb={x:f.x-f.w*.05,y:f.y-f.h*.05,w:f.w*.1,h:f.h*.1};setViewBox();});await frames(p);
   for(let i=0;i<20&&Date.now()<stop;i++){
    me.last='move';await p.mouse.move(x,y);const before=await p.evaluate(()=>got),ob=other?other.sent:0;
    me.last='wheel';me.sent++;const at=Date.now();await p.mouse.wheel(0,120);
    let ok=false;while(Date.now()-at<4000){if(await p.evaluate(()=>got)>before){ok=true;break;}await sleep(3);}
    if(ok&&Date.now()-at>1000)me.late++;
    if(!ok){me.lost++;const og=other?await other.p.evaluate(()=>[got,gotAt.slice(-3),Math.round(performance.now())]):null;
     log('LOST',me.board,'step',i,'sent',me.sent,'got',await p.evaluate(()=>got),'| other sent',other?.sent,'(at send '+ob+') doing',other?.last,'got',JSON.stringify(og));
     await p.mouse.wheel(0,120);await sleep(1500);log('  after a second wheel, got',await p.evaluate(()=>got));await p.evaluate(()=>0);me.sent++;}
    await frames(p);
   }}};
 const moveLoop=async me=>{while(Date.now()<stop){me.last='move';await me.p.mouse.move(300+Math.random()*500,300+Math.random()*300);await sleep(5);}};
 const busyLoop=async me=>{while(Date.now()<stop){me.last='draw';await me.p.evaluate(()=>{const f=readBoardViewBox(),k=.2+Math.random()*.8;vb={x:f.x,y:f.y,w:f.w*k,h:f.h*k};setViewBox();});await frames(me.p);}};
 const other={
  twodrag:async me=>{const {p}=me;me.last='move';await p.mouse.move(600,500);me.last='down';await p.mouse.down();me.last='held';await p.mouse.move(640,470,{steps:3});await frames(p);await p.mouse.move(660,470,{steps:3});me.last='up';await p.mouse.up();me.last='after up';await frames(p);},
  tworesize:async me=>{const {p}=me;for(const [width,height] of [[1100,700],[1500,1000],[412,915],[915,412],[1500,1000]]){me.last='resize '+width;await p.setViewportSize({width,height});await frames(p);}},
  tworeload:async me=>{me.last='reload';await me.p.reload({waitUntil:'load'});me.last='wait for app';await waitForApp(me.p,60000);},
  twoclick:async me=>{for(const id of ['#zoomIn','#zoomOut','#fit','#panelCollapse','#panelExpand']){me.last='click '+id;await me.p.locator(id).click();await frames(me.p);}},
  twokey:async me=>{me.last='key';await me.p.keyboard.press('-');await frames(me.p);await me.p.keyboard.press('+');await frames(me.p);}
 }[MODE];
 const otherLoop=async me=>{while(Date.now()<stop)await other(me);};
 await Promise.all([wheelLoop(a,b),other?otherLoop(b):MODE==='two'||MODE==='twobrowsers'?wheelLoop(b,a):MODE==='twomove'?moveLoop(b):MODE==='twobusy'?busyLoop(b):null]);
 for(const m of [a,b])if(m)log('RESULT',MODE,m.board,'sent',m.sent,'received',await m.p.evaluate(()=>got),'lost',m.lost,'late',m.late);
 await browser.close();if(second!==browser)await second.close();
})().catch(e=>{console.error('STRESS FAILED',e);process.exit(1);});
