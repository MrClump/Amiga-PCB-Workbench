// CD32 Rev 3 source-data quality report.
const escCD32=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const report=document.getElementById('report'),q=QA_DATA,c=q.counts;
const table=(heads,rows)=>rows.length?'<div class="tablewrap"><table><thead><tr>'+heads.map(x=>'<th>'+escCD32(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<p class="note">No entries.</p>';
const row=cells=>'<tr>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
const cards=[['Components',c.componentsInApplicationIndex],['Pad / via records',c.padsAndVias],['LINE records',c.lineRecords],['Lines without copper',c.linesWithoutCopperGeometry],['Pad-array omissions',c.fullSetPadsNotInPadArrays],['Fingerprint mismatches',c.componentFingerprintMismatches],['Blank pad fingerprints',c.padsWithBlankFingerprints]];
const summary='<section class="summary">'+cards.map(x=>'<div class="summary-card"><strong>'+Number(x[1]).toLocaleString()+'</strong><span>'+escCD32(x[0])+'</span></div>').join('')+'</section>';
const noCopper=Object.values(q.noCopperGeometryByLine).map(x=>row([escCD32(x.lineId),x.padCount,escCD32(x.components.join(', ')),x.hasOtherGeometry?'Yes':'No']));
const supplements=q.componentIndexSupplements.map(x=>row([escCD32(x.id),escCD32(x.componentType),escCD32(x.partValue),x.fingerprintAvailable?'Yes':'No']));
const mismatches=q.componentFingerprintMismatches.map(x=>row([escCD32(x.component),escCD32(x.componentFingerprint),escCD32(x.padFingerprints.join(', '))]));
const omitted=Object.entries(q.padsNotInPadArraysByLine).map(x=>row([escCD32(x[0]),x[1].length,escCD32(x[1].join(', '))]));
const line0='<p>'+q.line0.padRecords+' endpoint records ('+q.line0.viaRecords+' vias) are assigned to LINE0, which the upstream README defines as null copper. The adapter isolates each endpoint; these records are not displayed as one shared net.</p><p>Source labels: '+q.line0.sourceSignalLabels.map(x=>escCD32(x.signal||'(blank)')+' / '+escCD32(x.signalLine||'(blank)')+': '+x.count).join('; ')+'</p>';
const line1='<p>The upstream README describes LINE1 as ground, but this CD32 dump has '+q.line1.padRecords+' pad records and '+q.line1.geometryReferences+' geometry references on LINE1. The adapter does not infer a ground net.</p>';
report.innerHTML='<section class="intro">This report documents source-data coverage and conversion handling. Missing copper geometry is not proof of a physical fault or an open circuit.</section>'+summary+
'<section class="section"><h2>Source conventions</h2>'+line0+line1+'</section>'+
'<section class="section"><h2>Pad records omitted from LINE pad arrays</h2>'+table(['Line','Count','Pad IDs'],omitted)+'</section>'+
'<section class="section"><h2>Lines without top/bottom copper strokes</h2>'+table(['Line','Pad records','Components','Other geometry'],noCopper)+'</section>'+
'<section class="section"><h2>Supplemental component index entries</h2><p class="note">Derived only from consistent FULL_SET records; no component geometry was added.</p>'+table(['Refdes','Type','Value','Fingerprint available'],supplements)+'</section>'+
'<section class="section"><h2>Component fingerprint mismatches</h2>'+table(['Refdes','COMPONENT fingerprint','FULL_SET pad fingerprints'],mismatches)+'</section>'+
'<section class="section"><h2>Remaining component index gaps</h2><p>'+q.componentIndexGapsNotSupplemented.map(escCD32).join(', ')+'</p></section>'+
'<section class="section"><h2>Unmatched SVG click targets</h2><p>'+c.svgClickTargetsWithoutFullSetRecord+' SVG click circles have no corresponding FULL_SET pad record. All are outside the source viewBox and are clipped by the app viewport.</p>'+table(['SVG ID','Layer','cx','cy'],q.unmatchedSvgClickTargets.map(x=>row([escCD32(x.id),escCD32(x.layer),escCD32(x.cx),escCD32(x.cy)])))+'</section>'+
'<section class="section"><h2>Geometry integrity</h2><p>'+c.sharedCopperGeometryConflicts+' shared copper geometry IDs; '+c.duplicateGeometryFields+' duplicate geometry fields; '+c.missingSvgPadIds+' FULL_SET pad IDs missing from SVG.</p><p class="note">The source has no single closed physical-perimeter path; no synthetic physical clip polygon is applied.</p></section>'+
'<section class="section"><h2>Source provenance</h2><p><a href="https://github.com/MrClump/Amiga-PCB-explorer-Custom/commit/'+escCD32(q.source.commit)+'">Pinned upstream source commit</a></p><p>Archive SHA-256: <code>'+escCD32(q.source.archiveSha256)+'</code></p></section>';
