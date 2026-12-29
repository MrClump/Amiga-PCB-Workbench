// The report of a repair project (issue #284): one HTML file to read, print or keep, with no scripts and no links to
// anything outside it. Names and notes can come from an imported file, so nothing here is ever joined up as HTML: the report
// is made as a tree of elements with plain text in them. toHtml() escapes each text as it writes the file, and toPage() makes
// the same elements for the preview. It has no storage access and only uses what it is given, so what is in a report is
// checked in Node (docs/testing/report_test.js). It holds what is in the project, and nothing of the browser or its user.
// Classic script: defines window.PCBReport.
(function(){
 'use strict';
 const SECTIONS=Object.freeze({faults:'Faults and repairs',parts:'Components',tests:'Continuity tests',notes:'Notes',history:'History',pictures:'Board pictures'});
 // The file's own rules: no scripts, and nothing from the network. The pictures are in the file.
 const POLICY="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'";
 const STYLE=`.paper{box-sizing:border-box;max-width:1000px;margin:0 auto;padding:clamp(16px,4vw,38px);background:#fff;color:#111;color-scheme:light;font:15px/1.45 system-ui,"Segoe UI",sans-serif;overflow-wrap:anywhere}
.paper.bw{filter:grayscale(1)}.paper h1{font-size:28px;line-height:1.15;margin:0 0 6px}.paper h2{font-size:18px;margin:24px 0 6px;padding-bottom:4px;border-bottom:2px solid #111;break-after:avoid}.paper h3{font-size:15px;margin:10px 0 0;break-after:avoid}.paper p{margin:6px 0}
.paper .muted{color:#555}.paper .big{display:flex;flex-wrap:wrap;gap:8px 28px;margin:16px 0}.paper .big b{display:block;font-size:30px;line-height:1}
.paper table{width:100%;border-collapse:collapse}.paper td,.paper th{padding:7px 8px 7px 0;border-bottom:1px solid #ccc;text-align:left;vertical-align:top}.paper th{padding-left:8px;background:#eee;color:#333}.paper th+th{padding-left:0}.paper td:first-child{padding-left:8px}.paper tr{break-inside:avoid}.paper thead{display:table-header-group}
.paper .when{width:1%;font-weight:700}.paper .when span{white-space:nowrap}.paper .short{width:1%;min-width:88px}.paper .note{white-space:pre-line}.paper .gone{color:#555;text-decoration:line-through}
.paper :is(img,canvas){display:block;width:100%;height:auto;margin:6px 0 14px;break-inside:avoid}
@media(min-width:640px){.paper .when{white-space:nowrap;padding-right:16px}.paper :is(td,th):not(:last-child){overflow-wrap:break-word}}
@media print{.paper{max-width:none;padding:0;font-size:12px}}`;

 // --- The tree ---
 // An element is {tag, attributes, children}, and a child is an element or text. A picture is {picture: side, label}.
 const el=(tag,attributes,...children)=>({tag,attributes:typeof attributes==='string'?{class:attributes}:attributes||{},children:children.flat().filter(one=>one!==null&&one!==undefined&&one!==false&&one!=='')});
 const cell=(name,...content)=>({name,content});
 const table=(heads,rows)=>el('table',null,...(heads?[el('thead',null,el('tr',null,...heads.map(text=>el('th',{scope:'col'},text))))]:[]),el('tbody',null,...rows.map(cells=>el('tr',null,...cells.map(one=>one&&one.content?el('td',one.name,...one.content):el('td',null,one))))));

 // of: {name, board, createdAt, madeAt, version, credit, counts:{verified, failed, retest}, tests:[{at, name, what, result,
 // retest, remark, note, withdrawnAt}], events:[{at, text}], records and lines, from js/repair-records.js}, with the tests in
 // order of time. ics: the ICs whose pins were tested, as {name, total, verified, full, failed, untested, retest, at}, where
 // failed has the names of the pins. chosen: the sections that are in it. day(date, withTime): how a date is written.
 function build(of,chosen,day){
  const {records,tests,counts}=of,open=records.faults.filter(one=>one.open),oldest=list=>[...list].reverse();
  const when=at=>{const [date,time]=day(at,true).split(', ');return cell('when',el('span',null,time?date+',':date),...(time?[' ',el('span',null,time)]:[]));};
  const note=text=>cell('note',text),none=text=>el('p','muted',text),kindOf=new Map(records.faults.map(one=>[one.id,one]));
  const parts=[],add=(name,...content)=>{if(chosen[name])parts.push(...content);};
  add('faults',el('h2',null,'Open faults'),open.length?table(['Fault','Where','Found','Note'],oldest(open).map(one=>[one.kind,one.where,when(one.at),note(one.note)])):none('None.'),
   el('h2',null,'Repairs'),records.repairs.length?table(['Date','Repair','Done to','Note'],oldest(records.repairs).map(one=>{const fault=kindOf.get(one.fixes);return [when(one.at),cell('',one.kind,...(fault?[el('br'),el('span','muted',`Fixed ${fault.kind.toLowerCase()}${fault.where===one.where?'':': '+fault.where}`)]:[])),one.where,note(one.note)];})):none('None.'));
  add('parts',el('h2',null,'Components checked or changed'),records.components.length?table(['Component','Condition','Part fitted','Date','Note'],oldest(records.components).map(one=>[one.label,one.condition,one.fitted,when(one.changedAt),note(one.note)])):none('None.'));
  if(of.ics.length)add('parts',el('h2',null,'ICs tested pin by pin'),table(['IC','Pins verified','Failed pins','Still to test','Last test'],of.ics.map(one=>[one.name,`${one.verified} of ${one.total}${one.full?`, ${one.full===one.verified?'all':one.full} on the whole net`:''}`,
   one.failed.length?el('b',null,one.failed.join(', ')):'None',[one.untested&&`${one.untested} untested`,one.retest&&`${one.retest} to retest`].filter(Boolean).join(', ')||'None',when(one.at)])));
  add('pictures',el('h2',null,'Verified copper'),...['TOP','BOT'].flatMap(side=>{const name=side==='TOP'?'Top':'Bottom';return [el('h3',null,name),{picture:side,label:`${name} of the board, with the copper of the passed tests in green`}];}),
   el('p','muted','Green: copper and pads of the tests that passed. A red square with a cross: a pad of a test that failed.'+(of.credit?' '+of.credit:'')));
  const live=tests.filter(one=>!one.withdrawnAt);
  add('tests',el('h2',null,'Continuity tests'),live.length?table(['Test','Tested','Result','Date and note'],live.map(one=>[one.name,one.what,cell('short',one.retest?'Retest':one.result==='pass'?'Pass':el('b',null,'FAIL')),cell('note',el('b',null,day(one.at,true)),...(one.remark?[el('br'),el('span','muted',one.remark)]:[]),...(one.note?[el('br'),one.note]:[]))])):none('None.'));
  add('notes',el('h2',null,'Notes'),records.notes.length?table(null,oldest(records.notes).map(one=>[when(one.at),note(one.note)])):none('None.'));
  add('history',el('h2',null,'History'),table(null,history(of).map(({at,text,gone})=>[when(at),cell(gone?'note gone':'note',text)])));
  return el('article','paper',el('h1',null,of.name),el('p',null,of.board,el('br'),el('span','muted','Started ',el('b',null,day(of.createdAt)),' \u00b7 report made ',el('b',null,day(of.madeAt,true)))),
   el('div','big',...[[counts.verified,counts.verified===1?'test passed':'tests passed'],[counts.failed,'failed'],[counts.retest,'to retest'],[open.length,open.length===1?'open fault':'open faults'],[records.faults.length-open.length,'fixed']].map(([n,text])=>el('div',null,el('b',null,String(n)),text))),
   ...parts,el('p',{class:'muted',style:'margin-top:24px'},`This report lists tests made and recorded by the user. The app does not measure anything. Made with Amiga PCB Workbench${of.version?' '+of.version:''}. It is for reading, and cannot be imported into the app.`));
 }
 // The history as plain rows, the newest first.
 function history({events,tests,lines}){
  const all=events.map(({at,text})=>({at,text}));
  for(const one of tests){
   const about=`${one.name}, ${one.what}`;all.push({at:one.at,text:`Test, ${one.result}: ${about}`,gone:Boolean(one.withdrawnAt)});
   if(one.withdrawnAt)all.push({at:one.withdrawnAt,text:'Test withdrawn: '+about});
  }
  const NAMES={fault:'Fault',repair:'Repair',component:'Component',note:'Note'},ended=new Set();
  for(const {at,kind,name,extra,sub,text,record,withdrawnAt} of lines){
   const what=kind==='note'?text:[name,sub].filter(Boolean).join(', ');
   all.push({at,text:`${NAMES[kind]}${extra?` (${extra.toLowerCase()})`:''}: ${what}`,gone:Boolean(withdrawnAt)});
   if(withdrawnAt&&!ended.has(record)){ended.add(record);all.push({at:withdrawnAt,text:`${NAMES[kind]} withdrawn: ${what}`});}
  }
  return all.map((one,n)=>({...one,n})).sort((a,b)=>a.at<b.at?1:a.at>b.at?-1:b.n-a.n);
 }

 // --- Writing it ---
 const escape=text=>String(text).replace(/[&<>"'`]/g,c=>'&#'+c.charCodeAt(0)+';');
 const EMPTY=new Set(['br','img']);
 // pictures: the address of each picture, by side.
 function write(node,pictures){
  if(typeof node!=='object')return escape(node);
  if(node.picture)return pictures[node.picture]?`<img src="${escape(pictures[node.picture])}" alt="${escape(node.label)}">`:'';
  const {tag,attributes,children}=node,open=`<${tag}${Object.entries(attributes).map(([name,value])=>` ${name}="${escape(value)}"`).join('')}>`;
  return EMPTY.has(tag)?open:open+children.map(one=>write(one,pictures)).join('')+`</${tag}>`;
 }
 const toHtml=(tree,title,pictures={})=>`<!DOCTYPE html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="${POLICY}">\n<meta name="viewport" content="width=device-width,initial-scale=1">\n<title>${escape(title)}</title>\n<style>body{margin:0;background:#fff}\n${STYLE}</style>\n</head>\n<body>\n${write(tree,pictures)}\n</body>\n</html>\n`;
 // The same for the page. pictures: a canvas for each side.
 function toPage(node,pictures={}){
  if(typeof node!=='object')return document.createTextNode(String(node));
  if(node.picture){const own=pictures[node.picture];if(!own)return document.createTextNode('');own.setAttribute('role','img');own.setAttribute('aria-label',node.label);return own;}
  const made=document.createElement(node.tag);for(const [name,value] of Object.entries(node.attributes))if(name!=='style')made.setAttribute(name,value);
  made.append(...node.children.map(one=>toPage(one,pictures)));return made;
 }
 // The name of the file for a project's name.
 const fileName=name=>(name.toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'').slice(0,60)||'repair')+'-report.html';
 window.PCBReport=Object.freeze({SECTIONS,STYLE,build,toHtml,toPage,fileName});
})();
