// The pictures of the board in a repair project's report (issue #284): the board in pale colours on white, with the copper of
// the passed tests in green over it, and a red square with a cross on the pads of the failed ones. They are drawn from the
// artwork that the viewer holds, whatever is on the screen, and only copper that is in it is drawn.
// Classic script: defines window.PCBReportPicture.
(function(){
 'use strict';
 const WIDTH=2000;               // of a picture, in pixels
 const CROSS=30;                 // the square on a failed pad, in the units of the artwork, as on the board
 // As the white board is when it is dimmed, but for the board itself, which is left white so that it can be printed.
 const COLOURS={outline:'#8a949c',copper:'#c8cacb',area:'#e6e8e8',pad:'#d9dcde',padEdge:'#b4b8bb',silk:'#a9adb0',hole:'#ffffff',holeEdge:'#b4b8bb',good:'#00a63c',bad:'#d3122a'};
 const number=(el,name)=>parseFloat(el.getAttribute(name))||0;
 // Adds a shape to a path. A path with a fault is drawn up to it, as in the viewer.
 function add(path,el){
  const tag=el.tagName.toLowerCase();
  if(tag==='circle'){const x=number(el,'cx'),y=number(el,'cy'),r=number(el,'r');path.moveTo(x+r,y);path.arc(x,y,r,0,2*Math.PI);}
  else if(tag==='rect')path.rect(number(el,'x'),number(el,'y'),number(el,'width'),number(el,'height'));
  else if(tag==='path')path.addPath(new Path2D(el.getAttribute('d')||''));
 }
 const joined=all=>{const path=new Path2D();for(const el of all)add(path,el);return path;};

 // manifest: the board's. element(id): a shape or a group of the artwork. side: 'TOP' or 'BOT'. found: what is verified on
 // that side, from js/verified-copper.js. Returns a canvas.
 function draw({manifest,element,side,found}){
  const {x,y,width:w,height:h}=manifest.viewBox,turn=manifest.rotation||0,across=turn%180!==0,wide=across?h:w,high=across?w:h,scale=WIDTH/wide;
  const canvas=document.createElement('canvas');canvas.width=WIDTH;canvas.height=Math.round(high*scale);
  const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);
  // Turned, and mirrored on the side that is seen from below, about the middle of the board.
  const config=manifest.sides[side];c.translate(canvas.width/2,canvas.height/2);c.scale(config.mirrored?-scale:scale,scale);c.rotate(turn*Math.PI/180);c.translate(-(x+w/2),-(y+h/2));c.lineCap=c.lineJoin='round';
  const kinds={area:[],track:[],copper:[],pad:[],padLine:[],silk:[],silkArea:[],hole:[],outline:[]};
  for(const [id,on] of Object.entries(config.groups||{}))for(const el of on&&element(id)?.querySelectorAll('path,circle,rect')||[]){
   const {classList}=el,path=el.tagName.toLowerCase()==='path',filled=classList.contains('filled');if(classList.contains('draw2'))continue;
   if(classList.contains('zone'))kinds.area.push(el);
   else if(classList.contains('draw'))kinds[path?'track':'copper'].push(el);
   else if(classList.contains('pads'))kinds[path&&!filled?'padLine':'pad'].push(el);
   else if(classList.contains('silk'))kinds[filled?'silkArea':'silk'].push(el);
   else if(classList.contains('hole'))kinds.hole.push(el);
   else if(classList.contains('board')&&path)kinds.outline.push(el);
  }
  kinds.outline.push(...element(manifest.svg.outlineId)?.querySelectorAll('path.board')||[]);
  // Lines of the same width are one path, which is much faster than each by itself.
  const strokes=(all,colour,least=0)=>{const widths=new Map();for(const el of all){const n=Math.max(number(el,'stroke-width')||1,least);if(!widths.has(n))widths.set(n,[]);widths.get(n).push(el);}c.strokeStyle=colour;for(const [n,own] of widths){c.lineWidth=n;c.stroke(joined(own));}};
  const fill=(all,colour,edge)=>{if(!all.length)return;const path=joined(all);c.fillStyle=colour;c.fill(path);if(edge){c.strokeStyle=edge;c.lineWidth=1;c.stroke(path);}};
  strokes(kinds.outline,COLOURS.outline,3);fill(kinds.area,COLOURS.area);strokes(kinds.track,COLOURS.copper);fill(kinds.copper,COLOURS.copper);fill(kinds.pad,COLOURS.pad,COLOURS.padEdge);strokes(kinds.padLine,COLOURS.padEdge);
  strokes(kinds.silk,COLOURS.silk);fill(kinds.silkArea,COLOURS.silk);
  c.strokeStyle=COLOURS.good;for(const [n,lines] of found.tracks){c.lineWidth=n;c.stroke(new Path2D(lines.join('')));}
  const green=[...found.shapes].map(element).filter(Boolean),area=green.filter(el=>el.classList.contains('zone'));
  c.globalAlpha=.45;fill(area,COLOURS.good);c.globalAlpha=1;fill(green.filter(el=>!area.includes(el)),COLOURS.good);
  fill(kinds.hole,COLOURS.hole,COLOURS.holeEdge);
  for(const at of found.fails){
   c.fillStyle=COLOURS.bad;c.strokeStyle='#fff';c.lineWidth=3;c.beginPath();c.rect(at.x-CROSS/2,at.y-CROSS/2,CROSS,CROSS);c.fill();c.stroke();
   c.lineWidth=5;c.beginPath();c.moveTo(at.x-7,at.y-7);c.lineTo(at.x+7,at.y+7);c.moveTo(at.x+7,at.y-7);c.lineTo(at.x-7,at.y+7);c.stroke();
  }
  return canvas;
 }
 window.PCBReportPicture=Object.freeze({draw});
})();
