// Repair projects (issue #282): the Projects button and its window, the strip that shows which project is open, and
// the Project tab of the connection panel.
// js/storage.js keeps the projects, and js/backup-format.js says which of them can be used. A project belongs to one
// board, and each board has its own open project, which is still open when the user comes back to that board.
// Names come from storage and files, so they are only ever added to the page as text.
// Classic script: defines window.PCBProjects.
(function(){
 'use strict';
 const PROBLEMS={board:'This version of the app does not have this board. You can still export or delete it.',newer:'Made by a newer version of the app. Update this copy to open it.',damaged:'This project is damaged and cannot be opened.'};
 const CHANGED_ELSEWHERE='This project was changed in another tab, so nothing was saved. It has been read again: please try again.';
 const random=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);

 // board: the manifest of the board in view. preferences: as they were at the start. switchBoard(id): opens another
 // board. layoutChanged(): the board has more or less room. say(text): a short message over the board.
 function attach({board,preferences,beforeOpen,switchBoard,layoutChanged,say}){
  const F=window.PCBBackupFormat,W=window.PCBWindow,storage=window.PCBStorage,boards=window.PCB_BOARD_REGISTRY;
  const at=id=>document.getElementById(id),dialog=at('projectsDialog'),opener=at('projects'),strip=at('projectStrip');
  const nothing={showConnection(){}};
  if(!opener)return nothing;
  if(!F||!W||!dialog||!strip||typeof dialog.showModal!=='function'){opener.hidden=true;return nothing;}
  const {make,iconButton,button,count,day,info,statusLine,notStoring}=W;
  const {show,whileBusy,openPage,isCurrent,open:openWindow,close}=W.create(dialog,{titleId:'projectsTitle',name:'Projects'});
  const OPEN_KEY=storage.OPEN_PROJECT+board.id,boardLabel=id=>boards.find(one=>one.id===id)?.label||id||'Unknown board';
  // The open project, as F.listProjects() gives it, or null. sets is how many saved sets of traces it has.
  let project=null,reading=0;

  async function read(){
   const [records,events]=await Promise.all([storage.getAll('projects'),storage.getAll('projectEvents')]);
   const whole=F.withParts(records,events);
   return {records,list:F.listProjects(whole,boards),sets:F.listStored(whole,boards).items.filter(item=>item.kind===F.SAVED_TRACES&&item.boardId===board.id)};
  }

  // --- The strip and the tab ---
  const bar=at('panelBar'),heading=bar.querySelector('h2'),tabs=at('panelTabs'),connectionTab=at('connectionTab'),projectTab=at('projectTab'),connectionBody=at('connectionBody'),projectBody=at('projectBody');
  // Which tab is in view is kept, so that a project that has just been opened on another board shows itself there.
  let tab='connection';
  function showTab(name,keep=true){
   const changed=tab!==name,onProject=Boolean(project)&&name==='project';tab=name;
   connectionBody.hidden=onProject;projectBody.hidden=!onProject;
   for(const [el,on] of [[connectionTab,!onProject],[projectTab,onProject]]){el.setAttribute('aria-selected',String(on));el.tabIndex=on?0:-1;}
   if(changed&&keep)storage.setPreference('panelTab',name).catch(error=>console.warn('Unable to save the tab in view.',error));
  }
  function draw(){
   const on=Boolean(project),was=!strip.hidden;
   opener.classList.toggle('is-on',on);
   strip.hidden=!on;heading.hidden=on;tabs.hidden=!on;
   for(const [body,label] of [[connectionBody,'connectionTab'],[projectBody,'projectTab']]){
    if(on){body.setAttribute('role','tabpanel');body.setAttribute('aria-labelledby',label);}else{body.removeAttribute('role');body.removeAttribute('aria-labelledby');}
   }
   if(on){
    const name=make('b','',project.name),state=make('span','project-state','Saved');state.setAttribute('role','status');
    strip.replaceChildren(make('span','project-name',W.drawing('folder'),make('span','','Project: ',name)),state,iconButton('x','Exit project',exit));
    const parts=[make('h2','',project.name),make('p','muted',boardLabel(project.boardId))];
    // Something in the app's data for this board is not as it was. Results of tests say which nets it matters for (#283).
    if(project.item.boardFingerprint&&project.item.boardFingerprint!==window.PCB_BOARD_FINGERPRINTS?.[board.id])
     parts.push(make('div','project-note',make('b','','The board data in the app has changed'),make('p','','The app\u2019s data for this board is not the same as when this project was created, for example because a mistake in it was corrected. Results that you recorded before the change may no longer be valid. Nothing in the project has been altered or deleted.')));
    const traces=button(`Saved traces (${project.item.savedTraceIds.length})`,()=>openWindow(traces,showTraces));traces.id='projectTraces';traces.setAttribute('aria-haspopup','dialog');
    parts.push(traces);projectBody.replaceChildren(...parts);
   }else{strip.replaceChildren();projectBody.replaceChildren();}
   showTab(tab,false);
   if(was!==on)layoutChanged();
  }
  // Reads the project again and shows it as it is now. If it has gone, or cannot be opened, none is open.
  async function load(id){
   const now=++reading,{list}=await read();if(now!==reading)return;
   project=list.find(one=>one.id===id&&one.boardId===board.id&&!one.problem)||null;draw();
   if(!project)await storage.remove('preferences',OPEN_KEY);
  }
  const refresh=async()=>{if(project)try{await load(project.id);}catch(error){console.warn('Unable to read the project.',error);}};
  async function exit(){
   try{await storage.remove('preferences',OPEN_KEY);}catch(error){console.warn('Unable to close the project.',error);say('The project could not be closed.');return;}
   reading++;project=null;tab='connection';draw();opener.focus();say('You have left the project. Everything in it is saved.');
  }
  const chooseTab=(name,focus)=>{showTab(name);if(focus)(name==='project'?projectTab:connectionTab).focus();if(name==='project')refresh();};
  connectionTab.addEventListener('click',()=>chooseTab('connection'));projectTab.addEventListener('click',()=>chooseTab('project'));
  tabs.addEventListener('keydown',event=>{if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;event.preventDefault();chooseTab(tab==='project'?'connection':'project',true);});

  // --- Saving ---
  // Writes one change to a project, as the record is in the store, with a line in its history. Returns the problem, or ''.
  async function change(record,changes,entry){
   const now=new Date().toISOString(),next={...record,...changes,updatedAt:now};
   try{await storage.saveProject(next,{events:entry?F.storedEntries(next,[{id:random(),createdAt:now,...entry}]):[]});return '';}
   catch(error){
    console.warn('Unable to save the project.',error);
    return error?.name==='ProjectChangedError'?CHANGED_ELSEWHERE:error?.name==='ProjectGoneError'?'This project has been deleted in another tab.':'The change could not be saved. The browser may be out of space.';
   }
  }
  const failed=(status,text)=>{status.classList.add('is-bad');status.textContent=text;};

  // --- The window ---
  const cancel=()=>button('Cancel',()=>openPage(showList));
  const field=(label,input)=>make('label','backup-name',make('span','',label),input);
  function nameBox(value,action){
   const input=make('input');input.type='text';input.maxLength=F.LIMITS.name;input.autocomplete='off';input.value=value;
   const update=()=>{action.disabled=!F.cleanName(input.value);};
   input.addEventListener('input',update);update();
   input.addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.isComposing){event.preventDefault();if(!action.disabled)action.click();}});
   return input;
  }
  async function openProject(id,boardId){
   await storage.setPreference(storage.OPEN_PROJECT+boardId,id);tab='project';await storage.setPreference('panelTab','project');
   if(boardId!==board.id){close();await switchBoard(boardId);return;}
   await load(id);close();
  }

  async function showList(now,first=false,problem=''){
   if(!storage.describe().projectStorageAvailable){show('Projects','',[notStoring('projects and saved traces')],[button('Close',close)],{first,closesOutside:true});return;}
   const {list}=await read();if(!isCurrent(now))return;
   const status=statusLine(),content=[];if(problem)failed(status,problem);
   for(const [n,one] of list.entries()){
    if(one.boardId!==list[n-1]?.boardId)content.push(make('h3','project-board',boardLabel(one.boardId)));
    const isOpen=one.id===project?.id,when=day(one.updatedAt,true),words=make('div','project-words',make('b','',one.name));
    if(isOpen)words.append(' ',make('span','backup-chip is-good','Open'));
    if(when)words.append(make('small','','Changed '+when));
    if(one.problem)words.append(make('small','is-warning',PROBLEMS[one.problem]));
    const enter=isOpen?make('span','backup-icon'):iconButton('enter','Open',()=>whileBusy(async()=>{
     try{await openProject(one.id,one.boardId);}catch(error){console.warn('Unable to open the project.',error);failed(status,'The project could not be opened.');}
    })),rename=iconButton('pencil','Rename',()=>openPage(now=>showRename(now,one.id)));
    if(!isOpen){enter.classList.add('is-primary');enter.disabled=Boolean(one.problem);enter.setAttribute('aria-label','Open '+one.name);}
    rename.disabled=!one.item;rename.setAttribute('aria-label','Rename '+one.name);
    content.push(make('div','project-row',words,make('div','project-icons',enter,rename)));
   }
   if(!list.length)content.push(make('div','backup-box',make('b','','No projects yet'),make('p','backup-muted','Create one to record continuity tests, faults and repairs. You can still look at boards and save traces without one.')));
   show('Projects','One project for each Amiga you work on. Saved in this browser only.',content,[button('New project',()=>openPage(showNew),'is-primary')],{first,closesOutside:true,status});
  }

  function showNew(){
   const status=statusLine(),select=make('select'),create=button('Create and open',()=>whileBusy(async()=>{
    const now=new Date().toISOString(),boardId=select.value,id=`${F.REPAIR_PROJECT}:${boardId}:${random()}`;
    const problem=await change({id,kind:F.REPAIR_PROJECT,schemaVersion:F.PROJECT_VERSION,boardId,name:F.cleanName(name.value),createdAt:now,revision:0,boardFingerprint:window.PCB_BOARD_FINGERPRINTS?.[boardId]||null,savedTraceIds:[]},{},{type:'created'});
    if(problem){failed(status,problem);return;}
    try{await openProject(id,boardId);}catch(error){console.warn('Unable to open the new project.',error);openPage(now=>showList(now,false,'The project was created, but it could not be opened.'));}
   }),'is-primary'),name=nameBox('',create);
   for(const one of boards){const option=make('option','',one.label);option.value=one.id;select.append(option);}
   select.value=board.id;
   show('New project','',[field('Name',name),field('Board',select),make('p','backup-note','A project belongs to one board, and that cannot be changed later.')],[cancel(),create],{status,focus:name});
  }

  async function showRename(now,id){
   const {records,list}=await read();if(!isCurrent(now))return;
   const record=records.find(one=>one.id===id),one=list.find(one=>one.id===id);if(!one?.item){await showList(now);return;}
   const status=statusLine(),save=button('Rename',()=>whileBusy(async()=>{
    const wanted=F.cleanName(name.value),problem=wanted===one.name?'':await change(record,{name:wanted},{type:'renamed',details:{name:wanted}});
    if(id===project?.id)await refresh();
    openPage(now=>showList(now,false,problem));
   }),'is-primary'),name=nameBox(one.name,save);
   show('Rename project','',[field('Name',name)],[cancel(),save],{status,focus:name});name.select();
  }

  // Each tick is saved at once.
  async function showTraces(now,first=false,problem=''){
   const {records,list,sets}=await read();if(!isCurrent(now))return;
   const one=list.find(one=>one.id===project?.id),status=statusLine(),done=button('Done',close,'is-primary');
   if(!one?.item){await refresh();close();return;}
   if(problem)failed(status,problem);
   let record=records.find(other=>other.id===one.id),chosen=new Set(one.item.savedTraceIds);
   const rows=sets.map(set=>{
    const box=make('input');box.type='checkbox';box.checked=chosen.has(set.id);
    box.addEventListener('change',()=>whileBusy(async()=>{
     const next=new Set(chosen);if(box.checked)next.add(set.id);else next.delete(set.id);
     const text=await change(record,{savedTraceIds:[...next].sort()});await refresh();
     if(text){openPage(now=>showTraces(now,false,text));return;}
     chosen=next;record=await storage.get('projects',one.id);status.classList.remove('is-bad');status.textContent='';
    }));
    return make('label','backup-pick',box,make('span','',make('b','',set.name),make('small','',count(set.traces.items.length,'trace'))));
   });
   if(!rows.length)rows.push(make('div','backup-box',make('b','','No saved traces on this board yet'),make('p','backup-muted','Select two or more traces, then save them with the bookmark at the top of the connection panel.')));
   show('Saved traces in this project','Tick the sets that belong to it. They stay available without the project too.',rows,[done],{first,closesOutside:true,status});
  }

  opener.addEventListener('click',()=>{if(dialog.open)return;beforeOpen();openWindow(opener,showList);});
  const kept=preferences[OPEN_KEY];
  if(typeof kept==='string'&&kept&&storage.describe().projectStorageAvailable){
   if(preferences.panelTab==='project')tab='project';
   load(kept).catch(error=>console.warn('Unable to open the project.',error));
  }
  // For when the user picks a trace: its details take the place of the project's.
  return {showConnection(){if(project&&tab==='project')showTab('connection');}};
 }
 window.PCBProjects=Object.freeze({attach});
})();
