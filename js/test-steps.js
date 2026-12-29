// The steps of a guided continuity test (issue #283): what the results given so far mean, which pad comes next, and what
// each action makes of them. js/guided-test.js shows it, and js/continuity.js decides what saved tests are worth.
//
// It has no page or storage access and changes nothing that it is given, so it is checked in Node
// (docs/testing/test_steps_test.js). A pin is one place to put a probe: see js/continuity.js.
//
// A test is {net, home, held, given, marks, skipped, next}:
//  home     the pin that every other one is tested back to
//  held     the pin that one probe is kept on: home, or one that has passed, so that it is joined to home
//  given    for each pin with a result, in the order they were given: {result, from}, where from is the pin that was held
//  marks    what each of those results is worth now: 'pass', 'fail', or 'loose' for one that was tested from a pin that is
//           no longer joined to home. It has home too while another pin is held, but never the held one.
//  skipped  the pins that were put off; next: the pin that the user chose to test next, or null
// look is what js/loupe.js knows of the board: {side(), sideOf(padId), box(padId)}.
// Classic script: defines window.PCBTestSteps.
(function(){
 'use strict';
 // The test that the project has. entry is its unsaved results and probe its place of the probes, or null. start is the
 // pad to begin from if there are none.
 function read(net,{entry=null,probe=null,start=null}){
  const pinOf=id=>id===null||id===undefined?undefined:net.pinOf.get(id),home=pinOf(entry?.start??start)??[...net.pins.keys()][0],given=new Map();
  for(const {pad,from,result} of entry?.results||[]){
   const pin=pinOf(pad),back=pinOf(from);if(pin===undefined||back===undefined||pin===home||pin===back)continue;
   given.delete(pin);given.set(pin,{result,from:back});
  }
  const skipped=[...new Set((entry?.skipped||[]).map(pinOf))].filter(pin=>pin!==undefined&&pin!==home&&!given.has(pin));
  return judge({net,home,given,skipped,held:pinOf(probe?.held)??home,next:pinOf(probe?.next)??null});
 }
 // Whether a chain of passes leads from a pin back to home.
 function isJoined({home,given},pin,seen=new Set()){
  if(pin===home)return true;
  const one=given.get(pin);return one?.result==='pass'&&!seen.has(pin)&&isJoined({home,given},one.from,seen.add(pin));
 }
 function judge(test){
  const {home,given}=test,held=isJoined(test,test.held)?test.held:home,marks=new Map();
  for(const [pin,{result,from}] of given)if(pin!==held)marks.set(pin,isJoined(test,result==='fail'?from:pin)?result:'loose');
  if(held!==home)marks.set(home,'pass');
  return {...test,held,marks,skipped:test.skipped.filter(pin=>pin!==held),next:test.next===held?null:test.next};
 }

 // --- Which pad comes next ---
 // The pads of a pin: also of a via, and of a point on another net that a large net is tested from.
 const idsOf=(net,pin)=>net.pins.get(pin)||net.vias?.get(pin)||net.outside?.get(pin);
 const padOn=(net,pin,side,look)=>{const ids=idsOf(net,pin);return ids.find(id=>look.sideOf(id)===side)||ids[0];};
 const reaches=(net,pin,side,look)=>idsOf(net,pin).some(id=>look.sideOf(id)===side);
 // Whether two pins can be reached from one side of the board.
 const together=(net,a,b,look)=>idsOf(net,a).some(id=>reaches(net,b,look.sideOf(id),look));
 const isDone=mark=>mark==='pass'||mark==='fail';
 const far=(a,b)=>a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
 // The pins that need a result, the closest to the held one first: those on its side of the board, then the others. Pins
 // in before, which a saved test already has, go after those, then results that do not count, and the skipped ones last.
 // Pins in first, those of a test that is done again, go before all others.
 function queue(test,look,before=new Set(),first=new Set()){
  const {net,held,marks,skipped}=test,from=padOn(net,held,look.side(),look),side=look.sideOf(from),a=look.box(from);
  return [...net.pins.keys()].filter(pin=>pin!==held&&!isDone(marks.get(pin))).map(pin=>{
   const id=padOn(net,pin,side,look);
   return {pin,order:[skipped.indexOf(pin),marks.has(pin)?1:0,first.has(pin)?0:1,before.has(pin)?1:0,look.sideOf(id)===side?0:1,far(a,look.box(id))]};
  }).sort((a,b)=>{const n=a.order.findIndex((value,i)=>value!==b.order[i]);return n<0?0:a.order[n]-b.order[n];}).map(({pin})=>pin);
 }
 const nextPin=(test,look,before,first)=>test.next??queue(test,look,before,first)[0]??null;

 // --- What the user does. Each gives the test as it is afterwards ---
 const without=(list,pin)=>list.filter(one=>one!==pin);
 function give(test,pin,result){
  const given=new Map(test.given),was=given.get(pin);given.delete(pin);
  // A pin that the held one was tested back through stays where it was, or each would only lead to the other.
  const through=result==='pass'&&was?.result==='pass'&&!isJoined({home:test.home,given},test.held);
  given.set(pin,{result,from:through?was.from:test.held});
  return judge({...test,given,skipped:without(test.skipped,pin),next:null});
 }
 // Takes back the result of a pin and asks for it again. The held probe goes back to where it was for that one, or to
 // home. Results that were tested from this pin stay, but do not count until it passes again.
 function takeBack(test,pin){
  const given=new Map(test.given),was=given.get(pin);if(!was)return test;
  given.delete(pin);return judge({...test,given,held:was.from,next:pin});
 }
 const last=({given})=>[...given.keys()].at(-1);
 const skip=(test,pin)=>judge({...test,skipped:[...without(test.skipped,pin),pin],next:null});
 const choose=(test,pin)=>judge({...test,next:pin});
 // Holds the probe on another pin. Nothing is lost if that one has passed. Otherwise no result says anything about it, so
 // the test begins again from there.
 const canHold=(test,pin)=>test.marks.get(pin)==='pass';
 const hold=(test,pin)=>canHold(test,pin)?judge({...test,held:pin}):judge({...test,home:pin,held:pin,given:new Map(),skipped:without(test.skipped,pin),next:null});
 // The same test from the beginning, back to the same first pad.
 const restart=test=>judge({...test,held:test.home,given:new Map(),skipped:[],next:null});
 // When the next pin cannot be reached from the side that the held probe is on, one on the other side that has passed
 // takes its place: the last one tested if it can, and otherwise the closest to the next pin. Null if there is no need or
 // no such pin.
 function betterHold(test,look,pin){
  const {net,held,marks}=test;if(pin===null||isDone(marks.get(pin))||together(net,held,pin,look))return null;
  const at=one=>look.box(padOn(net,one,look.side(),look)),goal=at(pin),newest=last(test);
  return [...marks].filter(([one,mark])=>mark==='pass'&&together(net,one,pin,look)).map(([one])=>one)
   .sort((a,b)=>(b===newest)-(a===newest)||far(at(a),goal)-far(at(b),goal))[0]??null;
 }

 // --- Saving ---
 // The results as groups for results() in js/continuity.js: {start, good, bad}, in pins. Each fail is back to the pin it
 // was tested from. The passes are one group, back to home. Those that no longer lead there are a group of their own:
 // they are joined to each other, and nothing more is known. restIsGood: every pin without a result has passed too.
 function groups({net,home,given},restIsGood=false){
  const rootOf=(pin,seen=new Set())=>pin!==home&&!seen.has(pin)&&given.get(pin)?.result==='pass'?rootOf(given.get(pin).from,seen.add(pin)):pin;
  const failed=[...given].filter(([,{result}])=>result==='fail'),passed=new Map(),add=(root,pin)=>{if(root!==pin)passed.set(root,[...(passed.get(root)||[]),pin]);};
  if(restIsGood)for(const pin of net.pins.keys()){if(pin!==home&&given.get(pin)?.result!=='fail')add(home,pin);}
  else for(const [pin,{result}] of given)if(result==='pass')add(rootOf(pin),pin);
  return [...failed.map(([pin,{from}])=>({start:from,good:[],bad:[pin]})),...[...passed].map(([start,good])=>({start,good,bad:[]}))];
 }
 // What the project keeps until the test is saved: {entry, probe}, or null for each if there is nothing
 // to keep. place is where the probes are, for as long as the test is open.
 // pad(pin) gives the pad ID to note for a pin.
 function toKeep(test,note,pad){
  const {home,held,given,skipped,next}=test,start=pad(home);
  const entry=given.size||skipped.length||note?{start,results:[...given].map(([pin,{result,from}])=>({pad:pad(pin),from:pad(from),result})),skipped:skipped.map(pad),note}:null;
  const place={net:start,held:held!==home?pad(held):null,next:next!==null?pad(next):null,part:null,input:null,doubt:null,fixed:false};
  return {entry,place,probe:entry&&(place.held||place.next)?place:null};
 }
 window.PCBTestSteps=Object.freeze({read,isJoined,isDone,idsOf,padOn,reaches,together,queue,nextPin,give,takeBack,last,skip,choose,canHold,hold,restart,betterHold,groups,toKeep});
})();
