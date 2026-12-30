// The walkthrough, "Take the tour" (issue #335): a window of the app with the chapter list down its side and the
// chapter as captured slides. The pictures change; the ring, the presses and the card are drawn here. A chapter's
// data, tour-slides/chapter-<n>.js, is written by scripts/capture-tour.js and loaded the first time it is shown.
// Classic script: defines window.PCBWalkthrough.
(function(){
 'use strict';
  // The chapters in the order of the script. Chapter n is in tour-slides/chapter-<n>.js.
 const CHAPTERS=['Saved circuits','Start a repair project','Test a connection','Test every pin of an IC','Record what you find and fix','Reports, exports and imports'];
 const dialog=document.getElementById('tourDialog');if(!dialog||typeof dialog.showModal!=='function')return;
 const ROOT=document.body.dataset.appRoot||'',FOLDER=ROOT+'tour-slides/';
 const phone=Boolean(window.PCBBoardMenu?.isPhone(navigator.userAgent));
 const item=document.getElementById('takeTour');
 // The ZIP without the walkthrough has no tour-slides/ folder (issue #353). Its button stays hidden unless a small
 // script there loads; the browser allows no other way to ask about a file on a disk.
 let present=false;

 const at_=id=>document.getElementById(id),stage=at_('walkStage'),screen=at_('walkScreen'),main=screen.parentNode;
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
 const images=[make('img'),make('img')],ring=make('div','walk-ring'),card=make('div','walk-card');
 const kicker=make('small'),title=make('h3'),words=make('p'),buttons=make('div','walk-buttons');
 const control=(name,path,cls='')=>{
  const el=make('button',cls),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),shape=document.createElementNS('http://www.w3.org/2000/svg','path');
  el.type='button';svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');shape.setAttribute('d',path);svg.append(shape);el.append(svg,make('span','',name));buttons.append(el);return el;
 };
 const restart=control('Restart','M5 5h2.5v14H5zM19 5v14L8.5 12z'),back=control('Back','M11.5 6v12L3 12zM20.5 6v12L12 12z'),
  repeat=control('Repeat','M12 5V2L7.5 6 12 10V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z'),next=control('Forward','M3.5 6v12L12 12zM12.5 6v12L21 12z','is-main'),
  exit=control('Exit','M12 5l8 9H4zM4 16h16v3H4z');
 images.forEach(img=>img.alt='');
 const sound=make('button','walk-sound'),start=make('button','walk-start','Start with sound'),quiet=make('button','walk-start-quiet','Start without sound'),starts=make('div','walk-starts');
 sound.type=start.type=quiet.type='button';starts.append(start,quiet);
 card.append(kicker,title,words,buttons,sound);stage.append(...images,ring,card,starts);

 let chapter=1,data=null,progress=null,at=0,run=0,front=0,said=Promise.resolve(),returnFocus=null;
 const voice=new Audio();
 const loaded=new Map(),rows=[];

 // The pictures are scaled to the room there is. Held upright they are too small for the card to be read on them, so it
 // goes underneath at its own size.
 const upright=window.matchMedia('(orientation:portrait)');
 function fit(){
  if(!dialog.open||!data)return;
  const {width,height}=data.size;
  (upright.matches?main:stage).append(card);
  const room=main.clientHeight-(upright.matches?card.offsetHeight+36:24),scale=Math.max(.1,Math.min((main.clientWidth-24)/width,room/height));
  Object.assign(stage.style,{width:width+'px',height:height+'px',transform:`scale(${scale})`});
  Object.assign(screen.style,{width:width*scale+'px',height:height*scale+'px'});
 }
 window.addEventListener('resize',fit);upright.addEventListener('change',fit); // Firefox can report the turn after the resize

 // The voiceover: one file a step, written by scripts/narrate-tour.py. The demo waits for it before it moves.
 function speak(name){
  voice.src=`${FOLDER}chapter-${chapter}/fable-${name}.mp3`;
  said=new Promise(done=>{voice.onended=voice.onerror=voice.onpause=done;voice.play().catch(done);});
 }
 // A speaker, with waves while the voice is heard and a cross while it is muted.
 const SPEAKER='M3 9v6h4l5 5V4L7 9z',WAVES='M15 8.5a4.5 4.5 0 0 1 0 7v-2a2.6 2.6 0 0 0 0-3zM15 4a8.5 8.5 0 0 1 0 16v-2.1a6.5 6.5 0 0 0 0-11.8z',
  CROSS='M14.5 9.9l1.4-1.4 2.1 2.1 2.1-2.1 1.4 1.4-2.1 2.1 2.1 2.1-1.4 1.4-2.1-2.1-2.1 2.1-1.4-1.4 2.1-2.1z';
 const speaker=document.createElementNS('http://www.w3.org/2000/svg','svg'),shape=document.createElementNS('http://www.w3.org/2000/svg','path');
 speaker.setAttribute('viewBox','0 0 24 24');speaker.setAttribute('aria-hidden','true');speaker.append(shape);sound.append(speaker);
 const mute=muted=>{
  voice.muted=muted;shape.setAttribute('d',SPEAKER+(muted?CROSS:WAVES));
  sound.title=muted?'Unmute':'Mute';sound.setAttribute('aria-label','Mute');sound.setAttribute('aria-pressed',String(muted));
 };
 mute(false);
 sound.addEventListener('click',()=>mute(!voice.muted));
 const wait=ms=>new Promise(done=>setTimeout(done,ms));
 // {pause} in the script is a breath for the voice (scripts/narrate-tour.py), not something to read.
 const shownText=text=>text.replace(/\s*\{pause(?: [\d.]+)?\}/g,'');
 async function show(src){
  src=FOLDER+src;
  if(images[front].getAttribute('src')===src)return;
  const other=images[1-front];other.src=src;await other.decode().catch(()=>{});
  other.classList.add('is-shown');images[front].classList.remove('is-shown');front=1-front;
 }
 const place=(box,ringed)=>{card.style.left=box.x+'px';card.style.width=upright.matches?'':box.w+'px';
  // It can be taller here than when it was captured, so it is kept inside the picture.
  let top=Math.max(12,Math.min(box.y,data.size.height-card.offsetHeight-12));
  // Nor may it then cover what is ringed: it goes up, clear of it, if there is room.
  if(ringed&&!upright.matches){
   const over=box.x<ringed.x+ringed.w&&box.x+box.w>ringed.x&&top<ringed.y+ringed.h&&top+card.offsetHeight>ringed.y,above=ringed.y-card.offsetHeight-8;
   if(over&&above>=12)top=above;
  }
  card.style.top=top+'px';};
 function point(box){
  ring.hidden=!box;
  if(box)Object.assign(ring.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
 }
 function press(box){
  const dot=make('div','walk-press');dot.style.left=box.x+box.w/2+'px';dot.style.top=box.y+box.h/2+'px';
  dot.addEventListener('animationend',()=>dot.remove());stage.append(dot);
 }
 async function play(n){
  const mine=++run;at=n;
  const step=data.steps[n];
  kicker.textContent=step.kicker;title.textContent=shownText(step.title);words.textContent=shownText(step.words);
  back.disabled=n===0;next.disabled=true;repeat.disabled=false;
  progress.textContent=`Step ${n+1} of ${data.steps.length}`;
  voice.pause();speak(n+1);
  // The time the demo allows for reading the card, before anything moves.
  const reading=Math.max(3000,step.words.length/15*1000);let read=false;
  for(const frame of step.frames){
   await show(frame.image);
   if(mine!==run)return;
   point(frame.ring);
   // A card whose words change within the step, each with a voice of its own.
   words.textContent=shownText(frame.words||step.words);
   place(frame.card||step.card,frame.ring);
   if(frame.say){await said;if(mine!==run)return;speak(`${n+1}-${frame.say}`);}
   if(!frame.hold)break;
   const isReading=!read&&Math.abs(frame.hold-reading)<1;
   // Muted, the card is read at the demo's own pace; spoken, it moves on when the voice has finished.
   if(isReading){read=true;await (voice.muted||voice.paused?wait(frame.hold):said.then(()=>wait(400)));}
   else if(frame.say&&!frame.press&&!voice.muted&&!voice.paused)await said.then(()=>wait(400));
   else await wait(frame.hold);
   if(mine!==run)return;
   if(frame.ring&&frame.press){press(frame.ring);await wait(250);if(mine!==run)return;}
  }
  await said;
  if(mine!==run)return;
  next.disabled=false;
 }
 function end(){
  ++run;at=data.steps.length;voice.pause();
  kicker.textContent=`CHAPTER ${chapter} \u00b7 ${CHAPTERS[chapter-1].toUpperCase()}`;title.textContent='End of the demo';words.textContent='Your own projects are unchanged.';
  ring.hidden=true;next.disabled=true;repeat.disabled=back.disabled=false;progress.textContent='Finished';
 }
 next.addEventListener('click',()=>at+1<data.steps.length?play(at+1):end());
 back.addEventListener('click',()=>play(at-1));
 repeat.addEventListener('click',()=>play(Math.min(at,data.steps.length-1)));
 restart.addEventListener('click',()=>play(0));
 const begin=()=>{if(!data)return;starts.hidden=true;card.hidden=false;fit();play(0);};
 start.addEventListener('click',()=>{mute(false);begin();});
 quiet.addEventListener('click',()=>{mute(true);begin();});

 // Before the start, the chapter's chosen picture, without a card.
 function ready(){
  ++run;voice.pause();
  starts.hidden=false;card.hidden=true;ring.hidden=true;
  progress.textContent=`${data.steps.length} steps`;
  show(data.poster);fit();
 }
 // Shows the chosen chapter, ready to start. Each chapter's file sets PCBSlides.
 function load(){
  const wanted=chapter,use=()=>{if(wanted!==chapter)return;data=loaded.get(wanted);if(dialog.open)ready();};
  if(loaded.has(wanted)){use();return;}
  const script=make('script');script.src=`${FOLDER}chapter-${wanted}.js`;
  script.onload=()=>{loaded.set(wanted,window.PCBSlides);use();};
  script.onerror=()=>{script.remove();if(wanted===chapter)progress.textContent='Unable to load this chapter.';};
  document.body.append(script);
 }
 function choose(n){
  ++run;voice.pause();data=null;
  rows.forEach(([button,small],i)=>{button.toggleAttribute('aria-current',i===n-1);if(i===n-1)button.setAttribute('aria-current','true');else small.textContent='';});
  chapter=n;progress=rows[n-1][1];
 }

 // The chapter list.
 CHAPTERS.forEach((name,i)=>{
  const row=make('li'),button=make('button'),text=make('span','',name),small=make('small');
  button.type='button';text.append(small);button.append(make('b','',String(i+1)),text);row.append(button);
  button.addEventListener('click',()=>{choose(i+1);load();});
  rows.push([button,small]);at_('walkChapters').append(row);
 });
 choose(1);

 const close=()=>{if(dialog.open)dialog.close();};
 // Exit leaves the chapter, back to where it is started; the X and Esc close the window.
 exit.addEventListener('click',()=>{ready();start.focus();});at_('tourClose').addEventListener('click',close);
 dialog.addEventListener('click',event=>{if(event.target===dialog)close();});
 dialog.addEventListener('close',()=>{++run;voice.pause();const target=returnFocus;returnFocus=null;if(target?.isConnected)target.focus();});
 if(!phone){
  const probe=make('script');probe.src=FOLDER+'present.js';
  probe.onload=()=>{present=true;if(item)item.hidden=false;document.dispatchEvent(new Event('pcb-walkthrough-ready'));};probe.onerror=()=>probe.remove();
  document.body.append(probe);
 }
 window.PCBWalkthrough=Object.freeze({get available(){return present;},open(from){
  if(!present||dialog.open)return;
  returnFocus=from||null;dialog.showModal();at_('tourClose').focus();load();
 }});
})();
