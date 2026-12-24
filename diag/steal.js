'use strict';
// Issue #212, throwaway: another page takes the window focus at a chosen moment of the reset. No load.
const fs=require('node:fs'),path=require('node:path'),Module=require('node:module');
const file=path.resolve('docs/testing/opposite_overlay_browser_test.js'),source=fs.readFileSync(file,'utf8');
const m=new Module(file,null);m.filename=file;m.paths=Module._nodeModulePaths(path.dirname(file));
m._compile(source.slice(0,source.lastIndexOf('(async()=>{'))+'\nmodule.exports={open,context,set,playwright};',file);
const {open,context,set,playwright}=m.exports,sleep=ms=>new Promise(r=>setTimeout(r,ms)),N=8;
(async()=>{
 const name=process.env.DIAG_BROWSER||'firefox',browser=await playwright[name].launch({headless:true,...(process.env.DIAG_EXE?{executablePath:process.env.DIAG_EXE}:{})});
 const c=await context(browser),c2=await context(browser),page=await open(c,'cd32-rev3',[]),other=await open(c2,'cd32-rev3',[]);
 const ways={
  nothing:async()=>{},
  'click in other page':()=>other.locator('#sideToggle').click(),
  'mouse move in other page':()=>other.mouse.move(300+Math.random()*50,400),
  'key in other page':()=>other.keyboard.press('Shift'),
  'evaluate in other page':()=>other.evaluate(()=>1),
  'element focus in other page':()=>other.evaluate(()=>{document.activeElement.blur();document.getElementById('search').focus();}),
  'screenshot of other page':()=>other.locator('.boardarea').screenshot(),
  'bringToFront other page':()=>other.bringToFront(),
  'open a page in other context':async()=>{const p=await c2.newPage();await p.close();},
  'open a page and keep it':async()=>{await c2.newPage();}
 };
 await page.evaluate(()=>{const real=window.PCBStorage;const t=document.getElementById('settingsToggle');t.focus=function(){window.__raised=false;const f=e=>{window.__raised=true;};window.addEventListener('focus',f,true);HTMLElement.prototype.focus.call(this);window.removeEventListener('focus',f,true);window.__then=document.activeElement.id||document.activeElement.nodeName;};window.PCBStorage={...real,setBoardView:(...a)=>real.setBoardView(...a).then(v=>new Promise(r=>setTimeout(()=>r(v),window.__hold||0)))};});
 let when='never',way=null,answer=false;
 page.on('dialog',async d=>{if(answer&&when==='during the question'){way().catch(()=>{});await sleep(60);}await(answer?d.accept():d.dismiss());});
 for(const w of ['during the question','after the answer'])for(const [label,fn] of Object.entries(ways)){
  let lost=0;const ends={};
  for(let i=0;i<N;i++){
   when=w;way=fn;answer=true;await set(page,40);await page.evaluate(()=>{window.__hold=400;});
   await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();
   if(w==='after the answer'){await sleep(60);await fn();}
   await sleep(900);
   const s=await page.evaluate(()=>({o:overlayOpacity,f:document.activeElement.id||document.activeElement.nodeName,then:window.__then+(window.__raised?' (window raised by the call)':'')}));const k=`straight after ${s.then}, at the end ${s.f}, overlay ${s.o}`;ends[k]=(ends[k]||0)+1;if(s.f!=='settingsToggle')lost++;
   if(!await page.evaluate(()=>document.getElementById('settingsMenu').hidden))await page.locator('#settingsToggle').click();
  }
  console.log(`${w} | ${label} | focus lost ${lost}/${N} | ${JSON.stringify(ends)}`);
 }
 process.exit(0);
})().catch(e=>{console.error(e.stack);process.exit(1);});
