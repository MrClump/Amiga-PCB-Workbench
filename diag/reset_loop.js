'use strict';
// Throwaway diagnosis for issue #212: the overlay test's reset step, repeated in Firefox beside the board
// comparison that was running in both CI failures, with everything the reset does written down.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const file=path.resolve('docs/testing/opposite_overlay_browser_test.js');
const source=fs.readFileSync(file,'utf8'),end=source.lastIndexOf('(async()=>{');
const m=new Module(file,null);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));
m._compile(source.slice(0,end)+'\nmodule.exports={open,context,set,boards,waitForApp,playwright};',file);
const {open,context,set,boards,playwright}=m.exports;
const arg=(name,fallback)=>(process.argv.find(a=>a.startsWith(`--${name}=`))||`--${name}=${fallback}`).split('=')[1];
const minutes=Number(arg('minutes',9)),load=arg('load','eatx'),sweep=Number(arg('sweep',0)),headed=arg('headed','')==='1',WAIT=4000,started=Date.now();
const over=()=>Date.now()-started>minutes*60000;

const spy=()=>{
 const toggle=document.getElementById('settingsToggle'),where=()=>`${document.activeElement&&(document.activeElement.id||document.activeElement.nodeName)} hasFocus=${document.hasFocus()}`;
 toggle.focus=function(...a){__say('focus() called, before: '+where());HTMLElement.prototype.focus.apply(this,a);__say('focus() returned, after: '+where());window.__called=performance.now();for(const ms of [0,5,20,60,200])setTimeout(()=>__say(`+${ms} ms: ${where()}`),ms);};
 window.addEventListener('focus',e=>{if(e.target===window)window.__windowFocus=performance.now();},true);
 const log=window.__log=[],say=text=>log.push(Math.round(performance.now())+' '+text);window.__say=say;
 const real=window.PCBStorage,copy={};let n=0;
 for(const [key,fn] of Object.entries(real))copy[key]=key==='describe'?fn:(...args)=>{const id=++n;say(`storage ${id} ${key} ${args.filter(a=>typeof a==='string').join('/')}`);const p=fn(...args);p.then(()=>say(`storage ${id} done`),e=>say(`storage ${id} FAILED ${e}`));return key==='setBoardView'&&window.__hold?p.then(v=>new Promise(r=>setTimeout(()=>r(v),window.__hold))):p;};
 window.PCBStorage=copy;
 const ask=window.confirm;window.confirm=text=>{say('confirm asked');const answer=ask.call(window,text);say('confirm answered '+answer);window.__answered=performance.now();window.__called=window.__windowFocus=null;return answer;};
 const name=el=>el&&(el.id||el.nodeName)||'none';
 for(const type of ['pointerdown','mousedown','mouseup','click','keydown','focusin','focusout'])document.addEventListener(type,e=>say(`${type} ${name(e.target)}${e.key?' '+e.key:''}`),true);
 for(const type of ['focus','blur'])window.addEventListener(type,e=>{if(e.target===window||e.target===document)say('window '+type);},true);
 document.addEventListener('visibilitychange',()=>say('visibility '+document.visibilityState));
 window.addEventListener('error',e=>say('ERROR '+e.message));window.addEventListener('unhandledrejection',e=>say('REJECTED '+(e.reason&&e.reason.stack||e.reason)));
};
const look=page=>page.evaluate(()=>({now:Math.round(performance.now()),opacity:overlayOpacity,focus:document.activeElement&&(document.activeElement.id||document.activeElement.nodeName),hasFocus:document.hasFocus(),visible:document.visibilityState,menuHidden:document.getElementById('settingsMenu').hidden,expanded:document.getElementById('settingsToggle').getAttribute('aria-expanded')}));
const frames=page=>page.evaluate(()=>new Promise(done=>{let frames=0,ticks=0,stop=false;const f=()=>{frames++;if(!stop)requestAnimationFrame(f);};requestAnimationFrame(f);const t=setInterval(()=>ticks++,50);setTimeout(()=>{stop=true;clearInterval(t);done({frames,ticks});},3000);}));

(async()=>{
 const browser=await playwright[process.env.DIAG_BROWSER||"firefox"].launch({headless:!headed,...(process.env.DIAG_EXE?{executablePath:process.env.DIAG_EXE}:{})}),errors=[];const beside=arg('separate','')==='1'?await playwright.firefox.launch({headless:true}):browser;let tries=0,failures=0,shown=0;const waits=[];
 const background=async()=>{while(!over())try{await boards(beside,'load','eatx'===load?errors:errors,[load==='eatx'?'a2000-eatx-r31':'a2000-rev6a']);}catch(e){if(!over())console.log('load: '+String(e.message).split('\n')[0]);}};
 const one=async()=>{
  while(!over()){
   const c=await context(browser);let page;
   try{
    page=await open(c,'cd32-rev3',errors);const node=[];let answer=false;
    page.on('dialog',async d=>{const a=answer,t=Date.now();try{await(a?d.accept():d.dismiss());node.push(`${a?'accept':'dismiss'} took ${Date.now()-t} ms`);}catch(e){node.push('dialog FAILED '+e.message);}});
    await page.evaluate(spy);
    for(let i=0;i<4&&!over();i++){
     tries++;node.length=0;answer=false;await set(page,40);await page.evaluate(()=>{__log.length=0;});
     const hold=sweep?Math.round(Math.random()*sweep):0;await page.evaluate(h=>{window.__hold=h;},hold);
     const press=async()=>{await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();};
     await press();await page.keyboard.press('Escape');answer=true;await press();const t=Date.now();
     try{await page.waitForFunction(()=>overlayOpacity===0&&document.activeElement.id==='settingsToggle',null,{timeout:WAIT});waits.push(Date.now()-t);await page.waitForTimeout(250);
      const g=await page.evaluate(()=>({focus:document.activeElement.id||document.activeElement.nodeName,call:Math.round(__called-__answered),window:__windowFocus===null?null:Math.round(__windowFocus-__answered)}));
      console.log(`ok hold ${hold} focus() at ${g.call} window focus at ${g.window}${g.focus==='settingsToggle'?'':' LATER LOST TO '+g.focus}`);if(shown++<2)console.log((await page.evaluate(()=>__log)).slice(-40).join('\n'));}
     catch(e){
      failures++;console.log(`\n=== FAILURE ${failures} on try ${tries} (repeat ${i}) after ${Math.round((Date.now()-started)/1000)} s: ${e.message.split('\n')[0]}`);
      const g=await page.evaluate(()=>({call:Math.round(__called-__answered),window:__windowFocus===null?null:Math.round(__windowFocus-__answered)}));console.log(`bad hold ${hold} focus() at ${g.call} window focus at ${g.window}`);
      await page.keyboard.press('Tab');console.log('Tab then goes to:',await page.evaluate(()=>document.activeElement.id||document.activeElement.outerHTML.slice(0,80)));
      console.log('at failure:',JSON.stringify(await look(page)));console.log('dialogs:',node.join('; '));
      console.log('next 3 s:',JSON.stringify(await frames(page)));console.log('after that:',JSON.stringify(await look(page)));
      console.log((await page.evaluate(()=>__log)).join('\n'));break;
     }
    }
   }catch(e){console.log('loop: '+String(e.message).split('\n').slice(0,2).join(' | '));}
   await c.close().catch(()=>{});
  }
 };
 await Promise.all([load==='none'?null:background(),one()]);
 waits.sort((a,b)=>a-b);console.log(`\nTRIES ${tries} FAILURES ${failures} waits ms median ${waits[waits.length>>1]} max ${waits.at(-1)} page errors ${JSON.stringify([...new Set(errors)])}`);
 await Promise.race([browser.close(),new Promise(r=>setTimeout(r,10000))]);process.exit(0);
})().catch(e=>{console.error(e.stack);process.exit(1);});
