'use strict';
// Reads package-contents.txt, the list of files required in the application ZIP (issue #48),
// and matches repository paths against it. Used by scripts/build_release_zip.js and
// docs/testing/package_contents_test.js, so the build and the check agree on what is included.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const LIST_FILE = 'package-contents.txt';

// Returns the list's entries, without comments and blank lines.
function parseList(text) {
  return text.split(/\r?\n/).map(line => line.trim()).filter(line => line && !line.startsWith('#'));
}

function readList(root) {
  return parseList(fs.readFileSync(path.join(root, LIST_FILE), 'utf8'));
}

// Turns one entry into a test for a forward-slash repository path.
// "dir/" matches everything under dir; "*" matches any characters except "/"; anything else is exact.
function entryMatcher(entry) {
  if (entry.endsWith('/')) return file => file.startsWith(entry);
  if (entry.includes('*')) {
    const pattern = new RegExp('^' + entry.split('*').map(part => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('[^/]*') + '$');
    return file => pattern.test(file);
  }
  return file => file === entry;
}

// Returns { included, unmatchedEntries }: the files the list selects, in the given order,
// and any entries that select nothing.
function selectFiles(entries, files) {
  const matchers = entries.map(entry => ({ entry, test: entryMatcher(entry), used: false }));
  const included = files.filter(file => {
    let hit = false;
    for (const matcher of matchers) if (matcher.test(file)) { matcher.used = true; hit = true; }
    return hit;
  });
  return { included, unmatchedEntries: matchers.filter(matcher => !matcher.used).map(matcher => matcher.entry) };
}

// Repository files as forward-slash paths. With a commit: the files tracked at that commit.
// Without one: the working tree's files that Git tracks or would track (not ignored), so a
// new file is checked before it is committed.
function trackedFiles(root, commit) {
  const args = commit ? ['ls-tree', '-r', '-z', '--name-only', commit] : ['ls-files', '-z', '--cached', '--others', '--exclude-standard'];
  const result = spawnSync('git', args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (result.error || result.status !== 0) {
    throw new Error('git ' + args.join(' ') + ' failed: ' + (result.stderr || (result.error && result.error.message) || '').trim());
  }
  const files = [...new Set(result.stdout.split('\0').filter(Boolean))].sort();
  return commit ? files : files.filter(file => fs.existsSync(path.join(root, file)));
}

module.exports = { LIST_FILE, parseList, readList, entryMatcher, selectFiles, trackedFiles };
