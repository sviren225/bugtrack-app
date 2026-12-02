/* ═══════════════════════════════════════════════════════════
   BACKLOG — person-wise pending work with expected closing date
   Uses helpers from index.html: esc, fmtDate, toast, today,
   toExcelSheet, getSession, issues, viewIssue, mkChart, theme helpers
   ═══════════════════════════════════════════════════════════ */
const BL_API = '/api/backlogs';
const BL_STATUSES = ['Not Started', 'In Progress', 'Blocked', 'On Hold', 'Completed'];
const BL_PRIORITIES = ['Critical', 'High', 'Medium', 'Low'];
const BL_PRI_RANK = { Critical: 0, High: 1, Medium: 2, Low: 3 };

let backlogs = [];
let blUsers = [];
let blView = 'person';
const blF = { q: '', owner: 'all', client: 'all', status: 'all', priority: 'all', overdue: false };

// ── DATE HELPERS (local time, so "today" is correct in IST) ──
function blToday() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
function blDiff(from, to) { // whole days from -> to
  return Math.round((new Date(to + 'T00:00:00') - new Date(from + 'T00:00:00')) / 86400000);
}
function blIsDone(b) { return b.status === 'Completed'; }
function blIsOverdue(b) { return !blIsDone(b) && !!b.expectedDate && b.expectedDate < blToday(); }
function blDaysOverdue(b) { return blIsOverdue(b) ? blDiff(b.expectedDate, blToday()) : 0; }

// Returns {text, cls} describing the schedule position of an item
function blDueInfo(b) {
  if (blIsDone(b)) {
    if (b.closedDate && b.expectedDate) {
      const late = blDiff(b.expectedDate, b.closedDate);
      return late > 0 ? { text: `Closed ${late}d late`, cls: 'bl-due-warn' } : { text: 'Closed on time', cls: 'bl-due-ok' };
    }
    return { text: 'Completed', cls: 'bl-due-ok' };
  }
  if (!b.expectedDate) return { text: 'No date', cls: 'bl-due-muted' };
  const d = blDiff(blToday(), b.expectedDate);
  if (d < 0) return { text: `Overdue ${-d}d`, cls: 'bl-due-danger' };
  if (d === 0) return { text: 'Due today', cls: 'bl-due-warn' };
  if (d <= 7) return { text: `Due in ${d}d`, cls: 'bl-due-warn' };
  return { text: `Due in ${d}d`, cls: 'bl-due-muted' };
}
function blDuePlain(b) { return blDueInfo(b).text; }

// ── DATA ──────────────────────────────────────────────────
async function fetchBacklogs() {
  try {
    const r = await fetch(BL_API);
    const data = await r.json();
    backlogs = Array.isArray(data) ? data : [];
  } catch (e) {
    backlogs = [];
    toast('Cannot load backlog from server', 'error');
  }
  blUpdateNav();
  if (currentPage === 'backlog') renderBacklog();
}
async function blLoadUsers() {
  try {
    const r = await fetch('/api/users');
    const u = await r.json();
    blUsers = Array.isArray(u) ? u.map(x => x.name || x.username).filter(Boolean) : [];
  } catch (e) { blUsers = []; }
}
async function blApi(method, id, body) {
  const r = await fetch(id ? `${BL_API}/${id}` : BL_API, {
    method, headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined
  });
  const data = await r.json();
  if (!r.ok) throw new Error(data.error || 'Request failed');
  return data;
}
function blUpdateNav() {
  const pending = backlogs.filter(b => !blIsDone(b)).length;
  const overdue = backlogs.filter(blIsOverdue).length;
  const el = document.getElementById('cnt-backlog');
  if (!el) return;
  el.textContent = pending;
  el.title = overdue ? `${overdue} overdue` : '';
  el.style.background = overdue ? 'var(--danger-bg)' : '';
  el.style.color = overdue ? 'var(--danger)' : '';
}
function blOwners() {
  return [...new Set([...blUsers, ...backlogs.map(b => b.owner)].map(x => (x || '').trim()).filter(Boolean))]
    .sort((a, b) => a.localeCompare(b));
}
function blClients() {
  return [...new Set([...issues.map(i => i.client), ...backlogs.map(b => b.client)].filter(Boolean))].sort();
}
function blActor() {
  const s = getSession();
  return s ? (s.name || s.username) : 'Unknown';
}
function blNow() {
  return new Date().toLocaleString('en-IN', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ── PAGE ──────────────────────────────────────────────────
async function openBacklogPage() {
  await Promise.all([fetchBacklogs(), blLoadUsers()]);
  renderBacklog();
}
function setBlView(v) {
  blView = v;
  renderBacklog();
}
function blFiltered() {
  return backlogs.filter(b => {
    if (blF.owner !== 'all' && (b.owner || '') !== blF.owner) return false;
    if (blF.client !== 'all' && (b.client || '') !== blF.client) return false;
    if (blF.status !== 'all' && b.status !== blF.status) return false;
    if (blF.priority !== 'all' && b.priority !== blF.priority) return false;
    if (blF.overdue && !blIsOverdue(b)) return false;
    if (blF.q) {
      const hay = `${b.title} ${b.desc || ''} ${b.owner} ${b.client || ''} ${b.remark || ''} ${b.status} ${b.priority}`.toLowerCase();
      if (!hay.includes(blF.q)) return false;
    }
    return true;
  });
}
// Pending first (soonest expected date first), completed last (latest first)
function blSort(list) {
  return [...list].sort((a, b) => {
    const da = blIsDone(a), db = blIsDone(b);
    if (da !== db) return da ? 1 : -1;
    if (da && db) return (b.closedDate || '').localeCompare(a.closedDate || '');
    const c = (a.expectedDate || '9999').localeCompare(b.expectedDate || '9999');
    if (c) return c;
    return (BL_PRI_RANK[a.priority] ?? 9) - (BL_PRI_RANK[b.priority] ?? 9);
  });
}
function blGroup(list) {
  const map = new Map();
  list.forEach(b => {
    const name = (b.owner || 'Unassigned').trim() || 'Unassigned';
    const key = name.toLowerCase();
    if (!map.has(key)) map.set(key, { name, items: [] });
    map.get(key).items.push(b);
  });
  const groups = [...map.values()].map(g => {
    g.items = blSort(g.items);
    g.pending = g.items.filter(b => !blIsDone(b)).length;
    g.overdue = g.items.filter(blIsOverdue).length;
    g.done = g.items.filter(blIsDone).length;
    return g;
  });
  return groups.sort((a, b) => b.overdue - a.overdue || b.pending - a.pending || a.name.localeCompare(b.name));
}

function blFillSelect(id, firstLabel, values, current) {
  const el = document.getElementById(id);
  if (!el) return;
  el.innerHTML = `<option value="all">${firstLabel}</option>` + values.map(v => `<option value="${esc(v)}">${esc(v)}</option>`).join('');
  el.value = values.includes(current) || current === 'all' ? current : 'all';
}

function renderBacklog() {
  // filter dropdowns
  blFillSelect('blFOwner', 'All People', blOwners(), blF.owner);
  blFillSelect('blFClient', 'All Clients', blClients(), blF.client);
  blFillSelect('blFStatus', 'All Statuses', BL_STATUSES, blF.status);
  blFillSelect('blFPriority', 'All Priorities', BL_PRIORITIES, blF.priority);
  blF.owner = document.getElementById('blFOwner').value;
  blF.client = document.getElementById('blFClient').value;

  document.getElementById('blViewPerson').classList.toggle('active', blView === 'person');
  document.getElementById('blViewList').classList.toggle('active', blView === 'list');

  const list = blFiltered();
  const groups = blGroup(list);

  // KPIs (based on what is currently filtered)
  const pending = list.filter(b => !blIsDone(b));
  const overdue = list.filter(blIsOverdue);
  const soon = pending.filter(b => { const d = blDiff(blToday(), b.expectedDate || '9999-01-01'); return d >= 0 && d <= 7; });
  const blocked = list.filter(b => b.status === 'Blocked');
  const done = list.filter(blIsDone);
  const doneOnTime = done.filter(b => b.closedDate && b.expectedDate && b.closedDate <= b.expectedDate).length;
  const total = list.length;
  const pct = n => total ? Math.round(n / total * 100) + '%' : '0%';
  document.getElementById('bk-pending').textContent = pending.length;
  document.getElementById('bk-overdue').textContent = overdue.length;
  document.getElementById('bk-soon').textContent = soon.length;
  document.getElementById('bk-blocked').textContent = blocked.length;
  document.getElementById('bk-done').textContent = done.length;
  document.getElementById('bk-ontime').textContent = done.length ? `${doneOnTime} of ${done.length} on time` : 'Nothing closed yet';
  document.getElementById('bkbar-overdue').style.width = pct(overdue.length);
  document.getElementById('bkbar-soon').style.width = pct(soon.length);
  document.getElementById('bkbar-blocked').style.width = pct(blocked.length);
  document.getElementById('bkbar-done').style.width = pct(done.length);

  document.getElementById('blEmpty').style.display = list.length ? 'none' : 'block';
  document.getElementById('blChartCard').style.display = list.length ? '' : 'none';
  document.getElementById('blPersonView').style.display = blView === 'person' && list.length ? 'grid' : 'none';
  document.getElementById('blListView').style.display = blView === 'list' && list.length ? '' : 'none';

  if (blView === 'person') renderBlPersonView(groups); else renderBlList(list);
  renderBlChart(groups);
  blUpdateNav();
}

function blInitials(name) {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || '?';
}
function blStatusTag(s) { return `<span class="bl-st st-${s.replace(/\s+/g, '-')}">${esc(s)}</span>`; }

function renderBlPersonView(groups) {
  document.getElementById('blPersonView').innerHTML = groups.map(g => {
    const total = g.items.length;
    const pct = total ? Math.round(g.done / total * 100) : 0;
    const subParts = [`${g.pending} pending`];
    if (g.overdue) subParts.push(`<span style="color:var(--danger);font-weight:700;">${g.overdue} overdue</span>`);
    if (g.done) subParts.push(`${g.done} done`);
    return `<div class="bl-person">
      <div class="bl-person-hdr">
        <div class="bl-avatar">${esc(blInitials(g.name))}</div>
        <div><div class="bl-person-name">${esc(g.name)}</div><div class="bl-person-sub">${subParts.join(' · ')}</div></div>
        <div class="bl-person-prog"><div class="pct">${pct}%</div><div class="prog-wrap" style="margin:4px 0 0;"><div class="prog-bar" style="width:${pct}%;background:var(--success)"></div></div></div>
      </div>
      ${g.items.map(blItemRow).join('')}
    </div>`;
  }).join('');
}
function blItemRow(b) {
  const due = blDueInfo(b);
  const rev = b.dueRevisions ? `<span class="bl-rev" title="Expected date was revised ${b.dueRevisions} time(s)">📅 revised ${b.dueRevisions}×</span>` : '';
  const meta = [b.client ? esc(b.client) : null, b.linkedIssue ? `Issue #${b.linkedIssue}` : null,
    b.expectedDate ? `Expected ${fmtDate(b.expectedDate)}` : null].filter(Boolean).join(' · ');
  return `<div class="bl-item ${blIsDone(b) ? 'done' : ''}" onclick="openBlView(${b.id})">
    <span class="bl-pri pri-${esc(b.priority || 'Medium')}" title="${esc(b.priority || 'Medium')} priority"></span>
    <div class="bl-main">
      <div class="bl-title">${esc(b.title)}</div>
      <div class="bl-meta">${meta}</div>
      ${b.remark ? `<div class="bl-remark">💬 ${esc(b.remark)}</div>` : ''}
    </div>
    <div class="bl-side">
      <span class="bl-due ${due.cls}">${esc(due.text)}</span>
      ${blStatusTag(b.status)}
      ${rev}
      ${blIsDone(b) ? '' : `<button class="bl-done-btn" onclick="event.stopPropagation();blMarkDone(${b.id})">✓ Done</button>`}
    </div>
  </div>`;
}
function renderBlList(list) {
  const rows = blGroup(list).flatMap(g => g.items);
  document.getElementById('blListBody').innerHTML = rows.map(b => {
    const due = blDueInfo(b);
    return `<tr class="issue-row" onclick="openBlView(${b.id})">
      <td class="id-cell">#${b.id}</td>
      <td><div class="title-wrap"><div class="t-title">${esc(b.title)}</div><div class="t-desc">${esc(b.desc || '')}</div></div></td>
      <td class="reporter-cell">${esc(b.owner)}</td>
      <td>${b.client ? `<span class="client-pill">${esc(b.client)}</span>` : '<span style="color:var(--muted2)">—</span>'}</td>
      <td><span style="display:inline-flex;align-items:center;gap:6px;font-size:12.5px;"><span class="bl-pri pri-${esc(b.priority || 'Medium')}" style="margin:0"></span>${esc(b.priority || 'Medium')}</span></td>
      <td>${blStatusTag(b.status)}</td>
      <td><div class="date-cell">${fmtDate(b.expectedDate)}</div><span class="bl-due ${due.cls}" style="display:inline-block;margin-top:4px;">${esc(due.text)}</span></td>
      <td style="max-width:240px;font-size:12px;color:var(--text2);">${esc((b.remark || '').slice(0, 120))}</td>
    </tr>`;
  }).join('');
}

function renderBlChart(groups) {
  const dark = isDark(), tc = textColor(), gc = gridColor(), cf = chartFont(), mf = monoFont();
  const labels = groups.map(g => g.name);
  mkChart('cBlOwner', 'bar', {
    labels,
    datasets: [
      { label: 'Overdue', data: groups.map(g => g.overdue), backgroundColor: dark ? 'rgba(248,113,113,.7)' : '#fca5a5', borderColor: dark ? '#f87171' : '#ef4444', borderWidth: 1.5 },
      { label: 'Pending (on track)', data: groups.map(g => g.pending - g.overdue), backgroundColor: dark ? 'rgba(107,138,255,.6)' : 'rgba(79,110,247,.35)', borderColor: dark ? '#6b8aff' : '#4f6ef7', borderWidth: 1.5 },
      { label: 'Completed', data: groups.map(g => g.done), backgroundColor: dark ? 'rgba(52,211,153,.7)' : '#6ee7b7', borderColor: dark ? '#34d399' : '#10b981', borderWidth: 1.5 }
    ]
  }, {
    indexAxis: 'y',
    plugins: { legend: { position: 'bottom', labels: { font: cf, color: tc, padding: 12 } } },
    scales: {
      x: { stacked: true, beginAtZero: true, ticks: { stepSize: 1, font: mf, color: tc }, grid: { color: gc } },
      y: { stacked: true, ticks: { font: cf, color: tc }, grid: { display: false } }
    }
  });
}

// ── ADD / EDIT ────────────────────────────────────────────
function blFillFormLists() {
  document.getElementById('blOwnerList').innerHTML = blOwners().map(o => `<option value="${esc(o)}">`).join('');
  document.getElementById('blClientList').innerHTML = blClients().map(c => `<option value="${esc(c)}">`).join('');
  document.getElementById('bl_priority').innerHTML = BL_PRIORITIES.map(p => `<option>${p}</option>`).join('');
  document.getElementById('bl_status').innerHTML = BL_STATUSES.map(s => `<option>${s}</option>`).join('');
}
function blSetRemarkRequired(on) {
  document.getElementById('bl_remark_req').style.display = on ? 'inline' : 'none';
}
let blOrigExpected = null;
function openBlModal(prefill) {
  blFillFormLists();
  const p = prefill || {};
  document.getElementById('blModalTitle').textContent = 'New Backlog Item';
  document.getElementById('bl_id').value = '';
  document.getElementById('bl_title').value = p.title || '';
  document.getElementById('bl_desc').value = p.desc || '';
  document.getElementById('bl_owner').value = '';
  document.getElementById('bl_client').value = p.client || '';
  document.getElementById('bl_priority').value = 'Medium';
  document.getElementById('bl_status').value = 'Not Started';
  document.getElementById('bl_logged').value = blToday();
  document.getElementById('bl_expected').value = '';
  document.getElementById('bl_closed').value = '';
  document.getElementById('bl_closed_err').style.display = 'none';
  document.getElementById('bl_issue').value = p.linkedIssue || '';
  document.getElementById('bl_remark').value = '';
  document.getElementById('bl_log_section').style.display = 'none';
  blOrigExpected = null;
  blSetRemarkRequired(false);
  document.getElementById('blEditOverlay').classList.add('open');
  document.getElementById('bl_title').focus();
}
function openBlEdit(id) {
  const b = backlogs.find(x => x.id === id);
  if (!b) return;
  blFillFormLists();
  document.getElementById('blModalTitle').textContent = `Edit Backlog Item #${b.id}`;
  document.getElementById('bl_id').value = b.id;
  document.getElementById('bl_title').value = b.title || '';
  document.getElementById('bl_desc').value = b.desc || '';
  document.getElementById('bl_owner').value = b.owner || '';
  document.getElementById('bl_client').value = b.client || '';
  document.getElementById('bl_priority').value = b.priority || 'Medium';
  document.getElementById('bl_status').value = b.status || 'Not Started';
  document.getElementById('bl_logged').value = b.loggedDate || '';
  document.getElementById('bl_expected').value = b.expectedDate || '';
  document.getElementById('bl_closed').value = b.closedDate || '';
  document.getElementById('bl_closed_err').style.display = 'none';
  document.getElementById('bl_issue').value = b.linkedIssue || '';
  document.getElementById('bl_remark').value = b.remark || '';
  blOrigExpected = b.expectedDate || null;
  blSetRemarkRequired(false);
  renderBlLog(b.updateLog || []);
  document.getElementById('bl_log_section').style.display = 'block';
  document.getElementById('blEditOverlay').classList.add('open');
}
function closeBlModal() { document.getElementById('blEditOverlay').classList.remove('open'); }
function blFromIssue(issueId) {
  const i = issues.find(x => x.id === issueId);
  if (!i) return;
  closeView();
  showPage('backlog');
  openBlModal({ title: i.title, desc: i.desc, client: i.client, linkedIssue: i.id });
}

function renderBlLog(logs) {
  const box = document.getElementById('bl_log');
  const cnt = document.getElementById('bl_log_count');
  if (!logs.length) {
    box.innerHTML = '<div style="font-size:12px;color:var(--muted2);font-style:italic;padding:8px 0;">No updates recorded yet.</div>';
    cnt.textContent = '';
    return;
  }
  cnt.textContent = `${logs.length} update${logs.length > 1 ? 's' : ''}`;
  box.innerHTML = blLogHtml(logs);
}
function blLogHtml(logs) {
  return [...logs].reverse().map((l, idx) => {
    const latest = idx === 0;
    return `<div style="background:${latest ? 'var(--accent-light)' : 'var(--bg)'};border:1px solid ${latest ? 'rgba(107,138,255,.25)' : 'var(--border)'};border-radius:8px;padding:10px 12px;">
      <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:3px;">
        <span style="font-size:11px;font-weight:700;color:${latest ? 'var(--accent)' : 'var(--muted)'};font-family:var(--mono);">${esc(l.date)}</span>
        ${l.updatedBy ? `<span style="font-size:11px;color:var(--muted);">by ${esc(l.updatedBy)}</span>` : ''}
      </div>
      <div style="font-size:12px;color:var(--text2);line-height:1.6;">${esc(l.note)}</div>
      ${(l.changes || []).map(c => `<div style="margin-top:3px;font-size:11px;color:var(--muted);">${esc(c)}</div>`).join('')}
    </div>`;
  }).join('');
}

async function saveBacklog() {
  const id = parseInt(document.getElementById('bl_id').value) || null;
  const title = document.getElementById('bl_title').value.trim();
  const owner = document.getElementById('bl_owner').value.trim();
  const expected = document.getElementById('bl_expected').value;
  const status = document.getElementById('bl_status').value;
  const remark = document.getElementById('bl_remark').value.trim();
  let closed = document.getElementById('bl_closed').value;

  if (!title || !owner || !expected) { alert('Backlog item, Assigned To and Expected Closing Date are required.'); return; }
  if (closed && closed > blToday()) { document.getElementById('bl_closed_err').style.display = 'block'; return; }
  document.getElementById('bl_closed_err').style.display = 'none';

  // closed date follows status
  if (status === 'Completed' && !closed) closed = blToday();
  if (status !== 'Completed') closed = null;

  const linked = document.getElementById('bl_issue').value;
  const payload = {
    title, owner,
    desc: document.getElementById('bl_desc').value.trim(),
    client: document.getElementById('bl_client').value.trim(),
    priority: document.getElementById('bl_priority').value,
    status,
    loggedDate: document.getElementById('bl_logged').value || blToday(),
    expectedDate: expected,
    closedDate: closed,
    linkedIssue: linked ? Number(linked) : null,
    remark
  };

  try {
    let saved;
    if (!id) {
      payload.dueRevisions = 0;
      payload.createdBy = blActor();
      payload.updateLog = [{ date: blNow(), note: remark || 'Backlog item created', changes: [`Assigned to ${owner}`, `Expected closing: ${fmtDate(expected)}`], updatedBy: blActor() }];
      saved = await blApi('POST', null, payload);
      backlogs.push(saved);
      toast('Backlog item added', 'success');
    } else {
      const old = backlogs.find(x => x.id === id);
      const changes = [];
      if (old.status !== status) changes.push(`Status: ${old.status} → ${status}`);
      if ((old.owner || '') !== owner) changes.push(`Reassigned: ${old.owner || '—'} → ${owner}`);
      if ((old.priority || '') !== payload.priority) changes.push(`Priority: ${old.priority || '—'} → ${payload.priority}`);
      const dateChanged = (old.expectedDate || '') !== expected;
      if (dateChanged) changes.push(`Expected date: ${fmtDate(old.expectedDate)} → ${fmtDate(expected)}`);

      if (dateChanged && !remark) {
        blSetRemarkRequired(true);
        document.getElementById('bl_remark').focus();
        toast('Please add a remark explaining the new expected date', 'error');
        return;
      }
      const remarkChanged = remark !== (old.remark || '');
      const log = [...(old.updateLog || [])];
      if (changes.length || remarkChanged) {
        log.push({ date: blNow(), note: remarkChanged && remark ? remark : 'Updated', changes, updatedBy: blActor() });
      }
      payload.updateLog = log;
      payload.dueRevisions = (old.dueRevisions || 0) + (dateChanged && old.expectedDate && expected > old.expectedDate ? 1 : 0);
      saved = await blApi('PUT', id, payload);
      const idx = backlogs.findIndex(x => x.id === id);
      if (idx !== -1) backlogs[idx] = saved;
      toast('Backlog item updated', 'success');
    }
    closeBlModal();
    renderBacklog();
  } catch (e) {
    toast(e.message || 'Failed to save', 'error');
  }
}

async function blMarkDone(id) {
  const b = backlogs.find(x => x.id === id);
  if (!b || blIsDone(b)) return;
  const log = [...(b.updateLog || []), { date: blNow(), note: 'Marked as completed', changes: [`Status: ${b.status} → Completed`], updatedBy: blActor() }];
  try {
    const saved = await blApi('PUT', id, { ...b, status: 'Completed', closedDate: blToday(), updateLog: log });
    const idx = backlogs.findIndex(x => x.id === id);
    if (idx !== -1) backlogs[idx] = saved;
    renderBacklog();
    if (document.getElementById('blViewOverlay').classList.contains('open')) openBlView(id);
    toast('Marked as completed', 'success');
  } catch (e) { toast(e.message || 'Failed to update', 'error'); }
}

async function blReopen(id) {
  const b = backlogs.find(x => x.id === id);
  if (!b || !blIsDone(b)) return;
  const log = [...(b.updateLog || []), { date: blNow(), note: 'Reopened', changes: ['Status: Completed → In Progress'], updatedBy: blActor() }];
  try {
    const saved = await blApi('PUT', id, { ...b, status: 'In Progress', closedDate: null, updateLog: log });
    const idx = backlogs.findIndex(x => x.id === id);
    if (idx !== -1) backlogs[idx] = saved;
    renderBacklog();
    openBlView(id);
    toast('Item reopened', 'success');
  } catch (e) { toast(e.message || 'Failed to update', 'error'); }
}

async function blQuickRemark(id) {
  const inp = document.getElementById('bl_qr');
  const text = inp.value.trim();
  if (!text) { toast('Type a remark first', 'error'); return; }
  const b = backlogs.find(x => x.id === id);
  if (!b) return;
  const log = [...(b.updateLog || []), { date: blNow(), note: text, changes: [], updatedBy: blActor() }];
  try {
    const saved = await blApi('PUT', id, { ...b, remark: text, updateLog: log });
    const idx = backlogs.findIndex(x => x.id === id);
    if (idx !== -1) backlogs[idx] = saved;
    renderBacklog();
    openBlView(id);
    toast('Remark added', 'success');
  } catch (e) { toast(e.message || 'Failed to add remark', 'error'); }
}

async function deleteBacklog(id) {
  if (!confirm('Delete this backlog item?')) return;
  try {
    await blApi('DELETE', id);
    backlogs = backlogs.filter(x => x.id !== id);
    closeBlView();
    renderBacklog();
    toast('Backlog item deleted', 'success');
  } catch (e) { toast(e.message || 'Failed to delete', 'error'); }
}

// ── VIEW ──────────────────────────────────────────────────
function openBlView(id) {
  const b = backlogs.find(x => x.id === id);
  if (!b) return;
  const due = blDueInfo(b);
  const linked = b.linkedIssue ? issues.find(i => i.id === b.linkedIssue) : null;
  const linkedHtml = b.linkedIssue
    ? (linked
      ? `<a href="#" style="color:var(--accent);font-weight:600;text-decoration:none;" onclick="event.preventDefault();closeBlView();showPage('issues');viewIssue(${linked.id})">#${linked.id} — ${esc(linked.title)}</a>`
      : `#${b.linkedIssue}`)
    : '<span style="color:var(--muted2)">None</span>';
  document.getElementById('blViewContent').innerHTML = `
    <div class="modal-header">
      <h2>${esc(b.title)}</h2>
      <div class="modal-meta">
        ${blStatusTag(b.status)}
        <span class="bl-due ${due.cls}">${esc(due.text)}</span>
        <span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;"><span class="bl-pri pri-${esc(b.priority || 'Medium')}" style="margin:0"></span>${esc(b.priority || 'Medium')}</span>
        ${b.client ? `<span class="client-pill">${esc(b.client)}</span>` : ''}
        <span style="color:var(--muted);font-size:12px;font-family:var(--mono)">#${b.id}</span>
      </div>
    </div>
    <div class="field-block"><div class="section-label">Details</div><div class="section-value">${esc(b.desc || 'No details added.')}</div></div>
    <div class="info-grid">
      <div><div class="section-label">Assigned To</div><div class="section-value" style="font-weight:600">${esc(b.owner)}</div></div>
      <div><div class="section-label">Linked Issue</div><div class="section-value">${linkedHtml}</div></div>
      <div><div class="section-label">Logged Date</div><div class="section-value">${fmtDate(b.loggedDate)}</div></div>
      <div><div class="section-label">Expected Closing Date</div><div class="section-value" style="font-weight:600">${fmtDate(b.expectedDate)}${b.dueRevisions ? ` <span class="bl-rev">📅 revised ${b.dueRevisions}×</span>` : ''}</div></div>
      <div><div class="section-label">Actual Closed Date</div><div class="section-value">${b.closedDate ? fmtDate(b.closedDate) : '<span style="color:var(--muted2)">Not closed yet</span>'}</div></div>
      <div><div class="section-label">Created By</div><div class="section-value">${esc(b.createdBy || '—')}</div></div>
    </div>
    <div class="field-block"><div class="section-label">Latest Remark</div><div class="remark-box">${esc(b.remark || 'No remarks added yet.')}</div></div>
    <div class="field-block">
      <div class="section-label">Add a quick remark</div>
      <div style="display:flex;gap:8px;">
        <input class="f-input" id="bl_qr" placeholder="Progress update, blocker, next step…" onkeydown="if(event.key==='Enter')blQuickRemark(${b.id})"/>
        <button class="btn-primary" style="white-space:nowrap;" onclick="blQuickRemark(${b.id})">Add</button>
      </div>
    </div>
    <div class="field-block"><div class="section-label" style="margin-bottom:10px;">📋 Update Log ${b.updateLog && b.updateLog.length ? `<span style="font-size:10px;font-weight:600;background:var(--accent-light);color:var(--accent);padding:2px 8px;border-radius:10px;margin-left:6px;">${b.updateLog.length}</span>` : ''}</div>
      <div style="max-height:220px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;">${b.updateLog && b.updateLog.length ? blLogHtml(b.updateLog) : '<div style="font-size:12px;color:var(--muted2);font-style:italic;">No updates recorded yet.</div>'}</div>
    </div>
    <div class="modal-actions">
      <button class="btn-del" onclick="deleteBacklog(${b.id})">🗑 Delete</button>
      ${blIsDone(b)
        ? `<button class="btn-ghost" onclick="blReopen(${b.id})">↩ Reopen</button>`
        : `<button class="btn-ghost" style="color:var(--success);border-color:var(--success);" onclick="blMarkDone(${b.id})">✓ Mark Completed</button>`}
      <button class="btn-primary" onclick="closeBlView();openBlEdit(${b.id})">✏ Edit</button>
    </div>`;
  document.getElementById('blViewOverlay').classList.add('open');
}
function closeBlView() { document.getElementById('blViewOverlay').classList.remove('open'); }

// ── REPORTS (Excel / PDF) ─────────────────────────────────
const BL_HEAD = ['#', 'Backlog Item', 'Assigned To', 'Client', 'Priority', 'Status', 'Logged Date', 'Expected Closing', 'Closed Date', 'Schedule', 'Date Revisions', 'Linked Issue', 'Remarks', 'Details'];
function blRow(b) {
  return [b.id, b.title, b.owner, b.client || '', b.priority || '', b.status, fmtDate(b.loggedDate).replace('—', ''),
    fmtDate(b.expectedDate).replace('—', ''), b.closedDate ? fmtDate(b.closedDate) : '', blDuePlain(b),
    b.dueRevisions || 0, b.linkedIssue ? `#${b.linkedIssue}` : '', b.remark || '', b.desc || ''];
}
function blReportList(kind) {
  // On the Backlog page, exports follow the active filters; from Reports page they use the chosen scope
  let list = currentPage === 'backlog' && !kind ? blFiltered() : [...backlogs];
  if (kind === 'overdue') list = list.filter(blIsOverdue);
  if (kind === 'pending') list = list.filter(b => !blIsDone(b));
  return list;
}
function blSheetName(name, used) {
  let n = name.replace(/[\[\]:*?\/\\]/g, ' ').trim().substring(0, 31) || 'Sheet';
  let k = 2, base = n;
  while (used.has(n.toLowerCase())) { n = base.substring(0, 28) + ' ' + k++; }
  used.add(n.toLowerCase());
  return n;
}
function rpt_backlog(fmt, kind) {
  const list = blReportList(kind);
  if (!list.length) { toast('No backlog items to export', 'error'); return; }
  const groups = blGroup(list);
  const label = kind === 'overdue' ? 'Overdue_Backlog' : kind === 'pending' ? 'Pending_Backlog' : 'Backlog_PersonWise';
  const title = kind === 'overdue' ? 'Overdue Backlog' : kind === 'pending' ? 'Pending Backlog' : 'Backlog — Person-Wise';

  if (fmt === 'excel') {
    const wb = XLSX.utils.book_new();
    const used = new Set();
    const addSheet = (name, rows) => {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(60, Math.max(...rows.map(r => String(r[i] ?? '').length), 10)) }));
      XLSX.utils.book_append_sheet(wb, ws, blSheetName(name, used));
    };
    addSheet('Summary', [
      ['Person', 'Total', 'Pending', 'Overdue', 'Completed', '% Complete', 'Next Expected Date'],
      ...groups.map(g => {
        const next = g.items.filter(b => !blIsDone(b)).map(b => b.expectedDate).filter(Boolean).sort()[0];
        return [g.name, g.items.length, g.pending, g.overdue, g.done, g.items.length ? Math.round(g.done / g.items.length * 100) + '%' : '0%', next ? fmtDate(next) : ''];
      })
    ]);
    addSheet('All Items', [BL_HEAD, ...groups.flatMap(g => g.items).map(blRow)]);
    groups.forEach(g => addSheet(g.name, [BL_HEAD, ...g.items.map(blRow)]));
    XLSX.writeFile(wb, `BugTrack_${label}_${today()}.xlsx`);
    toast('Excel downloaded', 'success');
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: 'landscape' });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(16); doc.text(`BugTrack — ${title}`, 14, 18);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(100);
  doc.text(`Generated: ${today()}   |   ${list.length} item(s), ${groups.length} person(s)`, 14, 25);
  doc.setTextColor(0);
  const head = [['#', 'Backlog Item', 'Client', 'Priority', 'Status', 'Expected Closing', 'Schedule', 'Remarks']];
  const body = [];
  groups.forEach(g => {
    body.push([{ content: `${g.name}  —  ${g.pending} pending, ${g.overdue} overdue, ${g.done} completed`, colSpan: 8, styles: { fillColor: [232, 236, 248], textColor: [26, 29, 39], fontStyle: 'bold' } }]);
    g.items.forEach(b => body.push([b.id, b.title, b.client || '', b.priority || '', b.status, fmtDate(b.expectedDate), blDuePlain(b), b.remark || '']));
  });
  doc.autoTable({
    startY: 30, head, body,
    styles: { fontSize: 8, overflow: 'linebreak' }, headStyles: { fillColor: [79, 110, 247] },
    columnStyles: { 0: { cellWidth: 10 }, 1: { cellWidth: 70 }, 7: { cellWidth: 70 } },
    margin: { left: 14, right: 14 }, theme: 'striped'
  });
  doc.save(`BugTrack_${label}_${today()}.pdf`);
  toast('PDF downloaded', 'success');
}

// ── INIT ──────────────────────────────────────────────────
fetchBacklogs();
blLoadUsers();
