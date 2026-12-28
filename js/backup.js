// The Save and Import window (issue #280), opened from the Settings menu: export saved work to a .pcbproj
// file, import one, and delete what the app has stored, by type. The rules for files are in js/backup-format.js, and
// the all-or-nothing writes in js/storage.js. Nothing is uploaded.
//
// Text from a file or from the store is untrusted: it is only ever set as text, never as HTML.
// Classic script: defines window.PCBBackup.
(function(){
 'use strict';
 const ICONS={x:'M6 6l12 12M18 6L6 18',tickall:'M8 4h12v12M4 8h12v12H4zM7 14l2.5 2.5 4-5',untickall:'M8 4h12v12M4 8h12v12H4z',tick:'M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5.5',untick:'M5 5h14v14H5z',some:'M5 5h14v14H5zM8.5 12h7',closed:'M9 6l6 6-6 6',open:'M6 9l6 6 6-6'};
 const STATES={new:['New','is-good'],same:['Already on this board',''],clash:['Conflict','is-warning'],bad:['Cannot be used','is-bad']};
 const REASONS={board:'Its board is not in this version of the app',kind:'This version of the app cannot use this kind of item',newer:'It was made by a newer version of the app',damaged:'It is damaged',twice:'It is in the file more than once',taken:'Something else saved in this browser has the same ID'};

 const make=(tag,name='',...content)=>{const el=document.createElement(tag);if(name)el.className=name;if(tag==='button')el.type='button';el.append(...content);return el;};
 function drawing(icon){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',ICONS[icon]);svg.append(path);return svg;
 }
 function setIcon(button,icon,label){button.replaceChildren(drawing(icon));button.title=label;button.setAttribute('aria-label',label);}
 const iconButton=(icon,label,action)=>{const button=make('button','backup-icon');setIcon(button,icon,label);button.addEventListener('click',action);return button;};
 const button=(text,action,name='')=>{const el=make('button',name,text);el.addEventListener('click',action);return el;};
 const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
 const quoted=name=>'\u201c'+name+'\u201d';
 const day=(date,time)=>{const at=new Date(date||NaN);return Number.isNaN(at.getTime())?'':at.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',...(time?{hour:'2-digit',minute:'2-digit'}:{})});};
 const isProject=item=>item.kind===window.PCBBackupFormat.REPAIR_PROJECT;
 const about=item=>[isProject(item)?'':count(item.traces.items.length,'trace'),day(item.updatedAt)].filter(Boolean).join(' \u00b7 ');
 const describe=item=>[isProject(item)?'Project':'Saved traces',about(item)].filter(Boolean).join(' \u00b7 ');

 // Firefox gives a page no Save window, but Save Link As in its right-click menu has one.
 const FIREFOX=typeof window.showSaveFilePicker!=='function'&&/ Firefox\//.test(navigator.userAgent);
 // Asked each time, because a laptop can become a tablet. A touch screen beside a mouse still has a right click.
 const mainlyTouch=()=>/Android/.test(navigator.userAgent)||window.matchMedia?.('(pointer: coarse)').matches===true;

 // opener: what gets the focus back. beforeOpen(): closes the menus. afterDelete(types): loads the app again.
 function attach({opener,beforeOpen,afterDelete}){
  const F=window.PCBBackupFormat,storage=window.PCBStorage,boards=window.PCB_BOARD_REGISTRY;
  const dialog=document.getElementById('backupDialog'),menuItem=document.getElementById('openBackup');
  if(!F||!dialog||!menuItem||typeof dialog.showModal!=='function'){if(menuItem)menuItem.hidden=true;return;}
  let turn=0,busy=false,backdropCloses=false;

  // What is in the projects store: as it is, and with each project's history put into it.
  async function readSaved(){
   const seen=await storage.getAll('projects');
   return {seen,records:F.withParts(seen,await storage.getAll('projectEvents'))};
  }

  // --- The window ---
  // The title and the foot, with the buttons and what became of them, stay in view while a long list scrolls.
  function show(title,subtitle,content,actions,{first=false,closesOutside=false,status,under}={}){
   const heading=make('h2','',title),words=make('div','',heading),close=iconButton('x','Close window',()=>dialog.close());
   heading.id='backupTitle';heading.tabIndex=-1;if(subtitle)words.append(make('p','backup-muted',subtitle));
   backdropCloses=closesOutside;
   dialog.replaceChildren(make('div','backup-body',make('div','backup-head',words,close),...content,make('div','backup-foot',...(status?[status]:[]),make('div','backup-actions',...actions),...(under?[under]:[]))));
   dialog.scrollTop=0;
   // A new page in the window starts at its heading, so that a screen reader reads it.
   (first?close:heading).focus();
  }
  // While the store or a file is being written, nothing else can be pressed and the window stays open.
  async function whileBusy(work){
   if(busy)return;
   busy=true;const pressed=document.activeElement,off=[...dialog.querySelectorAll('button,input')].filter(el=>!el.disabled);
   for(const el of off)el.disabled=true;
   try{await work();}
   finally{busy=false;for(const el of off)el.disabled=false;if(dialog.open&&pressed?.isConnected&&!dialog.contains(document.activeElement))pressed.focus();}
  }
  const info=(text,kind)=>{const box=make('div','backup-info '+kind,text);if(kind==='is-bad')box.setAttribute('role','alert');return box;};
  const statusLine=()=>{const line=make('p','backup-status');line.setAttribute('role','status');return line;};
  const cancel=()=>button('Cancel',()=>dialog.close());
  const closeButton=(text='Close')=>button(text,()=>dialog.close(),'is-primary');

  // --- The list of items, the same in both windows: a row for each board, which opens to show its items ---
  // groups: [{title, entries, about(), open}]. An entry is a row of the list; canTick, isOn and set(entries, on) say
  // what its tick means, and draw(entry) gives {el, box, update}. Returns {content, refresh}, for show() and any change.
  let lists=0;
  function boardList(groups,{canTick,isOn,set,draw,none}){
   const refreshers=[],all=groups.flatMap(group=>group.entries).filter(canTick),total=make('b');total.setAttribute('aria-live','polite');
   refreshers.push(()=>{total.textContent=all.length?`${all.filter(isOn).length} of ${all.length} selected`:none;});
   const content=[make('div','backup-tickrow',total,...(all.length?[iconButton('tickall','Select all',()=>set(all,true)),iconButton('untickall','Deselect all',()=>set(all,false))]:[]))];
   for(const {title,entries,about,open} of groups){
    const items=make('div','backup-items'),arrow=make('span','backup-arrow'),words=make('small'),toggle=make('button','backup-open',arrow,make('span','',make('b','',title),words)),ticks=entries.filter(canTick);
    items.id='backupItems'+(++lists);toggle.setAttribute('aria-controls',items.id);
    const showItems=on=>{items.hidden=!on;toggle.setAttribute('aria-expanded',String(on));arrow.replaceChildren(drawing(on?'open':'closed'));};
    toggle.addEventListener('click',()=>showItems(items.hidden));showItems(open||groups.length===1);
    refreshers.push(()=>{words.replaceChildren(...about());});
    const row=make('div','backup-board',make('h3','',toggle));
    if(ticks.length){
     const icon=iconButton('untick','',()=>set(ticks,!ticks.every(isOn)));row.append(icon);
     // Like a tick box, the picture is how things are now. The label says what a click does.
     refreshers.push(()=>{const every=ticks.every(isOn);setIcon(icon,every?'tick':ticks.some(isOn)?'some':'untick',(every?'Deselect all for ':'Select all for ')+title);});
    }
    for(const entry of entries){
     const {name,about:words,chip,more}=draw(entry),box=make('input'),can=canTick(entry);
     const line=make(can?'label':'div','backup-pick',can?box:make('span','backup-nobox'),make('span','',make('b','',name),make('small','',words)),...(chip?[chip]:[]));
     if(can){box.type='checkbox';box.addEventListener('change',()=>set([entry],box.checked));refreshers.push(()=>{box.checked=isOn(entry);});}
     items.append(more?make('div','',line,more):line);
    }
    content.push(row,items);
   }
   return {content,refresh:()=>{for(const update of refreshers)update();}};
  }

  // --- Export ---
  const type='application/octet-stream';
  // {name, blob}, or null if these are too many for one file.
  function makeFile(items){
   const now=new Date(),text=F.write(items,{appVersion:String(window.APP_VERSION?.label||'').replace(/^v/,''),exportedAt:now.toISOString()});
   return text===null?null:{name:`amiga-backup-${now.getDate()}-${now.toLocaleString('en-GB',{month:'short'}).toLowerCase()}${F.EXTENSION}`,blob:new Blob([text],{type})};
  }
  // A download that has started still needs the address of its file for a while.
  const release=url=>setTimeout(()=>URL.revokeObjectURL(url),60000);
  // Returns what to tell the user, or '' if they cancelled.
  async function saveFile(items){
   const made=makeFile(items);
   if(!made)return 'These are too many for one file. Deselect some, and export them in another file.';
   const {name,blob}=made;
   if(typeof window.showSaveFilePicker==='function'){
    let handle=null;
    try{handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'Amiga PCB Workbench backup',accept:{[type]:[F.EXTENSION]}}]});}
    catch(error){if(error?.name==='AbortError')return '';console.warn('Save As is not available; downloading instead.',error);}
    if(handle){
     const file=await handle.createWritable();
     try{await file.write(blob);await file.close();}catch(error){try{await file.abort();}catch{}throw error;}
     return `Saved as ${handle.name}.`;
    }
   }
   const link=make('a'),url=URL.createObjectURL(blob);
   link.href=url;link.download=name;link.hidden=true;document.body.append(link);link.click();link.remove();
   release(url);
   return `Sent to this browser\u2019s downloads as ${name}.`;
  }
  const exportTo=(items,status)=>whileBusy(async()=>{
   status.classList.remove('is-bad');status.textContent='';
   try{status.textContent=await saveFile(items);}
   catch(error){console.warn('Unable to save the backup file.',error);status.classList.add('is-bad');status.textContent='The file could not be saved.';}
  });

  // The link under Export in Firefox. It always holds the file that Export would make, so that Save Link As saves
  // that. A plain click does what Export does.
  let held='';
  const letGo=()=>{if(held)release(held);held='';};
  function firefoxLink(exportNow){
   if(!FIREFOX||mainlyTouch())return null;
   const link=make('a','','Right click save as...');
   link.addEventListener('click',event=>{event.preventDefault();if(link.hasAttribute('href'))exportNow();});
   const hold=items=>{
    const made=items.length?makeFile(items):null;letGo();
    if(made){held=URL.createObjectURL(made.blob);link.href=held;link.download=made.name;}
    else{link.removeAttribute('href');link.removeAttribute('download');}
   };
   return {el:make('p','backup-firefox','Firefox only: ',link),hold};
  }

  function deleteRow(){
   return make('div','backup-delete',make('span','backup-muted','Remove what the app has stored locally in this browser.'),button('Delete saved data',()=>openPage(showDelete),'is-danger'));
  }
  async function showMain(at,first){
   if(!storage.describe().projectStorageAvailable){
    const kept=storage.describe().mode!=='memory';
    show('Save and Import','',[make('div','backup-info is-bad',make('b','','This browser is not storing data for the app.'),' This can happen in a private window, or when site data is blocked. The board viewer still works, but saved traces cannot be kept.'),...(kept?[deleteRow()]:[])],[button('Close',()=>dialog.close())],{first,closesOutside:true});
    return;
   }
   const {items,unreadable}=F.listStored((await readSaved()).records,boards);
   if(at!==turn)return;
   const off=new Set(),status=statusLine(),content=[],exportNow=()=>exportTo(ticked(),status),link=items.length?firefoxLink(exportNow):null;let list=null;
   const isOn=item=>!off.has(item.id),ticked=()=>items.filter(isOn);
   const save=button('Export',exportNow,'is-primary');
   const refresh=()=>{const n=ticked().length;save.disabled=!n;save.textContent=n?'Export '+count(n,'item'):'Export';status.textContent='';link?.hold(ticked());list?.refresh();};
   if(items.length){
    const groups=boards.map(board=>({title:board.label,entries:items.filter(item=>item.boardId===board.id)})).filter(group=>group.entries.length);
    for(const group of groups)group.about=()=>[`${group.entries.filter(isOn).length} of ${group.entries.length} selected`];
    list=boardList(groups,{canTick:()=>true,isOn,set:(some,on)=>{for(const item of some)if(on)off.delete(item.id);else off.add(item.id);refresh();},draw:item=>({name:item.name,about:describe(item)})});
    content.push(...list.content,make('p','backup-note','The file is not encrypted: anyone who has it can read it. Your settings are not included.'));
   }else content.push(make('div','backup-box',make('b','','Nothing saved yet'),make('p','backup-muted','Saved traces will be listed here. You can import a file now.')));
   if(unreadable)content.push(make('p','backup-note',`${count(unreadable,'other saved item')} cannot be used by this version of the app, so ${unreadable===1?'it is':'they are'} not listed.`));
   show('Save and Import','Save your work to a file, or bring it in from another browser or computer.',content,[button('Import a file',()=>openPage(showChoose)),save],{first,closesOutside:true,status,under:link?.el});
   dialog.firstChild.append(deleteRow());
   refresh();
  }

  // --- Import ---
  function showChoose(){
   const input=make('input');input.type='file';input.hidden=true;input.setAttribute('aria-label','File to import');
   // A computer lists .pcbproj files first, and can still show the rest. A tablet may not know the kind and not let
   // the user pick one, so there is no filter there.
   if(!mainlyTouch())input.accept=F.EXTENSION;
   input.addEventListener('change',()=>{const file=input.files[0];if(file)openPage(at=>checkFile(at,file));});
   show('Import a file','Choose a .pcbproj file to import. Nothing will change until you confirm.',[input],[cancel(),button('Choose a file',()=>{input.value='';input.click();},'is-primary')]);
  }
  const INCOMPATIBLE='Error: incompatible format';
  function showRefused(text,advice,kind='is-bad'){
   const again=kind==='is-bad'?[button('Choose another file',()=>openPage(showChoose))]:[];
   show('This file cannot be imported','',[info(text,kind),make('p','','Nothing has been changed. '+advice)],[...again,closeButton()]);
  }
  async function checkFile(at,file){
   // The size is checked before anything is read.
   if(file.size>F.LIMITS.bytes){showRefused(INCOMPATIBLE,'Check that you chose the right file.');return;}
   let content;
   try{content=F.read(await file.text());}catch(error){console.warn('Unable to read the file.',error);content={problem:'refused'};}
   if(at!==turn)return;
   if(content.problem==='newer')showRefused('It was made by a newer version of the app than this one.','Update this copy of the app, then import the file again.','is-warning');
   else if(content.problem)showRefused(INCOMPATIBLE,'Try exporting again from the other computer.');
   else await showReview(at,{name:F.cleanName(file.name),...content});
  }
  const OPEN_ITEMS=12;
  async function showReview(at,file,problem){
   const {seen,records}=await readSaved();
   if(at!==turn)return;
   const rows=F.review(file.items,records,boards),refreshers=[],status=statusLine();
   let names;
   const save=button('Import',()=>runImport(file,rows,names,{seen,records},status),'is-primary');
   // What an item that differs or needs a new name shows under it, while it is ticked. Null for any other item.
   const choices=(row,index)=>{
    const more=make('div','backup-more');
    if(row.state==='clash'){
     const group=make('div','backup-choices');group.setAttribute('role','radiogroup');group.setAttribute('aria-label','What to do with '+row.name);
     for(const [value,title,words] of [['both','Keep both',()=>{const name=names.get(row);return name?`Keep the board version and rename the file version to ${quoted(name.name)}.`:'Keep the board version and add the file version.';}],['replace','Replace board version',()=>`Replace the board version with the file version. ${isProject(row.mine)?'Everything in the board\u2019s project':`The board\u2019s ${count(row.mine.traces.items.length,'trace')}`} will be removed.`]]){
      const radio=make('input'),small=make('small');radio.type='radio';radio.name='backup-choice-'+index;radio.value=value;radio.checked=row.choice===value;
      radio.addEventListener('change',()=>{row.choice=value;refresh();});
      refreshers.push(()=>{if(value!=='both'||row.choice==='both')small.textContent=words();});
      group.append(make('label','backup-pick',radio,make('span','',title,small)));
     }
     more.append(group);
    }
    // Shown when the name in the file is already used on the board, with a free one filled in.
    const input=make('input'),note=make('small','backup-name-note'),field=make('label','backup-name',make('span','','Name for the file version'),make('small','',`This board already has ${quoted(row.item.name)}. Choose a different name.`),input,note);
    input.type='text';input.maxLength=F.LIMITS.name;input.autocomplete='off';note.id='backupName'+index;note.setAttribute('role','status');input.setAttribute('aria-describedby',note.id);
    input.addEventListener('input',()=>{row.typed=input.value;refresh();});
    refreshers.push(()=>{
     const name=names.get(row);field.hidden=!name?.renamed;more.hidden=!name||(row.state==='new'&&field.hidden);if(field.hidden)return;
     if(row.typed===undefined)input.value=name.name;
     input.setAttribute('aria-invalid',String(Boolean(name.problem)));
     note.textContent=name.problem==='empty'?'Type a name.':name.problem==='taken'?'This board already has that name.':'';
    });
    more.append(field);return more;
   };
   names=F.finalNames(rows,records,boards);
   const inState=(group,state)=>group.entries.filter(row=>row.state===state).length;
   const groups=boards.map(board=>({title:board.label,entries:rows.filter(row=>row.item?.boardId===board.id)})).filter(group=>group.entries.length);
   const toDecide=row=>row.state==='clash'||Boolean(names.get(row)?.renamed),ORDER=['clash','new','same'];
   for(const group of groups){
    // What differs comes first, as that is what the user has to look at.
    group.entries.sort((a,b)=>ORDER.indexOf(a.state)-ORDER.indexOf(b.state)||F.compareNames(a.name,b.name));
    // A closed row still says what is in it, and if a name typed there stops the import.
    group.about=()=>{
     const parts=['new','clash','same'].filter(state=>inState(group,state)).map(state=>make('span',state==='clash'?'is-warning':'',state==='clash'?count(inState(group,state),'conflict'):inState(group,state)+' '+STATES[state][0].toLowerCase()));
     const can=group.entries.filter(F.canTick),on=can.filter(row=>row.ticked).length;if(on<can.length)parts.push(make('span','',`${on} of ${can.length} selected`));
     if(group.entries.some(row=>names.get(row)?.problem))parts.push(make('span','is-warning','a name needs changing'));
     return parts.flatMap((part,n)=>n?[' \u00b7 ',part]:[part]);
    };
   }
   // Boards where the user has something to decide are open to begin with, unless that would make a long list.
   const deciding=groups.filter(group=>group.entries.some(toDecide));
   if(deciding.reduce((n,group)=>n+group.entries.length,0)<=OPEN_ITEMS)for(const group of deciding)group.open=true;
   const unusable=rows.filter(row=>row.state==='bad');
   if(unusable.length)groups.push({title:'Cannot be used',entries:unusable,about:()=>[count(unusable.length,'item')]});
   const list=boardList(groups,{canTick:F.canTick,isOn:row=>row.ticked,set:(some,on)=>{for(const row of some)row.ticked=on;refresh();},none:'Nothing to import',draw:row=>{
    const [label,look]=STATES[row.state];
    return {name:row.name,chip:row.item?make('span','backup-chip '+look,label):null,more:F.canTick(row)?choices(row,rows.indexOf(row)):null,
     about:row.state==='bad'?REASONS[row.reason]:row.state==='clash'?`File version: ${about(row.item)}\nBoard version: ${row.mine.name===row.item.name?'':quoted(row.mine.name)+' \u00b7 '}${about(row.mine)}`:describe(row.item)};
   }});
   const refresh=()=>{
    names=F.finalNames(rows,records,boards);status.textContent='';
    const n=names.size;save.textContent=n?'Import '+count(n,'item'):'Import';save.disabled=!n||[...names.values()].some(name=>name.problem);
    list.refresh();for(const update of refreshers)update();
   };
   const made=day(file.exportedAt,true),leftOut=rows.some(row=>!F.canTick(row));
   show('Check the import',file.name+(made?' \u00b7 made '+made:''),[...(problem?[info(problem,'is-warning')]:[]),...list.content,...(leftOut?[make('p','backup-note','Items already on their board and those that cannot be used are left out.')]:[])],[cancel(),save],{status});
   refresh();
  }
  const newId=item=>`${item.kind}:${item.boardId}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`;
  async function runImport(file,rows,names,{seen,records},status){
   await whileBusy(async()=>{
    status.classList.remove('is-bad');status.textContent='';
    try{const made=F.toStore(rows,names,records,{now:new Date().toISOString(),newId});await storage.putAllIfUnchanged('projects',made.records,seen,made.parts);}
    catch(error){
     if(error?.name==='StoreChangedError'){await openPage(at=>showReview(at,file,'What is saved in this browser changed after the file was checked, so it has been checked again. Nothing has been imported yet.'));return;}
     console.warn('Unable to import the file.',error);
     status.classList.add('is-bad');status.textContent='The import failed, and nothing has been changed. The browser may be out of space.';return;
    }
    openPage(()=>showSummary(rows,names));
   });
  }
  const NAMED=10;
  function showSummary(rows,names){
   const list=make('ul','backup-summary');
   const line=(look,label,which,nameOf=row=>row.name)=>{const found=rows.filter(which);if(found.length)list.append(make('li','',make('span',look,label+': '),found.slice(0,NAMED).map(nameOf).join(', ')+(found.length>NAMED?` and ${found.length-NAMED} more`:'')));};
   const finalName=row=>names.get(row).name,written=row=>names.has(row),replaced=row=>row.choice==='replace';
   line('is-good','\u2713 Imported',row=>written(row)&&!replaced(row)&&!names.get(row).renamed,finalName);
   line('is-good','\u2713 Imported with a new name',row=>written(row)&&!replaced(row)&&names.get(row).renamed,finalName);
   line('is-good','\u2713 Replaced',row=>written(row)&&replaced(row),row=>finalName(row)===row.mine.name?finalName(row):`${row.mine.name}, now ${quoted(finalName(row))}`);
   line('','Skipped, as you chose',row=>F.canTick(row)&&!row.ticked);
   line('','Skipped, already on the board',row=>row.state==='same');
   for(const [reason,words] of Object.entries(REASONS))line('is-warning','Skipped. '+words,row=>row.reason===reason);
   show('Import finished','',[list],[closeButton('Done')]);
  }

  // --- Delete saved data ---
  // A tick box for each type of data, all ticked to begin with. The types are those of js/storage.js.
  async function showDelete(at){
   const full=storage.describe().projectStorageAvailable,records=full?(await readSaved()).records:[],{items}=F.listStored(records,boards);
   if(at!==turn)return;
   const status=statusLine(),boxes=new Map(),list=make('div','backup-types'),chosen=()=>[...boxes].filter(([,box])=>box.checked).map(([type])=>type);
   const row=(type,name,about)=>{
    const box=make('input');box.type='checkbox';box.checked=true;box.addEventListener('change',refresh);boxes.set(type,box);
    list.append(make('label','backup-pick',box,make('span','',make('b','',name),make('small','',about))));
   };
   const remove=button('',()=>whileBusy(async()=>{
    const types=chosen();
    try{await storage.deleteData(types);}
    catch(error){console.warn('Unable to delete the saved data.',error);status.classList.add('is-bad');status.textContent='The saved data could not be deleted.';return;}
    afterDelete(types);
   }),'is-danger');
   function refresh(){const n=chosen().length;remove.disabled=!n;remove.textContent=n===boxes.size?'Delete everything':'Delete selected';}
   // As js/storage.js divides them: whatever is not a set of traces goes with the projects.
   const words=(found,usable,one)=>(usable.length?count(usable.length,one)+' on '+count(new Set(usable.map(item=>item.boardId)).size,'board'):`No ${one}s`)+(found.length>usable.length?', and '+count(found.length-usable.length,'saved item')+' that this version of the app cannot use':'');
   if(full){
    const isSet=record=>record.kind===F.SAVED_TRACES;
    row('traces','Saved traces',words(records.filter(isSet),items.filter(isSet),'set'));
    row('projects','Repair projects',words(records.filter(record=>!isSet(record)),F.listProjects(records,boards).filter(({problem})=>!problem||problem==='board'),'project'));
   }
   row('settings','Settings','PCB colour, accelerated rendering, panel layout and the last board used');
   row('views','Board views','The zoom, side and selected traces remembered for each board');
   refresh();
   const shared=window.location.protocol==='file:'?'Other copies of the app opened from this computer in this browser may share the same storage, and would lose the same data. ':'';
   show('Delete saved data?','',[make('p','','Choose what to delete. It cannot be undone.'),list,info(shared+'Close the app in any other tab first.','is-warning')],[
    ...(items.length?[button('Export first',()=>exportTo(items,status))]:[]),cancel(),remove],{status});
  }

  // Each page of the window has a turn, so that a slow answer for one that has gone is dropped.
  async function openPage(page,first=false){
   const at=++turn;
   try{await page(at,first);}
   catch(error){
    console.warn('Unable to read the saved data.',error);if(at!==turn)return;
    show('Save and Import','',[info('The saved data could not be read.','is-bad')],[button('Close',()=>dialog.close())],{first,closesOutside:true});
   }
  }
  menuItem.addEventListener('click',()=>{
   if(dialog.open)return;
   beforeOpen();dialog.replaceChildren();dialog.showModal();openPage(showMain,true);
  });
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{turn++;letGo();dialog.replaceChildren();opener.focus();});
  // The content fills the window, so a click on the dialog itself is a click outside it.
  dialog.addEventListener('click',event=>{if(event.target===dialog&&backdropCloses&&!busy)dialog.close();});
 }

 window.PCBBackup=Object.freeze({attach});
})();
