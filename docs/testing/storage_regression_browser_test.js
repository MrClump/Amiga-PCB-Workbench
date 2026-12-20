'use strict';

const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { chromium, firefox } = require('playwright');

const root = path.resolve(process.argv[2] || '.');
const requested = (process.argv.find(value => value.startsWith('--browsers=')) || '--browsers=chromium,firefox')
  .split('=')[1].split(',').filter(Boolean);
const engines = { chromium, firefox };

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png' };

// "/" is a blank page for the storage-service checks; any other path serves the application's files (issue #130).
function startServer() {
  const server = http.createServer((request, response) => {
    let pathname;
    try { pathname = decodeURIComponent(new URL(request.url, 'http://127.0.0.1').pathname); }
    catch { response.writeHead(400).end('Bad request'); return; }
    if (pathname === '/') {
      response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
      response.end('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
      return;
    }
    const filename = path.resolve(root, pathname.replace(/^\/+/, ''));
    if (!filename.startsWith(root + path.sep)) { response.writeHead(403).end('Forbidden'); return; }
    fs.readFile(filename, (error, bytes) => {
      if (error) { response.writeHead(404).end('Not found'); return; }
      response.writeHead(200, { 'content-type': mime[path.extname(filename)] || 'application/octet-stream' });
      response.end(bytes);
    });
  });
  return new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function runPage(browser, url, storagePath, initScript) {
  const context = await browser.newContext();
  const page = await context.newPage();
  if (initScript) await page.addInitScript(initScript);
  await page.goto(url);
  await page.addScriptTag({ path: storagePath });
  return { context, page };
}

async function indexedDbChecks(browser, url, storagePath) {
  const { context, page } = await runPage(browser, url, storagePath);
  try {
    const result = await page.evaluate(async () => {
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const info = await window.PCBStorage.init();
      assert(info.mode === 'indexeddb', 'IndexedDB mode was not selected');
      assert(info.projectStorageAvailable === true, 'Project storage was not reported available');

      const db = await new Promise((resolve, reject) => {
        const request = indexedDB.open('amiga-pcb-prowler');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const expected = ['preferences', 'boardViews', 'projects', 'projectEvents', 'verifiedTraces', 'attachments'];
      assert(expected.every(name => db.objectStoreNames.contains(name)), 'One or more expected object stores are missing');
      const schemas = {};
      for (const name of expected) {
        const transaction = db.transaction(name, 'readonly');
        const store = transaction.objectStore(name);
        schemas[name] = {
          keyPath: store.keyPath,
          indexes: Array.from(store.indexNames)
        };
      }
      assert(schemas.preferences.keyPath === 'key', 'preferences keyPath is incorrect');
      assert(schemas.boardViews.keyPath === 'boardId', 'boardViews keyPath is incorrect');
      assert(schemas.projects.keyPath === 'id', 'projects keyPath is incorrect');
      assert(schemas.projectEvents.keyPath === 'id', 'projectEvents keyPath is incorrect');
      assert(schemas.verifiedTraces.keyPath === 'id', 'verifiedTraces keyPath is incorrect');
      assert(schemas.attachments.keyPath === 'id', 'attachments keyPath is incorrect');
      assert(['boardId', 'updatedAt'].every(name => schemas.projects.indexes.includes(name)), 'projects indexes are incomplete');
      assert(['projectId', 'boardId', 'createdAt'].every(name => schemas.projectEvents.indexes.includes(name)), 'projectEvents indexes are incomplete');
      assert(['projectId', 'boardId', 'traceId'].every(name => schemas.verifiedTraces.indexes.includes(name)), 'verifiedTraces indexes are incomplete');
      assert(['projectId', 'createdAt'].every(name => schemas.attachments.indexes.includes(name)), 'attachments indexes are incomplete');

      await window.PCBStorage.setPreference('theme', 'green');
      assert(await window.PCBStorage.getPreference('theme', 'fallback') === 'green', 'Preference read/write failed');
      assert((await window.PCBStorage.getPreferences()).theme === 'green', 'Preference listing failed');
      await window.PCBStorage.setBoardView('a600-rev2a', { side: 'TOP', zoom: 1.25 });
      assert((await window.PCBStorage.getBoardView('a600-rev2a')).zoom === 1.25, 'Board view read/write failed');
      assert((await window.PCBStorage.getAll('boardViews')).length === 1, 'Board view listing failed');

      await window.PCBStorage.put('projects', { id: 'project-1', boardId: 'a600-rev2a', updatedAt: '2026-12-15T00:00:00.000Z' });
      assert((await window.PCBStorage.get('projects', 'project-1')).schemaVersion === 1, 'Project record read/write failed');
      assert((await window.PCBStorage.getByIndex('projects', 'boardId', 'a600-rev2a')).length === 1, 'Indexed project lookup failed');
      await window.PCBStorage.put('verifiedTraces', { id: 'verified-1', projectId: 'project-1', boardId: 'a600-rev2a', traceId: 'LINE1' });
      assert((await window.PCBStorage.getByIndex('verifiedTraces', 'traceId', 'LINE1')).length === 1, 'Verified-trace index lookup failed');
      await window.PCBStorage.put('attachments', { id: 'attachment-1', projectId: 'project-1', createdAt: '2026-12-15T00:00:00.000Z' });
      assert((await window.PCBStorage.getAll('attachments')).length === 1, 'Attachment record read/write failed');
      await window.PCBStorage.add('projectEvents', { id: 'event-1', projectId: 'project-1', boardId: 'a600-rev2a', createdAt: '2026-12-15T00:00:00.000Z' });
      let duplicateRejected = false;
      try {
        await window.PCBStorage.add('projectEvents', { id: 'event-1', projectId: 'project-1', boardId: 'a600-rev2a', createdAt: '2026-12-15T00:00:01.000Z' });
      } catch { duplicateRejected = true; }
      assert(duplicateRejected, 'Duplicate append-only record was not rejected');

      await window.PCBStorage.remove('boardViews', 'a600-rev2a');
      assert(await window.PCBStorage.getBoardView('a600-rev2a') === undefined, 'Board view deletion failed');
      let invalidStoreRejected = false;
      try { await window.PCBStorage.get('not-a-store', 'x'); } catch { invalidStoreRejected = true; }
      assert(invalidStoreRejected, 'Unknown store was not rejected');
      db.close();

      const upgraded = await new Promise((resolve, reject) => {
        const request = indexedDB.open('amiga-pcb-prowler', 2);
        request.onupgradeneeded = () => request.result.createObjectStore('migrationProbe');
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
        request.onblocked = () => reject(new Error('Storage service did not release its connection for a database upgrade'));
      });
      const afterUpgrade = await window.PCBStorage.init();
      assert(afterUpgrade.mode !== 'indexeddb' && afterUpgrade.projectStorageAvailable === false,
        'Storage service did not report reduced capability after a version change');
      await window.PCBStorage.setPreference('after-upgrade', 'fallback');
      assert(await window.PCBStorage.getPreference('after-upgrade') === 'fallback',
        'Preference fallback failed after a database version change');
      upgraded.close();

      return {
        stores: expected.length,
        indexes: 'PASS',
        preferences: 'PASS',
        boardViews: 'PASS',
        indexedQueries: 'PASS',
        duplicateAddRejected: true,
        versionChangeFallback: afterUpgrade.mode
      };
    });
    return result;
  } finally {
    await context.close();
  }
}

async function fallbackChecks(browser, url, storagePath, mode, initScript) {
  const { context, page } = await runPage(browser, url, storagePath, initScript);
  try {
    return await page.evaluate(async expectedMode => {
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const info = await window.PCBStorage.init();
      assert(info.mode === expectedMode, 'Expected ' + expectedMode + ' fallback, received ' + info.mode);
      assert(info.projectStorageAvailable === false, 'Fallback mode incorrectly reports project storage available');

      await window.PCBStorage.setPreference('fallback-test', expectedMode);
      assert(await window.PCBStorage.getPreference('fallback-test') === expectedMode, 'Fallback preference read/write failed');
      await window.PCBStorage.setBoardView('a1200-rev1d1', { side: 'BOT' });
      assert((await window.PCBStorage.getBoardView('a1200-rev1d1')).side === 'BOT', 'Fallback board view read/write failed');
      assert((await window.PCBStorage.getAll('preferences')).length === 1, 'Fallback preference listing failed');
      await window.PCBStorage.remove('preferences', 'fallback-test');
      assert(await window.PCBStorage.getPreference('fallback-test') === undefined, 'Fallback preference deletion failed');

      const mustReject = [
        () => window.PCBStorage.put('projects', { id: 'p1' }),
        () => window.PCBStorage.add('projectEvents', { id: 'e1' }),
        () => window.PCBStorage.getByIndex('projects', 'boardId', 'a600-rev2a')
      ];
      for (const operation of mustReject) {
        let rejected = false;
        try { await operation(); } catch { rejected = true; }
        assert(rejected, 'Structured storage operation unexpectedly succeeded in fallback mode');
      }
      return { mode: expectedMode, preference: 'PASS', boardView: 'PASS', structuredWritesRejected: true };
    }, mode);
  } finally {
    await context.close();
  }
}

// Issue #130: the real application must start, in the localStorage fallback, when stored records are corrupt.
// Before the fix a stored null preference stopped startup with "Unable to initialise local application storage".
async function corruptRecordAppChecks(browser, url) {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript(() => {
      Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
      if (sessionStorage.getItem('seeded')) return;
      sessionStorage.setItem('seeded', '1');
      const prefix = 'amiga-pcb-prowler:v1:';
      localStorage.setItem(prefix + 'preferences:broken', 'null');
      localStorage.setItem(prefix + 'preferences:lastBoardId', JSON.stringify({ key: 'lastBoardId', value: 'a500-rev8a', schemaVersion: 1 }));
      localStorage.setItem(prefix + 'preferences:garbled', '{not json');
      localStorage.setItem(prefix + 'preferences:listed', '[1,2,3]');
      localStorage.setItem(prefix + 'preferences:probe', JSON.stringify({ key: 'probe', value: 'kept', schemaVersion: 1 }));
      localStorage.setItem(prefix + 'boardViews:a500-rev8a', 'null');
    });
    await page.goto(url + 'index.html', { waitUntil: 'load' });
    await page.waitForFunction(() => window.PCB_BOARD?.manifest?.id === 'a500-rev8a' &&
      Boolean(document.getElementById('pcbSvg')) && document.getElementById('status')?.textContent !== 'Loading board data…', null, { timeout: 30000 });
    const settings = await page.evaluate(() => ({
      mode: window.PCB_APP_SETTINGS.storage.mode,
      preferences: window.PCB_APP_SETTINGS.preferences,
      boardView: window.PCB_APP_SETTINGS.boardView,
      status: document.getElementById('status').textContent
    }));
    assert(settings.mode === 'localStorage', 'Expected the localStorage fallback, received ' + settings.mode);
    assert(settings.preferences.lastBoardId === 'a500-rev8a' && settings.preferences.probe === 'kept',
      'Valid preferences did not survive the corrupt records: ' + JSON.stringify(settings.preferences));
    assert(!('broken' in settings.preferences) && !('garbled' in settings.preferences) && !('listed' in settings.preferences),
      'A corrupt record reached the preferences');
    assert(settings.boardView === null, 'A corrupt board view was not ignored');

    // The data-quality report ignores a malformed fragment (finding F4).
    await page.goto(url + 'data-quality.html#%E0', { waitUntil: 'load' });
    await page.waitForFunction(() => document.getElementById('report')?.textContent.includes('Dataset totals'), null, { timeout: 30000 });
    assert(!errors.length, 'Page errors: ' + errors.join(' | '));
    return { boardLoaded: 'a500-rev8a', validPreferencesKept: true, corruptBoardViewIgnored: true, malformedFragment: 'PASS' };
  } finally {
    await context.close();
  }
}

async function main() {
  const unknown = requested.filter(name => !engines[name]);
  if (unknown.length) throw new Error('Unknown browser engine(s): ' + unknown.join(', '));
  const server = await startServer();
  const url = 'http://127.0.0.1:' + server.address().port + '/';
  const storagePath = path.join(root, 'js/storage.js');
  const results = [];
  try {
    for (const name of requested) {
      const browser = await engines[name].launch({ headless: true });
      try {
        results.push({
          browser: name,
          indexeddb: await indexedDbChecks(browser, url, storagePath),
          localStorageFallback: await fallbackChecks(browser, url, storagePath, 'localStorage',
            () => Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined })),
          sessionStorageFallback: await fallbackChecks(browser, url, storagePath, 'sessionStorage',
            () => {
              Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
              Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
            }),
          memoryFallback: await fallbackChecks(browser, url, storagePath, 'memory',
            () => {
              Object.defineProperty(window, 'indexedDB', { configurable: true, value: undefined });
              Object.defineProperty(window, 'localStorage', { configurable: true, get() { throw new Error('blocked'); } });
              Object.defineProperty(window, 'sessionStorage', { configurable: true, get() { throw new Error('blocked'); } });
            }),
          corruptRecords: await corruptRecordAppChecks(browser, url)
        });
      } finally {
        await browser.close();
      }
    }
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  console.log(JSON.stringify({ status: 'PASS', browsers: results }, null, 2));
}

main().catch(error => {
  console.error('Storage regression FAILED:', error.stack || error.message || String(error));
  process.exitCode = 1;
});
