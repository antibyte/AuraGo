const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
class Element {
    constructor() { this.children = []; this.options = []; this.dataset = {}; this.attributes = new Map(); this.value = ''; this.hidden = false; this.disabled = false; this.open = false; this.textContent = ''; }
    setAttribute(name, value) { this.attributes.set(name, String(value)); }
    getAttribute(name) { return this.attributes.get(name) ?? null; }
    removeAttribute(name) { this.attributes.delete(name); }
    replaceChildren(...items) { this.children = items; this.options = items; }
    appendChild(item) { this.children.push(item); }
    add(item) { this.options.push(item); }
    set innerHTML(_) { throw new Error('unsafe HTML rendering'); }
}
const elements = new Map();
for (const id of ['status', 'catalog-error', 'summary', 'history', 'reports', 'progress', 'counts', 'rows', 'start', 'stop', 'target', 'profile', 'report', 'results', 'bindings-panel', 'bindings', 'prerequisites', 'prerequisites-hint', 'prerequisites-summary', 'prerequisite-list']) elements.set('selftest-' + id, new Element());
elements.set('sec-tools', new Element());
elements.get('selftest-profile').value = 'read';
const listeners = new Map();
const timers = new Map(); let timerID = 0;
let posts = 0; let calls = 0; let finishStart; let failDetails = false;
let includeSkills = true;
let allowSkills = true;
let failCatalog = false;
let failHistory = false;
const id = 'a'.repeat(32);
const previousID = 'b'.repeat(32);
const run = { id, status: 'running', summary: { enabled_tools: 3, executed_tools: 1, verdicts: { FAIL: 1 } }, cases: [
    { template_id: 'PASS', tool: 'filesystem', verdict: 'PASS' },
    { template_id: 'FAIL', tool: 'filesystem', verdict: 'FAIL' },
    { template_id: 'BLOCKED', tool: 'filesystem', verdict: 'BLOCKED_PERMISSION' },
    { template_id: 'UNCOVERED', tool: 'filesystem', verdict: 'NOT_COVERED' },
    { template_id: 'SKIPPED', tool: 'filesystem', verdict: 'SKIPPED_PROFILE' },
    { template_id: 'UNKNOWN', tool: '<img src=x onerror=alert(1)>', verdict: 'UNKNOWN', code: '<script>bad</script>' },
    { template_id: 'RUNNING', tool: 'filesystem', verdict: 'RUNNING' },
    { template_id: 'PENDING', tool: 'filesystem', verdict: 'PENDING' }
] };
const previous = { id: previousID, started: '2026-01-01T10:00:00Z', status:'complete', request: { targets:['integration:ansible'] },
    cases: [
        { tool:'other', template_id:'OP-00', verdict:'FAIL' },
        { tool:'integration:ansible', template_id:'ANS-01', verdict:'PASS' },
        { tool:'integration:ansible', template_id:'ANS-02', verdict:'BLOCKED_ACCESS' },
        { tool:'integration:ansible', template_id:'ANS-03', verdict:'NOT_COVERED' },
        { tool:'integration:ansible', template_id:'ANS-04', verdict:'SKIPPED_PROFILE' },
        { tool:'integration:ansible', template_id:'ANS-05', verdict:'UNKNOWN' },
        { tool:'other', template_id:'OP-01', verdict:'NOT_COVERED' },
        ...Array.from({ length: 346 }, () => ({ tool:'other', verdict:'SKIPPED_PROFILE' }))
    ] };
const longBlockedTargets = Array.from({ length: 48 }, (_, index) => ({
    name: 'unsupported_target_' + String(index).padStart(2, '0') + '_' + 'x'.repeat(96),
    kind: 'native', enabled: true, callable: false, status: 'future_status_code'
}));
const response = data => Promise.resolve({ ok: true, json: async () => data });
const document = { hidden: false, documentElement: { lang: 'en' }, getElementById: id => elements.get(id), createElement: () => new Element(), addEventListener: (name, fn) => listeners.set(name, fn) };
const ctx = { document, console, AbortController, Option: class { constructor(text, value) { this.text = text; this.value = value; this.disabled = false; } }, t: key => key === 'config.section.ansible.label' ? 'Ansible' : key === 'config.section.evomap.label' ? 'EvoMap' : key,
    setTimeout: fn => { timers.set(++timerID, fn); return timerID; }, clearTimeout: id => timers.delete(id), addEventListener: () => {},
    fetch: (url, options = {}) => { calls++;
        if (options.method === 'POST' && url === '/api/self-tests') { posts++; return new Promise(resolve => { finishStart = data => resolve({ ok: true, json: async () => data }); }); }
        if (url.endsWith('/cancel')) { run.status = 'cancelled'; return response({ cancelled: true }); }
        if (url.endsWith('/catalog') && failCatalog) return Promise.resolve({ ok: false, status: 503 });
        if (url.endsWith('/catalog')) return response({ inventory: [
            { name: 'evomap', kind: 'native', enabled: true, callable: false, status: 'missing_node_secret' },
            { name: 'integration:evomap', kind: 'integration', enabled: true, callable: false, status: 'admin_only' },
            { name: 'list_skills', kind: 'native', enabled: includeSkills, callable: allowSkills, status: allowSkills ? 'active' : 'denied' },
            { name: 'list_agent_skills', kind: 'native', enabled: true, callable: true, status: 'active' },
            { name: 'list_skill_templates', kind: 'native', enabled: true, callable: true, status: 'active' },
            { name: 'unknown_blocked', kind: 'native', enabled: true, callable: false, status: 'future_status_code' },
            { name: 'legacy_undefined', enabled: true },
            { name: 'legacy_null', enabled: true, callable: null, status: null },
            { name: 'filesystem', enabled: true },
            { name: 'integration:ansible', enabled: true },
            { name: 'integration:custom', enabled: true },
            ...longBlockedTargets
        ] });
        if (url === '/api/self-tests' && failHistory) return Promise.resolve({ ok: false, status: 503 });
        if (url === '/api/self-tests') return response({ runs: posts ? [run, previous] : [] });
        if (failDetails) return Promise.resolve({ok: false, status: 503});
        if (url.endsWith(previousID)) return response(previous);
        return response(run);
    }
};
ctx.window = ctx;
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '..', 'js', 'dashboard', 'self-tests.js'), 'utf8'), ctx);
const flush = () => new Promise(resolve => setImmediate(resolve));
const click = action => listeners.get('click')({ target: { closest: () => ({ dataset: { selftestAction: action } }) } });
(async () => {
    await ctx.AuraSelfTests.load();
    assert.match(elements.get('selftest-status').textContent, /empty/);
    failCatalog = true;
    await ctx.AuraSelfTests.load();
    assert.equal(elements.get('selftest-start').disabled, true, 'a failed inventory refresh must block execution');
    click('start'); await flush();
    assert.equal(posts, 0, 'a stale all-target selection must not run');
    failCatalog = false;
    await ctx.AuraSelfTests.load();
    assert.equal(elements.get('selftest-start').disabled, false, 'a fresh inventory allows a run again');
    failHistory = true;
    includeSkills = false;
    await ctx.AuraSelfTests.load();
    assert.equal(elements.get('selftest-start').disabled, false, 'a history outage does not invalidate a fresh catalog');
    assert.equal(elements.get('selftest-target').options.some(item => item.value === 'list_skills'), false);
    assert.equal(elements.get('selftest-catalog-error').hidden, true);
    assert.match(elements.get('selftest-status').textContent, /history_failed/);
    failHistory = false;
    includeSkills = true;
    await ctx.AuraSelfTests.load();
    const targetOptions = elements.get('selftest-target').options;
    assert.equal(targetOptions.find(option => option.value === 'integration:ansible').text, 'Ansible', 'known integration uses the existing localized config-section label');
    assert.equal(targetOptions.find(option => option.value === 'integration:ansible').value, 'integration:ansible', 'target value remains the technical ID');
    assert.equal(targetOptions.find(option => option.value === 'integration:custom').text, 'integration:custom', 'unknown integration ID stays verbatim');
    const evomap = targetOptions.find(option => option.value === 'evomap');
    const evomapIntegration = targetOptions.find(option => option.value === 'integration:evomap');
    const skillList = targetOptions.find(option => option.value === 'list_skills');
    const agentSkillList = targetOptions.find(option => option.value === 'list_agent_skills');
    const skillTemplates = targetOptions.find(option => option.value === 'list_skill_templates');
    assert.equal(evomap.disabled, true, 'an enabled target with a missing prerequisite cannot be started alone');
    assert.match(evomap.text, /dashboard\.selftest_target_unavailable/);
    assert.match(evomap.text, /dashboard\.selftest_target_kind_tool/);
    assert.doesNotMatch(evomap.text, /missing_node_secret/, 'raw prerequisite codes stay hidden');
    assert.equal(evomapIntegration.disabled, true, 'the integration target is independently marked unavailable');
    assert.match(evomapIntegration.text, /EvoMap.*dashboard\.selftest_target_kind_integration/);
    assert.match(evomapIntegration.text, /dashboard\.selftest_target_unavailable/);
    assert.doesNotMatch(evomapIntegration.text, /admin_only/);
    assert.notEqual(evomap.text, evomapIntegration.text, 'the native tool and integration remain visually distinct');
    assert.equal(skillList.disabled, false, 'a healthy skill-list check stays selectable');
    assert.equal(agentSkillList.disabled, false, 'the Agent Skill inventory stays selectable');
    assert.equal(skillTemplates.disabled, false, 'the Skill template inventory stays selectable');
    assert.equal(targetOptions.find(option => option.value === 'legacy_undefined').disabled, false, 'old inventories without callable stay usable');
    assert.equal(targetOptions.find(option => option.value === 'legacy_null').disabled, false, 'null callable from old inventories stays usable');
    assert.equal(targetOptions.find(option => option.value === 'unknown_blocked').disabled, true);
    assert.doesNotMatch(targetOptions.find(option => option.value === 'unknown_blocked').text, /future_status_code/);
    assert.equal(targetOptions[0].value, '', 'the all-target choice remains available');
    assert.equal(targetOptions[0].disabled, false, 'one unavailable target does not lock the full suite');
    const prerequisites = elements.get('selftest-prerequisites');
    assert.equal(prerequisites.hidden, false);
    assert.equal(prerequisites.open, false, 'long prerequisite lists start collapsed');
    assert.equal(elements.get('selftest-prerequisites-hint').hidden, false, 'the short field hint is visible');
    assert.equal(elements.get('selftest-target').getAttribute('aria-describedby'), 'selftest-prerequisites-hint', 'the target field describes only the short hint');
    assert.equal(elements.get('selftest-prerequisite-list').children.length, 51, 'all unavailable targets remain reachable in the details list');
    assert.match(elements.get('selftest-prerequisites-summary').textContent, /51/, 'the short summary reports the blocked-target count');
    const prerequisiteText = elements.get('selftest-prerequisite-list').children.map(row => row.textContent).join(' · ');
    assert.match(prerequisiteText, /dashboard\.selftest_evomap_node_secret_missing/);
    assert.match(prerequisiteText, /dashboard\.selftest_target_probe_unavailable/);
    assert.match(prerequisiteText, /dashboard\.selftest_target_setup_unavailable/);
    assert.doesNotMatch(prerequisiteText, /missing_node_secret|admin_only|future_status_code/);
    prerequisites.open = true;
    await ctx.AuraSelfTests.load();
    assert.equal(prerequisites.open, true, 'inventory refresh keeps an expanded details list open');
    prerequisites.open = false;
    await ctx.AuraSelfTests.load();
    assert.equal(prerequisites.open, false, 'inventory refresh keeps a collapsed details list closed');
    const target = elements.get('selftest-target');
    target.id = 'selftest-target';
    target.value = 'evomap'; listeners.get('change')({ target });
    assert.equal(elements.get('selftest-start').disabled, true, 'only the unavailable single target disables Start');
    click('start'); await flush();
    assert.equal(posts, 0, 'a disabled individual target never submits a run');
    target.value = 'integration:evomap'; listeners.get('change')({ target });
    assert.equal(elements.get('selftest-start').disabled, true, 'the unavailable integration is blocked independently');
    target.value = 'list_skills'; listeners.get('change')({ target });
    assert.equal(elements.get('selftest-start').disabled, false, 'another target remains runnable');
    includeSkills = false;
    await ctx.AuraSelfTests.load();
    assert.equal(target.value, 'list_skills', 'a removed selection must not fall back to all');
    assert.equal(target.options.find(option => option.value === target.value)?.disabled, true, 'retain the removed selection as unavailable');
    assert.equal(elements.get('selftest-start').disabled, true);
    click('start'); await flush();
    assert.equal(posts, 0, 'removing a selected target must never start a full run');
    includeSkills = true;
    allowSkills = false;
    await ctx.AuraSelfTests.load();
    assert.equal(target.value, 'list_skills');
    assert.equal(elements.get('selftest-start').disabled, true, 'a target returning without permission stays unavailable');
    assert.equal(elements.get('selftest-prerequisite-list').children.length, 52);
    allowSkills = true;
    await ctx.AuraSelfTests.load();
    assert.equal(target.value, 'list_skills');
    assert.equal(elements.get('selftest-start').disabled, false);
    assert.doesNotMatch(JSON.stringify([target.dataset, elements.get('selftest-prerequisite-list').dataset]), /missing_node_secret|admin_only|future_status_code/);
    target.value = ''; listeners.get('change')({ target });
    assert.equal(elements.get('selftest-start').disabled, false, 'the all-target choice remains runnable');
    const englishDashboard = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lang', 'dashboard', 'en.json'), 'utf8'));
    const toolsMarkup = fs.readFileSync(path.join(__dirname, '..', 'dashboard', 'sections', 'tools.html'), 'utf8');
    const dashboardStyles = fs.readFileSync(path.join(__dirname, '..', 'css', 'dashboard.css'), 'utf8');
    assert.match(toolsMarkup, /<details id="selftest-prerequisites"/, 'the long prerequisite list uses native details disclosure');
    assert.doesNotMatch(toolsMarkup, /selftest-prerequisite-list[^>]*(?:aria-live|role="status")/, 'the long list is not a live region');
    const selfTestsSource = fs.readFileSync(path.join(__dirname, '..', 'js', 'dashboard', 'self-tests.js'), 'utf8');
    assert.match(selfTestsSource, /setAttribute\('aria-describedby', 'selftest-prerequisites-hint'\)/, 'the target field describes only the short prerequisite hint');
    assert.match(selfTestsSource, /removeAttribute\('aria-describedby'\)/, 'the short hint is not described when no target is blocked');
    assert.match(dashboardStyles, /#selftest-prerequisite-list li[\s\S]*?overflow-wrap:\s*anywhere/, 'long unbroken target names can wrap');
    for (const locale of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
        const sections = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lang', 'config', 'sections', locale + '.json'), 'utf8'));
        assert.ok(sections['config.section.ansible.label'], `missing existing Ansible integration label in ${locale}`);
        assert.ok(sections['config.section.evomap.label'], `missing existing EvoMap integration label in ${locale}`);
        const dashboard = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'lang', 'dashboard', locale + '.json'), 'utf8'));
        for (const key of ['target_unavailable', 'target_kind_tool', 'target_kind_integration', 'prerequisites_notice', 'prerequisites_summary', 'evomap_node_secret_missing', 'agent_skill_manager_unavailable', 'target_admin_only', 'target_permission_denied', 'target_setup_unavailable', 'target_probe_unavailable']) {
            assert.ok(dashboard['dashboard.selftest_' + key], `missing dashboard.selftest_${key} in ${locale}`);
        }
        if (locale !== 'en') assert.notEqual(dashboard['dashboard.selftest_prerequisites_notice'], englishDashboard['dashboard.selftest_prerequisites_notice'], `untranslated prerequisite notice in ${locale}`);
        if (locale !== 'en') assert.notEqual(dashboard['dashboard.selftest_prerequisites_summary'], englishDashboard['dashboard.selftest_prerequisites_summary'], `untranslated prerequisite summary in ${locale}`);
    }
    click('start'); click('start'); await flush();
    assert.equal(posts, 1, 'duplicate start'); assert.equal(elements.get('selftest-start').disabled, true);
    finishStart(run); await flush(); await flush();
    assert.equal(elements.get('selftest-stop').disabled, false);
    assert.equal(elements.get('selftest-progress').max, 8);
    assert.equal(elements.get('selftest-progress').value, 6, 'PENDING and RUNNING are not counted as complete');
    assert.match(elements.get('selftest-counts').textContent, /selftest_passed 1.*selftest_errors 1.*selftest_blocked 1.*selftest_skipped 1.*selftest_uncovered 1.*selftest_unconfirmed 1.*selftest_open 2/);
    const unsafeToolRow = elements.get('selftest-rows').children.find(row => row.children[0].textContent === 'UNKNOWN');
    assert.equal(unsafeToolRow.children[1].textContent, run.cases[5].tool, 'unknown tool data is rendered literally');
    assert.equal(unsafeToolRow.children[3].textContent, run.cases[5].code, 'diagnostic text is rendered literally');
    assert.equal(elements.get('selftest-report').href, '/api/self-tests/' + id + '/report.md');
    elements.get('sec-tools').hidden = true;
    const count = calls; for (const fn of [...timers.values()]) await fn();
    assert.equal(calls, count, 'hidden section polled');
    elements.get('sec-tools').hidden = false;
    click('stop'); await flush(); await flush();
    assert.equal(elements.get('selftest-stop').disabled, true);
    assert.equal(elements.get('selftest-start').disabled, false);
    assert.match(elements.get('selftest-status').textContent, /cancelled/);
    await ctx.AuraSelfTests.load();
    assert.equal(elements.get('selftest-reports').hidden, false);
    listeners.get('change')({ target: {id:'selftest-history', value:previousID} });
    await flush(); await flush();
    assert.equal(posts, 1, 'reading a report launched a run');
    failCatalog = true;
    await ctx.AuraSelfTests.load(id);
    assert.equal(elements.get('selftest-report').href, '/api/self-tests/' + id + '/report.md', 'a catalog outage must not block reading another saved report');
    assert.equal(elements.get('selftest-catalog-error').hidden, false);
    assert.equal(elements.get('selftest-target').disabled, true);
    assert.equal(elements.get('selftest-start').disabled, true);
    failCatalog = false;
    await ctx.AuraSelfTests.load(previousID);
    assert.equal(elements.get('selftest-target').disabled, false);
    assert.equal(elements.get('selftest-catalog-error').hidden, true);
    assert.equal(posts, 1, 'recovery never repeats a run');
    assert.equal(elements.get('selftest-rows').children.length, 353);
    assert.equal(elements.get('selftest-progress').max, 353);
    assert.equal(elements.get('selftest-progress').value, 353);
    assert.equal(elements.get('selftest-rows').children[0].children[0].textContent, 'ANS-01', 'selected Ansible target is shown first');
    assert.equal(elements.get('selftest-rows').children[0].children[1].textContent, 'Ansible', 'table shows the localized label');
    assert.equal(elements.get('selftest-counts').textContent, 'dashboard.selftest_passed 1 · dashboard.selftest_errors 1 · dashboard.selftest_blocked 1 · dashboard.selftest_skipped 347 · dashboard.selftest_uncovered 2 · dashboard.selftest_unconfirmed 1 · dashboard.selftest_open 0');
    assert.match(elements.get('selftest-summary').textContent, /Ansible/);
    assert.doesNotMatch(elements.get('selftest-summary').textContent, /integration:ansible/);
    const selectedHistoryOption = elements.get('selftest-history').options.find(option => option.value === previousID);
    assert.match(selectedHistoryOption.text, /Ansible/);
    assert.doesNotMatch(selectedHistoryOption.text, /integration:ansible/);
    assert.equal(elements.get('selftest-history').value, previousID, 'history value remains the saved run ID');
    assert.equal(elements.get('selftest-report').href, '/api/self-tests/' + previousID + '/report.md');
    assert.equal(previous.request.targets[0], 'integration:ansible', 'saved target remains the technical ID');
    assert.equal(previous.cases[0].tool, 'other', 'display order changed stored evidence');
    assert.equal(previous.cases[1].tool, 'integration:ansible', 'display label changed saved case data');
    failDetails = true;
    elements.get('selftest-history').value = id;
    const pending = ctx.AuraSelfTests.load(id);
    assert.equal(elements.get('selftest-start').disabled, true);
    click('start');
    await pending;
    assert.equal(posts, 1, 'launch while a report was still loading');
    assert.match(elements.get('selftest-status').textContent, /failed/);
    assert.equal(elements.get('selftest-history').value, previousID);
    assert.equal(elements.get('selftest-report').href, '/api/self-tests/' + previousID + '/report.md');
    assert.equal(elements.get('selftest-start').disabled, false);
    console.log('Self-test dashboard: target prerequisites, saved-run labels, verdict counts/progress, duplicate prevention, safe rendering, polling, stop and downloads passed.');
})().catch(error => { console.error(error); process.exitCode = 1; });
