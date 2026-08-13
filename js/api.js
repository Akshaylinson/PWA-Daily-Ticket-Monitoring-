import { API_URL, API_SECRET } from './constants.js';

function session() {
  try { return JSON.parse(sessionStorage.getItem('ewt-session') || '{}'); } catch { return {}; }
}

async function request(params = {}, body = null) {
  const qs = new URLSearchParams({ secret: API_SECRET, ...params }).toString();
  const url = `${API_URL}?${qs}`;
  const options = body
    ? { method: 'POST', redirect: 'follow', body: JSON.stringify(body) }
    : { method: 'GET', redirect: 'follow' };
  const res = await fetch(url, options);
  const text = await res.text();
  try { return JSON.parse(text); } catch { throw new Error('Bad response: ' + text.slice(0, 100)); }
}

export function apiGet(action, extra = {}) {
  const { uuid } = session();
  return request({ action, uuid, ...extra });
}

export function apiPost(action, payload = {}) {
  const { uuid } = session();
  return request({ action, uuid }, payload);
}

// Auth
export const apiLogin = (username, password) =>
  request({ action: 'login', username, password });

// Tickets
export const apiGetTickets      = ()        => apiGet('getTickets');
export const apiCreateTicket    = (data)    => apiPost('createTicket', data);
export const apiUpdateTicket    = (data)    => apiPost('updateTicket', data);
export const apiDeleteTicket    = (data)    => apiPost('deleteTicket', data);

// History
export const apiGetHistory      = ()        => apiGet('getHistory');
export const apiAddHistory      = (entry)   => apiPost('addHistory', entry);

// Journal
export const apiGetJournal      = ()        => apiGet('getJournal');
export const apiSaveJournal     = (entry)   => apiPost('saveJournal', entry);
export const apiDeleteJournal   = (data)    => apiPost('deleteJournal', data);

// Sticky notes
export const apiGetStickyNotes  = ()        => apiGet('getStickyNotes');
export const apiSaveStickyNote  = (note)    => apiPost('saveStickyNote', note);
export const apiDeleteStickyNote= (data)    => apiPost('deleteStickyNote', data);

// Settings
export const apiGetSettings     = ()        => apiGet('getSettings');
export const apiSaveSettings    = (data)    => apiPost('saveSettings', data);

// Presence
export const apiUpsertPresence  = (data)    => apiPost('upsertPresence', data);

// Admin
export const apiGetEmployees    = ()        => apiGet('getEmployees');
export const apiCreateEmployee  = (data)    => apiPost('createEmployee', data);
export const apiUpdateEmployee  = (data)    => apiPost('updateEmployee', data);
export const apiDeleteEmployee  = (data)    => apiPost('deleteEmployee', data);
export const apiAssignTicket    = (data)    => apiPost('assignTicket', data);
export const apiGetAllTickets   = ()        => apiGet('getAllTickets');
export const apiGetTeamAnalytics= ()        => apiGet('getTeamAnalytics');
export const apiGetAdminNotes   = ()        => apiGet('getAdminNotes');
export const apiSaveAdminNote   = (data)    => apiPost('saveAdminNote', data);
export const apiDeleteAdminNote = (data)    => apiPost('deleteAdminNote', data);
