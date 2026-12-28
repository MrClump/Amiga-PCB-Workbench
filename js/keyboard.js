// Keyboard rules for Loupe (issues #93 and #124): search-result navigation and
// the board shortcuts. Shared by every board; it has no DOM or board access, so
// the decisions can be checked in Node (docs/testing/keyboard_shortcuts_test.js).
//
// - SHORTCUTS is the one list of board shortcuts. The Keyboard shortcuts panel
//   and the toolbar tooltips are built from it, so they cannot drift from what
//   the keys do. SEARCH_KEYS lists the search-box keys for the same panel.
// - boardAction(event) says which board shortcut a keydown asks for, or null.
//   Focus rule: no board shortcut while a text box or drop-down menu has focus,
//   or while Ctrl, Alt or Cmd is held, so typing "f" or a space in the search
//   box never acts on the board. On a focused button, checkbox or link, Space
//   is left to the browser, which presses that control; the other keys still
//   work, because a mouse click leaves focus on the button it clicked.
//   The arrow keys are never board shortcuts: they belong to the search box.
// - nextResultIndex(), nextSideIndex() and enterResultIndex() are the search-
//   result rules: ↑ ↓ move a highlight (the cursor stays in the search box) and
//   ← → open or close a heading, or choose a side of a result that has more than
//   one (issue #302). enterResultIndex() says which of several things Enter
//   takes: the chosen one, or the only one; otherwise none. It serves for both
//   results and their sides.
// - multiSelectKey() names the key that selects several traces while it is held (issue #236): Cmd on a Mac,
//   where Ctrl and a click is a right click, and Ctrl elsewhere. js/loupe.js follows the key.
// - TEST_KEYS lists the keys of a guided continuity test (issue #283), for the same panel. testAction(key) says which
//   of them a key is, whatever its case: 'pass', 'fail', 'undo' or 'save'. js/guided-test.js uses it while a test is open.
// - TOUCH_CONTROLS lists the touch gestures for the Touch controls panel (issue #230).
// Classic script: defines window.PCBKeyboard.
(function(){
 'use strict';
 // keys: as shown to the user. ariaKeys: the aria-keyshortcuts value.
 // tooltip: the button's tooltip without the key; the side control builds its
 // own tooltip, because its label changes with the side in view.
 const SHORTCUTS=Object.freeze([
  {action:'side',keys:['Space'],ariaKeys:'Space',label:'Switch to the other side',button:'sideToggle'},
  {action:'fit',keys:['F'],ariaKeys:'F',label:'Fit the board to the window',button:'fit',tooltip:'Fit board'},
  {action:'zoomIn',keys:['+'],ariaKeys:'+',label:'Zoom in',button:'zoomIn',tooltip:'Zoom in'},
  {action:'zoomOut',keys:['−'],ariaKeys:'-',label:'Zoom out',button:'zoomOut',tooltip:'Zoom out'},
  {action:'clear',keys:['Esc'],ariaKeys:'Escape',label:'Clear the selection',button:'clearTrace',tooltip:'Clear selection'},
  {action:'search',keys:['/'],ariaKeys:'/',label:'Go to the search box'},
  {action:'help',keys:['?'],ariaKeys:'?',label:'Show these keyboard shortcuts'}
 ].map(Object.freeze));
 const SEARCH_KEYS=Object.freeze([
  {keys:['↑','↓'],label:'Move through the headings and results'},
  {keys:['←','→'],label:'Open or close a heading, or choose a side'},
  {keys:['Enter'],label:'Open or close a heading, or select a result (choose its side first if it has more than one)'},
  {keys:['Esc'],label:'Close the results'}
 ].map(Object.freeze));
 const TEST_KEYS=Object.freeze([
  {action:'pass',keys:['P'],label:'Pass: the two pads are joined'},
  {action:'fail',keys:['X'],label:'Fail: they are not joined'},
  {action:'undo',keys:['U'],label:'Undo the last test'},
  {action:'save',keys:['Enter'],label:'Save the test, when every pad has been tested'}
 ].map(Object.freeze));
 const testAction=key=>TEST_KEYS.find(({keys:[own]})=>own.toLowerCase()===String(key).toLowerCase())?.action||null;
 // What a finger does on the board; the handlers are in setupSvg() in js/loupe.js.
 const TOUCH_CONTROLS=Object.freeze([
  {gesture:'Tap a pad or track',label:'Select its connection'},
  {gesture:'Press and hold a pad or track',label:'Select it and zoom to its whole connection'},
  {gesture:'Tap an empty part of the board',label:'Clear the selection, but not kept connections'},
  {gesture:'Drag with one finger',label:'Move the board'},
  {gesture:'Pinch with two fingers',label:'Zoom in or out'}
 ].map(Object.freeze));
 // event.key values. "=" is the unshifted + key on UK and US keyboards; the
 // numeric keypad gives "+" and "-".
 const KEY_ACTIONS=Object.freeze({' ':'side',f:'fit',F:'fit','+':'zoomIn','=':'zoomIn','-':'zoomOut',Escape:'clear','/':'search','?':'help'});
 const REPEATABLE=new Set(['zoomIn','zoomOut']);
 const NON_TEXT_INPUTS=new Set(['button','checkbox','radio','submit','reset','image','range','color','file']);

 function tagOf(el){return el&&typeof el.tagName==='string'?el.tagName.toUpperCase():'';}
 function attr(el,name){return el&&typeof el.getAttribute==='function'?el.getAttribute(name):null;}
 // A control that takes typed text or arrow keys: no board shortcut at all.
 function isTextEntry(el){
  const tag=tagOf(el);
  if(tag==='TEXTAREA'||tag==='SELECT')return true;
  if(tag==='INPUT')return !NON_TEXT_INPUTS.has(String(el.type||'text').toLowerCase());
  if(el&&el.isContentEditable)return true;
  const role=attr(el,'role');
  return role==='textbox'||role==='combobox'||role==='searchbox'||role==='listbox';
 }
 // A control that Space presses.
 function isPressable(el){
  const tag=tagOf(el);
  if(tag==='BUTTON'||tag==='SUMMARY')return true;
  if(tag==='A')return attr(el,'href')!==null;
  if(tag==='INPUT')return NON_TEXT_INPUTS.has(String(el.type||'').toLowerCase());
  const role=attr(el,'role');
  return role==='button'||role==='checkbox'||role==='link'||role==='menuitem'||role==='switch';
 }
 function boardAction(event){
  if(!event||event.defaultPrevented||event.isComposing)return null;
  if(event.ctrlKey||event.altKey||event.metaKey)return null;
  const action=Object.prototype.hasOwnProperty.call(KEY_ACTIONS,event.key)?KEY_ACTIONS[event.key]:null;
  if(!action)return null;
  if(event.repeat&&!REPEATABLE.has(action))return null;
  if(isTextEntry(event.target))return null;
  if(action==='side'&&isPressable(event.target))return null;
  return action;
 }
 function nextResultIndex(current,count,key){
  if(!(count>0))return -1;
  const at=Number.isInteger(current)&&current>=0&&current<count?current:-1;
  if(key==='ArrowDown')return at<0?0:Math.min(count-1,at+1);
  if(key==='ArrowUp')return at<0?count-1:Math.max(0,at-1);
  return at;
 }
 // From no side chosen, ← takes the first button and → the last.
 function nextSideIndex(current,count,key){
  if(!(count>0))return -1;
  const at=Number.isInteger(current)&&current>=0&&current<count?current:-1;
  if(key==='ArrowLeft')return at<0?0:Math.max(0,at-1);
  if(key==='ArrowRight')return at<0?count-1:Math.min(count-1,at+1);
  return at;
 }
 function enterResultIndex(current,count){
  if(!(count>0))return -1;
  if(Number.isInteger(current)&&current>=0&&current<count)return current;
  return count===1?0:-1;
 }
 function shortcut(action){return SHORTCUTS.find(s=>s.action===action)||null;}
 function multiSelectKey(platform){return /Mac|iPhone|iPad/.test(String(platform||''))?{key:'Meta',name:'Cmd'}:{key:'Control',name:'Ctrl'};}
 // "Fit board (F)": a tooltip that names the key.
 function tooltip(text,action){const s=shortcut(action);return s?`${text} (${s.keys.join(' ')})`:text;}
 window.PCBKeyboard=Object.freeze({SHORTCUTS,SEARCH_KEYS,TEST_KEYS,TOUCH_CONTROLS,boardAction,testAction,nextResultIndex,nextSideIndex,enterResultIndex,shortcut,tooltip,multiSelectKey,isTextEntry,isPressable});
})();
