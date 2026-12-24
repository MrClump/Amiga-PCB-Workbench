'use strict';
// Issue #212, throwaway: the same step in the ordinary Firefox, with a window, through geckodriver.
const path=require('node:path'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');
const TRIES=Number(process.argv[2]||150),SWEEP=Number(process.argv[3]||150),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const base='http://127.0.0.1:4555';
const call=async(method,url,body)=>{const r=await fetch(base+url,{method,headers:{'content-type':'application/json'},body:body?JSON.stringify(body):method==='POST'?'{}':undefined}),j=await r.json();if(j.value&&j.value.error)throw new Error(j.value.error+': '+j.value.message);return j.value;};
(async()=>{
 const driver=spawn('geckodriver',['--port','4555'],{stdio:'ignore'});await sleep(2000);
 const {sessionId,capabilities}=await call('POST','/session',{capabilities:{alwaysMatch:{browserName:'firefox',unhandledPromptBehavior:'ignore'}}});
 console.log('Firefox',capabilities.browserVersion);const s='/session/'+sessionId,run=(script,...args)=>call('POST',s+'/execute/sync',{script,args});
 await call('POST',s+'/url',{url:pathToFileURL(path.resolve('index.html')).href+'?board=cd32-rev3'});
 for(let i=0;i<120&&!await run("return Boolean(window.PCB_BOARD&&document.getElementById('status')&&document.getElementById('status').textContent!=='Loading board data…'&&document.getElementById('settingsToggle'))");i++)await sleep(250);
 await run(`window.__log=[];const say=t=>__log.push(Math.round(performance.now())+' '+t);
  const where=()=>(document.activeElement.id||document.activeElement.nodeName)+' hasFocus='+document.hasFocus();
  const toggle=document.getElementById('settingsToggle');toggle.focus=function(...a){say('focus() called, before: '+where());window.__before=document.hasFocus();HTMLElement.prototype.focus.apply(this,a);say('focus() returned, after: '+where());window.__called=performance.now();for(const ms of [0,20,200])setTimeout(()=>say('+'+ms+' ms: '+where()),ms);};
  window.addEventListener('focus',e=>{if(e.target===window){window.__wf=performance.now();say('window focus');}},true);window.addEventListener('blur',e=>{if(e.target===window)say('window blur');},true);
  for(const t of ['focusin','focusout'])document.addEventListener(t,e=>say(t+' '+(e.target.id||e.target.nodeName)),true);
  const real=window.PCBStorage;window.PCBStorage={...real,setBoardView:(...a)=>real.setBoardView(...a).then(v=>new Promise(r=>setTimeout(()=>r(v),window.__hold)))};
  const ask=window.confirm;window.confirm=t=>{say('confirm asked');const a=ask.call(window,t);say('confirm answered '+a);window.__answered=performance.now();window.__called=window.__wf=null;return a;};`);
 const click=async id=>{const el=await call('POST',s+'/element',{using:'css selector',value:'#'+id});await call('POST',s+'/element/'+Object.values(el)[0]+'/click');};
 let bad=0,shown=0;
 for(let i=0;i<TRIES;i++){
  const hold=Math.round(Math.random()*SWEEP);await run('window.__hold=arguments[0];__log.length=0;window.__called=null;',hold);
  await click('settingsToggle');await click('resetViewSettings');await sleep(100);await call('POST',s+'/alert/accept');await sleep(hold+500);
  const g=await run("return {focus:document.activeElement.id||document.activeElement.nodeName,call:Math.round(__called-__answered),window:window.__wf===null?null:Math.round(__wf-__answered),before:window.__before,log:__log}");
  const ok=g.focus==='settingsToggle';if(!ok)bad++;
  console.log(`${ok?'ok ':'bad'} hold ${hold} focus() at ${g.call} window focus at ${g.window} hasFocus before ${g.before} ends on ${g.focus}`);
  if(!ok&&shown++<4||i<2)console.log(g.log.join('\n'));
 }
 console.log(`TRIES ${TRIES} FAILURES ${bad}`);await call('DELETE',s);driver.kill();process.exit(0);
})().catch(e=>{console.error(e.stack);process.exit(1);});
