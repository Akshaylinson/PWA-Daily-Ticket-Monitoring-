Complete Architecture Summary — Verify Before We Build
Files Being Created (New)
File	Purpose
login.html	Shared login page for all users
admin.html	Admin panel — separate page, same design theme
js/api.js	Single fetch layer — all calls to Apps Script go through here
js/sync.js	Sync manager — writes to Sheets on every action, 60s auto-refresh
js/adminApp.js	Admin panel logic (mirrors app.js but for admin routes)
js/adminUi.js	Admin-specific UI components (team table, assign modal, etc.)
Code.gs	Google Apps Script — the entire backend in one file
Files Being Modified (Existing)
File	What Changes
js/constants.js	Add API_URL, API_SECRET, ROLES constants
js/app.js	Replace IndexedDB-only auth with UUID login from Sheets. Add 60s auto-refresh. Add "Assigned by Admin" badge on tickets. Remove setup mode (profile creation moves to admin panel)
js/db.js	Keep as local cache only. Add employee_uuid field to all stores
js/ticketManager.js	Add employee_uuid and assigned_by fields to every ticket. Every write calls sync.js after saving locally
js/ui.js	Update auth screen to point to login.html. Update sidebar to show "Assigned" badge. Remove "Offline ready" indicator, replace with sync status
index.html	Add redirect: if not logged in → login.html. If role is admin → admin.html
Files NOT Touched
analytics.js, chartManager.js, badges.js, exportManager.js, importManager.js, journalManager.js, stickyNotesManager.js, widget.js, utils.js, styles.css, manifest.json, service-worker.js

All existing employee features stay exactly as they are.

Google Sheet Structure (One Workbook, 8 Tabs)
Tab 1 — employees

uuid | employee_name | username | password_hash | password_salt | role | created_at

Copy

Insert at cursor
role = admin or employee

Admin is the first row, created manually once

Tab 2 — tickets

id | employee_uuid | assigned_by | title | description | category | priority | status
planned_date | started_at | completed_at | archived_at | paused_at
total_working_minutes | total_working_seconds | sessions_json | subtasks_json
completion_notes | feedback_json | created_timestamp | updated_timestamp

Copy

Insert at cursor
employee_uuid = who owns/works this ticket

assigned_by = UUID of who created it (self or admin)

Tab 3 — history

id | employee_uuid | action | ticket_id | ticket_title | status
ticket_category | ticket_priority | duration_minutes | details | date | time | timestamp

Copy

Insert at cursor
Tab 4 — journal

employee_uuid | date | content | created_timestamp | updated_timestamp

Copy

Insert at cursor
Composite key: employee_uuid + date

Tab 5 — sticky_notes

id | employee_uuid | title | content | color | created_date | created_timestamp | updated_timestamp | sort_order

Copy

Insert at cursor
Tab 6 — settings

employee_uuid | key | value

Copy

Insert at cursor
Tab 7 — presence

employee_uuid | date | timestamp

Copy

Insert at cursor
Tab 8 — sessions_log (optional, for admin analytics)

id | employee_uuid | ticket_id | start | end | duration_minutes | duration_seconds

Copy

Insert at cursor
Apps Script API Endpoints (Code.gs)
All requests include ?secret=API_SECRET for basic security.

Action	Method	Who calls it
login	GET	login.html
getTickets	GET	Employee dashboard
createTicket	POST	Employee + Admin
updateTicket	POST	Employee + Admin
deleteTicket	POST	Employee + Admin
getHistory	GET	Employee dashboard
addHistory	POST	Employee dashboard
getJournal	GET	Employee dashboard
saveJournal	POST	Employee dashboard
getStickyNotes	GET	Employee dashboard
saveStickyNote	POST	Employee dashboard
deleteStickyNote	POST	Employee dashboard
getSettings	GET	Employee dashboard
saveSettings	POST	Employee dashboard
upsertPresence	POST	Employee dashboard
getEmployees	GET	Admin only
createEmployee	POST	Admin only
updateEmployee	POST	Admin only
assignTicket	POST	Admin only
getAllTickets	GET	Admin only
getTeamAnalytics	GET	Admin only
Login Flow
login.html
  → user enters username + password
  → fetch Apps Script ?action=login
  → Apps Script returns { uuid, role, employee_name }
  → sessionStorage stores { uuid, role, employee_name }
  → role === 'admin'    → redirect to admin.html
  → role === 'employee' → redirect to index.html

Copy

Insert at cursor
index.html and admin.html both check sessionStorage on load. If no session → redirect to login.html.

Employee Dashboard Changes (index.html)
Loads tickets from Sheets filtered by employee_uuid (not IndexedDB)

Shows both self-created and admin-assigned tickets

Admin-assigned tickets show a small teal Assigned badge next to the title

60-second auto-refresh polls for new assignments from admin

All ticket actions (start, pause, complete, etc.) write to Sheets immediately via api.js

Journal, sticky notes, history, analytics — all work exactly as now, data from Sheets

Export ZIP still works — pulls current data and packages it

Admin Panel (admin.html) — Routes
Route	What it shows
#dashboard	Team KPI cards — total tickets, completion rate, hours per employee
#employees	Employee list — create, edit, reset password
#assign	Create a ticket and assign to one or more employees
#all-tickets	Full ticket table filterable by employee, status, category, date
#analytics	Cross-team charts — category breakdown, workload per employee, velocity
#settings	Admin's own profile + app-wide settings
Admin can also create and track their own tickets (they have an employee_uuid too, role is just admin).

Data Migration (Existing admin User)
Open current app → Export ZIP → save employee-package.zip

In Apps Script, a one-time migrateFromZip(jsonData) function reads the ZIP contents and writes all tickets, history, journal, sticky notes, presence into the Sheet under the admin's UUID

Past data is fully preserved and linked to the admin's UUID

No data is lost

What is NOT changing
All analytics calculations (analytics.js) — unchanged

All chart rendering (chartManager.js) — unchanged

All badge/streak logic (badges.js) — unchanged

All ticket business logic (ticketManager.js) — only adds UUID field and a sync call

All CSS and design (styles.css) — unchanged

Kanban board, subtasks, sessions, journal, sticky notes — all unchanged

Summary of the 3 new files you will have
login.html     — clean login page, same design, detects role, redirects
index.html     — employee dashboard (current app + UUID auth + sync)
admin.html     — admin panel, same design, separate nav, team management

Copy

Insert at cursor



So right now we have completed the entire setup for the admin dashboard, and everything is fine and tested. Everything works well. Now we are switching to the employee dashboard, where I think it still has auto-sync, and it is not actually working in the three-module architecture, where the front-end, the IDB, and the Google Sheets are the three modules. The front-end is being updated only from the index and never touches the Google Sheets. The IDB updates at a time period of 10 seconds. So I need you to refer to the current architecture and integrate the same as for the employee dashboard. So we have all the features, and all the features are fully fledged, and we doesn't need to have an upgrade or update or do whatever things inside the admin dashboard. Like need to display the data, also need to make sure that the employee dashboard have two different kinds of tickets. The tickets assigned by the admin and also the tickets generated by themselves, right? So we store, sorry, the admin generated tickets are being updated from the Google Sheets. This updates the IndexedDB, and the front-end gets updated accordingly. But there are some tickets where the employee himself has the feature to create tickets for himself, and that is only being stored in the local storage and not being updated into the Google Sheets, right? So at the time, so the creating tickets are only, in this project, the creating tickets are only being able, admin tickets that are created by the admin are only being stored in the Google Sheets. The tickets that the employees create are being stored and being used in the IndexedDB only. But the employee can have, employee dashboard updates with the two kinds of tickets, the tickets that the employee itself creates and the tickets assigned by the admin. So this is a constraint while working with the employee dashboard or the index.html page. Rest of the things are same. We already have the kind of Google Sheets and such things. Remember that there are two kinds of tickets, and only the admin assigned tickets are being stored, and being, admin assigned tickets are being stored into the Google Sheets and are being updated in the IndexedDB of the employee and being shown in the front-end for the employee dashboard. And the tickets generated by or created by the employee is only being stored in the IndexedDB of the local storage of that particular employee only, right? Rest of the things and functionalities are same. Make sure the admin dashboard updates with the assigned tickets from the admin. Rest of the things are same, and I just need the assigned tickets to have a different kind of color so that the user or the employee can understand that the ticket is being assigned and it is always more priority, right? So the ticket category, yeah, all of them. Yeah, no need to change the priority, but it should be listed on the top, and it should be displayed on the dashboard, the total number of tickets assigned by the admin. I just need a label there so that the employee can understand, etc. Rest of the things are same. And I just need to update this employee dashboard for the employees.


