// The board menu as a grid of pictures, on computers and tablets (issue #293). Phones, and windows too narrow
// for the grid, keep the browser's own list. The <select> stays in the page, looks as it did and still holds
// the board: this only opens the grid where its list would have opened, and a choice is made by changing the
// <select>. The pictures are in assets/boards/<colour>/, taken by scripts/capture_board_pictures.js.
(function(){
 'use strict';
 const GRID_QUERY='(min-width: 701px)';
 const OPEN_KEYS=new Set(['Enter',' ','ArrowDown','ArrowUp']);
 // How far a finger may move, in pixels, and still be a tap.
 const TAP_MOVE=10;

 // Whether the browser says it is a phone. A phone held sideways can be wider than a tablet, so its size does
 // not tell. An iPad can say Mobile, and Android tablets do not, so Mobile counts only with Android. A phone
 // asking for the desktop site stops saying it is one, and gets the grid.
 function isPhone(userAgent){
  const name=String(userAgent||'');
  return /iPhone|iPod/.test(name)||(/Android/.test(name)&&/Mobile/.test(name));
 }

 // Entries that are not boards, shown before them: {element, shown(), run()}. The website adds one.
 const extras=[];

 function attach(select,{root='',colour}){
  const wide=window.matchMedia?.(GRID_QUERY);
  if(!wide||isPhone(navigator.userAgent))return;
  const touchScreen=window.matchMedia('(pointer: coarse)');
  const grid=document.createElement('div');
  grid.id='boardMenu';grid.className='board-menu';grid.hidden=true;
  grid.setAttribute('role','listbox');grid.setAttribute('aria-label','Motherboards');
  const items=[...select.options].map(option=>{
   const item=document.createElement('button'),frame=document.createElement('span'),picture=document.createElement('img'),name=document.createElement('span');
   item.type='button';item.className='board-menu-item';item.tabIndex=-1;item.dataset.board=option.value;item.setAttribute('role','option');
   frame.className='board-menu-picture';picture.alt='';frame.appendChild(picture);
   name.className='board-menu-name';name.textContent=option.textContent;
   item.append(frame,name);grid.appendChild(item);
   return item;
  });
  // Under the grid and over the rest of the page, so that a press outside closes the grid and does nothing else.
  const backdrop=document.createElement('div');
  backdrop.className='board-menu-backdrop';backdrop.hidden=true;
  document.body.append(backdrop,grid);

  // Opened or last used by touch: the focus ring is left out, and the focus does not go back to the menu, where
  // it could bring up a tablet's own list. A key press ends it.
  let byTouch=false;
  function setTouch(on){byTouch=on;grid.classList.toggle('by-touch',on);}
  function place(){
   const box=select.getBoundingClientRect(),top=box.bottom+6;
   grid.style.top=top+'px';
   grid.style.maxHeight=Math.max(160,window.innerHeight-top-8)+'px';
   grid.style.left=Math.max(8,Math.min(box.left,window.innerWidth-grid.offsetWidth-8))+'px';
  }
  function open(){
   const name=colour();
   for(const extra of extras){
    const item=extra.element,at=items.indexOf(item),shown=extra.shown();
    if(shown&&at<0){items.unshift(item);grid.prepend(item);}
    if(!shown&&at>=0){items.splice(at,1);item.remove();}
   }
   for(const item of items){
    if(!item.dataset.board)continue;
    const current=item.dataset.board===select.value;
    item.setAttribute('aria-selected',String(current));
    // Set here, so that only the pictures in the colour in use are ever loaded.
    item.querySelector('img').src=`${root}assets/boards/${name}/${item.dataset.board}.jpg`;
   }
   grid.hidden=false;backdrop.hidden=false;select.setAttribute('aria-expanded','true');place();
   (items.find(item=>item.dataset.board===select.value)||items[0])?.focus();
  }
  function close(focusSelect){
   if(grid.hidden)return;
   grid.hidden=true;backdrop.hidden=true;select.setAttribute('aria-expanded','false');
   if(focusSelect&&!byTouch)select.focus();
  }
  // The item a row up or down, in the same column; the last of a shorter row.
  function inRow(from,step){
   const rows=[...new Set(items.map(item=>item.offsetTop))],row=rows.indexOf(from.offsetTop)+step;
   if(row<0||row>=rows.length)return from;
   const across=items.filter(item=>item.offsetTop===rows[row]);
   return across.find(item=>item.offsetLeft>=from.offsetLeft)||across[across.length-1];
  }

  // Preventing the press stops the browser opening its own list.
  select.addEventListener('mousedown',event=>{
   if(!wide.matches||select.disabled||event.button!==0)return;
   event.preventDefault();setTouch(touchScreen.matches);open();
  });
  // By touch, the tap itself is prevented: the browser then sends no mouse press and does not open its list.
  let from=null;
  select.addEventListener('touchstart',event=>{const touch=event.changedTouches[0];from=event.touches.length===1?{x:touch.clientX,y:touch.clientY}:null;},{passive:true});
  select.addEventListener('touchend',event=>{
   const touch=event.changedTouches[0],tap=from&&Math.hypot(touch.clientX-from.x,touch.clientY-from.y)<=TAP_MOVE;
   from=null;
   if(!tap||!event.cancelable||!wide.matches||select.disabled)return;
   event.preventDefault();setTouch(true);open();
  });
  select.addEventListener('keydown',event=>{
   if(!wide.matches||select.disabled||event.ctrlKey||event.metaKey||!OPEN_KEYS.has(event.key))return;
   event.preventDefault();setTouch(false);open();
  });
  grid.addEventListener('pointerdown',event=>{if(event.pointerType!=='mouse')setTouch(true);});
  grid.addEventListener('click',event=>{
   const item=event.target.closest('.board-menu-item');
   if(!item)return;
   const extra=extras.find(entry=>entry.element===item);
   if(extra){close(false);extra.run();return;}
   const changed=item.dataset.board!==select.value;
   close(true);
   if(changed){select.value=item.dataset.board;select.dispatchEvent(new Event('change',{bubbles:true}));}
  });
  grid.addEventListener('keydown',event=>{
   const at=items.indexOf(event.target);
   setTouch(false);
   // Tab leaves from the menu's place in the page: the focus goes back to it, and the browser moves on.
   if(event.key==='Tab'){close(true);return;}
   // The board's keyboard shortcuts do not work from the menu, as they do not from the list.
   event.stopPropagation();
   if(event.key==='Escape'){event.preventDefault();close(true);return;}
   if(at<0)return;
   const next={ArrowLeft:()=>items[at-1],ArrowRight:()=>items[at+1],ArrowUp:()=>inRow(items[at],-1),ArrowDown:()=>inRow(items[at],1),Home:()=>items[0],End:()=>items[items.length-1]}[event.key];
   if(!next)return;
   event.preventDefault();next()?.focus();
  });
  backdrop.addEventListener('click',()=>close(false));
  grid.addEventListener('focusout',event=>{if(event.relatedTarget&&event.relatedTarget!==select&&!grid.contains(event.relatedTarget))close(false);});
  // A browser may tell of the new window size before the query has changed, so both are listened for.
  window.addEventListener('resize',()=>{if(grid.hidden)return;if(wide.matches)place();else close(true);});
  wide.addEventListener?.('change',()=>{if(!wide.matches)close(true);});
  window.addEventListener('pagehide',()=>close(false));
 }

 window.PCBBoardMenu=Object.freeze({GRID_QUERY,isPhone,attach,addEntry({element,shown,run}){
  element.type='button';element.classList.add('board-menu-item');element.tabIndex=-1;element.setAttribute('role','option');element.setAttribute('aria-selected','false');
  extras.push({element,shown,run});
 }});
})();
