'use strict';
// Issue #164: the README and changelog shown in the app. No browser.
// - js/document-readme.js and js/document-changelog.js match README.md and CHANGELOG.md.
// - The converter escapes text, keeps to safe link and image addresses, and stops on Markdown it
//   does not handle instead of showing it wrongly.
// - Every link within the two pages has a target, and no Markdown is left unconverted.
const assert=require('node:assert/strict');const fs=require('node:fs');const path=require('node:path');
const {convert,build,DOCUMENTS}=require('../../scripts/build_documents.js');
const root=path.resolve(process.argv[2]||'.');
const html=text=>convert('readme','# T\n\n'+text).html;

assert.equal(convert('readme','# A `b`\n\ntext').title,'A `b`');
assert.equal(html('a **b *c* `d`** e'),'<p>a <strong>b <em>c</em> <code>d</code></strong> e</p>');
assert.equal(html('one\ntwo'),'<p>one two</p>');
assert.equal(html('- a\n- b'),'<ul><li>a</li><li>b</li></ul>');
assert.equal(html('1. a\n2. b'),'<ol><li>a</li><li>b</li></ol>');
assert.equal(html('| a | b |\n|---|---|\n| 1 | `x` |'),'<div class="tablewrap"><table><thead><tr><th>a</th><th>b</th></tr></thead><tbody><tr><td>1</td><td><code>x</code></td></tr></tbody></table></div>');
assert.equal(html('```sh\na <b> **c**\n```'),'<pre><code>a &lt;b&gt; **c**</code></pre>');
assert.equal(html('> **a**\n>\n> b'),'<blockquote><p><strong>a</strong></p>\n<p>b</p></blockquote>');
assert.equal(html('## Same one\n\n## Same one'),'<h3 id="readme-same-one">Same one</h3>\n<h3 id="readme-same-one-1">Same one</h3>');
assert.equal(html('[a](https://example.com/?a=1&b=2)'),'<p><a href="https://example.com/?a=1&amp;b=2" target="_blank" rel="noopener noreferrer">a</a></p>');
assert.equal(html('[log](CHANGELOG.md)'),'<p><a href="CHANGELOG.md" data-document="changelog">log</a></p>');
// Untrusted text never becomes markup.
assert.equal(html('a <img src=x onerror=alert(1)> `<script>`'),'<p>a &lt;img src=x onerror=alert(1)&gt; <code>&lt;script&gt;</code></p>');
assert.ok(!html('![x" onerror="alert(1)](assets/a.png)').includes('" onerror="'),'image text is escaped');
for(const bad of ['[a](javascript:alert(1))','[a](http://example.com)','[a](docs/x.md)','![a](https://example.com/a.png)','![a](assets/../x.png)','<b>raw</b>','- a\n  - nested','* star','```\nopen','| a |\n| b |','# Second title'])
 assert.throws(()=>html(bad),Error,'must be refused: '+bad);

for(const [name,[source,target]] of Object.entries(DOCUMENTS)){
 const committed=fs.readFileSync(path.join(root,target),'utf8').replace(/\r\n/g,'\n');
 assert.ok(committed===build(name),`${target} is out of date with ${source}. Run: node scripts/build_documents.js`);
 const page=convert(name,fs.readFileSync(path.join(root,source),'utf8')).html,ids=new Set([...page.matchAll(/ id="([^"]+)"/g)].map(m=>m[1]));
 for(const [,id] of page.matchAll(/href="#([^"]+)"/g))assert.ok(ids.has(id),`${source}: a link leads to a missing heading, ${id}`);
 const text=page.replace(/<code>[\s\S]*?<\/code>/g,'').replace(/<[^>]+>/g,'');
 assert.doesNotMatch(text,/\*\*|\]\(|`/,`${source}: Markdown left unconverted`);
}
console.log('PASS README and changelog in the app (issue #164)');
