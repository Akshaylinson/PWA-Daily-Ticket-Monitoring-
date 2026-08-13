import { DB_NAME, DB_VERSION, STORES } from './constants.js';
import { todayISO } from './utils.js';

let dbPromise;

function openRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror  = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror    = () => reject(tx.error);
    tx.onabort    = () => reject(tx.error);
  });
}

export async function openDB() {
  if (dbPromise) {
    try {
      const db = await dbPromise;
      if (!db.objectStoreNames.contains(STORES.adminNotes)) {
        db.close();
        dbPromise = null;
        await new Promise((res, rej) => {
          const del = indexedDB.deleteDatabase(DB_NAME);
          del.onsuccess = () => res();
          del.onerror   = () => rej(del.error);
          del.onblocked = () => res(); // proceed anyway
        });
      }
    } catch { dbPromise = null; }
  }
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (e) => {
        const db  = request.result;
        const old = e.oldVersion;

        // Only drop+recreate the autoIncrement stores when upgrading from the
        // very first schema (old < 2). For all later upgrades just add missing stores.
        if (old < 2) {
          ['employees', 'tickets', 'history', 'stickyNotes'].forEach(name => {
            if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
          });
        }

        if (!db.objectStoreNames.contains(STORES.employees)) {
          const employees = db.createObjectStore(STORES.employees, { keyPath: 'uuid' });
          employees.createIndex('username', 'username', { unique: false });
          employees.createIndex('role', 'role', { unique: false });
          employees.createIndex('created_at', 'created_at', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.tickets)) {
          const tickets = db.createObjectStore(STORES.tickets, { keyPath: 'id' });
          tickets.createIndex('status',        'status',        { unique: false });
          tickets.createIndex('planned_date',  'planned_date',  { unique: false });
          tickets.createIndex('employee_uuid', 'employee_uuid', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.history)) {
          const history = db.createObjectStore(STORES.history, { keyPath: 'id' });
          history.createIndex('timestamp', 'timestamp', { unique: false });
          history.createIndex('ticket_id', 'ticket_id', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.stickyNotes)) {
          const notes = db.createObjectStore(STORES.stickyNotes, { keyPath: 'id' });
          notes.createIndex('updated_timestamp', 'updated_timestamp', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains(STORES.journal)) {
          const journal = db.createObjectStore(STORES.journal, { keyPath: 'date' });
          journal.createIndex('updated_timestamp', 'updated_timestamp', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.profile)) {
          db.createObjectStore(STORES.profile, { keyPath: 'id' });
        }

        if (!db.objectStoreNames.contains(STORES.presence)) {
          db.createObjectStore(STORES.presence, { keyPath: 'date' });
        }

        if (!db.objectStoreNames.contains(STORES.adminNotes)) {
          const adminNotes = db.createObjectStore(STORES.adminNotes, { keyPath: 'id' });
          adminNotes.createIndex('created_at', 'created_at', { unique: false });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror   = () => reject(request.error);
    });
  }
  return dbPromise;
}

async function storeAction(storeName, mode, action) {
  const db    = await openDB();
  const tx    = db.transaction(storeName, mode);
  const store = tx.objectStore(storeName);
  const result = await action(store, tx);
  await transactionDone(tx);
  return result;
}

export const getAll    = (s)       => storeAction(s, 'readonly',  store => openRequest(store.getAll()));
export const getByKey  = (s, key)  => storeAction(s, 'readonly',  store => openRequest(store.get(key)));
export const put       = (s, val)  => storeAction(s, 'readwrite', store => openRequest(store.put(val)));
export const add       = (s, val)  => storeAction(s, 'readwrite', store => openRequest(store.add(val)));
export const remove    = (s, key)  => storeAction(s, 'readwrite', store => openRequest(store.delete(key)));
export const clear     = (s)       => storeAction(s, 'readwrite', store => openRequest(store.clear()));

export async function bulkPut(storeName, items) {
  return storeAction(storeName, 'readwrite', async (store) => {
    for (const item of items) store.put(item);
  });
}

export async function getSettingsMap() {
  const rows = await getAll(STORES.settings);
  return rows.reduce((acc, r) => { acc[r.key] = r.value; return acc; }, {});
}

export async function upsertSettings(map) {
  const entries = Object.entries(map).map(([key, value]) => ({ key, value }));
  await bulkPut(STORES.settings, entries);
}

export const getPresenceEntries = () => getAll(STORES.presence);
export const upsertPresence = (date = todayISO(), timestamp = Date.now(), dirty = false) =>
  put(STORES.presence, { date, timestamp, _dirty: dirty });
