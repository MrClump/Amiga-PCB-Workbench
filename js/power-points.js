// "Verified power points" in the Project tab (issue #283): the pads of ground and the main supplies that a continuity test
// can hold a probe on, and those that failed. They can be shown on the board too.
//
// steps: from js/supply-steps.js. saved(): what review() makes of the project's tests. pinName(net, pin) and sideName(padId)
// are what a pad and its side are called. show(net, pin): shows a pad on the board. hold(net, pin, mouse): starts a test
// with the probe on it. preference: as in js/guided-test.js. changed(): the marks on the board are to be drawn again.
// Classic script: defines window.PCBPowerPoints.
(function(){
 'use strict';
 const SHOWN='powerPointsShown';
 const words=all=>all.length<2?all.join(''):all.slice(0,-1).join(', ')+' and '+all.at(-1);
 function create({view,rules,steps:L,project,saved,pinName,sideName,show,hold,preference,changed}){
  const {make,day}=window.PCBWindow,{board}=view,kindOf=net=>window.PCBSupplyPanel.kindOf(board,net);
  const shown=make('input'),groups=make('div'),label=make('label','power-points-show',shown,' Show on the board');shown.type='checkbox';shown.id='powerPointsShown';shown.checked=preference.read(SHOWN)===true;
  const el=make('section','power-points',make('h3','','Verified power points'),make('p','muted','Pads that a continuity test can hold a probe on. It takes the closest one. On ground they are points of the board that count from the start. On a supply they have passed a test. This does not show that a voltage is right.'),label,groups);
  shown.addEventListener('change',()=>{preference.keep(SHOWN,shown.checked);changed();});

  let known=null,made={tests:null,probes:null,list:[]},drawn=null;
  // Ground, the supply and any second ground of this board, and any other large net that has been tested.
  function nets(){
   if(!known){
    known=new Map();for(const {net} of board.probePoints||[]){const pad=board.pads.find(row=>row.traceId&&board.canonicalTraceId(row.traceId)===net&&rules.netOf(row.id));if(pad)known.set(net,rules.netOf(pad.id));}
   }
   const all=new Map(known);for(const {netId,test} of saved())if(netId&&!all.has(netId)){const net=rules.netOf(test.padIds[1]);if(net?.large)all.set(netId,net);}
   return [...all.values()];
  }
  // For each net: its name, a short tag for the board, home, and {pin, at, by} for the pads to rely on (good), those that
  // failed (bad), and those that have to be tested again (again).
  function supplies(){
   const item=project();if(!item)return [];
   if(made.tests===item.tests&&made.probes===item.probes)return made.list;
   const list=nets().map(net=>{
    const probe=item.probes.find(one=>rules.netOf(one.net)?.id===net.id),own=id=>id?net.pinOf.get(id)??null:null,input=own(probe?.input),{marks,roots,sure}=rules.standing(net,saved(),[],{input,doubt:own(probe?.doubt)});
    const home=input??(net.points&&!net.points.verified?net.points.pins[0]:null),kind=kindOf(net),row=board.pads.find(pad=>pad.id===net.pins.values().next().value[0]);
    const main=net.points&&!net.points.verified,name=kind?kind.replace(/^./,one=>one.toUpperCase()):main?'+5 V':row.signalLabel||row.signal||net.id,tag={ground:'GND','audio ground':'AGND'}[kind]||(main?'+5V':name),found={good:[],bad:[],again:[]},listed=new Set([home]),fixed=L.keepsToPoints({net,input});
    const put=(to,pin,at=null,by=null)=>{if(listed.has(pin)||net.outside.has(pin)||fixed&&!net.points.pins.includes(pin)||!(L.easy(net,pin)||net.points?.pins.includes(pin)))return;listed.add(pin);found[to].push({pin,at,by:by===home?null:by});};
    for(const [pin,{result,counts,at,from}] of marks)put(result==='fail'?'bad':counts?'good':'again',pin,at,from);
    for(const pin of roots)put('good',pin);if(net.points?.verified&&input===null)for(const pin of net.points.pins)if(!sure.has(pin))put('again',pin);
    for(const {netId,state,pins,from,test} of saved())if(netId===net.id&&state==='retest')for(const pin of pins)if(pin!==from)put('again',pin,test.testedAt);
    for(const all of Object.values(found))all.sort((a,b)=>pinName(net,a.pin).localeCompare(pinName(net,b.pin),undefined,{numeric:true}));
    return {net,name,tag,kind,home,own:input!==null,...found};
   });
   return (made={tests:item.tests,probes:item.probes,list}).list;
  }
  function group({net,name,kind,home,own,good,bad,again}){
   const what=kind||name,box=make('div','power-group',make('h4','',`${name} (${good.length})`)),link=pin=>{const go=make('button','test-link',pinName(net,pin));go.title='Show on the board';go.addEventListener('click',()=>show(net,pin));return go;};
   const row=({pin,at,by},start,act)=>{
    const button=make('button','power-hold',act),ids=net.pins.get(pin)||net.vias.get(pin),both=ids.length>1&&new Set(ids.map(view.sideOf)).size>1;button.setAttribute('aria-label',`${act}: ${pinName(net,pin)}`);button.addEventListener('click',event=>hold(net,pin,event.detail>0));
    return make('li','',make('span','',link(pin),make('span','muted',[start||(at===null&&act==='Hold this'?'Verified from the start':''),by!==null&&at!==null&&`Through ${pinName(net,by)}`,both?'Both sides':sideName(ids[0]).replace(/^./,one=>one.toUpperCase()),at&&day(at)].filter(Boolean).join(' \u00b7 '))),button);
   };
   if(kind==='audio ground')box.append(make('p','muted',`Tested from the verified points of the main ground, which ${words(net.points.through)} ${net.points.through.length>1?'join':'joins'} to it on the board.`));
   else if(home!==null)box.append(make('p','muted','Checked to ',link(home),own?', which you chose':net.points?.from?`, from the power socket, ${net.points.from}`:', the power input'));
   else if(!net.points)box.append(make('p','muted',`The app does not know where ${what} comes in on this board. A continuity test on ${what} asks you to show it.`));
   if(good.length)box.append(make('ul','',...good.map(one=>row(one,'','Hold this'))));
   else if(net.points||home!==null)box.append(make('p','',`None yet. ${home!==null?`In a continuity test on ${what}, the pad you hold is checked to the power input first. `:''}Capacitors, resistors, vias, beads and mounting holes that pass are listed here.`));
   if(again.length)box.append(make('h5','','Check again'),make('ul','',...again.map(one=>row(one,'','Check it'))));
   if(bad.length)box.append(make('h5','is-bad','\u00d7 Do not use'),make('ul','is-bad',...bad.map(one=>row(one,'Failed','Check it'))));
   return box;
  }
  // Written again only when something in it is different, so that a button is never replaced under the pointer.
  function draw(){const list=supplies();if(drawn===list||!project())return;drawn=list;groups.replaceChildren(...list.map(group));}
  // The pads to mark on the board: {net, pin, tag, failed}.
  const marks=()=>shown.checked?supplies().flatMap(({net,tag,good,bad})=>[...good.map(({pin})=>({net,pin,tag,failed:false})),...bad.map(({pin})=>({net,pin,tag,failed:true}))]):[];
  return {el,draw,marks,reset(){shown.checked=false;}};
 }
 window.PCBPowerPoints=Object.freeze({create,SHOWN});
})();
