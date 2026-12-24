// Amiga 600 Rev 2A source-data quality report, drawn from the bundled audit dataset.
(function(){
const escQ=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const report=document.getElementById('report');
function table(headers,rows){if(!rows.length)return '<p class="note">No entries.</p>';return `<div class="tablewrap"><table><thead><tr>${headers.map(h=>`<th>${escQ(h)}</th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table></div>`}
function tr(cells,id=''){return `<tr${id?` id="line-${escQ(id)}"`:''}>${cells.map(c=>`<td>${c}</td>`).join('')}</tr>`}
function renderReport(){
 const c=QA_DATA.counts;
 const cards=[
  ['Unpaired via IDs',c.unpairedViaIds],['Single-pad nets without strokes',c.singlePadNetsWithoutCopperGeometry],['ACE-reviewed no-route entries',c.aceReviewedNoRouteEntries||0],['Shared geometry conflicts',c.sharedCopperGeometryConflicts],['Orphan pad overlays',c.orphanPadArrayIds],['Extra ground overlays',c.extraGroundOverlayIds],['P9 pad highlights restored',c.ordinaryPadOmissionsRecovered],['Ground pad highlights restored',c.groundPadOmissionsRecovered],['Component index additions',c.componentIndexGapsSupplemented]
 ];
 const summaries=`<section class="summary">${cards.map(([l,n])=>`<div class="summary-card"><strong>${n}</strong><span>${escQ(l)}</span></div>`).join('')}</section>`;
 const intro=`<section class="intro">This report contains source-database exceptions and the non-destructive corrections applied by Workbench. These are data-quality observations, not proof of faults on a physical motherboard. The source project identifies its A600 Rev 2A layout as beta. Use a continuity meter to verify critical connections.</section>`;
 const vias=QA_DATA.unpairedVias.map(v=>tr([escQ(v.id),escQ(v.presentLayers.join(', ')),escQ(v.missingLayers.join(', ')),escQ(v.lineIds.join(', ')),escQ((v.signalLabels||[]).map(x=>x.filter(Boolean).join(' / ')).filter(Boolean).join(', ')||'—')]));
 const single=Object.values(QA_DATA.singlePadNoGeometryByLine).sort((a,b)=>a.lineId.localeCompare(b.lineId,undefined,{numeric:true})).map(v=>{
  const reviewed=QA_DATA.aceConfirmedNoRouteByLine?.[v.lineId];
  const status=reviewed?'<span class="pill reviewed">ACE checked: no route shown</span>':'<span class="pill pending">Unverified source exception</span>';
  return tr([escQ(v.lineId),escQ(v.component),escQ(v.pin),escQ(v.layer),escQ(v.signal||'—'),escQ(v.dot),status],v.lineId);
 });
 const shared=QA_DATA.sharedGeometryConflicts.map(v=>tr([escQ(v.geometryId),escQ(v.lineIds.join(', ')),escQ(v.classification)]));
 const corrections=`<ul>
 <li><strong>Ordinary connector pads:</strong> ${c.ordinaryPadOmissionsRecovered} P9 pad endpoints were absent from source PAD arrays and are restored from the canonical FULL_SET pin records.</li>
 <li><strong>Ground pad endpoints:</strong> ${c.groundPadOmissionsRecovered} LINE1 ground endpoints were absent from the LINE129 source overlay and are restored from FULL_SET. The application treats LINE1 and LINE129 as one GROUND connection.</li>
 <li><strong>Orphan pad-array IDs:</strong> ${c.orphanPadArrayIds} non-ground IDs in source pad arrays have no matching FULL_SET pin record: ${QA_DATA.orphanPadArrayIds.map(escQ).join(', ')||'none'}.</li>
 <li><strong>Extra ground overlay IDs:</strong> ${c.extraGroundOverlayIds} IDs are present in the LINE129 overlay but not in the corresponding LINE1 FULL_SET ground endpoints: ${QA_DATA.extraGroundOverlayIds.map(escQ).join(', ')||'none'}.</li>
 <li><strong>E588C footprint reference:</strong> ${QA_DATA.e588FingerprintCorrection.correctedDots.length} pad fingerprint references were corrected from E582C's fingerprint to E588C's own component fingerprint. Affected pads: ${QA_DATA.e588FingerprintCorrection.correctedDots.map(escQ).join(', ')}.</li>
 <li><strong>Component index supplements:</strong> ${QA_DATA.componentIndexSupplements.map(x=>`${escQ(x.id)} (${x.fingerprintAvailable?'body outline available':'no body outline in source'})`).join('; ')}.</li>
 </ul>`;
 const lineIssues=[...new Set([...Object.keys(QA_DATA.unpairedViasByLine),...Object.keys(QA_DATA.singlePadNoGeometryByLine).filter(lid=>!QA_DATA.aceConfirmedNoRouteByLine?.[lid]),...Object.keys(QA_DATA.sharedGeometryConflictsByLine),...Object.keys(QA_DATA.orphanPadArrayIdsByLine),...Object.keys(QA_DATA.extraGroundOverlayIdsByLine)])].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
 const lineRows=lineIssues.map(lid=>{
  const n=(QA_DATA.unpairedViasByLine[lid]||[]).length;
  const single=!!QA_DATA.singlePadNoGeometryByLine[lid];
  const conflict=(QA_DATA.sharedGeometryConflictsByLine[lid]||[]).length;
  const orphan=(QA_DATA.orphanPadArrayIdsByLine[lid]||[]).length;
  const extraGround=(QA_DATA.extraGroundOverlayIdsByLine[lid]||[]).length;
  const type=[n?`${n} one-sided via record(s)`:null,single?'no track geometry':null,orphan?`${orphan} pad overlay(s) without pin record`:null,extraGround?`${extraGround} extra ground overlay(s)`:null,conflict?'shared geometry conflict':null].filter(Boolean).join('; ');
  return tr([`<a href="#line-${encodeURIComponent(lid)}">${escQ(lid)}</a>`,escQ(type)],lid);
 });
 report.innerHTML=`${intro}<section class="section" id="source-and-licence"><h2>Source and licence</h2><p>The board artwork and most of the connection data are the work of Chris (Scrat), for the original Amiga PCB Explorer at amigapcb.org. They are shared under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>, as published by Stefan Skotte (<a href="https://github.com/stefanskotte/amigapcb-data">github.com/stefanskotte/amigapcb-data</a>).</p><p>They reached this project through benur75, who added to them (<a href="https://github.com/benur75/Amiga-PCB-explorer-Custom">github.com/benur75/Amiga-PCB-explorer-Custom</a>). Those additions have no formal licence; the project's ReadMe says “You can use it, improve it, change it.”</p><p>The Workbench has changed the data, as this report describes, and shares its changes under CC BY-SA 4.0. The licence text and full notice are in the application's <code>licenses/commodore-boards</code> folder. They do not cover Commodore's original board design.</p></section>${summaries}
 <section class="section"><h2>Trace-specific exceptions</h2><p class="note">These are the same exceptions that are flagged in the main application, but only when an affected trace is selected. Select a line below to jump to its supporting records.</p>${table(['Line','Source-data note'],lineRows)}</section>
 <section class="section"><h2>Via records represented on one layer only</h2><p class="note">${QA_DATA.unpairedVias.length} via IDs appear on one copper layer but not the other in the source database. That does not determine whether the physical feature is plated or electrically continuous.</p>${table(['Via ID','Present layer','Missing layer','Line','Signal label'],vias)}</section>
 <section class="section"><h2>Single-pad nets with no track strokes</h2><p class="note">These net records have one component pad and no recorded top- or bottom-layer copper strokes. LINE9 (U13 pin 2) and LINE10 (U7 pin 2) were checked by the user against ACE, which also shows no connecting trace; they are therefore excluded from live warnings. Other entries remain flagged as unverified source exceptions.</p>${table(['Line','Component','Pin/function','Layer','Net label','Pad ID','Assessment'],single)}</section>
 <section class="section"><h2>Pad overlay targets without pin records</h2><p class="note">These SVG pad overlay IDs occur in the source copper/pad arrays but have no corresponding FULL_SET component/pin record. They can be highlighted with the trace but cannot be identified in the connected-pad list.</p>${table(['Line','Overlay IDs'],Object.entries(QA_DATA.orphanPadArrayIdsByLine).map(([lid,ids])=>tr([escQ(lid),escQ(ids.join(', '))])))}<h3>Additional ground overlay targets</h3>${table(['Ground line','Overlay IDs'],Object.entries(QA_DATA.extraGroundOverlayIdsByLine).map(([lid,ids])=>tr([escQ(lid),escQ(ids.join(', '))])))}</section>
 <section class="section"><h2>Shared copper geometry conflict</h2><div class="warn">Do not automatically change this assignment. The source database assigns one copper object to both GROUND and /REGEN. The viewer preserves the original records and flags the issue when either affected connection is selected.</div>${table(['SVG geometry ID','Assigned lines','Classification'],shared)}</section>
 <section class="section"><h2>Application-side corrections</h2>${corrections}</section>
 <section class="section"><h2>Dataset totals</h2><p>${c.componentsInApplicationIndex.toLocaleString()} component-index entries; ${c.padsAndVias.toLocaleString()} pad/via records; ${c.lineRecords.toLocaleString()} line records; ${c.unpairedViaIds} one-sided via IDs; ${c.singlePadNetsWithoutCopperGeometry} single-pad nets without copper strokes.</p><p class="note">This report is generated locally from the QA data bundled with the application. It does not contact a server.</p></section>`;
}
renderReport();
})();
