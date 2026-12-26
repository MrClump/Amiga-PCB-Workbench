#!/usr/bin/env node
'use strict';
// Decides which browser tests a pull request runs, for .github/workflows/browser-tests.yml (issues #232 and #248).
//
//   node scripts/affects_drawing.js <from> <to>
//
// It lists the files that differ between two commits and prints four lines for the workflow's outputs:
//   svg=         the svg-* jobs, the board tests again with "Accelerated rendering" off: none if no file can
//                affect how a board is drawn, small for most changes, full for the drawing code and for
//                any file not known here.
//   boards=      the boards for the tests that go through every board. Empty means all of them.
//   svg_boards=  the same for the small set of svg-* tests.
//   svg_tests=   that small set, without the Amiga 4000T's test, which has a job of its own.
// The reasons go to standard error. The workflow uses it for pull requests only: every push to main, and
// every run started by hand, runs all the tests on all the boards.

const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { browserTests } = require('./test');

// The files that cannot affect drawing. Anything not listed counts as able to, so a new kind of file runs
// the tests until someone adds it here. Before adding one, check that no board, no drawing code and no
// test the svg-* jobs run uses it; docs/testing/affects_drawing_test.js checks the tests.
const SAFE = [
  /\.md$/,
  /^(?:LICENSE|CNAME|\.gitignore)$/,
  /^licenses\//,
  /^assets\//, // the icons and the README's pictures
  /^deploy\//,
  /^docs\/(?:audits|history|screenshots)\//,
  /^\.github\/(?:ISSUE_TEMPLATE\/|dependabot\.yml$|workflows\/(?!browser-tests\.yml$))/,
  // Text the app shows, not the board.
  /^js\/(?:version|document-readme|document-changelog)\.js$/,
  /^js\/data-quality\//,
  // Scripts that make or check none of the files the tests open.
  /^scripts\/(?:build_documents|build_favicons|capture_readme_screenshots|capture_board_pictures|capture_feature_pictures|check_public_release|choose_development_source|nightly_report|audit_locator2|check_connectivity|connectivity_ab_report|connectivity_before_view)\.(?:js|py)$/,
  // Tests that are not browser tests, old reports, and the browser tests that the svg-* jobs leave out.
  /^docs\/testing\/historical\//,
  /^docs\/testing\/[^/]+(?:\.py|\.json|\.txt|_manual_sheet_walk\.js|(?<!_browser)_test\.js|_regression_harness\.js)$/,
  /^docs\/testing\/(?:canvas_renderer|accelerated_rendering|opposite_overlay|storage_regression|environment|online_snow)_browser_test\.js$/
];

// Files that can affect how a board is drawn, but are not the drawing code. A small set of svg-* tests covers
// them on a pull request, and main runs the rest after the merge.
const SMALL = [
  /^js\/(?!canvas-renderer\.js$)[\w-]+\.js$/,
  /^css\/explorer\.css$/,
  /^index\.html$/,
  /^online-only\//,
  /^scripts\/(?:test|online_build|build_online|build_release_zip|package_contents)\.js$/, // test.js lists every new check
  /^package-contents\.txt$/,
  /^docs\/testing\/\w+_browser_test\.js$/
];
// The owner's choice (issue #248): an ordinary board, one with inner layers, and one shown turned.
const REPRESENTATIVE = ['a500-rev8a', 'a4000t-rev4', 'a4000d-rev2'];
// The Amiga 4000T is slow to draw as SVG. Its own test covers it, so the others leave it out.
const SVG_BOARDS = ['a500-rev8a', 'a4000d-rev2'];
// Selecting, changing side and zooming. Falling back from Canvas is in the normal jobs.
const SVG_TESTS = ['a500', 'mirror', 'limits', 'zoom-selection'];
const SVG_ALONE = 'a4000t';
// Tests that the svg-* jobs never run, because --drawing= does not affect them.
const ONE_DRAWING = /^(?:canvas-\d|rendering|overlay|storage|environment|online-snow)$/;

const plain = text => text.toLowerCase().replace(/[^a-z0-9]/g, '');
// The board whose data, source archive or builder a file is, or null.
function boardOf(file, boards) {
  const found = /^(?:data\/([^/]+)\/|scripts\/build_(\w+)\.py$|docs\/provenance\/(?:locator2\/)?([^/]+)$)/.exec(file);
  if (!found) return null;
  if (found[1]) return boards.includes(found[1]) ? found[1] : null;
  return boards.find(id => plain(found[2] || found[3]).startsWith(plain(id))) || null;
}

const affecting = files => files.filter(file => !SAFE.some(pattern => pattern.test(file)));

function choose(files, boards) {
  const reasons = [], found = affecting(files), changed = new Set(), tests = new Set(SVG_TESTS);
  // No files at all is not an answer to trust, so it runs everything.
  let svg = !files.length ? 'full' : found.length ? 'small' : 'none', every = !files.length;
  for (const file of found) {
    const board = boardOf(file, boards);
    if (board) changed.add(board);
    else if (!SMALL.some(pattern => pattern.test(file))) { svg = 'full'; reasons.push('Everything, because of ' + JSON.stringify(file)); }
  }
  for (const test of browserTests) {
    const edited = files.includes(test.file);
    // A changed test that goes through every board is tried on all of them.
    if (edited && test.allBoards) { every = true; reasons.push('Every board, because of ' + JSON.stringify(test.file)); }
    if ((edited || changed.has(test.board)) && !ONE_DRAWING.test(test.id)) tests.add(test.id);
  }
  tests.delete(SVG_ALONE);
  if (svg === 'full') every = true;
  const list = chosen => boards.filter(id => chosen.includes(id) || changed.has(id)).join(',');
  return { svg, boards: every ? '' : list(REPRESENTATIVE), svgBoards: list(SVG_BOARDS), svgTests: [...tests].join(','), reasons };
}

function registeredBoards() {
  global.window = {};
  require(path.resolve(__dirname, '../js/board-registry.js'));
  return window.PCB_BOARD_REGISTRY.map(board => board.id);
}

// A renamed file is listed under both names, and -z leaves unusual names as they are.
function changedFiles(from, to) {
  const result = spawnSync('git', ['diff', '--name-only', '--no-renames', '-z', from, to, '--'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error('git diff failed: ' + String(result.stderr || (result.error && result.error.message) || '').trim());
  return result.stdout.split('\0').filter(Boolean);
}

module.exports = { affecting, choose, registeredBoards, REPRESENTATIVE, SVG_BOARDS, SVG_TESTS, SVG_ALONE, ONE_DRAWING };

if (require.main === module) {
  try {
    const commits = process.argv.slice(2);
    if (commits.length !== 2 || commits.some(commit => !/^[\w][\w./^~-]*$/.test(commit))) throw new Error('use <from> <to>, two commits');
    const files = changedFiles(...commits), choice = choose(files, registeredBoards());
    // JSON.stringify, above, keeps a line break in a file's name from starting a line of its own in the log.
    for (const reason of choice.reasons.slice(0, 20)) process.stderr.write(reason + '\n');
    process.stderr.write(files.length + ' changed file(s), ' + affecting(files).length + ' that can affect drawing\n');
    // Only names from the lists in the repository are printed, never a changed file's name.
    process.stdout.write('svg=' + choice.svg + '\nboards=' + choice.boards + '\nsvg_boards=' + choice.svgBoards + '\nsvg_tests=' + choice.svgTests + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exit(1);
  }
}
