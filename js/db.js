import { DB_NAME, DB_VERSION, STORES } from './constants.js';
import { todayISO } from './utils.js';

let dbPromise;

function openRequest(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function openDB() {
  if (!dbPromise) {
    dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);
      request.onupgradeneeded = () => {
        const db = request.result;

        if (!db.objectStoreNames.contains(STORES.tickets)) {
          const tickets = db.createObjectStore(STORES.tickets, { keyPath: 'id', autoIncrement: true });
          tickets.createIndex('status', 'status', { unique: false });
          tickets.createIndex('planned_date', 'planned_date', { unique: false });
          tickets.createIndex('created_date', 'created_date', { unique: false });
          tickets.createIndex('category', 'category', { unique: false });
          tickets.createIndex('priority', 'priority', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.settings)) {
          db.createObjectStore(STORES.settings, { keyPath: 'key' });
        }

        if (!db.objectStoreNames.contains(STORES.history)) {
          const history = db.createObjectStore(STORES.history, { keyPath: 'id', autoIncrement: true });
          history.createIndex('timestamp', 'timestamp', { unique: false });
          history.createIndex('ticket_id', 'ticket_id', { unique: false });
          history.createIndex('action', 'action', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.journal)) {
          const journal = db.createObjectStore(STORES.journal, { keyPath: 'date' });
          journal.createIndex('updated_timestamp', 'updated_timestamp', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.stickyNotes)) {
          const stickyNotes = db.createObjectStore(STORES.stickyNotes, { keyPath: 'id', autoIncrement: true });
          stickyNotes.createIndex('updated_timestamp', 'updated_timestamp', { unique: false });
          stickyNotes.createIndex('created_timestamp', 'created_timestamp', { unique: false });
          stickyNotes.createIndex('sort_order', 'sort_order', { unique: false });
        }

        if (!db.objectStoreNames.contains(STORES.profile)) {
          db.createObjectStore(STORES.profile, { keyPath: 'id', autoIncrement: true });
        }

        if (!db.objectStoreNames.contains(STORES.presence)) {
          db.createObjectStore(STORES.presence, { keyPath: 'date' });
        }
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  return dbPromise;
}

async function storeAction(storeName, mode, action) {
  const db = await openDB();
  const tx = db.transaction(storeName, mode);
  const store = tx.objectStore(storeName);
  const result = await action(store, tx);
  await transactionDone(tx);
  return result;
}

export async function getAll(storeName) {
  return storeAction(storeName, 'readonly', (store) => openRequest(store.getAll()));
}

export async function getByKey(storeName, key) {
  return storeAction(storeName, 'readonly', (store) => openRequest(store.get(key)));
}

export async function getByIndex(storeName, indexName, value) {
  return storeAction(storeName, 'readonly', (store) => openRequest(store.index(indexName).getAll(value)));
}

export async function put(storeName, value) {
  return storeAction(storeName, 'readwrite', (store) => openRequest(store.put(value)));
}

export async function add(storeName, value) {
  return storeAction(storeName, 'readwrite', (store) => openRequest(store.add(value)));
}

export async function remove(storeName, key) {
  return storeAction(storeName, 'readwrite', (store) => openRequest(store.delete(key)));
}

export async function clear(storeName) {
  return storeAction(storeName, 'readwrite', (store) => openRequest(store.clear()));
}

export async function getPresenceEntries() {
  return getAll(STORES.presence);
}

export async function upsertPresence(date = todayISO(), timestamp = Date.now()) {
  return put(STORES.presence, { date, timestamp });
}

export async function bulkPut(storeName, items) {
  return storeAction(storeName, 'readwrite', async (store) => {
    for (const item of items) {
      store.put(item);
    }
  });
}

export async function bulkAdd(storeName, items) {
  return storeAction(storeName, 'readwrite', async (store) => {
    for (const item of items) {
      store.add(item);
    }
  });
}

export async function useTransaction(storeNames, mode, callback) {
  const db = await openDB();
  const tx = db.transaction(storeNames, mode);
  const result = await callback(tx);
  await transactionDone(tx);
  return result;
}

export async function getSettingsMap() {
  const settings = await getAll(STORES.settings);
  return settings.reduce((acc, item) => {
    acc[item.key] = item.value;
    return acc;
  }, {});
}

export async function upsertSettings(settingsMap) {
  const entries = Object.entries(settingsMap).map(([key, value]) => ({ key, value }));
  await bulkPut(STORES.settings, entries);
}
