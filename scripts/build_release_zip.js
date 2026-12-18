#!/usr/bin/env node
'use strict';
// Builds the application ZIP from the files listed in package-contents.txt (issue #48).
//
//   node scripts/build_release_zip.js --version=vX.Y.Z [--commit=<sha>] [--out=<dir>]
//
// The list and the files are both read from the commit (default HEAD), not the working
// tree, so uncommitted changes never reach the ZIP. The archive is made with
// `git -c core.autocrlf=false archive`, so it holds the committed bytes on every platform.
// Prints the commit, file count, uncompressed and compressed sizes and the SHA-256.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { LIST_FILE, parseList, selectFiles, trackedFiles } = require('./package_contents');

const root = path.resolve(__dirname, '..');

function option(name) {
  const found = process.argv.slice(2).find(arg => arg.startsWith('--' + name + '='));
  return found ? found.slice(name.length + 3) : null;
}

function fail(message) {
  process.stderr.write('build_release_zip: ' + message + '\n');
  process.exit(1);
}

function git(args, encoding = 'utf8') {
  const result = spawnSync('git', args, { cwd: root, encoding, maxBuffer: 256 * 1024 * 1024 });
  if (result.error || result.status !== 0) {
    fail('git ' + args.join(' ') + ' failed: ' + String(result.stderr || (result.error && result.error.message) || '').trim());
  }
  return result.stdout;
}

const version = option('version');
if (!version || !/^v\d+\.\d+(\.\d+)?$/.test(version)) fail('give the release as --version=vX.Y.Z');
const commit = git(['rev-parse', '--verify', (option('commit') || 'HEAD') + '^{commit}']).trim();
const outDir = path.resolve(option('out') || '.');
const outFile = path.join(outDir, 'Amiga_PCB_Workbench_' + version + '.zip');
if (fs.existsSync(outFile)) fail(outFile + ' already exists; move it or choose another --out');

const entries = parseList(git(['show', commit + ':' + LIST_FILE]));
const { included, unmatchedEntries } = selectFiles(entries, trackedFiles(root, commit));
if (unmatchedEntries.length) fail(LIST_FILE + ' entries match no file at ' + commit + ': ' + unmatchedEntries.join(', '));
if (!included.includes('index.html')) fail('index.html is not in the package');

fs.mkdirSync(outDir, { recursive: true });
git(['-c', 'core.autocrlf=false', 'archive', '--format=zip', '-o', outFile, commit, '--', ...included]);

const sizes = new Map(git(['ls-tree', '-r', '-l', commit]).split('\n').filter(Boolean).map(line => {
  const [meta, file] = line.split('\t');
  return [file, Number(meta.trim().split(/\s+/)[3])];
}));
const uncompressed = included.reduce((sum, file) => sum + sizes.get(file), 0);
const zip = fs.readFileSync(outFile);

process.stdout.write([
  'ZIP:          ' + outFile,
  'Commit:       ' + commit,
  'Files:        ' + included.length,
  'Uncompressed: ' + uncompressed + ' bytes',
  'Compressed:   ' + zip.length + ' bytes',
  'SHA-256:      ' + crypto.createHash('sha256').update(zip).digest('hex'),
  ''
].join('\n'));
