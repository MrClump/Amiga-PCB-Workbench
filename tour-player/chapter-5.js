// DEMO ONLY (issue #333): chapter 5 of the walkthrough, Record what you find and fix. tour-player/tour.js plays it.
(function(){
 'use strict';
 // A made-up failed test: a net of three pads, all on the top of the A600 (U31, R215B and E255R).
 const START='click_TOP_5184',CHIP='U31',NOTE='Cleaned the board before testing.';
 const FIRST='You can turn a failed test into a fault, this then allows you to track its repair.';
 window.PCBTourChapter=Object.freeze({number:5,poster:[4,-1],name:'Record what you find and fix',project:true,keep:[['#partMarks .part-mark',8]],
  steps:({view,selectPad,point,press,sleep,until,shown,byText,click,passing,AIM,STUDY})=>{
   const wait=ms=>new Promise(done=>setTimeout(done,ms));
   const $=selector=>[...document.querySelectorAll(selector)].find(shown);
   // A button of the window that is open, by what it says.
   const inWindow=text=>()=>[...document.querySelectorAll('#projectsDialog button')].find(el=>shown(el)&&!el.disabled&&el.textContent.trim()===text);
   const change=(el,value,event='change')=>{el.value=value;el.dispatchEvent(new Event(event,{bubbles:true}));};
   // Points at a list or a box, then sets it. A page cannot make a list open.
   async function set(find,value){const el=await until(find,3000);if(!el)return;point(find);await sleep(AIM,true);change(find(),value());await sleep(AIM);}
   const select=n=>()=>document.querySelectorAll('#projectsDialog select')[n];

   // The failed test is made through the app's own buttons, without the ring and behind the dark screen. After each press,
   // longer than the app takes a second one for a double click.
   async function quietly(find){const el=await until(find);if(!el)throw new Error('The demo could not make its failed test.');click(el);await wait(450);}
   async function makeFailedTest(){
    const box=await until(()=>view.box(START));selectPad(START,{x:innerWidth/2,y:innerHeight/2});await wait(box?450:1000);
    await quietly(()=>$('#traceTest')||$('.test-begin'));
    await quietly(()=>byText('\u00d7 Fail'));
    for(let n=0;n<4&&passing();n++)await quietly(passing);
    await quietly(()=>byText('Save test'));
    const clear=document.getElementById('clearTrace');if(!clear.disabled)click(clear);
    await wait(450);
   }
   let made=null,lifted=0;
   const setUp=()=>made||=makeFailedTest();
   // The player lifts the dark screen as it shows the first step. Put it back, before anything is drawn, until the failed
   // test is there. While Repeat or Back catches up, the screen stays dark and the first step makes the test.
   const veil=document.querySelector('.tour-veil'),watch=new MutationObserver(()=>{
    if(!veil.hidden)return;watch.disconnect();if(made)return;
    const words=document.querySelector('.tour-card p');veil.hidden=false;words.textContent='Setting up the demo\u2026';
    setUp().catch(error=>console.warn('Tour setup failed',error)).then(()=>{words.textContent=FIRST;veil.hidden=true;lifted=Date.now();});
   });
   watch.observe(veil,{attributes:true,attributeFilter:['hidden']});

   return [
    ['Log a fault',FIRST,async()=>{
     await setUp();
     // The whole of the reading time, counted from when the board came into view.
     if(lifted)await sleep(Math.max(0,lifted+FIRST.length/15*1000-Date.now()));
     await press(()=>document.getElementById('projectTab'));
     const failed=()=>[...document.querySelectorAll('#projectBody .test-list .test-item')].find(el=>shown(el)&&el.querySelector('.result-mark[aria-label="Fail"]'));
     await press(()=>failed()?.querySelector('.test-open'));
     await press(()=>byText('Start a fault from this'));
     point(select(0));await sleep(STUDY);
     await press(inWindow('Add fault'));
    }],
    ['Log the repair','Allows you to record the repair you completed and which fault it fixed. This allows you to keep track of work if you have multiple faults.',async()=>{
     await press(()=>byText('Record its repair'));
     await set(select(0),()=>'Wire link');
     point(select(1));await sleep(AIM);
     await press(inWindow('Add repair'));
    }],
    ['Test it again','A repair does not count as a test. Check the connection again and record the result.',async()=>{
     await press(inWindow('Go to the test'));
     for(let n=0;n<4&&passing();n++)await press(passing);
     await press(()=>byText('Save test'));
    }],
    ['Mark a component','Record the status of components as good, suspect or bad, and note whether each is original or replaced for future reference.',async()=>{
     if(!$('#project-parts'))await press(()=>document.getElementById('projectTab'));
     await press(()=>$('#project-parts'));
     await press(()=>byText('Set a component\u2019s status'));
     await set(select(0),()=>[...select(0)().options].find(one=>one.text===CHIP||one.text.startsWith(CHIP+' '))?.value);
     await set(select(1),()=>'Suspect');
     point(select(2));await sleep(AIM);
     await press(inWindow('Save'));
     point('#partMarks .part-mark');await sleep(STUDY);
    }],
    ['Add a note','Use notes for anything else worth remembering about this Amiga board.',async()=>{
     await press(()=>$('#project-notes'));
     await press(()=>byText('Add a note'));
     const box=()=>document.querySelector('#projectsDialog textarea');
     if(await until(box,3000)){
      point(box);await sleep(AIM,true);
      for(let n=1;n<=NOTE.length;n++){change(box(),NOTE.slice(0,n),'input');await sleep(60);}
      await sleep(AIM);
     }
     await press(inWindow('Add note'));
    }],
    ['Look back at the history','History shows what you did and when. Completed tasks are automatically added.',async()=>{
     await press(()=>$('#project-history'));
     // Down the entries, one at a time, scrolling to any that are out of view.
     const lines=()=>[...document.querySelectorAll('#projectBody .history-line')].filter(shown);
     for(let n=0;n<lines().length;n++){const line=lines()[n];line.scrollIntoView({block:'nearest',behavior:'smooth'});point(()=>lines()[n]);await sleep(AIM);}
     point(null);
    }]
   ];
  }});
})();
