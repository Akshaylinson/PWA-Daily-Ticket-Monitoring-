import { STORES } from './constants.js';
import { clear, getAll, getByKey, put } from './db.js';
import { normalizeText, todayISO, uid } from './utils.js';

const NOTE_COLORS = ['mint', 'cream', 'pink', 'blue', 'lavender', 'lemon'];

function session() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || '{}'); } catch { return {}; }
}

function employeeUuid() {
  return session().uuid || null;
}

function normalizeStickyNote(input = {}) {
  const rawId = typeof input.id === 'string' ? input.id.trim() : input.id;
  const id = rawId === '' || rawId == null ? null : rawId;
  const created = Number.isFinite(input.created_timestamp) ? input.created_timestamp : Date.now();
  return {
    id,
    employee_uuid: input.employee_uuid || employeeUuid(),
    _dirty: input._dirty || false,
    _deleted: input._deleted || false,
    title: normalizeText(input.title || '').trim(),
    content: String(input.content || '').replace(/\r\n/g, '\n').trim(),
    color: NOTE_COLORS.includes(input.color) ? input.color : 'mint',
    created_date: String(input.created_date || todayISO()),
    created_timestamp: created,
    updated_timestamp: Number.isFinite(input.updated_timestamp) ? input.updated_timestamp : created,
    sort_order: Number.isFinite(input.sort_order) ? input.sort_order : 0
  };
}

export function getStickyNoteColors() {
  return [...NOTE_COLORS];
}

export async function listStickyNotes() {
  return (await getAll(STORES.stickyNotes))
    .map(normalizeStickyNote)
    .filter((note) => !note._deleted)
    .sort((a, b) => {
      const orderDelta = (a.sort_order || 0) - (b.sort_order || 0);
      if (orderDelta) return orderDelta;
      return (b.updated_timestamp || 0) - (a.updated_timestamp || 0);
    });
}

export async function getStickyNote(id) {
  const normalizedId = typeof id === 'string' ? id.trim() : id;
  if (normalizedId == null || normalizedId === '') return null;
  const note = await getByKey(STORES.stickyNotes, Number.isNaN(Number(normalizedId)) ? normalizedId : Number(normalizedId));
  if (!note || note._deleted) return null;
  return normalizeStickyNote(note);
}

export async function saveStickyNote(input) {
  const normalized = normalizeStickyNote(input);
  const existing = normalized.id != null ? await getByKey(STORES.stickyNotes, normalized.id) : null;

  if (existing?.id != null) {
    normalized.id = existing.id;
    normalized.created_timestamp = Number.isFinite(existing.created_timestamp) ? existing.created_timestamp : normalized.created_timestamp;
    normalized.created_date = existing.created_date || normalized.created_date;
    normalized.sort_order = Number.isFinite(existing.sort_order) ? existing.sort_order : normalized.sort_order;
  } else if (normalized.id == null) {
    normalized.id = uid('note-');
  }

  normalized.updated_timestamp = Date.now();
  if (!normalized.created_timestamp) normalized.created_timestamp = normalized.updated_timestamp;
  normalized.employee_uuid = normalized.employee_uuid || employeeUuid();
  normalized._dirty = true;
  normalized._deleted = false;
  await put(STORES.stickyNotes, normalized);
  return normalized;
}

export async function deleteStickyNote(id) {
  const normalizedId = typeof id === 'string' ? id.trim() : id;
  if (normalizedId == null || normalizedId === '') return false;
  const key = Number.isNaN(Number(normalizedId)) ? normalizedId : Number(normalizedId);
  const existing = await getByKey(STORES.stickyNotes, key);
  if (!existing) return false;
  await put(STORES.stickyNotes, {
    ...normalizeStickyNote(existing),
    _dirty: true,
    _deleted: true,
    updated_timestamp: Date.now()
  });
  return true;
}

export async function replaceAllStickyNotes(notes = []) {
  await clear(STORES.stickyNotes);
  for (const note of notes) {
    await put(STORES.stickyNotes, { ...normalizeStickyNote(note), _dirty: false, _deleted: false });
  }
}
