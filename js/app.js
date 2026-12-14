// Amiga PCB Explorer v0.10 — source-data audit corrections. Classic script for file:// compatibility.
const FIELD_ORDER=['LINETOP','LINEBOT','flash_BOT','flash_TOP','flash_SMT','flash_SMB','CPT','CPB','PAD_TOP','PAD_BOT'];
const DOT_MAP=new Map(FULL_SET.map(r=>[r._DOT,r]));
const LINE_BY_ID=LINE_DATA;
const COMPONENT_BY_FINGER=new Map(COMPONENTS.filter(c=>c.FINGER).map(c=>[c.FINGER,c]));
const COMPONENT_BY_ID=new Map(COMPONENTS.map(c=>[c.ID,c]));
const PADS_BY_LINE=new Map();
const ELEMENT_TO_LINE=new Map();
for(const r of FULL_SET){if(!PADS_BY_LINE.has(r._LINE))PADS_BY_LINE.set(r._LINE,[]);PADS_BY_LINE.get(r._LINE).push(r);}
for(const [lineId,parts] of Object.entries(LINE_BY_ID)){
 for(const field of ['LINETOP','LINEBOT'])for(const id of parts[field]||[])ELEMENT_TO_LINE.set(id,lineId);
}
const $=id=>document.getElementById(id);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let svg=null,selectedLine=null,selectedDot=null,selectedElements=[],selectedElementIds=new Set(),side='TOP';
let vb={x:0,y:0,w:2721.6,h:1686},drag=null,suppressNextClick=false;

// The drawing-area backdrop remains black. The selector only changes the PCB artwork palette.
const THEMES={
 current:{surface:'#107010',edge:'#076707',trace:'#30c030',pad:'#d0d0d0',padEdge:'#f0f0f0',silk:'#ffffff'},
 black:{surface:'#101010',edge:'#4a4a4a',trace:'#9a9a9a',pad:'#c9c9c9',padEdge:'#eeeeee',silk:'#ffffff'},
 white:{surface:'#eeeeea',edge:'#b8b8b2',trace:'#555b60',pad:'#aab0b5',padEdge:'#4d545a',silk:'#101010'},
 green:{surface:'#0b6335',edge:'#074629',trace:'#25b45d',pad:'#d0d0d0',padEdge:'#f0f0f0',silk:'#ffffff'}
};
function applyTheme(name){
 const t=THEMES[name]||THEMES.current;
 const root=document.documentElement;
 root.style.setProperty('--pcb-surface',t.surface);root.style.setProperty('--pcb-edge',t.edge);
 root.style.setProperty('--trace',t.trace);root.style.setProperty('--pad-fill',t.pad);
 root.style.setProperty('--pad-edge',t.padEdge);root.style.setProperty('--silk',t.silk);
 // Explicitly pin both the page and the viewer backdrop to black.
 document.body.style.backgroundColor='#000';document.querySelector('.boardarea').style.backgroundColor='#000';
 if(svg)svg.style.backgroundColor='#000';
}
function setViewBox(){if(svg)svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`)}
function fitBoard(){vb={x:0,y:0,w:2721.6,h:1686};setViewBox()}
function zoom(f){const cx=vb.x+vb.w/2,cy=vb.y+vb.h/2;vb.w*=f;vb.h*=f;vb.x=cx-vb.w/2;vb.y=cy-vb.h/2;setViewBox()}
function centerOnSvgElement(id,scale=8){const el=svg?.querySelector('#'+CSS.escape(id));if(!el)return;let b;try{b=el.getBBox()}catch{return}if(!b||!Number.isFinite(b.x))return;const aspect=(svg.clientWidth||1200)/(svg.clientHeight||700);let w=Math.max(130,b.width*scale),h=Math.max(90,b.height*scale);if(w/h<aspect)w=h*aspect;else h=w/aspect;vb={x:b.x+b.width/2-w/2,y:b.y+b.height/2-h/2,w,h};setViewBox()}
function setSide(next){side=next;const top=next==='TOP';const vis=(id,on)=>{const e=svg.querySelector('#'+id);if(e)e.setAttribute('visibility',on?'visible':'hidden')};
 vis('layer_top',top);vis('layer_bot',!top);vis('layer_CLT',top);vis('layer_CLB',!top);vis('layer_CPT',top);vis('layer_CPB',!top);vis('layer_all',true);
 $('front').classList.toggle('active',top);$('back').classList.toggle('active',!top);
}
function clearTrace(){for(const el of selectedElements)el.classList.remove('net-selected');selectedElements=[];selectedElementIds.clear();selectedLine=null;selectedDot=null;$('selectedInfo').innerHTML='Click a component pad on the PCB, or search for a pin function or signal. The complete route and connected pads will be displayed here.';$('connectedPads').innerHTML='<span class="muted">No connection selected.</span>';$('clearTrace').disabled=true;}
function markElement(id){if(selectedElementIds.has(id))return;const el=document.getElementById(id);if(el&&svg.contains(el)){el.classList.add('net-selected');selectedElements.push(el);selectedElementIds.add(id)}}
function getPinParts(pinInfo){const m=String(pinInfo||'').match(/^\s*(.*?)\s*\((.*?)\)\s*$/);return m?{number:m[1].trim(),function:m[2].trim()}:{number:String(pinInfo||'').trim(),function:''}}
function signalName(r){if(r&& (r._LINE==='LINE1'||r._LINE==='LINE129'))return 'GROUND';const good=v=>v&&v!=='null'&&v!=='-'?v:'';return good(r?.SIGNAL_LINE)||good(r?._SIGNAL)||'Unlabelled net'}
function traceLine(lineId,clickedDot=null,center=false){
 // LINE129 is the source database's pad-overlay companion for the global
 // ground net (LINE1), not an independent electrical signal. Resolve either
 // entry to the same GROUND selection and combine both geometry records.
 const effectiveLine=(lineId==='LINE129')?'LINE1':lineId;
 const relatedLineIds=effectiveLine==='LINE1'?['LINE1','LINE129']:[effectiveLine];
 const line=LINE_BY_ID[effectiveLine];if(!line){$('selectedInfo').innerHTML=`<strong>Connection unavailable</strong><p>No geometry entry was found for ${esc(effectiveLine)}.</p>`;return}
 for(const el of selectedElements)el.classList.remove('net-selected');selectedElements=[];selectedElementIds.clear();selectedLine=effectiveLine;selectedDot=clickedDot;
 // Draw all trace/flash/pad-overlay objects from the line. Ground uses LINE1
 // plus the LINE129 overlay, because the source keeps these as separate rows.
 for(const relatedId of relatedLineIds){const related=LINE_BY_ID[relatedId];if(related)for(const field of FIELD_ORDER)for(const id of (related[field]||[]))markElement(id);}
 // The source PAD_TOP/PAD_BOT arrays omit many valid component/connector pads.
 // FULL_SET is the canonical pad-to-net index, so add every clickable endpoint
 // from those records explicitly. This also restores all LINE1 ground contacts.
 const pads=relatedLineIds.flatMap(id=>PADS_BY_LINE.get(id)||[]);
 for(const p of pads)markElement(p._DOT);
 const row=clickedDot?DOT_MAP.get(clickedDot):null;
 const visiblePads=pads.filter(p=>p._NAME!=='Via');
 const vias=pads.filter(p=>p._NAME==='Via');
 const selectedPin=row?getPinParts(row._PININFO):{number:'',function:''};
 const namedFunctions=[...new Set(visiblePads.map(p=>getPinParts(p._PININFO).function).filter(Boolean))];
 const isGround=effectiveLine==='LINE1';
 const displayFunction=isGround?'':(selectedPin.function|| (namedFunctions.length===1?namedFunctions[0]:''));
 const pinFunctionNote=namedFunctions.length?`Pin designations on this net: ${namedFunctions.join(', ')}`:'';
 const net=isGround?'GROUND':(row?signalName(row):signalName(pads[0]||{}));
 const qaWarnings=[];
 const unpairedForLine=relatedLineIds.flatMap(id=>QA_DATA.unpairedViasByLine[id]||[]);
 const uniqueUnpaired=[...new Map(unpairedForLine.map(v=>[v.id,v])).values()];
 if(uniqueUnpaired.length)qaWarnings.push(`The source database has ${uniqueUnpaired.length} via ID(s) on only one layer for this connection (${uniqueUnpaired.map(v=>v.id).join(', ')}). This does not prove the physical via is unplated or open.`);
 const noGeometry=QA_DATA.singlePadNoGeometryByLine[effectiveLine];
 if(noGeometry)qaWarnings.push('The source database records no top- or bottom-layer track strokes for this single-pad net. The pad identity is retained, but no routed path can be shown. It may be intentionally unconnected or the source route may be missing.');
 const conflicts=QA_DATA.sharedGeometryConflictsByLine[effectiveLine]||[];
 for(const conflict of conflicts)qaWarnings.push(`Unresolved source mapping conflict: copper object ${conflict.geometryId} is also assigned to ${conflict.lineIds.filter(x=>x!==effectiveLine).join(', ')}. It has deliberately not been reassigned.`);
 if(isGround)qaWarnings.push('GROUND is represented by the global LINE1 record and its LINE129 pad overlay. This viewer combines both and highlights every endpoint from FULL_SET, including contacts omitted from the source overlay arrays.');
 if(row && COMPONENT_BY_ID.has(row._NAME)){const ci=COMPONENT_BY_ID.get(row._NAME);if(!ci.FINGER)qaWarnings.push(`${row._NAME} has no component-body fingerprint in the source data; pad and pin identification still works.`);}
 const warningHtml=qaWarnings.length?`<div class="data-warnings"><strong>Source-data notes</strong><ul>${qaWarnings.map(w=>`<li>${esc(w)}</li>`).join('')}</ul></div>`:'';
 const source=row?`${row._NAME}${selectedPin.number?' · pin '+selectedPin.number:''}`:'Search result';
 const part=row?row._PARTVALUE:'';
 $('clearTrace').disabled=false;
 $('selectedInfo').innerHTML=`<div class="hint">${displayFunction?'PIN FUNCTION / DESIGNATION':'PCB SIGNAL'}</div><div class="signal-name">${esc(displayFunction||net)}</div><div class="net-id">PCB net: <strong>${esc(net)}</strong> · ${esc(effectiveLine)}</div><p class="pin-summary">${esc(source)}${part?' · '+esc(part):''}${selectedPin.function?' · pin function: '+esc(selectedPin.function):''}</p><div>${[...new Set(visiblePads.map(p=>p._LAYER))].map(x=>`<span class="pill">${esc(x)}</span>`).join('')}<span class="pill">${visiblePads.length} connected component pads</span><span class="pill">${vias.length} vias</span></div><p class="hint">The pin function comes from the database's pin designation field; the PCB net identifier is shown separately.</p>${pinFunctionNote?`<p class="hint">${esc(pinFunctionNote)}</p>`:''}${warningHtml}`;
 if(visiblePads.length){
  const sorted=[...visiblePads].sort((a,b)=>a._LAYER.localeCompare(b._LAYER)||a._NAME.localeCompare(b._NAME)||a._PININFO.localeCompare(b._PININFO));
  $('connectedPads').innerHTML=`<div class="tablewrap"><table><thead><tr><th>Layer</th><th>Location</th><th>Part / Value</th><th>Pin</th></tr></thead><tbody>${sorted.map(p=>`<tr data-dot="${esc(p._DOT)}"><td>${esc(p._LAYER)}</td><td><strong>${esc(p._NAME)}</strong></td><td>${esc(p._PARTVALUE)}</td><td>${esc(p._PININFO)}</td></tr>`).join('')}</tbody></table></div>`;
  $('connectedPads').querySelectorAll('tr[data-dot]').forEach(tr=>tr.addEventListener('click',()=>selectDot(tr.dataset.dot,true)));
 }else $('connectedPads').innerHTML='<span class="muted">No component pads are listed on this connection.</span>';
 if(center&&clickedDot)centerOnSvgElement(clickedDot,9);
 $('clearSelectionDummy');
}
function selectDot(dot,center=false){const row=DOT_MAP.get(dot);if(!row){$('selectedInfo').innerHTML=`<strong>No pin record</strong><p>${esc(dot)}</p>`;return}
 const targetLayer=row._LAYER==='BOT'?'BOT':'TOP';if(targetLayer!==side)setSide(targetLayer);
 traceLine(row._LINE,dot,center);
}
function selectSvgTrack(id){const line=ELEMENT_TO_LINE.get(id);if(line)traceLine(line,null,false)}
function showSearchResults(query){const q=query.trim().toLowerCase();const box=$('searchResults');if(!q){box.innerHTML='';return}
 const found=[];for(const r of FULL_SET){const fields=[r._NAME,r._PARTVALUE,r._PININFO,r._SIGNAL,r.SIGNAL_LINE,r._LINE].join(' ').toLowerCase();if(fields.includes(q)){found.push(r);if(found.length>=80)break;}}
 if(!found.length){box.innerHTML='<div class="hint">No matching pad, component or signal.</div>';return}
 box.innerHTML=found.map(r=>{const p=getPinParts(r._PININFO);const fn=p.function?` · ${p.function}`:'';return `<button class="result" data-dot="${esc(r._DOT)}"><strong>${esc(r._NAME)}</strong> · ${esc(r._LAYER)} · pin ${esc(p.number||'—')}<small>${esc(r._PARTVALUE)}${esc(fn)} · ${esc(signalName(r))}</small></button>`}).join('');
 box.querySelectorAll('button[data-dot]').forEach(b=>b.addEventListener('click',()=>selectDot(b.dataset.dot,true)));
}
function loadSvg(){
 $('svgHost').innerHTML=SVG_MARKUP;
 svg=$('svgHost').querySelector('svg');
 svg.id='pcbSvg';svg.removeAttribute('style');svg.setAttribute('width','100%');svg.setAttribute('height','100%');svg.setAttribute('viewBox','0 0 2721.6 1686');svg.setAttribute('preserveAspectRatio','xMidYMid meet');svg.style.backgroundColor='#000';
 // The backdrop outside the board is black regardless of PCB palette.
 setSide('TOP');applyTheme('current');
 // A click can be on a transparent pad target or on a copper track itself.
 svg.addEventListener('click',ev=>{
  // Do not let a drag gesture turn into a pad/track selection.
  if(suppressNextClick){suppressNextClick=false;return;}
  // Do not rely on Element.closest() for SVG click targets; walk to the
  // nearest identified SVG object explicitly.
  let target=ev.target;
  while(target && target!==svg && !target.id) target=target.parentNode;
  if(!target || !target.id)return;
  const id=target.id;
  if(id.startsWith('click_')&&DOT_MAP.has(id)){ev.stopPropagation();selectDot(id,false);return;}
  if(ELEMENT_TO_LINE.has(id)){selectSvgTrack(id);return;}
 });
 svg.addEventListener('wheel',ev=>{ev.preventDefault();const f=ev.deltaY<0?.88:1.14;const rect=svg.getBoundingClientRect();const px=(ev.clientX-rect.left)/rect.width,py=(ev.clientY-rect.top)/rect.height;const x=vb.x+px*vb.w,y=vb.y+py*vb.h;vb.w*=f;vb.h*=f;vb.x=x-px*vb.w;vb.y=y-py*vb.h;setViewBox()},{passive:false});
 // Important: do not capture the pointer on the root SVG at pointerdown.
 // Pointer capture retargets the ensuing click to the root, hiding the pad ID
 // from the delegated click handler. Track drags at window level instead.
 svg.addEventListener('pointerdown',ev=>{
  if(ev.button!==0)return;
  suppressNextClick=false;
  drag={x:ev.clientX,y:ev.clientY,view:{...vb},moved:false};
 });
 window.addEventListener('pointermove',ev=>{
  if(!drag)return;
  const rect=svg.getBoundingClientRect(),dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
  if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;
  if(drag.moved){
   svg.classList.add('dragging');
   vb.x=drag.view.x-dx*drag.view.w/rect.width;
   vb.y=drag.view.y-dy*drag.view.h/rect.height;
   setViewBox();
  }
 });
 const endDrag=()=>{
  if(!drag)return;
  suppressNextClick=drag.moved;
  drag=null;
  svg.classList.remove('dragging');
 };
 window.addEventListener('pointerup',endDrag);
 window.addEventListener('pointercancel',endDrag);
}
function init(){
 loadSvg();
 $('status').textContent=`${COMPONENTS.length.toLocaleString()} components · ${FULL_SET.length.toLocaleString()} pads/vias · ${Object.keys(LINE_DATA).length.toLocaleString()} trace records`;
 $('dataInfo').innerHTML=`<div><strong>${COMPONENTS.length.toLocaleString()}</strong> component records</div><div><strong>${FULL_SET.length.toLocaleString()}</strong> pad/via records</div><div><strong>${Object.keys(LINE_DATA).length.toLocaleString()}</strong> copper-net geometry records</div><div><strong>${new Set(FULL_SET.map(r=>signalName(r))).size.toLocaleString()}</strong> net labels/aliases</div><p class="hint">All ${FULL_SET.length.toLocaleString()} pad identifiers and ${Object.values(LINE_DATA).flatMap(o=>FIELD_ORDER.flatMap(k=>o[k]||[])).length.toLocaleString()} geometry references resolve to the embedded SVG.</p>`;
 $('qualityInfo').innerHTML=`<div class="qa-counts"><div><strong>${QA_DATA.counts.unpairedViaIds}</strong><span>one-sided via IDs</span></div><div><strong>${QA_DATA.counts.singlePadNetsWithoutCopperGeometry}</strong><span>single-pad nets without track strokes</span></div><div><strong>${QA_DATA.counts.sharedCopperGeometryConflicts}</strong><span>unresolved shared-copper conflict</span></div></div><ul class="qa-list"><li><strong>${QA_DATA.counts.ordinaryPadOmissionsRecovered}</strong> ordinary connector pads restored to trace highlighting from FULL_SET (the source PAD arrays omitted them).</li><li><strong>${QA_DATA.counts.groundPadOmissionsRecovered}</strong> ground pad endpoints restored from FULL_SET; LINE1/LINE129 are handled as one GROUND selection.</li><li><strong>${QA_DATA.counts.orphanPadArrayIds}</strong> non-ground source pad-array IDs have no matching FULL_SET pin record; <strong>${QA_DATA.counts.extraGroundOverlayIds}</strong> additional IDs exist only in the LINE129 ground overlay.</li><li><strong>${QA_DATA.counts.e588FingerprintCorrections}</strong> E588C pad fingerprint references corrected to the component's own fingerprint.</li><li><strong>${QA_DATA.counts.componentIndexGapsSupplemented}</strong> missing component-index entries added; unavailable body fingerprints are explicitly marked.</li></ul><p class="hint">One-sided vias and single-pad nets without strokes are database exceptions, not proof of physical opens. The GROUND / /REGEN shared geometry assignment remains unchanged pending independent evidence.</p>`;
 $('fit').onclick=fitBoard;$('zoomIn').onclick=()=>zoom(.8);$('zoomOut').onclick=()=>zoom(1.25);$('clearTrace').onclick=clearTrace;
 $('front').onclick=()=>setSide('TOP');$('back').onclick=()=>setSide('BOT');
 $('pcbColour').onchange=e=>applyTheme(e.target.value);
 $('search').addEventListener('input',e=>showSearchResults(e.target.value));
 // Start with the full board unselected; users can click pads or search for a reference/signal.
}
init();
