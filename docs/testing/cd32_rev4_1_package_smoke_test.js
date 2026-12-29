'use strict';
const fs=require('fs'),path=require('path'),vm=require('vm');
const root=path.resolve(process.argv[2]||'.'),dir=path.join(root,'data','cd32-rev4-1');
const context=vm.createContext({window:{}});
for(const file of ['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'])
 vm.runInContext(fs.readFileSync(path.join(dir,file),'utf8'),context,{filename:'data/cd32-rev4-1/'+file});
const board=context.window.PCB_BOARD;
const appSource=fs.readFileSync(path.join(root,'js','loupe.js'),'utf8');
function assert(ok,message){if(!ok)throw new Error(message);}
assert(board,'Adapter did not publish PCB_BOARD');
assert(board.manifest.id==='cd32-rev4-1'&&board.manifest.name==='Amiga CD32'&&board.manifest.revision==='Rev 4.1','Wrong board identity');
// Issue #64: the fit view is the outline plus an even 10-unit margin (#313), not the 2350.5 x 1327.5 source canvas (docs/testing/fit_view_margin_test.js checks the margin).
assert(board.manifest.viewBox.x===40&&board.manifest.viewBox.y===67.5&&board.manifest.viewBox.width===2170&&board.manifest.viewBox.height===1177.8,'Wrong fit viewBox');
assert(board.manifest.viewBoxRevision===3,'CD32 viewBox revision was not advanced for the cropped fit view');
assert(board.manifest.viewportClip?.margin===10&&board.manifest.viewportClip.d==='M50 77.5 H1190 V196.1 H1263.6 V77.5 H1758.4 V157.5 H1773 V77.5 H2197.8 L2200 196.1 V1235.3 H50 Z','CD32 source-derived perimeter clip is missing');
assert(board.manifest.hoverablePadGeometry?.orientation==='vertical','CD32 expansion connector hover geometry is missing');
assert(board.manifest.hoverablePadGeometry.xFirst===1271.46&&board.manifest.hoverablePadGeometry.xLast===2151.46&&board.manifest.hoverablePadGeometry.y1===148.7&&board.manifest.hoverablePadGeometry.y2===78.7&&board.manifest.hoverablePadGeometry.pitch===10,'CD32 expansion connector geometry signature changed');
assert(board.qa.expansionConnectorHoverPaths?.fromSourceLines?.top===79&&board.qa.expansionConnectorHoverPaths.fromSourceLines.bottom===80,'Unexpected CD32 expansion connector source path counts');
assert(board.qa.expansionConnectorHoverPaths.top===80&&board.qa.expansionConnectorHoverPaths.bottom===82,'Unexpected CD32 expansion connector hover counts with Locator2-attached fingers');
assert(board.pads.length===5913,'Wrong pad count');
assert(board.components.length===639,'Wrong component index count');
assert(Object.keys(board.traces).length===784,'Wrong canonical trace/endpoint count (739 LINEs, 41 isolated LINE0 endpoints, 4 plane nets)');
assert(board.qa.counts.lineRecords===739&&board.qa.counts.missingLineRecords===0,'Wrong LINE audit');
assert(board.qa.counts.fullSetPadsNotInPadArrays===964&&board.qa.counts.orphanPadArrayIds===4,'Wrong pad-array audit');
assert(board.qa.counts.missingSvgPadIds===0&&board.qa.counts.sharedCopperGeometryConflicts===0&&board.qa.counts.duplicateGeometryFields===0,'Unexpected geometry audit');
assert(board.qa.componentIndexSupplements.length===6&&board.qa.componentIndexGapsNotSupplemented.length===0,'Component supplements incomplete');
assert(board.qa.componentFingerprintMismatches.length===0,'Unexpected fingerprint mismatch count');
assert(board.qa.counts.svgClickTargets===5923&&board.qa.counts.svgClickTargetsWithoutFullSetRecord===10,'Unexpected SVG click-target audit');
assert(board.qa.unmatchedSvgClickTargets.length===10,'Wrong unmatched click-target count');
const outside=board.qa.unmatchedSvgClickTargets.filter(x=>Number(x.cx)<0||Number(x.cx)>2350.5||Number(x.cy)<0||Number(x.cy)>1327.5);
const inside=board.qa.unmatchedSvgClickTargets.filter(x=>!outside.includes(x));
assert(outside.length===5&&inside.length===5&&inside.filter(x=>Number(x.r)===0).length===4,'Unexpected unmatched click-target locations/radii');
const oob=board.qa.outOfBoundsArtwork;
assert(oob.totalElements===438&&oob.paths.count===411&&oob.circles.count===27&&oob.rectangles.count===0,'Unexpected out-of-bounds SVG artwork totals');
assert(oob.paths.bySide.TOP.count===2&&oob.paths.bySide.BOT.count===409,'Unexpected out-of-bounds path side distribution');
assert(oob.paths.bySide.TOP.bounds.minX===-0.8&&oob.paths.bySide.BOT.bounds.minY===1697.5&&oob.paths.bySide.BOT.bounds.maxY===1877.5,'Unexpected out-of-bounds path bounds');
assert(oob.circles.byClass.pads_click===5&&oob.circles.byClass.silk===5,'Unexpected out-of-bounds circle classes');
assert(board.qa.counts.outOfBoundsSvgPaths===411&&board.qa.counts.outOfBoundsSvgCircles===27&&board.qa.counts.outOfBoundsSvgRectangles===0,'Out-of-bounds QA counts disagree');
const svgIds=new Set(Array.from(board.svg.matchAll(/\bid="([^"]+)"/g),m=>m[1]));
assert(svgIds.size===40892+182,'Wrong SVG ID count');
for(const id of ['pcb_view','pcb_board','layer_top','layer_bot','layer_all','layer_XRT','layer_XRB','layer_CPT','layer_CPB','layer_CLT','layer_CLB'])assert(svgIds.has(id),'Missing SVG element '+id);
for(const pad of board.pads)assert(Object.prototype.hasOwnProperty.call(board.traces,pad.traceId),'Missing trace for '+pad.id);
// Issues #56 and #89: LINE0 pads and plane nets. Source rows stay unchanged; only viewer trace IDs are resolved.
const pad=id=>board.pads.find(p=>p.id===id),plane=board.qa.planeNets;
assert(board.pads.every(p=>typeof p.sourceTraceId==='string'),'Pads do not keep their FULL_SET source line');
assert(board.pads.filter(p=>p.sourceTraceId==='LINE0').length===1002,'LINE0 source assignments changed');
const nullPads=board.pads.filter(p=>p.traceId.startsWith('NULL_PAD:'));
assert(nullPads.length===41&&new Set(nullPads.map(p=>p.traceId)).size===41,'Remaining LINE0 endpoints are not isolated individually');
assert(nullPads.every(p=>p.name==='Via'&&p.sourceTraceId==='LINE0'),'An isolated endpoint is not a LINE0 via');
assert(nullPads.every(p=>board.relatedTraceIds(p.traceId).join(',')===p.traceId&&board.canonicalTraceId(p.traceId)===p.traceId),'LINE0 endpoint aliases another endpoint');
assert(plane.uniqueTargetPads===38&&plane.planeEndpoints===923&&plane.isolatedEndpoints===41,'Unexpected LINE0 resolution counts');
const expectedPlanes={'PLANE:GND':[22,578,'labels'],'PLANE:VCC':[6,345,'labels'],'PLANE:+AV':[15,0,'locator2'],'PLANE:AUDIO':[39,0,'locator2']};
assert(Object.keys(plane.planes).sort().join()===Object.keys(expectedPlanes).sort().join(),'Unexpected plane nets');
const attachedCopper={'PLANE:GND':6590,'PLANE:VCC':167,'PLANE:+AV':0,'PLANE:AUDIO':0};
const copperOwner=new Map();
for(const [id,t] of Object.entries(board.traces))for(const f of ['topCopper','bottomCopper'])for(const g of t[f]||[]){assert(!copperOwner.has(g),'Copper '+g+' belongs to both '+copperOwner.get(g)+' and '+id);copperOwner.set(g,id);}
assert(plane.orphanCopper.paths===7542&&Object.entries(attachedCopper).every(([k,n])=>plane.orphanCopper.attached[k]===n),'Unexpected orphan copper summary');
// Issue #89 manual check 1: the source lists no LINE for the tracks from U2 pin 15 to its via and C2B pin 2; they are attached to VCC.
for(const id of ['f0d592a89e0f258d91b77426daf7040c','cd73f6324a8fd569a473e8fb6be23670','249c40dcb792975f643fd80f54ddb270'])assert(board.traces['PLANE:VCC'].topCopper.includes(id),'U2 pin 15 track '+id+' is not attached to VCC');
assert(plane.orphanCopper.leftByLocator2Net['234 GND']===63,'Copper of Locator2 GND net 234 must stay out of PLANE:GND');
for(const [id,[lines,endpoints,evidence]] of Object.entries(expectedPlanes)){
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
 assert(JSON.stringify(Object.fromEntries(Object.entries(q.strayPads).map(([l,v])=>[l,v.map(x=>x.padId+' '+x.locator2Net)])))===JSON.stringify({'PLANE:AUDIO':{LINE445:['click_BOT_10597 AUDIO (549)','click_BOT_10604 AUDIO (500)','click_TOP_5274 AUDIO (549)','click_TOP_5281 AUDIO (500)']}}[id]||{}),'Unexpected stray vias for '+id);
 assert(Object.values(q.strayPads).flat().every(v=>pad(v.padId).name==='Via'),'Rev 4.1 stray pads should all be vias');
 for(const endpoint of q.endpoints)assert(pad(endpoint).traceId===id&&pad(endpoint).sourceTraceId==='LINE0',endpoint+' is not a '+id+' endpoint');
}
const memberLines=Object.values(plane.planes).flatMap(q=>q.lines);
assert(new Set(memberLines).size===memberLines.length,'A line belongs to more than one plane');
assert(board.isGroundLine('PLANE:GND')&&board.isGroundLine(plane.planes['PLANE:GND'].lines[0]),'GND plane is not styled as ground');
assert(['PLANE:VCC','PLANE:+AV','PLANE:AUDIO','LINE0','LINE1','LINE65',plane.planes['PLANE:VCC'].lines[0]].every(id=>!board.isGroundLine(id)),'A non-ground net is styled as ground');
assert(Object.keys(plane.locator2SplitLines).sort().join()==='LINE165,LINE297,LINE301,LINE445,LINE487,LINE527','Unexpected Locator2 split lines');
// Owner decision 3 on #56: Locator2's small separate GND net 234 (R238 pin 1 and two LINE65 vias) stays out of PLANE:GND.
assert(plane.labelConflicts.length===1&&plane.labelConflicts[0].line==='LINE65'&&plane.labelConflicts[0].reason.includes('(234)'),'LINE65 (Locator2 GND net 234) guard missing');
assert(pad('click_BOT_11140').sourceTraceId==='LINE0'&&pad('click_BOT_11140').traceId==='LINE65'&&board.canonicalTraceId('LINE65')==='LINE65','R238 pin 1 must stay on LINE65, outside the GND plane');
assert(plane.locator2.matchedPads===5909&&plane.locator2.fitMedianResidualMm<0.005&&plane.locator2.maxMatchDistanceMm<0.1,'Locator2 pad match out of tolerance');
assert(/John Hertell/.test(plane.locator2.permission)&&plane.locator2.sha256==='f39a182e809c1c6d847d663032c9bd7537a104913b558a139c2de01b35298027','Locator2 provenance missing');
// Section A of #89: LINE0 pads listed by exactly one copper line follow that line, which sits inside a plane.
const sectionA={click_BOT_10674:'LINE94',click_BOT_10684:'LINE77',click_BOT_10687:'LINE75',click_BOT_10717:'LINE103',click_BOT_10720:'LINE103',click_BOT_10728:'LINE61',click_BOT_10790:'LINE101',click_BOT_10791:'LINE104',click_BOT_10794:'LINE76',click_BOT_10796:'LINE105',click_BOT_10797:'LINE79',click_BOT_10799:'LINE105',click_BOT_10904:'LINE62',click_BOT_10907:'LINE63',click_BOT_10912:'LINE63',click_BOT_10936:'LINE74',click_BOT_10941:'LINE67',click_BOT_10994:'LINE109',click_BOT_11007:'LINE88',click_BOT_11043:'LINE68',click_BOT_11060:'LINE66',click_BOT_11075:'LINE75',click_BOT_11103:'LINE107',click_BOT_11118:'LINE84',click_BOT_11121:'LINE84'};
for(const [id,line] of Object.entries(sectionA)){const p=pad(id);assert(p.sourceTraceId==='LINE0'&&p.traceId===line&&['PLANE:GND','PLANE:VCC'].includes(board.canonicalTraceId(line)),'Issue #89 pad '+id+' does not follow '+line+' into a plane');}
// Section B of #89.
for(const id of ['click_TOP_5586','click_BOT_10667'])assert(board.canonicalTraceId(pad(id).traceId)==='PLANE:VCC'&&board.signalName(pad(id))==='VCC',pad(id).name+' pin is not on VCC');
for(const id of ['click_BOT_10668','click_TOP_5355'])assert(board.canonicalTraceId(pad(id).traceId)==='PLANE:GND'&&board.isGroundLine(pad(id).traceId),pad(id).name+' pin is not on GND');
assert(board.traceWarnings('PLANE:GND').some(x=>x.includes('Source assignment conflict')&&x.includes('does not establish physical continuity')),'Source-conflict warning missing');
assert(board.traceWarnings('PLANE:GND').some(x=>x.includes('source signal label GROUND')),'GND plane evidence warning missing');
assert(board.traceWarnings('PLANE:AUDIO').some(x=>x.includes('Locator2 netlist snapshot')),'AUDIO plane evidence warning missing');
assert(board.canonicalTraceId(pad('click_TOP_5827').traceId)==='PLANE:AUDIO','FB301B pin 2 (LINE445) is not on PLANE:AUDIO');
assert(board.traceWarnings('PLANE:AUDIO').some(x=>x.includes('LINE445 is included although Locator2 puts 4 of its pads (vias) on AUDIO (549), AUDIO (500)')),'LINE445 stray-via note missing');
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
 assert(lines.length===18&&[...lines].sort().join()===Object.keys(board.qa.innerLayerArtwork.lines).sort().join(),'Lines with hidden inner-layer artwork differ from the QA list: '+lines.join());
 for(const line of Object.keys(board.traces))assert(board.traceWarnings(line).includes(note)===board.relatedTraceIds(line).some(uses),line+' has the wrong inner-layer note');
 assert(board.traceWarnings('PLANE:AUDIO').includes(note)&&!board.traceWarnings('PLANE:VCC').includes(note),'Inner-layer note is wrong on PLANE:AUDIO or PLANE:VCC');
}
console.log(JSON.stringify({status:'PASS',board:board.manifest.id,pads:board.pads.length,components:board.components.length,sourceLines:board.qa.counts.lineRecords,canonicalTraceEntries:Object.keys(board.traces).length,line0Endpoints:nullPads.length,planeNets:Object.fromEntries(Object.entries(plane.planes).map(([k,v])=>[k,v.lineCount+' lines, '+v.endpointCount+' endpoints'])),qa:board.qa.counts},null,2));
