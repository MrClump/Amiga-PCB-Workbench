'use strict';
// "Show verified" (issue #283, js/verified-copper.js). Which tests count, and what they turn green, is checked without a
// browser in continuity_test.js. This checks in a real browser, from disk, that:
// - the switch is in the project's strip and on when a project is opened, and the count says what is verified and failed;
// - the board is dimmed only when something is verified, and never during a test, and is as it was with the switch off;
// - verified copper and pads are green on each PCB colour, and failed tests have a cross, on the side in view;
// - clicks and the pointer go through to the board, and more than 12 traces can be verified at once;
// - with "Show opposite" on, the verified copper and crosses of the other side are there too, faded;
// - a selected trace keeps its colour round the green, and it all goes when the project is left;
// - the canvas gives the same picture as the browser does with the board as live SVG.
// With --drawing=svg it leaves out the last check, which has both drawings in it.
const path=require('node:path');
const {waitForApp,showSide,sendClick,preferencesSaved,drawing}=require('./ui_helpers.js');
const {boardPicture,assert,equal,openPage,done,project,select,settle,press,next,seed}=require('./guided_test_helpers.js');
const engines=require('playwright');
const root=path.resolve(process.argv[2]&&!process.argv[2].startsWith('--')?process.argv[2]:'.');
const option=(name,otherwise)=>(process.argv.find(a=>a.startsWith('--'+name+'='))||'--'+name+'='+otherwise).slice(name.length+3);
// The largest share of the picture, in per cent, that may clearly differ between the two drawings: the edges of tracks.
const LIMIT=.5;

// One net in nine is verified whole, one in nine but for a pad, and one in sixty has a failed test.
const MANY=(rules,nets)=>nets.flatMap((pads,n)=>n%9===0?rules.results({start:pads[0],good:pads.slice(1)}):n%9===4&&pads.length>2?rules.results({start:pads[0],good:pads.slice(1,-1)}):n%60===7?rules.results({start:pads[0],bad:[pads[1]]}):[]);
const legend=async page=>(await page.locator('.verified-legend').isVisible())?(await page.locator('.verified-legend').innerText()).replace(/\s+/g,' ').trim():null;
const counts=(page,text)=>page.waitForFunction(text=>{const el=document.querySelector('.verified-legend');return el&&!el.hidden&&el.innerText.replace(/\s+/g,' ').trim()===text;},text);
const surface=page=>page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--pcb-surface').trim());
const drawnNow=page=>page.evaluate(()=>new Promise(done=>{const wait=()=>pcbSvg.classList.contains('viewport-moving')?setTimeout(wait,20):requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(done)));wait();}));
// The board alone: what lies over it is made invisible, not taken away, so that nothing moves.
const picture=async page=>{await drawnNow(page);return boardPicture(page);};
// The colour of the picture at the middle of a pad or a point of the artwork, as [red, green, blue].
async function colourAt(page,x,y){
 const at=await page.evaluate(([x,y])=>{const b=viewBounds({x,y,width:0,height:0}),r=document.querySelector('.boardarea').getBoundingClientRect(),s=viewScale(vb,r);return {x:r.width/2+(b.x-vb.x-vb.w/2)*s,y:r.height/2+(b.y-vb.y-vb.h/2)*s};},[x,y]);
 const png=(await picture(page)).toString('base64');
 return judge.evaluate(async([png,at])=>{const image=new Image();image.src='data:image/png;base64,'+png;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const g=c.getContext('2d');g.drawImage(image,0,0);return [...g.getImageData(Math.round(at.x),Math.round(at.y),1,1).data].slice(0,3);},[png,at]);
}
// Pictures are read in an empty page, because the app's own rules do not let a page load one from data.
let judge=null;
const rgb=hex=>[1,3,5].map(at=>parseInt(hex.slice(at,at+2),16)),near=(a,b)=>a.every((v,n)=>Math.abs(v-b[n])<=6);
const differ=(a,b)=>judge.evaluate(async images=>{
 const [p,q]=await Promise.all(images.map(async data=>{const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();const c=document.createElement('canvas');c.width=image.width;c.height=image.height;const g=c.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);return {w:c.width,h:c.height,d:g.getImageData(0,0,c.width,c.height).data};}));
 if(p.w!==q.w||p.h!==q.h)return 100;
 const far=(x,i,y,j)=>[0,1,2].some(n=>Math.abs(x[i+n]-y[j+n])>48);
 const lonely=(x,y,px,py)=>{for(let ny=Math.max(0,py-1);ny<=Math.min(p.h-1,py+1);ny++)for(let nx=Math.max(0,px-1);nx<=Math.min(p.w-1,px+1);nx++)if(!far(x,(py*p.w+px)*4,y,(ny*p.w+nx)*4))return false;return true;};
 let n=0;for(let y=0;y<p.h;y++)for(let x=0;x<p.w;x++){const i=(y*p.w+x)*4;if(far(p.d,i,q.d,i)&&(lonely(p.d,q.d,x,y)||lonely(q.d,p.d,x,y)))n++;}
 return 100*n/(p.w*p.h);
},[a.toString('base64'),b.toString('base64')]);

// The switch, the count, the dimming and a real test, and what is over and under the green.
async function checkUse(browser){
 const at=await openPage(browser,root,'a600-rev2a'),{page}=at,box=page.locator('#showVerified');
 assert(await box.count()===0&&await legend(page)===null,'without a project there is no switch');
 const bright=await surface(page);await project(page);await box.waitFor();
 equal([await box.isChecked(),await legend(page),await surface(page)],[true,'0 verified',bright],'a new project has it on, and the board is as bright as before');
 // A real test of a net with two pads: the board stays bright until it is saved.
 const pads=await page.evaluate(()=>{const rules=PCBContinuity.create(BOARD);for(const {id} of BOARD.pads){const net=rules.netOf(id);if(net&&!net.large&&net.pins.size===2)return [...net.pins.values()].map(ids=>ids[0]);}});
 await select(page,pads[0]);await page.locator('#testBegin').click();await settle(page);await press(page,'Pass');assert(await next(page)===null,'both pads have been tested');
 equal([await surface(page),await legend(page)],[bright,'0 verified'],'nothing changes on the board during a test');
 await page.locator('#testSave').click();await counts(page,'1 verified');assert(await surface(page)!==bright,'the board is dimmed once a test is saved');
 await page.getByRole('button',{name:'Test this net again'}).click();await settle(page);equal([await surface(page),await legend(page)],[bright,'1 verified'],'the board is at full brightness during a test');
 // The switch stays as the user left it: when the drawing is changed, which loads the page again, and in the next project.
 await page.getByRole('button',{name:'Close test'}).click();await box.uncheck();
 const redraw=async()=>{await page.locator('#settingsToggle').click();await Promise.all([page.waitForEvent('load'),page.locator('#acceleratedRendering').click()]);await box.waitFor();};
 for(const when of ['changed','changed back']){await redraw();equal([await box.isChecked(),await legend(page)],[false,null],'it is still off after the drawing is '+when);}
 await waitForApp(page,90000);equal(await surface(page),bright,'and the board is bright');
 await page.getByRole('button',{name:'Exit project'}).click();await page.locator('#projectStrip').waitFor({state:'hidden'});await project(page,'Another');await box.waitFor();assert(!await box.isChecked(),'and in another project');
 await box.check();await preferencesSaved(page,{showVerified:true});await page.reload({waitUntil:'load'});await waitForApp(page,90000);await box.waitFor();assert(await box.isChecked(),'once it is on again, it stays on');
 await box.uncheck();page.once('dialog',one=>one.accept());await page.locator('#settingsToggle').click();await page.locator('#resetViewSettings').click();await page.waitForFunction(()=>document.getElementById('showVerified').checked);
 equal(await page.evaluate(async()=>(await PCBStorage.getPreferences()).showVerified??null),null,'Reset all view settings turns it on and forgets the choice');
 await done(at);
}
// Many tests at once: the colours, the crosses, clicks, selection, sides, the switch and leaving.
async function checkMany(browser){
 const at=await openPage(browser,root,'a600-rev2a'),{page}=at,box=page.locator('#showVerified');
 const first=await picture(page),bright=await surface(page);await project(page);await page.evaluate(()=>{vb={...readBoardViewBox()};setViewBox();});const plain=await picture(page);
 const tests=await seed(page,MANY),good=tests.filter(one=>one.result==='pass'),bad=tests.filter(one=>one.result==='fail');
 assert(good.length>12&&bad.length>1,'the board has more than 12 verified traces and some that failed',[good.length,bad.length]);
 await page.waitForFunction(()=>document.querySelector('.verified-legend:not([hidden])'));equal((await legend(page)).replace(/\u00d7 ?/,'\u00d7'),`${good.length} verified \u00d7${bad.length} failed`,'the count of tests');
 // A place in the middle of a verified track, away from its ends, and one failed pad, both on the top.
 const places=await page.evaluate(([good,bad])=>{
  const rules=PCBContinuity.create(BOARD);let track=null;
  for(const test of good){const {tracks=[]}=rules.verified(test).layers.get('TOP')||{};for(const {a,b} of tracks){const long=Math.hypot(a[0]-b[0],a[1]-b[1]);if(long>(track?.long||0))track={long,x:(a[0]+b[0])/2,y:(a[1]+b[1])/2,pad:test.padIds[0]};}}
  const pad=bad.flatMap(test=>test.padIds).find(id=>BOARD.manifest.layerToSide[DOT_MAP.get(id).layer]==='TOP'),b=artworkBounds(artworkElement(pad));
  // The same on the top where the bottom has nothing of its own: a track, and a failed pad.
  const bottom=[...good.flatMap(test=>[...(rules.verified(test).layers.get('BOT')?.tracks||[])])],apart=({a,b},x,y)=>{const dx=b[0]-a[0],dy=b[1]-a[1],t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1)));return Math.hypot(a[0]+dx*t-x,a[1]+dy*t-y);};
  const pads=BOARD.pads.map(({id})=>artworkElement(id)).filter(Boolean).map(artworkBounds),clear=(x,y)=>bottom.every(line=>apart(line,x,y)>8)&&pads.every(p=>x<p.x-20||x>p.x+p.width+20||y<p.y-20||y>p.y+p.height+20);
  const alone=good.flatMap(test=>rules.verified(test).layers.get('TOP')?.tracks||[]).map(({a,b})=>({x:(a[0]+b[0])/2,y:(a[1]+b[1])/2})).find(({x,y})=>clear(x,y));
  const alonePad=bad.flatMap(test=>test.padIds).filter(id=>DOT_MAP.get(id).layer==='TOP'&&rules.padsAt(rules.netOf(id),rules.netOf(id).pinOf.get(id)).length===1).map(id=>artworkBounds(artworkElement(id))).map(b=>({x:b.x+b.width/2,y:b.y+b.height/2}))[0];
  return {track,alone,alonePad,pad,fail:{x:b.x+b.width/2,y:b.y+b.height/2}};
 },[good,bad]);
 const close=(x,y)=>page.evaluate(([x,y])=>{const b=viewBounds({x,y,width:0,height:0});vb={x:b.x-60,y:b.y-60*vb.h/vb.w,w:120,h:120*vb.h/vb.w};setViewBox();},[x,y]);
 await close(places.track.x,places.track.y);
 for(const [name,colour] of [['green','#7dff5a'],['black','#2fff6e'],['white','#00a63c']]){await page.evaluate(name=>applyTheme(name),name);assert(near(await colourAt(page,places.track.x,places.track.y),rgb(colour)),'a verified track is green on the '+name+' board',await colourAt(page,places.track.x,places.track.y));}
 await page.evaluate(()=>applyTheme('green'));
 await select(page,places.track.pad);await showSide(page,'TOP');await close(places.track.x,places.track.y);assert(near(await colourAt(page,places.track.x,places.track.y),rgb('#7dff5a')),'the verified part of a selected trace stays green');
 assert(await page.evaluate(()=>[...selectedElements].length>1),'the trace is selected as usual');await page.evaluate(()=>clearTrace());
 await close(places.fail.x,places.fail.y);equal([near(await colourAt(page,places.fail.x,places.fail.y),[255,255,255]),near(await colourAt(page,places.fail.x+10,places.fail.y),rgb('#d3122a'))],[true,true],'a failed pad has a white cross on a red square');
 await showSide(page,'BOT');await close(places.fail.x,places.fail.y);assert(!near(await colourAt(page,places.fail.x+10,places.fail.y),rgb('#d3122a')),'the other side has no cross there');
 // With "Show opposite" on they are seen from the other side, faded, and gone again with it off.
 const opposite=page.locator('#showOppositeSide'),turn=async on=>{if(await opposite.isChecked()!==on)await page.locator('#showOppositeSide').evaluate(el=>el.click());},mixed=(a,b)=>a.map((v,n)=>v*.45+b[n]*.55);
 const {alone,alonePad}=places;for(const [where,colour,what] of [[alone,'#7dff5a','track'],[{x:alonePad.x+10,y:alonePad.y},'#d3122a','cross']]){
  await close(where.x,where.y);await turn(false);const without=await colourAt(page,where.x,where.y);await turn(true);const seen=await colourAt(page,where.x,where.y);
  assert(near(seen,mixed(rgb(colour),without)),`a verified ${what} of the other side is faded over the board`,{without,seen});
  await turn(false);equal(await colourAt(page,where.x,where.y),without,`the ${what} is gone with "Show opposite" off`);
 }
 await showSide(page,'TOP');
 await sendClick(page,places.pad);await page.waitForFunction(id=>selectedDot===id,places.pad);await page.evaluate(()=>clearTrace());
 // Off, and out of the project: the board is as it was.
 const view=await page.evaluate(()=>{const b=readBoardViewBox();vb={...b};setViewBox();return b;});assert(view.w>0,'the whole board is in view');await showSide(page,'TOP');
 const on=await picture(page);assert(await differ(plain,on)>5,'the picture is another one with it on');
 await box.uncheck();equal([await differ(plain,await picture(page))<LIMIT,await surface(page),await legend(page)],[true,bright,null],'with the switch off the board is as it was');
 await box.check();assert(await differ(on,await picture(page))<LIMIT,'and on again, as before');
 await page.getByRole('button',{name:'Exit project'}).click();await page.locator('#projectStrip').waitFor({state:'hidden'});await page.evaluate(()=>{vb={...readBoardViewBox()};setViewBox();});
 equal([await surface(page),await legend(page),await differ(first,await picture(page))<LIMIT],[bright,null,true],'nothing of it is left without a project');
 await done(at);
}
// The canvas against live SVG, on every side, whole and close. opposite: with "Show opposite" on, and its inner layers.
async function checkDrawings(browser,board,opposite){
 const pages=await Promise.all(['canvas','svg'].map(async drawing=>{
  const at=await openPage(browser,root,board,{drawing}),{page}=at;
  await project(page);await seed(page,MANY);await page.waitForFunction(()=>document.querySelector('.verified-legend:not([hidden])'));
  equal(await page.evaluate(()=>renderer?'canvas':'svg'),drawing,'how the board is drawn');if(opposite)await page.evaluate(()=>turnOnGhosts());return at;
 }));
 const [{page:canvas},{page:svg}]=pages;let worst=0;
 for(const side of await canvas.evaluate(()=>Object.keys(BOARD.manifest.sides))){
  for(const close of [false,true]){
   const [a,b]=await Promise.all([canvas,svg].map(async page=>{await showSide(page,side);await page.evaluate(close=>{const b=readBoardViewBox();vb=close?{x:b.x+b.w*.4,y:b.y+b.h*.4,w:b.w*.16,h:b.h*.16}:{...b};setViewBox();},close);return picture(page);}));
   const share=await differ(a,b);worst=Math.max(worst,share);assert(share<LIMIT,`${board}, ${side}${close?', close':''}: both drawings are the same`,share);
  }
 }
 for(const at of pages)await done(at);return worst;
}

(async()=>{
 const names=option('browsers','chromium').split(','),part=option('part','');
 const parts={use:checkUse,many:checkMany,a600:browser=>checkDrawings(browser,'a600-rev2a'),reamiga:browser=>checkDrawings(browser,'reamiga-4000cr',true)};
 for(const name of names){
  const browser=await engines[name].launch();judge=await browser.newPage();
  for(const [id,run] of Object.entries(parts)){
   if(part&&part!==id||drawing==='svg'&&['a600','reamiga'].includes(id))continue;const began=Date.now();
   try{const said=await run(browser);if(process.env.STEPS)console.log(name,id,Date.now()-began+' ms',said??'');}catch(error){error.message=`${name}, ${id}: ${error.message}`;throw error;}
  }
  await browser.close();
 }
 console.log(JSON.stringify({status:'PASS',drawing,browsers:names}));
})().catch(error=>{console.error('Show verified browser test FAILED:',error);process.exit(1);});
