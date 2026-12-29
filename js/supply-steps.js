// The steps of a guided continuity test on ground or a main supply (issue #283). These nets have hundreds of pads, so they
// are tested one part at a time, from a pad that is known to be good. js/continuity.js has the rules for that: see
// standing(). This has the same functions as js/test-steps.js, for js/guided-test.js to use in the same way.
//
// It has no page or storage access and changes nothing that it is given, so it is checked in Node
// (docs/testing/supply_steps_test.js).
//
// A test is as in js/test-steps.js: {net, home, held, given, marks, skipped, next}. Here home is where the supply comes
// in, or null for ground, which has its verified points instead. It also has:
//  part      the part whose pads are being tested, by its key: see partsOf(). Or null
//  proved    whether the held pad can be relied on. If not, it is tested first, against base
//  base      the pad to test the held one against: where the supply comes in, or the closest verified point. Or null
//  failed    whether the held pad has just failed that test
//  roots, sure   as standing() gives them
//  verified  the pads that the probe can be moved to with nothing to test, the closest to the part first
//  past      for each pad with a saved result that counts, 'pass' or 'fail'. Empty while the held pad is not proved
//  again     the pads whose saved result is put aside, because the user is testing them again
//  input     where the user says that it comes in, or null; doubt: a pad to test again before it is relied on, or null
//  fixed     whether the user chose the held pad for the next part, so that the test does not move it
// Classic script: defines window.PCBSupplySteps.
(function(){
 'use strict';
 const SUGGESTED=6;              // of this many pads close to the part, the largest is suggested to hold
 // board: the board's adapter. rules: from js/continuity.js. look: what js/loupe.js knows of the board: {side(),
 // sideOf(padId), box(padId)}.
 function create({board,rules,look}){
  const S=window.PCBTestSteps,rows=new Map(board.pads.map(pad=>[pad.id,pad])),known=new Map(),padsAt=rules.padsAt;
  const rowOf=(net,pin)=>rows.get(padsAt(net,pin)[0]),far=(a,b)=>a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;

  // --- Parts ---
  // {partOf, parts}: the key of each pin's part, and for each key {name, pins, alone}. A component is a part, and so is each
  // via. Pads that share a name and have no pin number, as mounting holes can, are a part each. alone: it is one of those.
  function partsOf(net){
   if(known.has(net.id))return known.get(net.id);
   const partOf=new Map(),parts=new Map(),named=new Map(),used=new Map();
   for(const pin of net.pins.keys()){const {name}=rowOf(net,pin);if(!named.has(name))named.set(name,[]);named.get(name).push(pin);}
   const add=(key,name,pins,alone)=>{parts.set(key,{name,pins,alone});for(const pin of pins)partOf.set(pin,key);};
   const own=name=>{const n=(used.get(name)||0)+1;used.set(name,n);return n>1?`${name} (${n})`:name;};
   for(const [name,pins] of named){
    if(pins.length>1&&pins.every(pin=>!rowOf(net,pin).pinInfo))for(const pin of pins)add(pin,own(name),[pin],true);
    else add('part:'+name,name,pins,false);
   }
   // A via is called after the closest part, with its number if the board data has one.
   const spots=[...net.pins.keys()].map(pin=>({name:rowOf(net,pin).name,box:look.box(net.pins.get(pin)[0])})).filter(one=>one.box);
   for(const [pin,ids] of net.vias){
    const box=look.box(ids[0]),{value}=rows.get(ids[0]);let near=null,least=Infinity;
    if(box)for(const one of spots){const away=far(one.box,box);if(away<least){least=away;near=one.name;}}
    add(pin,own((pin.includes(',')?'Via':'Copper pad')+(/^#\w/.test(value||'')?' '+value:'')+(near?' by '+near:'')),[pin],true);
   }
   const made={partOf,parts};known.set(net.id,made);return made;
  }
  const partOf=(net,pin)=>partsOf(net).partOf.get(pin)??null;
  const partName=(net,key)=>partsOf(net).parts.get(key)?.name??null;
  // The name of a pad that is called something else than its own record says, or null.
  function ownName(net,pin){const key=partOf(net,pin),part=key&&partsOf(net).parts.get(key);return part?.alone?part.name:null;}

  // --- Pads to hold ---
  const easy=(net,pin)=>board.easyToHold?.(rowOf(net,pin))??false;
  // A verified point can always be held. Of the others, a via or a bead only once it has passed.
  const canRest=({net,roots,sure,home},pin)=>pin!==home&&(roots.has(pin)||easy(net,pin)===true||Boolean(easy(net,pin))&&sure.has(pin));
  // Whether the app only ever says to hold one of the board's own points, as it does on ground. Pads that pass are not added
  // to them, so that the probe stays where it is. The user can still pick another pad.
  const keepsToPoints=({net,input})=>Boolean(net.points?.verified)&&input===null;
  // Some pins in order: those that can be reached from the side that the part is on, then the closest. Never one of its own.
  function closest(net,part,pins){
   const own=part===null?[]:partsOf(net).parts.get(part)?.pins||[],boxes=own.map(pin=>look.box(padsAt(net,pin)[0])).filter(Boolean),sides=new Set(own.flatMap(pin=>padsAt(net,pin).map(look.sideOf)));
   const middle=boxes.length?{x:boxes.reduce((n,b)=>n+b.x,0)/boxes.length,y:boxes.reduce((n,b)=>n+b.y,0)/boxes.length}:null;
   return pins.filter(pin=>part===null||partOf(net,pin)!==part).map(pin=>{
    const ids=padsAt(net,pin),box=look.box(ids[0]);
    return {pin,away:sides.size&&!ids.some(id=>sides.has(look.sideOf(id)))?1:0,far:far(middle,box),size:box?box.width*box.height:0};
   }).sort((a,b)=>a.away-b.away||a.far-b.far);
  }
  // Pads that are not verified, but are worth holding: close to the part, and large. One that failed is among them, so that
  // the list of pads to hold shows it.
  function suggest(test){
   if(keepsToPoints(test))return [];
   const {net,part,home}=test,free=[...net.pins.keys()].filter(pin=>pin!==home&&easy(net,pin)===true);
   return closest(net,part,free).slice(0,SUGGESTED).sort((a,b)=>a.away-b.away||b.size-a.size).map(one=>one.pin);
  }
  const verifiedFor=test=>closest(test.net,test.part,[...test.sure].filter(pin=>keepsToPoints(test)?test.roots.has(pin):canRest(test,pin))).map(one=>one.pin);
  function pick(test){
   const usable=pin=>pin!==test.home&&test.newest.get(pin)?.result!=='fail',pins=[...test.net.pins.keys()];
   return test.verified[0]??suggest(test).find(usable)??pins.find(pin=>easy(test.net,pin)===true&&usable(pin))??pins.find(usable)??pins[0];
  }

  // --- The test ---
  // entry, probe: what the project has of it, or null. rows: what review() makes of the saved tests. start: the pad that
  // is selected, or null.
  function read(net,{entry=null,probe=null,start=null,saved=[],again=new Set()}){
   const own=id=>id===null||id===undefined?undefined:net.pinOf.get(id),given=new Map();
   for(const {pad,from,result} of entry?.results||[]){const pin=own(pad),back=rules.startOf(net,from);if(pin===undefined||back===undefined||pin===back)continue;given.delete(pin);given.set(pin,{result,from:back});}
   const part=own(probe?.part)??own(start),input=own(probe?.input),skipped=[...new Set((entry?.skipped||[]).map(own))].filter(pin=>pin!==undefined&&!given.has(pin));
   const held=probe?.held&&(probe.part||probe.fixed)?rules.startOf(net,probe.held):undefined;
   return judge({net,given,skipped,saved,again,part:part===undefined?null:partOf(net,part),input:input??null,doubt:own(probe?.doubt)??null,fixed:probe?.fixed===true,held:held??null,next:own(probe?.next)??null});
  }
  function judge(test){
   const {net,given,saved,again,input,doubt}=test,{marks:newest,roots,sure}=rules.standing(net,saved,[...given].map(([pin,one])=>({pin,...one})),{input,doubt});
   const home=input??(net.points&&!net.points.verified?net.points.pins[0]:null),now={...test,home,newest,roots,sure};
   now.verified=verifiedFor(now);
   // A point outside the net can only be held while it is verified: there is no test here that could prove it.
   if(now.held===null||net.outside.has(now.held)&&!sure.has(now.held))now.held=pick(now);
   const {held}=now;now.proved=sure.has(held);now.failed=!now.proved&&given.get(held)?.result==='fail';
   now.base=now.proved?null:home??closest(net,partOf(net,held),[...roots].filter(pin=>pin!==held))[0]?.pin??null;
   now.marks=new Map([...given].filter(([pin])=>pin!==held).map(([pin,{result}])=>[pin,newest.get(pin).counts?result:'loose']));
   now.past=new Map(now.proved?[...newest].filter(([pin,one])=>one.counts&&pin!==held&&!given.has(pin)&&!again.has(pin)).map(([pin,{result}])=>[pin,result]):[]);
   now.skipped=test.skipped.filter(pin=>pin!==held);if(now.next===held||now.next===home)now.next=null;
   return now;
  }
  const isDone=mark=>mark==='pass'||mark==='fail';
  const pinsOf=({net,part,held,home})=>part===null?[]:partsOf(net).parts.get(part).pins.filter(pin=>pin!==held&&pin!==home);

  // --- Which pad comes next ---
  function queue(test){
   const {net,held,marks,past,skipped}=test,from=S.padOn(net,held,look.side(),look),side=look.sideOf(from),a=look.box(from);
   return pinsOf(test).filter(pin=>!past.has(pin)&&!isDone(marks.get(pin))).map(pin=>{
    const id=S.padOn(net,pin,side,look);return {pin,order:[skipped.indexOf(pin),marks.has(pin)?1:0,look.sideOf(id)===side?0:1,far(a,look.box(id))]};
   }).sort((a,b)=>{const n=a.order.findIndex((value,i)=>value!==b.order[i]);return n<0?0:a.order[n]-b.order[n];}).map(({pin})=>pin);
  }
  // The pad that the user went to, if a saved test already has its result: that is shown first.
  const seen=({proved,next,past})=>proved&&next!==null&&past.has(next)?next:null;
  function nextPin(test){
   if(!test.proved)return test.failed?null:test.base;
   return seen(test)!==null?null:test.next??queue(test)[0]??null;
  }

  // --- What the user does ---
  const without=(list,pin)=>list.filter(one=>one!==pin);
  // While the held pad is not proved, the result is its own, whichever of the two the probes touch.
  function give(test,pin,result){
   const {proved,held,base}=test,at=proved?pin:held,given=new Map(test.given);given.delete(at);given.set(at,{result,from:proved?held:base});
   return judge({...test,given,skipped:without(test.skipped,at),next:proved?null:test.next,doubt:test.doubt===at?null:test.doubt});
  }
  // Goes to another part, with the probe on the closest verified point to it, or where the user has just put it.
  function toPart(test,part,next=null){
   if(part===test.part)return judge({...test,next});
   const stays=test.fixed&&canRest(test,test.held);
   return judge({...test,part,next,held:stays?test.held:null,fixed:stays&&part===partOf(test.net,test.held)});
  }
  const choose=(test,pin)=>toPart(test,partOf(test.net,pin),pin);
  // Takes back a result and asks for that pad again. The probe goes back to where it was for it, if that is still good.
  function takeBack(test,pin){
   const given=new Map(test.given),was=given.get(pin);if(!was)return test;
   given.delete(pin);if(pin===test.held)return judge({...test,given});
   const now=judge({...test,given,part:partOf(test.net,pin),next:pin,held:was.from,fixed:false});
   return now.proved?now:judge({...now,held:null});
  }
  const skip=(test,pin)=>judge({...test,skipped:[...without(test.skipped,pin),pin],next:null});
  // Whether a click on a pad moves the probe to it, instead of testing it. Not on ground, where the closest point is held.
  const canHold=(test,pin)=>!keepsToPoints(test)&&pin!==test.held&&pin!==nextPin(test)&&test.verified.includes(pin);
  // The pad to touch stays the same one: a pad closer to the new place does not take its turn.
  const hold=(test,pin,fixed=false)=>judge({...test,held:pin,fixed,next:test.proved?test.next??nextPin(test):test.next});
  // Asks for the held pad to be tested again, as the probe on it may have slipped.
  const checkHeld=test=>test.given.has(test.held)?takeBack(test,test.held):judge({...test,doubt:test.held});
  const setInput=(test,pin)=>judge({...test,input:pin,held:test.held===pin?null:test.held});
  const testAgain=(test,pins)=>judge({...test,again:new Set([...test.again,...pins]),next:pins.length===1?pins[0]:null});
  // The same test from the beginning: the part that its first result was for. What a saved test says of those pads is put aside.
  function restart(test){
   const {given,held}=test,pins=[...given.keys()],first=pins.find(pin=>pin!==held);
   const now={...test,given:new Map(),skipped:[],next:null,doubt:null,again:new Set([...test.again,...pins])};
   return toPart(now,first===undefined?test.part:partOf(test.net,first));
  }
  // Opens the test for the pad that is selected, or null. A test that was part done goes on where it was, unless that pad
  // still needs its result. result: show a result that the pad already has, instead of testing the part again.
  function begin(test,pin,result=false){
   const to=pin!==null&&!test.given.has(pin)&&pin!==test.held&&pin!==test.home?choose(test,pin):test;
   if(result||test.given.size)return to;
   const own=pinsOf(to);return own.length&&own.every(one=>to.past.has(one))?{...testAgain(to,own),next:to.next}:to.next!==null&&to.past.has(to.next)?judge({...to,next:null}):to;
  }
  const last=({given})=>[...given.keys()].at(-1);

  // --- Saving ---
  // Only the results that count. Each part is a test of its own, so that a later fail on one says nothing of the others.
  // waiting: how many do not count yet, but would once the pad they were tested from passes. The held pad is still to be
  // tested then, whatever a saved test says of it.
  function groups({net,given,newest}){
   const failed=[],passed=new Map();
   for(const [pin,{result,from}] of given){
    if(!newest.get(pin).counts)continue;
    if(result==='fail'){failed.push({start:from,good:[],bad:[pin]});continue;}
    const key=from+'\n'+partOf(net,pin);if(!passed.has(key))passed.set(key,{start:from,good:[],bad:[]});passed.get(key).good.push(pin);
   }
   return [...failed,...passed.values()];
  }
  function waiting({given,newest,held,proved,failed}){
   const canPass=pin=>pin===held&&!proved?!failed:newest.get(pin)?.result!=='fail';
   return [...given].filter(([pin,{from}])=>pin!==held&&!newest.get(pin).counts&&canPass(from)).length;
  }
  // As in js/test-steps.js. Where the supply comes in, and a pad to test again, are kept without any result too.
  function toKeep(test,note,pad){
   const {net,given,skipped,held,next,input,doubt,fixed,part}=test,start=pad([...net.pins.keys()][0]),own=pin=>pin===null?null:pad(pin);
   const entry=given.size||skipped.length||note?{start,results:[...given].map(([pin,{result,from}])=>({pad:pad(pin),from:pad(from),result})),skipped:skipped.map(pad),note}:null;
   const place={net:start,held:own(held),next:own(next),part:part===null?null:pad(partsOf(net).parts.get(part).pins[0]),input:own(input),doubt:own(doubt),fixed};
   return {entry,place,probe:entry||fixed?place:atRest(place)};
  }
  // What is left of a place when its test is over, or null.
  const atRest=place=>place&&(place.input||place.doubt)?{...place,held:null,next:null,part:null,fixed:false}:null;
  return Object.freeze({read,isDone,partsOf,partOf,partName,ownName,easy,canRest,keepsToPoints,suggest,pinsOf,queue,nextPin,seen,give,takeBack,last,skip,choose,canHold,hold,checkHeld,setInput,testAgain,restart,begin,betterHold:()=>null,groups,waiting,toKeep,atRest});
 }
 window.PCBSupplySteps=Object.freeze({create});
})();
