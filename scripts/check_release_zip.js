#!/usr/bin/env node
'use strict';
// Checks an application ZIP against the commit it was built from (issue #317). Its name says whether it is the
// one with the walkthrough (issue #353).
//
//   node scripts/check_release_zip.js --zip=<file> --commit=<sha or tag> [--no-browser]
//
// The ZIP must be undamaged, hold exactly the files package-contents.txt selects at the commit, byte for
// byte, and pass the commit's own package tests once extracted into an empty folder. Then it is opened from
// disk in Chromium with the network off, and every board must be drawn with no error, policy violation or
// network request. Every problem is named, and any problem is an error.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const { pathToFileURL } = require('node:url');
const { spawnSync } = require('node:child_process');
const { git, resolveCommit, offlineContents, parseRegistry, readZip, zipName, REGISTRY } = require('./online_build');

const root = path.resolve(__dirname, '..');
const PACKAGE_TEST = /^docs\/testing\/(?:\w+_package_smoke_test|board_loader_smoke_test)\.js$/;

// Every way in which `actual` (path -> bytes) is not `expected`.
function differences(actual, expected) {
  return [
    ...[...expected.keys()].filter(file => !actual.has(file)).map(file => `${file}: missing`),
    ...[...actual.keys()].filter(file => !expected.has(file)).map(file => `${file}: should not be there`),
    ...[...expected].filter(([file, bytes]) => actual.has(file) && !bytes.equals(actual.get(file))).map(([file]) => `${file}: differs from the commit`)
  ];
}

// The tests come from the release's own commit, so that they match what it packaged. Some also read files
// that are not in the ZIP, such as source archives, so they run on a copy of the commit in which every
// packaged file is taken out and the ZIP's own copies are put in.
function packageTests(repository, commit, extracted, packaged, work) {
  const source = path.join(work, 'source'), archive = path.join(work, 'source.tar');
  fs.mkdirSync(source);
  git(repository, ['-c', 'core.autocrlf=false', 'archive', '-o', archive, commit]);
  const unpacked = spawnSync('tar', ['-xf', 'source.tar', '-C', 'source'], { cwd: work, encoding: 'utf8' });
  if (unpacked.status !== 0) throw new Error('cannot unpack the source: ' + (unpacked.stderr || unpacked.error));
  for (const file of packaged) fs.rmSync(path.join(source, file), { force: true });
  fs.cpSync(extracted, source, { recursive: true });
  const tests = git(repository, ['ls-tree', '-r', '--name-only', commit, 'docs/testing']).split('\n').filter(file => PACKAGE_TEST.test(file));
  if (!tests.length) return ['no package tests at this commit'];
  return tests.flatMap(test => {
    const run = spawnSync(process.execPath, [path.join(source, test), source], { cwd: source, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.status === 0) return [];
    const lines = String(run.stderr || run.stdout || run.error).split('\n');
    return [`${test} failed: ${(lines.find(line => /Error\b|FAIL/.test(line)) || lines[0]).trim()}`];
  });
}

async function drawBoards(extracted, boards, walkthrough) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch(), problems = [];
  try {
    for (const { id } of boards) {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } }), found = [];
      await context.exposeBinding('__violation', (source, text) => found.push('policy violation: ' + text));
      await context.addInitScript(() => document.addEventListener('securitypolicyviolation', event => window.__violation(event.effectiveDirective + ' ' + event.blockedURI)));
      const page = await context.newPage();
      context.on('request', request => { if (!/^(file|data|blob):/.test(request.url())) found.push('network request: ' + request.url()); });
      page.on('pageerror', error => found.push('page error: ' + error.message));
      await context.setOffline(true);
      try {
        await page.goto(pathToFileURL(path.join(extracted, 'index.html')).href + '?board=' + id);
        await page.waitForFunction(wanted => window.PCB_BOARD?.manifest?.id === wanted && document.getElementById('pcbSvg') &&
          document.getElementById('status')?.textContent !== 'Loading board data…', id, { timeout: 90000 });
        // Drawn means that something of more than one colour is in the picture of the board's area.
        await page.waitForFunction(() => [...document.querySelectorAll('canvas')].some(canvas => {
          if (!canvas.width || !canvas.height) return false;
          const small = document.createElement('canvas'); small.width = small.height = 64;
          const draw = small.getContext('2d', { willReadFrequently: true }); draw.drawImage(canvas, 0, 0, 64, 64);
          return new Set(new Uint32Array(draw.getImageData(0, 0, 64, 64).data.buffer)).size > 8;
        }), null, { timeout: 30000 });
        // Take the tour is offered by the ZIP with the walkthrough, and only by that one (issue #353).
        await page.waitForFunction(offered => { const button = document.getElementById('takeTour'); return !button || button.hidden !== offered; }, walkthrough, { timeout: 10000 })
          .catch(() => found.push(`Take the tour is ${walkthrough ? 'hidden' : 'offered'}`));
      } catch (error) { found.push('not drawn: ' + error.message.split('\n')[0]); }
      problems.push(...found.map(text => `${id}: ${text}`));
      await context.close();
      process.stdout.write(`${found.length ? 'FAIL' : 'drawn'} ${id}\n`);
    }
  } finally { await browser.close(); }
  return problems;
}

// Returns the problems; an empty list means that the ZIP is good.
async function problemsWith({ repository = root, zip, commit, browser = true }) {
  let actual;
  try { actual = readZip(fs.readFileSync(zip)); } catch (error) { return ['the ZIP cannot be read: ' + error.message]; }
  const walkthrough = zip.endsWith(zipName('', true).slice('Amiga_PCB_Workbench_'.length));
  const expected = offlineContents(repository, commit, { walkthrough }), problems = differences(actual, expected);
  // A name that would be written outside the empty folder is already a difference, and is not extracted.
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb-release-zip-'));
  try {
    const extracted = path.join(work, 'extracted');
    for (const [file, bytes] of actual) {
      if (!expected.has(file)) continue;
      const target = path.join(extracted, file);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, bytes);
    }
    problems.push(...packageTests(repository, commit, extracted, [...expected.keys()], work));
    if (browser) {
      const boards = parseRegistry(expected.get(REGISTRY).toString('utf8'));
      problems.push(...await drawBoards(extracted, boards, walkthrough));
    }
  } finally { fs.rmSync(work, { recursive: true, force: true }); }
  return problems;
}

module.exports = { problemsWith, differences };

if (require.main === module) {
  (async () => {
    const options = { browser: true };
    for (const argument of process.argv.slice(2)) {
      if (argument === '--no-browser') { options.browser = false; continue; }
      const match = argument.match(/^--(zip|commit)=(.+)$/);
      if (!match) throw new Error(`unknown option ${argument}; use --zip=<file> --commit=<sha> [--no-browser]`);
      options[match[1]] = match[2];
    }
    if (!options.zip || !options.commit) throw new Error('give --zip=<file> and --commit=<sha or tag>');
    options.commit = resolveCommit(root, options.commit);
    const problems = await problemsWith(options);
    if (problems.length) throw new Error(`the ZIP is not good:\n- ${problems.join('\n- ')}`);
    process.stdout.write(`The ZIP matches ${options.commit} and passes its checks${options.browser ? '' : ' (no browser check)'}\n`);
  })().catch(error => {
    process.stderr.write('check_release_zip: ' + error.message + '\n');
    process.exitCode = 1;
  });
}
