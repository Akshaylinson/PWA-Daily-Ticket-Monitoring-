import { STATUSES } from './constants.js';
import { formatMinutes, groupBy, isSameDay, startOfMonth, startOfWeek, sum, todayISO, toDateInputValue } from './utils.js';
import { getTicketMinutes, normalizeTicket } from './ticketManager.js';

function daysBetween(start, end) {
  const dates = [];
  const cursor = new Date(start);
  while (cursor <= end) {
    dates.push(new Date(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return dates;
}

function isoDate(date) {
  return toDateInputValue(date);
}

function dateLabel(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

function weekLabel(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(date);
}

function monthLabel(date) {
  return new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric' }).format(date);
}

function sessionMinuteBuckets(tickets) {
  const buckets = new Map();
  tickets.forEach((ticket) => {
    normalizeTicket(ticket).sessions.forEach((session) => {
      if (!session.start) return;
      const key = isoDate(new Date(session.start));
      buckets.set(key, (buckets.get(key) || 0) + (session.duration || 0));
    });
    const normalized = normalizeTicket(ticket);
    if (normalized.status === STATUSES.WORKING && normalized.started_at) {
      const key = isoDate(new Date());
      buckets.set(key, (buckets.get(key) || 0) + getTicketMinutes(normalized) - normalized.sessions.reduce((total, session) => total + (session.duration || 0), 0));
    }
  });
  return buckets;
}

function groupSessionsByDate(tickets) {
  const map = new Map();
  tickets.forEach((ticket) => {
    const normalized = normalizeTicket(ticket);
    normalized.sessions.forEach((session) => {
      if (!session.start) return;
      const key = isoDate(new Date(session.start));
      map.set(key, (map.get(key) || 0) + (session.duration || 0));
    });
    if (normalized.status === STATUSES.WORKING && normalized.started_at) {
      const key = isoDate(new Date());
      const live = Math.max(0, Math.round((Date.now() - new Date(normalized.started_at).getTime()) / 60000));
      map.set(key, (map.get(key) || 0) + live);
    }
  });
  return map;
}

function completedCountByDate(tickets) {
  const map = new Map();
  tickets.forEach((ticket) => {
    const normalized = normalizeTicket(ticket);
    if (normalized.status === STATUSES.COMPLETED && normalized.completed_at) {
      const key = isoDate(new Date(normalized.completed_at));
      map.set(key, (map.get(key) || 0) + 1);
    }
  });
  return map;
}

function plannedCountByDate(tickets) {
  const map = new Map();
  tickets.forEach((ticket) => {
    const normalized = normalizeTicket(ticket);
    if (normalized.planned_date) {
      map.set(normalized.planned_date, (map.get(normalized.planned_date) || 0) + 1);
    }
  });
  return map;
}

function completionRateSeries(tickets, rangeDates) {
  const completedMap = completedCountByDate(tickets);
  const plannedMap = plannedCountByDate(tickets);
  return rangeDates.map((date) => {
    const key = isoDate(date);
    const completed = completedMap.get(key) || 0;
    const planned = plannedMap.get(key) || 0;
    return planned ? Math.round((completed / planned) * 100) : 0;
  });
}

function latestWindow(days) {
  const end = new Date();
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  return daysBetween(start, end);
}

function weeklyWindows(weeks = 8) {
  const end = new Date();
  const windows = [];
  for (let index = weeks - 1; index >= 0; index -= 1) {
    const weekEnd = new Date(end);
    weekEnd.setDate(end.getDate() - (index * 7));
    const weekStart = new Date(weekEnd);
    weekStart.setDate(weekStart.getDate() - 6);
    windows.push([weekStart, weekEnd]);
  }
  return windows;
}

function monthDays(date = new Date()) {
  const start = startOfMonth(date);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0);
  return daysBetween(start, end);
}

function buildCategoryData(tickets) {
  const buckets = groupBy(tickets.map(normalizeTicket), (ticket) => ticket.category || 'General');
  const labels = Object.keys(buckets);
  const values = labels.map((label) => buckets[label].reduce((total, ticket) => total + getTicketMinutes(ticket), 0));
  return { labels, values };
}

function buildPriorityData(tickets) {
  const buckets = groupBy(tickets.map(normalizeTicket), (ticket) => ticket.priority || 'Medium');
  const labels = Object.keys(buckets);
  const values = labels.map((label) => buckets[label].length);
  return { labels, values };
}

function buildAverageDurationData(tickets) {
  const buckets = groupBy(tickets.map(normalizeTicket), (ticket) => ticket.category || 'General');
  const labels = Object.keys(buckets);
  const values = labels.map((label) => {
    const ticketGroup = buckets[label];
    return ticketGroup.length ? Math.round(sum(ticketGroup, (ticket) => getTicketMinutes(ticket)) / ticketGroup.length) : 0;
  });
  return { labels, values };
}

function pickExtremeTicket(tickets, comparator) {
  const pool = tickets.map(normalizeTicket).filter((ticket) => getTicketMinutes(ticket) > 0);
  if (!pool.length) return null;
  return pool.reduce((best, ticket) => (best === null || comparator(ticket, best) ? ticket : best), null);
}

export function buildAnalytics(tickets = [], settings = {}) {
  const normalized = tickets.map(normalizeTicket);
  const now = new Date();
  const today = todayISO(now);

  const workingTickets = normalized.filter((ticket) => ticket.status === STATUSES.WORKING);
  const pausedTickets = normalized.filter((ticket) => ticket.status === STATUSES.PAUSED);
  const completedTickets = normalized.filter((ticket) => Boolean(ticket.completed_at));
  const plannedTickets = normalized.filter((ticket) => ticket.status === STATUSES.PLANNED);
  const archivedTickets = normalized.filter((ticket) => ticket.status === STATUSES.ARCHIVED);

  const completedToday = completedTickets.filter((ticket) => todayISO(ticket.completed_at) === today);
  const plannedToday = normalized.filter((ticket) => ticket.planned_date === today && ticket.status !== STATUSES.ARCHIVED);
  const pendingTickets = normalized.filter((ticket) => ticket.status === STATUSES.PLANNED && ticket.planned_date >= today);
  const totalWorkingMinutes = sum(normalized, (ticket) => getTicketMinutes(ticket));
  const completedWorkingMinutes = sum(completedTickets, (ticket) => getTicketMinutes(ticket));
  const averageCompletionMinutes = completedTickets.length ? Math.round(completedWorkingMinutes / completedTickets.length) : 0;
  const averageCompletionHours = averageCompletionMinutes / 60;
  const completionPercentage = normalized.length ? Math.round((completedTickets.length / normalized.length) * 100) : 0;
  const longestTicket = pickExtremeTicket(completedTickets, (candidate, best) => getTicketMinutes(candidate) > getTicketMinutes(best));
  const shortestTicket = pickExtremeTicket(completedTickets, (candidate, best) => getTicketMinutes(candidate) < getTicketMinutes(best));

  const categoryBuckets = buildCategoryData(normalized);
  const priorityBuckets = buildPriorityData(normalized);
  const averageDurationBuckets = buildAverageDurationData(normalized);
  const mostWorkedCategoryIndex = categoryBuckets.values.indexOf(Math.max(...categoryBuckets.values, 0));
  const mostWorkedCategory = mostWorkedCategoryIndex >= 0 ? categoryBuckets.labels[mostWorkedCategoryIndex] : 'N/A';

  const dayRange = latestWindow(14);
  const weekWindows = weeklyWindows(8);
  const monthRange = monthDays(now);
  const dailyCompletedMap = completedCountByDate(normalized);
  const dailyHoursMap = groupSessionsByDate(normalized);
  const plannedMap = plannedCountByDate(normalized);

  const dailyCompletion = {
    labels: dayRange.map(dateLabel),
    values: dayRange.map((date) => dailyCompletedMap.get(isoDate(date)) || 0)
  };

  const dailyHoursWorked = {
    labels: dayRange.map(dateLabel),
    values: dayRange.map((date) => Math.round((dailyHoursMap.get(isoDate(date)) || 0) / 60 * 10) / 10)
  };

  const weeklyProgress = {
    labels: weekWindows.map(([start, end]) => `${dateLabel(start)} - ${dateLabel(end)}`),
    values: weekWindows.map(([start, end]) => {
      const dates = daysBetween(start, end);
      const minutes = dates.reduce((total, date) => total + (dailyHoursMap.get(isoDate(date)) || 0), 0);
      return Math.round((minutes / 60) * 10) / 10;
    })
  };

  const monthlyTickets = {
    labels: monthRange.map((date) => String(date.getDate())),
    planned: monthRange.map((date) => plannedMap.get(isoDate(date)) || 0),
    completed: monthRange.map((date) => dailyCompletedMap.get(isoDate(date)) || 0)
  };

  const completionRate = {
    labels: dayRange.map(dateLabel),
    values: completionRateSeries(normalized, dayRange)
  };

  const categoryDistribution = {
    labels: categoryBuckets.labels,
    values: categoryBuckets.values
  };

  const priorityDistribution = {
    labels: priorityBuckets.labels,
    values: priorityBuckets.values
  };

  const averageDuration = {
    labels: averageDurationBuckets.labels,
    values: averageDurationBuckets.values
  };

  return {
    kpis: {
      totalTickets: normalized.length,
      workingNow: workingTickets.length,
      plannedToday: plannedToday.length,
      completedToday: completedToday.length,
      pending: pendingTickets.length,
      paused: pausedTickets.length,
      archived: archivedTickets.length,
      hoursToday: Math.round((dailyHoursMap.get(today) || 0) / 60 * 10) / 10,
      totalWorkingHours: Math.round((totalWorkingMinutes / 60) * 10) / 10,
      averageCompletionHours: Math.round(averageCompletionHours * 10) / 10,
      averageCompletionMinutes,
      completionPercentage,
      longestTicket,
      shortestTicket,
      mostWorkedCategory
    },
    charts: {
      dailyCompletion,
      weeklyProgress,
      monthlyTickets,
      dailyHoursWorked,
      categoryDistribution,
      priorityDistribution,
      averageDuration,
      completionRate
    },
    details: {
      today,
      settings,
      completedTickets,
      plannedTickets,
      workingTickets,
      pausedTickets,
      archivedTickets
    }
  };
}

export function buildStatisticsExport(tickets = [], settings = {}) {
  return buildAnalytics(tickets, settings);
}

export function formatExtremeTicket(ticket) {
  if (!ticket) return '—';
  return `${ticket.title} (${formatMinutes(getTicketMinutes(ticket))})`;
}
