#!/usr/bin/env node
// The offline ZIP and the online output (#149). No browser.
// - Builds both from HEAD, twice, with the real commands, and inspects what they wrote: the ZIP
//   holds the package list and nothing website-only; the online output is the same files plus the
//   scripts in online-only/ and its not-found page (#151). Only the pages differ: the online policy, and
//   in index.html the filled slot. The two builds are identical.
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
const { spawn, spawnSync } = require('node:child_process');
const { readList, selectFiles, trackedFiles } = require('../../scripts/package_contents');
const { SLOT, LOADER, LOADER_TAG, NOT_FOUND_SOURCE, NOT_FOUND, MAX_FILE_BYTES, checkEmptySlot, fillSlot, isOnlineOnly, listFolder, readZip } = require('../../scripts/online_build');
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
assert.ok(workingPages.length >= 6, 'index.html and the data-quality pages');
for (const file of workingPages) checkPolicy(file, fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n'));
assert.doesNotMatch(POLICY, /https?:|\*|\/\//, 'the policy must name no external address');
if (fs.existsSync(path.join(root, NOT_FOUND_SOURCE))) {
  const html = fs.readFileSync(path.join(root, NOT_FOUND_SOURCE), 'utf8').replace(/\r\n/g, '\n');
  checkPolicy(NOT_FOUND_SOURCE, html);
  assert.deepEqual([...html.matchAll(/\b(?:src|href)="([^"]*)"/g)].map(match => match[1]), ['/assets/amiga-pcb-workbench-banner.svg', '/'], 'the not-found page can appear at any depth, so its addresses must start at the top of the site');
  assert.ok(trackedFiles(root).includes('assets/amiga-pcb-workbench-banner.svg'), 'the logo on the not-found page exists');
}

// --- Failures, on synthetic repositories ---
let repositories = 0;
function repository(changes = {}) {
  const folder = inWork('repository-' + ++repositories);
  const files = {
    'package-contents.txt': 'index.html\njs/\n', 'index.html': page, 'js/app.js': '// app\n', 'notes.md': 'not packaged',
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

  // A file of exactly the limit is allowed, and a good repository builds.
  const good = repository({ 'js/large.js': 'x'.repeat(1000) });
  buildOnline({ root: good, out: inWork('good'), limit: 1000 });
  assert.deepEqual(listFolder(inWork('good')).sort(), ['index.html', 'js/app.js', 'js/large.js', LOADER].sort());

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
  const [online, onlineAgain, zipped, zippedAgain] = await Promise.all([
    build('build_online.js', ['--out=' + inWork('online-1')]), build('build_online.js', ['--out=' + inWork('online-2')]),
    build('build_release_zip.js', ['--version=v0.0', '--out=' + inWork('zip-1')]), build('build_release_zip.js', ['--version=v0.0', '--out=' + inWork('zip-2')])
  ]);
  const checksum = output => output.match(/SHA-256:\s+([0-9a-f]{64})/)[1];
  assert.equal(checksum(online), checksum(onlineAgain), 'two online builds must be identical');
  assert.equal(checksum(zipped), checksum(zippedAgain), 'two ZIP builds must be identical');

  const offline = readZip(fs.readFileSync(path.join(inWork('zip-1'), 'Amiga_PCB_Workbench_v0.0.zip')));
  const tracked = trackedFiles(root, 'HEAD');
  const committedList = spawnSync('git', ['show', 'HEAD:package-contents.txt'], { cwd: root, encoding: 'utf8' }).stdout;
  const { included } = selectFiles(committedList.split(/\r?\n/).filter(line => line && !line.startsWith('#')), tracked);
  assert.deepEqual([...offline.keys()].sort(), included, 'the ZIP must hold exactly the package list');
  assert.deepEqual([...offline.keys()].filter(isOnlineOnly), []);

  const onlineOnly = tracked.filter(file => file.startsWith('online-only/') && file.endsWith('.js'));
  const site = new Map(listFolder(inWork('online-1')).map(file => [file, fs.readFileSync(path.join(inWork('online-1'), file))]));
  const notFound = tracked.includes(NOT_FOUND_SOURCE) ? [NOT_FOUND] : [];
  assert.deepEqual([...site.keys()].sort(), [...included, ...onlineOnly, ...notFound].sort(), 'the online output must be the offline files, the online-only scripts and the not-found page');
  const sitePolicy = onlineOnly.length ? ONLINE_POLICY : POLICY;
  const offlineAgain = file => site.get(file).toString('utf8').replace(policyTag(sitePolicy), POLICY_TAG);
  for (const [file, bytes] of site) assert.ok(bytes.length <= MAX_FILE_BYTES, `${file} is over 25 MiB`);
  const offlineIndex = offline.get('index.html').toString('utf8'), onlineIndex = offlineAgain('index.html');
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
  for (const [name, files, policy] of [['ZIP', offline, POLICY], ['online output', site, sitePolicy]]) {
    for (const file of pagesIn([...files.keys()])) checkPolicy(`${name}: ${file}`, files.get(file).toString('utf8'), policy);
  }

  console.log(zipped.trim().split('\n').slice(1).join('\n') + '\n' + online.trim().split('\n').slice(1).join('\n'));
  console.log(`Distributions (#149): ZIP ${offline.size} files, online output ${site.size} files, built twice from HEAD; ${workingPages.length} pages carry the policy`);
}

main().catch(error => { console.error(error.stack || error); process.exitCode = 1; })
  .finally(() => fs.rmSync(work, { recursive: true, force: true, maxRetries: 5 }));
