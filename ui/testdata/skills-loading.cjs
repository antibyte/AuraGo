const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ui = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ui, file), 'utf8');
const strings = JSON.parse(read('lang/skills/de.json'));
const templateIds = [...read('../internal/tools/skill_templates.go').matchAll(/\bName:\s*"([\w-]+)"/g)].map(m => m[1]);
assert.ok(templateIds.includes('minimal_skill'));
for (const name of fs.readdirSync(path.join(ui, 'lang/skills'))) {
    const locale = JSON.parse(read('lang/skills/' + name));
    for (const id of templateIds) assert.ok(locale['skills.template_info_' + id]?.trim(), name + ' ' + id);
    assert.ok(locale['skills.load_failed'] && locale['skills.retry'], name);
}
const html = read('skills.html').split('id="template-modal"')[1].split('class="modal-actions"')[0];
assert.match(html, /role="status" aria-atomic="true">\s*<div id="template-description"/);
const fields = [...html.matchAll(/<(?:select|input|textarea) [^>]*id="([^"]+)"/g)];
assert.equal(fields.length, 8);
for (const [, id] of fields) assert.ok(html.includes('for="' + id + '"'), id);

const counts = ['sk-total', 'sk-agent', 'sk-user', 'sk-pending'];
const elements = new Map();
function el(id) {
    if (!elements.has(id)) {
        const classes = new Set();
        elements.set(id, {
            style: {}, dataset: {}, value: '', scrollTop: 321,
            setAttribute(key, value) { this[key] = value; },
            classList: {
                add: key => classes.add(key), remove: key => classes.delete(key),
                toggle: (key, set) => set ? classes.add(key) : classes.delete(key),
                contains: key => classes.has(key)
            },
            querySelector: key => el(id + key),
            querySelectorAll: key => key === '.sk-stat-value' ? counts.map(el) : []
        });
    }
    return elements.get(id);
}

async function test() {
    const requests = [];
    let slow;
    const ctx = vm.createContext({
        AbortController, setTimeout: fn => { slow = fn; }, clearTimeout() {},
        document: { addEventListener() {}, getElementById: el, querySelector: el, querySelectorAll: () => [] },
        t: key => strings[key] || key, fetch: (url, opts) => new Promise(resolve => requests.push({url, resolve, opts})),
        openModal: (id, opts) => { assert.equal(id, 'template-modal'); assert.equal(opts.initialFocus, '#template-select'); }
    });
    ctx.window = ctx;
    const run = code => vm.runInContext(code, ctx);
    run(read('js/skills/main.js'));
    // Keep card rendering out of the list-state fixture.
    run('renderSkills = () => {}');
    const reply = (index, skills) => requests[index].resolve({ok: true, json: async () => ({status: 'ok', skills})});
    const first = ctx.loadSkills();
    assert.equal(el('sk-grid')['aria-busy'], 'true');
    assert.deepEqual(counts.map(id => el(id).textContent), ['—', '—', '—', '—']);
    slow();
    assert.equal(el('sk-loadbutton').classList.contains('is-hidden'), false);
    const second = ctx.loadSkills();
    assert.equal(requests[0].opts.signal.aborted, true);
    reply(1, [{}]);
    await second;
    reply(0, []);
    await first;
    assert.equal(el('sk-total').textContent, 1);
    assert.equal(el('sk-grid')['aria-busy'], 'false');
    const pending = ctx.loadAgentSkills();
    ctx.switchSkillMode('agent');
    const background = ctx.loadSkills();
    reply(3, [{}, {}]);
    await background;
    assert.equal(el('sk-total').textContent, '—');
    slow();
    reply(2, []);
    await pending;
    assert.equal(el('sk-total').textContent, 0);
    assert.ok(el('sk-load').classList.contains('is-hidden'));
    const bad = ctx.loadAgentSkills();
    requests[4].resolve({ok: false, status: 500});
    await bad;
    assert.equal(el('sk-total').textContent, '—');
    assert.equal(el('sk-load-message').textContent, strings['skills.load_failed']);
    assert.equal(el('sk-loadbutton').classList.contains('is-hidden'), false);
    el('template-documentation').value = 'old draft';
    ctx.showTemplateModal();
    assert.equal(el('template-documentation').value, '');
    assert.equal(el('template-modal.modal-body').scrollTop, 0);
    run("allTemplates = [{Name: 'minimal_skill', Description: 'original'}]");
    el('template-select').value = 'minimal_skill';
    ctx.onTemplateSelect();
    assert.equal(el('template-description').textContent, strings['skills.template_info_minimal_skill']);
    el('template-select').value = '';
    ctx.onTemplateSelect();
    assert.equal(el('template-description').textContent, '');
}
test().catch(err => { console.error(err); process.exitCode = 1; });
