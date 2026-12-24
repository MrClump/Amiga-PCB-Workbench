// Versioned local storage service. Static board data remains separate from user data.
(function(global){
  'use strict';

  // Legacy database and localStorage keys are intentionally stable: renaming them would hide existing saved preferences and board views.
  const DB_NAME = 'amiga-pcb-prowler';
  const DB_VERSION = 1;
  const STORE_NAMES = [
    'preferences',
    'boardViews',
    'projects',
    'projectEvents',
    'verifiedTraces',
    'attachments'
  ];
  const LOCAL_PREFIX = 'amiga-pcb-prowler:v1:';
  const SIMPLE_STORES = new Set(['preferences', 'boardViews']);
  const memory = {
    preferences: new Map(),
    boardViews: new Map()
  };

  let db = null;
  let mode = 'uninitialised';
  let initPromise = null;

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
    const value = Object.assign({ schemaVersion: 1 }, record);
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
    const value = Object.assign({ schemaVersion: 1 }, record || {});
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
    init, describe, get, getAll, getByIndex, put, add, remove,
    getPreferences, getPreference, setPreference, getBoardView, setBoardView
  });
})(window);