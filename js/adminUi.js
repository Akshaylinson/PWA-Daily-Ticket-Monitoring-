import { escapeHtml, formatDate, formatDateTime, formatMinutes, formatDurationClock } from './utils.js';
import { PRIORITIES, CATEGORIES } from './constants.js';
import { statusPill } from './ui.js';

export const ADMIN_ROUTES = [
  { key: 'dashboard',  label: 'Dashboard',   icon: 'layout-dashboard' },
  { key: 'employees',  label: 'Employees',   icon: 'users' },
  { key: 'assign',     label: 'Assign Ticket', icon: 'ticket-plus' },
  { key: 'all-tickets',label: 'All Tickets', icon: 'list' },
  { key: 'analytics',  label: 'Analytics',   icon: 'chart-column' },
  { key: 'records',    label: 'Records',     icon: 'file-text' },
  { key: 'settings',   label: 'Settings',    icon: 'settings' }
];

export function renderAdminShell({ activeRoute, content, user, subtitle = '' }) {
  return `
    <div class="min-h-screen">
      <div class="mx-auto max-w-[1760px] px-4 py-4 md:px-6 md:py-5">
        <div class="grid gap-4 lg:grid-cols-[256px_minmax(0,1fr)]">
          ${renderAdminSidebar(activeRoute, user)}
          <main class="min-w-0 flex flex-col gap-4">
            <header class="glass-strong rounded-2xl px-5 py-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div class="header-accent mb-2"></div>
                <div class="section-label">${escapeHtml(ADMIN_ROUTES.find(r => r.key === activeRoute)?.label || activeRoute)}</div>
                <h1 class="mt-1 text-xl font-bold tracking-tight text-ink-900">${escapeHtml(subtitle)}</h1>
              </div>
              <div class="flex flex-shrink-0 items-center gap-2">
                <div class="flex items-center gap-2 rounded-xl border border-amber-100 bg-amber-50/80 px-3 py-2">
                  <span class="flex h-6 w-6 items-center justify-center rounded-full bg-amber-100 text-xs font-bold text-amber-700">${escapeHtml((user?.employee_name || 'A')[0].toUpperCase())}</span>
                  <span class="text-xs font-semibold text-ink-700">${escapeHtml(user?.employee_name || 'Admin')}</span>
                  <span class="rounded-full bg-amber-100 px-1.5 py-0.5 text-[0.6rem] font-bold uppercase tracking-wide text-amber-700">Admin</span>
                </div>
                <button data-action="logout" class="control px-3 py-2 text-xs font-semibold text-ink-500 hover:text-rose-600 hover:border-rose-200">Sign out</button>
              </div>
            </header>
            <section id="page-content" class="fade-in">${content}</section>
          </main>
        </div>
      </div>
      <div id="modal-root"></div>
      <div id="toast-root" class="fixed bottom-5 right-5 z-[80] flex flex-col gap-2"></div>
    </div>
  `;
}

function renderAdminSidebar(activeRoute, user) {
  return `
    <aside class="flex h-[calc(100vh-2rem)] flex-col gap-3 md:sticky md:top-4 md:self-start overflow-hidden">
      <div class="glass-strong rounded-2xl p-4">
        <div class="flex items-center gap-3">
          <div class="brand-icon h-10 w-10 flex-shrink-0 grid place-items-center rounded-xl text-white" style="box-shadow:0 4px 12px rgba(15,118,110,0.22)">
            <i data-lucide="shield" class="h-5 w-5"></i>
          </div>
          <div class="min-w-0">
            <div class="text-[0.65rem] font-bold uppercase tracking-[0.24em] text-amber-700">Admin Panel</div>
            <div class="mt-0.5 truncate text-sm font-semibold text-ink-900">${escapeHtml(user?.employee_name || 'Admin')}</div>
          </div>
        </div>
      </div>
      <nav class="glass-strong flex min-h-0 flex-1 flex-col gap-1 rounded-2xl p-2">
        <div class="section-label px-3 pb-2 pt-2 shrink-0">Admin Menu</div>
        <div class="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-1 pb-2">
          <div class="flex flex-col gap-1">
            ${ADMIN_ROUTES.map((route) => `
              <a href="#${route.key}" class="sidebar-link ${route.key === activeRoute ? 'active' : ''} flex items-center gap-3 px-3 py-2.5 text-sm font-medium text-ink-600">
                <span class="flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg ${route.key === activeRoute ? 'nav-icon-active text-white' : 'bg-ink-100/80 text-ink-400'}">
                  <i data-lucide="${route.icon}" class="h-3.5 w-3.5"></i>
                </span>
                <span class="${route.key === activeRoute ? 'text-teal-700' : ''}">${escapeHtml(route.label)}</span>
              </a>
            `).join('')}
          </div>
        </div>
        <div class="mt-auto px-1 pb-1 pt-3 shrink-0">
          <div class="rounded-xl border border-amber-100 bg-amber-50/70 px-3 py-2.5">
            <div class="mb-1 flex items-center gap-2">
              <span class="h-1.5 w-1.5 rounded-full bg-amber-500 animate-pulse"></span>
              <span class="text-xs font-semibold text-amber-700">Admin mode</span>
            </div>
            <p class="text-[0.70rem] leading-relaxed text-amber-700/75">Full team visibility. Assign tickets and manage employees.</p>
          </div>
        </div>
      </nav>
    </aside>
  `;
}

export function renderEmployeeTable(employees, { sortByDate = false } = {}) {
  const admins = employees.filter(e => e.role === 'admin')
    .sort((a, b) => a.employee_name.localeCompare(b.employee_name));
  const others = employees.filter(e => e.role !== 'admin');
  const sortedOthers = sortByDate
    ? [...others].sort((a, b) => new Date(b.created_at) - new Date(a.created_at))
    : [...others].sort((a, b) => a.employee_name.localeCompare(b.employee_name));
  const list = [...admins, ...sortedOthers];

  if (!list.length) {
    return `<div class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-ink-50/50 px-6 py-12 text-center">
      <h3 class="text-sm font-semibold text-ink-800">No employees yet</h3>
      <p class="mt-1 text-xs text-ink-400">Create the first employee account.</p>
    </div>`;
  }

  const sortBar = `
    <div class="flex items-center gap-2 mb-5">
      <button data-action="toggle-emp-sort" class="control inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold ${sortByDate ? 'border-teal-400 text-teal-700 bg-teal-50' : ''}">
        <i data-lucide="calendar" class="h-3.5 w-3.5"></i>
        ${sortByDate ? 'Sorted by: Recently joined' : 'Sort by: Recently joined'}
      </button>
    </div>
  `;

  return sortBar + `
    <div class="overflow-auto rounded-xl border border-ink-100 bg-white/95 scrollbar-thin">
      <table class="min-w-full divide-y divide-ink-100/80 text-sm">
        <thead class="table-head">
          <tr class="text-left text-xs uppercase tracking-[0.2em] text-ink-500">
            <th class="px-4 py-4">Name</th>
            <th class="px-4 py-4">Username</th>
            <th class="px-4 py-4">Role</th>
            <th class="px-4 py-4">Joined</th>
            <th class="px-4 py-4">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${list.map((emp) => `
            <tr class="border-t border-ink-200/80 align-top ${emp.role === 'admin' ? 'bg-amber-50/40' : ''}">
              <td class="px-4 py-4 font-semibold text-ink-900">${escapeHtml(emp.employee_name)}</td>
              <td class="px-4 py-4 text-ink-600">${escapeHtml(emp.username)}</td>
              <td class="px-4 py-4">
                <span class="rounded-full px-2 py-0.5 text-xs font-bold uppercase ${emp.role === 'admin' ? 'bg-amber-50 text-amber-700 border border-amber-200' : 'bg-teal-50 text-teal-700 border border-teal-200'}">${escapeHtml(emp.role || 'employee')}</span>
              </td>
              <td class="px-4 py-4 text-ink-500">${escapeHtml(formatDate(emp.created_at))}</td>
              <td class="px-4 py-4">
                <div class="flex flex-wrap gap-2">
                  <button data-action="edit-employee" data-uuid="${escapeHtml(emp.uuid)}" class="control px-3 py-2 text-xs font-semibold">Edit</button>
                  <button data-action="assign-to-employee" data-uuid="${escapeHtml(emp.uuid)}" data-name="${escapeHtml(emp.employee_name)}" class="rounded-2xl bg-teal-600 px-3 py-2 text-xs font-semibold text-white">Assign Ticket</button>
                </div>
              </td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}

export function renderEmployeeModal(employee = null) {
  const v = employee || {};
  const isEdit = Boolean(employee);
  return `
    <form id="employee-form" data-uuid="${escapeHtml(v.uuid || '')}" class="space-y-4">
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Employee Name</label>
        <input name="employee_name" class="control w-full px-4 py-3" value="${escapeHtml(v.employee_name || '')}" required />
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Username</label>
        <input name="username" class="control w-full px-4 py-3" value="${escapeHtml(v.username || '')}" required />
      </div>
      ${!isEdit ? `
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Password</label>
          <input name="password" type="password" class="control w-full px-4 py-3" required />
        </div>
      ` : `
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">New Password <span class="text-ink-400 font-normal">(leave blank to keep)</span></label>
          <input name="password" type="password" class="control w-full px-4 py-3" placeholder="Leave blank to keep" />
        </div>
      `}
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Role</label>
        <input name="role" list="role-suggestions" class="control w-full px-4 py-3" value="${escapeHtml(v.role || 'employee')}" placeholder="e.g. employee, HR, CTO…" required />
        <datalist id="role-suggestions">
          <option value="employee"></option>
          <option value="admin"></option>
          <option value="HR"></option>
          <option value="Manager"></option>
          <option value="CTO"></option>
          <option value="CEO"></option>
          <option value="Designer"></option>
          <option value="Developer"></option>
        </datalist>
      </div>
    </form>
  `;
}

export function renderEditTicketModal(ticket, employees) {
  return `
    <form id="edit-ticket-form" data-id="${escapeHtml(ticket.id)}" class="space-y-4">
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Assign To</label>
        ${renderEmployeePicker(employees, ticket.employee_uuid, { compact: true })}
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Title</label>
        <input name="title" class="control w-full px-4 py-3" value="${escapeHtml(ticket.title || '')}" required />
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Description</label>
        <textarea name="description" class="control min-h-20 w-full px-4 py-3">${escapeHtml(ticket.description || '')}</textarea>
      </div>
      <div class="grid gap-4 md:grid-cols-3">
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Category</label>
          <select name="category" class="control w-full px-4 py-3">
            ${CATEGORIES.map(c => `<option value="${escapeHtml(c)}" ${c === ticket.category ? 'selected' : ''}>${escapeHtml(c)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Priority</label>
          <select name="priority" class="control w-full px-4 py-3">
            ${PRIORITIES.map(p => `<option value="${p}" ${p === ticket.priority ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Planned Date</label>
          <input name="planned_date" type="date" class="control w-full px-4 py-3" value="${escapeHtml(ticket.planned_date || '')}" required />
        </div>
      </div>
    </form>
  `;
}

function renderEmployeePicker(employees = [], selectedUuid = '', { compact = false } = {}) {
  const sortedEmployees = [...employees]
    .filter((emp) => emp.role !== 'admin')
    .sort((a, b) => a.employee_name.localeCompare(b.employee_name));
  const heightClass = compact ? 'max-h-[16rem]' : 'max-h-[18rem]';
  const selectedEmployee = sortedEmployees.find((emp) => String(emp.uuid) === String(selectedUuid));
  const summaryLabel = selectedEmployee
    ? `${selectedEmployee.employee_name}${selectedEmployee.username ? ` (${selectedEmployee.username})` : ''}`
    : 'Select employee';

  return `
    <div class="employee-picker relative" data-employee-picker>
      <details class="group relative">
        <summary class="list-none cursor-pointer rounded-2xl border border-ink-200 bg-white/90 px-4 py-3 shadow-sm transition hover:border-teal-200 hover:shadow-md [&::-webkit-details-marker]:hidden">
          <div class="flex items-center justify-between gap-3">
            <div class="min-w-0">
              <div class="text-[0.65rem] font-semibold uppercase tracking-[0.16em] text-ink-400">Select Employee</div>
              <div data-employee-picker-label class="mt-1 truncate text-sm font-semibold text-ink-900">${escapeHtml(summaryLabel)}</div>
            </div>
            <div class="flex items-center gap-2">
              <div class="rounded-full border border-teal-100 bg-teal-50 px-2 py-0.5 text-[0.65rem] font-semibold text-teal-700">${sortedEmployees.length} available</div>
              <i data-lucide="chevron-down" class="h-4 w-4 text-ink-400 transition-transform duration-200 group-open:rotate-180"></i>
            </div>
          </div>
        </summary>
        <div class="absolute left-0 right-0 top-full z-30 mt-2 rounded-2xl border border-ink-200 bg-white/95 p-2 shadow-lg">
          <div class="${heightClass} overflow-y-auto pr-1 scrollbar-thin">
            <div class="space-y-2">
              <label class="block">
                <input type="radio" name="employee_uuid" value="" data-display="Select employee" class="peer sr-only" ${!selectedUuid ? 'checked' : ''} required />
                <div class="flex cursor-pointer items-center gap-3 rounded-2xl border border-dashed border-ink-200 bg-ink-50/60 px-3 py-3 transition hover:border-teal-200 hover:bg-teal-50/50 peer-checked:border-teal-300 peer-checked:bg-teal-50">
                  <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-ink-400 shadow-sm">
                    <i data-lucide="user-round" class="h-4 w-4"></i>
                  </div>
                  <div class="min-w-0 flex-1">
                    <div class="text-sm font-semibold text-ink-900">Select employee</div>
                    <div class="text-xs text-ink-500">Choose a team member for this ticket</div>
                  </div>
                </div>
              </label>
              ${sortedEmployees.map((emp, index) => `
                <label class="block">
                  <input type="radio" name="employee_uuid" value="${escapeHtml(emp.uuid)}" data-display="${escapeHtml(emp.employee_name || 'Employee')}${emp.username ? ` (${escapeHtml(emp.username)})` : ''}" class="peer sr-only" ${emp.uuid === selectedUuid ? 'checked' : ''} />
                  <div class="flex cursor-pointer items-center gap-3 rounded-2xl border border-ink-200 bg-white/90 px-3 py-3 transition hover:-translate-y-[1px] hover:border-teal-200 hover:shadow-sm peer-checked:border-teal-300 peer-checked:bg-teal-50/80 peer-checked:shadow-sm">
                    <div class="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-teal-50 to-blue-50 text-sm font-bold text-teal-700 ring-1 ring-teal-100">
                      ${escapeHtml((emp.employee_name || 'E').trim().slice(0, 1).toUpperCase())}
                    </div>
                    <div class="min-w-0 flex-1">
                      <div class="flex items-center justify-between gap-2">
                        <div class="truncate text-sm font-semibold text-ink-900">${escapeHtml(emp.employee_name || 'Employee')}</div>
                        <span class="flex-shrink-0 rounded-full border border-ink-200 bg-ink-50 px-2 py-0.5 text-[0.65rem] font-semibold text-ink-500">#${String(index + 1).padStart(2, '0')}</span>
                      </div>
                      <div class="mt-0.5 truncate text-xs text-ink-500">${escapeHtml(emp.username || '')}</div>
                    </div>
                  </div>
                </label>
              `).join('')}
            </div>
          </div>
        </div>
      </details>
    </div>
  `;
}


export function renderAssignPage(employees = [], tickets = [], preselectedUuid = '') {
  const nonAdmins = employees.filter(e => e.role !== 'admin');
  const today = new Date().toISOString().slice(0, 10);
  const assignedToday = tickets.filter(t => new Date(Number(t.created_timestamp) || t.created_timestamp).toISOString().slice(0, 10) === today).length;
  const totalPending = tickets.filter(t => ['Planned','Working','Paused'].includes(t.status)).length;
  const empStats = [...nonAdmins]
    .sort((a, b) => a.employee_name.localeCompare(b.employee_name))
    .map(emp => {
    const et = tickets.filter(t => t.employee_uuid === emp.uuid);
    return { ...emp, active: et.filter(t => t.status === 'Working').length, pending: et.filter(t => t.status === 'Planned' || t.status === 'Paused').length, completed: et.filter(t => t.status === 'Completed').length, total: et.length };
  });
  const recent = [...tickets].sort((a, b) => (Number(b.created_timestamp)||0) - (Number(a.created_timestamp)||0)).slice(0, 6);
  const empMap = Object.fromEntries(employees.map(e => [e.uuid, e.employee_name]));
  const pColors = { Critical:'bg-rose-50 text-rose-700 border-rose-200', High:'bg-orange-50 text-orange-700 border-orange-200', Medium:'bg-amber-50 text-amber-700 border-amber-200', Low:'bg-sky-50 text-sky-700 border-sky-200' };
  return `
    <div class="space-y-5">
      <div class="grid gap-3 sm:grid-cols-3">
        ${[{label:'Available Employees',value:nonAdmins.length,icon:'users',color:'bg-teal-50 text-teal-600'},{label:'Assigned Today',value:assignedToday,icon:'ticket-plus',color:'bg-blue-50 text-blue-600'},{label:'Team Pending',value:totalPending,icon:'clock-4',color:'bg-amber-50 text-amber-600'}].map(k=>`
          <div class="kpi-card glass-strong rounded-2xl p-5 flex items-center gap-4">
            <div class="flex-shrink-0 rounded-xl p-3 ${k.color}"><i data-lucide="${k.icon}" class="h-5 w-5"></i></div>
            <div><div class="section-label">${escapeHtml(k.label)}</div><div class="kpi-value mt-1">${k.value}</div></div>
          </div>`).join('')}
      </div>
      <div class="grid gap-5 xl:grid-cols-[1fr_360px]">
        <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">New Assignment</h2>
          <p class="mt-1 mb-5 text-sm text-ink-500">Fill in the details and assign the ticket to a team member.</p>
          <form id="assign-form" class="space-y-4">
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Assign To</label>
              ${renderEmployeePicker(nonAdmins, preselectedUuid)}
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Title</label>
              <input name="title" class="control w-full px-4 py-3" placeholder="What needs to be done?" required />
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Description</label>
              <textarea name="description" class="control min-h-24 w-full px-4 py-3" placeholder="Optional details, context, or instructions…"></textarea>
            </div>
            <div class="grid gap-4 md:grid-cols-3">
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Category</label>
                <select name="category" class="control w-full px-4 py-3">${CATEGORIES.map(c=>`<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}</select>
              </div>
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Priority</label>
                <select name="priority" class="control w-full px-4 py-3">${PRIORITIES.map(p=>`<option value="${p}" ${p==='Medium'?'selected':''}>${p}</option>`).join('')}</select>
              </div>
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Planned Date</label>
                <input name="planned_date" type="date" class="control w-full px-4 py-3" required />
              </div>
            </div>
            <div class="pt-1 flex justify-end">
              <button data-action="save-assign" type="button" class="btn-primary rounded-2xl px-5 py-3 text-sm font-semibold text-white inline-flex items-center gap-2">
                <i data-lucide="ticket-plus" class="h-4 w-4"></i> Assign Ticket
              </button>
            </div>
          </form>
        </section>
        <div class="flex flex-col gap-5">
          <section class="glass-strong rounded-[1.9rem] p-5">
            <h3 class="section-label mb-4">Team Workload</h3>
            ${empStats.length ? `<div class="max-h-[19rem] space-y-2 overflow-y-auto pr-2 scrollbar-thin">${empStats.map(emp => {
              const pct = emp.total ? Math.round((emp.completed/emp.total)*100) : 0;
              return `<div class="rounded-xl border border-ink-100 bg-white/80 px-3 py-2.5">
                <div class="flex items-center justify-between gap-2">
                  <span class="text-sm font-semibold text-ink-900 truncate">${escapeHtml(emp.employee_name)}</span>
                  <span class="text-xs font-semibold text-teal-700 flex-shrink-0">${pct}%</span>
                </div>
                <div class="mt-1.5 h-1.5 overflow-hidden rounded-full bg-ink-100"><div class="h-full rounded-full bg-teal-500" style="width:${pct}%"></div></div>
                <div class="mt-1 flex gap-2 text-[0.65rem] text-ink-400"><span>${emp.active} active</span><span>·</span><span>${emp.pending} pending</span><span>·</span><span>${emp.completed} done</span></div>
              </div>`;
            }).join('')}</div>` : '<p class="text-sm text-ink-400">No employees yet.</p>'}
          </section>
          <section class="glass-strong rounded-[1.9rem] p-5">
            <h3 class="section-label mb-4">Recent Assignments</h3>
            ${recent.length ? `<div class="max-h-[19rem] space-y-2 overflow-y-auto pr-2 scrollbar-thin">${recent.map(t=>`
              <div class="rounded-xl border border-ink-100 bg-white/80 px-3 py-2.5">
                <div class="flex items-start justify-between gap-2">
                  <span class="text-sm font-semibold text-ink-900 truncate">${escapeHtml(t.title)}</span>
                  ${statusPill(t.status)}
                </div>
                <div class="mt-1 flex items-center gap-2 text-xs text-ink-400">
                  <span class="truncate">${escapeHtml(empMap[t.employee_uuid]||'—')}</span><span>·</span>
                  <span class="rounded-full border px-1.5 py-0.5 text-[0.65rem] font-semibold ${pColors[t.priority]||pColors.Medium}">${escapeHtml(t.priority||'Medium')}</span>
                </div>
              </div>`).join('')}</div>` : '<p class="text-sm text-ink-400">No tickets assigned yet.</p>'}
          </section>
        </div>
      </div>
    </div>
  `;
}

export function renderAssignModal(employees = [], preselectedUuid = '') {
  return `
    <form id="assign-form" class="space-y-4">
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Assign To</label>
        ${renderEmployeePicker(employees, preselectedUuid, { compact: true })}
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Title</label>
        <input name="title" class="control w-full px-4 py-3" required />
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Description</label>
        <textarea name="description" class="control min-h-24 w-full px-4 py-3"></textarea>
      </div>
      <div class="grid gap-4 md:grid-cols-3">
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Category</label>
          <select name="category" class="control w-full px-4 py-3">
            ${CATEGORIES.map(c => `<option value="${escapeHtml(c)}">${escapeHtml(c)}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Priority</label>
          <select name="priority" class="control w-full px-4 py-3">
            ${PRIORITIES.map(p => `<option value="${p}" ${p === 'Medium' ? 'selected' : ''}>${p}</option>`).join('')}
          </select>
        </div>
        <div>
          <label class="mb-2 block text-sm font-semibold text-ink-700">Planned Date</label>
          <input name="planned_date" type="date" class="control w-full px-4 py-3" required />
        </div>
      </div>
    </form>
  `;
}

export function renderAllTicketsTable(tickets, employees, sortBy = 'assigned-desc') {
  const empMap = Object.fromEntries(employees.map(e => [e.uuid, e.employee_name]));
  if (!tickets.length) {
    return `<div class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-ink-50/50 px-6 py-12 text-center"><h3 class="text-sm font-semibold text-ink-800">No tickets found</h3></div>`;
  }

  function fmtPlanned(val) {
    if (!val) return '—';
    if (/^\d{4}-\d{2}-\d{2}$/.test(val)) {
      const [y, m, d] = val.split('-');
      return new Date(+y, +m - 1, +d).toLocaleDateString(navigator.language, { year: 'numeric', month: 'short', day: 'numeric' });
    }
    return formatDate(val);
  }

  function fmtDuration(mins, secs) {
    return formatDurationClock((Number(mins) || 0) * 60 + (Number(secs) || 0));
  }

  function assignedDateKey(ts) {
    if (!ts) return 'Unknown';
    const d = new Date(typeof ts === 'string' ? Number(ts) || ts : ts);
    if (isNaN(d)) return 'Unknown';
    return d.toLocaleDateString(navigator.language, { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' });
  }

  // Sort tickets
  const sorted = [...tickets].sort((a, b) => {
    if (sortBy === 'assigned-asc')  return (Number(a.created_timestamp) || 0) - (Number(b.created_timestamp) || 0);
    if (sortBy === 'planned-asc')   return (a.planned_date || '').localeCompare(b.planned_date || '');
    if (sortBy === 'planned-desc')  return (b.planned_date || '').localeCompare(a.planned_date || '');
    return (Number(b.created_timestamp) || 0) - (Number(a.created_timestamp) || 0); // assigned-desc default
  });

  // Group by assigned date
  const groups = [];
  const seen = new Map();
  for (const t of sorted) {
    const key = assignedDateKey(t.created_timestamp);
    if (!seen.has(key)) { seen.set(key, []); groups.push({ key, items: seen.get(key) }); }
    seen.get(key).push(t);
  }

  const rows = groups.map(({ key, items }) => `
    <tr>
      <td colspan="8" class="p-0">
        <div class="bg-teal-600 px-4 py-2">
          <span class="text-xs font-bold uppercase tracking-widest text-white">${escapeHtml(key)}</span>
        </div>
      </td>
    </tr>
    ${items.map(ticket => `
      <tr class="border-t border-ink-100/60 align-top hover:bg-ink-50/40">
        <td class="px-4 py-3 font-semibold text-ink-900">${escapeHtml(ticket.title)}</td>
        <td class="px-4 py-3 text-ink-600">${escapeHtml(empMap[ticket.employee_uuid] || '—')}</td>
        <td class="px-4 py-3">${escapeHtml(ticket.category || 'General')}</td>
        <td class="px-4 py-3">${escapeHtml(ticket.priority || 'Medium')}</td>
        <td class="px-4 py-3">${statusPill(ticket.status)}</td>
        <td class="px-4 py-3 text-ink-600">${escapeHtml(fmtPlanned(ticket.planned_date))}</td>
        <td class="px-4 py-3 font-mono text-ink-900">${escapeHtml(fmtDuration(ticket.total_working_minutes, ticket.total_working_seconds))}</td>
        <td class="px-4 py-3">
          <div class="flex gap-2">
            <button data-action="edit-ticket" data-id="${escapeHtml(ticket.id)}" class="control px-3 py-1.5 text-xs font-semibold">Edit</button>
            <button data-action="delete-ticket" data-id="${escapeHtml(ticket.id)}" data-title="${escapeHtml(ticket.title)}" class="control px-3 py-1.5 text-xs font-semibold text-rose-600 border-rose-200 hover:bg-rose-50">Delete</button>
          </div>
        </td>
      </tr>
    `).join('')}
  `).join('');

  return `
    <div class="overflow-auto rounded-xl border border-ink-100 bg-white/95 scrollbar-thin">
      <table class="min-w-full divide-y divide-ink-100/80 text-sm">
        <thead class="table-head">
          <tr class="text-left text-xs uppercase tracking-[0.2em] text-ink-500">
            <th class="px-4 py-4">Title</th>
            <th class="px-4 py-4">Employee</th>
            <th class="px-4 py-4">Category</th>
            <th class="px-4 py-4">Priority</th>
            <th class="px-4 py-4">Status</th>
            <th class="px-4 py-4">Planned</th>
            <th class="px-4 py-4">Duration</th>
            <th class="px-4 py-4">Actions</th>
          </tr>
        </thead>
        <tbody>${rows}</tbody>
      </table>
    </div>
  `;
}

export function renderTeamKPIs(analytics) {
  const kpis = analytics.kpis || analytics;
  const totalTickets = kpis.totalTickets ?? 0;
  const completedCount = Array.isArray(analytics.details?.completedTickets)
    ? analytics.details.completedTickets.length
    : (kpis.completedTickets ?? 0);
  const totalEmployees = analytics.totalEmployees ?? 0;
  const totalHours = kpis.totalWorkingHours ?? 0;
  const completionRate = totalTickets ? Math.round((completedCount / totalTickets) * 100) : 0;
  return `
    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      ${[
        { label: 'Total Employees', value: totalEmployees, icon: 'users' },
        { label: 'Total Tickets', value: totalTickets, icon: 'ticket' },
        { label: 'Completion Rate', value: `${completionRate}%`, icon: 'percent' },
        { label: 'Total Hours', value: `${totalHours}h`, icon: 'clock-4' }
      ].map(card => `
        <div class="kpi-card glass-strong rounded-2xl p-5 flex flex-col gap-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="section-label">${escapeHtml(card.label)}</div>
              <div class="kpi-value mt-2">${escapeHtml(String(card.value))}</div>
            </div>
            <div class="flex-shrink-0 rounded-xl p-2.5 bg-teal-50 text-teal-600" style="box-shadow:0 2px 8px rgba(0,0,0,0.06)">
              <i data-lucide="${card.icon}" class="h-5 w-5"></i>
            </div>
          </div>
        </div>
      `).join('')}
    </div>
  `;
}

export function renderAdminAnalyticsPage(adminAnalytics) {
  const { kpis, charts } = adminAnalytics;
  function formatAvgTime(totalSecs) {
    if (!totalSecs) return '—';
    const h = Math.floor(totalSecs / 3600);
    const m = Math.floor((totalSecs % 3600) / 60);
    const s = totalSecs % 60;
    if (h) return `${h}h ${m}m ${s}s`;
    if (m) return `${m}m ${s}s`;
    return `${s}s`;
  }
  return `
    <div class="space-y-5">
      <!-- KPI Row -->
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        ${[
          { label: 'Total Employees', value: kpis.totalEmployees, icon: 'users', color: 'bg-teal-50 text-teal-600' },
          { label: 'Team Completion Rate', value: `${kpis.teamCompletionRate}%`, icon: 'percent', color: 'bg-emerald-50 text-emerald-600' },
          { label: 'Total Hours Logged', value: `${kpis.totalHours}h`, icon: 'clock-4', color: 'bg-blue-50 text-blue-600' },
          { label: 'Active Right Now', value: kpis.activeNow, icon: 'activity', color: 'bg-amber-50 text-amber-600' },
          { label: 'Total Tickets', value: kpis.totalTickets, icon: 'ticket', color: 'bg-sky-50 text-sky-600' },
          { label: 'Completed Tickets', value: kpis.completedTickets, icon: 'badge-check', color: 'bg-emerald-50 text-emerald-600' },
          { label: 'Top Performer', value: kpis.topPerformer, icon: 'trophy', color: 'bg-amber-50 text-amber-600' },
          { label: 'Most Active (Hours)', value: kpis.mostActiveEmployee, icon: 'flame', color: 'bg-rose-50 text-rose-600' }
        ].map(card => `
          <div class="kpi-card glass-strong rounded-2xl p-5 flex flex-col gap-3">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <div class="section-label">${escapeHtml(card.label)}</div>
                <div class="kpi-value mt-2 truncate">${escapeHtml(String(card.value))}</div>
              </div>
              <div class="flex-shrink-0 rounded-xl p-2.5 ${card.color}" style="box-shadow:0 2px 8px rgba(0,0,0,0.06)">
                <i data-lucide="${card.icon}" class="h-5 w-5"></i>
              </div>
            </div>
          </div>
        `).join('')}
      </div>

      <!-- Row 1: Daily Team Completions -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Daily Team Completions (This Month)</h2>
        <p class="mt-1 text-sm text-ink-500">Total tickets completed per day across all employees this month.</p>
        <div class="chart-frame mt-4"><canvas id="admin-daily-completions"></canvas></div>
      </section>

      <!-- Row 2: Daily Team Hours -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Daily Team Hours (This Month)</h2>
        <p class="mt-1 text-sm text-ink-500">Total hours logged by the team each day this month.</p>
        <div class="chart-frame mt-4"><canvas id="admin-daily-hours"></canvas></div>
      </section>

      <!-- Row 3: Monthly Completions -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Monthly Completions (12 months)</h2>
        <p class="mt-1 text-sm text-ink-500">Tickets completed per month — year-over-year trend.</p>
        <div class="chart-frame mt-4"><canvas id="admin-monthly-completions"></canvas></div>
      </section>

      <!-- Row 4: Monthly Hours -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Monthly Hours Logged (12 months)</h2>
        <p class="mt-1 text-sm text-ink-500">Total team hours logged per month.</p>
        <div class="chart-frame mt-4"><canvas id="admin-monthly-hours"></canvas></div>
      </section>

      <!-- Row 5: Employee Completion Rate -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Completion Rate per Employee</h2>
        <p class="mt-1 text-sm text-ink-500">Percentage of assigned tickets completed by each employee.</p>
        <div class="chart-frame mt-4"><canvas id="admin-emp-completion-rate"></canvas></div>
      </section>

      <!-- Row 6: Employee Hours -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Hours Logged per Employee</h2>
        <p class="mt-1 text-sm text-ink-500">Total hours each employee has logged across all tickets.</p>
        <div class="chart-frame mt-4"><canvas id="admin-emp-hours"></canvas></div>
      </section>

      <!-- Row 7: Employee Ticket Stack -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Tickets per Employee (Completed vs Pending)</h2>
        <p class="mt-1 text-sm text-ink-500">Stacked view of completed and remaining tickets per person.</p>
        <div class="chart-frame mt-4"><canvas id="admin-emp-ticket-stack"></canvas></div>
      </section>

      <!-- Row 8: Avg Duration per Employee -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Avg Completion Time per Employee</h2>
        <p class="mt-1 text-sm text-ink-500">Average minutes to complete a ticket per employee.</p>
        <div class="chart-frame mt-4"><canvas id="admin-emp-avg-duration"></canvas></div>
      </section>

      <!-- Row 9 & 10: Status Distribution + Ticket Aging (2 per row) -->
      <section class="grid gap-5 xl:grid-cols-2">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Ticket Status Distribution</h2>
          <p class="mt-1 text-sm text-ink-500">Current breakdown of all tickets by status.</p>
          <div class="chart-frame mt-4"><canvas id="admin-status-distribution"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Ticket Aging (Open Tickets)</h2>
          <p class="mt-1 text-sm text-ink-500">How long Planned/Paused tickets have been waiting.</p>
          <div class="chart-frame mt-4"><canvas id="admin-ticket-aging"></canvas></div>
        </div>
      </section>

      <!-- Row 11 & 12: Category + Priority Distribution (2 per row) -->
      <section class="grid gap-5 xl:grid-cols-2">
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Category Distribution (Team)</h2>
          <p class="mt-1 text-sm text-ink-500">How tickets are spread across categories.</p>
          <div class="chart-frame mt-4"><canvas id="admin-category-dist"></canvas></div>
        </div>
        <div class="glass-strong rounded-[1.9rem] p-5 md:p-6">
          <h2 class="text-xl font-semibold text-ink-900">Priority Distribution (Team)</h2>
          <p class="mt-1 text-sm text-ink-500">Ticket count by priority level across the team.</p>
          <div class="chart-frame mt-4"><canvas id="admin-priority-dist"></canvas></div>
        </div>
      </section>

      <!-- Employee Productivity Score (multi-line comparison) -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Cumulative Productivity Score (Last 30 Days)</h2>
        <p class="mt-1 text-sm text-ink-500">Each line is one employee. Score = +3 per completion · +1 per hour logged · −1 per overdue ticket. Highest line = best performer.</p>
        <div class="chart-frame mt-4"><canvas id="admin-prod-score"></canvas></div>
      </section>

      <!-- Employee Performance Table -->
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <h2 class="text-xl font-semibold text-ink-900">Employee Performance Summary</h2>
        <p class="mt-1 text-sm text-ink-500">Detailed breakdown of each employee's ticket activity and efficiency.</p>
        <div class="mt-5 overflow-auto rounded-xl border border-ink-100 bg-white/95 scrollbar-thin">
          <table class="min-w-full divide-y divide-ink-100/80 text-sm">
            <thead class="table-head">
              <tr class="text-left text-xs uppercase tracking-[0.2em] text-ink-500">
                <th class="px-4 py-4">Employee</th>
                <th class="px-4 py-4">Total</th>
                <th class="px-4 py-4">Completed</th>
                <th class="px-4 py-4">Working</th>
                <th class="px-4 py-4">Paused</th>
                <th class="px-4 py-4">Planned</th>
                <th class="px-4 py-4">Hours</th>
                <th class="px-4 py-4">Avg Time</th>
                <th class="px-4 py-4">Rate</th>
              </tr>
            </thead>
            <tbody>
              ${adminAnalytics.employeeStats.length ? adminAnalytics.employeeStats.map(e => `
                <tr class="border-t border-ink-200/80">
                  <td class="px-4 py-4 font-semibold text-ink-900">${escapeHtml(e.name)}</td>
                  <td class="px-4 py-4">${e.total}</td>
                  <td class="px-4 py-4 text-emerald-700 font-semibold">${e.completed}</td>
                  <td class="px-4 py-4 text-amber-700">${e.working}</td>
                  <td class="px-4 py-4 text-violet-700">${e.paused}</td>
                  <td class="px-4 py-4 text-sky-700">${e.planned}</td>
                  <td class="px-4 py-4">${e.hours}h</td>
                  <td class="px-4 py-4">${escapeHtml(formatAvgTime(e.avgSecs))}</td>
                  <td class="px-4 py-4">
                    <div class="flex items-center gap-2">
                      <div class="h-2 w-16 overflow-hidden rounded-full bg-ink-100">
                        <div class="h-full rounded-full bg-teal-600" style="width:${e.completionRate}%"></div>
                      </div>
                      <span class="text-xs font-semibold text-teal-700">${e.completionRate}%</span>
                    </div>
                  </td>
                </tr>
              `).join('') : `<tr><td colspan="9" class="px-4 py-8 text-center text-sm text-ink-400">No employee data yet.</td></tr>`}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  `;
}

export function renderRecordsPage(notes = []) {
  return `
    <div class="space-y-5">
      <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="text-xl font-semibold text-ink-900">Records</h2>
            <p class="mt-1 text-sm text-ink-500">Store anything here. Title and description, nothing more.</p>
          </div>
          <button data-action="new-record" class="btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold text-white">Add Record</button>
        </div>
        ${notes.length ? `
          <div class="mt-5 space-y-3">
            ${notes.map(n => `
              <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
                <div class="flex items-start justify-between gap-4">
                  <div class="min-w-0 flex-1">
                    <div class="font-semibold text-ink-900">${escapeHtml(n.title || 'Untitled')}</div>
                    ${n.description ? `<p class="mt-1 whitespace-pre-wrap text-sm text-ink-600">${escapeHtml(n.description)}</p>` : ''}
                    <div class="mt-2 text-xs text-ink-400">${escapeHtml(n.created_at ? formatDateTime(n.created_at) : '')}</div>
                  </div>
                  <div class="flex gap-2 flex-shrink-0">
                    <button data-action="edit-record" data-id="${escapeHtml(n.id)}" class="control px-3 py-1.5 text-xs font-semibold">Edit</button>
                    <button data-action="delete-record" data-id="${escapeHtml(n.id)}" data-title="${escapeHtml(n.title || '')}" class="control px-3 py-1.5 text-xs font-semibold text-rose-600 border-rose-200 hover:bg-rose-50">Delete</button>
                  </div>
                </div>
              </div>
            `).join('')}
          </div>
        ` : `
          <div class="mt-5 flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-ink-50/50 px-6 py-12 text-center">
            <h3 class="text-sm font-semibold text-ink-800">No records yet</h3>
            <p class="mt-1 text-xs text-ink-400">Click Add Record to store anything.</p>
          </div>
        `}
      </section>
    </div>
  `;
}

export function renderRecordModal(note = null) {
  const v = note || {};
  return `
    <form id="record-form" data-id="${escapeHtml(v.id || '')}" class="space-y-4">
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Title</label>
        <input name="title" class="control w-full px-4 py-3" value="${escapeHtml(v.title || '')}" required />
      </div>
      <div>
        <label class="mb-2 block text-sm font-semibold text-ink-700">Description</label>
        <textarea name="description" class="control min-h-32 w-full px-4 py-3">${escapeHtml(v.description || '')}</textarea>
      </div>
    </form>
  `;
}

export function renderWorkloadChart(employees, tickets) {
  const rows = employees.filter(e => e.role !== 'admin').map(emp => {
    const empTickets = tickets.filter(t => t.employee_uuid === emp.uuid);
    const completed = empTickets.filter(t => t.status === 'Completed').length;
    const total = empTickets.length;
    const hours = Math.round(empTickets.reduce((s, t) => s + (t.total_working_minutes || 0), 0) / 60 * 10) / 10;
    return { name: emp.employee_name, total, completed, hours };
  });
  if (!rows.length) return '<p class="text-sm text-ink-500">No data yet.</p>';
  return `
    <div class="overflow-auto rounded-xl border border-ink-100 bg-white/95 scrollbar-thin">
      <table class="min-w-full divide-y divide-ink-100/80 text-sm">
        <thead class="table-head">
          <tr class="text-left text-xs uppercase tracking-[0.2em] text-ink-500">
            <th class="px-4 py-4">Employee</th>
            <th class="px-4 py-4">Total Tickets</th>
            <th class="px-4 py-4">Completed</th>
            <th class="px-4 py-4">Hours Logged</th>
          </tr>
        </thead>
        <tbody>
          ${rows.map(r => `
            <tr class="border-t border-ink-200/80">
              <td class="px-4 py-4 font-semibold text-ink-900">${escapeHtml(r.name)}</td>
              <td class="px-4 py-4">${r.total}</td>
              <td class="px-4 py-4">${r.completed}</td>
              <td class="px-4 py-4">${r.hours}h</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    </div>
  `;
}
