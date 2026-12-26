/* Control panel of the Retro CRT chat theme, inside the status column that crt-interface.js builds.
   Everything on the device is real: the needle shows the processor load, the bars memory and disk, the
   lamps the network, the display window the status readouts of the chat and the disk drive the tools.
   Until the first system_metrics sample the instruments rest; a missing value shows a dash.
   The two knobs and the degauss button set the picture of the tube (data-crt-phosphor and
   data-crt-effect on <html>, kept in localStorage) and tell the scene through events. */
(() => {
    'use strict';
    if (window.AuraGoCrtPanel) return;
    const root = document.documentElement;
    const byId = id => document.getElementById(id);
    const SVG = 'http://www.w3.org/2000/svg';
    const DASH = '–';
    const SEGMENTS = 12;
    const LAMP_FROM = 512; // bytes per second that light a network lamp
    const OK_HOLD = 1400, FAILED_HOLD = 2600, FRAME_STEP = 32;
    const PILLS = ['connectionPill', 'tokenCounter', 'budgetPill', 'creditsPill', 'debug-pill'];
    const SETTINGS = {
        phosphor: {store: 'aurago.crt.phosphor', attr: 'crtPhosphor', values: ['green', 'amber', 'white'], fallback: 'green', label: 'phosphor', name: 'phosphor_name'},
        effect: {store: 'aurago.crt.effect', attr: 'crtEffect', values: ['0', '1', '2'], fallback: '1', label: 'picture', name: 'picture_name', words: ['calm', 'normal', 'strong']}
    };

    const translate = key => typeof t === 'function' ? t('chat.crt_' + key) : key;
    const locale = () => root.lang || navigator.language || 'en';

    let panel = null, row = null, parts = null;
    let linked = false, lost = false, latest = null, previousNet = null;
    let drive = 'out', driveName = '', driveTimer = null;
    const running = new Map();
    const knobTimers = new Map();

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
    function button(className) {
        const node = element('button', className);
        node.type = 'button';
        return node;
    }

    // ── Picture settings ──────────────────────────────────────────────────────
    function read(setting) {
        let value = null;
        try { value = localStorage.getItem(setting.store); } catch (_) { /* blocked storage */ }
        return setting.values.includes(value) ? value : setting.fallback;
    }
    const current = key => root.dataset[SETTINGS[key].attr] || SETTINGS[key].fallback;
    const word = (key, value) => {
        const setting = SETTINGS[key];
        return translate(setting.words ? setting.words[setting.values.indexOf(value)] : value);
    };

    function choose(key, index) {
        const setting = SETTINGS[key];
        const value = setting.values[Math.max(0, Math.min(setting.values.length - 1, index))];
        if (value === current(key)) return;
        root.dataset[setting.attr] = value;
        try { localStorage.setItem(setting.store, value); } catch (_) { /* blocked storage */ }
        renderSettings(true);
        window.dispatchEvent(new CustomEvent('aurago:crt-picture', {detail: {phosphor: current('phosphor'), effect: Number(current('effect'))}}));
    }
    // A click or Enter goes on to the next stop and wraps round; the arrow keys stop at the ends.
    function turn(key, step, wrap) {
        const setting = SETTINGS[key];
        const count = setting.values.length;
        const at = setting.values.indexOf(current(key)) + step;
        choose(key, wrap ? (at + count) % count : at);
    }
    function wire(node, key) {
        node.addEventListener('click', () => turn(key, 1, true));
        node.addEventListener('keydown', event => {
            const step = event.key === 'ArrowRight' || event.key === 'ArrowUp' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowDown' ? -1 : 0;
            if (!step) return;
            event.preventDefault();
            turn(key, step, false);
        });
    }

    // The knob picture has nine frames from -50 to +50 degrees; the three stops are 0, 4 and 8.
    function setFrame(knob, frame) {
        knob.dataset.frame = String(frame);
        knob.style.setProperty('--crt-frame', String(frame));
    }
    function spin(key, target, animate) {
        const knob = parts?.knobs[key].node;
        if (!knob) return;
        clearInterval(knobTimers.get(key));
        knobTimers.delete(key);
        let frame = Number(knob.dataset.frame);
        if (!animate || !Number.isFinite(frame) || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            setFrame(knob, target);
            return;
        }
        knobTimers.set(key, setInterval(() => {
            frame += Math.sign(target - frame);
            setFrame(knob, frame);
            if (frame === target) {
                clearInterval(knobTimers.get(key));
                knobTimers.delete(key);
            }
        }, FRAME_STEP));
    }

    function renderSettings(animate) {
        for (const key of Object.keys(SETTINGS)) {
            const setting = SETTINGS[key];
            const value = current(key);
            const index = setting.values.indexOf(value);
            const name = `${translate(setting.name)}: ${word(key, value)}`;
            if (parts) {
                const knob = parts.knobs[key];
                knob.node.setAttribute('aria-label', name);
                knob.tip.textContent = word(key, value);
                knob.marks.forEach((mark, i) => mark.classList.toggle('is-on', i === index));
                spin(key, index * 4, animate);
            }
            const compact = row?.querySelector(`[data-crt-setting="${key}"]`);
            if (compact) {
                compact.setAttribute('aria-label', name);
                compact.dataset.value = value;
                compact.querySelector('.crt-pick-value').textContent = word(key, value);
            }
        }
    }

    function degauss() {
        window.dispatchEvent(new CustomEvent('aurago:crt-degauss'));
    }

    // ── Meter, bars, lamps ────────────────────────────────────────────────────
    function reading(payload, name, value) {
        if (payload.available && payload.available[name] === false) return NaN;
        return value === null || value === undefined ? NaN : Number(value);
    }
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
    function formatBytes(used, total) {
        if (!Number.isFinite(used) || !Number.isFinite(total) || total <= 0) return '';
        const format = value => new Intl.NumberFormat(locale(), {maximumFractionDigits: 1}).format(value / 1073741824);
        return `${format(used)} / ${format(total)} GB`;
    }

    function renderMetrics() {
        if (!parts) return;
        const cpu = latest ? latest.cpu : NaN;
        const known = Number.isFinite(cpu);
        parts.meter.classList.toggle('is-waiting', !latest);
        // The needle rests on its stop until there is something to show.
        const angle = known ? -48 + Math.max(0, Math.min(100, cpu)) * 0.96 : -48;
        parts.needle.style.transform = `rotate(${angle.toFixed(1)}deg)`;
        parts.note.textContent = lost ? translate('lost') : latest ? '' : translate('waiting');
        parts.note.hidden = !parts.note.textContent;
        parts.load.hidden = !parts.note.hidden;
        parts.loadValue.textContent = formatPercent(cpu);
        for (const name of ['memory', 'disk']) {
            const bar = parts.bars[name];
            const percent = latest ? latest[name] : NaN;
            const lit = Number.isFinite(percent) && percent > 0 ? Math.max(1, Math.min(SEGMENTS, Math.round(percent / 100 * SEGMENTS))) : 0;
            bar.cells.forEach((cell, index) => cell.classList.toggle('is-lit', index < lit));
            bar.value.textContent = formatPercent(percent);
            bar.node.title = latest ? latest[name + 'Bytes'] : '';
        }
        for (const direction of ['down', 'up']) {
            const rate = latest ? latest[direction] : NaN;
            const lamp = parts.lamps[direction];
            lamp.node.classList.toggle('is-on', rate >= LAMP_FROM);
            lamp.value.textContent = formatRate(rate);
        }
    }

    function onMetrics(payload) {
        if (!payload) return;
        const now = Date.now();
        const sent = reading(payload, 'network', payload.network?.bytes_sent);
        const received = reading(payload, 'network', payload.network?.bytes_recv);
        const seconds = previousNet ? (now - previousNet.at) / 1000 : 0;
        // A counter that went backwards was reset: that interval has no rate.
        const rate = (value, before) => seconds > 0 && value >= before ? (value - before) / seconds : NaN;
        latest = {
            cpu: reading(payload, 'cpu', payload.cpu?.usage_percent),
            memory: reading(payload, 'memory', payload.memory?.used_percent),
            disk: reading(payload, 'disk', payload.disk?.used_percent),
            memoryBytes: formatBytes(Number(payload.memory?.used), Number(payload.memory?.total)),
            diskBytes: formatBytes(Number(payload.disk?.used), Number(payload.disk?.total)),
            down: previousNet ? rate(received, previousNet.received) : NaN,
            up: previousNet ? rate(sent, previousNet.sent) : NaN
        };
        previousNet = {at: now, sent, received};
        linked = true;
        lost = false;
        renderMetrics();
    }

    // ── Disk drive ────────────────────────────────────────────────────────────
    function renderDrive() {
        if (!parts) return;
        parts.drive.dataset.state = drive;
        const label = drive === 'out' ? translate('drive_ready') : driveName;
        parts.driveLabel.textContent = label;
        parts.driveLabel.title = drive === 'out' ? '' : driveName;
        const state = drive === 'in' ? 'running' : drive === 'out' ? '' : drive;
        parts.driveState.textContent = state ? `${driveName}: ${translate(state)}` : translate('drive_ready');
    }
    function setDrive(state, name) {
        const changed = state !== drive;
        drive = state;
        driveName = name || driveName;
        renderDrive();
        if (changed) window.dispatchEvent(new CustomEvent('aurago:crt-drive', {detail: {state}}));
    }
    // After the short answer of the lamp the disk stays in while other tools still run.
    function settle() {
        driveTimer = null;
        const next = [...running.values()].pop();
        setDrive(next ? 'in' : 'out', next);
    }
    function onAction(payload) {
        if (!payload) return;
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        const action = String(payload.state || '').toLowerCase();
        const name = String(payload.tool_name || payload.toolName || 'tool');
        const id = String(payload.id || payload.correlation_id || name);
        if (action === 'started') {
            running.set(id, name);
            clearTimeout(driveTimer);
            driveTimer = null;
            setDrive('in', name);
            return;
        }
        const ok = action === 'succeeded' || action === 'sanitized';
        const failed = action === 'failed' || action === 'blocked';
        if (!ok && !failed && action !== 'cancelled') return;
        running.delete(id);
        clearTimeout(driveTimer);
        if (!ok && !failed) { settle(); return; }
        setDrive(ok ? 'ok' : 'failed', name);
        driveTimer = setTimeout(settle, ok ? OK_HOLD : FAILED_HOLD);
    }

    // ── Connection ────────────────────────────────────────────────────────────
    function onOpen() {
        linked = true;
        lost = false;
        renderMetrics();
    }
    function onError() {
        // Repeated reconnect errors change nothing.
        if (!linked) return;
        linked = false;
        lost = true;
        latest = null;
        previousNet = null;
        running.clear();
        clearTimeout(driveTimer);
        settle();
        renderMetrics();
    }

    const HANDLERS = [
        ['agent_action', onAction],
        // The display window shows the token numbers; here they only prove that the link is alive.
        ['token_update', () => { if (!linked) onOpen(); }],
        ['system_metrics', onMetrics],
        ['_open', onOpen],
        ['_error', onError]
    ];

    // ── Build ─────────────────────────────────────────────────────────────────
    function buildMeter() {
        const section = element('section', 'crt-meter');
        const dial = element('div', 'crt-dial');
        dial.setAttribute('aria-hidden', 'true');
        const svg = shape('svg', {viewBox: '0 0 208 140', focusable: 'false'});
        const needle = shape('g', {class: 'crt-needle'});
        needle.append(shape('path', {d: 'M102.6 112 103.4 40 104 37.5 104.6 40 105.4 112z'}));
        svg.append(needle);
        dial.append(element('span', 'crt-dial-face'), svg, element('span', 'crt-dial-glass'));
        const caption = element('p', 'crt-reading');
        const load = element('span', 'crt-load');
        const loadValue = element('b', '', DASH);
        load.append(element('span', '', translate('load') + ' '), loadValue);
        const note = element('span', 'crt-note');
        caption.append(load, note);
        section.append(dial, caption);
        return {section, needle, load, loadValue, note};
    }

    function buildKnob(key) {
        const setting = SETTINGS[key];
        const cell = element('div', 'crt-knob-cell');
        cell.dataset.crtSetting = key;
        const scale = element('span', 'crt-knob-scale');
        scale.setAttribute('aria-hidden', 'true');
        const marks = setting.values.map(value => {
            const mark = element('i', '');
            mark.dataset.value = value;
            scale.append(mark);
            return mark;
        });
        const node = button('crt-knob');
        const tip = element('span', 'crt-tip');
        tip.setAttribute('aria-hidden', 'true');
        node.append(element('span', 'crt-knob-cap'), tip);
        wire(node, key);
        const legend = element('span', 'crt-legend', translate(setting.label));
        legend.setAttribute('aria-hidden', 'true');
        cell.append(scale, node, legend);
        return {cell, node, tip, marks};
    }

    function buildBars() {
        const well = element('section', 'crt-well crt-levels');
        const bars = {}, lamps = {};
        for (const name of ['memory', 'disk']) {
            const node = element('div', 'crt-bar');
            const value = element('span', 'crt-bar-value', DASH);
            const cells = element('span', 'crt-cells');
            cells.setAttribute('aria-hidden', 'true');
            for (let index = 0; index < SEGMENTS; index++) cells.append(element('i', ''));
            node.append(element('span', 'crt-bar-label', translate(name)), value, cells);
            well.append(node);
            bars[name] = {node, value, cells: [...cells.children]};
        }
        const net = element('div', 'crt-net');
        for (const [direction, arrow] of [['down', 'M8 2v11M3.5 8.5 8 13l4.5-4.5'], ['up', 'M8 14V3M3.5 7.5 8 3l4.5 4.5']]) {
            const node = element('div', 'crt-lamp');
            node.dataset.direction = direction;
            node.title = translate('net_' + direction);
            const bulb = element('i', '');
            bulb.setAttribute('aria-hidden', 'true');
            const glyph = shape('svg', {viewBox: '0 0 16 16', 'aria-hidden': 'true', focusable: 'false'});
            glyph.append(shape('path', {d: arrow}));
            const value = element('span', 'crt-rate', DASH);
            node.append(bulb, glyph, element('span', 'crt-sr', translate('net_' + direction)), value);
            net.append(node);
            lamps[direction] = {node, value};
        }
        well.append(net);
        return {well, bars, lamps};
    }

    function buildDrive() {
        const section = element('section', 'crt-drive');
        const slot = element('div', 'crt-slot');
        slot.setAttribute('aria-hidden', 'true');
        slot.append(element('i', 'crt-drive-lamp'));
        const driveLabel = element('p', 'crt-label');
        driveLabel.setAttribute('aria-hidden', 'true');
        const driveState = element('p', 'crt-sr');
        driveState.setAttribute('role', 'status');
        section.append(slot, driveLabel, driveState);
        return {section, driveLabel, driveState};
    }

    function build() {
        const node = element('div', 'crt-instruments');
        node.setAttribute('role', 'group');
        node.setAttribute('aria-label', translate('panel'));
        for (const corner of ['nw', 'ne', 'sw', 'se']) {
            const screw = element('i', 'crt-screw');
            screw.dataset.corner = corner;
            screw.setAttribute('aria-hidden', 'true');
            node.append(screw);
        }
        const meter = buildMeter();
        const knobs = {phosphor: buildKnob('phosphor'), effect: buildKnob('effect')};
        const controls = element('section', 'crt-controls');
        const degaussCell = element('div', 'crt-degauss-cell');
        const degaussButton = button('crt-degauss');
        degaussButton.setAttribute('aria-label', translate('degauss'));
        degaussButton.addEventListener('click', degauss);
        const degaussLegend = element('span', 'crt-legend', translate('degauss'));
        degaussLegend.setAttribute('aria-hidden', 'true');
        degaussCell.append(degaussButton, degaussLegend);
        controls.append(knobs.phosphor.cell, knobs.effect.cell, degaussCell);
        const levels = buildBars();
        const display = element('section', 'crt-well crt-display');
        const lines = element('div', 'crt-lines');
        for (const id of PILLS) {
            const pill = byId(id);
            if (pill) lines.append(pill);
        }
        display.append(lines);
        const disk = buildDrive();
        const vent = element('div', 'crt-vent');
        vent.setAttribute('aria-hidden', 'true');
        node.append(meter.section, controls, levels.well, display, disk.section, vent);
        parts = {
            meter: meter.section, needle: meter.needle, load: meter.load, loadValue: meter.loadValue, note: meter.note,
            knobs, bars: levels.bars, lamps: levels.lamps, lines,
            drive: disk.section, driveLabel: disk.driveLabel, driveState: disk.driveState
        };
        return node;
    }

    // Below 1024px the panel is gone: the picture settings live as one row in the tools menu.
    function buildRow() {
        const node = element('div', 'crt-picture-row');
        node.setAttribute('role', 'group');
        node.setAttribute('aria-label', translate('picture_name'));
        for (const key of Object.keys(SETTINGS)) {
            const pick = button('crt-pick');
            pick.dataset.crtSetting = key;
            const glyph = element('span', 'crt-pick-glyph');
            glyph.setAttribute('aria-hidden', 'true');
            glyph.append(element('i', ''), element('i', ''), element('i', ''));
            pick.append(glyph, element('span', 'crt-pick-value'));
            wire(pick, key);
            node.append(pick);
        }
        const pick = button('crt-pick');
        pick.dataset.crtSetting = 'degauss';
        const glyph = element('span', 'crt-pick-glyph');
        glyph.setAttribute('aria-hidden', 'true');
        pick.append(glyph, element('span', 'crt-pick-value', translate('degauss')));
        pick.addEventListener('click', degauss);
        node.append(pick);
        return node;
    }

    function mount() {
        const column = document.querySelector('.crt-status');
        if (panel || !column) return;
        for (const key of Object.keys(SETTINGS)) root.dataset[SETTINGS[key].attr] = read(SETTINGS[key]);
        panel = build();
        column.append(panel);
        const menu = byId('composer-panel');
        if (menu) {
            row = buildRow();
            menu.append(row);
        }
        linked = !!window.AuraSSE?.isConnected?.();
        lost = false;
        latest = null;
        previousNet = null;
        drive = 'out';
        driveName = '';
        if (window.AuraSSE) for (const [type, handler] of HANDLERS) window.AuraSSE.on(type, handler);
        renderSettings(false);
        renderMetrics();
        renderDrive();
    }

    function unmount() {
        if (!panel) return;
        if (window.AuraSSE) for (const [type, handler] of HANDLERS) window.AuraSSE.off(type, handler);
        clearTimeout(driveTimer);
        driveTimer = null;
        running.clear();
        knobTimers.forEach(timer => clearInterval(timer));
        knobTimers.clear();
        // The shared chrome has usually put the readouts back already; never take them along.
        const header = document.querySelector('.app-header .header-actions');
        for (const id of PILLS) {
            const pill = byId(id);
            if (pill && panel.contains(pill)) header?.append(pill);
        }
        panel.remove();
        row?.remove();
        panel = row = parts = null;
        for (const key of Object.keys(SETTINGS)) delete root.dataset[SETTINGS[key].attr];
    }

    function sync() {
        if (root.dataset.theme === 'retro-crt') mount();
        else unmount();
    }

    window.AuraGoCrtPanel = {sync};
    // rail-interface.js listens first, so the status column exists when this runs.
    window.addEventListener('aurago:themechange', sync);
    sync();
})();
