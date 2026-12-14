// A1200 Rev 1D.1 adapter; source conventions stay in this board package.
(function(){
 const manifest={
  id:'a1200-rev1d1',name:'Amiga 1200',revision:'Rev 1D.1',
  title:'Amiga PCB Prowler OTG — Amiga 1200 Rev 1D.1',
  headerTitle:'Amiga PCB Prowler OTG',headerSubtitle:'',
  boardAriaLabel:'Amiga 1200 Rev 1D.1 PCB',versionLabel:'A1200 REV 1D.1',
  // Mask artwork to the PCB perimeter with a 50-unit allowance around the edge.
  viewBox:{x:0,y:58.8,width:3153.4,height:1540},viewBoxRevision:4,viewportClip:{d:'M50 108.8 H3103 V904.4 H2550 V697.2 H1984 V769 H2054 V1531.4 H1984 V1548.8 H50 Z',margin:50},defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  // P1 is omitted from the upstream FULL_SET / COMPONENT tables. Its 150
  // contacts are represented by horizontal copper paths at this fixed pitch.
  hoverablePadGeometry:{x1:1984,x2:2054,yFirst:762.4,yLast:1522.4,pitch:10,tolerance:0.05},
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_CLT:true,layer_CLB:false,layer_CPT:true,layer_CPB:false,layer_all:true}},
   BOT:{button:'back',label:'Bottom',groups:{layer_top:false,layer_bot:true,layer_CLT:false,layer_CLB:true,layer_CPT:false,layer_CPB:true,layer_all:true}}
  },
  themes:['green','black','white'],dataQualityPage:'data-quality-a1200-rev1d1.html',reportTarget:'A1200DataQuality'
 };
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 const traces=LINE_DATA;
 const isGroundLine=id=>id==='LINE1';
 const canonicalTraceId=id=>id;
 const relatedTraceIds=id=>[id];
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':good(row&&row.signalLabel)||good(row&&row.signal)||'Unlabelled net';
 function traceWarnings(id){
  const qa=QA_DATA,out=[],missing=qa.missingLineRecordsByLine[id];
  if(missing)out.push('<li><strong>No LINE geometry record exists in the source database.</strong> '+missing.length+' pad/via records are retained, but no copper route can be drawn.</li>');
  else if(qa.noCopperGeometryByLine[id])out.push('<li><strong>No top- or bottom-copper strokes are recorded.</strong> This source limitation does not establish a physical open circuit.</li>');
  const orphan=qa.orphanPadArrayIdsByLine[id]||[];
  if(orphan.length)out.push('<li><strong>'+orphan.length+' pad overlay target(s) have no matching FULL_SET pin record.</strong></li>');
  const absent=qa.missingSvgPadIdsByLine[id]||[];
  if(absent.length)out.push('<li><strong>'+absent.length+' pad record(s) have no SVG click target.</strong></li>');
  return out;
 }
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,signalName,traceWarnings};
})();
