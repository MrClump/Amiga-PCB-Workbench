'use strict';
// Issue #313 manual test sheet walk: no border of board colour, and the fit view at the board's edge.
// It follows each check of the owner's sheet, in a fresh browser opened from disk, on the new version and on the
// latest release, and prints one result per check and version. A pass means that version did what the sheet's
// expected column for it says.
//
// Usage: node docs/testing/issue_313_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control] [--shots=<dir>]
// Make the release copy with: git archive v0.30.00 | tar -x -C <v0.30.00 dir>
// --control runs only the new version's checks, on the release, to show that they tell the versions apart.
// --shots saves a picture of what each check looked at.
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {pathToFileURL}=require('node:url');
const {chromium}=require('playwright');
const {boardContext,waitForApp,showSide,viewDrawn,viewSaved}=require('./ui_helpers.js');

const args=process.argv.slice(2).filter(a=>!a.startsWith('--')),control=process.argv.includes('--control');
const shots=(process.argv.find(a=>a.startsWith('--shots='))||'').slice('--shots='.length);
if(!args.length||args.length>2){console.error('Usage: node docs/testing/issue_313_manual_sheet_walk.js <v0.30.00 dir> [new version dir] [--control] [--shots=<dir>]');process.exit(2);}
const release=path.resolve(args[0]),branch=path.resolve(args[1]||'.'),versions={release,branch:control?release:branch};
if(shots)fs.mkdirSync(shots,{recursive:true});

// Each board's edge, from the new version's packages, so that both versions are measured at the same places.
const BOARDS=Array.from(fs.readFileSync(path.join(branch,'js','board-registry.js'),'utf8').matchAll(/id:\s*'([^']+)'/g),m=>m[1]);
const manifests=Object.fromEntries(BOARDS.map(id=>{const context=vm.createContext({window:{}});
 for(const file of ['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'])vm.runInContext(fs.readFileSync(path.join(branch,'data',id,file),'utf8'),context);
 return [id,context.window.PCB_BOARD.manifest];}));
function edgeBox(d){
 const t=d.match(/[MLHVZ]|-?\d*\.?\d+/g);let c=null,x=0,y=0;const xs=[],ys=[];
 for(let i=0;i<t.length;){if(/^[A-Z]$/.test(t[i])){c=t[i++];if(c==='Z')continue;}if(c==='M'||c==='L'){x=+t[i++];y=+t[i++];}else if(c==='H')x=+t[i++];else y=+t[i++];xs.push(x);ys.push(y);}
 return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
}
// v0.30.00 does not have the ReAmiga 4000CR, so checks on it are of the new version only.
const released=fs.readFileSync(path.join(release,'js','board-registry.js'),'utf8');
const boardsOf=version=>BOARDS.filter(id=>versions[version]===branch||released.includes("'"+id+"'"));
const EDGES=Object.fromEntries(BOARDS.map(id=>[id,edgeBox(manifests[id].boardEdge||manifests[id].viewportClip.d)]));

const SIZE={width:1440,height:900};
const open=async(page,version,board)=>{await page.goto(pathToFileURL(path.join(versions[version],'index.html')).href+'?board='+board);
 await page.waitForFunction(id=>window.PCB_BOARD?.manifest?.id===id,board,{timeout:60000});await waitForApp(page,60000);await viewDrawn(page);};
const fit=async page=>{await page.locator('#fit').click();await viewDrawn(page);};
// v0.30.00 has the PCB colour as a list in the toolbar; newer versions have three squares in Settings (#286).
const colour=async(page,name)=>{await page.evaluate(name=>{const box=document.getElementById('pcbColour'),square=box.querySelector('input[value="'+name+'"]');
 if(square)square.checked=true;else box.value=name;(square||box).dispatchEvent(new Event('change',{bubbles:true}));},name);await viewDrawn(page);};

// What is on the screen now: the edge's box, the drawing area, the board colour, and the colour at the given
// places of the board (in artwork units) and all round the edge.
async function look(page,board,points=[]){
 const at=await page.evaluate(({edge,points})=>testArt.inPage(()=>{
  const svg=document.getElementById('pcbSvg'),M=svg.querySelector('#svg_drawbox').getScreenCTM(),to=(x,y)=>new DOMPoint(x,y).matrixTransform(M);
  const a=to(edge[0],edge[1]),z=to(edge[2],edge[3]),s=svg.getBoundingClientRect();
  const hex=getComputedStyle(document.documentElement).getPropertyValue('--pcb-surface').trim();
  return {box:{l:Math.min(a.x,z.x),r:Math.max(a.x,z.x),t:Math.min(a.y,z.y),b:Math.max(a.y,z.y)},view:{l:s.left,r:s.right,t:s.top,b:s.bottom},
   fill:[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)),points:points.map(([x,y])=>{const p=to(x,y);return [p.x,p.y];})};
 }),{edge:EDGES[board],points});
 const shot=(await page.screenshot()).toString('base64');
 return {...at,...await page.evaluate(async({shot,at})=>{
  const image=await createImageBitmap(new Blob([Uint8Array.from(atob(shot),c=>c.charCodeAt(0))],{type:'image/png'}));
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;
  const g=canvas.getContext('2d',{willReadFrequently:true});g.drawImage(image,0,0);
  const scale=image.width/window.innerWidth,{box,fill}=at;
  const kind=(x,y)=>{const p=g.getImageData(Math.floor(x*scale),Math.floor(y*scale),1,1).data;
   return fill.every((v,i)=>Math.abs(p[i]-v)<=4)?'board':Math.max(p[0],p[1],p[2])<8?'black':'other';};
  const off=Math.min(box.r-box.l,box.b-box.t)*.0015+.5,sides={top:[],bottom:[],left:[],right:[]};let inside=0;
  for(let i=1;i<=20;i++){const x=box.l+(box.r-box.l)*i/21,y=box.t+(box.b-box.t)*i/21;
   sides.top.push(kind(x,box.t-off));sides.bottom.push(kind(x,box.b+off));sides.left.push(kind(box.l-off,y));sides.right.push(kind(box.r+off,y));
   for(let j=1;j<=20;j++)if(kind(x,box.t+(box.b-box.t)*j/21)==='board')inside++;}
  const share=name=>Object.values(sides).map(v=>v.filter(k=>k===name).length/v.length);
  return {boardOutside:share('board'),blackOutside:share('black'),inside,seen:at.points.map(([x,y])=>kind(x,y))};
 },{shot,at})};
}
const picture=async(page,version,name)=>{if(shots)await page.screenshot({path:path.join(shots,name+'-'+version+(control?'-control':'')+'.png')});};
const noBorder=(s,where)=>{assert(Math.max(...s.boardOutside)===0,where+': board colour outside the edge '+JSON.stringify(s.boardOutside));
 assert(Math.min(...s.blackOutside)>=.5,where+': not black outside the edge '+JSON.stringify(s.blackOutside));};
const border=(s,where)=>assert(Math.min(...s.boardOutside)>=.5,where+': no border of board colour '+JSON.stringify(s.boardOutside));
const share=s=>'board colour just outside the edge '+Math.round(100*Math.max(...s.boardOutside))+'%';

// A board's cut-outs and edge on both sides. `gaps` are places off the board but inside its box.
async function shape(page,version,board,gaps,name){
 await open(page,version,board);const out=[];
 for(const side of ['TOP','BOT']){
  await showSide(page,side);await fit(page);const s=await look(page,board,gaps);await picture(page,version,name+'-'+side);
  if(version==='branch'){noBorder(s,side);assert(s.seen.every(k=>k==='black'),side+': cut-outs are not black: '+s.seen);assert(s.inside>0,side+': no board colour inside the edge');}
  else{border(s,side);assert(s.seen.every(k=>k==='board'),side+': cut-outs are not in board colour: '+s.seen);}
  out.push(side+': '+share(s)+', cut-outs '+s.seen.join('/'));
 }
 return out.join('; ');
}
const A500_GAPS=[[2400,1800],[100,837],[100,1807]];
async function a500(page,version){
 const seen=await shape(page,version,'a500-rev8a',A500_GAPS,'check1');
 await showSide(page,'TOP');await fit(page);
 const pads=await page.evaluate(()=>testArt.inPage(()=>{const s=document.getElementById('pcbSvg').getBoundingClientRect();
  return window.PCB_BOARD.pads.filter(p=>/^MT[1245]\b/.test(p.name)&&testArt.el(p.id)).map(p=>{const b=testArt.el(p.id).getBoundingClientRect();return {name:p.name,whole:b.left>=s.left&&b.right<=s.right&&b.top>=s.top&&b.bottom<=s.bottom};});}));
 assert(pads.length>0&&pads.every(p=>p.whole),'a mounting pad is cut off or missing: '+JSON.stringify(pads));
 return seen+'; '+pads.length+' mounting pad targets whole on screen';
}
async function colours(page,version){
 await open(page,version,'a2000-rev6a');const out=[];
 for(const name of ['black','white']){
  await colour(page,name);await fit(page);const s=await look(page,'a2000-rev6a');await picture(page,version,'check3-'+name);
  if(version==='branch')noBorder(s,name);else border(s,name);
  out.push(name+': '+share(s));
 }
 return out.join('; ');
}
// The pictures in the board menu. The Amiga 600's has a cut-out near the bottom, right of the middle.
async function menu(page,version){
 await open(page,version,'a600-rev2a');
 // v0.30.00 has a plain list of boards, with no pictures (#293), so there is nothing to compare.
 if(!await page.evaluate(()=>Boolean(document.getElementById('boardMenu'))))return null;
 await page.locator('#boardSelect').click();await page.locator('#boardMenu').waitFor({state:'visible'});
 const source=await page.locator('#boardMenu [data-board="a600-rev2a"] img').getAttribute('src');
 assert(source.endsWith('assets/boards/green/a600-rev2a.jpg'),'unexpected picture '+source);
 await page.waitForFunction(()=>Array.from(document.querySelectorAll('#boardMenu img')).every(i=>i.complete&&i.naturalWidth>0));
 await picture(page,version,'check4');
 const data=fs.readFileSync(path.join(versions[version],'assets','boards','green','a600-rev2a.jpg')).toString('base64');
 const dark=await page.evaluate(async data=>{const image=await createImageBitmap(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/jpeg'}));
  const canvas=document.createElement('canvas');canvas.width=image.width;canvas.height=image.height;const g=canvas.getContext('2d');g.drawImage(image,0,0);
  const p=g.getImageData(Math.floor(image.width*.65),Math.floor(image.height*.8),1,1).data;return Math.max(p[0],p[1],p[2])<24;},data);
 assert(dark,'the cut-out in the Amiga 600 picture is not black');
 return 'the cut-out in the Amiga 600 picture is '+(dark?'black':'board colour');
}
async function everyBoard(page,version){
 const out=[];
 for(const board of boardsOf(version)){
  await open(page,version,board);
  for(const side of Object.keys(manifests[board].sides)){
   await showSide(page,side);await fit(page);const s=await look(page,board);await picture(page,version,'check5-'+board+'-'+side);
   if(version==='branch')noBorder(s,board+' '+side);else border(s,board+' '+side);
  }
  out.push(board+' '+Object.keys(manifests[board].sides).join('+'));
 }
 return (version==='branch'?'no border on ':'a border on ')+out.join(', ');
}
async function larger(page,version){
 const widths={};
 for(const board of ['a600-rev2a','a500-rev8a','a2000-rev6a'])for(const which of ['release','branch']){
  await open(page,which,board);await fit(page);const s=await look(page,board);(widths[board]||(widths[board]={}))[which]=Math.round(s.box.r-s.box.l);
 }
 for(const [board,w] of Object.entries(widths))assert(w.branch>w.release*1.005,board+' is not larger: '+JSON.stringify(w));
 return 'board width in pixels after Fit (release, new): '+Object.entries(widths).map(([b,w])=>b+' '+w.release+', '+w.branch).join('; ');
}
const view=page=>page.evaluate(()=>[vb.x,vb.y,vb.w,vb.h].map(Math.round).join(' '));
async function zoomAndReload(page){
 await page.locator('#zoomIn').click();await page.locator('#zoomIn').click();await viewDrawn(page);
 const zoomed=await view(page);await viewSaved(page);await page.reload();await waitForApp(page,60000);await viewDrawn(page);
 assert.equal(await view(page),zoomed,'the zoomed view was not kept after a reload');return zoomed;
}
async function savedViews(page,version){
 await open(page,'release','a600-rev2a');const before=await zoomAndReload(page);
 if(version==='release')return 'the zoomed view is kept after a reload';
 await open(page,'branch','a600-rev2a');
 assert.equal(await page.evaluate(()=>APP_SETTINGS.boardView?.viewBox?.w!==undefined),true,'the new version did not read the view saved by the release');
 const first=await view(page);await fit(page);assert.equal(first,await view(page),'the board did not open fitted (saved: '+before+')');
 await zoomAndReload(page);
 return 'opened fitted, not at the release\'s zoom; a zoom made afterwards is kept after a reload';
}
async function plainDrawing(page,version){
 const out=[];
 for(const board of ['a500-rev8a','reamiga-4000cr'].filter(id=>boardsOf(version).includes(id))){
  await open(page,version,board);
  assert.equal(await page.evaluate(()=>testArt.drawnAs()),'svg','Accelerated rendering is not off');
  for(const side of ['TOP','BOT']){await showSide(page,side);await fit(page);const s=await look(page,board);await picture(page,version,'check8-'+board+'-'+side);
   if(version==='branch')noBorder(s,board+' '+side);else border(s,board+' '+side);}
  out.push(board);
 }
 return (version==='branch'?'no border':'a border')+' with Accelerated rendering off on '+out.join(' and ');
}
async function pastEdge(page,version){
 await open(page,version,'a600-rev2a');await fit(page);
 for(let i=0;i<3;i++)await page.locator('#zoomIn').click();
 await viewDrawn(page);
 // Drag right, as often as it takes, until the board's left edge is in the middle of the drawing area.
 const area=await page.locator('#svgHost').boundingBox(),middle=area.x+area.width/2,y=area.y+area.height/2;
 for(let i=0;i<4;i++){const short=middle-(await look(page,'a600-rev2a')).box.l;if(Math.abs(short)<20)break;
  const by=Math.max(-area.width*.8,Math.min(area.width*.8,short)),from=middle-by/2;
  await page.mouse.move(from,y);await page.mouse.down();await page.mouse.move(from+by,y,{steps:8});await page.mouse.up();await viewDrawn(page);}
 await page.mouse.move(middle,area.y+5);
 const s=await look(page,'a600-rev2a',[[25,600],[25,900]]);await picture(page,version,'check9');
 assert(s.box.l>area.x+20&&s.box.l<area.x+area.width,'the left edge is not on screen: '+JSON.stringify(s.box));
 assert(s.seen.every(k=>k===(version==='branch'?'black':'board')),'just left of the edge: '+s.seen);
 return 'just left of the board\'s left edge: '+s.seen.join('/');
}
const PAD='click_TOP_1083';
let releasePanel='';
async function selection(page,version){
 const pick=async which=>{await open(page,which,'a500-rev8a');await fit(page);
  const at=await page.evaluate(id=>testArt.reach(id),PAD);assert(at,'U13 pin 17 cannot be pointed at');await page.mouse.click(at.x,at.y);
  await page.waitForFunction(()=>document.getElementById('selectedInfo').textContent.includes('U13'));
  return page.evaluate(()=>(document.getElementById('selectedInfo').innerText+' | '+document.getElementById('connectedPads').innerText).replace(/\s+/g,' '));};
 releasePanel||=await pick('release');
 if(version==='branch')assert.equal(await pick('branch'),releasePanel,'the connection details differ');
 return releasePanel.slice(0,90)+'…';
}

const checks=[
 {id:1,run:a500},
 {id:2,run:(page,v)=>shape(page,v,'a1200-rev1d1',[[2800,1300],[2300,850]],'check2')},
 {id:3,run:colours},
 {id:4,run:menu},
 {id:5,run:everyBoard},
 {id:6,run:larger,once:true},
 {id:7,run:savedViews},
 {id:8,run:plainDrawing,drawing:'svg'},
 {id:9,run:pastEdge},
 {id:10,run:selection}
];
const only=(process.argv.find(a=>a.startsWith('--only='))||'').slice('--only='.length).split(',').filter(Boolean).map(Number);

(async()=>{
 const browser=await chromium.launch(),lines=[];
 try{
  for(const check of checks.filter(c=>!only.length||only.includes(c.id)))for(const version of control?['branch']:['branch','release']){
   const context=await boardContext(browser,{viewport:SIZE},check.drawing||'canvas'),errors=[];let pass=true,detail;
   try{const page=await context.newPage();page.setDefaultTimeout(30000);page.on('pageerror',e=>errors.push(e.message));
    detail=await check.run(page,version);if(errors.length){pass=false;detail+='; page errors: '+errors.join(' | ');}
    if(detail===null){pass=null;detail='this version has no board pictures';}
   }catch(error){pass=false;detail='Error: '+String(error.message||error).split('\n')[0];}
   finally{await context.close();}
   lines.push({pass});console.log(`check ${check.id} ${version} chromium ${browser.version()} ${pass===null?'Not automatable':pass?'Pass':'Fail'} — ${detail}`);
  }
 }finally{await browser.close();}
 console.log(`${lines.filter(l=>l.pass).length} of ${lines.filter(l=>l.pass!==null).length} passed`);
 if(!control&&lines.some(l=>l.pass===false))process.exitCode=1;
})();
