// DEMO ONLY (issue #332): chapter 4 of the walkthrough, Test every pin of an IC. tour-player/tour.js plays it.
(function(){
 'use strict';
 const CHIP='U21';                       // a 74LS245: 20 pins, one ground and one supply, all reached from one side
 const FAIL_AT=4;                        // which of the pins filled in gets a cross, so that there is a red pad to see
 const GAP_MS=450;                       // longer than the app takes a second press for a double click
 window.PCBTourChapter=Object.freeze({number:4,poster:[4,-1],name:'Test every pin of an IC',project:true,
  keep:[['#testMarks .test-ic-pad',10],['#partMarks .part-mark',6],['.ic-pins',1]],
  steps:({point,press,sleep,until,byText,click,passing,AIM,SEE,STUDY})=>{
   // A button that may be further down the tab than can be seen.
   const inView=find=>()=>{const el=find();el?.scrollIntoView({block:'nearest'});return el;};
   // The tick at the chip, on the board. The marks are drawn again while the board moves, so it is found afresh each time.
   const tick=()=>document.querySelector('#testMarks .test-choice.is-pass');
   const pressTick=async()=>{if(!await until(tick,3000))return;point(tick);await sleep(AIM,true);const el=await until(tick,3000);if(el)click(el);await sleep(SEE);};
   return [
    ['Select a chip','This section allows you to record continuity checks of all the pins on an IC. To find the IC to test either search in the side pane or directly select it on the board. There is no need to find each net yourself, as this is automatic.',async()=>{
     await press(()=>document.getElementById('project-parts'));
     await press(inView(()=>byText('Test the pins of an IC')));
     await press(inView(()=>document.querySelector(`.ic-choice[data-key="${CHIP}"]`)));
    },{near:'#projectBody'}],   // the list that is being chosen from
    ['Pin by pin','The app takes you from pin to pin, test continuity at the points indicated; tick connections that are good and cross those that are not. You are verifying the chip has a connection to the closest component, not the pin\u2019s entire net (Although you can do this separately). Pins will change colour as you have tested them.',async()=>{
     await press(inView(()=>byText('Test the next pin')));
     // By the pins that have a result, not the presses: on the supply the app first has the held probe checked with a tick.
     const tested=()=>parseInt(document.querySelector('.test-run .muted')?.textContent,10)||0;
     for(let n=0;n<6&&tested()<3;n++)await pressTick();
    },{near:'#testMarks .test-label:has(.test-choice)'}],   // the tick and cross at the chip
    ['Skip, undo and stop','You can skip testing a pin and return to it later, undo returns you to the previous test. If you wish to stop and complete the testing later, click Stop and Save.',async()=>{
     for(const find of [()=>byText('Skip pin'),()=>byText('Undo last test'),()=>document.getElementById('testStop')]){
      const el=await until(inView(find),3000);if(!el)continue;
      point(()=>el);await sleep(AIM+1500);
     }
     point(null);
    },{near:'#testStop'}],   // the buttons that are pointed at
    ['Testing results','The chip will show a pass or fail for every pin you have tested.',async()=>{
     point(null);
     // The app has no way to give many results at once, so the other pins are answered one by one behind the dark screen.
     // The wait is a real one also while Repeat or Back catches up, as the app ignores a press that comes too soon.
     const veil=document.querySelector('.tour-veil'),was=veil.hidden;veil.hidden=false;
     try{
      for(let n=0;n<40&&passing();n++){
       click(n===FAIL_AT&&byText('\u00d7 Fail')||passing());
       await new Promise(done=>setTimeout(done,GAP_MS));
      }
     }finally{veil.hidden=was;}
     await sleep(STUDY);
    },{near:'#partMarks .part-mark'}]   // the chip on the board
   ];
  }});
})();
