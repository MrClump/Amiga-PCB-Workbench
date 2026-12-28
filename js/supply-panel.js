// What the guided continuity test shows for ground and the main supplies (issue #283), where a net is tested one part at a
// time from a pad that is known to be good. js/guided-test.js has the panel, and js/supply-steps.js the test.
//
// steps: from js/supply-steps.js. parts: the elements of the panel that this changes. pinName(net, pin) is what a pad is
// called, title() the name of the net in view, and chip(text, look) makes a small label. act has what the buttons do.
// Classic script: defines window.PCBSupplyPanel.
(function(){
 'use strict';
 const HOLDABLE='a capacitor, a resistor or a mounting hole, or a via or a bead that has passed';
 const words=all=>all.length<2?all.join(''):all.slice(0,-1).join(', ')+' and '+all.at(-1);
 // 'ground', 'audio ground', or '' for a supply.
 const kindOf=(board,net)=>board.isGroundLine(net.id)?'ground':net.points?.through?'audio ground':'';

 function create({board,rules,steps:L,parts,pinName,title,chip,act}){
  const {make,button,count,day}=window.PCBWindow,{next,nextName,nextChips,touchWord,touchText,apart,turn,pass,fail,skipButton,adrift,progress,fill,mapCount,saveButton}=parts;
  const held=make('div','test-held'),suspect=make('div','test-info is-warning');held.id='testHeld';suspect.id='testSuspect';suspect.setAttribute('role','status');
  const showHeld=button('Show on the board',()=>act.showHeld(),'test-link'),stopPicking=button('Cancel',()=>act.stopPicking(),'test-link'),otherInput=button('',()=>act.pickInput(),'test-link'),checkAgain=button('Check it again',()=>act.checkHeld(),'test-link');
  // What a wide button is for changes with the test, so what it does is kept beside it.
  let swapTo=null,redoPins=[];
  const swap=button('',()=>act.hold(swapTo),'test-wide'),goOn=button('',()=>act.goOn(),'test-wide'),redo=button('',()=>act.testAgain(redoPins),'test-wide');
  swap.id='testSwap';goOn.id='testGoOn';redo.id='testRedo';
  const ground=net=>{const kind=kindOf(board,net);return kind?kind+' ':'';};
  const isVia=(net,part)=>net.vias.has(part),isAlone=(net,part)=>Boolean(L.partsOf(net).parts.get(part)?.alone);
  // "C165's ground pins", or the name of a via.
  const pinsOfPart=(net,part)=>isAlone(net,part)?L.partName(net,part):`${L.partName(net,part)}\u2019s ${ground(net)}pins`;
  const tally=marks=>{const all=[...marks];return {good:all.filter(one=>one==='pass').length,bad:all.filter(one=>one==='fail').length};};
  const counted=newest=>[...newest.values()].filter(one=>one.counts).map(one=>one.result);

  function hide(){held.hidden=suspect.hidden=swap.hidden=goOn.hidden=redo.hidden=true;next.classList.remove('is-failed');}
  const allTested=test=>{const own=L.pinsOf(test);return own.length>0&&own.every(pin=>test.past.has(pin));};
  function beginText(test){
   const {net,part,given}=test;if(given.size)return `Carry on testing: ${count(given.size,'pad')} tested`;
   return part===null?`Test ${ground(net)}pads`:`Test ${pinsOfPart(net,part)}${allTested(test)?' again':''}`;
  }
  function chips({net,input,doubt},saved){
   const {good,bad}=tally(counted(rules.standing(net,saved,[],{input,doubt}).marks)),word=ground(net)+'pad';
   return [...(bad?[chip(`\u00d7 ${count(bad,word)} failed`,'is-bad')]:[]),...(good?[chip(`\u2713 ${count(good,word)} checked`,'is-good')]:[])];
  }

  // The pads that can be chosen in the list of where to hold the probe: [pin, text]. Any other is picked on the board.
  function choices(test){
   const {net,held,home,newest,sure,verified}=test,list=[...new Set([held,...verified.slice(0,8),...L.suggest(test)])];
   return [...list.map(pin=>[pin,pinName(net,pin)+(pin===home?' \u2013 power input':newest.get(pin)?.result==='fail'?' \u00d7':sure.has(pin)?' \u2713':'')]),['','Pick a pad on the board\u2026']];
  }
  // Under the list: how the held pad is known to be good.
  function drawHeld(test,picking,what){
   const {net,home,proved,failed,base,roots,verified}=test,pin=test.held,more=verified.some(one=>L.canHold(test,one))?'To move it, click another \u2713 Hold point. ':'';
   const text=pin===home?'This is the power input itself. ':proved?(roots.has(pin)?'\u2713 Verified ground point. ':home!==null?`\u2713 Verified back to the power input, ${pinName(net,home)}. `:`\u2713 Verified back to a verified ground point. `)+more:failed?'\u00d7 Do not rely on this pad. ':'Not checked yet. ';
   held.hidden=false;held.replaceChildren(...(picking?[make('b','',picking==='input'?`Click the pad where ${what} comes in.`:`Click the ${ground(net)||what+' '}pad to hold the probe on: ${HOLDABLE}.`),' ',stopPicking]:[text,...(base===null&&!proved&&!failed?[]:[showHeld])]));
   held.classList.toggle('is-picking',Boolean(picking));held.classList.toggle('is-proved',!picking&&proved);
  }
  function drawNext(test,pin,picking,what){
   const {net,home,base,proved,failed,past,newest,part}=test,word=ground(net),name=part===null?null:L.partName(net,part),own=L.pinsOf(test),seen=L.seen(test),hold=pinName(net,test.held),capital=what.replace(/^./,one=>one.toUpperCase());
   const show=(text,done,tag,line)=>{if(nextName.textContent!==text)nextName.textContent=text;next.classList.toggle('is-done',done);touchWord.textContent=tag;touchText.textContent=line;};
   const explain=(...content)=>{apart.hidden=false;apart.replaceChildren(...content);};
   pass.disabled=fail.disabled=pin===null;if(pin===null){nextChips.replaceChildren();turn.hidden=skipButton.disabled=true;}
   next.classList.toggle('is-failed',failed||seen!==null&&past.get(seen)==='fail');swap.hidden=redo.hidden=goOn.hidden=true;
   otherInput.textContent=home!==null?'Use another point':'Show the app where';
   if(failed){
    show(home!==null?`${hold} is not joined to the power input`:`${hold} is not joined to ${what}`,false,'\u00d7 FAILED','Do not use it');nextChips.replaceChildren();
    explain(make('p','',`You have found a fault: this pad should be on ${what}, but nothing tested from it would tell you anything. The result is kept. Hold another pad, and check that one.`));
    offer(test,'Hold');
   }else if(!proved&&base===null){
    show(`Where does ${what} come in?`,false,'FIRST','Nothing can be trusted until this is known');nextChips.replaceChildren();
    explain(make('p','',(net.points?.verified?`Every point that the app knows to be on ${what} has failed. `:`The app does not know where ${what} comes into this board from its power supply. `)+`Find the power input, and click the ${what} pad there. `),...(picking?[]:[otherInput]));
   }else if(!proved){
    show(pinName(net,base),false,'TOUCH','First, check the pad you are holding');nextChips.replaceChildren(chip(home!==null?'Power input':'Verified ground point'));
    const then=`If it passes, ${name||'other parts'} can be tested from ${hold}. `;
    if(home===null)explain(make('p','',`This point is known to be on ground. ${then}`));
    else explain(make('p','',(test.input!==null?`You chose this as the point where ${what} comes in. `:net.points.from?`${capital} from the power socket, ${net.points.from}, reaches the board here. `:`${capital} comes in from the power supply here. `)+then),otherInput);
   }else if(seen!==null){
    const bad=past.get(seen)==='fail',left=L.queue(test);
    show(pinName(net,seen),!bad,bad?'\u00d7 FAILED':'\u2713 PASSED',`Tested on ${day(newest.get(seen).at)}`);nextChips.replaceChildren();apart.hidden=true;
    redoPins=[seen];redo.hidden=false;redo.textContent='Test it again';
    if(left.length){goOn.hidden=false;goOn.textContent=`Next: ${pinName(net,left[0])}`;}
   }else if(pin===null){
    const old=own.filter(one=>past.has(one)),bad=old.filter(one=>past.get(one)==='fail');
    if(old.length){redoPins=bad.length?bad:old;redo.hidden=false;redo.textContent=bad.length?`Test the ${count(bad.length,'failed pad')} again`:`Test ${name} again`;}
    show(name===null?`Click a ${word}pad on the part to test`:own.length?isAlone(net,part)?`${name} is done`:`${name}\u2019s ${word}pins are done`:part===L.partOf(net,test.held)?'Your held probe is on this pad':'This part has the power input',own.length>0,own.length?'\u2713 DONE':'TOUCH',own.length?'Nothing left to test on this part':'');
    if(name===null)apart.hidden=true;else explain(make('b','',`To go on, click a ${word}pad on another part, or a via.`),make('p','','Keep the black probe where it is.'));
   }
   if(!proved)skipButton.disabled=true;
   else if(pin!==null)skipButton.disabled=L.isDone(test.marks.get(pin))||L.queue(test).length<2;
   if(picking)pass.disabled=fail.disabled=skipButton.disabled=true;
  }
  // A button that holds another pad instead: a verified one if there is one.
  function offer(test,verb){
   const {net,home,verified,newest}=test,to=[...verified,...L.suggest(test)].find(pin=>pin!==test.held&&pin!==home&&newest.get(pin)?.result!=='fail');
   if(to===undefined)return;swapTo=to;swap.hidden=false;swap.textContent=`${verb} ${pinName(net,to)} instead`;
  }
  // Two in a row that fail say more about the pad they were tested from than about themselves.
  function drawSuspect(test){
   const {net,home,given,proved}=test,pin=test.held,results=from=>[...given].filter(([own,one])=>own!==pin&&one.from===from).map(([,{result}])=>result),all=list=>list.length>1&&list.every(one=>one==='fail');
   const fromInput=home===null?[]:[...given.values()].filter(({from})=>from===home).map(({result})=>result),beads=net.points?.through,failedAcross=beads&&[...given.values()].some(({from,result})=>result==='fail'&&net.outside.has(from));
   const across=failedAcross?make('p','',`The app starts from the main ground, which ${words(beads)} ${beads.length>1?'join':'joins'} to the audio ground. So a fail here can also mean that ${beads.length>1?'those beads are':'that bead is'} open, and not that this pad is cut off.`):null;
   suspect.hidden=true;
   if(all(fromInput)){suspect.hidden=false;suspect.replaceChildren(make('b','','Check the power input'),make('p','',`Every pad tested against ${pinName(net,home)} has failed, so it may be that point, or your probe on it, that is not making contact. `),otherInput);}
   else if(proved&&pin!==home&&all(results(pin))){
    suspect.hidden=false;suspect.replaceChildren(make('b','','Check the pad you are holding'),make('p','',`Every pad tested from ${pinName(net,pin)} has failed, so the probe on it may have slipped. `),...(net.outside.has(pin)?[]:[checkAgain]),...(across?[across]:[]));
    if(net.outside.has(pin))offer(test,'Hold');
   }else if(across){suspect.hidden=false;suspect.replaceChildren(make('b','','This could be a bead'),across);}
  }
  function drawTotals(test){
   const {net,home,given,newest,marks,past,proved,failed,part}=test,word=ground(net),own=L.pinsOf(test),done=own.filter(pin=>past.has(pin)||L.isDone(marks.get(pin))).length;
   const now=tally([...given].filter(([pin])=>newest.get(pin).counts).map(([,{result}])=>result)),total=tally(counted(newest)),loose=[...marks.values()].filter(one=>one==='loose').length,wait=L.waiting(test),one=loose===1;
   const bad=n=>n?[', ',make('span','is-bad',`${n} failed`)]:[],where=home!==null?'the power input':'ground';
   adrift.hidden=!loose;
   if(loose)adrift.replaceChildren(make('b','',`${count(loose,'result')} ${one?'does':'do'} not count${wait?' yet':''}`),make('p','',wait?`${one?'It was':'They were'} tested from a pad that is not proved. Once that pad passes against ${home!==null?'the power input':'a verified ground point'}, ${one?'it counts':'they count'} again.`:`${one?'It was':'They were'} tested from a pad that is not joined to ${where}, so ${one?'it is':'they are'} left out when you save. Test ${one?'it':'them'} again from another pad.`));
   mapCount.textContent=`${count(total.good,word+'pad')} checked`+(total.bad?`, ${total.bad} failed`:'');
   fill.style.width=(proved&&own.length?done/own.length*100:0)+'%';
   progress.replaceChildren(!proved?failed?'Another pad to hold is needed':'Checking the pad you are holding':own.length?`${L.partName(net,part)}: ${done} of ${count(own.length,isVia(net,part)?'via':isAlone(net,part)?'pad':word+'pin')}`:'',...(now.good||now.bad||loose?[make('span','test-sum',`This test: ${count(now.good,'pad')} checked`,...bad(now.bad),...(loose?[', ',make('span','is-loose',`${loose} not counted`)]:[]))]:[]));
   const some=now.good+now.bad>0;saveButton.disabled=!some||wait>0;saveButton.classList.toggle('is-danger',now.bad>0);saveButton.classList.toggle('is-pass',!now.bad);
   saveButton.textContent=!some?'Save test':now.bad?`Save test: \u00d7 ${now.bad} failed`+(now.good?`, ${now.good} checked`:''):`Save test: \u2713 ${now.good} checked`;
  }
  // picking: whether the next pad that is clicked is the one to hold, or 'input' for the point where the supply comes in.
  function draw(test,pin,picking){
   const what=kindOf(board,test.net)||title();
   drawHeld(test,picking,what);drawNext(test,pin,picking,what);drawSuspect(test);drawTotals(test);
  }
  // What the button beside the pin does for a pad, or for a track if pin is undefined.
  const partText=(net,pin)=>pin===undefined?`Test ${ground(net)}pads`:`Test ${pinsOfPart(net,L.partOf(net,pin))}`;
  // Why the probe is to be moved.
  const whyMoved=test=>!test.proved?'It is close to this part, and has to be checked first.':test.held===test.verified[0]?`It is the closest verified point to ${test.part===null?'this part':L.partName(test.net,test.part)}.`:'That is where it was for this test.';
  const cannotHold=(net,pin)=>L.easy(net,pin)==='tested'?`${pinName(net,pin)} can be held once it has passed a test.`:`${pinName(net,pin)} is not easy to hold a probe on. Choose ${HOLDABLE}.`;
  return {held,suspect,buttons:[swap,goOn,redo],hide,draw,beginText,chips,choices,whyMoved,cannotHold,partText};
 }
 window.PCBSupplyPanel=Object.freeze({create,kindOf});
})();
