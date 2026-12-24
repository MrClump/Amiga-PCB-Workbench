// Amiga 2000 EATX Rev 3.1 source-data quality report.
(function(){
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const q=QA_DATA,c=q.counts,s=q.source;
const table=(heads,rows)=>rows.length?'<div class="tablewrap"><table><thead><tr>'+heads.map(x=>'<th>'+esc(x)+'</th>').join('')+'</tr></thead><tbody>'+rows.join('')+'</tbody></table></div>':'<p class="note">No entries.</p>';
const row=(cells,id)=>'<tr'+(id?' id="'+esc(id)+'"':'')+'>'+cells.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>';
const section=(title,body)=>'<section class="section"><h2>'+esc(title)+'</h2>'+body+'</section>';
const cards=[['Components',c.footprints],['Physical pads',c.physicalPads],['Vias',c.vias],['Named nets',c.namedNets],['Tracks',c.tracks],['Copper areas',c.zoneAreas],['Pads without a net',c.padsWithoutNet],['Pins marked not connected',c.unusedPinNets]];
const summary='<section class="summary">'+cards.map(x=>'<div class="summary-card"><strong>'+esc(Number(x[1]).toLocaleString())+'</strong><span>'+esc(x[0])+'</span></div>').join('')+'</section>';
const names={TOP:'Top',IN1:'Inner 1',IN2:'Inner 2',BOT:'Bottom'},sides=Object.keys(names);
const nets=list=>table(['Net','Name','Pads and vias'],list.map(x=>row([x.traceId,x.net,x.endpoints],'line-'+x.traceId)));
document.getElementById('report').innerHTML='<section class="intro">This report describes the KiCad board file the board data comes from and how it was converted. Source-data notes are not proof of a physical fault, an open circuit or electrical continuity.</section>'+
'<section class="section" id="source-and-licence"><h2>Source and licence</h2><p>This board is the <strong>Amiga 2000 EATX, Rev 3.1</strong>, an open-source motherboard in the EATX format designed by jasonsbeer (<a href="https://github.com/jasonsbeer/Amiga-2000-EATX">github.com/jasonsbeer/Amiga-2000-EATX</a>). It is based on the Commodore B2000-CR, but it is a new design and not a Commodore board.</p><p>The design and the board data made from it are licensed under GPL-3.0. The licence text and the notice of changes are in the application\'s <code>licenses/a2000-eatx-r31</code> folder.</p></section>'+summary+
section('How the source is shown','<ul>'+Object.values(q.sourceConventions).map(x=>'<li>'+esc(x)+'</li>').join('')+'</ul>')+
section('Contents of each layer',table(['Layer','Pad and via records','Tracks','Copper areas'],sides.map(k=>row([names[k],q.layers[k].padRecords,q.layers[k].tracks,q.layers[k].zoneAreas]))))+
section('Pads without a net','<p>These pads have no net in the source. Each is shown as its own isolated endpoint, and no connection is inferred.</p>'+table(['Component','Pin','Layers'],q.padsWithoutNet.map(x=>row([x.component,x.pin,x.layers.map(l=>names[l]||l).join(', ')],'line-'+x.traceId))))+
section('Pins marked as not connected','<p>The designer marked these pins as not connected. KiCad gives each one a net name of its own.</p>'+nets(q.unusedPinNets))+
section('Other nets without tracks or copper areas',nets(q.netsWithoutCopper))+
section('Solder jumpers bridged on the board','<p>Copper joins two pads of each of these jumpers, so their two nets are connected on the board unless the bridge is cut. The source gives that copper no net and keeps the two nets separate. The app does the same.</p>'+table(['Component','Layer','Nets joined','SVG ID'],q.netlessCopper.map(x=>row([x.component,names[x.layer]||x.layer,x.joins.map(j=>j.net+' (pin '+j.pin+')').join(' and '),x.id]))))+
section('Connectors','<p>Through-hole pins have a pad on all four layers. The board has no card-edge connector fingers.</p>'+table(['Reference','Description'].concat(sides.map(k=>names[k]+' pads')),q.connectors.map(x=>row([x.id,x.value].concat(sides.map(k=>x.padsByLayer[k]||0))))))+
section('Source provenance','<p>Board file <code>'+esc(s.file)+'</code>, SHA-256 <code>'+esc(s.fileSha256)+'</code>, from commit <code>'+esc(s.commit)+'</code>.</p><p>Archive <code>'+esc(s.archive)+'</code>, SHA-256 <code>'+esc(s.archiveSha256)+'</code>.</p><p>The silkscreen letter shapes are not in the board file. They were exported from '+esc(s.silkTextFrom)+'.</p>');
})();
