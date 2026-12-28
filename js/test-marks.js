// The marks over the board in a guided continuity test (issue #283): the two probes with their labels, a mark on each pad
// that has a result, and the pad that a row of the list is about. They are drawn in the pixels of the board area, so they
// are the same with Accelerated rendering on or off.
//
// layer is the SVG over the board. view is what js/loupe.js lets the test see. pinName(net, pin) and padName(padId) are
// what a pad is called, and sideName(padId) the side it is on. covered() gives the windows over the board.
// Classic script: defines window.PCBTestMarks.
(function(){
 'use strict';
 const HOLD='#15181c',TOUCH='#e3202f',FAIL='#ff3b4e',LOOSE='#ffb020',PASS={green:'#7dff5a',black:'#2fff6e',white:'#00a63c'};
 const TICK='M-5 0l3.5 4 6.5-8',CROSS='M-4-4l8 8m0-8l-8 8';
 const MANY_MARKS=300;           // with more than this in view, they are all drawn close to their pads
 const TAG='800 13px system-ui,"Segoe UI",sans-serif',NAME='600 13px system-ui,"Segoe UI",sans-serif';
 const ANGLES=[25,50,75,105,130,155,205,230,255,285,310,335],LENGTHS=[85,125,175];   // where a probe can point from
 const SVG='http://www.w3.org/2000/svg';
 const draw=(tag,attributes={},...content)=>{const el=document.createElementNS(SVG,tag);for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value);el.append(...content);return el;};

 function create({layer,view,pinName,padName,sideName,covered}){
  const pen=document.createElement('canvas').getContext('2d'),coarse=()=>matchMedia('(pointer:coarse)').matches;
  const wide=(text,font)=>{pen.font=font;return pen.measureText(text).width;};
  const other=id=>view.sideOf(id)!==view.side();
  const padOn=(net,pin)=>{const ids=net.pins.get(pin);return ids.find(id=>!other(id))||ids[0];};
  const text=(x,y,words,colour,anchor='middle')=>draw('text',{x,y,'text-anchor':anchor,fill:colour},words);
  const dashed=(id,look)=>other(id)?{'stroke-dasharray':look}:{};
  // Where a pad is in the board area: {id, round, x, y, w, h}, or null.
  function placer(frame){
   return id=>{const b=view.box(id);return b&&{id,round:b.round,x:(b.x-frame.x)*frame.scale+frame.width/2,y:(b.y-frame.y)*frame.scale+frame.height/2,w:b.width*frame.scale,h:b.height*frame.scale};};
  }

  // --- The two probes ---
  // Each points at its pad, from away from the other one, with a label at its end. Of the places around the pads, the one
  // is taken where the labels cover neither of the two pads, nor each other, and as few of the other pads as possible.
  let placed={key:'',at:''};
  function probes(scene,frame,from,to,others){
   const {net,held,marks,given,moving,asked}=scene,seen=p=>p&&p.x>0&&p.y>0&&p.x<frame.width&&p.y<frame.height;
   const big=coarse(),gap=big?44:30,H=big?40:32,pill=big?64:48;
   const about=(p,tag,colour,buttons,undo)=>{const name=pinName(net,p.pin)+(other(p.id)?` (${sideName(p.id)})`:''),t=wide(tag,TAG);return {p,tag,name,t,w:10+t+8+wide(name,NAME)+10+(buttons?2*gap+4:0)+(undo?pill+6:0),colour,buttons,undo};};
   const list=[...(seen(from)?[about(from,moving?'MOVE TO':given.get(held)?.result==='fail'?'FAILED':'HOLD',HOLD,false,asked===held&&given.has(held))]:[]),...(seen(to)?[about(to,'TOUCH',TOUCH,true,given.has(to.pin))]:[])];
   if(!list.length)return [];
   const covers=(box,p,more)=>Math.max(0,Math.min(box.x+box.w,p.x+p.w/2+more)-Math.max(box.x,p.x-p.w/2-more))*Math.max(0,Math.min(box.y+H,p.y+p.h/2+more)-Math.max(box.y,p.y-p.h/2-more));
   const both=[from,to].filter(Boolean),windows=covered();
   // The cost of each place is a rough count of what is wrong with it. Hiding one of the two pads is the worst.
   const spots=list.map(({p,w})=>ANGLES.flatMap(angle=>LENGTHS.map(length=>{
    const a=angle*Math.PI/180,cx=p.x+Math.cos(a)*(length+(Math.abs(Math.cos(a))>.5?w/2-20:0)),cy=p.y+Math.sin(a)*length;
    const box={x:Math.max(6,Math.min(frame.width-w-6,cx-w/2)),y:Math.max(6,Math.min(frame.height-H-6,cy-H/2)),w};
    // The probe goes from the pad to the closest part of its label.
    const end={x:Math.max(box.x+16,Math.min(box.x+w-16,p.x+Math.cos(a)*length)),y:box.y+H/2},reach=Math.hypot(end.x-p.x,end.y-p.y),rival=both.find(q=>q!==p);
    let cost=length/12+Math.hypot(box.x+w/2-cx,box.y+H/2-cy)/3+(reach<62?400:0);
    for(const q of both)cost+=covers(box,q,8)>0?3000:0;
    for(const q of others)cost+=covers(box,q,2)>0?18:0;
    for(const m of windows)if(box.x<m.x+m.w+4&&m.x<box.x+box.w+4&&box.y<m.y+m.h+4&&m.y<box.y+H+4)cost+=2000;
    if(rival){
     const u=Math.hypot(p.x-rival.x,p.y-rival.y)||1;cost+=(1-((p.x-rival.x)/u*(end.x-p.x)+(p.y-rival.y)/u*(end.y-p.y))/(reach||1))*(u<200?45:12);
     for(let t=.1;t<1;t+=.1){const x=p.x+(end.x-p.x)*t,y=p.y+(end.y-p.y)*t;if(Math.abs(x-rival.x)<rival.w/2+9&&Math.abs(y-rival.y)<rival.h/2+9)cost+=600;}
    }
    return {box,end,cost,at:angle+'/'+length};
   })));
   const key=list.map(({p})=>p.id).join('\n');let best=null;
   for(const a of spots[0])for(const b of spots[1]||[null]){
    let cost=a.cost+(b?b.cost:0);const at=a.at+' '+(b?b.at:'');
    if(b&&a.box.x<b.box.x+b.box.w+6&&b.box.x<a.box.x+a.box.w+6&&a.box.y<b.box.y+H+6&&b.box.y<a.box.y+H+6)cost+=2500;
    if(placed.key===key&&placed.at===at)cost-=40;       // it stays where it is unless another place is much better
    if(!best||cost<best.cost)best={cost,at,found:[a,b]};
   }
   placed={key,at:best.at};
   const drawn=list.map(({p,tag,name,t,w,colour,buttons,undo},i)=>{
    const {box,end}=best.found[i],length=Math.hypot(end.x-p.x,end.y-p.y),turn=Math.atan2(end.y-p.y,end.x-p.x)*180/Math.PI,middle=box.y+H/2;
    const probe=draw('g',{class:'test-probe',transform:`translate(${p.x} ${p.y}) rotate(${turn})`},draw('path',{class:'test-tip',d:'M0 0L9-2.5H32V2.5H9Z'}),draw('path',{class:'test-handle',d:`M28-4l7-4H${length}V8H35l-7-4Z`,fill:colour}),draw('path',{class:'test-grip',d:'M40-7v14M45-7v14M50-7v14'}));
    const label=draw('g',{class:'test-label'+(tag==='MOVE TO'?' is-new':'')},draw('rect',{x:box.x,y:box.y,width:w,height:H,rx:7,fill:colour}),draw('text',{class:'test-tag',x:box.x+10,y:middle+4.5},tag),draw('text',{x:box.x+18+t,y:middle+4.5},name));
    if(buttons)[['pass',TICK,'Pass (P)'],['fail',CROSS,'Fail (X)']].forEach(([result,path,words],n)=>label.append(draw('g',{class:'test-choice is-'+result+(marks.get(p.pin)===result?' is-chosen':''),'data-result':result,transform:`translate(${box.x+w-(undo?pill+6:0)-gap*(1.5-n)-3} ${middle})`},draw('title',{},words),draw('circle',{class:'test-area',r:gap/2}),draw('circle',{class:'test-face',r:big?15:12}),draw('path',{d:path}))));
    if(undo){const high=big?30:22,x=box.x+w-pill-6;label.append(draw('g',{class:'test-choice is-undo','data-undo':p.pin},draw('title',{},'Undo the result of this pad'),draw('rect',{class:'test-area',x:x-3,y:box.y,width:pill+9,height:H}),draw('rect',{class:'test-face',x,y:middle-high/2,width:pill,height:high,rx:5}),draw('text',{x:x+pill/2,y:middle+4.5,'text-anchor':'middle'},'Undo')));}
    return [probe,label];
   });
   return [...drawn.map(([probe])=>probe),...drawn.map(([,label])=>label)];
  }

  // --- The pads ---
  function pads(scene,frame,place){
   const {net,held,next,marks}=scene,green=PASS[view.theme()]||PASS.green,spot=pin=>{const p=place(padOn(net,pin));return p&&{pin,...p};};
   const inside=p=>p&&p.x>-60&&p.y>-60&&p.x<frame.width+60&&p.y<frame.height+60,isDone=pin=>marks.get(pin)==='pass'||marks.get(pin)==='fail';
   const from=spot(held),to=next===null?null:spot(next),done=[...marks.keys()].filter(pin=>pin!==next).map(spot).filter(p=>inside(p)&&!other(p.id));
   const shown=[from,...done,to].filter(Boolean),crowded=done.length>MANY_MARKS,near=p=>shown.reduce((least,q)=>q===p?least:Math.min(least,Math.hypot(p.x-q.x,p.y-q.y)),Infinity),parts=[];
   // Each pad that has a result is filled in. One that failed has a red square with a cross, and one that does not count
   // a question mark.
   const filled=(p,colour)=>draw('rect',{x:p.x-p.w/2,y:p.y-p.h/2,width:p.w,height:p.h,rx:p.round?p.w/2:0,fill:colour});
   const badge=(p,name,least,content)=>draw('g',{class:name,transform:`translate(${p.x} ${p.y}) scale(${Math.max(least,Math.min(30*frame.scale,30))/30})`},draw('rect',{x:-15,y:-15,width:30,height:30,rx:4}),content);
   if(from&&!other(from.id))parts.push(filled(from,HOLD));
   if(to&&!isDone(next)&&!other(to.id))parts.push(filled(to,TOUCH));
   for(const p of [...done,...(to&&isDone(next)&&!other(to.id)?[to]:[])]){
    const mark=marks.get(p.pin);parts.push(filled(p,mark==='pass'?green:'#fff'));
    if(mark==='fail')parts.push(badge(p,'test-cross',14,draw('path',{d:'M-7-7l14 14m0-14l-14 14'})));
    if(mark==='loose')parts.push(badge(p,'test-doubt',16,draw('text',{y:8.5,'text-anchor':'middle'},'?')));
   }
   const ring=(p,colour,kind)=>{
    const isMark=kind==='done',again=kind==='next'&&marks.get(p.pin)==='fail',want=Math.max(isMark?10:15,Math.hypot(p.w,p.h)/2+5);
    // Close to another one, it is drawn along the edge of the pad instead of round it.
    const tight=!again&&(isMark&&crowded||near(p)<want*2+6),bw=p.w+3,bh=p.h+3,r=again?Math.max(want,25):want;
    const shape=(more,look)=>tight?draw('rect',{x:p.x-bw/2-more,y:p.y-bh/2-more,width:bw+2*more,height:bh+2*more,rx:4+more,...look}):draw('circle',{cx:p.x,cy:p.y,r:r+more,...look});
    const line=(stroke,width)=>shape(0,{fill:'none',stroke,'stroke-width':width,...dashed(p.id,'7 5')}),group=draw('g',{class:'test-mark is-'+kind,'data-pin':p.pin});
    if(kind==='next'&&!tight)group.append(shape(4,{class:'test-halo',fill:colour,'fill-opacity':.3,stroke:colour,'stroke-width':7,'stroke-opacity':.6}));
    if(tight&&isMark&&marks.get(p.pin)!=='pass')return group;     // the cross or the question mark says enough
    if(isMark)group.append(line('#000',tight?6:7),line(colour,3.5));else group.append(line('#000',9),line('#fff',tight?4:5),line(colour,2));
    return group;
   };
   parts.push(...done.map(p=>ring(p,{fail:FAIL,loose:LOOSE}[marks.get(p.pin)]||green,'done')),...(from?[ring(from,HOLD,'held')]:[]),...(to?[ring(to,TOUCH,'next')]:[]));
   const others=[...net.pins.keys()].map(pin=>padOn(net,pin)).filter(id=>!other(id)).map(place).filter(Boolean);
   return [...parts,...probes(scene,frame,from,to,others)];
  }
  // The pad of the row of the list that the pointer is over.
  function litPad(id,frame,place){
   const p=place(id);if(!p)return [];
   const r=Math.max(20,Math.hypot(p.w,p.h)/2+6),left=p.x>frame.width/2;
   return [draw('g',{class:'test-lit'},draw('circle',{class:'test-lit-pulse',cx:p.x,cy:p.y,r}),draw('circle',{cx:p.x,cy:p.y,r,...dashed(id,'7 5')}),text(p.x+(left?-1:1)*(r+11),p.y+5,padName(id)+(other(id)?` (${sideName(id)})`:''),'#fff',left?'end':'start'))];
  }

  // scene: the test as js/test-steps.js gives it, with next the pin to touch, moving if the held probe has just moved, and
  // asked, the held pin if its label is to have an Undo button; or null. lit: a pad ID, or null.
  function show(scene,lit){
   layer.style.display=scene||lit?'block':'none';if(!scene&&!lit){layer.replaceChildren();return;}
   const frame=view.frame(),place=placer(frame);
   layer.replaceChildren(...(scene?pads(scene,frame,place):[]),...(lit?litPad(lit,frame,place):[]));
  }
  return {show};
 }
 window.PCBTestMarks=Object.freeze({create});
})();
