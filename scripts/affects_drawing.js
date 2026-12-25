#!/usr/bin/env node
'use strict';
// Decides whether a pull request's browser tests must run again with "Accelerated rendering" off, the
// svg-* jobs of .github/workflows/browser-tests.yml (issue #232).
//
//   node scripts/affects_drawing.js <from> <to>
//
// It lists the files that differ between two commits and prints one line for the workflow's outputs:
// drawing=false if every one of them is known not to affect how a board is drawn, otherwise drawing=true.
// The files that decided it go to standard error. The workflow uses it for pull requests only: every
// push to main runs all the tests.

const { spawnSync } = require('node:child_process');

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
  /^scripts\/(?:build_documents|build_favicons|capture_readme_screenshots|check_public_release|choose_development_source|audit_locator2|check_connectivity|connectivity_ab_report|connectivity_before_view)\.(?:js|py)$/,
  // Tests that are not browser tests, old reports, and the browser tests that the svg-* jobs leave out.
  /^docs\/testing\/historical\//,
  /^docs\/testing\/[^/]+(?:\.py|\.json|\.txt|_manual_sheet_walk\.js|(?<!_browser)_test\.js|_regression_harness\.js)$/,
  /^docs\/testing\/(?:canvas_renderer|accelerated_rendering|opposite_overlay|storage_regression|environment|online_snow)_browser_test\.js$/
];

const affecting = files => files.filter(file => !SAFE.some(pattern => pattern.test(file)));
// No files at all is not an answer to trust, so it runs the tests.
const affectsDrawing = files => !files.length || affecting(files).length > 0;

// A renamed file is listed under both names, and -z leaves unusual names as they are.
function changedFiles(from, to) {
  const result = spawnSync('git', ['diff', '--name-only', '--no-renames', '-z', from, to, '--'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) throw new Error('git diff failed: ' + String(result.stderr || (result.error && result.error.message) || '').trim());
  return result.stdout.split('\0').filter(Boolean);
}

module.exports = { affecting, affectsDrawing };

if (require.main === module) {
  try {
    const commits = process.argv.slice(2);
    if (commits.length !== 2 || commits.some(commit => !/^[\w][\w./^~-]*$/.test(commit))) throw new Error('use <from> <to>, two commits');
    const files = changedFiles(...commits), found = affecting(files);
    // JSON.stringify keeps a line break in a file's name from starting a line of its own in the log.
    for (const file of found.slice(0, 20)) process.stderr.write('Can affect drawing: ' + JSON.stringify(file) + '\n');
    if (found.length > 20) process.stderr.write('and ' + (found.length - 20) + ' more\n');
    process.stderr.write(files.length + ' changed file(s), ' + found.length + ' that can affect drawing\n');
    process.stdout.write('drawing=' + affectsDrawing(files) + '\n');
  } catch (error) {
    process.stderr.write(error.message + '\n');
    process.exit(1);
  }
}
