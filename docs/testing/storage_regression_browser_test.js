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

// Issue #280: an import writes all its records or none, and deleting everything really does, and lasts.
async function allOrNothingChecks(browser, url, storagePath) {
  const { context, page } = await runPage(browser, url, storagePath);
  try {
    const result = await page.evaluate(async () => {
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const storage = window.PCBStorage, ids = async () => (await storage.getAll('projects')).map(record => record.id + '=' + record.name).join(' ');
      const failure = async work => { try { await work(); } catch (error) { return error; } return null; };
      const record = (id, name) => ({ id, boardId: 'a600-rev2a', name });
      await storage.put('projects', record('a', 'A'));
      let seen = await storage.getAll('projects');
      await storage.putAllIfUnchanged('projects', [record('a', 'A new'), record('b', 'B')], seen);
      assert(await ids() === 'a=A new b=B', 'Several records were not written together: ' + await ids());
      assert((await storage.get('projects', 'b')).schemaVersion === 1, 'An imported record has no schema version');

      let error = await failure(() => storage.putAllIfUnchanged('projects', [record('c', 'C')], seen));
      assert(error && error.name === 'StoreChangedError' && await ids() === 'a=A new b=B', 'A changed store was written to: ' + error);
      seen = await storage.getAll('projects');
      error = await failure(() => storage.putAllIfUnchanged('projects', [record('a', 'Lost'), { ...record('c', 'C'), bad: () => {} }], seen));
      assert(error && await ids() === 'a=A new b=B', 'A record that cannot be stored left others behind: ' + await ids());
      error = await failure(() => storage.putAllIfUnchanged('projects', [record('a', 'Lost'), { name: 'No ID' }], seen));
      assert(error && await ids() === 'a=A new b=B', 'A record without an ID left others behind: ' + await ids());
      // As when the browser runs out of space part way.
      const put = IDBObjectStore.prototype.put; let puts = 0;
      IDBObjectStore.prototype.put = function (...args) { const request = put.apply(this, args); if (++puts === 2) this.transaction.abort(); return request; };
      error = await failure(() => storage.putAllIfUnchanged('projects', [record('a', 'Lost'), record('c', 'C')], seen));
      IDBObjectStore.prototype.put = put;
      assert(error && puts === 2 && await ids() === 'a=A new b=B', 'A stopped write left records behind: ' + await ids());

      await storage.setPreference('theme', 'green'); await storage.setBoardView('a600-rev2a', { side: 'TOP' });
      await storage.put('verifiedTraces', { id: 'v' }); await storage.put('attachments', { id: 't' }); await storage.add('projectEvents', { id: 'e' });
      localStorage.setItem('amiga-pcb-prowler:v1:preferences:old', '{}'); sessionStorage.setItem('amiga-pcb-prowler:v1:boardViews:old', '{}');
      localStorage.setItem('another-app', 'kept'); sessionStorage.setItem('another-app', 'kept');
      const stores = ['preferences', 'boardViews', 'projects', 'projectEvents', 'verifiedTraces', 'attachments'];
      const count = async () => { let n = 0; for (const name of stores) n += (await storage.getAll(name)).length; return n; };
      const before = await count(), clear = IDBObjectStore.prototype.clear; let clears = 0;
      IDBObjectStore.prototype.clear = function () { if (++clears === 4) this.transaction.abort(); return clear.apply(this); };
      error = await failure(() => storage.deleteData());
      IDBObjectStore.prototype.clear = clear;
      assert(error && await count() === before && localStorage.length === 2, 'A failed deletion removed something: ' + await count() + ' of ' + before);
      await storage.setPreference('after-failure', 1);
      assert(await storage.getPreference('after-failure') === 1, 'Nothing could be saved after a failed deletion');

      // One type at a time: the others stay, and can still be written to.
      assert(await failure(() => storage.deleteData([])) && await failure(() => storage.deleteData(['toString'])) && await count() === before + 1, 'An unknown type should be refused');
      await storage.deleteData(['views']);
      await storage.setBoardView('late', {}); await storage.setPreference('still', 1);
      assert((await storage.getAll('boardViews')).length === 0 && await storage.getPreference('still') === 1 && (await storage.getAll('projects')).length === 2, 'Deleting board views should delete those only');
      assert(localStorage.length === 2 && Object.keys(sessionStorage).join() === 'another-app', 'Only the old keys of board views should go');
      // Without a kind these are not saved sets of traces, so only deleting the projects removes them (issue #282).
      await storage.deleteData(['traces']);
      assert((await storage.getAll('projects')).length === 2, 'Deleting saved traces removed something else');
      error = await failure(() => { IDBObjectStore.prototype.clear = function () { this.transaction.abort(); }; return storage.deleteData(['projects']); });
      IDBObjectStore.prototype.clear = clear;
      await storage.setBoardView('late', {});
      assert(error && (await storage.getAll('projects')).length === 2 && (await storage.getAll('boardViews')).length === 0, 'A failed deletion should leave the earlier one as it was');

      await storage.deleteData();
      assert(await count() === 0, 'Something was left after deleting everything');
      assert(Object.keys(localStorage).join() === 'another-app' && Object.keys(sessionStorage).join() === 'another-app', 'Deleting should remove the app\'s own keys and no others');
      await storage.setPreference('late', 1); await storage.setBoardView('late', {}); await storage.put('projects', record('late', 'L')); await storage.add('projectEvents', { id: 'late' });
      assert(await failure(() => storage.putAllIfUnchanged('projects', [record('late', 'L')], [])) && await count() === 0, 'A late save put something back');
      return { importAllOrNothing: 'PASS', changedStoreRefused: 'PASS', deleteAll: 'PASS' };
    });
    await page.reload();
    await page.addScriptTag({ path: storagePath });
    const again = await page.evaluate(async () => { await window.PCBStorage.setPreference('new', 1); return window.PCBStorage.getPreferences(); });
    assert(JSON.stringify(again) === '{"new":1}', 'After a reload the empty storage should work again: ' + JSON.stringify(again));
    return result;
  } finally {
    await context.close();
  }
}

// Issue #282: repair projects share a store with saved sets of traces, and have parts in three others.
async function projectChecks(browser, url, storagePath) {
  const { context, page } = await runPage(browser, url, storagePath);
  try {
    const result = await page.evaluate(async () => {
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const storage = window.PCBStorage, failure = async work => { try { await work(); } catch (error) { return error; } return null; };
      const project = (id, more) => ({ id, kind: 'repairProject', boardId: 'a600-rev2a', name: id, revision: 0, ...more });
      const part = (id, projectId) => ({ id: projectId + ':' + id, projectId, boardId: 'a600-rev2a', type: 'created' });
      const stores = ['projects', 'projectEvents', 'verifiedTraces', 'attachments'];
      const all = async () => { const ids = []; for (const name of stores) ids.push((await storage.getAll(name)).map(r => r.id + (r.revision ? '@' + r.revision : '')).join(' ')); return ids.join(' | '); };
      const open = async () => Object.keys(await storage.getPreferences()).filter(key => key.startsWith(storage.OPEN_PROJECT)).join(' ');

      // Saving: the revision goes up, and an old one is refused with nothing written.
      const first = await storage.saveProject(project('p'), { events: [part('e1', 'p')] });
      assert(first.revision === 1 && first.schemaVersion === 1, 'A new project should have revision 1');
      const second = await storage.saveProject({ ...first, name: 'P2' }, { events: [part('e2', 'p')], tests: [part('t1', 'p')] });
      assert(second.revision === 2 && await all() === 'p@2 | p:e1 p:e2 | p:t1 | ', 'A save should write the project and its parts: ' + await all());
      // Clearing tests: only those that are named, and only of the project itself.
      const cleared = await storage.saveProject(project('c'), { tests: [part('t1', 'c'), part('t2', 'c')] });
      await storage.saveProject(cleared, { cleared: ['c:t1', 'c:none', 'p:t1'] });
      assert(await all() === 'c@2 p@2 | p:e1 p:e2 | c:t2 p:t1 | ', 'Clearing should delete the tests that are named, of that project: ' + await all()); await storage.deleteProject('c');
      let error = await failure(() => storage.saveProject({ ...first, name: 'Older' }, { events: [part('e3', 'p')] }));
      assert(error?.name === 'ProjectChangedError' && await all() === 'p@2 | p:e1 p:e2 | p:t1 | ' && (await storage.get('projects', 'p')).name === 'P2', 'A save from an older copy should change nothing: ' + error);
      error = await failure(() => storage.saveProject(project('p')));
      assert(error?.name === 'ProjectChangedError', 'A new project should not replace one with its ID');
      error = await failure(() => storage.saveProject({ ...second, name: 'Lost' }, { events: [part('e4', 'p'), part('e1', 'p')] }));
      assert(error && await all() === 'p@2 | p:e1 p:e2 | p:t1 | ' && (await storage.get('projects', 'p')).name === 'P2', 'History that would be written over should stop the whole save: ' + await all());
      // Two saves at the same moment, as from two tabs: one wins, and the other is told.
      const race = await Promise.allSettled([storage.saveProject({ ...second, name: 'A' }), storage.saveProject({ ...second, name: 'B' })]);
      assert(race.filter(r => r.status === 'fulfilled').length === 1 && race.find(r => r.status === 'rejected').reason.name === 'ProjectChangedError', 'Two saves of one revision should not both win');
      for (const bad of [{ ...second, kind: 'savedTraces' }, { ...second, id: '' }, { ...second, revision: '3' }, null]) assert(await failure(() => storage.saveProject(bad)), 'A project that is not one was saved');
      assert(await failure(() => storage.saveProject(project('q'), { events: [part('e', 'p')] })) && !await storage.get('projects', 'q'), 'A part of another project was saved');

      // Deleting one: its parts go with it, and it is no longer open. Another project and a saved set stay.
      await storage.saveProject(project('q'), { events: [part('e1', 'q')], tests: [part('t1', 'q')] });
      await storage.put('attachments', part('a1', 'p')); await storage.put('attachments', part('a1', 'q'));
      await storage.put('projects', { id: 's', kind: 'savedTraces', boardId: 'a600-rev2a', name: 'S' });
      await storage.setPreference(storage.OPEN_PROJECT + 'a600-rev2a', 'p'); await storage.setPreference(storage.OPEN_PROJECT + 'a500-rev8a', 'q'); await storage.setPreference('pcbColour', 'black');
      const before = await all(), drop = IDBObjectStore.prototype.delete;
      IDBObjectStore.prototype.delete = function (...args) { const request = drop.apply(this, args); this.transaction.abort(); return request; };
      error = await failure(() => storage.deleteProject('p')); IDBObjectStore.prototype.delete = drop;
      assert(error && await all() === before && (await open()).split(' ').length === 2, 'A failed deletion removed something: ' + await all());
      assert(await failure(() => storage.deleteProject('s')) && await all() === before, 'A saved set of traces is not a project');
      await storage.deleteProject('p');
      assert(await all() === 'q@1 s | q:e1 | q:t1 | q:a1' && await open() === storage.OPEN_PROJECT + 'a500-rev8a', 'Deleting one project: ' + await all() + ', open: ' + await open());
      error = await failure(() => storage.saveProject(second));
      assert(error?.name === 'ProjectGoneError' && !await storage.get('projects', 'p'), 'A late save brought a deleted project back');

      // An import replaces a project's parts with those of the file, in the same transaction.
      let seen = await storage.getAll('projects');
      const cut = await failure(() => storage.putAllIfUnchanged('projects', [project('q', { revision: 2 })], seen, { projectEvents: [part('new', 'q'), { projectId: 'q' }] }));
      assert(cut && await all() === 'q@1 s | q:e1 | q:t1 | q:a1', 'A stopped import left a project without its parts: ' + await all());
      await storage.putAllIfUnchanged('projects', [project('q', { revision: 2 }), project('r', { revision: 1 })], seen, { projectEvents: [part('e1', 'q'), part('e9', 'q'), part('e1', 'r')] });
      assert(await all() === 'q@2 r@1 s | q:e1 q:e9 r:e1 |  | ', 'An import should replace the parts of a project: ' + await all());
      assert(await failure(async () => storage.putAllIfUnchanged('projects', [], await storage.getAll('projects'), { preferences: [] })), 'Only the stores of projects can be written with them');
      seen = await storage.getAll('projects');
      await storage.saveProject({ ...await storage.get('projects', 'r') }, { events: [part('e2', 'r')] });
      error = await failure(() => storage.putAllIfUnchanged('projects', [project('r', { revision: 2 })], seen));
      assert(error?.name === 'StoreChangedError', 'A change to the history of a project should count as a change');

      // By type: saved traces without projects, then projects without saved traces, also of a kind that is not known.
      await storage.deleteData(['traces']);
      assert(await all() === 'q@2 r@2 | q:e1 q:e9 r:e1 r:e2 |  | ', 'Deleting saved traces should leave the projects: ' + await all());
      await storage.put('projects', { id: 'late', kind: 'savedTraces' }); assert(!await storage.get('projects', 'late'), 'A late save put a set back');
      assert((await storage.saveProject({ ...await storage.get('projects', 'r') })).revision === 3, 'A project should still be saved after the saved traces have gone');
      return { saves: 'PASS', deleteOne: 'PASS', import: 'PASS' };
    });
    await page.reload();
    await page.addScriptTag({ path: storagePath });
    await page.evaluate(async () => {
      const assert = (condition, message) => { if (!condition) throw new Error(message); };
      const storage = window.PCBStorage, ids = async name => (await storage.getAll(name)).map(r => r.id).join(' ');
      await storage.put('projects', { id: 's', kind: 'savedTraces' }); await storage.put('projects', { id: 'mystery', kind: 'later' }); await storage.put('verifiedTraces', { id: 'loose' });
      await storage.setBoardView('a600-rev2a', {});
      const drop = IDBCursor.prototype.delete; let error = null;
      IDBCursor.prototype.delete = function () { const request = drop.call(this); this.source.transaction.abort(); return request; };
      try { await storage.deleteData(['projects']); } catch (failed) { error = failed; } IDBCursor.prototype.delete = drop;
      assert(error && await ids('projects') === 'mystery q r s' && await ids('verifiedTraces') === 'loose', 'A failed deletion removed something: ' + await ids('projects'));
      await storage.deleteData(['projects']);
      const preferences = await storage.getPreferences();
      assert(await ids('projects') === 's' && !await ids('projectEvents') && !await ids('verifiedTraces') && (await storage.getAll('boardViews')).length === 1, 'Deleting projects should leave the saved traces: ' + await ids('projects'));
      assert(JSON.stringify(preferences) === '{"pcbColour":"black"}', 'No project should be open, and the other settings kept: ' + JSON.stringify(preferences));
      await storage.setPreference(storage.OPEN_PROJECT + 'a600-rev2a', 'q'); await storage.setPreference('pcbColour', 'white'); await storage.put('projects', { id: 's2', kind: 'savedTraces' });
      error = null; try { await storage.saveProject({ id: 'q', kind: 'repairProject', revision: 2 }); } catch (failed) { error = failed; }
      assert(error && JSON.stringify(await storage.getPreferences()) === '{"pcbColour":"white"}' && await ids('projects') === 's s2', 'After deleting projects, only they should be refused');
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

      await window.PCBStorage.setPreference('kept', 1);
      const mustReject = [
        () => window.PCBStorage.put('projects', { id: 'p1' }),
        () => window.PCBStorage.putAllIfUnchanged('projects', [{ id: 'p1' }], []),
        () => window.PCBStorage.add('projectEvents', { id: 'e1' }),
        () => window.PCBStorage.saveProject({ id: 'p1', kind: 'repairProject', revision: 0 }),
        () => window.PCBStorage.deleteProject('p1'),
        () => window.PCBStorage.getByIndex('projects', 'boardId', 'a600-rev2a')
      ];
      for (const operation of mustReject) {
        let rejected = false;
        try { await operation(); } catch { rejected = true; }
        assert(rejected, 'Structured storage operation unexpectedly succeeded in fallback mode');
      }
      await window.PCBStorage.deleteData(['views']);
      assert((await window.PCBStorage.getAll('boardViews')).length === 0 && await window.PCBStorage.getPreference('kept') === 1, 'Deleting board views should delete those only in fallback mode');
      await window.PCBStorage.deleteData();
      await window.PCBStorage.setPreference('late', 1);
      assert((await window.PCBStorage.getAll('preferences')).length + (await window.PCBStorage.getAll('boardViews')).length === 0, 'Deleting everything left something in fallback mode');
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

    assert(!errors.length, 'Page errors: ' + errors.join(' | '));
    return { boardLoaded: 'a500-rev8a', validPreferencesKept: true, corruptBoardViewIgnored: true };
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
          allOrNothing: await allOrNothingChecks(browser, url, storagePath),
          projects: await projectChecks(browser, url, storagePath),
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
