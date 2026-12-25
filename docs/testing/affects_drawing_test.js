#!/usr/bin/env node
// When CI runs the browser tests again with "Accelerated rendering" off, the svg-* jobs (#232). No browser
// and no network.
// - scripts/affects_drawing.js says no only when every changed file is on its list of safe files.
// - No test the svg-* jobs run, and nothing such a test loads, is on that list.
// - browser-tests.yml asks it for pull requests only, and runs the jobs unless the answer is no.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { affecting, affectsDrawing } = require('../../scripts/affects_drawing');

const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

// --- The choice ---
const drawing = [
  'js/app.js', 'js/canvas-renderer.js', 'js/bootstrap.js', 'js/board-registry.js', 'css/explorer.css', 'index.html',
  'data/a600-rev2a/board.js', 'scripts/build_a500_rev8a.py', 'scripts/connector_contacts.py', 'scripts/online_build.js',
  'docs/provenance/A500_REV8A.7z', 'online-only/online-snow.js', 'scripts/test.js', 'package.json', 'package-lock.json',
  'requirements-build.txt', '.gitattributes', 'scripts/affects_drawing.js', 'docs/testing/ui_helpers.js',
  '.github/workflows/browser-tests.yml', '.github/actions/install-browser/action.yml',
  // Not known, or only like a safe name.
  'new-file', 'js/new.js', 'docs/new.svg', 'docs/testing/new_browser_test.js', 'docs/testing/new_helper.js',
  'data/LICENSE', 'js/version.js.js', 'x/assets/a.png', 'data/licenses/a.js', 'README.md\njs/app.js'
];
const safe = [
  'README.md', 'docs/provenance/LICENCES.md', 'LICENSE', 'licenses/application/NOTICE.txt', 'assets/readme/a500-search.png',
  'docs/history/ARCHIVE_INVENTORY.csv', 'js/version.js', 'js/document-readme.js', 'js/data-quality/data-quality-a600-rev2a.js',
  '.github/workflows/ci.yml', '.github/ISSUE_TEMPLATE/add-board.yml', 'docs/testing/licences_test.js',
  'docs/testing/check_documentation.py', 'docs/testing/issue_60_manual_sheet_walk.js', 'docs/testing/online_snow_browser_test.js'
];
for (const file of drawing) assert.equal(affectsDrawing([file]), true, file + ' must run the svg-* jobs');
for (const file of safe) assert.equal(affectsDrawing([file]), false, file + ' need not run the svg-* jobs');
assert.equal(affectsDrawing(safe), false);
assert.deepEqual(affecting([...safe, 'js/app.js']), ['js/app.js'], 'one file is enough');
assert.equal(affectsDrawing([]), true, 'no files is not an answer to trust');

// The command refuses anything but two commits, and fails, printing no answer, if Git does.
const script = path.join(root, 'scripts/affects_drawing.js');
for (const args of [[], ['HEAD'], ['HEAD', 'HEAD', 'HEAD'], ['--output=x', 'HEAD'], ['HEAD', 'no-such-commit']]) {
  const result = spawnSync(process.execPath, [script, ...args], { cwd: root, encoding: 'utf8' });
  assert.deepEqual([result.status, result.stdout], [1, ''], args.join(' '));
}

// --- The workflow ---
const workflow = read('.github/workflows/browser-tests.yml').split('\n').filter(line => !/^\s*#/.test(line)).join('\n');
const jobs = Object.fromEntries(workflow.slice(workflow.indexOf('\njobs:\n') + 7).split(/^ {2}(?=[\w-]+:$)/m).filter(text => text.trim())
  .map(text => [text.slice(0, text.indexOf(':')), text]));
assert.deepEqual(Object.keys(jobs), ['changes', 'browser', 'svg', 'walk']);
assert.match(workflow, /^ {2}push:\n {4}branches:\n {6}- main\n {2}workflow_dispatch:$/m, 'every push to main runs it');
assert.match(jobs.changes, /^ {4}if: github\.event_name == 'pull_request'$/m);
assert.match(jobs.changes, /^ {10}fetch-depth: 2$/m);
assert.match(jobs.changes, /git rev-parse --verify --quiet 'HEAD\^2'/, 'the checkout must be the merge of the pull request');
assert.match(jobs.changes, /node scripts\/affects_drawing\.js 'HEAD\^1' HEAD >> "\$GITHUB_OUTPUT"/);
// Skipped on main, or failed, the changes job gives no answer, and the svg-* jobs run.
assert.match(jobs.svg, /^ {4}needs: changes$/m);
assert.match(jobs.svg, /^ {4}if: \$\{\{ !cancelled\(\) && needs\.changes\.outputs\.drawing != 'false' \}\}$/m);
for (const name of ['browser', 'walk']) assert.doesNotMatch(jobs[name], /^ {4}(?:needs|if):/m, name + ' always runs');

const parts = text => [...text.matchAll(/- \{ browser: (\w+), part: ([\w-]+), select: '([^']*)' \}/g)].map(([, browser, part, select]) => ({ browser, part, select }));
for (const { part, select } of parts(jobs.browser)) assert.ok(!part.startsWith('svg-') && !select.includes('--drawing'), part + ' belongs in the svg job');
for (const { part, select } of parts(jobs.svg)) assert.ok(part.startsWith('svg-') && select.startsWith('--drawing=svg '), part + ' belongs in the browser job');

// --- The tests the svg-* jobs run ---
const runner = read('scripts/test.js');
const files = new Map([...runner.matchAll(/\{ id: '([\w-]+)', label: .*?file: '(docs\/testing\/\w+\.js)'/g)].map(match => [match[1], match[2]]));
for (const part of [1, 2, 3, 4]) files.set('canvas-' + part, 'docs/testing/canvas_renderer_browser_test.js');
files.delete('canvas-');
const option = (select, name) => { const found = select.match(new RegExp('--' + name + '=(\\S+)')); return found ? found[1].split(',') : null; };
const runBy = (list, browser) => {
  const ids = new Set();
  for (const { select } of list.filter(job => job.browser === browser)) {
    const only = option(select, 'only'), skip = option(select, 'skip') || [];
    for (const id of [...(only || []), ...skip]) assert.ok(files.has(id), 'unknown test ' + id);
    for (const id of only || files.keys()) if (!skip.includes(id)) ids.add(id);
  }
  return [...ids].sort();
};
const used = new Set();
const follow = file => {
  if (used.has(file)) return;
  used.add(file);
  for (const [, name] of read(file).matchAll(/require\('(\.[^']+)'\)/g)) {
    const target = path.posix.join(path.posix.dirname(file), name);
    follow(target.endsWith('.js') ? target : target + '.js');
  }
};
const svgTests = runBy(parts(jobs.svg), 'chromium');
assert.ok(svgTests.length > 10);
for (const browser of ['chromium', 'firefox']) {
  assert.deepEqual(runBy(parts(jobs.browser), browser), [...files.keys()].sort(), browser + ' must run every browser test');
  assert.deepEqual(runBy(parts(jobs.svg), browser), svgTests, 'both browsers run the same tests again');
}
for (const id of svgTests) follow(files.get(id));
assert.deepEqual([...used].filter(file => !affectsDrawing([file])), [], 'a file the svg-* jobs use is on the safe list');

console.log(`Drawing changes (#232): the choice and the workflow's rules hold; the svg-* jobs run ${svgTests.length} of ${files.size} browser tests, from ${used.size} files`);
