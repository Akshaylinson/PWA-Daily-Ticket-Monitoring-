/**
 * sync.js - automatic bridge between IndexedDB and Google Apps Script.
 *
 * App code reads and writes IDB through the managers. User actions call this module to:
 * 1. pushes dirty IDB records to GAS,
 * 2. pulls GAS records,
 * 3. merges them into IDB while preserving local dirty records.
 */

import {
  apiGetTickets, apiGetAllTickets, apiCreateTicket, apiUpdateTicket, apiDeleteTicket,
  apiGetHistory, apiAddHistory,
  apiGetJournal, apiSaveJournal, apiDeleteJournal,
  apiGetStickyNotes, apiSaveStickyNote, apiDeleteStickyNote,
  apiGetSettings, apiSaveSettings,
  apiUpsertPresence,
  apiGetEmployees, apiCreateEmployee, apiUpdateEmployee, apiDeleteEmployee,
  apiGetAdminNotes, apiSaveAdminNote, apiDeleteAdminNote
} from './api.js';
import { openDB, getAll, put, remove, getSettingsMap, upsertSettings } from './db.js';
import { STORES } from './constants.js';

let syncRunning = false;
let autoSyncTimer = null;
const AUTO_SYNC_INTERVAL_MS = 10_000; // 10 seconds

export function startAutoSync() {
  if (autoSyncTimer) return;
  autoSyncTimer = setInterval(() => {
    backgroundSync().catch(() => {});
  }, AUTO_SYNC_INTERVAL_MS);
}

export function stopAutoSync() {
  if (autoSyncTimer) { clearInterval(autoSyncTimer); autoSyncTimer = null; }
}

export function syncNow(options = {}) {
  return backgroundSync(options);
}

function session() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || '{}'); } catch { return {}; }
}

function cleanRecord(record = {}) {
  const { _dirty, _new, _deleted, ...clean } = record;
  return clean;
}

function dispatchSyncEvent(status, detail = {}) {
  window.dispatchEvent(new CustomEvent('ewt-sync', { detail: { status, ...detail, timestamp: Date.now() } }));
}

function ok(response) {
  if (response && response.success === false) throw new Error(response.error || 'GAS sync failed.');
  return response || {};
}

async function backgroundSync({ emitEvent = true } = {}) {
  if (syncRunning) return;
  syncRunning = true;
  if (emitEvent) dispatchSyncEvent('syncing');
  try {
    await openDB();
    const sess = session();
    if (!sess.uuid) return;

    await pushDirty(sess);
    await pullRemote(sess);
    if (emitEvent) dispatchSyncEvent('synced');
  } catch (error) {
    console.warn('Background sync failed:', error);
    if (emitEvent) dispatchSyncEvent('error', { error: error.message || 'Sync failed.' });
    // Do NOT re-throw — a sync failure must never crash the app or break button handlers.
  } finally {
    syncRunning = false;
  }
}

async function pushDirty(sess) {
  const results = await Promise.allSettled([
    pushEmployees(),
    pushTickets(sess),
    pushHistory(sess),
    pushJournal(sess),
    pushStickyNotes(sess),
    pushSettings(),
    pushPresence(),
    pushAdminNotes()
  ]);
  const failed = results.find((result) => result.status === 'rejected');
  if (failed) throw failed.reason || new Error('Some local changes could not sync.');
}

async function pushEmployees() {
  const employees = await getAll(STORES.employees);
  let failed = false;
  for (const emp of employees.filter((e) => e._dirty)) {
    try {
      if (emp._deleted) {
        if (!emp._new) ok(await apiDeleteEmployee({ uuid: emp.uuid }));
        await remove(STORES.employees, emp.uuid);
        continue;
      }
      const payload = cleanRecord(emp);
      if (emp._new) ok(await apiCreateEmployee(payload));
      else {
        const res = await apiUpdateEmployee(payload);
        if (res?.success === false && /not found/i.test(res.error || '')) ok(await apiCreateEmployee(payload));
        else ok(res);
      }
      await put(STORES.employees, { ...emp, _dirty: false, _new: false });
    } catch {
      failed = true;
    }
  }
  if (failed) throw new Error('Some employees could not sync.');
}

async function pushTickets(sess) {
  const tickets = await getAll(STORES.tickets);
  let failed = false;
  for (const ticket of tickets.filter((item) => item && item._dirty && item.source !== 'self')) {
    try {
      if (ticket._deleted) {
        if (!ticket._new) ok(await apiDeleteTicket({ id: ticket.id }));
        await remove(STORES.tickets, ticket.id);
        continue;
      }

      const payload = { ...cleanRecord(ticket), employee_uuid: ticket.employee_uuid };
      if (ticket._new) ok(await apiCreateTicket(payload));
      else {
        const res = await apiUpdateTicket(payload);
        if (res?.success === false && /not found/i.test(res.error || '')) ok(await apiCreateTicket(payload));
        else ok(res);
      }
      await put(STORES.tickets, { ...ticket, employee_uuid: payload.employee_uuid, _dirty: false, _new: false, _deleted: false });
    } catch {
      failed = true;
      // Leave dirty for the next cycle.
    }
  }
  if (failed) throw new Error('Some tickets could not sync.');
}

async function pushHistory(sess) {
  const entries = await getAll(STORES.history);
  const selfTicketIds = new Set(
    (await getAll(STORES.tickets))
      .filter((ticket) => ticket && ticket.source === 'self')
      .map((ticket) => String(ticket.id))
  );
  let failed = false;
  for (const entry of entries.filter((item) => item._dirty && !selfTicketIds.has(String(item.ticket_id)))) {
    try {
      const payload = { ...cleanRecord(entry), employee_uuid: entry.employee_uuid || sess.uuid };
      ok(await apiAddHistory(payload));
      await put(STORES.history, { ...entry, employee_uuid: payload.employee_uuid, _dirty: false });
    } catch {
      failed = true;
      // Leave dirty for the next cycle.
    }
  }
  if (failed) throw new Error('Some history entries could not sync.');
}

async function pushJournal(sess) {
  const entries = await getAll(STORES.journal);
  let failed = false;
  for (const entry of entries.filter((item) => item._dirty)) {
    try {
      const payload = { ...cleanRecord(entry), employee_uuid: entry.employee_uuid || sess.uuid };
      if (entry._deleted) {
        ok(await apiDeleteJournal({ date: entry.date }));
        await remove(STORES.journal, entry.date);
      } else {
        ok(await apiSaveJournal(payload));
        await put(STORES.journal, { ...entry, employee_uuid: payload.employee_uuid, _dirty: false, _deleted: false });
      }
    } catch {
      failed = true;
      // Leave dirty for the next cycle.
    }
  }
  if (failed) throw new Error('Some journal entries could not sync.');
}

async function pushStickyNotes(sess) {
  const notes = await getAll(STORES.stickyNotes);
  let failed = false;
  for (const note of notes.filter((item) => item._dirty)) {
    try {
      if (note._deleted) {
        ok(await apiDeleteStickyNote({ id: note.id }));
        await remove(STORES.stickyNotes, note.id);
        continue;
      }

      const payload = { ...cleanRecord(note), employee_uuid: note.employee_uuid || sess.uuid };
      ok(await apiSaveStickyNote(payload));
      await put(STORES.stickyNotes, { ...note, employee_uuid: payload.employee_uuid, _dirty: false, _deleted: false });
    } catch {
      failed = true;
      // Leave dirty for the next cycle.
    }
  }
  if (failed) throw new Error('Some sticky notes could not sync.');
}

async function pushSettings() {
  const map = await getSettingsMap();
  if (!map._dirty) return;
  try {
    const { _dirty, ...clean } = map;
    ok(await apiSaveSettings(clean));
    await upsertSettings({ ...clean, _dirty: false });
  } catch {
    // Leave dirty for the next cycle.
    throw new Error('Settings could not sync.');
  }
}

async function pushAdminNotes() {
  const notes = await getAll(STORES.adminNotes);
  let failed = false;
  for (const note of notes.filter(n => n._dirty)) {
    try {
      if (note._deleted) {
        if (!note._new) ok(await apiDeleteAdminNote({ id: note.id }));
        await remove(STORES.adminNotes, note.id);
        continue;
      }
      ok(await apiSaveAdminNote(cleanRecord(note)));
      await put(STORES.adminNotes, { ...note, _dirty: false, _new: false });
    } catch { failed = true; }
  }
  if (failed) throw new Error('Some admin notes could not sync.');
}

async function pullAdminNotes() {
  const res = ok(await apiGetAdminNotes());
  const remote = res.notes || [];
  const localMap = new Map((await getAll(STORES.adminNotes)).map(n => [String(n.id), n]));
  const pendingDelete = new Set((await getAll(STORES.adminNotes)).filter(n => n._deleted).map(n => String(n.id)));
  for (const note of remote) {
    if (pendingDelete.has(String(note.id))) continue;
    const local = localMap.get(String(note.id));
    if (!local || !local._dirty) await put(STORES.adminNotes, { ...note, _dirty: false, _new: false });
  }
}

async function pushPresence() {
  const entries = await getAll(STORES.presence);
  let failed = false;
  for (const entry of entries.filter((item) => item._dirty)) {
    try {
      ok(await apiUpsertPresence({ date: entry.date, timestamp: entry.timestamp }));
      await put(STORES.presence, { ...entry, _dirty: false });
    } catch {
      failed = true;
      // Leave dirty for the next cycle.
    }
  }
  if (failed) throw new Error('Presence could not sync.');
}

async function pullRemote(sess) {
  await Promise.allSettled([
    pullEmployees(),
    pullTickets(sess),
    pullHistory(),
    pullJournal(),
    pullStickyNotes(),
    pullSettings(),
    pullAdminNotes()
  ]);
}

async function pullEmployees() {
  const res = ok(await apiGetEmployees());
  const remote = res.employees || [];
  const localAll = await getAll(STORES.employees);
  const localMap = new Map(localAll.map(e => [String(e.uuid), e]));
  const pendingDelete = new Set(localAll.filter(e => e._deleted).map(e => String(e.uuid)));
  for (const emp of remote) {
    if (pendingDelete.has(String(emp.uuid))) continue;
    const local = localMap.get(String(emp.uuid));
    if (!local || !local._dirty) await put(STORES.employees, { ...emp, _dirty: false, _new: false });
  }
}

async function pullTickets(sess) {
  const isAdmin = String(sess?.role || '').toLowerCase() === 'admin';
  const res = isAdmin ? ok(await apiGetAllTickets()) : ok(await apiGetTickets());
  const remote = res.tickets || [];
  const localMap = new Map(
    (await getAll(STORES.tickets)).filter(Boolean).map((ticket) => [String(ticket.id), ticket])
  );
  for (const ticket of remote) {
    if (!ticket) continue;
    const local = localMap.get(String(ticket.id));
    // Never overwrite self-created tickets with remote data
    if (local?.source === 'self') continue;
    if (!local || !local._dirty) await put(STORES.tickets, { ...ticket, source: local?.source || 'admin', _dirty: false, _new: false, _deleted: false });
  }
}

async function pullHistory() {
  const res = ok(await apiGetHistory());
  const remote = res.history || [];
  const localIds = new Set((await getAll(STORES.history)).map((entry) => String(entry.id)));
  for (const entry of remote) {
    if (!localIds.has(String(entry.id))) await put(STORES.history, { ...entry, _dirty: false });
  }
}

async function pullJournal() {
  const res = ok(await apiGetJournal());
  const remote = res.journal || [];
  const localMap = new Map((await getAll(STORES.journal)).map((entry) => [String(entry.date), entry]));
  for (const entry of remote) {
    const local = localMap.get(String(entry.date));
    if (!local || !local._dirty) await put(STORES.journal, { ...entry, _dirty: false, _deleted: false });
  }
}

async function pullStickyNotes() {
  const res = ok(await apiGetStickyNotes());
  const remote = res.notes || [];
  const localMap = new Map((await getAll(STORES.stickyNotes)).map((note) => [String(note.id), note]));
  for (const note of remote) {
    const local = localMap.get(String(note.id));
    if (!local || !local._dirty) await put(STORES.stickyNotes, { ...note, _dirty: false, _deleted: false });
  }
}

async function pullSettings() {
  const local = await getSettingsMap();
  if (local._dirty) return;
  const res = ok(await apiGetSettings());
  if (res.settings) await upsertSettings({ ...res.settings, _dirty: false });
}
