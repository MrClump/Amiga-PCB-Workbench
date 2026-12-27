#!/usr/bin/env node
'use strict';
// Builds the online (website) version of the application into a new folder (issue #149).
//
//   node scripts/build_online.js --out=<new folder> [--commit=<sha>] [--noindex [--development-source=<words> [--main=<sha>]]]
//
// --noindex asks search engines to leave this copy out, as for the development site (issue #182).
// --development-source says what this copy was made from, such as a branch; the site shows it (issue #206).
// It also adds unreleased.html, a short list of what CHANGELOG.md has as unreleased; --main says which commit
// counts as merged, so that the list can tell a branch's own changes apart.
//
// It holds the same files as the offline ZIP, plus the website's own files, not-found page and host headers
// from online-only/ and a sitemap. If online-only/ has a landing page, that is the home page, and each board has
// a page of its own at board/<id>/ (issue #268). Its copy of index.html loads the online loader, and its pages allow Cloudflare Web Analytics. Everything is read from the commit (default HEAD), not the
// working tree, so uncommitted changes never reach the output. If anything fails, the command exits
// with an error and leaves nothing at --out. It publishes nothing.

const path = require('node:path');
const { LOADER, resolveCommit, onlineContents, contentsHash, writeOutput } = require('./online_build');

const root = path.resolve(__dirname, '..');

// `limit` is the largest file allowed, in bytes; the tests pass a small one.
function buildOnline({ root: repository = root, out, commit: reference, limit, noIndex, developmentSource, main: merged }) {
  const commit = resolveCommit(repository, reference);
  const contents = onlineContents(repository, commit, { noIndex, developmentSource, main: merged && resolveCommit(repository, merged) });
  writeOutput(out, contents, { limit });
  return { commit, contents };
}

function main() {
  const options = {};
  for (const argument of process.argv.slice(2)) {
    if (argument === '--noindex') { options.noIndex = true; continue; }
    const match = argument.match(/^--(out|commit|development-source|main)=(.+)$/);
    if (!match) throw new Error(`unknown option ${argument}; use --out=<new folder> [--commit=<sha>] [--noindex [--development-source=<words> [--main=<sha>]]]`);
    options[match[1]] = match[2];
  }
  if (!options.out) throw new Error('give the output folder as --out=<new folder>');
  const out = path.resolve(options.out);
  const { commit, contents } = buildOnline({ out, commit: options.commit, noIndex: options.noIndex, developmentSource: options['development-source'], main: options.main });
  const sizes = [...contents].map(([file, bytes]) => [file, bytes.length]).sort((a, b) => b[1] - a[1]);
  process.stdout.write([
    'Online output: ' + out,
    'Commit:        ' + commit,
    'Files:         ' + sizes.length,
    'Total size:    ' + sizes.reduce((sum, [, size]) => sum + size, 0) + ' bytes',
    'Largest file:  ' + sizes[0][0] + ', ' + sizes[0][1] + ' bytes',
    'SHA-256:       ' + contentsHash(contents) + ' (file list and contents)',
    ...(options.noIndex ? ['Search engines: every page asks to be left out (--noindex).'] : []),
    ...(contents.has(LOADER) ? [] : ['This commit has no online-only/ folder, so the slot is empty and the output is the offline application.']),
    ''
  ].join('\n'));
}

module.exports = { buildOnline };

if (require.main === module) {
  try { main(); } catch (error) {
    process.stderr.write('build_online: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
