#!/usr/bin/env node
'use strict';
// Writes the README and changelog as scripts the app can show in its window (issue #164):
//   node scripts/build_documents.js [--check]
// Opened from disk, the app cannot read a .md file, so the text is converted ahead of time. Run this
// after changing README.md or CHANGELOG.md; --check only reports whether the scripts are up to date.
// It handles the Markdown those two files use and stops on anything else, rather than showing it wrongly.
const fs=require('node:fs');const path=require('node:path');
const root=path.resolve(__dirname,'..');
const DOCUMENTS={readme:['README.md','js/document-readme.js'],changelog:['CHANGELOG.md','js/document-changelog.js']};
const esc=s=>s.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const slug=s=>s.toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu,'').trim().replace(/\s/g,'-');

function convert(name,text){
 const lines=text.replace(/\r\n/g,'\n').split('\n'),ids=new Map();let title='';
 const link=(label,href)=>{
  if(/^https:\/\//.test(href))return `<a href="${esc(href)}" target="_blank" rel="noopener noreferrer">${inline(label)}</a>`;
  if(href.startsWith('#'))return `<a href="#${name}-${esc(href.slice(1))}">${inline(label)}</a>`;
  const other=Object.keys(DOCUMENTS).find(key=>DOCUMENTS[key][0]===href);
  if(other)return `<a href="${esc(href)}" data-document="${other}">${inline(label)}</a>`;
  throw new Error(`${name}: unsupported link ${href}`);
 };
 const image=(alt,src)=>{if(!/^assets\/[\w./-]+$/.test(src)||src.includes('..'))throw new Error(`${name}: unsupported image ${src}`);return `<img src="${esc(src)}" alt="${esc(alt)}" loading="lazy">`;};
 function inline(s){
  const token=/(`+)(.+?)\1(?!`)|!\[([^\]]*)\]\(([^)\s]+)\)|\[((?:`[^`]*`|[^\]`])*)\]\(([^)\s]+)\)|\*\*(.+?)\*\*|\*([^*\s](?:[^*]*[^*\s])?)\*/g;
  let out='',at=0;
  for(const m of s.matchAll(token)){
   out+=esc(s.slice(at,m.index));at=m.index+m[0].length;
   if(m[1])out+=`<code>${esc(m[2])}</code>`;
   else if(m[4]!==undefined)out+=image(m[3],m[4]);
   else if(m[6]!==undefined)out+=link(m[5],m[6]);
   else if(m[7]!==undefined)out+=`<strong>${inline(m[7])}</strong>`;
   else out+=`<em>${inline(m[8])}</em>`;
  }
  return out+esc(s.slice(at));
 }
 const cells=row=>row.trim().replace(/^\||\|$/g,'').split('|').map(c=>inline(c.trim()));
 function blocks(source){
  const out=[];let i=0;
  const take=pattern=>{const got=[];while(i<source.length&&pattern.test(source[i]))got.push(source[i++].replace(pattern,''));return got;};
  while(i<source.length){
   const line=source[i];let m;
   if(!line.trim()){i++;continue;}
   if((m=line.match(/^```/))){const code=[];i++;while(i<source.length&&!/^```/.test(source[i]))code.push(source[i++]);if(i++>=source.length)throw new Error(`${name}: code block is not closed`);out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);continue;}
   if((m=line.match(/^(#{1,4}) (.+)$/))){
    i++;if(m[1].length===1){if(title)throw new Error(`${name}: more than one title`);title=m[2];continue;}
    const base=slug(m[2]),n=ids.get(base)||0;ids.set(base,n+1);
    const level=m[1].length;out.push(`<h${level+1} id="${name}-${esc(base+(n?'-'+n:''))}">${inline(m[2])}</h${level+1}>`);continue;
   }
   if(/^> ?/.test(line)){out.push(`<blockquote>${blocks(take(/^> ?/))}</blockquote>`);continue;}
   if(/^\|/.test(line)){
    const rows=[];while(i<source.length&&/^\|/.test(source[i]))rows.push(source[i++]);
    if(!/^\|(\s*:?-+:?\s*\|)+\s*$/.test(rows[1]||''))throw new Error(`${name}: unsupported table ${line}`);
    out.push(`<div class="tablewrap"><table><thead><tr>${cells(rows[0]).map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${rows.slice(2).map(r=>`<tr>${cells(r).map(c=>`<td>${c}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`);continue;
   }
   if(/^- /.test(line)){out.push(`<ul>${take(/^- /).map(x=>`<li>${inline(x)}</li>`).join('')}</ul>`);continue;}
   if(/^\d+\. /.test(line)){out.push(`<ol>${take(/^\d+\. /).map(x=>`<li>${inline(x)}</li>`).join('')}</ol>`);continue;}
   if(/^(\s|[*+] |<|---|===)/.test(line))throw new Error(`${name}: unsupported Markdown: ${line.slice(0,80)}`);
   const text=[];while(i<source.length&&source[i].trim()&&!/^(#{1,4} |```|> ?|\||- |\d+\. )/.test(source[i]))text.push(source[i++]);
   out.push(`<p>${inline(text.join(' '))}</p>`);
  }
  return out.join('\n');
 }
 const html=blocks(lines);if(!title)throw new Error(`${name}: no title`);
 return {title,html};
}
function build(name){
 const [source]=DOCUMENTS[name],{title,html}=convert(name,fs.readFileSync(path.join(root,source),'utf8'));
 return `// Generated from ${source} by scripts/build_documents.js. Do not edit.\n(window.PCB_DOCUMENTS=window.PCB_DOCUMENTS||{}).${name}={title:${JSON.stringify(title)},html:${JSON.stringify(html)}};\n`;
}
if(require.main===module){
 const check=process.argv.includes('--check');let stale=0;
 for(const [name,[source,target]] of Object.entries(DOCUMENTS)){
  const file=path.join(root,target),text=build(name);
  if(!check){fs.writeFileSync(file,text);console.log(`Wrote ${target}`);continue;}
  if(!fs.existsSync(file)||fs.readFileSync(file,'utf8').replace(/\r\n/g,'\n')!==text){stale++;console.error(`${target} is out of date with ${source}: run node scripts/build_documents.js`);}
 }
 if(stale)process.exit(1);
}
module.exports={convert,build,DOCUMENTS};
