// Amiga 2000 Remake Rev 1.7 adapter (Floppie209's re-trace of the Commodore B2000 Rev 6.2; internal ID a2000-rev6a is historical).
// A2000 source conventions remain board-specific.
(function(){
 const manifest={
  id:'a2000-rev6a',name:'Amiga 2000 Remake',revision:'Rev 1.7',
  title:'Amiga PCB Workbench — Amiga 2000 Remake Rev 1.7',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 2000 Remake Rev 1.7 PCB',versionLabel:'A2000 REMAKE REV 1.7',
  viewBox:{x:89.6,y:36.384,width:3158,height:2626.85},viewBoxRevision:3,
  viewportClip:{d:'M1234.5 46.434 L3237.6 46.434 L3237.6 2653.234 L99.6 2653.234 L99.6 170.834 L1234.20152 170.834 L1234.20152 46.384 Z',margin:10},
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_all:true,layer_XRT:true,layer_XRB:false,layer_CPT:true,layer_CPB:false,layer_CLT:true,layer_CLB:false}},
   BOT:{button:'back',label:'Bottom',mirrored:true,groups:{layer_top:false,layer_bot:true,layer_all:true,layer_XRT:false,layer_XRB:true,layer_CPT:false,layer_CPB:true,layer_CLT:false,layer_CLB:true}}
  },
  themes:['green','black','white'],
  dataQualityReport:{script:'js/data-quality/data-quality-a2000-rev6a.js',title:'Amiga 2000 Remake Rev 1.7 — Data Quality Report',subtitle:'Source database coverage and import diagnostics'}
 };
 const NO_LINE='NO_LINE:';
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:r._LINE?r._LINE:NO_LINE+r._DOT,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 const traces=LINE_DATA;
 const isGroundLine=id=>id==='LINE1';
 const isUnconnectedTrace=id=>String(id).startsWith(NO_LINE);
 const unconnectedTraceLabel=()=>'No LINE record · isolated endpoint';
 const canonicalTraceId=id=>id;
 const relatedTraceIds=id=>[id];
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'&&!/click_(TOP|BOT)_|[0-9a-f]{32}/.test(s)?s:'';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':good(row&&row.signalLabel)||good(row&&row.signal)||(row&&isUnconnectedTrace(row.traceId)?'No source net':'Unlabelled source net');
 function traceWarnings(id){
  const qa=QA_DATA,out=[];
  if(isUnconnectedTrace(id)){out.push('<li><strong>This pad has no LINE (net) record in the source.</strong> It is shown as an isolated endpoint; no connection is inferred.</li>');return out;}
  const shared=qa.sharedGeometryConflictsByLine[id]||[];
  if(shared.length)out.push('<li><strong>'+shared.length+' geometry ID(s) are shared with other source lines.</strong> The source mapping is preserved and the lines are not merged.</li>');
  const missing=qa.missingGeometryReferences.filter(x=>x.lineId===id);
  if(missing.length)out.push('<li><strong>'+missing.length+' source geometry reference(s) are absent from the SVG and omitted.</strong> See the A2000 QA data.</li>');
  const malformed=qa.malformedSvgPathsByLine[id]||[];
  if(malformed.length)out.push('<li><strong>'+malformed.length+' copper path(s) on this line have malformed source path data.</strong> Browsers draw them only up to the error; the source data is preserved unchanged.</li>');
  if(qa.noCopperGeometryByLine[id])out.push('<li><strong>No top- or bottom-copper strokes are recorded for this line.</strong> This source limitation does not establish a physical open circuit.</li>');
  return out;
 }
 // CN202 is the RGB video port. The source numbers its pins but does not name them; the names,
 // in pin order from 1, are recorded in docs/provenance/RGB_VIDEO_PORT.md.
 const RGB_PINS=['_XCLK','_XCLKEN','RED','GREEN','BLUE','DI','DB','DG','DR','_CSYNC','_HSYNC','_VSYNC','GNDRTN','_ZD','_C1','GND','GND','GND','GND','GND','-5V','+12V','+5V'];
 const sourceName=v=>!!v&&!['null','-','unknown'].includes(v)&&!/^N\$/.test(v);
 const namedNets=new Set(pads.filter(p=>sourceName(p.signalLabel)||sourceName(p.signal)).map(p=>p.traceId)),rgbNets=new Map();
 for(const p of pads){
  const pin=p.name==='CN202'&&String(p.pinInfo).match(/^((?:pin)?(\d+))(?!\d)/),name=pin&&RGB_PINS[pin[2]-1];
  if(!name)continue;
  p.pinInfo=pin[1]+' ('+name+')';
  if(!isGroundLine(p.traceId)&&!namedNets.has(p.traceId))rgbNets.set(p.traceId,name);
 }
 for(const p of pads){const name=rgbNets.get(p.traceId);if(name)p.signal=p.signalLabel=name;}
 const rgbNote=id=>rgbNets.has(id)?['<li><strong>The source does not name this connection.</strong> The name is that of the RGB video port pin it reaches.</li>']:[];
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,unconnectedTraceLabel,signalName,traceWarnings:(...args)=>[...rgbNote(args[0]),...traceWarnings(...args)]};
 // Built-in circuits, written by scripts/built_in_circuits.py: change them there.
 {
  const CIRCUITS=[{"name":"_RESET","pins":["U805 6","U805 1","U805 2","U805 7","U805 11","U805 13","U805 14","U102 41","U102 42","U607 3","U607 11","U607 6"]},{"name":"Clocks","pins":["X1 3","U100 15","U201 34","U101 40","U101 39"]},{"name":"RED","pins":["HY200 11"]},{"name":"GREEN","pins":["HY200 16"]},{"name":"BLUE","pins":["HY200 21"]},{"name":"_HSYNC","pins":["U101 81"]},{"name":"_VSYNC","pins":["U101 79"]},{"name":"_CSYNC","pins":["U101 80","HY200 22"]},{"name":"Keyboard","pins":["CN300 3","CN300 2","U102 5"]},{"name":"Audio left","pins":["U200 31","U204 14","C241 1","U204 3","U204 1","R243 2","R244 1","U300 3"]},{"name":"Audio right","pins":["U200 30","U204 8","C231 1","U204 5","U204 7","R233 1","CN203 4","U300 3"]}];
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
  const PROBE_POINTS={"ground":["#0994","#0169","#0120"],"supply":["CN400",2]};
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
   "CN301":["_STROBE","D0","D1","D2","D3","D4","D5","D6","D7","_ACK","BUSY","POUT","SEL","+5V","NC","_RESET","GND","GND","GND","GND","GND","GND","GND","GND","GND"],
   "CN305":["SHIELD","TXD","RXD","RTS","CTS","DSR","GND","CD","+12V","-12V","AUDO","NC","NC","NC","NC","NC","NC","AUDI","NC","DTR","NC","RI","NC","NC","NC"],
   "CN302":["_RDY","_DKRD","GND","GND","GND","GND","GND","_MTRXD","_SEL3","_DRES","_CHNG","+5V","_SIDE","_WPRO","_TK0","_DKWE","_DKWD","_STEP","DIR","NC","_SEL2","_INDEX","+12V"],
   "CN201":["_FORWARD","_BACK","_LEFT","_RIGHT","POTX","_FIRE","+5V","GND","POTY"],
   "CN200":["_FORWARD","_BACK","_LEFT","_RIGHT","POTX","_FIRE","+5V","GND","POTY"]
  };
  const LABELS_DIFFER=[["CN301",10,"_BUSRST","Which is right is not known."],["CN302",16,"DKWDB","The labels DKWDB and DKWEB look swapped in the source: the chips that the pins reach agree with the standard pinout."],["CN302",17,"DKWEB","The labels DKWDB and DKWEB look swapped in the source: the chips that the pins reach agree with the standard pinout."]];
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
