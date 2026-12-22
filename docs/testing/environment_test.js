#!/usr/bin/env node
// Online/offline environment and online-only code layout (#148). Static; no browser.
// - js/site-config.js and js/environment.js, run in a Node VM, give ONLINE only for an approved
//   http(s) origin, and OFFLINE for everything else, including anything uncertain.
// - There is one origin list and one flag: no other script or page names an approved origin, and
//   the detection consults nothing but the origin and that list.
// - Nothing in the core refers to online-only/, and the offline ZIP takes nothing from it.
// - Every script in online-only/ follows the naming, comment and flag-check conventions. If the
//   folder has been removed, as someone hosting their own copy may do, those checks are skipped.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { readList, selectFiles, trackedFiles } = require('../../scripts/package_contents');

const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const scriptsIn = folder => fs.readdirSync(path.join(root, folder), { recursive: true })
  .map(name => folder + '/' + name.replace(/\\/g, '/')).filter(file => file.endsWith('.js'));
const CONFIG = read('js/site-config.js');
const ENVIRONMENT = read('js/environment.js');

// Runs the two scripts as a page would. `config` replaces the source of js/site-config.js.
function start(window, config = CONFIG) {
  const context = vm.createContext({ window });
  if (config !== null) vm.runInContext(config, context, { filename: 'js/site-config.js' });
  vm.runInContext(ENVIRONMENT, context, { filename: 'js/environment.js' });
  return context;
}
const at = origin => ({ origin, location: { origin } });
const flagAt = (origin, config) => start(at(origin), config).window.PCB_ENVIRONMENT;

// --- The approved origins. Checked here only; every other test reads the configuration file. ---
const approved = [...start(at('null')).window.PCB_SITE_CONFIG.approvedOnlineOrigins];
assert.deepEqual(approved, ['https://amigapcbworkbench.app', 'https://dev.amigapcbworkbench.app'],
  'The approved origins differ from the project\'s two. If you host your own copy and changed js/site-config.js, update this line to match.');

// --- The development site is one of them, or there is none. Only online-only code uses it (#150). ---
const { developmentOrigin } = start(at('null')).window.PCB_SITE_CONFIG;
assert.ok(developmentOrigin === null || approved.includes(developmentOrigin), 'developmentOrigin must be null or one of approvedOnlineOrigins');

// --- The same for the site whose host adds analytics (#151). ---
const { webAnalyticsOrigin } = start(at('null')).window.PCB_SITE_CONFIG;
assert.ok(webAnalyticsOrigin === null || approved.includes(webAnalyticsOrigin), 'webAnalyticsOrigin must be null or one of approvedOnlineOrigins');
assert.ok(webAnalyticsOrigin === null || webAnalyticsOrigin !== developmentOrigin, 'the development site has no analytics');

// --- ONLINE ---
for (const origin of approved) assert.equal(flagAt(origin), 'ONLINE', origin);

// --- OFFLINE ---
for (const origin of approved) {
  const { host } = new URL(origin);
  for (const other of [`http://${host}`, `https://www.${host}`, `https://${host}:8443`, `https://${host}.`,
    `https://${host}.example.com`, `https://not-${host}`, `${origin}/`]) {
    assert.equal(flagAt(other), 'OFFLINE', other);
  }
}
for (const origin of ['https://amiga-pcb-workbench.pages.dev', 'https://mrclump.github.io', 'http://localhost',
  'http://localhost:8000', 'http://127.0.0.1:8000', 'file://', 'null', null, undefined, '']) {
  assert.equal(flagAt(origin), 'OFFLINE', String(origin));
}

// --- Uncertain detection ---
const [first] = approved;
assert.equal(start({ origin: first }).window.PCB_ENVIRONMENT, 'OFFLINE', 'no location');
assert.equal(start({ origin: first, get location() { throw new Error('blocked'); } }).window.PCB_ENVIRONMENT, 'OFFLINE', 'location throws');
assert.equal(start({ origin: 'null', location: { origin: first } }).window.PCB_ENVIRONMENT, 'OFFLINE', 'sandboxed frame');
assert.equal(start({ location: { origin: first } }).window.PCB_ENVIRONMENT, 'OFFLINE', 'no window.origin');
const configured = list => `window.PCB_SITE_CONFIG = { approvedOnlineOrigins: ${list} };`;
assert.equal(flagAt(first, null), 'OFFLINE', 'configuration missing');
assert.equal(flagAt(first, 'window.PCB_SITE_CONFIG = {};'), 'OFFLINE', 'list missing');
assert.equal(flagAt(first, configured(`'${first}'`)), 'OFFLINE', 'a string is not a list');
for (const origin of ['file://', 'null']) {
  assert.equal(flagAt(origin, configured(`['${origin}']`)), 'OFFLINE', `${origin} is OFFLINE even if a list names it`);
}
assert.equal(flagAt('https://own.example', configured("['https://own.example']")), 'ONLINE', 'a self-hoster\'s own list');

// --- The flag and the list cannot be changed ---
for (const origin of [first, 'http://localhost']) {
  const context = start(at(origin));
  const before = context.window.PCB_ENVIRONMENT;
  const flag = Object.getOwnPropertyDescriptor(context.window, 'PCB_ENVIRONMENT');
  assert.equal(flag.writable, false);
  assert.equal(flag.configurable, false);
  assert.ok(Object.isFrozen(context.window.PCB_SITE_CONFIG));
  assert.ok(Object.isFrozen(context.window.PCB_SITE_CONFIG.approvedOnlineOrigins));
  assert.equal(context.window.PCB_ENVIRONMENT, before);
}

// --- One list, one flag ---
const tracked = trackedFiles(root);
const hasOnlineOnly = fs.existsSync(path.join(root, 'online-only'));
const onlineScripts = hasOnlineOnly ? scriptsIn('online-only') : [];
// The README and changelog as the app shows them (issue #164) are text, which may name the website and
// online-only files. docs/testing/documents_test.js checks that they hold only the converted files.
const documentText = ['js/document-readme.js', 'js/document-changelog.js'];
const coreScripts = scriptsIn('js').filter(file => !documentText.includes(file));
const pages = fs.readdirSync(root).filter(name => name.endsWith('.html'));
for (const file of [...coreScripts, ...onlineScripts, ...pages].filter(file => file !== 'js/site-config.js')) {
  const source = read(file);
  for (const origin of approved) assert.ok(!source.includes(origin), `${file} names ${origin}; the list belongs in js/site-config.js only`);
}
const forbidden = ENVIRONMENT.match(/storage|cookie|indexedDB|\bsearch\b|\bhash\b|\bhref\b|\bname\b|\bfetch\b|XMLHttpRequest|sendBeacon/i);
assert.equal(forbidden, null, `js/environment.js must consult only the origin and the list, but mentions "${forbidden?.[0]}"`);

// --- The core does not depend on online-only files, and the offline ZIP leaves them out ---
for (const file of coreScripts) {
  assert.ok(!read(file).includes('online-only'), `${file} mentions online-only; the core must not depend on it`);
  if (file !== 'js/site-config.js') assert.doesNotMatch(read(file), /developmentOrigin|webAnalyticsOrigin/, `${file} uses a setting that is for online-only code`);
}
for (const page of pages) {
  assert.doesNotMatch(read(page), /<script\b[^>]*\bsrc\s*=\s*["'][^"']*online-only/i, `${page} loads an online-only script; only the online build (#149) adds one`);
}
const { included } = selectFiles(readList(root), [...new Set([...tracked, ...onlineScripts, 'online-only/online-probe.js'])]);
assert.deepEqual(included.filter(file => file.startsWith('online-only/')), [], 'package-contents.txt must not select online-only files');

// --- Script order: configuration, environment, then everything else ---
const order = [...read('index.html').matchAll(/<script\b[^>]*>/gi)].map(match => match[0].match(/\bsrc="([^"]+)"/)?.[1]);
assert.deepEqual(order.slice(0, 2), ['js/site-config.js', 'js/environment.js'], 'index.html must load the configuration and then the environment before any other script');

// --- Online-only conventions ---
if (!hasOnlineOnly) {
  console.log('Environment (#148): no online-only folder, so its convention checks are skipped');
} else {
  for (const file of onlineScripts) {
    const source = read(file);
    assert.ok(path.posix.basename(file).startsWith('online-'), `${file}: the file name must start "online-"`);
    assert.match(source, /^\/\/ ONLINE-ONLY\b/, `${file}: the first line must be a comment starting ONLINE-ONLY`);
    const code = source.replace(/^\s*\/\/.*$/gm, '');
    assert.match(code, /^\s*\(function \(\) \{\s*'use strict';\s*if \(window\.PCB_ENVIRONMENT !== 'ONLINE'\) return;/,
      `${file}: it must be one function that begins with the flag check`);
  }
  // The loader lists every other script in the folder, and nothing else.
  const listed = read('online-only/online-loader.js').match(/ONLINE_ONLY_SCRIPTS = \[([^\]]*)\];/)[1].match(/'[^']+'/g) || [];
  assert.deepEqual(listed.map(entry => entry.slice(1, -1)).sort(), onlineScripts.filter(file => file !== 'online-only/online-loader.js').sort(),
    'ONLINE_ONLY_SCRIPTS in the loader must name every other script in online-only/');
}
console.log(`Environment (#148): ${approved.length} approved origins; ${onlineScripts.length} online-only script(s) follow the conventions`);
