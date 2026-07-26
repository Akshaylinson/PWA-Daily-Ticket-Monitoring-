export const APP_NAME = 'Employee Work Tracker';
export const APP_VERSION = '1.0.0';
export const DB_NAME = 'EmployeeTracker';
export const DB_VERSION = 5;

export const STORES = {
  tickets: 'tickets',
  settings: 'settings',
  history: 'history',
  journal: 'journal',
  stickyNotes: 'stickyNotes',
  profile: 'profile',
  presence: 'presence'
};

export const STATUSES = {
  PLANNED: 'Planned',
  WORKING: 'Working',
  PAUSED: 'Paused',
  COMPLETED: 'Completed',
  ARCHIVED: 'Archived'
};

export const ROUTES = [
  { key: 'dashboard', label: 'Dashboard', icon: 'layout-dashboard' },
  { key: 'today', label: "Today's Work", icon: 'calendar-clock' },
  { key: 'tickets', label: 'Tickets', icon: 'ticket' },
  { key: 'history', label: 'History', icon: 'history' },
  { key: 'journal', label: 'Notes / Journal', icon: 'notebook-text' },
  { key: 'analytics', label: 'Analytics', icon: 'chart-column' },
  { key: 'export', label: 'Export', icon: 'package' },
  { key: 'settings', label: 'Settings', icon: 'settings' }
];

export const DEFAULT_SETTINGS = {
  weekStartsOn: 1,
  defaultPriority: 'Medium',
  defaultCategory: 'General',
  workdayTargetMinutes: 480,
  autoArchiveCompleted: false,
  autoRescheduleOverdue: false
};

export const PRIORITIES = ['Low', 'Medium', 'High', 'Critical'];
export const CATEGORIES = [
  'General',
  'Development',
  'Testing',
  'Design',
  'Documentation',
  'Support',
  'Meeting',
  'Research',
  'Maintenance'
];
