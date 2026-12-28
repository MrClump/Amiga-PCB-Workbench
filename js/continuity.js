// The rules for continuity tests (issue #283): what a finished test is saved as, which saved tests still count, and what
// they can turn green. The app measures nothing: a test is a record of what the user tested on a real board.
//
// A test is a record that js/backup-format.js has checked: {id, traceId, name, scope, padIds, result, note, testedAt,
// netFingerprint, imported, withdrawnAt}. It is tied to its pads. The net is worked out from them each time, and
// traceId is only a note of what it was. See "What repair records rely on" in docs/architecture/ARCHITECTURE.md.
//
// A pin is one place to put a probe. A pad on both sides of the board, joined by its hole, is one pin with two pad IDs.
// Vias are not pins. It has no page or storage access, so the rules are checked in Node (docs/testing/continuity_test.js).
// Classic script: defines window.PCBContinuity.
(function(){
 'use strict';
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

  // The net of a pad, or null if it has nothing to test: {id, pins, pinOf, fingerprint}. pins has the pad IDs of each
  // pin, and pinOf the pin of each pad ID.
  function netOf(padId){
   const pad=pads.get(padId);if(!pad?.traceId)return null;
   const id=board.canonicalTraceId(pad.traceId);
   if(!known.has(id)){
    const net=nets.get(id);let made=null;
    if(net){
     const pins=new Map(),pinOf=new Map();
     for(const {key,pad} of net.terminals){if(!pins.has(key))pins.set(key,[]);pins.get(key).push(pad.id);pinOf.set(pad.id,key);}
     made=Object.freeze({id,pins,pinOf,fingerprint:netFingerprint(net)});
    }
    known.set(id,made);
   }
   const net=known.get(id);return net?.pinOf.has(padId)?net:null;
  }
  // The pins of these pads, if they are at least two pins of one net; otherwise null.
  function pinsOf(padIds){
   const net=netOf(padIds[0]);if(!net||!padIds.every(id=>net.pinOf.has(id)))return null;
   const pins=new Set(padIds.map(id=>net.pinOf.get(id)));return pins.size<2?null:{net,pins};
  }

  // --- Saving ---
  // What a guided test is saved as. Every pad was tested back to `start`. The good ones are one pass, or the whole net if
  // that is every pin of it, and each bad one is a failed test of its own. One without a result is in neither list.
  // Returns records without the fields that belong to the save itself: IDs, times and the note.
  function results({start,good=[],bad=[],imported=false}){
   const net=netOf(start);if(!net)return [];
   const from=net.pinOf.get(start),failed=new Map(),passed=new Map();
   for(const [ids,into] of [[bad,failed],[good,passed]])for(const id of ids){const pin=net.pinOf.get(id);if(pin!==undefined&&pin!==from&&!failed.has(pin)&&!into.has(pin))into.set(pin,id);}
   const one=(scope,result,padIds)=>({traceId:net.id,name:null,scope,padIds,result,netFingerprint:net.fingerprint,imported});
   return [...(passed.size?[one(passed.size+1===net.pins.size?'net':'connection','pass',[start,...passed.values()])]:[]),...[...failed.values()].map(id=>one('connection','fail',[start,id]))];
  }

  // --- Which tests count ---
  // What became of each test, in order of time: {test, netId, state, shown}. state is
  //  'withdrawn'  the user took it back;
  //  'retest'     the board's data for the net has changed since, or its pads do not fit the net, as in a file that
  //               someone has edited, so it cannot be relied on;
  //  'pass' or 'fail'.
  // shown says whether it is marked on the board. A withdrawn test and one to retest never are, and change no other test.
  //  - A pass stops counting at a later test of the same pins, and at a later fail that contradicts it: for a whole net
  //    any fail on that net, and otherwise one between two of its pins. Only a new pass brings it back.
  //  - A fail stops counting at a later pass that has both its pins.
  function review(tests){
   const rows=[...tests].sort((a,b)=>a.testedAt<b.testedAt?-1:a.testedAt>b.testedAt?1:0).map(test=>{
    const found=pinsOf(test.padIds),row={test,netId:found?.net.id??null,pins:found?.pins??new Set(),state:test.result,shown:false};
    const fits=found&&found.net.fingerprint===test.netFingerprint&&(test.scope!=='net'||found.pins.size===found.net.pins.size);
    if(test.withdrawnAt)row.state='withdrawn';else if(!fits)row.state='retest';
    return row;
   });
   const later=new Map(),has=(row,pins)=>[...pins].every(pin=>row.pins.has(pin));
   // From the newest to the oldest, so that each test meets those that came after it.
   for(const row of [...rows].reverse()){
    if(row.state!=='pass'&&row.state!=='fail')continue;
    if(!later.has(row.netId))later.set(row.netId,[]);
    const after=later.get(row.netId);
    row.shown=!after.some(next=>next.pins.size===row.pins.size&&has(next,row.pins)||
     (row.state==='fail'?next.state==='pass'&&has(next,row.pins):next.state==='fail'&&(row.test.scope==='net'||has(row,next.pins))));
    after.push(row);
   }
   return rows.map(({pins,...row})=>row);
  }
  const count=rows=>({verified:rows.filter(row=>row.shown&&row.state==='pass').length,failed:rows.filter(row=>row.shown&&row.state==='fail').length,retest:rows.filter(row=>row.state==='retest').length});
  // How things stand on one net, for its line in the connection details.
  function status(rows,netId){
   const own=rows.filter(row=>row.netId===netId&&row.state!=='withdrawn'),passes=own.filter(row=>row.shown&&row.state==='pass');
   return {tested:own.length>0,whole:passes.some(row=>row.test.scope==='net'),part:passes.length>0,failed:own.some(row=>row.shown&&row.state==='fail'),retest:own.some(row=>row.state==='retest')};
  }

  // --- What a pass turns green ---
  // {layers, unsure, gap}. Its pads always do. Of the copper:
  //  - a whole net: all that reaches one of its pads. gap says that the drawing has a break in it.
  //  - otherwise the certain routes between its pads, and only those. unsure has {from, to, why} with two pad IDs for each
  //    part that has none; why is 'loop', 'area' or 'not drawn'.
  // A fail turns nothing green, so this is null for it, and for pads that do not fit the board.
  function verified({scope,padIds,result}){
   const found=result==='pass'?pinsOf(padIds):null;if(!found)return null;
   const {net,pins}=found,whole=scope==='net'&&pins.size===net.pins.size,key=net.id+'\n'+(whole?'':[...pins].join('\n'));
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
  return Object.freeze({netOf,results,review,count,status,verified});
 }
 window.PCBContinuity=Object.freeze({create});
})();
