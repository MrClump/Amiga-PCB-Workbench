// The components of a repair project on the board (issue #284): a green, amber or red outline round each one that the user
// marked as good, suspect or bad, a dashed red one round the places of each open fault (issue #375), the places of a record that was clicked in the Project tab, and choosing a component by
// clicking it. It is a layer over the board, drawn in pixels of the screen, so it knows nothing about how a board is drawn.
// js/component-parts.js says where each component is, and the colours are in css/explorer.css.
// Classic script: defines window.PCBPartMarks.
(function(){
 'use strict';
 const SVG_NS='http://www.w3.org/2000/svg',LAYERS=['TOP','BOT'],GAP=4,SMALLEST=16;      // in pixels: round a component, and the least that an outline measures
 // The look and the sign in the count of each condition. "Not checked" has none.
 const TONES=Object.freeze({Good:['is-good','\u2713'],Suspect:['is-suspect','?'],Bad:['is-bad','\u00d7']});
 const make=(tag,look,attributes={})=>{const el=document.createElementNS(SVG_NS,tag);if(look)el.setAttribute('class',look);for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value);return el;};
 // The label of a component with a condition. why: what speaks against it, which makes a good one amber (issue #375).
 const chip=(condition,why)=>({text:[TONES[condition]?TONES[condition][1]+' '+condition:condition,condition==='Good'&&why].filter(Boolean).join(' \u00b7 '),look:condition==='Good'&&why?'is-warning':{Good:'is-good',Suspect:'is-warning',Bad:'is-bad'}[condition]||''});
 const mark=(look,{x,y,w,h})=>{const g=make('g','part-mark '+look);for(const part of ['part-edge','part-line'])g.append(make('rect',part,{x,y,width:w,height:h,rx:3}));return g;};

 // parts: js/component-parts.js for this board. view: from js/loupe.js. layer: the <svg> to draw in. tools: the element
 // over the board with the counts.
 function create({parts,view,layer,tools}){
  const {make:html,button}=window.PCBWindow,area=layer.parentElement,legend=html('div','board-legend part-legend');legend.hidden=true;
  // records: the components with a condition, as {part, tone, doubted}. faults: the open ones, as {count, places}. on: whether
  // they are shown. places: what was clicked in
  // the tab, as {box, sides, look}. picking: what to do with the component that is clicked, or null.
  let records=[],faults={count:0,places:[]},on=false,places=[],picking=null,hover=null,drawn=false;
  const bar=html('div','part-picking'),asks=html('b','','Click a component on the board'),words=html('div','board-legend',asks);
  words.setAttribute('role','status');bar.hidden=true;
  bar.append(words,button('Turn the board over',()=>{const other=LAYERS.map(view.sideOfLayer).find(side=>side&&side!==view.side());if(other)view.turnTo(other);draw();}),button('Cancel',()=>stop(null)));tools.append(legend,bar);

  // How the artwork is shown: the pixel of its point x, y is a*x+c*y+e, b*x+d*y+f.
  function matrix(){
   const at=(x,y)=>view.shown({x,y,width:0,height:0}),f=view.frame(),o=at(0,0),i=at(1,0),j=at(0,1),s=f.scale;
   return {a:(i.x-o.x)*s,b:(i.y-o.y)*s,c:(j.x-o.x)*s,d:(j.y-o.y)*s,e:(o.x-f.x)*s+f.width/2,f:(o.y-f.y)*s+f.height/2};
  }
  const place=({a,b,c,d,e,f},x,y)=>[a*x+c*y+e,b*x+d*y+f];
  function rect(m,[x0,y0,x1,y1],gap=GAP,least=SMALLEST){
   const [ax,ay]=place(m,x0,y0),[bx,by]=place(m,x1,y1),w=Math.max(Math.abs(bx-ax)+2*gap,least),h=Math.max(Math.abs(by-ay)+2*gap,least);
   return {x:(ax+bx-w)/2,y:(ay+by-h)/2,w,h};
  }
  // A component gives the layers of its pads, and a place the sides of the board.
  const here=sides=>sides.includes(view.side()),partHere=part=>here(part.sides.map(view.sideOfLayer));
  function draw(){
   const marks=picking||on?records.filter(({part})=>partHere(part)):[],faulty=picking||on?faults.places.filter(({sides})=>here(sides)):[],shown=places.filter(({sides})=>here(sides)),any=Boolean(picking||marks.length||faulty.length||shown.length);
   if(!any){if(drawn){layer.replaceChildren();drawn=false;}return;}
   drawn=true;const m=matrix(),nodes=[];
   if(picking){
    // One path for all of them, in the coordinates of the artwork, so that moving the board only changes its matrix.
    const side=view.side();
    if(picking.side!==side){picking.side=side;picking.all=make('path','part-choice',{d:parts.all().filter(part=>part.box&&partHere(part)).map(({box:[x0,y0,x1,y1]})=>`M${x0} ${y0}H${x1}V${y1}H${x0}Z`).join('')});}
    picking.all.setAttribute('transform',`matrix(${m.a} ${m.b} ${m.c} ${m.d} ${m.e} ${m.f})`);nodes.push(picking.all);
    if(hover&&partHere(hover)){const {x,y,w,h}=rect(m,hover.box,0,0);nodes.push(make('rect','part-choice is-hover',{x,y,width:w,height:h}));}
   }
   for(const {part,tone,doubted} of marks)nodes.push(mark(TONES[doubted?'Suspect':tone][0],rect(m,part.box)));
   for(const {box} of faulty)nodes.push(mark('is-fault is-bad',rect(m,box)));
   // What is shown of a good component is amber too while something is against it, and green again once nothing is.
   const amber=new Set(records.filter(one=>one.doubted).map(({part})=>part.box));
   // A component's status colour is only seen with "Show verified", or it would be in the way of the board.
   for(const {box,look} of shown)if(on||!look)nodes.push(mark('is-place '+(look==='is-good'&&amber.has(box)?'is-suspect':look),rect(m,box)));
   layer.replaceChildren(...nodes);
  }
  function count(){
   const entry=(look,sign,n,words)=>n?[html('span','',html('i',look,sign),`${n} ${words}`)]:[],of=(tone,doubted)=>records.filter(one=>one.tone===tone&&Boolean(one.doubted)===doubted).length;
   const all=[...Object.entries(TONES).flatMap(([tone,[look,sign]])=>[...entry(look,sign,of(tone,false),tone.toLowerCase()),...(tone==='Good'?entry('is-suspect','!',of(tone,true),'good, but failing'):[])]),
    ...entry('is-fault','',faults.count,faults.count===1?'open fault':'open faults')];
   legend.hidden=!on||!all.length||Boolean(picking);
   legend.replaceChildren(html('span','','Components'),...all);
  }
  // The component at a place in the window, or null.
  function partAt({clientX,clientY}){
   const box=layer.getBoundingClientRect(),{a,b,c,d,e,f}=matrix(),x=clientX-box.left-e,y=clientY-box.top-f,all=a*d-b*c;
   return parts.at((d*x-c*y)/all,(a*y-b*x)/all,LAYERS.find(layer=>view.sideOfLayer(layer)===view.side()));
  }

  // --- Choosing a component ---
  const move=event=>{const now=event.target.closest?.('.verified-tools')?null:partAt(event);if(now===hover)return;hover=now;area.classList.toggle('is-on-part',Boolean(now));asks.textContent=now?`${now.label}${now.detail?' \u00b7 '+now.detail:''}`:'Click a component on the board';draw();};
  const leave=()=>{if(hover){hover=null;draw();}};
  const key=event=>{if(event.key!=='Escape'||document.querySelector('dialog[open]'))return;event.preventDefault();event.stopPropagation();stop(null);};
  function stop(part,tell=true){
   if(!picking)return;const {done}=picking;picking=hover=null;bar.hidden=true;area.classList.remove('is-picking','is-on-part');
   area.removeEventListener('pointermove',move);area.removeEventListener('pointerleave',leave);document.removeEventListener('keydown',key,true);
   count();draw();if(tell)done(part);
  }

  return Object.freeze({
   // now: the components of the project, as {part, condition, why}. shown: whether the outlines are wanted. open: the open
   // faults, as {count, places}, where each place is {box, sides}.
   update(now,shown,open){
    records=now.map(({part,condition,why})=>({part,tone:condition,doubted:condition==='Good'&&Boolean(why)})).filter(({part,tone})=>TONES[tone]&&part?.box);
    faults=open;on=shown;count();draw();
   },
   // Outlines places by themselves, or none for an empty list: {box, sides, look}.
   point(now){places=now;draw();},
   // done(part): called with the component that the user clicks, or null if they give up.
   pick(done){
    stop(null,false);picking={done};bar.hidden=false;area.classList.add('is-picking');asks.textContent='Click a component on the board';
    area.addEventListener('pointermove',move);area.addEventListener('pointerleave',leave);document.addEventListener('keydown',key,true);
    count();draw();area.scrollIntoView({block:'nearest'});
   },
   // Whether a click on the board was for this.
   clicked(event){if(!picking)return false;const part=partAt(event);if(part)stop(part);return true;},
   isPicking:()=>Boolean(picking),stop:()=>stop(null,false),draw
  });
 }
 window.PCBPartMarks=Object.freeze({create,TONES,chip});
})();
