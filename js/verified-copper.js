// "Show verified" (issue #283): dims the board and shows in bright green all the copper that the project's saved tests
// support, with a red square and a cross on the pads of each failed test. A test whose board data has changed says
// nothing now, so its pads have an amber square, and only while that test is shown by itself. It is only a picture: clicks and the pointer go
// through it to the board, and selected traces are as usual over it.
//
// js/continuity.js says which tests count and what they turn green. Here that becomes groups of SVG shapes for the side in
// view and any that "Show opposite" shows, in the coordinates of the artwork, which js/loupe.js puts in the board however it is drawn. The colours are in
// css/explorer.css and, as they go with the PCB colour, in js/loupe.js.
// Classic script: defines window.PCBVerifiedCopper.
(function(){
 'use strict';
 const SVG_NS='http://www.w3.org/2000/svg';
 const SHOWN='showVerified';      // the preference with the state of the switch
 const THIN=4;                   // narrower tracks are drawn this wide, or they could not be seen on a whole board
 const CROSS=30;                 // the width of the square on a failed pad, in the units of the artwork
 const make=(tag,look,attributes={})=>{const el=document.createElementNS(SVG_NS,tag);el.setAttribute('class',look);for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value);return el;};
 const number=(el,name)=>parseFloat(el.getAttribute(name))||0;

 // rules: js/continuity.js for this board. room: the element over which the count is shown. showAll(): one
 // test is not to be shown by itself any more. view: {sideOf(pad ID), sideOfLayer(layer),
 // side(), ghostSides(), element(ID), middle(ID), holes(), show({under, over, dim})}: what is on the board, in the
 // coordinates of the artwork. ghostSides() are the other sides that "Show opposite" shows. show() takes the groups that go
 // under the holes and over everything.
 // preference: {read(key), keep(key, value)}, where the switch is kept.
 // changed(): the switch was used.
 function create({rules,view,room,showAll,preference,changed}){
  const {make:html,iconButton}=window.PCBWindow,box=html('input'),legend=html('div','verified-legend');
  box.type='checkbox';box.checked=preference.read(SHOWN)!==false;box.id='showVerified';
  const label=html('label','verified-switch',box,html('span','','Show verified'));
  const good=html('span'),bad=html('span'),old=html('span');legend.hidden=true;legend.append(html('span','',html('i','is-verified'),good),html('span','is-failed',html('i','','\u00d7'),bad),html('span','is-old',html('i','is-retest'),old));
  const all=iconButton('x','Show all again',showAll),tools=html('div','verified-tools',legend,all);all.hidden=true;room.append(tools);
  let rows=null,only=null,testing=null,found=null,sides=new Map(),shown='',given=null,marked=[],holes=null;

  // What is verified on the whole board, for each side: tracks by width, the IDs of shapes, and pads. Worked out once for
  // each set of tests, as it is the same from every side.
  function collect(rows){
   const bySide=new Map(),on=side=>{if(!bySide.has(side))bySide.set(side,{tracks:new Map(),shapes:new Set(),pads:new Set()});return bySide.get(side);};
   for(const {test,shown,state} of rows){
    const green=shown&&state==='pass'?rules.verified(test):null;if(!green)continue;
    for(const [layer,{tracks,shapes}] of green.layers){
     const side=view.sideOfLayer(layer);if(!side)continue;const into=on(side);
     for(const {a,b,width} of tracks){const wide=Math.max(width,THIN);if(!into.tracks.has(wide))into.tracks.set(wide,[]);into.tracks.get(wide).push(`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`);}
     for(const id of shapes)into.shapes.add(id);
    }
    for(const id of green.pads){const into=on(view.sideOf(id));into.shapes.add(id);into.pads.add(id);}
   }
   return bySide;
  }
  // A copy of a shape of the board. Round and square ones are returned as path data, so that they can be one path.
  function copy(id,plain,others){
   const el=view.element(id);if(!el)return;
   const tag=el.tagName.toLowerCase();
   if(tag==='circle'){const r=number(el,'r');plain.push(`M${number(el,'cx')-r} ${number(el,'cy')}a${r} ${r} 0 1 1 ${2*r} 0a${r} ${r} 0 1 1 ${-2*r} 0z`);}
   else if(tag==='rect'){const w=number(el,'width'),h=number(el,'height');plain.push(`M${number(el,'x')} ${number(el,'y')}h${w}v${h}h${-w}z`);}
   else if(tag==='path')others.push(make('path',el.classList.contains('zone')?'verified-area':'verified-shape',{d:el.getAttribute('d')}));
  }
  function greenOn(side){
   if(!sides.has(side)){
    const group=make('g','verified-copper'),own=found.get(side);
    if(own){
     const plain=[],others=[];for(const id of own.shapes)copy(id,plain,others);
     for(const [width,lines] of own.tracks)group.append(make('path','verified-track',{d:lines.join(''),'stroke-width':width}));
     group.append(...others);if(plain.length)group.append(make('path','verified-shape',{d:plain.join('')}));
    }
    sides.set(side,group);
   }
   return sides.get(side);
  }
  // The stylesheet also draws the rim of each hole in green, which is most of a small pad, and thins the edge that a
  // selected pad has, so that its green can be seen.
  const place=({x,y})=>Math.round(x)+','+Math.round(y);
  function markPads(side){
   for(const el of marked)el.classList.remove('is-verified');marked=[];if(side===null)return;
   if(!holes)holes=new Map(view.holes().map(id=>[view.middle(id),view.element(id)]).filter(([at])=>at).map(([at,el])=>[place(at),el]));
   for(const id of found.get(side)?.pads||[]){const at=view.middle(id);if(at)marked.push(view.element(id),...(holes.has(place(at))?[holes.get(place(at))]:[]));}
   for(const el of marked)el.classList.add('is-verified');
  }
  // The pads of the failed tests. On a large net the other pad is only where the probe was held, so it has no cross. The
  // net that is being tested has marks of its own.
  function failedOn(side){
   const pads=new Set();
   for(const {test,shown,state,netId,from,pins} of rows){
    if(!shown||state!=='fail'||netId===testing)continue;
    const net=rules.netOf(test.padIds.at(-1));for(const pin of pins)if(!net.large||pin!==from)for(const id of rules.padsAt(net,pin)||[])if(view.sideOf(id)===side)pads.add(id);
   }
   return pads;
  }
  // While the pins of an IC are listed or tested, a failed pad is filled in red, as a verified one is in green.
  function filledOn(side){
   const group=make('g','verified-fails'),plain=[],others=[];for(const id of failedOn(side))copy(id,plain,others);
   group.append(...others);if(plain.length)group.append(make('path','verified-shape',{d:plain.join('')}));return group;
  }
  function crosses(side){
   const group=make('g','verified-fails'),dated=new Set();
   for(const {test,shown,state,netId,from,pins} of rows){
    if(state==='retest'&&only!==null&&netId!==testing){for(const id of netId===null?test.padIds:[...pins].flatMap(pin=>rules.padsAt(rules.netOf(test.padIds.at(-1)),pin)||[]))if(view.sideOf(id)===side)dated.add(id);}
   }
   const square=(look,{x,y})=>make('rect',look,{x:x-CROSS/2,y:y-CROSS/2,width:CROSS,height:CROSS,rx:4});
   for(const id of dated){const at=view.middle(id);if(at)group.append(square('verified-fail is-retest',at));}
   if(!filled)for(const id of failedOn(side)){
    const at=view.middle(id);if(!at)continue;const {x,y}=at,arm=7;
    group.append(square('verified-fail',at),make('path','verified-cross',{d:`M${x-arm} ${y-arm}l${2*arm} ${2*arm}M${x+arm} ${y-arm}l${-2*arm} ${2*arm}`}));
   }
   return group;
  }
  let filled=false;
  function draw(){
   const on=(box.checked||only!==null)&&rows!==null,side=view.side(),others=on?view.ghostSides():[],key=on?[side,testing,only,filled,...others].join('\n'):'';
   if(key===shown&&(found||!on))return;shown=key;
   all.hidden=only===null;if(!on){legend.hidden=true;markPads(null);view.show({under:[],over:[],dim:false});return;}
   if(!found){found=collect(rows);sides=new Map();}
   const {verified,failed}=rules.count(rows);
   good.textContent=only===null?verified+' verified':'One verified test';bad.textContent=only===null?failed+' failed':'One failed test';
   good.parentElement.hidden=only!==null&&!verified;bad.parentElement.hidden=!failed;legend.hidden=false;
   const dated=only===null?null:rows.find(row=>row.state==='retest');old.parentElement.hidden=!dated;old.textContent=dated?.due?'One test to retest':'One test from before the data changed';if(dated)bad.parentElement.hidden=true;
   // The board is dimmed only if there is something to see on it, and never during a test, so that the names can be read.
   // With "Show opposite" on, the other sides are there too, faded as a selected trace is there, and under this one.
   const from=make=>[...others,side].map(key=>{const group=make(key);group.classList.toggle('is-opposite',key!==side);return group;});
   markPads(side);view.show({under:[...from(greenOn),...(filled?from(filledOn):[])],over:from(crosses),dim:verified>0&&testing===null});
  }
  box.addEventListener('change',()=>{preference.keep(SHOWN,box.checked);if(only!==null)showAll();draw();changed();});
  // For the report: what all these tests come to on one side, whatever is on the screen: {tracks, shapes, fails}.
  function picture(rows,side){
   const {tracks,shapes}=collect(rows).get(side)||{tracks:new Map(),shapes:new Set()},fails=new Set();
   for(const {test,shown,state,from,pins} of rows){
    if(!shown||state!=='fail')continue;const net=rules.netOf(test.padIds.at(-1));
    for(const pin of pins)if(!net.large||pin!==from)for(const id of rules.padsAt(net,pin)||[])if(view.sideOf(id)===side)fails.add(id);
   }
   return {tracks,shapes,fails:[...fails].map(view.middle).filter(Boolean)};
  }
  return Object.freeze({
   label,tools,picture,isOn:()=>box.checked,
   fillFailed(on){if(on!==filled){filled=on;draw();}},
   // rows: what review() makes of the project's tests, the same list until they change, or null if no project is open.
   // net: the ID of the net that is being tested, or null. one: the ID of the only test to show, or null for all.
   update(now,net,one=null){
    if(now!==given||one!==only){given=now;only=one;rows=one===null?now:now.filter(row=>row.test.id===one).map(row=>({...row,shown:true}));found=null;shown=null;}
    testing=net;draw();
   },
   // "Show opposite" may have changed.
   sidesChanged:draw,
   // For "Reset all view settings", which also removes what was kept. It is on until the user turns it off.
   reset(){box.checked=true;}
  });
 }
 window.PCBVerifiedCopper=Object.freeze({create});
})();
