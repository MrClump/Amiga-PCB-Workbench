'use strict';
// Real-browser (Playwright: Chromium and Firefox) regression for the ReAmiga 4000CR (issue #287). Checks the
// four views, every connector pad on every layer, selecting the ground and +5V planes, a net traced through
// the board, pin numbers and pads without one, the notes on source labels, saved state across a board switch,
// and the terms in the data-quality report.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {boardContext,waitForApp,showSide,switchBoard,viewDrawn}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]||'.'),ID='reamiga-4000cr',SIDES=['TOP','IN1','IN2','BOT'];
// Every connector pin and shield tab goes right through the board.
const CONNECTOR_PADS={TOP:686,IN1:686,IN2:686,BOT:686};
const mime={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.svg':'image/svg+xml','.md':'text/markdown; charset=utf-8','.png':'image/png'};
function assert(ok,message){if(!ok)throw new Error(message);}
function startServer(){
 const server=http.createServer((req,res)=>{
  let pathname;try{pathname=decodeURIComponent(new URL(req.url,'http://127.0.0.1').pathname);}catch{res.writeHead(400).end('Bad request');return;}
  const relative=pathname==='/'?'index.html':pathname.replace(/^\/+/,''),filename=path.resolve(root,relative);
  if(!filename.startsWith(root+path.sep)&&filename!==path.join(root,'index.html')){res.writeHead(403).end('Forbidden');return;}
  fs.readFile(filename,(err,bytes)=>{if(err){res.writeHead(404).end('Not found');return;}res.writeHead(200,{'content-type':mime[path.extname(filename)]||'application/octet-stream'});res.end(bytes);});
 });
 return new Promise(resolve=>server.listen(0,'127.0.0.1',()=>resolve(server)));
}
const info=page=>page.locator('#selectedInfo').innerText();
// Every connector is made of ordinary pad records and no finger geometry is declared, so as for the
// A2000 Remake (issue #75) each pad is checked inside the page, and the real pointer hovers a sample.
async function checkConnectorPads(page,side){
 await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(2,2);
 const result=await page.evaluate(side=>{
  const b=window.PCB_BOARD,names=new Set(b.qa.connectors.map(c=>c.id)),failures=[],targets=[];
  const svg=document.getElementById('pcbSvg'),padHover=testArt.el('svg_drawbox').getElementsByClassName('pad-hover'),panel=document.getElementById('selectedInfo');
  for(const p of b.pads){
   if(p.layer!==side||!names.has(p.name))continue;
   const el=testArt.el(p.id),{x,y}=testArt.centre(p.id),hit=testArt.hit(x,y);
   if(hit!==el)failures.push(p.name+' '+p.id+' is not topmost at its centre (found '+(hit?.id||null)+')');
   targets.push({id:p.id,name:p.name,x,y});
  }
  for(const t of targets){
   const el=testArt.el(t.id);
   testArt.receiver(el).dispatchEvent(new PointerEvent('pointermove',{bubbles:true,cancelable:true,clientX:t.x,clientY:t.y,pointerType:'mouse'}));
   if(padHover.length!==1||padHover[0]!==el)failures.push('hover on '+t.id+' did not highlight that pad only');
   if(!panel.textContent.includes(t.name))failures.push('hover on '+t.id+' did not show its connection details');
   if(failures.length>20)break;
  }
  svg.dispatchEvent(new PointerEvent('pointerleave',{bubbles:false,pointerType:'mouse'}));
  return {failures,targets};
 },side);
 assert(result.failures.length===0,side+' connector pads: '+result.failures.slice(0,8).join('; '));
 assert(result.targets.length===CONNECTOR_PADS[side],side+': expected '+CONNECTOR_PADS[side]+' connector pads, found '+result.targets.length);
 const sample=new Map();
 for(const t of result.targets){const list=sample.get(t.name)||[];list.push(t);sample.set(t.name,list);}
 let hovered=0;
 for(const list of sample.values())for(const t of new Set([list[0],list[list.length-1]])){
  await page.mouse.move(t.x,t.y);
  const ok=await page.evaluate(id=>{const h=testArt.all('.pad-hover');return h.length===1&&h[0].id===id;},t.id);
  assert(ok,side+' '+t.name+' pad '+t.id+' did not activate hover with the real pointer');hovered++;
 }
 await page.mouse.move(2,2);
 await page.waitForFunction(()=>testArt.all('.pad-hover,.net-hover').length===0,null,{timeout:5000});
 return {padsChecked:result.targets.length,realPointer:hovered};
}
// Every view is shown a quarter turn clockwise from the source, so the processor slot is along the bottom of the screen.
async function slotAlongBottom(page,side){
 await page.locator('#fit').click();await viewDrawn(page);
 return page.evaluate(side=>{
  const r=document.getElementById('pcbSvg').getBoundingClientRect(),rows=PCB_BOARD.pads.filter(p=>p.layer===side).map(p=>({part:p.name,y:testArt.centre(p.id).y}));
  const all=rows.map(p=>p.y),low=Math.min(...all),high=Math.max(...all),slot=rows.filter(p=>p.part==='CN651').map(p=>(p.y-low)/(high-low));
  return slot.length>=200&&Math.min(...slot)>.85&&low>=r.top&&high<=r.bottom;
 },side);
}
// A copper area is found only inside its edge, not also under half the width of an outline that it does not have.
// The browser's own geometry says what is inside. A tenth of a pixel is left for rounding.
async function planeEdges(page,side){
 await showSide(page,side);
 return page.evaluate(side=>{
  const pad=PCB_BOARD.pads.find(p=>p.name==='U100'&&p.layer==='TOP');centerOnSvgElement(pad.id,30);
  const r=document.getElementById('pcbSvg').getBoundingClientRect(),found=[];let seed=7,outside=0;
  const random=()=>{seed=(seed*1103515245+12345)%2147483648;return seed/2147483648;};
  for(let i=0;i<1500;i++){const x=Math.round(r.left+4+random()*(r.width-8)),y=Math.round(r.top+4+random()*(r.height-8)),el=testArt.hit(x,y);if(el?.classList?.contains('zone'))found.push([x,y,el]);}
  testArt.inPage(()=>{for(const [x,y,el] of found){const m=el.getScreenCTM().inverse(),inside=(a,b)=>el.isPointInFill(new DOMPoint(x+a,y+b).matrixTransform(m));if(![[0,0],[.1,0],[-.1,0],[0,.1],[0,-.1]].some(d=>inside(...d)))outside++;}});
  return {points:found.length,outside};
 },side);
}
async function selectPad(page,name,pin,layer){
 const id=await page.evaluate(([n,p,l])=>window.PCB_BOARD.pads.find(x=>x.name===n&&x.pinInfo.split(' ')[0]===p&&x.layer===l).id,[name,pin,layer]);
 await page.locator('#search').fill(name);
 await page.locator('#searchResults button[data-dot="'+id+'"]').click();
 return id;
}
async function runBrowser(name,engine,base){
 const browser=await engine.launch({headless:true});
 try{
  const context=await boardContext(browser,{viewport:{width:1500,height:1000}}),page=await context.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(page);
  await switchBoard(page,ID);
  assert(await page.locator('#boardSelect option:checked').innerText()==='ReAmiga 4000CR','Wrong selector label');

  // The side control steps through all four views; the inner ones have an icon each.
  const icons=[],toggle=page.locator('#sideToggle');
  for(const [i,label] of ['Top','Inner 1','Inner 2','Bottom'].entries()){
   assert(await slotAlongBottom(page,SIDES[i]),'CN651 is not along the bottom of the '+label+' view');
   assert(await toggle.getAttribute('data-side')===SIDES[i]&&await toggle.getAttribute('aria-label')===label+' view (switch side)','View '+(i+1)+' is not '+label);
   icons.push(await toggle.locator('.side-direction').getAttribute('d'));
   const drawn=await page.evaluate(()=>[...testArt.el('svg_drawbox').children].filter(g=>g.id!=='pcb_board'&&g.getAttribute('visibility')==='visible').map(g=>g.id).sort().join());
   assert(drawn===['copper_','pads_','targets_'].map(g=>g+SIDES[i]).concat('holes',i===0||i===3?['silk_'+SIDES[i]]:[]).sort().join(),label+' view draws '+drawn);
   await toggle.click();
  }
  assert(await toggle.getAttribute('data-side')==='TOP','The side control does not return to Top');
  assert(new Set(icons).size===4&&icons[0].startsWith('M12 19')&&icons[3].startsWith('M12 5'),'The four views do not have four icons');

  // The layers do not depend on each other, so each is checked on a page of its own. Two run at a time:
  // four starved the tests beside this one on CI.
  const connectors={},waiting=[...SIDES],checkLayer=async side=>{
   const own=await boardContext(browser,{viewport:{width:1500,height:1000}}),tab=await own.newPage();
   tab.on('pageerror',e=>errors.push(side+': '+e.message));
   await tab.goto(base+'/index.html',{waitUntil:'load'});await waitForApp(tab);await switchBoard(tab,ID);
   connectors[side]=await checkConnectorPads(tab,side);await own.close();
  };
  await Promise.all([1,2].map(async()=>{while(waiting.length)await checkLayer(waiting.shift());}));

  // Clicking a plane selects its net. The point is beside a pad of another net, found by hit-testing.
  const planes={};
  for(const [name,pin] of [['GROUND','5'],['+5V','6']]){
   const found=await page.evaluate(p=>{
    const b=window.PCB_BOARD,trace=b.pads.find(x=>x.name==='CN160'&&x.pinInfo===p).traceId;
    for(const [side,field] of [['IN1','inner1Copper'],['IN2','inner2Copper']])if(b.traces[trace][field].some(id=>id.startsWith('pour_')))return {trace,side};
   },pin);
   assert(found,name+' has no plane');
   await showSide(page,found.side);await page.locator('#fit').click();
   const at=await page.evaluate(trace=>{const wanted=new Set(Object.values(window.PCB_BOARD.traces[trace]).flat()),s=document.getElementById('pcbSvg').getBoundingClientRect();for(let y=.2;y<.9;y+=.01)for(let x=.3;x<.7;x+=.01){const px=Math.round(s.left+s.width*x),py=Math.round(s.top+s.height*y),el=testArt.hit(px,py);if(el?.classList?.contains('zone')&&wanted.has(el.id))return {px,py};}return null;},found.trace);
   assert(at,name+': no plane copper found on '+found.side);
   await page.mouse.click(at.px,at.py);
   const text=await info(page);assert(text.includes('PCB net: '+name),found.side+' plane click selected: '+text.slice(0,120));planes[name]=found.side;
  }

  for(const side of ['IN1','IN2']){const edge=await planeEdges(page,side);assert(edge.points>500&&edge.outside===0,side+': '+edge.outside+' of '+edge.points+' points find a copper area that they are outside');}

  // Paula's _CIPL_1 output: a confirmed pin number, and a net that crosses from top to bottom.
  await selectPad(page,'U400','14','TOP');
  let text=await info(page);
  assert(text.includes('PCB net: _CIPL_1')&&/pin 14\b/i.test(text),'U400 pin 14 is not _CIPL_1: '+text.slice(0,200));
  const listed=await page.locator('#connectedPads').innerText();
  assert(['U701','U801','D816','R709'].every(part=>listed.includes(part)),'_CIPL_1 does not reach its four other parts: '+listed.slice(0,300));

  // Pin names come from the Amiga 4000D Rev 2 (issue #295): in the panel, the list and the search.
  await selectPad(page,'U400','24','TOP');text=await info(page);
  assert(text.includes('PCB net: RGA_6')&&/pin function: RGA6/i.test(text),'U400 pin 24 is not named RGA6: '+text.slice(0,200));
  assert((await page.locator('#connectedPads').innerText()).includes('24 (RGA6)'),'The connected pads do not name U400 pin 24');
  await page.locator('#search').fill('RGA6');await page.locator('#searchResults button[data-dot]').first().waitFor();
  assert((await page.locator('#searchResults').innerText()).includes('U400'),'Searching for RGA6 does not find U400');
  // A connection the source does not label, with the note that says where its name comes from.
  await selectPad(page,'U402','4','TOP');text=await info(page);
  assert(text.includes('PCB net: +AV')&&text.includes('comes from the same pin on the Amiga 4000D Rev 2'),'U402 pin 4 is not +AV, with its note: '+text.slice(0,300));

  // A part whose pin order is not confirmed shows no number: the keyboard connector.
  const bare=await page.evaluate(()=>window.PCB_BOARD.pads.find(p=>p.name==='CN175'&&p.layer==='TOP').id);
  await page.locator('#search').fill('CN175');await page.locator('#searchResults button[data-dot="'+bare+'"]').click();
  assert(!/CN175 · pin \d/i.test(await info(page)),'CN175 shows a pin number');

  // The panel says when the source's labels disagree.
  const conflict=await page.evaluate(()=>window.PCB_BOARD.pads.find(p=>p.name==='D306'&&p.signal==='PPOUT').id);
  await page.locator('#search').fill('D306');await page.locator('#searchResults button[data-dot="'+conflict+'"]').click();
  text=await info(page);assert(text.includes('source labels disagree')&&text.includes('D306'),'The label note is missing: '+text.slice(0,300));

  // The view and selection come back after another board; search and hover do not.
  await selectPad(page,'CN651','136','TOP');
  assert(/pin function: _OCS/i.test(await info(page))&&(await page.locator('#connectedPads').innerText()).includes('136 (_OCS)'),'CN651 pin 136 is not named _OCS');
  await selectPad(page,'CN900','37','IN2');
  const selected=await info(page);assert(await toggle.getAttribute('data-side')==='IN2'&&selected.includes('PCB net: _IDE_CS1'),'CN900 pin 37 on Inner 2 is not _IDE_CS1: '+selected.slice(0,200));
  // The drive connector's pin has no name of its own, so its signal heads the panel, not the one named pin on the net, a chip's IO1.
  const heading=await page.locator('#selectedInfo .signal-name').innerText();
  assert(heading==='_IDE_CS1'&&/Pin designations on this net: IO1$/m.test(selected),'CN900 pin 37 is headed '+heading+', not _IDE_CS1, or its net has other named pins: '+selected.slice(0,300));
  await switchBoard(page,'a4000d-rev2');
  assert(await toggle.getAttribute('data-side')!=='IN2'&&!(await info(page)).includes('CN900'),'ReAmiga state leaked into the A4000D');
  await switchBoard(page,ID);
  const restored={side:await toggle.getAttribute('data-side'),search:await page.locator('#search').inputValue(),hover:await page.evaluate(()=>testArt.all('.net-hover,.pad-hover').length)};
  assert(restored.side==='IN2'&&await info(page)===selected&&restored.search===''&&restored.hover===0,'State was not restored correctly: '+JSON.stringify(restored));

  await page.locator('#settingsToggle').click();await page.locator('#qualityReportLink').click();
  await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length===9,null,{timeout:10000});
  const credit=await page.locator('#source-and-licence').innerText();
  assert(credit.includes('John Hertell and Róbert Tihanyi')&&credit.includes('AmigaKit is not allowed to sell'),'The report lacks its source and terms');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',views:4,connectors,planes,stateRestored:true,dataQualityReport:'PASS'};
 }finally{await browser.close();}
}
(async()=>{
 const server=await startServer();
 try{
  const base='http://127.0.0.1:'+server.address().port,results=[];
  const arg=process.argv.find(x=>x.startsWith('--browsers='));
  const wanted=(arg?arg.slice('--browsers='.length):'chromium,firefox').split(',').map(x=>x.trim()).filter(Boolean);
  const engines={chromium:['Chromium',chromium],firefox:['Firefox',firefox]};
  for(const key of wanted){
   assert(engines[key],'Unknown browser '+key);
   const result=await runBrowser(engines[key][0],engines[key][1],base);
   console.error(engines[key][0]+': PASS');
   results.push(result);
  }
  console.log(JSON.stringify({status:'PASS',tests:results},null,2));
 }finally{await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error('ReAmiga 4000CR browser test FAILED:',error.stack||error);process.exitCode=1;});
