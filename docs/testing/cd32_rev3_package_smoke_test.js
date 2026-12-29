'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(process.argv[2]||'.'),dir=path.join(root,'data','cd32-rev3');
const context=vm.createContext({window:{}});
for(const file of ['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'])
 vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context,{filename:'data/cd32-rev3/'+file});
const board=context.window.PCB_BOARD;
const appSource=fs.readFileSync(path.join(root,'js','loupe.js'),'utf8');
function assert(ok,message){if(!ok)throw new Error(message);}
assert(board,'Adapter did not publish PCB_BOARD');
assert(board.manifest.id==='cd32-rev3'&&board.manifest.name==='Amiga CD32'&&board.manifest.revision==='Rev 3','Wrong board identity');
// Issue #64: the fit view is the outline plus an even 10-unit margin (#313), not the 2350.5 x 1380 source canvas (docs/testing/fit_view_margin_test.js checks the margin).
assert(board.manifest.viewBox.x===40&&board.manifest.viewBox.y===120&&board.manifest.viewBox.width===2170&&board.manifest.viewBox.height===1177.8,'Wrong fit viewBox');
assert(board.manifest.viewBoxRevision===4,'CD32 viewBox revision was not advanced for the cropped fit view');
assert(board.manifest.viewportClip?.margin===10&&board.manifest.viewportClip.d==='M50 130 H1190 V248.6 H1263.6 V130 H1758.4 V210 H1773 V130 H2197.8 L2200 248.6 V1287.8 H50 Z','CD32 source-derived perimeter clip is missing');
assert(board.manifest.hoverablePadGeometry?.orientation==='vertical','CD32 expansion connector hover geometry is missing');
assert(board.manifest.hoverablePadGeometry.xFirst===1271.46&&board.manifest.hoverablePadGeometry.xLast===2151.46&&board.manifest.hoverablePadGeometry.y1===201.2&&board.manifest.hoverablePadGeometry.y2===131.2&&board.manifest.hoverablePadGeometry.pitch===10,'CD32 expansion connector geometry signature changed');
assert(board.qa.expansionConnectorHoverPaths?.fromSourceLines?.top===80&&board.qa.expansionConnectorHoverPaths.fromSourceLines.bottom===80,'Unexpected CD32 expansion connector source path counts');
assert(board.qa.expansionConnectorHoverPaths.top===80&&board.qa.expansionConnectorHoverPaths.bottom===82,'Unexpected CD32 expansion connector hover counts with Locator2-attached fingers');
assert(board.pads.length===5766,'Wrong pad count');
assert(board.components.length===615,'Wrong component index count');
assert(Object.keys(board.traces).length===1019,'Wrong canonical trace/endpoint count (972 LINEs, 42 isolated LINE0 endpoints, 5 plane nets)');
assert(board.qa.counts.lineRecords===972&&board.qa.counts.missingLineRecords===0,'Wrong LINE audit');
assert(board.qa.counts.fullSetPadsNotInPadArrays===85&&board.qa.counts.orphanPadArrayIds===0,'Wrong pad-array audit');
assert(board.qa.counts.missingSvgPadIds===0&&board.qa.counts.sharedCopperGeometryConflicts===0&&board.qa.counts.duplicateGeometryFields===0,'Unexpected geometry audit');
assert(board.qa.componentIndexSupplements.length===4&&board.qa.componentIndexGapsNotSupplemented.length===0,'Component supplements incomplete');
assert(board.qa.componentFingerprintMismatches.length===3,'Unexpected fingerprint mismatch count');
assert(board.qa.counts.svgClickTargets===5772&&board.qa.counts.svgClickTargetsWithoutFullSetRecord===6,'Unexpected SVG click-target audit');
assert(board.qa.unmatchedSvgClickTargets.length===6&&board.qa.unmatchedSvgClickTargets.every(x=>Number(x.cx)<0||Number(x.cx)>2350.5||Number(x.cy)<0||Number(x.cy)>1380),'Unmatched click targets are not all outside the source viewBox');
const svgIds=new Set(Array.from(board.svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]));
assert(svgIds.size===39615+182,'Wrong SVG ID count');
for(const id of ['pcb_view','pcb_board','layer_top','layer_bot','layer_all','layer_XRT','layer_XRB','layer_CPT','layer_CPB','layer_CLT','layer_CLB'])assert(svgIds.has(id),'Missing SVG element '+id);
for(const pad of board.pads)assert(Object.prototype.hasOwnProperty.call(board.traces,pad.traceId),'Missing trace for '+pad.id);
// Issue #56: LINE0 pads and plane nets. Source rows stay unchanged; only viewer trace IDs are resolved.
const pad=id=>board.pads.find(p=>p.id===id),plane=board.qa.planeNets;
assert(board.pads.every(p=>typeof p.sourceTraceId==='string'),'Pads do not keep their FULL_SET source line');
assert(board.pads.filter(p=>p.sourceTraceId==='LINE0').length===255,'LINE0 source assignments changed');
const nullPads=board.pads.filter(p=>p.traceId.startsWith('NULL_PAD:'));
assert(nullPads.length===42&&new Set(nullPads.map(p=>p.traceId)).size===42,'Remaining LINE0 endpoints are not isolated individually');
assert(nullPads.every(p=>p.name==='Via'&&p.sourceTraceId==='LINE0'),'An isolated endpoint is not a LINE0 via');
assert(nullPads.every(p=>board.relatedTraceIds(p.traceId).join(',')===p.traceId&&board.canonicalTraceId(p.traceId)===p.traceId),'LINE0 endpoint aliases another endpoint');
assert(plane.uniqueTargetPads===170&&plane.planeEndpoints===43&&plane.isolatedEndpoints===42,'Unexpected LINE0 resolution counts');
const expectedPlanes={'PLANE:GND':[199,41,'locator2'],'PLANE:VCC':[88,0,'labels'],'PLANE:+AV':[15,0,'labels'],'PLANE:+VID':[11,0,'locator2'],'PLANE:AUDIO':[40,2,'locator2']};
assert(Object.keys(plane.planes).sort().join()===Object.keys(expectedPlanes).sort().join(),'Unexpected plane nets');
const attachedCopper={'PLANE:GND':6020,'PLANE:VCC':0,'PLANE:+AV':0,'PLANE:+VID':0,'PLANE:AUDIO':2};
const copperOwner=new Map();
for(const [id,t] of Object.entries(board.traces))for(const f of ['topCopper','bottomCopper'])for(const g of t[f]||[]){assert(!copperOwner.has(g),'Copper '+g+' belongs to both '+copperOwner.get(g)+' and '+id);copperOwner.set(g,id);}
assert(plane.orphanCopper.paths===6724&&Object.entries(attachedCopper).every(([k,n])=>plane.orphanCopper.attached[k]===n),'Unexpected orphan copper summary');for(const [id,[lines,endpoints,evidence]] of Object.entries(expectedPlanes)){
 const q=plane.planes[id],related=board.relatedTraceIds(id);
 assert(q.lineCount===lines&&q.endpointCount===endpoints&&q.evidence===evidence,'Unexpected membership for '+id);
 assert(related[0]===id&&related.length===lines+1,id+' does not relate its whole group');
 // A plane's own geometry is only copper that no LINE lists, attached where Locator2 confirms it.
 // The connector fingers among it also have their generated contacts (issue #217), which connector_contacts_test.js checks.
 assert(Object.entries(board.traces[id]).every(([f,v])=>Array.isArray(v)&&(f==='topCopper'||f==='bottomCopper'||v.every(g=>/SolderMask$/.test(f)&&g.startsWith('contact_')))),id+' has non-copper geometry of its own');
 assert(board.traces[id].topCopper.length+board.traces[id].bottomCopper.length===attachedCopper[id]&&q.attachedCopperPaths===attachedCopper[id],'Unexpected attached copper for '+id);
 for(const line of q.lines){
  assert(board.canonicalTraceId(line)===id,line+' does not resolve to '+id);
  assert(board.relatedTraceIds(line).join()===related.join(),line+' does not relate the whole '+id+' group');
  // A split line joins only when its off-net pads sit on same-named Locator2 nets that hold nothing but this line's pads.
  assert(!plane.locator2SplitLines[line]||(q.strayPads[line]||[]).length>0,id+' contains a line that Locator2 splits: '+line);
 }
 assert(JSON.stringify(Object.fromEntries(Object.entries(q.strayPads).map(([l,v])=>[l,v.map(x=>x.padId+' '+x.locator2Net)])))===JSON.stringify({'PLANE:AUDIO':{LINE185:['click_TOP_5599 AUDIO (31)','click_TOP_5600 AUDIO (89)'],LINE837:['click_BOT_10185 AUDIO (482)','click_TOP_5007 AUDIO (482)']}}[id]||{}),'Unexpected stray vias for '+id);
 for(const endpoint of q.endpoints)assert(pad(endpoint).traceId===id&&pad(endpoint).sourceTraceId==='LINE0',endpoint+' is not a '+id+' endpoint');
}
const memberLines=Object.values(plane.planes).flatMap(q=>q.lines);
assert(new Set(memberLines).size===memberLines.length,'A line belongs to more than one plane');
assert(board.isGroundLine('PLANE:GND')&&board.isGroundLine(plane.planes['PLANE:GND'].lines[0]),'GND plane is not styled as ground');
assert(['PLANE:VCC','PLANE:+AV','PLANE:+VID','PLANE:AUDIO','LINE0','LINE1',plane.planes['PLANE:VCC'].lines[0]].every(id=>!board.isGroundLine(id)),'A non-ground net is styled as ground');
assert(Object.keys(plane.locator2SplitLines).sort().join()==='LINE142,LINE185,LINE309,LINE515,LINE803,LINE837,LINE843','Unexpected Locator2 split lines');
assert(board.canonicalTraceId('LINE837')==='PLANE:AUDIO'&&board.canonicalTraceId('LINE185')==='PLANE:AUDIO'&&board.canonicalTraceId(pad('click_BOT_10370').traceId)==='PLANE:AUDIO','LINE185 and LINE837 (C305 pin 1, FB301B pin 2) must join PLANE:AUDIO');
assert(['LINE309','LINE515','LINE803','LINE843','LINE142'].every(l=>board.canonicalTraceId(l)===l),'A split line off the plane nets was joined to a plane');
assert(board.traceWarnings('PLANE:AUDIO').some(x=>x.includes('LINE185 is included although Locator2 puts 2 of its pads (CN4 pin 3 (SHIELD), CN3 pin 3 (SHIELD)) on AUDIO (31), AUDIO (89)')),'LINE185 stray-pad note missing');
assert(board.traceWarnings('PLANE:AUDIO').some(x=>x.includes('LINE837 is included although Locator2 puts 2 of its pads (vias) on AUDIO (482)')),'LINE837 stray-via note missing');
assert(plane.labelConflicts.length===1&&plane.labelConflicts[0].line==='LINE142','LINE142 mixed-label guard missing');
assert(plane.locator2.matchedPads===5766&&plane.locator2.fitMedianResidualMm<0.005&&plane.locator2.maxMatchDistanceMm<0.05,'Locator2 pad match out of tolerance');
assert(/John Hertell/.test(plane.locator2.permission)&&plane.locator2.sha256==='0e8091b296b855a60218400e3f8b26596da4f6cabd6b267cbe313e0b358e60b5','Locator2 provenance missing');
// The reported cases: U2 pin 15 and C2B pin 2 follow LINE299 into VCC; C6A pin 1 is VCC and pin 2 GND.
for(const id of ['click_TOP_5408','click_TOP_5624']){const p=pad(id);assert(p.sourceTraceId==='LINE0'&&p.traceId==='LINE299'&&board.canonicalTraceId(p.traceId)==='PLANE:VCC','Issue #56 pad '+id+' does not follow LINE299 into VCC');}
assert(board.canonicalTraceId(pad('click_BOT_10389').traceId)==='PLANE:VCC'&&board.signalName(pad('click_BOT_10389'))==='VCC','C6A pin 1 is not on VCC');
assert(board.canonicalTraceId(pad('click_BOT_10390').traceId)==='PLANE:GND'&&board.isGroundLine(pad('click_BOT_10390').traceId),'C6A pin 2 is not on GND');
assert(pad('click_BOT_10940').traceId==='LINE142'&&board.canonicalTraceId('LINE142')==='LINE142','R953D must stay on LINE142, outside the VCC plane');
assert(board.traceWarnings('PLANE:VCC').some(x=>x.includes('Source assignment conflict')&&x.includes('does not establish physical continuity')),'Source-conflict warning missing');
assert(board.traceWarnings('PLANE:GND').some(x=>x.includes('Locator2 netlist snapshot')&&x.includes('does not establish physical continuity')),'GND plane evidence warning missing');
assert(board.traceWarnings('PLANE:VCC').some(x=>x.includes('source signal label VCC')),'VCC plane evidence warning missing');
assert(!board.isGroundLine('LINE0')&&!board.isGroundLine('LINE1'),'LINE0 or LINE1 is styled as ground');
assert(board.isUnconnectedTrace(nullPads[0].traceId),'LINE0 endpoint not marked unconnected');
assert(board.traceWarnings(nullPads[0].traceId).some(x=>x.includes('null-copper sentinel')),'LINE0 warning missing');
const noCopper=Object.keys(board.qa.noCopperGeometryByLine).find(id=>id!=='LINE0'&&id!=='LINE1'&&board.canonicalTraceId(id)===id);
assert(noCopper&&board.traceWarnings(noCopper).some(x=>x.includes('No top- or bottom-copper strokes')),'No-copper warning missing');
assert(board.manifest.sides.TOP.groups.layer_top&&!board.manifest.sides.TOP.groups.layer_bot,'Top-side visibility invalid');
assert(board.manifest.sides.BOT.groups.layer_bot&&!board.manifest.sides.BOT.groups.layer_top,'Bottom-side visibility invalid');
assert(appSource.includes("const isUnconnected=BOARD.isUnconnectedTrace?.(effectiveLine)===true;"),'Shared viewer does not recognize isolated source endpoints');
assert(appSource.includes("Source label (not a PCB net)"),'Viewer does not distinguish source labels from PCB nets');
assert(appSource.includes("source endpoint record(s)"),'Viewer endpoint count is misleading');
assert(appSource.includes("geometry.orientation==='vertical'"),'Shared viewer does not support vertical connector fingers');
// Issue #71: exactly the nets that use hidden inner-layer artwork (class draw2) say so.
{
 const hidden=new Set([...board.svg.matchAll(/<(?:path|circle)\b[^>]*>/g)].map(m=>m[0]).filter(tag=>/\bclass="draw2"/.test(tag)).map(tag=>/\bid="([^"]+)"/.exec(tag)[1]));
 const uses=line=>Object.values(board.traces[line]||{}).some(ids=>ids.some(id=>hidden.has(id))),note='<li>Part of this connection is on an inner layer, which is not shown.</li>';
 const lines=Object.keys(board.traces).filter(uses);
 assert(lines.length===17&&[...lines].sort().join()===Object.keys(board.qa.innerLayerArtwork.lines).sort().join(),'Lines with hidden inner-layer artwork differ from the QA list: '+lines.join());
 for(const line of Object.keys(board.traces))assert(board.traceWarnings(line).includes(note)===board.relatedTraceIds(line).some(uses),line+' has the wrong inner-layer note');
 assert(board.traceWarnings('PLANE:AUDIO').includes(note)&&!board.traceWarnings('PLANE:VCC').includes(note),'Inner-layer note is wrong on PLANE:AUDIO or PLANE:VCC');
}
console.log(JSON.stringify({status:'PASS',board:board.manifest.id,pads:board.pads.length,components:board.components.length,sourceLines:board.qa.counts.lineRecords,canonicalTraceEntries:Object.keys(board.traces).length,line0Endpoints:nullPads.length,planeNets:Object.fromEntries(Object.entries(plane.planes).map(([k,v])=>[k,v.lineCount+' lines, '+v.endpointCount+' endpoints'])),qa:board.qa.counts},null,2));
