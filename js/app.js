// Amiga PCB Explorer v0.13.8 — panel-matched toolbar tab and viewport-sized search results. Classic script for file:// compatibility.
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
let svg=null,selectedLine=null,selectedDot=null,selectedElements=[],selectedElementIds=new Set(),hoverElements=[],hoverElementIds=new Set(),hoverLine=null,hoverPad=null,lockedInfoHtml='',lockedPadsHtml='',side='TOP';
let vb={x:0,y:0,w:2721.6,h:1686},drag=null,suppressNextClick=false;

// The drawing-area backdrop remains black. The selector only changes the PCB artwork palette.
const THEMES={
 // Green is the former "Current" palette and remains the default.
 green:{surface:'#107010',edge:'#076707',trace:'#30c030',pad:'#d0d0d0',padEdge:'#f0f0f0',silk:'#ffffff',highlight:'#fff000',highlightAccent:'#ff18d0',highlightGlow:'#ffffff'},
 black:{surface:'#101010',edge:'#4a4a4a',trace:'#9a9a9a',pad:'#c9c9c9',padEdge:'#eeeeee',silk:'#ffffff',highlight:'#fff000',highlightAccent:'#ff18d0',highlightGlow:'#ffffff'},
 // Deep blue/purple replaces yellow/pink on the white PCB for much stronger contrast.
 white:{surface:'#eeeeea',edge:'#b8b8b2',trace:'#555b60',pad:'#aab0b5',padEdge:'#4d545a',silk:'#101010',highlight:'#0047ab',highlightAccent:'#8a00cc',highlightGlow:'#0047ab'}
};
function applyTheme(name){
 const t=THEMES[name]||THEMES.green;
 const root=document.documentElement;
 root.style.setProperty('--pcb-surface',t.surface);root.style.setProperty('--pcb-edge',t.edge);
 root.style.setProperty('--trace',t.trace);root.style.setProperty('--pad-fill',t.pad);
 root.style.setProperty('--pad-edge',t.padEdge);root.style.setProperty('--silk',t.silk);
 root.style.setProperty('--highlight',t.highlight);root.style.setProperty('--highlight-accent',t.highlightAccent);
 root.style.setProperty('--highlight-glow',t.highlightGlow);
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
function clearHover(){for(const el of hoverElements)el.classList.remove('net-hover');hoverElements=[];hoverElementIds.clear();hoverLine=null;if(hoverPad){hoverPad.classList.remove('pad-hover');hoverPad=null;}if(lockedInfoHtml){$('selectedInfo').innerHTML=lockedInfoHtml;$('connectedPads').innerHTML=lockedPadsHtml;}else{$('selectedInfo').innerHTML='Click a component pad or trace, or use the combined search.';$('connectedPads').innerHTML='<span class="muted">No connection selected.</span>';}}
function clearTrace(){clearHover();for(const el of selectedElements)el.classList.remove('net-selected');selectedElements=[];selectedElementIds.clear();selectedLine=null;selectedDot=null;lockedInfoHtml='';lockedPadsHtml='';$('selectedInfo').innerHTML='Click a component pad on the PCB, or search for a pin function or signal. The complete route and connected pads will be displayed here.';$('connectedPads').innerHTML='<span class="muted">No connection selected.</span>';$('clearTrace').disabled=true;}
function markElement(id,mode='lock'){const isHover=mode==='hover',els=isHover?hoverElements:selectedElements,ids=isHover?hoverElementIds:selectedElementIds;if(ids.has(id))return;const el=document.getElementById(id);if(el&&svg.contains(el)){el.classList.add(isHover?'net-hover':'net-selected');els.push(el);ids.add(id)}}
function getPinParts(pinInfo){const m=String(pinInfo||'').match(/^\s*(.*?)\s*\((.*?)\)\s*$/);return m?{number:m[1].trim(),function:m[2].trim()}:{number:String(pinInfo||'').trim(),function:''}}
function signalName(r){if(r&& (r._LINE==='LINE1'||r._LINE==='LINE129'))return 'GROUND';const good=v=>v&&v!=='null'&&v!=='-'?v:'';return good(r?.SIGNAL_LINE)||good(r?._SIGNAL)||'Unlabelled net'}
function traceLine(lineId,clickedDot=null,center=false,mode='lock'){
 if(mode==='hover'&&lockedInfoHtml===''){lockedInfoHtml=$('selectedInfo').innerHTML;lockedPadsHtml=$('connectedPads').innerHTML;}
 const activeElements=mode==='hover'?hoverElements:selectedElements;for(const el of activeElements)el.classList.remove(mode==='hover'?'net-hover':'net-selected');if(mode==='hover'){hoverElements=[];hoverElementIds.clear();hoverLine=lineId;}else{clearHover();}
 // LINE129 is the source database's pad-overlay companion for the global
 // ground net (LINE1), not an independent electrical signal. Resolve either
 // entry to the same GROUND selection and combine both geometry records.
 const effectiveLine=(lineId==='LINE129')?'LINE1':lineId;
 const relatedLineIds=effectiveLine==='LINE1'?['LINE1','LINE129']:[effectiveLine];
 const line=LINE_BY_ID[effectiveLine];if(!line){$('selectedInfo').innerHTML=`<strong>Connection unavailable</strong><p>No geometry entry was found for ${esc(effectiveLine)}.</p>`;return}
 if(mode==='lock'){for(const el of selectedElements)el.classList.remove('net-selected');selectedElements=[];selectedElementIds.clear();selectedLine=effectiveLine;selectedDot=clickedDot;}
 // Draw all trace/flash/pad-overlay objects from the line. Ground uses LINE1
 // plus the LINE129 overlay, because the source keeps these as separate rows.
 for(const relatedId of relatedLineIds){const related=LINE_BY_ID[relatedId];if(related)for(const field of FIELD_ORDER)for(const id of (related[field]||[]))markElement(id,mode);}
 // The source PAD_TOP/PAD_BOT arrays omit many valid component/connector pads.
 // FULL_SET is the canonical pad-to-net index, so add every clickable endpoint
 // from those records explicitly. This also restores all LINE1 ground contacts.
 const pads=relatedLineIds.flatMap(id=>PADS_BY_LINE.get(id)||[]);
 for(const p of pads)markElement(p._DOT,mode);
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
 if(uniqueUnpaired.length)qaWarnings.push(`<li><strong>${uniqueUnpaired.length} via record${uniqueUnpaired.length===1?'':'s'} represented on one copper layer only.</strong> This is a source-data omission; it does not establish a physical open circuit.</li>`);
 const noGeometry=QA_DATA.singlePadNoGeometryByLine[effectiveLine];
 const aceReviewedNoRoute=QA_DATA.aceConfirmedNoRouteByLine?.[effectiveLine];
 // LINE9 (U13 pin 2) and LINE10 (U7 pin 2) were checked against ACE by the user:
 // neither has a connecting trace there. Treat these as expected isolated pins,
 // not missing-source-data warnings. Their audit entries remain in the report.
 if(noGeometry && !aceReviewedNoRoute)qaWarnings.push('<li><strong>No routed copper strokes are recorded for this single-pad net.</strong> This may be an intentional no-connect, or route geometry may be absent from the source data.</li>');
 const orphanOverlays=QA_DATA.orphanPadArrayIdsByLine[effectiveLine]||[];
 if(orphanOverlays.length)qaWarnings.push(`<li><strong>${orphanOverlays.length} pad overlay target${orphanOverlays.length===1?' has':'s have'} no matching component/pin record.</strong> They are retained in the copper highlight but cannot appear as identified endpoints in the connected-pad list.</li>`);
 const extraGroundOverlays=QA_DATA.extraGroundOverlayIdsByLine[effectiveLine]||[];
 if(extraGroundOverlays.length)qaWarnings.push(`<li><strong>${extraGroundOverlays.length} additional ground overlay target${extraGroundOverlays.length===1?' has':'s have'} no matching ground pin record.</strong> They remain visible as part of the source artwork.</li>`);
 const conflicts=QA_DATA.sharedGeometryConflictsByLine[effectiveLine]||[];
 for(const conflict of conflicts){
  const otherLines=conflict.lineIds.filter(x=>x!==effectiveLine);
  qaWarnings.push(`<li><strong>Conflicting source mapping.</strong> One copper object is also assigned to ${esc(otherLines.join(', '))}. The original assignment has been preserved pending verification.</li>`);
 }
 const warningHtml=qaWarnings.length?`<div class="trace-qa-warning"><strong>Source-data note for this connection</strong><ul>${qaWarnings.join('')}</ul><a href="data-quality.html#line-${encodeURIComponent(effectiveLine)}" target="A600DataQuality">View details in data quality report</a></div>`:'';
 const source=row?`${row._NAME}${selectedPin.number?' · pin '+selectedPin.number:''}`:'Search result';
 const part=row?row._PARTVALUE:'';
 if(mode==='lock')$('clearTrace').disabled=false;
 $('selectedInfo').innerHTML=`<div class="hint">${displayFunction?'PIN FUNCTION / DESIGNATION':'PCB SIGNAL'}</div><div class="signal-name">${esc(displayFunction||net)}</div><div class="net-id">PCB net: <strong>${esc(net)}</strong> · ${esc(effectiveLine)}</div><p class="pin-summary">${esc(source)}${part?' · '+esc(part):''}${selectedPin.function?' · pin function: '+esc(selectedPin.function):''}</p><div>${[...new Set(visiblePads.map(p=>p._LAYER))].map(x=>`<span class="pill">${esc(x)}</span>`).join('')}<span class="pill">${visiblePads.length} connected component pads</span><span class="pill">${vias.length} vias</span></div><p class="hint">The pin function comes from the database's pin designation field; the PCB net identifier is shown separately.</p>${pinFunctionNote?`<p class="hint">${esc(pinFunctionNote)}</p>`:''}${warningHtml}`;
 if(visiblePads.length){
  const sorted=[...visiblePads].sort((a,b)=>a._LAYER.localeCompare(b._LAYER)||a._NAME.localeCompare(b._NAME)||a._PININFO.localeCompare(b._PININFO));
  $('connectedPads').innerHTML=`<div class="tablewrap"><table><thead><tr><th>Layer</th><th>Location</th><th>Part / Value</th><th>Pin</th></tr></thead><tbody>${sorted.map(p=>`<tr data-dot="${esc(p._DOT)}"><td>${esc(p._LAYER)}</td><td><strong>${esc(p._NAME)}</strong></td><td>${esc(p._PARTVALUE)}</td><td>${esc(p._PININFO)}</td></tr>`).join('')}</tbody></table></div>`;
  $('connectedPads').querySelectorAll('tr[data-dot]').forEach(tr=>tr.addEventListener('click',()=>selectDot(tr.dataset.dot,true)));
 }else $('connectedPads').innerHTML='<span class="muted">No component pads are listed on this connection.</span>';
 if(mode==='lock'){lockedInfoHtml=$('selectedInfo').innerHTML;lockedPadsHtml=$('connectedPads').innerHTML;}
 if(center&&clickedDot)centerOnSvgElement(clickedDot,9);
}
function canonicalLineId(lineId){return lineId==='LINE129'?'LINE1':lineId;}
function isLockedNet(lineId){return !!selectedLine&&canonicalLineId(lineId)===selectedLine;}
function selectDot(dot,center=false){clearHover();const row=DOT_MAP.get(dot);if(!row){$('selectedInfo').innerHTML=`<strong>No pin record</strong><p>${esc(dot)}</p>`;return}
 // Clicking any pad already included in the locked highlight toggles that
 // selection off. This also covers every endpoint on the same selected net.
 if(selectedElementIds.has(dot)||isLockedNet(row._LINE)){clearTrace();return;}
 const targetLayer=row._LAYER==='BOT'?'BOT':'TOP';if(targetLayer!==side)setSide(targetLayer);
 traceLine(row._LINE,dot,center);
}
function selectSvgTrack(id){clearHover();const line=ELEMENT_TO_LINE.get(id);
 // Every copper/flash object in a selected net is recorded in
 // selectedElementIds, so clicking any highlighted segment clears the lock.
 // The line comparison is retained as a fallback for shared/mapped geometry.
 if(selectedElementIds.has(id)||isLockedNet(line)){clearTrace();return;}
 if(line)traceLine(line,null,false,'lock');
}
function sizeSearchResults(){const box=$('searchResults');if(!box||!box.childElementCount)return;const top=box.getBoundingClientRect().top;const available=Math.max(80,window.innerHeight-top-12);box.style.maxHeight=`${available}px`;}
function showSearchResults(query){const q=query.trim().toLowerCase();const box=$('searchResults');if(!q){box.innerHTML='';box.style.maxHeight='';return}
 const found=[];for(const r of FULL_SET){const fields=[r._NAME,r._PARTVALUE,r._PININFO,r._SIGNAL,r.SIGNAL_LINE,r._LINE].join(' ').toLowerCase();if(fields.includes(q))found.push(r);}
 if(!found.length){box.innerHTML='<div class="hint">No matching pad, component or signal.</div>';sizeSearchResults();return}
 box.innerHTML=found.map(r=>{const p=getPinParts(r._PININFO);const fn=p.function?` · ${p.function}`:'';return `<button class="result" data-dot="${esc(r._DOT)}"><strong>${esc(r._NAME)}</strong> · ${esc(r._LAYER)} · pin ${esc(p.number||'—')}<small>${esc(r._PARTVALUE)}${esc(fn)} · ${esc(signalName(r))}</small></button>`}).join('');
 sizeSearchResults();
 box.querySelectorAll('button[data-dot]').forEach(b=>b.addEventListener('click',()=>selectDot(b.dataset.dot,true)));
}
function loadSvg(){
 $('svgHost').innerHTML=SVG_MARKUP;
 svg=$('svgHost').querySelector('svg');
 svg.id='pcbSvg';svg.removeAttribute('style');svg.setAttribute('width','100%');svg.setAttribute('height','100%');svg.setAttribute('viewBox','0 0 2721.6 1686');svg.setAttribute('preserveAspectRatio','xMidYMid meet');svg.style.backgroundColor='#000';
 // The backdrop outside the board is black regardless of PCB palette.
 setSide('TOP');applyTheme('green');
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
  if(id==='pcbSvg'||id==='pcb_board'||id===''){clearTrace();}
 });
 // Pads are the only hover triggers. Hovering a clickable component/connector
 // pad temporarily previews its complete net; hovering the copper artwork itself
 // does nothing. Moving off the pad clears that preview and restores any locked net.
 svg.addEventListener('pointermove',ev=>{
  if(drag?.moved)return;
  let t=ev.target;while(t&&t!==svg&&!t.id)t=t.parentNode;
  const id=t?.id||'';
  const padId=id.startsWith('click_')&&DOT_MAP.has(id)?id:null;
  if(hoverPad?.id===padId)return;
  if(hoverPad||hoverElements.length)clearHover();
  if(padId&&padId!==selectedDot){
   const row=DOT_MAP.get(padId);
   if(row){hoverPad=t;hoverPad.classList.add('pad-hover');traceLine(row._LINE,padId,false,'hover');}
  }
 });
 svg.addEventListener('pointerleave',()=>clearHover());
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
 $('fit').onclick=fitBoard;$('zoomIn').onclick=()=>zoom(.8);$('zoomOut').onclick=()=>zoom(1.25);$('clearTrace').onclick=clearTrace;
 $('front').onclick=()=>setSide('TOP');$('back').onclick=()=>setSide('BOT');
 $('pcbColour').onchange=e=>applyTheme(e.target.value);
 $('panelCollapse').onclick=()=>document.querySelector('main').classList.add('panel-collapsed');
 $('panelExpand').onclick=()=>document.querySelector('main').classList.remove('panel-collapsed');
 const toolbar=$('toolbar'),toolbarToggle=$('toolbarToggle');
 const setToolbarCollapsed=collapsed=>{document.body.classList.toggle('toolbar-collapsed',collapsed);toolbarToggle.textContent=collapsed?'⌄':'⌃';toolbarToggle.title=collapsed?'Expand top toolbar':'Collapse top toolbar';toolbarToggle.setAttribute('aria-label',toolbarToggle.title);toolbarToggle.setAttribute('aria-expanded',String(!collapsed));if(!collapsed)sizeSearchResults();};
 toolbarToggle.onclick=()=>setToolbarCollapsed(!document.body.classList.contains('toolbar-collapsed'));
 window.addEventListener('resize',sizeSearchResults);
 let resizing=false;const grip=$('panelResize');grip.addEventListener('pointerdown',e=>{resizing=true;grip.setPointerCapture(e.pointerId);e.preventDefault();});grip.addEventListener('pointermove',e=>{if(!resizing)return;const main=document.querySelector('main'),r=main.getBoundingClientRect();const w=Math.max(270,Math.min(650,r.right-e.clientX));main.style.setProperty('--panel-width',w+'px');});grip.addEventListener('pointerup',()=>resizing=false);grip.addEventListener('pointercancel',()=>resizing=false);
 $('search').addEventListener('input',e=>showSearchResults(e.target.value));$('search').addEventListener('keydown',e=>{if(e.key==='Escape'){$('search').value='';$('searchResults').innerHTML='';}});
 // Start with the full board unselected; users can click pads or search for a reference/signal.
}
init();
