// CD32 Rev 3 adapter; source conventions stay in this board package.
const PAD_LINE_INTEGRITY = {"aliases":{},"nullCopperLines":["LINE0"]};
(function(){
 const manifest={id:'cd32-rev3',name:'CD32',revision:'Rev 3',title:'Amiga PCB Workbench — CD32 Rev 3',headerTitle:'Amiga PCB Workbench',headerSubtitle:'',boardAriaLabel:'CD32 Rev 3 PCB',versionLabel:'CD32 REV 3',viewBox:{x:0,y:0,width:2350.5,height:1380},viewBoxRevision:2,viewportClip:{d:'M50 130 H1190 V248.6 H1263.6 V130 H1758.4 V210 H1773 V130 H2197.8 L2200 248.6 V1287.8 H50 Z',margin:10},defaultSide:'TOP',defaultTheme:'green',geometryFields:['topCopper','bottomCopper','bottomFlash','topFlash','topSolderMask','bottomSolderMask','topPadOverlay','bottomPadOverlay','topPadTargets','bottomPadTargets'],selectableGeometryFields:['topCopper','bottomCopper'],hoverablePadGeometry:{orientation:'vertical',xFirst:1271.46,xLast:2151.46,y1:201.2,y2:131.2,pitch:10,tolerance:0.05},layerToSide:{TOP:'TOP',BOT:'BOT'},svg:{rootId:'pcb_view',runtimeId:'pcbSvg',outlineId:'pcb_board',padIdPrefix:'click_'},sides:{TOP:{button:'front',label:'Top',groups:{layer_top:true,layer_bot:false,layer_all:true,layer_XRT:true,layer_XRB:false,layer_CPT:true,layer_CPB:false,layer_CLT:true,layer_CLB:false}},BOT:{button:'back',label:'Bottom',groups:{layer_top:false,layer_bot:true,layer_all:true,layer_XRT:false,layer_XRB:true,layer_CPT:false,layer_CPB:true,layer_CLT:false,layer_CLB:true}}},themes:['green','black','white'],dataQualityPage:'data-quality-cd32-rev3.html',reportTarget:'CD32Rev3DataQuality'};
 const targetLinesByPad=new Map();
 for(const [lineId,line] of Object.entries(LINE_DATA)){
  if(lineId==='LINE0'||lineId.startsWith('NULL_PAD:'))continue;
  for(const field of ['topPadTargets','bottomPadTargets'])for(const padId of line[field]||[]){
   if(!targetLinesByPad.has(padId))targetLinesByPad.set(padId,new Set());
   targetLinesByPad.get(padId).add(lineId);
  }
 }
 const sourceConflictPadIdsByLine=new Map();
 const pads=FULL_SET.map(r=>{
  let traceId=r._LINE==='LINE0'?'NULL_PAD:'+r._DOT:r._LINE;
  const candidateLines=targetLinesByPad.get(r._DOT);
  if(r._LINE==='LINE0'&&candidateLines?.size===1){
   const candidateLine=[...candidateLines][0],geometry=LINE_DATA[candidateLine];
   if(geometry&&((geometry.topCopper||[]).length+(geometry.bottomCopper||[]).length)>0){
    traceId=candidateLine;
    if(!sourceConflictPadIdsByLine.has(candidateLine))sourceConflictPadIdsByLine.set(candidateLine,[]);
    sourceConflictPadIdsByLine.get(candidateLine).push(r._DOT);
   }
  }
  return {id:r._DOT,traceId,sourceTraceId:r._LINE,name:r._NAME,value:r._PARTVALUE,pinInfo:r._PININFO,layer:r._LAYER,signal:r._SIGNAL,signalLabel:r.SIGNAL_LINE};
 });
 const components=COMPONENTS.map(c=>({id:c.ID,fingerprint:c.FINGER,type:c.COMPONENT,value:c.PART_VALUE||''}));
 const traces=LINE_DATA,isGroundLine=()=>false,isUnconnectedTrace=id=>String(id).startsWith('NULL_PAD:'),canonicalTraceId=id=>id,relatedTraceIds=id=>[id],good=s=>s&&s!=='null'&&s!=='-'&&s!=='unknown'?s:'',signalName=row=>good(row&&row.signalLabel)||good(row&&row.signal)||'Unlabelled source endpoint';
 function traceWarnings(id){
  const out=[],conflicts=sourceConflictPadIdsByLine.get(id)||[];
  if(conflicts.length)out.push('<li><strong>Source assignment conflict.</strong> '+conflicts.length+' pad(s) are listed in this line&#39;s pad-target arrays, but their FULL_SET records assign them to LINE0. The viewer follows the unique LINE target reference for highlighting/navigation only; this does not establish physical continuity.</li>');
  if(isUnconnectedTrace(id))out.push('<li><strong>LINE0 is the source null-copper sentinel.</strong> This pad is isolated; other LINE0 records are not treated as electrically connected.</li>');
  const key=isUnconnectedTrace(id)?'LINE0':id;
  if(QA_DATA.noCopperGeometryByLine[key]&&!isUnconnectedTrace(id))out.push('<li><strong>No top- or bottom-copper strokes are recorded in the source for this line.</strong> This source limitation does not establish a physical open circuit.</li>');
  return out;
 }
 window.PCB_BOARD={manifest,svg:SVG_MARKUP,components,pads,traces,qa:QA_DATA,canonicalTraceId,relatedTraceIds,isGroundLine,isUnconnectedTrace,signalName,traceWarnings};
})();
