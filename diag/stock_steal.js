'use strict';
// Issue #212, throwaway: the same in the ordinary Firefox with two windows.
const path=require('node:path'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url'),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const headless=process.argv[2]==='headless',base='http://127.0.0.1:4555',N=10;
const call=async(method,url,body)=>{const r=await fetch(base+url,{method,headers:{'content-type':'application/json'},body:body?JSON.stringify(body):method==='POST'?'{}':undefined}),j=await r.json();if(j.value&&j.value.error)throw new Error(j.value.error+': '+j.value.message);return j.value;};
(async()=>{
 const driver=spawn('geckodriver',['--port','4555'],{stdio:'ignore'});await sleep(2000);
 const {sessionId,capabilities}=await call('POST','/session',{capabilities:{alwaysMatch:{browserName:'firefox',unhandledPromptBehavior:'ignore','moz:firefoxOptions':{args:headless?['-headless']:[]}}}});
 const s='/session/'+sessionId,run=(script,...args)=>call('POST',s+'/execute/sync',{script,args}),to=handle=>call('POST',s+'/window',{handle});
 const load=async()=>{await call('POST',s+'/url',{url:pathToFileURL(path.resolve('index.html')).href+'?board=cd32-rev3'});for(let i=0;i<120&&!await run("return Boolean(window.PCB_BOARD&&document.getElementById('status')&&document.getElementById('status').textContent!=='Loading board data…'&&document.getElementById('settingsToggle'))");i++)await sleep(250);};
 const click=async id=>{const el=await call('POST',s+'/element',{using:'css selector',value:'#'+id});await call('POST',s+'/element/'+Object.values(el)[0]+'/click');};
 console.log('Firefox',capabilities.browserVersion,headless?'headless':'with windows');
 const first=await call('GET',s+'/window');await load();
 await run("const real=window.PCBStorage;window.PCBStorage={...real,setBoardView:(...a)=>real.setBoardView(...a).then(v=>new Promise(r=>setTimeout(()=>r(v),1500)))};");
 await run(`window.__n=[];const t=document.getElementById('settingsToggle');t.focus=function(){const w=()=>(document.activeElement.id||document.activeElement.nodeName)+' hasFocus='+document.hasFocus(),a=w();HTMLElement.prototype.focus.call(this);const b=w();setTimeout(()=>__n.push('before '+a+' | straight after '+b+' | 300 ms later '+w()),300);};`);
 const second=(await call('POST',s+'/window/new',{type:'window'})).handle;await to(second);await load();await to(first);
 for(const steal of [false,true]){
  const ends={};let away=0;
  for(let i=0;i<N;i++){
   await run('window.focus();');await click('settingsToggle');await click('resetViewSettings');await sleep(100);await call('POST',s+'/alert/accept');
   if(steal){await to(second);await run('window.focus();');await click('sideToggle');await sleep(2500);await to(first);}else await sleep(2500);
   const n=await run('return __n.pop()');if(/before \S+ hasFocus=false/.test(n))away++;if(i<3)console.log('  '+n);const f=await run("return document.activeElement.id||document.activeElement.nodeName");ends[f]=(ends[f]||0)+1;
  }
  console.log(`${steal?'second window takes the focus':'left alone'} | first window without focus ${away}/${N} | ends on ${JSON.stringify(ends)}`);
 }
 await call('DELETE',s);driver.kill();process.exit(0);
})().catch(e=>{console.error(e.stack);process.exit(1);});
