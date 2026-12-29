// Where a fault or repair is (issue #284): the user's own words, in which the names of components, pads and nets of the board
// are recognised. It has no page or storage access, so the rules are checked in Node (docs/testing/repair_records_test.js).
// Classic script: defines window.PCBRepairPlaces.
(function(){
 'use strict';
 const fold=text=>text.trim().replace(/\s+/g,' ').toLowerCase();

 // parts: js/component-parts.js for the board. rules: js/continuity.js. pads: the board's. padName(id) and titleOf(id):
 // what a pad and its net are called.
 function create({parts,rules,pads,padName,titleOf}){
  let all=null,byName=null;
  // Every place that has a name: {name, about, ref}, the components first, then the nets, then the pads. Where two have the
  // same name the first one has it, except that a net whose name is taken has its ID as well.
  function list(){
   if(all)return all;
   all=[];byName=new Map();
   const add=(name,about,ref)=>{const key=fold(name);if(!key||byName.has(key))return false;const one={name,about,ref};byName.set(key,one);all.push(one);return true;};
   for(const part of [...parts.all()].sort((a,b)=>a.label.localeCompare(b.label,'en',{numeric:true})))add(part.label,part.detail,{components:[{id:part.id,pads:part.pads}]});
   const nets=new Map(),made=/^(N\$|NET|LINE)/i;
   for(const {id} of pads){const net=rules.netOf(id);if(net&&!nets.has(net.id))nets.set(net.id,net);}
   const titles=[...nets.values()].map(net=>{const own=[...net.pins.values()].map(ids=>ids[0]),pad=own.find(id=>!made.test(titleOf(id)))||own[0];return {net,pad,title:titleOf(pad),n:own.length};});
   for(const {net,pad,title,n} of titles.sort((a,b)=>made.test(a.title)-made.test(b.title)||a.title.localeCompare(b.title,'en',{numeric:true}))){
    const about=`Net, ${n} ${n===1?'pad':'pads'}`,ref={nets:[{id:net.id,pad}]};if(!add(title,about,ref))add(`${title} (net ${net.id})`,about,ref);
   }
   for(const {id,name} of pads)if(name!=='Via')add(padName(id),rules.netOf(id)?titleOf(id):'',{pads:[id]});
   return all;
  }
  // The text before the last place in it, and that place. A comma or " to " is between two.
  const lastOf=text=>/^(.*(?:,| to )\s*)?(.*)$/i.exec(text).slice(1).map(one=>one||'');
  // The places that match the last one in the text, the best first.
  function suggest(text){
   const want=fold(lastOf(text)[1]),rank=({name,about})=>{const own=name.toLowerCase();return own===want?0:own.startsWith(want)?1:own.includes(want)?2:about.toLowerCase().includes(want)?3:9;};
   return list().map(one=>[rank(one),one]).filter(([n])=>n<9).sort((a,b)=>a[0]-b[0]).map(([,one])=>one);
  }
  // What the text names: {pads, nets, components}. Names can have a comma of their own, so the longest one is taken. Words
  // that are not a place are left alone.
  function read(text){
   list();const refs={pads:[],nets:[],components:[]},seen=new Set();
   const take=key=>{const one=byName.get(key);if(!one)return false;if(!seen.has(one)){seen.add(one);for(const [kind,own] of Object.entries(one.ref))refs[kind].push(...own);}return true;};
   (function look(words,by){
    for(let from=0;from<words.length;){
     let to=words.length;while(to>from&&!take(fold(words.slice(from,to).join(by[0]))))to--;
     if(to>from){from=to;continue;}
     const word=words[from++];
     if(by.length>1){const [,before,after]=/^(.*?): (.*)$/.exec(word)||[];if(before&&byName.has(fold(before))){take(fold(before));look(after.split(/ to /i),[' to ']);}else look(word.split(/ to /i),[' to ']);}
    }
   })(text.split(','),[',',' to ']);
   return refs;
  }
  // The text with a place put in for its last one, or added to it.
  const complete=(text,name)=>lastOf(text)[0]+name;
  const add=(text,name)=>{const own=text.trim();return !own?name:/(,| to)$/i.test(own)?own+' '+name:own+', '+name;};
  return Object.freeze({suggest,read,complete,add});
 }
 window.PCBRepairPlaces=Object.freeze({create});
})();
