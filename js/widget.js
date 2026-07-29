/**
 * Floating Work Widget
 * Appears while a ticket is active (Working or Paused) and stays visible
 * until the ticket is completed or archived.
 * Shows: live timer, quick actions (Pause / Complete / Open Dashboard),
 * and an inline subtask checklist.
 */

import { escapeHtml } from './utils.js';

function _formatClock(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

// ── DOM root ────────────────────────────────────────────────────────────────
const WIDGET_ID = 'ewt-widget';
const WIDGET_POSITION_KEY = 'ewt-widget-position-v1';
const WIDGET_DEFAULT_OFFSET = 24;
const WIDGET_MIN_EDGE_GAP = 12;
const WIDGET_HEADER_HEIGHT = 48;

let _ticket       = null;   // current working or paused ticket
let _timerHandle  = null;   // setInterval id
let _onPause      = null;   // async () => void
let _onResume     = null;   // async () => void
let _onComplete   = null;   // async () => void
let _onToggle     = null;   // async (subtaskId) => void
let _expanded     = false;
let _subtasksOpen = false;
let _dragState    = null;
let _suppressNextClick = false;
let _positionListenerBound = false;

function _readSavedPosition() {
  try {
    const raw = localStorage.getItem(WIDGET_POSITION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!Number.isFinite(parsed?.left) || !Number.isFinite(parsed?.top)) return null;
    return { left: parsed.left, top: parsed.top };
  } catch (_) {
    return null;
  }
}

function _savePosition(position) {
  try {
    localStorage.setItem(WIDGET_POSITION_KEY, JSON.stringify({
      left: Math.round(position.left),
      top: Math.round(position.top)
    }));
  } catch (_) {}
}

function _clearPosition(root) {
  root.style.left = '';
  root.style.top = '';
  root.style.right = `${WIDGET_DEFAULT_OFFSET}px`;
  root.style.bottom = `${WIDGET_DEFAULT_OFFSET}px`;
}

function _clampPosition(root, position) {
  const rect = root.getBoundingClientRect();
  const width = rect.width || 280;
  const height = rect.height || 80;
  const maxLeft = Math.max(WIDGET_MIN_EDGE_GAP, window.innerWidth - width - WIDGET_MIN_EDGE_GAP);
  const maxTop = Math.max(WIDGET_MIN_EDGE_GAP, window.innerHeight - height - WIDGET_MIN_EDGE_GAP);
  return {
    left: Math.min(Math.max(position.left, WIDGET_MIN_EDGE_GAP), maxLeft),
    top: Math.min(Math.max(position.top, WIDGET_MIN_EDGE_GAP), maxTop)
  };
}

function _applyPosition(root, position) {
  const next = _clampPosition(root, position);
  root.style.left = `${next.left}px`;
  root.style.top = `${next.top}px`;
  root.style.right = 'auto';
  root.style.bottom = 'auto';
  root.dataset.widgetPosition = 'custom';
  return next;
}

function _getCurrentPosition(root) {
  const rect = root.getBoundingClientRect();
  return { left: rect.left, top: rect.top };
}

function _ensurePositionListener() {
  if (_positionListenerBound) return;
  _positionListenerBound = true;
  window.addEventListener('resize', () => {
    const saved = _readSavedPosition();
    if (!saved) return;
    const root = document.getElementById(WIDGET_ID);
    if (!root || !document.body.contains(root)) return;
    _applyPosition(root, saved);
  });
}

// ── Public API ───────────────────────────────────────────────────────────────

/**
 * Mount or update the widget.
 * @param {object} ticket   - The currently working ticket (or null to hide).
 * @param {object} handlers - { onPause, onComplete, onToggleSubtask }
 */
export function mountWidget(ticket, handlers = {}) {
  _ticket   = ticket;
  _onPause  = handlers.onPause    || (() => {});
  _onResume = handlers.onResume   || (() => {});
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

  _ensurePositionListener();
  _render(root);
  const savedPosition = _readSavedPosition();
  if (savedPosition) {
    _applyPosition(root, savedPosition);
  } else if (!root.style.left || !root.style.top) {
    _clearPosition(root);
  }
  _startTimer();
}

/** Remove the widget entirely. */
export function destroyWidget() {
  _stopTimer();
  const root = document.getElementById(WIDGET_ID);
  if (root) root.remove();
  _ticket       = null;
  _expanded     = false;
  _subtasksOpen = false;
  _dragState    = null;
}

/** Call after a subtask toggle to refresh the checklist in-place. */
export function refreshWidget(ticket) {
  if (!ticket) { destroyWidget(); return; }
  _ticket = ticket;
  const root = document.getElementById(WIDGET_ID);
  if (root) _render(root);
}

// ── Rendering ────────────────────────────────────────────────────────────────

const STATUSES_WORKING = 'Working';
const STATUSES_PAUSED  = 'Paused';

function _elapsedSeconds() {
  const storedSeconds = Number(_ticket?.total_working_seconds);
  const minuteFallback = Number(_ticket?.total_working_minutes || 0) * 60;
  const baseSeconds = Math.max(0, Number.isFinite(storedSeconds) ? storedSeconds : minuteFallback);
  if (_ticket?.status === STATUSES_WORKING && _ticket?.started_at) {
    return baseSeconds + Math.max(0, Math.floor((Date.now() - new Date(_ticket.started_at).getTime()) / 1000));
  }
  return baseSeconds;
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
  const secs    = _elapsedSeconds();
  const title   = _ticket?.title || 'Working…';
  const isPaused = _ticket?.status === STATUSES_PAUSED;
  const hasSubs = (_ticket?.subtasks || []).filter(st => st.title).length > 0;
  const clock   = _formatClock(secs);

  root.innerHTML = `
    <!-- Collapsed bubble -->
    <button class="ewt-bubble ${isPaused ? 'ewt-bubble--paused' : ''} ${_expanded ? 'ewt-bubble--hidden' : ''}" data-widget-action="toggle-expand" data-widget-drag-handle="true" title="${isPaused ? 'Paused — drag to move, click to open' : 'Open work widget'}">
      <span class="ewt-bubble-ring ${isPaused ? 'ewt-bubble-ring--paused' : ''}"></span>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
        ${isPaused
          ? '<rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/>'
          : '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>'}
      </svg>
      <span class="ewt-bubble-timer" id="ewt-bubble-timer">${clock}</span>
    </button>

    <!-- Expanded panel -->
    <div class="ewt-panel ${_expanded ? '' : 'ewt-panel--hidden'}">
      <!-- Header -->
      <div class="ewt-panel-header ${isPaused ? 'ewt-panel-header--paused' : ''}" data-widget-drag-handle="true" title="Drag widget">
        <span class="ewt-drag-grip" aria-hidden="true">
          <span></span><span></span><span></span>
          <span></span><span></span><span></span>
        </span>
        <div class="ewt-panel-dot ${isPaused ? 'ewt-panel-dot--paused' : ''}"></div>
        <div class="ewt-panel-title" title="${escapeHtml(title)}">${escapeHtml(title)}</div>
        <span class="ewt-status-chip ${isPaused ? 'ewt-status-chip--paused' : 'ewt-status-chip--working'}">${isPaused ? 'Paused' : 'Working'}</span>
        <button class="ewt-panel-close" data-widget-action="toggle-expand" title="Minimise">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round">
            <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
          </svg>
        </button>
      </div>

      <!-- Timer -->
      <div class="ewt-timer-row">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" class="ewt-timer-icon ${isPaused ? 'ewt-timer-icon--paused' : ''}">
          <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
        </svg>
        <span class="ewt-timer-value" id="ewt-panel-timer">${clock}</span>
        <span class="ewt-timer-label">${isPaused ? 'total logged' : 'elapsed'}</span>
      </div>

      <!-- Quick actions -->
      <div class="ewt-actions">
        ${isPaused ? `
          <button class="ewt-btn ewt-btn--resume" data-widget-action="resume">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polygon points="5 3 19 12 5 21 5 3"/></svg>
            Resume
          </button>
        ` : `
          <button class="ewt-btn ewt-btn--secondary" data-widget-action="pause">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
            Pause
          </button>
        `}
        <button class="ewt-btn ewt-btn--primary" data-widget-action="complete">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          Complete
        </button>
        <a href="#dashboard" class="ewt-btn ewt-btn--ghost" data-widget-action="open-dashboard" aria-label="Open dashboard" title="Open dashboard">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>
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

function _startTimer() {
  _stopTimer();
  _timerHandle = setInterval(() => {
    // Only tick live when Working; Paused shows static accumulated time
    if (_ticket?.status !== STATUSES_WORKING) return;
    const clock = _formatClock(_elapsedSeconds());
    const t1 = document.getElementById('ewt-bubble-timer');
    const t2 = document.getElementById('ewt-panel-timer');
    if (t1) t1.textContent = clock;
    if (t2) t2.textContent = clock;
  }, 1000); // tick every second
}

function _stopTimer() {
  if (_timerHandle) { clearInterval(_timerHandle); _timerHandle = null; }
}

// ── Events ───────────────────────────────────────────────────────────────────

function _startDrag(root, handle, event) {
  if (event.button !== 0) return;
  if (event.target.closest('[data-widget-action]')) return;

  const startRect = root.getBoundingClientRect();
  const isCustom = root.dataset.widgetPosition === 'custom';
  const estimatedWidth = Math.max(startRect.width, 280);
  const estimatedHeight = Math.max(startRect.height, 80);
  const startLeft = isCustom ? startRect.left : Math.max(WIDGET_MIN_EDGE_GAP, window.innerWidth - estimatedWidth - WIDGET_DEFAULT_OFFSET);
  const startTop = isCustom ? startRect.top : Math.max(WIDGET_MIN_EDGE_GAP, window.innerHeight - estimatedHeight - WIDGET_DEFAULT_OFFSET);

  if (!isCustom) {
    root.style.left = `${startLeft}px`;
    root.style.top = `${startTop}px`;
    root.style.right = 'auto';
    root.style.bottom = 'auto';
  }

  _dragState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    startLeft,
    startTop,
    moved: false,
    handle
  };

  handle.setPointerCapture?.(event.pointerId);
  root.classList.add('ewt-widget--dragging');
  event.preventDefault();
}

function _moveDrag(root, event) {
  if (!_dragState || event.pointerId !== _dragState.pointerId) return;
  const deltaX = event.clientX - _dragState.startX;
  const deltaY = event.clientY - _dragState.startY;
  if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) {
    _dragState.moved = true;
  }
  if (!_dragState.moved) return;

  const next = _clampPosition(root, {
    left: _dragState.startLeft + deltaX,
    top: _dragState.startTop + deltaY
  });
  root.style.left = `${next.left}px`;
  root.style.top = `${next.top}px`;
  root.style.right = 'auto';
  root.style.bottom = 'auto';
}

function _endDrag(root, event) {
  if (!_dragState || event.pointerId !== _dragState.pointerId) return;
  const wasMoved = _dragState.moved;
  const next = _clampPosition(root, {
    left: parseFloat(root.style.left) || root.getBoundingClientRect().left,
    top: parseFloat(root.style.top) || root.getBoundingClientRect().top
  });
  _applyPosition(root, next);
  _savePosition(next);
  _dragState.handle?.releasePointerCapture?.(event.pointerId);
  root.classList.remove('ewt-widget--dragging');
  _dragState = null;
  if (wasMoved) {
    _suppressNextClick = true;
    setTimeout(() => { _suppressNextClick = false; }, 0);
  }
}

function _bindEvents(root) {
  root.addEventListener('pointerdown', (event) => {
    const handle = event.target.closest('[data-widget-drag-handle="true"]');
    if (!handle) return;
    _startDrag(root, handle, event);
  });

  root.addEventListener('pointermove', (event) => {
    _moveDrag(root, event);
  });

  root.addEventListener('pointerup', (event) => {
    _endDrag(root, event);
  });

  root.addEventListener('pointercancel', (event) => {
    _endDrag(root, event);
  });

  root.addEventListener('click', async (e) => {
    if (_suppressNextClick) {
      e.preventDefault();
      e.stopPropagation();
      return;
    }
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
      if (action === 'resume') {
        try { await _onResume(); } catch (_) {}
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
  z-index: 2147483647;
  font-family: "Inter", "Segoe UI", system-ui, sans-serif;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 10px;
  pointer-events: none;
}
#ewt-widget.ewt-widget--dragging {
  user-select: none;
}
#ewt-widget * { box-sizing: border-box; }
#ewt-widget button, #ewt-widget a, #ewt-widget label { pointer-events: all; }

/* ── Collapsed bubble ── */
.ewt-bubble {
  position: relative;
  width: 62px;
  height: 62px;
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
  touch-action: none;
  cursor: grab;
}
.ewt-bubble:active { cursor: grabbing; }
.ewt-bubble--paused {
  background: linear-gradient(135deg, #7c3aed 0%, #a78bfa 100%);
  box-shadow: 0 4px 20px rgba(124,58,237,0.35);
}
.ewt-bubble--paused:hover { box-shadow: 0 6px 28px rgba(124,58,237,0.50); }
.ewt-bubble:hover { transform: scale(1.08); box-shadow: 0 6px 28px rgba(13,148,136,0.50); }
.ewt-bubble svg { width: 18px; height: 18px; }
.ewt-bubble-timer { font-size: 0.55rem; font-weight: 800; letter-spacing: 0.01em; line-height: 1; font-variant-numeric: tabular-nums; }
.ewt-bubble--hidden { display: none; }

/* Pulse ring */
.ewt-bubble-ring {
  position: absolute;
  inset: -4px;
  border-radius: 50%;
  border: 2px solid rgba(20,184,166,0.50);
  animation: ewtPulse 2.4s ease-in-out infinite;
}
.ewt-bubble-ring--paused {
  border-color: rgba(124,58,237,0.45);
  animation: ewtPulsePaused 3s ease-in-out infinite;
}
@keyframes ewtPulse {
  0%   { transform: scale(1);    opacity: 0.7; }
  60%  { transform: scale(1.22); opacity: 0; }
  100% { transform: scale(1);    opacity: 0; }
}
@keyframes ewtPulsePaused {
  0%,100% { opacity: 0.5; }
  50%     { opacity: 0.1; }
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
  cursor: grab;
}
.ewt-panel-header--paused {
  background: linear-gradient(135deg, rgba(124,58,237,0.07) 0%, transparent 100%);
}
.ewt-panel-header:active { cursor: grabbing; }
.ewt-drag-grip {
  display: grid;
  grid-template-columns: repeat(2, 4px);
  gap: 2px 3px;
  padding: 2px 4px 2px 0;
  opacity: 0.65;
  flex-shrink: 0;
}
.ewt-drag-grip span {
  width: 4px;
  height: 4px;
  border-radius: 999px;
  background: currentColor;
  opacity: 0.7;
}
.ewt-panel-dot {
  width: 8px; height: 8px;
  border-radius: 50%;
  background: #14b8a6;
  flex-shrink: 0;
  animation: ewtPulse 2.4s ease-in-out infinite;
}
.ewt-panel-dot--paused {
  background: #a78bfa;
  animation: ewtPulsePaused 3s ease-in-out infinite;
}
.ewt-status-chip {
  font-size: 0.60rem;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  border-radius: 999px;
  padding: 2px 7px;
  flex-shrink: 0;
}
.ewt-status-chip--working { background: rgba(13,148,136,0.12); color: #0d9488; }
.ewt-status-chip--paused  { background: rgba(124,58,237,0.12); color: #7c3aed; }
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
.ewt-timer-icon--paused { color: #7c3aed; }
.ewt-timer-value {
  font-size: 1.30rem;
  font-weight: 800;
  color: #0f172a;
  letter-spacing: -0.01em;
  line-height: 1;
  font-variant-numeric: tabular-nums;
  font-family: "Inter", ui-monospace, monospace;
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
.ewt-btn--resume {
  background: linear-gradient(135deg, #7c3aed 0%, #a78bfa 100%);
  color: #fff;
  box-shadow: 0 2px 8px rgba(124,58,237,0.28);
}
.ewt-btn--resume:hover { filter: brightness(1.08); }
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
