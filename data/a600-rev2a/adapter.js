const PAD_LINE_INTEGRITY = {"aliases":{"LINE129":"LINE1"},"nullCopperLines":[]};
// Amiga 600 Rev 2A adapter. This is the only layer that knows the source archive's schema and exceptions.
// A different motherboard supplies its own manifest, source data and adapter implementing this contract.
(function(){
 const manifest={
  id:'a600-rev2a', name:'Amiga 600', revision:'Rev 2A', title:'Amiga PCB Workbench — Amiga 600 Rev 2A', headerTitle:'Amiga PCB Workbench', headerSubtitle:'', boardAriaLabel:'Amiga 600 Rev 2A PCB', versionLabel:'A600 REV 2A',
  // The fit view is the outline's bounding box plus 10 units (issue #313).
  viewBox:{x:40,y:98.8,width:2516,height:1547.2}, viewBoxRevision:3, viewportClip:{d:'M50 1636 L50 108.8 L2546 108.8 L2546 786 L2522.4 786 L2522.4 1344.8 L2227.2 1344.8 L2227.2 1053.6 L1911.88 1053.6 L1911.88 1124.4 L1503.28 1124.4 L1503.28 1053.6 L1345.4 1053.6 L1345.4 1636 L50 1636 Z',margin:50}, defaultSide:'TOP', defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view', runtimeId:'pcbSvg', outlineId:'pcb_board', padIdPrefix:'click_'},
  sides:{TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_CLT:true,layer_CLB:false,layer_CPT:true,layer_CPB:false,layer_all:true}},BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_CLT:false,layer_CLB:true,layer_CPT:false,layer_CPB:true,layer_all:true}}},
  themes:['green','black','white'], dataQualityReport:{script:'js/data-quality/data-quality-a600-rev2a.js',title:'A600 Rev 2A — Data Quality Report',subtitle:'Source-database exceptions and application-side corrections'}
 };
 const geometryMap={topCopper:'LINETOP',bottomCopper:'LINEBOT',bottomFlash:'flash_BOT',topFlash:'flash_TOP',topSolderMask:'flash_SMT',bottomSolderMask:'flash_SMB',topPadOverlay:'CPT',bottomPadOverlay:'CPB',topPadTargets:'PAD_TOP',bottomPadTargets:'PAD_BOT'};
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||c.PARTVALUE||''}));
 const traces=Object.fromEntries(Object.entries(LINE_DATA).map(([id,line])=>[id,Object.fromEntries(Object.entries(geometryMap).map(([canonical,source])=>[canonical,line[source]||[]]))]));
 const traceAliases={LINE129:'LINE1'};
 const traceCompanions={LINE1:['LINE1','LINE129']};
 const isGroundLine=id=>id==='LINE1'||id==='LINE129';
 function canonicalTraceId(id){return traceAliases[id]||id;}
 function relatedTraceIds(id){const canonical=canonicalTraceId(id);return traceCompanions[canonical]||[canonical];}
 function signalName(row){if(row&&isGroundLine(row.traceId))return 'GROUND';const good=v=>v&&v!=='null'&&v!=='-'?v:'';return good(row?.signalLabel)||good(row?.signal)||'Unlabelled net';}
 // Source-derived text is escaped before it joins the warning HTML (issue #129).
 const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 function traceWarnings(lineId,relatedIds){
  const qa=QA_DATA, warnings=[];
  const unpaired=relatedIds.flatMap(id=>qa.unpairedViasByLine[id]||[]);
  const unique=[...new Map(unpaired.map(v=>[v.id,v])).values()];
  if(unique.length)warnings.push(`<li><strong>${unique.length} via record${unique.length===1?'':'s'} represented on one copper layer only.</strong> This is a source-data omission; it does not establish a physical open circuit.</li>`);
  if(qa.singlePadNoGeometryByLine[lineId]&&!qa.aceConfirmedNoRouteByLine?.[lineId])warnings.push('<li><strong>No routed copper strokes are recorded for this single-pad net.</strong> This may be an intentional no-connect, or route geometry may be absent from the source data.</li>');
  const orphan=qa.orphanPadArrayIdsByLine[lineId]||[];
  if(orphan.length)warnings.push(`<li><strong>${orphan.length} pad overlay target${orphan.length===1?' has':'s have'} no matching component/pin record.</strong> They are retained in the copper highlight but cannot appear as identified endpoints in the connected-pad list.</li>`);
  const extra=qa.extraGroundOverlayIdsByLine[lineId]||[];
  if(extra.length)warnings.push(`<li><strong>${extra.length} additional ground overlay target${extra.length===1?' has':'s have'} no matching ground pin record.</strong> They remain visible as part of the source artwork.</li>`);
  for(const conflict of (qa.sharedGeometryConflictsByLine[lineId]||[])){
   const other=conflict.lineIds.filter(x=>x!==lineId);
   warnings.push(`<li><strong>Conflicting source mapping.</strong> One copper object is also assigned to ${other.map(esc).join(', ')}. The original assignment has been preserved pending verification.</li>`);
  }
  return warnings;
 }
 // CN9 is the RGB video port. The source numbers its pins but does not name them; the names,
 // in pin order from 1, are recorded in docs/provenance/RGB_VIDEO_PORT.md.
 const RGB_PINS=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND','-12V','+12V','+5V'];
 const sourceName=v=>!!v&&!['null','-','unknown'].includes(v)&&!/^N\$/.test(v);
 const namedNets=new Set(pads.filter(p=>sourceName(p.signalLabel)||sourceName(p.signal)).map(p=>p.traceId)),rgbNets=new Map();
 for(const p of pads){
  const pin=p.name==='CN9'&&String(p.pinInfo).match(/^((?:pin)?(\d+))(?!\d)/),name=pin&&RGB_PINS[pin[2]-1];
  if(!name)continue;
  p.pinInfo=pin[1]+' ('+name+')';
  if(!isGroundLine(p.traceId)&&!namedNets.has(p.traceId))rgbNets.set(p.traceId,name);
 }
 for(const p of pads){const name=rgbNets.get(p.traceId);if(name)p.signal=p.signalLabel=name;}
 const rgbNote=id=>rgbNets.has(id)?['<li><strong>The source does not name this connection.</strong> The name is that of the RGB video port pin it reaches.</li>']:[];
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,
  canonicalTraceId,relatedTraceIds,isGroundLine,signalName,traceWarnings:(...args)=>[...rgbNote(args[0]),...traceWarnings(...args)]};
 // Built-in circuits, written by scripts/built_in_circuits.py: change them there.
 {
  const CIRCUITS=[{"name":"_RESET","pins":["U14 2","U14 6","U14 3","Q511 1","U5 63","U5 40","U5 39","U32 3"]},{"name":"Clocks","pins":["X1 3","U25 13","U25 12","U2 34","U5 22","U1 15","U4 38","U4 37","U4 39","U3 32","U26 2","U34 1"]},{"name":"RED","pins":["U12 23","Q231 1","Q231 2","R234A 2","CN9 3"]},{"name":"GREEN","pins":["U12 22","Q232 1","Q232 2","R234B 2","CN9 4"]},{"name":"BLUE","pins":["U12 21","Q233 1","Q233 2","R234C 2","CN9 5"]},{"name":"_HSYNC","pins":["U2 81","CN9 11"]},{"name":"_VSYNC","pins":["U2 79","CN9 12"]},{"name":"_CSYNC","pins":["U2 80","U32 5","CN9 10"]},{"name":"Keyboard","pins":["U7 44","U7 43","U5 63"]},{"name":"Audio left","pins":["U3 34","U15 14","C322 1","U15 3","U15 1","R324 1","E321R 1","E321R 2","CN4 2","CN3 1","U7 3"]},{"name":"Audio right","pins":["U3 33","U15 8","C332 1","U15 5","U15 7","R334 1","E331R 1","E331R 2","CN3 2","CN4 1","U7 3"]}];
  const board=window.PCB_BOARD,number=p=>String(p.pinInfo).match(/^\s*(?:pin\s*)?(\d+)(?!\d)/i)?.[1];
  // A pin that goes through the board has a pad on each side: the top one is used. A pad to which the source gives no
  // pin number is found by its part and net.
  const at=new Map();
  for(const layer of ['TOP','BOT'])for(const p of board.pads)if(p.layer===layer){
   const key=p.name+' '+(number(p)??board.canonicalTraceId(p.traceId));if(!at.has(key))at.set(key,p.id);
  }
  board.builtInCircuits=CIRCUITS.map(({name,pins})=>({name,pads:pins.map(pin=>at.get(pin)).filter(Boolean)}));
 }
 // Probe points for continuity tests, written by scripts/probe_points.py: change them there.
 {
  const PROBE_POINTS={"ground":["MT5","MT6","MT7","#4137"],"supply":["LF1",7,"CN8"]};
  const board=window.PCB_BOARD,outer=board.pads.filter(p=>p.layer==='TOP'||p.layer==='BOT'),net=list=>list.length?board.canonicalTraceId(list[0].traceId):null;
  const ground=outer.filter(p=>PROBE_POINTS.ground.includes(p.name==='Via'?p.value:p.name)),[part,pin,from]=PROBE_POINTS.supply;
  const supply=outer.filter(p=>p.name===part&&Number(String(p.pinInfo).match(/^\s*(?:pin\s*)?(\d+)(?!\d)/i)?.[1])===pin),joined=PROBE_POINTS.joined;
  const ids=list=>list.map(p=>p.id);
  // Points that are verified from the start have verified:true. Any other is a power input that a held pad is proved back to.
  board.probePoints=[{net:net(ground),pads:ids(ground),verified:true},{net:net(supply),pads:ids(supply),from:from||null}];
  if(joined)board.probePoints.push({net:joined.net,pads:ids(ground),verified:true,through:joined.through});
  // Whether a probe is easy to hold on a pad: true for a mounting hole, or a capacitor or resistor with two ends;
  // 'tested' for a via or a bead, which is offered only once it has passed a test; and false for anything else.
  board.easyToHold=({name,value})=>{
   const type=String(value||''),what=type+' '+name;
   if(name==='Via'||/^FB/.test(name)||/^FB\b|bead/i.test(type))return 'tested';
   return !/pack|vari|filter/i.test(what)&&!/^(RP|RN)/.test(name)&&(/capacitor|electrolytic|resistor|mounting ?hole/i.test(what)||/^(C|CE|EC|XC|R)\d/.test(name));
  };
 }
 // Port pin names, written by scripts/port_pins.py: change them there. Sources: docs/provenance/PORT_PINS.md.
 {
  const PORT_PINS={
   "CN7":["_STROBE","D0","D1","D2","D3","D4","D5","D6","D7","_ACK","BUSY","POUT","SEL","+5V","NC","_RESET","GND","GND","GND","GND","GND","GND","GND","GND","GND"],
   "CN6":["SHIELD","TXD","RXD","RTS","CTS","DSR","GND","CD","+12V","-12V","AUDO","NC","NC","NC","NC","NC","NC","AUDI","NC","DTR","NC","RI","NC","NC","NC"],
   "CN5":["_RDY","_DKRD","GND","GND","GND","GND","GND","_MTRXD","_SEL2","_DRES","_CHNG","+5V","_SIDE","_WPRO","_TK0","_DKWE","_DKWD","_STEP","DIR","_SEL3","_SEL1","_INDEX","+12V"],
   "CN1":["_FORWARD","_BACK","_LEFT","_RIGHT","POTX","_FIRE","+5V","GND","POTY"],
   "CN2":["_FORWARD","_BACK","_LEFT","_RIGHT","POTX","_FIRE","+5V","GND","POTY"]
  };
  const LABELS_DIFFER=[];
  const board=window.PCB_BOARD,{canonicalTraceId:net,isGroundLine:ground,traceWarnings:warnings}=board;
  // A blank or generated name says nothing about the signal, so the connection takes the name of its port pin.
  const named=v=>!!v&&!['null','-',',','unknown'].includes(v)&&!/^(N\$|Net-\(|unconnected-\()/.test(v);
  const namedNets=new Set(board.pads.filter(p=>named(p.signalLabel)||named(p.signal)).map(p=>net(p.traceId))),portNets=new Map(),notes=new Map();
  for(const p of board.pads){
   const pin=PORT_PINS[p.name]&&String(p.pinInfo).match(/^((?:pin)?(\d+))(?!\d)/),name=pin&&PORT_PINS[p.name][pin[2]-1];
   if(!name)continue;
   p.pinInfo=pin[1]+' ('+name+')';
   const id=net(p.traceId),differs=LABELS_DIFFER.find(d=>d[0]===p.name&&d[1]===+pin[2]);
   if(differs)notes.set(id,'<li><strong>The source names this connection '+differs[2]+', but '+p.name+' pin '+pin[2]+' is '+name+' in the standard pinout.</strong> '+differs[3]+'</li>');
   if(name==='NC'||namedNets.has(id)||ground(id)||board.isUnconnectedTrace?.(id))continue;
   portNets.set(id,name);
   notes.set(id,'<li><strong>The source does not name this connection.</strong> The name is that of the port pin it reaches, '+p.name+' pin '+pin[2]+'.</li>');
  }
  for(const p of board.pads){const name=portNets.get(net(p.traceId));if(name)p.signal=p.signalLabel=name;}
  board.traceWarnings=(...args)=>{const note=notes.get(net(args[0]));return note?[note,...warnings(...args)]:warnings(...args);};
 }
})();
