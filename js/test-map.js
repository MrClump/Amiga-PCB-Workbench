// The map of the net in a guided continuity test (issue #283): the whole net and nothing else, the way round that the
// board is shown. All of it starts red. Copper turns green by the same rule as on the board: only a route that is
// certain, and all of it once every pad has passed. js/continuity.js has that rule.
//
// view is what js/loupe.js lets the test see, and rules comes from js/continuity.js.
// Classic script: defines window.PCBTestMap.
(function(){
 'use strict';
 const SVG='http://www.w3.org/2000/svg',EDGE=14,DENSE=60,CELL=3;       // CELL: how finely the copper is shared out between parts, in pixels
 const draw=(tag,attributes={},...content)=>{const el=document.createElementNS(SVG,tag);for(const [name,value] of Object.entries(attributes))el.setAttribute(name,value);el.append(...content);return el;};

 function create({view,rules}){
  const el=draw('svg',{id:'testMap',class:'test-map',role:'img'});let base={key:null};
  // What stays the same during a test: the copper, and how the board's places become places on the map.
  function baseOf(net,room){
   const key=[net.id,view.side(),room.width,room.height,room.clear].join('\n');if(base.key===key)return base;
   const at=([x,y])=>{const p=view.shown({x,y,width:0,height:0});return [p.x,p.y];},{layers,areas}=rules.copper(net);
   const lines=copper=>[...copper].filter(([layer])=>layer!=='HIDDEN').flatMap(([,{tracks}])=>tracks.map(({a,b})=>[at(a),at(b)]));
   const rings=areas.map(area=>area.map(ring=>ring.map(at))),all=lines(layers);
   const spots=new Map([...net.pins,...net.vias].map(([pin,ids])=>[pin,view.box(ids.find(id=>view.sideOf(id)===view.side())||ids[0])]).filter(([,box])=>box));
   let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity;const grow=(x,y)=>{x0=Math.min(x0,x);x1=Math.max(x1,x);y0=Math.min(y0,y);y1=Math.max(y1,y);};
   for(const line of all)for(const p of line)grow(...p);for(const area of rings)for(const ring of area)for(const p of ring)grow(...p);
   for(const p of spots.values()){grow(p.x-p.width/2,p.y-p.height/2);grow(p.x+p.width/2,p.y+p.height/2);}
   const w=Math.max(x1-x0,1),h=Math.max(y1-y0,1),width=room.width-room.clear,scale=Math.min((width-EDGE*2)/w,(room.height-EDGE*2)/h),height=Math.round(Math.max(56,h*scale+EDGE*2));
   const put=([x,y])=>[((x-(x0+x1)/2)*scale+width/2).toFixed(1),((y-(y0+y1)/2)*scale+height/2).toFixed(1)].join(' ');
   const path=parts=>[...new Set(parts.map(([a,b])=>'M'+put(a)+'L'+put(b)))].join('');
   return base={key,width:room.width,height,scale,put,spots,route:copper=>path(lines(copper)),lines:path(all),areas:rings.map(area=>area.map(ring=>'M'+ring.map(put).join('L')+'Z').join('')).join('')};
  }
  // The two parts that are closest to each small square of the map, by their pads on the net: rows of {x, w, y, one, two},
  // where one and two are pins of the two parts, and squares side by side with the same two are one entry.
  function neighbours(m,net,partOf){
   if(m.neighbours)return m.neighbours;
   const spots=[...m.spots].filter(([pin])=>net.pins.has(pin)).map(([pin,p])=>{const [x,y]=m.put([p.x,p.y]).split(' ').map(Number);return {pin,x,y,part:partOf(pin)};}),all=[];
   for(let y=0;y<m.height;y+=CELL){
    let last=null;
    for(let x=0;x<m.width;x+=CELL){
     let one=null,two=null,least=Infinity,second=Infinity;
     for(const spot of spots){
      const away=(spot.x-x-CELL/2)**2+(spot.y-y-CELL/2)**2;
      if(away<least){if(one&&one.part!==spot.part){two=one;second=least;}one=spot;least=away;}
      else if(away<second&&spot.part!==one.part){two=spot;second=away;}
     }
     if(!two)continue;
     if(last?.one===one.pin&&last.two===two.pin)last.w+=CELL;else all.push(last={x,w:CELL,y,one:one.pin,two:two.pin});
    }
   }
   return m.neighbours=all;
  }
  // sparse: only the pads that have been tested are drawn, and no route, as ground and a main supply have hundreds of pads.
  // between: {good, partOf} on ground, or null. Copper is green there where the two closest parts have both passed: good
  // says whether a pin has. It is a picture of how far the testing has come, and does not say which copper joins them: a
  // ground is mostly filled areas, and often goes through planes that the board data does not have.
  // room: {width, height, clear}, with clear the width to leave for the button. next: the pin to touch, or null.
  // marks: what each pin is worth, with home and the held one. groups: {pins, joined} for each set of pins that passes
  // join, where joined says whether they lead to the first pad. Returns whether the map needs its note: on
  // ground, whether there is copper in green, and otherwise whether part of the green has no certain route.
  function show({net,held,next,marks,groups,room,sparse=false,between=null}){
   const m=baseOf(net,room),total=net.pins.size,dense=total>DENSE,parts=[],whole=groups.some(one=>one.joined&&one.pins.length===total);let unsure=false,joined=false;
   const line=(d,name)=>{if(d)parts.push(draw('path',{d,class:name}));};
   if(m.areas)parts.push(draw('path',{d:m.areas,class:'map-area'+(whole?' is-pass':''),'fill-rule':'evenodd'}));
   line(m.lines,'map-line');
   if(between){
    const squares=neighbours(m,net,between.partOf).filter(({one,two})=>between.good(one)&&between.good(two)).map(({x,y,w})=>`M${x} ${y}h${w}v${CELL}h${-w}z`).join('');
    if(squares){
     joined=true;const part=draw('g',{class:'map-between','clip-path':'url(#testMapBetween)'});
     if(m.areas)part.append(draw('path',{d:m.areas,class:'map-area is-pass','fill-rule':'evenodd'}));if(m.lines)part.append(draw('path',{d:m.lines,class:'map-line is-pass'}));
     parts.push(draw('clipPath',{id:'testMapBetween'},draw('path',{d:squares})),part);
    }
   }
   for(const {pins,joined:home} of [...groups].sort((a,b)=>a.joined-b.joined)){
    const copper=rules.verified({scope:pins.length===total?'net':'connection',result:'pass',padIds:pins.map(pin=>net.pins.get(pin)[0])});if(!copper)continue;
    line(m.route(copper.layers),'map-line '+(home?'is-pass':'is-loose'));if(copper.unsure.length)unsure=true;
   }
   // What matters most is drawn last, so that nothing covers it.
   const rank={pass:1,loose:2,fail:3},order=[...m.spots].filter(([pin])=>!sparse&&net.pins.has(pin)||marks.has(pin)||pin===held||pin===next).map(([pin,p])=>({pin,p,rank:pin===held||pin===next?9:rank[marks.get(pin)]||0})).sort((a,b)=>a.rank-b.rank);
   for(const {pin,p} of order){
    const [x,y]=m.put([p.x,p.y]).split(' ').map(Number),least=dense?4:9,w=Math.max(least,p.width*m.scale),h=Math.max(least,p.height*m.scale),mark=marks.get(pin);
    const shape=(more,name)=>draw('rect',{x:x-w/2-more,y:y-h/2-more,width:w+more*2,height:h+more*2,rx:p.round?h/2+more:1.5,class:name});
    if(pin===held)parts.push(shape(4.5,'map-ring is-held'));else if(pin===next)parts.push(shape(4.5,'map-ring is-next'));
    parts.push(shape(0,'map-pad'+(mark?' is-'+mark:'')));
    if(mark==='fail'){const c=dense?2.5:4;parts.push(draw('path',{d:`M${x-c} ${y-c}L${x+c} ${y+c}M${x+c} ${y-c}L${x-c} ${y+c}`,class:'map-cross'}));}
   }
   el.setAttribute('viewBox',`0 0 ${m.width} ${m.height}`);el.style.aspectRatio=m.width+'/'+m.height;el.classList.toggle('is-dense',dense);el.classList.toggle('is-sparse',sparse);el.replaceChildren(...parts);
   const n=want=>[...marks.values()].filter(mark=>mark===want).length;
   el.setAttribute('aria-label',`Map of the net: ${sparse?window.PCBWindow.count(n('pass'),'pad')+' checked':`${n('pass')} of ${window.PCBWindow.count(total,'pad')} green`}${n('fail')?`, ${n('fail')} failed`:''}${n('loose')?`, ${n('loose')} ${sparse?'not counted':'not joined'}`:''}`);
   return between?joined:unsure&&!whole;
  }
  return {el,show};
 }
 window.PCBTestMap=Object.freeze({create});
})();
