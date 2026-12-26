// The benchmark (issue #189), loaded by js/loupe.js only when the address has ?benchmark. It times the same
// actions with SVG and with Canvas drawing, on a real PC, phone or tablet, and shows the results in a panel.
// ?benchmark=svg, =gpu or =cpu chooses the drawing for this page only: the saved setting is not changed.
// Nothing is sent anywhere. Results stay in the browser tab.
(function(){
'use strict';
const STORE='pcb-benchmark',SECONDS=2.5;
const MODES={svg:'SVG',gpu:'Canvas, GPU',cpu:'Canvas, CPU'};
const TESTS=['Drag, whole board','Zoom in and out','Drag, zoomed in','Drag, ground selected','Select ground','Sharp redraw, whole board','Sharp redraw, zoomed in'];
const about=()=>renderer?.describe();
const mode=()=>renderer?(about().drawnBy==='processor'?'cpu':'gpu'):'svg';
const frame=()=>new Promise(requestAnimationFrame),pause=ms=>new Promise(done=>setTimeout(done,ms));
const element=(tag,text,style)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(style)e.style.cssText=style;return e;};
// Results are kept for this browser tab, so that all three ways can be compared side by side.
const board=BOARD.manifest.id;
let results={};
try{const saved=JSON.parse(sessionStorage.getItem(STORE));if(saved&&typeof saved==='object'&&!Array.isArray(saved))results=saved;}catch{}
const mine=()=>{if(!results[board]||typeof results[board]!=='object')results[board]={};return results[board];};
const keep=()=>{try{sessionStorage.setItem(STORE,JSON.stringify(results));}catch{}};

// Moves the view on every frame, as a finger would, and times the frames.
async function run(view){
 const times=[];let last=await frame();const start=last;
 for(;;){
  const t=(last-start)/1000/SECONDS;if(t>=1)break;
  vb=view(t);markViewportMoving();scheduleViewBox();
  const now=await frame();times.push(now-last);last=now;
 }
 const total=times.reduce((a,b)=>a+b,0);
 return `${Math.round(1000*times.length/total)} fps (worst ${Math.round(Math.max(...times))} ms)`;
}
const whole=()=>readBoardViewBox();
const closer=(v,f)=>({x:v.x+v.w*(1-f)/2,y:v.y+v.h*(1-f)/2,w:v.w*f,h:v.h*f});
const drag=v=>t=>({...v,x:v.x+v.w*.3*Math.sin(t*2*Math.PI),y:v.y+v.h*.2*Math.sin(t*4*Math.PI)});
async function rest(){while(svg.classList.contains('viewport-moving'))await pause(20);await pause(900);}
async function show(v){vb={...v};setViewBox();await rest();}
async function measure(progress){
 const ground=Object.keys(LINE_BY_ID).find(id=>BOARD.isGroundLine(id)&&BOARD.canonicalTraceId(id)===id),out={};
 const step=async(name,work)=>{progress(name);out[name]=await work();};
 clearTrace();await show(whole());
 await step(TESTS[0],()=>run(drag(whole())));
 await show(whole());
 await step(TESTS[1],()=>run(t=>closer(whole(),Math.pow(.2,Math.sin(t*Math.PI)))));
 await show(closer(whole(),.2));
 await step(TESTS[2],()=>run(drag(closer(whole(),.2))));
 await show(whole());
 if(ground){
  await step(TESTS[4],async()=>{const start=performance.now();traceLine(ground);await frame();await frame();return Math.round(performance.now()-start)+' ms';});
  await rest();
  await step(TESTS[3],()=>run(drag(whole())));
 }
 clearTrace();
 if(renderer){
  const redraw=()=>{const costs=[0,0,0].map(()=>renderer.drawNow());return Math.round(costs.sort((a,b)=>a-b)[1])+' ms';};
  await show(whole());await step(TESTS[5],redraw);
  await show(closer(whole(),.2));await step(TESTS[6],redraw);
 }
 return out;
}

const panel=element('section','','position:fixed;left:8px;bottom:8px;z-index:50;max-width:calc(100vw - 16px);max-height:70vh;overflow:auto;padding:10px;background:#171d25;color:#e8edf2;border:1px solid #7ed7b1;border-radius:7px;font-size:12px;user-select:text');
panel.id='benchmark';panel.setAttribute('aria-label','Benchmark');
const heading=element('strong','Benchmark'),line=element('div',`${$('boardSelect').selectedOptions[0]?.textContent||board}. Now drawn with: ${MODES[mode()]}.`,'margin:4px 0'),table=element('table'),buttons=element('div','','display:flex;flex-wrap:wrap;gap:6px;margin-top:8px'),device=element('div',`${navigator.userAgent} · ${innerWidth} × ${innerHeight} · density ${devicePixelRatio}`,'margin-top:8px;opacity:.7');
const start=element('button','Start');start.type='button';start.id='benchmarkStart';
function fill(){
 table.textContent='';const head=element('tr');head.append(element('th','Test'),...Object.values(MODES).map(name=>element('th',name)));table.append(head);
 for(const test of TESTS){const row=element('tr');row.append(element('td',test),...Object.keys(MODES).map(key=>element('td',String(mine()[key]?.[test]??'–'))));table.append(row);}
}
start.addEventListener('click',async()=>{
 const before={view:{...vb},dot:selectedDot};start.disabled=true;
 try{mine()[mode()]=await measure(name=>{start.textContent=name+'…';});keep();}
 catch(error){console.error(error);line.textContent='The benchmark failed: '+error.message;}
 vb=before.view;setViewBox();if(before.dot)selectDot(before.dot,false,false,true);
 start.disabled=false;start.textContent='Start again';fill();
});
buttons.append(start);
// Each way of drawing needs a reload. The choice is in the address; the results come back from above.
async function reload(choice){
 await flushPreferenceSaves();await persistBoardViewNow();
 const url=new URL(window.location.href);
 if(APP_SETTINGS.storage?.mode==='memory'){carrySettings(url,board,APP_PREFERENCES.acceleratedRendering!==false);url.searchParams.set('boardSwitch','1');}
 if(choice)url.searchParams.set('benchmark',choice);else url.searchParams.delete('benchmark');
 window.location.href=url.toString();
}
for(const [key,name] of Object.entries(MODES)){
 if(key===mode())continue;
 const button=element('button','Switch to '+name);button.type='button';
 button.addEventListener('click',()=>reload(key));
 buttons.append(button);
}
const close=element('button','Close');close.type='button';close.addEventListener('click',()=>reload(null));buttons.append(close);
panel.append(heading,line,table,buttons,device);document.body.append(panel);fill();
})();
