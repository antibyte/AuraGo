#!/usr/bin/env node
// Runs the automations and tools section modules (ui/js/dashboard/sections/) in Node on a stub DOM and checks that
// cron jobs owned by EasyDrag (a flow's schedule) render read-only in both renderers: the cron job card
// (renderCronjobs, managed_by "easydrag") and the activity widget (renderActivity, source "flow"). The server refuses
// edit, toggle and delete of those jobs with 409.
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const dashboard = path.join(here, '..', 'ui', 'js', 'dashboard');

class El {
    constructor(tag) { this.tagName = String(tag || 'div').toUpperCase(); this.children = []; this.innerHTML = ''; this.textContent = ''; this.style = {}; this.className = ''; this.dataset = {}; }
    appendChild(node) { this.children.push(node); return node; }
    setAttribute() {}
    addEventListener() {}
}
const byId = new Map();
const document = {
    getElementById: (id) => { if (!byId.has(id)) byId.set(id, new El('div')); return byId.get(id); },
    createElement: (tag) => new El(tag),
    documentElement: { lang: 'en' },
    addEventListener() {}
};
const t = (key, params) => key + (params ? ' ' + JSON.stringify(params) : '');
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// shared-core.js's escAttr is esc plus quotes; this stub esc already escapes them.
const escAttr = esc;
const truncate = (s, max) => (String(s || '').length > max ? String(s).slice(0, max) + '…' : String(s || ''));

const sandbox = { window: {}, document, console, t, tOr: key => t(key), esc, escAttr, truncate, LANG: 'en', setTimeout, clearTimeout, URLSearchParams, AbortController, DashSections: { register() {} } };
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(dashboard, "../precision/icons.js"), "utf8"), sandbox);
Object.assign(sandbox, sandbox.window);
// main.js boots the page at load time (DOM, Chart.js), so only its two shared helpers are taken: function declarations
// are hoisted, and a wrapper that returns them before the body never runs the body.
const mainFile = path.join(dashboard, 'main.js');
const mainSource = fs.readFileSync(mainFile, 'utf8');
Object.assign(sandbox, vm.runInContext(`(function () {\nreturn { createLatestRequestGate, cronjobManagedLabel };\n${mainSource}\n})`, sandbox, { filename: mainFile })());
for (const id of ['automations', 'tools']) {
    const file = path.join(dashboard, 'sections', id + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), sandbox, { filename: file });
}

let failures = 0;
function check(name, cond, detail) {
    if (cond) { console.log('ok   ' + name); return; }
    failures++;
    console.log('FAIL ' + name + (detail ? ' — ' + detail : ''));
}
const hasEdit = (html) => html.includes('openCronEditModal');
const hasDelete = (html) => html.includes('deleteCronJob');
// The visible label carries its hint as a tooltip and is hidden from screen readers; they read the visually
// hidden label and hint instead, so nothing is read twice.
const hasManaged = (html) => html.includes('<span class="cronjobs-managed" title="dashboard.cronjobs_managed_easydrag_hint" aria-hidden="true">dashboard.cronjobs_managed_easydrag</span>') &&
    html.includes('<span class="visually-hidden">dashboard.cronjobs_managed_easydrag dashboard.cronjobs_managed_easydrag_hint</span>');
// Hostile ids and expressions: nothing of them may become markup.
const HOSTILE_ID = 'x<img src=y onerror=z>"&';
const HOSTILE_EXPR = '*/5 "<b>"&';
const escapedOnly = (html) => !html.includes('<img') && !html.includes('<b>') && html.includes('x&lt;img src=y onerror=z&gt;&quot;&amp;') && html.includes('*/5 &quot;&lt;b&gt;&quot;&amp;');

// ── Cronjobs tab ──
sandbox.renderCronjobs({
    jobs: [
        { id: 'mission_m1__n1', cron_expr: '0 9 * * *', task_prompt: '', source: 'flow', status: 'enabled', registered: true, managed_by: 'easydrag' },
        { id: 'agent-job', cron_expr: '*/5 * * * *', task_prompt: 'check mail', source: 'agent', status: 'enabled', registered: true }
    ],
    total: 2, enabled: 2, disabled: 0, errors: 0
});
const rows = document.getElementById('cronjobs-tbody').children;
check('tab: renders both jobs', rows.length === 2, String(rows.length));
const flowRow = (rows[0] || {}).innerHTML || '';
const agentRow = (rows[1] || {}).innerHTML || '';
check('tab: managed job has no Edit and no Delete', !hasEdit(flowRow) && !hasDelete(flowRow));
check('tab: managed job shows the EasyDrag label with its hint', hasManaged(flowRow));
check('tab: managed job names EasyDrag as its source', flowRow.includes('cronjobs-source-flow') && flowRow.includes('dashboard.cronjobs_source_flow'));
check('tab: other jobs keep Edit and Delete', hasEdit(agentRow) && hasDelete(agentRow) && !agentRow.includes('cronjobs-managed'));

// ── activity widget ──
sandbox.renderActivity({
    cron_jobs: [
        { id: 'mission_m1__n1', cron_expr: '0 9 * * *', task_prompt: '', source: 'flow' },
        { id: 'agent-job', cron_expr: '*/5 * * * *', task_prompt: 'check mail', source: 'agent' }
    ]
});
const details = document.getElementById('activity-details').innerHTML;
const items = details.split('<div class="activity-item">').slice(1);
check('activity: renders both jobs', items.length === 2, String(items.length));
check('activity: flow job has no Edit and no Delete', items[0] && !hasEdit(items[0]) && !hasDelete(items[0]));
check('activity: flow job shows the EasyDrag label with its hint', items[0] && hasManaged(items[0]));
check('activity: other jobs keep Edit and Delete', items[1] && hasEdit(items[1]) && hasDelete(items[1]) && !items[1].includes('cronjobs-managed'));

// ── hostile ids and expressions, managed and not, in both renderers ──
document.getElementById('cronjobs-tbody').children = [];
sandbox.renderCronjobs({
    jobs: [
        { id: HOSTILE_ID, cron_expr: HOSTILE_EXPR, task_prompt: '', source: 'flow', status: 'enabled', registered: true, managed_by: 'easydrag' },
        { id: HOSTILE_ID, cron_expr: HOSTILE_EXPR, task_prompt: 'p', source: 'agent', status: 'enabled', registered: true }
    ],
    total: 2, enabled: 2, disabled: 0, errors: 0
});
const hostileRows = document.getElementById('cronjobs-tbody').children.map(row => row.innerHTML);
check('tab: a hostile id and expression render escaped (managed job)', hostileRows[0] && escapedOnly(hostileRows[0]));
check('tab: a hostile id and expression render escaped (other job)', hostileRows[1] && escapedOnly(hostileRows[1]));
sandbox.renderActivity({
    cron_jobs: [
        { id: HOSTILE_ID, cron_expr: HOSTILE_EXPR, task_prompt: '', source: 'flow' },
        { id: HOSTILE_ID, cron_expr: HOSTILE_EXPR, task_prompt: 'p', source: 'agent' }
    ]
});
const hostileItems = document.getElementById('activity-details').innerHTML.split('<div class="activity-item">').slice(1);
check('activity: a hostile id and expression render escaped (flow job)', hostileItems.length === 2 && escapedOnly(hostileItems[0]));
check('activity: a hostile id and expression render escaped (other job)', hostileItems.length === 2 && escapedOnly(hostileItems[1]));

if (failures) { console.error(`${failures} check(s) failed`); process.exit(1); }
console.log('all dashboard cron job checks passed');
