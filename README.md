# BugTrack — Localhost App

A simple bug & issue tracker that runs locally on any laptop.
Data is saved to a JSON file on your computer.

---

## Requirements

- **Node.js** installed (free download: https://nodejs.org)
  - Download the "LTS" version → install it → done.

---

## How to Run

### First time setup:
1. Download / copy this `bugtrack-app` folder to your laptop.
2. Open a terminal (Command Prompt on Windows, Terminal on Mac/Linux).
3. Navigate to the folder:
   ```
   cd path/to/bugtrack-app
   ```
4. Start the server:
   ```
   node server.js
   ```
5. Open your browser and go to:
   ```
   http://localhost:3000
   ```

### Every time after that:
Just run `node server.js` and open `http://localhost:3000`.

---

## Where is the data saved?

All issues are stored in:
```
bugtrack-app/
  data/
    issues.json   ← your data lives here
```

This is a plain text JSON file. You can back it up, copy it to another laptop,
or open it in any text editor.

---

## Share with your team (same network)

If your teammates are on the **same WiFi/network**, they can access your tracker too!

1. Find your laptop's local IP address:
   - Windows: open CMD and type `ipconfig` → look for "IPv4 Address"
   - Mac/Linux: open Terminal and type `ifconfig` or `ip a`

2. Tell your teammates to open:
   ```
   http://YOUR_IP_ADDRESS:3000
   ```
   Example: `http://192.168.1.10:3000`

---

## Features

- ✅ Add new issues (client, title, description, reporter, date, status, remarks)
- ✅ Edit any issue
- ✅ Delete issues
- ✅ Filter by client or status
- ✅ Search across all fields
- ✅ Data saved permanently to `data/issues.json`
- ✅ Pre-loaded with your existing issues from the Excel file
- ✅ **Backlog** (person-wise): assign pending work to a person with an expected closing date and remarks (see below)

---

## Backlog module

Open **📌 Backlog** in the sidebar.

- **Person-wise view** — one card per person with pending / overdue / completed counts and a progress bar. Items are sorted by expected date, so overdue work is always on top.
- **List view** — the same data as a table.
- **Each item has:** title, details, assigned to, client, priority (Critical/High/Medium/Low), status (Not Started / In Progress / Blocked / On Hold / Completed), logged date, **expected closing date**, actual closed date, optional linked issue #, and **remarks**.
- **Overdue tracking** — badges such as "Overdue 5d", "Due today", "Due in 3d", and "Closed 2d late" for finished items.
- **Date revisions** — if the expected date is changed, a remark explaining why is required, and the item shows how many times its date has been pushed.
- **Update log** — every change (status, owner, date, remark) is recorded with time and user.
- **Quick actions** — ✓ Done on any row, Reopen, and a one-line "quick remark" box.
- **Filters** — person, client, status, priority, overdue-only, and search.
- **Workload chart** — overdue vs on-track vs completed per person.
- **Add to Backlog** button inside any issue pre-fills a backlog item from that issue.
- **Exports** — Excel (Summary sheet + All Items + one sheet per person) and PDF grouped by person. Also available on the Reports page: Person-Wise, Overdue, and Pending-only.

Data is stored in a new `backlogs` collection (created automatically). Existing issue and user data is untouched.

---

## Folder Structure

```
bugtrack-app/
  server.js        ← the backend (Node.js)
  package.json     ← project info
  public/
    index.html     ← the frontend (runs in browser)
    backlog.js     ← Backlog module (frontend logic)
  data/
    issues.json    ← created automatically on first run
  README.md        ← this file
```
