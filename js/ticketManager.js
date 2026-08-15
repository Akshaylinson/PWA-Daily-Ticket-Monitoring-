import { STORES, STATUSES } from './constants.js';
import { clear, getAll, getByKey, put } from './db.js';
import { formatDateTime, formatTime, normalizeText, todayISO, tomorrowISO, uid } from './utils.js';

function session() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || '{}'); } catch { return {}; }
}

function employeeUuid() {
  return session().uuid || null;
}

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function emptyFeedback() {
  return { summary: '', problems: '', review: '', notes: '' };
}

function normalizeSubtask(subtask = {}) {
  const completed = typeof subtask.completed === 'boolean' ? subtask.completed : Boolean(subtask.done);
  return {
    id: subtask.id || uid('st-'),
    title: normalizeText(subtask.title),
    done: completed,
    completed
  };
}

function computeSubtaskProgress(subtasks = []) {
  if (!subtasks.length) return null;
  const done = subtasks.filter((st) => st.done || st.completed).length;
  return {
    done,
    total: subtasks.length,
    pct: Math.round((done / subtasks.length) * 100),
    allDone: done === subtasks.length
  };
}

export function normalizeTicket(ticket = {}) {
  if (!ticket || typeof ticket !== 'object') ticket = {};
  const subtasks = asArray(ticket.subtasks)
    .map(normalizeSubtask)
    .filter((st) => st.title || st.done || st.completed);
  return {
    id: ticket.id,
    employee_uuid: ticket.employee_uuid || null,
    assigned_by: ticket.assigned_by || null,
    source: ticket.source || null,
    _dirty: ticket._dirty || false,
    _new: ticket._new || false,
    _deleted: ticket._deleted || false,
    title: normalizeText(ticket.title),
    description: normalizeText(ticket.description),
    category: normalizeText(ticket.category || 'General'),
    priority: ticket.priority || 'Medium',
    status: ticket.status || STATUSES.PLANNED,
    created_date: ticket.created_date || todayISO(),
    planned_date: ticket.planned_date || todayISO(),
    started_at: ticket.started_at || null,
    completed_at: ticket.completed_at || null,
    archived_at: ticket.archived_at || null,
    paused_at: ticket.paused_at || null,
    total_working_seconds: Number.isFinite(ticket.total_working_seconds) ? ticket.total_working_seconds : Math.max(0, (Number.isFinite(ticket.total_working_minutes) ? ticket.total_working_minutes : 0) * 60),
    total_working_minutes: Number.isFinite(ticket.total_working_minutes) ? ticket.total_working_minutes : 0,
    sessions: asArray(ticket.sessions).map((session) => ({
      id: session.id || uid('session-'),
      start: session.start || null,
      end: session.end || null,
      duration: Number.isFinite(session.duration) ? session.duration : 0,
      duration_seconds: Number.isFinite(session.duration_seconds) ? session.duration_seconds : (Number.isFinite(session.duration) ? session.duration * 60 : 0)
    })),
    subtasks,
    subtask_progress: computeSubtaskProgress(subtasks),
    completion_notes: normalizeText(ticket.completion_notes || ''),
    feedback: ticket.feedback && typeof ticket.feedback === 'object' ? {
      ...emptyFeedback(),
      ...ticket.feedback
    } : emptyFeedback(),
    created_timestamp: Number.isFinite(ticket.created_timestamp) ? ticket.created_timestamp : Date.now(),
    updated_timestamp: Number.isFinite(ticket.updated_timestamp) ? ticket.updated_timestamp : Date.now()
  };
}

function minutesBetween(start, end = new Date()) {
  if (!start) return 0;
  const startDate = new Date(start);
  const endDate = new Date(end);
  return Math.max(0, Math.round((endDate - startDate) / 60000));
}

function secondsBetween(start, end = new Date()) {
  if (!start) return 0;
  const startDate = new Date(start);
  const endDate = new Date(end);
  return Math.max(0, Math.floor((endDate - startDate) / 1000));
}

function getCompletedTicketSeconds(ticket) {
  const normalized = normalizeTicket(ticket);
  return normalized.sessions.reduce((total, session) => {
    if (Number.isFinite(session.duration_seconds)) return total + session.duration_seconds;
    if (Number.isFinite(session.duration)) return total + (session.duration * 60);
    return total + secondsBetween(session.start, session.end);
  }, 0);
}

export function getTicketSeconds(ticket, now = new Date()) {
  const normalized = normalizeTicket(ticket);
  const completedSessions = getCompletedTicketSeconds(normalized);
  const liveSession = normalized.status === STATUSES.WORKING && normalized.started_at ? secondsBetween(normalized.started_at, now) : 0;
  return completedSessions + liveSession;
}

export function getTicketMinutes(ticket, now = new Date()) {
  return Math.round(getTicketSeconds(ticket, now) / 60);
}

export function getSubtaskProgress(ticket) {
  const subtasks = asArray(ticket.subtasks).map(normalizeSubtask).filter((st) => st.title || st.done || st.completed);
  if (!subtasks.length) return null;
  const done = subtasks.filter((st) => st.done || st.completed).length;
  return { done, total: subtasks.length, pct: Math.round((done / subtasks.length) * 100), allDone: done === subtasks.length };
}

export function getTicketDisplayStatus(ticket) {
  return normalizeTicket(ticket).status;
}

async function recordHistory(entry) {
  await put(STORES.history, {
    id: uid('h-'),
    employee_uuid: entry.employee_uuid || employeeUuid(),
    timestamp: Date.now(),
    date: todayISO(),
    time: formatTime(new Date()),
    _dirty: entry._dirty !== undefined ? entry._dirty : true,
    ...entry
  });
}

async function saveTicket(ticket, historyEntry) {
  const normalized = normalizeTicket(ticket);
  normalized.total_working_seconds = getCompletedTicketSeconds(normalized);
  normalized.total_working_minutes = getTicketMinutes(normalized);
  normalized.subtask_progress = getSubtaskProgress(normalized);
  normalized.updated_timestamp = Date.now();
  normalized.employee_uuid = normalized.employee_uuid || employeeUuid();
  normalized.assigned_by = normalized.assigned_by || employeeUuid();
  normalized._dirty = true;
  if (ticket._new !== undefined) normalized._new = ticket._new;
  await put(STORES.tickets, normalized);
  if (historyEntry) await recordHistory(historyEntry);
  return normalized;
}

export async function listTickets() {
  return (await getAll(STORES.tickets)).filter(Boolean).map(normalizeTicket).filter((ticket) => !ticket._deleted);
}

export async function getTicket(id) {
  const ticket = await getByKey(STORES.tickets, id);
  if (!ticket || ticket._deleted) return null;
  return normalizeTicket(ticket);
}

export async function createTicket(input) {
  const ticket = normalizeTicket({
    ...input,
    status: STATUSES.PLANNED,
    created_date: todayISO(),
    planned_date: input.planned_date || todayISO(),
    created_timestamp: Date.now(),
    updated_timestamp: Date.now(),
    sessions: [],
    subtasks: asArray(input.subtasks),
    total_working_minutes: 0,
    feedback: emptyFeedback()
  });
  ticket.id = uid();
  ticket.employee_uuid = input.employee_uuid || employeeUuid();
  ticket.assigned_by = input.assigned_by || employeeUuid();
  ticket._dirty = true;
  ticket._new = true;
  await put(STORES.tickets, ticket);
  const id = ticket.id;
  await recordHistory({
    action: 'ticket_created',
    ticket_id: id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: 0,
    details: `Created ticket "${ticket.title}".`
  });
  return ticket;
}

export async function updateTicket(id, changes) {
  const current = await getTicket(id);
  if (!current) return null;
  const merged = normalizeTicket({ ...current, ...changes, id, updated_timestamp: Date.now() });
  if (current.status === STATUSES.WORKING && current.started_at) {
    merged.started_at = current.started_at;
  }
  merged.total_working_minutes = getTicketMinutes(merged);
  merged._dirty = true;
  merged._new = current._new || false;
  await put(STORES.tickets, merged);
  await recordHistory({
    action: 'ticket_updated',
    ticket_id: id,
    ticket_title: merged.title,
    status: merged.status,
    ticket_category: merged.category,
    ticket_priority: merged.priority,
    duration_minutes: merged.total_working_minutes,
    details: `Updated ticket "${merged.title}".`
  });
  return merged;
}

export async function toggleSubtask(ticketId, subtaskId) {
  const ticket = await getTicket(ticketId);
  if (!ticket) return null;
  ticket.subtasks = ticket.subtasks.map((st) =>
    st.id === subtaskId ? { ...st, done: !Boolean(st.done || st.completed), completed: !Boolean(st.done || st.completed) } : st
  );
  const saved = await saveTicket(ticket, null);
  const progress = getSubtaskProgress(saved);
  if (progress?.allDone && saved.status !== STATUSES.COMPLETED && saved.status !== STATUSES.ARCHIVED && (saved.status === STATUSES.WORKING || saved.status === STATUSES.PAUSED)) {
    return completeTicket(saved.id, {
      completion_notes: saved.completion_notes || 'Completed via subtasks.'
    });
  }
  return saved;
}

export async function deleteTicket(id) {
  const current = await getTicket(id);
  if (!current) return false;
  await put(STORES.tickets, { ...current, _deleted: true, _dirty: true, _new: false, updated_timestamp: Date.now() });
  await recordHistory({
    action: 'ticket_deleted',
    ticket_id: id,
    ticket_title: current.title,
    status: current.status,
    ticket_category: current.category,
    ticket_priority: current.priority,
    duration_minutes: current.total_working_minutes,
    details: `Deleted ticket "${current.title}".`
  });
  return true;
}

export async function startTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status === STATUSES.WORKING || ticket.status === STATUSES.ARCHIVED) return ticket;
  ticket.status = STATUSES.WORKING;
  ticket.started_at = new Date().toISOString();
  ticket.paused_at = null;
  return saveTicket(ticket, {
    action: 'ticket_started',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Started working on "${ticket.title}".`
  });
}

export async function pauseTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status !== STATUSES.WORKING || !ticket.started_at) return ticket;
  const now = new Date().toISOString();
  const session = {
    id: uid('session-'),
    start: ticket.started_at,
    end: now,
    duration: minutesBetween(ticket.started_at, now),
    duration_seconds: secondsBetween(ticket.started_at, now)
  };
  ticket.sessions = [...ticket.sessions, session];
  ticket.status = STATUSES.PAUSED;
  ticket.started_at = null;
  ticket.paused_at = now;
  return saveTicket(ticket, {
    action: 'ticket_paused',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Paused "${ticket.title}" after ${session.duration} minutes.`
  });
}

export async function resumeTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status !== STATUSES.PAUSED || ticket.status === STATUSES.ARCHIVED) return ticket;
  ticket.status = STATUSES.WORKING;
  ticket.started_at = new Date().toISOString();
  ticket.paused_at = null;
  return saveTicket(ticket, {
    action: 'ticket_resumed',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Resumed "${ticket.title}".`
  });
}

export async function completeTicket(id, completion = {}) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status === STATUSES.COMPLETED || ticket.status === STATUSES.ARCHIVED) return ticket;
  const now = new Date().toISOString();
  if (ticket.status === STATUSES.WORKING && ticket.started_at) {
    ticket.sessions = [
      ...ticket.sessions,
      { id: uid('session-'), start: ticket.started_at, end: now, duration: minutesBetween(ticket.started_at, now), duration_seconds: secondsBetween(ticket.started_at, now) }
    ];
  }
  ticket.status = STATUSES.COMPLETED;
  ticket.completed_at = now;
  ticket.started_at = null;
  ticket.paused_at = null;
  ticket.completion_notes = normalizeText(completion.completion_notes || ticket.completion_notes || '');
  ticket.feedback = {
    ...emptyFeedback(),
    ...(ticket.feedback || {}),
    summary: normalizeText(completion.summary ?? ticket.feedback?.summary ?? ''),
    problems: normalizeText(completion.problems ?? ticket.feedback?.problems ?? ''),
    review: normalizeText(completion.review ?? ticket.feedback?.review ?? ''),
    notes: normalizeText(completion.notes ?? ticket.feedback?.notes ?? '')
  };
  return saveTicket(ticket, {
    action: 'ticket_completed',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: getTicketMinutes(ticket),
    details: `Completed "${ticket.title}" in ${getTicketMinutes(ticket)} minutes.`
  });
}

export async function archiveTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status === STATUSES.ARCHIVED) return ticket;
  const now = new Date().toISOString();
  if (ticket.status === STATUSES.WORKING && ticket.started_at) {
    ticket.sessions = [
      ...ticket.sessions,
      { id: uid('session-'), start: ticket.started_at, end: now, duration: minutesBetween(ticket.started_at, now), duration_seconds: secondsBetween(ticket.started_at, now) }
    ];
  }
  ticket.status = STATUSES.ARCHIVED;
  ticket.archived_at = now;
  ticket.started_at = null;
  ticket.paused_at = null;
  return saveTicket(ticket, {
    action: 'ticket_archived',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Archived "${ticket.title}".`
  });
}

export async function unarchiveTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status !== STATUSES.ARCHIVED) return ticket;
  ticket.status = STATUSES.PLANNED;
  ticket.archived_at = null;
  ticket.completed_at = null;
  ticket.started_at = null;
  ticket.paused_at = null;
  return saveTicket(ticket, {
    action: 'ticket_unarchived',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: getTicketMinutes(ticket),
    details: `Restored "${ticket.title}" to Planned.`
  });
}

export async function moveTicketToStatus(id, targetStatus) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status === STATUSES.ARCHIVED) return ticket;

  const nextStatus = Object.values(STATUSES).includes(targetStatus) ? targetStatus : STATUSES.PLANNED;
  if (ticket.status === nextStatus) return ticket;

  const now = new Date().toISOString();
  const fromStatus = ticket.status;

  if (ticket.status === STATUSES.WORKING && ticket.started_at) {
    ticket.sessions = [
      ...ticket.sessions,
      { id: uid('session-'), start: ticket.started_at, end: now, duration: minutesBetween(ticket.started_at, now) }
    ];
  }

  ticket.status = nextStatus;
  ticket.completed_at = nextStatus === STATUSES.COMPLETED ? now : null;
  ticket.started_at = nextStatus === STATUSES.WORKING ? now : null;
  ticket.paused_at = nextStatus === STATUSES.PAUSED ? now : null;
  ticket.archived_at = null;

  return saveTicket(ticket, {
    action: 'ticket_moved',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: getTicketMinutes(ticket),
    details: `Moved "${ticket.title}" from ${fromStatus} to ${nextStatus}.`
  });
}

export async function duplicateForTomorrow(id) {
  const ticket = await getTicket(id);
  if (!ticket) return null;
  const clone = normalizeTicket({
    ...ticket,
    id: undefined,
    status: STATUSES.PLANNED,
    created_date: todayISO(),
    planned_date: tomorrowISO(),
    started_at: null,
    completed_at: null,
    archived_at: null,
    paused_at: null,
    sessions: [],
    subtasks: ticket.subtasks.map((st) => ({ ...st, id: uid('st-'), done: false, completed: false })),
    total_working_minutes: 0,
    completion_notes: '',
    feedback: emptyFeedback(),
    created_timestamp: Date.now(),
    updated_timestamp: Date.now()
  });
  clone.id = uid();
  clone.employee_uuid = ticket.employee_uuid || employeeUuid();
  clone.assigned_by = employeeUuid();
  clone.source = 'self';
  clone._dirty = false;
  clone._new = false;
  await put(STORES.tickets, clone);
  const newId = clone.id;
  await recordHistory({
    action: 'ticket_duplicated',
    ticket_id: newId,
    ticket_title: clone.title,
    status: clone.status,
    ticket_category: clone.category,
    ticket_priority: clone.priority,
    duration_minutes: 0,
    details: `Duplicated "${ticket.title}" for tomorrow.`
  });
  return clone;
}

export async function archiveCompletedTickets(ids = []) {
  const saved = [];
  for (const id of ids) saved.push(await archiveTicket(id));
  return saved;
}

export async function clearAllTickets() {
  await clear(STORES.tickets);
}

export async function replaceAllTickets(tickets = []) {
  await clear(STORES.tickets);
  for (const ticket of tickets) await put(STORES.tickets, { ...normalizeTicket(ticket), _dirty: false, _new: false, _deleted: false });
}

export async function replaceAllHistory(entries = []) {
  await clear(STORES.history);
  for (const entry of entries) await put(STORES.history, { id: entry.id || uid('h-'), ...entry, _dirty: false });
}

export async function addHistoryEntry(entry) {
  await recordHistory(entry);
}

export async function getHistoryEntries() {
  return getAll(STORES.history);
}
