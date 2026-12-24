// Amiga 2000 Remake Rev 1.7 source-data quality report (internal ID a2000-rev6a).
(function(){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const q=QA_DATA,c=q.counts;
const table=(heads,rows)=>rows.length?'<div class="tablewrap"><table><thead><tr>'+heads.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<p class="note">No entries.</p>';
const row=(cells,id)=>'<tr'+(id?' id="'+esc(id)+'"':'')+'>'+cells.map(x=>'<td>'+x+'</td>').join('')+'</tr>';
const section=(title,body)=>'<section class="section"><h2>'+esc(title)+'</h2>'+body+'</section>';
const cards=[['Component rows',c.componentRows],['Pad / via records',c.padsAndVias],['LINE records',c.lineRecords],['Pads without a LINE',c.padsWithoutLine],['Duplicate references',c.duplicateComponentReferences],['Shared geometry IDs',c.sharedGeometryConflicts],['Off-canvas artwork',c.offCanvasArtwork],['Malformed SVG paths',c.malformedSvgPaths]];
const summary='<section class="summary">'+cards.map(x=>'<div class="summary-card"><strong>'+Number(x[1]).toLocaleString()+'</strong><span>'+esc(x[0])+'</span></div>').join('')+'</section>';
const conventions='<ul>'+Object.values(q.sourceConventions).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>';
const noLine=table(['Pad','Isolated trace ID','Component','Pin','Layer'],q.padsWithoutLine.map(x=>row([esc(x.padId),esc(x.traceId),esc(x.component),esc(x.pin),esc(x.layer)],'line-'+x.traceId)));
const dups=table(['Reference','Type','Value','Pad records'],q.duplicateComponents.flatMap(d=>d.records.map(r=>row([esc(d.id),esc(r.componentType),esc(r.partValue),esc(r.padRecords)]))));
const fingerprints=table(['Component','Missing ID','Cause','Full FULL_SET fingerprint'],q.componentFingerprintsMissingFromSvg.map(x=>row([esc(x.component),esc(x.missingIds.join(', ')),esc(x.cause),x.fullSetFingerprintAvailable?'Yes':'No (no pads under this name)'])));
const shared=table(['Line','Shared geometry IDs'],Object.entries(q.sharedGeometryConflictsByLine).map(([line,ids])=>row([esc(line),esc(ids.length)],'line-'+line)));
const malformed=table(['SVG ID','Class','Layer','Lines','Path data'],q.malformedSvgPaths.map(x=>row([esc(x.id),esc(x.class),esc(x.group),esc(x.lineIds.join(', ')),'<code>'+esc(x.d)+'</code>'])));
const unmatched=table(['SVG ID','Class','Layer','cx','cy','Listed in pad array of'],q.unmatchedSvgClickTargets.map(x=>row([esc(x.id),esc(x.class),esc(x.group),esc(x.cx),esc(x.cy),esc(x.padArrayLines.join(', ')||'—')])));
const missing=table(['Line','Field','Geometry ID'],q.missingGeometryReferences.map(x=>row([esc(x.lineId),esc(x.field),esc(x.geometryId)])));
const labels=table(['Pad','Component','Field / signal','Value'],q.unusualSignalLabels.map(x=>row([esc(x.padId),esc(x.component),'signal',esc(x.signal)])).concat(q.controlCharactersInPadFields.map(x=>row([esc(x.padId),esc(x.component),esc(x.field),esc(JSON.stringify(x.value))]))));
const connectors=table(['Reference','Description','TOP pads','BOT pads','Pads without LINE'],q.connectors.map(x=>row([esc(x.id),esc(x.values.join(' / ')),esc(x.padsTop),esc(x.padsBottom),esc(x.padsWithoutLine)])));
const oc=q.offCanvasArtwork,oa=q.outlineArtwork;
document.getElementById('report').innerHTML='<section class="intro">This report documents source-data coverage and conversion handling for the supplied A2000_REV6A.sql. Source-data notes are not proof of a physical fault, an open circuit or electrical continuity.</section>'+'<section class="section" id="source-and-licence"><h2>Source and licence</h2><p>This board is <strong>Amiga 2000 Remake, Rev 1.7</strong>: a community re-trace of the Commodore Amiga B2000 Rev 6.2 board, reverse engineered by Floppie209 (<a href="https://github.com/Floppie209/Amiga2000-remake">github.com/Floppie209/Amiga2000-remake</a>). The upstream project is dedicated to the public domain under CC0-1.0. The original layout it traces is Commodore\'s 1988 B2000 artwork.</p><p>The revision is identified from the board\'s silkscreen and a drill-position match with the upstream Rev 1.7 files. The supplied dataset calls it A2000_REV6A, which is kept as the internal board ID. It came from benur75\'s <a href="https://github.com/benur75/Amiga-PCB-explorer-Custom">github.com/benur75/Amiga-PCB-explorer-Custom</a>, which has no formal licence; its ReadMe says “You can use it, improve it, change it.” The tool that converted the design is not known.</p><p>The full notice is in the application\'s <code>licenses/a2000-rev6a</code> folder. These terms do not cover Commodore\'s original board design.</p></section>'+summary+
section('Source conventions and conversion decisions',conventions)+
section('Pads without a LINE (net) record','<p>'+c.padsWithoutLine+' pad records have a blank LINE and a blank signal. Each is isolated as its own endpoint; none is assigned to a net. J102 pins 1 and 2 have TOP records only.</p>'+noLine)+
section('Duplicate component references','<p>Both source rows are kept for each reference. Pads are distinguished by their fingerprint.</p>'+dups)+
section('Truncated component fingerprints',fingerprints)+
section('Component index notes','<p>Pad names not in the COMPONENT table: '+q.padNamesNotInComponentIndex.map(esc).join(', ')+'. COMPONENT rows with no pads under that name: '+q.componentsWithoutPads.map(esc).join(', ')+'. All COMPONENT rows are on the TOP layer.</p>')+
section('Shared geometry',shared)+
section('Geometry references absent from the SVG',missing)+
section('Malformed SVG path data','<p>Browsers draw these paths only up to the malformed data. The source is unchanged.</p>'+malformed)+
section('Unmatched SVG click targets',unmatched)+
section('Unusual pad labels',labels)+
section('Connectors','<p>All connectors are through-hole pad records with SVG click targets on both sides ('+c.connectorPadsPerSide+' per side). The board has no card-edge connector fingers; the only copper near the outline is '+c.edgeCopperPaths+' LINE1 arc segments.</p>'+connectors)+
section('Board outline and off-canvas artwork','<p>The viewport clip follows the source outline path with a '+oa.clipMargin+'-unit margin. The outline path is not closed in the source; its end lies '+oa.outlineGap+' units from its start, and it is preserved unchanged. '+c.artworkOutsideOutline+' top-silk paths lie wholly outside the outline and '+c.artworkPartlyOutsideOutline+' cross it.</p><p>'+oc.elements.toLocaleString()+' top-layer rect elements have negative y coordinates (y '+oc.bounds.minY+' to '+oc.bounds.maxY+') and no transform, so they lie above the SVG canvas and are not drawn. None is referenced by a LINE record. No corrected position is inferred.</p>')+
section('Source provenance','<p>Archive <code>'+esc(q.source.archive)+'</code>, SHA-256 <code>'+esc(q.source.archiveSha256)+'</code>.</p><p>SQL <code>'+esc(q.source.sql)+'</code>, SHA-256 <code>'+esc(q.source.sqlSha256)+'</code>.</p><p>'+esc(q.source.archiveOrigin)+'</p>');
})();
