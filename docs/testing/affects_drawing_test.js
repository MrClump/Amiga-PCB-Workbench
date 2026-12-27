#!/usr/bin/env node
// Which browser tests a pull request runs (#232 and #248). No browser and no network.
// - scripts/affects_drawing.js skips the svg-* jobs, the tests with "Accelerated rendering" off, only when
//   every changed file is on its list of safe files, and runs them all for the drawing code and for any file
//   it does not know. Other changes get the small set.
// - A changed board, and a changed test, is always tested.
// - No test the svg-* jobs run, and nothing such a test loads, is on the safe list.
// - browser-tests.yml asks it for pull requests only. With no answer, everything runs on every board.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { affecting, choose, registeredBoards, REPRESENTATIVE, SVG_BOARDS, SVG_TESTS, SVG_ALONE, ONE_DRAWING } = require('../../scripts/affects_drawing');
const { browserTests } = require('../../scripts/test');

const root = path.resolve(process.argv[2] || '.');
const read = file => fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');

// --- The choice ---
const boards = registeredBoards();
const svgFor = files => choose(files, boards).svg;
const affectsDrawing = files => svgFor(files) !== 'none';
const full = [
  'js/canvas-renderer.js', 'docs/testing/ui_helpers.js', '.github/workflows/browser-tests.yml', '.github/actions/install-browser/action.yml',
  'scripts/affects_drawing.js', 'package.json', 'package-lock.json', 'requirements-build.txt', '.gitattributes',
  'scripts/connector_contacts.py', 'scripts/source_archive.py',
  // Not known, or only like a known name.
  'new-file', 'docs/new.svg', 'docs/testing/new_helper.js', 'data/LICENSE', 'data/new-board/board.js', 'scripts/build_new_board.py',
  'js/version.js.js', 'js/new/loupe.js', 'x/assets/a.png', 'data/licenses/a.js', 'x/js/loupe.js', 'README.md\njs/loupe.js'
];
const small = [
  'js/loupe.js', 'js/bootstrap.js', 'js/board-registry.js', 'js/new.js', 'css/explorer.css', 'index.html', 'online-only/online-snow.js',
  'scripts/test.js', 'scripts/online_build.js', 'data/a600-rev2a/board.js', 'scripts/build_a500_rev8a.py', 'docs/provenance/A500_REV8A.7z',
  'docs/testing/new_browser_test.js', 'docs/testing/keyboard_browser_test.js'
];
const safe = [
  'README.md', 'docs/provenance/LICENCES.md', 'LICENSE', 'licenses/application/NOTICE.txt', 'assets/readme/a500-search.png',
  'docs/history/ARCHIVE_INVENTORY.csv', 'js/version.js', 'js/document-readme.js', 'js/data-quality/data-quality-a600-rev2a.js',
  '.github/workflows/ci.yml', '.github/ISSUE_TEMPLATE/add-board.yml', 'docs/testing/licences_test.js',
  'docs/testing/check_documentation.py', 'docs/testing/issue_60_manual_sheet_walk.js', 'docs/testing/online_snow_browser_test.js'
];
for (const file of full) assert.equal(svgFor([file]), 'full', file + ' must run every svg-* job');
for (const file of small) assert.equal(svgFor([file]), 'small', file + ' must run the small set');
for (const file of safe) assert.equal(svgFor([file]), 'none', file + ' need not run the svg-* jobs');
assert.equal(svgFor(safe), 'none');
assert.equal(svgFor([...safe, 'js/loupe.js']), 'small', 'one file is enough');
assert.equal(svgFor([...safe, ...small, 'js/canvas-renderer.js']), 'full', 'one file is enough');
assert.deepEqual(affecting([...safe, 'js/loupe.js']), ['js/loupe.js']);
assert.deepEqual([svgFor([]), choose([], boards).boards], ['full', ''], 'no files is not an answer to trust');

// --- The boards and the small set ---
const chosen = files => { const { boards: normal, svgBoards, svgTests } = choose(files, boards); return [normal, svgBoards, svgTests]; };
const inOrder = ids => boards.filter(id => ids.includes(id)).join(',');
for (const id of [...REPRESENTATIVE, ...SVG_BOARDS]) assert.ok(boards.includes(id), 'not registered: ' + id);
assert.deepEqual(chosen(['js/loupe.js']), [inOrder(REPRESENTATIVE), inOrder(SVG_BOARDS), SVG_TESTS.join(',')]);
for (const file of full) assert.equal(chosen([file])[0], '', file + ' must run on every board');
// A changed board joins both lists, with the tests about it, whichever of its files changed.
const boardFiles = {
  'a600-rev2a': ['data/a600-rev2a/adapter.js', 'scripts/build_a600_rev2a.py', 'docs/provenance/A600_REV2A.7z'],
  'a1200-rev1d1': ['data/a1200-rev1d1/board.js', 'docs/provenance/A1200_REV1D1.7z', 'docs/provenance/locator2/a1200-rev-1d1.geometry.json.xz'],
  'cd32-rev4-1': ['data/cd32-rev4-1/board.js', 'scripts/build_cd32_rev4_1.py', 'docs/provenance/locator2/cd32-rev-4-1.geometry.json.xz'],
  'a2000-eatx-r31': ['data/a2000-eatx-r31/board.js', 'scripts/build_a2000_eatx_r31.py', 'docs/provenance/A2000_EATX_R31_SILK_TEXT.json'],
  'reamiga-4000cr': ['data/reamiga-4000cr/board.js', 'scripts/build_reamiga_4000cr.py', 'docs/provenance/REAMIGA_4000CR.zip']
};
for (const [id, changed] of Object.entries(boardFiles)) for (const file of changed) {
  const [normal, svgBoards, svgTests] = chosen([file]);
  assert.deepEqual([normal, svgBoards], [inOrder([...REPRESENTATIVE, id]), inOrder([...SVG_BOARDS, id])], file);
  for (const test of browserTests.filter(test => test.board === id)) assert.ok(svgTests.split(',').includes(test.id), file + ' must run ' + test.id);
}
// A changed test runs in the small set too, and on every board if it goes through them all.
for (const test of browserTests) {
  const { boards: normal, svgTests } = choose([test.file], boards);
  assert.equal(normal === '', Boolean(test.allBoards), test.id);
  if (!ONE_DRAWING.test(test.id) && test.id !== SVG_ALONE) assert.ok(svgTests.split(',').includes(test.id), test.id);
}
assert.ok(!choose(['docs/testing/a4000t_rev4_browser_test.js'], boards).svgTests.split(',').includes(SVG_ALONE), 'it has a job of its own');
// Each all-board test takes --boards=, and each board with a test of its own says which it is.
for (const test of browserTests) {
  assert.ok(!test.board || boards.includes(test.board), test.id);
  assert.equal(/--boards=|list\('boards'/.test(read(test.file)), Boolean(test.allBoards), test.file + ' and allBoards must agree');
}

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
assert.deepEqual(Object.keys(jobs), ['changes', 'browser', 'svg', 'svg-small', 'walk']);
assert.match(workflow, /^ {2}push:\n {4}branches:\n {6}- main\n {2}workflow_dispatch:$/m, 'every push to main runs it');
assert.match(jobs.changes, /^ {4}if: github\.event_name == 'pull_request'$/m);
assert.match(jobs.changes, /^ {10}fetch-depth: 2$/m);
assert.match(jobs.changes, /git rev-parse --verify --quiet 'HEAD\^2'/, 'the checkout must be the merge of the pull request');
assert.match(jobs.changes, /node scripts\/affects_drawing\.js 'HEAD\^1' HEAD >> "\$GITHUB_OUTPUT"/);
for (const name of ['svg', 'boards', 'svg_boards', 'svg_tests']) assert.ok(jobs.changes.includes('\n      ' + name + ': ${{ steps.files.outputs.' + name + ' }}\n'), name);
// Skipped on main, or failed, the changes job gives no answer, and everything runs on every board.
for (const [name, condition] of Object.entries({
  browser: '!cancelled()',
  svg: "!cancelled() && needs.changes.outputs.svg != 'none' && needs.changes.outputs.svg != 'small'",
  'svg-small': "!cancelled() && needs.changes.outputs.svg == 'small'"
})) assert.ok(jobs[name].includes('\n    needs: changes\n    if: ${{ ' + condition + ' }}\n'), name + ' condition');
assert.doesNotMatch(jobs.walk, /^ {4}(?:needs|if):/m, 'walk always runs');
assert.ok(jobs.browser.includes('\n    env:\n      BOARDS: ${{ needs.changes.outputs.boards }}\n'));
assert.ok(jobs['svg-small'].includes('\n    env:\n      BOARDS: ${{ needs.changes.outputs.svg_boards }}\n'));
assert.doesNotMatch(jobs.svg, /BOARDS/, 'the full set always runs on every board');
assert.match(jobs.browser, /node scripts\/test\.js .* --boards="\$BOARDS" \$\{\{ matrix\.select \}\}$/m);
assert.ok(jobs['svg-small'].includes("part: svg-small, select: '--drawing=svg --only=${{ needs.changes.outputs.svg_tests }}' }"));
assert.ok(jobs['svg-small'].includes("part: svg-small-a4000t, select: '--drawing=svg --only=" + SVG_ALONE + "' }"));

const parts = text => [...text.matchAll(/- \{ browser: (\w+), part: ([\w-]+), select: '([^']*)' \}/g)].map(([, browser, part, select]) => ({ browser, part, select }));
for (const { part, select } of parts(jobs.browser)) assert.ok(!part.startsWith('svg-') && !select.includes('--drawing'), part + ' belongs in the svg job');
for (const { part, select } of parts(jobs.svg)) assert.ok(part.startsWith('svg-') && select.startsWith('--drawing=svg '), part + ' belongs in the browser job');

// --- The tests the svg-* jobs run ---
const files = new Map(browserTests.map(test => [test.id, test.file]));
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
assert.deepEqual([...files.keys()].filter(id => !ONE_DRAWING.test(id)).sort(), svgTests, 'the script and the svg job must leave out the same tests');
for (const id of [...SVG_TESTS, SVG_ALONE]) assert.ok(svgTests.includes(id), id);

console.log(`Tests for a pull request (#232, #248): the choice and the workflow's rules hold; the svg-* jobs run ${svgTests.length} of ${files.size} browser tests, from ${used.size} files, and the small set ${SVG_TESTS.length + 1}`);
