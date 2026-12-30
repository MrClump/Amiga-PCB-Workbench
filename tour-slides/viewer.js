// The walkthrough page (issue #335): the chapter list, and the chapter as captured slides. The pictures change; the ring, the presses and the card are drawn here.
(function(){
 'use strict';
 const {chapter,size,steps}=window.PCBSlides;
 const PRESSES=[2000,3000];               // the holds after which the demo presses what the ring is on
 const stage=document.getElementById('stage'),screen=document.getElementById('screen');
 // The chapters in the order of the script. captured: the number of the files that hold it, until #351 renumbers them.
 const CHAPTERS=[['Saved circuits'],['Start a repair project'],['Test a connection',2],['Test every pin of an IC'],['Record what you find and fix'],['Share it and keep it safe']];
 const number=CHAPTERS.findIndex(([,captured])=>captured===chapter)+1,name=CHAPTERS[number-1][0];
 const make=(tag,cls,text)=>{const el=document.createElement(tag);if(cls)el.className=cls;if(text)el.textContent=text;return el;};
 const images=[make('img'),make('img')],ring=make('div','tour-ring'),card=make('div','tour-card');
 const kicker=make('small'),title=make('h2'),words=make('p'),buttons=make('div','tour-buttons');
 const control=(name,path,cls='')=>{
  const el=make('button',cls),svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),shape=document.createElementNS('http://www.w3.org/2000/svg','path');
  el.type='button';svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');shape.setAttribute('d',path);svg.append(shape);el.append(svg,make('span','',name));buttons.append(el);return el;
 };
 const restart=control('Restart','M5 5h2.5v14H5zM19 5v14L8.5 12z'),back=control('Back','M11.5 6v12L3 12zM20.5 6v12L12 12z'),
  repeat=control('Repeat','M12 5V2L7.5 6 12 10V7a5 5 0 1 1-5 5H5a7 7 0 1 0 7-7z'),next=control('Forward','M3.5 6v12L12 12zM12.5 6v12L21 12z','is-main'),
  exit=control('Exit','M12 5l8 9H4zM4 16h16v3H4z');
 images.forEach(img=>img.alt='');
 card.append(kicker,title,words,buttons);stage.append(...images,ring,card);
 Object.assign(stage.style,{width:size.width+'px',height:size.height+'px'});
 // Held upright, the pictures are too small for the card to be read on them, so it goes underneath at its own size.
 const upright=matchMedia('(orientation:portrait)');
 function fit(){
  (upright.matches?screen.parentNode:stage).append(card);
  const main=screen.parentNode,scale=Math.max(.1,Math.min((main.clientWidth-24)/size.width,(main.clientHeight-24)/size.height));
  Object.assign(screen.style,{width:size.width*scale+'px',height:size.height*scale+'px'});
  stage.style.transform=`scale(${scale})`;
 }
 addEventListener('resize',fit);upright.addEventListener('change',fit);fit();

 // The voiceover: one file a step, written by scripts/narrate-tour.py. The demo waits for it before it moves.
 const voice=new Audio(),sound=make('button','tour-sound','Sound on');
 sound.type='button';card.append(sound);
 let said=Promise.resolve(),at=0,run=0,front=0;
 function speak(n){
  voice.src=`chapter-${chapter}/fable-${n+1}.wav`;
  said=new Promise(done=>{voice.onended=voice.onerror=voice.onpause=done;voice.play().catch(done);});
 }
 sound.addEventListener('click',()=>{voice.muted=!voice.muted;sound.textContent=voice.muted?'Sound off':'Sound on';});
 const wait=ms=>new Promise(done=>setTimeout(done,ms));
 async function show(src){
  if(images[front].getAttribute('src')===src)return;
  const other=images[1-front];other.src=src;await other.decode().catch(()=>{});
  other.classList.add('is-shown');images[front].classList.remove('is-shown');front=1-front;
 }
 const place=box=>{card.style.left=box.x+'px';card.style.top=box.y+'px';card.style.width=box.w+'px';};
 function point(box){
  ring.hidden=!box;
  if(box)Object.assign(ring.style,{left:box.x+'px',top:box.y+'px',width:box.w+'px',height:box.h+'px'});
 }
 function press(box){
  const dot=make('div','tour-press');dot.style.left=box.x+box.w/2+'px';dot.style.top=box.y+box.h/2+'px';
  dot.addEventListener('animationend',()=>dot.remove());stage.append(dot);
 }
 async function play(n){
  const mine=++run;at=n;
  const step=steps[n];
  kicker.textContent=step.kicker.replace(/^CHAPTER \d+/,`CHAPTER ${number}`);title.textContent=step.title;words.textContent=step.words;
  back.disabled=n===0;next.disabled=true;repeat.disabled=false;
  mark(`Step ${n+1} of ${steps.length}`);
  voice.pause();speak(n);
  // The time the demo allows for reading the card, before anything moves.
  const reading=Math.max(3000,step.words.length/15*1000);let read=false;
  for(const frame of step.frames){
   await show(frame.image);
   if(mine!==run)return;
   point(frame.ring);place(frame.card||step.card);
   if(!frame.hold)break;
   const isReading=!read&&Math.abs(frame.hold-reading)<1;
   // Muted, the card is read at the demo's own pace; spoken, it moves on when the voice has finished.
   if(isReading){read=true;await (voice.muted||voice.paused?wait(frame.hold):said.then(()=>wait(400)));}
   else await wait(frame.hold);
   if(mine!==run)return;
   if(frame.ring&&PRESSES.includes(frame.hold)){press(frame.ring);await wait(250);if(mine!==run)return;}
  }
  await said;
  if(mine!==run)return;
  next.disabled=false;
 }
 function end(){
  ++run;at=steps.length;voice.pause();
  kicker.textContent=`CHAPTER ${number} \u00b7 ${name.toUpperCase()}`;title.textContent='End of the demo';words.textContent='Your own projects are unchanged.';
  ring.hidden=true;next.disabled=true;repeat.disabled=back.disabled=false;mark('Finished');
 }
 next.addEventListener('click',()=>at+1<steps.length?play(at+1):end());
 back.addEventListener('click',()=>play(at-1));
 repeat.addEventListener('click',()=>play(Math.min(at,steps.length-1)));
 restart.addEventListener('click',()=>play(0));
 // Back to the page the tour was taken from, if that is a page of this app.
 const exitLink=document.getElementById('leave');
 try{const from=sessionStorage.getItem('pcb-tour-from');if(from?.startsWith(new URL('../',location.href).href))exitLink.href=from;}catch{}
 const leave=()=>{location.href=exitLink.href;};
 exit.addEventListener('click',leave);
 addEventListener('keydown',event=>{if(event.key==='Escape')leave();});

 const start=make('button','tour-start','Start with sound');
 start.type='button';stage.append(start);
 const begin=()=>{start.remove();card.hidden=false;play(0);};
 start.addEventListener('click',begin);
 // Before the start, the first picture without a card.
 card.hidden=true;ring.hidden=true;show(steps[0].frames[0].image);

 // The chapter list. A chapter that has no slides yet cannot be chosen.
 let progress=null;
 function mark(text){progress.textContent=text;}
 CHAPTERS.forEach(([title_,captured],i)=>{
  const row=make('li'),button=make('button'),words_=make('span','',title_),small=make('small','',captured===chapter?`${steps.length} steps`:'Coming soon');
  button.type='button';words_.append(small);button.append(make('b','',String(i+1)),words_);row.append(button);
  if(captured===chapter){progress=small;button.setAttribute('aria-current','true');button.addEventListener('click',begin);}else button.disabled=true;
  document.getElementById('chapters').append(row);
 });
})();
