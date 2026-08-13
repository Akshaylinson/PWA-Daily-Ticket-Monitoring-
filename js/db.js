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
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = (e) => {
        const db  = request.result;
        const old = e.oldVersion;

        // Drop old stores that used autoIncrement so we can recreate with string keyPath
        ['employees', 'tickets', 'history', 'stickyNotes'].forEach(name => {
          if (db.objectStoreNames.contains(name)) db.deleteObjectStore(name);
        });

        // employees — string UUID key
        const employees = db.createObjectStore(STORES.employees, { keyPath: 'uuid' });
        employees.createIndex('username', 'username', { unique: false });
        employees.createIndex('role', 'role', { unique: false });
        employees.createIndex('created_at', 'created_at', { unique: false });

        // tickets — string UUID key (from GAS or local uid())
        const tickets = db.createObjectStore(STORES.tickets, { keyPath: 'id' });
        tickets.createIndex('status',       'status',       { unique: false });
        tickets.createIndex('planned_date', 'planned_date', { unique: false });
        tickets.createIndex('employee_uuid','employee_uuid',{ unique: false });

        // history — string UUID key
        const history = db.createObjectStore(STORES.history, { keyPath: 'id' });
        history.createIndex('timestamp', 'timestamp', { unique: false });
        history.createIndex('ticket_id', 'ticket_id', { unique: false });

        // stickyNotes — string UUID key
        const notes = db.createObjectStore(STORES.stickyNotes, { keyPath: 'id' });
        notes.createIndex('updated_timestamp', 'updated_timestamp', { unique: false });

        // settings — unchanged
        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'key' });
        }

        // journal — unchanged (keyPath: 'date')
        if (!db.objectStoreNames.contains(STORES.journal)) {
          const journal = db.createObjectStore(STORES.journal, { keyPath: 'date' });
          journal.createIndex('updated_timestamp', 'updated_timestamp', { unique: false });
        }

        // profile — unchanged
        if (!db.objectStoreNames.contains(STORES.profile)) {
          db.createObjectStore(STORES.profile, { keyPath: 'id' });
        }

        // presence — unchanged
        if (!db.objectStoreNames.contains(STORES.presence)) {
          db.createObjectStore(STORES.presence, { keyPath: 'date' });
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
