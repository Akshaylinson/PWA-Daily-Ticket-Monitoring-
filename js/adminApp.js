import { ADMIN_ROUTES, renderAdminShell, renderEmployeeTable, renderEmployeeModal, renderAssignModal, renderAllTicketsTable, renderTeamKPIs, renderWorkloadChart } from './adminUi.js';
import { renderModal, renderToast, statusPill } from './ui.js';
import { escapeHtml, normalizeText, todayISO, tomorrowISO } from './utils.js';
import { apiGetEmployees, apiCreateEmployee, apiUpdateEmployee, apiGetAllTickets, apiAssignTicket, apiGetTeamAnalytics } from './api.js';

async function fetchEmployees() {
  try { return (await apiGetEmployees()).employees || []; } catch { return []; }
}

async function fetchAllTickets() {
  try { return (await apiGetAllTickets()).tickets || []; } catch { return []; }
}

async function fetchTeamAnalytics() {
  try { return (await apiGetTeamAnalytics()).analytics || {}; } catch { return {}; }
}

const root = document.getElementById('app');

const state = {
  session: null,
  employees: [],
  tickets: [],
  analytics: {},
  route: 'dashboard',
  modal: null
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
  const [employees, tickets, analytics] = await Promise.all([
    fetchEmployees().catch(() => []),
    fetchAllTickets().catch(() => []),
    fetchTeamAnalytics().catch(() => ({}))
  ]);
  state.employees = employees;
  state.tickets   = tickets;
  state.analytics = analytics;
}

// ── Pages ─────────────────────────────────────────────────────────────────────

function dashboardPage() {
  return `
    <div class="space-y-5">
      ${renderTeamKPIs({ ...state.analytics, totalEmployees: state.employees.length })}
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
        <div class="mt-5">${renderEmployeeTable(state.employees)}</div>
      </section>
    </div>
  `;
}

function assignPage(preselectedUuid = '') {
  return `
    <div class="space-y-5">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Assign Ticket</h2>
        <p class="mt-1 text-sm text-ink-500">Create a ticket and assign it to a team member.</p>
        <div class="mt-5 max-w-2xl">
          ${renderAssignModal(state.employees, preselectedUuid)}
          <div class="mt-5 flex gap-3">
            <button data-action="save-assign" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Assign Ticket</button>
          </div>
        </div>
      </section>
    </div>
  `;
}

function allTicketsPage() {
  const [search, setSearch] = [state.ticketSearch || '', (v) => { state.ticketSearch = v; }];
  const filtered = state.tickets.filter(t => {
    if (!state.ticketSearch) return true;
    return [t.title, t.category, t.status, t.priority].join(' ').toLowerCase().includes(state.ticketSearch.toLowerCase());
  });
  return `
    <div class="space-y-5">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6 space-y-4">
        <div>
          <h2 class="text-xl font-semibold text-ink-900">All Tickets</h2>
          <p class="mt-1 text-sm text-ink-500">Full team ticket view.</p>
        </div>
        <div class="relative">
          <i data-lucide="search" class="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"></i>
          <input class="control w-full pl-10 pr-4 py-2.5 text-sm" data-field="ticketSearch" placeholder="Search tickets…" value="${escapeHtml(state.ticketSearch || '')}" />
        </div>
      </section>
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        ${renderAllTicketsTable(filtered, state.employees)}
      </section>
    </div>
  `;
}

function analyticsPage() {
  return `
    <div class="space-y-5">
      ${renderTeamKPIs({ ...state.analytics, totalEmployees: state.employees.length })}
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Workload per Employee</h2>
        <div class="mt-5">${renderWorkloadChart(state.employees, state.tickets)}</div>
      </section>
    </div>
  `;
}

function settingsPage() {
  const profile = state.session || {};
  return `
    <div class="max-w-xl">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Admin Profile</h2>
        <p class="mt-1 text-sm text-ink-500">Your admin account details.</p>
        <div class="mt-5 space-y-3">
          <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
            <div class="text-xs font-semibold uppercase tracking-wide text-ink-500">Name</div>
            <div class="mt-1 font-semibold text-ink-900">${escapeHtml(profile.employee_name || '—')}</div>
          </div>
          <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
            <div class="text-xs font-semibold uppercase tracking-wide text-ink-500">Role</div>
            <div class="mt-1 font-semibold text-amber-700">Admin</div>
          </div>
        </div>
      </section>
    </div>
  `;
}

function pageContent() {
  switch (state.route) {
    case 'employees':   return { html: employeesPage(),   subtitle: 'Manage team accounts and roles.' };
    case 'assign':      return { html: assignPage(state.assignPreselect || ''), subtitle: 'Create and assign a ticket to a team member.' };
    case 'all-tickets': return { html: allTicketsPage(),  subtitle: 'Full team ticket visibility.' };
    case 'analytics':   return { html: analyticsPage(),   subtitle: 'Cross-team productivity overview.' };
    case 'settings':    return { html: settingsPage(),    subtitle: 'Admin profile and app settings.' };
    default:            return { html: dashboardPage(),   subtitle: 'Team KPIs and workload overview.' };
  }
}

function renderApp() {
  state.route = currentRoute();
  const { html, subtitle } = pageContent();
  root.innerHTML = renderAdminShell({ activeRoute: state.route, content: html, user: state.session, subtitle });
  window.lucide?.createIcons?.();
}

// Event handlers

function handleClick(event) {
  const node = event.target.closest('[data-action]');
  if (!node) return;
  const { action, uuid, name } = node.dataset;

  if (action === 'close-modal') { closeModal(); return; }

  if (action === 'logout') {
    sessionStorage.removeItem('ewt-session');
    location.replace('./login.html');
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
      <button data-action="close-modal" class="control px-4 py-3 text-sm font-semibold">Cancel</button>
      <button data-action="save-employee" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white">Save Changes</button>
    ` }));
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
    const apiCall = empUuid ? apiUpdateEmployee({ ...payload, uuid: empUuid }) : apiCreateEmployee(payload);
    apiCall
      .then((res) => {
        const employee = res?.employee || res;
        if (employee?.uuid) {
          state.employees = empUuid
            ? state.employees.map((item) => String(item.uuid) === String(employee.uuid) ? employee : item)
            : [...state.employees, employee];
        }
        closeModal();
        renderApp();
        toast(empUuid ? 'Employee updated.' : 'Employee created.', 'success');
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
    const payload = {
      employee_uuid: fd.get('employee_uuid'),
      title: normalizeText(fd.get('title')),
      description: normalizeText(fd.get('description')),
      category: fd.get('category') || 'General',
      priority: fd.get('priority') || 'Medium',
      planned_date: fd.get('planned_date') || tomorrowISO(),
      assigned_by: state.session?.uuid
    };
    if (!payload.employee_uuid || !payload.title) { toast('Employee and title are required.', 'warning'); return; }
    apiAssignTicket(payload)
      .then((res) => {
        const ticket = res?.ticket || res;
        if (ticket?.id) {
          state.tickets = [...state.tickets, ticket];
        }
        closeModal();
        renderApp();
        toast('Ticket assigned.', 'success');
      })
      .catch(err => toast(err.message || 'Failed to assign ticket.', 'danger'));
    return;
  }
}

function handleInput(event) {
  const node = event.target.closest('[data-field]');
  if (!node) return;
  const field = node.dataset.field;
  if (field === 'ticketSearch') {
    state.ticketSearch = node.value;
    renderApp();
  }
}

function bindEvents() {
  document.addEventListener('click', handleClick);
  document.addEventListener('input', handleInput);
  window.addEventListener('hashchange', () => renderApp());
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
  renderApp();
  await loadData();
  renderApp();
}

init().catch(err => {
  console.error('Admin init error:', err);
  if (root) root.innerHTML = `<div class="min-h-screen grid place-items-center p-8 text-center"><div class="glass-strong rounded-[2rem] p-8 max-w-xl"><h1 class="text-2xl font-semibold text-ink-900">Admin panel failed to load</h1><p class="mt-3 text-sm text-ink-600">${escapeHtml(err.message || 'Unexpected error')}</p></div></div>`;
});

