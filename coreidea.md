Project Overview
Project Name

Employee Work Tracker (Offline PWA)

A Progressive Web Application that allows each employee to:

Create work tickets
Plan tomorrow's work
Start working on tickets
Pause work
Resume work
Complete tickets
Record work duration
Add completion notes
View productivity analytics
Export all data as a ZIP package

No backend.

No cloud.

No database server.

No user synchronization.

Everything is stored locally using IndexedDB.

Architecture
Employee

        │

        ▼

Progressive Web App

        │

        ▼

IndexedDB

        │

        ├─────────────┐
        │             │
        ▼             ▼

 Ticket Store     Settings Store

        │

        ▼

Analytics Engine

        │

        ▼

Charts + Dashboard

        │

        ▼

Export ZIP Package
Technology Stack

Frontend

HTML5
Tailwind CSS
Vanilla JavaScript (ES Modules)

Storage

IndexedDB

Charts

Chart.js

PWA

Manifest
Service Worker

Export

JSZip

Icons

Lucide Icons

Date

Native JavaScript Date API
IndexedDB Structure
Database
EmployeeTracker

Stores

Tickets

Settings

History
Ticket Object
{
    "id": 101,

    "title": "Homepage UI",

    "description": "Finish Hero Section",

    "category": "Development",

    "priority": "High",

    "status": "Planned",

    "created_date": "2026-07-24",

    "planned_date": "2026-07-25",

    "started_at": null,

    "completed_at": null,

    "total_working_minutes": 0,

    "sessions": [],

    "feedback": "",

    "created_timestamp": 178555555
}
Session Object

Every time employee presses

Start

↓

Pause

↓

Resume

↓

Complete

A session is recorded.

Example

{
    "start":"09:05",

    "end":"10:20",

    "duration":75
}

Multiple sessions

9:00 → 10:00

11:30 → 1:15

2:00 → 4:00

Total automatically

285 minutes
Application Pages
Login

Very simple.

Username

Password

Employee Name

No server.

Credentials stored locally.

Dashboard

Cards

Today's Planned Tickets

Working Now

Completed Today

Pending

Paused

Average Completion Time

Total Working Hours

Completion Percentage

Charts

Today's Productivity

Weekly Progress

Monthly Tickets

Average Duration

Ticket Categories
Ticket Page

Employee can

Create Ticket

Edit Ticket

Delete Ticket

Start

Pause

Resume

Complete

Duplicate Tomorrow

Archive

Status Flow

Planned

↓

Working

↓

Paused

↓

Working

↓

Completed

↓

Archived

Ticket Details

Title

Description

Priority

Category

Planned Date

Status

Start Time

End Time

Working Duration

Feedback

History
Today's Work

Shows

Today's Tickets

Current Working Ticket

Paused Tickets

Completed Tickets

Working Ticket

Example

Homepage UI

Working

Started

09:35 AM

Elapsed

1h 22m
History

Search

Filter

Sort

By

Date

Category

Priority

Status

Duration
Analytics

Daily

Completed

Pending

Working Time

Average Ticket Time

Weekly

Tickets Completed

Hours Worked

Longest Ticket

Shortest Ticket

Monthly

Total Tickets

Completed

Completion %

Total Hours

Average Ticket Duration

Graphs

Daily Completion

Weekly Completion

Monthly Completion

Hours Worked

Category Distribution

Priority Distribution

Average Duration

Completion Rate
Ticket Feedback

When completing

Employee enters

Work Summary

Problems Faced

Waiting for Client

Need Review

Notes

Saved inside ticket.

Export

Button

Export Package

Creates

employee-package.zip

Contents

tickets.json

settings.json

history.json

employee.json

statistics.json
Import

Button

Import Package

Restores

Entire application.

Analytics Engine

Automatically calculates

Total Tickets

Completed Tickets

Pending Tickets

Paused Tickets

Average Completion Time

Average Working Hours

Total Working Hours

Completion %

Longest Ticket

Shortest Ticket

Most Worked Category

Monthly Statistics

Weekly Statistics

Daily Statistics
Dashboard Cards
Working Now

Today's Planned

Completed Today

Pending

Paused

Hours Today

Average Duration

Completion %
Sidebar
Dashboard

Today's Work

Tickets

History

Analytics

Export

Settings
IndexedDB Stores
tickets

settings

history

profile
Ticket Lifecycle
Create Ticket

↓

Planned

↓

Start

↓

Working

↓

Pause

↓

Resume

↓

Complete

↓

Feedback

↓

Archive
Export ZIP Structure
employee-package.zip

│

├── employee.json

├── tickets.json

├── history.json

├── statistics.json

├── settings.json

└── metadata.json
Folder Structure
employee-tracker/

│

├── index.html

├── manifest.json

├── service-worker.js

│

├── assets/

│   ├── css/

│   ├── js/

│   ├── icons/

│   └── images/

│

├── pages/

│   ├── dashboard.html

│   ├── tickets.html

│   ├── history.html

│   ├── analytics.html

│   ├── settings.html

│   └── export.html

│

├── js/

│   ├── db.js

│   ├── ticketManager.js

│   ├── analytics.js

│   ├── chartManager.js

│   ├── exportManager.js

│   ├── importManager.js

│   ├── ui.js

│   └── app.js

│

└── assets/
AI Agent Development Prompt
Objective

Build a fully offline Progressive Web Application called Employee Work Tracker using HTML5, Tailwind CSS (CDN), Vanilla JavaScript (ES Modules), IndexedDB, Chart.js, JSZip, and Lucide Icons.

The application must run entirely in the browser with no backend, server, API, cloud service, or external database.

All employee data must be stored locally in IndexedDB.

The application must support:

Employee login using locally stored credentials.
Planning tickets for future dates.
Creating, editing, deleting, and archiving tickets.
Ticket lifecycle: Planned → Working → Paused → Working → Completed → Archived.
Recording multiple work sessions per ticket.
Automatically calculating total working duration from all sessions.
Recording completion time, feedback, and notes.
Displaying dashboards with KPI cards and productivity charts.
Maintaining searchable and filterable ticket history.
Generating daily, weekly, and monthly analytics from IndexedDB.
Exporting all application data as a ZIP archive containing JSON files (employee.json, tickets.json, history.json, statistics.json, settings.json, metadata.json).
Importing a previously exported ZIP archive to restore all application data.
Supporting offline installation and operation via Service Worker and Web App Manifest.

Design requirements:

Modern SaaS-style interface.
White theme with subtle glassmorphism.
Responsive layout for desktop and mobile.
Sidebar navigation.
Clean typography and smooth transitions.
No frameworks such as React, Vue, Angular, or Bootstrap.
Modular ES module architecture with clear separation of data, business logic, analytics, UI, import/export, and storage.

The generated code should be production-ready, well-commented where appropriate, and structured for future extension without requiring architectural changes.




i need u to enhance the ui and theme for this deashboards in the project/// keep everything as standard and professinal designs


