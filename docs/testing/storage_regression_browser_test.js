'use strict';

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

function startServer() {
  const server = http.createServer((request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end('<!doctype html><html><head><meta charset="utf-8"></head><body></body></html>');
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
            })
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
