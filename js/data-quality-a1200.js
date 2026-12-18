// A1200 Rev 1D.1 source-data quality report.
const escA=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const reportA=document.getElementById('report'),c=QA_DATA.counts;
function tableA(headers,rows){if(!rows.length)return '<p class="note">No entries.</p>';return '<div class="tablewrap"><table><thead><tr>'+headers.map(x=>'<th>'+escA(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>';}
function rowA(cells){return '<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';}
const cards=[['Components',c.componentsInApplicationIndex],['Pad / via records',c.padsAndVias],['Source line records',c.lineRecords],['Missing LINE records',c.missingLineRecords],['Lines without copper',c.linesWithoutCopperGeometry],['Pad-array omissions',c.fullSetPadsNotInPadArrays],['Orphan pad-array IDs',c.orphanPadArrayIds],['Missing SVG targets',c.missingSvgPadIds],['Shared geometry conflicts',c.sharedCopperGeometryConflicts]];
const summary='<section class="summary">'+cards.map(x=>'<div class="summary-card"><strong>'+Number(x[1]).toLocaleString()+'</strong><span>'+escA(x[0])+'</span></div>').join('')+'</section>';
const missing=Object.entries(QA_DATA.missingLineRecordsByLine).map(([id,items])=>rowA([escA(id),items.length,escA(items.map(x=>x.component+' '+x.pin).join('; '))]));
const noCopper=Object.values(QA_DATA.noCopperGeometryByLine).map(x=>rowA([escA(x.lineId),x.padCount,escA(x.components.join(', ')),escA(x.pins.join('; ')),x.missingLineRecord?'Missing LINE row':'No copper strokes']));
const orphan=Object.entries(QA_DATA.orphanPadArrayIdsByLine).map(x=>rowA([escA(x[0]),escA(x[1].join(', '))]));
const absent=Object.entries(QA_DATA.missingSvgPadIdsByLine).map(x=>rowA([escA(x[0]),escA(x[1].join(', '))]));
const catchAll=Object.values(QA_DATA.catchAllLines||{}).map(x=>rowA([escA(x.lineId),x.recordCount,escA(Object.entries(x.sourceSignalLabelCounts).map(y=>y[0]+': '+y[1]).join(', ')),'Each record shown as its own isolated endpoint']));
const supplements=QA_DATA.componentIndexSupplements.map(x=>rowA([escA(x.id),escA(x.layer),escA(x.componentType),escA(x.partValue),x.fingerprintAvailable?'Yes':'No']));
const ground='<p>LINE1 contains '+c.groundLinePadRecords.toLocaleString()+' endpoint records. The upstream README defines LINE1 as GROUND, including video and audio grounds. Workbench normalises LINE1 to GROUND despite the per-pad signal labels.</p><p>Signal labels: '+Object.entries(QA_DATA.ground.sourceSignalLabelCounts).map(x=>escA(x[0])+': '+x[1]).join(', ')+'</p>';
reportA.innerHTML='<section class="intro">This report records source-data limitations and Workbench handling. Missing line records and copper strokes are not proof of a physical electrical fault. Verify critical connections with suitable test equipment.</section>'+summary+
'<section class="section"><h2>Ground handling</h2>'+ground+'</section>'+
'<section class="section"><h2>Source catch-all lines</h2><p class="note">These source lines have an empty LINE row, and their via records belong to many different nets. Workbench does not treat them as nets: each record is shown as an isolated endpoint, and no connection is inferred.</p>'+tableA(['Line','Via records','Source signal labels','Workbench handling'],catchAll)+'</section>'+
'<section class="section"><h2>Missing LINE records</h2><p class="note">Empty placeholders preserve endpoints without inventing geometry.</p>'+tableA(['Line','Pad records','Components / pins'],missing)+'</section>'+
'<section class="section"><h2>Connections without copper strokes</h2><p class="note">Source exceptions, not automatic no-connect classifications.</p>'+tableA(['Line','Pads','Components','Pins','Source status'],noCopper)+'</section>'+
'<section class="section"><h2>Pad-array omissions</h2><p>'+c.fullSetPadsNotInPadArrays.toLocaleString()+' FULL_SET records are absent from LINE PAD_TOP/PAD_BOT arrays. Workbench retains them in its endpoint index.</p>'+tableA(['Line','Orphan pad IDs'],orphan)+'</section>'+
'<section class="section"><h2>Pad records without SVG targets</h2>'+tableA(['Line','Pad IDs'],absent)+'</section>'+
'<section class="section"><h2>Supplemental component index entries</h2>'+tableA(['Refdes','Layer','Type','Value','Fingerprint'],supplements)+'</section>'+
'<section class="section"><h2>Other component-index gaps</h2><p>'+QA_DATA.componentIndexGapsNotSupplemented.map(escA).join(', ')+'</p></section>'+
'<section class="section"><h2>Geometry checks</h2><p>'+c.sharedCopperGeometryConflicts+' shared geometry IDs; '+c.duplicateGeometryIdsWithinLineFields+' duplicate geometry references.</p></section>'+
'<section class="section"><h2>Dataset totals</h2><p>'+c.componentsInSourceIndex+' source component entries; '+c.componentsInApplicationIndex+' application entries; '+c.padsAndVias+' pad/via records; '+c.lineRecords+' source line records.</p><p class="note">Generated from data bundled with Workbench. No server connection is used.</p></section>';
