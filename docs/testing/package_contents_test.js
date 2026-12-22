#!/usr/bin/env node
// Application ZIP contents check (#48). Static; no browser.
// The ZIP holds only the files listed in package-contents.txt. This check fails when:
// - a list entry matches no file;
// - a file the app loads or links at runtime is not covered by the list (the references in the
//   listed HTML pages, the file paths quoted in the listed js/ and css/ files, the six package
//   files the board loader loads for every board in js/board-registry.js, and the data-quality
//   pages each board adapter links);
// - a packaged Markdown file (README.md, CHANGELOG.md) has a relative link or image whose target
//   is not in the package, or shows an image from the web, which would not work offline (#122);
// - assets/, css/, js/, data/ or licenses/ holds a file that is not a runtime file type, because the list
//   includes those folders whole;
// - a development, test, build or provenance file would be packaged;
// - a website-only file would be packaged: anything in online-only/, or a script named online-*.js
//   that has been put in another folder (#149).
// It also checks the list matcher and the checker itself on small synthetic repositories.
'use strict';
const assert = require('assert');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { LIST_FILE, parseList, readList, entryMatcher, selectFiles, trackedFiles } = require('../../scripts/package_contents');
const { isOnlineOnly } = require('../../scripts/online_build');

const root = path.resolve(process.argv[2] || '.');

// File types allowed in the folders the list includes whole.
const RUNTIME_TYPES = {
  'assets/': ['.svg', '.png', '.jpg', '.jpeg', '.gif', '.webp', '.ico'],
  'css/': ['.css'],
  'js/': ['.js'],
  'data/': ['.js'],
  'licenses/': ['.txt']
};
// Never packaged, whatever the list says. Licence texts in licenses/ are the only .txt files that are.
const NEVER_PACKAGED = [/^docs\//, /^scripts\//, /^\.github\//, /\.(py|json|xz|7z|zip)$/i, /^(?!licenses\/).*\.txt$/i];
const PATH_LITERAL = /["'`]([A-Za-z0-9_][A-Za-z0-9_./-]*\.(?:html|js|css|svg|png|jpe?g|gif|webp|ico|md))["'`]/g;

// Normalises a reference made from a file in `fromDir`; returns null for external links and anchors.
function localReference(fromDir, ref) {
  const bare = ref.split(/[?#]/)[0];
  if (!bare || /^[a-z][a-z0-9+.-]*:/i.test(bare) || bare.startsWith('//')) return null;
  return path.posix.normalize(path.posix.join(fromDir, bare));
}

// Markdown text without its code blocks and code spans.
function withoutCode(source) {
  return source.replace(/^(`{3,}|~{3,})[^\n]*\n[\s\S]*?^\1[ \t]*\r?$/gm, '').replace(/`[^`\n]*`/g, '');
}

// Returns the image targets in Markdown text: ![alt](target), ![alt][label] and <img src>.
function markdownImages(source) {
  const text = withoutCode(source);
  const labels = new Map([...text.matchAll(/^ {0,3}\[([^\]]+)\]:\s*<?([^\s>]+)/gm)].map(match => [match[1].toLowerCase(), match[2]]));
  return [
    ...[...text.matchAll(/!\[[^\]]*\]\(\s*<?([^)\s>]+)/g)].map(match => match[1]),
    ...[...text.matchAll(/!\[([^\]]*)\](?:\[([^\]]*)\])?(?!\()/g)].map(match => labels.get((match[2] || match[1]).toLowerCase())).filter(Boolean),
    ...[...text.matchAll(/<img\b[^>]*?\bsrc\s*=\s*["']([^"']+)["']/gi)].map(match => match[1])
  ];
}

// Returns the link and image targets in Markdown text, leaving out code blocks and code spans.
function markdownTargets(source) {
  const text = withoutCode(source);
  const patterns = [
    /\]\(\s*<?([^)\s>]+)/g,                              // [text](target), ![alt](target)
    /^ {0,3}\[[^\]]+\]:\s*<?([^\s>]+)/gm,                // [label]: target
    /<(?:a|img)\b[^>]*?\b(?:href|src)\s*=\s*["']([^"']+)["']/gi
  ];
  return patterns.flatMap(pattern => [...text.matchAll(pattern)].map(match => match[1]));
}

// Returns a list of failure messages for a repository given as a file list and a reader.
function checkPackage(files, entries, read) {
  const failures = [];
  const fileSet = new Set(files);
  const { included, unmatchedEntries } = selectFiles(entries, files);
  const includedSet = new Set(included);
  for (const entry of unmatchedEntries) failures.push(`${LIST_FILE}: entry "${entry}" matches no file`);
  if (!includedSet.has('index.html')) failures.push('index.html is not in the package');

  // required: path -> where it is referenced. mustExist: the reference is certainly a file path.
  const required = new Map();
  const need = (file, from, mustExist) => {
    if (!file) return;
    if (!mustExist && !fileSet.has(file)) return;
    if (!required.has(file)) required.set(file, from);
  };

  for (const page of included.filter(file => file.endsWith('.html'))) {
    const dir = path.posix.dirname(page);
    for (const match of read(page).matchAll(/\b(?:src|href)\s*=\s*["']([^"']+)["']/gi)) need(localReference(dir, match[1]), page, true);
  }
  for (const file of included.filter(file => /^js\/.*\.js$/.test(file))) {
    // Scripts resolve paths against the page that loads them, which is at the package root.
    for (const match of read(file).matchAll(PATH_LITERAL)) need(localReference('.', match[1]), file, false);
  }
  for (const file of included.filter(file => /^css\/.*\.css$/.test(file))) {
    const dir = path.posix.dirname(file);
    for (const match of read(file).matchAll(/url\(\s*["']?([^"')]+)["']?\s*\)/gi)) need(localReference(dir, match[1]), file, true);
  }

  // A reader of the extracted ZIP has only the packaged files, so relative links must stay inside it.
  for (const file of included.filter(file => /\.md$/i.test(file))) {
    const dir = path.posix.dirname(file);
    for (const target of markdownTargets(read(file))) {
      const linked = localReference(dir, target.replace(/%20/g, ' '));
      if (!linked) continue;
      const folder = linked.replace(/\/?$/, '/');
      if (includedSet.has(linked) || included.some(name => name.startsWith(folder))) continue;
      failures.push(`${file} links to ${target}, which is not in the package; package it, or use an absolute GitHub URL for a developer document`);
    }
    for (const image of markdownImages(read(file))) {
      if (/^(?:https?:)?\/\//i.test(image)) failures.push(`${file} shows an image from the web, ${image}; package it, for example in assets/readme/, so it works offline`);
    }
  }

  // The board loader loads six package files for every registered board.
  if (fileSet.has('js/board-registry.js') && fileSet.has('js/board-loader.js')) {
    const context = { window: {} };
    vm.runInNewContext(read('js/board-registry.js'), context, { filename: 'js/board-registry.js' });
    const boards = (context.window.PCB_BOARD_REGISTRY || []).map(board => board.id);
    const filesMatch = read('js/board-loader.js').match(/const files\s*=\s*\[([^\]]*)\]/);
    if (!boards.length) failures.push('js/board-registry.js: no boards registered');
    if (!filesMatch) failures.push('js/board-loader.js: package file list (const files = [...]) not found');
    const packageFiles = filesMatch ? [...filesMatch[1].matchAll(/["']([^"']+)["']/g)].map(match => match[1]) : [];
    for (const board of boards) {
      for (const file of packageFiles) need(`data/${board}/${file}`, 'js/board-loader.js', true);
      const adapter = `data/${board}/adapter.js`;
      if (fileSet.has(adapter)) {
        for (const match of read(adapter).matchAll(/["'`](data-quality[A-Za-z0-9_-]*\.html)["'`]/g)) need(match[1], adapter, true);
      }
    }
  } else {
    failures.push('js/board-registry.js or js/board-loader.js is missing');
  }

  for (const [file, from] of required) {
    if (!fileSet.has(file)) failures.push(`${from} refers to ${file}, which does not exist`);
    else if (!includedSet.has(file)) failures.push(`${from} refers to ${file}, which ${LIST_FILE} leaves out`);
  }

  for (const file of included) {
    const folder = Object.keys(RUNTIME_TYPES).find(prefix => file.startsWith(prefix));
    if (folder && !RUNTIME_TYPES[folder].includes(path.posix.extname(file).toLowerCase())) {
      failures.push(`${file}: ${folder} is packaged whole and must hold only ${RUNTIME_TYPES[folder].join(', ')} files; move it out`);
    }
    if (NEVER_PACKAGED.some(pattern => pattern.test(file))) failures.push(`${file}: development, build or provenance file would be packaged`);
    if (isOnlineOnly(file)) failures.push(`${file}: online-only file would be packaged in the offline ZIP`);
  }
  return { failures, included, required };
}

// --- The list matcher ---
assert.deepStrictEqual(parseList('# comment\n\nindex.html\r\n  js/  \n#x\n'), ['index.html', 'js/']);
assert.ok(entryMatcher('js/')('js/app.js'));
assert.ok(entryMatcher('js/')('js/sub/x.js'));
assert.ok(!entryMatcher('js/')('docs/js/app.js'));
assert.ok(!entryMatcher('js/')('js'));
assert.ok(entryMatcher('data-quality*.html')('data-quality.html'));
assert.ok(entryMatcher('data-quality*.html')('data-quality-cd32-rev3.html'));
assert.ok(!entryMatcher('data-quality*.html')('data-quality/x.html'), '* must not cross a folder');
assert.ok(!entryMatcher('data-quality*.html')('docs/data-quality.html'));
assert.ok(entryMatcher('index.html')('index.html'));
assert.ok(!entryMatcher('index.html')('docs/index.html'));
assert.ok(!entryMatcher('a.b')('axb'), '. is literal');

// --- The checker, on a small synthetic repository ---
const synthetic = {
  'index.html': '<link href="css/a.css"><img src="assets/logo.svg"><a href="README.md">R</a><a href="https://example.com/x.js">x</a><script src="js/board-registry.js"></script><script src="js/board-loader.js"></script>',
  'README.md': '[app](index.html) [styles](css/) [below](#more) [docs](https://github.com/o/r/blob/main/docs/notes.md) `[code](docs/notes.md)`\n```md\n[code](docs/notes.md)\n```\n',
  'css/a.css': '.x { background: url("../assets/bg.png"); }',
  'assets/logo.svg': '<svg/>',
  'assets/bg.png': '',
  'js/board-registry.js': "window.PCB_BOARD_REGISTRY = [{ id: 'b1' }];",
  'js/board-loader.js': "const files=['board.js','adapter.js']; load('js/app.js');",
  'js/app.js': '',
  'data/b1/board.js': '',
  'data/b1/adapter.js': "var report = 'data-quality-b1.html'; var note = 'docs/provenance/b1.7z';",
  'data-quality-b1.html': '<script src="js/dq.js"></script>',
  'js/dq.js': '',
  'docs/notes.md': '',
  'docs/provenance/b1.7z': ''
};
const syntheticFiles = Object.keys(synthetic).sort();
const readSynthetic = file => synthetic[file];
const goodList = ['index.html', 'README.md', 'data-quality*.html', 'assets/', 'css/', 'js/', 'data/'];
const good = checkPackage(syntheticFiles, goodList, readSynthetic);
assert.deepStrictEqual(good.failures, [], 'the synthetic repository passes: ' + good.failures.join('; '));
assert.ok(!good.included.some(file => file.startsWith('docs/')), 'docs/ is left out without being listed');
assert.ok(good.required.has('assets/bg.png') && good.required.has('data/b1/board.js') && good.required.has('data-quality-b1.html') && good.required.has('js/dq.js'));

const failuresFor = (list, extraFiles = {}) => {
  const repo = Object.assign({}, synthetic, extraFiles);
  return checkPackage(Object.keys(repo).sort(), list, file => repo[file]).failures.join('\n');
};
assert.match(failuresFor(goodList.filter(entry => entry !== 'assets/')), /index\.html refers to assets\/logo\.svg, which package-contents\.txt leaves out/);
assert.match(failuresFor(goodList.filter(entry => entry !== 'data-quality*.html')), /data\/b1\/adapter\.js refers to data-quality-b1\.html/);
assert.match(failuresFor(goodList.filter(entry => entry !== 'data/')), /js\/board-loader\.js refers to data\/b1\/board\.js/);
assert.match(failuresFor(goodList.concat('missing/')), /entry "missing\/" matches no file/);
assert.match(failuresFor(goodList, { 'data/b1/snapshot.json.xz': '' }), /data\/b1\/snapshot\.json\.xz: data\/ is packaged whole/);
assert.match(failuresFor(goodList.concat('docs/')), /docs\/notes\.md: development, build or provenance file would be packaged/);
assert.match(failuresFor(goodList.concat('online-only/'), { 'online-only/online-loader.js': '' }), /online-only\/online-loader\.js: online-only file would be packaged/);
assert.match(failuresFor(goodList, { 'js/online-news.js': '' }), /js\/online-news\.js: online-only file would be packaged/, 'a misplaced online-only script');
assert.match(failuresFor(goodList, { 'online-only/online-loader.js': '' }), /^$/, 'online-only files are left out without being listed');
for (const link of ['[a](docs/notes.md)', '![a](docs/notes.md "title")', '[![a](assets/logo.svg)](docs/notes.md)', '[a](docs/notes.md#part)', '[a]: docs/notes.md', '<img alt="a" src="docs/notes.md">']) {
  assert.match(failuresFor(goodList, { 'README.md': link }), /^README\.md links to docs\/notes\.md\S*, which is not in the package/, link);
}
for (const image of ['![a](https://example.com/a.png)', '[![a](https://example.com/a.png)](index.html)', '![a][pic]\n\n[pic]: https://example.com/a.png', '<img src="https://example.com/a.png">']) {
  assert.match(failuresFor(goodList, { 'README.md': image }), /^README\.md shows an image from the web, https:\/\/example\.com\/a\.png/, image);
}
assert.match(failuresFor(goodList, { 'README.md': '![a](assets/bg.png) `![a](https://example.com/a.png)`' }), /^$/);
assert.match(failuresFor(goodList, { 'README.md': '[a](docs/)' }), /README\.md links to docs\/, which is not in the package/);
assert.match(failuresFor(goodList, { 'js/app.js': "load('js/gone.js'); load('css/a.css');" }), /^$/, 'a quoted path that is not a file is ignored');
assert.match(failuresFor(goodList, { 'index.html': synthetic['index.html'] + '<script src="js/missing.js"></script>' }), /index\.html refers to js\/missing\.js, which does not exist/);

// --- The real repository ---
const result = checkPackage(trackedFiles(root), readList(root), file => fs.readFileSync(path.join(root, file), 'utf8'));
if (result.failures.length) {
  console.error(result.failures.join('\n'));
  process.exit(1);
}
console.log(`Package contents: ${result.included.length} files packaged, ${result.required.size} runtime references covered, packaged Markdown links resolve`);
