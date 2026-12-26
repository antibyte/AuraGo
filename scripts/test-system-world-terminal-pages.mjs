// Information terminals: the data views, and the layout of every page and state in German, English and a
// language with long words. Text boxes must not overlap or leave the glass, hit regions must lie inside it and stay
// at least 44 screen pixels on the smallest glass each layout is meant for.
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import vm from 'node:vm';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const apps = path.join(root, 'ui/js/desktop/apps');
const window = { SysWorld: {} };
const context = vm.createContext({ window, Intl, Date, Math, Object, Array, Set, Map, Number, String, Uint8ClampedArray, Uint16Array });
for (const name of ['data', 'terminal-data', 'terminal-pages', 'terminal-views', 'terminal-chart']) {
    vm.runInContext(readFileSync(path.join(apps, 'sysworld-' + name + '.js'), 'utf8'), context, { filename: name });
}
const NS = window.SysWorld, D = NS.terminalData, P = NS.terminalPages;

// ---- fixtures --------------------------------------------------------------------------------------------------
const now = new Date(2026, 11, 24, 17, 42).getTime(), min = 60000;
const source = (data, extra = {}) => ({ data, at: now - 4000, failed: false, ...extra });
const sources = {
    system: source({ cpu: { usage_percent: 37.4, cores: 12 }, memory: { used_percent: 81.2, used: 26e9, total: 32e9 }, disk: { used_percent: 92.5, free: 71e9 }, uptime_seconds: 1234567 }),
    world: source({ metrics: { temperature: 61, network_received: 2400000, network_sent: 8200 } }),
    overview: source({ agent: { busy: true, model: 'anthropic/claude-sonnet-with-a-very-long-model-name-preview-2026' }, integrations: { docker: true, home_assistant: true, telegram: true, mqtt: true, paperless_ngx: true, cloudflare_tunnel: true, budget: true, auth: true, webhooks: false } }),
    missions: source({ missions: [
        { id: 'a', name: 'Morning briefing with weather, calendar and the newspaper for the whole household', status: 'running', enabled: true, last_run: new Date(now - 3 * min).toISOString(), last_result: 'success' },
        { id: 'b', name: 'Backup', status: 'queued', enabled: true, next_run: new Date(now + 14 * min).toISOString(), last_run: new Date(now - 90 * min).toISOString(), last_result: 'error' },
        { id: 'c', name: 'Gartenbewässerung', status: 'idle', enabled: true, next_run: new Date(now + 26 * 3600000).toISOString(), last_run: new Date(now - 30 * 3600000).toISOString(), last_result: 'success' },
        { id: 'd', name: 'Certificate check', status: 'waiting', enabled: true, next_run: new Date(now + 3 * 3600000).toISOString(), last_run: new Date(now - 5 * min).toISOString(), last_result: 'success' },
        { id: 'e', name: 'Photo sorting', status: 'idle', enabled: false, last_run: new Date(now - 200 * min).toISOString(), last_result: 'success' },
        { id: 'f', name: 'Log summary', status: 'idle', enabled: true, next_run: new Date(now + 55 * min).toISOString(), last_run: new Date(now - 300 * min).toISOString(), last_result: 'success' },
    ], queue: { items: [{ mission_id: 'b' }], running: 'a' } }),
    containers: source({ status: 'ok', containers: [
        { id: '1', names: ['/homeassistant'], image: 'ghcr.io/home-assistant/home-assistant:stable', state: 'running', status: 'Up 12 days' },
        { id: '2', names: ['/paperless-webserver-with-an-unusually-long-container-name'], image: 'ghcr.io/paperless-ngx/paperless-ngx:latest', state: 'running', health: 'unhealthy', status: 'Up 2 hours (unhealthy)' },
        { id: '3', names: ['/minecraft'], image: 'itzg/minecraft-server', state: 'exited', status: 'Exited (0) 3 days ago' },
        { id: '4', names: ['/adguard'], image: 'adguard/adguardhome', state: 'running', status: 'Up 30 days' },
    ] }),
    daemons: source({ status: 'ok', daemons: [
        { skill_id: 'watch', skill_name: 'Doorbell watcher', status: 'running', started_at: new Date(now - 7 * 3600000).toISOString(), restart_count: 2, last_activity: new Date(now - 8 * min).toISOString() },
        { skill_id: 'mail', skill_name: 'Mail sorter', status: 'crashed', restart_count: 5 },
    ] }),
};
const history = { data: ['cpu', 'ram', 'disk'].flatMap((key, k) => Array.from({ length: 1440 }, (_, i) => i)
    .filter(i => i < 700 || i > 760)
    .map(i => ({ at: now - (1439 - i) * min, key, average: [30 + 22 * Math.sin(i / 37) + (i % 11), 70 + 8 * Math.sin(i / 190), 88 + i / 320][k] }))) };
const event = (ago, kind, label, state, district = 'infra') => ({ id: 100000 - ago, at: now - ago * min, entity: { kind, label, state, district } });
const events = { data: [
    event(600, 'mission', 'Backup', 'succeeded'), event(300, 'integration', 'home_assistant', 'configured'), event(200, 'integration', 'webhooks', 'disabled'),
    event(120, 'container', 'paperless-webserver-with-an-unusually-long-container-name', 'running'), event(64, 'district', '', 'running', 'agent'),
    event(48, 'tool', 'execute_shell', 'failed'), event(30, 'district', '', 'idle', 'memory'), event(22, 'issue', 'budget_warning', 'waiting'),
    event(12, 'tool', 'web_search', 'started'), event(11.5, 'tool', 'web_search', 'started'), event(9, 'daemon', 'Doorbell watcher', 'running'),
    event(4, 'mission', 'Morning briefing', 'started'), event(1, 'district', '', 'idle', 'agent'), event(.5, 'district', 'noise', 'running', 'operations'),
] };
const sea = NS.terminalChart.VIEWS.sea;
const mapData = view => ({
    state: 'ready', view, viewRect: NS.terminalChart.VIEWS[view], chart: {}, streets: [[[sea.x, 0], [0, 0]]], tram: [[-60, -60], [60, -60], [60, 60]],
    places: view === 'sea'
        ? [['harbour', 29, 84], ['light', 56, 226], ['palms', 196, 90], ['bank', 232, 41], ['ruin', -198, 95]].map(([id, x, z]) => ({ id, name: texts.place(id), x, z }))
        : [['agent', 0, -12], ['infra', -43, -53], ['integrations', 43, -10], ['missions', 43, 36], ['memory', -43, -10], ['graph', -43, 36], ['operations', 0, 36]].map(([id, x, z]) => ({ id, name: texts.district(id), x, z })),
    people: [{ x: 0, z: 0 }, { x: 20, z: 40 }], trams: [{ x: -60, z: 20, heading: 0 }], boat: { x: 29, z: 84 }, here: { x: -79, z: 0 },
});

// ---- languages -------------------------------------------------------------------------------------------------
const texts = {
    place: id => texts.t('sysworld.terminal.place_' + id, id),
    district: id => ({ de: { agent: 'Agentenkern', infra: 'Infrastruktur', integrations: 'Integrationen', missions: 'Missionen', memory: 'Gedächtnis', graph: 'Wissensgraph', operations: 'Betrieb' }, en: { agent: 'Agent core', infra: 'Infrastructure', integrations: 'Integrations', missions: 'Missions', memory: 'Memory', graph: 'Knowledge graph', operations: 'Operations' }, long: { agent: 'Agenttikeskusyksikkö', infra: 'Infrastruktuurialue', integrations: 'Integraatiopalvelut', missions: 'Tehtäväkokonaisuus', memory: 'Pitkäkestoismuisti', graph: 'Tietämysverkkokartta', operations: 'Toimintakeskus' } })[texts.lang][id],
};
// The keys live in the hand-over file until they are merged into ui/lang/desktop.
const merged = path.join(root, 'ui/lang/desktop/en.json'), handOver = path.join(root, '../texte/terminals.json');
const isMerged = JSON.parse(readFileSync(merged, 'utf8'))['sysworld.terminal.name'] !== undefined;
const table = isMerged ? {} : JSON.parse(readFileSync(handOver, 'utf8'));
const langFile = lang => (isMerged ? JSON.parse(readFileSync(path.join(root, 'ui/lang/desktop', lang + '.json'), 'utf8')) : null);
const tables = { de: langFile('de'), en: langFile('en') };
assert.ok(isMerged || existsSync(handOver));
const word = (lang, key) => (tables[lang] ? tables[lang][key] : table[key]?.[lang]);
// placeholders stay as they are
const lengthen = s => s.replace(/(?<!\{)\b[\p{L}]{4,}/gu, w => w + w.slice(0, Math.ceil(w.length * .4)).toLowerCase());
const used = new Set();
texts.t = (key, fallback, vars) => {
    used.add(key);
    const own = key.startsWith('sysworld.terminal.');
    let out = texts.lang === 'long' ? lengthen(word('de', key) || fallback) : word(texts.lang, key) || fallback;
    if (own && !word('en', key)) throw Error('text key without a translation: ' + key);
    for (const [name, value] of Object.entries(vars || {})) out = out.replaceAll('{{' + name + '}}', value);
    return out;
};

// ---- a canvas that measures -------------------------------------------------------------------------------------
const advance = char => (/[ilj.,:;'!|]/.test(char) ? .29 : /[mwMW%]/.test(char) ? .86 : /[A-ZÄÖÜ0-9]/.test(char) ? .66 : /\s/.test(char) ? .28 : .53);
const fakeContext = () => new Proxy({ canvas: { width: 1024, height: 640 }, font: '20px x' }, {
    get(target, name) {
        if (name in target) return target[name];
        if (name === 'measureText') return s => ({ width: Array.from(s).reduce((n, c) => n + advance(c), 0) * parseFloat(target.font.split(' ')[1]) });
        if (name === 'createLinearGradient' || name === 'createRadialGradient') return () => ({ addColorStop() {} });
        return () => {};
    },
});

// ---- data views -------------------------------------------------------------------------------------------------
{
    const o = D.overview(sources, history, D.HOUR * 6, now, true);
    assert.equal(o.state, 'ready');
    assert.equal(o.cpu, 37.4);
    assert.ok(o.history.cpu.length > 50 && o.history.cpu.length <= 160);
    assert.ok(o.history.cpu.every(p => p === null || (p[0] >= 0 && p[0] <= 1.02)));
    assert.ok(D.curve(history.data, 'cpu', now - D.HOUR * 24, now).includes(null), 'a gap in the record breaks the curve');
    assert.equal(D.overview({}, null, D.HOUR, now, true).state, 'loading');
    assert.equal(D.overview({}, null, D.HOUR, now, false).state, 'offline');
    assert.equal(D.overview({ system: { failed: true }, overview: { failed: true } }, null, D.HOUR, now, true).state, 'error');
    assert.equal(D.overview({ system: source({}), overview: source({}) }, null, D.HOUR, now, true).state, 'empty');
    assert.equal(D.overview({ system: { ...sources.system, failed: true } }, null, D.HOUR, now, true).staleAt, now - 4000);
    const m = D.missions(sources, now, true);
    assert.deepEqual([m.running.length, m.queued.length, m.waiting, m.total], [1, 1, 1, 6]);
    assert.equal(m.upcoming[0].name, 'Backup');
    assert.equal(m.recent[0].result, 'success');
    assert.equal(D.missions({ missions: source({ missions: [] }) }, now, true).state, 'empty');
    const s = D.services(sources, true);
    assert.equal(s.items[0].tone, 'bad');
    assert.ok(!s.items.some(i => ['integration:budget', 'integration:auth', 'integration:webhooks'].includes(i.id)));
    assert.equal(s.counts.attention, 2);
    const e = D.events(events, 'all', true);
    assert.equal(e.items[0].type, 'agent');
    assert.equal(e.items.find(i => i.label === 'web_search').count, 2);
    assert.ok(!e.items.some(i => i.label === 'noise' || i.label === 'Webhooks'), 'noisy and switched off entries are left out');
    assert.deepEqual([...new Set(D.events(events, 'tool', true).items.map(i => i.type))], ['tool']);
    assert.equal(D.events(null, 'all', true).state, 'loading');
    assert.equal(D.events({ failed: true }, 'all', true).state, 'error');
    assert.equal(D.events({ data: [] }, 'all', true).state, 'empty');
}

// ---- layout ------------------------------------------------------------------------------------------------------
const states = ['loading', 'empty', 'offline', 'error'];
function cases() {
    const list = [];
    const add = (name, page, data, ui = {}) => list.push({ name, page, data, ui });
    add('overview', 'overview', D.overview(sources, history, D.HOUR * 6, now, true));
    add('overview-nohistory', 'overview', D.overview(sources, { failed: true }, D.HOUR, now, true));
    add('overview-reading', 'overview', D.overview(sources, null, D.HOUR * 24, now, true));
    add('overview-stale', 'overview', { ...D.overview(sources, history, D.HOUR * 24, now, false) });
    add('missions', 'missions', D.missions(sources, now, true));
    add('missions-quiet', 'missions', D.missions({ missions: source({ missions: [{ id: 'z', name: 'Backup', enabled: true }] }) }, now, true));
    add('events', 'events', D.events(events, 'all', true));
    add('events-second', 'events', D.events(events, 'all', true), { offset: 6 });
    add('events-none', 'events', D.events({ data: [] }, 'issue', true));
    add('services', 'services', D.services(sources, true));
    add('services-second', 'services', D.services(sources, true), { offset: 8 });
    add('services-container', 'services', D.services(sources, true), { selected: 'container:2' });
    add('services-daemon', 'services', D.services(sources, true), { selected: 'daemon:watch' });
    add('services-integration', 'services', D.services(sources, true), { selected: 'integration:home_assistant' });
    add('map-sea', 'map', mapData('sea'));
    add('map-city', 'map', mapData('city'), { selected: 'memory' });
    for (const page of P.PAGES) for (const state of states) add(page + '-' + state, page, { state, items: [], filter: 'all', span: D.HOUR });
    return list;
}

function check(name, boxes, regions, compact) {
    for (const b of boxes) {
        assert.ok(b.x >= 8 && b.y >= 8 && b.x + b.w <= 1016 && b.y + b.h <= 632, `${name}: text leaves the glass: "${b.text}" ${JSON.stringify(b)}`);
        assert.ok(!b.cut || b.data, `${name}: a fixed text is cut: "${b.text}"`);
        assert.ok(b.size >= 20, `${name}: text of ${b.size}px: "${b.text}"`);
    }
    for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j];
        const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(x <= 1 || y <= 1, `${name}: "${a.text}" overlaps "${b.text}"`);
    }
    // smallest glass of each layout in screen pixels (sysworld-terminal.js switches at 880)
    const least = 44 * 1024 / (compact ? 390 : 880);
    for (const r of regions) {
        assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1024 && r.y + r.h <= 640, `${name}: region ${r.id} leaves the glass`);
        assert.ok(Math.min(r.w, r.h) >= least - .5, `${name}: region ${r.id} is ${Math.round(r.w)} x ${Math.round(r.h)}`);
        assert.ok(r.label.trim(), `${name}: region ${r.id} has no name`);
    }
    const real = regions.filter(r => !r.pin);
    assert.equal(new Set(real.map(r => r.id)).size, real.length, `${name}: two buttons with one id`);
    for (let i = 0; i < real.length; i++) for (let j = i + 1; j < real.length; j++) {
        const a = real[i], b = real[j];
        const x = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), y = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        assert.ok(x <= .5 || y <= .5, `${name}: regions ${a.id} and ${b.id} overlap`);
    }
    assert.ok(!regions.length || regions.some(r => r.id === 'close'), `${name}: no way back`);
}

let drawn = 0;
const failures = [];
for (const lang of ['de', 'en', 'long']) {
    texts.lang = lang;
    for (const compact of [false, true]) {
        for (const c of cases()) {
            const boxes = [], name = `${c.name} ${lang}${compact ? ' compact' : ''}`;
            const regions = P.draw(fakeContext(), { page: c.page, now, data: c.data }, { t: texts.t, locale: lang === 'en' ? 'en' : 'de', compact, probe: b => boxes.push(b), ...c.ui });
            try { check(name, boxes, regions, compact); } catch (error) { failures.push(error.message); }
            assert.ok(regions.length, name + ': nothing to press');
            drawn++;
        }
    }
    // the quiet pages
    for (const page of P.PAGES) for (const data of [{ state: 'loading' }, page === 'overview' ? D.overview(sources, null, D.HOUR, now, true)
        : page === 'missions' ? D.missions(sources, now, true) : page === 'services' ? D.services(sources, true)
            : page === 'events' ? { state: 'ready', items: [{ at: now - min, count: 1 }] } : { people: [1, 2, 3] }]) {
        const boxes = [];
        const regions = P.draw(fakeContext(), { page, now, data, idle: { time: 'evening', weather: 'rain' } }, { t: texts.t, locale: lang === 'en' ? 'en' : 'de', idle: true, probe: b => boxes.push(b) });
        assert.equal(regions.length, 0);
        try { check(`idle-${page} ${lang}`, boxes, regions, false); } catch (error) { failures.push(error.message); }
        drawn++;
    }
}
assert.deepEqual(failures, [], failures.join('\n'));
console.log(`terminal pages: ${drawn} drawings laid out, ${used.size} text keys`);
