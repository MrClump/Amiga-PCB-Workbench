#!/usr/bin/env node
// The release checks of issue #317, on small made-up repositories, ZIPs and sites. No browser and no network.
// Each check accepts what is right and names every problem in what is wrong.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { git } = require('../../scripts/online_build');
const { problemsWith } = require('../../scripts/check_release_commit');
const { differences } = require('../../scripts/check_release_zip');
const { compareFiles, compareZip, samePage, fromFolder } = require('../../scripts/check_public_site');

const root = path.resolve(process.argv[2] || '.');
const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb-release-checks-'));
const map = files => new Map(Object.entries(files).map(([name, text]) => [name, Buffer.from(text)]));

(async () => {
  // --- The release commit ---
  const repository = path.join(work, 'repository');
  const write = (file, text) => { const full = path.join(repository, file); fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, text); };
  const commit = () => {
    git(repository, ['add', '-A']);
    git(repository, ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'x', '--allow-empty']);
    return git(repository, ['rev-parse', 'HEAD']).trim();
  };
  fs.mkdirSync(repository);
  git(repository, ['init', '-q']);
  git(repository, ['config', 'core.autocrlf', 'false']);
  const version = fs.readFileSync(path.join(root, 'js/version.js'), 'utf8').replace(/\r\n/g, '\n');
  const released = version.replace(/const APP_VERSION = \{[^}]*\};/, "const APP_VERSION = { release: '9.9.9', development: false };");
  assert.notEqual(released, version);
  write('js/version.js', version);
  write('js/app.js', 'one');
  write('README.md', 'one');
  const tested = commit();

  write('js/version.js', released);
  write('README.md', 'two');
  write('docs/history/RELEASES.md', 'new');
  write('js/document-readme.js', 'generated');
  write('js/document-changelog.js', 'generated');
  write('assets/readme/new.png', 'picture');
  const good = commit();
  assert.deepEqual(problemsWith(repository, tested, good), []);

  // Chapter 6 of the walkthrough is captured again for a release; its data file must stay data (issue #353).
  write('tour-slides/chapter-6.js', 'window.PCBSlides={"chapter":6};\n');
  const captured = commit();
  write('tour-slides/chapter-6.js', 'window.PCBSlides={"chapter":6,"steps":[]};\n');
  write('tour-slides/chapter-6/001.webp', 'picture');
  const recaptured = commit();
  assert.deepEqual(problemsWith(repository, captured, recaptured), []);
  write('tour-slides/chapter-6.js', 'window.PCBSlides={};alert(1);\n');
  assert.deepEqual(problemsWith(repository, recaptured, commit()), ['tour-slides/chapter-6.js: may only be replaced by captured data']);
  git(repository, ['checkout', '-q', good]);

  write('js/version.js', released + 'alert(1);\n');
  write('js/app.js', 'two');
  write('workers/feedback/feedback.mjs', 'new');
  write('assets/readme/script.js', 'new');
  const bad = problemsWith(repository, tested, commit());
  assert.deepEqual(bad.map(problem => problem.split(':')[0]).sort(), ['assets/readme/script.js', 'js/app.js', 'js/version.js', 'workers/feedback/feedback.mjs']);

  // A rename into an allowed name still removes the file that was there.
  git(repository, ['checkout', '-q', good]);
  git(repository, ['mv', 'js/app.js', 'app.md']);
  assert.deepEqual(problemsWith(repository, good, commit()), ['js/app.js: may not change after manual acceptance']);
  assert.match(problemsWith(repository, bad.length && good, tested).join('\n'), /is not part of the history/);

  // --- The ZIP ---
  const wanted = map({ 'index.html': 'page', 'js/a.js': 'a', 'js/b.js': 'b' });
  assert.deepEqual(differences(wanted, wanted), []);
  assert.deepEqual(differences(map({ 'index.html': 'page', 'js/a.js': 'changed', '../x': 'x' }), wanted),
    ['js/b.js: missing', '../x: should not be there', 'js/a.js: differs from the commit']);

  // --- The website ---
  const page = '<html><body>\n<p>Hello</p>\n</body></html>\n';
  const beacon = '<!-- Cloudflare Pages Analytics --><script defer src=\'https://static.cloudflareinsights.com/beacon.min.js\' data-cf-beacon=\'{"token": "0"}\'></script><!-- Cloudflare Pages Analytics -->';
  assert.ok(samePage(Buffer.from(page.replace('</body>', beacon + '\n</body>')), Buffer.from(page)), 'the analytics script is allowed');
  assert.ok(!samePage(Buffer.from(page.replace('</body>', '<script src="https://example.com/x.js"></script></body>')), Buffer.from(page)), 'another script is not');

  const site = path.join(work, 'site');
  const files = { 'index.html': page, '404.html': page, 'js/a.js': 'a', 'board/x/index.html': page };
  for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(site, name)), { recursive: true }); fs.writeFileSync(path.join(site, name), text); }
  const expected = map({ ...files, _headers: "/*\n  Content-Security-Policy: frame-ancestors 'none'\n" });
  assert.deepEqual(await compareFiles(expected, fromFolder(site)), []);
  fs.writeFileSync(path.join(site, 'js/a.js'), 'old');
  fs.rmSync(path.join(site, 'board/x/index.html'));
  assert.deepEqual(await compareFiles(expected, fromFolder(site)), ['board/x/index.html: the site answered 404', 'js/a.js: differs from the release']);
  // A host that answers a missing address with the home page, and without the header.
  const lenient = async () => ({ status: 200, body: Buffer.from(page), headers: {} });
  assert.deepEqual(await compareFiles(map({ '404.html': page, _headers: "frame-ancestors 'none'" }), lenient),
    ['an address that does not exist is not answered with 404', 'the home page has no frame-ancestors header']);

  // A ZIP made the usual way, read back: pages may differ from the website, other files may not.
  git(repository, ['checkout', '-q', good]);
  write('index.html', 'offline page');
  write('js/a.js', 'a');
  commit();
  const zip = path.join(work, 'x.zip');
  git(repository, ['-c', 'core.autocrlf=false', 'archive', '--format=zip', '-o', zip, 'HEAD', '--', 'index.html', 'js/a.js']);
  assert.deepEqual(compareZip(fs.readFileSync(zip), map({ 'index.html': 'online page', 'js/a.js': 'a' })), []);
  assert.deepEqual(compareZip(fs.readFileSync(zip), map({ 'js/a.js': 'other' })), ["js/a.js: the published ZIP and the release's website differ"]);

  console.log('Release checks (#317): the release commit, ZIP and website checks accept what is right and name what is wrong');
})().catch(error => { console.error(error); process.exitCode = 1; }).finally(() => fs.rmSync(work, { recursive: true, force: true }));
