#!/usr/bin/env node
'use strict';
// Checks that the public website serves a release (issue #317).
//
//   node scripts/check_public_site.js --tag=vX.Y.Z [--zip=<published ZIP>]... [--site=<address>] [--folder=<folder>] [--no-browser]
//
// The site is built here from the tag, with the tag's own build script, as the publishing workflow does,
// and every file is compared with what the address serves. The one difference allowed is the Cloudflare
// Web Analytics script that the host adds to pages. With --zip, given once for each published ZIP, every file of it but its
// pages (which the online build changes) must also be the file built. Then, in Chromium: each board's
// address, the version and release links in Settings, and the new-version message (#191).
// --folder answers the address from a built folder instead, to try the check without the site.
// Every problem is named, and any problem is an error. Nothing is published or changed.

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { git, resolveCommit, listFolder, parseRegistry, readZip, zipName, REGISTRY, NOT_FOUND } = require('./online_build');

const root = path.resolve(__dirname, '..');
const SITE = 'https://amigapcbworkbench.app';
const RELEASES = 'https://github.com/MrClump/Amiga-PCB-Workbench/releases';
const BEACON = /[ \t]*(?:<!-- Cloudflare (?:Web|Pages) Analytics -->)?<script\b[^>]*static\.cloudflareinsights\.com\/beacon\.min\.js[^>]*><\/script>(?:<!-- (?:End )?Cloudflare (?:Web|Pages) Analytics -->)?\r?\n?/g;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg' };

function buildExpected(repository, commit) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'pcb-public-site-')), source = path.join(work, 'source'), out = path.join(work, 'site');
  try {
    git(repository, ['worktree', 'add', '--detach', source, commit]);
    const built = spawnSync(process.execPath, [path.join(source, 'scripts/build_online.js'), '--out=' + out], { cwd: source, encoding: 'utf8' });
    if (built.status !== 0) throw new Error('cannot build the site from the release: ' + (built.stderr || built.error));
    return new Map(listFolder(out).map(file => [file, fs.readFileSync(path.join(out, file))]));
  } finally {
    try { git(repository, ['worktree', 'remove', '--force', source]); } catch { /* it was never added */ }
    fs.rmSync(work, { recursive: true, force: true });
  }
}

// The host's analytics script, and the blank space around the place it was put, do not make a page different.
function samePage(served, built) {
  const plain = bytes => bytes.toString('utf8').replace(BEACON, '').replace(/\s*(<\/body>)/i, '$1').trimEnd();
  return plain(served) === plain(built);
}

// `get(path)` answers { status, body, headers } for a path below the site's address.
async function compareFiles(expected, get, parallel = 6) {
  const problems = [], files = [...expected.keys()].filter(file => file !== '_headers').sort();
  let next = 0;
  await Promise.all(Array.from({ length: parallel }, async () => {
    while (next < files.length) {
      const file = files[next++], address = file.split('/').map(encodeURIComponent).join('/').replace(/(^|\/)index\.html$/, '$1');
      try {
        const { status, body } = await get(address);
        // Some hosts answer the not-found page's own address with the status it is shown for.
        if (status !== 200 && !(file === NOT_FOUND && status === 404)) problems.push(`${file}: the site answered ${status}`);
        else if (!(file.endsWith('.html') ? samePage(body, expected.get(file)) : body.equals(expected.get(file)))) problems.push(`${file}: differs from the release`);
      } catch (error) { problems.push(`${file}: ${error.message}`); }
    }
  }));
  if (expected.has(NOT_FOUND) && (await get('no-such-page-' + Date.now())).status !== 404) problems.push('an address that does not exist is not answered with 404');
  if (expected.has('_headers') && /frame-ancestors 'none'/.test(expected.get('_headers').toString('utf8'))) {
    const { headers } = await get('');
    if (!/frame-ancestors 'none'/.test(headers['content-security-policy'] || '')) problems.push('the home page has no frame-ancestors header');
  }
  return problems.sort();
}

// The files of the published ZIP that are not the files the site should serve.
function compareZip(zip, expected) {
  return [...readZip(zip)].filter(([file, bytes]) => !file.endsWith('.html') && !(expected.has(file) && expected.get(file).equals(bytes)))
    .map(([file]) => `${file}: the published ZIP and the release's website differ`);
}

async function checkInBrowser({ site, tag, expected, folder }) {
  const { chromium } = require('playwright');
  const browser = await chromium.launch(), problems = [];
  const boards = parseRegistry(expected.get(REGISTRY).toString('utf8'));
  const boardPages = expected.has(`board/${boards[0].id}/index.html`);
  try {
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    if (folder) await context.route(url => url.href.startsWith(site), route => {
      const file = decodeURIComponent(new URL(route.request().url()).pathname).slice(1).replace(/(^|\/)$/, '$1index.html'), full = path.join(folder, file);
      return fs.existsSync(full) ? route.fulfill({ body: fs.readFileSync(full), contentType: TYPES[path.extname(file)] }) : route.fulfill({ status: 404, body: '' });
    });
    const page = await context.newPage();
    page.on('pageerror', error => problems.push('page error: ' + error.message));
    const open = async id => {
      await page.goto(site + (boardPages ? `board/${id}/` : `?board=${id}`));
      await page.waitForFunction(wanted => window.PCB_BOARD?.manifest?.id === wanted && document.getElementById('pcbSvg') &&
        document.getElementById('status')?.textContent !== 'Loading board data…', id, { timeout: 90000 });
    };
    for (const { id } of boards) {
      try { await open(id); } catch (error) { problems.push(`${id}: its address does not open the board: ${error.message.split('\n')[0]}`); }
    }
    await open(boards[0].id);
    const shown = await page.evaluate(() => ({
      version: document.getElementById('appVersion')?.textContent,
      download: document.getElementById('downloadOffline')?.href,
      walkthrough: document.getElementById('downloadWalkthrough')?.href,
      notes: document.getElementById('releaseNotes')?.href
    }));
    const links = [['version', tag], ['download', `${RELEASES}/download/${tag}/${zipName(tag)}`], ['notes', `${RELEASES}/tag/${tag}`]];
    if (expected.has('tour-slides/present.js')) links.push(['walkthrough', `${RELEASES}/download/${tag}/${zipName(tag, true)}`]);
    for (const [name, wanted] of links) {
      if (shown[name] !== wanted) problems.push(`Settings: the ${name} ${name === 'version' ? '' : 'link '}is ${shown[name] || 'missing'}, not ${wanted}`);
    }
    // As if this browser last used an older release.
    if (expected.has('online-only/online-update-notice.js')) {
      await page.evaluate(() => PCBStorage.setPreference('lastUsedVersion', '0.0.1'));
      await open(boards[0].id);
      await page.locator('#updateNotice').waitFor({ timeout: 15000 }).catch(() => problems.push('the new-version message did not appear'));
    }
    // The feedback form is opened, never sent.
    if (expected.has('online-only/online-feedback.js')) {
      for (const [item, dialog] of [['sendFeedback', 'feedbackDialog'], ['openPrivacy', 'privacyDialog']]) {
        try {
          await open(boards[0].id);
          await page.locator('#settingsToggle').click();
          await page.locator('#' + item).click({ timeout: 15000 });
          await page.locator('#' + dialog).waitFor({ timeout: 15000 });
        } catch (error) { problems.push(`Settings: ${item} does not open its window: ${error.message.split('\n')[0]}`); }
      }
    }
  } finally { await browser.close(); }
  return problems;
}

function overNetwork(site) {
  return async address => {
    const response = await fetch(site + address, { signal: AbortSignal.timeout(60000), cache: 'no-store' });
    return { status: response.status, body: Buffer.from(await response.arrayBuffer()), headers: Object.fromEntries(response.headers) };
  };
}
function fromFolder(folder) {
  return async address => {
    const file = path.join(folder, decodeURIComponent(address).replace(/(^|\/)$/, '$1index.html'));
    const found = fs.existsSync(file);
    return { status: found ? 200 : 404, body: found ? fs.readFileSync(file) : Buffer.alloc(0), headers: { 'content-security-policy': "frame-ancestors 'none'" } };
  };
}

module.exports = { compareFiles, compareZip, samePage, fromFolder };

if (require.main === module) {
  (async () => {
    const options = { site: SITE, browser: true }, zips = [];
    for (const argument of process.argv.slice(2)) {
      if (argument === '--no-browser') { options.browser = false; continue; }
      const match = argument.match(/^--(tag|zip|site|folder)=(.+)$/);
      if (!match) throw new Error(`unknown option ${argument}; use --tag=vX.Y.Z [--zip=<file>] [--site=<address>] [--folder=<folder>] [--no-browser]`);
      if (match[1] === 'zip') zips.push(match[2]);
      else options[match[1]] = match[2];
    }
    if (!/^v\d+\.\d+(\.\d+)?$/.test(options.tag || '')) throw new Error('give the release as --tag=vX.Y.Z');
    const site = options.site.replace(/\/*$/, '/'), folder = options.folder && path.resolve(options.folder);
    const expected = buildExpected(root, resolveCommit(root, options.tag));
    const problems = zips.flatMap(zip => compareZip(fs.readFileSync(zip), expected));
    problems.push(...await compareFiles(expected, folder ? fromFolder(folder) : overNetwork(site)));
    if (options.browser) problems.push(...await checkInBrowser({ site, tag: options.tag, expected, folder }));
    if (problems.length) throw new Error(`the site does not match ${options.tag}:\n- ${problems.join('\n- ')}`);
    process.stdout.write(`${folder || site} serves ${options.tag}: ${expected.size} files checked${options.browser ? ', and the browser checks passed' : ' (no browser check)'}\n`);
  })().catch(error => {
    process.stderr.write('check_public_site: ' + error.message + '\n');
    process.exitCode = 1;
  });
}
