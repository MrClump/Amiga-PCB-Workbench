// The pins of an IC and how each one stands (issue #284), worked out from the saved continuity tests of the project. No
// record says it: js/continuity.js has the rules for what a test is worth, and this only asks them about one part. It has
// no page or storage access, so it is checked in Node (docs/testing/ic_pins_test.js).
//
// An IC is a part whose name starts with U, or one that the board's adapter lists in icNames. Two other kinds are treated as
// ICs, by the owner's decision: every Q part, and a D part with three pins or more. Pins are counted and not pads, as a
// through-hole diode has two pads for each of its two pins.
//
// The state of a pin:
//  'none'      nothing to test to: no other part is on its net. It is not counted. joined has the numbers of the pins of
//              this IC that it is joined to
//  'full'      its whole net has passed; or, on ground and the main supplies, which are never tested whole, one pass
//  'part'      a pass to at least one pad on another part. A pass between two pins of the IC says nothing of either
//  'fail'      a test of it failed, and that still counts
//  'retest'    its result is from before the board's data changed. passed says that it was a pass, which is still counted
//  'untested'  none of these
// Classic script: defines window.PCBIcPins.
(function(){
 'use strict';
 const byNumber=(a,b)=>a.localeCompare(b,'en',{numeric:true});
 // "5 (I3)", "pin53 (53)" and "7" as {number, name}. name is '' if it says no more than the number.
 function readPin(text){
  const plain=String(text||'').replace(/^pin(?=\d)/i,'').trim(),[,number,name]=/^(\S+?)\s*\((.*)\)$/.exec(plain)||[null,plain,''];
  return {number,name:name===number?'':name};
 }

 // board: the board's adapter. rules: from js/continuity.js. parts: from js/component-parts.js.
 function create({board,rules,parts}){
  const sideOf=id=>board.manifest?.layerToSide?.[rows.get(id)?.layer]??null;
  const others=new Set(board.icNames||[]),rows=new Map(board.pads.map(pad=>[pad.id,pad])),known=new Map();
  const pinCount=part=>new Set(part.pads.map(id=>readPin(rows.get(id).pinInfo).number||id)).size;
  const isIc=part=>Boolean(part?.pads.length)&&(/^U|^Q\d/.test(part.id)||others.has(part.id)||/^D\d/.test(part.id)&&pinCount(part)>2);
  let list=null,sorted={of:null};
  const all=()=>list||(list=parts.all().filter(isIc).sort((a,b)=>byNumber(a.label,b.label)));

  // What does not change: {number, name, pads, net, pins, supply, others, joined}. pads that share a number are one pin of
  // the IC, even where the board data has them as two places. pins: those places in the net. others: those of other parts.
  // across: every one of those is on the other side of the board from this pin.
  function pinsOf(part){
   if(known.has(part))return known.get(part);
   const own=new Set(part.pads),numbers=new Map();
   for(const id of part.pads){const {pinInfo}=rows.get(id),{number,name}=readPin(pinInfo),key=number||id;if(!numbers.has(key))numbers.set(key,{number,name,pads:[]});numbers.get(key).pads.push(id);}
   const made=[...numbers.values()].map(one=>{
    const net=one.pads.map(rules.netOf).find(Boolean)||null,pins=net?new Set(one.pads.filter(id=>net.pinOf.has(id)).map(id=>net.pinOf.get(id))):new Set();
    return {...one,net,pins,supply:Boolean(net?.large),others:net?new Set([...net.pins].filter(([,ids])=>!ids.some(id=>own.has(id))).map(([pin])=>pin)):new Set()};
   }).sort((a,b)=>byNumber(a.number,b.number));
   for(const one of made){const own=new Set(one.pads.map(sideOf));one.across=!one.supply&&one.others.size>0&&![...one.others].some(pin=>one.net.pins.get(pin).some(id=>own.has(sideOf(id))));}
   for(const one of made)one.joined=one.net&&!one.others.size?made.filter(two=>two!==one&&two.net===one.net).map(two=>two.number):[];
   known.set(part,made);return made;
  }

  // The tests by net, and for each large net how its pins stand, so that a list of every IC is quick to work out.
  function sort(tests){
   if(sorted.of===tests)return sorted;
   const nets=new Map(),due=tests.filter(row=>row.due);
   for(const row of tests)if(row.netId!==null){if(!nets.has(row.netId))nets.set(row.netId,[]);nets.get(row.netId).push(row);}
   return sorted={of:tests,nets,due,marks:new Map()};
  }
  const some=(set,test)=>{for(const one of set)if(test(one))return true;return false;};
  function stateOf(pin,part,tests){
   const {net,pins,others}=pin,{nets,due,marks}=sort(tests);
   if(!others.size)return {state:'none'};
   const own=nets.get(net.id)||[],has=row=>some(pins,one=>row.pins.has(one));
   if(net.large){
    if(own.length&&!marks.has(net.id))marks.set(net.id,rules.standing(net,own).marks);
    const now=[...pins].map(one=>marks.get(net.id)?.get(one)).filter(one=>one?.counts);
    if(now.some(one=>one.result==='fail'))return {state:'fail'};
    // The probe that is held can be anywhere, but for another pin of this IC.
    if(now.length&&own.some(row=>row.state==='pass'&&some(pins,one=>one!==row.from&&row.pins.has(one))&&!rules.padsAt(net,row.from)?.some(id=>part.pads.includes(id))))return {state:'full'};
   }else{
    const shown=own.filter(row=>row.shown&&has(row));
    if(shown.some(row=>row.state==='fail'))return {state:'fail'};
    const passes=shown.filter(row=>row.state==='pass');
    if(passes.some(row=>row.test.scope==='net'))return {state:'full'};
    if(passes.some(row=>some(others,one=>row.pins.has(one))))return {state:'part'};
   }
   // The net may not be what it was when these were made, so only their pads say what they were of.
   const old=due.filter(({test})=>(!net.large||!pin.pads.includes(test.padIds[0]))&&test.padIds.some(id=>pin.pads.includes(id))&&test.padIds.some(id=>!part.pads.includes(id)));
   return old.length?{state:'retest',passed:old.at(-1).test.result==='pass'}:{state:'untested'};
  }

  // An IC with these tests, from review() of js/continuity.js: {pins, total, verified, full, failed, retest, untested}.
  // retest counts only the pins whose old result was not a pass, as the others are among the verified ones.
  function read(part,tests){
   const pins=pinsOf(part).map(pin=>({...pin,passed:false,...stateOf(pin,part,tests)})),n=test=>pins.filter(test).length;
   return {pins,total:n(one=>one.state!=='none'),full:n(one=>one.state==='full'),verified:n(one=>one.state==='full'||one.state==='part'||one.passed),
    failed:n(one=>one.state==='fail'),retest:n(one=>one.state==='retest'&&!one.passed),untested:n(one=>one.state==='untested')};
  }
  // The pads of the pins that have passed or failed: {id, result}.
  const padsOf=({pins})=>pins.flatMap(({state,pads})=>{const result=state==='full'||state==='part'?'pass':state==='fail'?'fail':null;return result?pads.map(id=>({id,result})):[];});
  // The saved tests that were made by testing the pins of this IC one after another. Two parts of a board can have one ID.
  const madeFor=(part,rows)=>rows.map(row=>row.test).filter(test=>test.ic===part.id&&test.padIds.some(id=>part.pads.includes(id)));
  // The other ICs with pins whose result is not the same with other tests: {part, pins}, where pins is how many. before and
  // after: the rows from review() without and with the change, such as clearing the results of this part.
  function othersChanged(part,before,after){
   const states=(one,rows)=>read(one,rows).pins.map(pin=>pin.state),was=all().map(one=>one===part?[]:states(one,before));
   return all().map((one,n)=>({part:one,pins:one===part?0:states(one,after).filter((state,i)=>state!==was[n][i]).length})).filter(one=>one.pins);
  }
  // The ICs that count as tested: {part, info, at}. info is from read(), at is the date of the last test. They are those that
  // were tested like that and have a result, and those where every pin has a result, from whatever tests.
  let done={of:null,all:[]};
  function tested(rows){
   if(done.of===rows)return done.all;
   const touched=new Set(rows.flatMap(row=>row.test.withdrawnAt?[]:row.test.padIds)),found=all().filter(part=>part.pads.some(id=>touched.has(id))).flatMap(part=>{
    const info=read(part,rows),made=madeFor(part,rows),whole=info.total>0&&!info.untested;if(!(info.verified||info.failed||info.retest)||!made.length&&!whole)return [];
    const own=new Set(part.pads),tests=made.length?made:rows.map(row=>row.test).filter(test=>!test.withdrawnAt&&test.padIds.some(id=>own.has(id)));
    return [{part,info,at:tests.map(test=>test.testedAt).sort().at(-1)}];
   });
   done={of:rows,all:found};return found;
  }
  // The pin to test next, or null: ground and supply, then the others in order of number, those
  // that need the other side of the board together at the end, so that it is turned over once. After them come those that were skipped,
  // and last those to test again. skipped: the numbers of the pins that were, in order.
  function next({pins},skipped=[]){
   const order=pin=>[pin.state==='retest'?1:0,skipped.indexOf(pin.number),pin.supply?0:1,pin.across?1:0];
   return pins.filter(one=>one.state==='untested'||one.state==='retest').map((pin,n)=>({pin,order:[...order(pin),n]}))
    .sort((a,b)=>{const at=a.order.findIndex((value,i)=>value!==b.order[i]);return a.order[at]-b.order[at];})[0]?.pin??null;
  }
  return Object.freeze({all,isIc,read,next,padsOf,madeFor,tested,othersChanged});
 }
 window.PCBIcPins=Object.freeze({create,readPin});
})();
