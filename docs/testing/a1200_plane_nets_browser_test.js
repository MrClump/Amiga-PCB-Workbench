'use strict';
// Issue #81: A1200 inner-layer plane groups. VCC and +12V reach many pads only through inner copper that the
// AmigaPCB source does not contain, so the adapter joins their LINE fragments into PLANE:* groups.
// - C216 pin 1 (LINE922, bottom) and U49 pin 2 (LINE544, top), the reported case, select the same PLANE:VCC group;
// - an FB401A output pin selects only PLANE:VCC_FB401, which stays separate from main VCC;
// - P9A pin 40 (LINE84) selects the whole +12V group;
// - CN12 pin 1 (LINE510) carries the VCC label but stays on its own, with a note explaining why;
// - an ordinary signal net (U6A pin 14, LINE468) and GROUND are unchanged.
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
// The selected pad records, and which plane groups or lines they come from.
const selectedState=page=>page.evaluate(()=>{
 const b=window.PCB_BOARD,selected=new Set(Array.from(document.querySelectorAll('.net-selected'),e=>e.id));
 const pads=b.pads.filter(p=>selected.has(p.id));
 return {elements:selected.size,pads:pads.length,padIds:pads.map(p=>p.id),groups:[...new Set(pads.map(p=>b.canonicalTraceId(p.traceId)))].sort(),
  info:document.getElementById('selectedInfo').innerText.replace(/\s+/g,' ')};
});
// Pads of a group (or line) that have an SVG target, so they can carry the selection class.
const expectedPads=(page,trace)=>page.evaluate(trace=>{
 const b=window.PCB_BOARD,lines=b.relatedTraceIds(trace);
 return b.pads.filter(p=>lines.includes(p.traceId)&&document.getElementById(p.id)).map(p=>p.id).sort();
},trace);
async function selectPad(page,id,expectSelected){
 const started=Date.now();
 await page.locator('[id="'+id+'"]').evaluate(el=>el.dispatchEvent(new MouseEvent('click',{bubbles:true,cancelable:true,view:window})));
 await page.waitForFunction(([id,other])=>document.getElementById(id)?.classList.contains('net-selected')&&
  (!other||document.getElementById(other)?.classList.contains('net-selected')),[id,expectSelected],{timeout:30000});
 const state=await selectedState(page);
 return {...state,ms:Date.now()-started};
}
async function testBrowser(name,type,base){
 const browser=await type.launch({headless:true});
 try{
  const context=await browser.newContext({viewport:{width:1500,height:1000}});
  const page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html?board=a1200-rev1d1',{waitUntil:'load'});
  await page.waitForFunction(()=>window.PCB_BOARD?.manifest?.id==='a1200-rev1d1'&&document.getElementById('click_TOP_7234')&&
   /Click a component pad/.test(document.getElementById('selectedInfo')?.innerText||''),null,{timeout:30000});
  const results={};
  const check=(label,state,trace,expected,texts,excluded=[])=>{
   results[label]={pads:state.pads,groups:state.groups,ms:state.ms};
   assert(JSON.stringify(state.padIds.slice().sort())===JSON.stringify(expected),
    name+': '+label+' selected '+state.pads+' pads, expected the '+expected.length+' pads of '+trace+'; groups '+state.groups.join(', '));
   for(const text of texts)assert(state.info.includes(text),name+': '+label+' panel lacks "'+text+'": '+state.info.slice(0,600));
   for(const text of excluded)assert(!state.info.includes(text),name+': '+label+' panel unexpectedly shows "'+text+'"');
  };
  const vcc=await expectedPads(page,'PLANE:VCC');
  assert(vcc.length>500,name+': PLANE:VCC has only '+vcc.length+' pads with SVG targets');
  // The reported case, from the top: U49 pin 2 selects all of main VCC, including C216 pin 1 on the bottom.
  const u49=await selectPad(page,'click_TOP_7234','click_BOT_12522');
  check('U49 pin 2',u49,'PLANE:VCC',vcc,['VCC','PLANE:VCC','Plane net assembled from 172 source LINE fragments and 6 vias from the source catch-all LINE1345']);
  // And from the bottom: C216 pin 1 selects the same group.
  await page.locator('#clearTrace').click();
  await page.waitForFunction(()=>!document.querySelector('.net-selected'),null,{timeout:10000});
  await showSide(page,'BOT');
  const c216=await selectPad(page,'click_BOT_12522','click_TOP_7234');
  check('C216 pin 1',c216,'PLANE:VCC',vcc,['VCC','PLANE:VCC']);
  await showSide(page,'TOP');
  // FB401A pin 2 (output) selects only the separate group behind the ferrites.
  const fb401=await selectPad(page,'click_TOP_6611','click_TOP_6604');
  check('FB401A pin 2',fb401,'PLANE:VCC_FB401',await expectedPads(page,'PLANE:VCC_FB401'),
   ['VCC (after FB401)','PLANE:VCC_FB401','output side of ferrites FB401A/B']);
  assert(!fb401.padIds.includes('click_TOP_6610'),name+': FB401A pin 1 (input, main VCC) was selected with the FB401 output group');
  // +12V: P9A pin 40 (LINE84, no source copper) selects the whole group.
  const p9a=await selectPad(page,'click_TOP_5180','click_BOT_12218');
  check('P9A pin 40',p9a,'PLANE:+12V',await expectedPads(page,'PLANE:+12V'),['+12V','PLANE:+12V','Plane net assembled from 4 source LINE fragments']);
  // CN12 pin 1 (LINE510) is labelled VCC but stays on its own and says why.
  const cn12=await selectPad(page,'click_TOP_5750');
  check('CN12 pin 1',cn12,'LINE510',await expectedPads(page,'LINE510'),['LINE510','Not joined to the VCC plane net'],['PLANE:VCC']);
  // Controls: an ordinary signal net and GROUND are unchanged.
  await showSide(page,'BOT');
  const signal=await selectPad(page,'click_BOT_12113');
  check('U6A pin 14',signal,'LINE468',await expectedPads(page,'LINE468'),['D_16','LINE468'],['PLANE:','Plane net']);
  const ground=await selectPad(page,'click_BOT_11869','click_BOT_12923');
  check('GROUND via #11869',ground,'LINE1',await expectedPads(page,'LINE1'),['GROUND','LINE1'],['PLANE:','Plane net']);
  assert(!errors.length,name+' page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',checks:results,pageErrors:errors};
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
