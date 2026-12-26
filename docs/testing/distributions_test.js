#!/usr/bin/env node
// The offline ZIP and the online output (#149). No browser.
// - Builds both from HEAD, twice, with the real commands, and inspects what they wrote: the ZIP
//   holds the package list and nothing website-only; the online output is the same files plus the
//   scripts in online-only/, its not-found page (#151), host headers and a sitemap (#182). Only the pages
//   differ: the online policy, and in index.html the filled slot, description and canonical address.
//   With --noindex every page asks to be left out of search results, and nothing names a main address. The two builds are identical.
//   --development-source adds one tag to the home page, and is refused without --noindex (#206).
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
const { SLOT, LOADER, LOADER_TAG, NOT_FOUND_SOURCE, NOT_FOUND, TOP_LEVEL, SEARCH, SITEMAP, NO_INDEX_TAG, sourceTag, parseSearch, searchTags, sitemap, MAX_FILE_BYTES, checkEmptySlot, fillSlot, isOnlineOnly, listFolder, readZip } = require('../../scripts/online_build');
const { buildOnline } = require('../../scripts/build_online');
const { buildReleaseZip } = require('../../scripts/build_release_zip');

// Approved by the owner on 22 December 2026 (#149). Any change to it needs the owner's approval.
const POLICY = "default-src 'none'; script-src 'self'; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; base-uri 'none'; form-action 'none'";
// Approved by the owner on 22 December 2026 (#151), for the website only: the same, plus Cloudflare Web Analytics.
const ONLINE_POLICY = "default-src 'none'; script-src 'self' https://static.cloudflareinsights.com; style-src 'self'; style-src-attr 'unsafe-inline'; img-src 'self'; connect-src 'self' https://cloudflareinsights.com; base-uri 'none'; form-action 'none'";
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
// --- What the development site was made from (#206) ---
const someCommit = '0123456789'.repeat(4);
assert.equal(sourceTag('pull request #7, branch fix/a', someCommit), '<meta name="development-source" content="pull request #7, branch fix/a, commit 0123456">');
assert.equal(sourceTag('"><script>&', someCommit), '<meta name="development-source" content="&quot;&gt;&lt;script&gt;&amp;, commit 0123456">');
for (const source of ['', ' ', 'a\nb', 'a\u0000', 'x'.repeat(301), null]) assert.throws(() => sourceTag(source, someCommit), /one line of up to 300 characters/);
const headersFile = path.join(root, 'online-only/_headers');
if (fs.existsSync(headersFile)) {
  const rules = fs.readFileSync(headersFile, 'utf8').split(/\r?\n/).filter(line => line && !line.startsWith('#'));
  assert.deepEqual(rules, ['https://:project.pages.dev/*', '  X-Robots-Tag: noindex', 'https://:version.:project.pages.dev/*', '  X-Robots-Tag: noindex'],
    'only pages.dev addresses may be kept out of search results; a rule for the public address would remove the site');
}
const workflow = name => fs.readFileSync(path.join(root, '.github/workflows', name), 'utf8');
assert.match(workflow('deploy-development-site.yml'), /build_online\.js --noindex --commit="\$COMMIT" --development-source="\$SOURCE" /, 'the development site must stay out of search results');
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
  const checksum = output => output.match(/SHA-256:\s+([0-9a-f]{64})/)[1];
  assert.equal(checksum(online), checksum(onlineAgain), 'two online builds must be identical');
  assert.equal(checksum(zipped), checksum(zippedAgain), 'two ZIP builds must be identical');

  const offline = readZip(fs.readFileSync(path.join(inWork('zip-1'), 'Amiga_PCB_Workbench_v0.0.zip')));
  const committedList = spawnSync('git', ['show', 'HEAD:package-contents.txt'], { cwd: root, encoding: 'utf8' }).stdout;
  const { included } = selectFiles(committedList.split(/\r?\n/).filter(line => line && !line.startsWith('#')), tracked);
  assert.deepEqual([...offline.keys()].sort(), included, 'the ZIP must hold exactly the package list');
  assert.deepEqual([...offline.keys()].filter(isOnlineOnly), []);

  const onlineOnly = tracked.filter(file => file.startsWith('online-only/') && file.endsWith('.js'));
  const site = new Map(listFolder(inWork('online-1')).map(file => [file, fs.readFileSync(path.join(inWork('online-1'), file))]));
  const topLevel = Object.entries(TOP_LEVEL).filter(([source]) => tracked.includes(source)).map(([, target]) => target);
  const search = tracked.includes(SEARCH) ? parseSearch(spawnSync('git', ['show', 'HEAD:' + SEARCH], { cwd: root, encoding: 'utf8' }).stdout) : null;
  const siteMap = search && search.publicAddress ? [SITEMAP] : [];
  assert.deepEqual([...site.keys()].sort(), [...included, ...onlineOnly, ...topLevel, ...siteMap].sort(), 'the online output must be the offline files, the online-only scripts, the top-level files and the sitemap');
  const sitePolicy = onlineOnly.length ? ONLINE_POLICY : POLICY;
  const offlineAgain = file => site.get(file).toString('utf8').replace(policyTag(sitePolicy), POLICY_TAG);
  for (const [file, bytes] of site) assert.ok(bytes.length <= MAX_FILE_BYTES, `${file} is over 25 MiB`);
  const offlineIndex = offline.get('index.html').toString('utf8'), onlineIndex = offlineAgain('index.html').replace(search ? searchTags(search) : '', '');
  checkEmptySlot(offlineIndex);
  if (onlineOnly.length) {
    assert.equal(onlineIndex.split(LOADER_TAG).length, 2, 'the online index.html must load the loader once');
    assert.ok(!onlineIndex.includes(SLOT));
    assert.equal(onlineIndex.replace(LOADER_TAG, SLOT), offlineIndex, 'only the slot and the policy may differ');
  } else assert.equal(onlineIndex, offlineIndex);
  for (const [file, bytes] of offline) {
    if (file === 'index.html') continue;
    if (file.endsWith('.html')) assert.equal(offlineAgain(file), bytes.toString('utf8'), `${file}: only the policy may differ`);
    else assert.ok(bytes.equals(site.get(file)), `${file} must be the same in both outputs`);
  }
  if (siteMap.length) assert.equal(site.get(SITEMAP).toString('utf8'), sitemap(search.publicAddress));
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
      const canonical = file === 'index.html' && search && search.publicAddress ? `\n<link rel="canonical" href="${search.publicAddress}">` : '';
      assert.equal(html.replace('\n' + NO_INDEX_TAG, ''), site.get(file).toString('utf8').replace(canonical, ''), `${file}: nothing else may differ`);
    }
    // --development-source: one more tag in the home page.
    assert.match(sourced, /asks to be left out/);
    const commit = spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim();
    assert.deepEqual(listFolder(inWork('sourced')).sort(), [...copy.keys()].sort());
    for (const [file, bytes] of copy) {
      const html = fs.readFileSync(path.join(inWork('sourced'), file));
      if (file === 'index.html') assert.equal(html.toString('utf8').replace('\n' + sourceTag('main', commit), ''), bytes.toString('utf8'), 'only the source may differ');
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
