// Versioned local storage service. Static board data remains separate from user data.
(function(global){
  'use strict';

  // Legacy database and localStorage keys are intentionally stable: renaming them would hide existing saved preferences and board views.
  // Capturing the walkthrough (issue #322): its player uses a database of its own, emptied first, so nothing of the user's is read or written.
  const TOUR = Boolean(global.PCBTour); // Set only by tour-player/tour.js, which the app does not load.
  const DB_NAME = TOUR ? 'amiga-pcb-prowler-tour' : 'amiga-pcb-prowler';
  const DB_VERSION = 1;
  // The types of data that the user can delete. typesOf() says which of them each record belongs to.
  const DATA_TYPES = ['settings', 'views', 'traces', 'projects'];
  const STORE_NAMES = ['preferences', 'boardViews', 'projects', 'projectEvents', 'verifiedTraces', 'attachments'];
  const PROJECT_PARTS = ['projectEvents', 'verifiedTraces', 'attachments']; // Each record has the projectId of its project.
  const SAVED_TRACES = 'savedTraces'; // Repair projects and saved sets of traces share the projects store, so their kind matters.
  // The preference that remembers which project is open on a board, followed by the board's ID (issue #282).
  const OPEN_PROJECT = 'openProject:';
  const LOCAL_PREFIX = 'amiga-pcb-prowler:v1:';
  const BENCHMARK_KEY = 'pcb-benchmark'; // Kept in sessionStorage by js/benchmark.js.
  const NOTES_KEY = 'pcb-project-notes'; // Kept in sessionStorage by js/projects.js.
  const OPEN_TEST = TOUR ? 'pcb-open-test-tour' : 'pcb-open-test'; // Kept in sessionStorage by js/guided-test.js.
  const SIMPLE_STORES = new Set(['preferences', 'boardViews']);
  const memory = {
    preferences: new Map(),
    boardViews: new Map()
  };

  let db = null;
  let mode = 'uninitialised';
  let initPromise = null;
  let cleared = new Set(); // The types deleted by deleteData(): nothing more of them is written until the page is loaded again.

  // Stored records are untrusted: developer tools, an extension or another page in the same origin can write anything.
  // Only plain, non-array objects are treated as records (issue #130).
  function isPlainRecord(value){
    return value !== null && typeof value === 'object' && !Array.isArray(value);
  }

  // A missing record keeps its existing value (null or undefined); anything else that is not a plain object becomes null.
  function sanitiseRecord(value){
    return value === null || value === undefined || isPlainRecord(value) ? value : null;
  }

  function validateStore(name){
    if(!STORE_NAMES.includes(name)) throw new Error('Unknown Workbench storage store: ' + name);
  }

  // A record goes when any of its types is deleted. Anything in the projects store that is not a saved set of traces,
  // such as a kind that this version does not know, counts as a project, so that nothing is missed.
  function typesOf(store, record){
    if(store === 'boardViews') return ['views'];
    if(store === 'preferences') return String(record.key).startsWith(OPEN_PROJECT) ? ['settings', 'projects'] : ['settings'];
    return [store === 'projects' && record.kind === SAVED_TRACES ? 'traces' : 'projects'];
  }
  const isCleared = (store, record) => typesOf(store, record).some(type => cleared.has(type));

  function hasLocalStorage(){
    try {
      const key = LOCAL_PREFIX + 'probe';
      global.localStorage.setItem(key, '1');
      global.localStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function hasSessionStorage(){
    try {
      const key = LOCAL_PREFIX + 'session-probe';
      global.sessionStorage.setItem(key, '1');
      global.sessionStorage.removeItem(key);
      return true;
    } catch {
      return false;
    }
  }

  function fallbackStorage(){
    return mode === 'localStorage' ? global.localStorage : global.sessionStorage;
  }

  function openDatabase(){
    return new Promise((resolve, reject) => {
      if(!global.indexedDB){
        reject(new Error('IndexedDB is not available in this browser context.'));
        return;
      }
      let request;
      try {
        if(TOUR) global.indexedDB.deleteDatabase(DB_NAME);
        request = global.indexedDB.open(DB_NAME, DB_VERSION);
      } catch(error) {
        reject(error);
        return;
      }
      request.onupgradeneeded = () => {
        const database = request.result;
        const create = (name, options) => database.objectStoreNames.contains(name)
          ? request.transaction.objectStore(name)
          : database.createObjectStore(name, options);
        create('preferences', { keyPath: 'key' });
        create('boardViews', { keyPath: 'boardId' });
        const projects = create('projects', { keyPath: 'id' });
        if(!projects.indexNames.contains('boardId')) projects.createIndex('boardId', 'boardId', { unique: false });
        if(!projects.indexNames.contains('updatedAt')) projects.createIndex('updatedAt', 'updatedAt', { unique: false });
        const events = create('projectEvents', { keyPath: 'id' });
        for(const field of ['projectId','boardId','createdAt']){
          if(!events.indexNames.contains(field)) events.createIndex(field, field, { unique: false });
        }
        const verified = create('verifiedTraces', { keyPath: 'id' });
        for(const field of ['projectId','boardId','traceId']){
          if(!verified.indexNames.contains(field)) verified.createIndex(field, field, { unique: false });
        }
        const attachments = create('attachments', { keyPath: 'id' });
        for(const field of ['projectId','createdAt']){
          if(!attachments.indexNames.contains(field)) attachments.createIndex(field, field, { unique: false });
        }
      };
      request.onerror = () => reject(request.error || new Error('Unable to open IndexedDB.'));
      request.onblocked = () => reject(new Error('IndexedDB upgrade is blocked by another open Workbench tab.'));
      request.onsuccess = () => {
        const database = request.result;
        database.onversionchange = () => {
          database.close();
          if(db === database){
            db = null;
            mode = hasLocalStorage() ? 'localStorage' : hasSessionStorage() ? 'sessionStorage' : 'memory';
            initPromise = Promise.resolve(describe());
          }
        };
        resolve(database);
      };
    });
  }

  async function init(){
    if(initPromise) return initPromise;
    initPromise = (async() => {
      try {
        db = await openDatabase();
        mode = 'indexeddb';
      } catch(error) {
        db = null;
        mode = hasLocalStorage() ? 'localStorage' : hasSessionStorage() ? 'sessionStorage' : 'memory';
        console.warn('Workbench IndexedDB unavailable; using ' + mode + ' for preferences and board views.', error);
      }
      return describe();
    })();
    return initPromise;
  }

  function describe(){
    return {
      mode,
      structuredDataAvailable: mode === 'indexeddb',
      projectStorageAvailable: mode === 'indexeddb',
      note: mode === 'indexeddb'
        ? 'Structured local storage is available.'
        : mode === 'localStorage'
          ? 'Small preferences and board views can be persisted in this context.'
          : mode === 'sessionStorage'
            ? 'Preferences and board views last only for this browser tab session.'
            : 'Persistent browser storage is unavailable in this context.'
    };
  }

  function storageKey(store, key){
    return LOCAL_PREFIX + store + ':' + encodeURIComponent(String(key));
  }

  function localGet(store, key){
    if(mode === 'localStorage' || mode === 'sessionStorage'){
      try {
        const raw = fallbackStorage().getItem(storageKey(store, key));
        return raw === null ? null : sanitiseRecord(JSON.parse(raw));
      } catch(error) {
        console.warn('Workbench local preference read failed.', error);
        return null;
      }
    }
    return memory[store]?.get(String(key)) ?? null;
  }

  function localPut(store, key, value){
    if(!SIMPLE_STORES.has(store)){
      throw new Error('Projects, verification records and attachments require IndexedDB. ' +
        'This browser context only supports preference storage.');
    }
    if(mode === 'localStorage' || mode === 'sessionStorage'){
      fallbackStorage().setItem(storageKey(store, key), JSON.stringify(value));
    } else {
      memory[store].set(String(key), value);
    }
    return value;
  }

  function localGetAll(store){
    if(!SIMPLE_STORES.has(store)) return [];
    if(mode === 'memory') return [...memory[store].values()];
    const prefix = LOCAL_PREFIX + store + ':';
    const records = [];
    let storage;
    let length = 0;
    try {
      storage = fallbackStorage();
      length = storage.length;
    } catch(error) {
      console.warn('Workbench local preference listing failed.', error);
      return records;
    }
    // Each record is read in its own try, so one corrupt record cannot hide the records after it.
    for(let i=0; i<length; i++){
      try {
        const key = storage.key(i);
        if(!key || !key.startsWith(prefix)) continue;
        const raw = storage.getItem(key);
        if(raw === null) continue;
        const record = JSON.parse(raw);
        if(isPlainRecord(record)) records.push(record);
        else console.warn('Workbench ignored a stored ' + store + ' record that is not an object.');
      } catch(error) {
        console.warn('Workbench ignored an unreadable stored ' + store + ' record.', error);
      }
    }
    return records;
  }

  function runRequest(store, transactionMode, makeRequest){
    return new Promise((resolve, reject) => {
      let result;
      let transaction;
      try {
        transaction = db.transaction(store, transactionMode);
        const request = makeRequest(transaction.objectStore(store));
        request.onsuccess = () => { result = request.result; };
        request.onerror = () => reject(request.error || new Error('IndexedDB request failed.'));
        transaction.oncomplete = () => resolve(result);
        transaction.onerror = () => reject(transaction.error || new Error('IndexedDB transaction failed.'));
        transaction.onabort = () => reject(transaction.error || new Error('IndexedDB transaction aborted.'));
      } catch(error) {
        reject(error);
      }
    });
  }

  // Runs work(store, stop) in one transaction, where store(name) gives an object store. If a request fails, work throws
  // or stop(error) is called, nothing in it is written.
  function allOrNothing(stores, work){
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(stores, 'readwrite');
      let failure = null, result;
      const stop = error => { failure = failure || error; try { transaction.abort(); } catch {} };
      transaction.oncomplete = () => resolve(result);
      transaction.onabort = () => reject(failure || transaction.error || new Error('IndexedDB transaction aborted.'));
      // An error thrown inside a request's own handler would otherwise be reported as an error of the page.
      const then = (request, next) => { request.onsuccess = () => { try { next(request.result); } catch(error) { stop(error); } }; };
      try { work({ store: name => transaction.objectStore(name), then, stop, done: value => { result = value; } }); }
      catch(error) { stop(error); }
    });
  }
  function namedError(name, message){ const error = new Error(message); error.name = name; return error; }
  const withVersion = record => Object.assign({ schemaVersion: 1 }, record);
  function requireProjects(){
    if(!db) throw new Error('Structured project data requires IndexedDB in this browser context.');
  }
  function requireWritable(store, records){
    if(!records.every(isPlainRecord)) throw new TypeError('Record objects are required.');
    if(records.some(record => isCleared(store, record))) throw new Error('The saved data has been deleted. Load the page again.');
  }
  // Deletes what a cursor over source finds, where wanted(record) is true.
  function deleteEach({ then }, source, range, wanted = () => true){
    then(source.openCursor(range), cursor => {
      if(!cursor) return;
      if(wanted(cursor.value)) cursor.delete();
      cursor.continue();
    });
  }
  const openProjectKeys = () => global.IDBKeyRange.bound(OPEN_PROJECT, OPEN_PROJECT + '\uffff');

  // Writes several records in one transaction, or none of them (issue #280). `seen` is what getAll(store) gave when
  // the user was shown what would happen. If the store has changed since, nothing is written, and the error's
  // name is 'StoreChangedError'. For the projects store, `parts` can hold records of the stores of PROJECT_PARTS:
  // whatever those stores had for a project that is written is replaced by them (issue #282). Every change to a
  // project's parts also changes the project, so comparing the projects is enough.
  async function putAllIfUnchanged(store, records, seen, parts = {}){
    await init();
    validateStore(store);
    requireProjects();
    requireWritable(store, records);
    const names = Object.keys(parts);
    if(names.some(name => store !== 'projects' || !PROJECT_PARTS.includes(name))) throw new Error('Only projects have parts.');
    for(const name of names) requireWritable(name, parts[name]);
    const expected = JSON.stringify(seen), projects = store === 'projects' ? records.filter(record => record.kind !== SAVED_TRACES) : [];
    await allOrNothing(store === 'projects' ? [store, ...PROJECT_PARTS] : [store], tx => {
      tx.then(tx.store(store).getAll(), found => {
        if(JSON.stringify(found.filter(isPlainRecord)) !== expected) throw namedError('StoreChangedError', 'The saved data has changed since it was read.');
        for(const record of records) tx.store(store).put(withVersion(record));
        // The new parts are written once the old ones of every project have gone, because they can have the same IDs.
        const putParts = () => { for(const name of names) for(const record of parts[name]) tx.store(name).put(withVersion(record)); };
        let left = projects.length * PROJECT_PARTS.length;
        if(!left) putParts();
        for(const { id } of projects) for(const name of PROJECT_PARTS){
          tx.then(tx.store(name).index('projectId').getAllKeys(id), keys => {
            for(const key of keys) tx.store(name).delete(key);
            if(!--left) putParts();
          });
        }
      });
    });
  }

  // Creates or saves a repair project, with any new history entries and test records, in one transaction (issue #282).
  // project.revision is that of the project as this page last read or saved it, or 0 for a new one. If the stored one
  // has another, a different tab has saved it since: nothing is written, and the error's name is 'ProjectChangedError'.
  // If it is no longer there the name is 'ProjectGoneError'. Returns the project as saved, with its next revision.
  async function saveProject(project, { events = [], tests = [], cleared = [] } = {}){
    await init();
    requireProjects();
    requireWritable('projects', [project]);
    const parts = [...events, ...tests];
    requireWritable('projectEvents', parts);
    if(project.kind === SAVED_TRACES || typeof project.id !== 'string' || !project.id || !Number.isSafeInteger(project.revision) || project.revision < 0) throw new TypeError('A project with an ID and a revision is required.');
    if(parts.some(part => part.projectId !== project.id)) throw new TypeError('A record belongs to another project.');
    const saved = Object.assign(withVersion(project), { revision: project.revision + 1 });
    return allOrNothing(['projects', 'projectEvents', 'verifiedTraces'], tx => {
      tx.then(tx.store('projects').get(project.id), there => {
        if(!there && project.revision) throw namedError('ProjectGoneError', 'The project has been deleted.');
        if(there && (there.kind !== project.kind || there.revision !== project.revision)) throw namedError('ProjectChangedError', 'The project has changed since it was read.');
        tx.store('projects').put(saved);
        for(const event of events) tx.store('projectEvents').add(withVersion(event)); // History is only added to.
        for(const test of tests) tx.store('verifiedTraces').put(withVersion(test));
        for(const id of cleared) tx.then(tx.store('verifiedTraces').get(id), test => { if(test?.projectId === project.id) tx.store('verifiedTraces').delete(id); });
        tx.done(saved);
      });
    });
  }

  // Deletes a project with its history, tests and attachments in one transaction, and forgets that it was open. Sets of
  // traces that were added to it are kept.
  async function deleteProject(id){
    await init();
    requireProjects();
    await allOrNothing(['projects', 'preferences', ...PROJECT_PARTS], tx => {
      tx.then(tx.store('projects').get(id), there => {
        if(there?.kind === SAVED_TRACES) throw new TypeError('This is not a project.');
        tx.store('projects').delete(id);
        for(const name of PROJECT_PARTS) deleteEach(tx, tx.store(name).index('projectId'), id);
        deleteEach(tx, tx.store('preferences'), openProjectKeys(), record => record.value === id);
      });
    });
  }

  // The app's own keys for these stores in localStorage or sessionStorage, and no others.
  function clearFallback(storage, stores){
    const prefixes = stores.map(name => LOCAL_PREFIX + name + ':');
    const keys = [];
    for(let i=0; i<storage.length; i++) keys.push(storage.key(i));
    for(const key of keys){
      if(key && (prefixes.some(prefix => key.startsWith(prefix)) || key === BENCHMARK_KEY && stores.includes('preferences') || (key === NOTES_KEY || key === OPEN_TEST) && stores.includes('projectEvents'))) storage.removeItem(key);
    }
  }

  // Deletes the types of data named, or everything the app has stored in this browser (issue #280), in one transaction,
  // so if it fails nothing has gone. The database itself stays: deleting it would wait for every other open tab. From
  // then on this page writes nothing of those types, so a save that was waiting cannot put its old state back; load
  // the page again afterwards.
  async function deleteData(types = DATA_TYPES){
    await init();
    if(!types.length || !types.every(type => DATA_TYPES.includes(type))) throw new Error('Unknown type of data to delete.');
    const has = type => types.includes(type), before = cleared;
    const whole = [...(has('settings') ? ['preferences'] : []), ...(has('views') ? ['boardViews'] : []),
      ...(has('traces') && has('projects') ? ['projects'] : []), ...(has('projects') ? PROJECT_PARTS : [])];
    const partly = ['projects', 'preferences'].filter(name => !whole.includes(name) && (has('projects') || name === 'projects' && has('traces')));
    cleared = new Set([...before, ...types]);
    try {
      if(db) await allOrNothing([...whole, ...partly], tx => {
        for(const name of whole) tx.store(name).clear();
        for(const name of partly) deleteEach(tx, tx.store(name), name === 'preferences' ? openProjectKeys() : null, record => typesOf(name, record).some(has));
      });
      // Settings can be left here from a time when IndexedDB could not be used.
      for(const kind of ['localStorage', 'sessionStorage']){
        try { clearFallback(global[kind], whole); }
        catch(error) { if(mode === kind) throw error; }
      }
      for(const name of whole) memory[name]?.clear();
    } catch(error) {
      cleared = before;
      throw error;
    }
  }

  async function get(store, key){
    await init();
    validateStore(store);
    if(db) return sanitiseRecord(await runRequest(store, 'readonly', objectStore => objectStore.get(key)));
    return localGet(store, key);
  }

  async function getAll(store){
    await init();
    validateStore(store);
    if(db) return (await runRequest(store, 'readonly', objectStore => objectStore.getAll())).filter(isPlainRecord);
    return localGetAll(store);
  }

  async function getByIndex(store, indexName, value){
    await init();
    validateStore(store);
    if(!db) throw new Error('IndexedDB is required for indexed project data.');
    return runRequest(store, 'readonly', objectStore => objectStore.index(indexName).getAll(value));
  }

  async function put(store, record){
    await init();
    validateStore(store);
    if(!record || typeof record !== 'object') throw new TypeError('A record object is required.');
    if(isCleared(store, record)) return undefined;
    const value = withVersion(record);
    if(db) return runRequest(store, 'readwrite', objectStore => objectStore.put(value));
    const key = store === 'preferences' ? value.key : store === 'boardViews' ? value.boardId : null;
    if(key === null || key === undefined) {
      throw new Error('Structured project data requires IndexedDB in this browser context.');
    }
    localPut(store, key, value);
    return key;
  }

  async function add(store, record){
    await init();
    validateStore(store);
    if(!db) throw new Error('Append-only project history requires IndexedDB in this browser context.');
    if(isCleared(store, record || {})) return undefined;
    const value = withVersion(record || {});
    return runRequest(store, 'readwrite', objectStore => objectStore.add(value));
  }

  async function remove(store, key){
    await init();
    validateStore(store);
    if(db) return runRequest(store, 'readwrite', objectStore => objectStore.delete(key));
    if(!SIMPLE_STORES.has(store)) throw new Error('IndexedDB is required for this data.');
    if(mode === 'localStorage' || mode === 'sessionStorage') fallbackStorage().removeItem(storageKey(store, key));
    else memory[store].delete(String(key));
  }

  async function getPreferences(){
    const records = await getAll('preferences');
    return Object.fromEntries(records
      .filter(record => isPlainRecord(record) && typeof record.key === 'string')
      .map(record => [record.key, record.value]));
  }

  async function getPreference(key, fallback){
    const record = await get('preferences', key);
    return record && Object.prototype.hasOwnProperty.call(record, 'value')
      ? record.value : fallback;
  }

  async function setPreference(key, value){
    return put('preferences', { key, value, updatedAt: new Date().toISOString() });
  }

  async function getBoardView(boardId){
    return get('boardViews', boardId);
  }

  async function setBoardView(boardId, view){
    return put('boardViews', Object.assign({}, view, {
      boardId,
      updatedAt: new Date().toISOString()
    }));
  }

  global.PCBStorage = Object.freeze({
    OPEN_PROJECT, OPEN_TEST, init, describe, get, getAll, getByIndex, put, putAllIfUnchanged, add, remove, saveProject, deleteProject, deleteData,
    getPreferences, getPreference, setPreference, getBoardView, setBoardView
  });
})(window);