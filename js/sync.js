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
import { todayISO } from './utils.js';

let _onRefresh = null;
let _refreshTimer = null;

// ── localStorage cache helpers ────────────────────────────────────────────────
const CACHE_TTL = 12000; // treat cache fresh for 12s (just under 15s poll)

function cacheKey(key) {
  try {
    const sess = JSON.parse(sessionStorage.getItem('ewt-session') || '{}');
    return `ewt-cache:${sess.uuid || 'anon'}:${key}`;
  } catch { return `ewt-cache:anon:${key}`; }
}

function cacheGet(key) {
  try {
    const raw = localStorage.getItem(cacheKey(key));
    if (!raw) return null;
    const { ts, data } = JSON.parse(raw);
    if (Date.now() - ts > CACHE_TTL) return null; // stale
    return data;
  } catch { return null; }
}

function cacheSet(key, data) {
  try { localStorage.setItem(cacheKey(key), JSON.stringify({ ts: Date.now(), data })); } catch {}
}

function cachePut(key, data) {
  // Write without expiry check — used after mutations so cache stays current
  try { localStorage.setItem(cacheKey(key), JSON.stringify({ ts: Date.now(), data })); } catch {}
}

// ── Auto-refresh ──────────────────────────────────────────────────────────────
export function setSyncRefreshCallback(fn) {
  _onRefresh = fn;
}

export function startAutoRefresh(intervalMs = 30000) {
  stopAutoRefresh();
  _refreshTimer = setInterval(async () => {
    ['tickets','history','journal','notes','settings','admin-employees','admin-tickets','admin-analytics'].forEach(k => {
      try { localStorage.removeItem(cacheKey(k)); } catch {}
    });
    if (_onRefresh) await _onRefresh();
  }, intervalMs);
}

export function stopAutoRefresh() {
  if (_refreshTimer) { clearInterval(_refreshTimer); _refreshTimer = null; }
}

// ── Tickets ───────────────────────────────────────────────────────────────────
export async function syncGetTickets() {
  const cached = cacheGet('tickets');
  if (cached) return cached;
  const res = await apiGetTickets();
  const tickets = res.tickets || [];
  cacheSet('tickets', tickets);
  return tickets;
}

export async function syncCreateTicket(ticket) {
  const res = await apiCreateTicket(ticket);
  const created = res.ticket || ticket;
  // Optimistically update cache
  const cached = cacheGet('tickets') || [];
  cachePut('tickets', [...cached, created]);
  return created;
}

export async function syncUpdateTicket(ticket) {
  const res = await apiUpdateTicket(ticket);
  const updated = res.ticket || ticket;
  const cached = cacheGet('tickets') || [];
  cachePut('tickets', cached.map(t => t.id === updated.id ? updated : t));
  return updated;
}

export async function syncDeleteTicket(id) {
  await apiDeleteTicket({ id });
  const cached = cacheGet('tickets') || [];
  cachePut('tickets', cached.filter(t => String(t.id) !== String(id)));
}

// ── History ───────────────────────────────────────────────────────────────────
export async function syncGetHistory() {
  const cached = cacheGet('history');
  if (cached) return cached;
  const res = await apiGetHistory();
  const history = res.history || [];
  cacheSet('history', history);
  return history;
}

export async function syncAddHistory(entry) {
  await apiAddHistory(entry);
  const cached = cacheGet('history') || [];
  cachePut('history', [entry, ...cached]);
}

// ── Journal ───────────────────────────────────────────────────────────────────
export async function syncGetJournal() {
  const cached = cacheGet('journal');
  if (cached) return cached;
  const res = await apiGetJournal();
  const journal = res.journal || [];
  cacheSet('journal', journal);
  return journal;
}

export async function syncSaveJournal(entry) {
  await apiSaveJournal(entry);
  const cached = cacheGet('journal') || [];
  const idx = cached.findIndex(e => e.date === entry.date);
  cachePut('journal', idx >= 0 ? cached.map((e, i) => i === idx ? entry : e) : [entry, ...cached]);
}

// ── Sticky Notes ──────────────────────────────────────────────────────────────
export async function syncGetStickyNotes() {
  const cached = cacheGet('notes');
  if (cached) return cached;
  const res = await apiGetStickyNotes();
  const notes = res.notes || [];
  cacheSet('notes', notes);
  return notes;
}

export async function syncSaveStickyNote(note) {
  const res = await apiSaveStickyNote(note);
  const saved = res.note || note;
  const cached = cacheGet('notes') || [];
  const idx = cached.findIndex(n => n.id === saved.id);
  cachePut('notes', idx >= 0 ? cached.map((n, i) => i === idx ? saved : n) : [...cached, saved]);
  return saved;
}

export async function syncDeleteStickyNote(id) {
  await apiDeleteStickyNote({ id });
  const cached = cacheGet('notes') || [];
  cachePut('notes', cached.filter(n => n.id !== id));
}

// ── Settings ──────────────────────────────────────────────────────────────────
export async function syncGetSettings() {
  const cached = cacheGet('settings');
  if (cached) return cached;
  const res = await apiGetSettings();
  const settings = res.settings || {};
  cacheSet('settings', settings);
  return settings;
}

export async function syncSaveSettings(settings) {
  await apiSaveSettings(settings);
  cachePut('settings', settings);
}

// ── Admin ─────────────────────────────────────────────────────────────────────
export async function syncGetEmployees() {
  const cached = cacheGet('admin-employees');
  if (cached) return cached;
  const res = await apiGetEmployees();
  const employees = res.employees || [];
  cacheSet('admin-employees', employees);
  return employees;
}

export async function syncCreateEmployee(data) {
  const res = await apiCreateEmployee(data);
  try { localStorage.removeItem(cacheKey('admin-employees')); } catch {}
  return res;
}

export async function syncUpdateEmployee(data) {
  const res = await apiUpdateEmployee(data);
  try { localStorage.removeItem(cacheKey('admin-employees')); } catch {}
  return res;
}

export async function syncGetAllTickets() {
  const cached = cacheGet('admin-tickets');
  if (cached) return cached;
  const res = await apiGetAllTickets();
  const tickets = res.tickets || [];
  cacheSet('admin-tickets', tickets);
  return tickets;
}

export async function syncAssignTicket(data) {
  const res = await apiAssignTicket(data);
  const ticket = res.ticket || data;
  const cached = cacheGet('admin-tickets') || [];
  cachePut('admin-tickets', [...cached, ticket]);
  try { localStorage.removeItem(cacheKey('admin-analytics')); } catch {}
  return res;
}

export async function syncGetTeamAnalytics() {
  const cached = cacheGet('admin-analytics');
  if (cached) return cached;
  const res = await apiGetTeamAnalytics();
  const analytics = res.analytics || {};
  cacheSet('admin-analytics', analytics);
  return analytics;
}

// ── Presence ──────────────────────────────────────────────────────────────────
export async function syncUpsertPresence(date = todayISO()) {
  await apiUpsertPresence({ date, timestamp: Date.now() });
}
