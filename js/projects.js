// Repair projects (issue #282): the Projects button and its window, the strip that shows which project is open, and
// the Project tab of the connection panel, with its tests, power points and history (issue #283).
// js/storage.js keeps the projects, and js/backup-format.js says which of them can be used. A project belongs to one
// board, and each board has its own open project, which is still open when the user comes back to that board.
// Names come from storage and files, so they are only ever added to the page as text.
// Classic script: defines window.PCBProjects.
(function(){
 'use strict';
 const PROBLEMS={board:'This version of the app does not have this board. You can still export or delete it.',newer:'Made by a newer version of the app. Update this copy to open it.',damaged:'This project is damaged and cannot be opened.'};
 // What the strip says, and what its button does, if there is one. Every state but the first two has a change that is not saved.
 const STATES={
  saved:['Saved'],saving:['Saving\u2026'],
  failed:['Not saved: the browser refused to store the change. It is still on screen.','Try again'],
  changed:['This project was changed in another tab. Your last change is not saved yet.','Load the newer version and add my change'],
  gone:['This project was deleted in another tab, so your last change cannot be saved.'],
  newer:['This project was changed by a newer version of the app, so your last change cannot be saved. Update this copy to open it.']
 };
 const SLOW_MS=400;              // a save that takes longer says that it is still going on
 const random=()=>Date.now().toString(36)+'-'+Math.random().toString(36).slice(2,10);

 // board: the manifest of the board in view. preferences: as they were at the start. switchBoard(id): opens another
 // board. layoutChanged(): the board has more or less room. say(text): a short message over the board. view: what the
 // guided test can see and do on the board (js/guided-test.js).
 function attach({board,preferences,beforeOpen,switchBoard,layoutChanged,say,view}){
  const F=window.PCBBackupFormat,W=window.PCBWindow,storage=window.PCBStorage,boards=window.PCB_BOARD_REGISTRY;
  const at=id=>document.getElementById(id),dialog=at('projectsDialog'),opener=at('projects'),strip=at('projectStrip');
  const nothing={showConnection(){},mayLeave:async()=>true,drop(){},selectionChanged(){},oppositeChanged(){},viewChanged(){},resetWindows(){},isNetVerified:()=>false,isTesting:()=>false,boardClicked:()=>false,padClicked:()=>false,lineClicked:()=>false,listClicked:()=>false};
  if(!opener)return nothing;
  if(window.PCBBoardMenu?.isPhone(navigator.userAgent)){opener.hidden=true;const note=at('projectsNote');if(note)note.hidden=false;return nothing;}
  if(!F||!W||!dialog||!strip||typeof dialog.showModal!=='function'){opener.hidden=true;return nothing;}
  const {make,iconButton,button,count,quoted,day,info,statusLine,notStoring}=W;
  const {show,whileBusy,openPage,isCurrent,open:openWindow,close}=W.create(dialog,{titleId:'projectsTitle',name:'Projects',onClose:()=>{after=null;answer?.(false);}});
  const OPEN_KEY=storage.OPEN_PROJECT+board.id,boardLabel=id=>boards.find(one=>one.id===id)?.label||id||'Unknown board';
  // The open project, or null: as it is in the store (record, and kept as F.listProjects() gives it), and as it is on
  // screen, with the changes that are not in the store yet. A change is {apply(project), entry, tests}: what it makes of
  // the name, savedTraceIds, unsavedTests and probes, its line in the history, and the tests to add, or tests(all), which
  // gives those that it changes, as they are afterwards. So it can also be made to a newer version of the project. after: what to do once a project of this board is open.
  let project=null,kept=null,record=null,unsaved=[],state='saved',reading=0,saving=null,answer=null,dropped=false,guide=null,verified=null,after=null;
  // list, history: the project's tests and its history. only: the ID of the test that is shown by itself, or null.
  let list=null,history=null,only=null;
  // marks, forms, lists: the project's records (issue #284). amounts: what they come to, for the history of. place: the key of
  // the record whose place is shown on the board, or null.
  let marks=null,forms=null,lists=null,reports=null,pins=null,amounts={of:null,now:null},place=null;

  async function read(){
   const [records,events,tests]=await Promise.all(['projects','projectEvents','verifiedTraces'].map(store=>storage.getAll(store)));
   const whole=F.withParts(records,events,tests),{items}=F.listStored(whole,boards);
   return {records,items,list:F.listProjects(whole,boards),sets:items.filter(item=>item.kind===F.SAVED_TRACES&&item.boardId===board.id)};
  }

  // --- The strip and the tab ---
  const bar=at('panelBar'),heading=bar.querySelector('h2'),tabs=at('panelTabs'),connectionTab=at('connectionTab'),projectTab=at('projectTab'),connectionBody=at('connectionBody'),projectBody=at('projectBody');
  // Which tab is in view is kept, so that a project that has just been opened on another board shows itself there.
  let tab='connection';
  function showTab(name,keep=true){
   const changed=tab!==name,onProject=Boolean(project)&&name==='project';tab=name;
   connectionBody.hidden=onProject;projectBody.hidden=!onProject;
   guide?.refresh();
   for(const [el,on] of [[connectionTab,!onProject],[projectTab,onProject]]){el.setAttribute('aria-selected',String(on));el.tabIndex=on?0:-1;}
   if(changed&&keep)storage.setPreference('panelTab',name).catch(error=>console.warn('Unable to save the tab in view.',error));
  }
  // The parts of the strip stay the same ones, so that a screen reader reads each new state and the focus is not lost.
  const stripName=make('b'),stripState=make('span','project-state'),stripAction=button('',()=>retestDue()?showRetests():state==='changed'?addToNewer():save()),stripExit=iconButton('x','Exit project',()=>exit());
  const switchHome=make('span','verified-home');
  stripState.setAttribute('role','status');strip.replaceChildren(make('span','project-name',W.drawing('folder'),make('span','','Project: ',stripName)),stripState,stripAction,switchHome,stripExit);
  // So do those of the tab: the click that brings the user back to the window also has the project read again, and a
  // button that was replaced between the press and the release would never get that click.
  const bodyName=make('h2'),bodyBoard=make('p','muted'),traces=button('',()=>openWindow(traces,showTraces));
  const noteText=make('p'),note=make('div','project-note',make('b','','The board data in the app has changed'),noteText);
  const report=button('Create a report',()=>reports?.open(report),'is-primary');report.id='projectReport';report.setAttribute('aria-haspopup','dialog');report.hidden=true;
  const buttons=make('div','project-buttons',report,traces);
  traces.id='projectTraces';traces.setAttribute('aria-haspopup','dialog');
  // Dismiss closes the note until the app is closed: that is kept for this tab only, by the ID of the project. With the
  // box ticked it goes in the project's history, with the fingerprint of the data, so it lasts until that changes again.
  const NOTES_KEY='pcb-project-notes',fingerprint=()=>window.PCB_BOARD_FINGERPRINTS?.[board.id],closedNotes=new Map(),noMore=make('input');let noteOf=null;
  try{const kept=JSON.parse(sessionStorage.getItem(NOTES_KEY));if(kept&&typeof kept==='object')for(const [id,print] of Object.entries(kept))closedNotes.set(id,print);}catch{}
  noMore.type='checkbox';note.append(make('label','',noMore,make('span','','Don\u2019t show this again until the next change')),button('Dismiss',()=>{
   const entry=noMore.checked&&{type:'boardDataNoted',details:{boardFingerprint:fingerprint()}};
   closedNotes.set(project.id,fingerprint());try{sessionStorage.setItem(NOTES_KEY,JSON.stringify(Object.fromEntries(closedNotes)));}catch{}
   if(entry)edit(()=>({}),entry);else draw();
   traces.focus();
  }));
  // How many tests have to be done again because the app's data for their nets has changed. The rest of the board does not
  // matter. noteDue(): whether there are any and the user has not closed the note about it.
  const retests=()=>guide&&project?guide.rules.count(guide.saved()).retest:0;
  function noteDue(){
   const now=fingerprint();
   return retests()>0&&closedNotes.get(project.id)!==now&&!project.item.history.some(entry=>entry.type==='boardDataNoted'&&entry.details.boardFingerprint===now);
  }
  // The strip says so too, once there is nothing to say about saving.
  const retestDue=()=>state==='saved'&&Boolean(project)&&noteDue();
  function showRetests(){chooseTab('project',true);showSection('tests');list?.showAll();projectBody.scrollTop=0;}
  const alerts=()=>state!=='saved'&&state!=='saving';
  function drawState(){
   const due=retestDue(),[words,action]=due?[`The data for this board has changed. ${count(retests(),'test needs','tests need')} a retest.`,'Show']:STATES[state],focused=document.activeElement===stripAction,height=strip.offsetHeight;
   if(stripState.textContent!==words)stripState.textContent=words;
   strip.classList.toggle('is-alert',due||alerts());stripAction.hidden=!action;if(action)stripAction.textContent=action;else if(focused)stripExit.focus();
   if(!strip.hidden&&height&&strip.offsetHeight!==height)layoutChanged();
  }
  function draw(){
   const on=Boolean(project),was=!strip.hidden;
   opener.classList.toggle('is-on',on);
   strip.hidden=!on;heading.hidden=on;tabs.hidden=!on;drawState();
   for(const [body,label] of [[connectionBody,'connectionTab'],[projectBody,'projectTab']]){
    if(on){body.setAttribute('role','tabpanel');body.setAttribute('aria-labelledby',label);}else{body.removeAttribute('role');body.removeAttribute('aria-labelledby');}
   }
   if(!on)projectBody.replaceChildren();
   else{
    if(!traces.isConnected)projectBody.replaceChildren(bodyName,bodyBoard,buttons,...(list?[sectionTabs,...sections.map(one=>one.body)]:[]));
    stripName.textContent=project.name;
    bodyName.textContent=project.name;bodyBoard.textContent=boardLabel(project.boardId);
    if(noteOf!==project.id){noteOf=project.id;noMore.checked=false;}
    if(!noteDue())note.remove();
    else{
     const n=retests(),words=`The app\u2019s data has changed for ${n===1?'a net that you tested':'nets that you tested'}, for example because a mistake in it was corrected. ${count(n,'result')} may no longer be valid and ${n===1?'is':'are'} marked Retest. Nothing in the project has been altered or deleted.`;
     if(noteText.textContent!==words)noteText.textContent=words;if(!note.isConnected)buttons.before(note);
    }
    traces.textContent=`Saved circuits (${project.item.savedTraceIds.length})`;
   }
   showTab(tab,false);
   if(was!==on)layoutChanged();
  }
  // Reads the project again and shows it as it is now. If it has gone, or cannot be opened, none is open. A change
  // that is not saved yet is never dropped by this: saving it will find out what has become of the project.
  async function load(id){
   const now=++reading,{records,list}=await read();if(now!==reading||unsaved.length)return;
   if(project?.id!==id)startAfresh();kept=list.find(one=>one.id===id&&one.boardId===board.id&&!one.problem)||null;record=kept&&records.find(one=>one.id===id);project=kept;state='saved';draw();
   if(!project)await storage.remove('preferences',OPEN_KEY);
  }
  const refresh=async()=>{if(project&&!unsaved.length)try{await load(project.id);}catch(error){console.warn('Unable to read the project.',error);}};
  function forget(){marks?.stop();showNothing();reading++;project=kept=record=null;setUnsaved([]);state='saved';tab='connection';draw();guide?.close();}
  async function exit(){
   const lost=unsaved.length>0;if(!await mayLeave())return;
   try{await storage.remove('preferences',OPEN_KEY);}catch(error){console.warn('Unable to close the project.',error);say('The project could not be closed.');return;}
   forget();opener.focus();say(lost&&dropped?'You have left the project without saving the last change.':'You have left the project. Everything in it is saved.');
  }
  const chooseTab=(name,focus)=>{showTab(name);if(focus)(name==='project'?projectTab:connectionTab).focus();if(name==='project')refresh();};
  connectionTab.addEventListener('click',()=>chooseTab('connection'));projectTab.addEventListener('click',()=>chooseTab('project'));
  tabs.addEventListener('keydown',event=>{if(event.key!=='ArrowLeft'&&event.key!=='ArrowRight')return;event.preventDefault();chooseTab(tab==='project'?'connection':'project',true);});

  // --- Saving ---
  // Every change to the open project is saved at once. One that cannot be saved stays on screen, and the strip says so.
  const warn=event=>{event.preventDefault();event.returnValue='';};
  function setUnsaved(changes){
   unsaved=changes;
   if(changes.length)window.addEventListener('beforeunload',warn);else window.removeEventListener('beforeunload',warn);
  }
  const applied=(to,changes)=>changes.reduce((now,change)=>({...now,...change.apply(now)}),to);
  // Nothing of how the last project was looked at is left.
  function startAfresh(){only=null;marks?.stop();showNothing();list?.reset();history?.reset();lists?.reset();if(list)showSection('tests');}
  // The tests after these changes, and those of them that are to be written.
  function testsAfter(tests,changes){
   const all=new Map(tests.map(test=>[test.id,test])),written=new Map(),cleared=new Set();
   for(const {tests:own,clear} of changes){for(const test of typeof own==='function'?own([...all.values()]):own||[]){all.set(test.id,test);written.set(test.id,test);}for(const id of clear||[])if(all.delete(id)){written.delete(id);cleared.add(id);}}
   return {all:written.size||cleared.size?[...all.values()]:tests,written:[...written.values()],cleared:[...cleared]};
  }
  const parts=({savedTraceIds,unsavedTests,probes})=>({savedTraceIds,unsavedTests,probes});
  const withChanges=(one,changes)=>{const {name,savedTraceIds,unsavedTests,probes}=applied({...parts(one.item),name:one.name},changes);return {...one,name,item:{...one.item,name,savedTraceIds,unsavedTests,probes,tests:testsAfter(one.item.tests,changes).all,history:[...one.item.history,...changes.map(change=>change.entry).filter(Boolean)]}};};
  // Makes a change and saves it. clear: the IDs of tests to delete for good. Returns '' or, if it is not saved, what the strip says.
  async function edit(apply,entry,tests,clear){
   if(!project)return 'This project has been deleted in another tab.';
   reading++;    // what is being read now would be older than this change
   setUnsaved([...unsaved,{apply,entry:entry&&{id:random(),createdAt:new Date().toISOString(),...entry},tests,clear}]);
   project=withChanges(kept,unsaved);draw();
   if(state==='saved'||state==='saving'||state==='failed')await save();
   return unsaved.length?STATES[state][0]:'';
  }
  // One save at a time. A change made while one is going on is saved after it.
  function save(){
   if(!unsaved.length)return Promise.resolve();
   return saving||(saving=saveAll().finally(()=>{saving=null;}));
  }
  async function saveAll(){
   const slow=setTimeout(()=>{state='saving';drawState();},SLOW_MS);
   try{
    while(unsaved.length){
     const changes=unsaved,made=testsAfter(kept.item.tests,changes),next={...applied({...record,unsavedTests:kept.item.unsavedTests,probes:kept.item.probes},changes),schemaVersion:F.PROJECT_VERSION,updatedAt:new Date().toISOString()};
     record=await storage.saveProject(next,{events:F.storedParts(next,changes.map(change=>change.entry).filter(Boolean)),tests:F.storedParts(next,made.written),cleared:F.storedIds(next,made.cleared)});
     kept=withChanges(kept,changes);setUnsaved(unsaved.slice(changes.length));
    }
    state='saved';
   }catch(error){
    console.warn('Unable to save the project.',error);
    state={ProjectChangedError:'changed',ProjectGoneError:'gone'}[error?.name]||'failed';
   }
   clearTimeout(slow);drawState();
  }
  // Another tab has saved the project since it was read here. Takes that version, and makes the changes to it.
  async function addToNewer(){
   try{
    const {records,list}=await read(),newest=list.find(one=>one.id===project?.id);
    if(!project||state!=='changed')return;
    if(!newest||newest.problem){state=newest?'newer':'gone';drawState();return;}
    kept=newest;record=records.find(one=>one.id===newest.id);project=withChanges(kept,unsaved);state='saving';draw();
   }catch(error){console.warn('Unable to read the newer version.',error);return;}
   await save();
  }
  // Whether the open project can be left. If a change cannot be saved, the user chooses.
  async function mayLeave(){
   if(unsaved.length&&state!=='changed'&&state!=='gone'&&state!=='newer')await save();
   if(!unsaved.length){dropped=false;return true;}
   answer?.(false);
   const leave=await new Promise(done=>{
    answer=done;
    const page=()=>show('Leave without saving?','',[make('p','','The last change to ',make('b','',project.name),' is not saved. If you leave the project now, that change is lost.')],[button('Cancel',close),button('Leave without saving',()=>{answer=null;done(true);},'is-danger')]);
    if(dialog.open)openPage(page);else openWindow(opener,page);
   });
   answer=null;dropped=leave;if(leave){setUnsaved([]);close();}
   return leave;
  }
  // Another tab may have changed the project while this one was out of sight, and an import may replace it.
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')refresh();});
  window.addEventListener('focus',refresh);at('backupDialog')?.addEventListener('close',refresh);

  // Writes one change to a project that is not open. Returns the problem, or ''.
  async function change(record,changes,entry){
   const now=new Date().toISOString(),next={...record,...changes,schemaVersion:F.PROJECT_VERSION,updatedAt:now};
   try{await storage.saveProject(next,{events:F.storedParts(next,[{id:random(),createdAt:now,...entry}])});return '';}
   catch(error){
    console.warn('Unable to save the project.',error);
    return error?.name==='ProjectChangedError'?'This project was changed in another tab, so nothing was saved. It has been read again: please try again.':error?.name==='ProjectGoneError'?'This project has been deleted in another tab.':'The change could not be saved. The browser may be out of space.';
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
   await storage.setPreference(storage.OPEN_PROJECT+boardId,id);tab='project';await storage.setPreference('panelTab','project');const then=after;
   if(boardId!==board.id){close();await switchBoard(boardId);return;}
   await load(id);
   // Once the window has closed and given the focus back, as this may put it somewhere else.
   if(then&&project?.id===id)dialog.addEventListener('close',()=>{showTab('connection');then();},{once:true});
   close();
  }

  async function openFrom(id,boardId,problem){
   if(!await mayLeave())return;
   await whileBusy(async()=>{try{await openProject(id,boardId);}catch(error){console.warn('Unable to open the project.',error);const page=now=>showList(now,false,problem);if(dialog.open)openPage(page);else openWindow(opener,page);}});
  }

  // problem and done: what became of what the user did last, if there is something to say.
  async function showList(now,first=false,problem='',done=''){
   if(!storage.describe().projectStorageAvailable){show('Projects','',[notStoring('projects and saved circuits')],[button('Close',close)],{first,closesOutside:true});return;}
   const {list}=await read();if(!isCurrent(now))return;
   const status=statusLine(),content=[],add=iconButton('folderplus','New project',()=>openPage(showNew));add.classList.add('is-primary');
   if(problem)failed(status,problem);else status.textContent=done;
   for(const [n,stored] of list.entries()){
    const one=stored.id===project?.id?{...stored,name:project.name}:stored;    // with a change that is not saved yet
    if(one.boardId!==list[n-1]?.boardId)content.push(make('h3','project-board',boardLabel(one.boardId)));
    const isOpen=one.id===project?.id,when=day(one.updatedAt,true),words=make('div','project-words',make('b','',one.name));
    if(isOpen)words.append(' ',make('span','backup-chip is-good','Open'));
    const tests=isOpen?project.item.tests:one.item?.tests,made=tests?.filter(test=>!test.withdrawnAt).length;
    if(when)words.append(make('small','','Changed '+when+(made?' \u00b7 '+count(made,'test'):'')));
    if(one.problem)words.append(make('small','is-warning',PROBLEMS[one.problem]));
    const enter=isOpen?make('span','backup-icon'):iconButton('enter','Open',()=>openFrom(one.id,one.boardId,'The project could not be opened.')),rename=iconButton('pencil','Rename',()=>openPage(now=>showRename(now,one.id))),remove=iconButton('bin','Delete',()=>openPage(now=>showDelete(now,one.id)));
    if(!isOpen){enter.classList.add('is-primary');enter.disabled=Boolean(one.problem);enter.setAttribute('aria-label','Open '+one.name);}
    rename.disabled=!one.item;rename.setAttribute('aria-label','Rename '+one.name);remove.setAttribute('aria-label','Delete '+one.name);
    content.push(make('div','project-row',words,make('div','project-icons',enter,rename,remove)));
   }
   if(!list.length)content.push(make('div','backup-box',make('b','','No projects yet'),make('p','backup-muted','Create one to record continuity tests, faults and repairs. You can still look at boards and save circuits without one.')));
   // The walkthrough (issue #335) has a window of its own, which takes this one's place.
   const toTour=window.PCBWalkthrough?.available?button('Take the tour',()=>{close();window.PCBWalkthrough.open(opener);}):null;toTour?.classList.add('tour-open');
   show('Projects','Each project groups work for one Amiga. You can create multiple projects, each linked to a board type. Projects stay saved in this browser until you delete them. You can export projects and load them again later.',content,toTour?[toTour,add]:[add],{first,closesOutside:true,status});
  }

  function showNew(){
   const status=statusLine(),select=make('select'),create=button('Create and open',()=>whileBusy(async()=>{
    const now=new Date().toISOString(),boardId=select.value,id=`${F.REPAIR_PROJECT}:${boardId}:${random()}`;
    const problem=await change({id,kind:F.REPAIR_PROJECT,schemaVersion:F.PROJECT_VERSION,boardId,name:F.cleanName(name.value),createdAt:now,revision:0,boardFingerprint:window.PCB_BOARD_FINGERPRINTS?.[boardId]||null,savedTraceIds:[]},{},{type:'created'});
    if(problem){failed(status,problem);return;}
    made={id,boardId};
   }).then(()=>made&&openFrom(made.id,made.boardId,'The project was created, but it could not be opened.')),'is-primary'),name=nameBox('',create);
   let made=null;
   for(const one of boards){const option=make('option','',one.label);option.value=one.id;select.append(option);}
   select.value=board.id;
   show('New project','',[field('Name',name),field('Board',select),make('p','backup-note','A project belongs to one board, and that cannot be changed later.')],[cancel(),create],{status,focus:name});
  }

  async function showRename(now,id){
   const {records,list}=await read();if(!isCurrent(now))return;
   const record=records.find(one=>one.id===id),one=list.find(one=>one.id===id);if(!one?.item){await showList(now);return;}
   const before=id===project?.id?project.name:one.name;
   const status=statusLine(),save=button('Rename',()=>whileBusy(async()=>{
    const wanted=F.cleanName(name.value),entry={type:'renamed',details:{name:wanted}};
    const problem=wanted===before?'':id===project?.id?await edit(()=>({name:wanted}),entry):await change(record,{name:wanted},entry);
    openPage(now=>showList(now,false,problem));
   }),'is-primary'),name=nameBox(before,save);
   show('Rename project','',[field('Name',name)],[cancel(),save],{status,focus:name});name.select();
  }

  // Any project in the list can be deleted, also one that cannot be opened. The sets of traces added to it are kept.
  async function showDelete(now,id){
   const {list,items}=await read();if(!isCurrent(now))return;
   const one=list.find(one=>one.id===id);if(!one){await showList(now);return;}
   const isOpen=id===project?.id,name=isOpen?project.name:one.name,status=statusLine();
   // As it is on screen, with a change that is not saved yet. A project that this version cannot read cannot be exported.
   const stored=items.find(item=>item.id===id&&item.kind===F.REPAIR_PROJECT),item=stored&&isOpen?{...stored,name,...parts(project.item),tests:project.item.tests}:stored;
   const toExport=item?[item,...items.filter(set=>set.kind===F.SAVED_TRACES&&item.savedTraceIds.includes(set.id))]:[];
   const remove=button('Delete project',()=>whileBusy(async()=>{
    status.classList.remove('is-bad');status.textContent='';
    try{await saving;await storage.deleteProject(id);}
    catch(error){console.warn('Unable to delete the project.',error);failed(status,'The project could not be deleted.');return;}
    if(id===project?.id)forget();
    openPage(now=>showList(now,false,'',quoted(name)+' was deleted.'));
   }),'is-danger');
   show('Delete this project?','',[make('p','',make('b','',name),', with everything recorded in it and its history. This cannot be undone.'),make('p','','Saved circuits added to it are kept.'),...(item?[]:[make('p','backup-note','This version of the app cannot read all of this project, so it cannot export it.')])],[
    ...(item&&window.PCBBackup?[button('Export first',()=>whileBusy(()=>window.PCBBackup.exportItems(toExport,status)))]:[]),cancel(),remove],{status});
  }

  // Each tick is saved at once.
  async function showTraces(now,first=false){
   await refresh();const {sets}=await read();if(!isCurrent(now))return;
   if(!project){close();return;}
   const status=statusLine(),done=button('Done',close,'is-primary'),chosen=new Set(project.item.savedTraceIds);
   const rows=sets.map(set=>{
    const box=make('input');box.type='checkbox';box.checked=chosen.has(set.id);
    box.addEventListener('change',async()=>{
     const on=box.checked,problem=await edit(({savedTraceIds})=>({savedTraceIds:[...savedTraceIds.filter(id=>id!==set.id),...(on?[set.id]:[])].sort()}));
     if(problem)failed(status,problem+' Close this window to choose what to do.');else{status.classList.remove('is-bad');status.textContent='';}
    });
    return make('label','backup-pick',box,make('span','',make('b','',set.name),make('small','',count(set.traces.items.length,'circuit'))));
   });
   if(!rows.length)rows.push(make('div','backup-box',make('b','','No saved circuits on this board yet'),make('p','backup-muted','Select two or more circuits, then save them with the bookmark at the top of the connection panel.')));
   show('Saved circuits in this project','Tick the sets that belong to it. They stay available without the project too.',rows,[done],{first,closesOutside:true,status});
  }

  // --- The sections of the tab: the tests, the power points and the history ---
  const sections=[],sectionTabs=make('div','project-sections');let section='tests';
  sectionTabs.setAttribute('role','tablist');sectionTabs.setAttribute('aria-label','Project');
  function addSection(name,icon,label,body){
   const tab=button('',()=>showSection(name));tab.append(W.drawing(icon));tab.id='project-'+name;tab.title=label;tab.setAttribute('aria-label',label);tab.setAttribute('role','tab');
   body.id=tab.id+'-section';body.setAttribute('role','tabpanel');body.setAttribute('aria-labelledby',tab.id);tab.setAttribute('aria-controls',body.id);
   sections.push({name,tab,body});sectionTabs.append(tab);
  }
  function showSection(name,focus){
   section=name;
   for(const one of sections){const on=one.name===name;one.body.hidden=!on;one.tab.setAttribute('aria-selected',String(on));one.tab.tabIndex=on?0:-1;if(on&&focus)one.tab.focus();}
   if(name==='history')history?.show();
  }
  // How the tab is now, to come back to after a test that is started from it.
  function wayBack(){
   if(tab!=='project')return null;const was=section,top=projectBody.scrollTop;
   return ()=>{chooseTab('project');showSection(was);projectBody.scrollTop=top;projectTab.focus({preventScroll:true});};
  }
  sectionTabs.addEventListener('keydown',event=>{
   const step={ArrowLeft:-1,ArrowRight:1}[event.key];if(!step)return;event.preventDefault();event.stopPropagation();
   showSection(sections[(sections.findIndex(one=>one.name===section)+step+sections.length)%sections.length].name,true);
  });
  // Changes one test, which only ever means its name or that it was withdrawn. The first time that it was withdrawn stays.
  const amend=(id,changes)=>edit(()=>({}),null,tests=>tests.filter(test=>test.id===id&&!(changes.withdrawnAt&&test.withdrawnAt)).map(test=>({...test,...changes})));
  // Shows one test by itself on the board, or all again for null.
  function showOne(id){
   only=id;const row=id!==null&&guide.saved().find(one=>one.test.id===id);if(row)guide.showPads(row.test.padIds);
   guide.refresh();
  }

  // --- Faults, repairs, components and notes ---
  function records(){const own=project.item.history;if(amounts.of!==own)amounts={of:own,now:window.PCBRepairRecords.current(own)};return amounts.now;}
  // The places of a record that the board in the app has: {box, sides, look}, in the coordinates of the artwork. On ground
  // and the main supplies a net is only the pad that it was named by.
  function placesOf({pads,nets,components},parts){
   const {rules}=guide,own=new Set(pads.filter(id=>view.sideOf(id)&&view.element(id)));
   for(const {pad} of nets){const net=rules.netOf(pad);if(!net)continue;for(const id of net.large?[pad]:[...net.pins.values()].flat())own.add(id);}
   const all=[...own].map(id=>{const at=view.middle(id),size=view.size(id);return at&&{box:[at.x-size.width/2,at.y-size.height/2,at.x+size.width/2,at.y+size.height/2],sides:[view.sideOf(id)],look:''};});
   for(const ref of components){const part=parts.byRef(ref);if(part?.box)all.push({box:part.box,sides:part.sides.map(view.sideOfLayer),look:window.PCBPartMarks.TONES[records().components.find(one=>parts.byRef(one.refs.components[0])===part)?.condition]?.[0]||''});}
   return all.filter(Boolean);
  }
  // The outlines of the open faults (issue #375): their components and pads. A net has none.
  function faultMarks(parts){
   const open=records().faults.filter(one=>one.open),places=new Map();
   for(const {refs} of open)for(const {box,sides} of placesOf({...refs,nets:[]},parts))places.set(box.join(),{box,sides});
   return {count:open.length,places:[...places.values()]};
  }
  function showNothing(){if(place===null)return;place=null;marks?.point([]);}
  // Shows the place of a record, or nothing if it is already shown. The board turns over if there is nothing of it on this side.
  function showPlace(key,refs,parts){
   if(place===key){showNothing();guide.refresh();return;}
   const all=placesOf(refs,parts);if(!all.length)return;if(only!==null)only=null;place=key;
   if(!all.some(({sides})=>sides.includes(view.side())))view.turnTo(all[0].sides[0]);
   marks.point(all);guide.showBoxes(all.filter(({sides})=>sides.includes(view.side())).map(({box:[x0,y0,x1,y1]})=>view.shown({x:x0,y:y0,width:x1-x0,height:y1-y0})));guide.refresh();
  }
  // What the report of the project has in it: only what is in the project, and the version of the app.
  function reportOf(){
   const {item,name}=project,rows=guide.saved(),own=boards.find(one=>one.id===board.id);
   return {name,board:own.label,credit:window.PCB_BOARD_CREDITS?.[board.id]||'',createdAt:item.createdAt,madeAt:new Date().toISOString(),version:String(window.APP_VERSION?.label||''),counts:guide.rules.count(rows),
    tests:rows.map(list.forReport).sort((a,b)=>a.at<b.at?-1:a.at>b.at?1:0),events:window.PCBProjectHistory.eventsOf(item.history),records:records(),ics:icsFor(rows),lines:window.PCBRepairRecords.lines(item.history)};
  }
  // The ICs that count as tested, for the report.
  const icsFor=rows=>(pins?.tested(rows)||[]).map(({part,at,info:{pins:own,total,verified,full,untested,retest}})=>({name:part.label+(part.detail?' \u00b7 '+part.detail:''),total,verified,full,untested,retest,at,
   failed:own.filter(one=>one.state==='fail').map(({number,name})=>number+(name?` (${name})`:''))}));
  const partKey=part=>'ic '+part.label;let componentsOf=()=>[],faultsOf=()=>({count:0,places:[]});
  function addRecords(){
   const {rules}=guide,parts=window.PCBComponentParts.create(view.board),places=window.PCBRepairPlaces.create({parts,rules,pads:view.board.pads,padName:guide.padName,titleOf:view.titleOf});
   const knows=refs=>refs.pads.some(id=>view.sideOf(id)&&rules.netOf(id))||refs.nets.some(({pad})=>rules.netOf(pad))||refs.components.some(ref=>parts.byRef(ref)?.box),showRecord=(key,refs)=>showPlace(key,refs,parts);
   marks=window.PCBPartMarks.create({parts,view,layer:at('partMarks'),tools:verified.tools});
   // The pads to test after a repair: those of one net that the record names, or the first pad of the net.
   const padsToTest=({pads,nets})=>{const all=[...pads,...nets.map(({pad})=>pad)].filter(rules.netOf),net=all.length&&rules.netOf(all[0]);return all.filter(id=>rules.netOf(id)===net);};
   // What speaks against calling a component good (issue #375). rows: the tests, from review() of js/continuity.js.
   const ics=window.PCBIcPins.create({board:view.board,rules,parts}),doubtOf=(part,rows)=>({failed:ics.read(part,rows).failed,fault:window.PCBRepairRecords.faultOn(records().faults,part)});
   forms=window.PCBRepairForms.create({doubtOf:part=>doubtOf(part,guide.saved()),win:{show,openPage,open:openWindow,close,whileBusy},from:()=>projectTab,places,parts,records,padsToTest,say,
    save:entry=>edit(()=>({}),entry),// Once the window has closed, as its content goes then.
    pick:done=>dialog.addEventListener('close',()=>marks.pick(done),{once:true}),test:pads=>guide.testAgain({test:{padIds:pads},from:null}),
    done(type,refs){showSection({fault:'repairs',repair:'repairs',component:'parts',note:'notes'}[type]);if(type==='component'&&place===null)showRecord('new',refs);}});
   if(window.PCBReportWindow&&typeof ShadowRoot==='function'&&'adoptedStyleSheets' in Document.prototype){
    reports=window.PCBReportWindow.create({win:{show,openPage,open:openWindow,close,whileBusy},read:reportOf,
     picture:side=>window.PCBReportPicture.draw({manifest:view.board.manifest,element:view.element,side,found:verified.picture(guide.saved(),side)})});
    report.hidden=false;
   }
   const partOf=refs=>parts.byRef(refs.components[0]),refOf=({id,pads})=>({pads:[],nets:[],components:[{id,pads}]});
   pins=window.PCBIcPanel.create({ics,titleOf:view.titleOf,addWindow:guide.addWindow,act:{test:guide.testPin,run:guide.testPins,isRunning:guide.isRunning,side:view.side,sideOf:view.sideOf,pick:done=>marks.pick(done),say,
    show(part){if(part&&place!==partKey(part))showRecord(partKey(part),refOf(part));else if(!part){if(String(place).startsWith('ic '))showNothing();guide.refresh();}},
    isShown:part=>place===partKey(part),clear:clearIc,
    layout(){if(lists)lists.parts.hidden=pins.isShown();},toList(){if(tab!=='project')chooseTab('project');showSection('parts');}}});
   const whyOf=(part,rows)=>part?window.PCBRepairRecords.against(doubtOf(part,rows)):'';faultsOf=()=>faultMarks(parts);
   componentsOf=rows=>records().components.map(one=>{const part=partOf(one.refs);return {part,condition:one.condition,why:one.condition==='Good'?whyOf(part,rows):''};});
   lists=window.PCBRepairLists.create({forms,showPlace:showRecord,knows,pins,partOf,whyOf});return {knows,showRecord};
  }

  // Deletes the results of testing the pins of an IC one after another. Tests that were made in any other way are kept, and
  // so is what they say of its pins. from: the button. done(): called once they are gone.
  function clearIc(from,part,ics){
   const {count}=window.PCBWindow,made=ics.madeFor(part,guide.saved());if(!made.length)return;
   const ids=new Set(made.map(({id})=>id)),after=guide.rules.review(project.item.tests.filter(({id})=>!ids.has(id))),{pins}=ics.read(part,after),others=ics.othersChanged(part,guide.saved(),after),left=pins.filter(one=>one.state!=='none'&&one.state!=='untested').length;
   ask(from,`Clear the results of ${part.label}?`,[make('p','',`This deletes ${count(made.length,'result')} from testing the pins of `,make('b','',part.label),', also from the history. You cannot undo this.'),
    make('p','',left?`${count(left,'pin')} will still have a result, because other tests in the Tests tab cover ${left===1?'it':'them'}. Those tests are kept.`:'All its pins will be untested. Other tests in the Tests tab are kept.'),
    ...(others.length?[make('div','backup-info is-bad',others.length===1?'Another IC will lose results too, because these tests also covered its pins: ':'Other ICs will lose results too, because these tests also covered their pins: ',make('b','',others.map(one=>`${one.part.label} (${count(one.pins,'pin')})`).join(', ')),'.')]:[])],[
    ['Clear results',()=>{if(project)edit(()=>({}),null,null,[...ids]).then(problem=>{if(!problem&&place==='tested '+part.label){showNothing();guide.refresh();}if(!problem)say(`The results of ${part.label} have been cleared.`);});},'is-danger']]);
  }

  // --- The guided test ---
  function ask(from,title,content,actions){
   openWindow(from,()=>show(title,'',content,[button('Cancel',close),...actions.map(([text,act,look])=>button(text,()=>{close();act();},look))],{closesOutside:true}));
  }
  // For something that needs a project when none is open. then(): called once one is, unless the user gives up first.
  function wantProject(then){
   beforeOpen();
   openWindow(opener,async now=>{
    if(!storage.describe().projectStorageAvailable){showList(now);return;}
    const {list}=await read();if(!isCurrent(now))return;after=then;
    show('Tests are saved in a project','',[make('p','','A project keeps your continuity tests for one board you\u2019re working on.')],
     [button('Cancel',close),...(list.length?[button('Open a project',()=>openPage(showList))]:[]),button('New project',()=>openPage(showNew),'is-primary')],{closesOutside:true});
   });
  }
  // Where the test's windows are and whether the power points are shown, which are kept with the other settings.
  const windowPlaces={read:key=>preferences[key],keep(key,value){storage.setPreference(key,value).catch(error=>console.warn('Unable to save a setting of the test.',error));}};
  if(view&&window.PCBGuidedTest&&window.PCBContinuity&&at('testPanel')){
   // The saved tests in green on the board, with a switch for it in the strip. It needs the rules that the test has.
   const showVerified=(rows,net,selected)=>{
    if(!verified&&rows&&guide&&window.PCBVerifiedCopper){verified=window.PCBVerifiedCopper.create({rules:guide.rules,view,room:strip.ownerDocument.querySelector('.boardarea'),showAll:()=>showOne(null),preference:windowPlaces,changed:()=>guide.refresh()});switchHome.append(verified.label);addSections();}
    // A test is not shown by itself during another one, or once it has been withdrawn.
    if(net!==null||!rows?.some(row=>row.test.id===only&&row.state!=='withdrawn'))only=null;
    if(rows===null||net!==null||only!==null)showNothing();
    verified?.update(rows,net,only);const components=rows?componentsOf(rows):[];marks?.update(components,Boolean(rows)&&verified.isOn()&&only===null&&net===null,rows?faultsOf():{count:0,places:[]});if(rows)lists?.update(records(),place,rows);pins?.update(rows,components,net!==null);view.markCards?.(line=>rows?guide?.rules.resultOf(rows,line)??null:null);
    list?.update(rows||[],only,net===null?selected:null,rows!==null&&noteDue());
    if(rows)history?.update(project.item,rows,only,place);
   };
   // The sections of the tab, once the first project is open. They need the rules of the test and what is over the board.
   const addSections=()=>{
    if(list||!window.PCBTestList||!window.PCBProjectHistory||!window.PCBRepairLists)return;
    const {knows,showRecord}=addRecords();
    list=window.PCBTestList.create({rules:guide.rules,padName:guide.padName,titleOf:view.titleOf,amend,say,showOne,testAgain:guide.testAgain,goToBoard:()=>chooseTab('connection',true),startFault:one=>{chooseTab('project');forms.faultFrom(one);}});
    history=window.PCBProjectHistory.create({describe:list.describe,openCard(id){showSection('tests');list.openCard(id);},showOne,showPlace:showRecord,knows});at('netTests')?.append(list.netEl);
    for(const [name,icon,label,body] of [['tests','tests','Tests',list.el],['power','power','Verified Ground and Power',guide.points],['repairs','repairs','Faults and repairs',lists.repairs],['parts','parts','Components',make('div','',lists.parts,pins.el)],['notes','notes','Notes',lists.notes],['history','history','History',history.el]])addSection(name,icon,label,body);
    if(buttons.isConnected)buttons.after(sectionTabs,...sections.map(one=>one.body));showSection('tests');
   };
   guide=window.PCBGuidedTest.create({shown:showVerified,view:{...view,newId:random},project:()=>project?.item||null,edit:(apply,tests)=>edit(apply,null,tests),ask,wantProject,say,inView:()=>tab==='connection',showConnection:()=>showTab('connection'),wayBack,preference:windowPlaces,icPads:rows=>pins?.pads(rows)||[]});
  }

  opener.addEventListener('click',()=>{if(dialog.open)return;beforeOpen();openWindow(opener,showList);});
  const wanted=preferences[OPEN_KEY];
  if(typeof wanted==='string'&&wanted&&storage.describe().projectStorageAvailable){
   if(preferences.panelTab==='project')tab='project';
   load(wanted).catch(error=>console.warn('Unable to open the project.',error));
  }
  // For when the user picks a trace: its details take the place of the project's.
  // mayLeave(): before the board changes. drop(): the projects have been deleted here, so there is nothing left to save.
  // The rest are for the guided test: the selected trace or the view has changed, and clicks that it may use.
  return {showConnection(){if(project&&tab==='project')showTab('connection');},mayLeave,drop(){setUnsaved([]);},
   selectionChanged(){guide?.refresh();},oppositeChanged(){verified?.sidesChanged();},viewChanged(){guide?.viewChanged();marks?.draw();},boardClicked:event=>Boolean(marks?.clicked(event)),resetWindows(){verified?.reset();pins?.resetWindow();guide?.resetWindows();},isNetVerified:id=>Boolean(project&&guide?.isNetVerified(id)),isTesting:()=>Boolean(guide?.isOpen()||marks?.isPicking()),
   padClicked:id=>Boolean((!guide?.isOpen()||guide.isRunning())&&pins?.padClicked(id)||guide?.padClicked(id)),lineClicked:line=>Boolean(guide?.lineClicked(line)),listClicked:id=>Boolean(guide?.listClicked(id))};
 }
 window.PCBProjects=Object.freeze({attach});
})();
