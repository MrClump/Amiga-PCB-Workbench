// Amiga 500 Rev 8A adapter; A500 source conventions remain board-specific.
(function(){
 const manifest={
  id:'a500-rev8a',name:'Amiga 500',revision:'Rev 8A',
  title:'Amiga PCB Workbench — Amiga 500 Rev 8A',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 500 Rev 8A PCB',versionLabel:'A500 REV 8A',
  // The board's edge, joined up from the source's 14 corner marks (class "marks" in layer_all), for the board
  // colour only. The artwork is not clipped to it: the square mounting pads MT1, MT2, MT4 and MT5 overlap it.
  boardEdge:'M49.5 50 H2930.5 V1378.5 H1795.5 V2091 H49.5 V1852 H163.7 V1762.5 H49.5 V883.5 H163.7 V791 H49.5 Z',
  // The fit view is that edge's bounding box plus 10 units, and 40 below, where MT1 and MT2 stick out 36 (issue #313).
  viewBox:{x:39.5,y:40,width:2901,height:2091},viewBoxRevision:2,
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_all:true,layer_XRT:true,layer_XRB:false,layer_CPT:true,layer_CPB:false,layer_CLT:true,layer_CLB:false}},
   BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_all:true,layer_XRT:false,layer_XRB:true,layer_CPT:false,layer_CPB:true,layer_CLT:false,layer_CLB:true}}
  },
  themes:['green','black','white']
 };
 // Pads that the source records on a net other than that of their copper (issue #364). The source records are not changed.
 const corrections=new Map(QA_DATA.padCorrections.map(c=>[c.padId,c]));
 const pads=FULL_SET.map(r=>{
  const fix=corrections.get(r._DOT);
  return {id:r._DOT,traceId:fix?fix.viewerTrace:r._LINE,sourceTraceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:fix?fix.net:r._SIGNAL,signalLabel:fix?fix.net:r.SIGNAL_LINE};
 });
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 const traces=LINE_DATA;
 const isGroundLine=id=>id==='LINE1';
 const canonicalTraceId=id=>id;
 const relatedTraceIds=id=>[id];
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'';
 // P1A pins 9 and 11 and P1B pin 20 (issue #321). The builder lists them, and the other pins it adds, in QA_DATA.addedFromArtwork.
 const isUnconnectedTrace=id=>String(id).startsWith('NULL_PAD:');
 const unconnectedTraceLabel=()=>'No track, via or hole in the artwork';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':good(row&&row.signalLabel)||good(row&&row.signal)||'Unlabelled source net';
 function traceWarnings(id,relatedIds){
  if(isUnconnectedTrace(id))return ['<li><strong>Not connected (N/C).</strong> No track or via joins this pin, and it has no hole. The source lists its finger on GROUND, but nothing joins the two.</li>'];
  const qa=QA_DATA,out=[];
  for(const c of qa.padCorrections)if(c.viewerTrace===id)out.push('<li><strong>'+c.component+' pin '+c.pin+' is recorded on '+c.sourceSignal+' ('+c.sourceLine+') in the source.</strong> Its copper belongs to '+c.net+', so it is shown on '+c.net+'. Locator2 agrees.</li>');
  const missing=qa.missingSvgPadIdsByLine[id]||[];
  if(missing.length)out.push('<li><strong>'+missing.length+' source pad record(s) have no matching SVG element.</strong> Their source records are retained; no replacement geometry is inferred.</li>');
  const shared=qa.sharedGeometryConflictsByLine[id]||[];
  if(shared.length)out.push('<li><strong>'+shared.length+' geometry ID(s) are shared by multiple source lines.</strong> The source mapping is preserved and the lines are not merged.</li>');
  if(qa.noCopperGeometryByLine[id])out.push('<li><strong>No top- or bottom-copper strokes are recorded for this line.</strong> This source limitation does not establish a physical open circuit.</li>');
  const invalid=qa.missingGeometryReferences.filter(item=>item.lineId===id);
  if(invalid.length)out.push('<li><strong>'+invalid.length+' source geometry reference(s) are absent from the SVG and omitted from generated geometry.</strong> See the A500 QA data.</li>');
  const duplicate=qa.duplicateGeometryReferences.filter(item=>item.lineId===id);
  if(duplicate.length)out.push('<li><strong>Duplicate source geometry references were deduplicated in the generated package.</strong> See the A500 QA data.</li>');
  return out;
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
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings:(...args)=>[...rgbNote(args[0]),...traceWarnings(...args)]};
 // Built-in circuits, written by scripts/built_in_circuits.py: change them there.
 {
  const CIRCUITS=[{"name":"_RESET","pins":["U42 2","U42 6","U42 3","Q711 2","Q711 3","U5 5","U5 41","U5 42","U37 11","U37 8"]},{"name":"Clocks","pins":["X1 3","U33 13","U33 12","U2 34","U1 15","U4 35","U4 34","U4 36","U3 29"]},{"name":"RED","pins":["HY1 7","CN9 3"]},{"name":"GREEN","pins":["HY1 12","CN9 4"]},{"name":"BLUE","pins":["HY1 17","CN9 5"]},{"name":"_HSYNC","pins":["U2 81","CN9 11"]},{"name":"_VSYNC","pins":["U2 79","CN9 12"]},{"name":"_CSYNC","pins":["U2 80","U41 12","RP403 10","CN9 10"]},{"name":"Keyboard","pins":["CN13 1","U7 40","CN13 2","U7 39","CN13 3"]},{"name":"Audio left","pins":["U3 31","U14 13","U14 14","C322 1","U14 3","U14 1","R324 1","E302 1","CN4 1","U7 3"]},{"name":"Audio right","pins":["U3 30","U14 9","U14 8","C332 1","U14 5","U14 7","R334 1","E303 1","CN3 1","U7 3"]}];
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
  const PROBE_POINTS={"ground":["MT1","MT2","MT4","MT5","MT6","MT7"],"supply":["LF1",7,"CN8"]};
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
