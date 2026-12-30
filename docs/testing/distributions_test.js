#!/usr/bin/env node
// The offline ZIP and the online output (#149). No browser.
// - Builds both from HEAD, twice, with the real commands, and inspects what they wrote: the ZIP
//   holds the package list and nothing website-only; the online output is the same files plus the
//   scripts in online-only/, its not-found page (#151), host headers and a sitemap (#182). Only the pages
//   differ: the online policy, and in index.html the filled slot, description and canonical address.
//   With --noindex every page asks to be left out of search results, and nothing names a main address. The two builds are identical.
//   --development-source adds one tag to the home page, and is refused without --noindex (#206).
// - With a landing page (#268), that is the home page, and each board in the registry has the viewer at an
//   address of its own, which loads the same files. Without one, the viewer stays at the top level.
// - A failed build exits with an error and leaves nothing behind (small synthetic repositories).
// - The slot is in the working copy's index.html once, and empty.
// - Every HTML page has its approved content security policy, offline or online, before anything that loads a file.
// The outputs come from HEAD, so uncommitted changes are not in them; the commit is printed.
// The slot and policy checks also read the working copy.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { spawn, spawnSync } = require('node:child_process');
const { readList, selectFiles, trackedFiles } = require('../../scripts/package_contents');
const { SLOT, LOADER, LOADER_TAG, NOT_FOUND_SOURCE, NOT_FOUND, TOP_LEVEL, SEARCH, SITEMAP, LANDING, BOARDS_SLOT, REGISTRY, BOARD_PICTURES, boardPage, parseRegistry, plainLabel, fillBoards, boardViewer, NO_INDEX_TAG, sourceTag, UNRELEASED, UNRELEASED_PAGE, TOUR_LAST_DAY, TOUR_PICTURE, onlineContents, parseSearch, searchTags, sitemap, MAX_FILE_BYTES, checkEmptySlot, fillSlot, isOnlineOnly, listFolder, readZip } = require('../../scripts/online_build');
const { buildOnline } = require('../../scripts/build_online');
const { buildReleaseZip } = require('../../scripts/build_release_zip');
const { unreleased, unreleasedHtml } = require('../../scripts/unreleased');

// Approved by the owner on 22 December 2026 (#149). Any change to it needs the owner's approval.
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; media-src 'self'; base-uri 'none'; form-action 'none'";
// Approved by the owner on 22 December 2026 (#151), for the website only: the same, plus Cloudflare Web Analytics.
const ONLINE_POLICY = "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; media-src 'self'; connect-src 'self' https://cloudflareinsights.com https://api.amigapcbworkbench.app; base-uri 'none'; form-action 'none'";
const policyTag = policy => `<meta http-equiv="Content-Security-Policy" content="${policy}">`;
const POLICY_TAG = policyTag(POLICY);

const root = path.resolve(process.argv[2] || '.');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb-distributions-'));
const inWork = name => path.join(work, name);

function run(script, args) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(root, 'scripts', script), ...args], { cwd: work });
    let output = '';
    child.stdout.on('data', chunk => { output += chunk; });
    child.stderr.on('data', chunk => { output += chunk; });
    child.on('error', reject);
    child.on('close', status => resolve({ status, output }));
  });
}
async function build(script, args) {
  const { status, output } = await run(script, args);
  assert.equal(status, 0, output);
  return output;
}

function checkPolicy(name, html, policy = POLICY) {
  const tag = policyTag(policy);
  assert.equal(html.split(tag).length, 2, `${name} must have the approved content security policy exactly once`);
  assert.equal((html.match(/content-security-policy/gi) || []).length, 1, `${name} must have only one policy`);
  assert.match(html.slice(0, html.indexOf(tag)), /<head>\s*<meta charset="utf-8">\s*$/, `${name}: the policy must come straight after the charset, before anything that loads a file`);
}
const pagesIn = files => files.filter(file => file.endsWith('.html'));

// --- The slot ---
const page = `${POLICY_TAG}<body>\n${SLOT}\n</body>`;
assert.equal(fillSlot(page), `${POLICY_TAG}<body>\n${LOADER_TAG}\n</body>`);
assert.throws(() => fillSlot('<body></body>'), /exactly once, but has it 0 times/, 'missing slot');
assert.throws(() => fillSlot(page + SLOT), /has it 2 times/, 'repeated slot');
assert.throws(() => fillSlot(fillSlot(page)), /already loads an online-only script/, 'filled slot');
assert.throws(() => checkEmptySlot(page + LOADER_TAG), /already loads an online-only script/, 'slot and loader');

// --- The working copy ---
checkEmptySlot(fs.readFileSync(path.join(root, 'index.html'), 'utf8'));
const workingPages = pagesIn(selectFiles(readList(root), trackedFiles(root)).included);
assert.deepEqual(workingPages, ['index.html'], 'the app is one page');
for (const file of workingPages) checkPolicy(file, fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n'));
assert.doesNotMatch(POLICY, /https?:|\*|\/\//, 'the policy must name no external address');
if (fs.existsSync(path.join(root, NOT_FOUND_SOURCE))) {
  const html = fs.readFileSync(path.join(root, NOT_FOUND_SOURCE), 'utf8').replace(/\r\n/g, '\n');
  checkPolicy(NOT_FOUND_SOURCE, html);
  assert.deepEqual([...html.matchAll(/\b(?:src|href)="([^"]*)"/g)].map(match => match[1]), ['/assets/amiga-pcb-workbench-banner.svg', '/'], 'the not-found page can appear at any depth, so its addresses must start at the top of the site');
  assert.ok(trackedFiles(root).includes('assets/amiga-pcb-workbench-banner.svg'), 'the logo on the not-found page exists');
}

// --- What search engines are told (#182) ---
if (fs.existsSync(path.join(root, SEARCH))) {
  const search = parseSearch(fs.readFileSync(path.join(root, SEARCH), 'utf8'));
  const context = { window: {} };
  vm.runInNewContext(fs.readFileSync(path.join(root, 'js/site-config.js'), 'utf8'), context);
  const { approvedOnlineOrigins, developmentOrigin } = context.window.PCB_SITE_CONFIG;
  if (search.publicAddress) {
    const { origin } = new URL(search.publicAddress);
    assert.ok(approvedOnlineOrigins.includes(origin) && origin !== developmentOrigin, 'the main address must be an approved origin, and not the development site');
  }
  assert.ok(search.description.length <= 160, 'search engines cut off long descriptions');
  for (const { label } of search.boardDescription ? parseRegistry(fs.readFileSync(path.join(root, REGISTRY), 'utf8')) : []) {
    assert.ok(search.boardDescription.replace('{board}', plainLabel(label)).length <= 160, `${label}: search engines cut off long descriptions`);
  }
}
assert.equal(searchTags({ publicAddress: 'https://a.example/', description: 'D' }), '\n<meta name="description" content="D">\n<link rel="canonical" href="https://a.example/">');
assert.equal(searchTags({ publicAddress: null, description: 'D' }), '\n<meta name="description" content="D">');
assert.match(sitemap('https://a.example/'), /^<\?xml [^>]*\?>\n<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">\s*<url><loc>https:\/\/a\.example\/<\/loc><\/url>\s*<\/urlset>\n$/);
for (const publicAddress of ['http://a.example/', 'https://a.example', 'https://a.example/"x/', undefined]) {
  assert.throws(() => parseSearch(JSON.stringify({ publicAddress, description: 'D' })), /publicAddress must be/);
}
for (const description of ['', 'a "b"', '<b>', 'a\nb', undefined]) {
  assert.throws(() => parseSearch(JSON.stringify({ publicAddress: null, description })), /description must be/);
}
for (const boardDescription of ['', 'no board', '{board} {board}', '<{board}>', 7]) {
  assert.throws(() => parseSearch(JSON.stringify({ publicAddress: null, description: 'D', boardDescription })), /boardDescription must be/);
}
assert.match(sitemap('https://a.example/', [{ id: 'b-1' }]), /<url><loc>https:\/\/a\.example\/<\/loc><\/url>\n  <url><loc>https:\/\/a\.example\/board\/b-1\/<\/loc><\/url>\n<\/urlset>/);

// --- The landing page and an address for each board (#268) ---
// The build reads the registry as text and never runs it, so what it reads must be what the app sees.
{
  const source = fs.readFileSync(path.join(root, REGISTRY), 'utf8'), context = { window: {} };
  vm.runInNewContext(source, context);
  assert.deepEqual(parseRegistry(source), JSON.parse(JSON.stringify(context.window.PCB_BOARD_REGISTRY)), 'the build must read every board in the registry');
}
const registry = (...lines) => `window.PCB_BOARD_REGISTRY = Object.freeze([\n${lines.join('\n')}\n  ]);\n`;
const TWO_BOARDS = registry("    { id: 'b-1', label: 'Board One — Rev 1' },", "    { id: 'b2', label: 'Board Two' }");
assert.deepEqual(parseRegistry(TWO_BOARDS), [{ id: 'b-1', label: 'Board One — Rev 1' }, { id: 'b2', label: 'Board Two' }]);
assert.throws(() => parseRegistry('window.PCB_BOARD_REGISTRY = [];'), /cannot find the list/);
for (const line of ["{ id: '../x', label: 'X' }", "{ id: 'x', label: '<b>' }", "{ id: 'x', label: 'X' }, { id: 'y', label: 'Y' }", 'load()', '']) {
  assert.throws(() => parseRegistry(registry(line)), /cannot read this line as a board/, line);
}
assert.throws(() => parseRegistry(registry("{ id: 'x', label: 'X' },", "{ id: 'x', label: 'Y' }")), /listed twice/);
assert.throws(() => fillBoards('<nav></nav>', []), /exactly once, but has it 0 times/);
assert.throws(() => fillBoards(BOARDS_SLOT + BOARDS_SLOT, []), /has it 2 times/);
const VIEWER = `<title>V</title><link href="css/a.css"><a href="#x"></a><a href="https://a.example/"></a><body data-pcb-board="old">\n<img src="assets/a.svg"><script src="js/loupe.js"></script>`;
assert.equal(boardViewer(VIEWER, { id: 'b-1', label: 'Board One — Rev 1' }),
  `<title>Board One Rev 1 | Amiga PCB Workbench</title><link href="../../css/a.css"><a href="#x"></a><a href="https://a.example/"></a><body data-pcb-board="b-1" data-app-root="../../" data-board-address="../{board}/">\n<img src="../../assets/a.svg"><script src="../../js/loupe.js"></script>`);
assert.throws(() => boardViewer('<title>V</title>', { id: 'x', label: 'X' }), /index\.html must match .* exactly once, but does so 0 times/);

// --- What the development site was made from (#206) ---
const someCommit = '0123456789'.repeat(4);
assert.equal(sourceTag('pull request #7, branch fix/a', someCommit), '<meta name="development-source" content="pull request #7, branch fix/a, commit 0123456">');
assert.equal(sourceTag('"><script>&', someCommit), '<meta name="development-source" content="&quot;&gt;&lt;script&gt;&amp;, commit 0123456">');
for (const source of ['', ' ', 'a\nb', 'a\u0000', 'x'.repeat(301), null]) assert.throws(() => sourceTag(source, someCommit), /one line of up to 300 characters/);
// --- What is not yet in a release ---
const log = (...lines) => ['# Changelog', ...lines].join('\n');
const mainLog = log('## Unreleased', '### Changes', '- A **bold** `<b>` thing ([#5](https://github.com/a/b/issues/5)). More about it.', '### Known issues', '- Broken.', '## v1.2 — Name', '- Old one. Detail.');
const waiting = unreleased(mainLog, log('## Unreleased', '### Changes', '- A **bold** `<b>` thing ([#5](https://github.com/a/b/issues/5)). Reworded.', '- Old one. Still here.', '### Fixes', '- New on the branch, in Rev 1D.1. Detail.'));
assert.deepEqual([waiting.release, waiting.merged.length, waiting.unmerged.map(entry => entry.group)], ['v1.2', 1, ['Fixes']]);
assert.equal(unreleasedHtml(waiting), '<h2>Merged, waiting for a release</h2>\n<p>1 change since v1.2.</p>\n<h3>Changes</h3>\n<ul>\n<li>A <strong>bold</strong> <code>&lt;b&gt;</code> thing. <a href="https://github.com/a/b/issues/5">#5</a></li>\n</ul>\n<h2>Being tested here, not merged yet</h2>\n<h3>Fixes</h3>\n<ul>\n<li>New on the branch, in Rev 1D.1.</li>\n</ul>');
assert.equal(unreleasedHtml(unreleased(log('## v1.2'), log('## v1.2'))), '<h2>Merged, waiting for a release</h2>\n<p>Nothing since v1.2.</p>');

const headersFile = path.join(root, 'online-only/_headers');
if (fs.existsSync(headersFile)) {
  const rules = fs.readFileSync(headersFile, 'utf8').split(/\r?\n/).filter(line => line && !line.startsWith('#'));
  assert.deepEqual(rules, ['/*', "  Content-Security-Policy: frame-ancestors 'none'", 'https://:project.pages.dev/*', '  X-Robots-Tag: noindex', 'https://:version.:project.pages.dev/*', '  X-Robots-Tag: noindex'],
    'no other website may show the site in its own page (#280), and only pages.dev addresses may be kept out of search results; noindex for the public address would remove the site');
}
const workflow = name => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8');
assert.match(workflow('deploy-development-site.yml'), /build_online\.js --noindex --commit="\$COMMIT" --development-source="\$SOURCE" --main=HEAD /, 'the development site must stay out of search results');
assert.doesNotMatch(workflow('deploy-public-site.yml'), /noindex/i, 'the public site must not ask to be left out');

// --- Failures, on synthetic repositories ---
let repositories = 0;
function repository(changes = {}) {
  const folder = inWork('repository-' + ++repositories);
  const files = {
    'package-contents.txt': 'index.html\njs/\n', 'index.html': page, 'js/loupe.js': '// app\n', 'notes.md': 'not packaged',
    [LOADER]: '// ONLINE-ONLY\n', ...changes
  };
  for (const [file, text] of Object.entries(files)) {
    if (text === null) continue;
    fs.mkdirSync(path.dirname(path.join(folder, file)), { recursive: true });
    fs.writeFileSync(path.join(folder, file), text);
  }
  for (const args of [['init', '-q'], ['add', '-A'], ['-c', 'user.name=Test', '-c', 'user.email=test@example.com', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'test']]) {
    const result = spawnSync('git', args, { cwd: folder, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  }
  return folder;
}
// Neither build may leave anything, under the output name or a temporary one.
function expectFailure(options, changes, expected, label) {
  const folder = repository(changes), outputs = inWork('failed-' + repositories);
  if (options.online !== false) assert.throws(() => buildOnline({ root: folder, out: path.join(outputs, 'site'), ...options }), expected, label + ' (online)');
  if (options.zip !== false) assert.throws(() => buildReleaseZip({ root: folder, version: 'v1.0', outDir: outputs }), expected, label + ' (ZIP)');
  assert.deepEqual(fs.existsSync(outputs) ? fs.readdirSync(outputs) : [], [], label + ': nothing may be left behind');
}
function checkFailures() {
  expectFailure({}, { 'index.html': '<body></body>' }, /has it 0 times/, 'missing slot');
  expectFailure({}, { 'index.html': page + SLOT }, /has it 2 times/, 'repeated slot');
  expectFailure({}, { 'index.html': fillSlot(page) }, /already loads/, 'filled slot');
  expectFailure({}, { 'package-contents.txt': 'index.html\njs/\nonline-only/\n' }, /online-only files would be packaged offline/, 'online-only folder in the list');
  expectFailure({}, { 'js/online-news.js': '' }, /online-only files would be packaged offline: js\/online-news\.js/, 'misplaced online-only script');
  expectFailure({}, { 'package-contents.txt': 'index.html\njs/\ngone/\n' }, /match no file/, 'list entry without files');
  expectFailure({ zip: false }, { [LOADER]: null, 'online-only/online-news.js': '' }, /no online-only\/online-loader\.js/, 'loader missing');
  expectFailure({ zip: false, limit: 1000 }, { 'js/large.js': 'x'.repeat(1001) }, /larger than the limit of 1000 bytes a file: js\/large\.js \(1001 bytes\)/, 'file over the size limit');
  expectFailure({ zip: false }, { 'index.html': `<body>${SLOT}</body>` }, /index\.html must have the approved content security policy exactly once, but has it 0 times/, 'page without the policy');

  expectFailure({ zip: false }, { [SEARCH]: '{"publicAddress":"https://a.example","description":"D"}' }, /publicAddress must be/, 'bad main address');
  expectFailure({ zip: false, noIndex: true }, { [LOADER]: null }, /--noindex needs the online-only\/ folder/, '--noindex without online-only');

  expectFailure({ zip: false, developmentSource: 'main' }, {}, /--development-source needs --noindex/, 'a source on the public website');
  expectFailure({ zip: false, noIndex: true, developmentSource: 'a\nb' }, {}, /one line of up to 300 characters/, 'bad source');

  // A landing page (#268) needs its slot, a readable registry and a picture of every board.
  const landing = `${POLICY_TAG}<title>Home</title><link href="online-only/landing.css">\n${BOARDS_SLOT}\n${SLOT}`;
  const withLanding = {
    'index.html': `${POLICY_TAG}<title>V</title>\n<body data-pcb-board="b-1">\n<script src="js/loupe.js"></script>\n${SLOT}`, [REGISTRY]: TWO_BOARDS, [LANDING]: landing,
    'online-only/landing.css': 'a{}', 'package-contents.txt': 'index.html\njs/\nassets/\n', ...Object.fromEntries(['green', 'black', 'white'].flatMap(colour => ['b-1', 'b2'].map(id => [`${BOARD_PICTURES}${colour}/${id}.jpg`, id]))),
    [SEARCH]: '{"publicAddress":"https://a.example/","description":"Home words","boardDescription":"All about {board}"}'
  };
  expectFailure({ zip: false }, { ...withLanding, [LANDING]: landing.replace(BOARDS_SLOT, '') }, /slot for the boards exactly once, but has it 0 times/, 'landing page without its slot');
  expectFailure({ zip: false }, { ...withLanding, [LANDING]: landing.replace(SLOT, '') }, /online-only slot exactly once/, 'landing page without the loader\'s slot');
  expectFailure({ zip: false }, { ...withLanding, [BOARD_PICTURES + 'white/b2.jpg']: null }, /no picture of a board: assets\/boards\/white\/b2\.jpg/, 'board without a picture');
  expectFailure({ zip: false }, { ...withLanding, [REGISTRY]: registry('load()') }, /cannot read this line as a board/, 'unreadable registry');
  const landed = repository(withLanding), text = (name, file) => fs.readFileSync(path.join(inWork(name), file), 'utf8');
  buildOnline({ root: landed, out: inWork('landed') });
  assert.deepEqual(listFolder(inWork('landed')).sort(), [...['black', 'green', 'white'].flatMap(colour => [`assets/boards/${colour}/b-1.jpg`, `assets/boards/${colour}/b2.jpg`]), 'board/b-1/index.html', 'board/b2/index.html', 'index.html', 'js/board-registry.js', 'js/loupe.js',
    'online-only/landing.css', LOADER, SITEMAP].sort(), 'the landing page is published as the home page only');
  assert.equal(text('landed', 'index.html'), `${policyTag(ONLINE_POLICY)}${searchTags({ publicAddress: 'https://a.example/', description: 'Home words' })}<title>Home</title><link href="online-only/landing.css">\n`
    + `<a class="board" href="board/b-1/"><span class="picture"><img src="assets/boards/green/b-1.jpg" alt=""></span><span class="name">Board One <span class="revision">— Rev 1</span></span></a>\n`
    + `<a class="board" href="board/b2/"><span class="picture"><img src="assets/boards/green/b2.jpg" alt=""></span><span class="name">Board Two</span></a>\n${LOADER_TAG}`);
  assert.equal(text('landed', 'board/b-1/index.html'), `${policyTag(ONLINE_POLICY)}${searchTags({ publicAddress: 'https://a.example/board/b-1/', description: 'All about Board One Rev 1' })}<title>Board One Rev 1 | Amiga PCB Workbench</title>\n`
    + `<body data-pcb-board="b-1" data-app-root="../../" data-board-address="../{board}/">\n<script src="../../js/loupe.js"></script>\n${LOADER_TAG.replace('src="', 'src="../../')}`);
  assert.equal(text('landed', SITEMAP), sitemap('https://a.example/', parseRegistry(TWO_BOARDS)));
  // A copy for testing: every page asks to be left out and says what it was made from, and none names a main address.
  buildOnline({ root: landed, out: inWork('landed-hidden'), noIndex: true, developmentSource: 'main' });
  assert.ok(!fs.existsSync(path.join(inWork('landed-hidden'), SITEMAP)));
  for (const file of ['index.html', 'board/b-1/index.html', 'board/b2/index.html']) {
    assert.ok(text('landed-hidden', file).includes(NO_INDEX_TAG) && text('landed-hidden', file).includes('<meta name="development-source" content="main, commit '), file);
    assert.doesNotMatch(text('landed-hidden', file), /canonical/, file);
  }
  // The list of what is not yet released is a development build's only, and counts main's and the branch's.
  const listed = repository({ ...withLanding, 'CHANGELOG.md': mainLog, [UNRELEASED]: `${POLICY_TAG}<!-- unreleased: added by the online build -->` });
  buildOnline({ root: listed, out: inWork('listed'), noIndex: true, developmentSource: 'main' });
  assert.equal(text('listed', UNRELEASED_PAGE), `${policyTag(ONLINE_POLICY)}\n${NO_INDEX_TAG}${unreleasedHtml(unreleased(mainLog, mainLog))}`);
  assert.ok(text('listed', 'board/b-1/index.html').includes('<meta name="development-unreleased" content="1">'));
  buildOnline({ root: listed, out: inWork('listed-public') });
  assert.ok(!fs.existsSync(path.join(inWork('listed-public'), UNRELEASED_PAGE)) && !text('listed-public', 'index.html').includes('development-unreleased'));
  // The offline ZIP takes nothing of it.
  buildReleaseZip({ root: landed, version: 'v1.0', outDir: inWork('landed-zip') });
  const landedZip = readZip(fs.readFileSync(path.join(inWork('landed-zip'), 'Amiga_PCB_Workbench_v1.0.zip')));
  assert.deepEqual([...landedZip.keys()].sort(), [...['black', 'green', 'white'].flatMap(colour => [`assets/boards/${colour}/b-1.jpg`, `assets/boards/${colour}/b2.jpg`]), 'index.html', 'js/board-registry.js', 'js/loupe.js'], 'the pictures are part of the application (#293)');
  assert.equal(landedZip.get('index.html').toString('utf8'), withLanding['index.html'], 'the offline page is the one in the repository');

  // A file of exactly the limit is allowed, and a good repository builds.
  const good = repository({ 'js/large.js': 'x'.repeat(1000) });
  buildOnline({ root: good, out: inWork('good'), limit: 1000 });
  assert.deepEqual(listFolder(inWork('good')).sort(), ['index.html', 'js/loupe.js', 'js/large.js', LOADER].sort());

  // An existing output is refused and left as it was.
  assert.throws(() => buildOnline({ root: good, out: inWork('good') }), /already exists/);
  assert.equal(listFolder(inWork('good')).length, 4);
  const zips = inWork('zips');
  buildReleaseZip({ root: good, version: 'v1.0', outDir: zips });
  assert.throws(() => buildReleaseZip({ root: good, version: 'v1.0', outDir: zips }), /already exists/);
  assert.deepEqual(fs.readdirSync(zips), ['Amiga_PCB_Workbench_v1.0.zip']);

  // The walkthrough is left out of the first ZIP and is in the second (issue #353).
  const toured = repository({ 'package-contents.txt': fs.readFileSync(path.join(good, 'package-contents.txt'), 'utf8') + 'tour-slides/\n', 'tour-slides/present.js': '' });
  const names = walkthrough => [...readZip(buildReleaseZip({ root: toured, version: 'v1.0', outDir: inWork('toured'), walkthrough }).zip).keys()];
  assert.ok(!names(false).includes('tour-slides/present.js') && names(true).includes('tour-slides/present.js'));
  assert.deepEqual(fs.readdirSync(inWork('toured')).sort(), ['Amiga_PCB_Workbench_v1.0.zip', 'Amiga_PCB_Workbench_v1.0_with_walkthrough.zip']);

  // A damaged ZIP is noticed.
  const zip = fs.readFileSync(path.join(zips, 'Amiga_PCB_Workbench_v1.0.zip'));
  assert.throws(() => readZip(zip.subarray(0, zip.length - 30)), /incomplete/);

  // online-only/ deleted, as someone hosting their own copy may do: the slot stays empty.
  buildOnline({ root: repository({ [LOADER]: null }), out: inWork('without') });
  assert.equal(fs.readFileSync(path.join(inWork('without'), 'index.html'), 'utf8'), page);
}

async function main() {
  checkFailures();
  const bad = await run('build_online.js', ['--out=' + work]);
  assert.equal(bad.status, 1, 'the command must exit with an error');
  assert.match(bad.output, /^build_online: .*already exists/);
  const badZip = await run('build_release_zip.js', ['--version=nonsense', '--out=' + work]);
  assert.equal(badZip.status, 1);

  // --- The real outputs ---
  const tracked = trackedFiles(root, 'HEAD');
  const tracksOnlineOnly = tracked.includes(LOADER);
  const [online, onlineAgain, zipped, zippedAgain, hidden, sourced] = await Promise.all([
    build('build_online.js', ['--out=' + inWork('online-1')]), build('build_online.js', ['--out=' + inWork('online-2')]),
    build('build_release_zip.js', ['--version=v0.0', '--out=' + inWork('zip-1')]), build('build_release_zip.js', ['--version=v0.0', '--out=' + inWork('zip-2')]),
    tracksOnlineOnly ? build('build_online.js', ['--noindex', '--out=' + inWork('hidden')]) : null,
    tracksOnlineOnly ? build('build_online.js', ['--noindex', '--commit=HEAD', '--development-source=main', '--out=' + inWork('sourced')]) : null
  ]);
  const checksum = output => output.match(/(?<=SHA-256:\s+)[0-9a-f]{64}/g).join();
  assert.equal(checksum(online), checksum(onlineAgain), 'two online builds must be identical');
  assert.equal(checksum(zipped), checksum(zippedAgain), 'two ZIP builds must be identical');

  // Two ZIPs: the one with the walkthrough has the whole list, and the default one has all but it (issue #353).
  const zipped1 = name => readZip(fs.readFileSync(path.join(inWork('zip-1'), name)));
  const offline = zipped1('Amiga_PCB_Workbench_v0.0_with_walkthrough.zip'), plain = zipped1('Amiga_PCB_Workbench_v0.0.zip');
  const committedList = spawnSync('git', ['show', 'HEAD:package-contents.txt'], { cwd: root, encoding: 'utf8' }).stdout;
  const { included } = selectFiles(committedList.split(/\r?\n/).filter(line => line && !line.startsWith('#')), tracked);
  assert.deepEqual([...offline.keys()].sort(), included, 'the ZIP must hold exactly the package list');
  assert.deepEqual([...plain.keys()].sort(), included.filter(file => !file.startsWith('tour-slides/')), 'the default ZIP must leave out the walkthrough, and only that');
  assert.deepEqual([...offline.keys()].filter(isOnlineOnly), []);

  // The "Projects tour" tile (#360) is in a commit dated up to its last day, and not in one dated later.
  const tour = tracked.includes(TOUR_PICTURE) && spawnSync('git', ['show', '-s', '--format=%cs', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim() <= TOUR_LAST_DAY;
  const onlineOnly = tracked.filter(file => /^online-only\/.+\.(?:js|css|jpg|png|svg)$/.test(file) && (tour || file !== TOUR_PICTURE));
  if (tracked.includes(TOUR_PICTURE)) {
    for (const [date, there] of [['2027-03-31T12:00:00Z', true], ['2027-04-01T12:00:00Z', false]]) {
      // A commit of HEAD's files with that date, on no branch.
      const dated = spawnSync('git', ['commit-tree', 'HEAD^{tree}', '-p', 'HEAD', '-m', 'dated'], { cwd: root, encoding: 'utf8', env: { ...process.env, GIT_AUTHOR_NAME: 'test', GIT_AUTHOR_EMAIL: 'test@example.invalid', GIT_COMMITTER_NAME: 'test', GIT_COMMITTER_EMAIL: 'test@example.invalid', GIT_COMMITTER_DATE: date } });
      assert.equal(dated.status, 0, dated.stderr);
      const built = onlineContents(root, dated.stdout.trim());
      assert.equal(built.has(TOUR_PICTURE), there, `${date}: the tile's picture`);
      assert.equal(built.get('index.html').includes('id="projectsTour"'), there, `${date}: the tile`);
    }
  }
  const site = new Map(listFolder(inWork('online-1')).map(file => [file, fs.readFileSync(path.join(inWork('online-1'), file))]));
  const topLevel = Object.entries(TOP_LEVEL).filter(([source]) => tracked.includes(source)).map(([, target]) => target);
  const search = tracked.includes(SEARCH) ? parseSearch(spawnSync('git', ['show', 'HEAD:' + SEARCH], { cwd: root, encoding: 'utf8' }).stdout) : null;
  const show = file => spawnSync('git', ['show', 'HEAD:' + file], { cwd: root, encoding: 'utf8' }).stdout;
  // With a landing page the viewer is at each board's address; without one it is the home page (#268).
  const boards = tracked.includes(LANDING) ? parseRegistry(show(REGISTRY)) : [];
  const homeTags = search ? searchTags(search) : '';
  const siteMap = search && search.publicAddress ? [SITEMAP] : [];
  assert.deepEqual([...site.keys()].sort(), [...included, ...onlineOnly, ...topLevel, ...siteMap, ...boards.map(({ id }) => boardPage(id))].sort(), 'the online output must be the offline files, the online-only files, the top-level files, a page for each board and the sitemap');
  const sitePolicy = onlineOnly.length ? ONLINE_POLICY : POLICY;
  const offlineAgain = file => site.get(file).toString('utf8').replace(policyTag(sitePolicy), POLICY_TAG);
  for (const [file, bytes] of site) assert.ok(bytes.length <= MAX_FILE_BYTES, `${file} is over 25 MiB`);
  const offlineIndex = offline.get('index.html').toString('utf8');
  checkEmptySlot(offlineIndex);
  if (!onlineOnly.length) assert.equal(offlineAgain('index.html'), offlineIndex);
  else if (!boards.length) assert.equal(offlineAgain('index.html').replace(homeTags, ''), fillSlot(offlineIndex), 'only the slot, the policy and the search tags may differ');
  else {
    assert.equal(offlineAgain('index.html').replace(homeTags, ''), fillBoards(fillSlot(show(LANDING)), boards, { tour }), 'the home page is the landing page');
    for (const board of boards) {
      const file = boardPage(board.id), html = offlineAgain(file).replace(/\n<meta name="description" content="[^"]*">/, '').replace(/\n<link rel="canonical" href="[^"]*">/, '');
      assert.equal(html, boardViewer(fillSlot(offlineIndex), board), `${file}: only the title, board, addresses, slot, policy and search tags may differ`);
      if (search && search.publicAddress) assert.ok(site.get(file).includes(`<link rel="canonical" href="${search.publicAddress}board/${board.id}/">`), `${file}: its own main address`);
    }
    // Every address in the pages is relative, so that the site works in a subfolder, and leads to a file.
    for (const file of ['index.html', ...boards.map(({ id }) => boardPage(id))]) {
      for (const [, address] of site.get(file).toString('utf8').replace(/<link rel="canonical"[^>]*>/, '').matchAll(/\s(?:src|href)="([^"#]+)"/g)) {
        if (/^https:/.test(address)) continue;
        const target = path.posix.normalize(path.posix.join(path.posix.dirname(file), address.split('?')[0])).replace(/\/$/, '/index.html').replace(/^\.\/index/, 'index');
        assert.ok(!address.startsWith('/') && site.has(target), `${file} refers to ${address}, which is not in the output`);
      }
    }
  }
  for (const [file, bytes] of offline) {
    if (file === 'index.html') continue;
    if (file.endsWith('.html')) assert.equal(offlineAgain(file), bytes.toString('utf8'), `${file}: only the policy may differ`);
    else assert.ok(bytes.equals(site.get(file)), `${file} must be the same in both outputs`);
  }
  if (siteMap.length) assert.equal(site.get(SITEMAP).toString('utf8'), sitemap(search.publicAddress, boards));
  for (const [file, bytes] of site) if (file.endsWith('.html')) assert.ok(!bytes.includes('noindex'), `${file}: the public site must not ask to be left out`);
  for (const [file, bytes] of offline) if (file.endsWith('.html')) assert.doesNotMatch(bytes.toString('utf8'), /noindex|rel="canonical"|name="description"/, `ZIP: ${file} must have no search engine tags`);

  // --noindex: the same site, but every page asks to be left out and nothing names a main address.
  if (tracksOnlineOnly) {
    assert.match(hidden, /asks to be left out/);
    const copy = new Map(listFolder(inWork('hidden')).map(file => [file, fs.readFileSync(path.join(inWork('hidden'), file))]));
    assert.deepEqual([...copy.keys()].sort(), [...site.keys()].filter(file => file !== SITEMAP).sort(), '--noindex leaves out only the sitemap');
    for (const [file, bytes] of copy) {
      if (!file.endsWith('.html')) { assert.ok(bytes.equals(site.get(file)), `${file} must not depend on --noindex`); continue; }
      const html = bytes.toString('utf8');
      assert.equal(html.split(NO_INDEX_TAG).length, 2, `${file} must ask to be left out once`);
      assert.doesNotMatch(html, /rel="canonical"/, `${file}: no main address with --noindex`);
      checkPolicy(`--noindex: ${file}`, html, sitePolicy);
      assert.equal(html.replace('\n' + NO_INDEX_TAG, ''), site.get(file).toString('utf8').replace(/\n<link rel="canonical" href="[^"]*">/, ''), `${file}: nothing else may differ`);
    }
    // --development-source: one more tag, in the home page and each board's.
    assert.match(sourced, /asks to be left out/);
    const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
    const listsUnreleased = tracked.includes(UNRELEASED);
    assert.deepEqual(listFolder(inWork('sourced')).sort(), [...copy.keys(), ...(listsUnreleased ? [UNRELEASED_PAGE] : [])].sort());
    for (const [file, bytes] of copy) {
      const html = fs.readFileSync(path.join(inWork('sourced'), file));
      if (file === 'index.html' || file.startsWith('board/')) assert.equal(html.toString('utf8').replace('\n' + sourceTag('main', commit), '').replace(/\n<meta name="development-unreleased" content="\d+">/, ''), bytes.toString('utf8'), 'only the source may differ');
      else assert.ok(html.equals(bytes), `${file} must not depend on --development-source`);
    }
  }
  for (const [name, files, policy] of [['ZIP', offline, POLICY], ['online output', site, sitePolicy]]) {
    for (const file of pagesIn([...files.keys()])) checkPolicy(`${name}: ${file}`, files.get(file).toString('utf8'), policy);
  }

  console.log(zipped.trim().split('\n').slice(1).join('\n') + '\n' + online.trim().split('\n').slice(1).join('\n'));
  console.log(`Distributions (#149): ZIP ${offline.size} files, online output ${site.size} files, built twice from HEAD; ${workingPages.length} pages carry the policy`);
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; })
  .finally(() => fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 }));
