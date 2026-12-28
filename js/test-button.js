// The multimeter button beside the pin, which appears when a connection is selected (issue #283). It starts a guided
// continuity test from there. It follows the pin: the same times, and a place next to it.
//
// view is what js/loupe.js lets the test see. label() gives what the button would do, or '' if there is nothing to test.
// press(mouse) does it, where mouse says whether it was clicked and not pressed with the keyboard.
// Classic script: defines window.PCBTestButton.
(function(){
 'use strict';
 const ICON='M7.5 2.5h9A1.5 1.5 0 0 1 18 4v16a1.5 1.5 0 0 1-1.5 1.5h-9A1.5 1.5 0 0 1 6 20V4a1.5 1.5 0 0 1 1.5-1.5zM9 5.5h6V9H9zM14.8 15a2.8 2.8 0 1 1-5.6 0 2.8 2.8 0 0 1 5.6 0zM12 15v-2.8';
 const GAP=4,EDGE=4;
 function create({view,label,press}){
  const pin=document.getElementById('tracePin'),el=document.createElement('button');if(!pin)return;
  el.type='button';el.id='traceTest';el.className='trace-pin';el.hidden=true;
  {const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',ICON);svg.append(path);el.append(svg);}
  pin.after(el);
  function follow(){
   const words=pin.hidden?'':label();el.hidden=!words;el.classList.toggle('is-leaving',pin.classList.contains('is-leaving'));if(!words)return;
   el.title=words;el.setAttribute('aria-label',words);
   const x=pin.offsetLeft,y=pin.offsetTop,size=pin.offsetWidth,step=size+GAP,area=pin.parentElement.getBoundingClientRect(),tip=document.getElementById('padTooltip'),over=tip&&!tip.hidden?tip.getBoundingClientRect():null;
   const {dot}=view.selection(),f=view.frame(),b=dot&&view.box(dot),pad=b?{x:(b.x-f.x)*f.scale+f.width/2,y:(b.y-f.y)*f.scale+f.height/2,w:b.width*f.scale,h:b.height*f.scale}:{x:x-1,y:y+size,w:0,h:0};
   // Of the four places beside the pin, first those away from the pad, and then the one with the least in its way: it
   // must be in view, and should not be under the tooltip or over the pad.
   const h=x+size/2>=pad.x?1:-1,v=y+size/2>=pad.y?1:-1,hits=(p,left,top,right,foot)=>p.x<right&&p.x+size>left&&p.y<foot&&p.y+size>top;
   const cost=p=>(p.x<EDGE||p.y<EDGE||p.x+size>area.width-EDGE||p.y+size>area.height-EDGE?1000:0)+(over&&hits(p,over.left-area.left,over.top-area.top,over.right-area.left,over.bottom-area.top)?100:0)+(hits(p,pad.x-pad.w/2,pad.y-pad.h/2,pad.x+pad.w/2,pad.y+pad.h/2)?10:0);
   const [place]=[{x:x+h*step,y},{x,y:y+v*step},{x:x-h*step,y},{x,y:y-v*step}].map((p,i)=>({...p,cost:cost(p)+i})).sort((p,q)=>p.cost-q.cost);
   el.style.left=place.x+'px';el.style.top=place.y+'px';
  }
  new MutationObserver(follow).observe(pin,{attributes:true,attributeFilter:['hidden','class','style']});
  // While the mouse is over this button the pin stays too, as it does when the mouse is over the pin.
  for(const type of ['pointerenter','pointerleave'])el.addEventListener(type,()=>pin.dispatchEvent(new PointerEvent(type)));
  el.addEventListener('click',event=>{const mouse=event.detail>0;press(mouse);view.hidePin();el.hidden=true;});
 }
 window.PCBTestButton=Object.freeze({create});
})();
