'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const root = path.resolve(process.argv[2]);
const optimized = fs.readFileSync(path.join(root,'js/app.js'),'utf8').includes('function scheduleViewBox()');
const rounds = Number(process.argv[3] || 2000);

class ClassList {
  constructor(){ this.s = new Set(); }
  add(...xs){ for(const x of xs)this.s.add(x); }
  remove(...xs){ for(const x of xs)this.s.delete(x); }
  contains(x){ return this.s.has(x); }
  toggle(x, force){ if(force===undefined){ if(this.s.has(x)){this.s.delete(x);return false;}this.s.add(x);return true;} if(force)this.s.add(x);else this.s.delete(x);return !!force; }
}
class FakeElement {
  constructor(id=''){
    this.id=id; this.parentElement=null; this.attributes={}; this.style={setProperty(k,v){this[k]=v;}}; this.classList=new ClassList();
    this.dataset={}; this.listeners={}; this.innerHTML=''; this.value=''; this.checked=false; this.disabled=false;
    this.title=''; this.href=''; this.target=''; this.hidden=false; this.textContent=''; this.childElementCount=0; this.clientWidth=1200; this.clientHeight=800;
    this._bbox={x:25,y:35,width:10,height:10}; this.viewBoxWrites=0;
  }
  addEventListener(type,fn){ (this.listeners[type] ||= []).push(fn); }
  setAttribute(k,v){ this.attributes[k]=String(v); if(k==='id')this.id=String(v); if(k==='viewBox')this.viewBoxWrites++; }
  getAttribute(k){ return this.attributes[k] ?? null; }
  removeAttribute(k){ delete this.attributes[k]; }
  querySelector(sel){ if(sel==='svg' && this.svg)return this.svg; if(sel.startsWith('#'))return this._nodes?.get(sel.slice(1))||null; return null; }
  querySelectorAll(){ return []; }
  getBBox(){ return {...this._bbox}; }
  getBoundingClientRect(){ return {left:0,top:0,right:1200,bottom:800,width:1200,height:800}; }
  setPointerCapture(){}
  contains(el){ for(let n=el;n;n=n.parentElement)if(n===this)return true;return false; }
  dispatch(type,event={}){ for(const fn of this.listeners[type]||[])fn({preventDefault(){},stopPropagation(){},target:this,...event}); }
}

let rafNext=1, timerNext=1;
const rafs=new Map(), timers=new Map(), windowListeners={};
const htmlIds=['svgHost','showOppositeSide','selectedInfo','connectedPads','clearTrace','status','front','back','fit','zoomIn','zoomOut','pcbColour','panelCollapse','panelExpand','toolbar','toolbarToggle','search','searchResults','panelResize','qualityReportLink','boardVersion','appTitle','appSubtitle','padTooltip'];
const nodes=new Map(htmlIds.map(id=>[id,new FakeElement(id)]));
nodes.get('padTooltip').hidden=true;
nodes.get('padTooltip').getBoundingClientRect=()=>({left:0,top:0,right:150,bottom:28,width:150,height:28});
const body=new FakeElement('body'), main=new FakeElement('main'), boardArea=new FakeElement('boardarea'), docRoot=new FakeElement('documentElement');
nodes.get('front').dataset.pcbSideControl='1';nodes.get('back').dataset.pcbSideControl='1';
const document={
  body,documentElement:docRoot,
  getElementById(id){return nodes.get(id)||svgNodes.get(id)||null;},
  querySelector(sel){ if(sel==='main')return main; if(sel==='.boardarea')return boardArea; return null; },
  querySelectorAll(sel){return sel==='[data-pcb-side-control]'?[nodes.get('front'),nodes.get('back')]:[];},
  addEventListener(type,fn){(this.listeners ||= {})[type]=fn;}
};
const window={innerWidth:1200,innerHeight:900,PCB_BOARD:null,addEventListener(type,fn){(windowListeners[type] ||= []).push(fn);}};
const context=vm.createContext({
  console,window,document,CSS:{escape:s=>String(s)},
  requestAnimationFrame(fn){const id=rafNext++;rafs.set(id,fn);return id;},
  cancelAnimationFrame(id){rafs.delete(id);},
  setTimeout(fn,ms){const id=timerNext++;timers.set(id,{fn,ms});return id;},
  clearTimeout(id){timers.delete(id);},
  Math,Map,Set,Array,Object,String,Number,Boolean,RegExp,JSON,Date,Error,Infinity,NaN,
});

function read(rel){return fs.readFileSync(path.join(root,rel),'utf8');}
for(const rel of [
  'data/a600-rev2a/board.js','data/a600-rev2a/pads.js','data/a600-rev2a/traces.js',
  'data/a600-rev2a/components.js','data/a600-rev2a/qa.js','data/a600-rev2a/adapter.js'
]) vm.runInContext(read(rel),context,{filename:rel});
const BOARD=window.PCB_BOARD;
if(!BOARD)throw new Error('board adapter did not initialise');
// Probe the shared engine with deliberately non-A600 side keys, runtime SVG
// IDs, outline IDs and layer-group IDs. Electrical records remain the real A600
// dataset, but the UI metadata is changed to expose accidental board coupling.
for(const line of Object.values(BOARD.traces)){
  line.componentCopperRuns=line.topCopper||[];
  line.solderCopperRuns=line.bottomCopper||[];
}
Object.assign(BOARD.manifest,{
  geometryFields:[...BOARD.manifest.geometryFields,'componentCopperRuns','solderCopperRuns'],
  selectableGeometryFields:['componentCopperRuns','solderCopperRuns'],
  dataQualityPage:null,
  // This harness uses a deliberately synthetic SVG without the source artwork
  // groups needed by the per-board clipping implementation. Perimeter data is
  // validated separately by the A1200 package smoke test.
  viewportClip:null,
  defaultSide:'COMPONENT_SIDE',
  layerToSide:{TOP:'COMPONENT_SIDE',BOT:'SOLDER_SIDE'},
  svg:{...BOARD.manifest.svg,runtimeId:'test-board-svg',outlineId:'test-board-outline'},
  sides:{
    COMPONENT_SIDE:{button:'front',label:'Component',groups:{component_copper:true,solder_copper:false,shared_artwork:true}},
    SOLDER_SIDE:{button:'back',label:'Solder',groups:{component_copper:false,solder_copper:true,shared_artwork:true}}
  }
});

// Add a synthetic edge-finger path and endpoint to test the optional
// board-specific pad-geometry hover path in the shared engine.
const p1HoverLineId='LINE_P1_HOVER_TEST';
const p1HoverGeometryId='p1-contact-test';
const p1HoverPadId='click_P1_TEST';
BOARD.manifest.hoverablePadGeometry={x1:1984,x2:2054,yFirst:762.4,yLast:1522.4,pitch:10,tolerance:0.05};
BOARD.traces[p1HoverLineId]={topCopper:[],bottomCopper:[],componentCopperRuns:[p1HoverGeometryId],solderCopperRuns:[]};
BOARD.pads.push({id:p1HoverPadId,traceId:p1HoverLineId,name:'P1',value:'150-pin expansion connector',pinInfo:'1 (P1)',layer:'TOP',signal:'P1_TEST',signalLabel:'P1_TEST'});
// Construct a deliberately small DOM model for all board IDs referenced by the
// actual engine. It exercises real application logic and class mutations, but
// is not a browser renderer or a substitute for visual/device testing.
const svgNodes=new Map();
const svg=new FakeElement(BOARD.manifest.svg.rootId);
svg._nodes=svgNodes; svg._bbox={x:0,y:0,width:2721.6,height:1686};
const groups=new Map();
for(const groupId of new Set(Object.values(BOARD.manifest.sides).flatMap(s=>Object.keys(s.groups)))){
  const g=new FakeElement(groupId);g.parentElement=svg;groups.set(groupId,g);svgNodes.set(groupId,g);
}
const rootBoard=new FakeElement('test-board-outline');rootBoard.parentElement=groups.get('shared_artwork')||svg;svgNodes.set('test-board-outline',rootBoard);
const fieldGroup={topCopper:'component_copper',bottomCopper:'solder_copper',bottomFlash:'solder_copper',topFlash:'component_copper',topSolderMask:'component_copper',bottomSolderMask:'solder_copper',topPadOverlay:'component_copper',bottomPadOverlay:'solder_copper',topPadTargets:'shared_artwork',bottomPadTargets:'shared_artwork',componentCopperRuns:'component_copper',solderCopperRuns:'solder_copper'};
const fieldOwners=new Map();
for(const [lineId,line] of Object.entries(BOARD.traces)){
 for(const field of BOARD.manifest.geometryFields){
  const group=fieldGroup[field]||'layer_all';
  for(const id of (line[field]||[])){
   if(!fieldOwners.has(id))fieldOwners.set(id,new Set());
   fieldOwners.get(id).add(group);
  }
 }
}
for(const pad of BOARD.pads){ if(!fieldOwners.has(pad.id)){fieldOwners.set(pad.id,new Set([pad.layer==='TOP'?'layer_top':'layer_bot']));} }
for(const [id,owners] of fieldOwners){
 const groupsForId=[...owners];
 const parent=groupsForId.length===1?(groups.get(groupsForId[0])||svg):(groups.get('shared_artwork')||svg);
 const el=new FakeElement(id);el.parentElement=parent;svgNodes.set(id,el);
}
// The synthetic edge finger is a path matching the A1200 P1 geometry signature.
const p1HoverPath=svgNodes.get(p1HoverGeometryId);
p1HoverPath.tagName='path';
p1HoverPath.setAttribute('d','M1984 762.4 L2054 762.4');
// Runtime SVG root is renamed by loadSvg().
nodes.get('svgHost').svg=svg;
nodes.get('svgHost').querySelector=sel=>sel==='svg'?svg:null;

// Initialize the real app source against the simulated DOM.
vm.runInContext(read('js/app.js'),context,{filename:'js/app.js'});
function ev(code){return vm.runInContext(code,context);}
function assert(ok,msg){if(!ok)throw new Error(msg);}
assert(svg.id==='test-board-svg','runtime SVG ID was not taken from the manifest');
assert(svg.classList.contains('pcb-board-svg'),'shared SVG class was not applied');
// Pad tooltip regression: content identifies the pad, follows the pointer even
// when the pointer remains over the same pad, and stays out of the way on touch.
const tooltip=nodes.get('padTooltip');
const tooltipPad=BOARD.pads.find(p=>p.name!=='Via'&&p.pinInfo&&svgNodes.has(p.id));
assert(!!tooltipPad,'no component pad available for the tooltip test');
const tooltipPin=ev(`getPinParts(${JSON.stringify(tooltipPad.pinInfo)}).number`);
const tooltipElement=svgNodes.get(tooltipPad.id);
svg.dispatch('pointermove',{target:tooltipElement,pointerType:'mouse',clientX:120,clientY:140});
assert(tooltip.hidden===false,'component-pad hover did not show the tooltip');
assert(ev('hoverPad')===tooltipElement&&ev('hoverElements').length>0,'tooltip handling disrupted the existing pad/net hover preview');
assert(tooltip.textContent===`${tooltipPad.name} · Pin ${tooltipPin||'—'}`,'tooltip did not show the component designation and pin number');
assert(tooltip.style.left==='134px'&&tooltip.style.top==='154px','tooltip was not positioned next to the pointer');
svg.dispatch('pointermove',{target:tooltipElement,pointerType:'mouse',clientX:180,clientY:190});
assert(tooltip.style.left==='194px'&&tooltip.style.top==='204px','tooltip position did not follow movement over the same pad');
assert(ev('hoverPad')===tooltipElement&&ev('hoverElements').length>0,'same-pad pointer movement disturbed the hover preview');
svg.dispatch('pointermove',{target:svg,pointerType:'mouse',clientX:300,clientY:320});
assert(tooltip.hidden===true,'tooltip remained visible after moving off the pad');
assert(ev('hoverPad')===null&&ev('hoverElements').length===0,'moving off the pad failed to clear its hover preview');
svg.dispatch('pointermove',{target:tooltipElement,pointerType:'mouse',clientX:1160,clientY:860});
assert(tooltip.style.left==='996px'&&tooltip.style.top==='818px','tooltip did not flip away from the viewport edges');
svg.dispatch('pointerleave');
assert(tooltip.hidden===true,'pointer leaving the board did not hide the tooltip');
svg.dispatch('pointermove',{target:tooltipElement,pointerType:'touch',clientX:120,clientY:140});
assert(tooltip.hidden===true,'tooltip appeared during touch interaction');
const viaPad=BOARD.pads.find(p=>p.name==='Via'&&svgNodes.has(p.id));
if(viaPad)svg.dispatch('pointermove',{target:svgNodes.get(viaPad.id),pointerType:'mouse',clientX:120,clientY:140});
assert(tooltip.hidden===true,'tooltip appeared for a via instead of a component pad');
// P1 edge contacts have no component-pad record, but their copper paths must
// still preview the corresponding net and connected endpoint pads.
const p1HoverPad=svgNodes.get(p1HoverPadId);
svg.dispatch('pointermove',{target:p1HoverPath,pointerType:'mouse',clientX:180,clientY:190});
assert(ev('hoverLine')===p1HoverLineId,'P1 expansion-edge path did not resolve to its trace');
assert(p1HoverPath.classList.contains('net-hover'),'P1 expansion-edge contact did not receive the hover highlight');
assert(p1HoverPad.classList.contains('net-hover'),'P1 expansion-edge hover did not highlight its connected endpoint pad');
assert(tooltip.hidden===true,'P1 copper-path hover showed a component tooltip without a pad record');
svg.dispatch('pointermove',{target:svg,pointerType:'mouse',clientX:300,clientY:320});
assert(ev('hoverLine')===null&&!p1HoverPath.classList.contains('net-hover'),'leaving the P1 contact did not clear its preview');
// Ordinary copper tracks remain click-only.
const ordinaryTrackId=Array.from(ev('ELEMENT_TO_LINE.keys()')).find(id=>id!==p1HoverGeometryId);
const ordinaryTrack=svgNodes.get(ordinaryTrackId);
ordinaryTrack.tagName='path';
ordinaryTrack.setAttribute('d','M100 100 L120 100');
svg.dispatch('pointermove',{target:ordinaryTrack,pointerType:'mouse',clientX:300,clientY:320});
assert(ev('hoverLine')===null&&ev('hoverElements').length===0,'hovering an ordinary copper track unexpectedly previewed its net');
svg.dispatch('pointerleave');
const dragDown=(svg.listeners.pointerdown||[])[0],dragMove=(windowListeners.pointermove||[])[0],dragUp=(windowListeners.pointerup||[])[0];
assert(dragDown&&dragMove&&dragUp,'pointer drag handlers not registered for tooltip-during-drag test');
dragDown({pointerType:'mouse',button:0,pointerId:77,clientX:100,clientY:100});
dragMove({pointerId:77,clientX:120,clientY:120});
svg.dispatch('pointermove',{target:tooltipElement,pointerType:'mouse',clientX:120,clientY:120});
assert(tooltip.hidden===true,'tooltip appeared while dragging the board');
dragUp({pointerId:77});
svg.dispatch('click'); // consume the drag's expected suppressed click before the blank-board click tests.
assert(rootBoard.classList.contains('pcb-board-outline'),'configured outline class was not applied');
assert(ev('ELEMENT_TO_LINE.size')>1000,'manifest-declared selectable geometry fields were not indexed for clicks');
for(const groupId of ['component_copper','solder_copper','shared_artwork'])assert(groups.get(groupId).classList.contains('pcb-side-layer'),`side-group class missing for ${groupId}`);
assert(nodes.get('front').textContent==='Component'&&nodes.get('back').textContent==='Solder','side labels were not taken from the manifest');
assert(nodes.get('appSubtitle').textContent==='','header subtitle should be empty; board identity is already shown in the board/version pill');
assert(nodes.get('showOppositeSide').checked===false,'opposite-side ghosting should be off by default');
const pageShell=read('index.html');
const pageStyles=read('css/explorer.css');
const logoFile=path.join(root,'assets/AmigaPCBProwlerLogo.svg');
assert(pageShell.includes('<img id="appLogo" src="assets/AmigaPCBProwlerLogo.svg" width="2164" height="727" alt="Amiga PCB Prowler">'),'header does not reference the supplied SVG logo with its intrinsic aspect ratio');
assert(!pageShell.includes('assets/amiga-pcb-prowler-logo.webp'),'header still references the obsolete raster logo');
assert(!pageShell.includes('id="appTitle"'),'text masthead remains alongside the project logo');
const logoSource=fs.existsSync(logoFile)?fs.readFileSync(logoFile,'utf8'):'';
assert(logoSource.length>0&&fs.statSync(logoFile).size<100000&&/viewBox="0 0 2164 727"/.test(logoSource),'SVG logo asset is missing, too large or has an unexpected viewBox');
assert(pageStyles.includes('.header-brand img{display:block;width:auto;height:62px')&&pageStyles.includes('.header-brand img{height:42px;max-width:140px}'),'desktop/mobile logo sizing styles are missing');
assert(/\.pad-tooltip\s*\{[^}]*opacity:\s*0?\.75\s*;/.test(pageStyles),'component-pad tooltip should have 75% opacity');
assert(nodes.get('qualityReportLink').hidden===true,'optional QA report link should be hidden when the board manifest has no report page');
const warningProbeLine=Object.keys(BOARD.traces).find(id=>BOARD.traceWarnings(id,BOARD.relatedTraceIds(id)).length);
assert(warningProbeLine,'expected source-data warning records for the optional report-link test');
ev(`traceLine(${JSON.stringify(warningProbeLine)},null,false,'lock',null)`);
assert(nodes.get('selectedInfo').innerHTML.includes('Source-data note for this connection'),'QA warning did not render for the no-report board');
assert(!nodes.get('selectedInfo').innerHTML.includes('View details in data quality report'),'per-net QA warning emitted a report link when no report page was configured');
ev('clearTrace()');
assert(nodes.get('front').onclick&&nodes.get('back').onclick,'manifest side controls were not bound');
nodes.get('back').onclick();assert(ev('side')==='SOLDER_SIDE','nonstandard side key did not switch from its manifest-bound button');
nodes.get('front').onclick();assert(ev('side')==='COMPONENT_SIDE','nonstandard side key did not switch back');
// Blank-area clearing is tested against a renamed runtime SVG ID and outline ID.
ev(`traceLine(${JSON.stringify(Object.keys(BOARD.traces)[0])},null,false,'lock',null)`);
svg.dispatch('click');assert(ev('selectedLine')===null,'clicking the renamed SVG root did not clear selection');
ev(`traceLine(${JSON.stringify(Object.keys(BOARD.traces)[0])},null,false,'lock',null)`);
svg.dispatch('click',{target:rootBoard});assert(ev('selectedLine')===null,'clicking the renamed outline group did not clear selection');
function flushRaf(){const work=[...rafs.entries()];rafs.clear();for(const [,fn] of work)fn();return work.length;}
function runTimer(){const work=[...timers.entries()];timers.clear();for(const [,t] of work)t.fn();return work.length;}
function randFactory(seed=0xA6002026){let x=seed>>>0;return ()=>{x^=x<<13;x^=x>>>17;x^=x<<5;return (x>>>0)/4294967296;};}
const rnd=randFactory();
const padRecords=BOARD.pads.filter(p=>BOARD.traces[BOARD.canonicalTraceId(p.traceId)]);
const padTargetIds=Array.from(new Set(padRecords.map(p=>p.id)));
const trackIds=Array.from(ev('ELEMENT_TO_LINE.keys()'));
const check={padSelections:0,trackSelections:0,clears:0,connectedPadCentres:0,zoomActions:0,rafBursts:0,panEvents:0,pinchEvents:0,staticStateChecks:0};
const errors=[];
const sampledPads=new Set(),sampledTracks=new Set();

// Deterministic random object regression: pad selections and copper-object selections.
for(let i=0;i<rounds;i++){
 const usePad=(rnd()<0.72);
 const id=usePad?padTargetIds[Math.floor(rnd()*padTargetIds.length)]:trackIds[Math.floor(rnd()*trackIds.length)];
 if(usePad){
  sampledPads.add(id);
  const row=BOARD.pads.find(p=>p.id===id);
  ev(`selectDot(${JSON.stringify(id)},false)`);
  assert(ev('selectedDot')===id,`round ${i}: selectedDot mismatch for ${id}`);
  assert(ev('selectedLine')===BOARD.canonicalTraceId(row.traceId),`round ${i}: selectedLine mismatch for ${id}`);
  assert(nodes.get('clearTrace').disabled===false,`round ${i}: clear button not enabled for ${id}`);
  check.padSelections++;
 }else{
  sampledTracks.add(id);
  const line=ev(`ELEMENT_TO_LINE.get(${JSON.stringify(id)})`);
  ev(`selectSvgTrack(${JSON.stringify(id)})`);
  assert(ev('selectedLine')===BOARD.canonicalTraceId(line),`round ${i}: track selection mismatch for ${id}`);
  assert(ev('selectedDot')===null,`round ${i}: track selection unexpectedly has a selected pad`);
  check.trackSelections++;
 }
 const selected=ev('selectedElements');
 const ids=ev('selectedElementIds');
 assert(selected.length===ids.size,`round ${i}: selected element array/set count mismatch`);
 if(selected.length){
  const probe=selected[Math.floor(rnd()*selected.length)];
  assert(probe.classList.contains('net-selected'),`round ${i}: selected object missing net-selected class`);
 }
 assert(ev('selectedOriginElement')?.classList.contains('origin-pulse'),`round ${i}: origin pulse not applied`);
 check.staticStateChecks++;
 if(rnd()<0.13){
  const oldW=ev('vb.w'),oldH=ev('vb.h');
  const related=BOARD.relatedTraceIds(usePad?BOARD.pads.find(p=>p.id===id).traceId:ev(`ELEMENT_TO_LINE.get(${JSON.stringify(id)})`));
  const candidates=related.flatMap(l=>(BOARD.pads.filter(p=>p.traceId===l&&p.name!=='Via')).map(p=>p.id));
  if(candidates.length){
   const next=candidates[Math.floor(rnd()*candidates.length)];
   ev(`selectDot(${JSON.stringify(next)},'preserve-zoom',true)`);
   assert(ev('selectedDot')===next,`round ${i}: connected-pad navigation failed for ${next}`);
   assert(Math.abs(ev('vb.w')-oldW)<1e-7&&Math.abs(ev('vb.h')-oldH)<1e-7,`round ${i}: connected-pad navigation changed zoom`);
   check.connectedPadCentres++;
  }
 }
 ev('clearTrace()');
 assert(ev('selectedLine')===null&&ev('selectedElements').length===0&&ev('selectedElementIds').size===0,`round ${i}: clearTrace left selection state behind`);
 assert(nodes.get('clearTrace').disabled===true,`round ${i}: clear button did not disable after clear`);
 check.clears++;
}

// Explicit alias/large-net cases and side/ghost state transitions.
for(const id of ['LINE1','LINE129','LINE130','LINE333','LINE345','LINE659']){
 if(BOARD.traces[BOARD.canonicalTraceId(id)]){
  ev(`traceLine(${JSON.stringify(id)},null,false,'lock',null)`);
  assert(ev('selectedLine')===BOARD.canonicalTraceId(id),`alias/net selection failed for ${id}`);
  ev("setSide('COMPONENT_SIDE')");ev('refreshOppositeGhosts()');
  ev("setSide('SOLDER_SIDE')");ev('refreshOppositeGhosts()');
  ev('clearTrace()');
 }
}

// Exhaustive pass over every net record, including the exceptional ground net.
// It is enabled for the candidate; the earlier baseline run is used as the
// 2,000-round behavioural comparator without repeating this expensive sweep.
let netsExercised=0, geometryRefsExercised=0;
if(optimized){
 for(const [lineId,line] of Object.entries(BOARD.traces)){
  ev(`traceLine(${JSON.stringify(lineId)},null,false,'lock',null)`);
  assert(ev('selectedLine')===BOARD.canonicalTraceId(lineId),`net record selection failed for ${lineId}`);
  const related=BOARD.relatedTraceIds(lineId);
  const expected=new Set(related.flatMap(rel=>BOARD.manifest.geometryFields.flatMap(field=>BOARD.traces[rel]?.[field]||[])));
  for(const id of expected){
   const element=svgNodes.get(id);
   assert(!!element,`net ${lineId}: geometry ${id} missing from simulated SVG node map`);
   assert(element.classList.contains('net-selected'),`net ${lineId}: geometry ${id} was not highlighted`);
   geometryRefsExercised++;
  }
  ev('clearTrace()');
  assert(ev('selectedLine')===null&&ev('selectedElements').length===0,`net ${lineId}: clear failed`);
  netsExercised++;
 }
}

// Wheel burst: many input events must produce one viewBox write in one frame.
const wheel=(svg.listeners.wheel||[])[0];
assert(typeof wheel==='function','wheel handler not registered');
const beforeWheel=svg.viewBoxWrites;
for(let i=0;i<100;i++)wheel({deltaY:i%2?-1:1,clientX:500,clientY:400,preventDefault(){}});
if(optimized){
 assert(rafs.size===1,'wheel burst scheduled more than one animation frame');
 assert(svg.classList.contains('viewport-moving'),'wheel burst did not enter viewport-moving mode');
 assert(flushRaf()===1,'wheel burst did not flush exactly one animation frame');
 assert(svg.viewBoxWrites-beforeWheel===1,'wheel burst wrote viewBox more than once per animation frame');
 check.rafBursts++;
}else{
 assert(rafs.size===0,'baseline unexpectedly scheduled an animation frame');
 assert(svg.viewBoxWrites-beforeWheel===100,'baseline wheel reference behaviour changed');
}

// Drag-pan burst, using the registered pointer listeners.
const down=(svg.listeners.pointerdown||[])[0], move=(windowListeners.pointermove||[])[0], up=(windowListeners.pointerup||[])[0];
assert(down&&move&&up,'pointer drag handlers not registered');
down({pointerType:'mouse',button:0,pointerId:1,clientX:100,clientY:100});
const beforePan=svg.viewBoxWrites;
for(let i=0;i<80;i++)move({pointerId:1,clientX:110+i,clientY:120+i/2});
if(optimized){assert(rafs.size===1,'drag burst scheduled more than one animation frame');flushRaf();assert(svg.classList.contains('viewport-moving'),'drag pan failed to enter motion mode');}
else{assert(rafs.size===0&&svg.viewBoxWrites-beforePan===80,'baseline drag-pan reference behaviour changed');}
up({pointerId:1});check.panEvents++;

// Two-finger pinch burst.
down({pointerType:'touch',button:0,pointerId:2,clientX:300,clientY:300});
down({pointerType:'touch',button:0,pointerId:3,clientX:500,clientY:300});
const beforePinch=svg.viewBoxWrites;
for(let i=0;i<40;i++)move({pointerId:3,clientX:500+i*2,clientY:300+i});
if(optimized){assert(rafs.size===1,'pinch burst scheduled more than one animation frame');flushRaf();assert(svg.classList.contains('viewport-moving'),'pinch failed to enter motion mode');}
else{assert(rafs.size===0&&svg.viewBoxWrites-beforePinch===40,'baseline pinch reference behaviour changed');}
up({pointerId:2});up({pointerId:3});check.pinchEvents++;

// Immediate discrete changes must remain immediate and cancel any pending frame.
const preZoom=svg.viewBoxWrites;
ev('zoom(0.8)');
assert(svg.viewBoxWrites===preZoom+1,'toolbar zoom no longer updates viewBox immediately');
ev('fitBoard()');
assert(svg.viewBoxWrites===preZoom+2,'fitBoard no longer updates viewBox immediately');
check.zoomActions+=2;

// Motion-only rendering class must clear after the idle timer; static class/style state is restored.
if(optimized){runTimer();assert(!svg.classList.contains('viewport-moving'),'viewport-moving class remained after the idle timer');}
check.staticStateChecks++;

// Sanity-check the board data index coverage used by the random sampling.
assert(padRecords.length>5000,`unexpectedly low pad coverage: ${padRecords.length}`);
assert(trackIds.length>1000,`unexpectedly low trace geometry coverage: ${trackIds.length}`);

console.log(JSON.stringify({
  project:root,mode:optimized?'rendering-optimised':'v0.14.12 baseline',rounds,seed:'0xA6002026',board:'Amiga 600 Rev 2A',boardAgnosticProbe:{sideKeys:['COMPONENT_SIDE','SOLDER_SIDE'],runtimeSvgId:svg.id,outlineId:'test-board-outline',status:'PASS'},
  records:{padRecords:padRecords.length,uniquePadTargets:padTargetIds.length,traceGeometryIds:trackIds.length,traceRecords:Object.keys(BOARD.traces).length,svgElementIds:svgNodes.size,uniquePadsSampled:sampledPads.size,uniqueTracksSampled:sampledTracks.size},
  checks:{...check,netsExercised,geometryRefsExercised},rafViewBoxCoalescing:optimized?'100 wheel events -> 1 viewBox write; 80 drag moves -> 1 scheduled frame; 40 pinch moves -> 1 scheduled frame':'Baseline reference: wheel, drag and pinch update viewBox synchronously per event',
  status:'PASS'
},null,2));
