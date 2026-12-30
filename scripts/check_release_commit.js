#!/usr/bin/env node
'use strict';
// Checks that a release commit differs from the commit the owner tested only in files that a release may
// change without new manual acceptance (issue #317).
//
//   node scripts/check_release_commit.js --tested=<sha> [--commit=<sha>]
//
// Allowed: Markdown documents, the two documents the app shows (generated from README.md and CHANGELOG.md),
// the README's pictures, the version values in js/version.js, and chapter 6 of the walkthrough, which is captured
// again for each release because it shows the version (issue #353): its pictures, its voice and its data. Every problem is named, and any problem
// is an error. The full run on the release commit is still needed: it checks that the two generated
// scripts match their Markdown.

const path = require('node:path');
const { git, resolveCommit } = require('./online_build');

const root = path.resolve(__dirname, '..');
const VERSION = 'js/version.js';
const VALUES = /const APP_VERSION = \{ release: '\d+\.\d+(?:\.\d+)?', development: (?:true|false) \};/g;
const ALLOWED = [/\.md$/, /^js\/document-(?:readme|changelog)\.js$/, /^assets\/readme\/[^/]+\.(?:png|jpg|svg)$/, /^tour-slides\/chapter-6\/[^/]+\.(?:webp|mp3)$/];
// A script the app runs, so it must still be nothing but data.
const CHAPTER = 'tour-slides/chapter-6.js';
function isData(text) {
  const data = text.match(/^window\.PCBSlides=(\{.*\});\r?\n$/);
  try { return Boolean(data && JSON.parse(data[1])); } catch { return false; }
}

// Returns the problems; an empty list means that the manual acceptance of `tested` carries over to `commit`.
function problemsWith(repository, tested, commit) {
  const problems = [];
  try { git(repository, ['merge-base', '--is-ancestor', tested, commit]); }
  catch { problems.push(`the tested commit ${tested.slice(0, 7)} is not part of the history of ${commit.slice(0, 7)}`); }
  // Without rename detection, so that a rename is a deletion and an addition, each judged by its own name.
  const fields = git(repository, ['diff', '--raw', '-z', '--no-renames', '--no-abbrev', tested, commit]).split('\0').filter(Boolean);
  for (let i = 0; i < fields.length; i += 2) {
    const [before, after, , , status] = fields[i].slice(1).split(' '), file = fields[i + 1];
    // Only ordinary files: a symbolic link, a submodule or an executable bit is not a document.
    if (![before, after].every(mode => mode === '000000' || mode === '100644')) problems.push(`${file}: is not an ordinary file (mode ${before} to ${after})`);
    else if (file === VERSION) {
      const rest = reference => {
        const text = git(repository, ['show', `${reference}:${VERSION}`]);
        return (text.match(VALUES) || []).length === 1 ? text.replace(VALUES, '') : null;
      };
      const was = status === 'M' ? rest(tested) : null, is = status === 'M' ? rest(commit) : null;
      if (was === null || was !== is) problems.push(`${VERSION}: changed in more than its version values`);
    } else if (file === CHAPTER) {
      if (status !== 'M' || !isData(git(repository, ['show', `${commit}:${CHAPTER}`]))) problems.push(`${CHAPTER}: may only be replaced by captured data`);
    } else if (!ALLOWED.some(pattern => pattern.test(file))) problems.push(`${file}: may not change after manual acceptance`);
  }
  return problems;
}

module.exports = { problemsWith };

if (require.main === module) {
  try {
    const options = {};
    for (const argument of process.argv.slice(2)) {
      const match = argument.match(/^--(tested|commit)=(.+)$/);
      if (!match) throw new Error(`unknown option ${argument}; use --tested=<sha> [--commit=<sha>]`);
      options[match[1]] = match[2];
    }
    if (!options.tested) throw new Error('give the commit the owner tested as --tested=<sha>');
    const tested = resolveCommit(root, options.tested), commit = resolveCommit(root, options.commit);
    const problems = problemsWith(root, tested, commit);
    if (problems.length) throw new Error(`${commit} differs from the tested ${tested}:\n- ${problems.join('\n- ')}`);
    process.stdout.write(`${commit} differs from the tested ${tested} only in allowed files\n`);
  } catch (error) {
    process.stderr.write('check_release_commit: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
