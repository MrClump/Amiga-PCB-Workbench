'use strict';
// Issue #82: A1200 LINE1345 is a source catch-all, not a net. Selecting one of its isolated vias must
// select only that via and show the catch-all note; an ordinary net (U6A pin 14, LINE468) is unchanged; and
// via #11869, one of the 19 vias that the Locator2 snapshot places on GND, selects the GROUND net.
const http=require('node:http');
const {waitForApp,showSide}=require('./ui_helpers.js');
const fs=require('node:fs');
const path=require('node:path');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]||'.');
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml'};
function assert(ok,message){if(!ok)throw new Error(message);}
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;
  try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end('Bad request');return;}
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
  const filename=path.resolve(root,relative);
  if(!filename.startsWith(root+path.sep)&&filename!==path.join(root,'index.html')){res.writeHead(403).end('Forbidden');return;}
  fs.readFile(filename,(error,bytes)=>{
   if(error){res.writeHead(404).end('Not found');return;}
   res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream'});res.end(bytes);
  });
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
// What is selected now, and how many LINE1345 records are among the selected elements.
const selectedState=page=>page.evaluate(()=>{
 const b=window.PCB_BOARD,selected=new Set(Array.from(document.querySelectorAll('.net-selected'),e=>e.id));
 return {selected:selected.size,line1345Selected:b.pads.filter(p=>p.sourceTraceId==='LINE1345'&&selected.has(p.id)).map(p=>p.id),
  info:document.getElementById('selectedInfo').innerText.replace(/\s+/g,' ')};
});
async function selectPad(page,id){
 await page.locator('[id="'+id+'"]').click();
 await page.waitForFunction(id=>document.getElementById(id)?.classList.contains('net-selected'),id,{timeout:10000});
 return selectedState(page);
}
async function testBrowser(name,type,base){
 const browser=await type.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html?board=a1200-rev1d1',{waitUntil:'load'});
  await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a1200-rev1d1'&&document.getElementById('click_BOT_11869'),null,{timeout:30000});
  await showSide(page,'BOT');
  const via=await selectPad(page,'click_BOT_11877');
  assert(via.selected===1&&via.line1345Selected.join()==='click_BOT_11877',
   name+': isolated LINE1345 via #11877 did not select only itself: '+JSON.stringify(via));
  assert(via.info.includes('Source label (not a PCB net)')&&via.info.includes('LINE1345 · isolated endpoint (source catch-all)')&&
   via.info.includes('LINE1345 is a source catch-all record')&&via.info.includes('1 vias'),
   name+': LINE1345 via panel does not show the isolated endpoint and catch-all note: '+via.info.slice(0,400));
  // A second isolated LINE1345 via is a separate endpoint: it replaces the first rather than joining it.
  const second=await selectPad(page,'click_BOT_11891');
  assert(second.selected===1&&second.line1345Selected.join()==='click_BOT_11891',
   name+': second LINE1345 via was merged with the first: '+JSON.stringify(second));
  // Control: U6A pin 14 is an ordinary signal net (D_16) and is unchanged. (C216 pin 1, the earlier
  // control, is now part of the PLANE:VCC group from issue #81, which includes 6 LINE1345 vias.)
  const control=await selectPad(page,'click_BOT_12113');
  assert(control.selected>1&&control.line1345Selected.length===0&&control.info.includes('D_16')&&control.info.includes('LINE468')&&
   !control.info.includes('catch-all'),name+': control pad U6A pin 14 changed: '+JSON.stringify({...control,info:control.info.slice(0,300)}));
  // Via #11869 is on Locator2's GND net, so it selects GROUND with the other joined vias and no isolated ones.
  await page.locator('[id="click_BOT_11869"]').evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window})));
  await page.waitForFunction(()=>document.getElementById('click_BOT_12923')?.classList.contains('net-selected'),null,{timeout:30000});
  const ground=await selectedState(page);
  const joined=await page.evaluate(()=>window.PCB_BOARD.qa.catchAllLines.LINE1345.joinedToGround.map(x=>x.padId));
  assert(joined.length===19&&joined.every(id=>ground.line1345Selected.includes(id))&&ground.line1345Selected.length===19,
   name+': via #11869 did not select exactly the 19 joined GROUND vias: '+ground.line1345Selected.join(', '));
  assert(ground.selected>900&&ground.info.includes('GROUND')&&ground.info.includes('LINE1')&&
   ground.info.includes('19 via(s) on this net are recorded in the source under the catch-all LINE1345'),
   name+': via #11869 does not select GROUND with the joined-via note: '+JSON.stringify({selected:ground.selected,info:ground.info.slice(0,500)}));
  assert(!errors.length,name+' page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',isolatedVia:{selected:via.selected},secondIsolatedVia:{selected:second.selected},control:{selected:control.selected},groundVia:{selected:ground.selected,joinedVias:ground.line1345Selected.length},pageErrors:errors};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port;
  const results=[];
  const arg=process.argv.find(x=>x.startsWith('--browsers='));
  const wanted=(arg?arg.slice('--browsers='.length):'chromium,firefox').split(',').map(x=>x.trim()).filter(Boolean);
  const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
  if(!wanted.length)throw new Error('No browsers requested');
  for(const key of wanted){
   if(!engines[key])throw new Error('Unknown browser '+key);
   results.push(await testBrowser(engines[key][0],engines[key][1],base));
  }
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
