// DEMO ONLY (issues #322, #331): chapter 2 of the walkthrough, Start a repair project. js/tour.js plays it.
(function(){
 'use strict';
 const BOARD='a600-rev2a',NAME='Demo Amiga 600';
 // The tour is for the A600, and its empty database would open another board. Switching boards reloads the page and would
 // start the tour again, so the board is named in the address before the first step.
 if(document.body.dataset.pcbBoard!==BOARD){
  const url=new URL(location.href);url.searchParams.set('board',BOARD);
  const card=document.querySelector('.tour-card');if(card)card.hidden=true;   // only the dark screen until then
  location.replace(url.toString());
  window.PCBTourChapter=Object.freeze({number:2,name:'Start a repair project',steps:()=>[]});
  return;
 }
 // What each of the Project tab's buttons is for, in the order that they are in.
 const SECTIONS=[
  ['tests','Tests: continuity tests you have made, and which passed, failed or need repeating.'],
  ['power','Verified Ground and Power: verified ground and power supply points that can be used for testing.'],
  ['repairs','Faults and repairs: logs faults and issues and what you have done to fix them.'],
  ['parts','Components: the condition of parts, tracks the testing of every pin of an IC.'],
  ['notes','Notes: anything else worth remembering about this Amiga.'],
  ['history','History: full history of what you did and when.']
 ];
 window.PCBTourChapter=Object.freeze({number:2,poster:[2,19],name:'Start a repair project',keep:[['.project-sections',8]],
  steps:({point,press,sleep,until,byText,AIM,SEE,STUDY})=>{
   const element=id=>()=>document.getElementById(id),dialog=()=>document.getElementById('projectsDialog');
   return [
    ['What a project is for','A project keeps the work on one Amiga together: your tests, faults, repairs and notes.',async()=>{
     await press(element('projects'));point(null);
    }],
    ['Name it and choose the board','Give your project a name and choose your board. A project\u2019s board cannot be changed later, although the name can.',async()=>{
     await press(()=>byText('New project'));
     const name=await until(()=>dialog().querySelector('input[type="text"]'));
     point(()=>name);await sleep(AIM,true);
     for(let n=1;n<=NAME.length;n++){name.value=NAME.slice(0,n);name.dispatchEvent(new Event('input',{bubbles:true}));await sleep(120);}
     await sleep(SEE);
     // A script cannot show the list dropped down, so the choice is made with the ring on it.
     const board=dialog().querySelector('select');
     point(()=>board);await sleep(AIM,true);board.value=BOARD;board.dispatchEvent(new Event('change',{bubbles:true}));await sleep(SEE);
     await press(()=>byText('Create and open'));point(null);
     await until(()=>!dialog().open&&document.getElementById('project-history'));
    }],
    ['Find your way round','The strip shows which project is open. The Project tab holds everything in it, and your changes are saved as you go. Everything is saved locally in your browser and can be exported/re-imported.',async()=>{
     point('#projectStrip');await sleep(STUDY);
     await press(element('projectTab'));
     const words=document.querySelector('.tour-card p');
     for(const [section,text] of SECTIONS){
      words.textContent=text;point(element('project-'+section));
      await sleep(Math.max(SEE,text.length/15*1000));
     }
    },'#projectBody']   // the card stays beside the Project tab, where this step points
   ];
  }});
})();
