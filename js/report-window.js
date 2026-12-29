// The window that makes a report of the open project (issue #284): what is in it, a preview, and saving it as a file.
// js/report.js makes the report, and js/report-picture.js its pictures.
// Classic script: defines window.PCBReportWindow.
(function(){
 'use strict';
 // win: from PCBWindow.create(). read(): what js/report.js makes the report of. picture(side): a canvas with the board.
 function create({win,read,picture}){
  const {make,button,statusLine,saveFile,day}=window.PCBWindow,R=window.PCBReport,{show,openPage,whileBusy,close}=win;
  // What was left out, until the app is closed.
  const chosen=Object.fromEntries(Object.keys(R.SECTIONS).map(name=>[name,true]));let grey=false;
  function page(first){
   const of=read(),pictures={},status=statusLine(),host=make('div','report-preview'),room=host.attachShadow({mode:'open'}),look=new CSSStyleSheet();
   look.replaceSync(R.STYLE);room.adoptedStyleSheets=[look];host.tabIndex=0;host.setAttribute('role','region');host.setAttribute('aria-label','Preview of the report');
   const tree=()=>{if(chosen.pictures&&!pictures.TOP)for(const side of ['TOP','BOT'])pictures[side]=picture(side);return R.build(of,chosen,day);};
   const draw=()=>{const made=R.toPage(tree(),pictures);made.classList.toggle('bw',grey);room.replaceChildren(made);};
   const tick=(text,on,changed)=>{const box=make('input');box.type='checkbox';box.checked=on;box.addEventListener('change',()=>{changed(box.checked);status.classList.remove('is-bad');status.textContent='';draw();});return make('label','backup-pick',box,make('span','',text));};
   const save=button('Save report',()=>whileBusy(async()=>{
    status.classList.remove('is-bad');status.textContent='';
    try{
     const images=chosen.pictures?Object.fromEntries(Object.entries(pictures).map(([side,canvas])=>[side,canvas.toDataURL('image/jpeg',.88)])):{};
     status.textContent=await saveFile({name:R.fileName(of.name),blob:new Blob([R.toHtml(tree(),`${of.name}: repair report`,images)],{type:'text/html'}),description:'Web page',type:'text/html',extension:'.html'});
    }catch(error){console.warn('Unable to save the report.',error);status.classList.add('is-bad');status.textContent='The report could not be saved.';}
   }),'is-primary');
   const side=make('div','report-options',make('b','','Include'),...Object.entries(R.SECTIONS).map(([name,text])=>tick(text,chosen[name],on=>{chosen[name]=on;})),tick('Preview as printed in black and white',grey,on=>{grey=on;}),
    make('p','backup-note','A report is for reading. To move a project to another computer, use ',make('b','','Save and Import'),' in the menu.'),make('p','backup-note','Anyone who has the file can read it. It has no details of you or your computer.'));
   show('Create a report','One file that opens in any browser, with no network and without the app. Print it from there, or save it as a PDF.',[make('div','report-make',side,host)],[button('Close',close),save],{first,status,closesOutside:true});
   draw();
  }
  return Object.freeze({open:from=>win.open(from,(at,first)=>page(first)),page:()=>openPage(()=>page(false))});
 }
 window.PCBReportWindow=Object.freeze({create});
})();
