import { ADMIN_ROUTES, renderAdminShell, renderEmployeeTable, renderEmployeeModal, renderAssignModal, renderAssignPage, renderEditTicketModal, renderAllTicketsTable, renderTeamKPIs, renderWorkloadChart, renderAdminAnalyticsPage, renderRecordsPage, renderRecordModal } from './adminUi.js';
import { renderModal, renderToast, statusPill } from './ui.js';
import { escapeHtml, normalizeText, todayISO, tomorrowISO, uid } from './utils.js';
import { buildAnalytics, buildAdminAnalytics } from './analytics.js';
import { destroyAllCharts, renderCharts } from './chartManager.js';
import { listTickets, getHistoryEntries } from './ticketManager.js';
import { listJournalEntries } from './journalManager.js';
import { listStickyNotes } from './stickyNotesManager.js';
import { getAll, getByKey, getSettingsMap, getPresenceEntries, openDB, put, remove, upsertSettings } from './db.js';
import { STORES, DEFAULT_SETTINGS } from './constants.js';
import { startAutoSync, syncNow } from './sync.js';
const root = document.getElementById('app');

const state = {
  session: null,
  employees: [],
  tickets: [],
  analytics: {},
  history: [],
  journalEntries: [],
  stickyNotes: [],
  settings: { ...DEFAULT_SETTINGS },
  presence: [],
  adminNotes: [],
  profile: null,
  route: 'dashboard',
  modal: null,
  empSortByDate: false,
  ticketSearch: '',
  ticketFilterEmployee: '',
  ticketFilterCategory: '',
  ticketFilterPriority: '',
  ticketFilterStatus: '',
  ticketFilterPlanned: '',
  ticketSortBy: 'assigned-desc'
};

function getSession() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || 'null'); } catch { return null; }
}

function currentRoute() {
  const route = (location.hash || '#dashboard').replace('#', '');
  return ADMIN_ROUTES.some(r => r.key === route) ? route : 'dashboard';
}

function toast(message, type = 'info') {
  const container = document.getElementById('toast-root');
  if (!container) return;
  const styles = { info:'border-sky-200 bg-sky-50 text-sky-800', success:'border-emerald-200 bg-emerald-50 text-emerald-800', warning:'border-amber-200 bg-amber-50 text-amber-800', danger:'border-rose-200 bg-rose-50 text-rose-800' };
  const icons = { info:'info', success:'check-circle', warning:'alert-triangle', danger:'x-circle' };
  const node = document.createElement('div');
  node.innerHTML = `<div class="toast flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${styles[type]||styles.info}"><i data-lucide="${icons[type]||'info'}" class="h-4 w-4 flex-shrink-0"></i>${escapeHtml(message)}</div>`;
  container.appendChild(node.firstElementChild);
  window.lucide?.createIcons?.();
  setTimeout(() => node.firstElementChild?.remove(), 3200);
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

async function loadData() {
  await openDB().catch(() => {});
  const [employees, tickets] = await Promise.all([
    getAll(STORES.employees).catch(() => []),
    listTickets().catch(() => []),
  ]);
  state.employees = employees;
  state.tickets   = tickets;
  const [history, journalEntries, stickyNotes, settings, presence, profile] = await Promise.all([
    getHistoryEntries().catch(() => []),
    listJournalEntries().catch(() => []),
    listStickyNotes().catch(() => []),
    getSettingsMap().catch(() => ({})),
    getPresenceEntries().catch(() => []),
    getByKey(STORES.profile, 1).catch(() => null)
  ]);
  state.history = history;
  state.journalEntries = journalEntries;
  state.stickyNotes = stickyNotes;
  state.settings = { ...DEFAULT_SETTINGS, ...settings };
  state.presence = presence;
  state.profile = profile;
  state.analytics = buildAnalytics(tickets, state.settings, presence);
  state.adminNotes = await getAll(STORES.adminNotes).catch(() => []);
}

async function refreshAdminData() {
  await loadData();
  renderApp();
}

// ── Pages ─────────────────────────────────────────────────────────────────────

function dashboardPage() {
  return `
    <div class="space-y-5">
      ${renderTeamKPIs({ ...state.analytics, totalEmployees: state.employees.length })}
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <div>
          <h2 class="text-xl font-semibold text-ink-900">Local IndexedDB</h2>
          <p class="mt-1 text-sm text-ink-500">What is stored on this browser outside of Sheets.</p>
        </div>
        <div class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
            <div class="text-xs font-semibold uppercase tracking-wide text-ink-500">Tickets</div>
            <div class="mt-1 text-2xl font-bold text-ink-900">${state.tickets.length}</div>
          </div>
          <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
            <div class="text-xs font-semibold uppercase tracking-wide text-ink-500">Journal entries</div>
            <div class="mt-1 text-2xl font-bold text-ink-900">${state.journalEntries.length}</div>
          </div>
          <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
            <div class="text-xs font-semibold uppercase tracking-wide text-ink-500">Sticky notes</div>
            <div class="mt-1 text-2xl font-bold text-ink-900">${state.stickyNotes.length}</div>
          </div>
          <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
            <div class="text-xs font-semibold uppercase tracking-wide text-ink-500">Presence entries</div>
            <div class="mt-1 text-2xl font-bold text-ink-900">${state.presence.length}</div>
          </div>
        </div>
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Team Workload</h2>
        <div class="mt-5">${renderWorkloadChart(state.employees, state.tickets)}</div>
      </section>
    </div>
  `;
}

function employeesPage() {
  return `
    <div class="space-y-5">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="text-xl font-semibold text-ink-900">Employees</h2>
            <p class="mt-1 text-sm text-ink-500">Manage team accounts and roles.</p>
          </div>
          <button data-action="new-employee" class="btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold text-white">Add Employee</button>
        </div>
        <div class="mt-5">${renderEmployeeTable(state.employees, { sortByDate: state.empSortByDate })}</div>
      </section>
    </div>
  `;
}

function assignPage(preselectedUuid = '') {
  return renderAssignPage(state.employees, state.tickets, preselectedUuid);
}

function allTicketsPage() {
  const q = (state.ticketSearch || '').toLowerCase();
  const employees = state.employees.filter(e => e.role !== 'admin');
  const uniqueCategories = [...new Set(state.tickets.map(t => t.category).filter(Boolean))];

  let filtered = state.tickets.filter(t => {
    if (q && ![t.title, t.category, t.status, t.priority].join(' ').toLowerCase().includes(q)) return false;
    if (state.ticketFilterEmployee && t.employee_uuid !== state.ticketFilterEmployee) return false;
    if (state.ticketFilterCategory && t.category !== state.ticketFilterCategory) return false;
    if (state.ticketFilterPriority && t.priority !== state.ticketFilterPriority) return false;
    if (state.ticketFilterStatus   && t.status   !== state.ticketFilterStatus)   return false;
    if (state.ticketFilterPlanned  && t.planned_date !== state.ticketFilterPlanned) return false;
    return true;
  });

  const hasFilters = q || state.ticketFilterEmployee || state.ticketFilterCategory ||
    state.ticketFilterPriority || state.ticketFilterStatus || state.ticketFilterPlanned;

  return `
    <div class="space-y-5">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <div class="flex flex-col gap-3">
          <div class="flex flex-wrap items-center gap-2">
            <div class="relative flex-1 min-w-[160px] max-w-xs">
              <i data-lucide="search" class="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"></i>
              <input class="control w-full pl-9 pr-3 py-2 text-sm" data-field="ticketSearch" placeholder="Search…" value="${escapeHtml(state.ticketSearch || '')}" />
            </div>
            <select data-field="ticketFilterEmployee" class="control py-2 px-3 text-sm">
              <option value="">All employees</option>
              ${employees.map(e => `<option value="${escapeHtml(e.uuid)}" ${state.ticketFilterEmployee === e.uuid ? 'selected' : ''}>${escapeHtml(e.employee_name)}</option>`).join('')}
            </select>
            <select data-field="ticketFilterCategory" class="control py-2 px-3 text-sm">
              <option value="">All categories</option>
              ${uniqueCategories.map(c => `<option value="${escapeHtml(c)}" ${state.ticketFilterCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
            </select>
            <select data-field="ticketFilterPriority" class="control py-2 px-3 text-sm">
              <option value="">All priorities</option>
              ${['Low','Medium','High','Critical'].map(p => `<option value="${p}" ${state.ticketFilterPriority === p ? 'selected' : ''}>${p}</option>`).join('')}
            </select>
            <select data-field="ticketFilterStatus" class="control py-2 px-3 text-sm">
              <option value="">All statuses</option>
              ${['Planned','Working','Paused','Completed','Archived'].map(s => `<option value="${s}" ${state.ticketFilterStatus === s ? 'selected' : ''}>${s}</option>`).join('')}
            </select>
            <input type="date" data-field="ticketFilterPlanned" value="${escapeHtml(state.ticketFilterPlanned || '')}" class="control py-2 px-3 text-sm" title="Filter by planned date" />
            <select data-field="ticketSortBy" class="control py-2 px-3 text-sm">
              <option value="assigned-desc" ${state.ticketSortBy === 'assigned-desc' ? 'selected' : ''}>Assigned: Newest</option>
              <option value="assigned-asc"  ${state.ticketSortBy === 'assigned-asc'  ? 'selected' : ''}>Assigned: Oldest</option>
              <option value="planned-asc"   ${state.ticketSortBy === 'planned-asc'   ? 'selected' : ''}>Planned: Soonest</option>
              <option value="planned-desc"  ${state.ticketSortBy === 'planned-desc'  ? 'selected' : ''}>Planned: Latest</option>
            </select>
            ${hasFilters ? `<button data-action="clear-ticket-filters" class="control px-3 py-2 text-xs font-semibold text-rose-600 border-rose-200 hover:bg-rose-50">Clear</button>` : ''}
          </div>
          <p class="text-xs text-ink-400">${filtered.length} ticket${filtered.length !== 1 ? 's' : ''} shown</p>
        </div>
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        ${renderAllTicketsTable(filtered, state.employees, state.ticketSortBy)}
      </section>
    </div>
  `;
}

function analyticsPage() {
  const adminAnalytics = buildAdminAnalytics(state.employees, state.tickets);
  state._adminAnalytics = adminAnalytics;
  return renderAdminAnalyticsPage(adminAnalytics);
}

function recordsPage() {
  return renderRecordsPage(state.adminNotes);
}

function settingsPage() {
  const profile = state.profile || state.session || {};
  const s = state.settings;
  return `
    <div class="space-y-5">
      <div class="grid gap-5 xl:grid-cols-2">
        <!-- Admin Profile -->
        <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Admin Profile</h2>
          <p class="mt-1 text-sm text-ink-500">Update your admin account name and password.</p>
          <form id="admin-profile-form" class="mt-5 space-y-4">
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Full Name</label>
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
            <div class="flex items-center gap-3 rounded-2xl border border-amber-100 bg-amber-50/60 px-4 py-3">
              <i data-lucide="shield" class="h-4 w-4 flex-shrink-0 text-amber-600"></i>
              <span class="text-xs font-semibold text-amber-700">Admin account — changes apply to your login credentials.</span>
            </div>
            <button class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Profile</button>
          </form>
        </section>

        <!-- Team Preferences -->
        <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Team Preferences</h2>
          <p class="mt-1 text-sm text-ink-500">These settings affect analytics calculations and ticket defaults across the admin panel.</p>
          <form id="admin-settings-form" class="mt-5 space-y-4">
            <div class="grid gap-4 md:grid-cols-2">
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Workday Target (minutes)</label>
                <input name="workdayTargetMinutes" type="number" min="1" class="control w-full px-4 py-3" value="${Number(s.workdayTargetMinutes || 480)}" />
              </div>
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Week Starts On</label>
                <select name="weekStartsOn" class="control w-full px-4 py-3">
                  <option value="0" ${Number(s.weekStartsOn) === 0 ? 'selected' : ''}>Sunday</option>
                  <option value="1" ${Number(s.weekStartsOn) === 1 ? 'selected' : ''}>Monday</option>
                </select>
              </div>
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Default Priority</label>
                <select name="defaultPriority" class="control w-full px-4 py-3">
                  ${['Low','Medium','High','Critical'].map(p => `<option value="${p}" ${s.defaultPriority === p ? 'selected' : ''}>${p}</option>`).join('')}
                </select>
              </div>
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Default Category</label>
                <select name="defaultCategory" class="control w-full px-4 py-3">
                  ${['General','Development','Testing','Design','Documentation','Support','Meeting','Research','Maintenance'].map(c => `<option value="${escapeHtml(c)}" ${s.defaultCategory === c ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
                </select>
              </div>
            </div>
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

      <!-- Local Data Overview -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Local Data Overview</h2>
        <p class="mt-1 text-sm text-ink-500">What is currently stored in IndexedDB on this browser.</p>
        <div class="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          ${[
            { label: 'Employees', value: state.employees.length, icon: 'users' },
            { label: 'Tickets', value: state.tickets.length, icon: 'ticket' },
            { label: 'Journal Entries', value: state.journalEntries.length, icon: 'notebook-text' },
            { label: 'Presence Entries', value: state.presence.length, icon: 'activity' }
          ].map(card => `
            <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
              <div class="flex items-center justify-between gap-3">
                <div class="text-xs font-semibold uppercase tracking-wide text-ink-500">${escapeHtml(card.label)}</div>
                <i data-lucide="${card.icon}" class="h-4 w-4 text-teal-600"></i>
              </div>
              <div class="mt-2 text-2xl font-bold text-ink-900">${card.value}</div>
            </div>
          `).join('')}
        </div>
      </section>
    </div>
  `;
}

async function saveEmployeeLocal(employee) {
  const normalized = {
    uuid: employee.uuid,
    employee_name: employee.employee_name || '',
    username: employee.username || '',
    password: employee.password || '',
    role: employee.role || 'employee',
    created_at: employee.created_at || new Date().toISOString(),
    _dirty: employee._dirty !== undefined ? employee._dirty : false,
    _new: employee._new !== undefined ? employee._new : false
  };
  await put(STORES.employees, normalized);
  state.employees = state.employees.some((item) => String(item.uuid) === String(normalized.uuid))
    ? state.employees.map((item) => String(item.uuid) === String(normalized.uuid) ? normalized : item)
    : [...state.employees, normalized];
  return normalized;
}

async function saveTicketLocal(ticket) {
  const normalized = {
    ...ticket,
    _dirty: ticket._dirty !== undefined ? ticket._dirty : false,
    _new: ticket._new !== undefined ? ticket._new : false,
    _deleted: ticket._deleted !== undefined ? ticket._deleted : false
  };
  await put(STORES.tickets, normalized);
  state.tickets = state.tickets.some((item) => String(item.id) === String(normalized.id))
    ? state.tickets.map((item) => String(item.id) === String(normalized.id) ? normalized : item)
    : [...state.tickets, normalized];
  return normalized;
}

async function handleAdminProfileSave(form) {
  const fd = new FormData(form);
  const employeeName = (fd.get('employee_name') || '').trim();
  const username = (fd.get('username') || '').trim();
  const password = fd.get('password') || '';
  const confirmPassword = fd.get('confirm_password') || '';
  if (!employeeName || !username) { toast('Name and username are required.', 'warning'); return; }
  if (password && password !== confirmPassword) { toast('Passwords do not match.', 'warning'); return; }
  const existing = state.employees.find(e => e.uuid === state.session.uuid);
  if (!existing) { toast('Admin account not found in local DB.', 'danger'); return; }
  const updated = { ...existing, employee_name: employeeName, username: username.toLowerCase(), _dirty: true };
  if (password) updated.password = password;
  await saveEmployeeLocal(updated);
  const sess = JSON.parse(sessionStorage.getItem('ewt-session') || '{}');
  sess.employee_name = employeeName;
  sessionStorage.setItem('ewt-session', JSON.stringify(sess));
  state.session = sess;
  await refreshAdminData();
  toast('Profile saved.', 'success');
  syncNow({ emitEvent: false }).catch(() => {});
}

async function handleAdminSettingsSave(form) {
  const fd = new FormData(form);
  state.settings = {
    ...state.settings,
    workdayTargetMinutes: Number(fd.get('workdayTargetMinutes') || 480),
    weekStartsOn: Number(fd.get('weekStartsOn') || 1),
    defaultPriority: fd.get('defaultPriority') || 'Medium',
    defaultCategory: fd.get('defaultCategory') || 'General'
  };
  await upsertSettings({ ...state.settings, _dirty: true });
  await refreshAdminData();
  toast('Preferences saved.', 'success');
}

function pageContent() {
  switch (state.route) {
    case 'employees':   return { html: employeesPage(),   subtitle: 'Manage team accounts and roles.' };
    case 'assign':      return { html: assignPage(state.assignPreselect || ''), subtitle: 'Create and assign a ticket to a team member.' };
    case 'all-tickets': return { html: allTicketsPage(),  subtitle: 'Full team ticket visibility.' };
    case 'analytics':   return { html: analyticsPage(),   subtitle: 'Cross-team productivity overview.' };
    case 'records':     return { html: recordsPage(),    subtitle: 'Store anything here.' };
    case 'settings':    return { html: settingsPage(),    subtitle: 'Admin profile and app settings.' };
    default:            return { html: dashboardPage(),   subtitle: 'Team KPIs and workload overview.' };
  }
}

function mountAdminCharts() {
  if (state.route !== 'analytics' || !state._adminAnalytics) return;
  destroyAllCharts();
  const { charts } = state._adminAnalytics;
  const specs = {
    'admin-daily-completions': {
      type: 'bar', labels: charts.dailyTeamCompletion.labels, data: charts.dailyTeamCompletion.values,
      color: '#0f766e', options: { plugins: { legend: { display: false } } }
    },
    'admin-daily-hours': {
      type: 'bar', labels: charts.dailyTeamHours.labels, data: charts.dailyTeamHours.values,
      color: '#2563eb', options: { plugins: { legend: { display: false } } }
    },
    'admin-monthly-completions': {
      type: 'line', labels: charts.monthlyCompletion.labels, data: charts.monthlyCompletion.values,
      color: '#0f766e', options: { plugins: { legend: { display: false } } }
    },
    'admin-monthly-hours': {
      type: 'line', labels: charts.monthlyHours.labels, data: charts.monthlyHours.values,
      color: '#7c3aed', options: { plugins: { legend: { display: false } } }
    },
    'admin-emp-completion-rate': {
      type: 'bar', labels: charts.empCompletionRate.labels, data: charts.empCompletionRate.values,
      color: '#0f766e', options: { plugins: { legend: { display: false } }, scales: { y: { min: 0, max: 100 } } }
    },
    'admin-emp-hours': {
      type: 'bar', labels: charts.empHours.labels, data: charts.empHours.values,
      color: '#2563eb', options: { plugins: { legend: { display: false } } }
    },
    'admin-emp-ticket-stack': {
      type: 'bar',
      labels: charts.empTicketStack.labels,
      datasets: [
        { label: 'Completed', data: charts.empTicketStack.completed, backgroundColor: '#0f766e' },
        { label: 'Pending', data: charts.empTicketStack.pending, backgroundColor: '#e2e8f0' }
      ],
      options: { plugins: { legend: { display: true } }, scales: { x: { stacked: true }, y: { stacked: true, beginAtZero: true } } }
    },
    'admin-emp-avg-duration': {
      type: 'bar', labels: charts.empAvgDuration.labels, data: charts.empAvgDuration.values,
      color: '#f59e0b', options: { plugins: { legend: { display: false } } }
    },
    'admin-status-distribution': {
      type: 'doughnut', labels: charts.statusDistribution.labels, data: charts.statusDistribution.values
    },
    'admin-ticket-aging': {
      type: 'bar', labels: charts.ticketAging.labels, data: charts.ticketAging.values,
      color: '#ef4444', options: { plugins: { legend: { display: false } } }
    },
    'admin-category-dist': {
      type: 'pie', labels: charts.categoryDistribution.labels, data: charts.categoryDistribution.values
    },
    'admin-priority-dist': {
      type: 'pie', labels: charts.priorityDistribution.labels, data: charts.priorityDistribution.values
    },
    'admin-prod-score': {
      type: 'line',
      labels: charts.prodScoreLines.labels,
      datasets: charts.prodScoreLines.datasets.map((ds, i) => ({
        label: ds.label,
        data: ds.data,
        fill: false,
        tension: 0.35,
        pointRadius: 2,
        pointHoverRadius: 5
      })),
      options: {
        plugins: { legend: { display: true } },
        scales: { y: { beginAtZero: true } }
      }
    }
  };
  renderCharts(specs);
}

function renderApp() {
  state.route = currentRoute();
  const { html, subtitle } = pageContent();
  root.innerHTML = renderAdminShell({ activeRoute: state.route, content: html, user: state.session, subtitle });
  window.lucide?.createIcons?.();
  mountAdminCharts();
}

// Event handlers

async function handleClick(event) {
  const node = event.target.closest('[data-action]');
  if (!node) return;
  const { action, uuid, name } = node.dataset;

  if (action === 'new-record') {
    openModal(renderModal({ title: 'Add Record', body: renderRecordModal(), footer: `
      <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
      <button data-action="save-record" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save</button>
    ` }));
    return;
  }

  if (action === 'edit-record') {
    const note = state.adminNotes.find(n => n.id === node.dataset.id);
    if (!note) return;
    openModal(renderModal({ title: 'Edit Record', body: renderRecordModal(note), footer: `
      <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
      <button data-action="save-record" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Changes</button>
    ` }));
    return;
  }

  if (action === 'save-record') {
    const form = document.getElementById('record-form');
    if (!form) return;
    const fd = new FormData(form);
    const existingId = form.getAttribute('data-id');
    const title = (fd.get('title') || '').trim();
    if (!title) { toast('Title is required.', 'warning'); return; }
    const now = new Date().toISOString();
    const note = {
      id: existingId || uid(),
      title,
      description: (fd.get('description') || '').trim(),
      created_at: existingId ? (state.adminNotes.find(n => n.id === existingId)?.created_at || now) : now,
      updated_at: now,
      _dirty: true,
      _new: !existingId
    };
    put(STORES.adminNotes, note)
      .then(async () => {
        state.adminNotes = state.adminNotes.some(n => n.id === note.id)
          ? state.adminNotes.map(n => n.id === note.id ? note : n)
          : [...state.adminNotes, note];
        closeModal();
        renderApp();
        toast(existingId ? 'Record updated.' : 'Record saved.', 'success');
        syncNow({ emitEvent: false }).catch(() => {});
      })
      .catch(err => toast(err.message || 'Failed to save record.', 'danger'));
    return;
  }

  if (action === 'delete-record') {
    const { id, title } = node.dataset;
    if (!confirm(`Delete "${title || 'this record'}"?`)) return;
    const existing = state.adminNotes.find(n => n.id === id);
    if (!existing) return;
    put(STORES.adminNotes, { ...existing, _dirty: true, _deleted: true })
      .then(async () => {
        state.adminNotes = state.adminNotes.filter(n => n.id !== id);
        renderApp();
        toast('Record deleted.', 'success');
        syncNow({ emitEvent: false }).catch(() => {});
      })
      .catch(err => toast(err.message || 'Failed to delete record.', 'danger'));
    return;
  }

  if (action === 'edit-ticket') {
    const ticket = state.tickets.find(t => t.id === node.dataset.id);
    if (!ticket) return;
    openModal(renderModal({ title: 'Edit Ticket', body: renderEditTicketModal(ticket, state.employees, state.tickets), footer: `
      <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
      <button data-action="save-edit-ticket" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Changes</button>
    ` }));
    return;
  }

  if (action === 'save-edit-ticket') {
    const form = document.getElementById('edit-ticket-form');
    if (!form) return;
    const fd = new FormData(form);
    const ticketId = form.getAttribute('data-id');
    const existing = state.tickets.find(t => t.id === ticketId);
    if (!existing) return;
    const updated = {
      ...existing,
      employee_uuid: fd.get('employee_uuid'),
      title: normalizeText(fd.get('title')),
      description: normalizeText(fd.get('description')),
      category: fd.get('category') || 'General',
      priority: fd.get('priority') || 'Medium',
      planned_date: fd.get('planned_date'),
      updated_timestamp: Date.now(),
      _dirty: true
    };
    if (!updated.title || !updated.employee_uuid) { toast('Employee and title are required.', 'warning'); return; }
    saveTicketLocal(updated)
      .then(async () => { closeModal(); await refreshAdminData(); toast('Ticket updated.', 'success'); })
      .catch(err => toast(err.message || 'Failed to update ticket.', 'danger'));
    return;
  }

  if (action === 'delete-ticket') {
    const { id, title } = node.dataset;
    if (!confirm(`Delete "${title}"? This cannot be undone.`)) return;
    const existing = state.tickets.find(t => t.id === id);
    if (!existing) return;
    saveTicketLocal({ ...existing, _dirty: true, _deleted: true })
      .then(async () => { await refreshAdminData(); toast('Ticket deleted.', 'success'); })
      .catch(err => toast(err.message || 'Failed to delete ticket.', 'danger'));
    return;
  }

  if (action === 'clear-ticket-filters') {
    state.ticketSearch = ''; state.ticketFilterEmployee = ''; state.ticketFilterCategory = '';
    state.ticketFilterPriority = ''; state.ticketFilterStatus = ''; state.ticketFilterPlanned = '';
    state.ticketSortBy = 'assigned-desc';
    renderApp(); return;
  }

  if (action === 'toggle-emp-sort') { state.empSortByDate = !state.empSortByDate; renderApp(); return; }

  if (action === 'clear-emp-filter') { state.empDateFrom = ''; state.empDateTo = ''; renderApp(); return; }

  if (action === 'close-modal') { closeModal(); return; }

  if (action === 'logout') {
    sessionStorage.removeItem('ewt-session');
    location.replace('./login.html');
    return;
  }
  if (action === 'sync-now') {
    try {
      await syncNow({ emitEvent: false });
      await refreshAdminData();
      toast('Synced with Google Sheets.', 'success');
    } catch (error) {
      toast(error.message || 'Unable to sync now.', 'danger');
    }
    return;
  }

  if (action === 'new-employee') {
    openModal(renderModal({ title: 'Add Employee', body: renderEmployeeModal(), footer: `
      <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
      <button data-action="save-employee" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Create Employee</button>
    ` }));
    return;
  }

  if (action === 'edit-employee') {
    const emp = state.employees.find(e => e.uuid === uuid);
    if (!emp) return;
    openModal(renderModal({ title: 'Edit Employee', body: renderEmployeeModal(emp), footer: `
      <button data-action="delete-employee" data-uuid="${escapeHtml(emp.uuid)}" class="control mr-auto px-4 py-3 text-sm font-semibold text-rose-600 border-rose-200 hover:bg-rose-50">Delete</button>
      <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
      <button data-action="save-employee" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Changes</button>
    ` }));
    return;
  }

  if (action === 'delete-employee') {
    const empUuid = node.dataset.uuid;
    const emp = state.employees.find(e => e.uuid === empUuid);
    if (!emp) return;
    if (!confirm(`Delete "${emp.employee_name}"? This will permanently remove the employee and cannot be undone.`)) return;
    put(STORES.employees, { ...emp, _dirty: true, _deleted: true })
      .then(async () => {
        state.employees = state.employees.filter(e => e.uuid !== empUuid);
        closeModal();
        await refreshAdminData();
        toast('Employee deleted.', 'success');
        syncNow({ emitEvent: false }).catch(() => {});
      })
      .catch(err => toast(err.message || 'Failed to delete employee.', 'danger'));
    return;
  }

  if (action === 'save-employee') {
    const form = document.getElementById('employee-form');
    if (!form) return;
    const fd = new FormData(form);
    const empUuid = form.getAttribute('data-uuid');
    const payload = {
      employee_name: normalizeText(fd.get('employee_name')),
      username: normalizeText(fd.get('username')),
      password: fd.get('password') || '',
      role: fd.get('role') || 'employee'
    };
    if (!payload.employee_name || !payload.username) { toast('Name and username are required.', 'warning'); return; }
    const isNew = !empUuid;
    const employee = {
      ...payload,
      uuid: empUuid || uid(),
      created_at: isNew ? new Date().toISOString() : undefined,
      _dirty: true,
      _new: isNew
    };
    if (!isNew) {
      const existing = state.employees.find(e => e.uuid === empUuid);
      if (existing) employee.created_at = existing.created_at;
    }
    saveEmployeeLocal(employee)
      .then(async () => {
        closeModal();

        await refreshAdminData();
        toast(isNew ? 'Employee created.' : 'Employee updated.', 'success');
      })
      .catch(err => toast(err.message || 'Failed to save employee.', 'danger'));
    return;
  }

  if (action === 'assign-to-employee') {
    state.assignPreselect = uuid || '';
    location.hash = '#assign';
    return;
  }

  if (action === 'save-assign') {
    const form = document.getElementById('assign-form');
    if (!form) return;
    const fd = new FormData(form);
    const empUuid = (fd.get('employee_uuid') || '').trim();
    const payload = {
      employee_uuid: empUuid,
      title: normalizeText(fd.get('title')),
      description: normalizeText(fd.get('description')),
      category: fd.get('category') || 'General',
      priority: fd.get('priority') || 'Medium',
      planned_date: fd.get('planned_date') || tomorrowISO(),
      assigned_by: state.session?.uuid
    };
    if (!payload.employee_uuid) { toast('Please select an employee first.', 'warning'); return; }
    if (!payload.title) { toast('Title is required.', 'warning'); return; }
    const ticket = {
      ...payload,
      id: uid(),
      status: 'Planned',
      created_date: todayISO(),
      created_timestamp: Date.now(),
      updated_timestamp: Date.now(),
      sessions: [],
      subtasks: [],
      total_working_minutes: 0,
      total_working_seconds: 0,
      _dirty: true,
      _new: true
    };
    saveTicketLocal(ticket)
      .then(async () => {
        state.assignPreselect = '';
        await refreshAdminData();
        toast('Ticket assigned.', 'success');
        syncNow({ emitEvent: false }).catch(() => {});
      })
      .catch(err => toast(err.message || 'Failed to assign ticket.', 'danger'));
    return;
  }
}

function handleInput(event) {
  const node = event.target.closest('[data-field]');
  if (!node) return;
  const field = node.dataset.field;
  const ticketFields = ['ticketSearch','ticketFilterEmployee','ticketFilterCategory','ticketFilterPriority','ticketFilterStatus','ticketFilterPlanned','ticketSortBy'];
  if (ticketFields.includes(field)) { state[field] = node.value; renderApp(); }
}

function handleChange(event) {
  const input = event.target;
  if (!(input instanceof HTMLInputElement)) return;
  if (input.name !== 'employee_uuid') return;
  const picker = input.closest('[data-employee-picker]');
  if (!picker) return;
  const label = picker.querySelector('[data-employee-picker-label]');
  if (label) label.textContent = input.dataset.display || 'Select employee';
  const details = picker.querySelector('details');
  if (details) details.open = false;
}

function handleSubmit(event) {
  if (event.target.id === 'admin-profile-form') {
    event.preventDefault();
    handleAdminProfileSave(event.target).catch(err => toast(err.message || 'Failed to save profile.', 'danger'));
  } else if (event.target.id === 'admin-settings-form') {
    event.preventDefault();
    handleAdminSettingsSave(event.target).catch(err => toast(err.message || 'Failed to save preferences.', 'danger'));
  }
}

function bindEvents() {
  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  document.addEventListener('change', handleChange);
  document.addEventListener('submit', handleSubmit);
  window.addEventListener('hashchange', () => {
    if (!state.session) return;
    refreshAdminData().catch(() => renderApp());
  });
}

async function init() {
  const sess = getSession();
  if (!sess || !sess.uuid || sess.role !== 'admin') {
    location.replace('./login.html');
    return;
  }
  state.session = sess;
  // Render shell immediately so the page is never blank
  bindEvents();
  await syncNow({ emitEvent: false }).catch(() => {});
  await refreshAdminData();
  startAutoSync();
}

init().catch(err => {
  console.error('Admin init error:', err);
  if (root) root.innerHTML = `<div class="min-h-screen grid place-items-center p-8 text-center"><div class="glass-strong rounded-[2rem] p-8 max-w-xl"><h1 class="text-2xl font-semibold text-ink-900">Admin panel failed to load</h1><p class="mt-3 text-sm text-ink-600">${escapeHtml(err.message || 'Unexpected error')}</p></div></div>`;
});




