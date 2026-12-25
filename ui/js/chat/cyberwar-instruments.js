/* Instruments of the Cyberwar chat theme, inside the status rail that cyberwar-interface.js builds.
   Only real values: until the first system_metrics sample the instruments wait, and a missing value
   shows a dash. The threat level follows failed tool calls and a lost connection, and is published as
   aurago:cyberwar-threat for the map. */
(() => {
    'use strict';
    if (window.AuraGoCyberwarInstruments) return;
    const root = document.documentElement;
    const SVG = 'http://www.w3.org/2000/svg';
    const HISTORY_MS = 5 * 60 * 1000;
    const SAMPLE_GAP_MS = 25000;
    const NET_POINTS = 30;
    const CELLS = 14;
    const OPS_LIMIT = 4;
    const DASH = '–';
    // Words and dial zones share these limits: calm below watch, then raised, then alarm.
    const LEVELS = [[0.7, 'alarm'], [0.45, 'raised'], [0.2, 'watch'], [0, 'calm']];
    const BUMPS = {failed: 0.3, blocked: 0.25, cancelled: 0.15};
    // Per second: three failed calls fall back to calm within about a minute.
    const DECAY = 0.016;
    const SWEEP = 264;

    // Kept while the page lives, also across theme changes.
    const samples = [];
    const net = {down: [], up: []};
    const operations = [];

    let panel = null, parts = null, level = 0, published = -1, decayTimer = null, decayedAt = 0;
    let linked = false, lost = false, previousNet = null, latest = null;

    const translate = key => typeof t === 'function' ? t('chat.cyberwar_' + key) : key;
    const locale = () => root.lang || navigator.language || 'en';

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }
    function shape(tag, attributes) {
        const node = document.createElementNS(SVG, tag);
        for (const [name, value] of Object.entries(attributes || {})) node.setAttribute(name, value);
        return node;
    }
    function polar(radius, degrees) {
        const angle = (degrees - 90) * Math.PI / 180;
        return [(100 + radius * Math.cos(angle)).toFixed(2), (100 + radius * Math.sin(angle)).toFixed(2)];
    }
    function spoke(inner, outer, degrees, attributes) {
        const [x1, y1] = polar(inner, degrees), [x2, y2] = polar(outer, degrees);
        return shape('line', Object.assign({x1, y1, x2, y2}, attributes));
    }
    const zoneOf = value => LEVELS.find(([from]) => value >= from)[1];

    function formatPercent(value) {
        if (!Number.isFinite(value)) return DASH;
        return new Intl.NumberFormat(locale(), {style: 'percent', maximumFractionDigits: 0}).format(value / 100);
    }
    function formatRate(value) {
        if (!Number.isFinite(value) || value < 0) return DASH;
        const units = ['B/s', 'KB/s', 'MB/s', 'GB/s'];
        let unit = 0;
        while (value >= 1000 && unit < units.length - 1) { value /= 1024; unit++; }
        const digits = unit && value < 10 ? 1 : 0;
        return new Intl.NumberFormat(locale(), {minimumFractionDigits: digits, maximumFractionDigits: digits}).format(value) + ' ' + units[unit];
    }

    // ── Threat ────────────────────────────────────────────────────────────────
    function buildDial() {
        const svg = shape('svg', {viewBox: '0 0 200 200', 'aria-hidden': 'true', focusable: 'false'});
        svg.append(shape('circle', {class: 'cw-dial-ring', cx: 100, cy: 100, r: 97}));
        // Unlit scale at the open bottom, as on a real instrument.
        for (let degrees = 147; degrees <= 213; degrees += 5.5) svg.append(spoke(84, 89, degrees, {class: 'cw-dial-idle'}));
        const ticks = [];
        for (let index = 0; index <= 52; index++) {
            const value = index / 52;
            const tick = spoke(77, 90, -SWEEP / 2 + value * SWEEP, {class: 'cw-tick'});
            tick.dataset.zone = value >= 0.7 ? 'alarm' : value >= 0.45 ? 'raised' : 'calm';
            svg.append(tick);
            ticks.push({node: tick, value});
        }
        for (let index = 0; index <= 8; index++) svg.append(spoke(65, 72, -SWEEP / 2 + index * SWEEP / 8, {class: 'cw-dial-mark'}));
        const needle = shape('g', {class: 'cw-needle'});
        needle.append(shape('path', {d: 'M97.4 100 100 28 102.6 100 101.2 114H98.8Z'}));
        svg.append(needle, shape('circle', {class: 'cw-hub', cx: 100, cy: 100, r: 8}));
        return {svg, ticks, needle};
    }

    function renderThreat() {
        if (!parts) return;
        const zone = zoneOf(level);
        parts.threat.dataset.zone = zone;
        parts.needle.style.transform = `rotate(${(-SWEEP / 2 + level * SWEEP).toFixed(1)}deg)`;
        for (const tick of parts.ticks) tick.node.classList.toggle('is-lit', tick.value <= level + 0.001);
        const word = translate(zone);
        if (parts.word.textContent !== word) parts.word.textContent = word;
    }

    function publish() {
        const value = Math.round(level * 100) / 100;
        if (value === published) return;
        published = value;
        window.dispatchEvent(new CustomEvent('aurago:cyberwar-threat', {detail: {level: value}}));
    }

    function setLevel(value) {
        level = Math.max(0, Math.min(1, value));
        if (level < 0.005) level = 0;
        renderThreat();
        publish();
        if (level && !decayTimer) {
            decayedAt = Date.now();
            decayTimer = setInterval(decay, 1000);
        } else if (!level && decayTimer) {
            clearInterval(decayTimer);
            decayTimer = null;
        }
    }
    function decay() {
        const now = Date.now();
        const seconds = (now - decayedAt) / 1000;
        decayedAt = now;
        setLevel(level - DECAY * seconds);
    }

    // ── Load, segmented bars, network ─────────────────────────────────────────
    function reading(payload, name, value) {
        if (payload.available && payload.available[name] === false) return NaN;
        const number = Number(value);
        return value === null || value === undefined ? NaN : number;
    }

    function renderPlot() {
        const now = Date.now();
        while (samples.length && now - samples[0].at > HISTORY_MS) samples.shift();
        for (const key of ['cpu', 'ram']) {
            let line = '', area = '', run = [], last = null;
            const flush = () => {
                if (!run.length) return;
                // A single sample is a dot (zero length segment with a round cap).
                const path = run.length === 1 ? `M${run[0][0]} ${run[0][1]}h.01` : 'M' + run.map(point => point.join(' ')).join('L');
                line += path;
                if (run.length > 1) area += `M${run[0][0]} 64L${run.map(point => point.join(' ')).join('L')}L${run[run.length - 1][0]} 64Z`;
                run = [];
            };
            for (const sample of samples) {
                if (!Number.isFinite(sample[key]) || (last !== null && sample.at - last > SAMPLE_GAP_MS)) flush();
                if (!Number.isFinite(sample[key])) { last = null; continue; }
                const x = +(200 * (1 - (now - sample.at) / HISTORY_MS)).toFixed(2);
                const y = +(62 - Math.max(0, Math.min(100, sample[key])) * 0.60).toFixed(2);
                run.push([x, y]);
                last = sample.at;
            }
            flush();
            parts.lines[key].setAttribute('d', line);
            parts.areas[key].setAttribute('d', area);
        }
    }

    function renderBar(name, percent) {
        const bar = parts.bars[name];
        const known = Number.isFinite(percent);
        const lit = known && percent > 0 ? Math.max(1, Math.min(CELLS, Math.round(percent / 100 * CELLS))) : 0;
        bar.cells.forEach((cell, index) => cell.classList.toggle('is-lit', index < lit));
        bar.node.classList.toggle('is-high', known && percent >= 90);
        bar.value.textContent = formatPercent(percent);
    }

    function renderNet(direction) {
        const points = net[direction];
        const known = points.filter(Number.isFinite);
        const peak = Math.max(1024, ...known);
        let line = '', open = false;
        points.forEach((value, index) => {
            if (!Number.isFinite(value)) { open = false; return; }
            const x = (100 * (index + NET_POINTS - points.length) / (NET_POINTS - 1)).toFixed(2);
            const y = (19 - value / peak * 17).toFixed(2);
            line += `${open ? 'L' : 'M'}${x} ${y}`;
            if (!open && !Number.isFinite(points[index + 1])) line += 'h.01';
            open = true;
        });
        parts.nets[direction].line.setAttribute('d', line);
        parts.nets[direction].value.textContent = formatRate(latest ? latest[direction] : NaN);
    }

    function renderMetrics() {
        if (!parts) return;
        const note = lost ? 'lost' : samples.length ? '' : 'waiting';
        parts.panel.classList.toggle('is-lost', lost);
        parts.note.textContent = note ? translate(note) : '';
        parts.note.hidden = !note;
        renderPlot();
        for (const name of ['cpu', 'ram', 'disk']) renderBar(name, latest ? latest[name] : NaN);
        renderNet('down');
        renderNet('up');
    }

    function onMetrics(payload) {
        if (!payload) return;
        const now = Date.now();
        const cpu = reading(payload, 'cpu', payload.cpu?.usage_percent);
        const ram = reading(payload, 'memory', payload.memory?.used_percent);
        const disk = reading(payload, 'disk', payload.disk?.used_percent);
        const sent = reading(payload, 'network', payload.network?.bytes_sent);
        const received = reading(payload, 'network', payload.network?.bytes_recv);
        const seconds = previousNet ? (now - previousNet.at) / 1000 : 0;
        // A counter that went backwards was reset: that interval has no rate.
        const rate = (value, before) => seconds > 0 && value >= before ? (value - before) / seconds : NaN;
        const down = previousNet ? rate(received, previousNet.received) : NaN;
        const up = previousNet ? rate(sent, previousNet.sent) : NaN;
        previousNet = {at: now, sent, received};
        samples.push({at: now, cpu, ram});
        for (const [direction, value] of [['down', down], ['up', up]]) {
            net[direction].push(value);
            if (net[direction].length > NET_POINTS) net[direction].shift();
        }
        latest = {cpu, ram, disk, down, up};
        linked = true;
        lost = false;
        renderMetrics();
    }

    // ── Operations ────────────────────────────────────────────────────────────
    function renderOperations() {
        if (!parts) return;
        parts.empty.hidden = operations.length > 0;
        parts.list.replaceChildren(...operations.map(operation => {
            const item = element('li', 'cw-op');
            item.dataset.state = operation.state;
            const glyph = element('span', 'cw-op-glyph');
            glyph.setAttribute('aria-hidden', 'true');
            const name = element('span', 'cw-op-name', operation.name);
            name.title = operation.name;
            const time = element('time', 'cw-op-time', new Date(operation.at).toLocaleTimeString(locale(), {hour: '2-digit', minute: '2-digit'}));
            time.dateTime = new Date(operation.at).toISOString();
            item.append(glyph, name, element('span', 'cw-sr', translate(operation.state)), time);
            return item;
        }));
    }

    function onAction(payload) {
        if (!payload) return;
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        const action = String(payload.state || '').toLowerCase();
        const state = action === 'started' ? 'running'
            : action === 'succeeded' || action === 'sanitized' ? 'ok'
            : Object.hasOwn(BUMPS, action) ? 'failed' : '';
        if (!state) return;
        const name = String(payload.tool_name || payload.toolName || 'tool');
        const id = payload.id || payload.correlation_id || '';
        let operation = operations.find(item => id ? item.id === id : item.name === name && item.state === 'running');
        const changed = !operation || operation.state !== state;
        if (!operation) {
            operation = {id, name, state, at: Date.now()};
            operations.unshift(operation);
            operations.length = Math.min(operations.length, OPS_LIMIT);
        } else {
            operation.state = state;
        }
        renderOperations();
        if (changed && state === 'failed') setLevel(level + BUMPS[action]);
    }

    // ── Connection ────────────────────────────────────────────────────────────
    function onOpen() {
        linked = true;
        lost = false;
        renderMetrics();
    }
    function onError() {
        // Repeated reconnect errors count once.
        if (!linked) return;
        linked = false;
        lost = true;
        latest = null;
        previousNet = null;
        renderMetrics();
        setLevel(level + 0.25);
    }

    const HANDLERS = [
        ['agent_action', onAction],
        // The factory's token pill shows the numbers; here it only proves that the link is alive.
        ['token_update', () => { if (!linked) onOpen(); }],
        ['system_metrics', onMetrics],
        ['_open', onOpen],
        ['_error', onError]
    ];

    // ── Build ─────────────────────────────────────────────────────────────────
    function section(className, titleKey) {
        const node = element('section', className);
        if (titleKey) node.append(element('h2', 'cw-title', translate(titleKey)));
        return node;
    }

    function build() {
        const node = element('div', 'cyberwar-instruments');
        node.setAttribute('role', 'group');
        node.setAttribute('aria-label', translate('panel'));

        const threat = section('cw-threat', 'threat');
        const dial = element('div', 'cw-dial');
        const {svg, ticks, needle} = buildDial();
        const word = element('p', 'cw-word');
        dial.append(svg, word);
        threat.append(dial);

        const load = section('cw-load', 'load');
        const legend = element('span', 'cw-legend');
        legend.setAttribute('aria-hidden', 'true');
        legend.append(element('i', 'cw-key-cpu', 'CPU'), element('i', 'cw-key-ram', 'RAM'));
        load.firstChild.append(legend);
        const plot = element('div', 'cw-plot');
        const chart = shape('svg', {viewBox: '0 0 200 64', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false'});
        let grid = '';
        for (let x = 20; x < 200; x += 20) grid += `M${x} 0V64`;
        for (let y = 17; y < 62; y += 15) grid += `M0 ${y}H200`;
        chart.append(shape('path', {class: 'cw-grid', d: grid}));
        const lines = {}, areas = {};
        for (const key of ['cpu', 'ram']) {
            areas[key] = shape('path', {class: `cw-area cw-area-${key}`});
            chart.append(areas[key]);
        }
        for (const key of ['ram', 'cpu']) {
            lines[key] = shape('path', {class: `cw-line cw-line-${key}`});
            chart.append(lines[key]);
        }
        const note = element('p', 'cw-note');
        plot.append(chart, note);
        load.append(plot);

        const barSection = section('cw-bars');
        const bars = {};
        for (const [name, label] of [['cpu', 'CPU'], ['ram', 'RAM'], ['disk', translate('disk')]]) {
            const bar = element('div', 'cw-bar');
            bar.dataset.kind = name;
            const value = element('span', 'cw-value', DASH);
            const cells = element('span', 'cw-cells');
            cells.setAttribute('aria-hidden', 'true');
            for (let index = 0; index < CELLS; index++) cells.append(element('i', ''));
            bar.append(element('span', 'cw-label', label), value, cells);
            barSection.append(bar);
            bars[name] = {node: bar, value, cells: [...cells.children]};
        }

        const network = section('cw-net', 'net');
        const nets = {};
        for (const [direction, arrow] of [['down', 'M8 2v11M3.5 8.5 8 13l4.500-4.500'], ['up', 'M8 14V3M3.500 7.500 8 3l4.500 4.500']]) {
            const row = element('div', 'cw-rate');
            row.dataset.direction = direction;
            const glyph = shape('svg', {class: 'cw-arrow', viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false'});
            glyph.append(shape('path', {d: arrow}));
            const spark = shape('svg', {class: 'cw-spark', viewBox: '0 0 100 20', preserveAspectRatio: 'none', 'aria-hidden': 'true', focusable: 'false'});
            const line = shape('path', {});
            spark.append(shape('path', {class: 'cw-base', d: 'M0 19.500H100'}), line);
            const value = element('span', 'cw-value', DASH);
            row.append(glyph, element('span', 'cw-sr', translate(direction)), spark, value);
            network.append(row);
            nets[direction] = {line, value};
        }

        const log = section('cw-ops', 'ops');
        const list = element('ol', 'cw-oplist');
        const empty = element('p', 'cw-empty', translate('ops_empty'));
        log.append(list, empty);

        node.append(threat, load, barSection, network, log);
        parts = {panel: node, threat, ticks, needle, word, load, lines, areas, note, bars, nets, list, empty};
        return node;
    }

    function mount() {
        const rail = document.querySelector('.cyberwar-status');
        if (panel || !rail || !window.AuraSSE) return;
        panel = build();
        rail.append(panel);
        linked = !!window.AuraSSE.isConnected?.();
        lost = false;
        latest = null;
        previousNet = null;
        for (const [type, handler] of HANDLERS) window.AuraSSE.on(type, handler);
        renderThreat();
        renderMetrics();
        renderOperations();
        publish();
    }

    function unmount() {
        if (!panel) return;
        for (const [type, handler] of HANDLERS) window.AuraSSE.off(type, handler);
        clearInterval(decayTimer);
        decayTimer = null;
        level = 0;
        publish();
        published = -1;
        panel.remove();
        panel = null;
        parts = null;
    }

    function sync() {
        if (root.dataset.theme === 'cyberwar') mount();
        else unmount();
    }

    window.AuraGoCyberwarInstruments = {sync};
    // rail-interface.js listens first, so the status rail exists when this runs.
    window.addEventListener('aurago:themechange', sync);
    sync();
})();
