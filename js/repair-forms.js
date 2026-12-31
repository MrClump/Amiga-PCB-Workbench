// The windows in which the user records a fault, a repair, a component's status or a note, and changes one (issue #284).
// A record is never written over: what is saved is a new entry, which js/backup-format.js checks when it is read again.
// Names come from board data and storage, so they only reach the page as text.
// Classic script: defines window.PCBRepairForms.
(function(){
 'use strict';
 const SHOWN=40;                 // how many places are suggested at once
 const LABELS={fault:'fault',repair:'repair',note:'note'};

 // win: from PCBWindow.create(). from(): what gets the focus after a window. places: js/repair-places.js. parts:
 // js/component-parts.js. records(): from js/repair-records.js, for the project as it is now. save(entry): puts an entry in
 // the project; '' or the problem. doubtOf(part): {failed, fault}, what speaks against calling it good. pick(done): has the user click a component on the board, as this window closes. padsToTest(refs): the pads
 // that a test after a repair is of. test(pads): starts it. done(type,refs): a record was saved.
 function create({win,from,places,parts,records,save,pick,padsToTest,test,say,done,doubtOf}){
  const {make,button,statusLine}=window.PCBWindow,F=window.PCBBackupFormat,{show,openPage,open,close,whileBusy}=win;
  const {faults,repairs,conditions,fitted}=F.RECORDS;
  let listId=0;

  // --- The parts of a form ---
  // now: what the form holds, so that it is still there after a component was picked on the board.
  function field(label,input){return make('label','backup-name',make('span','',label),input);}
  function choice(now,key,label,options,changed){
   const input=make('select');for(const one of options){const [value,text]=Array.isArray(one)?one:[one,one],option=make('option','',text);option.value=value;input.append(option);}
   input.value=now[key];input.addEventListener('change',()=>{now[key]=input.value;changed?.();});return field(label,input);
  }
  function noteBox(now,label='Note (optional)'){
   const input=make('textarea');input.rows=3;input.maxLength=F.LIMITS.note;input.value=now.note;input.addEventListener('input',()=>{now.note=input.value;});return field(label,input);
  }
  const pickButton=(now,page,took)=>{return button('Pick a component on the board',()=>{pick(part=>{if(part)took(part);openForm(now,page);});close();},'form-wide');};
  // The text box for a place, with what it can be under it.
  function placeBox(now,label){
   const id='places'+(++listId),input=make('input'),list=make('div','place-list'),el=make('div','place-box',field(label,input),list);let chosen=-1,found=[];
   input.type='text';input.value=now.where;input.maxLength=F.LIMITS.where;input.placeholder='Search components, pins or nets\u2026';input.autocomplete='off';input.spellcheck=false;
   list.id=id;list.hidden=true;list.setAttribute('role','listbox');list.setAttribute('aria-label','On this board');
   for(const [name,value] of [['role','combobox'],['aria-autocomplete','list'],['aria-expanded','false'],['aria-controls',id]])input.setAttribute(name,value);
   const hide=()=>{list.hidden=true;chosen=-1;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');};
   const set=text=>{input.value=now.where=text;now.given=null;};
   function look(typed){
    found=places.suggest(input.value);if(!found.length&&!typed){hide();return;}
    const left=found.length-SHOWN;found=found.slice(0,SHOWN);chosen=-1;
    list.replaceChildren(...found.map((one,n)=>{
     const option=make('div','place-option',make('b','',one.name),' ',make('span','backup-muted',one.about));option.id=id+'-'+n;option.setAttribute('role','option');option.setAttribute('aria-selected','false');
     // The box keeps the focus, so the press is not to take it.
     option.addEventListener('pointerdown',event=>event.preventDefault());option.addEventListener('click',()=>take(one));return option;
    }),...(left>0?[make('p','backup-note',`${left} more. Keep typing to narrow the list.`)]:found.length?[]:[make('p','backup-note','Nothing on this board matches. You can still use your own words.')]));
    list.hidden=false;list.scrollTop=0;
    // It stops short of the buttons of the window, so that they can always be pressed.
    const foot=list.closest('dialog')?.querySelector('.backup-actions');if(foot)list.style.maxHeight=Math.max(90,Math.min(230,foot.getBoundingClientRect().top-list.getBoundingClientRect().top-6))+'px';
    input.setAttribute('aria-expanded','true');input.removeAttribute('aria-activedescendant');
   }
   function take(one){set(places.complete(input.value,one.name));hide();input.focus();input.setSelectionRange(input.value.length,input.value.length);}
   input.addEventListener('input',()=>{now.where=input.value;now.given=null;look(true);});
   input.addEventListener('click',()=>{if(list.hidden)look(false);});input.addEventListener('blur',hide);
   input.addEventListener('keydown',event=>{
    if(event.isComposing)return;
    if(event.key==='Escape'){if(!list.hidden){event.preventDefault();event.stopPropagation();hide();}return;}
    if(event.key==='Enter'){event.preventDefault();if(chosen>=0)take(found[chosen]);return;}
    if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
    event.preventDefault();if(list.hidden){look(false);return;}if(!found.length)return;
    const options=list.querySelectorAll('.place-option');options[chosen]?.setAttribute('aria-selected','false');
    chosen=event.key==='ArrowDown'?(chosen+1)%found.length:(chosen<1?found.length:chosen)-1;
    options[chosen].setAttribute('aria-selected','true');options[chosen].scrollIntoView({block:'nearest'});input.setAttribute('aria-activedescendant',options[chosen].id);
   });
   return {el,input};
  }
  // What the place says, with what the record or the test already said of it while the words are still the same.
  const refsOf=now=>now.given||places.read(now.where);

  // --- The windows ---
  function openForm(now,page){const draw=()=>page(now);if(document.querySelector('dialog[open]'))openPage(draw);else open(from(),draw);}
  function foot(now,word,check,entry,after){
   const status=statusLine(),add=button(word,()=>whileBusy(async()=>{
    const [text,at]=check()||[];if(text){status.classList.add('is-bad');status.textContent=text;now.focus=at;return;}
    const made=entry(),problem=await save(made);if(!after?.(made,problem)){close();if(!problem)say(now.old?'Changed.':'Added.');}
    if(!problem)done(made.type,made.refs);
   }).then(()=>{now.focus?.focus();now.focus=null;}),'is-primary');
   const actions=[button('Cancel',close),add];
   if(now.old)actions.unshift(button('Withdraw',()=>openPage(()=>askToWithdraw(now)),'is-danger is-first'));
   return {status,actions};
  }
  const entryOf=(now,type,details,refs)=>({type,refs,note:F.cleanNote(now.note),details:{...details,updates:now.old?.id??null,withdrawn:false}});
  const intro=(text,old)=>old?'The first one stays in the history.':text||'';

  function faultPage(now){
   const where=placeBox(now,'Where: pads, nets or a component');
   const {status,actions}=foot(now,now.old?'Save':'Add fault',()=>now.where.trim()?null:['Say where it is first.',where.input],()=>entryOf(now,'fault',{kind:now.kind,where:F.cleanWhere(now.where),open:!now.old?true:now.open===now.was?null:now.open==='Open'},refsOf(now)));
   show(now.old?'Change this fault':'Add a fault',intro(now.test&&'From your failed test',now.old),[choice(now,'kind','What is wrong',faults),where.el,pickButton(now,faultPage,part=>{now.where=places.add(now.where,part.label);now.given=null;}),
    make('p','backup-note','Choose from the list or write your own. For more than one place, such as a short between two nets, put a comma between them.'),...(now.old?[choice(now,'open','It is',['Open','Fixed'])]:[]),noteBox(now)],actions,{status});
  }
  function repairPage(now){
   const where=placeBox(now,'Done to'),open=records().faults.filter(one=>one.open||one.id===now.fixes);if(!open.some(one=>one.id===now.fixes))now.fixes='';
   const {status,actions}=foot(now,now.old?'Save':'Add repair',()=>now.where.trim()?null:['Say what it was done to first.',where.input],()=>entryOf(now,'repair',{kind:now.kind,where:F.cleanWhere(now.where),fixes:now.fixes||null},refsOf(now)),(made,problem)=>{
    const fault=!now.old&&!problem&&open.find(one=>one.id===made.details.fixes);if(!fault)return false;
    const own=padsToTest(fault.refs),pads=own.length?own:padsToTest(made.refs);
    openPage(()=>show('Repair added','',[make('p','','The fault is marked as fixed. Now test the connection again: a repair does not count as a test.')],pads.length?[button('Later',close),button('Go to the test',()=>{close();test(pads);},'is-primary')]:[button('Done',close,'is-primary')],{closesOutside:true}));
    return true;
   });
   show(now.old?'Change this repair':'Add a repair',intro('',now.old),[choice(now,'kind','What you did',repairs),where.el,pickButton(now,repairPage,part=>{now.where=places.add(now.where,part.label);now.given=null;}),
    choice(now,'fixes','Fault it fixes',[['','None'],...open.map(one=>[one.id,`${one.kind}: ${one.where}`])]),noteBox(now),make('div','backup-info','A repair does not mark anything as tested. A wire link does not turn copper green.')],actions,{status});
  }
  // What speaks against calling a component good, while Good is chosen (issue #375). It does not stop the status being saved.
  function doubt(now,part){
   const el=make('div','backup-info is-warning');el.setAttribute('role','status');
   const show=()=>{
    const {failed,fault}=part&&now.condition==='Good'?doubtOf(part):{},one=failed===1;el.hidden=!failed&&!fault;if(el.hidden){el.textContent='';return;}
    el.textContent=`${failed?`${failed} pin${one?'':'s'} of ${part.label} ${one?'has':'have'} a failed test${fault?', and it has an open fault':''}`:`${part.label} has an open fault`}. You can still save it as Good; it is shown in amber until ${[failed&&(one?'the pin passes':'the pins pass'),fault&&'the fault is fixed'].filter(Boolean).join(' and ')}.`;
   };
   show();return {el,show};
  }
  function componentPage(now){
   const all=[...parts.all()].sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true}));
   const {status,actions}=foot(now,'Save',()=>all[now.part]?null:['Choose a component first.',select.querySelector('select')],()=>{const {id,pads,label}=all[now.part];return {type:'component',refs:{pads:[],nets:[],components:[{id,pads}]},note:F.cleanNote(now.note),details:{label,condition:now.condition,fitted:now.fitted,updates:null,withdrawn:false}};});
   // A component that has a status already starts from it.
   const load=()=>{const part=all[now.part],was=part&&records().components.find(one=>parts.byRef(one.refs.components[0])===part);now.condition=was?.condition||'Not checked';now.fitted=was?.fitted||'Original';now.note=was?.note||'';};
   if(now.take){now.part=String(all.indexOf(now.take));now.take=null;load();}
   const select=choice(now,'part','Component',[['','Choose a component'],...all.map((part,n)=>[String(n),part.label+(part.detail?' \u00b7 '+part.detail:'')])],()=>{load();componentPage(now);document.querySelector('#projectsDialog select')?.focus();});
   const warning=doubt(now,all[now.part]);
   show('Set a component\u2019s status','',[select,pickButton(now,componentPage,part=>{now.take=part;}),choice(now,'condition','Condition',conditions,warning.show),choice(now,'fitted','Part fitted',fitted),warning.el,noteBox(now)],actions,{status});
  }
  function notePage(now){
   const box=noteBox(now,'Note'),{status,actions}=foot(now,now.old?'Save':'Add note',()=>F.cleanNote(now.note)?null:['Write the note first.',box.querySelector('textarea')],()=>entryOf(now,'note',{},{pads:[],nets:[],components:[]}));
   show(now.old?'Change this note':'Add a note',intro('',now.old),[box],actions,{status,focus:box.querySelector('textarea')});
  }
  function askToWithdraw(now){
   const {old}=now,word=LABELS[old.type];
   const {type,refs,note,versions}=old,sure=button('Withdraw this '+word,()=>whileBusy(async()=>{const {updates,...details}=versions.at(-1).details,problem=await save({type,refs,note,details:{...details,updates:old.id,withdrawn:true}});close();if(!problem){say('Withdrawn. It stays in the history.');done(type,null);}}),'is-danger');
   show(`Withdraw this ${word}?`,'',[make('p','',...(type==='note'?[]:[make('b','',`${old.kind}: ${old.where}`),'. ']),'It leaves the lists, and stays in the history. This cannot be undone.'),
    ...(type==='repair'&&records().faults.some(one=>one.fixedBy===old.id)?[make('p','','The fault that it fixed is open again.')]:[])],[button('Cancel',()=>openPage(()=>PAGES[type](now))),sure]);
  }
  const PAGES={fault:faultPage,repair:repairPage,component:componentPage,note:notePage};

  return Object.freeze({
   addFault:()=>openForm({kind:'Open circuit',where:'',note:''},faultPage),
   // where and refs: of the failed test.
   faultFrom:({where,refs,note})=>openForm({kind:'Open circuit',where:F.cleanWhere(where),given:refs,note:note||'',test:true},faultPage),
   addRepair:()=>openForm({kind:'Wire link',where:'',fixes:'',note:''},repairPage),
   repairOf:fault=>openForm({kind:'Repaired track',where:fault.where,given:fault.refs,fixes:fault.id,note:''},repairPage),
   setComponent:()=>openForm({part:'',condition:'Not checked',fitted:'Original',note:''},componentPage),
   changeComponent:record=>openForm({part:'',take:parts.byRef(record.refs.components[0]),condition:'Not checked',fitted:'Original',note:''},componentPage),
   addNote:()=>openForm({note:''},notePage),
   change(record){const {type,kind,where,refs,note,fixes,open}=record;openForm({old:record,kind,where,given:refs,note,fixes:fixes||'',open:open===false?'Fixed':'Open',was:open===false?'Fixed':'Open'},PAGES[type]);}
  });
 }
 window.PCBRepairForms=Object.freeze({create});
})();
