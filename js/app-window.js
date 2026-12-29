// The parts that the app's own windows share (issues #280 and #282): js/backup.js and js/projects.js use them.
// Text from files and storage reaches the page as text only: make() appends strings, never HTML.
// Classic script: defines window.PCBWindow.
(function(){
 'use strict';
 const ICONS={continuity:'M4.5 12h.01M8.5 8.2a5.4 5.4 0 0 1 0 7.6M12.6 5.3a9.5 9.5 0 0 1 0 13.4M16.7 2.5a13.5 13.5 0 0 1 0 19',eye:'M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12zM15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  tests:'M7.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM21.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0zM7.5 17h9M8 8l3 3 5.5-6',history:'M3.5 12a8.5 8.5 0 1 0 2.700-6.200L3.500 8.500M3.500 4v4.500H8M12 7.500V12l3 2',restart:'M20.5 12a8.5 8.5 0 1 1-2.700-6.200L20.500 8.500M20.500 4v4.500H16',power:'M13 3L5.500 13.500H11L10 21l8-11h-5.500z',pass:'M4.500 12.500l5 5L19.500 7',fail:'M6 6l12 12M18 6L6 18',
  repairs:'M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z',parts:'M7 7h10v10H7zM10 7V3.5M14 7V3.5M10 20.5V17M14 20.5V17M7 10H3.5M7 14H3.5M20.5 10H17M20.5 14H17',notes:'M6 3.5h8.5L19 8v12.5H6zM14.5 3.5V8H19M9 12.5h7M9 16h5',fault:'M12 4L2.5 20.5h19zM12 10v5M12 17.6v.3',
  x:'M6 6l12 12M18 6L6 18',tickall:'M8 4h12v12M4 8h12v12H4zM7 14l2.5 2.5 4-5',untickall:'M8 4h12v12M4 8h12v12H4z',tick:'M5 5h14v14H5zM8.5 12l2.5 2.5 4.5-5.5',untick:'M5 5h14v14H5z',some:'M5 5h14v14H5zM8.5 12h7',closed:'M9 6l6 6-6 6',open:'M6 9l6 6 6-6',
  enter:'M13.5 4.5H18A1.5 1.5 0 0 1 19.5 6v12a1.5 1.5 0 0 1-1.5 1.5h-4.5M4 12h10.5M10.5 8l4 4-4 4',pencil:'M4 20l1-4.500L16.500 4a1.800 1.800 0 0 1 2.500 0l1 1a1.800 1.800 0 0 1 0 2.500L8.500 19zM14.500 6l3.500 3.500',bin:'M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 12.5h9l1-12.5M10 10.5v5.5M14 10.5v5.5',folderplus:'M3.5 18V6.5A1.5 1.5 0 0 1 5 5h4.5l2 2.5H19A1.5 1.5 0 0 1 20.5 9v9a1.5 1.5 0 0 1-1.5 1.5H5A1.5 1.5 0 0 1 3.5 18zM12 10.5v6M9 13.5h6',folder:'M3.5 18V6.500A1.500 1.500 0 0 1 5 5h4.500l2 2.500H19A1.500 1.500 0 0 1 20.500 9v9a1.500 1.500 0 0 1-1.500 1.500H5A1.500 1.500 0 0 1 3.500 18z'};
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
 const info=(text,kind)=>{const box=make('div','backup-info '+kind,text);if(kind==='is-bad')box.setAttribute('role','alert');return box;};
 const statusLine=()=>{const line=make('p','backup-status');line.setAttribute('role','status');return line;};
 // Why nothing can be kept, for a browser that gives the app no database.
 const notStoring=what=>make('div','backup-info is-bad',make('b','','This browser is not storing data for the app.'),` This can happen in a private window, or when site data is blocked. The board viewer still works, but ${what} cannot be kept.`);

 // A download that has started still needs the address of its file for a while.
 const release=url=>setTimeout(()=>URL.revokeObjectURL(url),60000);
 // Saves a file where the user chooses, or in the browser's downloads if it has no window for that. Returns what to tell the
 // user, or '' if they cancelled. type and extension: the kind of file, which the window calls by description.
 async function saveFile({name,blob,type,extension,description}){
  if(typeof window.showSaveFilePicker==='function'){
   let handle=null;
   try{handle=await window.showSaveFilePicker({suggestedName:name,types:[{description,accept:{[type]:[extension]}}]});}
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

 // dialog: a <dialog> to fill. name: its title where its data could not be read. onClose(): after it has closed.
 function create(dialog,{titleId,name,onClose}){
  let turn=0,busy=false,backdropCloses=false,opener=null;
  // The title and the foot, with the buttons and what became of them, stay in view while a long list scrolls.
  function show(title,subtitle,content,actions,{first=false,closesOutside=false,status,under,focus}={}){
   const heading=make('h2','',title),words=make('div','',heading),close=iconButton('x','Close window',()=>dialog.close());
   heading.id=titleId;heading.tabIndex=-1;if(subtitle)words.append(make('p','backup-muted',subtitle));
   backdropCloses=closesOutside;
   dialog.replaceChildren(make('div','backup-body',make('div','backup-head',words,close),...content,make('div','backup-foot',...(status?[status]:[]),make('div','backup-actions',...actions),...(under?[under]:[]))));
   dialog.scrollTop=0;
   // A new page in the window starts at its heading, so that a screen reader reads it.
   (focus||(first?close:heading)).focus();
  }
  // While the store or a file is being written, nothing else can be pressed and the window stays open.
  async function whileBusy(work){
   if(busy)return;
   busy=true;const pressed=document.activeElement,off=[...dialog.querySelectorAll('button,input,select')].filter(el=>!el.disabled);
   for(const el of off)el.disabled=true;
   try{await work();}
   finally{busy=false;for(const el of off)el.disabled=false;if(dialog.open&&pressed?.isConnected&&!dialog.contains(document.activeElement))pressed.focus();}
  }
  // Each page of the window has a turn, so that a slow answer for one that has gone is dropped.
  const isCurrent=at=>at===turn;
  async function openPage(page,first=false){
   const at=++turn;
   try{await page(at,first);}
   catch(error){
    console.warn('Unable to read the saved data.',error);if(!isCurrent(at))return;
    show(name,'',[info('The saved data could not be read.','is-bad')],[button('Close',()=>dialog.close())],{first,closesOutside:true});
   }
  }
  // from: what gets the focus back.
  function open(from,page){if(dialog.open)return;opener=from;dialog.replaceChildren();dialog.showModal();openPage(page,true);}
  dialog.addEventListener('cancel',event=>{if(busy)event.preventDefault();});
  dialog.addEventListener('close',()=>{turn++;onClose?.();dialog.replaceChildren();opener?.focus();});
  // The content fills the window, so a click on the dialog itself is a click outside it.
  dialog.addEventListener('click',event=>{if(event.target===dialog&&backdropCloses&&!busy)dialog.close();});
  return {show,whileBusy,openPage,isCurrent,open,close:()=>dialog.close()};
 }
 window.PCBWindow=Object.freeze({make,drawing,setIcon,iconButton,button,count,quoted,day,info,statusLine,notStoring,release,saveFile,create});
})();
