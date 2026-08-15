import { STATUSES } from './constants.js';
import { normalizeTicket } from './ticketManager.js';

function isoDate(date) {
  const d = new Date(date);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function todayISO() {
  return isoDate(new Date());
}

function daysBetween(startISO, endISO) {
  const dates = [];
  const cursor = new Date(startISO);
  const end = new Date(endISO);
  while (cursor <= end) {
    dates.push(isoDate(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

function toPresenceDateSet(presenceEntries = []) {
  return new Set(
    (Array.isArray(presenceEntries) ? presenceEntries : [])
      .map((entry) => (typeof entry === 'string' ? entry : entry?.date))
      .filter((date) => typeof date === 'string' && date)
  );
}

// Returns a Set of ISO date strings that are "clear days":
// days where the employee had NO pending/overdue tickets by end of day.
// A day is clear if: no tickets had planned_date === that day with status not completed/archived,
// OR the employee completed everything planned for that day.
export function computeClearDays(tickets, presenceEntries = []) {
  const normalized = tickets.filter(Boolean).map(normalizeTicket);
  const today = todayISO();
  const presenceDays = [...toPresenceDateSet(presenceEntries)]
    .filter((date) => date < today)
    .sort();

  if (!presenceDays.length) return new Set();

  // Build a map: date -> { planned, completed }
  const dayMap = new Map();

  normalized.forEach((ticket) => {
    if (!ticket.planned_date || ticket.planned_date > today) return;
    const date = ticket.planned_date;
    if (!dayMap.has(date)) dayMap.set(date, { planned: 0, completed: 0 });
    const entry = dayMap.get(date);
    entry.planned += 1;
    if (ticket.status === STATUSES.COMPLETED || ticket.status === STATUSES.ARCHIVED) {
      entry.completed += 1;
    }
  });

  const clearDays = new Set();
  presenceDays.forEach((date) => {
    const entry = dayMap.get(date);
    if (!entry) {
      clearDays.add(date);
    } else if (entry.planned > 0 && entry.completed === entry.planned) {
      clearDays.add(date);
    }
  });

  return clearDays;
}

// Compute current streak and longest streak of consecutive clear days (up to yesterday)
export function computeStreaks(clearDays) {
  const today = todayISO();
  const yesterday = isoDate(new Date(Date.now() - 86400000));

  if (!clearDays.size) return { current: 0, longest: 0 };

  const sorted = [...clearDays].sort();

  // Longest streak
  let longest = 0;
  let run = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(sorted[i - 1]);
    const curr = new Date(sorted[i]);
    const diff = Math.round((curr - prev) / 86400000);
    if (diff === 1) {
      run++;
      longest = Math.max(longest, run);
    } else {
      run = 1;
    }
  }
  longest = Math.max(longest, run);

  // Current streak - walk backwards from yesterday
  let current = 0;
  let cursor = new Date(yesterday);
  while (true) {
    const key = isoDate(cursor);
    if (!clearDays.has(key)) break;
    current++;
    cursor.setDate(cursor.getDate() - 1);
  }

  return { current, longest };
}

// Count tickets completed in a single day (max across all days)
function maxCompletedInOneDay(tickets) {
  const map = new Map();
  tickets.filter(Boolean).map(normalizeTicket).forEach((ticket) => {
    if (ticket.status === STATUSES.COMPLETED && ticket.completed_at) {
      const key = isoDate(new Date(ticket.completed_at));
      map.set(key, (map.get(key) || 0) + 1);
    }
  });
  return map.size ? Math.max(...map.values()) : 0;
}

// Check if completion rate was 100% for any 7-day window
function hadPerfectWeek(tickets) {
  const normalized = tickets.filter(Boolean).map(normalizeTicket);
  const today = todayISO();
  const plannedMap = new Map();
  const completedMap = new Map();
  normalized.forEach((ticket) => {
    if (ticket.planned_date && ticket.planned_date < today) {
      plannedMap.set(ticket.planned_date, (plannedMap.get(ticket.planned_date) || 0) + 1);
    }
    if (ticket.status === STATUSES.COMPLETED && ticket.completed_at) {
      const key = isoDate(new Date(ticket.completed_at));
      completedMap.set(key, (completedMap.get(key) || 0) + 1);
    }
  });
  const allDates = [...new Set([...plannedMap.keys()])].sort();
  for (let i = 0; i <= allDates.length - 7; i++) {
    const window = allDates.slice(i, i + 7);
    const totalPlanned = window.reduce((s, d) => s + (plannedMap.get(d) || 0), 0);
    const totalCompleted = window.reduce((s, d) => s + (completedMap.get(d) || 0), 0);
    if (totalPlanned > 0 && totalCompleted >= totalPlanned) return true;
  }
  return false;
}

// Count days with zero overdue tickets in last 14 days
function noOverdueDays(tickets, days = 14) {
  const normalized = tickets.filter(Boolean).map(normalizeTicket);
  const cursor = new Date();
  cursor.setDate(cursor.getDate() - days);
  const range = daysBetween(isoDate(cursor), isoDate(new Date(Date.now() - 86400000)));
  let count = 0;
  range.forEach((date) => {
    const hasOverdue = normalized.some(
      (t) => t.planned_date === date &&
        t.status !== STATUSES.COMPLETED &&
        t.status !== STATUSES.ARCHIVED
    );
    if (!hasOverdue) count++;
  });
  return count;
}

const BADGE_DEFS = [
  {
    id: 'first_clear',
    icon: 'badge-check',
    name: 'First Clear',
    desc: 'First ever clear day - no pending tickets',
    check: (_, clearDays) => clearDays.size >= 1
  },
  {
    id: 'on_fire',
    icon: 'flame',
    name: 'On Fire',
    desc: '3-day clear streak',
    check: (_, __, streaks) => streaks.current >= 3 || streaks.longest >= 3
  },
  {
    id: 'unstoppable',
    icon: 'zap',
    name: 'Unstoppable',
    desc: '7-day clear streak',
    check: (_, __, streaks) => streaks.current >= 7 || streaks.longest >= 7
  },
  {
    id: 'legend',
    icon: 'trophy',
    name: 'Legend',
    desc: '30-day clear streak',
    check: (_, __, streaks) => streaks.current >= 30 || streaks.longest >= 30
  },
  {
    id: 'diamond',
    icon: 'gem',
    name: 'Diamond',
    desc: '60-day clear streak',
    check: (_, __, streaks) => streaks.current >= 60 || streaks.longest >= 60
  },
  {
    id: 'speed_run',
    icon: 'rocket',
    name: 'Speed Run',
    desc: 'Completed 5+ tickets in a single day',
    check: (tickets) => maxCompletedInOneDay(tickets) >= 5
  },
  {
    id: 'sharpshooter',
    icon: 'target',
    name: 'Sharpshooter',
    desc: '100% completion rate across any 7-day window',
    check: (tickets) => hadPerfectWeek(tickets)
  },
  {
    id: 'no_leftovers',
    icon: 'moon',
    name: 'No Leftovers',
    desc: 'Zero overdue tickets for 14 consecutive days',
    check: (tickets, clearDays, streaks) => noOverdueDays(tickets, 14) >= 14
  }
];

export function computeBadges(tickets, clearDays, streaks) {
  return BADGE_DEFS.map((def) => ({
    ...def,
    earned: def.check(tickets, clearDays, streaks)
  }));
}

export function isClearToday(tickets) {
  const today = todayISO();
  const normalized = tickets.filter(Boolean).map(normalizeTicket);
  const todayTickets = normalized.filter(
    (t) => t.planned_date === today && t.status !== STATUSES.ARCHIVED
  );
  if (!todayTickets.length) return { clear: true, reason: 'free' };
  const allDone = todayTickets.every((t) => t.status === STATUSES.COMPLETED);
  return { clear: allDone, reason: allDone ? 'completed' : 'pending' };
}
