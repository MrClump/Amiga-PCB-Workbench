// Testing every pin of an IC (issue #284): choosing an IC, and the list of its pins with how each one stands. A pin is
// tested with the guided test (js/guided-test.js); js/ic-pins.js works out the states from the saved tests. The list is in
// the Components section of the Project tab, and can be taken out into a window over the board, as the guided test can.
// Names come from board data, so they only reach the page as text.
// Classic script: defines window.PCBIcPanel.
(function(){
 'use strict';
 const WORDS={full:['\u2713 Fully verified','is-full'],part:['\u2713 Part verified','is-part'],fail:['\u00d7 Failed','is-fail'],retest:['Retest','is-retest'],untested:['Untested',''],none:['Not connected','is-none']};

 // What each state means, in words that the owner approved.
 const MEANS={full:'Every pad on this pin\u2019s net has passed.',supply:'This pin has passed. On ground and supply, one pass is enough.',part:'This pin has passed to at least one other part, but not to every pad on its net.',fail:'A test of this pin failed, and it has not passed since.',
  passed:'The board data for this net has changed since this pin passed. It still counts as verified, but test it again to be sure.',retest:'The board data for this net has changed since this pin failed. Test it again.',untested:'This pin has no result yet.',none:'The board data shows no other part to test this pin to, so it is not counted.'};
 const meaning=({state,supply,passed})=>MEANS[state==='full'&&supply?'supply':state==='retest'&&passed?'passed':state];

 // ics: js/ic-pins.js for this board. titleOf(padId): the name of its net. addWindow: from js/guided-test.js.
 // act: {run(what): tests one pin after another, from js/guided-test.js, and isRunning() whether it does; test({id, own}):
 // tests the whole net of a pin; show(part): shows the IC on the board, or nothing for null;
 // side(): the side in view, and sideOf(padId); pick(done): the user clicks a component on the board; say(text);
 // toList(): shows the Components section of the tab}.
 function create({ics,titleOf,addWindow,act}){
  const {make,button,iconButton,count}=window.PCBWindow,{swap}=window.PCBTestList,{TONES}=window.PCBPartMarks;
  const el=make('div','ic-pins');el.hidden=true;
  // part: the IC whose pins are listed. choosing: the list of ICs is showing. skipped: for each IC, the numbers of the
  // pins that were skipped. on: the pin on test, if that was started here.
  // busy: a guided test is open.
  let part=null,choosing=false,busy=false,tests=[],components=[],on=null,drawn='',place=null;const skipped=new Map(),read=new Map();
  const infoOf=one=>{if(!read.has(one))read.set(one,ics.read(one,tests));return read.get(one);};
  const sums=({total,verified,failed,retest,untested},full='')=>[total?`${verified} of ${count(total,'pin')} verified${full}`:'No pin has another part to test to',...(failed?[[`${failed} failed`,'is-bad']]:[]),...(retest?[[`${retest} to retest`,'is-warning']]:[]),...(untested&&(verified||failed||retest||full)?[`${untested} untested`]:[])].flatMap((one,n)=>[...(n?[' \u00b7 ']:[]),Array.isArray(one)?make('span',one[1],one[0]):one]);
  const nameOf=({number,name})=>number+(name?` (${name})`:'');

  // Only the results of testing an IC pin by pin can be cleared. Where all that it has is from other tests, the button is
  // greyed out and says why, also when it is pressed, as there is no tooltip on a touch screen.
  const NOT_HERE='These results come from separate net tests, so they cannot be cleared here. Withdraw them in the Tests tab.';
  const clear=(from,one)=>{if(from.getAttribute('aria-disabled')==='true')act.say(NOT_HERE);else act.clear(from,one,ics);};
  function setClear(button,can,label){button.setAttribute('aria-disabled',String(!can));button.title=can?label:NOT_HERE;}

  // --- Choosing an IC ---
  const search=make('input'),found=make('ul','ic-list');search.type='search';search.placeholder='Search the ICs\u2026';search.autocomplete='off';search.spellcheck=false;search.setAttribute('aria-label','Search the ICs');
  const chooser=make('div','',make('div','test-row',back()),make('h3','','Choose an IC'),button('Pick one on the board',()=>act.pick(one=>{if(!one)return;if(ics.isIc(one))open(one);else act.say(`${one.label} is not an IC or a transistor. Pick one of those to test its pins.`);}),'record-add'),search,found);
  search.addEventListener('input',drawChoices);
  function drawChoices(){
   const wanted=search.value.trim().toLowerCase(),all=ics.all().filter(one=>(one.label+' '+one.detail).toLowerCase().includes(wanted));
   swap(found,all.length?all.map(one=>{
    const info=infoOf(one),go=button('',()=>open(one),'ic-choice');go.dataset.key=one.label;
    go.append(make('b','',one.label),...(one.detail?[' ',make('span','muted',one.detail)]:[]),make('small','',...sums(info)));return make('li','',go);
   }):[make('li','muted',ics.all().length?'No IC matches.':'This board has no ICs that can be tested.')]);
  }
  function back(){return button('\u2039 Components',()=>{leave();act.toList();},'ic-back');}

  // --- The pins of one IC ---
  const head=make('div','test-row test-head ic-head'),body=make('div','ic-body'),box=make('div','ic-box',head,body),shut=iconButton('x','Close the list of pins',()=>leave()),wipe=iconButton('bin','Clear the results of this IC',()=>clear(wipe,part));wipe.id='pinClear';
  const win=addWindow({id:'pinWindow',key:'pinWindow',label:'Pins of an IC',handle:head,least:264,begin:()=>({x:8,y:8,w:310}),fits:(width,height)=>width>=460&&height>=400,changed(){},toggled:()=>{put();act.show(null);again();}}),toggle=win.toggleButton('pinUndock','pins');
  head.append(back(),make('span','test-grow'),wipe,toggle,shut);
  // Puts the list in the tab or in its window.
  function put(){
   const out=Boolean(part)&&win.on;win.show(out);shut.hidden=!out;
   if(out&&box.parentElement!==win.el)win.el.prepend(box);if(!out&&box.parentElement!==el)el.append(box);
   chooser.hidden=!choosing;box.hidden=!part;el.hidden=!(choosing||part&&!out);win.showButton();win.put();act.layout();
  }
  el.append(chooser,box);
  new ResizeObserver(()=>{if(part&&!win.isMoving()&&win.on!==(box.parentElement===win.el))put();}).observe(win.el.parentElement);

  const padOf=pin=>pin.pads.find(one=>pin.net.pinOf.has(one)&&act.sideOf(one)===act.side())||pin.pads.find(one=>pin.net.pinOf.has(one));
  const skip=(one,number)=>skipped.set(one,[...(skipped.get(one)||[]).filter(own=>own!==number),number]);
  // Tests a pin to its first connection, and then each of those that have no result yet. A signal pin that has passed that
  // already is tested by itself, on its whole net.
  function start(pin){
   const one=part;on=pin.number;if(!pin.supply&&(pin.state==='part'||pin.state==='full')&&!act.isRunning()){act.test({id:padOf(pin),own:one.pads});return;}
   act.run({id:padOf(pin),ic:one.id,name:one.label,own:one.pads,skip:()=>skip(one,on),now(id){on=infoOf(one).pins.find(own=>own.pads.includes(id)).number;},
    next(rows){const next=ics.next(ics.read(one,rows),skipped.get(one));return next?padOf(next):null;},
    about(rows){const {pins,total,untested,retest}=ics.read(one,rows),now=pins.find(own=>own.number===on)||pin,left=pins.filter(own=>own.state==='untested'||own.state==='retest');return {pin:nameOf(now),done:total-untested-retest,total,last:!left.some(own=>own.number!==on)};}});
  }
  function row(pin,now){
   const {number,name,state,pads,net,joined}=pin,[text,look]=WORDS[state],none=state==='none',title=net&&!none?titleOf([...pads].find(id=>net.pinOf.has(id))):'';
   const under=none?joined.length?`Joined only to pin${joined.length>1?'s':''} ${joined.join(', ')} of this IC`:'Nothing on its net':title;
   const parts=[make('b','',number),make('span','',name||(none?'':title)||'\u2013',...(under&&(name||none)?[make('small','',under)]:[])),make('span','ic-state '+look,text)];parts[2].title=meaning(pin);
   if(none)return make('li','',make('div','ic-pin is-off',...parts));
   const go=button('',()=>start(pin),'ic-pin');go.append(...parts);go.dataset.key='pin '+number;
   if(now)go.setAttribute('aria-current','true');return make('li','',go);
  }
  function draw(){
   if(choosing)drawChoices();if(!part)return;
   const info=infoOf(part),can=ics.madeFor(part,tests).length>0;wipe.hidden=busy||!can&&!(info.verified||info.failed||info.retest);setClear(wipe,can,'Clear the results of this IC');
   const {pins,total,verified,full,failed}=info,own=skipped.get(part)||[],next=ics.next(info,own),now=on??next?.number,condition=components.find(one=>one.part===part)?.condition;
   const key=JSON.stringify([part.label,condition,own,now,pins.map(one=>[one.state,one.passed])]);if(key===drawn)return;drawn=key;
   const wide=n=>{const bar=make('i');bar.style.width=(total?n/total*100:0)+'%';return bar;},bar=make('div','ic-bar',wide(full),wide(verified-full),wide(failed));bar.setAttribute('aria-hidden','true');
   const chip=condition&&TONES[condition]?[make('span','test-chip '+{Good:'is-good',Suspect:'is-warning',Bad:'is-bad'}[condition],TONES[condition][1]+' '+condition)]:[];
   const go=next&&button(`Test ${next.state==='retest'?'again':'the next pin'}: ${nameOf(next)}`,()=>start(next),'is-primary test-grow');if(go)go.dataset.key='next';
   const later=next&&button('Skip',()=>{skip(part,next.number);draw();});if(later){later.dataset.key='skip';later.title='Leave this pin until last';}
   // Once each pin has its first connection, the rest of the nets can follow.
   const partly=pins.find(one=>one.state==='part'),whole=partly&&button(`Test the whole net of pin ${nameOf(partly)}`,()=>start(partly),'is-primary test-grow');if(whole)whole.dataset.key='next';
   const list=(title,all)=>all.length?[make('h4','',title),make('ul','',...all.map(one=>row(one,one.number===now)))]:[];
   swap(body,[make('div','ic-name',make('div','',make('b','',part.label+(part.detail?' \u00b7 '+part.detail:'')),make('div','muted','Pins of this IC')),...chip),bar,make('p','ic-sum',...sums(info,full?`, ${full} of them fully`:'')),
    ...(next?[make('div','test-row',go,later)]:total?[make('p','ic-done','Every pin has a result.'),...(whole?[make('div','test-row',whole)]:[])]:[]),...(total?[make('p','muted ic-hint','Each pin is tested to its first connection, and then the next one follows. Click a pin here or on the board to go to that one.')]:[]),
    ...list('Ground and supply',pins.filter(one=>one.supply)),...list('Signals',pins.filter(one=>!one.supply))]);
   win.put();
  }
  function open(one){part=one;choosing=false;on=null;drawn='';skipped.delete(one);put();draw();act.toList();body.scrollTop=0;act.show(one);}
  // Brings the IC back into view, once what is going on now is done, unless its next pin is already being tested.
  function again(){requestAnimationFrame(()=>{if(part&&on===null&&!busy)act.show(part);});}
  function leave(){part=null;choosing=false;on=null;put();act.show(null);}

  let painted={rows:null,part:null,pads:[]};
  return Object.freeze({el,isIc:ics.isIc,open,
   // The pads of the IC whose pins are listed that have passed or failed, while it is shown on the board or on test.
   pads(rows){
    if(!part||on===null&&!act.isShown(part))return [];
    if(painted.rows!==rows||painted.part!==part)painted={rows,part,pads:ics.padsOf(ics.read(part,rows))};return painted.pads;
   },
   // For the lists of components: whether an IC has results that can be cleared, and doing so.
   tested:ics.tested,sums,canClear:(one,rows)=>ics.madeFor(one,rows).length>0,clear,setClear,
   choose(){part=null;choosing=true;on=null;search.value='';put();drawChoices();search.focus({preventScroll:true});},
   // now: from review() of js/continuity.js, or null if no project is open. parts: the components of the project, as
   // {part, condition}. testing: a guided test is open.
   update(now,parts,testing){
    if(now===null){if(part||choosing)leave();skipped.clear();read.clear();tests=[];return;}
    if(tests!==now){tests=now;read.clear();}
    components=parts;busy=testing;if(!testing&&on!==null){on=null;again();}draw();
   },
   // The parts that hide the list of components while this has the place of it.
   isShown:()=>!el.hidden,
   // Whether a click on a pad was used: a pin of the IC whose list is in view is tested.
   padClicked(id){
    if(!part||!part.pads.includes(id)||!act.isRunning()&&!box.offsetParent)return false;
    const pin=infoOf(part).pins.find(one=>one.pads.includes(id));if(act.isRunning()&&pin.number===on)return false;
    if(pin.state==='none')act.say(`Pin ${pin.number} of ${part.label} has no other part to test to.`);else start(pin);return true;
   },
   resetWindow(){win.reset();put();}
  });
 }
 window.PCBIcPanel=Object.freeze({create});
})();
