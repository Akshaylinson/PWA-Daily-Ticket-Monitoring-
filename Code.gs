// ============================================================
// Code.gs — Employee Work Tracker v2 Backend
// Deploy as: Web App → Execute as Me → Anyone
// ============================================================

var SPREADSHEET_ID = '1hecQqsZDNw1xQeZhXf3jGTnafIO0CgRne9Pv04JsJNo'; // Set this to your Google Sheet ID
var API_SECRET     = 'EWTCodeless2026'; // Must match js/constants.js

var SHEETS = {
  employees:    'employees',
  tickets:      'tickets',
  history:      'history',
  journal:      'journal',
  stickyNotes:  'sticky_notes',
  settings:     'settings',
  presence:     'presence',
  sessionsLog:  'sessions_log',
  adminNotes:   'admin_notes'
};

// ── Entry points ──────────────────────────────────────────────────────────────

function doGet(e) {
  return handleRequest(e);
}

function doPost(e) {
  return handleRequest(e);
}

function handleRequest(e) {
  try {
    var params = e.parameter || {};
    var secret = params.secret || '';
    if (secret !== API_SECRET) {
      return jsonResponse({ success: false, error: 'Unauthorized' });
    }
    var action = params.action || '';
    var body = {};
    if (e.postData && e.postData.contents) {
      try { body = JSON.parse(e.postData.contents); } catch(ex) { body = {}; }
    }
    return dispatch(action, params, body);
  } catch(err) {
    return jsonResponse({ success: false, error: err.message });
  }
}

function dispatch(action, params, body) {
  switch (action) {
    // Auth
    case 'login':           return actionLogin(params);
    // Employee tickets
    case 'getTickets':      return actionGetTickets(params);
    case 'createTicket':    return actionCreateTicket(params, body);
    case 'updateTicket':    return actionUpdateTicket(params, body);
    case 'deleteTicket':    return actionDeleteTicket(params, body);
    // History
    case 'getHistory':      return actionGetHistory(params);
    case 'addHistory':      return actionAddHistory(params, body);
    // Journal
    case 'getJournal':      return actionGetJournal(params);
    case 'saveJournal':     return actionSaveJournal(params, body);
    case 'deleteJournal':   return actionDeleteJournal(params, body);
    // Sticky notes
    case 'getStickyNotes':  return actionGetStickyNotes(params);
    case 'saveStickyNote':  return actionSaveStickyNote(params, body);
    case 'deleteStickyNote':return actionDeleteStickyNote(params, body);
    // Settings
    case 'getSettings':     return actionGetSettings(params);
    case 'saveSettings':    return actionSaveSettings(params, body);
    // Presence
    case 'upsertPresence':  return actionUpsertPresence(params, body);
    // Admin
    case 'getEmployees':    return actionGetEmployees(params);
    case 'createEmployee':  return actionCreateEmployee(params, body);
    case 'updateEmployee':  return actionUpdateEmployee(params, body);
    case 'deleteEmployee':  return actionDeleteEmployee(params, body);
    // Admin Notes
    case 'getAdminNotes':   return actionGetAdminNotes(params);
    case 'saveAdminNote':   return actionSaveAdminNote(params, body);
    case 'deleteAdminNote': return actionDeleteAdminNote(params, body);
    case 'assignTicket':    return actionAssignTicket(params, body);
    case 'getAllTickets':    return actionGetAllTickets(params);
    case 'getTeamAnalytics':return actionGetTeamAnalytics(params);
    default:
      return jsonResponse({ success: false, error: 'Unknown action: ' + action });
  }
}

// ── Auth ──────────────────────────────────────────────────────────────────────

function actionLogin(params) {
  var username = (params.username || '').trim().toLowerCase();
  var password = params.password || '';
  var sheet = getSheet(SHEETS.employees);
  var rows = sheetToObjects(sheet);
  var emp = rows.find(function(r) { return (r.username || '').toLowerCase() === username; });
  if (!emp) return jsonResponse({ success: false, error: 'Invalid username or password.' });
  var hash = hashPassword(password, emp.password_salt || '');
  if (hash !== emp.password_hash) return jsonResponse({ success: false, error: 'Invalid username or password.' });
  return jsonResponse({ success: true, uuid: emp.uuid, role: emp.role, employee_name: emp.employee_name });
}

// ── Tickets ───────────────────────────────────────────────────────────────────

function actionGetTickets(params) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.tickets);
  var rows = sheetToObjects(sheet).filter(function(r) { return r.employee_uuid === uuid; });
  return jsonResponse({ success: true, tickets: rows.map(deserializeTicket) });
}

function actionCreateTicket(params, body) {
  var sheet = getSheet(SHEETS.tickets);
  var id = body.id || generateId();
  var ticket = Object.assign({
    id: id,
    employee_uuid: body.employee_uuid || params.uuid,
    assigned_by: body.assigned_by || params.uuid,
    title: body.title || '',
    description: body.description || '',
    category: body.category || 'General',
    priority: body.priority || 'Medium',
    status: body.status || 'Planned',
    planned_date: body.planned_date || todayISO(),
    started_at: body.started_at || '',
    completed_at: body.completed_at || '',
    archived_at: body.archived_at || '',
    paused_at: body.paused_at || '',
    total_working_minutes: body.total_working_minutes || 0,
    total_working_seconds: body.total_working_seconds || 0,
    sessions_json: JSON.stringify(body.sessions || []),
    subtasks_json: JSON.stringify(body.subtasks || []),
    completion_notes: body.completion_notes || '',
    feedback_json: JSON.stringify(body.feedback || {}),
    created_timestamp: body.created_timestamp || Date.now(),
    updated_timestamp: body.updated_timestamp || Date.now()
  }, {});
  appendRow(sheet, ticketToRow(ticket));
  return jsonResponse({ success: true, ticket: deserializeTicket(ticket) });
}

function actionUpdateTicket(params, body) {
  var sheet = getSheet(SHEETS.tickets);
  var id = body.id || params.id || '';
  var rowIndex = findRowIndex(sheet, 'id', id);
  if (rowIndex < 0) return jsonResponse({ success: false, error: 'Ticket not found.' });
  var existing = rowToObject(sheet, rowIndex);
  var merged = Object.assign(existing, body, { updated_timestamp: Date.now() });
  if (body.sessions) merged.sessions_json = JSON.stringify(body.sessions);
  if (body.subtasks) merged.subtasks_json = JSON.stringify(body.subtasks);
  if (body.feedback) merged.feedback_json = JSON.stringify(body.feedback);
  updateRow(sheet, rowIndex, ticketToRow(merged));
  return jsonResponse({ success: true, ticket: deserializeTicket(merged) });
}

function actionDeleteTicket(params, body) {
  var sheet = getSheet(SHEETS.tickets);
  var id = body.id || params.id || '';
  var rowIndex = findRowIndex(sheet, 'id', id);
  if (rowIndex >= 0) sheet.deleteRow(rowIndex + 2); // +2: header + 1-based
  return jsonResponse({ success: true });
}

// ── History ───────────────────────────────────────────────────────────────────

function actionGetHistory(params) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.history);
  var rows = sheetToObjects(sheet).filter(function(r) { return r.employee_uuid === uuid; });
  return jsonResponse({ success: true, history: rows });
}

function actionAddHistory(params, body) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.history);
  var entry = Object.assign({ id: generateId(), employee_uuid: uuid, timestamp: Date.now(), date: todayISO(), time: timeNow() }, body);
  appendRow(sheet, historyToRow(entry));
  return jsonResponse({ success: true });
}

// ── Journal ───────────────────────────────────────────────────────────────────

function actionGetJournal(params) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.journal);
  var rows = sheetToObjects(sheet).filter(function(r) { return r.employee_uuid === uuid; });
  return jsonResponse({ success: true, journal: rows });
}

function actionSaveJournal(params, body) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.journal);
  var date = body.date || todayISO();
  var rowIndex = findRowIndexMulti(sheet, { employee_uuid: uuid, date: date });
  var entry = { employee_uuid: uuid, date: date, content: body.content || '', created_timestamp: body.created_timestamp || Date.now(), updated_timestamp: Date.now() };
  if (rowIndex >= 0) {
    updateRow(sheet, rowIndex, journalToRow(entry));
  } else {
    appendRow(sheet, journalToRow(entry));
  }
  return jsonResponse({ success: true });
}

// ── Sticky Notes ──────────────────────────────────────────────────────────────

function actionDeleteJournal(params, body) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.journal);
  var date = body.date || params.date || '';
  var rowIndex = findRowIndexMulti(sheet, { employee_uuid: uuid, date: date });
  if (rowIndex >= 0) sheet.deleteRow(rowIndex + 2);
  return jsonResponse({ success: true });
}

function actionGetStickyNotes(params) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.stickyNotes);
  var rows = sheetToObjects(sheet).filter(function(r) { return r.employee_uuid === uuid; });
  return jsonResponse({ success: true, notes: rows });
}

function actionSaveStickyNote(params, body) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.stickyNotes);
  var id = body.id || generateId();
  var rowIndex = findRowIndex(sheet, 'id', id);
  var note = Object.assign({ id: id, employee_uuid: uuid, title: '', content: '', color: 'mint', created_date: todayISO(), created_timestamp: Date.now(), updated_timestamp: Date.now(), sort_order: 0 }, body, { employee_uuid: uuid, updated_timestamp: Date.now() });
  if (rowIndex >= 0) {
    updateRow(sheet, rowIndex, stickyNoteToRow(note));
  } else {
    appendRow(sheet, stickyNoteToRow(note));
  }
  return jsonResponse({ success: true, note: note });
}

function actionDeleteStickyNote(params, body) {
  var sheet = getSheet(SHEETS.stickyNotes);
  var id = body.id || params.id || '';
  var rowIndex = findRowIndex(sheet, 'id', id);
  if (rowIndex >= 0) sheet.deleteRow(rowIndex + 2);
  return jsonResponse({ success: true });
}

// ── Settings ──────────────────────────────────────────────────────────────────

function actionGetSettings(params) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.settings);
  var rows = sheetToObjects(sheet).filter(function(r) { return r.employee_uuid === uuid; });
  var map = {};
  rows.forEach(function(r) { map[r.key] = r.value; });
  return jsonResponse({ success: true, settings: map });
}

function actionSaveSettings(params, body) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.settings);
  Object.keys(body).forEach(function(key) {
    var rowIndex = findRowIndexMulti(sheet, { employee_uuid: uuid, key: key });
    var row = [uuid, key, String(body[key])];
    if (rowIndex >= 0) { updateRow(sheet, rowIndex, row); }
    else { appendRow(sheet, row); }
  });
  return jsonResponse({ success: true });
}

// ── Presence ──────────────────────────────────────────────────────────────────

function actionUpsertPresence(params, body) {
  var uuid = params.uuid || '';
  var sheet = getSheet(SHEETS.presence);
  var date = body.date || todayISO();
  var rowIndex = findRowIndexMulti(sheet, { employee_uuid: uuid, date: date });
  var row = [uuid, date, body.timestamp || Date.now()];
  if (rowIndex >= 0) { updateRow(sheet, rowIndex, row); }
  else { appendRow(sheet, row); }
  return jsonResponse({ success: true });
}

// ── Admin ─────────────────────────────────────────────────────────────────────

function actionGetEmployees(params) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.employees);
  var rows = sheetToObjects(sheet).map(function(r) {
    return { uuid: r.uuid, employee_name: r.employee_name, username: r.username, role: r.role, created_at: r.created_at };
  });
  return jsonResponse({ success: true, employees: rows });
}

function actionCreateEmployee(params, body) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.employees);
  var salt = generateSalt();
  var hash = hashPassword(body.password || '', salt);
  var emp = {
    uuid: body.uuid || generateId(),
    employee_name: body.employee_name || '',
    username: (body.username || '').toLowerCase(),
    password_hash: hash,
    password_salt: salt,
    role: body.role || 'employee',
    created_at: body.created_at || new Date().toISOString()
  };
  appendRow(sheet, employeeToRow(emp));
  return jsonResponse({ success: true, employee: { uuid: emp.uuid, employee_name: emp.employee_name, username: emp.username, role: emp.role } });
}

function actionUpdateEmployee(params, body) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.employees);
  var rowIndex = findRowIndex(sheet, 'uuid', body.uuid);
  if (rowIndex < 0) return jsonResponse({ success: false, error: 'Employee not found.' });
  var existing = rowToObject(sheet, rowIndex);
  if (body.password) {
    var salt = generateSalt();
    existing.password_hash = hashPassword(body.password, salt);
    existing.password_salt = salt;
  }
  existing.employee_name = body.employee_name || existing.employee_name;
  existing.username = (body.username || existing.username).toLowerCase();
  existing.role = body.role || existing.role;
  updateRow(sheet, rowIndex, employeeToRow(existing));
  return jsonResponse({ success: true });
}

function actionDeleteEmployee(params, body) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.employees);
  var rowIndex = findRowIndex(sheet, 'uuid', body.uuid);
  if (rowIndex >= 0) sheet.deleteRow(rowIndex + 2);
  return jsonResponse({ success: true });
}

function actionGetAdminNotes(params) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.adminNotes);
  var rows = sheetToObjects(sheet);
  return jsonResponse({ success: true, notes: rows });
}

function actionSaveAdminNote(params, body) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.adminNotes);
  var id = body.id || generateId();
  var rowIndex = findRowIndex(sheet, 'id', id);
  var now = new Date().toISOString();
  var note = {
    id: id,
    title: body.title || '',
    description: body.description || '',
    created_at: body.created_at || now,
    updated_at: now
  };
  var row = [note.id, note.title, note.description, note.created_at, note.updated_at];
  if (rowIndex >= 0) { updateRow(sheet, rowIndex, row); }
  else { appendRow(sheet, row); }
  return jsonResponse({ success: true, note: note });
}

function actionDeleteAdminNote(params, body) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.adminNotes);
  var rowIndex = findRowIndex(sheet, 'id', body.id);
  if (rowIndex >= 0) sheet.deleteRow(rowIndex + 2);
  return jsonResponse({ success: true });
}

function actionAssignTicket(params, body) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.tickets);
  var id = generateId();
  var ticket = {
    id: id,
    employee_uuid: body.employee_uuid || '',
    assigned_by: body.assigned_by || params.uuid,
    title: body.title || '',
    description: body.description || '',
    category: body.category || 'General',
    priority: body.priority || 'Medium',
    status: 'Planned',
    planned_date: body.planned_date || todayISO(),
    started_at: '', completed_at: '', archived_at: '', paused_at: '',
    total_working_minutes: 0, total_working_seconds: 0,
    sessions_json: '[]', subtasks_json: '[]',
    completion_notes: '', feedback_json: '{}',
    created_timestamp: Date.now(), updated_timestamp: Date.now()
  };
  appendRow(sheet, ticketToRow(ticket));
  return jsonResponse({ success: true, ticket: deserializeTicket(ticket) });
}

function actionGetAllTickets(params) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.tickets);
  var rows = sheetToObjects(sheet);
  return jsonResponse({ success: true, tickets: rows.map(deserializeTicket) });
}

function actionGetTeamAnalytics(params) {
  requireAdmin(params.uuid);
  var sheet = getSheet(SHEETS.tickets);
  var tickets = sheetToObjects(sheet);
  var totalTickets = tickets.length;
  var completedTickets = tickets.filter(function(t) { return t.status === 'Completed'; }).length;
  var totalMinutes = tickets.reduce(function(s, t) { return s + (Number(t.total_working_minutes) || 0); }, 0);
  var totalHours = Math.round(totalMinutes / 60 * 10) / 10;
  return jsonResponse({ success: true, analytics: { totalTickets: totalTickets, completedTickets: completedTickets, totalHours: totalHours } });
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function requireAdmin(uuid) {
  var sheet = getSheet(SHEETS.employees);
  var rows = sheetToObjects(sheet);
  var emp = rows.find(function(r) { return r.uuid === uuid; });
  if (!emp || emp.role !== 'admin') throw new Error('Admin access required.');
}

function getSpreadsheet() {
  return SpreadsheetApp.openById(SPREADSHEET_ID);
}

function getSheet(name) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    initSheetHeaders(sheet, name);
  }
  return sheet;
}

var HEADERS = {
  employees:   ['uuid','employee_name','username','password_hash','password_salt','role','created_at'],
  tickets:     ['id','employee_uuid','assigned_by','title','description','category','priority','status','planned_date','started_at','completed_at','archived_at','paused_at','total_working_minutes','total_working_seconds','sessions_json','subtasks_json','completion_notes','feedback_json','created_timestamp','updated_timestamp'],
  history:     ['id','employee_uuid','action','ticket_id','ticket_title','status','ticket_category','ticket_priority','duration_minutes','details','date','time','timestamp'],
  journal:     ['employee_uuid','date','content','created_timestamp','updated_timestamp'],
  sticky_notes:['id','employee_uuid','title','content','color','created_date','created_timestamp','updated_timestamp','sort_order'],
  settings:    ['employee_uuid','key','value'],
  presence:    ['employee_uuid','date','timestamp'],
  sessions_log:['id','employee_uuid','ticket_id','start','end','duration_minutes','duration_seconds'],
  admin_notes: ['id','title','description','created_at','updated_at']
};

function initSheetHeaders(sheet, name) {
  var headers = HEADERS[name];
  if (headers) sheet.appendRow(headers);
}

function sheetToObjects(sheet) {
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return [];
  var headers = data[0];
  return data.slice(1).map(function(row) {
    var obj = {};
    headers.forEach(function(h, i) { obj[h] = row[i] !== undefined ? String(row[i]) : ''; });
    return obj;
  });
}

function rowToObject(sheet, rowIndex) {
  var headers = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0];
  var row = sheet.getRange(rowIndex + 2, 1, 1, sheet.getLastColumn()).getValues()[0];
  var obj = {};
  headers.forEach(function(h, i) { obj[h] = row[i] !== undefined ? String(row[i]) : ''; });
  return obj;
}

function appendRow(sheet, row) {
  sheet.appendRow(row);
}

function updateRow(sheet, rowIndex, row) {
  sheet.getRange(rowIndex + 2, 1, 1, row.length).setValues([row]);
}

function findRowIndex(sheet, field, value) {
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return -1;
  var headers = data[0];
  var colIndex = headers.indexOf(field);
  if (colIndex < 0) return -1;
  for (var i = 1; i < data.length; i++) {
    if (String(data[i][colIndex]) === String(value)) return i - 1;
  }
  return -1;
}

function findRowIndexMulti(sheet, criteria) {
  var data = sheet.getDataRange().getValues();
  if (data.length < 2) return -1;
  var headers = data[0];
  var keys = Object.keys(criteria);
  for (var i = 1; i < data.length; i++) {
    var match = keys.every(function(k) {
      var col = headers.indexOf(k);
      return col >= 0 && String(data[i][col]) === String(criteria[k]);
    });
    if (match) return i - 1;
  }
  return -1;
}

function ticketToRow(t) {
  return [t.id,t.employee_uuid,t.assigned_by||'',t.title,t.description,t.category,t.priority,t.status,t.planned_date,t.started_at||'',t.completed_at||'',t.archived_at||'',t.paused_at||'',t.total_working_minutes||0,t.total_working_seconds||0,t.sessions_json||'[]',t.subtasks_json||'[]',t.completion_notes||'',t.feedback_json||'{}',t.created_timestamp||Date.now(),t.updated_timestamp||Date.now()];
}

function deserializeTicket(t) {
  var out = Object.assign({}, t);
  try { out.sessions = JSON.parse(t.sessions_json || '[]'); } catch(e) { out.sessions = []; }
  try { out.subtasks = JSON.parse(t.subtasks_json || '[]'); } catch(e) { out.subtasks = []; }
  try { out.feedback = JSON.parse(t.feedback_json || '{}'); } catch(e) { out.feedback = {}; }
  out.total_working_minutes = Number(t.total_working_minutes) || 0;
  out.total_working_seconds = Number(t.total_working_seconds) || 0;
  out.created_timestamp = Number(t.created_timestamp) || 0;
  out.updated_timestamp = Number(t.updated_timestamp) || 0;
  return out;
}

function historyToRow(e) {
  return [e.id,e.employee_uuid,e.action||'',e.ticket_id||'',e.ticket_title||'',e.status||'',e.ticket_category||'',e.ticket_priority||'',e.duration_minutes||0,e.details||'',e.date||'',e.time||'',e.timestamp||Date.now()];
}

function journalToRow(e) {
  return [e.employee_uuid,e.date,e.content,e.created_timestamp||Date.now(),e.updated_timestamp||Date.now()];
}

function stickyNoteToRow(n) {
  return [n.id,n.employee_uuid,n.title||'',n.content||'',n.color||'mint',n.created_date||todayISO(),n.created_timestamp||Date.now(),n.updated_timestamp||Date.now(),n.sort_order||0];
}

function employeeToRow(e) {
  return [e.uuid,e.employee_name,e.username,e.password_hash,e.password_salt,e.role,e.created_at||new Date().toISOString()];
}

function jsonResponse(data) {
  return ContentService.createTextOutput(JSON.stringify(data)).setMimeType(ContentService.MimeType.JSON);
}

function generateId() {
  return Utilities.getUuid();
}

function generateSalt() {
  return Utilities.base64Encode(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(Math.random()) + String(Date.now()))).slice(0, 16);
}

function hashPassword(password, salt) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, password + salt);
  return bytes.map(function(b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function todayISO() {
  var d = new Date();
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

function timeNow() {
  var d = new Date();
  return pad(d.getHours()) + ':' + pad(d.getMinutes());
}

function pad(n) { return n < 10 ? '0' + n : String(n); }

// ── One-time migration from exported ZIP JSON ─────────────────────────────────
// Call this manually from the Apps Script editor after deploying.
// Pass the parsed JSON from employee-package.zip.
function migrateFromZip(jsonData) {
  var adminUuid = jsonData.employee && jsonData.employee.uuid ? jsonData.employee.uuid : generateId();

  // Ensure admin employee row exists
  var empSheet = getSheet(SHEETS.employees);
  var existing = findRowIndex(empSheet, 'uuid', adminUuid);
  if (existing < 0) {
    var emp = jsonData.employee || {};
    appendRow(empSheet, [adminUuid, emp.employee_name || 'Admin', emp.username || 'admin', emp.password_hash || '', emp.password_salt || '', 'admin', new Date().toISOString()]);
  }

  // Tickets
  if (Array.isArray(jsonData.tickets)) {
    var tSheet = getSheet(SHEETS.tickets);
    jsonData.tickets.forEach(function(t) {
      t.employee_uuid = adminUuid;
      t.assigned_by = t.assigned_by || adminUuid;
      t.sessions_json = JSON.stringify(t.sessions || []);
      t.subtasks_json = JSON.stringify(t.subtasks || []);
      t.feedback_json = JSON.stringify(t.feedback || {});
      appendRow(tSheet, ticketToRow(t));
    });
  }

  // History
  if (Array.isArray(jsonData.history)) {
    var hSheet = getSheet(SHEETS.history);
    jsonData.history.forEach(function(e) {
      e.employee_uuid = adminUuid;
      appendRow(hSheet, historyToRow(e));
    });
  }

  // Journal
  if (Array.isArray(jsonData.journal)) {
    var jSheet = getSheet(SHEETS.journal);
    jsonData.journal.forEach(function(e) {
      e.employee_uuid = adminUuid;
      appendRow(jSheet, journalToRow(e));
    });
  }

  // Sticky notes
  if (Array.isArray(jsonData.stickyNotes)) {
    var nSheet = getSheet(SHEETS.stickyNotes);
    jsonData.stickyNotes.forEach(function(n) {
      n.employee_uuid = adminUuid;
      appendRow(nSheet, stickyNoteToRow(n));
    });
  }

  // Presence
  if (Array.isArray(jsonData.presence)) {
    var pSheet = getSheet(SHEETS.presence);
    jsonData.presence.forEach(function(p) {
      appendRow(pSheet, [adminUuid, p.date, p.timestamp || Date.now()]);
    });
  }

  Logger.log('Migration complete. Admin UUID: ' + adminUuid);
}


// ── STEP 1: Run this first to create all 8 tabs ───────────────────────────────
function setupSpreadsheet() {
  var ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  var tabNames = Object.keys(HEADERS);

  tabNames.forEach(function(name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) {
      sheet = ss.insertSheet(name);
      sheet.appendRow(HEADERS[name]);
      sheet.setFrozenRows(1);
      sheet.getRange(1, 1, 1, HEADERS[name].length)
           .setFontWeight('bold')
           .setBackground('#f3f4f6');
      Logger.log('✓ Created: ' + name + ' (' + HEADERS[name].length + ' columns)');
    } else {
      Logger.log('— Already exists: ' + name);
    }
  });

  // Remove the default blank "Sheet1" if it exists
  var blank = ss.getSheetByName('Sheet1');
  if (blank && ss.getSheets().length > 1) {
    ss.deleteSheet(blank);
    Logger.log('✓ Removed default Sheet1');
  }

  Logger.log('Done. Open your Google Sheet to verify all 8 tabs.');
}

// ── STEP 2: Run this after setupSpreadsheet to create the admin login ─────────
function createAdminAccount() {
  var ADMIN_NAME     = 'Admin';
  var ADMIN_USERNAME = 'admin';
  var ADMIN_PASSWORD = 'admin123';

  var sheet = getSheet(SHEETS.employees);
  var existing = findRowIndex(sheet, 'username', ADMIN_USERNAME.toLowerCase());
  if (existing >= 0) {
    Logger.log('Admin already exists — skipping.');
    return;
  }

  var salt = generateSalt();
  var hash = hashPassword(ADMIN_PASSWORD, salt);
  appendRow(sheet, [
    generateId(),
    ADMIN_NAME,
    ADMIN_USERNAME.toLowerCase(),
    hash,
    salt,
    'admin',
    new Date().toISOString()
  ]);
  Logger.log('✓ Admin created. Username: ' + ADMIN_USERNAME + ' | Password: ' + ADMIN_PASSWORD);
}
