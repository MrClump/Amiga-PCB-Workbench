// The board menu as a grid of pictures, on a computer with a mouse or trackpad (issue #293). Elsewhere the
// menu keeps the browser's own list. The <select> stays in the page, looks as it did and still holds the
// board: this only opens the grid where its list would have opened, and a choice is made by changing the
// <select>. The pictures are in assets/boards/<colour>/, taken by scripts/capture_board_pictures.js.
(function(){
 'use strict';
 const GRID_QUERY='(hover: hover) and (pointer: fine) and (min-width: 701px)';
 const OPEN_KEYS=new Set(['Enter',' ','ArrowDown','ArrowUp']);

 function attach(select,{root='',colour}){
  const wide=window.matchMedia?.(GRID_QUERY);
  if(!wide)return;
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
  document.body.appendChild(grid);

  function place(){
   const box=select.getBoundingClientRect(),top=box.bottom+6;
   grid.style.top=top+'px';
   grid.style.maxHeight=Math.max(160,window.innerHeight-top-8)+'px';
   grid.style.left=Math.max(8,Math.min(box.left,window.innerWidth-grid.offsetWidth-8))+'px';
  }
  function open(){
   const name=colour();
   for(const item of items){
    const current=item.dataset.board===select.value;
    item.setAttribute('aria-selected',String(current));
    // Set here, so that only the pictures in the colour in use are ever loaded.
    item.querySelector('img').src=`${root}assets/boards/${name}/${item.dataset.board}.jpg`;
   }
   grid.hidden=false;select.setAttribute('aria-expanded','true');place();
   (items.find(item=>item.dataset.board===select.value)||items[0])?.focus();
  }
  function close(focusSelect){
   if(grid.hidden)return;
   grid.hidden=true;select.setAttribute('aria-expanded','false');
   if(focusSelect)select.focus();
  }
  const toggle=()=>{if(grid.hidden)open();else close(true);};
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
   event.preventDefault();select.focus();toggle();
  });
  select.addEventListener('keydown',event=>{
   if(!wide.matches||select.disabled||event.ctrlKey||event.metaKey||!OPEN_KEYS.has(event.key))return;
   event.preventDefault();open();
  });
  grid.addEventListener('click',event=>{
   const item=event.target.closest('.board-menu-item');
   if(!item)return;
   const changed=item.dataset.board!==select.value;
   close(true);
   if(changed){select.value=item.dataset.board;select.dispatchEvent(new Event('change',{bubbles:true}));}
  });
  grid.addEventListener('keydown',event=>{
   const at=items.indexOf(event.target);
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
  document.addEventListener('pointerdown',event=>{if(!grid.hidden&&event.target!==select&&!grid.contains(event.target))close(false);},true);
  grid.addEventListener('focusout',event=>{if(event.relatedTarget&&event.relatedTarget!==select&&!grid.contains(event.relatedTarget))close(false);});
  // A browser may tell of the new window size before the query has changed, so both are listened for.
  window.addEventListener('resize',()=>{if(grid.hidden)return;if(wide.matches)place();else close(true);});
  wide.addEventListener?.('change',()=>{if(!wide.matches)close(true);});
  window.addEventListener('pagehide',()=>close(false));
 }

 window.PCBBoardMenu=Object.freeze({GRID_QUERY,attach});
})();
