// Load one standard PCB data package before starting Loupe, the shared viewer engine (js/loupe.js).
// Select the package with <body data-pcb-board="board-id">. This is an offline
// classic-script loader; it deliberately avoids fetch(), modules and a server.
(function(){
 'use strict';
 const boardId=document.body?.dataset.pcbBoard;
 // Where the application's files are, for a page that is not beside them (issue #268). Empty offline.
 const appRoot=document.body?.dataset.appRoot||'';
 const status=document.getElementById('status');
 const files=['board.js','pads.js','traces.js','components.js','qa.js','adapter.js'];
 const validBoardId=typeof boardId==='string'&&/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(boardId);
 function fail(file){
  const message=`Unable to load PCB data file: ${file}. Check that the selected board package '${boardId||''}' contains the standard data files.`;
  if(status)status.textContent=message;
  console.error(message);
 }
 function loadFile(path,onload){
  const script=document.createElement('script');
  script.src=appRoot+path;
  script.onload=onload;
  script.onerror=()=>fail(path);
  document.body.appendChild(script);
 }
 if(!validBoardId){fail('body[data-pcb-board]');return;}
 let index=0;
 const loadNext=()=>{
  if(index<files.length){const file=files[index++];loadFile(`data/${boardId}/${file}`,loadNext);return;}
  loadFile('js/loupe.js',()=>{});
 };
 loadNext();
})();
