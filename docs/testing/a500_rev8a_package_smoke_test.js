'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(process.argv[2]||'.'),dir=path.join(root,'data','a500-rev8a');
const context=vm.createContext({window:{}});
for(const file of ['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'])
 vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context,{filename:'data/a500-rev8a/'+file});
const board=context.window.PCB_BOARD;
function assert(ok,message){if(!ok)throw new Error(message);}
assert(board,'Adapter did not publish PCB_BOARD');
assert(board.manifest.id==='a500-rev8a'&&board.manifest.name==='Amiga 500'&&board.manifest.revision==='Rev 8A','Wrong board identity');
assert(/<rect x="0\.0" y="0\.0" width="3080\.5" height="2170\.5" class="frame">/.test(board.svg),'Wrong source SVG dimensions');
assert(!board.manifest.viewportClip,'A physical board clip must not be inferred from the full-canvas frame');
// The board edge (#313) is the source's own corner marks joined up: at every corner a mark runs along each side.
const marks=Array.from(board.svg.matchAll(/<path class="marks"[^>]*? d="M([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)"/g),m=>m.slice(1).map(Number));
const corners=[];let x=0,y=0;
for(const [,command,a,b] of board.manifest.boardEdge.matchAll(/([MHV])([\d.]+)(?: ([\d.]+))?/g)){
 if(command==='M'){x=+a;y=+b;}else if(command==='H')x=+a;else y=+a;
 corners.push([x,y]);
}
assert(corners.length===14,'The board edge should have 14 corners, found '+corners.length);
const near=(a,b)=>Math.abs(a-b)<0.01;
corners.forEach(([cx,cy],i)=>{
 for(const [nx,ny] of [corners[(i+13)%14],corners[(i+1)%14]]){
  assert(marks.some(([x1,y1,x2,y2])=>[[x1,y1,x2,y2],[x2,y2,x1,y1]].some(([ax,ay,bx,by])=>near(ax,cx)&&near(ay,cy)&&
   Math.sign(Math.round(bx-ax))===Math.sign(Math.round(nx-cx))&&Math.sign(Math.round(by-ay))===Math.sign(Math.round(ny-cy)))),
   'No source corner mark at '+cx+','+cy+' towards '+nx+','+ny);
 }
});
assert(board.pads.length===5898,'Wrong pad/via count');
assert(board.components.length===370,'Wrong application component index count');
assert(Object.keys(board.traces).length===494,'Wrong LINE count');
assert(board.qa.counts.componentRows===341&&board.qa.counts.componentIndexGapsSupplemented===29,'Wrong component index audit');
assert(board.qa.counts.missingSvgPadIds===0,'Wrong missing SVG pad count');
assert(board.qa.counts.unmatchedSvgClickTargets===147,'Wrong unmatched SVG click-target count');
assert(board.qa.counts.sharedGeometryConflicts===77,'Wrong shared-geometry conflict count');
assert(board.qa.counts.duplicateGeometryReferences===1,'Wrong duplicate geometry-reference count');
assert(board.qa.counts.missingGeometryReferences===0,'Wrong missing geometry-reference count');
assert(board.qa.counts.linesWithoutCopperGeometry===37,'Wrong no-copper line count');
assert(board.qa.counts.svgElementsWithIds===70689,'Wrong SVG ID count');
assert(board.qa.duplicateGeometryReferences.some(x=>x.lineId==='LINE303'&&x.field==='topSolderMask'),'Missing LINE303 duplicate-reference exception');
assert(board.isGroundLine('LINE1')&&!board.isGroundLine('LINE2'),'A500 LINE1 ground convention is not applied correctly');
assert(board.signalName({traceId:'LINE1'})==='GROUND','LINE1 signal label is not normalised to GROUND');
assert(board.manifest.sides.TOP.groups.layer_top&&!board.manifest.sides.TOP.groups.layer_bot,'Top-side visibility invalid');
assert(board.manifest.sides.BOT.groups.layer_bot&&!board.manifest.sides.BOT.groups.layer_top,'Bottom-side visibility invalid');
const ids=new Set(Array.from(board.svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]));
assert(ids.size===70689,'Generated SVG ID count mismatch');
for(const id of ['pcb_view','pcb_board','layer_top','layer_bot','layer_all','layer_XRT','layer_XRB','layer_CPT','layer_CPB','layer_CLT','layer_CLB'])
 assert(ids.has(id),'Missing SVG element '+id);
for(const pad of board.pads)assert(Object.prototype.hasOwnProperty.call(board.traces,pad.traceId),'Missing trace for '+pad.id);
assert(!board.traceWarnings('LINE145').some(x=>x.includes('no matching SVG element')),'P9 pin 1 is still reported as missing');
assert(!board.traceWarnings('LINE200').some(x=>x.includes('no matching SVG element')),'P1B pin 22 is still reported as missing');
// Edge connector P1B (#321): every pad has its own shape, in the bottom group, not hidden, and on the pad's own net.
const p1b=board.pads.filter(p=>p.name==='P1B'),bottomTargets=board.svg.match(/<g [^>]*id="layer_CPB"[^>]*>([\s\S]*?)<\/g>/)[1];
assert(p1b.length===43&&p1b.every(p=>p.layer==='BOT'&&p.id==='click_BOT_CONNB'+p.pinInfo.padStart(2,'0')),'The P1B pad records have changed');
for(const pad of p1b){
 const shape=bottomTargets.match(new RegExp('<rect [^>]*id="'+pad.id+'"[^>]*>'))?.[0];
 assert(shape&&shape.includes('visibility: visible; pointer-events: visible;'),'P1B pin '+pad.pinInfo+' has no visible shape');
 // The pins are 10 units apart, in order down the edge.
 assert(Math.abs(Number(shape.match(/ y="([\d.]+)"/)[1])-(937.9+(Number(pad.pinInfo)-6)*10))<0.01,'P1B pin '+pad.pinInfo+' is in the wrong place');
 const owners=Object.keys(board.traces).filter(id=>board.traces[id].bottomPadOverlay.includes(pad.id));
 assert(owners.length===1&&owners[0]===pad.traceId,'P1B pin '+pad.pinInfo+' is not drawn on its own net');
}
assert(Object.keys(board.qa.p1bShapesRenamed).length===38,'The P1B record in the QA data is wrong');
assert(!/id="click_TOP_CONNB\d\d"/.test(board.svg),'A P1B shape still has its source name');
// Pins the source has no pad record for, on the net of the copper in their fingers, and P9 pin 1's top shape.
const pin=n=>p1b.find(p=>p.pinInfo===String(n)),OPEN='NULL_PAD:click_BOT_CONNB20';
assert(board.isGroundLine(pin(12).traceId)&&board.signalName(pin(12))==='GROUND','P1B pin 12 should be GROUND');
assert(pin(86).traceId==='LINE441'&&board.signalName(pin(86))==='D_5','P1B pin 86 should be D_5');
assert(pin(20).traceId===OPEN&&board.isUnconnectedTrace(OPEN)&&!board.isUnconnectedTrace('LINE1')&&board.traceWarnings(OPEN)[0].includes('Not connected'),'P1B pin 20 should be not connected');
assert(board.traces[OPEN].bottomCopper.length===1&&!board.traces.LINE1.bottomCopper.includes(board.traces[OPEN].bottomCopper[0]),'The copper of P1B pin 20 is still on GROUND');
assert(board.qa.addedFromArtwork.pads.map(p=>p.pin).join()==='1,2,3,4,9,11,12,13,20,25,37,49,61,73,85,86'&&board.qa.addedFromArtwork.clickShapes.map(p=>p.padId).join()==='click_TOP_3300','The pins added are not recorded');
const place=id=>['x','y','width','height'].map(k=>board.svg.match(new RegExp('<rect [^>]*id="'+id+'"[^>]*>'))[0].match(new RegExp(' '+k+'="([^"]+)"'))[1]);
// A click shape is 1.2 units larger than its copper on each side.
assert(place('click_TOP_3300').every((v,i)=>Math.abs(v-place('flash_TOP_3300')[i]-[-1.2,-1.2,2.4,2.4][i])<0.01),'P9 pin 1 is not over its copper');
// All 86 fingers of the connector have a pad, over the finger's own solder-mask opening, and these are the ones on GROUND or not connected.
const p1=board.pads.filter(p=>/^P1[AB]$/.test(p.name)),pins=test=>p1.filter(test).map(p=>+p.pinInfo).sort((a,b)=>a-b).join();
assert(pins(()=>true)===Array.from({length:86},(_,i)=>i+1).join(),'A finger of P1 has no pad: '+pins(()=>true));
assert(p1.every(p=>(p.name==='P1A')===(+p.pinInfo%2===1)&&(p.layer==='TOP')===(p.name==='P1A')),'A finger of P1 is on the wrong side');
assert(pins(p=>board.isGroundLine(p.traceId))==='1,2,3,4,12,13,25,37,49,61,73,85','The GROUND pins of P1 are wrong: '+pins(p=>board.isGroundLine(p.traceId)));
assert(pins(p=>board.isUnconnectedTrace(p.traceId))==='9,11,20','The unconnected pins of P1 are wrong');
for(const p of p1){const n=+p.pinInfo,mask=n%2?'flash_SMT_'+(6874+(n-1)/2):'flash_SMB_'+(13296+(n-2)/2);assert(place(p.id).every((v,i)=>Math.abs(v-place(mask)[i])<0.01),'P1 pin '+n+' is not over its finger');}
// Six vias with no source record (#321): each is on the net of the pad over the same hole, or of its own track.
const VIAS={click_TOP_1063:'LINE62',click_BOT_7557:'LINE62',click_BOT_7337:'LINE157',click_BOT_7338:'LINE374',click_BOT_8214:'LINE302',click_BOT_8215:'LINE303',click_BOT_9552:'LINE254'};
for(const [id,net] of Object.entries(VIAS)){const pad=board.pads.find(p=>p.id===id);assert(pad&&pad.name==='Via'&&pad.traceId===net&&id.includes(pad.layer),'The via '+id+' should be on '+net);}
assert(board.qa.addedFromArtwork.vias.map(v=>v.padId).sort().join()===Object.keys(VIAS).sort().join(),'The vias added are not recorded');
// Every other click shape without a record is the round end of a P1 finger, or one of the 14 mounting and tooling holes, on both sides.
const known=new Set(board.pads.map(p=>p.id)),spare=[...board.svg.matchAll(/<(?:circle|rect) ([^>]*class="pads_click"[^>]*)>/g)].map(m=>({id:m[1].match(/ id="([^"]+)"/)[1],x:+m[1].match(/c?x="([^"]+)"/)[1]})).filter(e=>!known.has(e.id)&&Math.abs(e.x-109.4)>0.1);
const holes=[...Array.from({length:14},(_,i)=>'click_TOP_'+(3494+i)),...Array.from({length:14},(_,i)=>'click_BOT_'+(9958+i))];
assert(spare.map(e=>e.id).sort().join()===holes.sort().join(),'A click shape has no pad record: '+spare.filter(e=>!holes.includes(e.id)).map(e=>e.id));
// Edge connector P1A (#364): three fingers are moved to the net of their copper; no other pad changes net, and the records stay.
const FIXED={65:['LINE243','LINE363','D_14','55'],67:['LINE340','LINE309','D_13','56'],69:['LINE397','LINE327','D_12','57']};
const records=vm.runInContext('FULL_SET',context),moved=board.pads.filter((p,i)=>p.traceId!==records[i]._LINE);
assert(board.pads.every((p,i)=>p.id===records[i]._DOT&&p.sourceTraceId===records[i]._LINE),'Pads do not keep their source line');
assert(moved.map(p=>p.name+' '+p.pinInfo).join()==='P1A 65,P1A 67,P1A 69'&&board.qa.padCorrections.map(c=>c.padId).join()===moved.map(p=>p.id).join(),'The corrected pads are wrong: '+moved.map(p=>p.id));
for(const pad of moved){
 const [source,net,name,cpu]=FIXED[pad.pinInfo];
 assert(pad.sourceTraceId===source&&pad.traceId===net&&board.signalName(pad)===name,'P1A pin '+pad.pinInfo+' should be '+name);
 assert(board.pads.some(p=>p.name==='U1'&&p.traceId===net&&p.pinInfo.startsWith(cpu+' ')),'P1A pin '+pad.pinInfo+' does not reach U1 pin '+cpu);
 assert(board.traceWarnings(net).some(x=>x.includes('P1A pin '+pad.pinInfo+' is recorded on DR'+name))&&!board.traceWarnings(source).some(x=>x.includes('P1A')),'The correction of P1A pin '+pad.pinInfo+' is not explained');
}
for(const pad of board.pads.filter(p=>p.name==='P1A'))
 assert(Object.keys(board.traces).filter(id=>board.traces[id].topPadOverlay.includes(pad.id)).join()===pad.traceId,'P1A pin '+pad.pinInfo+' is not drawn on its own net');
assert(board.traceWarnings('LINE303').some(x=>x.includes('deduplicated')),'Duplicate-geometry warning not surfaced');
console.log(JSON.stringify({status:'PASS',board:board.manifest.id,pads:board.pads.length,components:board.components.length,lines:Object.keys(board.traces).length,qa:board.qa.counts},null,2));
