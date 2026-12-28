// The Back up and transfer window (issue #280), opened from the Settings menu: export saved work to a .pcbproj
// file, import one, and delete everything the app has stored. The rules for files are in js/backup-format.js, and
// the all-or-nothing writes in js/storage.js. Nothing is uploaded.
//
// Text from a file or from the store is untrusted: it is only ever set as text, never as HTML.
// Classic script: defines window.PCBBackup.
(function(){
 'use strict';
 const ICONS={x:'M6 6l12 12M18 6L6 18',tickall:'M8 4h12v12M4 8h12v12H4zM7 14l2.5 2.5 4-5',untickall:'M8 4h12v12M4 8h12v12H4z',tick:'M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5.5',untick:'M5 5h14v14H5z'};
 const STATES={new:['New','is-good'],same:['Already here',''],clash:['Different here','is-warning'],bad:['Cannot be used','is-bad']};
 const REASONS={board:'Its board is not in this version of the app',kind:'This version of the app cannot use this kind of item',damaged:'It is damaged',twice:'It is in the file more than once',taken:'Something else saved here has the same ID'};

 const make=(tag,name='',...content)=>{const el=document.createElement(tag);if(name)el.className=name;if(tag==='button')el.type='button';el.append(...content);return el;};
 function setIcon(button,icon,label){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg'),path=document.createElementNS('http://www.w3.org/2000/svg','path');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');path.setAttribute('d',ICONS[icon]);svg.append(path);
  button.replaceChildren(svg);button.title=label;button.setAttribute('aria-label',label);
 }
 const iconButton=(icon,label,action)=>{const button=make('button','backup-icon');setIcon(button,icon,label);button.addEventListener('click',action);return button;};
 const button=(text,action,name='')=>{const el=make('button',name,text);el.addEventListener('click',action);return el;};
 const count=(n,one,many=one+'s')=>n+' '+(n===1?one:many);
 const quoted=name=>'\u201c'+name+'\u201d';
 const day=(date,time)=>{const at=new Date(date||NaN);return Number.isNaN(at.getTime())?'':at.toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',...(time?{hour:'2-digit',minute:'2-digit'}:{})});};
 const about=item=>[count(item.traces.items.length,'trace'),day(item.updatedAt)].filter(Boolean).join(', ');

 // opener: what gets the focus back. beforeOpen(): closes the menus. afterDelete(): loads the app again.
 function attach({opener,beforeOpen,afterDelete}){
  const F=window.PCBBackupFormat,storage=window.PCBStorage,boards=window.PCB_BOARD_REGISTRY;
  const dialog=document.getElementById('backupDialog'),menuItem=document.getElementById('openBackup');
  if(!F||!dialog||!menuItem||typeof dialog.showModal!=='function'){if(menuItem)menuItem.hidden=true;return;}
  const boardName=id=>boards.find(board=>board.id===id)?.label||id;
  let turn=0,busy=false,backdropCloses=false;

  // --- The window ---
  function show(title,subtitle,content,actions,{first=false,closesOutside=false}={}){
   const heading=make('h2','',title),words=make('div','',heading),close=iconButton('x','Close window',()=>dialog.close());
   heading.id='backupTitle';heading.tabIndex=-1;if(subtitle)words.append(make('p','backup-muted',subtitle));
   backdropCloses=closesOutside;
   dialog.replaceChildren(make('div','backup-body',make('div','backup-head',words,close),...content,make('div','backup-actions',...actions)));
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

  // --- Export ---
  // Returns what to tell the user, or '' if they cancelled.
  async function saveFile(items){
   const now=new Date(),text=F.write(items,{appVersion:String(window.APP_VERSION?.label||'').replace(/^v/,''),exportedAt:now.toISOString()});
   if(text===null)return 'These are too many for one file. Untick some, and export them in another file.';
   const name=`amiga-backup-${now.getDate()}-${now.toLocaleString('en-GB',{month:'short'}).toLowerCase()}${F.EXTENSION}`;
   const type='application/octet-stream',blob=new Blob([text],{type});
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
   setTimeout(()=>URL.revokeObjectURL(url),60000);
   return `Sent to this browser\u2019s downloads as ${name}.`;
  }
  const exportTo=(items,status)=>whileBusy(async()=>{
   status.classList.remove('is-bad');status.textContent='';
   try{status.textContent=await saveFile(items);}
   catch(error){console.warn('Unable to save the backup file.',error);status.classList.add('is-bad');status.textContent='The file could not be saved.';}
  });

  function deleteRow(){
   return make('div','backup-delete',make('span','backup-muted','Remove everything the app has stored in this browser.'),button('Delete all saved data',()=>openPage(showDelete),'is-danger'));
  }
  async function showMain(at,first){
   if(!storage.describe().projectStorageAvailable){
    const kept=storage.describe().mode!=='memory';
    show('Back up and transfer','',[make('div','backup-info is-bad',make('b','','This browser is not storing data for the app.'),' This can happen in a private window, or when site data is blocked. The board viewer still works, but saved traces cannot be kept.'),...(kept?[deleteRow()]:[])],[button('Close',()=>dialog.close())],{first,closesOutside:true});
    return;
   }
   const {items,unreadable}=F.listStored(await storage.getAll('projects'),boards);
   if(at!==turn)return;
   const off=new Set(),status=statusLine(),content=[],refreshers=[];
   const ticked=()=>items.filter(item=>!off.has(item.id));
   const save=button('Export',()=>exportTo(ticked(),status),'is-primary');
   const refresh=()=>{
    const n=ticked().length;save.disabled=!n;save.textContent=n?'Export '+count(n,'item'):'Export';status.textContent='';
    for(const update of refreshers)update(n);
   };
   const set=(list,on)=>{for(const item of list)if(on)off.delete(item.id);else off.add(item.id);refresh();};
   if(items.length){
    const total=make('b');total.setAttribute('aria-live','polite');refreshers.push(n=>{total.textContent=`${n} of ${items.length} ticked`;});
    content.push(make('div','backup-tickrow',total,iconButton('tickall','Tick all',()=>set(items,true)),iconButton('untickall','Untick all',()=>set(items,false))));
    for(const board of boards){
     const list=items.filter(item=>item.boardId===board.id);if(!list.length)continue;
     const all=iconButton('untick','',()=>set(list,list.some(item=>off.has(item.id))));
     refreshers.push(()=>{const some=list.some(item=>off.has(item.id));setIcon(all,some?'tick':'untick',(some?'Tick all for ':'Untick all for ')+board.label);});
     content.push(make('div','backup-tickrow',make('h3','',board.label),all));
     for(const item of list){
      const box=make('input');box.type='checkbox';box.addEventListener('change',()=>set([item],box.checked));refreshers.push(()=>{box.checked=!off.has(item.id);});
      content.push(make('label','backup-pick',box,make('span','',make('b','',item.name),make('small','',['Saved traces',count(item.traces.items.length,'trace'),day(item.updatedAt)].filter(Boolean).join(' \u00b7 ')))));
     }
    }
    content.push(make('p','backup-note','The file is not encrypted: anyone who has it can read it. Your settings are not included.'));
   }else content.push(make('div','backup-box',make('b','','Nothing saved yet'),make('p','backup-muted','Saved traces will be listed here. You can import a file now.')));
   if(unreadable)content.push(make('p','backup-note',`${count(unreadable,'other saved item')} cannot be used by this version of the app, so ${unreadable===1?'it is':'they are'} not listed.`));
   show('Back up and transfer','Save your work to a file, or bring it in from another browser or computer.',[...content,status],[button('Import a file',()=>openPage(showChoose)),save],{first,closesOutside:true});
   dialog.firstChild.append(deleteRow());
   refresh();
  }

  // --- Import ---
  function showChoose(){
   // No filter on the kind of file: some tablets would then not let the user pick one.
   const input=make('input');input.type='file';input.hidden=true;input.setAttribute('aria-label','File to import');
   input.addEventListener('change',()=>{const file=input.files[0];if(file)openPage(at=>checkFile(at,file));});
   show('Import a file','Choose a .pcbproj file. It is checked first, and nothing changes until you agree.',[input],[cancel(),button('Choose a file',()=>{input.value='';input.click();},'is-primary')]);
  }
  function showRefused(text,advice,kind='is-bad'){
   const again=kind==='is-bad'?[button('Choose another file',()=>openPage(showChoose))]:[];
   show('This file cannot be imported','',[info(text,kind),make('p','','Nothing has been changed. '+advice)],[...again,closeButton()]);
  }
  async function checkFile(at,file){
   // The size is checked before anything is read.
   if(file.size>F.LIMITS.bytes){showRefused('It is larger than any file this app makes, so it was not read.','Check that you chose the right file.');return;}
   let content;
   try{content=F.read(await file.text());}catch(error){console.warn('Unable to read the file.',error);content={problem:'refused'};}
   if(at!==turn)return;
   if(content.problem==='newer')showRefused('It was made by a newer version of the app than this one.','Update this copy of the app, then import the file again.','is-warning');
   else if(content.problem)showRefused('It is damaged, or was not made by Amiga PCB Workbench.','Try exporting again from the other computer.');
   else await showReview(at,{name:F.cleanName(file.name),...content});
  }
  async function showReview(at,file,problem){
   const seen=await storage.getAll('projects');
   if(at!==turn)return;
   const rows=F.review(file.items,seen,boards),refreshers=[],status=statusLine();
   let names;
   const save=button('Import',()=>runImport(file,rows,names,seen,status),'is-primary');
   const refresh=()=>{
    names=F.finalNames(rows,seen,boards);
    const n=names.size;save.textContent=n?'Import '+count(n,'item'):'Import';save.disabled=!n||[...names.values()].some(name=>name.problem);
    for(const update of refreshers)update();
   };
   const items=rows.map((row,index)=>{
    const [label,look]=STATES[row.state],box=make('div','backup-item',make('div','backup-item-head',make('span','',row.name),make('span','backup-chip '+look,label)));
    box.dataset.state=row.state;
    box.append(make('small','',row.item?'Saved traces \u00b7 '+boardName(row.item.boardId):REASONS[row.reason]));
    if(row.state==='clash'){
     box.append(make('small','',`In the file: ${about(row.item)}. Here: ${row.mine.name===row.item.name?'':quoted(row.mine.name)+', '}${about(row.mine)}.`));
     const group=make('div','backup-choices');group.setAttribute('role','radiogroup');group.setAttribute('aria-label','What to do with '+row.name);
     for(const [value,title,words] of [['both','Keep both',()=>{const name=names.get(row);return name?`The one in the file becomes ${quoted(name.name)}`:'The one in the file is added too';}],['replace','Replace mine',()=>`Mine is lost, with its ${count(row.mine.traces.items.length,'trace')}`],['skip','Skip',()=>'Keep mine only']]){
      const radio=make('input'),small=make('small');radio.type='radio';radio.name='backup-choice-'+index;radio.value=value;radio.checked=row.choice===value;
      radio.addEventListener('change',()=>{row.choice=value;refresh();});
      refreshers.push(()=>{if(value!=='both'||row.choice==='both')small.textContent=words();});
      group.append(make('label','backup-pick',radio,make('span','',title,small)));
     }
     box.append(group);
    }
    // Shown when the name in the file is already used on the board, with a free one filled in.
    if(row.item&&row.state!=='same'){
     const input=make('input'),note=make('small','backup-name-note'),field=make('label','backup-name',make('span','','New name, because this board already has '+quoted(row.item.name)),input,note);
     input.type='text';input.maxLength=F.LIMITS.name;input.autocomplete='off';note.id='backupName'+index;note.setAttribute('role','status');input.setAttribute('aria-describedby',note.id);
     input.addEventListener('input',()=>{row.typed=input.value;refresh();});
     refreshers.push(()=>{
      const name=names.get(row);field.hidden=!name?.renamed;if(field.hidden)return;
      if(row.typed===undefined)input.value=name.name;
      input.setAttribute('aria-invalid',String(Boolean(name.problem)));
      note.textContent=name.problem==='empty'?'Type a name.':name.problem==='taken'?'This board already has that name.':'';
     });
     box.append(field);
    }
    return box;
   });
   const made=day(file.exportedAt,true);
   show('Check the import',file.name+(made?' \u00b7 made '+made:''),[...(problem?[info(problem,'is-warning')]:[]),...items,make('p','backup-note','Items already here and those that cannot be used are left out.'),status],[cancel(),save]);
   refresh();
  }
  const newId=item=>`${item.kind}:${item.boardId}:${Date.now().toString(36)}-${Math.random().toString(36).slice(2,10)}`;
  async function runImport(file,rows,names,seen,status){
   await whileBusy(async()=>{
    status.classList.remove('is-bad');status.textContent='';
    try{await storage.putAllIfUnchanged('projects',F.toStore(rows,names,{now:new Date().toISOString(),newId}),seen);}
    catch(error){
     if(error?.name==='StoreChangedError'){await openPage(at=>showReview(at,file,'What is saved here changed after the file was checked, so it has been checked again. Nothing has been imported yet.'));return;}
     console.warn('Unable to import the file.',error);
     status.classList.add('is-bad');status.textContent='The import failed, and nothing has been changed. The browser may be out of space.';return;
    }
    openPage(()=>showSummary(rows,names));
   });
  }
  function showSummary(rows,names){
   const list=make('ul','backup-summary');
   const line=(look,label,which,nameOf=row=>row.name)=>{const found=rows.filter(which);if(found.length)list.append(make('li','',make('span',look,label+': '),found.map(nameOf).join(', ')));};
   const finalName=row=>names.get(row).name,written=row=>names.has(row),replaced=row=>row.choice==='replace';
   line('is-good','\u2713 Imported',row=>written(row)&&!replaced(row)&&!names.get(row).renamed,finalName);
   line('is-good','\u2713 Imported with a new name',row=>written(row)&&!replaced(row)&&names.get(row).renamed,finalName);
   line('is-good','\u2713 Replaced',row=>written(row)&&replaced(row),row=>finalName(row)===row.mine.name?finalName(row):`${row.mine.name}, now ${quoted(finalName(row))}`);
   line('','Skipped, as you chose',row=>row.choice==='skip');
   line('','Skipped, already here',row=>row.state==='same');
   for(const [reason,words] of Object.entries(REASONS))line('is-warning','Skipped. '+words,row=>row.reason===reason);
   show('Import finished','',[list],[closeButton('Done')]);
  }

  // --- Delete all saved data ---
  async function showDelete(at){
   const full=storage.describe().projectStorageAvailable,{items,unreadable}=full?F.listStored(await storage.getAll('projects'),boards):{items:[],unreadable:0};
   if(at!==turn)return;
   const status=statusLine(),gone=make('p','','This deletes ');
   if(full)gone.append(make('b','',count(items.length,'set')+' of saved traces'),', ');
   if(unreadable)gone.append(make('b','',count(unreadable,'saved item')),' that this version of the app cannot use, ');
   gone.append('your settings, and the view remembered for each board. It cannot be undone.');
   const shared=window.location.protocol==='file:'?'Other copies of the app opened from this computer in this browser may share the same storage, and would lose their data too. ':'';
   show('Delete all saved data?','',[gone,info(shared+'Close the app in any other tab first.','is-warning'),status],[
    ...(items.length?[button('Export first',()=>exportTo(items,status))]:[]),cancel(),
    button('Delete everything',()=>whileBusy(async()=>{
     try{await storage.clearAll();}
     catch(error){console.warn('Unable to delete the saved data.',error);status.classList.add('is-bad');status.textContent='The saved data could not be deleted.';return;}
     afterDelete();
    }),'is-danger')]);
  }

  // Each page of the window has a turn, so that a slow answer for one that has gone is dropped.
  async function openPage(page,first=false){
   const at=++turn;
   try{await page(at,first);}
   catch(error){
    console.warn('Unable to read the saved data.',error);if(at!==turn)return;
    show('Back up and transfer','',[info('The saved data could not be read.','is-bad')],[button('Close',()=>dialog.close())],{first,closesOutside:true});
   }
  }
  menuItem.addEventListener('click',()=>{
   if(dialog.open)return;
   beforeOpen();dialog.replaceChildren();dialog.showModal();openPage(showMain,true);
  });
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{turn++;dialog.replaceChildren();opener.focus();});
  // The content fills the window, so a click on the dialog itself is a click outside it.
  dialog.addEventListener('click',event=>{if(event.target===dialog&&backdropCloses&&!busy)dialog.close();});
 }

 window.PCBBackup=Object.freeze({attach});
})();
