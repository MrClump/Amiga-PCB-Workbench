// DEMO ONLY (issue #322): chapter 3 of the walkthrough, Test a connection. js/tour.js plays it.
(function(){
 'use strict';
 const START='click_TOP_5774';           // U5 /IORD: pads on both sides of the A600
 window.PCBTourChapter=Object.freeze({number:3,poster:[2,-1],name:'Test a connection',project:true,
  steps:({board,point,press,choosePad,sleep,until,shown,byText,passing,moved,AIM,SEE,STUDY})=>[
   ['Pick a net','Click any pad to see what it connects to. This button starts a continuity test of that net.',()=>choosePad(START)],
   ['Hold the black probe, touch with the red','Keep your black probe on HOLD and touch the red one to TOUCH. Your multimeter does the measuring; the app keeps track.',async()=>{
    const labels=()=>[...document.querySelectorAll('#testMarks .test-label')];
    await until(()=>labels().length>1);
    for(const n of [0,1]){point(()=>labels()[n]);await sleep(STUDY);}
    point('.test-map-home');
   }],
   ['Pass, fail or skip','Pass if you have continuity, Fail if not, or Skip. Undo goes back a step. Results are saved in your project, so on a long repair you can pick up where you left off with a record of what you tested.',async()=>{
    for(const text of ['\u2713 Pass','\u00d7 Fail','Undo last test','\u00d7 Fail'])await press(()=>byText(text));
   }],
   ['The other side of the board','One side is tested first. Then, where possible, your HOLD probe moves to the other side, so both probes are on the same side.',async()=>{
    for(let n=0;n<8&&!moved()&&passing();n++)await press(passing);
    if(moved()){point(moved);await sleep(STUDY+2000);}
    if(byText('Turn the board over')){await press(()=>byText('Turn the board over'));await sleep(STUDY-SEE);}
    for(let n=0;n<8&&passing();n++)await press(passing);
    await press(()=>byText('Save test'));
   }],
   ['See what you have verified','Green is copper you have tested. A red pad failed. Everything dimmed is still to be checked.',async()=>{
    const box=await until(()=>document.getElementById('showVerified'));if(!box)return;
    if(box.checked)box.click();
    point(()=>box.closest('label'));await sleep(AIM+1000,true);box.click();await sleep(STUDY);
   }],
   ['Ground and 5 V','Ground and 5 V are too large to test in one go, so you test them one part at a time.',async()=>{
    point(null);
    const row=board.pads.find(pad=>pad.name==='U5'&&pad.layer==='TOP'&&pad.traceId&&board.isGroundLine(board.canonicalTraceId(pad.traceId)));
    if(!row)return;
    await choosePad(row.id);
    for(let n=0;n<3;n++)await press(passing);
    point('.test-map-home');
   }]
  ]});
})();
