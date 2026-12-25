'use strict';
// Issues #93 and #124: the keyboard rules in js/keyboard.js, checked in Node.
// - boardAction(): which board shortcut a keydown asks for, and the focus rule (no shortcut in a
//   text box or drop-down, or with Ctrl, Alt or Cmd; Space left to a focused button or checkbox).
// - nextResultIndex() and enterResultIndex(): the search-result highlight and Enter rules.
// - The one list of shortcuts: every key it shows maps to its action, and the tooltips name them.
// - Loupe (js/app.js) and index.html use the list and the rules rather than their own copies.
// - Issue #230: which key presses show that a real keyboard is attached, and which help panels Settings
//   offers on a device with and without a touch screen, a mouse and a keyboard.
// Simulated: runs the classic script in Node's vm with plain objects for elements; no browser or DOM.
const fs=require('fs'),path=require('path'),vm=require('vm'),assert=require('assert');
const root=path.resolve(process.argv[2]||'.');
const context={window:{}};vm.createContext(context);
vm.runInContext(fs.readFileSync(path.join(root,'js/keyboard.js'),'utf8'),context,{filename:'js/keyboard.js'});
const K=context.window.PCBKeyboard;
assert(K&&typeof K.boardAction==='function','js/keyboard.js does not define window.PCBKeyboard');

const el=(tagName,props={},attrs={})=>({tagName,...props,getAttribute:name=>Object.prototype.hasOwnProperty.call(attrs,name)?attrs[name]:null});
const body=el('BODY');
const key=(k,target=body,extra={})=>K.boardAction({key:k,target,...extra});

// Each key, with the board in focus.
const expected={' ':'side',f:'fit',F:'fit','+':'zoomIn','=':'zoomIn','-':'zoomOut',Escape:'clear','/':'search','?':'help'};
for(const [k,action] of Object.entries(expected))assert.strictEqual(key(k),action,`key ${JSON.stringify(k)}`);
// Keys that are not shortcuts, including the arrows, which belong to the search box.
for(const k of ['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Enter','Tab','g','0','Backspace',' x',''])assert.strictEqual(key(k),null,`key ${JSON.stringify(k)} must not be a shortcut`);
// Modifiers: Ctrl, Alt or Cmd held means no shortcut; Shift is allowed (it makes ? and + on most keyboards).
for(const mod of ['ctrlKey','altKey','metaKey'])for(const k of Object.keys(expected))assert.strictEqual(key(k,body,{[mod]:true}),null,`${mod} + ${JSON.stringify(k)}`);
assert.strictEqual(key('?',body,{shiftKey:true}),'help');assert.strictEqual(key('+',body,{shiftKey:true}),'zoomIn');
// Already handled (the Settings menu's Esc), mid-composition, or a held key.
assert.strictEqual(key('Escape',body,{defaultPrevented:true}),null);
assert.strictEqual(key('f',body,{isComposing:true}),null);
assert.strictEqual(key('f',body,{repeat:true}),null,'a held F must not refit over and over');
assert.strictEqual(key(' ',body,{repeat:true}),null,'a held Space must not flip sides over and over');
assert.strictEqual(key('+',body,{repeat:true}),'zoomIn','a held + keeps zooming');
assert.strictEqual(key('-',body,{repeat:true}),'zoomOut');
assert.strictEqual(K.boardAction(null),null);

// Text entry: no shortcut at all.
const textTargets=[el('INPUT',{type:'search'},{role:'combobox'}),el('INPUT',{type:'text'}),el('INPUT',{}),el('INPUT',{type:'number'}),el('TEXTAREA'),el('SELECT'),el('DIV',{isContentEditable:true}),el('DIV',{},{role:'textbox'})];
for(const t of textTargets)for(const k of Object.keys(expected))assert.strictEqual(key(k,t),null,`${t.tagName} ${t.type||''} must block ${JSON.stringify(k)}`);
// Pressable controls: Space is the browser's (it presses the control); other keys still work.
const pressable=[el('BUTTON'),el('A',{},{href:'README.md'}),el('INPUT',{type:'checkbox'}),el('SUMMARY'),el('DIV',{},{role:'button'})];
for(const t of pressable){
 assert.strictEqual(key(' ',t),null,`Space on ${t.tagName} must be left to the browser`);
 for(const [k,action] of Object.entries(expected))if(k!==' ')assert.strictEqual(key(k,t),action,`${JSON.stringify(k)} on ${t.tagName}`);
}
// A link with no href is not pressable; the SVG board is not either.
assert.strictEqual(key(' ',el('A')),'side');assert.strictEqual(key(' ',el('svg')),'side');assert.strictEqual(key(' ',null),'side');

// Search results.
const next=(at,n,k)=>K.nextResultIndex(at,n,k);
assert.strictEqual(next(-1,5,'ArrowDown'),0);assert.strictEqual(next(0,5,'ArrowDown'),1);assert.strictEqual(next(4,5,'ArrowDown'),4,'↓ stops at the last result');
assert.strictEqual(next(-1,5,'ArrowUp'),4,'↑ with nothing highlighted goes to the last result');assert.strictEqual(next(3,5,'ArrowUp'),2);assert.strictEqual(next(0,5,'ArrowUp'),0,'↑ stops at the first result');
assert.strictEqual(next(-1,0,'ArrowDown'),-1);assert.strictEqual(next(9,5,'ArrowDown'),0,'an index from an older list starts again');
assert.strictEqual(next(2,5,'Enter'),2);
const enter=(at,n)=>K.enterResultIndex(at,n);
assert.strictEqual(enter(-1,1),0,'Enter picks the only result');
assert.strictEqual(enter(-1,2),-1,'Enter does nothing with several results and none highlighted');
assert.strictEqual(enter(1,2),1,'Enter picks the highlighted result');
assert.strictEqual(enter(-1,0),-1,'Enter does nothing with no results');
assert.strictEqual(enter(5,3),-1);

// The one list: each shortcut's keys map to its action, and every action is in the list once.
const actions=K.SHORTCUTS.map(s=>s.action);
assert.deepStrictEqual([...new Set(actions)].sort(),['clear','fit','help','search','side','zoomIn','zoomOut']);
assert.strictEqual(actions.length,new Set(actions).size);
const shown={'Space':' ','−':'-','Esc':'Escape'};
for(const s of K.SHORTCUTS){
 assert(s.label&&s.keys.length&&s.ariaKeys,`shortcut ${s.action} needs keys, a label and aria keys`);
 for(const k of s.keys)assert.strictEqual(key(shown[k]??k),s.action,`the panel shows ${k} for ${s.action}`);
}
assert.strictEqual(K.tooltip('Fit board','fit'),'Fit board (F)');
assert.strictEqual(K.tooltip('Zoom out','zoomOut'),'Zoom out (−)');
assert.strictEqual(K.tooltip('Plain','nope'),'Plain');
assert.strictEqual(JSON.stringify(K.SEARCH_KEYS.map(s=>s.keys.join(' '))),JSON.stringify(['↑ ↓','Enter','Esc']));
assert(Object.isFrozen(K.SHORTCUTS)&&Object.isFrozen(K.SHORTCUTS[0]),'the list must not be changeable at run time');

// Which help Settings offers (issue #230): keyboard by default, touch instead on a touch device, both when
// that device seems to have a keyboard too.
const panels=(...on)=>{const p=K.helpPanels(Object.fromEntries(on.map(name=>[name,true])));return [p.keyboard&&'keyboard',p.touch&&'touch'].filter(Boolean).join('+');};
assert.strictEqual(panels(),'keyboard');assert.strictEqual(K.helpPanels().keyboard,true);
assert.strictEqual(panels('finePointer'),'keyboard');assert.strictEqual(panels('keySeen'),'keyboard');
assert.strictEqual(panels('touch'),'touch');
assert.strictEqual(panels('touch','finePointer'),'keyboard+touch');assert.strictEqual(panels('touch','keySeen'),'keyboard+touch');
const real=(k,target=body,extra={})=>K.isPhysicalKey({key:k,target,...extra});
for(const k of ['f',' ','?','Escape','Tab','ArrowDown','Control'])assert.strictEqual(real(k),true,`${JSON.stringify(k)} on the board comes from a real keyboard`);
for(const t of textTargets)assert.strictEqual(real('f',t),false,`a key in ${t.tagName} ${t.type||''} may come from an on-screen keyboard`);
for(const k of ['Unidentified','AudioVolumeUp','GoBack','Process',undefined])assert.strictEqual(real(k),false,`${k} says nothing about a keyboard`);
assert.strictEqual(real('f',body,{isComposing:true}),false);assert.strictEqual(K.isPhysicalKey(null),false);
assert(K.TOUCH_CONTROLS.length>0&&K.TOUCH_CONTROLS.every(t=>t.gesture&&t.label&&Object.isFrozen(t)));

// Loupe and the page use the shared rules, not copies.
const app=fs.readFileSync(path.join(root,'js/app.js'),'utf8'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
assert(/K\.boardAction\(event\)/.test(app),'js/app.js must decide board shortcuts with PCBKeyboard.boardAction');
assert(/K\.nextResultIndex\(/.test(app)&&/K\.enterResultIndex\(/.test(app),'js/app.js must use the shared search-result rules');
assert(/K\.SHORTCUTS/.test(app)&&/K\.SEARCH_KEYS/.test(app)&&/K\.TOUCH_CONTROLS/.test(app)&&/K\.helpPanels\(/.test(app),'the panel must be built from the shared lists');
assert(!/keyCode/.test(app),'use event.key, not the obsolete keyCode');
const scripts=[...html.matchAll(/<script src="([^"]+)"/g)].map(m=>m[1]);
assert(scripts.includes('js/keyboard.js'),'index.html must load js/keyboard.js');
assert(scripts.indexOf('js/keyboard.js')<scripts.indexOf('js/bootstrap.js'),'js/keyboard.js must load before the bootstrap starts Loupe');
for(const id of ['shortcutsDialog','shortcutsBoard','shortcutsSearch','shortcutsClose','openShortcuts','touchDialog','touchControls','touchClose','openTouchControls'])assert(html.includes(`id="${id}"`),`index.html must have #${id}`);
console.log('PASS Keyboard rules (issues #93 and #124): '+K.SHORTCUTS.length+' board shortcuts, '+K.SEARCH_KEYS.length+' search keys');
