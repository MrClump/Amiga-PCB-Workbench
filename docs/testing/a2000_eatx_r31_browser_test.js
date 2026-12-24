'use strict';
// Real-browser (Playwright: Chromium and Firefox) regression for Amiga 2000 EATX Rev 3.1 (issue #166),
// the first board with inner copper layers. Checks the four views and their control, every connector pad
// on every layer, copper-area selection, which layers "Show opposite" ghosts, isolated pads, the bridged
// solder jumper note, saved state across a board switch, and the data-quality report.
const http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {boardContext,waitForApp,showSide,switchBoard}=require('./ui_helpers.js');
const {chromium,firefox}=require('playwright');
const root=path.resolve(process.argv[2]||'.'),ID='a2000-eatx-r31',SIDES=['TOP','IN1','IN2','BOT'];
// 1,177 through-hole pins, plus surface-mount jumpers J503 and J900 (Top) and J102 (Bottom).
const CONNECTOR_PADS={TOP:1182,IN1:1177,IN2:1177,BOT:1179};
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
// Counts the selected elements by the group they are drawn in, and which of them are ghosts.
const ghosts=page=>page.evaluate(()=>{const out={};for(const el of testArt.all('.net-selected.opposite-side-ghost')){const g=el.parentNode.id.split('_')[1];out[g]=(out[g]||0)+1;}return out;});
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
  assert(await page.locator('#boardSelect option:checked').innerText()==='Amiga 2000 EATX — Rev 3.1','Wrong selector label');

  // The side control steps through all four views; the inner ones have an icon each.
  const icons=[],toggle=page.locator('#sideToggle');
  for(const [i,label] of ['Top','Inner 1','Inner 2','Bottom'].entries()){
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

  // Clicking a plane selects its net. A point of bare plane is found by hit-testing.
  const planes={};
  for(const [side,expected] of [['IN1','GROUND'],['IN2','+5V']]){
   await showSide(page,side);await page.locator('#fit').click();
   const at=await page.evaluate(()=>{const s=document.getElementById('pcbSvg').getBoundingClientRect();for(let y=.3;y<.7;y+=.02)for(let x=.4;x<.6;x+=.02){const px=s.left+s.width*x,py=s.top+s.height*y;if(testArt.hit(px,py)?.classList.contains('zone'))return {px,py};}return null;});
   assert(at,side+': no plane copper found');
   await page.mouse.click(at.px,at.py);
   const text=await info(page);assert(text.includes('PCB net: '+expected),side+' plane click selected: '+text.slice(0,120));planes[side]=expected;
  }

  // The first click of "Show opposite" ghosts Bottom on Top, and both faces on an inner view. The next shows the
  // inner layers, whichever has the net, the next all of them, and the last turns it off (issue #27).
  await selectPad(page,'CN600','36','TOP');
  assert((await info(page)).includes('PCB net: A11'),'CN600 pin 36 is not A11');
  await page.locator('label.opposite-control').click();
  const onTop=await ghosts(page);await showSide(page,'IN1');const onInner=await ghosts(page);await showSide(page,'BOT');const onBottom=await ghosts(page);
  assert(Object.keys(onTop).join()==='BOT'&&Object.keys(onBottom).join()==='TOP'&&Object.keys(onInner).sort().join()==='BOT,TOP','Wrong layers ghosted: '+JSON.stringify({onTop,onInner,onBottom}));
  await page.locator('label.opposite-control').click();
  const inner=await ghosts(page);assert(Object.keys(inner).length&&Object.keys(inner).every(k=>/^IN[12]$/.test(k)),'Inner layers not ghosted on Bottom: '+JSON.stringify(inner));
  await page.locator('label.opposite-control').click();
  const all=await ghosts(page),sorted=o=>Object.entries(o).sort().join(';');
  assert(sorted(all)===sorted({...onBottom,...inner}),'Not every layer is ghosted: '+JSON.stringify(all));
  await page.locator('label.opposite-control').click();
  assert(Object.keys(await ghosts(page)).length===0,'Ghosts remain with Show opposite off');

  await selectPad(page,'U108','1','TOP');
  let text=await info(page);
  assert(text.includes('No net in the KiCad board · isolated endpoint')&&text.includes('1 source endpoint record(s)'),'A pad without a net is not isolated: '+text.slice(0,200));
  await selectPad(page,'J900','1','TOP');
  text=await info(page);
  assert(text.includes('Solder jumper J900 is bridged on the board'),'The bridged jumper note is missing: '+text.slice(0,300));

  // The view and selection come back after another board; search and hover do not.
  await selectPad(page,'CN601','20','IN2');
  const selected=await info(page);assert(await toggle.getAttribute('data-side')==='IN2','Choosing an Inner 2 pad did not show Inner 2');
  await page.waitForTimeout(800);
  await switchBoard(page,'a2000-rev6a');
  assert(await toggle.getAttribute('data-side')!=='IN2'&&!(await info(page)).includes('CN601'),'EATX state leaked into the A2000 Remake');
  await switchBoard(page,ID);
  const restored={side:await toggle.getAttribute('data-side'),search:await page.locator('#search').inputValue(),hover:await page.evaluate(()=>testArt.all('.net-hover,.pad-hover').length)};
  assert(restored.side==='IN2'&&await info(page)===selected&&restored.search===''&&restored.hover===0,'State was not restored correctly: '+JSON.stringify(restored));

  await page.locator('#settingsToggle').click();await page.locator('#qualityReportLink').click();
  await page.waitForFunction(()=>document.querySelectorAll('#report .summary-card').length===8,null,{timeout:10000});
  const credit=await page.locator('#source-and-licence').innerText();
  assert(credit.includes('jasonsbeer')&&credit.includes('GPL-3.0'),'The report lacks its source and licence notice');
  assert(errors.length===0,name+' browser page errors: '+errors.join('; '));
  await context.close();
  return {browser:name,status:'PASS',views:4,connectors,planes,ghosts:{onTop,onInner,onBottom},stateRestored:true,dataQualityReport:'PASS'};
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
})().catch(error=>{console.error('A2000 EATX Rev 3.1 browser test FAILED:',error.stack||error);process.exitCode=1;});
