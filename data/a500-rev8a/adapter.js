// Amiga 500 Rev 8A adapter; A500 source conventions remain board-specific.
const PAD_LINE_INTEGRITY = {"aliases":{},"nullCopperLines":[]};
(function(){
 const manifest={
  id:'a500-rev8a',name:'Amiga 500',revision:'Rev 8A',
  title:'Amiga PCB Workbench — Amiga 500 Rev 8A',
  headerTitle:'Amiga PCB Workbench',headerSubtitle:'',
  boardAriaLabel:'Amiga 500 Rev 8A PCB',versionLabel:'A500 REV 8A',
  viewBox:{x:0,y:0,width:3080.5,height:2170.5},viewBoxRevision:1,
  defaultSide:'TOP',defaultTheme:'green',
  geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],
  selectableGeometryFields:['topCopper','bottomCopper'],
  layerToSide:{TOP:'TOP',BOT:'BOT'},
  svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},
  sides:{
   TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_all:true,layer_XRT:true,layer_XRB:false,layer_CPT:true,layer_CPB:false,layer_CLT:true,layer_CLB:false}},
   BOT:{button:'back',label:'Bottom',groups:{layer_top:false,layer_bot:true,layer_all:true,layer_XRT:false,layer_XRB:true,layer_CPT:false,layer_CPB:true,layer_CLT:false,layer_CLB:true}}
  },
  themes:['green','black','white']
 };
 const pads=FULL_SET.map(r=>({id:r._DOT,traceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE}));
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 const traces=LINE_DATA;
 const isGroundLine=id=>id==='LINE1';
 const canonicalTraceId=id=>id;
 const relatedTraceIds=id=>[id];
 const good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'';
 const signalName=row=>row&&isGroundLine(row.traceId)?'GROUND':good(row&&row.signalLabel)||good(row&&row.signal)||'Unlabelled source net';
 function traceWarnings(id,relatedIds){
  const qa=QA_DATA,out=[];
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
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,signalName,traceWarnings};
})();
