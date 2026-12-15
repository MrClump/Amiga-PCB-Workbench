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
assert(board.manifest.viewBox.width===3080.5&&board.manifest.viewBox.height===2170.5,'Wrong source SVG dimensions');
assert(!board.manifest.viewportClip,'A physical board clip must not be inferred from the full-canvas frame');
assert(board.pads.length===5875,'Wrong FULL_SET pad/via count');
assert(board.components.length===370,'Wrong application component index count');
assert(Object.keys(board.traces).length===491,'Wrong LINE count');
assert(board.qa.counts.componentRows===341&&board.qa.counts.componentIndexGapsSupplemented===29,'Wrong component index audit');
assert(board.qa.counts.missingSvgPadIds===39,'Wrong missing SVG pad count');
assert(board.qa.counts.unmatchedSvgClickTargets===154,'Wrong unmatched SVG click-target count');
assert(board.qa.counts.sharedGeometryConflicts===77,'Wrong shared-geometry conflict count');
assert(board.qa.counts.duplicateGeometryReferences===1,'Wrong duplicate geometry-reference count');
assert(board.qa.counts.missingGeometryReferences===1,'Wrong missing geometry-reference count');
assert(board.qa.counts.linesWithoutCopperGeometry===37,'Wrong no-copper line count');
assert(board.qa.counts.svgElementsWithIds===70675,'Wrong SVG ID count');
assert(board.qa.missingGeometryReferences.some(x=>x.lineId==='LINE200'&&x.field==='bottomPadOverlay'&&x.geometryId==='click_BOT_CONNB22'),'Missing LINE200 source exception');
assert(board.qa.duplicateGeometryReferences.some(x=>x.lineId==='LINE303'&&x.field==='topSolderMask'),'Missing LINE303 duplicate-reference exception');
assert(board.isGroundLine('LINE1')&&!board.isGroundLine('LINE2'),'A500 LINE1 ground convention is not applied correctly');
assert(board.signalName({traceId:'LINE1'})==='GROUND','LINE1 signal label is not normalised to GROUND');
assert(board.manifest.sides.TOP.groups.layer_top&&!board.manifest.sides.TOP.groups.layer_bot,'Top-side visibility invalid');
assert(board.manifest.sides.BOT.groups.layer_bot&&!board.manifest.sides.BOT.groups.layer_top,'Bottom-side visibility invalid');
const ids=new Set(Array.from(board.svg.matchAll(/\\bid="([^"]+)"/g),m=>m[1]));
assert(ids.size===70675,'Generated SVG ID count mismatch');
for(const id of ['pcb_view','pcb_board','layer_top','layer_bot','layer_all','layer_XRT','layer_XRB','layer_CPT','layer_CPB','layer_CLT','layer_CLB'])
 assert(ids.has(id),'Missing SVG element '+id);
for(const pad of board.pads)assert(Object.prototype.hasOwnProperty.call(board.traces,pad.traceId),'Missing trace for '+pad.id);
assert(board.traceWarnings('LINE200').some(x=>x.includes('no matching SVG element')),'Missing-pad warning not surfaced');
assert(board.traceWarnings('LINE303').some(x=>x.includes('deduplicated')),'Duplicate-geometry warning not surfaced');
console.log(JSON.stringify({status:'PASS',board:board.manifest.id,pads:board.pads.length,components:board.components.length,lines:Object.keys(board.traces).length,qa:board.qa.counts},null,2));
