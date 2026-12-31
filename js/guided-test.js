// The guided continuity test (issue #283): one probe stays on a pad that is joined to the first one, and the app says which
// pad to touch next with the other. This file has the test in Connection details, the keys, and what follows the board.
//
// Each result is put in the open project at once, as one that is not saved as a test yet, so it is still there after the
// app is closed. js/test-steps.js has what each action does to a test, and js/continuity.js what saved tests are worth.
// Ground and the main supplies are tested one part at a time: js/supply-steps.js has the steps for those, in place of
// js/test-steps.js, js/supply-panel.js what the panel shows, and js/power-points.js the list of points to hold.
// js/test-marks.js draws the marks over the board, js/test-map.js the map of the net, js/float-window.js the windows and
// js/test-button.js the button beside the pin. The app measures nothing itself.
//
// view is what js/loupe.js lets it see and do, so it knows nothing about how a board is drawn. Names come from board data
// and notes from storage, so they only reach the page as text.
// Classic script: defines window.PCBGuidedTest.
(function(){
 'use strict';
 const DOUBLE_MS=400;            // a double click must not act twice
 const SLIDE_MS=300;
 const NEAR=360;                 // how much of the board "Show on the board" shows, in the units of the artwork

 // project(): the open project's item, or null. edit(apply,tests): changes it and saves it. ask(opener,title,content,
 // actions): a window with a question; an action is [text, what it does, look]. wantProject(then): asks the user to open
 // a project. inView(): Connection details is showing, and showConnection() shows it.
 // icPads(rows): the pads to fill in of the IC that is shown, as {id, result}.
// wayBack(): a function that shows the Project tab as it is now, or null if it is not showing. preference: {read(key), keep(key, value)}.
 // shown(rows,net,selected): called when anything has changed, with what the saved tests come to and the IDs of the net on
 // test and the one in view, or null.
 function create({view,project,edit,ask,wantProject,say,inView,showConnection,wayBack,preference,shown,icPads}){
  const {make,button,iconButton,count}=window.PCBWindow,S=window.PCBTestSteps,F=window.PCBBackupFormat,at=id=>document.getElementById(id);
  const panel=at('testPanel'),list=at('connectedPads'),layer=at('testMarks'),body=at('connectionBody'),boardArea=layer.parentElement;
  const OPEN_KEY=window.PCBStorage.OPEN_TEST,rules=window.PCBContinuity.create(view.board),L=window.PCBSupplySteps.create({board:view.board,rules,look:view}),rows=new Map(view.board.pads.map(pad=>[pad.id,pad]));
  // open: the test is showing. chosen: the first pad of a test that has no results yet. place: where the probes are now,
  // for the net with the ID id, which the project has too once there is something to keep. again: on a large net, the pins
  // whose saved results are put aside. picking: the next pad that is clicked is the one to hold, or if it is 'input' the
  // one where the supply comes in. pointed: the pad that the user went to from the Project tab. notice: the held probe has to be moved, {pin, lost}.
  // asked: the held pin, if its label is to offer Undo. lit: the pad of the row that the pointer is over.
  // quiet: more is about to change, so nothing is drawn yet.
  let quiet=false,open=false,chosen=null,place=null,notice=null,asked=null,lit=null,again=new Set(),picking=false,pointed=null,tapped=-Infinity,reviewed={tests:null,rows:[]};
  let icOnTest=null;                                     // the IC whose pin is on test: {net, own}, with its pads
  let home=null;                                         // where a test was started from the Project tab: {net, go}
  // The test of every pin of an IC: {name, own, pin, go, log, next}. pin: the pad on test now. log: what was saved for each pin.
  let run=null;
  let redo=new Set();                                    // the pins of a test that is being done again, which come first
  let turned='',followed='',slide=0;                     // what the board was last turned over and moved for
  let noteOpen=false,noteWas='',noteFor=null,               // noteOpen: the note is being written. noteWas: what it was before
   filledFor=null,shownOpen=false,padRows=new Map();

  // --- The connection in view ---
  const netOfLine=new Map();
  function netOf({line,dot}){
   const own=dot&&rules.netOf(dot);if(own)return own;
   if(!netOfLine.has(line)){const pad=view.pads(line).find(pad=>rules.netOf(pad.id));netOfLine.set(line,pad?rules.netOf(pad.id):null);}
   return netOfLine.get(line);
  }
  const padName=id=>{
   const net=rules.netOf(id),own=net?.large?L.ownName(net,net.pinOf.get(id)):null;if(own)return own;
   const {name,pinInfo}=rows.get(id),pin=String(pinInfo||'').replace(/^pin(?=\d)/i,'').replace(/\s*\(/,' (').replace(/\s+/g,' ').trim();return pin?`${name} pin ${pin}`:name;
  };
  const pinName=(net,pin)=>padName(S.idsOf(net,pin)[0]);
  const sideName=id=>view.sideName(view.sideOf(id)).toLowerCase()+' side';
  const padOn=(net,pin)=>S.padOn(net,pin,view.side(),view),keepAs=net=>pin=>S.idsOf(net,pin)[0];
  const results=()=>{const {tests}=project();if(reviewed.tests!==tests)reviewed={tests,rows:rules.review(tests)};return reviewed.rows;};
  const stepsOf=net=>net.large?L:S,ownOf=net=>one=>rules.netOf(one.start??one.net)?.id===net.id;
  // Whether the whole net of a pad has passed, and nothing on it has failed since or is to be tested again. It is asked each
  // time the pointer moves over a pad, so what was found is kept for as long as the tests are the same.
  let wholeNets={rows:null,known:new Map()};
  function isNetVerified(id){
   const net=project()&&rules.netOf(id);if(!net)return false;const rows=results();if(wholeNets.rows!==rows)wholeNets={rows,known:new Map()};
   const {known}=wholeNets;if(!known.has(net.id)){const {whole,failed,retest}=rules.status(rows,net.id);known.set(net.id,whole&&!failed&&!retest);}return known.get(net.id);
  }
  const isTested=net=>rules.status(results(),net.id).tested;
  // The test of the connection in view, as js/test-steps.js has it, or null. With it: entry, what the project has of it, or
  // null; key, the selection it is for; and line.
  function current(){
   const item=project(),selected=item&&view.selection(),net=selected&&netOf(selected);if(!net)return null;
   const own=ownOf(net),entry=item.unsavedTests.find(own)||null,key=selected.line+'\n'+selected.dot;
   if(chosen&&chosen.key!==key)chosen=null;
   let probe=place?.id===net.id?place:item.probes.find(own)||null;
   // Until a large net has a result, the part to test is that of the pad that is selected.
   if(net.large&&probe&&!open&&!entry?.results.length)probe={...probe,part:null,next:null};
   const test=net.large?L.read(net,{entry,probe,start:selected.dot,saved:results(),again}):S.read(net,{entry,probe,start:chosen?.pad??selected.dot});
   return {...test,entry,key,line:selected.line};
  }
  const isOpen=()=>open&&Boolean(project())&&inView();
  const openTest=()=>{return isOpen()?current():null;};
  // The pins that a saved test back to the first pad has.
  function testedBefore({net,home}){
   const before=new Set();
   for(const row of results())if(row.netId===net.id&&(row.state==='pass'||row.state==='fail')&&row.pins.has(home))for(const pin of row.pins)before.add(pin);
   return before;
  }
  // For the pins of an IC it is the closest pad, whether or not that was tested before.
  const nextOf=test=>test.net.large?L.nextPin(test):S.nextPin(test,view,run?new Set():testedBefore(test),redo);

  // --- What the user does ---
  // Shows a test as an action has made it, and puts it in the project in place of what that had of this net.
  function put(test,words=note.value){
   const {net,key}=test,pad=keepAs(net),{entry,place:at,probe}=stepsOf(net).toKeep(test,F.cleanNote(words),pad),other=one=>!ownOf(net)(one);
   place={id:net.id,...at};if(net.large)again=test.again;else chosen={key,pad:pad(test.home)};
   const item=project(),was=[item.unsavedTests.find(one=>!other(one))||null,item.probes.find(one=>!other(one))||null];
   if(JSON.stringify(was)===JSON.stringify([entry,probe])){refresh();return;}
   edit(({unsavedTests,probes})=>({unsavedTests:[...unsavedTests.filter(other),...(entry?[entry]:[])],probes:[...probes.filter(other),...(probe?[probe]:[])]}));
  }
  // What is left of the net in the project once its test is over.
  const without=net=>({unsavedTests,probes})=>{const own=ownOf(net),rest=net.large?L.atRest(probes.find(own)):null;return {unsavedTests:unsavedTests.filter(one=>!own(one)),probes:[...probes.filter(one=>!own(one)),...(rest?[rest]:[])]};};
  // The time counts from when what the last press did is on the screen: on a slow computer that alone can take longer than a
  // double click, and the second press would then be a result for the next pad, which nobody has touched.
  const justPressed=()=>performance.now()-tapped<DOUBLE_MS;
  const tooSoon=()=>{
   if(justPressed())return true;
   tapped=Infinity;requestAnimationFrame(()=>setTimeout(()=>{tapped=performance.now();}));return false;
  };
  function mark(result){
   const test=openTest(),pin=test&&nextOf(test);if(!test||pin===null||picking||tooSoon())return;
   asked=notice=null;const now=stepsOf(test.net).give(test,pin,result);if(run&&hasResult(now))keepAndGoOn(now);else put(now);
  }
  // Takes back a result and asks for that pad again. The held probe goes back to where it was for it, or to one on the
  // side that the pad needs.
  function undoPad(test,pin){
   const steps=stepsOf(test.net),back=steps.takeBack(test,pin),better=steps.betterHold(back,view,pin),now=better===null?back:steps.hold(back,better);
   picking=false;
   asked=null;notice=now.held===test.held?null:{pin:now.held,lost:now.marks.get(test.held)==='pass'?null:pin};put(now);
  }
  // On a large net: the test after an action that can have moved the held probe to a closer point.
  function go(test,now){asked=null;picking=false;notice=now.held===test.held?null:{pin:now.held,lost:null};put(now);}
  function holdOn(test,pin){asked=notice=null;picking=false;put(L.hold(test,pin));}
  // The pad that was clicked, or chosen in the list, while the app is waiting for one.
  function pick(test,pin){
   if(picking==='input'){go(test,L.setInput(test,pin));notice=null;refresh();return;}
   if(L.easy(test.net,pin)===true||L.canRest(test,pin))holdOn(test,pin);else say(cannotHold(test.net,pin));
  }
  function undo(){const test=openTest(),pin=test&&S.last(test);if(test&&pin===undefined&&run?.log.length&&!tooSoon()){undoRun();return;}if(test&&pin!==undefined&&!tooSoon())undoPad(test,pin);}
  function skip(){if(run){skipRun();return;}const test=openTest(),pin=test&&nextOf(test);if(test&&pin!==null&&!S.isDone(test.marks.get(pin)))put(stepsOf(test.net).skip(test,pin));}
  // restIsGood: the pads with no result have passed too. goOn: the test stays open, to go on from another pad.
  function save(restIsGood=false,goOn=false){
   const test=openTest();if(!test||!(restIsGood||test.given.size)||test.net.large&&saveButton.disabled)return;
   const {net}=test,pad=keepAs(net),testedAt=new Date().toISOString(),text=F.cleanNote(note.value),groups=stepsOf(net).groups(test,restIsGood);
   const made=groups.flatMap(({start,good,bad})=>rules.results({net,start:pad(start),good:good.map(pad),bad:bad.map(pad)})).map(one=>({id:view.newId(),...one,note:text,testedAt,withdrawnAt:null}));
   if(project().tests.length+made.length>F.LIMITS.tests){say('This project has as many tests as it can hold. Create another project to go on.');return;}
   const bad=made.filter(one=>one.result==='fail').length,good=groups.reduce((n,one)=>n+one.good.length,0),inside=box.contains(document.activeElement);
   finish();open=goOn;
   edit(without(net),made).then(problem=>{
    if(!problem)say(made.some(one=>one.scope==='net')?'Saved. The whole net passed.':bad?`Saved: ${bad} failed${good?`, ${good} checked`:''}.`:`Saved: ${good} checked.`);
   });
   if(!goOn){refresh();if(!goHome(net)&&inside)begin.focus({preventScroll:true});toOrigin();}
  }
  // --- Every pin of an IC, one after another ---
  // The probe is held on the pin, and the other one touches the closest pad of another part, or one
  // that it failed to connect to before; on ground and the main supplies
  // the pin is touched instead. Each result is saved at once, and the next pin follows.
  // Whether the pin on test has its result: one that counts, and not from another pin of the IC.
  function hasResult({net,given,marks}){
   const pin=net.pinOf.get(run.pin),own=one=>(S.idsOf(net,one)||[]).some(id=>run.own.includes(id));if(net.large)return given.has(pin)&&marks.get(pin)!=='loose';
   return [...given].some(([one,{from}])=>one===pin&&!own(from)||from===pin&&!own(one));
  }
  const recordsOf=(test,text='')=>{const {net}=test,pad=keepAs(net),testedAt=new Date().toISOString();return stepsOf(net).groups(test,false).flatMap(({start,good,bad})=>rules.results({net,start:pad(start),good:good.map(pad),bad:bad.map(pad)})).map(one=>({id:view.newId(),...one,note:text,testedAt,withdrawnAt:null}));};
  // Saves what the test has. Returns whether there was room for it.
  function keepRun(test){
   const made=recordsOf(test,F.cleanNote(note.value)).map(one=>one.padIds.some(id=>run.own.includes(id))?{...one,ic:run.ic}:one);if(project().tests.length+made.length>F.LIMITS.tests){say('This project has as many tests as it can hold. Create another project to go on.');return false;}
   quiet=true;try{finish();edit(without(test.net),made);}finally{quiet=false;}
   if(made.length)run.log.push({pad:run.pin,ids:made.map(one=>one.id)});return true;
  }
  // The pins that a pin failed to connect to, in the tests that still count. Only a pass to the same one clears that.
  function failedFrom(net,pin){return new Set(results().filter(row=>row.netId===net.id&&row.shown&&row.state==='fail'&&row.pins.has(pin)).flatMap(row=>[...row.pins]).filter(one=>one!==pin));}
  // A pin that failed to more than one pad stays on test until each has been tried again, or one fails again.
  function keepAndGoOn(test){
   const {net}=test,pin=net.pinOf.get(run.pin),failed=[...test.given.values()].some(one=>one.result==='fail');
   if(!keepRun(test))endRun();else if(!failed&&!net.large&&failedFrom(net,pin).size)openPin(run.pin);else goOn();
  }
  function goOn(){const id=run.next(results());if(id)openPin(id);else{const {name}=run;endRun();say(`Every pin of ${name} that can be tested has a result.`);}}
  function skipRun(){if(justPressed())return;run.skip();if(openTest()?.given.size&&!keepRun(openTest()))return;goOn();}
  // Takes back what was saved for the last pin, and asks for it again. A saved test is never deleted, only withdrawn.
  function undoRun(){
   const {pad,ids}=run.log.pop(),now=new Date().toISOString(),back=project().tests.filter(one=>ids.includes(one.id)&&!one.withdrawnAt).map(one=>({...one,withdrawnAt:now}));
   quiet=true;try{edit(one=>({}),back);}finally{quiet=false;}openPin(pad);
  }
  // Says when the app has turned the board over for the next pad, and where each probe goes. Not when the user turned it.
  function sayTurned({net,held},pin){
   const key=held+'\n'+pin,side=view.side(),turned=run.side!==side&&run.at!==key;Object.assign(run,{side,at:key});if(!turned||pin===null)return;
   const other=view.sideOf(padOn(net,held))!==side?` Keep the first probe on ${pinName(net,held)}, on the ${sideName(padOn(net,held))}.`:'';
   say(`Board turned over: now showing the ${view.sideName(side).toLowerCase()} side. Touch ${pinName(net,pin)}.${other}`);
  }
  // Ends it, with all results kept, and goes back to where it was started.
  function endRun(){const was=run;run=null;finish();open=false;home=null;refresh();if(was.go)was.go();else begin.focus({preventScroll:true});toOrigin();}
  function stopRun(){
   const test=openTest(),n=run.log.length;if(test?.given.size&&!keepRun(test))return;
   endRun();say(n?`Stopped. Results for ${count(n,'pin')} saved.`:'Stopped. No pin had a result yet.');
  }
  // ic: the ID of the IC, which its results note. own: its pads. now(id): the pin of this pad is on test. next(rows): the pad of the next pin by the saved tests, or null. skip(): the pin now on test is
  // to come last. about(rows): how far it has got: {pin, done, total, last}.
  function testPins({id,...what}){
   const was=run,test=was&&openTest();if(test?.given.size&&!keepRun(test))return;
   run={...what,pin:id,go:was?was.go:wayBack(),log:was?was.log:[],side:was?was.side:view.sideOf(what.own[0])};openPin(id);
  }
  function openPin(id){run.pin=id;run.now(id);const {go}=run;testPin({id,own:run.own});home=null;run.go=go;}

  // Where the board was when a test began, and the pad that it began at: {dot, side, at}. It goes back there when the test
  // is saved, stopped, discarded or closed (issue #375), and not when the user only clicks away from the test.
  let origin=null;
  function markOrigin(dot=view.selection()?.dot){
   const f=view.frame();if(f.scale)origin={dot,side:view.side(),at:{x:f.x,y:f.y,w:f.width/f.scale,h:f.height/f.scale}};
  }
  // A frame later, as the list of an IC's pins brings the IC into view when a test of one ends.
  function toOrigin(){
   const was=origin;origin=null;if(!was)return;
   requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(open)return;                                        // another test has begun
    cancelAnimationFrame(slide);const tabBack=wayBack();   // selecting a pad shows Connection details
    if(was.dot&&view.selection()?.dot!==was.dot){view.select(was.dot);tabBack?.();}
    if(view.side()!==was.side)view.turnTo(was.side);view.move(was.at);
    const pad=was.dot&&view.box(was.dot),{x,y,w,h}=was.at;if(pad&&(Math.abs(pad.x-x)>w/2||Math.abs(pad.y-y)>h/2))showBoxes([pad]);
   }));
  }
  // A test that was started from the Project tab goes back there when it ends. Returns whether it did.
  function goHome(net){const was=home;home=null;if(was?.net!==net.id)return false;was.go();return true;}
  // Nothing of the test that was open is left on screen.
  function finish(){icOnTest=null;chosen=place=notice=asked=null;redo=new Set();picking=false;again=new Set();note.value=noteWas='';noteOpen=false;noteFor=null;}
  // Throws away what was given for this net since it was last saved, and closes the test. Saved tests are not touched.
  function askToDiscard(){
   const test=openTest();if(!test)return;const n=test.given.size;
   ask(dropButton,'Discard this test?',[make('p','',...(n?[`The ${n===1?'result':n+' results'} you have given on `,make('b','',view.title()),` will be lost${note.value.trim()?', with the note':''}. `]:['The note will be lost. ']),'Tests that you have already saved are kept.')],[
    ['Discard test',()=>{
     if(openTest()?.net!==test.net)return;
     finish();open=false;edit(without(test.net)).then(problem=>{if(!problem)say('Test discarded. Nothing was saved.');});refresh();goHome(test.net);toOrigin();
    },'is-danger']]);
  }
  // Clears what was given for this net since it was last saved, and begins again. The note stays.
  function askToRestart(event){
   const test=openTest();if(!test||justPressed())return;const n=test.given.size,byKey=event.detail===0;
   ask(restart,'Start this test again?',[make('p','',`The ${n===1?'result':n+' results'} you have given on `,make('b','',view.title()),' will be cleared. Tests that you have already saved are kept.')],[
    ['Start again',()=>{
     const now=openTest();if(now?.net!==test.net)return;
     asked=notice=null;picking=false;put(stepsOf(now.net).restart(now));if(byKey)pass.focus({preventScroll:true});else document.activeElement?.blur();
    },'is-danger']]);
  }
  function askForRest(){
   const test=openTest();if(!test)return;const left=S.queue(test,view).length;
   ask(rest,'Mark the rest as checked?',[make('p','',`This says that you tested the other ${count(left,'pad')} on `,make('b','',view.title()),` on the real board and that ${left===1?'it':'each one'} checked out. Pads you marked as failed stay failed.`)],[
    ['Yes, they checked out',()=>{if(openTest()?.net===test.net)save(true);},'is-pass']]);
  }
  // Results are for pads tested back to the first one. A pad that has passed is joined to it, so holding that one loses
  // nothing. The results say nothing about any other pad, so the user chooses what becomes of them.
  function changeHeld(pin){
   const test=openTest();if(!test||pin===test.held)return;
   if(test.net.large){if(pin==='')picking=true;else holdOn(test,pin);return;}
   if(!test.net.pins.has(pin))return;notice=null;const {net,given,held}=test,n=given.size,one=n===1;
   if(S.canHold(test,pin)||!n){put(S.hold(test,pin));return;}
   ask(first,'Keep the probe on another pad?',[make('p','',`${count(n,'result')} that you have not saved ${one?'was':'were'} tested back to `,make('b','',pinName(net,held)),`, so ${one?'it does':'they do'} not count for `,make('b','',pinName(net,pin)),'.')],[
    ['Save the results first',()=>{if(openTest()?.net!==net)return;save(false,true);chosen={key:test.key,pad:keepAs(net)(pin)};refresh();}],
    ['Clear and change',()=>{const now=openTest();if(now?.net===net)put(S.hold({...now,given:new Map(),marks:new Map()},pin));},'is-danger']]);
  }

  // --- The panel. Its parts stay the same ones, so the focus is never lost ---
  const chips=make('div','test-chips'),retest=make('div','test-info is-warning',make('b','','Board data changed: retest'),make('p','','The app\u2019s data for this net has changed since a test on it, for example because a mistake in it was corrected. The result may no longer be valid. Test it again to be sure.'));
  // showResult: on a large net, a pad that a saved test already has shows its result first.
  function openHere(showResult){
   home=null;open=true;picking=false;const test=openTest();if(test?.net.large)put(L.begin(test,test.net.pinOf.get(view.selection().dot)??null,showResult));else refresh();
   (pass.disabled?saveButton.disabled?first:saveButton:pass).focus({preventScroll:true});
  }
  const begin=button('',()=>{markOrigin();openHere(false);},'is-primary test-begin');
  const first=make('select'),nextName=make('b'),nextChips=make('span','test-chips'),touchWord=make('b','test-word is-next','TOUCH'),touchText=make('span'),nextLine=make('div','test-next-name',nextName,nextChips);
  const pass=button('\u2713 Pass',()=>mark('pass'),'is-pass test-grow'),fail=button('\u00d7 Fail',()=>mark('fail'),'is-danger test-grow'),skipButton=button('Skip',skip),back=button('Undo last test',undo,'test-link test-undo'),stopButton=button('Stop and save',stopRun,'test-wide test-stop'),headWords=make('b','test-grow','Continuity test'),runWords=make('div','test-run');
  const turn=button('Turn the board over',()=>{const test=openTest(),pin=test&&nextOf(test);if(test&&pin!==null)view.turnTo(view.sideOf(padOn(test.net,pin)));},'test-wide');
  const apart=make('div','test-info is-apart'),moved=make('div','test-info is-move'),adrift=make('div','test-info is-adrift');
  const map=window.PCBTestMap.create({view,rules}),mapNote=make('p','muted test-map-note');
  const fill=make('i'),bar=make('div','test-bar',fill),progress=make('p','muted test-progress'),saveButton=button('',()=>{if(!justPressed())save();},'test-grow'),savePart=button('Save what you have so far',()=>save(),'test-link'),rest=button('Mark the rest as checked',askForRest,'test-link'),dropButton=iconButton('bin','Discard test',askToDiscard);
  const note=make('textarea'),noteLabel=make('label','test-note-label','Note (optional)'),keepNote=iconButton('pass','Save note',()=>endNote(true)),dropNote=iconButton('x','Cancel',()=>endNote(false)),noteTools=make('div','test-note-tools',keepNote,dropNote),noteField=make('div','test-field',noteLabel,make('div','test-note',note,noteTools));
  const addNote=iconButton('pencil','Add note',()=>{if(justPressed())return;noteOpen=true;noteWas='';refresh();note.focus({preventScroll:true});noteField.scrollIntoView({block:'nearest'});}),restart=iconButton('restart','Start this test again',askToRestart);
  // Once nothing is left to test, what can be done with the test takes the place of Pass, Fail and Skip. The second press of
  // a double click on Pass is then on Save test, so those buttons ask justPressed().
  const give=make('div','test-row test-give',pass,fail,skipButton),end=make('div','test-row test-end',saveButton,addNote,restart);
  const next=make('div','test-next',make('div','muted',touchWord,touchText),nextLine,give,end,noteField,apart,turn);
  const testHead=make('div','test-row test-head'),mapCount=make('span','muted'),mapBar=make('div','test-map-bar',make('b','','Net map'),mapCount);

  // The test and its map can each be in a window over the board.
  const windows=window.PCBFloatWindows.create({area:boardArea,read:preference.read,keep:preference.keep}),redraw=()=>{const test=openTest();if(test){drawMap(test);windows.put();drawMarks(test);}},toggled=()=>{followed='';refresh();};
  const testWindow=windows.add({id:'testWindow',key:'testWindow',label:'Continuity test',handle:testHead,least:264,begin:width=>({x:width,y:8,w:300}),fits:(width,height)=>width>=460&&height>=400,changed:redraw,toggled});
  const mapWindow=windows.add({id:'testMapWindow',key:'testMapWindow',label:'Net map',handle:mapBar,least:150,tall:true,begin:width=>({x:8,y:Infinity,w:Math.min(320,width*.5)}),changed:redraw,toggled});
  const testButton=testWindow.toggleButton('testUndock','test'),mapButton=mapWindow.toggleButton('testMapUndock','map'),mapHome=make('div','test-map-home',map.el,mapNote,mapButton);
  testWindow.el.classList.add('test-panel');mapWindow.el.classList.add('test-map-window');mapWindow.el.prepend(mapBar);

  testHead.append(headWords,dropButton,testButton,iconButton('x','Close test',()=>{
   if(run){stopRun();return;}
   const test=openTest(),given=test?.given.size;open=picking=false;asked=notice=null;
   // With no result on a large net, the next test begins where the user begins it.
   again=new Set();if(test?.net.large&&!given){place=null;if(project().probes.some(one=>ownOf(test.net)(one)&&one.fixed))edit(({probes})=>({probes:without(test.net)({unsavedTests:[],probes}).probes}));}
   refresh();if(!test||!goHome(test.net))begin.focus({preventScroll:true});toOrigin();if(given)say('Test closed. Your results are kept, so you can carry on later.');
  }));
  const box=make('div','test-box',testHead,runWords,make('label','test-field',make('span','',make('b','test-word is-first','HOLD'),'Keep one probe on'),first),
   next,moved,adrift,make('div','test-count',bar,progress),mapHome,back,stopButton,make('div','test-row test-part',rest,savePart));
  for(const el of [nextLine,moved,adrift])el.setAttribute('role','status');
  for(const [el,id] of [[first,'testFirstPad'],[note,'testNote'],[begin,'testBegin'],[saveButton,'testSave'],[savePart,'testSavePart'],[restart,'testRestart'],[stopButton,'testStop'],[rest,'testRest'],[dropButton,'testDiscard'],[addNote,'testAddNote'],[keepNote,'testNoteSave'],[dropNote,'testNoteCancel']])el.id=id;
  bar.setAttribute('aria-hidden','true');note.rows=2;note.maxLength=F.LIMITS.note;note.autocomplete='off';noteLabel.htmlFor='testNote';
  const key=(el,name)=>{const cap=make('kbd','',name);cap.setAttribute('aria-hidden','true');el.append(cap);el.setAttribute('aria-keyshortcuts',name);};
  key(pass,'P');key(fail,'X');key(back,'U');
  panel.replaceChildren(chips,retest,begin,box);
  // What is different on ground and the main supplies.
  const change=(act)=>()=>{const test=openTest();if(test?.net.large)act(test);};
  const supply=window.PCBSupplyPanel.create({board:view.board,rules,steps:L,pinName,title:view.title,chip:(text,look)=>chip(text,look),
   parts:{next,nextName,nextChips,touchWord,touchText,apart,turn,pass,fail,skipButton,adrift,progress,fill,mapCount,saveButton},
   act:{
    showHeld:change(showHeld),
    stopPicking(){picking=false;refresh();},pickInput(){picking='input';refresh();},
    checkHeld:change(test=>go(test,L.checkHeld(test))),hold:pin=>change(test=>holdOn(test,pin))(),
    goOn:change(test=>go(test,L.choose(test,L.queue(test)[0]))),testAgain:pins=>change(test=>go(test,L.testAgain(test,pins)))()
   }});
  const {cannotHold}=supply;
  first.parentElement.after(supply.held);next.after(supply.suspect);apart.after(...supply.buttons);

  // The tick and the cross of the note. Without either, what was typed is kept as soon as the focus leaves it, so that it is
  // not lost, and the cross can still bring back what was there before. A note with no words is no note.
  function endNote(keep){
   const test=openTest();if(!test)return;
   note.value=F.cleanNote(keep?note.value:noteWas);noteOpen=false;if(note.value!==(test.entry?.note||''))put(test);else refresh();
   (end.hidden?pass.disabled?first:pass:noteField.hidden?addNote:saveButton).focus({preventScroll:true});
  }
  // As high as its words, up to what the style sheet allows.
  function sizeNote(){if(noteField.hidden)return;const {scrollTop}=note;note.style.height='auto';note.style.height=note.scrollHeight+note.offsetHeight-note.clientHeight+'px';note.scrollTop=scrollTop;}
  note.addEventListener('input',sizeNote);
  note.addEventListener('focus',()=>{if(!noteOpen){noteOpen=true;noteWas=note.value;noteTools.hidden=false;sizeNote();}});
  // The focus stays in the note until the tick or the cross has done its work.
  noteTools.addEventListener('mousedown',event=>event.preventDefault());
  note.addEventListener('change',()=>{const test=openTest();if(test&&F.cleanNote(note.value)!==(test.entry?.note||''))put(test);});
  stopButton.addEventListener('mousedown',event=>event.preventDefault());
  begin.addEventListener('keydown',event=>{if(event.repeat)event.preventDefault();});   // Enter held down on Save test
  first.addEventListener('change',()=>{changeHeld(first.value);refresh();});
  // After a click with the mouse no control keeps the focus, or Space, which turns the board over, would press it again.
  let byMouse=false;
  for(const part of [panel,testWindow.el,mapWindow.el])part.addEventListener('click',event=>{const el=document.activeElement;if(event.detail>0&&el?.tagName==='BUTTON'&&el.closest('.test-panel,.test-window'))el.blur();});
  first.addEventListener('pointerdown',()=>{byMouse=true;});first.addEventListener('keydown',()=>{byMouse=false;});
  first.addEventListener('change',()=>{if(byMouse)first.blur();});

  // --- The keys ---
  const stay=()=>say('You are testing a net. Close the test to choose another one.');
  // Before the board's own shortcuts, so that Esc does not clear the selection in the middle of a test.
  document.addEventListener('keydown',event=>{
   if(event.key!=='Escape'||document.querySelector('dialog[open]')||!openTest())return;
   event.preventDefault();if(picking){picking=false;refresh();}else if(event.target===note)endNote(false);else stay();
  },true);
  document.addEventListener('keydown',event=>{
   const K=window.PCBKeyboard,test=K&&openTest();if(!test||event.defaultPrevented||event.isComposing||event.repeat||event.ctrlKey||event.altKey||event.metaKey||document.querySelector('dialog[open]'))return;
   const action=K.testAction(event.key);if(!action||K.isTextEntry(event.target)&&!(event.target===first&&action!=='save'))return;
   if(action==='save'){if(nextOf(test)!==null||K.isPressable(event.target))return;save();}
   else if(action==='undo')undo();else mark(action);
   event.preventDefault();
  });

  // --- Showing it ---
  const chip=(text,look='')=>make('span','test-chip '+look,text);
  // Puts the test and the map each in the panel or in its window.
  function putParts(on){
   const out=testWindow.on,mapOut=mapWindow.on;testWindow.show(on&&out);mapWindow.show(on&&mapOut);mapHome.classList.toggle('is-out',mapOut);
   if(out&&box.parentElement!==testWindow.el)testWindow.el.prepend(box);if(!out&&box.parentElement!==panel)panel.append(box);
   if(mapOut&&map.el.parentElement!==mapWindow.el){mapBar.append(mapButton);mapBar.after(map.el,mapNote);}
   if(!mapOut&&map.el.parentElement!==mapHome)mapHome.append(map.el,mapNote,mapButton);
   testWindow.showButton();mapWindow.showButton();windows.put();
  }
  // On a large net, with the results of saved tests too.
  const marksOf=({net,past,marks})=>net.large?new Map([...past,...marks]):marks;
  // The map of a large net has every result that counts, the power input's and the held pad's among them.
  const knownOf=({newest,marks})=>new Map([...[...newest].filter(([,one])=>one.counts||one.result==='fail').map(([pin,{result}])=>[pin,result]),...marks]);
  // On ground, the pins that the copper between can be green for: those that passed, and the points that need no test.
  const betweenOf=test=>L.keepsToPoints(test)?{partOf:pin=>L.partOf(test.net,pin),good:pin=>test.roots.has(pin)||test.newest.get(pin)?.result==='pass'&&test.newest.get(pin).counts}:null;
  function drawMap(test){
   const {net,home,held}=test,sparse=net.large,marks=sparse?knownOf(test):new Map(test.marks),groups=sparse?[]:S.groups(test).filter(one=>one.good.length).map(({start,good})=>({pins:[start,...good],joined:start===home}));
   if(groups.some(one=>one.joined))for(const pin of [home,held])marks.set(pin,'pass');
   const out=mapWindow.on,width=Math.round(out?mapWindow.el.clientWidth:mapHome.clientWidth-2)||270,height=out?Math.max(80,Math.min(width*.8,boardArea.clientHeight-100)):150;
   const between=sparse?betweenOf(test):null;mapNote.textContent=between?'Green: between neighbouring parts that have both passed. It does not show which copper joins them.':'Part of the route is not certain, so it stays red until every pad has passed.';
   mapNote.hidden=!map.show({net,held,next:nextOf(test),marks,groups,room:{width,height:Math.round(height),clear:out?0:32},sparse,between});
  }
  const words=all=>all.length<2?all.join(''):all.slice(0,-1).join(', ')+' and '+all.at(-1);
  function drawPanel(test){
   panel.hidden=!test;const on=Boolean(test)&&isOpen();body.classList.toggle('is-testing',on);if(!on)putParts(false);
   if(!test){shownOpen=false;return;}
   const {net,home,held,marks,given}=test,status=rules.status(results(),net.id),total=net.pins.size,looseOnes=[...marks].filter(([,one])=>one==='loose').map(([pin])=>pin),loose=looseOnes.length,done=marks.size+1-loose,failed=[...marks.values()].filter(one=>one==='fail').length;
   chips.replaceChildren(...(!status.tested?[chip('Not tested')]:net.large?supply.chips(test,results()):status.whole?[chip('\u2713 Whole net verified','is-good')]:[...(status.failed?[chip('\u00d7 Has a failed test','is-bad')]:[]),...(status.part?[chip('Partly verified','is-good')]:[])]),...(status.retest?[chip('Retest','is-warning')]:[]));
   retest.hidden=!status.retest;begin.hidden=on;box.hidden=!on;
   begin.classList.toggle('is-primary',!status.whole||status.retest||given.size>0);
   begin.textContent=net.large?supply.beginText(test):given.size?`Carry on testing this net: ${done} of ${count(total,'pad')}${loose?`, ${loose} not joined`:''}`:status.tested?'Test this net again':'Test this net';
   // A test that has just been opened is brought into view.
   if(on&&!shownOpen&&!testWindow.on)requestAnimationFrame(()=>{const own=box.getBoundingClientRect(),room=body.getBoundingClientRect();if(own.bottom>room.bottom)body.scrollTop+=own.top-room.top-4;});
   shownOpen=on;if(!on)return;
   if(noteFor!==net.id){noteFor=net.id;noteOpen=false;note.value=noteWas=test.entry?.note||'';}
   else if(document.activeElement!==note&&test.entry)note.value=test.entry.note;
   const pin=nextOf(test),ready=pin===null&&given.size>0,focus=document.activeElement;
   noteField.hidden=!(noteOpen&&ready)&&!note.value;addNote.hidden=!noteField.hidden;noteTools.hidden=!noteOpen;
   moved.hidden=notice?.pin!==held;
   if(!moved.hidden){
    const both=pin!==null&&S.together(net,held,pin,view),where=sideName(padOn(net,held));
    moved.replaceChildren(make('b','',`Move the fixed probe ${notice.lost?'back ':''}to ${pinName(net,held)}`),make('p','',net.large?supply.whyMoved(test):(notice.lost?`${pinName(net,notice.lost)} is not proven any more. `:held===home?'':`It is joined to ${pinName(net,home)}, because you tested it. `)+(both?`Both probes can now be on the ${where}.`:`${pinName(net,held)} is on the ${where}.`)));
   }
   if(!net.large){adrift.hidden=!loose;if(loose)drawAdrift(test,looseOnes);}
   // Written again only when it is different, so that a list that is open is not closed.
   const choices=net.large?supply.choices(test):[...net.pins.keys()].map(one=>[one,pinName(net,one)]),choicesAre=JSON.stringify(choices);
   if(filledFor!==choicesAre){filledFor=choicesAre;first.replaceChildren(...choices.map(([value,text])=>{const option=make('option','',text);option.value=value;return option;}));}
   first.value=picking===true?'':held;
   if(!net.large||pin!==null)drawNext(test,pin,total-done);
   if(net.large)supply.draw(test,pin,picking);else supply.hide();
   putParts(true);sizeNote();drawMap(test);windows.put();rest.hidden=net.large||done>=total;dropButton.hidden=!test.entry;back.hidden=S.last(test)===undefined;
   if(!net.large)drawTotals(test,{done,total,failed,loose});
   drawRun();
   if(ready)key(saveButton,'Enter');else saveButton.removeAttribute('aria-keyshortcuts');
   savePart.hidden=ready||saveButton.disabled;
   if(run)savePart.hidden=rest.hidden=dropButton.hidden=true;
   // The focus goes with the buttons, before those that had it are gone.
   end.hidden=!ready;if(!ready)give.hidden=false;
   if(give.contains(focus)&&pin===null)(ready&&!saveButton.disabled?saveButton:first).focus({preventScroll:true});
   else if(end.contains(focus)&&!ready)(pass.disabled?first:pass).focus({preventScroll:true});
   give.hidden=ready;
  }
  // What is different while every pin of an IC is tested.
  function drawRun(){
   headWords.textContent=run?'Testing the pins of '+run.name:'Continuity test';runWords.hidden=stopButton.hidden=!run;skipButton.textContent=run?'Skip pin':'Skip';if(!run)return;
   const {pin,done,total,last}=run.about(results()),width=total?done/total*100+'%':'0';back.hidden=back.hidden&&!run.log.length;skipButton.disabled=last;
   runWords.replaceChildren(make('b','',`Pin ${pin}`),make('span','muted',`${done} of ${count(total,'pin')} tested`));fill.style.width=width;progress.replaceChildren('Each result is saved, and the next pin follows.');
  }
  function drawTotals({given},{done,total,failed,loose}){
   mapCount.textContent=`${done} of ${count(total,'pad')}`+(failed?`, ${failed} failed`:'');fill.style.width=done/total*100+'%';
   progress.replaceChildren(`${done} of ${count(total,'pad')}`,...(failed?[', ',make('span','is-bad',`${failed} failed`)]:[]),...(loose?[', ',make('span','is-loose',`${loose} not joined`)]:[]));
   saveButton.disabled=!given.size;saveButton.classList.toggle('is-danger',failed>0);saveButton.classList.toggle('is-pass',!failed&&!loose);
   saveButton.textContent=!given.size?'Save test':failed||loose?`Save test: ${[...(failed?[`\u00d7 ${failed} failed`]:[]),`${done-1-failed} checked`,...(loose?[`${loose} not joined`]:[])].join(', ')}`:'Save test: \u2713 Pass';
  }
  // The pads whose results do not count, and what would make them count again.
  function drawAdrift({net,home,given},pins){
   const roots=[...new Set(pins.map(pin=>{const seen=new Set();let one=given.get(pin).from;while(one!==home&&!seen.has(one)&&given.get(one)?.result==='pass'){seen.add(one);one=given.get(one).from;}return one;}))];
   const from=words(roots.map(pin=>pinName(net,pin))),one=pins.length===1,again=roots.every(pin=>given.get(pin)?.result!=='fail');
   const names=pins.length>4?pins.slice(0,4).map(pin=>pinName(net,pin)).join(', ')+` and ${pins.length-4} more`:words(pins.map(pin=>pinName(net,pin)));
   adrift.replaceChildren(make('b','',`${count(pins.length,'pad')} not joined to the rest`),make('p','',`${names} ${one?'was':'were'} tested from ${from}. `+(again?`Pass ${from} again and ${one?'it counts':'they all count'} again.`:`${one?'It has':'They have'} to be tested again.`)));
  }
  // The pad to touch, or that there is none left. left: how many have no result.
  function drawNext({net,held,marks},pin,left){
   const isDone=pin===null,name=isDone?'Every pad on this net has been tested':pinName(net,pin);
   next.classList.toggle('is-done',isDone);pass.disabled=fail.disabled=isDone;touchWord.textContent=isDone?'\u2713 DONE':'TOUCH';touchText.textContent=isDone?'Nothing left to test':'Now touch the other probe to';
   if(nextName.textContent!==name)nextName.textContent=name;          // so that a screen reader reads it only when it is new
   if(isDone){nextChips.replaceChildren();apart.hidden=turn.hidden=skipButton.disabled=true;return;}
   const pad=padOn(net,pin),where=view.sideOf(pad),given=S.isDone(marks.get(pin))?marks.get(pin):null;
   nextChips.replaceChildren(...(given?[given==='fail'?chip('\u00d7 Failed','is-bad'):chip('\u2713 Checked','is-good')]:[]),...(where!==view.sideOf(padOn(net,held))?[chip(view.sideName(where)+' side')]:[]));
   apart.hidden=S.together(net,held,pin,view)||Boolean(given);
   if(!apart.hidden){
    const more=net.large?0:[...net.pins.keys()].filter(one=>one!==pin&&one!==held&&!marks.has(one)&&S.reaches(net,one,where,view)).length;
    apart.replaceChildren(make('b','','One probe on each side, just for this test.'),...(more?[make('p','',`If it is good, you can test the ${more===1?'last pad':`other ${more} pads`} on the ${sideName(pad)} from here.`)]:[]));
   }
   turn.hidden=where===view.side();skipButton.disabled=Boolean(given)||left<2;
  }

  // --- The list of connected pads. js/loupe.js writes it again whenever another connection is shown ---
  function readList(){padRows=new Map([...list.querySelectorAll('tr[data-dot]')].map(row=>[row.dataset.dot,row]));}
  function drawList(test){
   if(!padRows.values().next().value?.isConnected)readList();
   if(!test){
    for(const row of padRows.values()){row.classList.remove('is-tested','is-loose');row.querySelector('.test-state')?.remove();row.querySelector('.test-take')?.remove();const name=row.querySelector('button.test-link');if(name)name.replaceWith(make('strong','',name.textContent));}
    return;
   }
   const {net,home,held,given,proved,failed}=test,marks=marksOf(test),large=net.large;
   for(const [id,row] of padRows){
    const pin=net.pinOf.get(id);if(pin===undefined)continue;
    const cell=row.children[1],strong=cell.querySelector('strong');
    // A button, so that a pad can be chosen with the keyboard too.
    if(strong){const name=make('button','test-link',strong.textContent);name.type='button';name.title='Show on the board, and test it next';strong.replaceWith(name);}
    const mark=marks.get(pin),text=pin===held?(large?failed?'\u00d7 Failed':proved?'\u2713 Fixed probe':'Fixed probe':held===home?'\u2713 First pad':'\u2713 Fixed probe'):large&&pin===home?'Power input':{pass:pin===home?'\u2713 First pad':'\u2713 Checked',fail:'\u00d7 Failed',loose:'? Not joined'}[mark]||'';
    row.classList.toggle('is-tested',Boolean(text));row.classList.toggle('is-loose',mark==='loose');
    let state=row.querySelector('.test-state'),take=row.querySelector('.test-take');
    if(!text)state?.remove();
    else{if(!state){state=make('span','test-state');cell.append(state);}if(state.textContent!==text)state.textContent=text;state.classList.toggle('is-bad',mark==='fail');state.classList.toggle('is-loose',mark==='loose');}
    if(!given.has(pin))take?.remove();
    else if(!take){
     take=make('button','test-link test-take','Undo');take.title='Take back this result and test the pad again';take.setAttribute('aria-label','Undo '+pinName(net,pin));
     take.addEventListener('click',event=>{event.stopPropagation();const now=openTest();if(now?.given.has(pin))undoPad(now,pin);});row.lastElementChild.append(take);
    }
   }
   // The held pad is at the top of the list, and then the rest of the part that is being tested.
   const table=list.querySelector('tbody'),top=[held,...(large?L.pinsOf(test):[])].flatMap(pin=>S.idsOf(net,pin)).map(id=>padRows.get(id)).filter(Boolean);
   if(table&&top.some((row,n)=>table.children[n]!==row))table.prepend(...top);
  }

  // --- The board ---
  const marksOn=window.PCBTestMarks.create({layer,view,pinName,padName,sideName,covered:windows.rects});
  function drawMarks(test){
   const own=lit&&project()&&current()?.net.pinOf.has(lit)?lit:null;
   const large=test?.net.large,switches=large&&!picking?test.verified.filter(pin=>L.canHold(test,pin)):[];
   marksOn.show(test&&{...test,marks:marksOf(test),next:nextOf(test),moving:notice?.pin===test.held,asked,switches,answerHeld:answerAtHeld(test,nextOf(test))},own,project()?{points:points.marks(),pointed,ic:project()?icPads(results()):[]}:{});
  }
  // Moves the view to the held pad.
  function showHeld({net,held}){
   const id=padOn(net,held);if(view.sideOf(id)!==view.side())view.turnTo(view.sideOf(id));
   const b=view.box(id),f=view.frame(),free=windows.freeArea(f.width,f.height),each=NEAR/free.w;if(!b)return;cancelAnimationFrame(slide);
   view.move({x:b.x-(free.x+free.w/2-f.width/2)*each,y:b.y-(free.y+free.h/2-f.height/2)*each,w:f.width*each,h:f.height*each});
  }

  // --- Verified Ground and Power, in the Project tab ---
  // Moves the board to a pad and marks it, and leaves the Project tab open.
  function pointAt(net,pin){
   const id=padOn(net,pin);if(view.sideOf(id)!==view.side())view.turnTo(view.sideOf(id));
   const b=view.box(id),f=view.frame(),w=Math.min(f.width/f.scale,view.fullWidth()/3);pointed=id;
   cancelAnimationFrame(slide);if(b)view.move({x:b.x,y:b.y,w,h:w*f.height/f.width});drawMarks(openTest());
  }
  // Opens the test of a net with the probe on a pad. A test that was part done goes on with the part that it was at.
  function holdPoint(net,pin,mouse){
   const go=wayBack();
   const {unsavedTests,probes}=project(),own=ownOf(net),id=padOn(net,pin),was=probes.find(own),part=unsavedTests.find(own)?.results.length?was?.part??null:null;
   finish();place={id:net.id,net:id,held:id,next:null,part,input:was?.input??null,doubt:was?.doubt??null,fixed:true};open=true;
   view.select(id,true);showConnection();const test=openTest();if(test){put(test,test.entry?.note||'');if(nextOf(test)===null)showHeld(test);}
   home=go&&{net:net.id,go};if(!mouse)(pass.disabled?first:pass).focus({preventScroll:true});
  }
  // Moves the board to these pads, all of them in view and clear of an undocked panel, on the side that it shows if one of them can be seen there.
  function showPads(ids){
   const known=ids.filter(id=>rows.has(id)),net=known.length&&rules.netOf(known.at(-1));if(!net)return;
   if(!known.some(id=>S.idsOf(net,rules.startOf(net,id)).some(one=>view.sideOf(one)===view.side())))view.turnTo(view.sideOf(known[0]));
   showBoxes(known.map(view.box).filter(Boolean));
  }
  // Moves the board to these places, as boxes of the view.
  function showBoxes(boxes){
   const f=view.frame();if(!boxes.length)return;
   const [x0,x1]=[b=>b.x-b.width/2,b=>b.x+b.width/2].map((edge,n)=>(n?Math.max:Math.min)(...boxes.map(edge))),[y0,y1]=[b=>b.y-b.height/2,b=>b.y+b.height/2].map((edge,n)=>(n?Math.max:Math.min)(...boxes.map(edge)));
   const over=view.panelRect(),free=windows.freeArea(f.width,f.height,over?[over]:[]),each=Math.min(view.fullWidth(),Math.max(NEAR,(x1-x0)*1.5,(y1-y0)*1.5*free.w/free.h))/free.w;
   cancelAnimationFrame(slide);view.move({x:(x0+x1)/2-(free.x+free.w/2-f.width/2)*each,y:(y0+y1)/2-(free.y+free.h/2-f.height/2)*each,w:f.width*each,h:f.height*each});boardArea.scrollIntoView({block:'nearest'});
  }
  // Opens a test of the pads that a saved one had, which come first. Results that are not saved yet are kept.
  function testAgain({test,from}){
   const ids=test.padIds.filter(id=>rules.netOf(id)),net=ids.length&&rules.netOf(ids.at(-1));if(!net)return;
   const own=ids.filter(id=>net.pinOf.has(id)),go=wayBack(),start=net.large?own.at(-1):own[0];
   markOrigin(start);finish();view.select(start,true);showConnection();if(!testWindow.on)view.showPanel();
   redo=new Set(own.map(id=>net.pinOf.get(id)));openHere(false);
   // On ground and the main supplies that alone would go to the next pin of the part that has no result. On other nets, a
   // pad of it that was skipped before is not left until last.
   const pins=[...redo].filter(pin=>pin!==from),now=openTest();
   if(now?.net===net&&net.large&&pins.length)put(L.testAgain(now,pins));else if(now?.net===net&&!net.large&&now.skipped.some(pin=>redo.has(pin)))put({...now,skipped:now.skipped.filter(pin=>!redo.has(pin))});
   home=go&&{net:net.id,go};
  }
  // Saves what a test that was left part done from another pad has, as its own test. Returns whether there was room for it.
  function putAside(net,pin){
   const was=current(),entry=was?.net===net?was.entry:null;if(!entry||was.home===pin)return true;
   const text=F.cleanNote(entry.note),made=recordsOf(was,text);if(project().tests.length+made.length>F.LIMITS.tests){say('This project has as many tests as it can hold. Create another project to go on.');return false;}
   const drop=without(net),pad=keepAs(net)(pin);
   quiet=true;try{edit(one=>{const rest=drop(one);return made.length||!text?rest:{...rest,unsavedTests:[...rest.unsavedTests,{...entry,start:pad,results:[],skipped:[]}]};},made);}finally{quiet=false;}
   if(made.length)say(`The ${made.length===1?'result':'results'} you had not saved from ${pinName(net,was.held)} ${made.length===1?'is':'are'} now saved. This test begins at ${pinName(net,pin)}.`);return true;
  }
  // Tests one pin of an IC, by a pad of it: own has the pads of the IC. Pads of other parts come first, as a pass between two
  // pins of the IC says nothing of either. The probe is held on this pin, but on a large net. So a test of the net that was
  // left part done from another pad is not gone on with: its results are saved, and this one begins.
  function testPin({id,own}){
   const net=rules.netOf(id);if(!net)return;const go=wayBack(),pin=net.pinOf.get(id);
   // Nothing is told of this until the test is open, or the pin list would take the one before as over and move the view.
   if(!run||!origin)markOrigin(id);       // the pins of an IC, one after another, began at the first
   quiet=true;try{finish();view.select(id,true);showConnection();if(!testWindow.on)view.showPanel();}finally{quiet=false;}
   if(!net.large&&!putAside(net,pin)){run=null;return;}
   if(!net.large){
    const failed=run?failedFrom(net,pin):new Set();
    redo=failed.size?failed:new Set([...net.pins].filter(([,ids])=>!ids.some(one=>own.includes(one))).map(([one])=>one));
   }
   openHere(false);icOnTest={net:net.id,own};const now=openTest();
   if(now?.net===net&&pin!==now.held){
    if(net.large){if(now.past.has(pin)||now.newest.get(pin)?.result==='fail')put(L.testAgain(now,[pin]));}
    else if(!now.given.has(pin))put(S.choose(now,pin));
   }
   home=go&&{net:net.id,go};drawMarks(openTest());
  }
  // Whether the held probe is on the IC on test, and the other one is not. The tick and the cross are then at the IC.
  function answerAtHeld({net,held},next){
   const isOwn=pin=>S.idsOf(net,pin).some(id=>icOnTest.own.includes(id));return icOnTest?.net===net.id&&next!==null&&isOwn(held)&&!isOwn(next);
  }
  const points=window.PCBPowerPoints.create({view,rules,steps:L,project,saved:results,pinName,sideName,show:pointAt,hold:holdPoint,preference,changed(){pointed=null;drawMarks(openTest());}});

  // Turns the board over when the next pad is on the other side. Once for each next pad, so the user can turn it back.
  // It says whether it did, as the change of side has then drawn everything again.
  function turnToNext(test){
   const pin=test&&nextOf(test),key=!test||pin===null?'':[test.net.id,test.held,pin].join('\n');if(key===turned)return false;
   turned=key;if(!key)return false;
   const goal=view.sideOf(padOn(test.net,pin));if(goal===view.side())return false;
   view.turnTo(goal);return true;
  }
  // Moves the view only if the next pad or the held one is out of it or under a window, is too small to make out, or they
  // are too close together.
  function follow(test){
   const pin=test&&nextOf(test),key=!test||pin===null?'':[test.net.id,test.held,pin,view.side()].join('\n');if(key===followed)return;
   followed=key;cancelAnimationFrame(slide);if(!key)return;
   const f=view.frame(),a=view.box(padOn(test.net,test.held)),b=view.box(padOn(test.net,pin));if(!a||!b||!f.scale)return;
   const w=f.width/f.scale,h=f.height/f.scale,gap=Math.hypot(a.x-b.x,a.y-b.y)*f.scale,edge=Math.max(w*.05,58/f.scale),all=windows.rects(),free=windows.freeArea(f.width,f.height);
   const under=p=>all.some(m=>{const x=(p.x-f.x)*f.scale+f.width/2,y=(p.y-f.y)*f.scale+f.height/2,by=14+Math.max(p.width,p.height)*f.scale/2;return x>m.x-by&&x<m.x+m.w+by&&y>m.y-by&&y<m.y+m.h+by;});
   const out=p=>Math.abs(p.x-f.x)>w/2-edge||Math.abs(p.y-f.y)>h*.42||under(p),aspect=free.w/free.h;
   const wide=Math.min(view.fullWidth(),Math.max(gap<34?240:360,Math.abs(a.x-b.x)*2,Math.abs(a.y-b.y)*2*aspect)),size=Math.max(b.width,b.height)*f.scale;
   if(!out(a)&&!out(b)&&gap>=34&&(size>=14||wide>w*.7))return;
   const each=wide/free.w,goal={x:(a.x+b.x)/2-(free.x+free.w/2-f.width/2)*each,y:(a.y+b.y)/2-(free.y+free.h/2-f.height/2)*each,w:f.width*each,h:f.height*each},was={x:f.x,y:f.y,w,h};
   if(matchMedia('(prefers-reduced-motion:reduce)').matches){view.move(goal);return;}
   const began=performance.now();let last=null;
   const step=now=>{
    const seen=view.frame();if(last&&(Math.abs(seen.x-last.x)>1e-6||Math.abs(seen.y-last.y)>1e-6))return;   // the user has moved it
    const t=Math.min(1,Math.max(0,(now-began)/SLIDE_MS)),e=t*(2-t);last=Object.fromEntries(Object.keys(goal).map(name=>[name,was[name]+(goal[name]-was[name])*e]));
    view.move(last);if(t<1)slide=requestAnimationFrame(step);
   };
   slide=requestAnimationFrame(step);
  }

  // --- After the page is loaded again ---
  let waiting=null;try{waiting=JSON.parse(sessionStorage.getItem(OPEN_KEY));}catch{}
  // The project and the selection come back one after the other. Once both are there, the test is opened if it is the same.
  function reopen(){
   const id=project()?.id;if(!waiting||!id)return;if(id!==waiting.project){waiting=null;return;}
   if(!view.selection())return;
   const was=waiting,test=current();waiting=null;if(!test||test.net.id!==was.net)return;
   open=true;if(was.place?.id===test.net.id)place=was.place;if(!test.net.large&&!test.entry&&test.net.pinOf.has(was.pad))chosen={key:test.key,pad:was.pad};
   noteOpen=was.note===true;noteFor=test.net.id;note.value=noteWas=test.entry?.note||'';
  }
  function keepOpen(test){
   if(waiting)return;
   try{if(open&&test)sessionStorage.setItem(OPEN_KEY,JSON.stringify({project:project().id,net:test.net.id,pad:test.home===null?null:keepAs(test.net)(test.home),note:noteOpen,place}));else sessionStorage.removeItem(OPEN_KEY);}catch{}
  }

  function refresh(){
   if(quiet)return;
   reopen();
   const test=current(),active=isOpen()?test:null;
   if(active&&!active.net.large){
    const better=S.betterHold(active,view,nextOf(active));
    if(better!==null){notice={pin:better,lost:null};put(S.hold(active,better));return;}     // which calls this again
   }
   if(turnToNext(active))return;
   if(inView())pointed=null;else points.draw();
   panel.classList.toggle('is-behind',view.previewing());
   drawPanel(test);drawList(active);drawMarks(active);view.showOrigin(!active);follow(active);keepOpen(test);if(run&&active)sayTurned(active,nextOf(active));
   shown(project()?results():null,active?.net.id??null,test?.net.id??null);
  }
  new ResizeObserver(()=>{if(windows.isMoving())return;if(openTest()&&testWindow.on!==(box.parentElement===testWindow.el))refresh();else windows.put();}).observe(boardArea);
  new MutationObserver(()=>{readList();panel.classList.toggle('is-behind',view.previewing());if(!view.previewing())drawList(openTest());}).observe(list,{childList:true});
  const light=id=>{if(id!==lit){lit=id;drawMarks(openTest());}};
  for(const type of ['pointerover','focusin'])list.addEventListener(type,event=>light(project()?event.target.closest?.('tr[data-dot]')?.dataset.dot||null:null));
  for(const type of ['pointerleave','focusout'])list.addEventListener(type,()=>light(null));
  layer.addEventListener('click',event=>{
   const on=event.target.closest('[data-result],[data-undo],[data-hold]');if(!on)return;if(on.dataset.result){mark(on.dataset.result);return;}
   const test=openTest();if(on.dataset.hold!==undefined){if(test?.net.large&&L.canHold(test,on.dataset.hold)&&!tooSoon())holdOn(test,on.dataset.hold);return;}
   if(test?.given.has(on.dataset.undo)&&!tooSoon())undoPad(test,on.dataset.undo);
  });
  // The wheel zooms over the tick and the cross as it does beside them.
  layer.addEventListener('wheel',event=>{event.preventDefault();view.wheel(event);},{passive:false});
  readList();

  // --- The button beside the pin ---
  function buttonLabel(){
   const selected=view.selection();if(!selected||isOpen()&&openTest())return '';
   const net=netOf(selected);if(!net)return '';if(net.large)return supply.partText(net,net.pinOf.get(selected.dot));
   const fromPad=net.pinOf.has(selected.dot)?'Test this net from this pad':'Test this net';if(!project())return fromPad;
   const test=current();return test.entry?'Carry on testing this net':isTested(net)?'Test this net again':test.home===net.pinOf.get(selected.dot)?fromPad:'Test this net';
  }
  function startHere(mouse){
   if(!current())return;
   if(!testWindow.on)view.showPanel();                    // or the test would be out of sight
   markOrigin();openHere(true);
   // A test that was part done goes on from where its probe is, with this pad next if it has no result yet.
   const test=openTest(),pin=test?.net.pinOf.get(view.selection().dot);if(!test?.net.large&&test?.entry&&pin!==undefined&&pin!==test.held&&!test.given.has(pin))put(S.choose(test,pin));
   if(mouse)document.activeElement?.blur();
  }
  window.PCBTestButton.create({view,label:buttonLabel,press(mouse){
   if(project()){startHere(mouse);return;}
   const {line,dot}=view.selection();wantProject(()=>{const now=view.selection();if(now?.line===line&&now.dot===dot)startHere(mouse);});
  }});

  return Object.freeze({
   refresh,rules,points:points.el,showPads,showBoxes,testAgain,testPin,testPins,isRunning:()=>Boolean(run),addWindow:windows.add,padName:id=>rows.has(id)?padName(id):id,saved:()=>project()?results():[],isOpen:()=>Boolean(openTest()),
   isNetVerified,
   viewChanged(){if(layer.childElementCount)drawMarks(openTest());},
   resetWindows(){points.reset();testWindow.reset();mapWindow.reset();refresh();},
   close(){open=false;home=run=null;lit=pointed=null;finish();refresh();},
   // A click on a pad during a test: it is tested next, and a click on the next one takes back its result. These say
   // whether the click was used, so that it does nothing else.
   padClicked(id){
    const test=openTest();if(!test){
     // Outside a test, a pad on another part of a large net is selected, as that is the part to test.
     const now=project()&&inView()?current():null,to=now?.net.large?now.net.pinOf.get(id):undefined;if(to===undefined||id===view.selection().dot||L.partOf(now.net,to)===now.part)return false;
     view.select(id);view.showPin();return true;
    }
    const {net}=test,pin=net.large?rules.startOf(net,id):net.pinOf.get(id);if(pin===undefined){if(view.lineOf(id)!==test.line)stay();return true;}
    if(tooSoon())return true;
    if(picking){pick(test,pin);return true;}
    if(net.large&&L.canHold(test,pin)){holdOn(test,pin);return true;}
    if(pin===test.held){asked=asked!==pin&&test.given.has(pin)?pin:null;refresh();return true;}
    if(pin===nextOf(test)&&test.given.has(pin)){undoPad(test,pin);return true;}
    if(!net.large){asked=null;put(S.choose(test,pin));return true;}
    if(pin===test.home){if(test.proved)say(`${pinName(net,pin)} is the power input, which the pad you are holding was checked against.`);return true;}
    if(!net.outside.has(pin)&&pin!==test.base)go(test,L.choose(test,pin));
    return true;
   },
   lineClicked(line){
    if(pointed){pointed=null;drawMarks(openTest());}
    const test=openTest();if(test&&line!==null&&line!==test.line)stay();return Boolean(test);
   },
   listClicked(id){
    const test=openTest(),pin=test?.net.pinOf.get(id);if(pin===undefined)return false;
    if(picking){pick(test,pin);return true;}
    // Nothing is drawn until the pad is chosen and the board has turned over, so that the view moves once, for that pad.
    quiet=true;
    try{
     if(pin!==test.held){if(test.net.large)go(test,L.choose(test,pin));else{asked=null;put(S.choose(test,pin));}}
     if(view.sideOf(id)!==view.side())view.turnTo(view.sideOf(id));
    }finally{quiet=false;}
    refresh();return true;
   }
  });
 }
 window.PCBGuidedTest=Object.freeze({create});
})();
