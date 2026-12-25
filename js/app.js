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
function currentBoardView(){const v=sideIsMirrored(side)?mirrorViewBox(vb):vb;return {viewBox:{x:v.x,y:v.y,w:v.w,h:v.h},side,viewBoxRevision:BOARD.manifest.viewBoxRevision||1,lastSelectedPad:lastSelectedPadForPersistence,oppositeLayerOpacity:overlayOpacity};}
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
 if(!accelerated)url.searchParams.set('acceleratedRendering','0');
 url.searchParams.set('board',boardId);
}
async function switchBoard(nextBoardId){
 if(!window.PCB_BOARD_REGISTRY?.some(board=>board.id===nextBoardId))return;
 if(nextBoardId===BOARD.manifest.id)return;
 const selector=$('boardSelect');if(selector)selector.disabled=true;
 await flushPreferenceSaves();
 await persistBoardViewNow();
 const url=new URL(window.location.href);
 if(APP_SETTINGS.storage?.mode==='memory'){
  carrySettings(url,nextBoardId,APP_PREFERENCES.acceleratedRendering!==false);
  url.searchParams.set('boardSwitch','1');
  window.location.href=url.toString();
  return;
 }
 try{await window.PCBStorage.setPreference('lastBoardId',nextBoardId);}
 catch(error){console.warn('Unable to save the last-used board.',error);}
 // A board named in the address wins over the saved one, so it must name the new board (issue #199).
 if(url.searchParams.has('board'))url.searchParams.set('board',nextBoardId);
 url.searchParams.set('boardSwitch','1');
 window.location.href=url.toString();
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
 const useSvg=()=>{renderer=null;noteRendering('SVG','Canvas failed');rendererNotice='Canvas drawing failed, so the board is drawn as SVG';if(svg)svg.style.backgroundColor='#000';writeViewBox();showOverlayValue();};
 try{renderer=window.PCBCanvasRenderer.attach({svg,host:$('svgHost'),view:()=>vb,board:readBoardFrame(),fit:readBoardViewBox(),viewScale,mode:benchmarkDrawing,onFail:()=>{useSvg();const status=$('status');if(status)status.textContent=rendererNotice;}});}
 catch(error){console.error('Canvas drawing could not start; drawing the board as SVG.',error);useSvg();return;}
 if(benchmarkDrawing)noteRendering('Canvas, '+benchmarkDrawing.toUpperCase(),'benchmark');
 else if(renderer.describe().drawnBy==='processor')noteRendering('Canvas, CPU',/Android/.test(navigator.userAgent)?'Firefox on Android':'Firefox on Linux with a touch screen');else noteRendering('Canvas, GPU','default');
}
// Changing the drawing reloads the page: with Canvas the artwork is out of the page, so starting again is
// safer than swapping. Everything is saved first, so the board, side, view and selected pad come back.
async function setAcceleratedRendering(on){
 const box=$('acceleratedRendering');box.disabled=true;
 await flushPreferenceSaves();await persistBoardViewNow();
 if(APP_SETTINGS.storage?.mode==='memory'){const url=new URL(window.location.href);carrySettings(url,BOARD.manifest.id,on);url.searchParams.set('boardSwitch','1');window.location.href=url.toString();return;}
 try{await window.PCBStorage.setPreference('acceleratedRendering',on);}
 catch(error){console.warn('Unable to save the drawing choice.',error);box.checked=!on;box.disabled=false;$('status').textContent='Unable to save the Accelerated rendering setting';return;}
 window.location.reload();
}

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
 if(svg)svg.style.backgroundColor=renderer?'transparent':'#000';
 renderer?.stylesChanged();
}
function writeViewBox(){if(renderer)renderer.viewChanged();else if(svg)svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`)}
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
function selectionBounds(){
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 for(const el of selectedElements){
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
function zoomToSelection(){
 const b=selectionBounds();if(!b)return false;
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
 const enabled=ghostOpposite||ghostInner;
 for(const [elements,isGround] of [[selectedElements,!!selectedLine&&BOARD.isGroundLine(selectedLine)],[hoverElements,!!hoverLine&&BOARD.isGroundLine(hoverLine)]]){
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
function setSide(next){const config=BOARD.manifest.sides[next];if(!config)return;const changed=side!==next;side=next;applySideMirror(next);for(const [id,on] of Object.entries(config.groups||{})){const e=artworkElement(id);if(e)e.setAttribute('visibility',on?'visible':'hidden');}
 updateSideToggle();showGhostControl();
 refreshOppositeGhosts();refreshOverlay();if(changed)scheduleBoardViewSave();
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
function clearTrace(){clearHover();if(selectedOriginElement)selectedOriginElement.classList.remove('origin-pulse');selectedOriginElement=null;for(const el of selectedElements)el.classList.remove('net-selected','opposite-side-ghost','opposite-side-ground-ghost');selectedElements=[];selectedElementIds.clear();selectedLine=null;selectedDot=null;lastSelectedPadForPersistence=null;lockedInfoHtml='';lockedPadsHtml='';$('selectedInfo').innerHTML='Click a component pad on the PCB, or search for a pin function or signal. The complete route and connected pads will be displayed here.';$('connectedPads').innerHTML='<span class="muted">No connection selected.</span>';$('clearTrace').disabled=true;scheduleBoardViewSave();}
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
function showPadTooltip(row,ev){
 const tip=$('padTooltip');if(!tip)return;
 // Issue #59: the pin function, or a passive part's value, comes from js/pad-label.js.
 const label=window.PCBPadLabel?window.PCBPadLabel.parts(row):{prefix:`${row.name} · Pin ${getPinParts(row.pinInfo).number||'—'}`,detail:''};
 tip.innerHTML=esc(label.prefix)+(label.detail?` · <span class="pad-tooltip-detail">${esc(label.detail)}</span>`:'');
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
 const displayFunction=isGround?'':(selectedPin.function|| (namedFunctions.length===1?namedFunctions[0]:''));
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
function selectDot(dot,center=false,fromConnectedList=false,preserveSide=false){clearHover();const row=DOT_MAP.get(dot);if(!row){$('selectedInfo').innerHTML=`<strong>No pin record</strong><p>${esc(dot)}</p>`;return}
 // Clicking any pad already included in the locked highlight toggles that
 // selection off. This also covers every endpoint on the same selected net.
 if(!fromConnectedList&&(selectedElementIds.has(dot)||isLockedNet(row.traceId))){clearTrace();return;}
 const targetLayer=BOARD.manifest.layerToSide[row.layer]||BOARD.manifest.defaultSide;if(!preserveSide&&targetLayer!==side)setSide(targetLayer);
 traceLine(row.traceId,dot,center===true);
 if(center==='preserve-zoom')panCenterOnSvgElement(dot);
}
function selectSvgTrack(id){clearHover();const line=ELEMENT_TO_LINE.get(id);
 // Every copper/flash object in a selected net is recorded in
 // selectedElementIds, so clicking any highlighted segment clears the lock.
 // The line comparison is retained as a fallback for shared/mapped geometry.
 if(selectedElementIds.has(id)||isLockedNet(line)){clearTrace();return;}
 if(line)traceLine(line,null,false,'lock',id);
}
// Search results (issue #93). The arrow keys move a highlight through the results while the cursor
// stays in the search box (aria-activedescendant), so Space and letters still type. Enter, like a
// click, picks the highlighted result, or the only result; js/keyboard.js holds those rules.
let activeSearchResult=-1;
function searchResultButtons(){const box=$('searchResults');return box?Array.from(box.querySelectorAll('button[data-dot]')):[];}
function setActiveSearchResult(index,buttons=searchResultButtons()){
 const previous=buttons[activeSearchResult];if(previous){previous.classList.remove('is-active');previous.setAttribute('aria-selected','false');}
 activeSearchResult=buttons[index]?index:-1;
 const input=$('search'),current=buttons[activeSearchResult];
 if(current){current.classList.add('is-active');current.setAttribute('aria-selected','true');if(input)input.setAttribute('aria-activedescendant',current.id);if(typeof current.scrollIntoView==='function')current.scrollIntoView({block:'nearest'});}
 else if(input)input.removeAttribute('aria-activedescendant');
}
function closeSearchResults(){const box=$('searchResults');if(box)box.classList.remove('is-open');const input=$('search');if(input)input.setAttribute('aria-expanded','false');if(activeSearchResult>=0)setActiveSearchResult(-1);}
function openSearchResults(){const box=$('searchResults');if(!box||!box.childElementCount)return;box.classList.add('is-open');const input=$('search');if(input)input.setAttribute('aria-expanded','true');sizeSearchResults();}
// A pick by click or Enter. The cursor then leaves the search box, so the board shortcuts work at
// once; the search text stays, and / returns to it.
function chooseSearchResult(button){closeSearchResults();selectDot(button.dataset.dot,true);const input=$('search');if(input&&typeof input.blur==='function')input.blur();}
function sizeSearchResults(){const box=$('searchResults'),input=$('search');if(!box||!box.childElementCount||!input)return;const anchor=input.getBoundingClientRect();const left=Math.max(8,Math.min(anchor.left,window.innerWidth-168));const width=Math.max(160,Math.min(420,window.innerWidth-left-8));box.style.left=`${left}px`;box.style.top=`${anchor.bottom+4}px`;box.style.width=`${width}px`;const top=box.getBoundingClientRect().top;const available=Math.max(80,window.innerHeight-top-12);box.style.maxHeight=`${available}px`;}
function comparePinInfo(a,b){
 const x=String(a||'').trim(),y=String(b||'').trim();
 if(!x||!y)return x? -1:y?1:0;
 return x.localeCompare(y,undefined,{numeric:true,sensitivity:'base'});
}
function showSearchResults(query){activeSearchResult=-1;const input=$('search');if(input)input.removeAttribute('aria-activedescendant');const q=query.trim().toLowerCase();const box=$('searchResults');if(!q){box.innerHTML='';closeSearchResults();box.style.maxHeight='';return}
 const found=[];for(const r of BOARD.pads){const fields=[r.name,r.value,r.pinInfo,r.signal,r.signalLabel,r.traceId].join(' ').toLowerCase();if(fields.includes(q))found.push(r);}
 found.sort((a,b)=>a.layer.localeCompare(b.layer)||a.name.localeCompare(b.name,undefined,{numeric:true,sensitivity:'base'})||comparePinInfo(a.pinInfo,b.pinInfo));
 if(!found.length){box.innerHTML='<div class="hint">No matching pad, component or signal.</div>';openSearchResults();return}
 box.innerHTML=found.map((r,i)=>{const p=getPinParts(r.pinInfo);const fn=p.function?` · ${p.function}`:'';return `<button class="result" type="button" role="option" aria-selected="false" id="searchResult-${i}" data-dot="${esc(r.id)}"><strong>${esc(r.name)}</strong> · ${esc(r.layer)} · pin ${esc(p.number||'—')}<small>${esc(r.value)}${esc(fn)} · ${esc(signalName(r))}</small></button>`}).join('');
 box.querySelectorAll('button[data-dot]').forEach(b=>b.addEventListener('click',()=>chooseSearchResult(b)));
 openSearchResults();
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
 // Keep the rectangular frame as the empty backdrop; clip every artwork layer.
 for(const group of groups)group.setAttribute('clip-path',`url(#${clipId})`);
}
// Issue #64: the board-colour backdrop (the source frame rect inside the outline group) is drawn
// only inside the board's fit view, the manifest viewBox. Where the window's shape differs from the
// board's, the space beyond the fit view stays black like the rest of the viewport, instead of
// showing the remainder of the source canvas in board colour, so the band round the board is the
// same on all four sides. The clip is in the group's own (board) coordinates, so it flips with the
// mirrored Bottom view; every adapter's fit view is centred on its board, so it covers the same area.
function applyBoardBackdropClip(){
 const outlineId=BOARD.manifest.svg.outlineId;if(!outlineId)return;
 const outline=svg.querySelector('#'+CSS.escape(outlineId));if(!outline)return;
 const fit=readBoardFrame(),ns=svg.namespaceURI||'http://www.w3.org/2000/svg';
 let defs=svg.querySelector('defs');
 if(!defs){defs=document.createElementNS(ns,'defs');svg.insertBefore(defs,svg.firstChild);}
 const clip=document.createElementNS(ns,'clipPath'),clipId='pcb-backdrop-clip-'+BOARD.manifest.id;
 clip.setAttribute('id',clipId);clip.setAttribute('clipPathUnits','userSpaceOnUse');
 const rect=document.createElementNS(ns,'rect');
 rect.setAttribute('x',String(fit.x));rect.setAttribute('y',String(fit.y));rect.setAttribute('width',String(fit.w));rect.setAttribute('height',String(fit.h));
 clip.appendChild(rect);defs.appendChild(clip);
 outline.setAttribute('clip-path',`url(#${clipId})`);
}
function loadSvg(){
 $('svgHost').innerHTML=BOARD.svg;
 svg=$('svgHost').querySelector('svg');
 svg.id=BOARD.manifest.svg.runtimeId;svg.classList.add('pcb-board-svg');svg.removeAttribute('style');svg.setAttribute('width','100%');svg.setAttribute('height','100%');svg.setAttribute('viewBox',`${vb.x} ${vb.y} ${vb.w} ${vb.h}`);svg.setAttribute('preserveAspectRatio','xMidYMid meet');svg.style.backgroundColor='#000';
 // Mark board-defined structural elements with engine-level classes so the
 // shared stylesheet never depends on a board's SVG IDs.
 const outlineId=BOARD.manifest.svg.outlineId;if(outlineId)svg.querySelector('#'+CSS.escape(outlineId))?.classList.add('pcb-board-outline');
 const sideGroupIds=new Set(Object.values(BOARD.manifest.sides||{}).flatMap(config=>Object.keys(config.groups||{})));
 for(const groupId of sideGroupIds)svg.querySelector('#'+CSS.escape(groupId))?.classList.add('pcb-side-layer');
 applyBoardViewportClip();applyBoardBackdropClip();
 // The backdrop outside the board is black regardless of PCB palette.
 setSide(side);applyTheme($('pcbColour').value||BOARD.manifest.defaultTheme);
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
  const target=identifiedTarget(ev);
  if(!target)return;
  const id=target.id;
  if(id.startsWith(BOARD.manifest.svg.padIdPrefix)&&DOT_MAP.has(id)){ev.stopPropagation();selectDot(id,false);return;}
  if(ELEMENT_TO_LINE.has(id)){selectSvgTrack(id);return;}
  if(target===svg||id===svg.id||(BOARD.manifest.svg.outlineId&&id===BOARD.manifest.svg.outlineId)){clearTrace();}
 });
 // A middle click, or a long press on a touch screen, selects like a left click and then zooms to the whole
 // connection. On a connection that is already selected it only zooms: unlike a left click, it never
 // clears the selection. "Show opposite" is turned on, because the view makes room for the other sides too.
 const selectAndZoom=id=>{
  if(!id)return false;
  const isPad=id.startsWith(BOARD.manifest.svg.padIdPrefix)&&DOT_MAP.has(id);
  const line=isPad?DOT_MAP.get(id).traceId:ELEMENT_TO_LINE.get(id);
  if(!line)return false;
  const isSelected=()=>selectedElementIds.has(id)||isLockedNet(line);
  hidePadTooltip();turnOnGhosts();
  if(isSelected())clearHover();else if(isPad)selectDot(id,false);else selectSvgTrack(id);
  return isSelected()&&zoomToSelection();
 };
 let middlePress=null;
 svg.addEventListener('mousedown',ev=>{
  if(ev.button!==1)return;
  // Stops the browser's autoscroll. That also stops the click from taking the cursor out of the search
  // box, which the board shortcuts need, so do that here.
  ev.preventDefault();
  if(document.activeElement!==document.body)document.activeElement?.blur?.();
 });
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
  if(drag?.moved){hidePadTooltip();return;}
  let t=artworkTarget(ev);while(t&&t!==svg&&!t.id)t=t.parentNode;
  const id=t?.id||'';
  const padId=id.startsWith(BOARD.manifest.svg.padIdPrefix)&&DOT_MAP.has(id)?id:null;
  const row=padId?DOT_MAP.get(padId):null;
  const geometryLineId=padId?null:hoverablePadGeometryLine(t,id);
  const hoverTargetId=padId||(geometryLineId?id:null);
  if(ev.pointerType==='touch'||!row||row.name==='Via')hidePadTooltip();
  else showPadTooltip(row,ev);
  if(hoverPad?.id===hoverTargetId)return;
  if(hoverPad||hoverElements.length)clearHover();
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
 document.title=meta.title;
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
 }
 const requestedTheme=prefs.pcbColour;
 $('pcbColour').value=Object.prototype.hasOwnProperty.call(THEMES,requestedTheme)?requestedTheme:meta.defaultTheme;
 ghostOpposite=prefs.showOppositeSide===true;ghostInner=prefs.showInnerSides===true&&boardHasInnerSides();showGhostControl();
 const acceleratedRendering=$('acceleratedRendering');
 if(acceleratedRendering){acceleratedRendering.checked=prefs.acceleratedRendering!==false;acceleratedRendering.disabled=!!benchmarkDrawing;acceleratedRendering.addEventListener('change',()=>setAcceleratedRendering(acceleratedRendering.checked));}
 const mainElement=document.querySelector('main');
 const savedPanelWidth=Number(prefs.panelWidth);
 if(Number.isFinite(savedPanelWidth)&&savedPanelWidth>=270&&savedPanelWidth<=650)mainElement.style.setProperty('--panel-width',savedPanelWidth+'px');
 if(prefs.panelCollapsed===true)mainElement.classList.add('panel-collapsed');
 loadSvg();setupOverlayControl();
 // #status is empty, and so hidden, unless there is something to report: the loaders write startup
 // errors there, and here it says when browser storage is limited or unavailable.
 const storageMode=APP_SETTINGS.storage?.mode;
 const statusElement=$('status');if(statusElement)statusElement.textContent=rendererNotice||(storageMode==='indexeddb'?'':storageMode==='localStorage'?'Settings-only storage':storageMode==='sessionStorage'?'Session-only storage':'Browser storage unavailable');
 $('fit').onclick=fitBoard;$('zoomIn').onclick=()=>zoom(.8);$('zoomOut').onclick=()=>zoom(1.25);$('clearTrace').onclick=clearTrace;
 $('pcbColour').onchange=e=>{applyTheme(e.target.value);persistPreference('pcbColour',e.target.value);};
 $('showOppositeSide').onchange=stepGhosts;
 $('panelCollapse').onclick=()=>{document.querySelector('main').classList.add('panel-collapsed');layoutChanged();persistPreference('panelCollapsed',true);};
 $('panelExpand').onclick=()=>{document.querySelector('main').classList.remove('panel-collapsed');layoutChanged();persistPreference('panelCollapsed',false);};
 const settingsToggle=$('settingsToggle'),settingsMenu=$('settingsMenu');
 const closeSettings=restoreFocus=>{settingsMenu.hidden=true;settingsToggle.setAttribute('aria-expanded','false');if(restoreFocus)settingsToggle.focus();};
 settingsToggle.addEventListener('click',()=>{const opening=settingsMenu.hidden;settingsMenu.hidden=!opening;settingsToggle.setAttribute('aria-expanded',String(opening));});
  const resetViewSettings=$('resetViewSettings');
  if(resetViewSettings)resetViewSettings.addEventListener('click',async()=>{
   if(!window.confirm('Reset all view settings to their defaults? This will reset the current board view, PCB colour and connection panel layout, and turn off this board\'s opposite transparency.'))return;
   closeSettings();await flushPreferenceSaves();
   for(const key of ['panelWidth','panelHeight','panelCollapsed','pcbColour','showOppositeSide','showInnerSides']){
    try{await window.PCBStorage.remove('preferences',key);}catch(error){console.warn('Unable to reset view preference '+key,error);}
   }
   mainElement.style.removeProperty('--panel-width');mainElement.style.removeProperty('--panel-height');mainElement.classList.remove('panel-collapsed');
   $('pcbColour').value=meta.defaultTheme;applyTheme(meta.defaultTheme);ghostOpposite=ghostInner=false;showGhostControl();
   setSide(meta.defaultSide);setOverlayOpacity(0);
   fitBoard();clearTrace();await persistBoardViewNow();settingsToggle.focus();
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
 const savedPanelHeight=Number(prefs.panelHeight);if(Number.isFinite(savedPanelHeight)&&savedPanelHeight>=180&&savedPanelHeight<=600)mainElement.style.setProperty('--panel-height',savedPanelHeight+'px');
 grip.addEventListener('pointerdown',e=>{resizing=true;grip.setPointerCapture(e.pointerId);e.preventDefault();});
 grip.addEventListener('pointermove',e=>{if(!resizing)return;const r=mainElement.getBoundingClientRect();if(narrowPanel())mainElement.style.setProperty('--panel-height',Math.max(180,Math.min(600,r.bottom-e.clientY))+'px');else mainElement.style.setProperty('--panel-width',Math.max(270,Math.min(650,r.right-e.clientX))+'px');layoutChanged();});
 grip.addEventListener('pointerup',finishResize);grip.addEventListener('pointercancel',finishResize);
 const searchInput=$('search');
 searchInput.addEventListener('input',e=>showSearchResults(e.target.value));
 searchInput.addEventListener('focus',openSearchResults);
 searchInput.addEventListener('keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();closeSearchResults();return;}
  const K=window.PCBKeyboard;if(!K||e.isComposing||e.ctrlKey||e.altKey||e.metaKey)return;
  const box=$('searchResults'),buttons=searchResultButtons();
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   if(!buttons.length)return;e.preventDefault();
   if(!box.classList.contains('is-open'))openSearchResults();
   setActiveSearchResult(K.nextResultIndex(activeSearchResult,buttons.length,e.key),buttons);
  }else if(e.key==='Enter'){
   // The "No matching…" message is not a result, and closed results cannot be picked.
   if(!box.classList.contains('is-open'))return;
   const index=K.enterResultIndex(activeSearchResult,buttons.length);
   if(index>=0){e.preventDefault();chooseSearchResult(buttons[index]);}
  }
 });
 document.addEventListener('pointerdown',ev=>{
  const target=ev.target;
  if(target instanceof Element&&(target.closest('#search')||target.closest('#searchResults')))return;
  closeSearchResults();
 });
 setupKeyboardShortcuts(settingsToggle,closeSettings);
 setupReadingWindow(settingsToggle,closeSettings);
 // The bootstrap loads the selected board's own saved view. Restoring that
 // board's pad is safe on both normal reopen and board switching: a board with
 // no prior selection has no pad to restore, and another board's selection is
 // never carried across.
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
 fillTable($('shortcutsBoard'),K.SHORTCUTS,showKeys);fillTable($('shortcutsSearch'),K.SEARCH_KEYS,showKeys);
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
 // Which of the two the menu offers (issue #230). Checked each time the menu opens, because a mouse or a
 // folding keyboard can come and go, and when the first touch or real key press is seen.
 const matches=query=>typeof window.matchMedia==='function'&&Boolean(window.matchMedia(query)?.matches);
 let touchSeen=false,keySeen=false;
 const updateHelpItems=()=>{
  const touch=touchSeen||(typeof navigator!=='undefined'&&Number(navigator.maxTouchPoints)>0)||matches('(any-pointer: coarse)');
  const show=K.helpPanels({touch,finePointer:matches('(pointer: fine)'),keySeen});
  const keyboardItem=$('openShortcuts'),touchItem=$('openTouchControls');
  if(keyboardItem)keyboardItem.hidden=!show.keyboard;
  if(touchItem)touchItem.hidden=!show.touch;
 };
 updateHelpItems();
 settingsToggle.addEventListener('click',updateHelpItems);
 document.addEventListener('pointerdown',event=>{if(!touchSeen&&event.pointerType==='touch'){touchSeen=true;updateHelpItems();}},true);
 document.addEventListener('keydown',event=>{if(!keySeen&&K.isPhysicalKey(event)){keySeen=true;updateHelpItems();}},true);
 const press=id=>{const button=$(id);if(button&&!button.hidden&&!button.disabled)button.click();};
 const actions={
  side:()=>press('sideToggle'),fit:()=>press('fit'),zoomIn:()=>press('zoomIn'),zoomOut:()=>press('zoomOut'),
  clear:()=>press('clearTrace'),
  search:()=>{const input=$('search');if(input){input.focus();if(typeof input.select==='function')input.select();}},
  help:()=>shortcutsPanel.open(null)
 };
 document.addEventListener('keydown',event=>{
  if(shortcutsPanel.isOpen()||touchPanel.isOpen()||$('reportDialog')?.open)return; // An open window handles its own keys; Esc closes it.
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
  const script=document.createElement('script');script.src=page.script;
  script.onload=()=>{
   page.state='ready';
   if(page.document)page.body.innerHTML=window.PCB_DOCUMENTS[name].html;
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
 $('selectedInfo').addEventListener('click',event=>{const link=event.target.closest('[data-report-line]');if(link)openWindow('report',link,'line-'+link.dataset.reportLine);});
}
init();
// Restore the saved pad without changing sides. The saved side wins: a pad can
// stay selected after the user flips to the other side (issue #66).
const lastSelectedPad=APP_SETTINGS.boardView?.lastSelectedPad;
if(lastSelectedPad&&DOT_MAP.has(lastSelectedPad))selectDot(lastSelectedPad,false,false,true);
if(BENCHMARK){const script=document.createElement('script');script.src='js/benchmark.js';document.body.appendChild(script);}
