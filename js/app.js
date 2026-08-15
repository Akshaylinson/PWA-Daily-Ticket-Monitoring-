import { APP_NAME, CATEGORIES, DEFAULT_SETTINGS, PRIORITIES, ROUTES, STATUSES, STORES } from './constants.js';
import { startAutoSync, syncNow } from './sync.js';
import { mountWidget, destroyWidget } from './widget.js';
import { put, clear, getSettingsMap, upsertSettings, upsertPresence } from './db.js';
import { normalizeTicket, getSubtaskProgress, listTickets, createTicket, updateTicket, deleteTicket, startTicket, pauseTicket, resumeTicket, completeTicket, archiveTicket, unarchiveTicket, duplicateForTomorrow, moveTicketToStatus, toggleSubtask, replaceAllTickets, replaceAllHistory, getHistoryEntries } from './ticketManager.js';
import { listJournalEntries, saveJournalEntry, deleteJournalEntry, replaceAllJournalEntries } from './journalManager.js';
import { listStickyNotes, saveStickyNote, deleteStickyNote, replaceAllStickyNotes, getStickyNoteColors } from './stickyNotesManager.js';
import { buildAnalytics, buildStatisticsExport, formatExtremeTicket, buildHeatmapData, buildGoalVsActual, buildTicketAgingData, buildFocusScore, buildCategoryStackedBar, buildCompletionVelocity, buildLongestSession } from './analytics.js';
import { isClearToday } from './badges.js';
import { destroyAllCharts, renderCharts } from './chartManager.js';
import { exportPackage } from './exportManager.js';
import { importPackage } from './importManager.js';
import {
  escapeHtml,
  formatDate,
  formatDateTime,
  formatDurationClock,
  formatMinutes,
  formatHours,
  hashPassword,
  normalizeText,
  randomSalt,
  todayISO,
  tomorrowISO
} from './utils.js';
import {
  renderAppShell,
  renderAuthScreen,
  renderBadgeSet,
  renderButton,
  renderEmptyState,
  renderInlineNote,
  renderKeyValueList,
  renderLabelValue,
  renderModal,
  renderPillGroup,
  renderPrimaryButton,
  renderSearchBar,
  renderSection,
  renderStatCards,
  renderTable,
  renderToast,
  renderWorkDuration,
  statusPill
} from './ui.js';

const root = document.getElementById('app');

const state = {
  authenticated: false,
  profile: null,
  session: null, // { uuid, role, employee_name }
  settings: { ...DEFAULT_SETTINGS },
  tickets: [],
  history: [],
  journalEntries: [],
  stickyNotes: [],
  analytics: buildAnalytics([], DEFAULT_SETTINGS, []),
  presence: [],
  route: 'dashboard',
  ticketsView: 'table',
  draggingTicketId: null,
  journalDate: todayISO(),
  filters: {
    search: '',
    status: 'All',
    priority: 'All',
    category: 'All',
    sort: 'latest'
  },
  historyFilters: {
    search: '',
    status: 'All',
    priority: 'All',
    category: 'All',
    sort: 'latest'
  },
  modal: null,
  bootstrapped: false
};

function currentRoute() {
  const route = (location.hash || '#dashboard').replace('#', '');
  return ROUTES.some((item) => item.key === route) ? route : 'dashboard';
}

function uniqueCategories() {
  return Array.from(new Set([
    ...CATEGORIES,
    ...state.tickets.map((ticket) => ticket.category).filter(Boolean)
  ]));
}

function priorityRank(priority) {
  return ({ Critical: 4, High: 3, Medium: 2, Low: 1 })[priority] || 0;
}

function ticketText(ticket) {
  return [
    ticket.title,
    ticket.description,
    ticket.category,
    ticket.priority,
    ticket.status,
    ticket.completion_notes,
    ticket.feedback?.summary,
    ticket.feedback?.problems,
    ticket.feedback?.review,
    ticket.feedback?.notes,
    ...(ticket.subtasks || []).map((subtask) => subtask.title)
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function sortTickets(list, sort) {
  const copy = [...list];
  switch (sort) {
    case 'oldest':
      return copy.sort((a, b) => (a.created_timestamp || 0) - (b.created_timestamp || 0));
    case 'planned':
      return copy.sort((a, b) => String(a.planned_date || '').localeCompare(String(b.planned_date || '')) || (b.created_timestamp || 0) - (a.created_timestamp || 0));
    case 'duration':
      return copy.sort((a, b) => (b.total_working_minutes || 0) - (a.total_working_minutes || 0));
    case 'priority':
      return copy.sort((a, b) => priorityRank(b.priority) - priorityRank(a.priority));
    case 'latest':
    default:
      return copy.sort((a, b) => (b.created_timestamp || 0) - (a.created_timestamp || 0));
  }
}

function filterTickets(list, filters) {
  const query = normalizeText(filters.search || '').toLowerCase();
  const filtered = list.filter((ticket) => {
    const statusMatch = filters.status === 'All' || ticket.status === filters.status;
    const priorityMatch = filters.priority === 'All' || ticket.priority === filters.priority;
    const categoryMatch = filters.category === 'All' || ticket.category === filters.category;
    const textMatch = !query || ticketText(ticket).includes(query);
    return statusMatch && priorityMatch && categoryMatch && textMatch;
  });
  return sortTickets(filtered, filters.sort);
}

function filterHistory(list, filters) {
  const query = normalizeText(filters.search || '').toLowerCase();
  const priorityMatch = filters.priority === 'All' || !filters.priority || String(filters.priority) === 'All';
  const categoryMatch = filters.category === 'All' || !filters.category || String(filters.category) === 'All';
  const statusMatch = filters.status === 'All' || !filters.status || String(filters.status) === 'All';
  return [...list]
    .filter((entry) => {
      const text = [
        entry.action,
        entry.ticket_title,
        entry.status,
        entry.ticket_category,
        entry.ticket_priority,
        entry.details,
        entry.date,
        entry.time
      ].filter(Boolean).join(' ').toLowerCase();
      const matchesPriority = priorityMatch || entry.ticket_priority === filters.priority;
      const matchesCategory = categoryMatch || entry.ticket_category === filters.category;
      const matchesStatus = statusMatch || entry.status === filters.status;
      return (!query || text.includes(query)) && matchesPriority && matchesCategory && matchesStatus;
    })
    .sort((a, b) => {
      if (filters.sort === 'oldest') return (a.timestamp || 0) - (b.timestamp || 0);
      if (filters.sort === 'duration') return (b.duration_minutes || 0) - (a.duration_minutes || 0);
      return (b.timestamp || 0) - (a.timestamp || 0);
    });
}

function getSession() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || 'null'); } catch { return null; }
}

async function loadData() {
  const sess = getSession();
  if (!sess || !sess.uuid) { state.authenticated = false; return; }
  state.session = sess;
  state.profile = { id: 1, employee_name: sess.employee_name, username: sess.uuid, uuid: sess.uuid, role: sess.role };
  state.authenticated = true;

  const [tickets, history, journal, notes, settings] = await Promise.all([
    listTickets().catch(() => []),
    getHistoryEntries().catch(() => []),
    listJournalEntries().catch(() => []),
    listStickyNotes().catch(() => []),
    getSettingsMap().catch(() => ({}))
  ]);
  state.tickets        = tickets.map(t => ({ ...normalizeTicket(t), source: t.source || null }));
  state.history        = history;
  state.journalEntries = journal;
  state.stickyNotes    = notes;
  const { _dirty: settingsDirty, ...settingsData } = settings;
  state.settings       = { ...DEFAULT_SETTINGS, ...settingsData };
  state.presence       = [{ date: todayISO(), timestamp: Date.now() }];
  upsertPresence(todayISO(), Date.now(), true).catch(() => {});

  if (state.settings.autoRescheduleOverdue) {
    const today = todayISO();
    const overdue = state.tickets.filter(t =>
      t.planned_date && t.planned_date < today &&
      (t.status === STATUSES.PLANNED || t.status === STATUSES.PAUSED)
    );
    for (const t of overdue) {
      const updated = await updateTicket(t.id, { planned_date: today });
      state.tickets = state.tickets.map(x => x.id === t.id ? updated : x);
    }
  }
  state.analytics = buildAnalytics(state.tickets, state.settings, state.presence);
}


function toast(message, type = 'info') {
  const container = document.getElementById('toast-root');
  if (!container) return;
  const node = document.createElement('div');
  node.innerHTML = renderToast(message, type);
  const toastNode = node.firstElementChild;
  container.appendChild(toastNode);
  setTimeout(() => {
    toastNode?.remove();
  }, 3200);
}

function openModal(html) {
  const container = document.getElementById('modal-root');
  if (!container) return;
  container.innerHTML = html;
  state.modal = true;
  window.lucide?.createIcons?.();
}

function closeModal() {
  const container = document.getElementById('modal-root');
  if (container) container.innerHTML = '';
  state.modal = false;
}

function renderShell(content, subtitle = '') {
  root.innerHTML = renderAppShell({
    activeRoute: state.route,
    content,
    user: state.profile,
    subtitle
  });
  window.lucide?.createIcons?.();
}

function renderAuth() {
  location.replace('./login.html');
}

function workingTicket() {
  return state.tickets.find((ticket) => ticket.status === STATUSES.WORKING) || null;
}

function activeTicket() {
  return state.tickets.find((ticket) => ticket.status === STATUSES.WORKING || ticket.status === STATUSES.PAUSED) || null;
}

function ticketWorkClock(ticket) {
  if (!ticket) return '00:00:00';
  const baseSeconds = Math.max(0, Number(ticket.total_working_seconds || 0));
  if (ticket.status === STATUSES.WORKING && ticket.started_at) {
    const liveSeconds = Math.max(0, Math.floor((Date.now() - new Date(ticket.started_at).getTime()) / 1000));
    return formatDurationClock(baseSeconds + liveSeconds);
  }
  return formatDurationClock(baseSeconds);
}

function ticketTotalClock(ticket) {
  if (!ticket) return '00:00:00';
  return formatDurationClock(Math.max(0, Number(ticket.total_working_seconds || 0)));
}

function isAdminAssigned(ticket) {
  return ticket.source === 'admin' || (ticket.assigned_by && ticket.assigned_by !== state.session?.uuid);
}

function isEmployeeCreated(ticket) {
  return ticket.source === 'self' || (!ticket.source && ticket.assigned_by === state.session?.uuid);
}

function isOverdue(ticket) {
  const today = todayISO();
  return (
    ticket.planned_date &&
    ticket.planned_date < today &&
    ticket.status !== STATUSES.COMPLETED &&
    ticket.status !== STATUSES.ARCHIVED
  );
}

function overdueBadge() {
  return `<span class="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[0.65rem] font-bold uppercase tracking-wide text-rose-600"><i data-lucide="alert-circle" class="h-3 w-3"></i>Overdue</span>`;
}

function adminAssignedTickets() {
  return state.tickets.filter((ticket) =>
    ticket.status !== STATUSES.COMPLETED &&
    ticket.status !== STATUSES.ARCHIVED &&
    isAdminAssigned(ticket)
  );
}

function employeeCreatedTickets() {
  return state.tickets.filter((ticket) =>
    ticket.status !== STATUSES.COMPLETED &&
    ticket.status !== STATUSES.ARCHIVED &&
    isEmployeeCreated(ticket)
  );
}

function todayTickets() {
  const today = todayISO();
  const current = workingTicket();
  return {
    planned: state.tickets.filter((ticket) => ticket.status === STATUSES.PLANNED && (ticket.planned_date === today || isAdminAssigned(ticket))),
    working: state.tickets.filter((ticket) => ticket.status === STATUSES.WORKING),
    paused: state.tickets.filter((ticket) => ticket.status === STATUSES.PAUSED),
    completed: state.tickets.filter((ticket) => ticket.completed_at && todayISO(ticket.completed_at) === today),
    overdue: state.tickets.filter(isOverdue),
    current
  };
}

function journalEntryForDate(date) {
  return state.journalEntries.find((entry) => entry.date === date) || null;
}

function journalPreview(content = '') {
  const lines = String(content || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return 'No content yet';
  const firstLine = lines[0];
  return firstLine.length > 120 ? `${firstLine.slice(0, 117)}...` : firstLine;
}

function stickyNotePreview(content = '') {
  const lines = String(content || '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  if (!lines.length) return 'Start typing a quick reminder, blocker, or follow-up.';
  const joined = lines.slice(0, 4).join(' ');
  return joined.length > 160 ? `${joined.slice(0, 157)}...` : joined;
}

function stickyNoteColorInfo(color = 'mint') {
  const palette = {
    mint: { className: 'sticky-note-mint', label: 'Mint' },
    cream: { className: 'sticky-note-cream', label: 'Cream' },
    pink: { className: 'sticky-note-pink', label: 'Pink' },
    blue: { className: 'sticky-note-blue', label: 'Blue' },
    lavender: { className: 'sticky-note-lavender', label: 'Lavender' },
    lemon: { className: 'sticky-note-lemon', label: 'Lemon' }
  };
  return palette[color] || palette.mint;
}

function stickyNoteBoard() {
  const notes = state.stickyNotes || [];
  if (!notes.length) {
    return renderEmptyState('No sticky notes yet', 'Create quick reminders, blockers, or client follow-ups from the dashboard.');
  }

  return `
    <div class="sticky-notes-board">
      ${notes.map((note, index) => {
        const colorInfo = stickyNoteColorInfo(note.color);
        return `
          <article class="sticky-note-card ${colorInfo.className} sticky-note-tilt-${index % 3}" data-note-id="${note.id}">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="sticky-note-label">${escapeHtml(colorInfo.label)}</div>
                <h3 class="mt-2 truncate text-lg font-semibold text-ink-900">${escapeHtml(note.title || 'Untitled note')}</h3>
              </div>
              <div class="flex items-center gap-1.5">
                <button type="button" data-action="edit-sticky-note" data-id="${note.id}" class="sticky-note-icon-btn" aria-label="Edit sticky note">
                  <i data-lucide="pencil" class="h-3.5 w-3.5"></i>
                </button>
                <button type="button" data-action="delete-sticky-note" data-id="${note.id}" class="sticky-note-icon-btn" aria-label="Delete sticky note">
                  <i data-lucide="trash-2" class="h-3.5 w-3.5"></i>
                </button>
              </div>
            </div>
            <p class="sticky-note-body mt-4 text-sm text-ink-800">${escapeHtml(stickyNotePreview(note.content))}</p>
            <div class="mt-5 flex items-end justify-between gap-3">
              <div class="text-xs text-ink-500">${formatDate(note.created_date || note.created_timestamp || todayISO())}</div>
              <button type="button" data-action="edit-sticky-note" data-id="${note.id}" class="control px-3 py-2 text-xs font-semibold">Edit</button>
            </div>
          </article>
        `;
      }).join('')}
    </div>
  `;
}

function stickyNoteModal(note = null) {
  const values = note || {};
  const colors = getStickyNoteColors();
  const title = note ? 'Edit Sticky Note' : 'Add Sticky Note';
  const body = `
    <form id="sticky-note-form" data-note-id="${values.id || ''}" class="space-y-4">
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Title</label>
        <input name="title" class="control w-full px-4 py-3" value="${escapeHtml(values.title || '')}" placeholder="Quick note title" />
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Note</label>
        <textarea name="content" class="control min-h-44 w-full px-4 py-3" placeholder="Type reminders, blockers, decisions, or follow-ups...">${escapeHtml(values.content || '')}</textarea>
      </div>
      <div>
        <div class="mb-2 block text-sm font-semibold text-ink-700">Color</div>
        <div class="grid gap-2 sm:grid-cols-3">
          ${colors.map((color) => `
            <label class="sticky-note-color-choice ${stickyNoteColorInfo(color).className} ${String(values.color || 'mint') === color ? 'is-selected' : ''}">
              <input type="radio" name="color" value="${escapeHtml(color)}" class="sr-only" ${String(values.color || 'mint') === color ? 'checked' : ''} />
              <span>${escapeHtml(stickyNoteColorInfo(color).label)}</span>
            </label>
          `).join('')}
        </div>
      </div>
      <p class="text-sm text-ink-500">Sticky notes are stored locally and can be edited or removed directly from the dashboard.</p>
    </form>
  `;
  const footer = `
    <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
    <button data-action="save-sticky-note" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">${note ? 'Save Changes' : 'Add Note'}</button>
  `;
  openModal(renderModal({ title, body, footer, width: 'max-w-2xl' }));
}

function journalPage() {
  const selectedDate = state.journalDate || todayISO();
  const entry = journalEntryForDate(selectedDate);
  const recentEntries = state.journalEntries.slice(0, 8);
  return `
    <div class="space-y-5">
      ${renderStatCards([
        { label: 'Saved Days', value: state.journalEntries.length, icon: 'notebook-text', helper: 'Daily notes stored locally' },
        { label: 'Selected Date', value: formatDate(selectedDate), icon: 'calendar-days', helper: entry ? 'Entry found for this day' : 'No entry saved yet' },
        { label: 'Latest Entry', value: state.journalEntries[0] ? formatDate(state.journalEntries[0].date) : 'None', icon: 'clock-4', helper: 'Most recent journal update' }
      ])}

      <section class="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div class="min-w-0">
              <h2 class="text-xl font-semibold text-ink-900">Notes / Daily Journal</h2>
              <p class="mt-1 text-sm text-ink-500">Capture blockers, decisions, reminders, or anything that should live outside a ticket.</p>
            </div>
            <button type="button" data-action="journal-today" class="control px-3 py-2 text-xs font-semibold">Today</button>
          </div>
          <form id="journal-form" class="mt-5 space-y-4">
            <div class="grid gap-4 md:grid-cols-[1fr_auto] md:items-end">
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Journal Date</label>
                <input id="journal-date" data-field="journalDate" type="date" class="control w-full px-4 py-3" value="${escapeHtml(selectedDate)}" />
              </div>
              <div class="flex flex-wrap gap-2">
                <button type="button" data-action="save-journal" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Note</button>
                ${entry ? `<button type="button" data-action="delete-journal" class="control px-4 py-3 text-sm font-semibold text-rose-700">Delete</button>` : ''}
              </div>
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Journal Entry</label>
              <textarea name="content" class="control min-h-80 w-full px-4 py-3" placeholder="Type blockers, decisions, reminders, or quick notes for the day...">${escapeHtml(entry?.content || '')}</textarea>
            </div>
            <p class="text-sm text-ink-500">This note is searchable by date and stays on this device only.</p>
          </form>
        </div>

        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <div>
            <h2 class="text-xl font-semibold text-ink-900">Search by Date</h2>
            <p class="mt-1 text-sm text-ink-500">Jump to an existing note or inspect the recent daily journal trail.</p>
          </div>
          <div class="mt-5 space-y-4">
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Find Date</label>
              <input data-field="journalDate" type="date" class="control w-full px-4 py-3" value="${escapeHtml(selectedDate)}" />
            </div>
            <div>
              <h3 class="text-sm font-semibold uppercase tracking-[0.2em] text-ink-500">Recent Entries</h3>
              <div class="mt-3 space-y-3">
                ${recentEntries.length ? recentEntries.map((entryItem) => `
                  <button type="button" data-action="select-journal-date" data-date="${escapeHtml(entryItem.date)}" class="w-full rounded-2xl border border-ink-200 bg-white/80 p-4 text-left transition hover:border-teal-200 hover:bg-teal-50/50">
                    <div class="flex items-center justify-between gap-3">
                      <div class="font-semibold text-ink-900">${formatDate(entryItem.date)}</div>
                      <span class="text-xs font-semibold uppercase tracking-[0.16em] text-teal-700">Open</span>
                    </div>
                    <p class="mt-1 text-sm text-ink-500">${escapeHtml(journalPreview(entryItem.content))}</p>
                  </button>
                `).join('') : renderEmptyState('No journal entries yet', 'Pick a date and write your first daily note.')}
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  `;
}

function ticketRow(ticket) {
  const actions = [];
  const progress = subtaskProgress(ticket);
  if (ticket.status === STATUSES.PLANNED) actions.push(`<button data-action="start-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Start</button>`);
  if (ticket.status === STATUSES.WORKING) actions.push(`<button data-action="pause-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Pause</button>`);
  if (ticket.status === STATUSES.PAUSED) actions.push(`<button data-action="resume-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Resume</button>`);
  if (ticket.status !== STATUSES.COMPLETED && ticket.status !== STATUSES.ARCHIVED) actions.push(`<button data-action="complete-ticket" data-id="${ticket.id}" class="rounded-2xl bg-teal-600 px-3 py-2 text-xs font-semibold text-white">Complete</button>`);
  actions.push(`<button data-action="duplicate-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Duplicate</button>`);
  if (ticket.status !== STATUSES.COMPLETED && ticket.status !== STATUSES.ARCHIVED) {
    actions.push(`<button data-action="edit-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Edit</button>`);
  }
  if (isEmployeeCreated(ticket)) {
    actions.push(`<button data-action="delete-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold text-rose-700">Delete</button>`);
  }
  return `
    <tr class="${isAdminAssigned(ticket) ? 'border-t border-amber-200 bg-amber-50/40' : isEmployeeCreated(ticket) ? 'border-t border-emerald-200 bg-emerald-50/40' : 'border-t border-ink-200/80'} align-top">
      <td class="px-4 py-4">
        <div class="flex items-center gap-2 flex-wrap">
          <button data-action="view-ticket" data-id="${ticket.id}" class="text-left font-semibold text-ink-900 hover:text-teal-700">${escapeHtml(ticket.title)}</button>
          ${isOverdue(ticket) ? overdueBadge() : ''}
        </div>
        <div class="mt-1 text-xs text-ink-500">${escapeHtml(ticket.description || 'No description yet')}</div>
        ${progress ? `
          <div class="mt-2 flex items-center gap-2 text-xs text-ink-500">
            <span class="rounded-full bg-teal-50 px-2 py-0.5 font-semibold text-teal-700">${progress.pct}%</span>
            <span>${progress.done}/${progress.total} subtasks</span>
          </div>
        ` : ''}
      </td>
      <td class="px-4 py-4">${escapeHtml(ticket.category || 'General')}</td>
      <td class="px-4 py-4">${escapeHtml(ticket.priority || 'Medium')}</td>
      <td class="px-4 py-4">${statusPill(ticket.status)}</td>
      <td class="px-4 py-4">${formatDate(ticket.planned_date)}</td>
      <td class="px-4 py-4 font-semibold text-ink-900">${formatMinutes(ticket.total_working_minutes || 0)}</td>
      <td class="px-4 py-4">
        <div class="flex flex-wrap gap-2">${actions.join('')}</div>
      </td>
    </tr>
  `;
}

function historyRow(entry) {
  return `
    <tr class="border-t border-ink-200/80 align-top">
      <td class="px-4 py-4">${escapeHtml(entry.date || '—')}<div class="text-xs text-ink-500">${escapeHtml(entry.time || '—')}</div></td>
      <td class="px-4 py-4 font-semibold text-ink-900">${escapeHtml(entry.action || '—')}</td>
      <td class="px-4 py-4">${escapeHtml(entry.ticket_title || '—')}</td>
      <td class="px-4 py-4">${statusPill(entry.status || STATUSES.PLANNED)}</td>
      <td class="px-4 py-4">${escapeHtml(entry.ticket_category || '—')}</td>
      <td class="px-4 py-4">${escapeHtml(entry.ticket_priority || '—')}</td>
      <td class="px-4 py-4 font-semibold text-ink-900">${formatMinutes(entry.duration_minutes || 0)}</td>
      <td class="px-4 py-4 text-ink-600">${escapeHtml(entry.details || '')}</td>
    </tr>
  `;
}

function sessionList(ticket) {
  if (!ticket.sessions.length) {
    return renderEmptyState('No sessions yet', 'This ticket has not recorded any pause/resume sessions.');
  }
  return `
    <div class="space-y-3">
      ${ticket.sessions.map((session, index) => `
        <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div class="font-semibold text-ink-900">Session ${index + 1}</div>
            <div class="text-sm text-ink-500">${formatMinutes(session.duration || 0)}</div>
          </div>
          <div class="mt-2 grid gap-3 sm:grid-cols-2">
            <div>${renderLabelValue('Start', formatDateTime(session.start))}</div>
            <div>${renderLabelValue('End', formatDateTime(session.end))}</div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

function subtaskProgress(ticket) {
  return ticket.subtask_progress || getSubtaskProgress(ticket);
}

function subtaskRowTemplate(subtask = {}, index = 0) {
  const title = escapeHtml(subtask.title || '');
  const checked = subtask.done || subtask.completed ? 'checked' : '';
  return `
    <div class="subtask-editor-row grid gap-3 rounded-2xl border border-ink-200 bg-white/80 p-3 md:grid-cols-[auto_minmax(0,1fr)_auto] md:items-center" data-subtask-row>
      <label class="flex items-center justify-center rounded-xl border border-ink-200 bg-ink-50 px-3 py-2 text-ink-500">
        <input type="checkbox" class="h-4 w-4 rounded border-ink-300 text-teal-600 focus:ring-teal-500" data-subtask-done ${checked} />
      </label>
      <input type="text" class="control w-full px-4 py-3" data-subtask-title placeholder="Subtask ${index + 1}" value="${title}" />
      <button type="button" class="control px-3 py-3 text-xs font-semibold text-rose-700" data-subtask-action="remove">Remove</button>
    </div>
  `;
}

function renderSubtaskEditor(subtasks = []) {
  return `
    <section class="rounded-3xl border border-ink-200 bg-white/80 p-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 class="font-semibold text-ink-900">Subtasks</h4>
          <p class="mt-1 text-sm text-ink-500">Optional checklist items for this ticket.</p>
        </div>
        <button type="button" class="control px-3 py-2 text-xs font-semibold" data-subtask-action="add">Add subtask</button>
      </div>
      <div class="mt-4 space-y-3" data-subtask-list>
        ${subtasks.length ? subtasks.map((subtask, index) => subtaskRowTemplate(subtask, index + 1)).join('') : `
          <div class="rounded-2xl border border-dashed border-ink-200 bg-ink-50/60 px-4 py-5 text-sm text-ink-500" data-subtask-empty>
            No subtasks yet. Add one if this client ticket needs a checklist.
          </div>
        `}
      </div>
    </section>
  `;
}

function renderReadonlySubtaskList(subtasks = []) {
  if (!subtasks.length) {
    return `
      <section class="rounded-3xl border border-ink-200 bg-white/80 p-4">
        <h4 class="font-semibold text-ink-900">Current Subtasks</h4>
        <p class="mt-2 text-sm text-ink-500">No subtasks have been added to this ticket yet.</p>
      </section>
    `;
  }

  return `
    <section class="rounded-3xl border border-ink-200 bg-white/80 p-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 class="font-semibold text-ink-900">Current Subtasks</h4>
          <p class="mt-1 text-sm text-ink-500">These items are read only on admin-assigned tickets.</p>
        </div>
        <div class="rounded-full border border-ink-200 bg-ink-50 px-3 py-1.5 text-xs font-semibold text-ink-600">${subtasks.length} item${subtasks.length === 1 ? '' : 's'}</div>
      </div>
      <div class="mt-4 space-y-3">
        ${subtasks.map((subtask, index) => {
          const done = Boolean(subtask.done || subtask.completed);
          const icon = done ? 'check-circle-2' : 'circle';
          const statusClass = done ? 'text-teal-500' : 'text-ink-400';
          return `
            <div class="flex items-start gap-3 rounded-2xl border border-ink-200 bg-ink-50/60 p-3">
              <div class="mt-0.5 ${statusClass}">
                <i data-lucide="${icon}" class="h-4 w-4"></i>
              </div>
              <div class="min-w-0 flex-1">
                <div class="text-sm font-semibold text-ink-900">${escapeHtml(subtask.title || `Subtask ${index + 1}`)}</div>
                <div class="mt-1 text-xs text-ink-500">${done ? 'Completed' : 'Pending'}</div>
              </div>
            </div>
          `;
        }).join('')}
      </div>
    </section>
  `;
}

function renderSubtaskAppender() {
  return `
    <section class="rounded-3xl border border-ink-200 bg-white/80 p-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 class="font-semibold text-ink-900">Add New Subtasks</h4>
          <p class="mt-1 text-sm text-ink-500">Use this area to append new subtasks to the admin-assigned ticket.</p>
        </div>
        <button type="button" class="control px-3 py-2 text-xs font-semibold" data-subtask-action="add">Add subtask</button>
      </div>
      <div class="mt-4 space-y-3" data-subtask-list>
        <div class="rounded-2xl border border-dashed border-ink-200 bg-ink-50/60 px-4 py-5 text-sm text-ink-500" data-subtask-empty>
          Add one or more new subtasks to append to this ticket.
        </div>
      </div>
    </section>
  `;
}

function subtaskEmptyState() {
  return `
    <div class="rounded-2xl border border-dashed border-ink-200 bg-ink-50/60 px-4 py-5 text-sm text-ink-500" data-subtask-empty>
      No subtasks yet. Add one if this client ticket needs a checklist.
    </div>
  `;
}

function addSubtaskEditorRow(form, subtask = {}) {
  const list = form.querySelector('[data-subtask-list]');
  if (!list) return;
  list.querySelector('[data-subtask-empty]')?.remove();
  const wrapper = document.createElement('div');
  wrapper.innerHTML = subtaskRowTemplate(subtask, list.querySelectorAll('[data-subtask-row]').length + 1);
  list.appendChild(wrapper.firstElementChild);
}

function removeSubtaskEditorRow(button) {
  const row = button.closest('[data-subtask-row]');
  const list = button.closest('[data-subtask-list]');
  row?.remove();
  if (list && !list.querySelector('[data-subtask-row]')) {
    list.innerHTML = subtaskEmptyState();
  }
}

function readSubtasksFromForm(form) {
  return Array.from(form.querySelectorAll('[data-subtask-row]'))
    .map((row) => {
      const title = normalizeText(row.querySelector('[data-subtask-title]')?.value || '');
      if (!title) return null;
      return {
        title,
        done: Boolean(row.querySelector('[data-subtask-done]')?.checked)
      };
    })
    .filter(Boolean);
}

function renderSubtaskChecklist(ticket) {
  const progress = subtaskProgress(ticket);
  if (!progress || !ticket.subtasks?.length) {
    return renderEmptyState('No subtasks yet', 'This ticket does not have a checklist. Add subtasks in edit mode if needed.');
  }
  const checklistLocked = ticket.status === STATUSES.COMPLETED || ticket.status === STATUSES.ARCHIVED;

  return `
    <section class="rounded-3xl border border-ink-200 bg-white/80 p-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h4 class="font-semibold text-ink-900">Subtasks</h4>
          <p class="mt-1 text-sm text-ink-500">${progress.done} of ${progress.total} completed</p>
        </div>
        <div class="rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700">${progress.pct}% complete</div>
      </div>
      <div class="mt-4">
        <div class="flex items-center justify-between text-xs font-medium text-ink-500">
          <span>Progress</span>
          <span>${progress.done}/${progress.total}</span>
        </div>
        <div class="mt-2 h-2 overflow-hidden rounded-full bg-ink-100">
          <div class="h-full rounded-full bg-teal-600 transition-all" style="width:${progress.pct}%"></div>
        </div>
      </div>
      <div class="mt-4 space-y-3">
        ${ticket.subtasks.map((subtask) => `
          <label class="subtask-checklist-item flex items-start gap-3 rounded-2xl border border-ink-200 bg-ink-50/60 p-3">
            <input
              type="checkbox"
              class="mt-1 h-4 w-4 rounded border-ink-300 text-teal-600 focus:ring-teal-500 ${checklistLocked ? 'cursor-not-allowed opacity-70' : ''}"
              data-subtask-toggle
              data-ticket-id="${ticket.id}"
              data-subtask-id="${subtask.id}"
              ${checklistLocked ? 'disabled' : ''}
              ${subtask.done || subtask.completed ? 'checked' : ''}
            />
            <span class="min-w-0 flex-1 ${subtask.done || subtask.completed ? 'text-ink-400 line-through' : 'text-ink-800'}">${escapeHtml(subtask.title || 'Untitled subtask')}</span>
          </label>
        `).join('')}
      </div>
    </section>
  `;
}

function ticketDetails(ticket) {
  const live = ticket.status === STATUSES.WORKING && ticket.started_at
    ? `<div class="rounded-2xl border border-teal-200 bg-teal-50 p-4 text-teal-900"><div class="text-xs uppercase tracking-[0.18em]">Live timer</div><div class="live-timer-clock mt-1 font-mono text-2xl font-semibold tabular-nums" data-live-timer-base-seconds="${Number(ticket.total_working_seconds || 0)}" data-live-timer-start="${ticket.started_at}">${ticketWorkClock(ticket)}</div></div>`
    : '';
  const feedback = ticket.feedback || {};
  const progress = subtaskProgress(ticket);
  return `
    <div class="space-y-5">
      ${renderKeyValueList([
        { label: 'Title', value: escapeHtml(ticket.title), className: 'ticket-summary-card ticket-summary-wide', valueClassName: 'ticket-summary-value ticket-mini-title' },
        { label: 'Category', value: escapeHtml(ticket.category || 'General'), className: 'ticket-summary-card', valueClassName: 'ticket-summary-value' },
        { label: 'Priority', value: escapeHtml(ticket.priority || 'Medium'), className: 'ticket-summary-card', valueClassName: 'ticket-summary-value' },
        { label: 'Status', value: ticket.status, className: 'ticket-summary-card', valueClassName: 'ticket-summary-value' },
        { label: 'Planned Date', value: formatDate(ticket.planned_date), className: 'ticket-summary-card', valueClassName: 'ticket-summary-value' },
        { label: 'Total Working', value: ticketTotalClock(ticket), className: 'ticket-summary-card', valueClassName: 'ticket-summary-value' }
      ], {
        gridClass: 'grid gap-3 sm:grid-cols-2 md:grid-cols-3'
      })}
      ${live}
      <div class="grid gap-4 lg:grid-cols-2">
        <div class="rounded-3xl border border-ink-200 bg-white/80 p-4">
          <h4 class="font-semibold text-ink-900">Description</h4>
          <p class="mt-2 whitespace-pre-wrap text-sm text-ink-600">${escapeHtml(ticket.description || 'No description')}</p>
        </div>
        <div class="rounded-3xl border border-ink-200 bg-white/80 p-4">
          <h4 class="font-semibold text-ink-900">Completion Notes</h4>
          <p class="mt-2 whitespace-pre-wrap text-sm text-ink-600">${escapeHtml(ticket.completion_notes || '—')}</p>
        </div>
      </div>
      ${progress ? renderSubtaskChecklist(ticket) : `
        <div class="rounded-3xl border border-ink-200 bg-white/80 p-4">
          <h4 class="font-semibold text-ink-900">Subtask Progress</h4>
          <p class="mt-2 text-sm text-ink-500">No subtasks have been added to this ticket.</p>
        </div>
      `}
      <div class="rounded-3xl border border-ink-200 bg-white/80 p-4">
        <h4 class="font-semibold text-ink-900">Feedback</h4>
        <div class="mt-3 grid gap-3 md:grid-cols-2">
          ${renderLabelValue('Work Summary', escapeHtml(feedback.summary || '—'))}
          ${renderLabelValue('Problems Faced', escapeHtml(feedback.problems || '—'))}
          ${renderLabelValue('Need Review', escapeHtml(feedback.review || '—'))}
          ${renderLabelValue('Notes', escapeHtml(feedback.notes || '—'))}
        </div>
      </div>
      <div class="rounded-3xl border border-ink-200 bg-white/80 p-4">
        <h4 class="font-semibold text-ink-900">Sessions</h4>
        <div class="mt-4">${sessionList(ticket)}</div>
      </div>
      <div class="rounded-3xl border border-ink-200 bg-white/80 p-4">
        <h4 class="font-semibold text-ink-900">Timeline</h4>
        <div class="mt-3 grid gap-3 md:grid-cols-3">
          ${renderLabelValue('Created', formatDateTime(ticket.created_timestamp))}
          ${renderLabelValue('Started', formatDateTime(ticket.started_at))}
          ${renderLabelValue('Completed', formatDateTime(ticket.completed_at))}
        </div>
      </div>
    </div>
  `;
}

function ticketActionFooter(ticket) {
  const actions = [];
  if (ticket.status === STATUSES.PLANNED) actions.push(`<button data-action="start-ticket" data-id="${ticket.id}" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Start</button>`);
  if (ticket.status === STATUSES.WORKING) actions.push(`<button data-action="pause-ticket" data-id="${ticket.id}" class="control px-4 py-3 text-sm font-semibold">Pause</button>`);
  if (ticket.status === STATUSES.PAUSED) actions.push(`<button data-action="resume-ticket" data-id="${ticket.id}" class="control px-4 py-3 text-sm font-semibold">Resume</button>`);
  if (ticket.status !== STATUSES.COMPLETED && ticket.status !== STATUSES.ARCHIVED) actions.push(`<button data-action="complete-ticket" data-id="${ticket.id}" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Complete</button>`);
  actions.push(`<button data-action="duplicate-ticket" data-id="${ticket.id}" class="control px-4 py-3 text-sm font-semibold">Duplicate for Tomorrow</button>`);
  if (ticket.status !== STATUSES.COMPLETED && ticket.status !== STATUSES.ARCHIVED) {
    actions.push(`<button data-action="edit-ticket" data-id="${ticket.id}" class="control px-4 py-3 text-sm font-semibold">Edit</button>`);
  }
  if (isEmployeeCreated(ticket)) {
    actions.push(`<button data-action="delete-ticket" data-id="${ticket.id}" class="control px-4 py-3 text-sm font-semibold text-rose-700">Delete</button>`);
  }
  return actions.join('');
}

function ticketModal(ticket = null, mode = 'create') {
  const categories = uniqueCategories();
  const values = ticket || {};
  const adminAssignedEdit = mode === 'edit' && ticket && isAdminAssigned(ticket);
  const title = adminAssignedEdit ? 'Add Subtasks' : mode === 'edit' ? 'Edit Ticket' : 'Create Ticket';
  const body = `
    <form id="ticket-form" data-mode="${mode}" data-ticket-id="${values.id || ''}" class="space-y-4">
      ${adminAssignedEdit ? `
        <div class="rounded-3xl border border-amber-200 bg-amber-50/70 p-4">
          <h4 class="font-semibold text-amber-900">Admin Assigned Ticket</h4>
          <p class="mt-1 text-sm text-amber-800">Title, description, category, priority, and planned date are locked for employees. You can only add new subtasks.</p>
        </div>
        <div class="grid gap-4 md:grid-cols-2">
          <div class="md:col-span-2">
            <label class="mb-2 block text-sm font-semibold text-ink-700">Title</label>
            <input class="control w-full px-4 py-3 opacity-70" value="${escapeHtml(values.title || '')}" disabled />
          </div>
          <div class="md:col-span-2">
            <label class="mb-2 block text-sm font-semibold text-ink-700">Description</label>
            <textarea class="control min-h-28 w-full px-4 py-3 opacity-70" disabled>${escapeHtml(values.description || '')}</textarea>
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Category</label>
            <input class="control w-full px-4 py-3 opacity-70" value="${escapeHtml(values.category || state.settings.defaultCategory)}" disabled />
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Priority</label>
            <input class="control w-full px-4 py-3 opacity-70" value="${escapeHtml(values.priority || state.settings.defaultPriority)}" disabled />
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Planned Date</label>
            <input class="control w-full px-4 py-3 opacity-70" value="${escapeHtml(values.planned_date || tomorrowISO())}" disabled />
          </div>
        </div>
        ${renderReadonlySubtaskList(values.subtasks || [])}
        ${renderSubtaskAppender()}
        <p class="text-sm text-ink-500">Only new subtasks can be added here. Existing details stay locked to the admin assignment.</p>
      ` : `
        <div class="grid gap-4 md:grid-cols-2">
          <div class="md:col-span-2">
            <label class="mb-2 block text-sm font-semibold text-ink-700">Title</label>
            <input name="title" class="control w-full px-4 py-3" value="${escapeHtml(values.title || '')}" required />
          </div>
          <div class="md:col-span-2">
            <label class="mb-2 block text-sm font-semibold text-ink-700">Description</label>
            <textarea name="description" class="control min-h-28 w-full px-4 py-3">${escapeHtml(values.description || '')}</textarea>
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Category</label>
            <select name="category" class="control w-full px-4 py-3">
              ${categories.map((category) => `<option value="${escapeHtml(category)}" ${String(values.category || state.settings.defaultCategory) === category ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Priority</label>
            <select name="priority" class="control w-full px-4 py-3">
              ${PRIORITIES.map((priority) => `<option value="${priority}" ${String(values.priority || state.settings.defaultPriority) === priority ? 'selected' : ''}>${priority}</option>`).join('')}
            </select>
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Planned Date</label>
            <input name="planned_date" type="date" class="control w-full px-4 py-3" value="${escapeHtml(values.planned_date || tomorrowISO())}" required />
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Status</label>
            <select name="status" class="control w-full px-4 py-3">
              ${Object.values(STATUSES).filter((status) => status !== STATUSES.ARCHIVED).map((status) => `<option value="${status}" ${String(values.status || STATUSES.PLANNED) === status ? 'selected' : ''}>${status}</option>`).join('')}
            </select>
          </div>
        </div>
        ${renderSubtaskEditor(values.subtasks || [])}
        <p class="text-sm text-ink-500">You can update the ticket status here, including moving it back to Planned, Working, Paused, or Completed.</p>
      `}
    </form>
  `;
  const footer = `
    <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
    <button data-action="save-ticket" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">${adminAssignedEdit ? 'Save Subtasks' : mode === 'edit' ? 'Save Changes' : 'Create Ticket'}</button>
  `;
  openModal(renderModal({ title, body, footer }));
}

function completionModal(ticket) {
  const feedback = ticket.feedback || {};
  const body = `
    <form id="complete-form" data-ticket-id="${ticket.id}" class="space-y-4">
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Work Summary</label>
        <textarea name="summary" class="control min-h-24 w-full px-4 py-3">${escapeHtml(feedback.summary || '')}</textarea>
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Problems Faced</label>
        <textarea name="problems" class="control min-h-24 w-full px-4 py-3">${escapeHtml(feedback.problems || '')}</textarea>
      </div>
      <div class="grid gap-4 md:grid-cols-2">
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Need Review</label>
          <textarea name="review" class="control min-h-24 w-full px-4 py-3">${escapeHtml(feedback.review || '')}</textarea>
        </div>
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Notes</label>
          <textarea name="notes" class="control min-h-24 w-full px-4 py-3">${escapeHtml(feedback.notes || '')}</textarea>
        </div>
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Completion Notes</label>
        <textarea name="completion_notes" class="control min-h-24 w-full px-4 py-3">${escapeHtml(ticket.completion_notes || '')}</textarea>
      </div>
    </form>
  `;
  const footer = `
    <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
    <button data-action="save-completion" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Mark Complete</button>
  `;
  openModal(renderModal({ title: 'Complete Ticket', body, footer }));
}

function settingsPage() {
  const profile = state.profile || {};
  return `
    <div class="grid gap-5 xl:grid-cols-2">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Employee Profile</h2>
        <p class="mt-1 text-sm text-ink-500">Credentials are stored only on this device.</p>
        <form id="profile-form" class="mt-5 space-y-4">
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Employee Name</label>
            <input name="employee_name" class="control w-full px-4 py-3" value="${escapeHtml(profile.employee_name || '')}" required />
          </div>
          <div>
            <label class="mb-2 block text-sm font-semibold text-ink-700">Username</label>
            <input name="username" class="control w-full px-4 py-3" value="${escapeHtml(profile.username || '')}" required />
          </div>
          <div class="grid gap-4 md:grid-cols-2">
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">New Password</label>
              <input name="password" type="password" class="control w-full px-4 py-3" placeholder="Leave blank to keep" />
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Confirm Password</label>
              <input name="confirm_password" type="password" class="control w-full px-4 py-3" placeholder="Repeat new password" />
            </div>
          </div>
          <button class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Profile</button>
        </form>
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Preferences</h2>
        <p class="mt-1 text-sm text-ink-500">These options shape ticket defaults and analytics behavior.</p>
        <form id="settings-form" class="mt-5 space-y-4">
          <div class="grid gap-4 md:grid-cols-2">
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Default Priority</label>
              <select name="defaultPriority" class="control w-full px-4 py-3">
                ${PRIORITIES.map((priority) => `<option value="${priority}" ${String(state.settings.defaultPriority) === priority ? 'selected' : ''}>${priority}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Default Category</label>
              <select name="defaultCategory" class="control w-full px-4 py-3">
                ${uniqueCategories().map((category) => `<option value="${escapeHtml(category)}" ${String(state.settings.defaultCategory) === category ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}
              </select>
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Workday Target Minutes</label>
              <input name="workdayTargetMinutes" type="number" min="1" class="control w-full px-4 py-3" value="${Number(state.settings.workdayTargetMinutes || 480)}" />
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Week Starts On</label>
              <select name="weekStartsOn" class="control w-full px-4 py-3">
                <option value="0" ${Number(state.settings.weekStartsOn) === 0 ? 'selected' : ''}>Sunday</option>
                <option value="1" ${Number(state.settings.weekStartsOn) === 1 ? 'selected' : ''}>Monday</option>
              </select>
            </div>
          </div>
          <label class="flex items-center gap-3 rounded-2xl border border-ink-200 bg-white/80 p-4 text-sm font-medium text-ink-700">
            <input name="autoArchiveCompleted" type="checkbox" class="h-4 w-4 rounded border-ink-300" ${state.settings.autoArchiveCompleted ? 'checked' : ''} />
            Auto-archive completed tickets
          </label>
          <label class="flex items-center gap-3 rounded-2xl border border-rose-100 bg-rose-50/60 p-4 text-sm font-medium text-ink-700">
            <input name="autoRescheduleOverdue" type="checkbox" class="h-4 w-4 rounded border-ink-300" ${state.settings.autoRescheduleOverdue ? 'checked' : ''} />
            <div>
              <div>Auto-reschedule overdue tickets to today</div>
              <div class="mt-0.5 text-xs text-ink-400">On app load, any Planned/Paused ticket past its planned date moves to today silently.</div>
            </div>
          </label>
          <div class="flex flex-wrap items-center gap-3 pt-1">
            <button type="button" data-action="sync-now" class="control inline-flex items-center gap-2 rounded-2xl px-4 py-3 text-sm font-semibold text-ink-700">
              <i data-lucide="refresh-cw" class="h-4 w-4"></i>
              <span>Sync now</span>
            </button>
            <button class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Preferences</button>
          </div>
        </form>
      </section>
    </div>
  `;
}

function exportPage() {
  return `
    <div class="grid gap-5 xl:grid-cols-[1fr_0.8fr]">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Export Package</h2>
        <p class="mt-2 text-sm text-ink-500">Create an <span class="font-semibold text-ink-800">employee-package.zip</span> containing all local tickets, history, settings, statistics, and employee details.</p>
        <div class="mt-5 flex flex-wrap gap-3">
          ${renderPrimaryButton('Export ZIP', 'export-package')}

        </div>
        ${renderKeyValueList([
          { label: 'Tickets', value: state.tickets.length, className: 'export-summary-card', valueClassName: 'export-summary-value' },
          { label: 'History Entries', value: state.history.length, className: 'export-summary-card', valueClassName: 'export-summary-value' },
          { label: 'Completion %', value: `${state.analytics.kpis.completionPercentage}%`, className: 'export-summary-card', valueClassName: 'export-summary-value' }
        ], {
          gridClass: 'mt-6 grid gap-3 sm:grid-cols-2 md:grid-cols-3'
        })}
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Import Package</h2>
        <p class="mt-2 text-sm text-ink-500">Restore a previously exported ZIP archive to replace the local workspace.</p>
        <label class="import-drop-zone mt-5 flex cursor-pointer flex-col items-center justify-center rounded-[1.6rem] border-2 border-dashed border-teal-200 bg-teal-50/60 px-6 py-10 text-center">
          <span class="import-drop-icon flex h-14 w-14 items-center justify-center rounded-2xl bg-white/80 text-teal-700 shadow-sm">
            <i data-lucide="upload" class="h-8 w-8"></i>
          </span>
          <span class="mt-4 text-[0.72rem] font-bold uppercase tracking-[0.24em] text-teal-700">Import ZIP</span>
          <span class="mt-2 text-base font-semibold text-ink-900">Choose ZIP file</span>
          <span class="mt-1 text-sm text-ink-500">employee-package.zip</span>
          <input id="import-file" type="file" accept=".zip,application/zip" class="hidden" />
        </label>
      </section>
    </div>
  `;
}

function ticketTable(list) {
  const rows = list.map(ticketRow).join('');
  if (!rows) {
    return renderEmptyState('No tickets found', 'Try adjusting your filters or create a new ticket.', renderPrimaryButton('Create Ticket', 'new-ticket'));
  }
  return renderTable(`
    <thead class="table-head">
      <tr class="text-left text-xs uppercase tracking-[0.2em] text-ink-500">
        <th class="px-4 py-4">Title</th>
        <th class="px-4 py-4">Category</th>
        <th class="px-4 py-4">Priority</th>
        <th class="px-4 py-4">Status</th>
        <th class="px-4 py-4">Planned</th>
        <th class="px-4 py-4">Duration</th>
        <th class="px-4 py-4">Actions</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  `);
}

function historyTable(list) {
  const rows = list.map(historyRow).join('');
  if (!rows) {
    return renderEmptyState('No history entries', 'Activity will appear here once you start managing tickets.');
  }
  return renderTable(`
    <thead class="table-head">
      <tr class="text-left text-xs uppercase tracking-[0.2em] text-ink-500">
        <th class="px-4 py-4">Time</th>
        <th class="px-4 py-4">Action</th>
        <th class="px-4 py-4">Ticket</th>
        <th class="px-4 py-4">Status</th>
        <th class="px-4 py-4">Category</th>
        <th class="px-4 py-4">Priority</th>
        <th class="px-4 py-4">Duration</th>
        <th class="px-4 py-4">Details</th>
      </tr>
    </thead>
    <tbody>${rows}</tbody>
  `);
}

function ticketMiniList(list, emptyTitle, emptyBody, gridClass = 'ticket-mini-grid') {
  if (!list.length) return renderEmptyState(emptyTitle, emptyBody);
  return `<div class="${gridClass}">${list.map((ticket) => `
    <article class="ticket-mini-card rounded-[1.6rem] border ${isAdminAssigned(ticket) ? 'border-amber-300 bg-amber-50/60' : 'border-emerald-300 bg-emerald-50/60'} p-4 shadow-sm">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <button data-action="view-ticket" data-id="${ticket.id}" class="ticket-mini-title text-left font-semibold text-ink-900 hover:text-teal-700">${escapeHtml(ticket.title)}</button>
        ${statusPill(ticket.status)}
      </div>
      <div class="ticket-mini-description text-sm text-ink-500">${escapeHtml(ticket.description || 'No description')}</div>
      <div class="mt-4 flex items-end justify-between gap-3">
        <div class="text-sm text-ink-600">${escapeHtml(ticket.category || 'General')}</div>
        <div class="font-semibold text-ink-900">${ticketTotalClock(ticket)}</div>
      </div>
      <div class="mt-auto flex flex-wrap gap-2 pt-1">
        <button data-action="view-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Details</button>
        ${ticket.status === STATUSES.PLANNED ? `<button data-action="start-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Start</button>` : ''}
        ${ticket.status === STATUSES.WORKING ? `<button data-action="pause-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Pause</button>` : ''}
        ${ticket.status === STATUSES.PAUSED ? `<button data-action="resume-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Resume</button>` : ''}
        ${ticket.status !== STATUSES.COMPLETED && ticket.status !== STATUSES.ARCHIVED ? `<button data-action="edit-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Edit</button>` : ''}
      </div>
    </article>
  `).join('')}</div>`;
}

function kanbanDescPreview(text) {
  if (!text) return { short: 'No description', truncated: false };
  const words = text.trim().split(/\s+/);
  if (words.length <= 20) return { short: text, truncated: false };
  return { short: words.slice(0, 20).join(' ') + '\u2026', truncated: true };
}

function ticketKanbanCard(ticket) {
  const progress = subtaskProgress(ticket);
  const desc = kanbanDescPreview(ticket.description);
  return `
    <article
      class="kanban-card rounded-[1.5rem] border ${isAdminAssigned(ticket) ? 'border-amber-300 bg-amber-50/60' : 'border-ink-200 bg-white/88'} p-4 shadow-sm"
      draggable="true"
      data-ticket-draggable="true"
      data-ticket-id="${ticket.id}"
    >
      <div class="flex items-start justify-between gap-3">
        <div class="min-w-0">
          <button data-action="view-ticket" data-id="${ticket.id}" class="ticket-mini-title text-left text-sm font-semibold text-ink-900 hover:text-teal-700">${escapeHtml(ticket.title)}</button>
          <div class="mt-1 text-xs text-ink-500">${escapeHtml(ticket.category || 'General')}</div>
        </div>
        ${statusPill(ticket.status)}
      </div>
      <p class="mt-3 text-sm text-ink-600">${escapeHtml(desc.short)}${desc.truncated ? ` <button data-action="view-ticket" data-id="${ticket.id}" class="text-xs font-semibold text-teal-600 hover:underline">Show more</button>` : ''}</p>
      ${isOverdue(ticket) ? `<div class="mt-2">${overdueBadge()}</div>` : ''}
      ${progress ? `
        <div class="mt-4 rounded-2xl bg-ink-50/80 p-3">
          <div class="flex items-center justify-between text-xs font-medium text-ink-500">
            <span>Subtasks</span>
            <span>${progress.done}/${progress.total}</span>
          </div>
          <div class="mt-2 h-2 overflow-hidden rounded-full bg-ink-100">
            <div class="h-full rounded-full bg-teal-600" style="width:${progress.pct}%"></div>
          </div>
        </div>
      ` : ''}
      <div class="mt-4 flex items-end justify-between gap-3 text-xs text-ink-500">
        <span>${formatDate(ticket.planned_date)}</span>
        <span class="font-semibold text-ink-900">${formatMinutes(ticket.total_working_minutes || 0)}</span>
      </div>
      <div class="mt-4 flex flex-wrap gap-2">
        <button data-action="view-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Details</button>
        ${ticket.status !== STATUSES.COMPLETED && ticket.status !== STATUSES.ARCHIVED ? `<button data-action="edit-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Edit</button>` : ''}
      </div>
    </article>
  `;
}

function kanbanColumn(title, status, tickets) {
  const count = tickets.length;
  return `
    <section class="kanban-column rounded-[1.7rem] border border-ink-200 bg-white/70 p-4">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h3 class="text-sm font-semibold uppercase tracking-[0.18em] text-ink-500">${escapeHtml(title)}</h3>
          <p class="mt-1 text-xs text-ink-400">${count} ticket${count === 1 ? '' : 's'}</p>
        </div>
        <span class="rounded-full border border-teal-100 bg-teal-50 px-2.5 py-1 text-xs font-semibold text-teal-700">${count}</span>
      </div>
      <div class="kanban-dropzone mt-4 space-y-3" data-drop-status="${status}">
        ${tickets.length ? tickets.map((ticket) => ticketKanbanCard(ticket)).join('') : `
          <div class="rounded-[1.4rem] border border-dashed border-ink-200 bg-ink-50/60 px-4 py-8 text-center text-sm text-ink-500">
            Drop ticket here
          </div>
        `}
      </div>
    </section>
  `;
}

function ticketKanbanBoard(list) {
  const grouped = {
    [STATUSES.PLANNED]: list.filter((ticket) => ticket.status === STATUSES.PLANNED),
    [STATUSES.WORKING]: list.filter((ticket) => ticket.status === STATUSES.WORKING),
    [STATUSES.PAUSED]: list.filter((ticket) => ticket.status === STATUSES.PAUSED),
    [STATUSES.COMPLETED]: list.filter((ticket) => ticket.status === STATUSES.COMPLETED)
  };

  return `
    <div class="kanban-board">
      ${kanbanColumn('Planned', STATUSES.PLANNED, grouped[STATUSES.PLANNED])}
      ${kanbanColumn('Working', STATUSES.WORKING, grouped[STATUSES.WORKING])}
      ${kanbanColumn('Paused', STATUSES.PAUSED, grouped[STATUSES.PAUSED])}
      ${kanbanColumn('Completed', STATUSES.COMPLETED, grouped[STATUSES.COMPLETED])}
    </div>
  `;
}

function adminAssignedSection() {
  const assigned = adminAssignedTickets();
  const statusOrder = {
    [STATUSES.PLANNED]: 0,
    [STATUSES.WORKING]: 1,
    [STATUSES.PAUSED]: 2,
    [STATUSES.COMPLETED]: 3
  };
  const sorted = [...assigned].sort((a, b) =>
    String(a.planned_date || '').localeCompare(String(b.planned_date || '')) ||
    (statusOrder[a.status] ?? 99) - (statusOrder[b.status] ?? 99) ||
    (b.created_timestamp || 0) - (a.created_timestamp || 0)
  );
  return `
    <section class="glass-strong rounded-[1.9rem] border border-amber-200 p-5 md:p-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div class="flex items-center gap-2">
            <i data-lucide="user-check" class="h-5 w-5 text-amber-600"></i>
            <h2 class="text-xl font-semibold text-amber-900">Assigned by Admin</h2>
            <span class="rounded-full border border-amber-300 bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-700">${sorted.length}</span>
          </div>
          <p class="mt-1 text-sm text-amber-700/80">Tickets assigned to you by the admin that are not yet completed.</p>
        </div>
      </div>
      <div class="mt-4">
        ${sorted.length ? `
          <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            ${sorted.map(ticket => {
          const progress = subtaskProgress(ticket);
          return `
            <article class="rounded-[1.5rem] border border-amber-300 bg-amber-50/70 p-4">
              <div class="flex items-start justify-between gap-2">
                <button data-action="view-ticket" data-id="${ticket.id}" class="text-left font-semibold text-amber-900 hover:text-amber-700 leading-snug">${escapeHtml(ticket.title)}</button>
                ${statusPill(ticket.status)}
              </div>
              <div class="mt-1 text-xs text-amber-700/70">${escapeHtml(ticket.category || "General")} &middot; ${escapeHtml(ticket.priority || "Medium")} &middot; ${formatDate(ticket.planned_date)}</div>
              ${isOverdue(ticket) ? `<div class="mt-1">${overdueBadge()}</div>` : ""}
              ${progress ? `<div class="mt-2 text-xs text-amber-700">${progress.done}/${progress.total} subtasks &mdash; ${progress.pct}%</div>` : ""}
              <div class="mt-3 flex flex-wrap gap-2">
                ${ticket.status === STATUSES.PLANNED ? `<button data-action="start-ticket" data-id="${ticket.id}" class="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white">Start</button>` : ""}
                ${ticket.status === STATUSES.WORKING ? `<button data-action="pause-ticket" data-id="${ticket.id}" class="control px-3 py-1.5 text-xs font-semibold">Pause</button>` : ""}
                ${ticket.status === STATUSES.PAUSED ? `<button data-action="resume-ticket" data-id="${ticket.id}" class="rounded-xl bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white">Resume</button>` : ""}
                ${ticket.status !== STATUSES.COMPLETED ? `<button data-action="complete-ticket" data-id="${ticket.id}" class="rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white">Complete</button>` : ""}
                <button data-action="view-ticket" data-id="${ticket.id}" class="control px-3 py-1.5 text-xs font-semibold">Details</button>
              </div>
            </article>
          `;
        }).join("")}
          </div>
        ` : renderEmptyState('No pending admin-assigned tickets', 'All admin-assigned tickets are completed or none have been assigned yet.')}
      </div>
    </section>
  `;
}

function employeeCreatedSection() {
  const sorted = employeeCreatedTickets();
  return `
    <section class="glass-strong rounded-[1.9rem] border border-emerald-200 p-5 md:p-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div class="flex items-center gap-2">
            <i data-lucide="sparkles" class="h-5 w-5 text-emerald-600"></i>
            <h2 class="text-xl font-semibold text-emerald-900">Planned by You</h2>
            <span class="rounded-full border border-emerald-300 bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-700">${sorted.length}</span>
          </div>
          <p class="mt-1 text-sm text-emerald-700/80">Your tickets that are not yet completed.</p>
        </div>
      </div>
      <div class="mt-4">
        ${sorted.length ? `
          <div class="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            ${sorted.map(ticket => {
          const progress = subtaskProgress(ticket);
          return `
            <article class="rounded-[1.5rem] border border-emerald-300 bg-emerald-50/70 p-4">
              <div class="flex items-start justify-between gap-2">
                <button data-action="view-ticket" data-id="${ticket.id}" class="text-left font-semibold text-emerald-900 hover:text-emerald-700 leading-snug">${escapeHtml(ticket.title)}</button>
                ${statusPill(ticket.status)}
              </div>
              <div class="mt-1 text-xs text-emerald-700/70">${escapeHtml(ticket.category || "General")} &middot; ${escapeHtml(ticket.priority || "Medium")} &middot; ${formatDate(ticket.planned_date)}</div>
              ${isOverdue(ticket) ? `<div class="mt-1">${overdueBadge()}</div>` : ""}
              ${progress ? `<div class="mt-2 text-xs text-emerald-700">${progress.done}/${progress.total} subtasks &mdash; ${progress.pct}%</div>` : ""}
              <div class="mt-3 flex flex-wrap gap-2">
                ${ticket.status === STATUSES.PLANNED ? `<button data-action="start-ticket" data-id="${ticket.id}" class="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Start</button>` : ""}
                ${ticket.status === STATUSES.WORKING ? `<button data-action="pause-ticket" data-id="${ticket.id}" class="control px-3 py-1.5 text-xs font-semibold">Pause</button>` : ""}
                ${ticket.status === STATUSES.PAUSED ? `<button data-action="resume-ticket" data-id="${ticket.id}" class="rounded-xl bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white">Resume</button>` : ""}
                ${ticket.status !== STATUSES.COMPLETED ? `<button data-action="complete-ticket" data-id="${ticket.id}" class="rounded-xl bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white">Complete</button>` : ""}
                <button data-action="view-ticket" data-id="${ticket.id}" class="control px-3 py-1.5 text-xs font-semibold">Details</button>
              </div>
            </article>
          `;
        }).join("")}
          </div>
        ` : renderEmptyState('No active tickets', 'Create a ticket and it will appear here.')}
      </div>
    </section>
  `;
}

function dashboardPage() {
  const analytics = state.analytics;
  const kpis = analytics.kpis;
  const adminAssignedCount = adminAssignedTickets().length;
  const cards = [
    { label: 'Assigned by Admin', value: adminAssignedCount, icon: 'user-check', helper: 'Tickets assigned to you' },
    { label: 'Today Planned', value: kpis.plannedToday, icon: 'calendar-days', helper: 'Tickets planned for today' },
    { label: 'Working Now', value: kpis.workingNow, icon: 'activity', helper: 'Currently in progress' },
    { label: 'Completed Today', value: kpis.completedToday, icon: 'badge-check', helper: 'Finished this day' },
    { label: 'Paused', value: kpis.paused, icon: 'pause-circle', helper: 'Waiting on resume' },
    { label: 'Hours Today', value: kpis.hoursToday, icon: 'clock-4', helper: 'Logged from sessions' },
    { label: 'Avg Duration', value: `${kpis.averageCompletionMinutes}m`, icon: 'timer-reset', helper: 'Average completed ticket' },
    { label: 'Completion %', value: `${kpis.completionPercentage}%`, icon: 'percent', helper: 'Completed vs total' },
    { label: 'Working Total', value: `${kpis.totalWorkingHours}h`, icon: 'hourglass', helper: 'Across all local tickets' },
    { label: 'Clear Streak', value: `${kpis.currentStreak}d`, icon: 'flame', helper: kpis.longestStreak > 0 ? `Best: ${kpis.longestStreak}d` : 'Days with no pending tickets' },
    { label: 'Badges Earned', value: kpis.badgesEarned, icon: 'award', helper: 'Achievements unlocked' }
  ];

  const earnedBadges = (kpis.badges || []).filter((b) => b.earned);
  const badgeShelf = earnedBadges.length ? `
    <div class="mt-5 pt-4 border-t border-ink-100">
      <div class="section-label mb-3">Achievements</div>
      <div class="flex flex-wrap gap-2">
        ${earnedBadges.map((b) => `
          <div class="badge-chip" title="${escapeHtml(b.desc)}">
            <span class="badge-emoji flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600"><i data-lucide="${b.icon}" class="h-3.5 w-3.5"></i></span>
            <span class="badge-name">${escapeHtml(b.name)}</span>
          </div>
        `).join('')}
      </div>
    </div>
  ` : `
    <div class="mt-5 pt-4 border-t border-ink-100">
      <div class="section-label mb-2">Achievements</div>
      <p class="text-xs text-ink-400">Complete clear days and streaks to unlock badges.</p>
    </div>
  `;

  const allBadges = (kpis.badges || []);
  const badgeProgressGrid = allBadges.length ? `
    <div class="mt-4 pt-4 border-t border-ink-100">
      <div class="section-label mb-3">All Badges</div>
      <div class="grid gap-2 sm:grid-cols-2">
        ${allBadges.map((b) => `
          <div class="badge-progress-row ${b.earned ? 'badge-earned' : 'badge-locked'}">
            <span class="badge-progress-emoji flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600"><i data-lucide="${b.icon}" class="h-3.5 w-3.5"></i></span>
            <div class="min-w-0 flex-1">
              <div class="badge-progress-name">${escapeHtml(b.name)}</div>
              <div class="badge-progress-desc">${escapeHtml(b.desc)}</div>
            </div>
            <span class="${b.earned ? 'badge-check-icon' : 'badge-lock-icon'}"><i data-lucide="${b.earned ? 'check' : 'lock'}" class="h-4 w-4"></i></span>
          </div>
        `).join('')}
      </div>
    </div>
  ` : '';

  const summary = renderKeyValueList([
    { label: 'Longest Ticket', value: formatExtremeTicket(kpis.longestTicket) },
    { label: 'Shortest Ticket', value: formatExtremeTicket(kpis.shortestTicket) },
    { label: 'Most Worked Category', value: kpis.mostWorkedCategory || '-' },
    { label: 'Pending', value: kpis.pending },
    { label: 'Archived', value: kpis.archived },
    { label: 'Total Tickets', value: kpis.totalTickets }
  ]);

  return `
    <div class="space-y-5">
      ${renderStatCards(cards)}
      ${adminAssignedSection()}
      ${employeeCreatedSection()}
      <section class="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <div class="flex items-center justify-between gap-4">
            <div>
              <h2 class="text-xl font-semibold text-ink-900">Work Snapshot</h2>
              <p class="mt-1 text-sm text-ink-500">A quick view of your current local workload.</p>
            </div>
            ${renderPrimaryButton('Create Ticket', 'new-ticket')}
          </div>
          <div class="mt-5">${summary}</div>
          ${badgeShelf}
          ${badgeProgressGrid}
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Current Active Ticket</h2>
          <div class="mt-5">
            ${activeTicket() ? `
              <article class="rounded-[1.6rem] border ${activeTicket().status === STATUSES.PAUSED ? 'border-violet-200 bg-violet-50/60' : 'border-teal-200 bg-teal-50/60'} p-5">
                <div class="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div class="min-w-0">
                    <button data-action="view-ticket" data-id="${activeTicket().id}" class="text-left text-lg font-semibold ${activeTicket().status === STATUSES.PAUSED ? 'text-violet-950 hover:text-violet-700' : 'text-teal-950 hover:text-teal-700'}">${escapeHtml(activeTicket().title)}</button>
                    <div class="mt-1 text-sm ${activeTicket().status === STATUSES.PAUSED ? 'text-violet-900/80' : 'text-teal-900/80'}">${escapeHtml(activeTicket().description || 'No description')}</div>
                  </div>
                  ${statusPill(activeTicket().status)}
                </div>
                <div class="mt-5 grid gap-3 sm:grid-cols-2">
                  ${renderLabelValue(activeTicket().status === STATUSES.PAUSED ? 'Paused At' : 'Started', formatDateTime(activeTicket().status === STATUSES.PAUSED ? activeTicket().paused_at : activeTicket().started_at))}
                  <div class="rounded-2xl border ${activeTicket().status === STATUSES.PAUSED ? 'border-violet-200 bg-white/80' : 'border-teal-200 bg-white/80'} p-4">
                    <div class="text-xs uppercase tracking-[0.18em] ${activeTicket().status === STATUSES.PAUSED ? 'text-violet-700' : 'text-teal-700'}">${activeTicket().status === STATUSES.PAUSED ? 'Total Logged' : 'Elapsed'}</div>
                    <div class="live-timer-clock mt-2 font-mono text-2xl font-semibold ${activeTicket().status === STATUSES.PAUSED ? 'text-violet-950' : 'text-teal-950'} tabular-nums" data-live-timer-base-seconds="${Number(activeTicket().total_working_seconds || 0)}" data-live-timer-start="${activeTicket().status === STATUSES.WORKING ? activeTicket().started_at : ''}">${ticketWorkClock(activeTicket())}</div>
                  </div>
                </div>
                <div class="mt-5 flex flex-wrap gap-2">
                  ${activeTicket().status === STATUSES.PAUSED
                    ? `<button data-action="resume-ticket" data-id="${activeTicket().id}" class="rounded-2xl bg-violet-600 px-3 py-2 text-sm font-semibold text-white">Resume</button>`
                    : `<button data-action="pause-ticket" data-id="${activeTicket().id}" class="control px-3 py-2 text-sm font-semibold">Pause</button>`
                  }
                  <button data-action="complete-ticket" data-id="${activeTicket().id}" class="rounded-2xl bg-teal-600 px-3 py-2 text-sm font-semibold text-white">Complete</button>
                  <button data-action="view-ticket" data-id="${activeTicket().id}" class="control px-3 py-2 text-sm font-semibold">Details</button>
                </div>
              </article>
            ` : renderEmptyState('No active ticket', 'Start a planned ticket to begin tracking a session.', renderPrimaryButton('Create Ticket', 'new-ticket'))}
          </div>
        </div>
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 class="text-xl font-semibold text-ink-900">Sticky Notes</h2>
            <p class="mt-1 text-sm text-ink-500">Quick reminders, blockers, and client follow-ups for the team.</p>
          </div>
          <div class="flex items-center gap-2">
            <div class="rounded-full border border-teal-100 bg-teal-50 px-3 py-1.5 text-xs font-semibold text-teal-700">${state.stickyNotes.length} notes</div>
            ${renderPrimaryButton('Add Note', 'new-sticky-note')}
          </div>
        </div>
        <div class="mt-5">
          ${stickyNoteBoard()}
        </div>
      </section>
      <section class="grid gap-5 xl:grid-cols-2">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Daily Completion</h2>
          <div class="chart-frame mt-4"><canvas id="dashboard-daily-completion"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Weekly Progress</h2>
          <div class="chart-frame mt-4"><canvas id="dashboard-weekly-progress"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Category Distribution</h2>
          <div class="chart-frame mt-4"><canvas id="dashboard-category-distribution"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Priority Distribution</h2>
          <div class="chart-frame mt-4"><canvas id="dashboard-priority-distribution"></canvas></div>
        </div>
      </section>
    </div>
  `;
}

function overdueTicketCard(ticket) {
  return `
    <article class="rounded-[1.6rem] border border-rose-200 bg-rose-50/60 p-4">
      <div class="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div class="min-w-0">
          <div class="flex items-center gap-2 flex-wrap">
            <button data-action="view-ticket" data-id="${ticket.id}" class="text-left font-semibold text-ink-900 hover:text-rose-700">${escapeHtml(ticket.title)}</button>
            ${overdueBadge()}
          </div>
          <div class="mt-1 text-xs text-ink-500">${escapeHtml(ticket.category || 'General')} &middot; Planned ${formatDate(ticket.planned_date)}</div>
        </div>
        ${statusPill(ticket.status)}
      </div>
      <div class="mt-3 flex flex-wrap gap-2">
        <button data-action="reschedule-today" data-id="${ticket.id}" class="rounded-xl bg-rose-600 px-3 py-2 text-xs font-semibold text-white">Reschedule to Today</button>
        <button data-action="start-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Start</button>
        <button data-action="view-ticket" data-id="${ticket.id}" class="control px-3 py-2 text-xs font-semibold">Details</button>
      </div>
    </article>
  `;
}

function todayPage() {
  const data = todayTickets();
  return `
    <div class="space-y-5">
      ${renderStatCards([
        { label: 'Planned Today', value: data.planned.length, icon: 'calendar-days' },
        { label: 'Working', value: data.working.length, icon: 'play-circle' },
        { label: 'Paused', value: data.paused.length, icon: 'pause-circle' },
        { label: 'Completed Today', value: data.completed.length, icon: 'badge-check' },
        { label: 'Overdue', value: data.overdue.length, icon: 'alert-circle', helper: 'Missed from previous days' }
      ])}
      ${data.overdue.length ? `
        <section class="glass-strong rounded-[1.9rem] border border-rose-200 p-5 md:p-6">
          <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 class="text-xl font-semibold text-rose-700">Overdue Tickets</h2>
              <p class="mt-1 text-sm text-rose-600/80">${data.overdue.length} ticket${data.overdue.length === 1 ? '' : 's'} missed from previous days.</p>
            </div>
            <button data-action="reschedule-all-overdue" class="rounded-xl border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">Reschedule All to Today</button>
          </div>
          <div class="mt-4 space-y-3">
            ${data.overdue.map(overdueTicketCard).join('')}
          </div>
        </section>
      ` : ''}
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <div class="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div class="min-w-0">
            <h2 class="text-xl font-semibold text-ink-900">Today's Work</h2>
            <p class="mt-1 text-sm text-ink-500">What is planned, active, paused, or completed for <strong>${formatDate(todayISO())}</strong>.</p>
          </div>
          <div class="flex-shrink-0">${renderPrimaryButton('Create Ticket', 'new-ticket')}</div>
        </div>
        <div class="mt-5 grid gap-4 xl:grid-cols-2">
          <div class="min-w-0">
            <h3 class="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-ink-500">Current Working Ticket</h3>
            ${data.current ? ticketMiniList([data.current], 'No active ticket', 'Start a task to see it here.', 'ticket-mini-grid') : renderEmptyState('No active ticket', 'Start a planned task to begin your working session.')}
          </div>
          <div class="min-w-0">
            <h3 class="mb-3 text-sm font-semibold uppercase tracking-[0.2em] text-ink-500">Paused Tickets</h3>
            ${ticketMiniList(data.paused, 'No paused tickets', 'Paused tasks will appear here.', 'ticket-mini-grid')}
          </div>
        </div>
      </section>
      <section class="space-y-5">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Planned for Today</h2>
          <div class="mt-4">${ticketMiniList(data.planned, 'Nothing planned for today', 'Create or duplicate tickets for today.', 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3')}</div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Completed Today</h2>
          <div class="mt-4">${ticketMiniList(data.completed, 'Nothing completed yet', 'Finish a task to see it here.', 'grid gap-3 sm:grid-cols-2 xl:grid-cols-3')}</div>
        </div>
      </section>
    </div>
  `;
}

function ticketsPage() {
  const filtered = filterTickets(state.tickets, state.filters);
  const isBoardView = state.ticketsView === 'board';
  return `
    <div class="space-y-5">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6 space-y-5">
        <div class="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
          <div>
            <h2 class="text-xl font-semibold text-ink-900">Tickets</h2>
            <p class="mt-1 text-sm text-ink-500">Create, edit, start, pause, resume, complete, or duplicate tomorrow local tickets.</p>
          </div>
          <div class="flex flex-wrap items-center gap-2">
            <div class="inline-flex rounded-2xl border border-ink-200 bg-white/80 p-1">
              <button data-action="set-tickets-view" data-view="table" class="tickets-view-toggle ${isBoardView ? '' : 'is-active'}">Table</button>
              <button data-action="set-tickets-view" data-view="board" class="tickets-view-toggle ${isBoardView ? 'is-active' : ''}">Board</button>
            </div>
            <div class="flex flex-wrap gap-2">
              ${renderPrimaryButton('Create Ticket', 'new-ticket')}

            </div>
          </div>
        </div>
        ${renderSearchBar({ filters: state.filters, categories: uniqueCategories() })}
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        ${isBoardView ? ticketKanbanBoard(filtered.filter((ticket) => ticket.status !== STATUSES.ARCHIVED)) : ticketTable(filtered)}
      </section>
    </div>
  `;
}

function historyPage() {
  const filtered = filterHistory(state.history, state.historyFilters);
  return `
    <div class="space-y-5">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6 space-y-5">
        <div>
          <h2 class="text-xl font-semibold text-ink-900">History</h2>
          <p class="mt-1 text-sm text-ink-500">Search through logged actions, status changes, and completed work.</p>
        </div>
        ${renderSearchBar({ filters: state.historyFilters, categories: uniqueCategories(), prefix: 'history' })}
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        ${historyTable(filtered)}
      </section>
    </div>
  `;
}

function renderHeatmap(data) {
  const levels = ['bg-ink-100', 'bg-teal-100', 'bg-teal-300', 'bg-teal-500', 'bg-teal-700'];
  const months = [];
  let currentMonth = '';
  const cells = data.map((day) => {
    const m = day.date.slice(0, 7);
    const isNew = m !== currentMonth;
    if (isNew) currentMonth = m;
    const label = new Intl.DateTimeFormat(undefined, { month: 'short' }).format(new Date(`${day.date}T00:00:00`));
    return `<div class="heatmap-cell ${levels[day.level]}" title="${day.date}: ${day.minutes}m" data-month-start="${isNew ? label : ''}"></div>`;
  }).join('');
  return `<div class="heatmap-grid">${cells}</div>`;
}

function analyticsPage() {
  const a = state.analytics;
  const tickets = state.tickets;
  const heatmapData = buildHeatmapData(tickets);
  const goalData = buildGoalVsActual(tickets, state.settings, 30);
  const agingData = buildTicketAgingData(tickets);
  const focusData = buildFocusScore(tickets, 30);
  const stackedData = buildCategoryStackedBar(tickets, 8);
  const velocityData = buildCompletionVelocity(tickets, 30);
  const longestSession = buildLongestSession(tickets);
  const longestSessionText = longestSession
    ? `${formatMinutes(longestSession.duration || 0)} — ${escapeHtml(longestSession.ticketTitle || 'Unknown')}`
    : '—';
  return `
    <div class="space-y-5">
      ${renderStatCards([
        { label: 'Total Tickets', value: a.kpis.totalTickets, icon: 'ticket' },
        { label: 'Completion %', value: `${a.kpis.completionPercentage}%`, icon: 'percent' },
        { label: 'Hours Today', value: `${a.kpis.hoursToday}h`, icon: 'clock-4' },
        { label: 'Avg Completion', value: `${a.kpis.averageCompletionHours}h`, icon: 'timer-reset' },
        { label: 'Missed Tickets', value: a.kpis.missedTickets, icon: 'alert-circle', helper: 'Planned but not completed on time' }
      ])}

      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Analytics Summary</h2>
        <div class="mt-5">
          ${renderKeyValueList([
            { label: 'Longest Ticket', value: formatExtremeTicket(a.kpis.longestTicket), className: 'analytics-summary-card', valueClassName: 'analytics-summary-value analytics-summary-text' },
            { label: 'Shortest Ticket', value: formatExtremeTicket(a.kpis.shortestTicket), className: 'analytics-summary-card', valueClassName: 'analytics-summary-value analytics-summary-text' },
            { label: 'Most Worked Category', value: a.kpis.mostWorkedCategory || '—', className: 'analytics-summary-card', valueClassName: 'analytics-summary-value analytics-summary-text' },
            { label: 'Paused Tickets', value: a.kpis.paused, className: 'analytics-summary-card', valueClassName: 'analytics-summary-value' },
            { label: 'Pending Tickets', value: a.kpis.pending, className: 'analytics-summary-card', valueClassName: 'analytics-summary-value' },
            { label: 'Longest Session', value: longestSessionText, className: 'analytics-summary-card', valueClassName: 'analytics-summary-value analytics-summary-text' }
          ], {
            gridClass: 'grid gap-3 sm:grid-cols-2 md:grid-cols-3'
          })}
        </div>
      </section>

      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Work Intensity Heatmap</h2>
        <p class="mt-1 text-sm text-ink-500">Daily work minutes over the past year. Darker = more time logged.</p>
        <div class="mt-5 overflow-x-auto">${renderHeatmap(heatmapData)}</div>
        <div class="mt-3 flex items-center gap-2 text-xs text-ink-400">
          <span>Less</span>
          <span class="h-3 w-3 rounded-sm bg-ink-100"></span>
          <span class="h-3 w-3 rounded-sm bg-teal-100"></span>
          <span class="h-3 w-3 rounded-sm bg-teal-300"></span>
          <span class="h-3 w-3 rounded-sm bg-teal-500"></span>
          <span class="h-3 w-3 rounded-sm bg-teal-700"></span>
          <span>More</span>
        </div>
      </section>

      <section class="grid gap-5 xl:grid-cols-2">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Goal vs Actual (30 days)</h2>
          <p class="mt-1 text-sm text-ink-500">Daily logged hours vs your workday target.</p>
          <div class="chart-frame mt-4"><canvas id="analytics-goal-vs-actual"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Focus Score (30 days)</h2>
          <p class="mt-1 text-sm text-ink-500">Daily 0–100 score based on sessions, completion rate, and pause frequency.</p>
          <div class="chart-frame mt-4"><canvas id="analytics-focus-score"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Completion Velocity (30 days)</h2>
          <p class="mt-1 text-sm text-ink-500">Rolling 7-day average of tickets completed per day.</p>
          <div class="chart-frame mt-4"><canvas id="analytics-velocity"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Ticket Aging</h2>
          <p class="mt-1 text-sm text-ink-500">How long Planned/Paused tickets have been waiting.</p>
          <div class="chart-frame mt-4"><canvas id="analytics-aging"></canvas></div>
        </div>
      </section>

      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Category Time Breakdown (8 weeks)</h2>
        <p class="mt-1 text-sm text-ink-500">Weekly hours per category — see where time actually goes.</p>
        <div class="chart-frame mt-4" style="min-height:320px"><canvas id="analytics-category-stacked"></canvas></div>
      </section>

      <section class="grid gap-5 xl:grid-cols-2">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6"><h2 class="text-xl font-semibold text-ink-900">Completion Rate</h2><div class="chart-frame mt-4"><canvas id="analytics-completion-rate"></canvas></div></div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6"><h2 class="text-xl font-semibold text-ink-900">Daily Hours Worked</h2><div class="chart-frame mt-4"><canvas id="analytics-daily-hours"></canvas></div></div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6"><h2 class="text-xl font-semibold text-ink-900">Monthly Tickets</h2><div class="chart-frame mt-4"><canvas id="analytics-monthly-tickets"></canvas></div></div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6"><h2 class="text-xl font-semibold text-ink-900">Average Duration</h2><div class="chart-frame mt-4"><canvas id="analytics-average-duration"></canvas></div></div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6"><h2 class="text-xl font-semibold text-ink-900">Category Distribution</h2><div class="chart-frame mt-4"><canvas id="analytics-category-distribution"></canvas></div></div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6"><h2 class="text-xl font-semibold text-ink-900">Priority Distribution</h2><div class="chart-frame mt-4"><canvas id="analytics-priority-distribution"></canvas></div></div>
      </section>
    </div>
  `;
}

function pageContent() {
  switch (state.route) {
    case 'today':
      return { html: todayPage(), subtitle: 'Track what is active, paused, and completed right now.' };
    case 'tickets':
      return { html: ticketsPage(), subtitle: 'Manage the full local ticket backlog.' };
    case 'history':
      return { html: historyPage(), subtitle: 'Search the recorded activity log.' };
    case 'journal':
      return { html: journalPage(), subtitle: 'Capture quick daily notes, blockers, and decisions by date.' };
    case 'analytics':
      return { html: analyticsPage(), subtitle: 'View daily, weekly, and monthly productivity trends.' };
    case 'export':
      return { html: exportPage(), subtitle: 'Back up or restore the entire local workspace.' };
    case 'settings':
      return { html: settingsPage(), subtitle: 'Configure the local employee profile and preferences.' };
    case 'dashboard':
    default:
      return { html: dashboardPage(), subtitle: 'A live overview of work progress and local productivity.' };
  }
}

function mountCharts() {
  destroyAllCharts();
  const charts = state.analytics.charts;
  const specs = {};
  if (state.route === 'dashboard') {
    specs['dashboard-daily-completion'] = {
      type: 'line',
      labels: charts.dailyCompletion.labels,
      data: charts.dailyCompletion.values,
      color: '#0f766e',
      options: { plugins: { legend: { display: false } } }
    };
    specs['dashboard-weekly-progress'] = {
      type: 'bar',
      labels: charts.weeklyProgress.labels,
      data: charts.weeklyProgress.values,
      color: '#2563eb',
      options: { plugins: { legend: { display: false } } }
    };
    specs['dashboard-category-distribution'] = {
      type: 'pie',
      labels: charts.categoryDistribution.labels,
      data: charts.categoryDistribution.values
    };
    specs['dashboard-priority-distribution'] = {
      type: 'pie',
      labels: charts.priorityDistribution.labels,
      data: charts.priorityDistribution.values
    };
  }
  if (state.route === 'analytics') {
    const tickets = state.tickets;
    const goalData = buildGoalVsActual(tickets, state.settings, 30);
    const agingData = buildTicketAgingData(tickets);
    const focusData = buildFocusScore(tickets, 30);
    const stackedData = buildCategoryStackedBar(tickets, 8);
    const velocityData = buildCompletionVelocity(tickets, 30);
    specs['analytics-goal-vs-actual'] = {
      type: 'bar',
      labels: goalData.labels,
      datasets: [
        { label: 'Actual (h)', data: goalData.actual, backgroundColor: '#0f766e' },
        { label: 'Target (h)', data: goalData.target, backgroundColor: 'rgba(239,68,68,0.18)', borderColor: '#ef4444', borderWidth: 2, type: 'line', fill: false, tension: 0, pointRadius: 0 }
      ],
      options: { plugins: { legend: { display: true } } }
    };
    specs['analytics-focus-score'] = {
      type: 'line',
      labels: focusData.labels,
      data: focusData.values,
      color: '#7c3aed',
      options: { plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100 } } }
    };
    specs['analytics-velocity'] = {
      type: 'line',
      labels: velocityData.labels,
      data: velocityData.values,
      color: '#2563eb',
      options: { plugins: { legend: { display: false } } }
    };
    specs['analytics-aging'] = {
      type: 'bar',
      labels: agingData.labels,
      data: agingData.values,
      color: '#f59e0b',
      options: { plugins: { legend: { display: false } } }
    };
    specs['analytics-category-stacked'] = {
      type: 'bar',
      labels: stackedData.labels,
      datasets: stackedData.datasets,
      options: { plugins: { legend: { display: true } }, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } }
    };
    specs['analytics-completion-rate'] = {
      type: 'line',
      labels: charts.completionRate.labels,
      data: charts.completionRate.values,
      color: '#0f766e',
      options: { plugins: { legend: { display: false } } }
    };
    specs['analytics-daily-hours'] = {
      type: 'bar',
      labels: charts.dailyHoursWorked.labels,
      data: charts.dailyHoursWorked.values,
      color: '#7c3aed',
      options: { plugins: { legend: { display: false } } }
    };
    specs['analytics-monthly-tickets'] = {
      type: 'bar',
      labels: charts.monthlyTickets.labels,
      datasets: [
        { label: 'Planned', data: charts.monthlyTickets.planned, backgroundColor: '#0ea5e9' },
        { label: 'Completed', data: charts.monthlyTickets.completed, backgroundColor: '#0f766e' }
      ],
      options: { plugins: { legend: { display: true } } }
    };
    specs['analytics-average-duration'] = {
      type: 'bar',
      labels: charts.averageDuration.labels,
      data: charts.averageDuration.values,
      color: '#f59e0b',
      options: { plugins: { legend: { display: false } } }
    };
    specs['analytics-category-distribution'] = {
      type: 'pie',
      labels: charts.categoryDistribution.labels,
      data: charts.categoryDistribution.values
    };
    specs['analytics-priority-distribution'] = {
      type: 'pie',
      labels: charts.priorityDistribution.labels,
      data: charts.priorityDistribution.values
    };
  }
  renderCharts(specs);
}

function refreshLiveTimers() {
  document.querySelectorAll('[data-live-timer-start]').forEach((node) => {
    const started = node.getAttribute('data-live-timer-start');
    const baseSeconds = Math.max(0, Number(node.getAttribute('data-live-timer-base-seconds') || 0));
    const seconds = started
      ? baseSeconds + Math.max(0, Math.floor((Date.now() - new Date(started).getTime()) / 1000))
      : baseSeconds;
    node.textContent = formatDurationClock(seconds);
  });
}

function syncWidget() {
  if (!state.authenticated) { destroyWidget(); return; }
  const wt = activeTicket();
  if (!wt) { destroyWidget(); return; }
  mountWidget(wt, {
    onPause: async () => {
      const updated = await pauseTicket(wt.id);
      state.tickets = state.tickets.map(t => String(t.id) === String(wt.id) ? updated : t);
      renderApp();
      toast('Ticket paused.', 'success');
    },
    onResume: async () => {
      const updated = await resumeTicket(wt.id);
      state.tickets = state.tickets.map(t => String(t.id) === String(wt.id) ? updated : t);
      renderApp();
      toast('Ticket resumed.', 'success');
    },
    onComplete: () => {
      openCompletionEditor(wt.id);
    },
    onToggleSubtask: async (subtaskId) => {
      const updated = await toggleSubtask(wt.id, subtaskId);
      state.tickets = state.tickets.map(t => String(t.id) === String(wt.id) ? updated : t);
      renderApp();
    }
  });
}

function renderApp() {
  if (!state.authenticated) {
    renderAuth();
    destroyWidget();
    return;
  }
  // Show sync status in header (replace offline-ready indicator)
  // handled in ui.js renderSidebar

  state.route = currentRoute();
  state.analytics = buildAnalytics(state.tickets, state.settings, state.presence);
  const { html, subtitle } = pageContent();
  renderShell(html, subtitle);
  mountCharts();
  refreshLiveTimers();
  syncWidget();
}

async function reloadAndRender({ toastMessage = '', toastType = 'info' } = {}) {
  await loadData();
  renderApp();
  if (toastMessage) {
    toast(toastMessage, toastType);
  }
}

// Auth is handled by login.html — no local auth submit needed

async function handleTicketSave(event) {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const mode = form.getAttribute('data-mode') || 'create';
  const ticketId = form.getAttribute('data-ticket-id') || '';
  const currentTicket = mode === 'edit' && ticketId
    ? state.tickets.find((t) => String(t.id) === String(ticketId)) || null
    : null;
  const adminAssignedEdit = mode === 'edit' && currentTicket && isAdminAssigned(currentTicket);

  if (adminAssignedEdit) {
    const newSubtasks = readSubtasksFromForm(form);
    if (!newSubtasks.length) {
      toast('Add at least one subtask before saving.', 'warning');
      return;
    }

    const existingSubtasks = Array.isArray(currentTicket.subtasks) ? currentTicket.subtasks : [];
    const updated = await updateTicket(ticketId, {
      subtasks: [...existingSubtasks, ...newSubtasks]
    });
    state.tickets = state.tickets.map((t) => String(t.id) === String(ticketId) ? updated : t);
    renderApp();
    toast('Subtasks saved.', 'success');
    closeModal();
    return;
  }

  const payload = {
    title: normalizeText(data.get('title')),
    description: normalizeText(data.get('description')),
    category: normalizeText(data.get('category')) || state.settings.defaultCategory,
    priority: normalizeText(data.get('priority')) || state.settings.defaultPriority,
    planned_date: String(data.get('planned_date') || todayISO()),
    status: String(data.get('status') || currentTicket?.status || STATUSES.PLANNED),
    subtasks: readSubtasksFromForm(form)
  };

  if (!payload.title) {
    toast('Ticket title is required.', 'warning');
    return;
  }

  if (mode === 'edit' && ticketId) {
    const nextStatus = payload.status;
    const fieldChanges = {
      title: payload.title,
      description: payload.description,
      category: payload.category,
      priority: payload.priority,
      planned_date: payload.planned_date,
      subtasks: payload.subtasks
    };

    let updated = await updateTicket(ticketId, {
      ...fieldChanges,
      status: nextStatus,
      completed_at: nextStatus === STATUSES.COMPLETED ? (currentTicket.completed_at || new Date().toISOString()) : null,
      archived_at: nextStatus === STATUSES.ARCHIVED ? (currentTicket.archived_at || new Date().toISOString()) : null
    });

    if (!adminAssignedEdit && nextStatus === STATUSES.ARCHIVED) {
      updated = await archiveTicket(ticketId);
    }
    state.tickets = state.tickets.map(t => String(t.id) === String(ticketId) ? updated : t);
    renderApp();
    toast('Ticket updated.', 'success');
  } else {
    const ticket = await createTicket({ ...payload, employee_uuid: state.session?.uuid, assigned_by: state.session?.uuid, source: 'self' });
    // Self-created tickets stay IDB-only — clear dirty flags so sync never pushes them
    await put(STORES.tickets, { ...ticket, _dirty: false, _new: false, source: 'self' });
    state.tickets = [...state.tickets, normalizeTicket({ ...ticket, source: 'self' })];
    renderApp();
    toast('Ticket created.', 'success');
  }
  closeModal();
}

async function handleJournalSave(event) {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const date = state.journalDate || String(data.get('date') || todayISO());
  const content = String(data.get('content') || '').replace(/\r\n/g, '\n').trim();
  const existing = journalEntryForDate(date);

  if (!content) {
    if (existing) {
      await deleteJournalEntry(date);
      closeModal();
      toast('Journal entry cleared.', 'success');
      await reloadAndRender();
      return;
    }
    toast('Write a note before saving.', 'warning');
    return;
  }

  await saveJournalEntry({ date, content, created_timestamp: existing?.created_timestamp || Date.now(), updated_timestamp: Date.now() });
  state.journalDate = date;
  closeModal();
  toast('Journal entry saved.', 'success');
  await reloadAndRender();
}

async function handleStickyNoteSave(event) {
  event.preventDefault();
  const form = event.target;
  const data = new FormData(form);
  const noteId = String(form.getAttribute('data-note-id') || '').trim();
  const title = normalizeText(data.get('title'));
  const content = String(data.get('content') || '').replace(/\r\n/g, '\n').trim();
  const color = String(data.get('color') || 'mint');
  const existing = noteId ? state.stickyNotes.find(n => String(n.id) === String(noteId)) || null : null;

  if (!title && !content) {
    toast('Add a title or some note content before saving.', 'warning');
    return;
  }

  const saved = await saveStickyNote({
    id: existing?.id ?? (noteId || undefined),
    title: title || content.slice(0, 32) || 'Untitled note',
    content,
    color,
    created_timestamp: existing?.created_timestamp || Date.now(),
    created_date: existing?.created_date || todayISO(),
    sort_order: existing?.sort_order || 0
  });
  state.stickyNotes = existing
    ? state.stickyNotes.map(n => String(n.id) === String(saved.id) ? saved : n)
    : [...state.stickyNotes, saved];
  closeModal();
  renderApp();
  toast(existing ? 'Sticky note updated.' : 'Sticky note added.', 'success');
}

async function handleCompletionSave(event) {
  event.preventDefault();
  const form = event.target;
  const ticketId = form.getAttribute('data-ticket-id') || '';
  const data = new FormData(form);
  const completion = {
    summary: normalizeText(data.get('summary')),
    problems: normalizeText(data.get('problems')),
    review: normalizeText(data.get('review')),
    notes: normalizeText(data.get('notes')),
    completion_notes: normalizeText(data.get('completion_notes'))
  };
  const t = state.tickets.find(x => String(x.id) === String(ticketId));
  if (!t) { closeModal(); return; }
  const updated = await completeTicket(ticketId, completion);
  state.tickets = state.tickets.map(x => String(x.id) === String(ticketId) ? updated : x);
  closeModal();
  renderApp();
  toast('Ticket completed.', 'success');
}

async function handleProfileSave(event) {
  event.preventDefault();
  const data = new FormData(event.target);
  const employeeName = normalizeText(data.get('employee_name'));
  const username = normalizeText(data.get('username'));
  const password = String(data.get('password') || '');
  const confirmPassword = String(data.get('confirm_password') || '');
  if (!employeeName || !username) {
    toast('Employee name and username are required.', 'warning');
    return;
  }
  if (password && password !== confirmPassword) {
    toast('Passwords do not match.', 'warning');
    return;
  }
  // Update local profile display name
  const sess = getSession();
  if (sess) {
    sess.employee_name = employeeName;
    sessionStorage.setItem('ewt-session', JSON.stringify(sess));
    state.session = sess;
    state.profile = { ...state.profile, employee_name: employeeName };
  }
  await upsertSettings({ ...state.settings, employee_name: employeeName, _dirty: true });
  toast('Profile saved.', 'success');
  await reloadAndRender();
}

async function handleSettingsSave(event) {
  event.preventDefault();
  const data = new FormData(event.target);
  const nextSettings = {
    ...state.settings,
    defaultPriority: String(data.get('defaultPriority') || state.settings.defaultPriority),
    defaultCategory: String(data.get('defaultCategory') || state.settings.defaultCategory),
    workdayTargetMinutes: Number(data.get('workdayTargetMinutes') || state.settings.workdayTargetMinutes),
    weekStartsOn: Number(data.get('weekStartsOn') || state.settings.weekStartsOn),
    autoArchiveCompleted: data.get('autoArchiveCompleted') === 'on',
    autoRescheduleOverdue: data.get('autoRescheduleOverdue') === 'on'
  };
  await upsertSettings({ ...nextSettings, _dirty: true });
  state.settings = nextSettings;
  toast('Preferences saved.', 'success');
  await reloadAndRender();
}

async function importWorkspace(file) {
  const data = await importPackage(file);
  await clear(STORES.tickets);
  await clear(STORES.history);
  await clear(STORES.journal);
  await clear(STORES.stickyNotes);
  await clear(STORES.presence);
  await clear(STORES.settings);
  await clear(STORES.profile);

  if (data.profile || data.employee) {
    const employee = data.employee && Object.keys(data.employee).length ? data.employee : data.profile;
    if (employee && Object.keys(employee).length) {
      await put(STORES.profile, { id: 1, ...employee });
    }
  }

  if (data.settings) {
    await upsertSettings(data.settings);
  }
  if (Array.isArray(data.tickets)) {
    await replaceAllTickets(data.tickets);
  }
  if (Array.isArray(data.history)) {
    await replaceAllHistory(data.history);
  }
  if (Array.isArray(data.journal)) {
    await replaceAllJournalEntries(data.journal);
  }
  if (Array.isArray(data.stickyNotes)) {
    await replaceAllStickyNotes(data.stickyNotes);
  }
  if (Array.isArray(data.presence)) {
    for (const entry of data.presence) {
      if (entry && entry.date) {
        await upsertPresence(entry.date, entry.timestamp || Date.now());
      }
    }
  }

  sessionStorage.removeItem('employee-work-tracker-auth');
  state.authenticated = false;
  await loadData();
  renderApp();
  toast('Workspace imported. Please sign in again if needed.', 'success');
}

function openTicketEditor(ticket = null, mode = 'create') {
  ticketModal(ticket, mode);
}

function openStickyNoteEditor(note = null) {
  stickyNoteModal(note);
}

async function openTicketDetails(id) {
  const ticket = state.tickets.find(t => String(t.id) === String(id)) || null;
  if (!ticket) return;
  const footer = `
    ${ticketActionFooter(ticket)}
    <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Close</button>
  `;
  openModal(renderModal({
    title: 'Ticket Details',
    body: ticketDetails(ticket),
    footer,
    width: 'max-w-5xl'
  }));
}

function openCompletionEditor(id) {
  const ticket = state.tickets.find(t => String(t.id) === String(id)) || null;
  if (ticket) completionModal(ticket);
}

async function processAction(action, id) {
  const ticketId = id;
  // Find ticket from state for cloud operations
  const findTicket = () => state.tickets.find(t => String(t.id) === String(ticketId)) || null;

  switch (action) {
    case 'new-ticket':
      openTicketEditor(null, 'create');
      return;
    case 'edit-ticket': {
      const ticket = findTicket();
      if (ticket && ticket.status !== STATUSES.COMPLETED && ticket.status !== STATUSES.ARCHIVED) openTicketEditor(ticket, 'edit');
      return;
    }
    case 'view-ticket':
      await openTicketDetails(ticketId);
      return;
    case 'start-ticket': {
      const t = findTicket(); if (!t) break;
      const updated = await startTicket(ticketId);
      state.tickets = state.tickets.map(x => String(x.id) === String(ticketId) ? updated : x);
      renderApp();

      toast('Ticket started.', 'success');
      return;
    }
    case 'pause-ticket': {
      const t = findTicket(); if (!t) break;
      const updated = await pauseTicket(ticketId);
      state.tickets = state.tickets.map(x => String(x.id) === String(ticketId) ? updated : x);
      renderApp();

      toast('Ticket paused.', 'success');
      return;
    }
    case 'resume-ticket': {
      const t = findTicket(); if (!t) break;
      const updated = await resumeTicket(ticketId);
      state.tickets = state.tickets.map(x => String(x.id) === String(ticketId) ? updated : x);
      renderApp();

      toast('Ticket resumed.', 'success');
      return;
    }
    case 'complete-ticket': {
      openCompletionEditor(ticketId);
      return;
    }
    case 'archive-ticket': {
      const t = findTicket(); if (!t) break;
      const updated = await archiveTicket(ticketId);
      state.tickets = state.tickets.map(x => String(x.id) === String(ticketId) ? updated : x);
      renderApp();

      toast('Ticket archived.', 'success');
      return;
    }
    case 'unarchive-ticket': {
      const t = findTicket(); if (!t) break;
      const updated = await unarchiveTicket(ticketId);
      state.tickets = state.tickets.map(x => String(x.id) === String(ticketId) ? updated : x);
      renderApp();

      toast('Ticket restored.', 'success');
      return;
    }
    case 'duplicate-ticket': {
      const t = findTicket(); if (!t) break;
      await duplicateForTomorrow(ticketId);

      toast('Duplicated for tomorrow.', 'success');
      break;
    }
    case 'delete-ticket':
      if (!confirm('Delete this ticket permanently?')) return;
      state.tickets = state.tickets.filter(x => String(x.id) !== String(ticketId));
      renderApp();
      await deleteTicket(ticketId);

      toast('Ticket deleted.', 'success');
      return;
    default:
      break;
  }
  closeModal();
  await reloadAndRender();
}

function updateFilterField(field, value) {
  if (['search', 'status', 'priority', 'category', 'sort'].includes(field)) {
    state.filters[field] = value;
  } else if (field === 'journalDate') {
    state.journalDate = value || todayISO();
  } else if (field === 'historySearch' || field === 'historyStatus' || field === 'historyPriority' || field === 'historyCategory' || field === 'historySort') {
    const key = field.replace(/^history/, '').replace(/^([A-Z])/, (_, ch) => ch.toLowerCase());
    state.historyFilters[key] = value;
  }
}

async function handleClick(event) {
  const subtaskActionNode = event.target.closest('[data-subtask-action]');
  if (subtaskActionNode) {
    const form = subtaskActionNode.closest('#ticket-form');
    if (!form) return;
    const subtaskAction = subtaskActionNode.dataset.subtaskAction;
    if (subtaskAction === 'add') {
      addSubtaskEditorRow(form);
    } else if (subtaskAction === 'remove') {
      removeSubtaskEditorRow(subtaskActionNode);
    }
    return;
  }
  const journalActionNode = event.target.closest('[data-action]');
  if (journalActionNode) {
    const { action, date } = journalActionNode.dataset;
    if (action === 'save-journal') {
      document.getElementById('journal-form')?.requestSubmit();
      return;
    }
    if (action === 'journal-today') {
      state.journalDate = todayISO();
      renderApp();
      return;
    }
    if (action === 'select-journal-date') {
      state.journalDate = date || todayISO();
      renderApp();
      return;
    }
    if (action === 'delete-journal') {
      const selectedDate = state.journalDate || todayISO();
      if (!confirm(`Delete the journal entry for ${selectedDate}?`)) return;
      deleteJournalEntry(selectedDate)
        .then(async () => {

          toast('Journal entry deleted.', 'success');
          await reloadAndRender();
        })
        .catch((error) => toast(error.message || 'Unable to delete journal entry.', 'danger'));
      return;
    }
  }
  const actionNode = event.target.closest('[data-action]');
  if (!actionNode) return;
  const { action, id } = actionNode.dataset;
  if (action === 'close-modal') {
    closeModal();
    return;
  }
  if (action === 'logout') {
    sessionStorage.removeItem('ewt-session');
    state.authenticated = false;
    location.replace('./login.html');
    return;
  }
  if (action === 'sync-now') {
    try {
      await syncNow({ emitEvent: false });
      await reloadAndRender();
      toast('Synced with Google Sheets.', 'success');
    } catch (error) {
      toast(error.message || 'Unable to sync now.', 'danger');
    }
    return;
  }
  if (action === 'save-ticket') {
    document.getElementById('ticket-form')?.requestSubmit();
    return;
  }
  if (action === 'set-tickets-view') {
    state.ticketsView = String(actionNode.dataset.view || 'table');
    renderApp();
    return;
  }
  if (action === 'save-journal') {
    document.getElementById('journal-form')?.requestSubmit();
    return;
  }
  if (action === 'new-sticky-note') {
    openStickyNoteEditor();
    return;
  }
  if (action === 'edit-sticky-note') {
    const note = state.stickyNotes.find(n => String(n.id) === String(id)) || null;
    if (note) openStickyNoteEditor(note);
    return;
  }
  if (action === 'delete-sticky-note') {
    if (!confirm('Delete this sticky note permanently?')) return;
    state.stickyNotes = state.stickyNotes.filter(n => String(n.id) !== String(id));
    renderApp();
    await deleteStickyNote(id);

    toast('Sticky note deleted.', 'success');
    return;
  }
  if (action === 'save-sticky-note') {
    document.getElementById('sticky-note-form')?.requestSubmit();
    return;
  }
  if (action === 'save-completion') {
    document.getElementById('complete-form')?.requestSubmit();
    return;
  }
  if (action === 'export-package') {
    (async () => {
      const payload = {
        employee: state.profile || {},
        tickets: state.tickets,
        history: state.history,
        journal: state.journalEntries,
        stickyNotes: state.stickyNotes,
        presence: state.presence,
        statistics: buildStatisticsExport(state.tickets, state.settings, state.presence),
        settings: state.settings
      };
      await exportPackage(payload);
      toast('Export started.', 'success');
    })().catch((error) => toast(error.message || 'Export failed.', 'danger'));
    return;
  }
  if (['new-ticket', 'edit-ticket', 'view-ticket', 'start-ticket', 'pause-ticket', 'resume-ticket', 'complete-ticket', 'archive-ticket', 'unarchive-ticket', 'duplicate-ticket', 'delete-ticket'].includes(action)) {
    processAction(action, id).catch((error) => toast(error.message || 'Action failed.', 'danger'));
  }
  if (action === 'reschedule-today') {
    const t = state.tickets.find(x => String(x.id) === String(id));
    if (t) {
      const updated = await updateTicket(id, { planned_date: todayISO() });
      state.tickets = state.tickets.map(x => String(x.id) === String(id) ? updated : x);
      renderApp();

      toast('Rescheduled to today.', 'success');
    }
    return;
  }
  if (action === 'reschedule-all-overdue') {
    const overdue = state.tickets.filter(isOverdue);
    const updatedTickets = await Promise.all(overdue.map((ticket) => updateTicket(ticket.id, { planned_date: todayISO() })));
    state.tickets = state.tickets.map(t => {
      const updated = updatedTickets.find((ticket) => String(ticket?.id) === String(t.id));
      return updated || t;
    });
    renderApp();

    toast(`${overdue.length} ticket${overdue.length === 1 ? '' : 's'} rescheduled to today.`, 'success');
    return;
  }
}

function handleInput(event) {
  const fieldNode = event.target.closest('[data-field]');
  if (!fieldNode) return;
  const field = fieldNode.dataset.field;
  const value = fieldNode.value;
  updateFilterField(field, value);
  if (state.route === 'tickets' || state.route === 'history' || state.route === 'journal') {
    renderApp();
  }
}

async function handleChange(event) {
  const target = event.target;
  const subtaskToggleNode = target?.closest('[data-subtask-toggle]');
  if (subtaskToggleNode) {
    const ticketId = subtaskToggleNode.dataset.ticketId;
    const subtaskId = subtaskToggleNode.dataset.subtaskId;
    const t = state.tickets.find(x => String(x.id) === String(ticketId));
    if (!t) return;
    const updated = await toggleSubtask(ticketId, subtaskId);
    state.tickets = state.tickets.map(x => String(x.id) === String(ticketId) ? updated : x);
    renderApp();

    return;
  }
  if (target?.id === 'import-file' && target.files?.[0]) {
    importWorkspace(target.files[0]).catch((error) => toast(error.message || 'Import failed.', 'danger'));
  }
}

function handleDragStart(event) {
  const card = event.target.closest?.('[data-ticket-draggable="true"]');
  if (!card) return;
  state.draggingTicketId = String(card.dataset.ticketId || '');
  event.dataTransfer.effectAllowed = 'move';
  event.dataTransfer.setData('text/plain', state.draggingTicketId);
}

function handleDragOver(event) {
  const zone = event.target.closest?.('[data-drop-status]');
  if (!zone || state.route !== 'tickets' || state.ticketsView !== 'board') return;
  event.preventDefault();
  event.dataTransfer.dropEffect = 'move';
  document.querySelectorAll('.kanban-dropzone.is-drag-over').forEach((node) => {
    if (node !== zone) node.classList.remove('is-drag-over');
  });
  zone.classList.add('is-drag-over');
}

async function handleDrop(event) {
  const zone = event.target.closest?.('[data-drop-status]');
  if (!zone || state.route !== 'tickets' || state.ticketsView !== 'board') return;
  event.preventDefault();
  const targetStatus = zone.dataset.dropStatus;
  const ticketId = state.draggingTicketId || event.dataTransfer.getData('text/plain');
  const currentTicket = state.tickets.find((ticket) => String(ticket.id) === String(ticketId));
  zone.classList.remove('is-drag-over');
  state.draggingTicketId = null;
  if (!ticketId || !currentTicket || currentTicket.status === targetStatus) return;
  const updated = await moveTicketToStatus(ticketId, targetStatus);
  state.tickets = state.tickets.map(t => String(t.id) === String(ticketId) ? updated : t);
  renderApp();

  toast(`Moved to ${targetStatus}.`, 'success');
}

function handleDragEnd() {
  state.draggingTicketId = null;
  document.querySelectorAll('.kanban-dropzone.is-drag-over').forEach((node) => node.classList.remove('is-drag-over'));
}

function handleSubmit(event) {
  if (event.target.id === 'auth-form') {
    handleAuthSubmit(event).catch((error) => renderAuth(error.message || 'Login failed.'));
  } else if (event.target.id === 'ticket-form') {
    handleTicketSave(event).catch((error) => toast(error.message || 'Unable to save ticket.', 'danger'));
  } else if (event.target.id === 'journal-form') {
    handleJournalSave(event).catch((error) => toast(error.message || 'Unable to save journal entry.', 'danger'));
  } else if (event.target.id === 'sticky-note-form') {
    handleStickyNoteSave(event).catch((error) => toast(error.message || 'Unable to save sticky note.', 'danger'));
  } else if (event.target.id === 'complete-form') {
    handleCompletionSave(event).catch((error) => toast(error.message || 'Unable to complete ticket.', 'danger'));
  } else if (event.target.id === 'profile-form') {
    handleProfileSave(event).catch((error) => toast(error.message || 'Unable to save profile.', 'danger'));
  } else if (event.target.id === 'settings-form') {
    handleSettingsSave(event).catch((error) => toast(error.message || 'Unable to save settings.', 'danger'));
  }
}

function updateAuthStateFromSession() {
  const sess = getSession();
  state.authenticated = Boolean(sess && sess.uuid);
  if (sess) state.session = sess;
}

function bindGlobalEvents() {
  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('dragstart', handleDragStart);
  document.addEventListener('dragover', handleDragOver);
  document.addEventListener('drop', handleDrop);
  document.addEventListener('dragend', handleDragEnd);
  document.addEventListener('submit', handleSubmit);
  window.addEventListener('hashchange', () => {
    if (state.authenticated) renderApp();
  });
  window.addEventListener('ewt-sync', async (event) => {
    if (!state.authenticated) return;
    if (event.detail?.status === 'error') {
      // Silently ignore sync errors — app works fully offline/without backend
    } else if (event.detail?.status === 'synced') {
      const prevAdminIds = new Set(
        state.tickets.filter(t => t.source === 'admin').map(t => String(t.id))
      );
      const prevSnapshot = JSON.stringify(
        state.tickets.filter(t => t.source === 'admin')
          .map(t => ({ id: t.id, status: t.status, title: t.title }))
      );
      await loadData();
      const newAdminTickets = state.tickets.filter(
        t => t.source === 'admin' && !prevAdminIds.has(String(t.id))
      );
      const nextSnapshot = JSON.stringify(
        state.tickets.filter(t => t.source === 'admin')
          .map(t => ({ id: t.id, status: t.status, title: t.title }))
      );
      if (prevSnapshot !== nextSnapshot) {
        renderApp();
        if (newAdminTickets.length) {
          toast(`${newAdminTickets.length} new ticket${newAdminTickets.length > 1 ? 's' : ''} assigned by admin.`, 'info');
        }
      }
    }
  });
  setInterval(() => {
    if (state.authenticated) refreshLiveTimers();
  }, 1000);
}

async function init() {
  updateAuthStateFromSession();
  if ('serviceWorker' in navigator) {
    // Unregister all old service workers to force fresh JS files to load.
    const registrations = await navigator.serviceWorker.getRegistrations();
    for (const reg of registrations) await reg.unregister();
    // Re-register with the updated service worker.
    navigator.serviceWorker
      .register('./service-worker.js', { updateViaCache: 'none' })
      .then((registration) => registration.update().catch(() => {}))
      .catch(() => {});
  }
  bindGlobalEvents();
  await syncNow({ emitEvent: false }).catch(() => {});
  await loadData();
  renderApp();
  state.bootstrapped = true;
  startAutoSync();

  // Clear-day celebration toast - fires once per day across sessions
  if (state.authenticated) {
    const clearStatus = isClearToday(state.tickets);
    const kpis = state.analytics.kpis;
    const toastKey = `clear-day-toasted:${todayISO()}`;
    if (clearStatus.clear && !localStorage.getItem(toastKey)) {
      const streak = kpis.currentStreak || 0;
      const msg = streak >= 3
        ? `${streak}-day streak! You're on fire - no pending tickets today.`
        : clearStatus.reason === 'free'
          ? "You're all clear today! No tickets assigned - enjoy the breathing room."
          : 'All done! Every ticket for today is completed. Great work!';
      setTimeout(() => toast(msg, 'success'), 800);
      localStorage.setItem(toastKey, '1');
    }
  }
}

init().catch((error) => {
  console.error('App init error:', error);
  if (root) root.innerHTML = `<div class="min-h-screen grid place-items-center p-8 text-center"><div class="glass-strong rounded-[2rem] p-8 max-w-xl"><h1 class="text-2xl font-semibold text-ink-900">Application failed to load</h1><p class="mt-3 text-sm text-ink-600">${escapeHtml(error.message || 'Unexpected error')}</p></div></div>`;
});


