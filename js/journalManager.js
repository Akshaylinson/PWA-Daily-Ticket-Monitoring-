import { STORES } from './constants.js';
import { add, clear, getAll, getByKey, put, remove } from './db.js';
import { todayISO, uid } from './utils.js';

function normalizeJournalContent(value = '') {
  return String(value || '').replace(/\r\n/g, '\n').trim();
}

function normalizeJournalEntry(entry = {}) {
  const date = String(entry.date || todayISO());
  return {
    date,
    id: entry.id || date || uid('journal-'),
    content: normalizeJournalContent(entry.content || ''),
    created_timestamp: Number.isFinite(entry.created_timestamp) ? entry.created_timestamp : Date.now(),
    updated_timestamp: Number.isFinite(entry.updated_timestamp) ? entry.updated_timestamp : Date.now()
  };
}

export async function listJournalEntries() {
  return (await getAll(STORES.journal))
    .map(normalizeJournalEntry)
    .sort((a, b) => String(b.date).localeCompare(String(a.date)));
}

export async function getJournalEntry(date) {
  if (!date) return null;
  const entry = await getByKey(STORES.journal, String(date));
  return entry ? normalizeJournalEntry(entry) : null;
}

export async function saveJournalEntry(input) {
  const normalized = normalizeJournalEntry(input);
  const existing = await getByKey(STORES.journal, normalized.date);
  if (existing && Number.isFinite(existing.created_timestamp) && !Number.isFinite(input.created_timestamp)) {
    normalized.created_timestamp = existing.created_timestamp;
  }
  normalized.updated_timestamp = Date.now();
  if (!normalized.created_timestamp) normalized.created_timestamp = normalized.updated_timestamp;
  await put(STORES.journal, normalized);
  return normalized;
}

export async function deleteJournalEntry(date) {
  if (!date) return false;
  await remove(STORES.journal, String(date));
  return true;
}

export async function replaceAllJournalEntries(entries = []) {
  await clear(STORES.journal);
  for (const entry of entries) {
    await put(STORES.journal, normalizeJournalEntry(entry));
  }
}
