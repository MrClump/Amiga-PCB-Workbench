// Loupe: the shared, board-independent Amiga PCB Workbench viewer engine. Board-specific conventions belong in the selected board adapter.
const APP_SETTINGS=window.PCB_APP_SETTINGS||{};
const APP_PREFERENCES=APP_SETTINGS.preferences||{};
const BOARD=window.PCB_BOARD;
if(!BOARD)throw new Error('No board adapter loaded.');
const FIELD_ORDER=BOARD.manifest.geometryFields;
const DOT_MAP=new Map(BOARD.pads.map(r=>[r.id,r]));
const LINE_BY_ID=BOARD.traces;
const COMPONENT_BY_FINGER=new Map(BOARD.components.filter(c=>c.fingerprint).map(c=>[c.fingerprint,c]));
const COMPONENT_BY_ID=new Map(BOARD.components.map(c=>[c.id,c]));
const PADS_BY_LINE=new Map();
const ELEMENT_TO_LINE=new Map();
for(const r of BOARD.pads){if(!PADS_BY_LINE.has(r.traceId))PADS_BY_LINE.set(r.traceId,[]);PADS_BY_LINE.get(r.traceId).push(r);}
for(const [lineId,parts] of Object.entries(LINE_BY_ID)){
 for(const field of BOARD.manifest.selectableGeometryFields)for(const id of parts[field]||[])ELEMENT_TO_LINE.set(id,lineId);
}
const $=id=>document.getElementById(id);
// Determine which declared side owns an SVG layer group. Groups shared by
// both sides (for example drill/hole artwork) are intentionally not ghosted.
const SIDE_GROUP_OWNERS=new Map();
for(const [sideKey,sideConfig] of Object.entries(BOARD.manifest.sides||{})){
 for(const [groupId,isVisible] of Object.entries(sideConfig.groups||{})){
  if(!isVisible)continue;
  if(!SIDE_GROUP_OWNERS.has(groupId))SIDE_GROUP_OWNERS.set(groupId,new Set());
  SIDE_GROUP_OWNERS.get(groupId).add(sideKey);
 }
}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let svg=null,selectedLine=null,selectedDot=null,lastSelectedPadForPersistence=APP_SETTINGS.boardView?.lastSelectedPad||null,selectedOriginElement=null,selectedElements=[],selectedElementIds=new Set(),hoverElements=[],hoverElementIds=new Set(),hoverLine=null,hoverPad=null,lockedInfoHtml='',lockedPadsHtml='',side=(APP_SETTINGS.boardView?.side&&BOARD.manifest.sides?.[APP_SETTINGS.boardView.side]?APP_SETTINGS.boardView.side:BOARD.manifest.defaultSide);
let pendingHoverFrame=0,hoverRenderGeneration=0;
// Board manifests use SVG-standard width/height names. The renderer uses the
// shorter w/h names internally; normalise once at the engine boundary so zoom,
// wheel zoom and drag-pan all operate on finite dimensions.
// The board's fit view in its own (artwork) coordinates.
function readBoardFrame(){
 const v=BOARD.manifest.viewBox||{};
 const x=Number(v.x??0),y=Number(v.y??0);
 const w=Number(v.w??v.width),h=Number(v.h??v.height);
 if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0){
  throw new Error('Board manifest contains an invalid viewBox; expected finite x/y and positive width/height.');
 }
 return {x,y,w,h};
}
// A manifest may set `rotation`, in degrees clockwise, to show its board turned from the way its artwork is
// drawn (issue #31). The picture is turned round the centre of the fit view, on every side alike, before a
// mirrored side is flipped, so the flip is always from left to right of the screen.
const VIEW_ROTATION=BOARD.manifest.rotation??0;
if(![0,90,180,270].includes(VIEW_ROTATION))throw new Error('Board manifest contains an invalid rotation; expected 0, 90, 180 or 270.');
const QUARTER_TURN=VIEW_ROTATION%180!==0;
const BOARD_CENTRE=(()=>{const v=readBoardFrame();return {x:v.x+v.w/2,y:v.y+v.h/2};})();
// The board's fit view as displayed, which is what Fit returns to.
function readBoardViewBox(){
 const v=readBoardFrame();
 return QUARTER_TURN?{x:BOARD_CENTRE.x-v.h/2,y:BOARD_CENTRE.y-v.w/2,w:v.h,h:v.w}:v;
}
function readSavedBoardViewBox(){
 const expectedRevision=BOARD.manifest.viewBoxRevision||1;
 const savedRevision=APP_SETTINGS.boardView?.viewBoxRevision??1;
 if(savedRevision!==expectedRevision)return readBoardViewBox();
 const v=APP_SETTINGS.boardView?.viewBox;
 if(!v)return readBoardViewBox();
 const x=Number(v.x??0),y=Number(v.y??0),w=Number(v.w??v.width),h=Number(v.h??v.height);
 if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||w>1e7||h>1e7)return readBoardViewBox();
 return {x,y,w,h};
}
// A side whose manifest entry sets `mirrored` is drawn flipped side to side, as
// the physical board looks when it is turned over on the bench (issue #44).
// The flip is applied to the artwork group around the vertical centre line of
// the board's manifest viewBox, so the fitted view is unchanged. `vb` is always
// in displayed coordinates; saved views are stored as the unmirrored side
// shows them, so they stay valid whichever side is shown.
const MIRROR_AXIS_SUM=2*BOARD_CENTRE.x;
function sideIsMirrored(sideKey){return BOARD.manifest.sides?.[sideKey]?.mirrored===true;}
function mirrorViewBox(v){return {x:MIRROR_AXIS_SUM-v.x-v.w,y:v.y,w:v.w,h:v.h};}
function mirrorViewX(x){return MIRROR_AXIS_SUM-x;}
let vb=readSavedBoardViewBox(),drag=null,pointers=new Map(),pinch=null,suppressNextClick=false;
if(sideIsMirrored(side))vb=mirrorViewBox(vb);
let viewMirrored=null,drawboxBaseTransform=null;
let viewBoxFrame=0,viewportMotionTimer=null;
let overlayOpacity=readSavedOverlayOpacity();
let ghostOpposite=false,ghostInner=false; // What "Show opposite" shows. Inner layers only on a board that has them.
let boardViewSaveTimer=null,preferenceSaveTimers=new Map();
function currentBoardView(){const v=sideIsMirrored(side)?mirrorViewBox(vb):vb;return {viewBox:{x:v.x,y:v.y,w:v.w,h:v.h},side,viewBoxRevision:BOARD.manifest.viewBoxRevision||1,lastSelectedPad:lastSelectedPadForPersistence,selections:selectionsToSave(),oppositeLayerOpacity:overlayOpacity};}
async function persistBoardViewNow(){
 if(!window.PCBStorage)return;
 try{await window.PCBStorage.setBoardView(BOARD.manifest.id,currentBoardView());}
 catch(error){console.warn('Unable to save this board view.',error);}
}
function scheduleBoardViewSave(){
 if(boardViewSaveTimer!==null)clearTimeout(boardViewSaveTimer);
 boardViewSaveTimer=setTimeout(()=>{boardViewSaveTimer=null;persistBoardViewNow();},250);
}
function persistPreference(key,value){
 if(!window.PCBStorage)return;
 window.PCBStorage.setPreference(key,value).catch(error=>console.warn('Unable to save preference '+key,error));
}
function schedulePreferenceSave(key,value){
 const previous=preferenceSaveTimers.get(key);
 if(previous)clearTimeout(previous.timer);
 const timer=setTimeout(()=>{
  preferenceSaveTimers.delete(key);
  persistPreference(key,value);
 },250);
 preferenceSaveTimers.set(key,{timer,value});
}
async function flushPreferenceSaves(){
 const pending=[];
 for(const [key,item] of preferenceSaveTimers){
  clearTimeout(item.timer);
  pending.push(window.PCBStorage.setPreference(key,item.value));
 }
 preferenceSaveTimers.clear();
 await Promise.allSettled(pending);
}
// With no browser storage, carry the board, the shared panel dimensions and the drawing choice across
// a navigation. js/bootstrap.js reads them. This is session continuity, not persistent storage.
function carrySettings(url,boardId,accelerated){
 const main=document.querySelector('main');
 const width=parseFloat(main.style.getPropertyValue('--panel-width'));
 const height=parseFloat(main.style.getPropertyValue('--panel-height'));
 if(Number.isFinite(width))url.searchParams.set('panelWidth',String(Math.max(270,Math.min(650,width))));
 if(Number.isFinite(height))url.searchParams.set('panelHeight',String(Math.max(180,Math.min(600,height))));
 const panel=$('infoPanel');
 if(main.classList.contains('panel-floating')&&panel){
  url.searchParams.set('panelUndocked','1');
  url.searchParams.set('panelX',String(parseFloat(panel.style.getPropertyValue('--float-x'))));
  url.searchParams.set('panelY',String(parseFloat(panel.style.getPropertyValue('--float-y'))));
 }
 if(main.classList.contains('pads-collapsed'))url.searchParams.set('padsCollapsed','1');
 if(!accelerated)url.searchParams.set('acceleratedRendering','0');
 if(!BOARD_ADDRESS)url.searchParams.set('board',boardId);
}
// Where the application's files are, for a page that is not beside them, and the address of each board, with
// {board} for its ID, where boards have addresses of their own (issue #268). Both are empty offline.
const APP_ROOT=document.body?.dataset?.appRoot||'',BOARD_ADDRESS=document.body?.dataset?.boardAddress||'';
// Where boards have addresses of their own, a change of board takes the place of the board in view instead of being
// a step of its own, so that Back returns to the page the first board was opened from.
function openBoard(url){if(BOARD_ADDRESS)window.location.replace(url.toString());else window.location.href=url.toString();}
// After the settings have been deleted, with the last board used (issue #280): the website's front page, because a board's own page would at
// once be remembered as the last board. Offline, the app with nothing asked for in its address.
function openAsNew(){
 const url=new URL(BOARD_ADDRESS?APP_ROOT||'./':window.location.href,window.location.href);
 url.search='';url.hash='';window.location.replace(url.toString());
}
async function switchBoard(nextBoardId){
 if(!window.PCB_BOARD_REGISTRY?.some(board=>board.id===nextBoardId))return;
 if(nextBoardId===BOARD.manifest.id)return;
 const selector=$('boardSelect');
 // A change to the open project that could not be saved is not dropped without asking (issue #282).
 if(projectPanel&&!await projectPanel.mayLeave()){if(selector)selector.value=BOARD.manifest.id;return;}
 if(selector)selector.disabled=true;
 await flushPreferenceSaves();
 await persistBoardViewNow();
 const url=new URL(window.location.href);
 if(BOARD_ADDRESS){url.pathname=new URL(BOARD_ADDRESS.replace('{board}',nextBoardId),window.location.href).pathname;url.searchParams.delete('board');url.hash='';}
 if(APP_SETTINGS.storage?.mode==='memory'){
  carrySettings(url,nextBoardId,APP_PREFERENCES.acceleratedRendering!==false);
  url.searchParams.set('boardSwitch','1');
  openBoard(url);
  return;
 }
 try{await window.PCBStorage.setPreference('lastBoardId',nextBoardId);}
 catch(error){console.warn('Unable to save the last-used board.',error);}
 // A board named in the address wins over the saved one, so it must name the new board (issue #199).
 if(url.searchParams.has('board'))url.searchParams.set('board',nextBoardId);
 url.searchParams.set('boardSwitch','1');
 openBoard(url);
}

// The board is drawn on a canvas by js/canvas-renderer.js (issue #189) or, with "Accelerated rendering"
// off or if that fails, by the browser as live SVG. With the renderer the artwork is kept in memory, out
// of the page, so everything that finds, measures or points at a shape goes through these.
let renderer=null,rendererNotice='';
function artworkElement(id){return renderer?renderer.element(id):svg?.querySelector?.('#'+CSS.escape(id))||null;}
function artworkBounds(el){return renderer?renderer.bounds(el):el.getBBox();}
// A browser goes on reporting the shape a finger first touched, wherever the finger moves; so does this,
// or a pinch would light up every net the fingers cross.
const touchTargets=new Map();
// Some browsers round a click down to whole pixels, enough to miss a thin track, so a click uses the exact
// place where the button was released.
let releasedAt=null;
function artworkTarget(ev){
 if(!renderer)return ev.target;
 if(ev.type==='click'||ev.type==='auxclick'){const exact=releasedAt&&Math.abs(releasedAt.x-ev.clientX)<1&&Math.abs(releasedAt.y-ev.clientY)<1?releasedAt:{x:ev.clientX,y:ev.clientY};return renderer.elementAt(exact.x,exact.y);}
 if(ev.pointerType!=='touch')return renderer.elementAt(ev.clientX,ev.clientY);
 if(!touchTargets.has(ev.pointerId))touchTargets.set(ev.pointerId,renderer.elementAt(ev.clientX,ev.clientY));
 return touchTargets.get(ev.pointerId);
}
// The benchmark, js/benchmark.js, is opened by ?benchmark in the address. With =svg, =gpu or =cpu it also
// chooses the drawing, for this page only.
const BENCHMARK=/[?&]benchmark(?:=([^&]*))?(?:&|$)/.exec(window.location?.search||'');
const benchmarkDrawing=['svg','gpu','cpu'].includes(BENCHMARK?.[1])?BENCHMARK[1]:null;
// While Canvas drawing is new, the foot of the Settings menu says what draws the board, and why.
function noteRendering(what,why){const note=$('renderingNote');if(note)note.textContent=`Rendering: ${what} (${why})`;}
function startRenderer(){
 if(benchmarkDrawing==='svg'){noteRendering('SVG','benchmark');return;}
 if(!benchmarkDrawing&&APP_PREFERENCES.acceleratedRendering===false){noteRendering('SVG','accelerated off');return;}
 if(!window.PCBCanvasRenderer){noteRendering('SVG','Canvas is not available');return;}
 const useSvg=()=>{renderer=null;placeExtras();noteRendering('SVG','Canvas failed');rendererNotice='Canvas drawing failed, so the board is drawn as SVG';if(svg)svg.style.backgroundColor='#000';writeViewBox();showOverlayValue();};
 try{renderer=window.PCBCanvasRenderer.attach({svg,host:$('svgHost'),view:()=>vb,board:readBoardFrame(),fit:readBoardViewBox(),background:()=>viewportColour,viewScale,mode:benchmarkDrawing,onFail:()=>{useSvg();const status=$('status');if(status)status.textContent=rendererNotice;}});}
 catch(error){console.error('Canvas drawing could not start; drawing the board as SVG.',error);useSvg();return;}
 if(benchmarkDrawing)noteRendering('Canvas, '+benchmarkDrawing.toUpperCase(),'benchmark');
 else if(renderer.describe().drawnBy==='processor')noteRendering('Canvas, CPU',/Android/.test(navigator.userAgent)?'Firefox on Android':'Firefox on Linux with a touch screen');else noteRendering('Canvas, GPU','default');
}
// Changing the drawing reloads the page: with Canvas the artwork is out of the page, so starting again is
// safer than swapping. Everything is saved first, so the board, side, view and selected traces come back.
async function setAcceleratedRendering(on){
 const box=$('acceleratedRendering');box.disabled=true;
 await flushPreferenceSaves();await persistBoardViewNow();
 if(APP_SETTINGS.storage?.mode==='memory'){const url=new URL(window.location.href);carrySettings(url,BOARD.manifest.id,on);url.searchParams.set('boardSwitch','1');window.location.href=url.toString();return;}
 try{await window.PCBStorage.setPreference('acceleratedRendering',on);}
 catch(error){console.warn('Unable to save the drawing choice.',error);box.checked=!on;box.disabled=false;$('status').textContent='Unable to save the Accelerated rendering setting';return;}
 window.location.reload();
}

// The PCB colour is chosen with the radio buttons in the Settings menu (issue #286).
function chosenColour(){return document.querySelector('#pcbColour input:checked')?.value;}
function showChosenColour(name){const input=document.querySelector(`#pcbColour input[value="${name}"]`);if(input)input.checked=true;}
// The background is the colour of the viewport round the board (issue #329), chosen below the PCB colour in
// Settings. The one named after the PCB colour cannot be chosen. With no choice saved, it is the black
// board's black, or charcoal behind a black board.
const BACKGROUNDS={black:'#101010','near-black':'#121418',charcoal:'#1c222b',slate:'#2b323c',green:'#107010',white:'#eeeeea'};
const defaultBackground=pcb=>pcb==='black'?'charcoal':'black';
let chosenBackground=null,viewportColour=BACKGROUNDS.black;
function showBackground(pcb){
 // A choice that the PCB colour now matches is forgotten, not put aside for later.
 if(chosenBackground===pcb){chosenBackground=null;persistPreference('backgroundColour',null);}
 const name=Object.prototype.hasOwnProperty.call(BACKGROUNDS,chosenBackground)?chosenBackground:defaultBackground(pcb);
 viewportColour=BACKGROUNDS[name];
 document.documentElement.style.setProperty('--viewport-bg',viewportColour);
 for(const input of document.querySelectorAll('#backgroundColour input')){
  input.checked=input.value===name;input.disabled=input.value===pcb;
  const label=input.parentElement;label.title=label.dataset.name+(input.disabled?' (same as the PCB colour)':'');
 }
}
// The selector only changes the PCB artwork palette.
const THEMES={
 // Green is the former "Current" palette and remains the default.
 green:{surface:'#107010',edge:'#076707',trace:'#30c030',pad:'#d0d0d0',padEdge:'#f0f0f0',silk:'#ffffff',highlight:'#fff000',highlightAccent:'#ff18d0',highlightGlow:'#ffffff',verified:'#7dff5a',verifiedEdge:'#f4fff0'},
 black:{surface:'#101010',edge:'#4a4a4a',trace:'#9a9a9a',pad:'#c9c9c9',padEdge:'#eeeeee',silk:'#ffffff',highlight:'#fff000',highlightAccent:'#ff18d0',highlightGlow:'#ffffff',verified:'#2fff6e',verifiedEdge:'#083d1b'},
 // Deep blue/purple replaces yellow/pink on the white PCB for much stronger contrast.
 white:{surface:'#eeeeea',edge:'#b8b8b2',trace:'#555b60',pad:'#aab0b5',padEdge:'#4d545a',silk:'#101010',highlight:'#0047ab',highlightAccent:'#8a00cc',highlightGlow:'#0047ab',verified:'#00a63c',verifiedEdge:'#ffffff',dimTo:255,dimBy:.68}
};
// "Show verified" dims the board by mixing its colours with black, or with white on the white PCB (issue #283). What is
// selected or under the pointer keeps its own colours. Every layer is changed, so it looks as if a sheet lay on the board.
let boardDimmed=false;
function dimColour(hex,{dimTo=0,dimBy=.62}){return '#'+[1,3,5].map(at=>Math.round(parseInt(hex.slice(at,at+2),16)*(1-dimBy)+dimTo*dimBy).toString(16).padStart(2,'0')).join('');}
function applyTheme(name){
 const t=THEMES[name]||THEMES.green;
 const root=document.documentElement,own=colour=>boardDimmed?dimColour(colour,t):colour;
 root.style.setProperty('--pcb-surface',own(t.surface));root.style.setProperty('--pcb-edge',own(t.edge));
 root.style.setProperty('--trace',own(t.trace));root.style.setProperty('--pad-fill',own(t.pad));
 root.style.setProperty('--pad-edge',own(t.padEdge));root.style.setProperty('--silk',own(t.silk));
 root.style.setProperty('--hole',own('#000000'));root.style.setProperty('--hole-edge',own('#d9d9d9'));root.style.setProperty('--overlay-trace',own('#ff9a3c'));
 root.style.setProperty('--verified',t.verified);root.style.setProperty('--verified-edge',t.verifiedEdge);
 root.style.setProperty('--highlight',t.highlight);root.style.setProperty('--highlight-accent',t.highlightAccent);
 root.style.setProperty('--highlight-glow',t.highlightGlow);
 const pcb=THEMES[name]?name:'green';
 document.body.setAttribute('data-pcb-colour',pcb); // The colours of several selected traces.
 showBackground(pcb);
 if(svg)svg.style.backgroundColor=renderer?'transparent':'var(--viewport-bg)';
 renderer?.stylesChanged();projectPanel?.viewChanged();
}
function writeViewBox(){hideTracePin();syncTracePulse();if(renderer)renderer.viewChanged();else if(svg)svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);projectPanel?.viewChanged();}
// Keep immediate updates for discrete actions (selection, fit and toolbar zoom),
// but collapse bursts of wheel/pointer movement into one SVG update per frame.
function setViewBox(){
 if(viewBoxFrame){cancelAnimationFrame(viewBoxFrame);viewBoxFrame=0;}
 writeViewBox();scheduleBoardViewSave();
}
function scheduleViewBox(){
 if(!svg||viewBoxFrame)return;
 viewBoxFrame=requestAnimationFrame(()=>{viewBoxFrame=0;writeViewBox();scheduleBoardViewSave();});
}
// Preserve the normal static appearance. During continuous viewport movement,
// temporarily remove only costly glow filters and the origin pulse animation.
function markViewportMoving(){
 if(!svg)return;
 svg.classList.add('viewport-moving');
 if(viewportMotionTimer!==null)clearTimeout(viewportMotionTimer);
 viewportMotionTimer=setTimeout(()=>{
  viewportMotionTimer=null;
  svg?.classList.remove('viewport-moving');
  renderer?.settled();
 },140);
}
function fitBoard(){viewerRect();vb=readBoardViewBox();setViewBox()}
function zoom(f){const r=viewerRect();vb=zoomViewAt(vb,f,r,r.left+r.width/2,r.top+r.height/2);setViewBox()}
// The SVG is drawn with preserveAspectRatio="xMidYMid meet": one scale on both axes, with the view
// centred, so a view that is not the viewer's shape has blank margins on one axis (issue #73). These
// work from the view passed in, not getScreenCTM(), which is out of date until the next frame's write.
function viewScale(view,rect){return Math.min(rect.width/view.w,rect.height/view.h)}
// The view scaled by f, keeping the board point at this screen position where it is. Zooming out stops at
// the fit view, where the whole board shows (issue #197). A board already smaller than that, because the
// viewer has grown since, stays as it is.
function zoomViewAt(view,f,rect,clientX,clientY){
 const fit=readBoardViewBox(),s=viewScale(view,rect),least=viewScale(fit,rect);
 if(!(s>0))return {...view};
 if(f>1){if(s<=least*(1+1e-9))return {...view};if(s/f<=least)return fit;}
 const x=view.x+view.w/2+(clientX-rect.left-rect.width/2)/s,y=view.y+view.h/2+(clientY-rect.top-rect.height/2)/s;
 const next={x:x-(x-view.x)*f,y:y-(y-view.y)*f,w:view.w*f,h:view.h*f};
 if(f>1){
  // Zooming in from the fit view takes the centre at most `reach` from the fit view's centre, less and
  // less towards the limit. A view dragged or centred beyond that comes back gradually, by the share of
  // the way to the limit just covered, so the last step does not make the board jump.
  const room=1/least-f/s,moved=1-room/(1/least-1/s);
  const back=(centre,middle,length)=>{const reach=length/2*room,off=centre-middle;return moved*(off-Math.max(-reach,Math.min(reach,off)));};
  next.x-=back(next.x+next.w/2,fit.x+fit.w/2,rect.width);
  next.y-=back(next.y+next.h/2,fit.y+fit.h/2,rect.height);
 }
 return next;
}
// Where the viewer is on the page. When its size has changed since the last look, the views are resized to
// match about their centres, so the board keeps its size on screen (issue #197). Fullscreen and the
// connection details are the exception: see layoutChanged(). Anything that works from the viewer's size
// asks here first, because the ResizeObserver only reports a change before the next paint.
let viewerSize=null,fittedScale=0,refitUntil=0;
// Whether the board is as Fit left it, also when the window has changed size since then.
function isAsFitted(rect){
 const fit=readBoardViewBox(),s=viewScale(vb,rect),is=scale=>Math.abs(s/scale-1)<1e-6;
 return (is(viewScale(fit,rect))||is(fittedScale))&&Math.hypot(vb.x+vb.w/2-fit.x-fit.w/2,vb.y+vb.h/2-fit.y-fit.h/2)*s<1;
}
function viewerRect(){
 const rect=svg.getBoundingClientRect(),was=viewerSize;
 if(!(rect.width>0&&rect.height>0)||(was&&was.width===rect.width&&was.height===rect.height))return rect;
 viewerSize={width:rect.width,height:rect.height};
 if(!was){
  // The first look, once the page is laid out. A view saved with the board smaller than it now fits opens fitted.
  const fit=readBoardViewBox();
  if(viewScale(vb,rect)<viewScale(fit,rect)){vb=fit;writeViewBox();}
  return rect;
 }
 const keepScale=view=>{const f=viewScale(view,rect)/viewScale(view,was);return {x:view.x+view.w*(1-f)/2,y:view.y+view.h*(1-f)/2,w:view.w*f,h:view.h*f};};
 const fitted=isAsFitted(was);fittedScale=fitted?viewScale(vb,was):0;
 vb=keepScale(vb);if(drag)drag.view=keepScale(drag.view);if(pinch)pinch.view=keepScale(pinch.view);
 if(performance.now()<refitUntil)refit(rect);
 markViewportMoving();setViewBox();
 return rect;
}
// Fits a board that was fitted before, or that is now smaller than it could be. One zoomed in on stays put.
function refit(rect){
 const fit=readBoardViewBox();
 if(!isAsFitted(rect)&&viewScale(vb,rect)>=viewScale(fit,rect))return;
 vb=fit;drag=null;pinch=null;
}
// Fullscreen, and hiding, showing or resizing the connection details, are there to give the board more or
// less room, so the board fills it (issue #197). Browsers differ in whether the viewer changes size before
// or after they report fullscreen, and may do it in steps, so changes in the next second count as well.
function layoutChanged(){
 refitUntil=performance.now()+1000;
 const rect=viewerRect();
 if(rect.width>0&&rect.height>0){refit(rect);setViewBox();}
}
function watchViewerSize(){
 if(typeof ResizeObserver==='function')new ResizeObserver(()=>viewerRect()).observe(svg);
 else window.addEventListener('resize',()=>viewerRect());
}
// getBBox() is in the artwork's own coordinates; map a shape's centre, and its size, to the view.
function viewBounds(b){
 let x=b.x+b.width/2-BOARD_CENTRE.x,y=b.y+b.height/2-BOARD_CENTRE.y;
 for(let turned=0;turned<VIEW_ROTATION;turned+=90)[x,y]=[-y,x];
 if(viewMirrored)x=-x;
 return {x:BOARD_CENTRE.x+x,y:BOARD_CENTRE.y+y,width:QUARTER_TURN?b.height:b.width,height:QUARTER_TURN?b.width:b.height};
}
function centerOnSvgElement(id,scale=8){const el=artworkElement(id);if(!el)return;let b;try{b=artworkBounds(el)}catch{return}if(!b||!Number.isFinite(b.x))return;b=viewBounds(b);viewerRect();const aspect=(svg.clientWidth||1200)/(svg.clientHeight||700);let w=Math.max(130,b.width*scale),h=Math.max(90,b.height*scale);if(w/h<aspect)w=h*aspect;else h=w/aspect;vb={x:b.x-w/2,y:b.y-h/2,w,h};setViewBox()}
// Re-centre a target while preserving the user's current zoom level.
function panCenterOnSvgElement(id){const el=artworkElement(id);if(!el)return;let b;try{b=artworkBounds(el)}catch{return}if(!b||!Number.isFinite(b.x))return;b=viewBounds(b);viewerRect();vb.x=b.x-vb.w/2;vb.y=b.y-vb.h/2;setViewBox()}
// The area that everything drawn of the selected connection covers, on every side of the board, in
// unmirrored board coordinates. Inner-layer draw2 copper is highlighted but never drawn (issue #71), so it
// does not count. Nor does a shape with no size: getBBox() reports an empty path as a point at 0,0.
function selectionBounds(elements=selectedElements){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const el of elements){
  if(el.classList.contains('draw2'))continue;
  let b;try{b=artworkBounds(el)}catch{continue}
  if(!b||[b.x,b.y,b.width,b.height].some(v=>!Number.isFinite(v))||(!b.width&&!b.height))continue;
  x0=Math.min(x0,b.x);y0=Math.min(y0,b.y);x1=Math.max(x1,b.x+b.width);y1=Math.max(y1,b.y+b.height);
 }
 return x0<=x1?{x:x0,y:y0,width:x1-x0,height:y1-y0}:null;
}
// Zooms in or out so that the whole selected connection is in view, with a margin round it. A short one is
// not brought closer than a search result is, and the view is never wider than the fit view (issue #197).
const SELECTION_MARGIN=.08,SELECTION_MIN_WIDTH=130,SELECTION_MIN_HEIGHT=90;
function zoomToSelection(elements=selectedElements){
 const b=selectionBounds(elements);if(!b)return false;
 const v=viewBounds(b);
 const rect=viewerRect();if(!(rect.width>0&&rect.height>0))return false;
 const grow=1+2*SELECTION_MARGIN,aspect=rect.width/rect.height,fit=readBoardViewBox();
 let w=Math.max(SELECTION_MIN_WIDTH,v.width*grow),h=Math.max(SELECTION_MIN_HEIGHT,v.height*grow);
 if(w/h<aspect)w=h*aspect;else h=w/aspect;
 const next={x:v.x-w/2,y:v.y-h/2,w,h};
 vb=viewScale(next,rect)<=viewScale(fit,rect)?fit:next;
 setViewBox();
 return true;
}
const ELEMENT_SIDE_CACHE=new WeakMap();
function getElementSide(el){
 if(ELEMENT_SIDE_CACHE.has(el))return ELEMENT_SIDE_CACHE.get(el);
 let owner=null;
 for(let node=el;node&&node!==svg;node=node.parentElement){
  const owners=SIDE_GROUP_OWNERS.get(node.id);
  if(owners&&owners.size===1){owner=owners.values().next().value;break;}
 }
 ELEMENT_SIDE_CACHE.set(el,owner);
 return owner;
}
// "Show opposite" ghosts every other side, unless the side in view names its own: a board with inner
// layers would otherwise ghost those over the side in view as well.
function isOppositeSide(owner){const named=BOARD.manifest.sides[side]?.opposite;return !!owner&&owner!==side&&(!named||named.includes(owner));}
// The sides that a side's own list leaves out are the board's other inner layers (issue #27).
function isInnerSide(owner){const named=BOARD.manifest.sides[side]?.opposite;return !!owner&&owner!==side&&!!named&&!named.includes(owner);}
function boardHasInnerSides(){const sides=BOARD.manifest.sides||{};return Object.entries(sides).some(([key,config])=>config.opposite&&Object.keys(sides).some(other=>other!==key&&!config.opposite.includes(other)));}
function isGhostSide(owner){return ghostOpposite&&isOppositeSide(owner)||ghostInner&&isInnerSide(owner);}
// On a board with inner layers the button steps through off, opposite, inner and both, and its name says
// which layers are shown. One of the two alone is the tick box's mixed state. Other boards keep a plain tick box.
function showGhostControl(){
 const box=$('showOppositeSide');box.checked=ghostOpposite||ghostInner;
 if(!boardHasInnerSides())return;
 box.indeterminate=ghostOpposite!==ghostInner;
 const sides=BOARD.manifest.sides,shown=[isOppositeSide,isInnerSide].flatMap((is,i)=>[ghostOpposite,ghostInner][i]?Object.keys(sides).filter(is).map(key=>sides[key].label||key):[]);
 const name='Show opposite and inner traces/pads: '+(shown.length?shown.join(', ').replace(/, ([^,]*)$/,' and $1'):'off'),control=box.closest('label');
 control.classList.add('has-inner');control.classList.toggle('shows-opposite',ghostOpposite);control.classList.toggle('shows-inner',ghostInner);
 control.title=name;control.setAttribute('aria-label',name);box.setAttribute('aria-label',name);
}
function stepGhosts(){
 if(!boardHasInnerSides())ghostOpposite=$('showOppositeSide').checked;
 else{[ghostOpposite,ghostInner]=[ghostOpposite===ghostInner?!ghostOpposite:ghostInner,ghostOpposite!==ghostInner];persistPreference('showInnerSides',ghostInner);}
 showGhostControl();refreshOppositeGhosts();persistPreference('showOppositeSide',ghostOpposite);
}
// ---- Opposite layer overlay (issue #58) ----
// A stored value is untrusted: anything but a number from 0 to 1 means off.
function readSavedOverlayOpacity(){
 const v=APP_SETTINGS.boardView?.oppositeLayerOpacity;
 return typeof v==='number'&&Number.isFinite(v)&&v>0&&v<=1?v:0;
}
// The groups drawn on an opposite side and not on this one. Groups shared by both, such as holes,
// are already in view. Which sides count as opposite is the rule that "Show opposite" uses.
function overlayGroupIds(){
 const sides=BOARD.manifest.sides||{},here=sides[side]?.groups||{},ids=new Set();
 for(const [key,config] of Object.entries(sides))if(isOppositeSide(key))for(const [id,on] of Object.entries(config.groups||{}))if(on&&!here[id])ids.add(id);
 return [...ids];
}
// The overlay goes just before this group: over the copper and silkscreen of the side in view, and
// under the holes and the pad highlights. The holes are the first group that every side shows.
function overlayAnchorId(){
 const configs=Object.values(BOARD.manifest.sides||{}),shared=id=>configs.every(config=>config.groups?.[id]);
 return Object.keys(configs[0]?.groups||{}).filter(shared).map(artworkElement).filter(el=>el?.childElementCount)
  .sort((a,b)=>a.compareDocumentPosition(b)&4?-1:1)[0]?.id||null;
}
// Drawn by the canvas renderer only: with live SVG it would double the shapes the browser paints. The
// saved opacity is kept while the board is drawn as SVG, and is used again when canvas drawing is back.
function refreshOverlay(){
 if(renderer)renderer.setOverlay(overlayOpacity>0?overlayGroupIds():[],overlayOpacity,overlayAnchorId());
}
// Verified copper goes where the overlay does, under the holes, and the crosses of failed tests go over everything.
let boardExtras={under:[],over:[]};
function placeExtras(){
 const before=overlayAnchorId(),clip=before&&artworkElement(before).getAttribute('clip-path'),{under,over}=boardExtras,list=[...under,...over].filter(el=>el.childElementCount).map(el=>({el,before:under.includes(el)?before:null}));
 for(const {el} of list)if(clip)el.setAttribute('clip-path',clip);
 if(renderer){renderer.setExtras(list);return;}
 const drawbox=artworkElement('svg_drawbox');for(const old of drawbox.querySelectorAll(':scope>.board-extra'))old.remove();
 for(const {el,before} of list){el.classList.add('board-extra');drawbox.insertBefore(el,before?artworkElement(before):null);}
}
function showExtras({under,over,dim}){
 boardExtras={under,over};placeExtras();
 if(dim!==boardDimmed){boardDimmed=dim;applyTheme(document.body.getAttribute('data-pcb-colour'));}
}
// With live SVG, or on a one-sided board, there is no overlay to control, so the button is not shown.
function showOverlayValue(){
 const button=$('overlayToggle');if(!button)return;
 const percent=Math.round(overlayOpacity*100),text=percent?percent+'%':'Off',available=!!renderer&&Object.keys(BOARD.manifest.sides||{}).length>1;
 button.parentElement.hidden=!available;
 if(!available){$('overlayPanel').hidden=true;button.setAttribute('aria-expanded','false');}
 $('overlayOpacity').value=String(percent);$('overlayOpacity').setAttribute('aria-valuetext',text);$('overlayValue').textContent=text;
 button.classList.toggle('is-on',percent>0);button.title='Opposite Transparency: '+text.toLowerCase();button.setAttribute('aria-label',button.title);
}
function setOverlayOpacity(value){overlayOpacity=Math.max(0,Math.min(1,Number(value)||0));showOverlayValue();refreshOverlay();scheduleBoardViewSave();}
function setupOverlayControl(){
 const button=$('overlayToggle'),panel=$('overlayPanel'),slider=$('overlayOpacity');if(!button||!panel||!slider)return;
 const close=restoreFocus=>{if(panel.hidden)return;panel.hidden=true;button.setAttribute('aria-expanded','false');if(restoreFocus)button.focus();};
 button.addEventListener('click',()=>{const opening=panel.hidden;panel.hidden=!opening;button.setAttribute('aria-expanded',String(opening));if(opening)slider.focus();});
 slider.addEventListener('input',()=>setOverlayOpacity(slider.value/100));
 slider.addEventListener('change',persistBoardViewNow);
 document.addEventListener('pointerdown',event=>{if(!event.target.closest('.overlay-wrap'))close(false);});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!panel.hidden){event.preventDefault();close(true);}});
 showOverlayValue();
}
// Turns on "Show opposite", and its inner layers on a board that has them, and saves the choice as the
// button does. The tick box only displays ghostOpposite and ghostInner, so set those, not the box.
function turnOnGhosts(){
 const inner=boardHasInnerSides();if(ghostOpposite&&(ghostInner||!inner))return;
 ghostOpposite=true;persistPreference('showOppositeSide',true);
 if(inner){ghostInner=true;persistPreference('showInnerSides',true);}
 showGhostControl();refreshOppositeGhosts();
}
function refreshOppositeGhosts(){
 projectPanel?.oppositeChanged();
 const enabled=ghostOpposite||ghostInner;
 // A ground net with a card is shown in the card's colour on the other side too, not in amber.
 const selected=selections.map(item=>[item.els,item.isGround&&selections.length===1&&!item.saved]);
 if(!activeSelection)selected.push([selectedElements,!!selectedLine&&BOARD.isGroundLine(selectedLine)]);
 for(const [elements,isGround] of [...selected,[hoverElements,!!hoverLine&&BOARD.isGroundLine(hoverLine)]]){
  for(const el of elements){
   if(!enabled){el.classList.remove('opposite-side-ghost','opposite-side-ground-ghost');continue;}
   const ghost=isGhostSide(getElementSide(el));
   el.classList.toggle('opposite-side-ghost',ghost);
   el.classList.toggle('opposite-side-ground-ghost',ghost&&isGround);
  }
 }
}
function updateOppositeGhost(el,mode='lock'){
 if(!ghostOpposite&&!ghostInner){el.classList.remove('opposite-side-ghost','opposite-side-ground-ghost');return;}
 const ghost=isGhostSide(getElementSide(el));
 const isGround=mode==='hover'?!!hoverLine&&BOARD.isGroundLine(hoverLine):!!selectedLine&&BOARD.isGroundLine(selectedLine);
 el.classList.toggle('opposite-side-ghost',ghost);
 el.classList.toggle('opposite-side-ground-ghost',ghost&&isGround);
}
// The displayed x of the selected pad, if it is inside the current view. When
// the board is flipped, this point is kept at the same place on screen.
function sideFlipAnchorX(){
 const el=selectedDot&&artworkElement(selectedDot);if(!el)return null;
 let b;try{b=artworkBounds(el)}catch{return null}if(!b||!Number.isFinite(b.x))return null;
 const at=viewBounds(b);
 return at.x>=vb.x&&at.x<=vb.x+vb.w&&at.y>=vb.y&&at.y<=vb.y+vb.h?at.x:null;
}
// Flip the artwork for a mirrored side. When the flip state changes, mirror the
// view too, so the same area of the board stays on screen, seen from the other
// side. A selected pad in view keeps its place on screen; otherwise the centre
// of the view stays fixed. Keeping the pad in place never shows more space
// beyond the board's left or right edge than the plain mirrored view would, so
// a fitted view stays fitted and the board is not pushed off screen.
function applySideMirror(sideKey){
 const drawbox=artworkElement('svg_drawbox');if(!drawbox)return;
 if(drawboxBaseTransform===null)drawboxBaseTransform=drawbox.getAttribute('transform')||'';
 const mirrored=sideIsMirrored(sideKey);
 if(viewMirrored!==null&&mirrored!==viewMirrored){
  const anchorX=sideFlipAnchorX(),before={...vb};
  vb=mirrorViewBox(vb);
  if(anchorX!==null){
   const board=readBoardViewBox(),plainX=vb.x;
   const lo=Math.min(board.x,plainX),hi=Math.max(board.x+board.w-vb.w,plainX);
   vb.x=Math.min(hi,Math.max(lo,mirrorViewX(anchorX)-(anchorX-before.x)));
  }
  setViewBox();
 }
 viewMirrored=mirrored;
 const turn=VIEW_ROTATION?`rotate(${VIEW_ROTATION} ${BOARD_CENTRE.x} ${BOARD_CENTRE.y}) `:'';
 const transform=`${mirrored?`matrix(-1 0 0 1 ${MIRROR_AXIS_SUM} 0) `:''}${turn}${drawboxBaseTransform}`.trim();
 if(transform)drawbox.setAttribute('transform',transform);else drawbox.removeAttribute('transform');
 svg.classList?.toggle('pcb-side-mirrored',mirrored);
}
function setSide(next){const config=BOARD.manifest.sides[next];if(!config)return;const changed=side!==next;hideTracePin();stopTracePulse();side=next;applySideMirror(next);for(const [id,on] of Object.entries(config.groups||{})){const e=artworkElement(id);if(e)e.setAttribute('visibility',on?'visible':'hidden');}
 updateSideToggle();showGhostControl();
 refreshOppositeGhosts();refreshOverlay();if(changed){scheduleBoardViewSave();projectPanel?.selectionChanged();}
}
// The single side control shows the side in view. It is updated here, in setSide(), so it stays
// correct however the side changes (the control, a search result, a connected-pad jump or reset).
// Side order and labels come from the board manifest; the first side listed is drawn with an up arrow and the
// last with a down arrow. A side between them is an inner layer: its number, between two board faces.
const INNER_LAYER_DIGITS=['','M10 9.5l2.5-2v9','M9.5 9.8c0-3 5-3 5 0 0 2.2-5 3.4-5 6.7h5'];
function updateSideToggle(){
 const sideToggle=$('sideToggle');if(!sideToggle)return;
 const keys=Object.keys(BOARD.manifest.sides||{});const index=Math.max(0,keys.indexOf(side));
 const name=(BOARD.manifest.sides[keys[index]]?.label||keys[index]||'')+' view',label=name+' (switch side)';
 const sideKey=window.PCBKeyboard?.shortcut('side');
 const arrow=sideToggle.querySelector('.side-direction');if(arrow)arrow.setAttribute('d',index===0?'M12 19V5M6 11l6-6 6 6':index===keys.length-1?'M12 5v14M6 13l6 6 6-6':'M4 3.5h16M4 20.5h16'+(INNER_LAYER_DIGITS[index]||''));
 sideToggle.title=sideKey?`${name} (switch side: ${sideKey.keys.join(' ')})`:label;sideToggle.setAttribute('aria-label',label);sideToggle.dataset.side=keys[index]||'';
}
function cancelPendingHoverRender(){hoverRenderGeneration++;if(pendingHoverFrame){cancelAnimationFrame(pendingHoverFrame);pendingHoverFrame=0;}}
function clearHover(){cancelPendingHoverRender();for(const el of hoverElements){el.classList.remove('net-hover','opposite-side-ghost','opposite-side-ground-ghost');}hoverElements=[];hoverElementIds.clear();hoverLine=null;if(hoverPad){hoverPad.classList.remove('pad-hover');hoverPad=null;}refreshOppositeGhosts();if(lockedInfoHtml){$('selectedInfo').innerHTML=lockedInfoHtml;$('connectedPads').innerHTML=lockedPadsHtml;}else{$('selectedInfo').innerHTML='Click a component pad or trace, or use the combined search.';$('connectedPads').innerHTML='<span class="muted">No connection selected.</span>';}}
// Clears every selected trace.
function clearTrace(){for(const item of selections)dropSelection(item);clearHover();if(selectedOriginElement)selectedOriginElement.classList.remove('origin-pulse');selectedOriginElement=null;for(const el of selectedElements)el.classList.remove('net-selected','opposite-side-ghost','opposite-side-ground-ghost');selectedElements=[];selectedElementIds.clear();selectedLine=null;selectedDot=null;lastSelectedPadForPersistence=null;lockedInfoHtml='';lockedPadsHtml='';$('selectedInfo').innerHTML='Click a component pad on the PCB, or search for a pin function or signal. The complete route and connected pads will be displayed here.';$('connectedPads').innerHTML='<span class="muted">No connection selected.</span>';$('clearTrace').disabled=true;showTraceCards();scheduleBoardViewSave();}
function markElement(id,mode='lock'){const isHover=mode==='hover',els=isHover?hoverElements:selectedElements,ids=isHover?hoverElementIds:selectedElementIds;if(ids.has(id))return;const el=renderer?renderer.element(id):document.getElementById(id);if(el&&(renderer||svg.contains(el))){el.classList.add(isHover?'net-hover':'net-selected');els.push(el);ids.add(id);updateOppositeGhost(el,mode)}}
const HOVER_BATCH_THRESHOLD=300,HOVER_BATCH_SIZE=600;
function scheduleHoverElements(ids){
 const generation=++hoverRenderGeneration;let offset=0;
 const addChunk=()=>{
  if(generation!==hoverRenderGeneration){pendingHoverFrame=0;return;}
  // Every change means a full redraw on a canvas, so there the whole net is marked at once.
  const end=Math.min(offset+(renderer?ids.length:HOVER_BATCH_SIZE),ids.length);
  for(;offset<end;offset++)markElement(ids[offset],'hover');
  if(offset<ids.length)pendingHoverFrame=requestAnimationFrame(addChunk);
  else pendingHoverFrame=0;
 };
 pendingHoverFrame=requestAnimationFrame(addChunk);
}
function getPinParts(pinInfo){const m=String(pinInfo||'').match(/^\s*(.*?)\s*\((.*?)\)\s*$/);return m?{number:m[1].trim(),function:m[2].trim()}:{number:String(pinInfo||'').trim(),function:''}}
// P1's edge fingers are represented by copper paths, not FULL_SET pad records.
// Only the exact board-declared finger geometry is eligible for hover preview;
// ordinary copper tracks remain click-only.
function hoverablePadGeometryLine(target,id){
 const geometry=BOARD.manifest.hoverablePadGeometry;
 if(!geometry||!ELEMENT_TO_LINE.has(id)||target?.tagName?.toLowerCase()!=='path')return null;
 const values=(target.getAttribute('d')||'').match(/[-+]?(?:\d*\.)?\d+(?:[eE][-+]?\d+)?/g);
 if(!values||values.length!==4)return null;
 const [x1,y1,x2,y2]=values.map(Number),tolerance=Number(geometry.tolerance??0.05);
 if(![x1,y1,x2,y2].every(Number.isFinite))return null;
 const pitch=Number(geometry.pitch);
 if(!Number.isFinite(pitch)||pitch<=0)return null;
 if(geometry.orientation==='vertical'){
  const pitchIndex=(x1-Number(geometry.xFirst))/pitch;
  if(Math.abs(x1-x2)>tolerance||
     Math.abs(y1-Number(geometry.y1))>tolerance||
     Math.abs(y2-Number(geometry.y2))>tolerance||
     x1<Number(geometry.xFirst)-tolerance||
     x1>Number(geometry.xLast)+tolerance||
     !Number.isFinite(pitchIndex)||Math.abs(pitchIndex-Math.round(pitchIndex))>0.01)return null;
 }else{
  const pitchIndex=(y1-Number(geometry.yFirst))/pitch;
  if(Math.abs(x1-Number(geometry.x1))>tolerance||
     Math.abs(x2-Number(geometry.x2))>tolerance||
     Math.abs(y1-y2)>tolerance||
     y1<Number(geometry.yFirst)-tolerance||
     y1>Number(geometry.yLast)+tolerance||
     !Number.isFinite(pitchIndex)||Math.abs(pitchIndex-Math.round(pitchIndex))>0.01)return null;
 }
 return ELEMENT_TO_LINE.get(id)||null;
}
function hidePadTooltip(){
 const tip=$('padTooltip');if(!tip)return;
 tip.hidden=true;tip.setAttribute('aria-hidden','true');
}
// verified: a repair project is open and the whole net of the pad has passed.
function showPadTooltip(row,ev,verified=false){
 const tip=$('padTooltip');if(!tip)return;
 // Issue #59: the pin function, or a passive part's value, comes from js/pad-label.js.
 const label=window.PCBPadLabel?window.PCBPadLabel.parts(row):{prefix:`${row.name} · Pin ${getPinParts(row.pinInfo).number||'—'}`,detail:''};
 tip.innerHTML=esc(label.prefix)+(label.detail?` · <span class="pad-tooltip-detail">${esc(label.detail)}</span>`:'')+(verified?'<div class="pad-tooltip-verified">Net verified</div>':'');
 tip.classList.toggle('is-verified',verified);
 tip.hidden=false;tip.setAttribute('aria-hidden','false');
 const offset=14,rect=tip.getBoundingClientRect();
 const viewportWidth=window.innerWidth||document.documentElement?.clientWidth||0;
 const viewportHeight=window.innerHeight||document.documentElement?.clientHeight||0;
 let left=ev.clientX+offset,top=ev.clientY+offset;
 if(viewportWidth&&left+rect.width>viewportWidth-8)left=Math.max(8,ev.clientX-rect.width-offset);
 if(viewportHeight&&top+rect.height>viewportHeight-8)top=Math.max(8,ev.clientY-rect.height-offset);
 tip.style.left=`${Math.round(left)}px`;tip.style.top=`${Math.round(top)}px`;
}
function signalName(r){return BOARD.signalName(r)}
function traceLine(lineId,clickedDot=null,center=false,mode='lock',originElementId=null){
 if(mode==='hover'&&lockedInfoHtml===''){lockedInfoHtml=$('selectedInfo').innerHTML;lockedPadsHtml=$('connectedPads').innerHTML;}
 const activeElements=mode==='hover'?hoverElements:selectedElements;for(const el of activeElements)el.classList.remove(mode==='hover'?'net-hover':'net-selected');if(mode==='hover'){cancelPendingHoverRender();hoverElements=[];hoverElementIds.clear();hoverLine=lineId;}else{clearHover();}
 // Resolve board-specific aliases and companion geometry through the adapter.
 const effectiveLine=BOARD.canonicalTraceId(lineId);
 const relatedLineIds=BOARD.relatedTraceIds(lineId);
 const line=LINE_BY_ID[effectiveLine];if(!line){$('selectedInfo').innerHTML=`<strong>Connection unavailable</strong><p>No geometry entry was found for ${esc(effectiveLine)}.</p>`;return}
 if(mode==='lock'){if(selectedOriginElement)selectedOriginElement.classList.remove('origin-pulse');selectedOriginElement=null;for(const el of selectedElements)el.classList.remove('net-selected','opposite-side-ghost','opposite-side-ground-ghost');selectedElements=[];selectedElementIds.clear();selectedLine=effectiveLine;selectedDot=clickedDot;lastSelectedPadForPersistence=clickedDot||null;const originId=clickedDot||originElementId;selectedOriginElement=originId?artworkElement(originId):null;if(selectedOriginElement)selectedOriginElement.classList.add('origin-pulse');scheduleBoardViewSave();}
 // Draw the geometry groups declared by the board adapter. Large hover nets
 // are deferred in cancellable animation-frame batches so the hovered pad can
 // paint immediately rather than waiting for thousands of DOM mutations.
 const elementIds=[];
 for(const relatedId of relatedLineIds){const related=LINE_BY_ID[relatedId];if(related)for(const field of FIELD_ORDER)for(const id of (related[field]||[]))elementIds.push(id);}
 // The canonical pad index supplies every endpoint, independently of artwork overlay arrays.
 const pads=relatedLineIds.flatMap(id=>PADS_BY_LINE.get(id)||[]);
 for(const p of pads)elementIds.push(p.id);
 if(mode==='hover'&&elementIds.length>HOVER_BATCH_THRESHOLD){
  const uniqueIds=[...new Set(elementIds)],clickedIndex=clickedDot?uniqueIds.indexOf(clickedDot):-1;
  if(clickedIndex>=0){markElement(clickedDot,'hover');uniqueIds.splice(clickedIndex,1);}
  scheduleHoverElements(uniqueIds);
 }else for(const id of elementIds)markElement(id,mode);
 const row=clickedDot?DOT_MAP.get(clickedDot):null;
 const visiblePads=pads.filter(p=>p.name!=='Via');
 const vias=pads.filter(p=>p.name==='Via');
 const selectedPin=row?getPinParts(row.pinInfo):{number:'',function:''};
 const namedFunctions=[...new Set(visiblePads.map(p=>getPinParts(p.pinInfo).function).filter(Boolean))];
 const isGround=BOARD.isGroundLine(effectiveLine);
 const isUnconnected=BOARD.isUnconnectedTrace?.(effectiveLine)===true;
 // A selected pin is headed by its own name, never by another part's pin on the net (issue #295).
 const lonePinName=(!row||row.name==='Via')&&namedFunctions.length===1?namedFunctions[0]:'';
 const displayFunction=isGround?'':(selectedPin.function||lonePinName);
 const pinFunctionNote=namedFunctions.length?`Pin designations on this net: ${namedFunctions.join(', ')}`:'';
 const net=isGround?'GROUND':(row?signalName(row):signalName(pads[0]||{}));
 const qaWarnings=BOARD.traceWarnings(effectiveLine,relatedLineIds);
 const reportLink=BOARD.manifest.dataQualityReport?`<button class="report-link" type="button" aria-haspopup="dialog" data-report-line="${esc(effectiveLine)}">View details in data quality report</button>`:'';
 const warningHtml=qaWarnings.length?`<div class="trace-qa-warning"><strong>Source-data note for this ${isUnconnected?'endpoint':'connection'}</strong><ul>${qaWarnings.join('')}</ul>${reportLink}</div>`:'';
 const source=row?`${row.name}${selectedPin.number?' · pin '+selectedPin.number:''}`:'Search result';
 const part=row?row.value:'';
 if(mode==='lock')$('clearTrace').disabled=false;
 $('selectedInfo').innerHTML=`<div class="hint">${isUnconnected?'SOURCE PAD LABEL · NOT A NET':displayFunction?'PIN FUNCTION / DESIGNATION':'PCB SIGNAL'}</div><div class="signal-name">${esc(displayFunction||net)}</div><div class="net-id">${isUnconnected?'Source label (not a PCB net)':'PCB net'}: <strong>${esc(net)}</strong> · ${esc(isUnconnected?(BOARD.unconnectedTraceLabel?.(effectiveLine)||'LINE0 · isolated endpoint'):effectiveLine)}</div><p class="pin-summary">${esc(source)}${part?' · '+esc(part):''}${selectedPin.function?' · pin function: '+esc(selectedPin.function):''}</p><div>${[...new Set(visiblePads.map(p=>p.layer))].map(x=>`<span class="pill">${esc(x)}</span>`).join('')}<span class="pill">${visiblePads.length} ${isUnconnected?'source endpoint record(s)':'connected component pads'}</span><span class="pill">${vias.length} vias</span></div>${pinFunctionNote?`<p class="hint">${esc(pinFunctionNote)}</p>`:''}${warningHtml}`;
 if(visiblePads.length){
  const sorted=[...visiblePads].sort((a,b)=>a.layer.localeCompare(b.layer)||a.name.localeCompare(b.name)||String(a.pinInfo||'').localeCompare(String(b.pinInfo||''),undefined,{numeric:true,sensitivity:'base'}));
  $('connectedPads').innerHTML=`<div class="tablewrap"><table><thead><tr><th>Layer</th><th>Location</th><th>Part / Value</th><th>Pin</th></tr></thead><tbody>${sorted.map(p=>`<tr data-dot="${esc(p.id)}"><td>${esc(p.layer)}</td><td><strong>${esc(p.name)}</strong></td><td>${esc(p.value)}</td><td>${esc(p.pinInfo)}</td></tr>`).join('')}</tbody></table></div>`;
  // Connected-pad clicks are handled by one delegated listener on the stable container.
 }else $('connectedPads').innerHTML='<span class="muted">No component pads are listed on this connection.</span>';
 if(mode==='lock'){lockedInfoHtml=$('selectedInfo').innerHTML;lockedPadsHtml=$('connectedPads').innerHTML;}
 if(center&&clickedDot)centerOnSvgElement(clickedDot,9);
}
function canonicalLineId(lineId){return BOARD.canonicalTraceId(lineId);}
function isLockedNet(lineId){return !!selectedLine&&canonicalLineId(lineId)===selectedLine;}
// at: where the board was clicked, or nothing when the pad was chosen in another way.
function selectDot(dot,center=false,fromConnectedList=false,preserveSide=false,at=null){clearHover();const row=DOT_MAP.get(dot);if(!row){$('selectedInfo').innerHTML=`<strong>No pin record</strong><p>${esc(dot)}</p>`;return}
 // This also covers every endpoint on the same selected net.
 const selected=fromConnectedList?null:findSelection(canonicalLineId(row.traceId),dot);
 if(selected){
  chooseSelection(selected,center===true);
  if(center!==true||activeSelection!==selected)return;
 }
 const targetLayer=BOARD.manifest.layerToSide[row.layer]||BOARD.manifest.defaultSide;if(!preserveSide&&targetLayer!==side)setSide(targetLayer);
 if(selected)centerOnSvgElement(dot,9);
 else if(fromConnectedList&&activeSelection){Object.assign(activeSelection,{rawLine:row.traceId,dot});traceSelection(activeSelection);showSelections();}
 else addSelection(row.traceId,dot,null,{center:center===true,at});
 if(center==='preserve-zoom')panCenterOnSvgElement(dot);
}
function selectSvgTrack(id,at=null){clearHover();const line=ELEMENT_TO_LINE.get(id);
 // Every copper/flash object in a selected net is recorded with it, so any highlighted segment counts as
 // the trace. The line comparison is retained as a fallback for shared/mapped geometry.
 const selected=findSelection(line?canonicalLineId(line):null,id);
 if(selected)chooseSelection(selected,false);
 else if(line)addSelection(line,null,id,{at});
}
// ---- Several selected traces (issue #236) ----
// Every selected trace is an item in this list, in the order picked. selectedLine, selectedDot, selectedElements,
// selectedElementIds and selectedOriginElement always describe the active one, which "Connection details" shows.
// An item that is not saved is an ordinary single selection: it has no card, and the next click replaces it.
const MAX_SELECTIONS=12;        // the number of trace colours in css/explorer.css
const LARGE_SELECTION=2000;     // a net with more shapes than this does not pulse
let projectPanel=null;           // the repair project's tab, from js/projects.js; a trace that is picked takes its place
let selections=[],activeSelection=null,multiSelect=false,multiSelectHeld=false,selectionOrder=0;
const platform=()=>typeof navigator==='undefined'?'':navigator.platform;
const selectingSeveral=()=>multiSelect||multiSelectHeld;
const traceColour=item=>'trace-colour-'+(item.colour+1);
const findSelection=(line,id)=>selections.find(item=>item.line===line)||selections.find(item=>item.ids.has(id))||null;
const unsavedSelection=()=>selections.find(item=>!item.saved)||null;
// Leaves the active trace highlighted, and lets the variables describe another.
function releaseActive(){selectedOriginElement?.classList.remove('origin-pulse');selectedOriginElement=null;selectedElements=[];selectedElementIds=new Set();activeSelection=null;}
function traceSelection(item,center=false){
 traceLine(item.rawLine,item.dot,center,'lock',item.origin);
 item.els=selectedElements;item.ids=selectedElementIds;item.info=lockedInfoHtml;item.pads=lockedPadsHtml;activeSelection=item;
}
function activateSelection(item){
 clearHover();projectPanel?.showConnection();item.used=++selectionOrder;if(item===activeSelection)return;
 releaseActive();activeSelection=item;
 selectedLine=item.line;selectedDot=item.dot;selectedElements=item.els;selectedElementIds=item.ids;lastSelectedPadForPersistence=item.dot;
 selectedOriginElement=artworkElement(item.dot||item.origin);selectedOriginElement?.classList.add('origin-pulse');
 lockedInfoHtml=item.info;lockedPadsHtml=item.pads;$('selectedInfo').innerHTML=item.info;$('connectedPads').innerHTML=item.pads;
 scheduleBoardViewSave();
}
// at: where the board was clicked, for the pin.
function addSelection(rawLine,dot,origin,{center=false,at=null}={}){
 const line=canonicalLineId(rawLine);if(!LINE_BY_ID[line]){traceLine(rawLine);return;}
 const previous=unsavedSelection(),saved=selectingSeveral();
 if(previous){if(saved)previous.saved=true;else dropSelection(previous);}
 if(selections.length>=MAX_SELECTIONS){showSelections();showBoardMessage(`You can select up to ${MAX_SELECTIONS} traces. Remove one first.`);return;}
 let colour=0;while(selections.some(item=>item.colour===colour))colour++;
 const item={rawLine,line,dot,origin,home:dot||origin,colour,saved,used:++selectionOrder,isGround:BOARD.isGroundLine(line)};
 releaseActive();traceSelection(item,center);selections.push(item);showSelections();projectPanel?.showConnection();
 if(!saved&&at)showTracePin(item,at);
}
// Takes the highlight off one trace. A shape that it shares with another selected trace stays highlighted.
function dropSelection(item){
 stopTracePulse();hideTracePin();
 for(const el of item.els)el.classList.remove('net-selected','opposite-side-ghost','opposite-side-ground-ghost','trace-quiet',traceColour(item));
 item.card?.remove();selections=selections.filter(other=>other!==item);
 for(const other of selections)for(const el of other.els)if(item.ids.has(el.id))el.classList.add('net-selected');
 if(item===activeSelection)releaseActive();
}
function removeSelection(item){
 if(selections.length===1){clearTrace();return;}
 const wasActive=item===activeSelection;dropSelection(item);
 if(wasActive)activateSelection(selections.reduce((a,b)=>b.used>a.used?b:a));
 showSelections();
}
// A click on a selected trace, or a search result on one. While several are being selected a click removes it;
// otherwise it removes an ordinary selection, as ever, and makes a saved trace the active one.
function chooseSelection(item,searched){
 if(selectingSeveral()?!searched:!item.saved){removeSelection(item);return;}
 activateSelection(item);showSelections();
}
// A click on an empty part of the board clears an ordinary selection only.
function clickEmptyBoard(){
 if(selectingSeveral()){clearHover();return;}
 const item=unsavedSelection();
 if(item)removeSelection(item);else if(!selections.length)clearTrace();else clearHover();
}
// Colours, glow and cards. A single ordinary selection keeps the highlight colour of the PCB palette. Only the active
// trace glows: the glow is what makes many traces slow to draw as live SVG. The active one is done last, so
// that it keeps the glow on a shape it shares.
function showSelections(){
 const coloured=selections.length>1||selections.some(item=>item.saved);
 for(const item of [...selections.filter(other=>other!==activeSelection),activeSelection]){
  if(!item)continue;
  const colour=traceColour(item),quiet=item!==activeSelection;
  for(const el of item.els){el.classList.toggle(colour,coloured);el.classList.toggle('trace-quiet',quiet);}
 }
 refreshOppositeGhosts();showTraceCards();scheduleBoardViewSave();
}
function saveSelection(){const item=unsavedSelection();if(!item)return;item.saved=true;hideTracePin();showSelections();}
function showMultiSelect(){
 const button=$('multiSelect');if(!button)return;
 const on=selectingSeveral(),key=window.PCBKeyboard?.multiSelectKey(platform());
 button.classList.toggle('is-on',on);button.setAttribute('aria-pressed',String(on));button.setAttribute('aria-label','Select several traces');
 button.title='Select several traces: '+(on?'on':'off'+(key?` (or hold ${key.name})`:''));
}
// What the guided test (js/guided-test.js) can see and do. Places are in the coordinates of the view, which is turned and
// mirrored as the board is, and a box has its middle, width and height.
function testView(){
 const measured=new Map();
 return {
  board:BOARD,markCards,
  selection:()=>activeSelection&&{line:activeSelection.line,dot:activeSelection.dot},
  title:()=>activeSelection?cardText(activeSelection).signal:'',
  // What the connection of a pad is called, as if that pad were selected.
  titleOf(id){const line=canonicalLineId(DOT_MAP.get(id)?.traceId);return cardText({line,dot:id,isGround:BOARD.isGroundLine(line)}).signal;},
  hidePin:hideTracePin,showPin(){if(activeSelection)showTracePin(activeSelection);},
  // Selects a pad. On the connection that is already in view, only the pad changes.
  select(id,center=false){const same=canonicalLineId(DOT_MAP.get(id)?.traceId)===activeSelection?.line;selectDot(id,center&&!same,same);},
  showPanel(){if(document.querySelector('main').classList.contains('panel-collapsed'))$('panelExpand').click();},
  pads:line=>PADS_BY_LINE.get(line)||BOARD.relatedTraceIds(line).flatMap(id=>PADS_BY_LINE.get(id)||[]),
  lineOf:id=>canonicalLineId(DOT_MAP.get(id)?.traceId),
  side:()=>side,sideOf:id=>BOARD.manifest.layerToSide[DOT_MAP.get(id)?.layer]||BOARD.manifest.defaultSide,sideName:key=>BOARD.manifest.sides[key]?.label||key,turnTo:setSide,
  previewing:()=>hoverLine!==null,
  shown:viewBounds,   // a box of the artwork as it is shown, with x and y in its middle
  box(id){
   if(!measured.has(id)){const el=artworkElement(id),b=el&&artworkBounds(el);measured.set(id,b?{x:b.x,y:b.y,width:b.width,height:b.height,round:el.tagName.toLowerCase()==='circle'}:null);}
   const b=measured.get(id);return b&&{...viewBounds(b),round:b.round};
  },
  frame(){const rect=viewerRect();return {x:vb.x+vb.w/2,y:vb.y+vb.h/2,scale:viewScale(vb,rect),width:rect.width,height:rect.height};},
  // Where the undocked connection panel lies over the board area, in pixels from its corner, or null.
  panelRect(){
   const own=document.querySelector('main').classList.contains('panel-floating')&&$('infoPanel')?.getBoundingClientRect(),area=viewerRect();if(!own?.width)return null;
   const x=Math.max(0,own.left-area.left),y=Math.max(0,own.top-area.top),w=Math.min(area.width,own.right-area.left)-x,h=Math.min(area.height,own.bottom-area.top)-y;return w>0&&h>0?{x,y,w,h}:null;
  },
  fullWidth:()=>readBoardViewBox().w,
  move({x,y,w,h}){vb={x:x-w/2,y:y-h/2,w,h};setViewBox();},
  wheel:event=>svg.dispatchEvent(new WheelEvent('wheel',event)),
  theme:()=>document.body.getAttribute('data-pcb-colour'),
  // For "Show verified" (js/verified-copper.js): the artwork's own shapes, in its own coordinates.
  element:artworkElement,holes:()=>[...artworkElement(overlayAnchorId())?.querySelectorAll('.hole')||[]].map(el=>el.id),ghostSides:()=>Object.keys(BOARD.manifest.sides).filter(isGhostSide),sideOfLayer:layer=>BOARD.manifest.layerToSide[layer]||null,show:showExtras,
  size:id=>{const el=artworkElement(id);return el&&artworkBounds(el);},
  middle(id){const el=artworkElement(id),b=el&&artworkBounds(el);return b?{x:b.x+b.width/2,y:b.y+b.height/2}:null;},
  showOrigin(on){selectedOriginElement?.classList.toggle('origin-pulse',on);}
 };
}
let boardMessageTimer=0;
function showBoardMessage(text){
 const box=$('boardMessage');if(!box)return;
 box.textContent=text;box.hidden=false;clearTimeout(boardMessageTimer);boardMessageTimer=setTimeout(()=>{box.hidden=true;},4000);
}

// The cards over the board, one for each saved trace.
function cardText(item){
 const pads=PADS_BY_LINE.get(item.line)||[],row=item.dot?DOT_MAP.get(item.dot):null,pin=row?getPinParts(row.pinInfo):{number:'',function:''};
 let signal=item.isGround?'GROUND':signalName(row||pads[0]||{});
 // A name made up by the PCB software says nothing, so the pin's function is shown when there is one.
 if(!signal||/^(N\$|NET|LINE)/i.test(signal))signal=pin.function||signal||item.line;
 return {part:row?row.name:'Track',pin:row&&row.name!=='Via'?pin.number:'',signal};
}
const DOUBLE_CLICK_MS=500,HOVER_PULSE_DELAY_MS=120,TOUCH_PULSE_MS=3000;
// Shows a selected trace in the panel and zooms to all of it, with "Show opposite" on, because the view makes room
// for the other sides too.
function showWholeSelection(item){
 hidePadTooltip();turnOnGhosts();activateSelection(item);showSelections();
 return zoomToSelection();
}
// For a middle press: stops the browser's autoscroll. That also stops the press from taking the cursor out of the
// search box, which the board shortcuts need, so do that here.
function stopAutoscroll(ev){
 if(ev.button!==1)return;
 ev.preventDefault();
 if(document.activeElement!==document.body)document.activeElement?.blur?.();
}
function makeTraceCard(item){
 const element=(tag,name,text='')=>{const el=document.createElement(tag);el.className=name;el.textContent=text;return el;};
 const text=cardText(item),card=element('div','trace-card '+traceColour(item)),open=element('button','trace-card-open'),close=element('button','trace-card-close','×');
 const part=element('span','trace-card-part',text.part);
 if(text.pin)part.append(element('span','trace-card-pin',` · pin ${text.pin}`));
 open.type=close.type='button';open.append(part,element('span','trace-card-signal',text.signal));
 close.title='Remove this trace';close.setAttribute('aria-label',`Remove ${text.part}${text.pin?` pin ${text.pin}`:''}, ${text.signal}`);
 let touched=false,lastClick=-Infinity,delay=0;
 // The whole card, with its coloured edge, but not the cross.
 const onCard=ev=>!close.contains(ev.target);
 card.addEventListener('pointerdown',ev=>{touched=ev.pointerType!=='mouse';});
 card.addEventListener('click',ev=>{
  if(!onCard(ev))return;
  // Counted here, because not every touch browser sends a double click event.
  const twice=ev.timeStamp-lastClick<DOUBLE_CLICK_MS;lastClick=twice?-Infinity:ev.timeStamp;
  hideTracePin();activateSelection(item);showSelections();
  if(twice)showSelectionHome(item);
  if(touched)pulseTrace(item,TOUCH_PULSE_MS);
 });
 // A middle click zooms to the whole trace, as it does on the board.
 card.addEventListener('mousedown',stopAutoscroll);
 card.addEventListener('auxclick',ev=>{
  if(ev.button!==1||!onCard(ev))return;
  ev.preventDefault();lastClick=-Infinity;hideTracePin();showWholeSelection(item);
 });
 close.addEventListener('click',()=>{
  const cards=[...$('traceCards').querySelectorAll('.trace-card-close')],next=cards[cards.indexOf(close)+1]||cards[cards.indexOf(close)-1],focused=document.activeElement===close;
  removeSelection(item);if(focused&&next)next.focus();
 });
 card.addEventListener('pointerenter',ev=>{if(ev.pointerType==='mouse'){clearTimeout(delay);delay=setTimeout(()=>pulseTrace(item),HOVER_PULSE_DELAY_MS);}});
 card.addEventListener('pointerleave',ev=>{if(ev.pointerType==='mouse'){clearTimeout(delay);stopTracePulse();}});
 open.addEventListener('focus',()=>{if(open.matches(':focus-visible'))pulseTrace(item);});
 open.addEventListener('blur',stopTracePulse);
 card.append(open,close);return card;
}
// The card of a net that the open project has tests on has the colour of its result, which its title says in words.
// resultOf(line): 'pass', 'fail', 'retest' or null.
const CARD_RESULTS={pass:'Pass',fail:'Fail',retest:'Retest'};
function markCards(resultOf){
 for(const {card,line} of selections){
  if(!card)continue;
  const result=resultOf(line);if((card.dataset.result||null)===result)continue;
  if(result){card.dataset.result=result;card.firstChild.title=CARD_RESULTS[result];}else{delete card.dataset.result;card.firstChild.removeAttribute('title');}
 }
}
function showTraceCards(){
 const box=$('traceCards'),clear=$('clearAllTraces');
 if(box&&clear){
  const saved=selections.filter(item=>item.saved);
  for(const item of saved){
   if(!item.card){item.card=makeTraceCard(item);box.insertBefore(item.card,clear);}
   item.card.classList.toggle('is-active',item===activeSelection);item.card.firstChild.setAttribute('aria-pressed',String(item===activeSelection));
  }
  clear.hidden=saved.length<2;
 }
 const keep=$('keepTrace');if(keep)keep.hidden=!activeSelection||activeSelection.saved;
 keepCardsClear();projectPanel?.selectionChanged();
}
// An undocked connection panel can lie over the cards (issue #251). If it would hide any of them, or Clear all,
// they wrap in the wider space beside it instead. With too little room on both sides they stay as they are.
const CARD_GAP=8,CARD_ROOM=160;
function keepCardsClear(){
 const box=$('traceCards'),panel=$('infoPanel');if(!box?.style||!box.children||!panel)return;
 box.style.left=box.style.right='';
 if(!document.querySelector('main')?.classList?.contains('panel-floating'))return;
 const over=panel.getBoundingClientRect();
 const hidden=[...box.children].some(card=>{const r=card.getBoundingClientRect();return r.width>0&&r.left<over.right&&r.right>over.left&&r.top<over.bottom&&r.bottom>over.top;});
 if(!hidden)return;
 const board=box.parentElement.getBoundingClientRect(),before=over.left-board.left,after=board.right-over.right;
 if(Math.max(before,after)<CARD_ROOM+CARD_GAP)return;
 if(before>=after)box.style.right=Math.round(board.right-over.left+CARD_GAP)+'px';
 else box.style.left=Math.round(over.right-board.left+CARD_GAP)+'px';
}
// Brings the pad or track first clicked to the middle of the view, on its own side, at the same zoom.
function showSelectionHome(item){
 const el=artworkElement(item.home);if(!el)return;
 const owner=getElementSide(el);if(owner&&owner!==side)setSide(owner);
 panCenterOnSvgElement(item.home);
}

// The pulse shown while a card is pointed at: a copy of the trace in the pulse colour, laid over the board, fades in
// and out. So the board is drawn once more, to dim the other traces, and not for every step of the pulse.
let pulsingTrace=null,tracePulseTimer=0;
function syncTracePulse(){if(pulsingTrace)$('tracePulse').setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);}
function pulseTrace(item,duration=0){
 const layer=$('tracePulse');if(!layer||!selections.includes(item))return;
 stopTracePulse();pulsingTrace=item;
 for(const other of selections)if(other!==item&&other.els.length<=LARGE_SELECTION)for(const el of other.els)if(!item.ids.has(el.id))el.classList.add('trace-dim');
 if(item.els.length<=LARGE_SELECTION){
  const board=artworkElement('svg_drawbox')?.cloneNode(false),groups=new Map();if(!board)return;
  board.removeAttribute('id');
  for(const el of item.els){
   let group=groups.get(el.parentNode);
   if(!group){group=el.parentNode.cloneNode(false);group.removeAttribute('id');groups.set(el.parentNode,group);board.append(group);}
   const copy=el.cloneNode(false);copy.removeAttribute('id');copy.classList.remove('origin-pulse','trace-quiet',...Array.from({length:MAX_SELECTIONS},(_,colour)=>traceColour({colour})));group.append(copy);
  }
  layer.replaceChildren(board);layer.classList.toggle('is-dark',item.card?.classList.contains('trace-colour-7')===true);layer.style.display='block';syncTracePulse();
 }
 if(duration)tracePulseTimer=setTimeout(stopTracePulse,duration);
}
function stopTracePulse(){
 clearTimeout(tracePulseTimer);if(!pulsingTrace)return;
 pulsingTrace=null;const layer=$('tracePulse');layer.style.display='none';layer.replaceChildren();
 for(const item of selections)if(item.els.length<=LARGE_SELECTION)for(const el of item.els)el.classList.remove('trace-dim');
}

// The pin beside an ordinary selection saves it as a card. It goes after five seconds, or when the view moves.
const TRACE_PIN_MS=5000,TRACE_PIN_FADE_MS=350;
let tracePinTimer=0,padPositions=null;
function hideTracePin(){const pin=$('tracePin');if(!pin||pin.hidden)return;clearTimeout(tracePinTimer);pin.hidden=true;pin.classList.remove('is-leaving');}
function startTracePinTimer(){
 const pin=$('tracePin');clearTimeout(tracePinTimer);
 tracePinTimer=setTimeout(()=>{pin.classList.add('is-leaving');tracePinTimer=setTimeout(hideTracePin,TRACE_PIN_FADE_MS);},TRACE_PIN_MS);
}
function showTracePin(item,at){
 const pin=$('tracePin');if(!pin)return;
 const rect=viewerRect(),scale=viewScale(vb,rect),middle=b=>{const v=viewBounds(b);return {x:(v.x-vb.x-vb.w/2)*scale+rect.width/2,y:(v.y-vb.y-vb.h/2)*scale+rect.height/2,r:Math.max(v.width,v.height)*scale/2};};
 const own=item.dot&&artworkBounds(artworkElement(item.dot)),from=own?middle(own):{x:at.x-rect.left,y:at.y-rect.top,r:6};
 pin.classList.remove('is-leaving');pin.hidden=false;
 const size=pin.offsetWidth,gap=Math.min(from.r,40)*.75+4;
 // The pads are measured once, because measuring them is slow with live SVG.
 if(!padPositions)padPositions=[...DOT_MAP.keys()].map(artworkElement).filter(Boolean).map(el=>[getElementSide(el),artworkBounds(el)]).filter(([,box])=>box);
 const near=[];
 for(const [owner,box] of padPositions){if(owner&&owner!==side)continue;const p=middle(box);if(Math.abs(p.x-from.x)<90&&Math.abs(p.y-from.y)<90)near.push(p);}
 // Of the four corners round the pad, the one that covers the fewest other pads. A mouse click leaves the pad's
 // tooltip showing, which is drawn over the pin (issue #314). So the corner opposite the tooltip is tried first, on
 // whichever side of the pointer the tooltip is, and the tooltip's own corner is used only if no other place fits.
 const tip=$('padTooltip'),over=at&&tip&&!tip.hidden?tip.getBoundingClientRect():null;
 const across=over&&over.left<at.x?1:over?-1:1,down=over&&over.top<at.y?1:-1;
 const corner=(h,v)=>({x:h>0?from.x+gap:from.x-gap-size,y:v>0?from.y+gap:from.y-gap-size});
 const places=over?[corner(across,down),corner(-across,down),corner(across,-down),{...corner(-across,-down),tooltips:true}]
  :[corner(1,-1),corner(-1,-1),corner(1,1),corner(-1,1)];
 // By an edge of the view, where only the tooltip's corner may fit, the other three are also tried moved inside it.
 const inside=(value,length)=>Math.max(4,Math.min(value,length-size-4));
 if(over)places.push(...places.slice(0,3).map(p=>({x:inside(p.x,rect.width),y:inside(p.y,rect.height)})));
 const underTooltip=({x,y})=>!!over&&x+rect.left<over.right&&x+rect.left+size>over.left&&y+rect.top<over.bottom&&y+rect.top+size>over.top;
 let best=null;
 for(const place of places){
  const {x,y}=place,outside=x<4||y<4||x+size>rect.width-4||y+size>rect.height-4;
  const covers=near.filter(p=>p.x>x-3&&p.x<x+size+3&&p.y>y-3&&p.y<y+size+3).length+(place.tooltips||underTooltip(place)?100:0)+(outside?1000:0);
  if(!best||covers<best.covers)best={x,y,covers};
 }
 pin.style.left=Math.round(best.x)+'px';pin.style.top=Math.round(best.y)+'px';startTracePinTimer();
}

// The whole set is saved with the board view, so each board gets its own back after a change of board or of
// "Accelerated rendering", a reload, or closing the app (issue #254).
function selectionsToSave(){
 return {multiSelect,active:selections.indexOf(activeSelection),items:selections.map(({rawLine,dot,origin,home,colour,saved,used})=>({rawLine,dot,origin,home,colour,saved,used}))};
}
// What was stored is untrusted: anything that does not fit this board is left out. True if a trace came back.
function restoreSelections(kept=APP_SETTINGS.boardView?.selections){
 if(!Array.isArray(kept?.items))return false;
 multiSelect=kept.multiSelect===true;showMultiSelect();
 let active=null;
 const shape=id=>id&&typeof id==='string'&&artworkElement(id)?id:null;
 for(const [index,entry] of kept.items.slice(0,MAX_SELECTIONS).entries()){
  if(!entry||typeof entry.rawLine!=='string')continue;
  const colour=entry.colour,dot=DOT_MAP.has(entry.dot)?entry.dot:null,origin=shape(entry.origin);
  // A later version of the app can have moved the pad or track to another trace, so ask the board, not the record.
  const rawLine=(dot?DOT_MAP.get(dot).traceId:ELEMENT_TO_LINE.get(origin))||entry.rawLine,line=canonicalLineId(rawLine);
  if(!Object.prototype.hasOwnProperty.call(LINE_BY_ID,line)||!Number.isInteger(colour)||colour<0||colour>=MAX_SELECTIONS)continue;
  if(selections.some(item=>item.line===line||item.colour===colour)||(entry.saved!==true&&unsavedSelection()))continue;
  const item={rawLine,line,dot,origin,home:shape(entry.home)||dot||origin,colour,saved:entry.saved===true,used:Number.isInteger(entry.used)?entry.used:0,isGround:BOARD.isGroundLine(line)};
  selectionOrder=Math.max(selectionOrder,item.used);releaseActive();traceSelection(item);selections.push(item);
  if(index===kept.active)active=item;
 }
 if(!selections.length)return false;
 if(active)activateSelection(active);showSelections();return true;
}
function setupMultiSelect(){
 const button=$('multiSelect'),pin=$('tracePin'),keep=$('keepTrace'),clear=$('clearAllTraces');if(!button||!pin||!keep||!clear)return;
 button.onclick=()=>{multiSelect=!multiSelect;if(multiSelect)saveSelection();hideTracePin();showMultiSelect();scheduleBoardViewSave();};
 pin.onclick=keep.onclick=saveSelection;clear.onclick=clearTrace;
 pin.addEventListener('pointerenter',()=>{clearTimeout(tracePinTimer);pin.classList.remove('is-leaving');});
 pin.addEventListener('pointerleave',()=>{if(!pin.hidden)startTracePinTimer();});
 $('tracePulse')?.setAttribute('preserveAspectRatio','xMidYMid meet');
 // Holding the key turns it on until the key is let go. A window that loses focus never hears that.
 const key=window.PCBKeyboard?.multiSelectKey(platform())?.key;
 const hold=on=>{if(multiSelectHeld===on)return;multiSelectHeld=on;if(on)hideTracePin();showMultiSelect();};
 document.addEventListener('keydown',ev=>{if(key&&ev.key===key&&!window.PCBKeyboard.isTextEntry(ev.target)&&!document.querySelector('dialog[open]'))hold(true);});
 document.addEventListener('keyup',ev=>{if(ev.key===key)hold(false);});
 window.addEventListener('blur',()=>hold(false));
 document.addEventListener('visibilitychange',()=>{if(document.hidden)hold(false);});
 showMultiSelect();
}
// Saved traces (issue #278). A menu under the bookmark icon saves the selected traces under a name, and lists the ones
// saved on this board. Each is a record in the storage service's "projects" store, with the same description of the
// traces as the board view has, so restoreSelections() brings them back. That store needs IndexedDB; without it
// the menu says that nothing can be saved, rather than keep something that would be lost.
// The user is shown "circuits" (the owner's choice, December 2026). In the code and in stored data they are traces.
const SAVED_KIND='savedTraces',SAVED_NAME_MAX=60;
// By name, ignoring capitals, with numbers in number order.
const savedOrder=new Intl.Collator('en-GB',{sensitivity:'base',numeric:true});
const countCircuits=n=>n===1?'1 circuit':n+' circuits';
const savedLines=items=>items.map(item=>canonicalLineId(item.rawLine)).sort().join('\n');
// What was stored is untrusted. A record that cannot be shown is left where it is and not listed.
async function readSavedTraces(){
 const list=[];
 for(const record of await window.PCBStorage.getByIndex('projects','boardId',BOARD.manifest.id)){
  if(record?.kind!==SAVED_KIND||typeof record.id!=='string'||typeof record.name!=='string'||!record.name.trim()||!Array.isArray(record.traces?.items))continue;
  const items=record.traces.items.filter(item=>typeof item?.rawLine==='string').slice(0,MAX_SELECTIONS);
  if(items.length)list.push({record,name:record.name.trim().slice(0,SAVED_NAME_MAX),items,when:new Date(record.updatedAt)});
 }
 return list.sort((a,b)=>savedOrder.compare(a.name,b.name));
}
// The circuits that come with the board, from its adapter (issue #371). They look like saved sets to the menu, but are
// never stored, so they cannot be deleted, renamed or exported. To change one, show it and save it under a name.
function builtInTraces(){
 return (BOARD.builtInCircuits||[]).map(({name,pads},i)=>{
  const items=pads.map((dot,colour)=>({rawLine:DOT_MAP.get(dot)?.traceId,dot,home:dot,colour,saved:true,used:colour+1})).filter(item=>item.rawLine).slice(0,MAX_SELECTIONS);
  return {record:{id:'builtIn:'+i,traces:{active:0}},name,items,when:new Date(NaN),builtIn:true};
 }).filter(one=>one.items.length);
}
function saveTracesAs(name,replaced){
 const now=new Date().toISOString(),traces=selectionsToSave();
 // Every trace of a saved set comes back as a card, also one that was an ordinary selection.
 for(const item of traces.items)item.saved=true;
 const id=replaced?.record.id||`${SAVED_KIND}:${BOARD.manifest.id}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`;
 return window.PCBStorage.put('projects',{id,kind:SAVED_KIND,boardId:BOARD.manifest.id,name,createdAt:replaced?.record.createdAt||now,updatedAt:now,traces}).then(()=>id);
}
// Replaces the selection with a saved one, and shows all of it: on a side where one of its traces was picked, zoomed
// so that every trace is in view.
function showSavedTraces(saved){
 // A built-in set leaves Select several traces as it is.
 clearTrace();restoreSelections({...(saved.builtIn?{multiSelect}:{}),...saved.record.traces,items:saved.items});
 const missing=saved.items.length-selections.length;
 if(missing)showBoardMessage(`${missing} of the ${countCircuits(saved.items.length)} in \u201c${saved.name}\u201d could not be found on this board.`);
 if(!selections.length)return;
 // A few pads are in the board's records but not in its artwork. Their record says which side they are on.
 const homeSide=item=>{const el=artworkElement(item.home);return el?getElementSide(el):BOARD.manifest.layerToSide[DOT_MAP.get(item.home)?.layer];};
 const sides=[activeSelection,...selections].map(item=>item&&homeSide(item)).filter(Boolean);
 if(sides.length&&!sides.includes(side))setSide(sides[0]);
 zoomToSelection(selections.flatMap(item=>item.els));
}
function setupSavedTraces(){
 const button=$('savedTraces'),menu=$('savedMenu');if(!button||!menu||typeof menu.replaceChildren!=='function')return;
 const make=(tag,name='',text='')=>{const el=document.createElement(tag);if(name)el.className=name;if(text)el.textContent=text;if(tag==='button')el.type='button';return el;};
 const TRASH='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 10.5v5.5M14 10.5v5.5"/></svg>';
 const builtIn=builtInTraces();
 let saved=[],asking=null,problem='',opening=0;
 const canSave=()=>window.PCBStorage.describe().projectStorageAvailable;
 // As tall as its list, down to the bottom of the screen; only then does the list scroll. Where the panel is low, as on
 // a phone, there can be more room above the icon, so then it opens upwards and grows to the top.
 const place=()=>{
  const EDGE=8,GAP=6,at=button.getBoundingClientRect(),below=innerHeight-at.bottom-GAP-EDGE,above=at.top-GAP-EDGE;
  const list=menu.querySelector('.saved-list'),scrolled=list?.scrollTop||0;
  menu.style.maxHeight='none';
  const up=menu.offsetHeight>below&&above>below;
  menu.style.maxHeight=Math.floor(up?above:below)+'px';if(list)list.scrollTop=scrolled;
  menu.style.left=Math.max(EDGE,Math.min(innerWidth-menu.offsetWidth-EDGE,at.right-menu.offsetWidth))+'px';
  menu.style.top=(up?at.top-GAP-menu.offsetHeight:at.bottom+GAP)+'px';
 };
 const close=(focusButton=false)=>{opening++;menu.hidden=true;button.classList.remove('is-on');button.setAttribute('aria-expanded','false');if(focusButton)button.focus();};
 // The colours of the traces, as on their cards.
 const dots=items=>{const box=make('span','saved-dots');for(const {colour} of items)if(Number.isInteger(colour)&&colour>=0&&colour<MAX_SELECTIONS)box.append(make('i',traceColour({colour})));return box;};
 const rowOf=id=>[...menu.querySelectorAll('.saved-item')].find(row=>row.dataset.saved===id);
 // Does something to the store, then reads it again, so that the list is always what is really there.
 const change=async(work,failed)=>{
  problem='';let result;
  try{result=await work();}catch(error){console.warn(failed,error);problem=failed;}
  try{saved=await readSavedTraces();}catch(error){console.warn('Unable to read the saved traces.',error);problem=problem||'The saved circuits could not be read.';}
  if(!menu.hidden)draw();
  return result;
 };
 const saveForm=()=>{
  const form=make('form','saved-row'),name=make('input'),save=make('button','','Save'),note=make('p','saved-note');
  name.type='text';name.maxLength=SAVED_NAME_MAX;name.autocomplete='off';name.placeholder='Name, e.g. Green video output';name.setAttribute('aria-label','Name for the saved circuits');
  save.type='submit';save.disabled=true;note.setAttribute('role','status');
  const same=()=>saved.find(one=>savedOrder.compare(one.name,name.value.trim())===0);
  name.addEventListener('input',()=>{
   const old=same();save.disabled=!name.value.trim();save.textContent=old?'Replace':'Save';
   note.textContent=old?`\u201c${old.name}\u201d is already saved. Replace it with ${selections.length===1?'this circuit':`these ${countCircuits(selections.length)}`}?`:'';place();
  });
  form.addEventListener('submit',async event=>{
   event.preventDefault();const text=name.value.trim();if(!text||save.disabled)return;
   save.disabled=true;
   const id=await change(()=>saveTracesAs(text,same()),'The circuits could not be saved. The browser may be out of space.');
   const row=id&&!menu.hidden&&rowOf(id);if(row){row.scrollIntoView({block:'nearest'});row.querySelector('.saved-open').focus({preventScroll:true});}
  });
  form.append(name,save);return [form,note];
 };
 const savedRow=(one,shown)=>{
  const row=make('div','saved-item');row.dataset.saved=one.record.id;
  if(asking===one.record.id){
   const ask=make('div','saved-ask'),yes=make('button','is-danger','Delete'),no=make('button','','Cancel');
   yes.addEventListener('click',async()=>{yes.disabled=true;asking=null;await change(()=>window.PCBStorage.remove('projects',one.record.id),'It could not be deleted.');if(!menu.hidden)menu.focus();});
   no.addEventListener('click',()=>{asking=null;draw();rowOf(one.record.id)?.querySelector('.saved-delete').focus();});
   ask.append(make('span','',`Delete \u201c${one.name}\u201d?`),yes,no);row.append(ask);return row;
  }
  const open=make('button','saved-open'),about=make('span','saved-about'),remove=make('button','saved-delete');
  about.append(dots(one.items),make('span','',countCircuits(one.items.length)+(Number.isNaN(one.when.getTime())?'':' \u00b7 '+one.when.toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'}))));
  if(savedLines(one.items)===shown){row.classList.add('is-shown');about.append(make('b','','Shown now'));}
  open.title='Show these circuits';open.append(make('span','saved-name',one.name),about);
  // A click made with the keyboard has no count, and goes on from the icon.
  open.addEventListener('click',event=>{close(event.detail===0);showSavedTraces(one);});
  if(one.builtIn){row.append(open);return row;}
  remove.title='Delete';remove.setAttribute('aria-label','Delete '+one.name);remove.innerHTML=TRASH;
  remove.addEventListener('click',()=>{asking=one.record.id;draw();rowOf(asking)?.querySelector('.saved-ask button:last-child').focus();});
  row.append(open,remove);return row;
 };
 function draw(){
  const scrolled=menu.querySelector('.saved-list')?.scrollTop||0,top=make('section','saved-new');
  top.append(make('h3','','Save selected circuits'));
  if(!canSave())top.append(make('p','','This browser does not let the app store saved circuits here, so they cannot be saved.'));
  else if(selections.length<2)top.append(make('p','','Select two or more circuits to save them together under a name.'));
  else{const chosen=make('div','saved-chosen');chosen.append(dots(selections),make('span','',countCircuits(selections.length)+' selected'));top.append(chosen,...saveForm());}
  if(problem){const warning=make('p','saved-note',problem);warning.setAttribute('role','alert');top.append(warning);}
  menu.replaceChildren(top);
  // The user's circuits come first, with a line between them and the board's own. Only a screen reader gets the names.
  const groups=[['Your saved circuits',saved],['Built-in circuits',builtIn]].filter(([,sets])=>sets.length);
  if(groups.length){
   const list=make('section','saved-list'),shown=savedLines(selections);
   for(const [title,sets] of groups){
    const group=make('div',sets===builtIn?'saved-group is-built-in':'saved-group');group.setAttribute('role','group');group.setAttribute('aria-label',title);
    group.append(...sets.map(one=>savedRow(one,shown)));list.append(group);
   }
   menu.append(list);list.scrollTop=scrolled;
  }
  place();
 }
 button.addEventListener('click',async()=>{
  if(!menu.hidden){close();return;}
  const turn=++opening;asking=null;problem='';saved=[];
  button.classList.add('is-on');button.setAttribute('aria-expanded','true');
  if(canSave())await change(()=>{});
  if(turn!==opening)return;
  menu.hidden=false;draw();
  // On a touch screen the name box is left alone, because the on-screen keyboard would cover the list.
  const name=window.matchMedia?.('(pointer:fine)')?.matches?menu.querySelector('input'):null;(name||menu).focus({preventScroll:true});
 });
 document.addEventListener('pointerdown',event=>{if(!menu.hidden&&!menu.contains(event.target)&&!button.contains(event.target))close();},true);
 menu.addEventListener('focusout',event=>{const to=event.relatedTarget;if(to&&!menu.contains(to)&&!button.contains(to))close();});
 // Ahead of the board's shortcuts, where Esc clears the selection.
 document.addEventListener('keydown',event=>{if(event.key!=='Escape'||menu.hidden)return;event.preventDefault();event.stopPropagation();close(true);},true);
 window.addEventListener('resize',()=>{if(!menu.hidden)place();});
}
// Search results (issues #93 and #302). One row per pin, under headings that open and close:
// js/search-results.js arranges them. The arrow keys move a highlight through the headings and rows
// while the cursor stays in the search box (aria-activedescendant), so Space and letters still type.
// Where a pin has more than one side, a side must be chosen: a click on its button, or ← → and
// Enter. Enter alone picks the highlighted result, or the only result, when it has one side;
// js/keyboard.js holds those rules.
let activeSearchResult=-1,activeSearchSide=-1,searchItems=[],searchMatches=[],searchRowCache=null;
// Which headings the user has opened or closed. Forgotten when the search box is emptied.
const searchOpenGroups=new Map();
// Every pin and via of the board as rows, made at the first search.
function searchRows(){
 if(searchRowCache)return searchRowCache;
 const order=Object.keys(BOARD.manifest.sides||{}),toSide=BOARD.manifest.layerToSide||{};
 const layers=Object.keys(toSide).sort((a,b)=>order.indexOf(toSide[a])-order.indexOf(toSide[b]));
 const placeOf=record=>{const el=artworkElement(record.id);if(!el)return null;try{const b=artworkBounds(el);return b&&Number.isFinite(b.x)?{x:b.x+b.width/2,y:b.y+b.height/2}:null;}catch{return null;}};
 searchRowCache=window.PCBSearch.buildRows(BOARD.pads,{sides:layers,netOf:record=>BOARD.canonicalTraceId(record.traceId),placeOf});
 return searchRowCache;
}
const sideLabel=layer=>BOARD.manifest.sides?.[BOARD.manifest.layerToSide?.[layer]]?.label||layer;
function searchNetLabel(record){const name=signalName(record);return name==='Unlabelled net'?`Unlabelled net ${BOARD.canonicalTraceId(record.traceId)}`:name;}
function searchRowHtml(row,index){
 const p=row.record,one=row.sides.length===1;
 const title=row.via?`<strong>Via</strong> ${esc(p.value)}`:`<strong>${esc(p.name)}</strong> · pin ${esc(row.pin||'—')}`;
 const detail=row.via?searchNetLabel(p):[...new Set([p.value,getPinParts(p.pinInfo).function,signalName(p)].filter(Boolean))].join(' · ');
 const label=row.via?`Via ${p.value}`:`${p.name} pin ${row.pin||'—'}`;
 const buttons=row.sides.map((s,i)=>`<span role="gridcell"><button type="button" class="search-side" id="searchResult-${index}-side-${i}" data-dot="${esc(s.record.id)}" aria-label="${esc(`${label}, ${sideLabel(s.layer)}`)}">${esc(sideLabel(s.layer))}</button></span>`).join('');
 return `<div role="row" class="search-row${one?' is-single':''}${row.sides.length>2?' is-wide':''}" id="searchResult-${index}" aria-selected="false"><div role="gridcell" class="search-text"><span>${title}</span><small>${esc(detail)}</small></div><div class="search-sides" role="presentation">${buttons}</div></div>`;
}
function searchGroupHtml(group,index){
 return `<div role="row"><div role="gridcell"><button type="button" class="search-group" id="searchResult-${index}" data-group="${esc(group.key)}" aria-expanded="${group.open}"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M5 3l4 4-4 4"/></svg><span>${esc(group.title)}</span><span class="search-count">${group.rows.length}</span></button></div></div>`;
}
// Draws the matching rows under their headings. The rows of a closed heading are not made, so a
// search with thousands of vias stays quick.
function renderSearchResults(){
 const box=$('searchResults');searchItems=[];
 let html='';
 for(const group of window.PCBSearch.groupRows(searchMatches,searchNetLabel)){
  group.open=searchOpenGroups.get(group.key)??group.startsOpen;
  html+=searchGroupHtml(group,searchItems.push({group})-1);
  if(group.open)for(const row of group.rows)html+=searchRowHtml(row,searchItems.push({row})-1);
 }
 box.innerHTML=html||'<div class="hint">No matching pad, component or signal.</div>';
}
// What the highlight is on: a heading, a row, or one side button of a row.
function setActiveSearchResult(index,sideIndex=-1){
 const box=$('searchResults'),input=$('search');
 for(const el of box?.querySelectorAll?.('.is-active')||[]){el.classList.remove('is-active');if(el.getAttribute('role')==='row')el.setAttribute('aria-selected','false');}
 const item=searchItems[index],current=item&&$(`searchResult-${index}`);
 activeSearchResult=current?index:-1;activeSearchSide=current&&item.row?sideIndex:-1;
 if(!current){input?.removeAttribute('aria-activedescendant');return;}
 current.classList.add('is-active');
 let lit=current;
 if(item.row){
  current.setAttribute('aria-selected','true');
  // A row with one side shows it chosen; with more, none is until the user chooses.
  const chosen=window.PCBKeyboard.enterResultIndex(sideIndex,item.row.sides.length),button=$(`searchResult-${index}-side-${chosen}`);
  if(button){button.classList.add('is-active');if(item.row.sides.length>1)lit=button;}
 }
 input?.setAttribute('aria-activedescendant',lit.id);
 if(typeof current.scrollIntoView==='function')current.scrollIntoView({block:'nearest'});
}
function toggleSearchGroup(key,open){
 const box=$('searchResults'),at=searchItems.findIndex(item=>item.group?.key===key);if(at<0)return;
 const group=searchItems[at].group,next=open??!group.open;if(next===group.open)return;
 const highlighted=activeSearchResult>=0,focused=document.activeElement?.getAttribute?.('data-group')===key,scroll=box.scrollTop;
 searchOpenGroups.set(key,next);activeSearchResult=-1;renderSearchResults();box.scrollTop=scroll;
 const now=searchItems.findIndex(item=>item.group?.key===key);
 if(highlighted)setActiveSearchResult(now);
 if(focused)$(`searchResult-${now}`)?.focus();
}
function closeSearchResults(){const box=$('searchResults');if(box)box.classList.remove('is-open');const input=$('search');if(input)input.setAttribute('aria-expanded','false');if(activeSearchResult>=0)setActiveSearchResult(-1);}
function openSearchResults(){const box=$('searchResults');if(!box||!box.childElementCount)return;box.classList.add('is-open');const input=$('search');if(input)input.setAttribute('aria-expanded','true');sizeSearchResults();}
// A pick by click or Enter. The cursor then leaves the search box, so the board shortcuts work at
// once; the search text stays, and / returns to it.
function chooseSearchResult(dot){closeSearchResults();selectDot(dot,true);const input=$('search');if(input&&typeof input.blur==='function')input.blur();}
function sizeSearchResults(){const box=$('searchResults'),input=$('search');if(!box||!box.childElementCount||!input)return;const anchor=input.getBoundingClientRect();const left=Math.max(8,Math.min(anchor.left,window.innerWidth-168));const width=Math.max(160,Math.min(420,window.innerWidth-left-8));box.style.left=`${left}px`;box.style.top=`${anchor.bottom+4}px`;box.style.width=`${width}px`;const top=box.getBoundingClientRect().top;const available=Math.max(80,window.innerHeight-top-12);box.style.maxHeight=`${available}px`;}
function showSearchResults(query){
 activeSearchResult=-1;activeSearchSide=-1;
 const input=$('search');if(input)input.removeAttribute('aria-activedescendant');
 const q=query.trim().toLowerCase(),box=$('searchResults');
 if(!q){searchOpenGroups.clear();searchItems=[];searchMatches=[];box.innerHTML='';closeSearchResults();box.style.maxHeight='';return;}
 searchMatches=searchRows().filter(row=>window.PCBSearch.matches(row,q));
 renderSearchResults();box.scrollTop=0;
 openSearchResults();
}
function handleSearchKey(e){
 if(e.key==='Escape'){e.preventDefault();closeSearchResults();return;}
 const K=window.PCBKeyboard;if(!K||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
 const box=$('searchResults'),isOpen=box.classList.contains('is-open'),item=isOpen?searchItems[activeSearchResult]:null;
 if(e.key==='ArrowDown'||e.key==='ArrowUp'){
  if(!searchItems.length)return;e.preventDefault();
  if(!isOpen)openSearchResults();
  setActiveSearchResult(K.nextResultIndex(activeSearchResult,searchItems.length,e.key));
 }else if(e.key==='ArrowLeft'||e.key==='ArrowRight'){
  // With nothing highlighted, these move the text cursor as usual.
  if(!item||e.shiftKey)return;e.preventDefault();
  if(item.group)toggleSearchGroup(item.group.key,e.key==='ArrowRight');
  else if(item.row.sides.length>1)setActiveSearchResult(activeSearchResult,K.nextSideIndex(activeSearchSide,item.row.sides.length,e.key));
 }else if(e.key==='Enter'){
  // The "No matching…" message is not a result, and closed results cannot be picked.
  if(!isOpen)return;
  if(item?.group){e.preventDefault();toggleSearchGroup(item.group.key);return;}
  // With nothing highlighted, the only result, even one under a closed heading.
  const row=item?item.row:searchMatches.length===1?searchMatches[0]:null;if(!row)return;
  const at=K.enterResultIndex(item?activeSearchSide:-1,row.sides.length);
  if(at>=0){e.preventDefault();chooseSearchResult(row.sides[at].record.id);}
 }
}
function setupSearchResults(){
 const box=$('searchResults');if(!box?.addEventListener)return;
 // The cursor stays in the search box while the list is used with a mouse or a finger.
 box.addEventListener('mousedown',e=>{if(e.target.closest?.('.search-row,.search-group'))e.preventDefault();});
 box.addEventListener('click',e=>{
  const group=e.target.closest('[data-group]');
  if(group){toggleSearchGroup(group.dataset.group);return;}
  // A row with one side picks it from anywhere; with more, only its side buttons do.
  const button=e.target.closest('[data-dot]')||e.target.closest('.search-row.is-single')?.querySelector('[data-dot]');
  if(button)chooseSearchResult(button.dataset.dot);
 });
}
function applyBoardViewportClip(){
 const spec=BOARD.manifest.viewportClip;
 if(!spec)return;
 const d=String(spec.d||'').trim(),margin=Number(spec.margin??0);
 if(!d||!Number.isFinite(margin)||margin<0)throw new Error('Board viewport clip is invalid; expected a path and a non-negative margin.');
 const drawbox=svg.querySelector('#svg_drawbox');
 if(!drawbox)throw new Error('Board viewport clip requires the SVG #svg_drawbox group.');
 const groups=Array.from(drawbox.children).filter(el=>el.localName==='g'&&el.id!=='pcb_board');
 if(!groups.length)throw new Error('Board viewport clip found no artwork layers to mask.');
 const ns=svg.namespaceURI||'http://www.w3.org/2000/svg';
 let defs=svg.querySelector('defs');
 if(!defs){defs=document.createElementNS(ns,'defs');svg.insertBefore(defs,svg.firstChild);}
 const clip=document.createElementNS(ns,'clipPath');
 const clipId='pcb-viewport-clip-'+BOARD.manifest.id;
 clip.setAttribute('id',clipId);
 clip.setAttribute('clipPathUnits','userSpaceOnUse');
 const shape=document.createElementNS(ns,'path');
 shape.setAttribute('d',d);shape.setAttribute('fill','#fff');
 if(margin>0){
  shape.setAttribute('stroke','#fff');shape.setAttribute('stroke-width',String(margin*2));
  shape.setAttribute('stroke-linecap','round');shape.setAttribute('stroke-linejoin','round');
 }
 clip.appendChild(shape);defs.appendChild(clip);
 // The outline group holds the board colour, drawn below; clip every artwork layer.
 for(const group of groups)group.setAttribute('clip-path',`url(#${clipId})`);
}
// Issue #313: only the board itself is in board colour. The source's frame rectangle, which fills its whole
// canvas, is drawn instead as the board's edge: the outline that clips the artwork or, on a board whose artwork
// is not clipped, the manifest's boardEdge. Everything outside it is the background, like the rest of the viewport. The
// path is in board coordinates, so it flips and turns with the board.
function drawBoardColourToEdge(){
 const outlineId=BOARD.manifest.svg.outlineId,edge=BOARD.manifest.boardEdge||BOARD.manifest.viewportClip?.d;
 if(!outlineId||!edge)return;
 const frame=svg.querySelector('#'+CSS.escape(outlineId))?.querySelector('.frame');if(!frame)return;
 const shape=document.createElementNS(svg.namespaceURI||'http://www.w3.org/2000/svg','path');
 shape.setAttribute('class','frame');shape.setAttribute('d',edge);
 frame.replaceWith(shape);
}
function loadSvg(){
 $('svgHost').innerHTML=BOARD.svg;
 svg=$('svgHost').querySelector('svg');
 svg.id=BOARD.manifest.svg.runtimeId;svg.classList.add('pcb-board-svg');svg.removeAttribute('style');svg.setAttribute('width','100%');svg.setAttribute('height','100%');svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);svg.setAttribute('preserveAspectRatio','xMidYMid meet');svg.style.backgroundColor='var(--viewport-bg)';
 // Mark board-defined structural elements with engine-level classes so the
 // shared stylesheet never depends on a board's SVG IDs.
 const outlineId=BOARD.manifest.svg.outlineId;if(outlineId)svg.querySelector('#'+CSS.escape(outlineId))?.classList.add('pcb-board-outline');
 const sideGroupIds=new Set(Object.values(BOARD.manifest.sides||{}).flatMap(config=>Object.keys(config.groups||{})));
 for(const groupId of sideGroupIds)svg.querySelector('#'+CSS.escape(groupId))?.classList.add('pcb-side-layer');
 applyBoardViewportClip();drawBoardColourToEdge();
 setSide(side);applyTheme(chosenColour()||BOARD.manifest.defaultTheme);
 // Before the canvas starts watching its size, so that it always redraws with the view already resized.
 watchViewerSize();
 startRenderer();
 refreshOverlay();
 // Do not rely on Element.closest() for SVG click targets; walk to the
 // nearest identified SVG object explicitly.
 const identifiedTarget=ev=>{
  let target=artworkTarget(ev);
  while(target && target!==svg && !target.id) target=target.parentNode;
  return target?.id?target:null;
 };
 // A click can be on a transparent pad target or on a copper track itself.
 svg.addEventListener('click',ev=>{
  // Do not let a drag gesture turn into a pad/track selection.
  if(suppressNextClick){suppressNextClick=false;return;}
  if(projectPanel?.boardClicked(ev))return;
  const target=identifiedTarget(ev);
  if(!target)return;
  const id=target.id,at={x:ev.clientX,y:ev.clientY};
  if(id.startsWith(BOARD.manifest.svg.padIdPrefix)&&DOT_MAP.has(id)){ev.stopPropagation();if(!projectPanel?.padClicked(id))selectDot(id,false,false,false,at);return;}
  if(ELEMENT_TO_LINE.has(id)){if(!projectPanel?.lineClicked(canonicalLineId(ELEMENT_TO_LINE.get(id))))selectSvgTrack(id,at);return;}
  if(target===svg||id===svg.id||(BOARD.manifest.svg.outlineId&&id===BOARD.manifest.svg.outlineId)){if(!projectPanel?.lineClicked(null))clickEmptyBoard();}
 });
 // A middle click, or a long press on a touch screen, selects like a left click and then zooms to the whole
 // connection. On a connection that is already selected it only zooms: unlike a left click, it never
 // clears the selection. "Show opposite" is turned on, because the view makes room for the other sides too.
 const selectAndZoom=id=>{
  if(!id)return false;
  const isPad=id.startsWith(BOARD.manifest.svg.padIdPrefix)&&DOT_MAP.has(id);
  const line=isPad?DOT_MAP.get(id).traceId:ELEMENT_TO_LINE.get(id);
  if(!line)return false;
  const selected=()=>findSelection(canonicalLineId(line),id);
  if(selected())return showWholeSelection(selected());
  hidePadTooltip();turnOnGhosts();
  if(isPad)selectDot(id,false);else selectSvgTrack(id);
  return !!selected()&&zoomToSelection();
 };
 let middlePress=null;
 svg.addEventListener('mousedown',stopAutoscroll);
 svg.addEventListener('auxclick',ev=>{
  if(ev.button!==1)return;
  ev.preventDefault();
  const press=middlePress;middlePress=null;
  // Not during a left-button drag or a pinch, nor when the mouse moved between press and release.
  if(!press||drag||pinch||Math.abs(ev.clientX-press.x)+Math.abs(ev.clientY-press.y)>4)return;
  selectAndZoom(identifiedTarget(ev)?.id);
 });
 // The long press. A finger that moves far enough to drag, a second finger, or lifting it, calls it off.
 const LONG_PRESS_MS=500;
 let longPressTimer=null,lastPointerType='';
 const cancelLongPress=()=>{if(longPressTimer!==null)clearTimeout(longPressTimer);longPressTimer=null;};
 const startLongPress=(id,pointerId)=>{
  cancelLongPress();
  longPressTimer=setTimeout(()=>{
   longPressTimer=null;
   const at=pointers.get(pointerId);
   if(!at||!drag||drag.moved||pinch||pointers.size!==1||!selectAndZoom(id))return;
   // Lifting the finger must not also count as a tap, which would clear the selection. If the finger
   // moves on instead, it drags the new view.
   suppressNextClick=true;drag={x:at.x,y:at.y,view:{...vb},moved:false};
  },LONG_PRESS_MS);
 };
 // A browser may open its own menu on a long press. The right mouse button keeps its menu.
 svg.addEventListener('contextmenu',ev=>{if(lastPointerType==='touch'||lastPointerType==='pen')ev.preventDefault();});
 // Hover previews are limited to source pads plus explicitly declared board-specific
 // pad-shaped copper paths. Ordinary copper-track hover remains disabled.
 svg.addEventListener('pointermove',ev=>{
  // The board moves with the pointer during a drag, so what was under it at the press still is. A lookup here
  // would be made before the first move has panned the view, and could light a net that nothing clears (issue #327).
  if(drag)return;
  let t=artworkTarget(ev);while(t&&t!==svg&&!t.id)t=t.parentNode;
  const id=t?.id||'';
  const padId=id.startsWith(BOARD.manifest.svg.padIdPrefix)&&DOT_MAP.has(id)?id:null;
  const row=padId?DOT_MAP.get(padId):null;
  const geometryLineId=padId?null:hoverablePadGeometryLine(t,id);
  const hoverTargetId=padId||(geometryLineId?id:null);
  if(ev.pointerType==='touch'||!row||row.name==='Via')hidePadTooltip();
  else showPadTooltip(row,ev,Boolean(projectPanel?.isNetVerified(padId)));
  if(hoverPad?.id===hoverTargetId)return;
  if(hoverPad||hoverElements.length)clearHover();
  if(projectPanel?.isTesting())return;    // the panel has the test, or a component is being chosen, so another net does not take its place
  if(padId&&padId!==selectedDot&&row){
   hoverPad=t;hoverPad.classList.add('pad-hover');traceLine(row.traceId,padId,false,'hover');
  }else if(geometryLineId&&!isLockedNet(geometryLineId)){
   hoverPad=t;traceLine(geometryLineId,null,false,'hover');
  }
 });
 svg.addEventListener('pointerleave',()=>{clearHover();hidePadTooltip();});
 svg.addEventListener('wheel',ev=>{ev.preventDefault();const f=ev.deltaY<0?.88:1.14,rect=viewerRect();vb=zoomViewAt(vb,f,rect,ev.clientX,ev.clientY);markViewportMoving();scheduleViewBox()},{passive:false});
 // Pointer events support mouse drag-pan and two-finger touch pinch. No pointer
 // capture is used: delegated clicks must still see the original pad element.
 const pointDistance=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
 const pointMid=(a,b)=>({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
 const beginPinch=()=>{
  const pts=[...pointers.values()].slice(0,2);if(pts.length!==2)return;
  drag=null;svg.classList.remove('dragging');
  pinch={distance:Math.max(1,pointDistance(pts[0],pts[1])),view:{...vb},mid:pointMid(pts[0],pts[1])};
  suppressNextClick=true;
 };
 svg.addEventListener('pointerdown',ev=>{
  lastPointerType=ev.pointerType;cancelLongPress();
  if(ev.pointerType==='mouse'&&ev.button!==0){middlePress=ev.button===1?{x:ev.clientX,y:ev.clientY}:null;return;}
  pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
  if(renderer&&ev.pointerType==='touch')artworkTarget(ev); // Notes the shape touched.
  if(pointers.size>=2){beginPinch();return;}
  suppressNextClick=false;
  drag={x:ev.clientX,y:ev.clientY,view:{...vb},moved:false};
  if(ev.pointerType==='touch'||ev.pointerType==='pen')startLongPress(identifiedTarget(ev)?.id,ev.pointerId);
 });
 window.addEventListener('pointermove',ev=>{
  if(!pointers.has(ev.pointerId))return;
  pointers.set(ev.pointerId,{x:ev.clientX,y:ev.clientY});
  const rect=viewerRect();
  if(pointers.size>=2){
   const pts=[...pointers.values()].slice(0,2),mid=pointMid(pts[0],pts[1]);
   if(!pinch)beginPinch();
   const distance=Math.max(1,pointDistance(pts[0],pts[1]));
   const factor=pinch.distance/distance;
   vb=zoomViewAt(pinch.view,factor,rect,mid.x,mid.y);
   suppressNextClick=true;markViewportMoving();scheduleViewBox();return;
  }
  if(!drag)return;
  const dx=ev.clientX-drag.x,dy=ev.clientY-drag.y;
  if(Math.abs(dx)+Math.abs(dy)>4)drag.moved=true;
  if(drag.moved){
   svg.classList.add('dragging');
   hidePadTooltip();
   const s=viewScale(drag.view,rect);
   vb.x=drag.view.x-dx/s;
   vb.y=drag.view.y-dy/s;
   markViewportMoving();scheduleViewBox();
  }
 });
 const endPointer=ev=>{
  cancelLongPress();touchTargets.delete(ev.pointerId);releasedAt={x:ev.clientX,y:ev.clientY};
  if(!pointers.has(ev.pointerId))return;
  pointers.delete(ev.pointerId);
  if(pinch){pinch=null;suppressNextClick=true;}
  if(pointers.size===1){
   const remaining=[...pointers.values()][0];
   drag={x:remaining.x,y:remaining.y,view:{...vb},moved:true};
  }else if(pointers.size===0){
   if(drag)suppressNextClick=drag.moved||suppressNextClick;
   drag=null;svg.classList.remove('dragging');
  }
 };
 window.addEventListener('pointerup',endPointer);
 window.addEventListener('pointercancel',endPointer);
}
function init(){
 const connectedPadsContainer=$('connectedPads');
 if(connectedPadsContainer&&!connectedPadsContainer.dataset.navigationBound){
  connectedPadsContainer.dataset.navigationBound='1';
  connectedPadsContainer.addEventListener('click',ev=>{
   const row=ev.target.closest('tr[data-dot]');
   if(!row||!connectedPadsContainer.contains(row))return;
   ev.preventDefault();
   if(projectPanel?.listClicked(row.dataset.dot)){if(getElementSide(artworkElement(row.dataset.dot))===side)hidePadTooltip();return;}
   selectDot(row.dataset.dot,'preserve-zoom',true);
  });
 }

 const meta=BOARD.manifest;
 // A single side-toggle follows the selected board's manifest side order.
 const sideEntries=Object.entries(meta.sides||{}),sideToggle=$('sideToggle');
 if(sideEntries.length>1&&sideToggle){
  sideToggle.onclick=()=>{const keys=sideEntries.map(([key])=>key);setSide(keys[(keys.indexOf(side)+1)%keys.length]);};
  updateSideToggle();
 }else if(sideToggle)sideToggle.hidden=true;
 if(!BOARD_ADDRESS)document.title=meta.title; // A board's own page already has its title.
 const heading=document.getElementById('appTitle');if(heading)heading.textContent=meta.headerTitle;
 const subtitle=document.getElementById('appSubtitle');if(subtitle)subtitle.textContent=meta.headerSubtitle;
 const boardLabel=document.querySelector('.boardarea');if(boardLabel)boardLabel.setAttribute('aria-label',meta.boardAriaLabel);
 const reportLink=$('qualityReportLink');if(reportLink)reportLink.hidden=!meta.dataQualityReport;

 const prefs=APP_PREFERENCES;
 const boardSelect=$('boardSelect');
 if(boardSelect){
  for(const board of (window.PCB_BOARD_REGISTRY||[])){
   const option=document.createElement('option');
   option.value=board.id;option.textContent=board.label;
   boardSelect.appendChild(option);
  }
  boardSelect.value=meta.id;
  boardSelect.addEventListener('change',()=>switchBoard(boardSelect.value));
  // On computers and tablets the list is replaced by a grid of pictures (issue #293).
  window.PCBBoardMenu?.attach(boardSelect,{root:APP_ROOT,colour:()=>chosenColour()||meta.defaultTheme});
  // Back can bring this page back as it was left, with the menu turned off and naming the next board.
  window.addEventListener('pageshow',event=>{
   if(!event.persisted)return;
   boardSelect.disabled=false;boardSelect.value=BOARD.manifest.id;
   if(BOARD_ADDRESS)persistPreference('lastBoardId',BOARD.manifest.id);
  });
 }
 const requestedTheme=prefs.pcbColour;
 showChosenColour(Object.prototype.hasOwnProperty.call(THEMES,requestedTheme)?requestedTheme:meta.defaultTheme);
 chosenBackground=prefs.backgroundColour??null;
 ghostOpposite=prefs.showOppositeSide===true;ghostInner=prefs.showInnerSides===true&&boardHasInnerSides();showGhostControl();
 const acceleratedRendering=$('acceleratedRendering');
 if(acceleratedRendering){acceleratedRendering.checked=prefs.acceleratedRendering!==false;acceleratedRendering.disabled=!!benchmarkDrawing;acceleratedRendering.addEventListener('change',()=>setAcceleratedRendering(acceleratedRendering.checked));}
 const mainElement=document.querySelector('main');
 const savedPanelWidth=Number(prefs.panelWidth);
 if(Number.isFinite(savedPanelWidth)&&savedPanelWidth>=270&&savedPanelWidth<=650)mainElement.style.setProperty('--panel-width',savedPanelWidth+'px');
 if(prefs.panelCollapsed===true)mainElement.classList.add('panel-collapsed');
 const savedPanelHeight=Number(prefs.panelHeight);if(Number.isFinite(savedPanelHeight)&&savedPanelHeight>=180&&savedPanelHeight<=600)mainElement.style.setProperty('--panel-height',savedPanelHeight+'px');
 const floatingPanel=setupFloatingPanel(mainElement,prefs);
 loadSvg();setupOverlayControl();
 // #status is empty, and so hidden, unless there is something to report: the loaders write startup
 // errors there, and here it says when browser storage is limited or unavailable.
 const storageMode=APP_SETTINGS.storage?.mode;
 const statusElement=$('status');if(statusElement)statusElement.textContent=rendererNotice||(storageMode==='indexeddb'?'':storageMode==='localStorage'?'Settings-only storage':storageMode==='sessionStorage'?'Session-only storage':'Browser storage unavailable');
 $('fit').onclick=fitBoard;$('zoomIn').onclick=()=>zoom(.8);$('zoomOut').onclick=()=>zoom(1.25);$('clearTrace').onclick=clearTrace;
 $('pcbColour').onchange=e=>{applyTheme(e.target.value);persistPreference('pcbColour',e.target.value);};
 $('backgroundColour').onchange=e=>{chosenBackground=e.target.value;persistPreference('backgroundColour',chosenBackground);showBackground(chosenColour());renderer?.stylesChanged();};
 $('showOppositeSide').onchange=stepGhosts;
 $('panelCollapse').onclick=()=>{document.querySelector('main').classList.add('panel-collapsed');layoutChanged();persistPreference('panelCollapsed',true);};
 $('panelExpand').onclick=()=>{document.querySelector('main').classList.remove('panel-collapsed');layoutChanged();persistPreference('panelCollapsed',false);};
 const settingsToggle=$('settingsToggle'),settingsMenu=$('settingsMenu');
 const closeSettings=restoreFocus=>{settingsMenu.hidden=true;settingsToggle.setAttribute('aria-expanded','false');if(restoreFocus)settingsToggle.focus();};
 // The menu stops at the bottom of the window and scrolls (issue #286). Where it starts depends on how the
 // header has wrapped, so it is measured.
 const fitSettingsMenu=()=>{if(!settingsMenu.hidden)settingsMenu.style.maxHeight=Math.max(0,window.innerHeight-settingsMenu.getBoundingClientRect().top-8)+'px';};
 settingsToggle.addEventListener('click',()=>{const opening=settingsMenu.hidden;settingsMenu.hidden=!opening;settingsToggle.setAttribute('aria-expanded',String(opening));fitSettingsMenu();});
 window.addEventListener('resize',fitSettingsMenu);
  const resetViewSettings=$('resetViewSettings');
  if(resetViewSettings)resetViewSettings.addEventListener('click',async()=>{
   if(!window.confirm('Reset all view settings to their defaults? This will reset the current board view and connection panel layout, and turn off this board\'s opposite transparency.'))return;
   closeSettings();await flushPreferenceSaves();
   for(const key of ['panelWidth','panelHeight','panelCollapsed','panelUndocked','panelPosition','padsCollapsed','showOppositeSide','showInnerSides','testWindow','testMapWindow','pinWindow','powerPointsShown','showVerified']){
    try{await window.PCBStorage.remove('preferences',key);}catch(error){console.warn('Unable to reset view preference '+key,error);}
   }
   mainElement.style.removeProperty('--panel-width');mainElement.style.removeProperty('--panel-height');mainElement.classList.remove('panel-collapsed');floatingPanel.reset();projectPanel?.resetWindows();layoutChanged();
   ghostOpposite=ghostInner=false;showGhostControl();
   setSide(meta.defaultSide);setOverlayOpacity(0);
   fitBoard();clearTrace();multiSelect=false;showMultiSelect();await persistBoardViewNow();settingsToggle.focus();
  });
 settingsMenu.addEventListener('click',event=>{if(event.target.closest('a'))closeSettings();});
 document.addEventListener('pointerdown',event=>{if(!event.target.closest('.settings-wrap'))closeSettings();});
 document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!settingsMenu.hidden){event.preventDefault();closeSettings(true);}});
 const fullscreenToggle=$('fullscreenToggle');
 const fullscreenAvailable=typeof document.documentElement.requestFullscreen==='function'&&document.fullscreenEnabled!==false;
 let fullscreenError='';
 const updateFullscreenButton=()=>{const active=Boolean(document.fullscreenElement);fullscreenToggle.setAttribute('aria-pressed',String(active));fullscreenToggle.title=active?'Exit fullscreen':fullscreenError||'Enter fullscreen';fullscreenToggle.setAttribute('aria-label',fullscreenToggle.title);fullscreenToggle.classList.toggle('active',active);};
 fullscreenToggle.disabled=!fullscreenAvailable;
 fullscreenToggle.onclick=async()=>{if(!fullscreenAvailable)return;fullscreenError='';try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch(error){fullscreenError='Fullscreen could not be enabled in this browser';}updateFullscreenButton();};
 document.addEventListener('fullscreenchange',()=>{updateFullscreenButton();layoutChanged();});
 // The browser's own fullscreen, such as F11, sends no fullscreenchange event.
 if(typeof window.matchMedia==='function')window.matchMedia('(display-mode: fullscreen)').addEventListener?.('change',layoutChanged);
 if(!fullscreenAvailable)fullscreenError='Fullscreen is not supported by this browser';
 updateFullscreenButton();
 window.addEventListener('resize',sizeSearchResults);
 let resizing=false;const grip=$('panelResize');
 // Must match the stacked-layout media queries in css/explorer.css.
 const STACKED_LAYOUT_QUERY='(max-width: 900px) and (min-height: 501px), (max-width: 900px) and (orientation: portrait), (max-width: 559px)';
 const narrowPanel=()=>window.matchMedia(STACKED_LAYOUT_QUERY).matches;
 const finishResize=()=>{if(!resizing)return;resizing=false;const main=document.querySelector('main');if(narrowPanel()){const height=parseFloat(main.style.getPropertyValue('--panel-height'));if(Number.isFinite(height))schedulePreferenceSave('panelHeight',Math.max(180,Math.min(600,height)));}else{const width=parseFloat(main.style.getPropertyValue('--panel-width'));if(Number.isFinite(width))schedulePreferenceSave('panelWidth',Math.max(270,Math.min(650,width)));}};
 grip.addEventListener('pointerdown',e=>{resizing=true;grip.setPointerCapture(e.pointerId);e.preventDefault();});
 grip.addEventListener('pointermove',e=>{if(!resizing)return;const r=mainElement.getBoundingClientRect();if(narrowPanel())mainElement.style.setProperty('--panel-height',Math.max(180,Math.min(600,r.bottom-e.clientY))+'px');else mainElement.style.setProperty('--panel-width',Math.max(270,Math.min(650,r.right-e.clientX))+'px');layoutChanged();});
 grip.addEventListener('pointerup',finishResize);grip.addEventListener('pointercancel',finishResize);
 const searchInput=$('search');
 searchInput.addEventListener('input',e=>showSearchResults(e.target.value));
 searchInput.addEventListener('focus',openSearchResults);
 searchInput.addEventListener('keydown',handleSearchKey);
 setupSearchResults();
 document.addEventListener('pointerdown',ev=>{
  const target=ev.target;
  if(target instanceof Element&&(target.closest('#search')||target.closest('#searchResults')))return;
  closeSearchResults();
 });
 setupMultiSelect();setupSavedTraces();
 setupKeyboardShortcuts(settingsToggle,closeSettings);
 setupReadingWindow(settingsToggle,closeSettings);
 projectPanel=window.PCBProjects?.attach({board:meta,preferences:prefs,beforeOpen:()=>{closeSettings(false);closeSearchResults();},switchBoard,layoutChanged,say:showBoardMessage,view:testView()})||null;
 window.PCBTour?.attach({board:BOARD,selectPad:(id,at)=>selectDot(id,false,false,false,at),view:testView()});
 window.PCBBackup?.attach({opener:settingsToggle,beforeOpen:()=>{closeSettings(false);closeSearchResults();},afterDelete:types=>{if(types.includes('projects'))projectPanel?.drop();if(types.includes('settings'))openAsNew();else window.location.reload();}});
 // The bootstrap loads the selected board's own saved view. Restoring that
 // board's pad is safe on both normal reopen and board switching: a board with
 // no prior selection has no pad to restore, and another board's selection is
 // never carried across.
}
// The connection panel can be undocked, to float over the board, and moved by its bar (issue #251).
// Its floating size is always worked out from its docked size, which stays in --panel-width and --panel-height,
// so docking it puts it back exactly as it was.
function setupFloatingPanel(mainElement,prefs){
 const panel=$('infoPanel'),bar=$('panelBar'),button=$('panelUndock'),padsToggle=$('padsToggle');
 if(!panel||!bar||!button||!padsToggle)return {reset(){}};
 const INSET=12;
 let place=null,move=null;
 const floating=()=>mainElement.classList.contains('panel-floating');
 // Set on the panel, not on <main>: a change there makes the browser check the style of every shape of a board
 // drawn as SVG, which made moving the panel very slow.
 const setPx=(name,value)=>panel.style.setProperty(name,Math.round(value)+'px');
 // The bar always stays on the screen, so the panel can always be moved back and docked.
 const showPlace=()=>{
  const area=mainElement.getBoundingClientRect(),limit=(value,most)=>Math.max(0,Math.min(Math.max(0,most),value));
  place={x:limit(place.x,area.width-panel.offsetWidth),y:limit(place.y,area.height-bar.offsetHeight)};
  setPx('--float-x',place.x);setPx('--float-y',place.y);keepCardsClear();
 };
 const floatPanel=()=>{
  mainElement.classList.remove('panel-floating','panel-collapsed');
  const area=mainElement.getBoundingClientRect(),docked=panel.getBoundingClientRect();
  setPx('--float-width',docked.width-2*INSET);setPx('--float-height',docked.height-2*INSET);
  if(!place)place={x:docked.left-area.left+INSET,y:docked.top-area.top+INSET};
  mainElement.classList.add('panel-floating');showPlace();
 };
 const showButton=()=>{
  const on=floating();button.classList.toggle('is-on',on);button.setAttribute('aria-pressed',String(on));
  button.title=on?'Dock panel':'Undock panel';button.setAttribute('aria-label','Undock panel');
 };
 const setPadsCollapsed=on=>{
  mainElement.classList.toggle('pads-collapsed',on);padsToggle.setAttribute('aria-expanded',String(!on));
  padsToggle.title=on?'Show connected pads':'Hide connected pads';padsToggle.setAttribute('aria-label',padsToggle.title);
 };
 const dock=()=>{move=null;bar.classList.remove('is-moving');mainElement.classList.remove('panel-floating');showButton();keepCardsClear();};
 button.addEventListener('click',()=>{
  if(floating())dock();else{place=null;floatPanel();showButton();}
  layoutChanged();persistPreference('panelUndocked',floating());
  if(floating())persistPreference('panelPosition',place);
 });
 padsToggle.addEventListener('click',()=>{
  const on=!mainElement.classList.contains('pads-collapsed');setPadsCollapsed(on);persistPreference('padsCollapsed',on);
 });
 bar.addEventListener('pointerdown',e=>{
  if(!floating()||move||e.button!==0||e.target.closest('button'))return;
  move={id:e.pointerId,dx:e.clientX-place.x,dy:e.clientY-place.y};
  bar.setPointerCapture(e.pointerId);bar.classList.add('is-moving');e.preventDefault();
 });
 // Otherwise the browser takes a quick flick for a scroll, and ignores a tap that follows it.
 bar.addEventListener('touchstart',e=>{if(floating()&&!e.target.closest('button'))e.preventDefault();},{passive:false});
 bar.addEventListener('pointermove',e=>{
  if(move?.id!==e.pointerId)return;
  place={x:e.clientX-move.dx,y:e.clientY-move.dy};showPlace();
 });
 const endMove=e=>{
  if(move?.id!==e.pointerId)return;
  move=null;bar.classList.remove('is-moving');schedulePreferenceSave('panelPosition',place);
 };
 bar.addEventListener('pointerup',endMove);bar.addEventListener('pointercancel',endMove);
 // The docked size depends on the window, so it is looked up again when that changes.
 window.addEventListener('resize',()=>{if(floating())floatPanel();});
 // The panel also grows and shrinks with what it shows, which can bring it over the cards.
 if(typeof ResizeObserver==='function')new ResizeObserver(keepCardsClear).observe(panel);
 const saved=prefs.panelPosition;
 setPadsCollapsed(prefs.padsCollapsed===true);
 if(prefs.panelUndocked===true){
  if(saved&&Number.isFinite(saved.x)&&Number.isFinite(saved.y))place={x:saved.x,y:saved.y};
  floatPanel();
 }
 showButton();
 return {reset(){dock();setPadsCollapsed(false);place=null;}};
}
// Keyboard shortcuts (issue #124). Each shortcut does what its toolbar button does, by pressing that
// button, so a hidden side control (a one-sided board) or a disabled Clear selection does nothing.
// The tooltips and the Keyboard shortcuts panel come from the one list in js/keyboard.js. The Touch controls panel (issue #230) works the same way.
function setupKeyboardShortcuts(settingsToggle,closeSettings){
 const K=window.PCBKeyboard;if(!K)return;
 for(const s of K.SHORTCUTS){const button=s.button&&$(s.button);if(!button)continue;button.setAttribute('aria-keyshortcuts',s.ariaKeys);if(s.tooltip)button.title=K.tooltip(s.tooltip,s.action);}
 updateSideToggle();
 const fillTable=(table,rows,fillFirst)=>{if(!table||typeof document.createElement!=='function')return;table.textContent='';for(const row of rows){const tr=document.createElement('tr'),first=document.createElement('td'),label=document.createElement('td');fillFirst(first,row);label.textContent=row.label;tr.append(first,label);table.append(tr);}};
 const showKeys=(cell,row)=>row.keys.forEach((key,i)=>{if(i)cell.append(' ');const kbd=document.createElement('kbd');kbd.textContent=key;cell.append(kbd);});
 fillTable($('shortcutsBoard'),[...K.SHORTCUTS,{keys:[K.multiSelectKey(platform()).name],label:'Hold to select several traces'}],showKeys);fillTable($('shortcutsSearch'),K.SEARCH_KEYS,showKeys);fillTable($('shortcutsTest'),K.TEST_KEYS,showKeys);
 fillTable($('touchControls'),K.TOUCH_CONTROLS,(cell,row)=>{cell.textContent=row.gesture;});
 // A help panel: its dialog, its close button and the Settings menu item that opens it.
 const helpPanel=(dialogId,closeId,menuItemId)=>{
  const dialog=$(dialogId),closeButton=$(closeId),menuItem=$(menuItemId);let returnFocus=null;
  const isOpen=()=>Boolean(dialog&&dialog.open);
  const open=from=>{
   if(!dialog||isOpen())return;
   returnFocus=from||document.activeElement;
   closeSearchResults();
   if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
   if(closeButton)closeButton.focus();
  };
  const restoreFocus=()=>{const target=returnFocus;returnFocus=null;if(target&&typeof target.focus==='function'&&target.isConnected!==false)target.focus();};
  const close=()=>{if(!isOpen())return;if(typeof dialog.close==='function')dialog.close();else{dialog.removeAttribute('open');restoreFocus();}};
  if(dialog){
   dialog.addEventListener('close',restoreFocus);
   // The dialog's content fills it, so a click on the dialog element itself is a click on the backdrop.
   dialog.addEventListener('click',event=>{if(event.target===dialog)close();});
  }
  if(closeButton)closeButton.addEventListener('click',close);
  if(menuItem)menuItem.addEventListener('click',()=>{closeSettings(false);open(settingsToggle);});
  return {open,isOpen};
 };
 const shortcutsPanel=helpPanel('shortcutsDialog','shortcutsClose','openShortcuts');
 const touchPanel=helpPanel('touchDialog','touchClose','openTouchControls');
 // The menu always offers the keyboard shortcuts, and the touch controls too on a device with a touch screen
 // (issue #230). Checked each time the menu opens, because a touch screen can be plugged in, and at a touch.
 let touchSeen=false;
 const updateTouchItem=()=>{
  const item=$('openTouchControls');if(!item)return;
  item.hidden=!(touchSeen||(typeof navigator!=='undefined'&&Number(navigator.maxTouchPoints)>0)||(typeof window.matchMedia==='function'&&Boolean(window.matchMedia('(any-pointer: coarse)')?.matches)));
 };
 updateTouchItem();
 settingsToggle.addEventListener('click',updateTouchItem);
 document.addEventListener('pointerdown',event=>{if(!touchSeen&&event.pointerType==='touch'){touchSeen=true;updateTouchItem();}},true);
 const press=id=>{const button=$(id);if(button&&!button.hidden&&!button.disabled)button.click();};
 const actions={
  side:()=>press('sideToggle'),fit:()=>press('fit'),zoomIn:()=>press('zoomIn'),zoomOut:()=>press('zoomOut'),
  clear:()=>press('clearTrace'),
  search:()=>{const input=$('search');if(input){input.focus();if(typeof input.select==='function')input.select();}},
  help:()=>shortcutsPanel.open(null)
 };
 document.addEventListener('keydown',event=>{
  if(shortcutsPanel.isOpen()||touchPanel.isOpen()||$('reportDialog')?.open||$('backupDialog')?.open||$('projectsDialog')?.open||$('tourDialog')?.open)return; // An open window handles its own keys; Esc closes it.
  const action=K.boardAction(event);if(!action)return;
  // Space must not scroll the page, / must not open the browser's quick find, and the key must not
  // also type into the search box that / focuses.
  event.preventDefault();
  actions[action]();
 });
}
// The window that shows the board's data quality report, the README and the changelog (issue #164).
// Each has its own body element and script, loaded the first time it is shown. A board's report script
// writes into #report from the QA_DATA the board package has already loaded; the README and changelog
// scripts are generated from the .md files by scripts/build_documents.js.
function setupReadingWindow(settingsToggle,closeSettings){
 const dialog=$('reportDialog');if(!dialog)return;
 const report=BOARD.manifest.dataQualityReport,pages={
  readme:{body:$('readmeDocument'),script:'js/document-readme.js',title:'README',document:true},
  changelog:{body:$('changelogDocument'),script:'js/document-changelog.js',title:'Changelog',document:true}
 };
 if(report)pages.report={body:$('report'),script:report.script,title:report.title,subtitle:report.subtitle};
 let returnFocus=null,current=null;
 // Shows the element with this ID, or the top of the page when there is none.
 const showTarget=(page,id)=>{
  for(const row of page.body.querySelectorAll('.is-target'))row.classList.remove('is-target');
  const target=id&&document.getElementById(id);
  if(target&&page.body.contains(target)){if(!page.document)target.classList.add('is-target');target.scrollIntoView({block:page.document?'start':'center'});}
  else page.body.scrollTop=0;
 };
 const showPage=(name,id)=>{
  const page=current=pages[name];page.target=id;
  for(const body of dialog.querySelectorAll('.report-body'))body.hidden=body!==page.body;
  $('reportTitle').textContent=page.title;$('reportSubtitle').textContent=page.subtitle||'';$('reportSubtitle').hidden=!page.subtitle;
  if(page.state==='ready'){showTarget(page,id);return;}
  if(page.state==='loading')return;
  page.state='loading';page.body.textContent='Loading…';
  const script=document.createElement('script');script.src=APP_ROOT+page.script;
  script.onload=()=>{
   page.state='ready';
   if(page.document)page.body.innerHTML=window.PCB_DOCUMENTS[name].html.replaceAll('src="assets/',`src="${APP_ROOT}assets/`);
   for(const link of page.body.querySelectorAll('a[href^="http"]')){link.target='_blank';link.rel='noopener noreferrer';}
   if(current===page)showTarget(page,page.target);
  };
  script.onerror=()=>{page.state='';script.remove();page.body.textContent='Unable to load this page.';};
  document.body.appendChild(script);
 };
 const openWindow=(name,from,id)=>{
  if(dialog.open||!pages[name])return;
  returnFocus=from;closeSearchResults();
  if(typeof dialog.showModal==='function')dialog.showModal();else dialog.setAttribute('open','');
  $('reportClose').focus();showPage(name,id);
 };
 const restoreFocus=()=>{const target=returnFocus;returnFocus=null;if(target&&target.isConnected)target.focus();};
 const closeWindow=()=>{if(typeof dialog.close==='function')dialog.close();else{dialog.removeAttribute('open');restoreFocus();}};
 dialog.addEventListener('close',restoreFocus);
 dialog.addEventListener('click',event=>{
  if(event.target===dialog){closeWindow();return;}
  // Links within these pages stay in the window and leave the app's address alone.
  const link=event.target.closest('a[data-document],a[href^="#"]');if(!link)return;
  event.preventDefault();
  if(link.dataset.document)showPage(link.dataset.document,'');else showTarget(current,decodeURIComponent(link.getAttribute('href').slice(1)));
 });
 $('reportClose').addEventListener('click',closeWindow);
 for(const [id,name] of [['openReadme','readme'],['openChangelog','changelog'],['qualityReportLink','report']]){
  const item=$(id);if(item)item.addEventListener('click',()=>{closeSettings(false);openWindow(name,settingsToggle,'');});
 }
 $('takeTour')?.addEventListener('click',()=>{closeSettings(false);window.PCBWalkthrough?.open(settingsToggle);});
 $('selectedInfo').addEventListener('click',event=>{const link=event.target.closest('[data-report-line]');if(link)openWindow('report',link,'line-'+link.dataset.reportLine);});
}
init();
// Restore the saved traces or, from a view saved before issue #254, the one saved pad, without changing sides. The saved side wins: a pad can
// stay selected after the user flips to the other side (issue #66).
const lastSelectedPad=APP_SETTINGS.boardView?.lastSelectedPad;
if(!restoreSelections()&&lastSelectedPad&&DOT_MAP.has(lastSelectedPad))selectDot(lastSelectedPad,false,false,true);
if(BENCHMARK){const script=document.createElement('script');script.src=APP_ROOT+'js/benchmark.js';document.body.appendChild(script);}
