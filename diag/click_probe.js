'use strict';
// Diagnosis only, issue #238. Loaded with node -r before a browser test. Watches every locator click: one that
// has not finished after 6 seconds is reported with what its page, and every other page, is doing. DEBUG_FILE
// with DEBUG=pw:protocol keeps the browser protocol, so the command that was never answered can be found.
const pw=require('playwright'),t0=Date.now(),pages=[];
const log=(...a)=>console.error('PROBE +'+((Date.now()-t0)/1000).toFixed(1)+'s '+new Date().toISOString(),...a);
const within=(p,ms,what)=>Promise.race([Promise.resolve(p).catch(e=>'error: '+e.message.split('\n')[0]),new Promise(r=>setTimeout(()=>r(what+' not answered in '+ms+' ms'),ms))]);
const watch=()=>{ // in the page
 window.probe={ev:[]};
 for(const t of ['pointermove','mousemove','pointerdown','mousedown','pointerup','mouseup','click','resize'])window.addEventListener(t,e=>{probe.ev.push([t,Math.round(performance.now()),e.clientX,e.clientY,e.target?.id||e.target?.tagName||'window']);if(probe.ev.length>14)probe.ev.shift();},true);
};
// Frames are counted only here: counting all the time would keep the page drawing, which could hide the fault.
const state=()=>{const r=document.getElementById('fit')?.getBoundingClientRect();let frames=0,on=true;const tick=()=>{frames++;if(on)requestAnimationFrame(tick);};requestAnimationFrame(tick);
 return new Promise(done=>setTimeout(()=>{on=false;done({board:window.PCB_BOARD?.manifest?.id,now:Math.round(performance.now()),framesIn500ms:frames,visible:document.visibilityState,size:[innerWidth,innerHeight],fit:r&&[r.left,r.top,r.width,r.height].map(Math.round),ev:probe.ev});},500));};
async function report(page,what,started){
 log('STALL',what,'running for',Date.now()-started,'ms, page',pages.indexOf(page));
 for(const [i,p] of pages.entries()){const s=Date.now(),got=await within(p.evaluate(state),5000,'page state');log(' page',i,p===page?'(stalled)':'(other)','answered in',Date.now()-s,'ms',JSON.stringify(got));}
}
const launch=pw.chromium.launch.bind(pw.chromium);
pw.chromium.launch=async o=>{
 const browser=await launch(o);log('Chromium',browser.version());
 const newContext=browser.newContext.bind(browser);
 browser.newContext=async o=>{
  const context=await newContext(o);await context.addInitScript(watch);const newPage=context.newPage.bind(context);
  context.newPage=async()=>{
   const page=await newPage();pages.push(page);const locator=page.locator.bind(page);
   page.locator=(sel,o)=>{const l=locator(sel,o),click=l.click.bind(l);
    l.click=async o=>{const started=Date.now();let over=false,stalled=false;
     const a=setTimeout(()=>{stalled=true;report(page,'click '+sel,started);},6000);
     // Does one more mouse event set it going again?
     const b=setTimeout(async()=>{const r=await within(page.mouse.move(700,500).then(()=>'answered'),5000,'mouse move');log(' extra mouse move:',r,'; click finished:',over);await report(page,'after the extra move, click '+sel,started);},18000);
     try{const r=await click(o);over=true;if(stalled)log('click finished after all, in',Date.now()-started,'ms');return r;}
     catch(e){over=true;log('click failed',sel,Date.now()-started,'ms',e.message.split('\n')[0]);throw e;}
     finally{clearTimeout(a);clearTimeout(b);}
    };return l;};
   return page;};
  return context;};
 return browser;};
