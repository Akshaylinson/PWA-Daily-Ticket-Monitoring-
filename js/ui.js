import { ROUTES, STATUSES } from './constants.js';
import { escapeHtml, formatDate, formatHours, formatMinutes, titleCase } from './utils.js';

export function statusClass(status) {
  switch (status) {
    case STATUSES.WORKING:   return 'status-working';
    case STATUSES.PAUSED:    return 'status-paused';
    case STATUSES.COMPLETED: return 'status-completed';
    case STATUSES.ARCHIVED:  return 'status-archived';
    default:                 return 'status-planned';
  }
}

export function statusPill(status) {
  const dots = {
    [STATUSES.WORKING]:   'bg-amber-400',
    [STATUSES.PAUSED]:    'bg-violet-400',
    [STATUSES.COMPLETED]: 'bg-emerald-400',
    [STATUSES.ARCHIVED]:  'bg-slate-400',
  };
  const dot = dots[status] ? `<span class="inline-block h-1.5 w-1.5 rounded-full ${dots[status]}"></span>` : '';
  return `<span class="status-pill ${statusClass(status)}">${dot}${escapeHtml(status)}</span>`;
}

export function routeLabel(route) {
  return ROUTES.find((item) => item.key === route)?.label || titleCase(route);
}

export function renderSidebar(activeRoute, user) {
  return `
    <aside class="flex h-[calc(100vh-2rem)] flex-col gap-3 md:sticky md:top-4 md:self-start overflow-hidden">
      <div class="glass-strong rounded-2xl p-4">
        <div class="flex items-center gap-3">
          <div class="brand-icon h-10 w-10 flex-shrink-0 grid place-items-center rounded-xl text-white" style="box-shadow:0 4px 12px rgba(15,118,110,0.22)">
            <i data-lucide="clipboard-list" class="h-5 w-5"></i>
          </div>
          <div class="min-w-0">
            <div class="text-[0.65rem] font-bold uppercase tracking-[0.24em] text-teal-700">Employee Work Tracker</div>
            <div class="mt-0.5 truncate text-sm font-semibold text-ink-900">${escapeHtml(user?.employee_name || 'Employee')}</div>
          </div>
        </div>
      </div>

      <nav class="glass-strong flex min-h-0 flex-1 flex-col gap-1 rounded-2xl p-2">
        <div class="section-label px-3 pb-2 pt-2 shrink-0">Menu</div>
        <div class="min-h-0 flex-1 overflow-y-auto scrollbar-thin px-1 pb-2">
          <div class="flex flex-col gap-1">
            ${ROUTES.map((route) => `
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
          <div class="rounded-xl border border-emerald-100 bg-emerald-50/70 px-3 py-2.5">
            <div class="mb-1 flex items-center gap-2">
              <span class="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
              <span class="text-xs font-semibold text-emerald-700">Offline ready</span>
            </div>
            <p class="text-[0.70rem] leading-relaxed text-emerald-700/75">All data stays on this device. Export a ZIP backup anytime.</p>
          </div>
        </div>
      </nav>
    </aside>
  `;
}

export function renderAppShell({ activeRoute, content, user, subtitle = '' }) {
  return `
    <div class="min-h-screen">
      <div class="mx-auto max-w-[1760px] px-4 py-4 md:px-6 md:py-5">
        <div class="grid gap-4 lg:grid-cols-[256px_minmax(0,1fr)]">
          ${renderSidebar(activeRoute, user)}
          <main class="min-w-0 flex flex-col gap-4">
            <header class="glass-strong rounded-2xl px-5 py-4 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <div class="header-accent mb-2"></div>
                <div class="section-label">${escapeHtml(routeLabel(activeRoute))}</div>
                <h1 class="mt-1 text-xl font-bold tracking-tight text-ink-900">${escapeHtml(subtitle || 'Plan tickets, track time, and export everything without a backend.')}</h1>
              </div>
              <div class="flex flex-shrink-0 items-center gap-2">
                <div class="flex items-center gap-2 rounded-xl border border-ink-100 bg-ink-50/80 px-3 py-2">
                  <span class="flex h-6 w-6 items-center justify-center rounded-full bg-teal-100 text-xs font-bold text-teal-700">${escapeHtml((user?.employee_name || 'E')[0].toUpperCase())}</span>
                  <span class="text-xs font-semibold text-ink-700">${escapeHtml(user?.employee_name || 'Employee')}</span>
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

export function renderAuthScreen({ mode = 'login', error = '', values = {} }) {
  const isSetup = mode === 'setup';
  return `
    <div class="min-h-screen overlay flex items-center justify-center px-4 py-10">
      <div class="w-full max-w-5xl grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <!-- Hero panel -->
        <div class="glass-strong rounded-3xl p-8 md:p-10 overflow-hidden relative">
          <div class="absolute inset-0 soft-grid opacity-60"></div>
          <div class="relative">
            <div class="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-3 py-1.5 text-xs font-bold uppercase tracking-widest text-teal-700">
              <span class="h-1.5 w-1.5 rounded-full bg-teal-500"></span>
              Offline by design
            </div>
            <h1 class="mt-6 text-4xl md:text-5xl font-bold leading-tight text-ink-900 tracking-tight">Employee<br/>Work Tracker</h1>
            <p class="mt-4 max-w-md text-base text-ink-500 leading-relaxed">
              Plan tomorrow's work, track sessions with precision, then export the full workspace as a portable ZIP.
            </p>
            <div class="divider my-7"></div>
            <div class="grid gap-3 sm:grid-cols-3">
              ${[
                ['layout-dashboard', 'Tickets', 'Create, start, pause, and complete work tickets'],
                ['chart-column',     'Analytics', 'Daily, weekly, and monthly productivity trends'],
                ['package',          'Export', 'Portable ZIP backup of your entire workspace']
              ].map(([icon, title, body]) => `
                <div class="rounded-2xl border border-white/80 bg-white/60 p-4 shadow-card">
                  <div class="flex items-center gap-2 mb-2">
                    <span class="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
                      <i data-lucide="${icon}" class="h-3.5 w-3.5"></i>
                    </span>
                    <span class="font-semibold text-sm text-ink-900">${escapeHtml(title)}</span>
                  </div>
                  <p class="text-xs text-ink-500 leading-relaxed">${escapeHtml(body)}</p>
                </div>
              `).join('')}
            </div>
          </div>
        </div>

        <!-- Auth form -->
        <div class="glass-strong rounded-3xl p-6 md:p-8">
          <div class="mb-6">
            <div class="section-label">${escapeHtml(isSetup ? 'First-time setup' : 'Local login')}</div>
            <h2 class="mt-1.5 text-2xl font-bold text-ink-900">${escapeHtml(isSetup ? 'Create your profile' : 'Welcome back')}</h2>
            <p class="mt-1 text-sm text-ink-500">${escapeHtml(isSetup ? 'Credentials are stored locally in IndexedDB.' : 'Use the credentials saved on this device.')}</p>
          </div>
          ${error ? `<div class="mb-4 flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><i data-lucide="alert-circle" class="h-4 w-4 flex-shrink-0"></i>${escapeHtml(error)}</div>` : ''}
          <form id="auth-form" class="space-y-4">
            ${isSetup ? `
              <div>
                <label class="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500">Employee Name</label>
                <input class="control w-full px-3.5 py-2.5" name="employee_name" value="${escapeHtml(values.employee_name || '')}" placeholder="Alex Johnson" required />
              </div>
            ` : ''}
            <div>
              <label class="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500">Username</label>
              <input class="control w-full px-3.5 py-2.5" name="username" value="${escapeHtml(values.username || '')}" placeholder="alex" required />
            </div>
            <div>
              <label class="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500">Password</label>
              <input class="control w-full px-3.5 py-2.5" name="password" type="password" placeholder="••••••••" required />
            </div>
            ${isSetup ? `
              <div>
                <label class="mb-1.5 block text-xs font-semibold uppercase tracking-wide text-ink-500">Confirm Password</label>
                <input class="control w-full px-3.5 py-2.5" name="confirm_password" type="password" placeholder="••••••••" required />
              </div>
            ` : ''}
            <button class="mt-2 w-full rounded-xl bg-teal-600 px-4 py-2.5 text-sm font-semibold text-white shadow-soft shadow-teal-600/20 transition hover:bg-teal-700 active:scale-[0.99]" type="submit">
              ${escapeHtml(isSetup ? 'Create account' : 'Sign in')}
            </button>
          </form>
        </div>
      </div>
    </div>
  `;
}

const kpiIconBg = {
  'calendar-days':  'bg-blue-50 text-blue-600',
  'activity':       'bg-amber-50 text-amber-600',
  'badge-check':    'bg-emerald-50 text-emerald-600',
  'pause-circle':   'bg-violet-50 text-violet-600',
  'clock-4':        'bg-teal-50 text-teal-600',
  'timer-reset':    'bg-indigo-50 text-indigo-600',
  'percent':        'bg-rose-50 text-rose-600',
  'hourglass':      'bg-orange-50 text-orange-600',
  'ticket':         'bg-sky-50 text-sky-600',
  'play-circle':    'bg-amber-50 text-amber-600',
};

export function renderStatCards(cards = []) {
  return `
    <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      ${cards.map((card) => `
        <div class="kpi-card glass-strong rounded-2xl p-5 flex flex-col gap-3">
          <div class="flex items-start justify-between gap-3">
            <div class="min-w-0 flex-1">
              <div class="section-label">${escapeHtml(card.label)}</div>
              <div class="kpi-value mt-2">${escapeHtml(String(card.value))}</div>
            </div>
            <div class="flex-shrink-0 rounded-xl p-2.5 ${kpiIconBg[card.icon] || 'bg-teal-50 text-teal-600'}" style="box-shadow:0 2px 8px rgba(0,0,0,0.06)">
              <i data-lucide="${card.icon}" class="h-5 w-5"></i>
            </div>
          </div>
          ${card.helper ? `<div class="kpi-accent-bar"></div><div class="text-xs text-ink-400 leading-relaxed">${escapeHtml(card.helper)}</div>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

export function renderSection(title, body, actions = '') {
  return `
    <section class="glass-strong rounded-2xl p-5 md:p-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 class="text-base font-semibold text-ink-900">${escapeHtml(title)}</h2>
          ${body ? `<p class="mt-0.5 text-sm text-ink-500">${escapeHtml(body)}</p>` : ''}
        </div>
        ${actions ? `<div class="flex flex-wrap items-center gap-2">${actions}</div>` : ''}
      </div>
    </section>
  `;
}

export function renderEmptyState(title, description, action = '') {
  return `
    <div class="flex flex-col items-center justify-center rounded-2xl border border-dashed border-ink-200 bg-ink-50/50 px-6 py-12 text-center">
      <div class="flex h-12 w-12 items-center justify-center rounded-2xl bg-teal-50 text-teal-500 mb-4">
        <i data-lucide="inbox" class="h-6 w-6"></i>
      </div>
      <h3 class="text-sm font-semibold text-ink-800">${escapeHtml(title)}</h3>
      <p class="mt-1 text-xs text-ink-400 max-w-xs">${escapeHtml(description)}</p>
      ${action ? `<div class="mt-5">${action}</div>` : ''}
    </div>
  `;
}

export function renderPillGroup(items = []) {
  return `<div class="flex flex-wrap gap-1.5">${items.map((item) => `<span class="rounded-full border border-ink-200 bg-white px-2.5 py-0.5 text-xs font-medium text-ink-600">${escapeHtml(item)}</span>`).join('')}</div>`;
}

export function renderButton(label, action, extra = '') {
  return `<button data-action="${action}" class="control px-3.5 py-2 text-xs font-semibold text-ink-600 hover:text-ink-900 ${extra}">${escapeHtml(label)}</button>`;
}

export function renderPrimaryButton(label, action, extra = '') {
  return `<button data-action="${action}" class="btn-primary rounded-xl px-3.5 py-2 text-xs font-semibold text-white ${extra}">${escapeHtml(label)}</button>`;
}

export function renderSearchBar({ filters = {}, categories = [], prefix = '' } = {}) {
  const fieldName = (name) => (prefix ? `${prefix}${name[0].toUpperCase()}${name.slice(1)}` : name);
  return `
    <div class="flex flex-col gap-2.5 xl:flex-row xl:items-center">
      <div class="relative flex-1">
        <i data-lucide="search" class="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-400"></i>
        <input class="control w-full pl-10 pr-4 py-2.5 text-sm" data-field="${fieldName('search')}" placeholder="Search tickets, titles, notes…" value="${escapeHtml(filters.search || '')}" />
      </div>
      <div class="grid gap-2 grid-cols-2 xl:grid-cols-4">
        <select class="control px-3 py-2.5 text-xs" data-field="${fieldName('status')}">
          ${['All', STATUSES.PLANNED, STATUSES.WORKING, STATUSES.PAUSED, STATUSES.COMPLETED, STATUSES.ARCHIVED].map((item) => `<option value="${escapeHtml(item)}" ${String(filters.status || 'All') === item ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('')}
        </select>
        <select class="control px-3 py-2.5 text-xs" data-field="${fieldName('priority')}">
          ${['All', 'Low', 'Medium', 'High', 'Critical'].map((item) => `<option value="${escapeHtml(item)}" ${String(filters.priority || 'All') === item ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('')}
        </select>
        <select class="control px-3 py-2.5 text-xs" data-field="${fieldName('category')}">
          <option value="All" ${String(filters.category || 'All') === 'All' ? 'selected' : ''}>All Categories</option>
          ${categories.map((category) => `<option value="${escapeHtml(category)}" ${String(filters.category || 'All') === category ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}
        </select>
        <select class="control px-3 py-2.5 text-xs" data-field="${fieldName('sort')}">
          ${[['latest','Latest'],['oldest','Oldest'],['planned','Planned Date'],['duration','Duration'],['priority','Priority']].map(([value, label]) => `<option value="${escapeHtml(value)}" ${String(filters.sort || 'latest') === value ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}
        </select>
      </div>
    </div>
  `;
}

export function renderModal({ title, body, footer = '', width = 'max-w-3xl' }) {
  return `
    <div class="fixed inset-0 z-[90] flex items-center justify-center bg-ink-900/40 px-4 py-6 backdrop-blur-sm">
      <div class="glass-strong w-full ${width} rounded-2xl shadow-float overflow-hidden">
        <div class="flex items-center justify-between gap-4 px-5 py-4 border-b border-ink-100">
          <h3 class="text-base font-semibold text-ink-900">${escapeHtml(title)}</h3>
          <button class="flex h-8 w-8 items-center justify-center rounded-lg text-ink-400 hover:bg-ink-100 hover:text-ink-700 transition" data-action="close-modal">
            <i data-lucide="x" class="h-4 w-4"></i>
          </button>
        </div>
        <div class="px-5 py-5 max-h-[70vh] overflow-y-auto scrollbar-thin">${body}</div>
        ${footer ? `<div class="flex flex-wrap items-center justify-end gap-2 px-5 py-4 border-t border-ink-100 bg-ink-50/50">${footer}</div>` : ''}
      </div>
    </div>
  `;
}

export function renderToast(message, type = 'info') {
  const styles = {
    info:    'border-sky-200 bg-sky-50 text-sky-800',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    warning: 'border-amber-200 bg-amber-50 text-amber-800',
    danger:  'border-rose-200 bg-rose-50 text-rose-800'
  };
  const icons = { info: 'info', success: 'check-circle', warning: 'alert-triangle', danger: 'x-circle' };
  return `
    <div class="toast flex items-center gap-2.5 rounded-xl border px-4 py-3 text-sm font-medium ${styles[type] || styles.info}">
      <i data-lucide="${icons[type] || 'info'}" class="h-4 w-4 flex-shrink-0"></i>
      ${escapeHtml(message)}
    </div>
  `;
}

export function renderTable(rows) {
  return `
    <div class="overflow-auto rounded-xl border border-ink-100 bg-white/95 scrollbar-thin" style="box-shadow:0 1px 4px rgba(15,23,42,0.05)">
      <table class="min-w-full divide-y divide-ink-100/80 text-sm">
        ${rows}
      </table>
    </div>
  `;
}

export function renderKeyValueList(items = [], options = {}) {
  const gridClass = options.gridClass || 'grid gap-2.5 sm:grid-cols-2 xl:grid-cols-3';
  return `
    <dl class="${gridClass}">
      ${items.map((item) => `
        <div class="kv-card rounded-xl border border-ink-100 bg-ink-50/50 p-3.5 ${item.className || ''}">
          <dt class="section-label ${item.labelClassName || ''}">${escapeHtml(item.label)}</dt>
          <dd class="mt-1.5 text-sm font-semibold text-ink-900 ${item.valueClassName || ''}">${escapeHtml(String(item.value))}</dd>
        </div>
      `).join('')}
    </dl>
  `;
}

export function renderLabelValue(label, value) {
  return `<div><div class="section-label">${escapeHtml(label)}</div><div class="mt-1 text-sm font-semibold text-ink-900">${escapeHtml(value)}</div></div>`;
}

export function renderInlineNote(value) {
  return `<p class="text-sm text-ink-600 leading-relaxed">${escapeHtml(value)}</p>`;
}

export function renderSubheading(text) {
  return `<div class="section-label">${escapeHtml(text)}</div>`;
}

export function renderBadgeSet(items = []) {
  return `<div class="flex flex-wrap gap-1.5">${items.map((item) => `<span class="rounded-full border border-ink-200 bg-white px-2.5 py-0.5 text-xs font-medium text-ink-600">${escapeHtml(item)}</span>`).join('')}</div>`;
}

export function renderDateText(value) {
  return formatDate(value);
}

export function renderWorkDuration(minutes) {
  return `${formatMinutes(minutes)}<span class="ml-1.5 text-xs font-medium text-ink-400">(${formatHours(minutes)})</span>`;
}
