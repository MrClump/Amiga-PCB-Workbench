// The rules for continuity tests (issue #283): what a finished test is saved as, which saved tests still count, and what
// they can turn green. The app measures nothing: a test is a record of what the user tested on a real board.
//
// A test is a record that js/backup-format.js has checked: {id, traceId, name, scope, padIds, result, note, testedAt,
// netFingerprint, withdrawnAt}. It is tied to its pads. The net is worked out from them each time, and
// traceId is only a note of what it was. See "What repair records rely on" in docs/architecture/ARCHITECTURE.md.
//
// A pin is one place to put a probe. A pad on both sides of the board, joined by its hole, is one pin with two pad IDs.
//
// Ground and the main supplies are large nets. They are tested one part at a time, and their vias can be tested too, but
// are not needed for the whole net. What counts there is the newest result of each pin, and a pass only counts while it
// leads back to a root: a point that needs no test. See standing(). It has no page or storage access, so the rules are checked in Node (docs/testing/continuity_test.js).
// Classic script: defines window.PCBContinuity.
(function(){
 'use strict';
 const LARGE=50;                 // a net with more pins than this is tested one part at a time
 // The pieces of copper to draw, for each layer: tracks as {a, b, width}, and the IDs of pads, holes and filled areas.
 // Inner copper that the source stores with an outer side is on the layer HIDDEN, because the app does not show it.
 function toDraw({links,inside,blobs}){
  const layers=new Map(),on=layer=>{if(!layers.has(layer))layers.set(layer,{tracks:[],shapes:[]});return layers.get(layer);};
  for(const {s,t0,t1} of [...links,...inside]){
   const at=t=>[s.a[0]+(s.b[0]-s.a[0])*t,s.a[1]+(s.b[1]-s.a[1])*t];
   on(s.track.layer).tracks.push({a:at(t0),b:at(t1),width:s.track.width});
  }
  for(const {id,layer} of blobs)on(layer).shapes.push(id);
  return layers;
 }

 function create(board){
  const nets=window.PCBCopperPaths.boardNets(board),{certainCopper,wholeNet}=window.PCBCopperPaths,{netFingerprint}=window.PCBNetFingerprint;
  const pads=new Map(board.pads.map(pad=>[pad.id,pad])),known=new Map(),drawn=new Map();

  // The net of a pad, or null if it has nothing to test: {id, pins, pinOf, fingerprint, large, vias, outside, points}.
  // pins has the pad IDs of each pin, and pinOf the pin of each pad ID. The rest is for a large net:
  //  vias     the pad IDs of each via that is not in a pin
  //  outside  the pad IDs of each point on another net that this one is tested from, as on the CD32's audio ground
  //  points   where the board says to start: {pins, verified, from, through}, or null. See board.probePoints
  function netOf(padId){
   const pad=pads.get(padId);if(!pad?.traceId)return null;
   const id=board.canonicalTraceId(pad.traceId);
   if(!known.has(id)){
    const net=nets.get(id);let made=null;
    if(net){
     const pins=new Map(),pinOf=new Map();
     for(const {key,pad} of net.terminals){if(!pins.has(key))pins.set(key,[]);pins.get(key).push(pad.id);pinOf.set(pad.id,key);}
     const large=pins.size>LARGE,vias=new Map(),outside=new Map();let points=null;
     if(large){addVias(net,pins,vias,pinOf);points=pointsOf(id,pinOf,outside);}
     made=Object.freeze({id,pins,pinOf,fingerprint:netFingerprint(net),large,vias,outside,points});
    }
    known.set(id,made);
   }
   const net=known.get(id);return net?.pinOf.has(padId)?net:null;
  }
  // A via has a pad on each side, at the same place. A probe cannot reach those on an inner layer.
  function addVias(net,pins,vias,pinOf){
   const at=new Map(net.terminals.map(({key,at:place,pad})=>[pad.layer+place,key]));
   for(const {at:place,pad} of net.vias){
    if(/^IN\d/.test(pad.layer))continue;
    const pin=pins.has(place)?place:at.get(pad.layer+place);
    if(pin===undefined){if(!vias.has(place))vias.set(place,[]);vias.get(place).push(pad.id);}
    pinOf.set(pad.id,pin??place);
   }
  }
  function pointsOf(id,pinOf,outside){
   const found=(board.probePoints||[]).find(one=>one.net===id);if(!found)return null;
   const pins=new Set();
   for(const pad of found.pads){
    let pin=pinOf.get(pad);
    if(pin===undefined&&found.through){const other=netOf(pad);pin=other?.pinOf.get(pad);if(pin!==undefined)outside.set(pin,padsAt(other,pin));}
    if(pin!==undefined)pins.add(pin);
   }
   return pins.size?{pins:[...pins],verified:found.verified===true,from:found.from||null,through:found.through||null}:null;
  }
  // The pad IDs of a pin, a via or a point outside the net.
  const padsAt=(net,pin)=>net.pins.get(pin)||net.vias.get(pin)||net.outside.get(pin);
  // The pin of a pad that a test starts from, which can be outside the net.
  const startOf=(net,padId)=>net.pinOf.get(padId)??[...net.outside].find(([,ids])=>ids.includes(padId))?.[0];
  // The pins of these pads, if they are at least two pins of one net; otherwise null. Only the first can be outside it.
  function pinsOf(padIds){
   const [first,...others]=padIds,net=netOf(others[0]);if(!net||!others.every(id=>net.pinOf.has(id)))return null;
   const from=startOf(net,first),pins=new Set([from,...others.map(id=>net.pinOf.get(id))]);
   return from===undefined||pins.size<2?null:{net,pins,from};
  }
  const isWhole=(net,pins)=>[...net.pins.keys()].every(pin=>pins.has(pin));

  // --- Saving ---
  // What a guided test is saved as. Every pad was tested back to `start`. The good ones are one pass, or the whole net if
  // that is every pin of it, and each bad one is a failed test of its own. One without a result is in neither list.
  // Returns records without the fields that belong to the save itself: IDs, times and the note. net is needed only if
  // start is outside it.
  function results({net=null,start,good=[],bad=[]}){
   net=net||netOf(start);if(!net)return [];
   const from=startOf(net,start),failed=new Map(),passed=new Map();
   for(const [ids,into] of [[bad,failed],[good,passed]])for(const id of ids){const pin=net.pinOf.get(id);if(pin!==undefined&&pin!==from&&!failed.has(pin)&&!into.has(pin))into.set(pin,id);}
   const one=(scope,result,padIds)=>({traceId:net.id,name:null,scope,padIds,result,netFingerprint:net.fingerprint});
   return [...(passed.size?[one(isWhole(net,new Set([from,...passed.keys()]))?'net':'connection','pass',[start,...passed.values()])]:[]),...[...failed.values()].map(id=>one('connection','fail',[start,id]))];
  }

  // --- Which tests count ---
  // What became of each test, in order of time: {test, netId, state, shown, due, from, pins}. state is
  //  'withdrawn'  the user took it back;
  //  'retest'     the board's data for the net has changed since, or its pads do not fit the net, as in a file that
  //               someone has edited, so it cannot be relied on;
  //  'pass' or 'fail'.
  // due says that a test to 'retest' still is: that its pads have not all been tested again since.
  // shown says whether it is marked on the board. A withdrawn test and one to retest never are, and change no other test.
  //  - A pass stops counting at a later test of the same pins, and at a later fail that contradicts it: for a whole net
  //    any fail on that net, and otherwise one between two of its pins. Only a new pass brings it back.
  //  - A fail stops counting at a later pass that has both its pins.
  //  - On a large net, a test is shown while one of its pins counts by it: see standing().
  function review(tests){
   const rows=[...tests].sort((a,b)=>a.testedAt<b.testedAt?-1:a.testedAt>b.testedAt?1:0).map(test=>{
    const found=pinsOf(test.padIds),row={test,netId:found?.net.id??null,from:found?.from,pins:found?.pins??new Set(),state:test.result,shown:false,due:false};
    const fits=found&&found.net.fingerprint===test.netFingerprint&&(test.scope!=='net'||isWhole(found.net,found.pins));
    if(test.withdrawnAt)row.state='withdrawn';else if(!fits)row.state='retest';
    return row;
   });
   const tested=new Map();                                // for each net, the pins with a result from a later test
   for(const row of [...rows].reverse()){
    if(row.netId===null){row.due=row.state==='retest';continue;}
    if(!tested.has(row.netId))tested.set(row.netId,new Set());
    const since=tested.get(row.netId),own=[...row.pins].filter(pin=>pin!==row.from||!known.get(row.netId).large);
    if(row.state==='retest')row.due=!own.every(pin=>since.has(pin));else if(counts(row))for(const pin of own)since.add(pin);
   }
   const later=new Map(),has=(row,pins)=>[...pins].every(pin=>row.pins.has(pin));
   // From the newest to the oldest, so that each test meets those that came after it.
   for(const row of [...rows].reverse()){
    if(!counts(row)||known.get(row.netId).large)continue;
    if(!later.has(row.netId))later.set(row.netId,[]);
    const after=later.get(row.netId);
    row.shown=!after.some(next=>next.pins.size===row.pins.size&&has(next,row.pins)||
     (row.state==='fail'?next.state==='pass'&&has(next,row.pins):next.state==='fail'&&(row.test.scope==='net'||has(row,next.pins))));
    after.push(row);
   }
   for(const net of new Set(rows.filter(counts).map(row=>known.get(row.netId)).filter(net=>net.large))){
    const {marks}=standing(net,rows),shown=new Set([...marks.values()].filter(one=>one.counts).map(one=>one.test));
    for(const row of rows)if(row.netId===net.id&&shown.has(row.test))row.shown=true;
   }
   return rows;
  }
  const counts=row=>row.state==='pass'||row.state==='fail';

  // How each pin of a large net stands, from what review() returns and then the results that are not saved yet, the
  // newest last: {pin, from, result}, where from is the pin that was held. Returns {marks, roots, sure}:
  //  marks  the newest result of each pin: {result, counts, from, at, test}. at and test are null if it is not saved
  //  roots  the pins that need no test, because the board or the user says so
  //  sure   the pins to rely on: the roots, and those that lead back to one by passes
  // options: input, the pin that the user says the supply comes in at, in place of the board's; and doubt, a pin that is
  // to be tested again before it is relied on.
  //  - A verified point is a root until it fails. A power input is always one.
  //  - A pass counts while any pin that it passed from since it last failed is sure. So when a pin fails, all that was
  //    tested only from it stops counting, until that pin passes again.
  //  - A saved fail counts until a later pass, whatever became of the pin it was tested from: a fault is not hidden. One
  //    that is not saved counts only while that pin is sure.
  function standing(net,rows,unsaved=[],{input=null,doubt=null}={}){
   const marks=new Map(),add=(pin,from,result,at,test)=>{
    const was=marks.get(pin);marks.set(pin,{result,from,at,test,links:result==='pass'?new Set([...(was?.links||[]),from]):new Set()});
   };
   for(const row of rows)if(row.netId===net.id&&counts(row))for(const pin of row.pins)if(pin!==row.from)add(pin,row.from,row.state,row.test.testedAt,row.test);
   for(const {pin,from,result} of unsaved)add(pin,from,result,null,null);
   const bad=pin=>(net.outside.has(pin)?newest(rows,pin):marks.get(pin)?.result)==='fail';
   const roots=new Set(input!==null?[input]:net.points?net.points.pins.filter(pin=>!net.points.verified||!bad(pin)&&pin!==doubt):[]);
   const sure=new Set(roots),passes=[...marks].filter(([pin,one])=>one.result==='pass'&&pin!==doubt);
   for(let more=true;more;){more=false;for(const [pin,{links}] of passes)if(!sure.has(pin)&&[...links].some(from=>sure.has(from))){sure.add(pin);more=true;}}
   for(const [pin,one] of marks){one.counts=one.result==='pass'?sure.has(pin):one.at!==null||sure.has(one.from);delete one.links;}
   return {marks,roots,sure};
  }
  // The newest saved result of a pin, on whichever net it is.
  const newest=(rows,pin)=>rows.filter(row=>counts(row)&&row.from!==pin&&row.pins.has(pin)).at(-1)?.state;

  const count=rows=>({verified:rows.filter(row=>row.shown&&row.state==='pass').length,failed:rows.filter(row=>row.shown&&row.state==='fail').length,retest:rows.filter(row=>row.due).length});
  // How things stand on one net, for its line in the connection details.
  function status(rows,netId){
   const own=rows.filter(row=>row.netId===netId&&row.state!=='withdrawn'),passes=own.filter(row=>row.shown&&row.state==='pass');
   const net=own.length?known.get(netId):null,sure=net?.large?standing(net,rows).sure:null;
   return {tested:own.length>0,whole:sure?isWhole(net,sure):passes.some(row=>row.test.scope==='net'),part:passes.length>0,failed:own.some(row=>row.shown&&row.state==='fail'),retest:own.some(row=>row.due)};
  }

  // What the saved tests say of one net in a word: 'fail', 'retest' or 'pass', the first of these that any of its tests
  // is, or null if it has none that counts.
  function resultOf(rows,netId){
   const own=rows.filter(row=>row.netId===netId&&row.state!=='withdrawn'),is=state=>own.some(row=>row.shown&&row.state===state);
   return is('fail')?'fail':own.some(row=>row.due)?'retest':is('pass')?'pass':null;
  }

  // --- What a pass turns green ---
  // {layers, unsure, gap}. Its pads always do. Of the copper:
  //  - a whole net: all that reaches one of its pads. gap says that the drawing has a break in it.
  //  - otherwise the certain routes between its pads, and only those. unsure has {from, to, why} with two pad IDs for each
  //    part that has none; why is 'loop', 'area' or 'not drawn'.
  // On a large net only the pads are green, because no route there is certain.
  // A fail turns nothing green, so this is null for it, and for pads that do not fit the board.
  function verified({scope,padIds,result}){
   const found=result==='pass'?pinsOf(padIds):null;if(!found)return null;
   const {net,pins}=found,whole=scope==='net'&&isWhole(net,pins),key=net.id+'\n'+(whole?'':[...pins].join('\n'));
   if(net.large)return {layers:new Map(),unsure:[],gap:false,pads:[...pins].filter(pin=>!net.outside.has(pin)).flatMap(pin=>padsAt(net,pin))};
   if(!drawn.has(key)){
    const graph=nets.graph(net.id);
    if(whole){const copper=wholeNet(graph);drawn.set(key,{layers:toDraw(copper),unsure:[],gap:copper.pieces>1});}
    else{
     const copper=certainCopper(graph,[...pins]),padOf=pin=>padIds.find(id=>net.pinOf.get(id)===pin);
     drawn.set(key,{layers:toDraw(copper),unsure:copper.unsure.map(({from,to,why})=>({from:padOf(from),to:padOf(to),why})),gap:false});
    }
   }
   // Both sides of a pin are marked, whichever of them was touched.
   return {...drawn.get(key),pads:[...pins].flatMap(pin=>net.pins.get(pin))};
  }
  // All that is drawn of a net, for its map: {layers, areas}, with the outlines of each filled area. For a large net this
  // is every track, because finding those that reach one of its pads takes too long there.
  function copper({id,large}){
   const net=nets.get(id),areas=net.blobs.filter(one=>one.area&&one.rings&&one.layer!=='HIDDEN').map(one=>one.rings);
   if(!large)return {layers:toDraw(wholeNet(nets.graph(id))),areas};
   const layers=new Map();
   for(const {layer,lines} of net.tracks){if(!layers.has(layer))layers.set(layer,{tracks:[],shapes:[]});for(const line of lines)for(let i=1;i<line.length;i++)layers.get(layer).tracks.push({a:line[i-1],b:line[i]});}
   return {layers,areas};
  }
  return Object.freeze({netOf,padsAt,startOf,copper,results,review,standing,count,status,resultOf,verified});
 }
 window.PCBContinuity=Object.freeze({create});
})();
