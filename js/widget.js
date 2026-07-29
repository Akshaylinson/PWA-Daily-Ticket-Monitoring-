/**
 * Floating Work Widget
 * Appears only when a ticket is in Working status.
 * Shows: live timer, quick actions (Pause / Complete / Open Dashboard),
 * and an inline subtask checklist.
 */

import { escapeHtml, formatMinutes } from './utils.js';

// ── DOM root ────────────────────────────────────────────────────────────────
const WIDGET_ID = 'ewt-widget';

let _ticket       = null;   // current working ticket
let _timerHandle  = null;   // setInterval id
let _onPause      = null;   // async () => void
let _onComplete   = null;   // async () => void
let _onToggle     = null;   // async (subtaskId) => void
let _expanded     = false;
let _subtasksOpen = false;

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Mount or update the widget.
 * @param {object} ticket   - The currently working ticket (or null to hide).
 * @param {object} handlers - { onPause, onComplete, onToggleSubtask }
 */
export function mountWidget(ticket, handlers = {}) {
  _ticket     = ticket;
  _onPause    = handlers.onPause    || (() => {});
  _onComplete = handlers.onComplete || (() => {});
  _onToggle   = handlers.onToggleSubtask || (() => {});

  if (!ticket) {
    destroyWidget();
    return;
  }

  let root = document.getElementById(WIDGET_ID);
  if (!root) {
    root = document.createElement('div');
    root.id = WIDGET_ID;
    document.body.appendChild(root);
    _bindEvents(root);
  }

  _render(root);
  _startTimer(root);
}

/** Remove the widget entirely. */
export function destroyWidget() {
  _stopTimer();
  const root = document.getElementById(WIDGET_ID);
  if (root) root.remove();
  _ticket       = null;
  _expanded     = false;
  _subtasksOpen = false;
}

/** Call after a subtask toggle to refresh the checklist in-place. */
export function refreshWidget(ticket) {
  if (!ticket) { destroyWidget(); return; }
  _ticket = ticket;
  const root = document.getElementById(WIDGET_ID);
  if (root) _render(root);
}

// ── Rendering ────────────────────────────────────────────────────────────────

function _elapsed() {
  if (!_ticket?.started_at) return 0;
  return Math.max(0, Math.round((Date.now() - new Date(_ticket.started_at).getTime()) / 60000));
}

function _subtaskRows() {
  const subtasks = (_ticket?.subtasks || []).filter(st => st.title);
  if (!subtasks.length) {
    return `<p class="ewt-w-empty">No subtasks for this ticket.</p>`;
  }
  return subtasks.map(st => `
    <label class="ewt-w-subtask ${st.done || st.completed ? 'ewt-w-subtask--done' : ''}">
      <input type="checkbox" data-widget-subtask="${escapeHtml(st.id)}" ${st.done || st.completed ? 'checked' : ''} />
      <span>${escapeHtml(st.title)}</span>
    </label>
  `).join('');
}

function _progressBar() {
  const p = _ticket?.subtask_progress;
  if (!p) return '';
  return `
    <div class="ewt-w-progress-wrap">
      <div class="ewt-w-progress-bar" style="width:${p.pct}%"></div>
    </div>
    <span class="ewt-w-progress-label">${p.done}/${p.total} subtasks</span>
  `;
}

function _render(root) {
  const mins    = _elapsed();
  const title   = _ticket?.title || 'Working…';
  const hasSubs = (_ticket?.subtasks || []).filter(st => st.title).length > 0;

  root.innerHTML = `
    <!-- Collapsed bubble -->
    <button class="ewt-bubble ${_expanded ? 'ewt-bubble--hidden' : ''}" data-widget-action="toggle-expand" title="Open work widget">
      <span class="ewt-bubble-ring"></span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
      </svg>
      <span class="ewt-bubble-timer" id="ewt-bubble-timer">${formatMinutes(mins)}</span>
    </button>

    <!-- Expanded panel -->
    <div class="ewt-panel ${_expanded ? '' : 'ewt-panel--hidden'}">
      <!-- Header -->
      <div class="ewt-panel-header">
        <div class="ewt-panel-dot"></div>
        <div class="ewt-panel-title" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
        <button class="ewt-panel-close" data-widget-action="toggle-expand" title="Minimise">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      <!-- Timer -->
      <div class="ewt-timer-row">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ewt-timer-icon">
          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
        </svg>
        <span class="ewt-timer-value" id="ewt-panel-timer">${formatMinutes(mins)}</span>
        <span class="ewt-timer-label">elapsed</span>
      </div>

      <!-- Quick actions -->
      <div class="ewt-actions">
        <button class="ewt-btn ewt-btn--secondary" data-widget-action="pause">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
          Pause
        </button>
        <button class="ewt-btn ewt-btn--primary" data-widget-action="complete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          Complete
        </button>
        <a href="#dashboard" class="ewt-btn ewt-btn--ghost" data-widget-action="open-dashboard">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
          Dashboard
        </a>
      </div>

      <!-- Subtasks toggle -->
      ${hasSubs ? `
        <button class="ewt-subtasks-toggle" data-widget-action="toggle-subtasks">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 11 12 14 22 4"/><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11"/></svg>
          Subtasks
          <span class="ewt-subtasks-badge">${(_ticket?.subtask_progress?.done ?? 0)}/${(_ticket?.subtask_progress?.total ?? (_ticket?.subtasks?.filter(s=>s.title).length ?? 0))}</span>
          <svg class="ewt-chevron ${_subtasksOpen ? 'ewt-chevron--open' : ''}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><polyline points="6 9 12 15 18 9"/></svg>
        </button>
        <div class="ewt-subtasks-panel ${_subtasksOpen ? '' : 'ewt-subtasks-panel--hidden'}">
          <div class="ewt-progress-row">
            ${_progressBar()}
          </div>
          <div class="ewt-subtasks-list">
            ${_subtaskRows()}
          </div>
        </div>
      ` : ''}
    </div>
  `;

  // inject styles once
  if (!document.getElementById('ewt-widget-styles')) {
    const style = document.createElement('style');
    style.id = 'ewt-widget-styles';
    style.textContent = _css();
    document.head.appendChild(style);
  }
}

// ── Timer ────────────────────────────────────────────────────────────────────

function _startTimer(root) {
  _stopTimer();
  _timerHandle = setInterval(() => {
    const mins = _elapsed();
    const t1 = document.getElementById('ewt-bubble-timer');
    const t2 = document.getElementById('ewt-panel-timer');
    if (t1) t1.textContent = formatMinutes(mins);
    if (t2) t2.textContent = formatMinutes(mins);
  }, 30000); // refresh every 30 s (lightweight)
}

function _stopTimer() {
  if (_timerHandle) { clearInterval(_timerHandle); _timerHandle = null; }
}

// ── Events ───────────────────────────────────────────────────────────────────

function _bindEvents(root) {
  root.addEventListener('click', async (e) => {
    const btn = e.target.closest('[data-widget-action]');
    if (btn) {
      const action = btn.dataset.widgetAction;
      if (action === 'toggle-expand') {
        _expanded = !_expanded;
        _render(root);
        return;
      }
      if (action === 'toggle-subtasks') {
        _subtasksOpen = !_subtasksOpen;
        _render(root);
        return;
      }
      if (action === 'pause') {
        try { await _onPause(); } catch (_) {}
        return;
      }
      if (action === 'complete') {
        try { await _onComplete(); } catch (_) {}
        return;
      }
      if (action === 'open-dashboard') {
        _expanded = false;
        _render(root);
        return;
      }
    }

    // subtask checkbox
    const cb = e.target.closest('[data-widget-subtask]');
    if (cb) {
      const subtaskId = cb.dataset.widgetSubtask;
      try { await _onToggle(subtaskId); } catch (_) {}
    }
  });
}

// ── CSS ──────────────────────────────────────────────────────────────────────

function _css() {
  return `
/* ── Widget host ── */
#ewt-widget {
  position: fixed;
  bottom: 24px;
  right: 24px;
  z-index: 9999;
  font-family: "Inter", "Segoe UI", system-ui, sans-serif;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}
#ewt-widget * { box-sizing: border-box; }
#ewt-widget button, #ewt-widget a, #ewt-widget label { pointer-events: all; }

/* ── Collapsed bubble ── */
.ewt-bubble {
  position: relative;
  width: 56px;
  height: 56px;
  border-radius: 50%;
  background: linear-gradient(135deg, #0f766e 0%, #14b8a6 100%);
  color: #fff;
  border: none;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  box-shadow: 0 4px 20px rgba(13,148,136,0.40);
  transition: transform 180ms ease, box-shadow 180ms ease;
  pointer-events: all;
}
.ewt-bubble:hover { transform: scale(1.08); box-shadow: 0 6px 28px rgba(13,148,136,0.50); }
.ewt-bubble svg { width: 20px; height: 20px; }
.ewt-bubble-timer { font-size: 0.60rem; font-weight: 700; letter-spacing: 0.02em; line-height: 1; }
.ewt-bubble--hidden { display: none; }

/* Pulse ring */
.ewt-bubble-ring {
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2px solid rgba(20,184,166,0.50);
  animation: ewtPulse 2.4s ease-in-out infinite;
}
@keyframes ewtPulse {
  0%   { transform: scale(1);    opacity: 0.7; }
  60%  { transform: scale(1.22); opacity: 0; }
  100% { transform: scale(1);    opacity: 0; }
}

/* ── Expanded panel ── */
.ewt-panel {
  width: 280px;
  background: rgba(255,255,255,0.97);
  border: 1px solid rgba(226,232,240,0.80);
  border-radius: 1.25rem;
  box-shadow: 0 12px 40px rgba(15,23,42,0.14), 0 2px 8px rgba(15,23,42,0.06);
  overflow: hidden;
  pointer-events: all;
  animation: ewtSlideUp 200ms ease-out;
}
.ewt-panel--hidden { display: none; }
@keyframes ewtSlideUp {
  from { opacity: 0; transform: translateY(12px); }
  to   { opacity: 1; transform: translateY(0); }
}

/* Panel header */
.ewt-panel-header {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px 10px;
  border-bottom: 1px solid rgba(226,232,240,0.60);
  background: linear-gradient(135deg, rgba(13,148,136,0.06) 0%, transparent 100%);
}
.ewt-panel-dot {
  width: 8px; height: 8px;
  border-radius: 50%;
  background: #14b8a6;
  flex-shrink: 0;
  box-shadow: 0 0 0 0 rgba(20,184,166,0.4);
  animation: ewtPulse 2.4s ease-in-out infinite;
}
.ewt-panel-title {
  flex: 1;
  font-size: 0.82rem;
  font-weight: 700;
  color: #0f172a;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ewt-panel-close {
  width: 26px; height: 26px;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: #94a3b8;
  cursor: pointer;
  display: flex; align-items: center; justify-content: center;
  transition: background 140ms ease, color 140ms ease;
  flex-shrink: 0;
}
.ewt-panel-close:hover { background: rgba(15,23,42,0.06); color: #0f172a; }
.ewt-panel-close svg { width: 14px; height: 14px; }

/* Timer row */
.ewt-timer-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 12px 14px 8px;
}
.ewt-timer-icon { width: 16px; height: 16px; color: #0d9488; flex-shrink: 0; }
.ewt-timer-value {
  font-size: 1.45rem;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: -0.03em;
  line-height: 1;
}
.ewt-timer-label { font-size: 0.70rem; color: #94a3b8; font-weight: 500; margin-top: 2px; }

/* Actions */
.ewt-actions {
  display: flex;
  gap: 6px;
  padding: 6px 14px 12px;
}
.ewt-btn {
  flex: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 4px;
  border-radius: 0.625rem;
  font-size: 0.72rem;
  font-weight: 700;
  padding: 7px 6px;
  border: none;
  cursor: pointer;
  text-decoration: none;
  transition: filter 140ms ease, transform 140ms ease;
  white-space: nowrap;
}
.ewt-btn:active { transform: scale(0.96); }
.ewt-btn svg { width: 13px; height: 13px; flex-shrink: 0; }
.ewt-btn--primary {
  background: linear-gradient(135deg, #0f766e 0%, #0d9488 100%);
  color: #fff;
  box-shadow: 0 2px 8px rgba(13,148,136,0.28);
}
.ewt-btn--primary:hover { filter: brightness(1.06); }
.ewt-btn--secondary {
  background: rgba(245,158,11,0.10);
  color: #b45309;
  border: 1px solid rgba(245,158,11,0.25);
}
.ewt-btn--secondary:hover { background: rgba(245,158,11,0.16); }
.ewt-btn--ghost {
  background: rgba(15,23,42,0.04);
  color: #475569;
  border: 1px solid rgba(203,213,225,0.60);
}
.ewt-btn--ghost:hover { background: rgba(15,23,42,0.08); }

/* Subtasks toggle */
.ewt-subtasks-toggle {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 9px 14px;
  border: none;
  border-top: 1px solid rgba(226,232,240,0.60);
  background: rgba(248,250,252,0.80);
  font-size: 0.75rem;
  font-weight: 700;
  color: #475569;
  cursor: pointer;
  text-align: left;
  transition: background 140ms ease;
}
.ewt-subtasks-toggle:hover { background: rgba(241,245,249,0.90); }
.ewt-subtasks-toggle svg:first-child { width: 14px; height: 14px; color: #0d9488; flex-shrink: 0; }
.ewt-subtasks-badge {
  margin-left: auto;
  background: rgba(13,148,136,0.10);
  color: #0d9488;
  border-radius: 999px;
  padding: 1px 7px;
  font-size: 0.68rem;
  font-weight: 700;
}
.ewt-chevron { width: 14px; height: 14px; flex-shrink: 0; transition: transform 200ms ease; }
.ewt-chevron--open { transform: rotate(180deg); }

/* Subtasks panel */
.ewt-subtasks-panel {
  border-top: 1px solid rgba(226,232,240,0.50);
  max-height: 220px;
  overflow-y: auto;
  scrollbar-width: thin;
}
.ewt-subtasks-panel--hidden { display: none; }
.ewt-progress-row {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 14px 4px;
}
.ewt-w-progress-wrap {
  flex: 1;
  height: 4px;
  background: rgba(226,232,240,0.80);
  border-radius: 999px;
  overflow: hidden;
}
.ewt-w-progress-bar {
  height: 100%;
  background: linear-gradient(90deg, #0f766e, #14b8a6);
  border-radius: 999px;
  transition: width 300ms ease;
}
.ewt-w-progress-label { font-size: 0.68rem; font-weight: 700; color: #64748b; white-space: nowrap; }
.ewt-subtasks-list { padding: 4px 14px 12px; display: flex; flex-direction: column; gap: 6px; }
.ewt-w-subtask {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  font-size: 0.78rem;
  color: #334155;
  cursor: pointer;
  line-height: 1.4;
}
.ewt-w-subtask input[type="checkbox"] {
  margin-top: 2px;
  width: 14px; height: 14px;
  accent-color: #0d9488;
  flex-shrink: 0;
  cursor: pointer;
}
.ewt-w-subtask--done span { text-decoration: line-through; color: #94a3b8; }
.ewt-w-empty { font-size: 0.75rem; color: #94a3b8; padding: 10px 14px; margin: 0; }
`;
}
