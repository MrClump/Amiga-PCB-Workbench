// Repeats the failing step: portrait window -> 1500x1000 -> click Fit at once. Two pages in one browser.
const root=process.argv[2],mins=Number(process.argv[3]||3),npages=Number(process.argv[4]||2),limit=8000;
const path=require('path'),{pathToFileURL}=require('url');
process.argv.push('--drawing=svg');
const {boardContext,waitForApp,switchBoard}=require(root+'/docs/testing/ui_helpers.js');
const {chromium}=require(root+'/node_modules/playwright');
(async()=>{
 const b=await chromium.launch({headless:true});console.log(b.version());
 const end=Date.now()+mins*60000;let n=0,bad=0,worst=0;const t0=Date.now();
 await Promise.all(Array.from({length:npages},async(_,k)=>{
  const ctx=await boardContext(b,{viewport:{width:1500,height:1000}});const page=await ctx.newPage();
  await page.goto(pathToFileURL(path.join(root,'index.html')).href);await waitForApp(page,60000);
  const ids=await page.evaluate(()=>[...document.querySelectorAll('#boardSelect option')].map(o=>o.value));
  await page.evaluate(()=>0);
  for(let i=k*3;Date.now()<end;i++){
   const id=ids[i%ids.length];
   if(await page.evaluate(()=>PCB_BOARD.manifest.id)!==id)await switchBoard(page,id);
   await page.evaluate(()=>{window.ev=[];for(const t of ['pointermove','mousemove','pointerdown','mousedown','pointerup','mouseup','click'])window.addEventListener(t,e=>ev.push([t,Math.round(performance.now()),e.clientX,e.clientY,e.target.id||e.target.tagName]),true);});
   for(let j=0;j<12&&Date.now()<end;j++){
    await page.setViewportSize({width:412,height:915});await page.locator('#fit').click();
    await page.setViewportSize({width:915,height:412});await page.evaluate(()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(d))));
    await page.setViewportSize({width:412,height:915});await page.evaluate(()=>new Promise(d=>requestAnimationFrame(()=>requestAnimationFrame(d))));
    await page.evaluate(()=>{ev.length=0});
    await page.setViewportSize({width:1500,height:1000});const s=Date.now();
    try{await page.locator('#fit').click({timeout:limit});}
    catch(e){bad++;const p0=Date.now();
     const st=await Promise.race([page.evaluate(()=>({now:Math.round(performance.now()),ev,size:[innerWidth,innerHeight],vis:document.visibilityState,fit:document.getElementById('fit').getBoundingClientRect().toJSON()})),new Promise(r=>setTimeout(()=>r('no answer in 20s'),20000))]);
     console.log(`+${Date.now()-t0}ms FAIL page ${k} ${id} rep ${j}: ${e.message.split('\n').slice(-3).join(' | ')} answered in ${Date.now()-p0} ms`,JSON.stringify(st));
    }
    worst=Math.max(worst,Date.now()-s);n++;
   }
  }
 }));
 console.log({n,bad,worst});await b.close();
})().catch(e=>{console.error(e);process.exit(1)});
