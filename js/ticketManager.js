import { STORES, STATUSES } from './constants.js';
import { add, clear, getAll, getByKey, put, remove } from './db.js';
import { formatDateTime, formatTime, normalizeText, todayISO, tomorrowISO, uid } from './utils.js';

function asArray(value) {
  return Array.isArray(value) ? value : [];
}

function emptyFeedback() {
  return {
    summary: '',
    problems: '',
    review: '',
    notes: ''
  };
}

export function normalizeTicket(ticket = {}) {
  return {
    id: ticket.id,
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
    total_working_minutes: Number.isFinite(ticket.total_working_minutes) ? ticket.total_working_minutes : 0,
    sessions: asArray(ticket.sessions).map((session) => ({
      id: session.id || uid('session-'),
      start: session.start || null,
      end: session.end || null,
      duration: Number.isFinite(session.duration) ? session.duration : 0
    })),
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

export function getTicketMinutes(ticket, now = new Date()) {
  const normalized = normalizeTicket(ticket);
  const completedSessions = normalized.sessions.reduce((total, session) => total + (session.duration || minutesBetween(session.start, session.end)), 0);
  const liveSession = normalized.status === STATUSES.WORKING && normalized.started_at ? minutesBetween(normalized.started_at, now) : 0;
  return completedSessions + liveSession;
}

export function getTicketDisplayStatus(ticket) {
  return normalizeTicket(ticket).status;
}

async function recordHistory(entry) {
  await add(STORES.history, {
    timestamp: Date.now(),
    date: todayISO(),
    time: formatTime(new Date()),
    ...entry
  });
}

async function saveTicket(ticket, historyEntry) {
  const normalized = normalizeTicket(ticket);
  normalized.total_working_minutes = getTicketMinutes(normalized);
  normalized.updated_timestamp = Date.now();
  await put(STORES.tickets, normalized);
  if (historyEntry) {
    await recordHistory(historyEntry);
  }
  return normalized;
}

export async function listTickets() {
  return (await getAll(STORES.tickets)).map(normalizeTicket);
}

export async function getTicket(id) {
  const ticket = await getByKey(STORES.tickets, id);
  return ticket ? normalizeTicket(ticket) : null;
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
    total_working_minutes: 0,
    feedback: emptyFeedback()
  });
  delete ticket.id;
  const id = await add(STORES.tickets, ticket);
  ticket.id = id;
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
  const merged = normalizeTicket({
    ...current,
    ...changes,
    id,
    updated_timestamp: Date.now()
  });
  if (current.status === STATUSES.WORKING && current.started_at) {
    merged.started_at = current.started_at;
  }
  merged.total_working_minutes = getTicketMinutes(merged);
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

export async function deleteTicket(id) {
  const current = await getTicket(id);
  if (!current) return false;
  await remove(STORES.tickets, id);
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
  const saved = await saveTicket(ticket, {
    action: 'ticket_started',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Started working on "${ticket.title}".`
  });
  return saved;
}

export async function pauseTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status !== STATUSES.WORKING || !ticket.started_at) return ticket;
  const now = new Date().toISOString();
  const session = {
    id: uid('session-'),
    start: ticket.started_at,
    end: now,
    duration: minutesBetween(ticket.started_at, now)
  };
  ticket.sessions = [...ticket.sessions, session];
  ticket.status = STATUSES.PAUSED;
  ticket.started_at = null;
  ticket.paused_at = now;
  const saved = await saveTicket(ticket, {
    action: 'ticket_paused',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Paused "${ticket.title}" after ${session.duration} minutes.`
  });
  return saved;
}

export async function resumeTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status !== STATUSES.PAUSED || ticket.status === STATUSES.ARCHIVED) return ticket;
  ticket.status = STATUSES.WORKING;
  ticket.started_at = new Date().toISOString();
  ticket.paused_at = null;
  const saved = await saveTicket(ticket, {
    action: 'ticket_resumed',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Resumed "${ticket.title}".`
  });
  return saved;
}

export async function completeTicket(id, completion = {}) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status === STATUSES.COMPLETED || ticket.status === STATUSES.ARCHIVED) return ticket;
  const now = new Date().toISOString();
  if (ticket.status === STATUSES.WORKING && ticket.started_at) {
    ticket.sessions = [
      ...ticket.sessions,
      {
        id: uid('session-'),
        start: ticket.started_at,
        end: now,
        duration: minutesBetween(ticket.started_at, now)
      }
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
  const saved = await saveTicket(ticket, {
    action: 'ticket_completed',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: getTicketMinutes(ticket),
    details: `Completed "${ticket.title}" in ${savedWorkingLabel(ticket)}.`
  });
  return saved;
}

function savedWorkingLabel(ticket) {
  return `${getTicketMinutes(ticket)} minutes`;
}

export async function archiveTicket(id) {
  const ticket = await getTicket(id);
  if (!ticket || ticket.status === STATUSES.ARCHIVED) return ticket;
  const now = new Date().toISOString();
  if (ticket.status === STATUSES.WORKING && ticket.started_at) {
    ticket.sessions = [
      ...ticket.sessions,
      {
        id: uid('session-'),
        start: ticket.started_at,
        end: now,
        duration: minutesBetween(ticket.started_at, now)
      }
    ];
  }
  ticket.status = STATUSES.ARCHIVED;
  ticket.archived_at = now;
  ticket.started_at = null;
  ticket.paused_at = null;
  const saved = await saveTicket(ticket, {
    action: 'ticket_archived',
    ticket_id: ticket.id,
    ticket_title: ticket.title,
    status: ticket.status,
    ticket_category: ticket.category,
    ticket_priority: ticket.priority,
    duration_minutes: ticket.total_working_minutes,
    details: `Archived "${ticket.title}".`
  });
  return saved;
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
    total_working_minutes: 0,
    completion_notes: '',
    feedback: emptyFeedback(),
    created_timestamp: Date.now(),
    updated_timestamp: Date.now()
  });
  delete clone.id;
  const newId = await add(STORES.tickets, clone);
  clone.id = newId;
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
  for (const id of ids) {
    saved.push(await archiveTicket(id));
  }
  return saved;
}

export async function clearAllTickets() {
  await clear(STORES.tickets);
}

export async function replaceAllTickets(tickets = []) {
  await clear(STORES.tickets);
  for (const ticket of tickets) {
    await put(STORES.tickets, normalizeTicket(ticket));
  }
}

export async function replaceAllHistory(entries = []) {
  await clear(STORES.history);
  for (const entry of entries) {
    await add(STORES.history, entry);
  }
}

export async function addHistoryEntry(entry) {
  await recordHistory(entry);
}

export async function getHistoryEntries() {
  return getAll(STORES.history);
}
