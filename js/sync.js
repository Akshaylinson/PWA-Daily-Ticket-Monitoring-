import {
  apiGetTickets, apiCreateTicket, apiUpdateTicket, apiDeleteTicket,
  apiGetHistory, apiAddHistory,
  apiGetJournal, apiSaveJournal,
  apiGetStickyNotes, apiSaveStickyNote, apiDeleteStickyNote,
  apiGetSettings, apiSaveSettings,
  apiUpsertPresence
} from './api.js';
import { todayISO } from './utils.js';

let _onRefresh = null;
let _refreshTimer = null;

export function setSyncRefreshCallback(fn) {
  _onRefresh = fn;
}

export function startAutoRefresh(intervalMs = 60000) {
  stopAutoRefresh();
  _refreshTimer = setInterval(async () => {
    if (_onRefresh) await _onRefresh();
  }, intervalMs);
}

export function stopAutoRefresh() {
  if (_refreshTimer) { clearInterval(_refreshTimer); _refreshTimer = null; }
}

// ── Tickets ──────────────────────────────────────────────────────────────────
export async function syncGetTickets() {
  const res = await apiGetTickets();
  return res.tickets || [];
}

export async function syncCreateTicket(ticket) {
  const res = await apiCreateTicket(ticket);
  return res.ticket || ticket;
}

export async function syncUpdateTicket(ticket) {
  const res = await apiUpdateTicket(ticket);
  return res.ticket || ticket;
}

export async function syncDeleteTicket(id) {
  await apiDeleteTicket({ id });
}

// ── History ───────────────────────────────────────────────────────────────────
export async function syncGetHistory() {
  const res = await apiGetHistory();
  return res.history || [];
}

export async function syncAddHistory(entry) {
  await apiAddHistory(entry);
}

// ── Journal ───────────────────────────────────────────────────────────────────
export async function syncGetJournal() {
  const res = await apiGetJournal();
  return res.journal || [];
}

export async function syncSaveJournal(entry) {
  await apiSaveJournal(entry);
}

// ── Sticky Notes ──────────────────────────────────────────────────────────────
export async function syncGetStickyNotes() {
  const res = await apiGetStickyNotes();
  return res.notes || [];
}

export async function syncSaveStickyNote(note) {
  const res = await apiSaveStickyNote(note);
  return res.note || note;
}

export async function syncDeleteStickyNote(id) {
  await apiDeleteStickyNote({ id });
}

// ── Settings ──────────────────────────────────────────────────────────────────
export async function syncGetSettings() {
  const res = await apiGetSettings();
  return res.settings || {};
}

export async function syncSaveSettings(settings) {
  await apiSaveSettings(settings);
}

// ── Presence ──────────────────────────────────────────────────────────────────
export async function syncUpsertPresence(date = todayISO()) {
  await apiUpsertPresence({ date, timestamp: Date.now() });
}
