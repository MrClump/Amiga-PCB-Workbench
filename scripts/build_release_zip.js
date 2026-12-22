#!/usr/bin/env node
'use strict';
// Builds the application ZIP from the files listed in package-contents.txt (issue #48).
//
//   node scripts/build_release_zip.js --version=vX.Y.Z [--commit=<sha>] [--out=<dir>]
//
// The list and the files are both read from the commit (default HEAD), not the working
// tree, so uncommitted changes never reach the ZIP. The archive is made with
// `git -c core.autocrlf=false archive`, so it holds the committed bytes on every platform.
// The ZIP is written under a temporary name, read back and compared with the commit, then renamed, so
// a failed build never leaves a file with the release's name (issue #149).
// Prints the commit, file count, uncompressed and compressed sizes and the SHA-256.

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { git, resolveCommit, offlineContents, checkSameFiles, readZip } = require('./online_build');

const root = path.resolve(__dirname, '..');

function option(name) {
  const found = process.argv.slice(2).find(arg => arg.startsWith('--' + name + '='));
  return found ? found.slice(name.length + 3) : null;
}

function buildReleaseZip({ root: repository = root, version, commit: reference, outDir }) {
  if (!version || !/^v\d+\.\d+(\.\d+)?$/.test(version)) throw new Error('give the release as --version=vX.Y.Z');
  const outFile = path.join(outDir, 'Amiga_PCB_Workbench_' + version + '.zip');
  if (fs.existsSync(outFile)) throw new Error(outFile + ' already exists; move it or choose another --out');
  const commit = resolveCommit(repository, reference);
  const contents = offlineContents(repository, commit);

  fs.mkdirSync(outDir, { recursive: true });
  const partial = outFile + '.partial-' + process.pid;
  try {
    git(repository, ['-c', 'core.autocrlf=false', 'archive', '--format=zip', '-o', partial, commit, '--', ...contents.keys()]);
    const zip = fs.readFileSync(partial);
    checkSameFiles(readZip(zip), contents, 'the ZIP');
    fs.renameSync(partial, outFile);
    return { outFile, commit, contents, zip };
  } catch (error) {
    fs.rmSync(partial, { force: true });
    throw error;
  }
}

function main() {
  const { outFile, commit, contents, zip } = buildReleaseZip({
    version: option('version'), commit: option('commit'), outDir: path.resolve(option('out') || '.')
  });
  process.stdout.write([
    'ZIP:          ' + outFile,
    'Commit:       ' + commit,
    'Files:        ' + contents.size,
    'Uncompressed: ' + [...contents.values()].reduce((sum, bytes) => sum + bytes.length, 0) + ' bytes',
    'Compressed:   ' + zip.length + ' bytes',
    'SHA-256:      ' + crypto.createHash('sha256').update(zip).digest('hex'),
    ''
  ].join('\n'));
}

module.exports = { buildReleaseZip };

if (require.main === module) {
  try { main(); } catch (error) {
    process.stderr.write('build_release_zip: ' + error.message + '\n');
    process.exitCode = 1;
  }
}
