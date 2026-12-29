// Windows over the board for the guided continuity test (issue #283): the test itself and the map of the net can be taken
// out of the side panel. A window is moved by its handle and sized by its corner, and always stays wholly over the board,
// whatever becomes of the browser's window or the side panel.
//
// area is the element of the board area. read(key) gives what was kept for a window and keep(key, place) keeps it; a
// place is {on, x, y, w}, and what is read is checked first, because it comes from storage.
// Classic script: defines window.PCBFloatWindows.
(function(){
 'use strict';
 const EDGE=8;                   // how close to the edge of the board area a window can be
 const UNDOCK='M20 13.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19V6a1.5 1.5 0 0 1 1.5-1.5H11M15 3.5h5.5V9M20.5 3.5L12 12';
 const number=value=>typeof value==='number'&&Number.isFinite(value)?value:null;
 const cleanPlace=place=>({on:place?.on===true,x:number(place?.x),y:number(place?.y),w:number(place?.w)});

 function create({area,read,keep}){
  const {make,button}=window.PCBWindow,windows=[],size=()=>area.getBoundingClientRect();
  // begin(width, height): where it starts, as {x, y, w}, in a board area of that size. fits(width, height): whether there
  // is room for it; if not, its content is shown in the side panel. least: its smallest width. tall: it keeps its shape,
  // so it can be sized by height too. changed(): it has a new size or place. toggled(): it was opened or closed.
  function add({id,key,label,handle,least,begin,fits=()=>true,tall=false,changed,toggled}){
   const grip=make('div','test-corner'),el=make('div','test-window',grip),place=cleanPlace(read(key));let drag=null,at=null;
   el.id=id;el.hidden=true;el.setAttribute('role','group');el.setAttribute('aria-label',label);grip.title='Drag to resize';area.append(el);
   function put(){
    if(el.hidden)return;
    const {width,height}=size(),within=(value,end)=>Math.max(EDGE,Math.min(Math.max(EDGE,end),value)),first=begin(width,height);
    el.style.width=Math.min(Math.max(least,width-2*EDGE),Math.max(least,place.w??first.w))+'px';el.style.maxHeight=height-2*EDGE+'px';
    at={x:Math.round(within(place.x??first.x,width-el.offsetWidth-EDGE)),y:Math.round(within(place.y??first.y,height-el.offsetHeight-EDGE))};
    el.style.transform=`translate(${at.x}px,${at.y}px)`;
   }
   for(const [part,sizes] of [[handle,false],[grip,true]]){
    part.addEventListener('pointerdown',event=>{
     if(el.hidden||drag||event.button!==0||event.target.closest('button'))return;
     drag={pointer:event.pointerId,part,px:event.clientX,py:event.clientY,...at,w:el.offsetWidth,h:el.offsetHeight};
     part.setPointerCapture(event.pointerId);el.classList.add('is-moving');event.preventDefault();
    });
    // Without this, a finger on the handle would also scroll the page.
    part.addEventListener('touchstart',event=>{if(!el.hidden&&!event.target.closest('button'))event.preventDefault();},{passive:false});
    part.addEventListener('pointermove',event=>{
     if(drag?.pointer!==event.pointerId||drag.part!==part)return;
     const dx=event.clientX-drag.px,dy=event.clientY-drag.py;
     if(sizes)Object.assign(place,{x:drag.x,y:drag.y,w:Math.max(least,Math.min(size().width-drag.x-EDGE,drag.w+(tall?Math.max(dx,dy*drag.w/drag.h):dx)))});
     else Object.assign(place,{x:drag.x+dx,y:drag.y+dy});
     put();
    });
    const end=event=>{if(drag?.pointer!==event.pointerId)return;drag=null;el.classList.remove('is-moving');Object.assign(place,{x:at.x,y:at.y});keep(key,{...place});changed();};
    part.addEventListener('pointerup',end);part.addEventListener('pointercancel',end);
   }
   const own={
    el,put,isMoving:()=>drag!==null,
    // Whether its content is in it, instead of in the side panel.
    get on(){const {width,height}=size();return place.on&&fits(width,height);},
    set(on){place.on=on;keep(key,{...place});toggled();},
    show(on){el.hidden=!on;},
    reset(){Object.assign(place,cleanPlace(null));},
    rect:()=>el.hidden||!at?null:{...at,w:el.offsetWidth,h:el.offsetHeight},
    // The button that takes it out of the panel and puts it back. name: what it is, as in "Undock map".
    toggleButton(id,name){
     const el=button('',()=>{own.set(!own.on);el.focus({preventScroll:true});},'panel-button'),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');
     svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',UNDOCK);svg.append(path);el.append(svg);el.id=id;el.setAttribute('aria-label','Undock '+name);
     own.showButton=()=>{const {width,height}=size(),{on}=own;el.classList.toggle('is-on',on);el.title=(on?'Dock ':'Undock ')+name;el.setAttribute('aria-pressed',String(on));el.hidden=!fits(width,height);};
     return el;
    },
    showButton(){}
   };
   new ResizeObserver(put).observe(el);   // it grows and shrinks with what it shows
   windows.push(own);return own;
  }
  const rects=()=>windows.map(one=>one.rect()).filter(Boolean);
  // The largest part of a board area of this size that no window is over: {x, y, w, h}. more: other things over it.
  function freeArea(width,height,more=[]){
   const all=[...rects(),...more],xs=[0,width,...all.flatMap(m=>[m.x,m.x+m.w])].sort((a,b)=>a-b),ys=[0,height,...all.flatMap(m=>[m.y,m.y+m.h])].sort((a,b)=>a-b);
   let best={x:0,y:0,w:width,h:height},most=0;
   for(const x of xs)for(const right of xs)for(const y of ys)for(const foot of ys){
    const w=right-x,h=foot-y;if(w<=0||h<=0||w*h<=most||all.some(m=>m.x<right&&x<m.x+m.w&&m.y<foot&&y<m.y+m.h))continue;
    most=w*h;best={x,y,w,h};
   }
   return best;
  }
  return {add,rects,freeArea,put(){for(const one of windows)one.put();},isMoving:()=>windows.some(one=>one.isMoving())};
 }
 window.PCBFloatWindows=Object.freeze({create});
})();
