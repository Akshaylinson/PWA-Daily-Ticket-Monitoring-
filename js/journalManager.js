import { STORES } from './constants.js';
import { clear, getAll, getByKey, put } from './db.js';
import { todayISO, uid } from './utils.js';

function session() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || '{}'); } catch { return {}; }
}

function employeeUuid() {
  return session().uuid || null;
}

function normalizeJournalContent(value = '') {
  return String(value || '').replace(/\r\n/g, '\n').trim();
}

function normalizeJournalEntry(entry = {}) {
  const date = String(entry.date || todayISO());
  return {
    date,
    id: entry.id || date || uid('journal-'),
    employee_uuid: entry.employee_uuid || employeeUuid(),
    _dirty: entry._dirty || false,
    _deleted: entry._deleted || false,
    content: normalizeJournalContent(entry.content || ''),
    created_timestamp: Number.isFinite(entry.created_timestamp) ? entry.created_timestamp : Date.now(),
    updated_timestamp: Number.isFinite(entry.updated_timestamp) ? entry.updated_timestamp : Date.now()
  };
}

export async function listJournalEntries() {
  return (await getAll(STORES.journal))
    .map(normalizeJournalEntry)
    .filter((entry) => !entry._deleted)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export async function getJournalEntry(date) {
  if (!date) return null;
  const entry = await getByKey(STORES.journal, String(date));
  if (!entry || entry._deleted) return null;
  return normalizeJournalEntry(entry);
}

export async function saveJournalEntry(input) {
  const normalized = normalizeJournalEntry(input);
  const existing = await getByKey(STORES.journal, normalized.date);
  if (existing && Number.isFinite(existing.created_timestamp) && !Number.isFinite(input.created_timestamp)) {
    normalized.created_timestamp = existing.created_timestamp;
  }
  normalized.updated_timestamp = Date.now();
  if (!normalized.created_timestamp) normalized.created_timestamp = normalized.updated_timestamp;
  normalized.employee_uuid = normalized.employee_uuid || employeeUuid();
  normalized._dirty = true;
  normalized._deleted = false;
  await put(STORES.journal, normalized);
  return normalized;
}

export async function deleteJournalEntry(date) {
  if (!date) return false;
  const key = String(date);
  const existing = await getByKey(STORES.journal, key);
  await put(STORES.journal, {
    ...normalizeJournalEntry(existing || { date: key }),
    date: key,
    content: '',
    employee_uuid: existing?.employee_uuid || employeeUuid(),
    updated_timestamp: Date.now(),
    _dirty: true,
    _deleted: true
  });
  return true;
}

export async function replaceAllJournalEntries(entries = []) {
  await clear(STORES.journal);
  for (const entry of entries) {
    await put(STORES.journal, { ...normalizeJournalEntry(entry), _dirty: false, _deleted: false });
  }
}
