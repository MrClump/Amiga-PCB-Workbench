// Draws the board artwork with Canvas 2D instead of leaving the browser to paint tens of thousands of
// live SVG elements (issue #189). Board-independent: it knows nothing about a board beyond its SVG.
//
// The SVG stays the source. attach() reads it once, draws it, and only then takes #svg_drawbox out of
// the page. Loupe (js/loupe.js) keeps that group in memory and goes on setting classes, `visibility` and
// `transform` on it exactly as before; a MutationObserver sees those changes and redraws. Colours and
// widths are never repeated here: they are asked of the stylesheet, through a small hidden sampler SVG.
// The original <svg> element stays on top as a transparent layer that receives the pointer events.
//
// Any error, at startup or later, puts the page back as it was, so the board is then drawn as SVG.
(function(){
'use strict';
const SVG_NS='http://www.w3.org/2000/svg';
const GRID=10;                  // tiles across and down the board
const TILE_VIEW=.6;             // draw by tile when less than this share of the board is in view
const CELL=20;                  // pointer index cell, in board units
const LARGE_CELLS=1500;         // a shape covering more cells than this is kept in a list instead
const REACH=4;                  // highlighted tracks are drawn wider than their own stroke
const MAX_PIXELS=16e6,OVERVIEW_PIXELS=3e6;

// ---- Reading the artwork ----------------------------------------------------------------------

// Reads SVG path data. Returns its bounds, whether all of it is valid, and `join`: the same data
// starting with an absolute M, so that it can follow another path in one string. A browser draws
// faulty data up to the fault, but in a joined string the fault would also lose every path after it,
// so faulty paths have no `join` (three on the A2000 Remake).
function readPath(d){
 const n=d.length;let i=0,ok=true;
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;
 const add=(x,y)=>{if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y;};
 const skip=()=>{while(i<n){const c=d.charCodeAt(i);if(c===32||c===44||(c>=9&&c<=13))i++;else break;}};
 const digit=()=>{const c=d.charCodeAt(i);return c>=48&&c<=57;};
 const number=()=>{
  skip();const start=i;let c=d.charCodeAt(i),digits=0;
  if(c===43||c===45)i++;
  while(digit()){i++;digits++;}
  if(d.charCodeAt(i)===46){i++;while(digit()){i++;digits++;}}
  if(!digits){i=start;return NaN;}
  c=d.charCodeAt(i);
  if(c===101||c===69){const mark=i;i++;c=d.charCodeAt(i);if(c===43||c===45)i++;if(digit())while(digit())i++;else i=mark;}
  return +d.slice(start,i);
 };
 const flag=()=>{skip();const c=d[i];if(c==='0'||c==='1'){i++;return +c;}return NaN;};
 let x=0,y=0,sx=0,sy=0,command='',join=null,first=true;
 skip();
 while(i<n){
  const c=d[i];
  if(/[a-zA-Z]/.test(c)){command=c;i++;}
  else if(!command||command==='Z'||command==='z'){ok=false;break;}
  if(first&&command!=='M'&&command!=='m'){ok=false;break;}
  const relative=command>='a',ox=relative?x:0,oy=relative?y:0,type=command.toUpperCase();
  let a,b;
  if(type==='Z'){x=sx;y=sy;skip();continue;}
  if(type==='M'||type==='L'||type==='T'){
   a=number();b=number();if(!(a===a&&b===b)){ok=false;break;}
   x=ox+a;y=oy+b;add(x,y);
   if(type==='M'){
    sx=x;sy=y;
    // Further pairs after a move are lines. A leading m is absolute, but its further pairs are not.
    if(first){skip();const rest=d.slice(i),line=rest&&!/^[a-zA-Z]/.test(rest)?(relative?'l':'L'):'';join='M'+a+' '+b+line+rest;first=false;}
    command=relative?'l':'L';
   }
  }else if(type==='H'){a=number();if(a!==a){ok=false;break;}x=ox+a;add(x,y);}
  else if(type==='V'){a=number();if(a!==a){ok=false;break;}y=oy+a;add(x,y);}
  else if(type==='A'){
   const rx=number(),ry=number(),turn=number(),large=flag(),sweep=flag();a=number();b=number();
   if([rx,ry,turn,large,sweep,a,b].some(Number.isNaN)){ok=false;break;}
   arcBounds(x,y,ox+a,oy+b,Math.abs(rx),Math.abs(ry),turn,large,sweep,add);
   x=ox+a;y=oy+b;add(x,y);
  }else if(type==='C'||type==='S'||type==='Q'){
   // The control points enclose the curve, so these bounds may be a little larger than the shape.
   const pairs=type==='C'?3:2;let px=x,py=y,bad=false;
   for(let p=0;p<pairs;p++){a=number();b=number();if(!(a===a&&b===b)){bad=true;break;}px=ox+a;py=oy+b;add(px,py);}
   if(bad){ok=false;break;}
   x=px;y=py;
  }else{ok=false;break;}
  skip();
 }
 if(first)ok=false;
 return {box:x0<=x1?[x0,y0,x1,y1]:null,join:ok?join:null};
}
// The furthest points of an elliptical arc, from the SVG specification's conversion to a centre.
function arcBounds(xa,ya,xb,yb,rx,ry,turn,large,sweep,add){
 if(!rx||!ry||(xa===xb&&ya===yb))return;
 const phi=turn*Math.PI/180,cos=Math.cos(phi),sin=Math.sin(phi);
 const dx=(xa-xb)/2,dy=(ya-yb)/2,px=cos*dx+sin*dy,py=cos*dy-sin*dx;
 const grow=(px*px)/(rx*rx)+(py*py)/(ry*ry);if(grow>1){rx*=Math.sqrt(grow);ry*=Math.sqrt(grow);}
 const den=rx*rx*py*py+ry*ry*px*px;
 let f=den?Math.sqrt(Math.max(0,(rx*rx*ry*ry-den)/den)):0;if(large===sweep)f=-f;
 const qx=f*rx*py/ry,qy=-f*ry*px/rx,cx=cos*qx-sin*qy+(xa+xb)/2,cy=sin*qx+cos*qy+(ya+yb)/2;
 const from=Math.atan2((py-qy)/ry,(px-qx)/rx);let span=Math.atan2((-py-qy)/ry,(-px-qx)/rx)-from;
 if(sweep&&span<0)span+=2*Math.PI;if(!sweep&&span>0)span-=2*Math.PI;
 const at=t=>add(cx+rx*Math.cos(t)*cos-ry*Math.sin(t)*sin,cy+rx*Math.cos(t)*sin+ry*Math.sin(t)*cos);
 const within=t=>{let delta=(t-from)%(2*Math.PI);if(span>0&&delta<0)delta+=2*Math.PI;if(span<0&&delta>0)delta-=2*Math.PI;return Math.abs(delta)<=Math.abs(span);};
 const tx=Math.atan2(-ry*sin,rx*cos),ty=Math.atan2(ry*cos,rx*sin);
 for(const t of [tx,tx+Math.PI,ty,ty+Math.PI])if(within(t))at(t);
}
// parseFloat, not Number: the A2000 Remake writes width="3350px".
function length(el,name){const v=parseFloat(el.getAttribute(name));return Number.isFinite(v)?v:0;}
function readShape(el){
 const tag=el.localName;
 if(tag==='path'){
  const d=el.getAttribute('d')||'',p=readPath(d);
  return {tag,box:p.box,d,join:p.join};
 }
 if(tag==='circle'){const cx=length(el,'cx'),cy=length(el,'cy'),r=length(el,'r');return {tag,box:[cx-r,cy-r,cx+r,cy+r],cx,cy,r};}
 if(tag==='rect'){
  const x=length(el,'x'),y=length(el,'y'),w=length(el,'width'),h=length(el,'height');
  // One corner radius alone sets both.
  const hasX=el.hasAttribute('rx'),hasY=el.hasAttribute('ry');
  const rx=hasX?length(el,'rx'):hasY?length(el,'ry'):0,ry=hasY?length(el,'ry'):rx;
  return {tag,box:[x,y,x+w,y+h],x,y,w,h,rx:Math.min(rx,w/2),ry:Math.min(ry,h/2)};
 }
 throw new Error('Unsupported artwork element <'+tag+'>.');
}
function rectPath(p,x,y,w,h,rx,ry){
 if(w<=0||h<=0)return;
 if(rx<=0||ry<=0){p.rect(x,y,w,h);return;}
 const q=Math.PI/2;
 p.moveTo(x+rx,y);p.lineTo(x+w-rx,y);p.ellipse(x+w-rx,y+ry,rx,ry,0,-q,0);
 p.lineTo(x+w,y+h-ry);p.ellipse(x+w-rx,y+h-ry,rx,ry,0,0,q);
 p.lineTo(x+rx,y+h);p.ellipse(x+rx,y+h-ry,rx,ry,0,q,2*q);
 p.lineTo(x,y+ry);p.ellipse(x+rx,y+ry,rx,ry,0,2*q,3*q);p.closePath();
}
// One path holding all of these shapes. `inset` draws circles and rectangles smaller by that much.
function buildPath(recs,inset=0){
 const joined=[];for(const r of recs)if(r.join)joined.push(r.join);
 const p=joined.length?new Path2D(joined.join(' ')):new Path2D();
 for(const r of recs){
  if(r.tag==='circle'){const radius=r.r-inset;if(radius>0){p.moveTo(r.cx+radius,r.cy);p.arc(r.cx,r.cy,radius,0,2*Math.PI);p.closePath();}}
  else if(r.tag==='rect')rectPath(p,r.x+inset,r.y+inset,r.w-2*inset,r.h-2*inset,r.rx-inset,r.ry-inset);
  else if(!r.join)p.addPath(new Path2D(r.d));
 }
 return p;
}
const overlaps=(a,b)=>a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3];
const widen=(b,by)=>[b[0]-by,b[1]-by,b[2]+by,b[3]+by];
function unionBox(recs){let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;for(const {box:b} of recs){if(b[0]<x0)x0=b[0];if(b[1]<y0)y0=b[1];if(b[2]>x1)x1=b[2];if(b[3]>y1)y1=b[3];}return [x0,y0,x1,y1];}
// Splits shapes into sets whose members do not overlap one another, for shapes that cannot share a path
// where they overlap: see-through ones build up, and filled paths that wind in opposite directions
// cancel out. Shapes with a fill and an outline must also keep their order (`ordered`): in one path,
// every outline would be drawn over every fill, and a hole under a larger hole would show through it.
function separate(recs,by,ordered){
 if(recs.length<2)return [recs];
 const size=40,cells=new Map(),layers=[],seen=[];
 recs.forEach((r,index)=>{
  const b=widen(r.box,by),used=new Set();
  const cx0=Math.floor(b[0]/size),cx1=Math.floor(b[2]/size),cy0=Math.floor(b[1]/size),cy1=Math.floor(b[3]/size);
  for(let cy=cy0;cy<=cy1;cy++)for(let cx=cx0;cx<=cx1;cx++){
   const key=cy*65536+cx;let list=cells.get(key);if(!list)cells.set(key,list=[]);
   for(const other of list){const o=seen[other];if(!used.has(o.layer)&&overlaps(o.b,b))used.add(o.layer);}
   list.push(index);
  }
  let layer=0;if(ordered)layer=used.size?Math.max(...used)+1:0;else while(used.has(layer))layer++;
  seen[index]={b,layer};(layers[layer]||(layers[layer]=[])).push(r);
 });
 return layers;
}

// ---- Which part of the machine draws the lines ------------------------------------------------

// Firefox on Android put tiles of the board in the wrong place when the graphics chip drew them. In
// "desktop site" mode it calls itself Linux, so a touch screen on Linux counts too.
function isFirefoxOnAndroid(nav=navigator){
 const name=String(nav.userAgent||'');
 return /Firefox\//.test(name)&&(/Android/.test(name)||(/Linux/.test(name)&&Number(nav.maxTouchPoints)>0));
}

// ---- The renderer -----------------------------------------------------------------------------

// svg: the board's <svg>, with its classes, clips and side set. host: its parent. view(): the current
// view {x,y,w,h}. board: the fitted view in the artwork's own coordinates. fit: the same as displayed, which
// differs on a board shown turned (manifest `rotation`). viewScale(view,rect): Loupe's own fit (issue #73).
// mode: 'gpu' or 'cpu' to override the choice above, for the benchmark; the graphics chip then draws no
// tiles in Firefox on Android. onFail(error): called after the page has been put back, if drawing fails
// later on. Throws, with the page unchanged, if it cannot start.
function attach({svg,host,view,board,fit=board,viewScale,background=()=>'#101010',mode,onFail}){
 const android=isFirefoxOnAndroid(),processor=mode==='cpu'||(mode!=='gpu'&&android),useTiles=processor||!android;
 const drawbox=svg.querySelector('#svg_drawbox');if(!drawbox)throw new Error('The artwork has no #svg_drawbox group.');
 const undo=[];
 let live=true;
 const destroy=()=>{live=false;while(undo.length){try{undo.pop()();}catch(error){console.error('Canvas drawing: unable to undo a step.',error);}}};
 const fail=error=>{if(!live)return;console.error('Canvas drawing failed; drawing the board as SVG.',error);destroy();onFail?.(error);};
 const guard=run=>(...args)=>{if(!live)return undefined;try{return run(...args);}catch(error){fail(error);return undefined;}};
 const listen=(target,type,run,options)=>{const guarded=guard(run);target.addEventListener(type,guarded,options);undo.push(()=>target.removeEventListener(type,guarded,options));};
 try{

 // -- Records, one for each shape, in drawing order --
 const elements=new Map([[drawbox.id,drawbox]]),recordOf=new Map(),groups=[],records=[];
 for(const g of drawbox.children){
  if(g.localName!=='g')throw new Error('Unsupported artwork element <'+g.localName+'> outside a group.');
  if(g.hasAttribute('transform')||getComputedStyle(g).opacity!=='1')throw new Error('Unsupported artwork group '+g.id+'.');
  if(g.id)elements.set(g.id,g);
  const group={el:g,index:groups.length,runs:[],clip:clipOf(g),recs:[]};groups.push(group);
  for(const el of g.children){
   if(el.hasAttribute('transform'))throw new Error('Unsupported transform on '+el.id+'.');
   const r=readShape(el);
   if(el.id)elements.set(el.id,el);
   r.el=el;r.group=group;r.order=records.length;r.width=el.getAttribute('stroke-width')||'';
   r.cls=r.base=classOf(el);r.style=el.getAttribute('style')||'';r.vis=el.getAttribute('visibility')||'';r.path=null;
   if(!r.box)r.box=[0,0,0,0],r.empty=true;
   recordOf.set(el,r);records.push(r);group.recs.push(r);
  }
 }
 function classOf(el){const c=el.getAttribute('class');return c?c.trim().split(/\s+/).join(' '):'';}
 // An SVG clip uses the area its shapes would fill and ignores any stroke, so this does too.
 function clipOf(g){
  const id=/url\(["']?#([^"')]+)/.exec(g.getAttribute('clip-path')||'')?.[1];if(!id)return null;
  const clip=svg.querySelector('#'+CSS.escape(id));if(!clip)throw new Error('Missing clip '+id+'.');
  return buildPath(Array.from(clip.children,readShape));
 }

 // -- Styles, from the stylesheet --
 const sampler=document.createElementNS(SVG_NS,'svg');
 sampler.setAttribute('class','pcb-board-svg');sampler.setAttribute('aria-hidden','true');sampler.setAttribute('width','0');sampler.setAttribute('height','0');
 sampler.style.position='absolute';sampler.style.overflow='hidden';
 document.body.appendChild(sampler);undo.push(()=>sampler.remove());
 let styles=new Map(),samples=new Map();
 const shallow=el=>{const copy=el.cloneNode(false);copy.removeAttribute('id');copy.removeAttribute('clip-path');copy.removeAttribute('d');return copy;};
 function styleOf(r){
  const group=r.group,shown=r.overlay?'visible':group.el.getAttribute('visibility'),key=(r.overlay?'overlay|':'')+group.index+'|'+(shown||'')+'|'+r.tag+'|'+r.cls+'|'+r.width+'|'+r.style+'|'+r.vis;
  let s=styles.get(key);if(s)return s;
  const sampleKey=r.overlay?group.index:group;
  let holder=samples.get(sampleKey);
  if(!holder){holder=shallow(group.el);if(r.overlay)holder.setAttribute('class','opposite-layer-overlay');sampler.appendChild(holder);samples.set(sampleKey,holder);}
  // The class and width may be ones to ask about, not the element's own at this moment.
  const copy=shallow(r.el);copy.setAttribute('class',r.cls);if(r.width)copy.setAttribute('stroke-width',r.width);else copy.removeAttribute('stroke-width');
  if(shown!==null)holder.setAttribute('visibility',shown);else holder.removeAttribute('visibility');
  holder.appendChild(copy);
  const css=getComputedStyle(copy),opacity=parseFloat(css.opacity);
  const paint=value=>value&&value!=='none'?value:null,fill=paint(css.fill),stroke=paint(css.stroke),width=parseFloat(css.strokeWidth)||0;
  const shadow=/drop-shadow\((.*)\)/.exec(css.filter||'');
  let glow=null;if(shadow){const sizes=shadow[1].match(/-?[\d.]+px/g)||[];glow={color:(/(?:rgba?|color|oklch|lab)\([^)]*\)|#[0-9a-f]+/i.exec(shadow[1])||['#fff'])[0],blur:parseFloat(sizes[2])||0};}
  s={id:styles.size,visible:css.visibility==='visible',opacity,fill,stroke:width>0?stroke:null,hasStroke:!!stroke,
   fillAlpha:fill?opacity*parseFloat(css.fillOpacity):0,strokeAlpha:stroke&&width>0?opacity*parseFloat(css.strokeOpacity):0,
   width,cap:css.strokeLinecap,join:css.strokeLinejoin,miter:parseFloat(css.strokeMiterlimit)||4,rule:css.fillRule==='evenodd'?'evenodd':'nonzero',
   pointer:css.pointerEvents.toLowerCase(),cursor:css.cursor==='pointer'?'pointer':'',glow,moves:!!css.animationName&&css.animationName!=='none'};
  copy.remove();styles.set(key,s);return s;
 }
 const paints=s=>s.visible&&(s.fillAlpha>0||s.strokeAlpha>0);
 // Overlapping shapes of this style cannot share one path. See separate().
 const outlined=s=>s.fillAlpha>0&&s.strokeAlpha>0&&s.fill!==s.stroke;
 const mustSeparate=(s,batch)=>(batch.lit&&outlined(s))||(s.fillAlpha>0&&s.fillAlpha<1)||(s.strokeAlpha>0&&s.strokeAlpha<1)||(s.fillAlpha>0&&batch.recs.some(r=>r.tag==='path'));

 // -- Runs: shapes that look alike and can be drawn together --
 // A shape joins the latest run of its kind unless something drawn since overlaps it, so whatever
 // overlaps keeps the artwork's order. `latest` holds, for each cell, the last run drawn there.
 const cellsX=Math.max(1,Math.ceil(board.w/CELL)),cellsY=Math.max(1,Math.ceil(board.h/CELL));
 const clampX=x=>Math.max(0,Math.min(cellsX-1,Math.floor((x-board.x)/CELL))),clampY=y=>Math.max(0,Math.min(cellsY-1,Math.floor((y-board.y)/CELL)));
 const kinds=new Map();
 // Tags that the stylesheet draws alike (a round and a square pad) can share a run.
 function kindOf(r){
  const key=[r.group.index,r.tag,r.base,r.style,r.vis].join('|');let kind=kinds.get(key);
  if(kind===undefined){const s={...styleOf({...r,width:''})};delete s.id;delete s.look;kind={key:[r.base,r.style,r.vis,JSON.stringify(s)].join('|'),ordered:!!s.fill&&!!s.stroke};kinds.set(key,kind);}
  return kind;
 }
 for(const group of groups){
  const latest=new Int32Array(cellsX*cellsY).fill(-1),byKind=new Map();
  for(const r of group.recs){
   if(r.empty)continue;
   const b=widen(r.box,(parseFloat(r.width)||0)/2+REACH),cx0=clampX(b[0]),cx1=clampX(b[2]),cy0=clampY(b[1]),cy1=clampY(b[3]);
   const kind=kindOf(r);let under=-1,run=byKind.get(kind.key);
   for(let cy=cy0;cy<=cy1;cy++)for(let c=cy*cellsX+cx0,end=cy*cellsX+cx1;c<=end;c++)if(latest[c]>under)under=latest[c];
   if(!run||run.index<under){run={index:group.runs.length,ordered:kind.ordered,recs:[],batches:new Map(),lit:new Set(),litBatches:null};group.runs.push(run);byKind.set(kind.key,run);}
   for(let cy=cy0;cy<=cy1;cy++)for(let c=cy*cellsX+cx0,end=cy*cellsX+cx1;c<=end;c++)if(latest[c]<run.index)latest[c]=run.index;
   run.recs.push(r);r.run=run;
  }
  for(const run of group.runs)(run.ordered?separate(run.recs,REACH/2,true):[run.recs]).forEach((recs,layer)=>{
   for(const r of recs){const key=layer+'|'+r.width;let batch=run.batches.get(key);if(!batch)run.batches.set(key,batch=newBatch());r.batch=batch;batch.recs.push(r);}
  });
 }

 // -- Batches: the paths for shapes of one style, whole and by tile --
 function newBatch(lit=false){return {recs:[],lit,tiles:null,whole:null,sets:null,box:null};}
 const tileOf=r=>{
  const tx=Math.floor(((r.box[0]+r.box[2])/2-board.x)/board.w*GRID),ty=Math.floor(((r.box[1]+r.box[3])/2-board.y)/board.h*GRID);
  return Math.max(0,Math.min(GRID-1,ty))*GRID+Math.max(0,Math.min(GRID-1,tx));
 };
 function tilesOf(batch){
  if(!batch.tiles){batch.tiles=new Map();for(const r of batch.recs){const key=tileOf(r);let tile=batch.tiles.get(key);if(!tile)batch.tiles.set(key,tile={recs:[],lit:batch.lit,path:null,box:null});tile.recs.push(r);}for(const tile of batch.tiles.values())tile.box=unionBox(tile.recs);}
  return batch.tiles;
 }
 // Highlighted shapes are left out of the ordinary drawing, as the browser draws each shape once.
 const drawnHere=batch=>batch.lit?batch.recs:batch.recs.filter(r=>r.cls===r.base);
 function tilePath(tile){return tile.path||(tile.path=buildPath(drawnHere(tile)));}
 function forget(r){
  const batch=r.batch;batch.whole=null;batch.sets=null;
  if(batch.tiles){const tile=batch.tiles.get(tileOf(r));if(tile)tile.path=null;}
 }
 // Sets of shapes that do not overlap, each as a path to fill and a path to stroke. Where the whole
 // shape is see-through, the browser hides the fill under the stroke; a smaller fill gives the same.
 function setsOf(batch,s){
  if(batch.sets)return batch.sets;
  const reach=s.strokeAlpha>0?s.width/2:0,inset=s.opacity<1&&s.fillAlpha>0&&s.strokeAlpha>0?reach:0;
  return batch.sets=separate(drawnHere(batch),reach,outlined(s)).filter(recs=>recs.length).map(recs=>{const path=buildPath(recs);return {path,fill:inset?buildPath(recs,inset):path,box:unionBox(recs)};});
 }
 function wholePath(batch,area,combine){
  // Many small paths joined natively: only the tiles whose highlights changed are built again.
  if(!combine)return batch.whole||(batch.whole=joinTiles(tilesOf(batch).values()));
  return joinTiles([...tilesOf(batch).values()].filter(tile=>overlaps(tile.box,area)));
 }
 function joinTiles(tiles){const p=new Path2D();for(const tile of tiles)p.addPath(tilePath(tile));return p;}

 // -- Drawing --
 const contextOf=canvas=>{const c=canvas.getContext('2d',processor?{alpha:false,willReadFrequently:true}:{alpha:false});if(!c)throw new Error('Canvas 2D is not available.');return c;};
 const stage=document.createElement('div');
 stage.setAttribute('aria-hidden','true');stage.dataset.renderer=processor?'processor':'graphics';
 stage.style.cssText='position:absolute;inset:0;overflow:hidden;background:var(--viewport-bg,#101010)';
 const newCanvas=()=>{const canvas=document.createElement('canvas');canvas.style.cssText='position:absolute;left:0;top:0;transform-origin:0 0;will-change:transform';stage.appendChild(canvas);return canvas;};
 const overview=newCanvas(),main=newCanvas();overview.style.visibility='hidden';
 const overviewContext=contextOf(overview),mainContext=contextOf(main);
 // The pulsing pad or track. The stylesheet animates it, so it stays a real SVG element.
 const pulse=document.createElementNS(SVG_NS,'svg');
 pulse.setAttribute('class','pcb-board-svg');pulse.setAttribute('preserveAspectRatio',svg.getAttribute('preserveAspectRatio')||'xMidYMid meet');
 pulse.style.cssText='position:absolute;inset:0;width:100%;height:100%;background:transparent;display:none';
 stage.appendChild(pulse);

 let artwork=null;           // the transform on #svg_drawbox, which holds the mirrored Bottom view
 function readTransform(){
  const list=drawbox.transform.baseVal;let m=new DOMMatrix();
  for(let i=0;i<list.numberOfItems;i++){const t=list.getItem(i).matrix;m=m.multiply(new DOMMatrix([t.a,t.b,t.c,t.d,t.e,t.f]));}
  artwork={m,inverse:m.inverse()};
 }
 const toArtwork=(x,y)=>{const m=artwork.inverse;return [m.a*x+m.c*y+m.e,m.b*x+m.d*y+m.f];};
 function paint(c,s,fill,stroke){
  if(s.fillAlpha>0){c.globalAlpha=s.fillAlpha;c.fillStyle=s.fill;c.fill(fill,s.rule);}
  if(s.strokeAlpha>0){c.globalAlpha=s.strokeAlpha;c.strokeStyle=s.stroke;c.lineWidth=s.width;c.lineCap=s.cap;c.lineJoin=s.join==='round'||s.join==='bevel'?s.join:'miter';c.miterLimit=s.miter;c.stroke(stroke);}
 }
 // One glow round everything in the batch, under all of it. Ghosts of the other side have none.
 function paintGlow(c,s,path,scale){
  c.save();c.shadowColor=s.glow.color;c.shadowBlur=s.glow.blur*2*scale;
  if(s.strokeAlpha===1)paint(c,{...s,fillAlpha:0},path,path);else paint(c,{...s,strokeAlpha:0},path,path);
  if(s.strokeAlpha===1&&s.fillAlpha>0&&s.fillAlpha<1){
   // The glow also shows through a see-through fill. Draw only the fill's shadow: the fill itself is
   // drawn off to the side, and the shadow moved back by as much.
   const aside=c.canvas.width*2,m=c.getTransform();c.shadowOffsetX=aside;
   c.setTransform(m.a,m.b,m.c,m.d,m.e-aside,m.f);paint(c,{...s,strokeAlpha:0},path,path);
  }
  c.restore();
 }
 function drawBatch(c,batch,s,area,byTile,scale){
  const reach=(s.strokeAlpha>0?s.width/2:0)+(s.glow?s.glow.blur*3:0),seen=widen(area,reach);
  if(!batch.box)batch.box=unionBox(batch.recs);
  if(!overlaps(batch.box,seen))return;
  const glow=s.glow&&(s.strokeAlpha===1||s.fillAlpha===1);
  if(mustSeparate(s,batch)){
   if(glow)paintGlow(c,s,wholePath(batch,seen,byTile),scale);
   for(const set of setsOf(batch,s))if(overlaps(set.box,seen))paint(c,s,set.fill,set.path);
  }else if(glow){const path=wholePath(batch,seen,byTile);paintGlow(c,s,path,scale);if(s.fillAlpha>0)paint(c,s,path,path);}
  else if(byTile){for(const tile of tilesOf(batch).values())if(overlaps(tile.box,seen)){const path=tilePath(tile);paint(c,s,path,path);}}
  else{const path=wholePath(batch);paint(c,s,path,path);}
 }
 // Highlighted shapes that look alike form batches of their own, drawn straight after their run so
 // that holes and silkscreen stay on top of them.
 function litBatches(run){
  if(run.litBatches)return run.litBatches;
  const byStyle=new Map();
  for(const r of run.lit){
   const s=styleOf(r);if(!paints(s)||s.moves)continue;
   let batch=byStyle.get(s.look||(s.look=lookOf(s)));if(!batch){batch=newBatch(true);batch.style=s;byStyle.set(s.look,batch);}
   batch.recs.push(r);
  }
  return run.litBatches=[...byStyle.values()];
 }
 const lookOf=s=>{const {id,look,pointer,cursor,...rest}=s;return JSON.stringify(rest);};
 function drawArtwork(c,width,height,scale,left,top){
  c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.fillStyle=background();c.fillRect(0,0,width,height);
  const m=artwork.m,a=toArtwork(-left/scale,-top/scale),b=toArtwork((width-left)/scale,(height-top)/scale);
  const area=[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])];
  const shown=Math.max(0,Math.min(area[2],board.x+board.w)-Math.max(area[0],board.x))*Math.max(0,Math.min(area[3],board.y+board.h)-Math.max(area[1],board.y));
  const byTile=useTiles&&shown<TILE_VIEW*board.w*board.h;
  let pending=overlay.opacity>0&&overlay.groups.size>0,added=extras;
  c.setTransform(scale*m.a,scale*m.b,scale*m.c,scale*m.d,scale*m.e+left,scale*m.f+top);
  for(const group of groups){
   if(pending&&group.el.id===overlay.before){pending=false;drawOverlay(c,width,height,area);}
   if(added.length&&added.some(one=>one.before===group.el.id)){for(const one of added)if(one.before===group.el.id)drawExtra(c,one,area);added=added.filter(one=>one.before!==group.el.id);}
   let open=false;
   const begin=()=>{if(!open){open=true;c.save();if(group.clip)c.clip(group.clip);}};
   for(const run of group.runs){
    for(const batch of run.batches.values()){
     const s=styleOf(batch.sample||(batch.sample={...batch.recs[0],cls:batch.recs[0].base}));
     if(paints(s)){begin();drawBatch(c,batch,s,area,byTile,scale);}
    }
    if(run.lit.size)for(const batch of litBatches(run)){begin();drawBatch(c,batch,batch.style,area,byTile,scale);}
   }
   if(open)c.restore();
  }
  if(pending)drawOverlay(c,width,height,area);
  for(const one of added)drawExtra(c,one,area);
 }

 // -- Groups of shapes that are not part of the artwork, such as verified copper (issue #283) --
 // They are drawn in the board's own coordinates and with the stylesheet's colours, and the pointer does not see them.
 let extras=[];
 function drawExtra(c,{group,recs},area){
  c.save();if(group.clip)c.clip(group.clip);
  for(const r of recs){
   const s=styleOf(r);if(!paints(s)||!overlaps(r.box,widen(area,s.strokeAlpha>0?s.width/2:0)))continue;
   if(!r.path)r.path=buildPath([r]);
   // Where the whole shape is see-through, the browser hides the fill under the stroke. See setsOf().
   paint(c,s,s.opacity<1&&s.fillAlpha>0&&s.strokeAlpha>0?buildPath([r],s.width/2):r.path,r.path);
  }
  c.restore();
 }
 // list: {el, before}: a <g> of shapes, and the ID of the group that it goes under. Without one it goes over everything.
 function setExtras(list){
  extras=list.map(({el,before},index)=>{
   const group={el,index:'extra-'+index+'-'+(el.getAttribute('class')||''),clip:clipOf(el)};
   return {before,group,recs:Array.from(el.children,child=>({...readShape(child),el:child,group,cls:classOf(child),width:child.getAttribute('stroke-width')||'',style:'',vis:'',path:null})).filter(r=>r.box)};
  });
  changed();
 }

 // -- The opposite layer overlay (issue #58) --
 // Drawn whole on a canvas of its own, then laid on the board with one opacity, so shapes that overlap
 // do not build up. It uses each shape's ordinary look and takes no notice of highlights.
 const overlay={groups:new Set(),opacity:0,before:null};
 let overlayCanvas=null,overlayContext=null;
 function drawOverlay(c,width,height,area){
  if(!overlayCanvas){overlayCanvas=document.createElement('canvas');overlayContext=overlayCanvas.getContext('2d',processor?{willReadFrequently:true}:undefined);if(!overlayContext)throw new Error('Canvas 2D is not available.');}
  const o=overlayContext;
  if(overlayCanvas.width!==width||overlayCanvas.height!==height){overlayCanvas.width=width;overlayCanvas.height=height;}
  else{o.setTransform(1,0,0,1,0,0);o.clearRect(0,0,width,height);}
  o.setTransform(c.getTransform());
  for(const group of groups){
   if(!overlay.groups.has(group.el.id))continue;
   o.save();if(group.clip)o.clip(group.clip);
   for(const run of group.runs)for(const batch of run.batches.values()){
    const s=styleOf({...batch.recs[0],cls:batch.recs[0].base,overlay:true});if(!paints(s))continue;
    if(!batch.box)batch.box=unionBox(batch.recs);
    if(!overlaps(batch.box,widen(area,s.strokeAlpha>0?s.width/2:0)))continue;
    if(!batch.every)batch.every=(mustSeparate(s,batch)?separate(batch.recs,s.strokeAlpha>0?s.width/2:0,outlined(s)):[batch.recs]).map(recs=>buildPath(recs));
    for(const path of batch.every)paint(o,s,path,path);
   }
   o.restore();
  }
  c.save();c.setTransform(1,0,0,1,0,0);c.globalAlpha=overlay.opacity;c.drawImage(overlayCanvas,0,0);c.restore();
 }
 function setOverlay(ids,opacity,before){
  overlay.before=before;
  overlay.groups=new Set(ids);overlay.opacity=ids.length?opacity:0;
  if(!overlay.opacity&&overlayCanvas){overlayCanvas.width=overlayCanvas.height=0;overlayCanvas=overlayContext=null;}
  changed();
 }

 // -- The view --
 // A `fit` says how a picture was drawn: screen position = board position * k + (x, y), in CSS pixels.
 let size={width:0,height:0},page=null,drawn=null,drawnSize=size,overviewFit=null,overviewStale=true,overviewSide='',frame=0,idle=0,timer=0,cost=0,lastDraw=0,draws=0;
 const measure=()=>{page=svg.getBoundingClientRect();size={width:page.width||1,height:page.height||1};};
 function fitOf(v){const k=viewScale(v,size);return {k,x:(size.width-v.w*k)/2-v.x*k,y:(size.height-v.h*k)/2-v.y*k};}
 const moving=()=>svg.classList.contains('viewport-moving');
 const later=(run,ms)=>setTimeout(guard(run),ms);
 function request(){if(!frame)frame=requestAnimationFrame(guard(()=>{frame=0;if(moving()&&drawn)place();else sharpen();}));}
 // Redraw the visible part at full sharpness.
 function sharpen(){
  const start=performance.now();
  flush();if(frame){cancelAnimationFrame(frame);frame=0;}
  measure();
  const v=view(),fit=fitOf(v),ratio=Math.min(window.devicePixelRatio||1,Math.sqrt(MAX_PIXELS/(size.width*size.height)));
  const width=Math.max(1,Math.round(size.width*ratio)),height=Math.max(1,Math.round(size.height*ratio));
  if(main.width!==width||main.height!==height){main.width=width;main.height=height;}
  main.style.width=width/ratio+'px';main.style.height=height/ratio+'px';
  drawArtwork(mainContext,width,height,fit.k*ratio,fit.x*ratio,fit.y*ratio);
  main.style.transform='none';overview.style.visibility='hidden';drawn=fit;drawnSize=size;
  showPulse(v);
  lastDraw=performance.now();cost=lastDraw-start;draws++;
  // The browser may put the real work off until it next paints, which then delays the next frame.
  // A page in the background gets no frames, so the wait is counted as a second at most.
  requestAnimationFrame(()=>{cost=Math.max(cost,Math.min(1000,performance.now()-start-17));});
  if(overviewStale&&!moving())scheduleOverview();
 }
 // While the board moves, draw nothing: the browser moves the finished pictures.
 function moveTo(canvas,from,to){const s=to.k/from.k;canvas.style.transform=`translate(${to.x-from.x*s}px,${to.y-from.y*s}px) scale(${s})`;return s;}
 function place(){
  const v=view(),to=fitOf(v),s=moveTo(main,drawn,to);
  if(overviewFit&&overviewSide===sideNow()){moveTo(overview,overviewFit,to);overview.style.visibility='visible';}
  else overview.style.visibility='hidden';
  showPulse(v);
  // A long movement can leave the sharp picture covering less than half of the viewer, or enlarge it too far.
  const x=to.x-drawn.x*s,y=to.y-drawn.y*s,w=drawnSize.width*s,h=drawnSize.height*s;
  const inView=Math.max(0,Math.min(size.width,x+w)-Math.max(0,x))*Math.max(0,Math.min(size.height,y+h)-Math.max(0,y));
  if((inView<size.width*size.height/2||s>2.2)&&performance.now()-lastDraw>Math.max(250,8*cost))sharpen();
 }
 // A small picture of the whole board, shown behind the sharp one while the board moves.
 let theme=0;
 const sideNow=()=>theme+'|'+(drawbox.getAttribute('transform')||'')+'|'+groups.map(g=>g.el.getAttribute('visibility')||'').join()+'|'+overlay.opacity+'|'+[...overlay.groups].join();
 function scheduleOverview(){
  clearTimeout(timer);
  timer=later(()=>{
   const run=guard(()=>{idle=0;if(moving()||!overviewStale)return;drawOverview();});
   if(typeof requestIdleCallback==='function')idle=requestIdleCallback(run,{timeout:1000});else run();
  },250);
 }
 function drawOverview(){
  flush();
  const k=Math.sqrt(OVERVIEW_PIXELS/(fit.w*fit.h)),width=Math.round(fit.w*k),height=Math.round(fit.h*k);
  if(overview.width!==width){overview.width=width;overview.height=height;overview.style.width=width+'px';overview.style.height=height+'px';}
  drawArtwork(overviewContext,width,height,k,-fit.x*k,-fit.y*k);
  overviewFit={k,x:-fit.x*k,y:-fit.y*k};overviewSide=sideNow();overviewStale=false;
 }

 // -- Highlights --
 let pulsing=null,pulseChanged=true;
 function changed(){overviewStale=true;pulseChanged=true;request();}
 function apply(changes){
  if(!changes.length)return;
  const touched=new Set();
  for(const change of changes){
   if(change.target===drawbox){if(change.attributeName==='transform')readTransform();continue;}
   const r=recordOf.get(change.target);if(r)touched.add(r);
  }
  for(const r of touched){
   const before=r.cls;r.cls=classOf(r.el);
   const vis=r.el.getAttribute('visibility')||'';if(vis!==r.vis)throw new Error('The visibility of a single shape changed.');
   if(before===r.cls||!r.run)continue;
   if((before===r.base)!==(r.cls===r.base))forget(r);
   if(r.cls===r.base)r.run.lit.delete(r);else r.run.lit.add(r);
   r.run.litBatches=null;
  }
  // A lit batch keeps every shape it holds, whatever the class, so it is thrown away when a side changes.
  if([...changes].some(change=>change.attributeName==='visibility'))for(const group of groups)for(const run of group.runs)run.litBatches=null;
  changed();
 }
 const observer=new MutationObserver(guard(apply));
 const flush=()=>apply(observer.takeRecords());
 function showPulse(v){
  if(pulseChanged){
   pulseChanged=false;pulsing=null;pulse.textContent='';
   for(const group of groups)for(const run of group.runs)for(const r of run.lit)if(/(^| )origin-pulse( |$)/.test(r.cls)&&styleOf(r).moves)pulsing=r;
   if(pulsing){
    const box=document.createElementNS(SVG_NS,'g'),holder=pulsing.group.el.cloneNode(false),copy=pulsing.el.cloneNode(false);
    if(drawbox.hasAttribute('transform'))box.setAttribute('transform',drawbox.getAttribute('transform'));
    holder.removeAttribute('id');copy.removeAttribute('id');holder.appendChild(copy);box.appendChild(holder);pulse.appendChild(box);
   }
   pulse.style.display=pulsing?'block':'none';
  }
  if(pulsing){pulse.classList.toggle('viewport-moving',moving());pulse.setAttribute('viewBox',`${v.x} ${v.y} ${v.w} ${v.h}`);}
 }
 function restyle(){styles=new Map();samples=new Map();sampler.textContent='';for(const group of groups)for(const run of group.runs){run.litBatches=null;for(const batch of run.batches.values()){batch.sets=null;batch.every=null;}}theme++;changed();}

 // -- Pointer --
 const index=new Array(cellsX*cellsY),large=[];
 for(const r of records){
  if(r.empty)continue;
  const b=r.reach=widen(r.box,(parseFloat(r.width)||0)/2+REACH),cx0=clampX(b[0]),cx1=clampX(b[2]),cy0=clampY(b[1]),cy1=clampY(b[3]);
  if((cx1-cx0+1)*(cy1-cy0+1)>LARGE_CELLS){large.push(r);continue;}
  for(let cy=cy0;cy<=cy1;cy++)for(let cx=cx0;cx<=cx1;cx++){const c=cy*cellsX+cx;(index[c]||(index[c]=[])).push(r);}
 }
 const tester=document.createElement('canvas').getContext('2d');if(!tester)throw new Error('Canvas 2D is not available.');
 // The rules of the CSS pointer-events property. Browsers report its value in lower case.
 function hit(r,x,y){
  const s=styleOf(r),rule=s.pointer;if(rule==='none')return false;
  const anyVisibility=rule==='painted'||rule==='fill'||rule==='stroke'||rule==='all';
  if(!anyVisibility&&!s.visible)return false;
  const paintedOnly=rule==='auto'||rule==='visiblepainted'||rule==='painted';
  const onFill=paintedOnly?!!s.fill:rule!=='stroke'&&rule!=='visiblestroke',onStroke=(paintedOnly?s.hasStroke:rule!=='fill'&&rule!=='visiblefill')&&s.width>0;
  if(!r.path)r.path=buildPath([r]);
  if(onFill&&tester.isPointInPath(r.path,x,y,s.rule))return true;
  if(!onStroke)return false;
  tester.lineWidth=s.width;tester.lineCap=s.cap;tester.lineJoin=s.join==='round'||s.join==='bevel'?s.join:'miter';tester.miterLimit=s.miter;
  return tester.isPointInStroke(r.path,x,y);
 }
 // Where the viewer is on the page. Kept between lookups, because measuring it is slow.
 function pageBox(){return page||(page=svg.getBoundingClientRect());}
 function recordAt(clientX,clientY){
  flush();
  const box=pageBox();if(clientX<box.left||clientX>box.right||clientY<box.top||clientY>box.bottom)return null;
  const v=view(),k=viewScale(v,box),[x,y]=toArtwork(v.x+v.w/2+(clientX-box.left-box.width/2)/k,v.y+v.h/2+(clientY-box.top-box.height/2)/k);
  const near=index[clampY(y)*cellsX+clampX(x)]||[],inClip=new Map();
  for(let i=near.length-1,j=large.length-1;i>=0||j>=0;){
   const r=j<0||(i>=0&&near[i].order>large[j].order)?near[i--]:large[j--],b=r.reach;
   if(x<b[0]||x>b[2]||y<b[1]||y>b[3])continue;
   if(!hit(r,x,y))continue;
   if(r.group.clip){let ok=inClip.get(r.group);if(ok===undefined)inClip.set(r.group,ok=tester.isPointInPath(r.group.clip,x,y));if(!ok)continue;}
   return r;
  }
  return null;
 }
 let cursor='';
 function elementAt(clientX,clientY){
  const r=recordAt(clientX,clientY),next=r?styleOf(r).cursor:'';
  if(next!==cursor){cursor=next;svg.style.cursor=next;}
  return r?r.el:svg;
 }
 const forgetPage=()=>{page=null;};

 // -- Everything that can fail has a chance to before the page changes --
 readTransform();
 const hostPosition=host.style.position,hostSelect=host.style.userSelect,svgPosition=svg.style.position,svgBackground=svg.style.backgroundColor,svgCursor=svg.style.cursor;
 undo.push(()=>{host.style.position=hostPosition;host.style.userSelect=hostSelect;svg.style.position=svgPosition;svg.style.backgroundColor=svgBackground;svg.style.cursor=svgCursor;});
 undo.push(()=>stage.remove());
 host.insertBefore(stage,svg);host.style.position='relative';
 // A double click must not select the canvas as page content, or the next drag could pick it up.
 host.style.userSelect='none';
 sharpen();
 // Waits for the main canvas to be drawn, by reading one pixel of a copy: reading the canvas itself
 // could make the browser stop using the graphics chip for it. A lost canvas reads back as nothing.
 const probe=document.createElement('canvas');probe.width=probe.height=1;
 const probeContext=probe.getContext('2d',{willReadFrequently:true});
 const finish=()=>{probeContext.clearRect(0,0,1,1);probeContext.drawImage(main,0,0,1,1);return probeContext.getImageData(0,0,1,1).data[3]===255;};
 if(!finish())throw new Error('The canvas holds no picture.');
 observer.observe(drawbox,{subtree:true,attributes:true,attributeFilter:['class','visibility','transform']});
 undo.push(()=>{observer.disconnect();cancelAnimationFrame(frame);clearTimeout(timer);if(idle&&typeof cancelIdleCallback==='function')cancelIdleCallback(idle);});

 listen(window,'resize',forgetPage);listen(window,'scroll',forgetPage,{capture:true,passive:true});
 if(typeof ResizeObserver==='function'){
  let settle=0;
  const watcher=new ResizeObserver(guard(()=>{
   forgetPage();const before=size;measure();if(size.width===before.width&&size.height===before.height)return;
   // Stretch what there is at once, and redraw when the size settles.
   place();clearTimeout(settle);settle=later(request,80);
  }));
  watcher.observe(svg);undo.push(()=>{watcher.disconnect();clearTimeout(settle);});
 }else listen(window,'resize',request);
 // A window moved to a screen with another density keeps its size, so watch the density itself.
 let density=null;
 const watchDensity=()=>{density?.removeEventListener('change',onDensity);density=window.matchMedia(`(resolution: ${window.devicePixelRatio||1}dppx)`);density.addEventListener('change',onDensity);};
 const onDensity=guard(()=>{forgetPage();watchDensity();request();});
 watchDensity();undo.push(()=>density?.removeEventListener('change',onDensity));
 const stillness=window.matchMedia('(prefers-reduced-motion: reduce)');listen(stillness,'change',restyle);
 // The browser may take the canvas memory back, and normally returns it empty soon after.
 for(const canvas of [main,overview]){
  let lost=0;
  listen(canvas,'contextlost',()=>{clearTimeout(lost);lost=later(()=>{throw new Error('The browser took the canvas away.');},4000);});
  listen(canvas,'contextrestored',()=>{clearTimeout(lost);overviewStale=true;overviewFit=null;request();});
  undo.push(()=>clearTimeout(lost));
 }

 // -- Now the artwork can leave the page --
 const marker=document.createComment(' artwork, drawn by js/canvas-renderer.js ');
 undo.push(()=>marker.replaceWith(drawbox));
 drawbox.replaceWith(marker);
 svg.style.position='relative';svg.style.backgroundColor='transparent';

 return {
  element:id=>elements.get(id)||null,
  bounds:el=>{const r=recordOf.get(el);return r&&!r.empty?{x:r.box[0],y:r.box[1],width:r.box[2]-r.box[0],height:r.box[3]-r.box[1]}:null;},
  elementAt:(x,y)=>guard(elementAt)(x,y)||svg,
  viewChanged:guard(()=>{if(moving()&&drawn)place();else request();}),
  settled:guard(request),
  stylesChanged:guard(restyle),
  setOverlay:guard(setOverlay),
  setExtras:guard(setExtras),
  // For the benchmark.
  drawNow:guard(()=>{const start=performance.now();sharpen();finish();return performance.now()-start;}),
  // For the Settings menu, the benchmark and the tests.
  describe:()=>({drawnBy:processor?'processor':'graphics',runs:groups.reduce((n,g)=>n+g.runs.length,0),shapes:records.length,draws,cost,waiting:!!frame,overviewReady:!!overviewFit&&!overviewStale})
 };
 }catch(error){destroy();throw error;}
}
window.PCBCanvasRenderer={attach,isFirefoxOnAndroid,readPath};
})();
