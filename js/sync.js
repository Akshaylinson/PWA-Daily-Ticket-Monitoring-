import {
  apiGetTickets, apiCreateTicket, apiUpdateTicket, apiDeleteTicket,
  apiGetHistory, apiAddHistory,
  apiGetJournal, apiSaveJournal,
  apiGetStickyNotes, apiSaveStickyNote, apiDeleteStickyNote,
  apiGetSettings, apiSaveSettings,
  apiUpsertPresence,
  apiGetEmployees, apiCreateEmployee, apiUpdateEmployee,
  apiAssignTicket, apiGetAllTickets, apiGetTeamAnalytics
} from './api.js';
import { getAll, getByKey, put, remove, clear, bulkPut, getSettingsMap, upsertSettings, getPresenceEntries, upsertPresence, openDB } from './db.js';
import { STORES } from './constants.js';
import { todayISO } from './utils.js';

let _onRefresh = null;
let _refreshTimer = null;

function session() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || '{}'); } catch { return {}; }
}

function uid() {
  return Math.random().toString(36).slice(2) + Date.now().toString(36);
}

// ── Auto-refresh ──────────────────────────────────────────────────────────────
export function setSyncRefreshCallback(fn) { _onRefresh = fn; }

export function startAutoRefresh(intervalMs = 15000) {
  stopAutoRefresh();
  _refreshTimer = setInterval(async () => {
    try { await backgroundSync(); } catch (e) { console.warn('Background sync failed:', e); }
    if (_onRefresh) await _onRefresh();
  }, intervalMs);
}

export function stopAutoRefresh() {
  if (_refreshTimer) { clearInterval(_refreshTimer); _refreshTimer = null; }
}

// ── Background sync: push dirty → pull GAS → merge (local wins) ──────────────
async function backgroundSync() {
  await openDB();
  const sess = session();
  if (!sess.uuid) return;

  // 1. Push dirty tickets to GAS
  const allTickets = await getAll(STORES.tickets);
  const dirty = allTickets.filter(t => t._dirty);
  for (const t of dirty) {
    try {
      const payload = { ...t, employee_uuid: t.employee_uuid || sess.uuid };
      delete payload._dirty;
      if (t._new) {
        delete payload._new;
        await apiCreateTicket(payload);
      } else {
        await apiUpdateTicket(payload);
      }
      await put(STORES.tickets, { ...t, _dirty: false, _new: false });
    } catch (e) { /* keep dirty, retry next cycle */ }
  }

  // 2. Pull fresh tickets from GAS and merge (local dirty wins)
  try {
    const res = await apiGetTickets();
    const gasTickets = res.tickets || [];
    const localMap = Object.fromEntries((await getAll(STORES.tickets)).map(t => [String(t.id), t]));
    for (const gt of gasTickets) {
      const local = localMap[String(gt.id)];
      // Only overwrite if local is not dirty
      if (!local || !local._dirty) {
        await put(STORES.tickets, { ...gt, _dirty: false, _new: false });
      }
    }
  } catch (e) { /* keep local data */ }

  // 3. Push dirty history entries
  const allHistory = await getAll(STORES.history);
  for (const h of allHistory.filter(h => h._dirty)) {
    try {
      const payload = { ...h, employee_uuid: h.employee_uuid || sess.uuid };
      delete payload._dirty;
      await apiAddHistory(payload);
      await put(STORES.history, { ...h, _dirty: false });
    } catch (e) {}
  }

  // 4. Pull history from GAS and merge
  try {
    const res = await apiGetHistory();
    const gasHistory = res.history || [];
    const localIds = new Set((await getAll(STORES.history)).map(h => String(h.id)));
    for (const gh of gasHistory) {
      if (!localIds.has(String(gh.id))) {
        await put(STORES.history, { ...gh, _dirty: false });
      }
    }
  } catch (e) {}

  // 5. Push dirty journal entries
  const allJournal = await getAll(STORES.journal);
  for (const j of allJournal.filter(j => j._dirty)) {
    try {
      await apiSaveJournal(j);
      await put(STORES.journal, { ...j, _dirty: false });
    } catch (e) {}
  }

  // 6. Pull journal from GAS and merge
  try {
    const res = await apiGetJournal();
    const gasJournal = res.journal || [];
    const localJournalMap = Object.fromEntries((await getAll(STORES.journal)).map(j => [j.date, j]));
    for (const gj of gasJournal) {
      const local = localJournalMap[gj.date];
      if (!local || !local._dirty) {
        await put(STORES.journal, { ...gj, _dirty: false });
      }
    }
  } catch (e) {}

  // 7. Push dirty sticky notes
  const allNotes = await getAll(STORES.stickyNotes);
  for (const n of allNotes.filter(n => n._dirty)) {
    try {
      await apiSaveStickyNote(n);
      await put(STORES.stickyNotes, { ...n, _dirty: false });
    } catch (e) {}
  }

  // 8. Pull sticky notes from GAS and merge
  try {
    const res = await apiGetStickyNotes();
    const gasNotes = res.notes || [];
    const localNotesMap = Object.fromEntries((await getAll(STORES.stickyNotes)).map(n => [String(n.id), n]));
    for (const gn of gasNotes) {
      const local = localNotesMap[String(gn.id)];
      if (!local || !local._dirty) {
        await put(STORES.stickyNotes, { ...gn, _dirty: false });
      }
    }
  } catch (e) {}

  // 9. Push dirty settings
  try {
    const settingsMap = await getSettingsMap();
    if (settingsMap._dirty) {
      const { _dirty, ...clean } = settingsMap;
      await apiSaveSettings(clean);
      await upsertSettings({ ...clean, _dirty: false });
    }
  } catch (e) {}

  // 10. Pull settings from GAS and merge
  try {
    const res = await apiGetSettings();
    const gasSettings = res.settings || {};
    const localSettings = await getSettingsMap();
    if (!localSettings._dirty) {
      await upsertSettings({ ...gasSettings, _dirty: false });
    }
  } catch (e) {}
}

// ── Tickets ───────────────────────────────────────────────────────────────────
export async function syncGetTickets() {
  await openDB();
  return getAll(STORES.tickets);
}

export async function syncCreateTicket(ticket) {
  await openDB();
  const id = ticket.id || uid();
  const record = { ...ticket, id, _dirty: true, _new: true };
  await put(STORES.tickets, record);
  // Fire-and-forget push to GAS
  const payload = { ...record, employee_uuid: record.employee_uuid || session().uuid };
  delete payload._dirty; delete payload._new;
  apiCreateTicket(payload).then(async res => {
    const saved = res.ticket || payload;
    // If GAS returned a different id, update IDB
    if (String(saved.id) !== String(id)) {
      await remove(STORES.tickets, id);
      await put(STORES.tickets, { ...saved, _dirty: false, _new: false });
    } else {
      await put(STORES.tickets, { ...record, _dirty: false, _new: false });
    }
  }).catch(() => {});
  return record;
}

export async function syncUpdateTicket(ticket) {
  await openDB();
  const record = { ...ticket, _dirty: true, _new: false, updated_timestamp: Date.now() };
  await put(STORES.tickets, record);
  const payload = { ...record, employee_uuid: record.employee_uuid || session().uuid };
  delete payload._dirty; delete payload._new;
  apiUpdateTicket(payload).then(async res => {
    const saved = res.ticket || payload;
    await put(STORES.tickets, { ...saved, _dirty: false, _new: false });
  }).catch(() => {});
  return record;
}

export async function syncDeleteTicket(id) {
  await openDB();
  await remove(STORES.tickets, String(id));
  apiDeleteTicket({ id }).catch(() => {});
}

// ── History ───────────────────────────────────────────────────────────────────
export async function syncGetHistory() {
  await openDB();
  return getAll(STORES.history);
}

export async function syncAddHistory(entry) {
  await openDB();
  const id = entry.id || uid();
  const record = { ...entry, id, employee_uuid: entry.employee_uuid || session().uuid, _dirty: true };
  await put(STORES.history, record);
  const payload = { ...record }; delete payload._dirty;
  apiAddHistory(payload).then(async () => {
    await put(STORES.history, { ...record, _dirty: false });
  }).catch(() => {});
}

// ── Journal ───────────────────────────────────────────────────────────────────
export async function syncGetJournal() {
  await openDB();
  return getAll(STORES.journal);
}

export async function syncSaveJournal(entry) {
  await openDB();
  const record = { ...entry, _dirty: true };
  await put(STORES.journal, record);
  apiSaveJournal(entry).then(async () => {
    await put(STORES.journal, { ...record, _dirty: false });
  }).catch(() => {});
}

export async function syncDeleteJournal(date) {
  await openDB();
  await remove(STORES.journal, date);
}

// ── Sticky Notes ──────────────────────────────────────────────────────────────
export async function syncGetStickyNotes() {
  await openDB();
  return getAll(STORES.stickyNotes);
}

export async function syncSaveStickyNote(note) {
  await openDB();
  const id = note.id || uid();
  const record = { ...note, id, _dirty: true };
  await put(STORES.stickyNotes, record);
  apiSaveStickyNote(record).then(async res => {
    const saved = res.note || record;
    await put(STORES.stickyNotes, { ...saved, id, _dirty: false });
  }).catch(() => {});
  return record;
}

export async function syncDeleteStickyNote(id) {
  await openDB();
  await remove(STORES.stickyNotes, String(id));
  apiDeleteStickyNote({ id }).catch(() => {});
}

// ── Settings ──────────────────────────────────────────────────────────────────
export async function syncGetSettings() {
  await openDB();
  return getSettingsMap();
}

export async function syncSaveSettings(settings) {
  await openDB();
  await upsertSettings({ ...settings, _dirty: true });
  apiSaveSettings(settings).then(async () => {
    await upsertSettings({ ...settings, _dirty: false });
  }).catch(() => {});
}

// ── Presence ──────────────────────────────────────────────────────────────────
export async function syncUpsertPresence(date = todayISO()) {
  await openDB();
  await upsertPresence(date, Date.now());
  apiUpsertPresence({ date, timestamp: Date.now() }).catch(() => {});
}

// ── Admin ─────────────────────────────────────────────────────────────────────
export async function syncGetEmployees() {
  try {
    const res = await apiGetEmployees();
    return res.employees || [];
  } catch { return []; }
}

export async function syncCreateEmployee(data) {
  const res = await apiCreateEmployee(data);
  return res;
}

export async function syncUpdateEmployee(data) {
  const res = await apiUpdateEmployee(data);
  return res;
}

export async function syncGetAllTickets() {
  try {
    const res = await apiGetAllTickets();
    return res.tickets || [];
  } catch { return []; }
}

export async function syncAssignTicket(data) {
  const res = await apiAssignTicket(data);
  return res;
}

export async function syncGetTeamAnalytics() {
  try {
    const res = await apiGetTeamAnalytics();
    return res.analytics || {};
  } catch { return {}; }
}

// ── Cloud ticket mutations (in-memory, then IDB+GAS) ─────────────────────────
function minutesBetween(start, end = new Date()) {
  if (!start) return 0;
  return Math.max(0, Math.round((new Date(end) - new Date(start)) / 60000));
}
function secondsBetween(start, end = new Date()) {
  if (!start) return 0;
  return Math.max(0, Math.floor((new Date(end) - new Date(start)) / 1000));
}
function applyTotals(ticket) {
  const secs = (ticket.sessions || []).reduce((t, s) => {
    return t + (Number.isFinite(s.duration_seconds) ? s.duration_seconds : secondsBetween(s.start, s.end));
  }, 0);
  return { ...ticket, total_working_seconds: secs, total_working_minutes: Math.round(secs / 60) };
}

export function cloudStartTicket(ticket) {
  if (!ticket || ticket.status === 'Working' || ticket.status === 'Archived') return ticket;
  return { ...ticket, status: 'Working', started_at: new Date().toISOString(), paused_at: null };
}

export function cloudPauseTicket(ticket) {
  if (!ticket || ticket.status !== 'Working' || !ticket.started_at) return ticket;
  const now = new Date().toISOString();
  const session = { id: uid(), start: ticket.started_at, end: now, duration: minutesBetween(ticket.started_at, now), duration_seconds: secondsBetween(ticket.started_at, now) };
  return applyTotals({ ...ticket, status: 'Paused', started_at: null, paused_at: now, sessions: [...(ticket.sessions || []), session] });
}

export function cloudResumeTicket(ticket) {
  if (!ticket || ticket.status !== 'Paused') return ticket;
  return { ...ticket, status: 'Working', started_at: new Date().toISOString(), paused_at: null };
}

export function cloudCompleteTicket(ticket, completion = {}) {
  if (!ticket || ticket.status === 'Completed' || ticket.status === 'Archived') return ticket;
  const now = new Date().toISOString();
  const sessions = [...(ticket.sessions || [])];
  if (ticket.status === 'Working' && ticket.started_at) {
    sessions.push({ id: uid(), start: ticket.started_at, end: now, duration: minutesBetween(ticket.started_at, now), duration_seconds: secondsBetween(ticket.started_at, now) });
  }
  return applyTotals({ ...ticket, status: 'Completed', completed_at: now, started_at: null, paused_at: null, sessions, completion_notes: completion.completion_notes || ticket.completion_notes || '', feedback: { ...(ticket.feedback || {}), ...completion } });
}

export function cloudArchiveTicket(ticket) {
  if (!ticket || ticket.status === 'Archived') return ticket;
  const now = new Date().toISOString();
  const sessions = [...(ticket.sessions || [])];
  if (ticket.status === 'Working' && ticket.started_at) {
    sessions.push({ id: uid(), start: ticket.started_at, end: now, duration: minutesBetween(ticket.started_at, now), duration_seconds: secondsBetween(ticket.started_at, now) });
  }
  return applyTotals({ ...ticket, status: 'Archived', archived_at: now, started_at: null, paused_at: null, sessions });
}

// Save mutated ticket to IDB and push to GAS in background
export async function syncTicketAction(ticket) {
  await syncUpdateTicket(ticket);
  return ticket;
}
