'use strict';
// The websites' seasonal snow, online-only/online-snow.js, in a real browser. The repository's own files
// answer for the addresses in js/site-config.js, with the online build's slot and policy applied.
// - It appears by itself from 20 December to 4 January, first in 2027, and on any day with ?snow, at every
//   online address. It does not appear offline, with Accelerated rendering off or with reduced motion.
// - No snow pixel is over the board: settled, dragged, zoomed, fitted again and turned over.
// - It settles on the board while zoomed out, and falls off when the board moves.
// - Its pixels are hard-edged squares, the board under it still takes the pointer, and if Canvas drawing
//   fails, or the snow itself does, it goes and the application carries on.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const playwright=require('playwright');
const {pageTools,waitForApp,showSide,clickShape,viewDrawn}=require('./ui_helpers.js');
const {fillSlot,POLICY,ONLINE_POLICY}=require('../../scripts/online_build.js');

const root=path.resolve(process.argv[2]||'.');
const TYPES={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png'};
const context={window:{}};vm.runInNewContext(fs.readFileSync(path.join(root,'js/site-config.js'),'utf8'),context);
const ORIGINS=[...context.window.PCB_SITE_CONFIG.approvedOnlineOrigins],SITE=ORIGINS[0];
const HOME=fillSlot(fs.readFileSync(path.join(root,'index.html'),'utf8')).replace(POLICY,ONLINE_POLICY);assert.ok(HOME.includes(ONLINE_POLICY));
const SUMMER=new Date(2026,5,15,12);

async function open(browser,{url=SITE+'/',date=SUMMER,drawing='canvas',...options}={}){
 const context=await browser.newContext({viewport:{width:1400,height:900},...options}),errors=[];
 await context.addInitScript(pageTools,drawing);
 await context.addInitScript(()=>document.addEventListener('securitypolicyviolation',event=>{throw new Error('Policy: '+event.effectiveDirective+' '+event.blockedURI);}));
 await context.route(/^https?:\/\//,route=>{
  const file=decodeURIComponent(new URL(route.request().url()).pathname).slice(1)||'index.html',full=path.join(root,file);
  if(file==='index.html')return route.fulfill({body:HOME,contentType:'text/html'});
  return fs.existsSync(full)?route.fulfill({body:fs.readFileSync(full),contentType:TYPES[path.extname(file)]}):route.fulfill({status:404,body:''});
 });
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 await page.clock.setFixedTime(date);
 await page.goto(url);await waitForApp(page,60000);await page.waitForLoadState('load');
 // The online scripts run in order, and the snow is decided by the time the application has started.
 // fixed wait: on some pages there must be no snow, and nothing says so
 await page.waitForTimeout(150);
 return {page,close:async()=>{assert.deepEqual(errors,[],url+' '+date+': page errors');await context.close();}};
}
const snows=page=>page.evaluate(()=>Boolean(document.getElementById('snow')));

// Counts snow pixels over the board and beside it, part-transparent ones, and columns of the board's top
// edge with snow lying on them. The board's place is worked out here from the view, not asked of the snow.
const measure=page=>page.evaluate(()=>{
 const canvas=document.getElementById('snow'),box=canvas.getBoundingClientRect(),ratio=canvas.width/box.width,fit=readBoardViewBox();
 const k=Math.min(box.width/vb.w,box.height/vb.h),x0=((box.width-vb.w*k)/2+(fit.x-vb.x)*k)*ratio,y0=((box.height-vb.h*k)/2+(fit.y-vb.y)*k)*ratio,x1=x0+fit.w*k*ratio,y1=y0+fit.h*k*ratio;
 const {data}=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height),at=(x,y)=>data[(y*canvas.width+x)*4+3];
 let over=0,beside=0,soft=0,lying=0;
 for(let y=0;y<canvas.height;y++)for(let x=0;x<canvas.width;x++){
  const alpha=at(x,y);if(!alpha)continue;if(alpha<255)soft++;
  // A pixel counts as over the board when any of it is.
  if(x+1>x0+.01&&x<x1-.01&&y+1>y0+.01&&y<y1-.01)over++;else beside++;
 }
 const edge=Math.floor(y0+.001);
 if(edge>2)for(let x=Math.max(0,Math.ceil(x0));x<Math.min(canvas.width,x1);x++)if(at(x,edge-1)&&at(x,edge-2))lying++;
 return {over,beside,soft,lying,across:Math.min(canvas.width,x1)-Math.max(0,x0)};
});
const clean=(seen,label)=>assert.deepEqual({over:seen.over,soft:seen.soft},{over:0,soft:0},label+': '+JSON.stringify(seen));
// Snow falls more slowly on a slow computer, so this gives it longer to cover the board before measuring.
async function lies(page){
 // fixed wait: between two looks
 for(const end=Date.now()+30000;;await page.waitForTimeout(250)){const seen=await measure(page);if((seen.beside>200&&seen.lying>seen.across*.5)||Date.now()>end)return seen;}
}

async function when(browser){
 const cases=[
  [new Date(2027,11,19,23,59),'',false],[new Date(2027,11,20,0,0),'',true],[new Date(2027,11,31,23,59),'',true],[new Date(2028,0,1,0,0),'',true],
  [new Date(2028,0,4,23,59),'',true],[new Date(2028,0,5,0,0),'',false],[new Date(2028,11,20,12),'',true],
  [new Date(2026,11,25,12),'',false],[new Date(2027,0,2,12),'',false],[SUMMER,'',false],[SUMMER,'?snowspeed=10',false],
  ...ORIGINS.map(origin=>[SUMMER,'?snow',true,origin])
 ];
 const check=async([date,query,wanted,origin=SITE])=>{
  const tab=await open(browser,{url:origin+'/'+query,date});
  if(wanted)await tab.page.waitForFunction(()=>document.getElementById('snow')).catch(()=>{}); // The next line reports it.
  assert.equal(await snows(tab.page),wanted,`${date} ${origin}/${query}`);await tab.close();
 };
 // Three at a time, to be quick without crowding the computer.
 const queue=[...cases];await Promise.all([1,2,3].map(async()=>{while(queue.length)await check(queue.shift());}));
 for(const [label,options] of [['offline',{url:'http://localhost:8000/?snow'}],['Accelerated rendering off',{drawing:'svg'}],['reduced motion',{reducedMotion:'reduce'}],['benchmark',{url:SITE+'/?snow&benchmark=gpu'}]]){
  const tab=await open(browser,{url:SITE+'/?snow',...options});
  assert.equal(await snows(tab.page),false,'no snow: '+label);await tab.close();
 }
}

async function behaviour(browser,board,options={}){
 const tab=await open(browser,{url:`${SITE}/?snow&snowspeed=100&board=${board}`,...options}),{page}=tab;
 // fixed wait: more snow falls and settles, for clean() to check
 await page.waitForTimeout(4000);
 const settled=await lies(page);clean(settled,board+' settled');
 assert.ok(settled.beside>200,board+': snow is falling');
 assert.ok(settled.lying>settled.across*.5,board+': snow lies on the board '+JSON.stringify(settled));
 const box=await page.locator('#svgHost').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
 await page.mouse.move(x,y);await page.mouse.down();
 // fixed wait: looks while the board is still moving
 for(let i=1;i<=8;i++){await page.mouse.move(x+i*5,y+i*9);await page.waitForTimeout(25);clean(await measure(page),`${board} dragged, step ${i}`);}
 await page.mouse.up();
 // fixed wait: looks while the board is still moving
 for(let i=0;i<4;i++){await page.mouse.wheel(0,i<2?-120:120);await page.waitForTimeout(40);clean(await measure(page),board+' wheel zoom');}
 await viewDrawn(page);clean(await measure(page),board+' after the wheel');
 for(let i=0;i<8;i++)await page.locator('#zoomIn').click();
 await viewDrawn(page);assert.deepEqual(await measure(page).then(({over,beside})=>({over,beside})),{over:0,beside:0},board+': no snow where the board fills the viewer');
 await page.locator('#fit').click();await viewDrawn(page);clean(await measure(page),board+' fitted again');
 await showSide(page,'BOT');await viewDrawn(page);clean(await measure(page),board+' turned over');
 await tab.close();
}

async function shakenOff(browser){
 const tab=await open(browser,{url:`${SITE}/?snow&snowspeed=100&board=a600-rev2a`}),{page}=tab;
 // fixed wait: more snow settles, so that there is some to shake off
 await page.waitForTimeout(3000);const before=await lies(page);
 // In one go, before anything more can settle.
 const [after,pad]=await page.evaluate(()=>{
  vb={...vb,y:vb.y-vb.h*.08};markViewportMoving();writeViewBox();
  const c=document.getElementById('snow'),k=viewScale(vb,{width:c.clientWidth,height:c.clientHeight}),fit=readBoardViewBox(),top=Math.floor(((c.clientHeight-vb.h*k)/2+(fit.y-vb.y)*k)*c.width/c.clientWidth);
  const row=c.getContext('2d').getImageData(0,top-1,c.width,1).data;let lying=0;for(let i=3;i<row.length;i+=4)if(row[i])lying++;
  return [lying,window.PCB_BOARD.pads.find(p=>p.layer==='TOP'&&p.name!=='Via'&&p.traceId!=='LINE1'&&testArt.el(p.id)).id];
 });
 assert.ok(before.lying>before.across*.5&&after<before.across*.05,`moving the board shakes the snow off: ${before.lying} columns, then ${after}`);
 await page.locator('#fit').click();await viewDrawn(page);
 await clickShape(page,pad);await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('PCB net:'));
 // The snow failing must not stop the application.
 await page.evaluate(()=>{const c=document.getElementById('snow').getContext('2d');c.clearRect=()=>{throw new Error('Test failure');};});
 await page.waitForFunction(()=>!document.getElementById('snow'));
 const view=await page.evaluate(()=>testArt.viewText());await page.locator('#zoomIn').click();await viewDrawn(page);
 assert.notEqual(await page.evaluate(()=>testArt.viewText()),view,'the board still zooms');
 assert.equal(await page.evaluate(()=>testArt.drawnAs()),'canvas');
 await tab.close();
 // Canvas drawing failing takes the snow with it.
 const second=await open(browser,{url:SITE+'/?snow'});
 assert.equal(await snows(second.page),true);
 await second.page.evaluate(()=>{for(const canvas of document.querySelectorAll('#svgHost canvas:not(#snow)'))canvas.getContext('2d').setTransform=()=>{throw new Error('Test failure');};});
 await second.page.locator('#zoomIn').click();
 await second.page.waitForFunction(()=>testArt.drawnAs()==='svg'&&!document.getElementById('snow'));
 await second.close();
}

(async()=>{
 const names=(process.argv.find(a=>a.startsWith('--browsers='))||'--browsers=chromium,firefox').split('=')[1].split(',');
 for(const name of names){
  const browser=await playwright[name].launch({headless:true});
  try{
   await when(browser);
   await behaviour(browser,'a600-rev2a');
   await behaviour(browser,'cd32-rev3',{deviceScaleFactor:1.25});
   await shakenOff(browser);
  }finally{await browser.close();}
  console.log('PASS Seasonal snow on the websites — '+name);
 }
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
