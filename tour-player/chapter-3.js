// DEMO ONLY (issue #322): chapter 3 of the walkthrough, Test a connection. tour-player/tour.js plays it.
(function(){
 'use strict';
 const START='click_TOP_5774';           // U5 /IORD: pads on both sides of the A600
 window.PCBTourChapter=Object.freeze({number:3,poster:[2,-1],name:'Test a connection',project:true,
  steps:({board,point,press,choosePad,sleep,until,shown,byText,passing,moved,AIM,SEE,STUDY})=>[
   ['Test a net','Click any pad to see its net and what it connects to. You can then store the results of a complete continuity test of that entire net across the board.',()=>choosePad(START)],
   ['Completing the tests','The app will guide you on screen what points to test, holding your black multimeter probe in place and moving the red probe to each point in turn.',async()=>{
    const labels=()=>[...document.querySelectorAll('#testMarks .test-label')];
    await until(()=>labels().length>1);
    for(const n of [0,1]){point(()=>labels()[n]);await sleep(STUDY);}
    point('.test-map-home');
   }],
   ['Recording Results','Select Pass or Fail as appropriate, {pause} successful continuity tests will gradually turn the net map green. Fails will leave that section of the map red. To go back a step select Undo. Results are stored in your project, so on a long repair you can pick up where you left off with a record of what you already tested.',async()=>{
    for(const text of ['\u2713 Pass','\u00d7 Fail','Undo last test','\u00d7 Fail'])await press(()=>byText(text));
   }],
   ['Flipping the board','You will be guided to test the current side of the board first. When testing across both sides of the board, the app will guide you to move your HOLD probe to the same side of the board as soon as there is a verified test point available.',async()=>{
    for(let n=0;n<8&&!moved()&&passing();n++)await press(passing);
    if(moved()){point(moved);await sleep(STUDY+2000);}
    if(byText('Turn the board over')){await press(()=>byText('Turn the board over'));await sleep(STUDY-SEE);}
    for(let n=0;n<8&&passing();n++)await press(passing);
    await press(()=>byText('Save test'));
   }],
   ['See what has been verified','The Show Verified switch in the top bar highlights all tested connections on the board in green or red for pass or fail. Giving an overview of everything you have tested.',async()=>{
    const box=await until(()=>document.getElementById('showVerified'));if(!box)return;
    if(box.checked)box.click();
    point(()=>box.closest('label'));await sleep(AIM+1000,true);box.click();await sleep(STUDY);
   }],
   ['Ground and Power Planes','Ground and Power Planes are too large to test in one go, so instead you can test them one part at a time. You will initially be asked to test to a pre-defined point on the board {pause} (usually a mounting hole or ground pad) until more points are confirmed good.',async()=>{
    point(null);
    const row=board.pads.find(pad=>pad.name==='U5'&&pad.layer==='TOP'&&pad.traceId&&board.isGroundLine(board.canonicalTraceId(pad.traceId)));
    if(!row)return;
    await choosePad(row.id);
    for(let n=0;n<3;n++)await press(passing);
    point('.test-map-home');
   }]
  ]});
})();
