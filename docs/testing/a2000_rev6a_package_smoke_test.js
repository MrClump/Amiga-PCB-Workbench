'use strict';
// Simulated (vm) package check for Amiga 2000 Remake Rev 1.7 (internal ID a2000-rev6a). No browser is involved.
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(process.argv[2]||'.'),dir=path.join(root,'data','a2000-rev6a');
const context=vm.createContext({window:{}});
for(const file of ['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'])
 vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context,{filename:'data/a2000-rev6a/'+file});
const board=context.window.PCB_BOARD,qa=board&&board.qa,counts=qa&&qa.counts;
function assert(ok,message){if(!ok)throw new Error(message);}
assert(board,'Adapter did not publish PCB_BOARD');
const registry=fs.readFileSync(path.join(root,'js','board-registry.js'),'utf8');
assert(registry.includes("{ id: 'a2000-rev6a', label: 'Amiga 2000 Remake — Rev 1.7' }"),'Registry entry missing or mislabelled');
assert(board.manifest.id==='a2000-rev6a'&&board.manifest.name==='Amiga 2000 Remake'&&board.manifest.revision==='Rev 1.7','Wrong board identity');
assert(board.manifest.title==='Amiga PCB Workbench — Amiga 2000 Remake Rev 1.7'&&board.manifest.boardAriaLabel==='Amiga 2000 Remake Rev 1.7 PCB'&&board.manifest.versionLabel==='A2000 REMAKE REV 1.7','Board title, aria label or version label not updated');
// Issue #80: the source (Floppie209/Amiga2000-remake, CC0-1.0) is credited in the README and in the in-app data-quality report.
const UPSTREAM='https://github.com/Floppie209/Amiga2000-remake';
const readme=fs.readFileSync(path.join(root,'README.md'),'utf8');
const attribution=readme.split(/\r?\n/).find(l=>l.includes('PCB source data attribution'))||'';
assert(attribution.includes(UPSTREAM)&&attribution.includes('CC0-1.0'),'README PCB source data attribution does not credit Floppie209/Amiga2000-remake (CC0-1.0)');
const reportScript=fs.readFileSync(path.join(root,'js','data-quality-a2000-rev6a.js'),'utf8');
assert(reportScript.includes('id="source-and-licence"')&&reportScript.includes(UPSTREAM)&&reportScript.includes('CC0-1.0'),'Data-quality report lacks the source and licence notice');
const reportPage=fs.readFileSync(path.join(root,'data-quality-a2000-rev6a.html'),'utf8');
assert(reportPage.includes('<h1>Amiga 2000 Remake Rev 1.7 — Data Quality Report</h1>'),'Data-quality page heading not updated');
// Issue #64: the fit view is the source outline's bounding box plus an even 40-unit margin, inside the 3350 x 3050 source canvas.
{
 const vb=board.manifest.viewBox,pts=Array.from(board.manifest.viewportClip.d.matchAll(/([-\d.]+) ([-\d.]+)/g),m=>[+m[1],+m[2]]);
 const minX=Math.min(...pts.map(p=>p[0])),maxX=Math.max(...pts.map(p=>p[0])),minY=Math.min(...pts.map(p=>p[1])),maxY=Math.max(...pts.map(p=>p[1]));
 assert(vb.x===59.6&&vb.y===6.384&&vb.width===3218&&vb.height===2686.85,'Wrong fit viewBox');
 assert(board.manifest.viewBoxRevision===2,'viewBox revision was not advanced for the cropped fit view');
 const margins=[minX-vb.x,minY-vb.y,vb.x+vb.width-maxX,vb.y+vb.height-maxY];
 assert(margins.every(m=>Math.abs(m-40)<1e-6),'Fit view margin around the outline is not an even 40 units: '+margins.join(', '));
 assert(vb.x>=0&&vb.y>=0&&vb.x+vb.width<=3350&&vb.y+vb.height<=3050,'Fit view reaches past the source canvas');
}
assert(board.manifest.viewportClip&&board.manifest.viewportClip.d===qa.outlineArtwork.clipPath&&board.manifest.viewportClip.margin===10,'Viewport clip does not match the source-outline clip recorded in QA');
assert(board.manifest.viewportClip.d.startsWith('M1234.5 46.434 L3237.6 46.434'),'Viewport clip does not start at the source outline origin');
assert(!board.manifest.hoverablePadGeometry,'No copper-finger hover geometry should be declared: all connectors are pad records');

// Source identity and packaging-only SVG correction.
assert(qa.source.archiveSha256==='fd9c4a5e098d304a5872f7d4dddff4b3a628e8c917cf67ba758919e70cdbc30d','Wrong archive checksum');
assert(qa.source.sqlSha256==='7c6cf07fd094391778b48f543c51ea6a8ae57074ab1e4f133916d72390a74b3d','Wrong SQL checksum');
assert(qa.source.svgClosingTagsAppended==='</g></svg>','Closing-tag correction not recorded');
assert(board.svg.startsWith('<svg id="pcb_view" pcbrev="A2000_REV6A" xx="3350" yy="3050"'),'SVG root identity changed');
assert(board.svg.endsWith('</circle>\n</g></g></svg>'),'SVG ending is not the source ending plus </g></svg>');
const ids=Array.from(board.svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]),idSet=new Set(ids);
assert(ids.length===56759&&idSet.size===56759&&counts.svgElementsWithIds===56759,'Generated SVG ID count mismatch');
for(const id of ['pcb_view','svg_drawbox','pcb_board','layer_top','layer_bot','layer_all','layer_XRT','layer_XRB','layer_CPT','layer_CPB','layer_CLT','layer_CLB'])
 assert(idSet.has(id),'Missing SVG element '+id);

// Records.
assert(board.pads.length===10251&&counts.padsTop===5127&&counts.padsBottom===5124,'Wrong FULL_SET pad/via counts');
assert(counts.viaPadRecords===2444,'Wrong via count');
assert(board.components.length===544&&counts.distinctComponentReferences===540,'Component rows must all be preserved');
assert(Object.keys(board.traces).length===651+160,'Trace records must be 651 LINE rows plus 160 isolated endpoints');
for(const pad of board.pads){
 assert(Object.prototype.hasOwnProperty.call(board.traces,pad.traceId),'Missing trace for '+pad.id);
 assert(idSet.has(pad.id),'Pad target missing from SVG: '+pad.id);
}
for(const [lineId,record] of Object.entries(board.traces))
 for(const field of board.manifest.geometryFields)for(const ref of record[field])assert(idSet.has(ref),'Geometry ID absent from SVG: '+lineId+'.'+field+':'+ref);

// Blank-LINE pads are isolated endpoints, never one shared net.
const noLine=board.pads.filter(p=>board.isUnconnectedTrace(p.traceId));
assert(noLine.length===160&&counts.padsWithoutLine===160,'Expected 160 isolated blank-LINE pads');
assert(new Set(noLine.map(p=>p.traceId)).size===160,'Blank-LINE pads share a trace ID');
assert(noLine.every(p=>p.traceId==='NO_LINE:'+p.id&&!p.signal&&p.name!=='Via'),'Blank-LINE pad mapping is wrong');
assert(noLine.every(p=>board.manifest.geometryFields.every(f=>board.traces[p.traceId][f].length===0)),'Isolated endpoints must have no geometry');
assert(board.unconnectedTraceLabel('NO_LINE:x')==='No LINE record · isolated endpoint','Isolated endpoint label is wrong');
assert(board.traceWarnings(noLine[0].traceId).some(x=>x.includes('no LINE (net) record')),'Isolated endpoint warning missing');
assert(qa.padsWithoutLineUnpaired.length===2&&qa.padsWithoutLineUnpaired.every(x=>x.component==='J102'),'J102 TOP-only blank-LINE pins not recorded');

// Ground convention established from this source.
assert(board.isGroundLine('LINE1')&&!board.isGroundLine('LINE12')&&!board.isGroundLine('LINE0'),'LINE1 ground convention not applied correctly');
assert(board.signalName({traceId:'LINE1'})==='GROUND','LINE1 not labelled GROUND');
assert(board.pads.filter(p=>p.signal==='GND').every(p=>p.traceId==='LINE1'),'A GND-labelled pad is not on LINE1');

// Components: duplicates kept, truncated fingerprints recorded.
const dupIds=qa.duplicateComponents.map(d=>d.id).join(',');
assert(dupIds==='CN203,RP603,RP604,RP900','Wrong duplicate component references: '+dupIds);
for(const id of ['CN203','RP603','RP604','RP900'])assert(board.components.filter(c=>c.id===id).length===2,'Both rows not kept for '+id);
assert(vm.runInContext('COMPONENTS.every(c=>c.LAYER==="TOP")',context),'Source COMPONENT rows are expected to be TOP-only');
assert(qa.componentFingerprintsMissingFromSvg.map(x=>x.component).join(',')==='C1,CN200,CN201,R2,X1','Wrong missing-fingerprint components');
assert(qa.componentFingerprintsMissingFromSvg.every(x=>x.cause.includes('varchar(255)')),'Fingerprint truncation cause not recorded');

// Other audited source exceptions.
assert(counts.sharedGeometryConflicts===124,'Wrong shared-geometry count');
assert(qa.missingGeometryReferences.length===1&&qa.missingGeometryReferences[0].geometryId==='flash_TOP_914'&&qa.missingGeometryReferences[0].lineId==='LINE271','Absent flash_TOP_914 exception not recorded');
assert(board.traces.LINE271.bottomFlash.indexOf('flash_TOP_914')<0,'Absent geometry not omitted');
assert(board.traceWarnings('LINE271').some(x=>x.includes('absent from the SVG')),'Absent-geometry warning not surfaced');
assert(counts.malformedSvgPaths===3&&(qa.malformedSvgPathsByLine.LINE1||[]).length===2,'Malformed path data not recorded');
assert(board.traceWarnings('LINE1').some(x=>x.includes('malformed source path data')),'Malformed-path warning not surfaced for LINE1');
assert(qa.unmatchedSvgClickTargets.map(x=>x.id).join(',')==='click_BOT_0712,click_TOP_4937','Wrong unmatched click targets');
assert(counts.offCanvasArtwork===1190&&qa.offCanvasArtwork.referencedByLines===0&&qa.offCanvasArtwork.bounds.maxY<0,'Off-canvas artwork not recorded as wholly above the canvas');

// Connectors: every one is a pad-record connector on both sides; no edge fingers.
assert(qa.connectors.length===31&&counts.connectorPadsPerSide===1290,'Wrong connector coverage');
assert(qa.connectors.every(c=>c.padsTop===c.padsBottom&&c.padsTop>0),'Connector pad counts differ between sides');
for(const c of qa.connectors){
 const top=board.pads.filter(p=>p.name===c.id&&p.layer==='TOP').length,bot=board.pads.filter(p=>p.name===c.id&&p.layer==='BOT').length;
 assert(top===c.padsTop&&bot===c.padsBottom,'Connector '+c.id+' pad records do not match QA');
}
assert(qa.edgeCopper.length===4&&qa.edgeCopper.every(x=>x.lineId==='LINE1'&&x.arcOnly),'Edge copper is not limited to the four audited LINE1 arcs');

// Board sides.
assert(board.manifest.sides.TOP.groups.layer_top&&!board.manifest.sides.TOP.groups.layer_bot,'Top-side visibility invalid');
assert(board.manifest.sides.BOT.groups.layer_bot&&!board.manifest.sides.BOT.groups.layer_top,'Bottom-side visibility invalid');
assert(board.manifest.dataQualityPage==='data-quality-a2000-rev6a.html'&&fs.existsSync(path.join(root,board.manifest.dataQualityPage)),'Data-quality page missing');
console.log(JSON.stringify({status:'PASS',board:board.manifest.id,pads:board.pads.length,components:board.components.length,traces:Object.keys(board.traces).length,isolatedEndpoints:noLine.length,connectorPadsPerSide:counts.connectorPadsPerSide},null,2));
