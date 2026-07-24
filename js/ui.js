import { ROUTES, STATUSES } from './constants.js';
import { escapeHtml, formatDate, formatHours, formatMinutes, titleCase } from './utils.js';

export function statusClass(status) {
  switch (status) {
    case STATUSES.WORKING:
      return 'status-working';
    case STATUSES.PAUSED:
      return 'status-paused';
    case STATUSES.COMPLETED:
      return 'status-completed';
    case STATUSES.ARCHIVED:
      return 'status-archived';
    default:
      return 'status-planned';
  }
}

export function statusPill(status) {
  return `<span class="status-pill ${statusClass(status)}">${escapeHtml(status)}</span>`;
}

export function routeLabel(route) {
  return ROUTES.find((item) => item.key === route)?.label || titleCase(route);
}

export function renderSidebar(activeRoute, user) {
  return `
    <aside class="glass-strong rounded-[2rem] p-4 md:p-5 lg:p-6 flex flex-col gap-5 min-h-[calc(100vh-2rem)] md:sticky md:top-4">
      <div class="rounded-[1.6rem] soft-grid bg-gradient-to-br from-white to-ink-100/70 border border-white/70 p-4 shadow-soft">
        <div class="flex items-center gap-3">
          <div class="h-12 w-12 rounded-2xl bg-gradient-to-br from-teal-600 to-cyan-500 text-white grid place-items-center shadow-lg">
            <i data-lucide="clipboard-list" class="h-6 w-6"></i>
          </div>
          <div>
            <div class="text-xs uppercase tracking-[0.24em] text-ink-500">Offline PWA</div>
            <div class="text-lg font-semibold text-ink-900">${escapeHtml(user?.employee_name || 'Employee Tracker')}</div>
          </div>
        </div>
      </div>
      <nav class="flex flex-col gap-1">
        ${ROUTES.map((route) => `
          <a href="#${route.key}" class="sidebar-link ${route.key === activeRoute ? 'active' : ''} flex items-center gap-3 rounded-2xl px-4 py-3 text-sm font-semibold text-ink-600">
            <i data-lucide="${route.icon}" class="h-4 w-4"></i>
            <span>${escapeHtml(route.label)}</span>
          </a>
        `).join('')}
      </nav>
      <div class="mt-auto rounded-[1.6rem] border border-emerald-100 bg-emerald-50/70 p-4 text-sm text-emerald-900">
        <div class="font-semibold">Offline ready</div>
        <div class="mt-1 text-emerald-800">Your work stays in IndexedDB and can be exported as a ZIP anytime.</div>
      </div>
    </aside>
  `;
}

export function renderAppShell({ activeRoute, content, user, subtitle = '' }) {
  return `
    <div class="min-h-screen">
      <div class="mx-auto max-w-[1720px] px-3 py-3 md:px-4 md:py-4 lg:px-6">
        <div class="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
          ${renderSidebar(activeRoute, user)}
          <main class="min-w-0 flex flex-col gap-4 lg:gap-5">
            <header class="glass-strong rounded-[2rem] px-5 py-4 md:px-6 md:py-5 flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
              <div>
                <div class="text-xs uppercase tracking-[0.28em] text-ink-500">Employee Work Tracker</div>
                <h1 class="mt-1 text-2xl md:text-3xl font-semibold text-ink-900">${escapeHtml(routeLabel(activeRoute))}</h1>
                <p class="mt-1 text-sm text-ink-500">${escapeHtml(subtitle || 'Plan tickets, track time, and export everything without a backend.')}</p>
              </div>
              <div class="flex flex-wrap items-center gap-3">
                <div class="rounded-2xl border border-ink-200 bg-white/80 px-4 py-3 text-sm">
                  <div class="text-ink-500">Signed in as</div>
                  <div class="font-semibold text-ink-900">${escapeHtml(user?.employee_name || 'Employee')}</div>
                </div>
                <button data-action="logout" class="control px-4 py-3 text-sm font-semibold text-ink-700 hover:text-ink-900">Logout</button>
              </div>
            </header>
            <section id="page-content" class="fade-in">${content}</section>
          </main>
        </div>
      </div>
      <div id="modal-root"></div>
      <div id="toast-root" class="fixed bottom-4 right-4 z-[80] flex flex-col gap-3"></div>
    </div>
  `;
}

export function renderAuthScreen({ mode = 'login', error = '', values = {} }) {
  const isSetup = mode === 'setup';
  return `
    <div class="min-h-screen overlay flex items-center justify-center px-4 py-10">
      <div class="w-full max-w-6xl grid gap-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div class="glass-strong rounded-[2.5rem] p-8 md:p-10 overflow-hidden relative">
          <div class="absolute inset-0 opacity-40 soft-grid"></div>
          <div class="relative">
            <div class="inline-flex items-center gap-2 rounded-full border border-teal-200 bg-teal-50 px-4 py-2 text-xs font-bold uppercase tracking-[0.24em] text-teal-700">
              <span class="h-2 w-2 rounded-full bg-teal-500"></span>
              Offline by design
            </div>
            <h1 class="mt-6 text-4xl md:text-6xl font-semibold leading-tight text-ink-900">Employee Work Tracker</h1>
            <p class="mt-5 max-w-xl text-base md:text-lg text-ink-600">
              Plan tomorrow's work, track sessions, pause and resume accurately, then export the full local workspace as a ZIP package.
            </p>
            <div class="mt-8 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              ${[
                ['Tickets', 'Create, edit, start, pause, and complete tickets'],
                ['Analytics', 'See daily, weekly, and monthly productivity'],
                ['Export', 'Generate a portable local backup package']
              ].map(([title, body]) => `
                <div class="rounded-3xl border border-white/70 bg-white/80 p-4 shadow-soft">
                  <div class="font-semibold text-ink-900">${escapeHtml(title)}</div>
                  <div class="mt-1 text-sm text-ink-500">${escapeHtml(body)}</div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
        <div class="glass-strong rounded-[2.5rem] p-6 md:p-8">
          <div class="mb-6">
            <div class="text-xs uppercase tracking-[0.24em] text-ink-500">${escapeHtml(isSetup ? 'First-time setup' : 'Local login')}</div>
            <h2 class="mt-2 text-2xl font-semibold text-ink-900">${escapeHtml(isSetup ? 'Create your employee profile' : 'Welcome back')}</h2>
            <p class="mt-2 text-sm text-ink-500">${escapeHtml(isSetup ? 'Credentials are stored locally in IndexedDB.' : 'Use the username and password saved on this device.')}</p>
          </div>
          ${error ? `<div class="mb-4 rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">${escapeHtml(error)}</div>` : ''}
          <form id="auth-form" class="space-y-4">
            ${isSetup ? `
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Employee Name</label>
                <input class="control w-full px-4 py-3" name="employee_name" value="${escapeHtml(values.employee_name || '')}" placeholder="Alex Johnson" required />
              </div>
            ` : ''}
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Username</label>
              <input class="control w-full px-4 py-3" name="username" value="${escapeHtml(values.username || '')}" placeholder="alex" required />
            </div>
            <div>
              <label class="mb-2 block text-sm font-semibold text-ink-700">Password</label>
              <input class="control w-full px-4 py-3" name="password" type="password" placeholder="••••••••" required />
            </div>
            ${isSetup ? `
              <div>
                <label class="mb-2 block text-sm font-semibold text-ink-700">Confirm Password</label>
                <input class="control w-full px-4 py-3" name="confirm_password" type="password" placeholder="••••••••" required />
              </div>
            ` : ''}
            <button class="mt-2 w-full rounded-2xl bg-teal-600 px-4 py-3 font-semibold text-white shadow-lg shadow-teal-600/20 transition hover:bg-teal-700" type="submit">
              ${escapeHtml(isSetup ? 'Create account' : 'Sign in')}
            </button>
          </form>
        </div>
      </div>
    </div>
  `;
}

export function renderStatCards(cards = []) {
  return `
    <div class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      ${cards.map((card) => `
        <div class="glass-strong rounded-[1.7rem] p-5">
          <div class="flex items-start justify-between gap-4">
            <div>
              <div class="text-sm font-medium text-ink-500">${escapeHtml(card.label)}</div>
              <div class="mt-2 text-3xl font-semibold text-ink-900">${escapeHtml(card.value)}</div>
            </div>
            <div class="rounded-2xl bg-teal-50 p-3 text-teal-700">
              <i data-lucide="${card.icon}" class="h-5 w-5"></i>
            </div>
          </div>
          ${card.helper ? `<div class="mt-3 text-sm text-ink-500">${escapeHtml(card.helper)}</div>` : ''}
        </div>
      `).join('')}
    </div>
  `;
}

export function renderSection(title, body, actions = '') {
  return `
    <section class="glass-strong rounded-[1.9rem] p-5 md:p-6">
      <div class="flex flex-col gap-4 xl:flex-row xl:items-center xl:justify-between">
        <div>
          <h2 class="text-xl font-semibold text-ink-900">${escapeHtml(title)}</h2>
          ${body ? `<p class="mt-1 text-sm text-ink-500">${escapeHtml(body)}</p>` : ''}
        </div>
        ${actions ? `<div class="flex flex-wrap items-center gap-2">${actions}</div>` : ''}
      </div>
    </section>
  `;
}

export function renderEmptyState(title, description, action = '') {
  return `
    <div class="glass rounded-[1.8rem] p-8 text-center">
      <div class="mx-auto flex h-16 w-16 items-center justify-center rounded-3xl bg-teal-50 text-teal-700">
        <i data-lucide="sparkles" class="h-7 w-7"></i>
      </div>
      <h3 class="mt-4 text-lg font-semibold text-ink-900">${escapeHtml(title)}</h3>
      <p class="mt-2 text-sm text-ink-500">${escapeHtml(description)}</p>
      ${action ? `<div class="mt-5">${action}</div>` : ''}
    </div>
  `;
}

export function renderPillGroup(items = []) {
  return `<div class="flex flex-wrap gap-2">${items.map((item) => `<span class="rounded-full border border-ink-200 bg-white/80 px-3 py-1 text-xs font-semibold text-ink-600">${escapeHtml(item)}</span>`).join('')}</div>`;
}

export function renderButton(label, action, extra = '') {
  return `<button data-action="${action}" class="control px-4 py-3 text-sm font-semibold text-ink-700 hover:text-ink-900 ${extra}">${escapeHtml(label)}</button>`;
}

export function renderPrimaryButton(label, action, extra = '') {
  return `<button data-action="${action}" class="rounded-2xl bg-teal-600 px-4 py-3 text-sm font-semibold text-white shadow-lg shadow-teal-600/20 transition hover:bg-teal-700 ${extra}">${escapeHtml(label)}</button>`;
}

export function renderSearchBar({ filters = {}, categories = [], prefix = '' } = {}) {
  const fieldName = (name) => (prefix ? `${prefix}${name[0].toUpperCase()}${name.slice(1)}` : name);
  return `
    <div class="flex flex-col gap-3 xl:flex-row xl:items-center">
      <div class="relative flex-1">
        <i data-lucide="search" class="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400"></i>
        <input class="control w-full px-11 py-3" data-field="${fieldName('search')}" placeholder="Search tickets, titles, notes..." value="${escapeHtml(filters.search || '')}" />
      </div>
      <div class="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <select class="control px-4 py-3 text-sm" data-field="${fieldName('status')}">
          ${['All', STATUSES.PLANNED, STATUSES.WORKING, STATUSES.PAUSED, STATUSES.COMPLETED, STATUSES.ARCHIVED].map((item) => `<option value="${escapeHtml(item)}" ${String(filters.status || 'All') === item ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('')}
        </select>
        <select class="control px-4 py-3 text-sm" data-field="${fieldName('priority')}">
          ${['All', 'Low', 'Medium', 'High', 'Critical'].map((item) => `<option value="${escapeHtml(item)}" ${String(filters.priority || 'All') === item ? 'selected' : ''}>${escapeHtml(item)}</option>`).join('')}
        </select>
        <select class="control px-4 py-3 text-sm" data-field="${fieldName('category')}">
          <option value="All" ${String(filters.category || 'All') === 'All' ? 'selected' : ''}>All Categories</option>
          ${categories.map((category) => `<option value="${escapeHtml(category)}" ${String(filters.category || 'All') === category ? 'selected' : ''}>${escapeHtml(category)}</option>`).join('')}
        </select>
        <select class="control px-4 py-3 text-sm" data-field="${fieldName('sort')}">
          ${[
            ['latest', 'Latest'],
            ['oldest', 'Oldest'],
            ['planned', 'Planned Date'],
            ['duration', 'Duration'],
            ['priority', 'Priority']
          ].map(([value, label]) => `<option value="${escapeHtml(value)}" ${String(filters.sort || 'latest') === value ? 'selected' : ''}>${escapeHtml(label)}</option>`).join('')}
        </select>
      </div>
    </div>
  `;
}

export function renderModal({ title, body, footer = '', width = 'max-w-3xl' }) {
  return `
    <div class="fixed inset-0 z-[90] flex items-center justify-center bg-slate-900/30 px-4 py-6 backdrop-blur-sm">
      <div class="glass-strong w-full ${width} rounded-[2rem] p-5 md:p-6">
        <div class="flex items-center justify-between gap-4 border-b border-ink-200 pb-4">
          <div>
            <h3 class="text-xl font-semibold text-ink-900">${escapeHtml(title)}</h3>
          </div>
          <button class="rounded-xl p-2 text-ink-500 hover:bg-ink-100" data-action="close-modal">
            <i data-lucide="x" class="h-5 w-5"></i>
          </button>
        </div>
        <div class="py-5">${body}</div>
        ${footer ? `<div class="flex flex-wrap items-center justify-end gap-3 border-t border-ink-200 pt-4">${footer}</div>` : ''}
      </div>
    </div>
  `;
}

export function renderToast(message, type = 'info') {
  const styles = {
    info: 'border-sky-200 bg-sky-50 text-sky-700',
    success: 'border-emerald-200 bg-emerald-50 text-emerald-700',
    warning: 'border-amber-200 bg-amber-50 text-amber-700',
    danger: 'border-rose-200 bg-rose-50 text-rose-700'
  };
  return `
    <div class="toast glass-strong rounded-2xl border px-4 py-3 text-sm font-medium ${styles[type] || styles.info}">
      ${escapeHtml(message)}
    </div>
  `;
}

export function renderTable(rows) {
  return `
    <div class="overflow-auto rounded-[1.7rem] border border-ink-200 bg-white/80 scrollbar-thin">
      <table class="min-w-full divide-y divide-ink-200 text-sm">
        ${rows}
      </table>
    </div>
  `;
}

export function renderKeyValueList(items = []) {
  return `
    <dl class="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
      ${items.map((item) => `
        <div class="rounded-2xl border border-ink-200 bg-white/80 p-4">
          <dt class="text-xs uppercase tracking-[0.18em] text-ink-500">${escapeHtml(item.label)}</dt>
          <dd class="mt-2 text-base font-semibold text-ink-900">${escapeHtml(item.value)}</dd>
        </div>
      `).join('')}
    </dl>
  `;
}

export function renderLabelValue(label, value) {
  return `<div><div class="text-xs uppercase tracking-[0.18em] text-ink-500">${escapeHtml(label)}</div><div class="mt-1 text-sm font-semibold text-ink-900">${escapeHtml(value)}</div></div>`;
}

export function renderInlineNote(value) {
  return `<p class="text-sm text-ink-600">${escapeHtml(value)}</p>`;
}

export function renderSubheading(text) {
  return `<div class="text-sm font-semibold uppercase tracking-[0.22em] text-ink-500">${escapeHtml(text)}</div>`;
}

export function renderBadgeSet(items = []) {
  return `<div class="flex flex-wrap gap-2">${items.map((item) => `<span class="rounded-full border border-ink-200 bg-white/80 px-3 py-1 text-xs font-semibold text-ink-600">${escapeHtml(item)}</span>`).join('')}</div>`;
}

export function renderDateText(value) {
  return formatDate(value);
}

export function renderWorkDuration(minutes) {
  return `${formatMinutes(minutes)}<span class="ml-2 text-xs font-medium text-ink-500">(${formatHours(minutes)})</span>`;
}
