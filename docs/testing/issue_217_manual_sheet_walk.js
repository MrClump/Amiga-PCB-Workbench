'use strict';
// Issue #217 manual test sheet walk: Rev 1D.1 trapdoor pins and silver connector contacts. It follows each
// check of the owner's sheet, in a fresh page opened from disk, on the latest release and on the new version,
// and prints one result per check and version. A pass means that version did what the sheet's expected column
// for it says. The sheet's Automated columns are filled from this output, never by judgement. --json writes
// the sheet wording out with the results.
//
// Usage: node docs/testing/issue_217_manual_sheet_walk.js <v0.19.00 dir> [new version dir]
//          [--only=1,2] [--shots=<dir>] [--json=<file>] [--control]
// Make the release copy with: git archive v0.19.00 | tar -x -C <v0.19.00 dir>
// --control puts the release in the new version's slot, to show that the checks tell them apart.
// --shots saves the zoomed pictures that the checks look at.
const fs=require('node:fs');const path=require('node:path');const {pathToFileURL}=require('node:url');
const playwright=require('playwright');
const {pageTools,showSide,switchBoard}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--'));
const flag=name=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'').split('=').slice(1).join('=');
const control=process.argv.includes('--control'),only=flag('only')?flag('only').split(',').map(Number):null;
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_217_manual_sheet_walk.js <v0.19.00 dir> [new version dir] [--only=1,2] [--shots=dir] [--json=file] [--control]');process.exit(2);}
const release=path.resolve(args[0]),versions={release,branch:control?release:path.resolve(args[1]||'.')};
const A='a1200-rev1d1',R3='cd32-rev3',R4='cd32-rev4-1',AN='Amiga 1200 — Rev 1D.1',R3N='CD32 — Rev 3',R4N='CD32 — Rev 4.1';
const SAME='The same as v0.19.00.';
// Where the connector fingers run, in board units (horizontal on the A1200, vertical on the CD32 boards), and how many a side.
const FINGERS={[A]:{axis:'x',from:1984,to:2054,pins:75},[R3]:{axis:'y',from:201.2,to:131.2,pins:91},[R4]:{axis:'y',from:148.7,to:78.7,pins:91}};

const ready=page=>page.waitForFunction(()=>window.PCB_BOARD?.manifest&&document.getElementById('pcbSvg')&&document.getElementById('status').textContent!=='Loading board data…',null,{timeout:60000});
async function open(page,board,side){
 if(await page.locator('#boardSelect').inputValue()!==board)await switchBoard(page,board);
 await showSide(page,side);
}
const panel=async page=>(await page.locator('#selectedInfo').innerText()).replace(/\s+/g,' ');
const count=(page,selector)=>page.evaluate(s=>testArt.all(s).length,selector);
// Every finger on a side, in order along the connector: its path, where it lies across the connector, its source
// line and the net the board puts that line on, and the silver contact over it, if there is one.
const fingers=(page,board,side)=>page.evaluate(({g,side})=>{
 const group=testArt.el(side==='TOP'?'layer_top':'layer_bot'),field=side==='TOP'?'topCopper':'bottomCopper',lines=new Map();
 for(const [line,row] of Object.entries(PCB_BOARD.traces))for(const id of row[field]||[])lines.set(id,line);
 const contacts=[...group.querySelectorAll('rect[id^="contact_"]')].map(e=>({id:e.id,across:g.axis==='x'?+e.getAttribute('y')+e.getAttribute('height')/2:+e.getAttribute('x')+e.getAttribute('width')/2}));
 const found=[];
 for(const el of group.querySelectorAll('path.draw')){
  const v=(el.getAttribute('d')||'').match(/-?\d+(?:\.\d+)?/g)?.map(Number);if(!v||v.length!==4||Math.abs(+el.getAttribute('stroke-width')-7)>.01)continue;
  const [x1,y1,x2,y2]=v,[a,b,c,d]=g.axis==='x'?[x1,x2,y1,y2]:[y1,y2,x1,x2],back=Math.abs(a-g.to)<.05&&Math.abs(b-g.from)<.05;
  if(back||Math.abs(a-g.from)<.05&&Math.abs(b-g.to)<.05&&Math.abs(c-d)<.05)found.push({id:el.id,back,across:c,line:lines.get(el.id)||null,net:lines.has(el.id)?PCB_BOARD.canonicalTraceId(lines.get(el.id)):null,contact:contacts.find(k=>Math.abs(k.across-c)<.1)?.id||null});
 }
 return found.sort((p,q)=>p.across-q.across);
},{g:FINGERS[board],side});
// The screen point a fraction of the way from a finger's inner end to its outer end (the board edge).
const point=(page,f,along)=>page.evaluate(({f,along})=>{const el=testArt.el(f.id),p=el.getPointAtLength(el.getTotalLength()*(f.back?1-along:along)),s=new DOMPoint(p.x,p.y).matrixTransform(testArt.shapeMatrix());return {x:s.x,y:s.y};},{f,along});
// Clicks Fit, then turns the mouse wheel over a finger until it is `width` pixels wide, as a person would. The finger is
// found again before each turn, because the picture drifts in v0.19.00 (issue #73).
async function zoomTo(page,finger,width=14){
 await page.locator('#fit').click();await page.waitForTimeout(200);
 for(let turns=0;turns<60;turns++){
  const wide=await page.evaluate(()=>{const m=testArt.shapeMatrix();return 7*Math.hypot(m.a,m.b);});if(wide>=width)break;
  const at=await point(page,finger,.5);await page.mouse.move(at.x,at.y);await page.mouse.wheel(0,-200);await page.waitForTimeout(50);
 }
 // Then drags the board until the finger is near the middle of the screen.
 for(let drags=0;drags<8;drags++){
  const at=await point(page,finger,.5),box=await page.locator('#pcbSvg').boundingBox(),x=box.x+box.width/2,y=box.y+box.height/2;
  if(Math.abs(at.x-x)<box.width/8&&Math.abs(at.y-y)<box.height/8)break;
  const by=(d,size)=>Math.max(-size*.4,Math.min(size*.4,d));
  await page.mouse.move(x,y);await page.mouse.down();await page.mouse.move(x+by(x-at.x,box.width),y+by(y-at.y,box.height),{steps:4});await page.mouse.up();await page.waitForTimeout(80);
 }
 await page.waitForTimeout(300);
}
// The fingers of a list that are wholly in view, with nothing of the page over them. `reachable`: the pointer finds it.
const inView=(page,list)=>page.evaluate(list=>{
 const box=document.getElementById('pcbSvg').getBoundingClientRect(),m=testArt.shapeMatrix();
 return list.map(f=>{const el=testArt.el(f.id),length=el.getTotalLength(),at=t=>{const p=el.getPointAtLength(length*(f.back?1-t:t)),s=new DOMPoint(p.x,p.y).matrixTransform(m);return {x:s.x,y:s.y};};
  const points=[.15,.5,.85].map(at),inside=points.every(p=>p.x>box.left+6&&p.x<box.right-6&&p.y>box.top+6&&p.y<box.bottom-6);
  const top=document.elementFromPoint(points[1].x,points[1].y),covered=!top?.closest('#pcbSvg');
  return {...f,points,outer:at(.75),reachable:testArt.hit(points[1].x,points[1].y)===el,shown:inside&&!covered};}).filter(f=>f.shown);
},list);
// Goes along a list of fingers, a zoomed view at a time, and calls visit with the ones in view. About 50 fit down the
// screen and 90 across it, at 10 pixels wide.
async function along(page,board,list,visit){
 let left=[...list],views=0;
 while(left.length){
  await zoomTo(page,left[Math.min(FINGERS[board].axis==='x'?25:45,left.length-1)],10);const seen=await inView(page,left);
  if(!seen.length)throw new Error('could not bring the finger at '+left[0].across+' into view');
  await visit(seen,++views);const done=new Set(seen.map(f=>f.id));left=left.filter(f=>!done.has(f.id));
 }
}
// The colours of the picture at some screen points, from one screenshot.
async function colours(page,points,name){
 await page.mouse.move(4,4);await page.waitForTimeout(250);const shot=await page.screenshot();
 if(flag('shots')){fs.mkdirSync(flag('shots'),{recursive:true});fs.writeFileSync(path.join(flag('shots'),name+'.png'),shot);}
 const judge=await page.context().newPage();
 try{return await judge.evaluate(async({png,points})=>{const i=new Image();i.src='data:image/png;base64,'+png;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const x=c.getContext('2d');x.drawImage(i,0,0);return points.map(p=>[...x.getImageData(Math.floor(p.x),Math.floor(p.y),1,1).data].slice(0,3));},{png:shot.toString('base64'),points});}
 finally{await judge.close();}
}
const near=(a,b)=>a.every((v,i)=>Math.abs(v-b[i])<=6);
// The colour that pads are drawn in, in the board colour now chosen.
const padColour=page=>page.evaluate(()=>{const x=document.createElement('canvas').getContext('2d');x.fillStyle=getComputedStyle(document.getElementById('pcbSvg')).getPropertyValue('--pad-fill').trim();x.fillRect(0,0,1,1);return [...x.getImageData(0,0,1,1).data].slice(0,3);});
// Every finger on both sides, in all three board colours, at three places along it: silver in the new version, not in the release.
// Each side is a job of its own. Each zoomed view is pictured in all three colours before moving on.
const contacts=board=>['TOP','BOT'].map(side=>async(page,version)=>{
 await open(page,board,side);const list=await fingers(page,board,side),silver={green:0,white:0,black:0};let looked=0,wrong=null;
 if(list.length!==FINGERS[board].pins)throw new Error(`${list.length} fingers found on ${side}`);
 await along(page,board,list,async(seen,view)=>{
  looked+=seen.length;
  for(const theme of Object.keys(silver)){
   await page.locator('#pcbColour').selectOption(theme);const pads=await padColour(page),got=await colours(page,seen.flatMap(f=>f.points),`${version}-${board}-${theme}-${side}-${view}`);
   seen.forEach((f,i)=>{const three=got.slice(3*i,3*i+3),is=three.map(c=>near(c,pads)),all=is.every(Boolean);if(all)silver[theme]++;if(version==='branch'?!all:is.some(Boolean))wrong=wrong||{theme,side,across:f.across,colours:three,pads};});
  }
 });
 return {pass:!wrong&&looked===list.length,detail:`${side} silver, of ${looked}: green ${silver.green}, white ${silver.white}, black ${silver.black}${wrong?'; first unexpected: '+JSON.stringify(wrong):''}`};
});
// Points at, then clicks, the outer half of one finger, chosen by its place across the connector.
async function pin(page,board,side,across,contact,shot){
 await open(page,board,side);const all=await fingers(page,board,side),index=all.findIndex(f=>Math.abs(f.across-across)<.1);if(index<0)throw new Error('no finger at '+across);
 const finger=all[index],next=all[index+1]||all[index-1];await zoomTo(page,finger);
 // The finger beside it must be in view and within the pointer's reach, or finding nothing here would prove nothing.
 const beside=(await inView(page,[next]))[0];if(!beside?.reachable)throw new Error('the finger beside it cannot be pointed at');
 if(flag('shots'))await colours(page,[],shot);
 const at=await point(page,finger,.75);
 const hit=await page.evaluate(({p,id})=>testArt.hit(p.x,p.y)===testArt.el(id),{p:at,id:finger.id});
 const has=(id,name)=>page.evaluate(({id,name})=>Boolean(testArt.el(id))&&testArt.has(id,name),{id,name});
 await page.mouse.move(at.x,at.y);await page.waitForTimeout(500);const hovered=await has(finger.id,'net-hover'),contactHovered=await has(contact,'net-hover');
 await page.mouse.click(at.x,at.y);await page.waitForTimeout(700);const text=await panel(page);
 return {hit,hovered,contactHovered,selected:await has(finger.id,'net-selected'),contactLit:await has(contact,'net-selected'),text,none:!text.includes('PCB net:')&&!await count(page,'.net-selected')};
}
const good=(r,wanted)=>r.hit&&r.hovered&&r.selected&&r.text.includes(wanted);
const told=(r,wanted)=>r.text.includes(wanted)?'panel shows '+wanted:'panel: '+r.text.slice(0,120);
const endPin=(side,wanted,name)=>async(page,version)=>{
 const r=await pin(page,A,side,762.4,side==='TOP'?'contact_TOP_150':'contact_BOT_149',`${version}-pin-${side}`+(name||''));
 if(version==='release')return {pass:!r.hit&&!r.hovered&&!r.selected&&r.none,detail:`the pointer ${r.hit?'finds':'does not find'} it, though it finds the finger beside it; lit when pointed at: ${r.hovered}; selected by a click: ${r.none?'nothing':r.text.slice(0,120)}`};
 return {pass:good(r,wanted)&&r.contactHovered&&r.contactLit,detail:`lights up under the pointer: ${r.hovered&&r.contactHovered}; ${told(r,wanted)}; contact lit: ${r.contactLit}`};
};
const cd32Pin=(board,wanted,name)=>async(page,version)=>{
 const r=await pin(page,board,'TOP',1271.46,'contact_TOP_182',`${version}-pin182-${board}`+(name||''));
 return {pass:good(r,wanted)&&(version==='release'?!r.contactLit:r.contactHovered&&r.contactLit),detail:`lights up under the pointer: ${r.hovered}; ${told(r,wanted)}; contact ${r.contactLit?'lit':'not there'}`};
};
// Whether the picture shows board or empty screen in the key slot and at the top of the tab, and that nothing shows beside the tab.
async function shape(page,version){
 const notes=[];let pass=true;
 for(const side of ['TOP','BOT']){
  await open(page,A,side);const list=await fingers(page,A,side);
  const look=async(finger,places,name)=>{await zoomTo(page,finger,24);const at=await page.evaluate(places=>{const m=testArt.shapeMatrix(),b=document.getElementById('pcbSvg').getBoundingClientRect();return places.map(([x,y])=>{const p=new DOMPoint(x,y).matrixTransform(m);if(p.x<b.left||p.x>b.right||p.y<b.top||p.y>b.bottom)throw new Error('out of view: '+x+' '+y);return {x:p.x,y:p.y};});},places);return colours(page,at,`${version}-${name}-${side}`);};
  // y 1267 is mid-slot. The points at x 2075 are just off the board edge.
  const beside=y=>[2068,2075,2082].map(x=>[x,y]);
  const slot=await look(list.find(f=>Math.abs(f.across-1282.4)<.1),[[2010,1267],[2030,1267],...beside(1240),...beside(1267),...beside(1290)],'slot');
  const top=await look(list[1],[[2010,755.5],[2030,755.5],[2010,745],[2040,745],...beside(745),...beside(760),...beside(780)],'tab');
  const empty=slot[2],is=(all)=>all.every(c=>near(c,empty)),none=all=>all.every(c=>!near(c,empty));
  const slotEmpty=is(slot.slice(0,2)),slotBoard=none(slot.slice(0,2)),tabBoard=none(top.slice(0,2)),tabEmpty=is(top.slice(0,2)),clean=is(slot.slice(2))&&is(top.slice(2));
  if(!(clean&&(version==='branch'?slotEmpty&&tabBoard:slotBoard&&tabEmpty)))pass=false;
  notes.push(`${side}: key slot ${slotEmpty?'cut out':slotBoard?'not cut out':'unclear'}; board above pin ${side==='TOP'?150:149}: ${tabBoard?'yes':tabEmpty?'no':'unclear'}; nothing beside the tab: ${clean}`);
 }
 return {pass,detail:notes.join(' / ')};
}
// Points at every other finger that has a net: it and its contact light up, and go out when the pointer leaves.
const others=[A,R3,R4].flatMap(board=>['TOP','BOT'].map(side=>async(page,version)=>{
  let bad=null;
  await open(page,board,side);const list=(await fingers(page,board,side)).filter(f=>f.line&&!(board===A&&Math.abs(f.across-762.4)<.1));
  const state=async(on,off)=>page.waitForFunction(({on,off})=>on.every(id=>testArt.has(id,'net-hover'))&&off.every(id=>!testArt.has(id,'net-hover')),{on,off},{timeout:10000}).then(()=>true,()=>false);
  await along(page,board,list,async seen=>{
   let last=null;const ids=f=>[f.id,...(f.contact?[f.contact]:[])];
   const leave=async()=>{await page.mouse.move(4,4);if(!await state([],ids(last)))bad=bad||`${side} finger at ${last.across} stayed lit`;last=null;};
   for(const f of seen){
    // Two fingers in a row on one net stay lit together, so the pointer leaves the connector between them. A plane net is
    // made of many source lines: the CD32 Rev 3's Bottom pins 133 and 135 are LINE318 and LINE676, on one net.
    if(last&&last.net===f.net)await leave();
    await page.mouse.move(f.outer.x,f.outer.y);
    if(!await state(ids(f),last?ids(last):[])||(version==='branch')!==Boolean(f.contact))bad=bad||`${side} finger at ${f.across} (${f.line}, ${f.contact}), after ${last?.across} (${last?.line}): `+JSON.stringify(await page.evaluate(({at,on,off})=>{const h=testArt.hit(at.x,at.y);return {at,under:h?.id||h?.tagName,unlit:on.filter(id=>!testArt.has(id,'net-hover')),stillLit:off.filter(id=>testArt.has(id,'net-hover'))};},{at:f.outer,on:ids(f),off:last?ids(last):[]}));
    last=f;
   }
   await leave();
  });
  return {pass:!bad,detail:(bad?'first failure: '+bad+'; ':'')+`${board} ${side} ${list.length}`};
}));
// Pin 8 on the A1200 and pin 84 on each CD32 have no line in the source.
async function noNet(page,version){
 const got=[];
 for(const [board,across] of [[A,1492.4],[R3,1781.46],[R4,1781.46]]){
  await open(page,board,'TOP');const f=(await fingers(page,board,'TOP')).find(f=>Math.abs(f.across-across)<.1);if(!f||f.line)throw new Error(board+': no finger without a net at '+across);
  await zoomTo(page,f);const [seen]=await inView(page,[f]);if(!seen?.reachable)throw new Error(board+': the finger cannot be pointed at');
  const pads=await padColour(page),silver=(await colours(page,seen.points,`${version}-nonet-${board}`)).every(c=>near(c,pads)),before=await panel(page);
  await page.mouse.click(seen.outer.x,seen.outer.y);await page.waitForTimeout(600);
  got.push({board,silver,selected:await count(page,'.net-selected'),same:(await panel(page))===before});
 }
 return {pass:got.every(g=>!g.selected&&g.same&&g.silver===(version==='branch')),detail:got.map(g=>`${g.board}: silver ${g.silver}, ${g.selected} shapes selected`).join('; ')};
}
// Unticks Accelerated rendering, which loads the page again.
async function toSvg(page){
 await page.addInitScript(()=>{window.testArt.drawing='svg';});
 await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);await ready(page);
 const drawn=await page.evaluate(()=>testArt.drawnAs());if(drawn!=='svg')throw new Error('still drawn as '+drawn);
}
async function svgDrawing(page,version){
 if(version==='release'){await page.locator('#settingsToggle').click();const n=await page.locator('#acceleratedRendering').count();return {pass:!n,detail:n?'the setting is there':'no Accelerated rendering setting'};}
 await toSvg(page);
 const results=[await endPin('TOP','PCB net: -12V · LINE902','-svg')(page,version),await endPin('BOT','PCB net: +12V · PLANE:+12V','-svg')(page,version),await cd32Pin(R3,'PCB net: RIGHT · LINE847','-svg')(page,version)];
 return {pass:results.every(r=>r.pass),detail:'drawn as svg; '+results.map(r=>r.detail).join(' / ')};
}
// The report opens in a tab in v0.19.00, and in a window over the app since #164.
async function reports(page,version){
 const got=[];
 for(const [board,title] of [[A,'Trapdoor connector contacts'],[R3,'Expansion connector contacts'],[R4,'Expansion connector contacts']]){
  await open(page,board,'TOP');await page.locator('#settingsToggle').click();
  const window=await page.locator('#reportDialog').count(),link=page.locator('#qualityReportLink');let where=page;
  if(window)await link.click();else [where]=await Promise.all([page.context().waitForEvent('page'),link.click()]);
  await where.locator('#report .summary-card').first().waitFor();
  const section=await where.evaluate(title=>[...document.querySelectorAll('#report section')].find(s=>s.querySelector('h2')?.textContent===title)?.textContent||null,title);
  got.push(section===null?'none':/generated from each finger's own copper path, for appearance only/.test(section)?'says so':'other wording');
  if(window)await page.locator('#reportClose').click();else await where.close();
 }
 return {pass:got.every(g=>g===(version==='branch'?'says so':'none')),detail:'contacts section on the three boards: '+got.join(', ')};
}
// Both sides of the whole A600 as fitted, drawn as SVG.
async function pictures600(page){
 if(await page.locator('#boardSelect').inputValue()!=='a600-rev2a')await switchBoard(page,'a600-rev2a');
 if(await page.locator('#acceleratedRendering').count())await toSvg(page);
 const shots=[];for(const side of ['TOP','BOT']){await showSide(page,side);await page.locator('#fit').click();await page.mouse.move(4,4);await page.waitForTimeout(800);shots.push(await page.locator('#svgHost').screenshot({animations:'disabled'}));}
 return shots;
}
async function control600(page,version,browser){
 const mine=await pictures600(page);if(version==='release')return {pass:!mine[0].equals(mine[1]),detail:'both sides drawn'};
 const other=await newPage(browser,'release',[]);
 try{const theirs=await pictures600(other),same=mine.map((s,i)=>s.equals(theirs[i]));return {pass:same.every(Boolean),detail:`picture identical to v0.19.00: Top ${same[0]}, Bottom ${same[1]}`};}finally{await other.context().close();}
}
// Searches for a component and clicks one of the results.
async function search(page,query,result,wanted){
 await page.locator('#search').fill(query);const rows=page.locator('#searchResults button[data-dot]');await rows.first().waitFor({timeout:10000});
 const texts=(await rows.allInnerTexts()).map(t=>t.replace(/\s+/g,' ').trim()),index=texts.findIndex(t=>result.test(t));if(index<0)throw new Error('no such result among: '+texts.slice(0,8).join(' | '));const row=rows.nth(index);await row.click();await page.waitForTimeout(700);
 const text=await panel(page),missing=wanted.filter(w=>!text.includes(w));return {pass:!missing.length,detail:missing.length?'missing: '+missing.join(' | '):'panel shows '+wanted.join(', ')};
}

const TRACKS='The fingers are the colour of the tracks.',look=name=>`Choose ${name} and show the Top side. Zoom in and look along the whole expansion connector, at the top edge of the board, then do the same on the Bottom side. Then set the colour menu to White and to Black and look each time.`;
const silver='All the fingers are silver in all three colours, like the board\'s other pads (a greyer silver on White), right up to both ends and beside the key slot. The printing beside them is not covered.';
const pin182=name=>`Choose ${name}, show the Top side and zoom in on the printed "182" at the left end of the expansion connector. Point at the outer half of the finger above it, the first one on the left, then click it.`;
const checks=[
 {id:1,yourCheck:true,name:'Rev 1D.1 pin 150, Top (the reported case)',steps:`Choose ${AN}, show the Top side and zoom in on the printed "150" at the top of the trapdoor connector, on the right of the board. Point at the outer half of the finger beside it, the topmost one, then click it.`,
  release:'The finger stops at the board edge, so its outer half is missing. Pointing and clicking there do nothing.',branch:'The finger is as long as those below it. It lights up when you point at it. After the click, the panel says PCB net: -12V · LINE902.',run:endPin('TOP','PCB net: -12V · LINE902')},
 {id:2,yourCheck:true,name:'Rev 1D.1 pin 149, Bottom',steps:`Choose ${AN}, show the Bottom side, which is mirrored, and zoom in on the printed "149" (it is upside down) at the top of the trapdoor connector, now on the left of the board. Point at the outer half of the finger beside it, the topmost one, then click it.`,
  release:'The finger stops at the board edge, so its outer half is missing. Pointing and clicking there do nothing.',branch:'The finger is as long as those below it. It lights up when you point at it. After the click, the panel says PCB net: +12V · PLANE:+12V.',run:endPin('BOT','PCB net: +12V · PLANE:+12V')},
 {id:3,yourCheck:true,name:'Rev 1D.1 silver contacts',steps:`Choose ${AN} and show the Top side. Zoom in and look along the whole trapdoor connector, then do the same on the Bottom side. Then set the colour menu to White and to Black and look each time.`,
  release:TRACKS,branch:silver,run:contacts(A)},
 {id:4,yourCheck:true,name:'Rev 1D.1 key slot and shape',steps:`Choose ${AN} and show the Top side. Keep the colour menu on Green. Zoom in on the trapdoor connector between the printed "52" and "50", then look at the top end of the connector, above "150". Do the same on the Bottom side, between "51" and "49" and above "149".`,
  release:'The key slot is not cut out: thick white marks and a small black patch show on the darker green of the board. The tab starts too low, so the first finger is cut off.',branch:'The key slot is cut out: it is the same plain green as the empty area beside the connector, with a thin white outline and no black patch. The tab starts just above the first finger. No stray artwork shows beside the tab.',run:shape},
 {id:5,yourCheck:true,name:'CD32 Rev 3 silver contacts',steps:look(R3N),release:TRACKS,branch:silver,run:contacts(R3)},
 {id:6,name:'CD32 Rev 3 pin 182',steps:pin182(R3N),release:'It lights up when you point at it. After the click, the panel says PCB net: RIGHT · LINE847.',branch:'The same, and the whole silver contact lights up.',run:cd32Pin(R3,'PCB net: RIGHT · LINE847')},
 {id:7,yourCheck:true,name:'CD32 Rev 4.1 silver contacts',steps:look(R4N),release:TRACKS,branch:silver,run:contacts(R4)},
 {id:8,name:'CD32 Rev 4.1 pin 182',steps:pin182(R4N),release:'It lights up when you point at it. After the click, the panel says PCB net: RIGHT · LINE165.',branch:'The same, and the whole silver contact lights up.',run:cd32Pin(R4,'PCB net: RIGHT · LINE165')},
 {id:9,yourCheck:true,name:'Phone or tablet: tapping the fingers',steps:`On your phone or tablet, open the development site and choose ${AN}. Show the Top side, pinch to zoom in on the printed "150" at the top of the trapdoor connector and tap the outer half of the finger beside it. Then choose ${R3N}, zoom in on the printed "182" at the left end of the expansion connector and tap the finger above it, the first one on the left.`,
  release:'Tapping there on pin 150 selects nothing. Tapping pin 182 selects RIGHT.',branch:'Pin 150 selects -12V and pin 182 selects RIGHT. Each lights up over its whole length.',run:null},
 {id:10,name:'The other fingers, all three boards',steps:`Choose ${AN}, then ${R3N}, then ${R4N}. On both sides of each, zoom in on the connector and move the pointer along the fingers without clicking.`,release:'Each finger that has a net lights up under the pointer and goes out when it leaves.',branch:'The same, and each silver contact lights up with its finger.',run:others},
 {id:11,name:'Fingers with no net',steps:`Choose ${AN}, show the Top side and click the fourth finger up from the bottom end of the trapdoor connector (pin 8). Then choose ${R3N}, show the Top side and click the first finger to the right of the key slot (pin 84). Do the same on ${R4N}.`,release:'The fingers are the colour of the tracks. Nothing is selected.',branch:'The fingers are silver. Nothing is selected.',run:noNet},
 {id:12,name:'Accelerated rendering off',steps:`Click Settings and untick Accelerated rendering. When the page has reloaded, choose ${AN} and click the outer half of the topmost trapdoor finger on the Top side, then on the Bottom side. Then choose ${R3N}, show the Top side and click the first expansion connector finger on the left.`,
  release:'There is no Accelerated rendering setting.',branch:'The panel says -12V, then +12V, then RIGHT, and each finger lights up over its whole length.',run:svgDrawing},
 {id:13,name:'Data quality reports',steps:`Choose ${AN}, click Settings, then Data quality report, and look for the section Trapdoor connector contacts. Then do the same on ${R3N} and ${R4N}, where the section is Expansion connector contacts.`,release:'No report has such a section.',branch:'Each report has the section. It says that the silver contacts are generated from each finger\'s own copper path, for appearance only.',run:reports},
 {id:14,name:'The Amiga 600 is unchanged',steps:'Choose Amiga 600 — Rev 2A and look at the whole board on both sides, with Accelerated rendering off in Settings if it is there.',release:'Both sides of the board are drawn.',branch:SAME,run:control600},
 {id:15,name:'VCC on the Rev 1D.1 is unchanged',steps:`Choose ${AN} and show the Top side. Type U49 in the search box and click the result U49 · TOP · pin 2.`,release:'The panel says PCB net: VCC · PLANE:VCC, with 172 source LINE fragments.',branch:SAME,
  async run(page){await open(page,A,'TOP');return search(page,'U49',/U49 · TOP · pin 2\b/,['PCB net: VCC · PLANE:VCC','Plane net assembled from 172 source LINE fragments']);}},
 {id:16,name:'An ordinary signal on another board',steps:'Choose Amiga 500 — Rev 8A and show the Top side. Type LINE321 in the search box and click the result that starts with U6.',release:'The panel shows U6 · pin 13 and PCB net: _ROMEN · LINE321.',branch:SAME,
  async run(page){await open(page,'a500-rev8a','TOP');return search(page,'LINE321',/^\s*U6\b/,['U6 · pin 13','PCB net: _ROMEN · LINE321']);}}
].filter(c=>!only||only.includes(c.id));

async function newPage(browser,version,errors){
 const context=await browser.newContext({viewport:{width:1400,height:900},reducedMotion:'reduce'});await context.addInitScript(pageTools,'canvas');
 const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
 // v0.19.00 has only the SVG drawing.
 if(!fs.existsSync(path.join(versions[version],'js/canvas-renderer.js')))await page.addInitScript(()=>{window.testArt.drawing='svg';});
 await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href);await ready(page);return page;
}
async function runPart(browser,run,version){
 const errors=[];let r,page;
 try{page=await newPage(browser,version,errors);r=await run(page,version,browser);if(errors.length)r={pass:false,detail:r.detail+'; page errors: '+errors.join(' | ')};}
 catch(error){r={pass:false,detail:'Error: '+String(error.message||error).split('\n')[0]};}
 finally{await page?.context().close();}
 return r;
}

(async()=>{
 const started=Date.now(),browser=await playwright.chromium.launch({headless:true});
 const results=checks.flatMap(check=>['release','branch'].map(version=>({id:check.id,version,runs:[check.run||[]].flat(),parts:[]})));
 const jobs=results.flatMap(r=>r.runs.map((run,part)=>({r,run,part})));
 // Each job has a browser profile of its own, so three can run at a time.
 try{let next=0;await Promise.all([1,2,3].map(async()=>{for(let i;(i=next++)<jobs.length;){const {r,run,part}=jobs[i];r.parts[part]=await runPart(browser,run,r.version);}}));}
 finally{await browser.close();}
 for(const r of results){
  r.result=!r.runs.length?'Not automatable':r.parts.every(p=>p.pass)?'Pass':'Fail';r.detail=r.runs.length?r.parts.map(p=>p.detail).join('; '):'needs a real touch screen';delete r.runs;delete r.parts;
  console.log(`check ${r.id} ${r.version} chromium ${browser.version()} ${r.result} — ${r.detail}`);
 }
 const failures=results.filter(r=>r.result==='Fail').length;
 console.log(`${results.length} results, ${failures} failed, in ${Math.round((Date.now()-started)/1000)} s${control?' (control run: the release is in the new version\'s slot)':''}`);
 const sheet=checks.map(({id,name,steps,release,branch,yourCheck})=>({id,name,steps,release,branch,yourCheck:Boolean(yourCheck)}));
 if(flag('json'))fs.writeFileSync(flag('json'),JSON.stringify({date:new Date().toISOString(),control,browser:browser.version(),checks:sheet,results},null,1));
 if(failures&&!control)process.exitCode=1;
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
