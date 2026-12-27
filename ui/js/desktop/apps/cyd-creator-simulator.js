// A project owns one live session. Leaving the tab only hides it. Closing the
// project, stopping or changing the network grant closes the channel.
(function () {
    'use strict';
    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const pending = b => ['queued', 'running'].includes(b?.simulation?.status);
    const blocked = b => !!(pending(b) || b?.simulation?.confirmed || b?.simulation?.status === 'crash');

    function label(t, b) {
        const test = b?.simulation;
        const key = test?.status || 'unknown';
        const extra = test?.confirmed && key !== 'crash' ? ' · ' + t('cyd_creator.sim.crash') : '';
        return t('cyd_creator.sim.' + key) + extra;
    }

    function draw(canvas, e) {
        const w = e.width, h = e.height;
        if (!Number.isInteger(w) || !Number.isInteger(h) || w < 1 || h < 1 || w * h > 384000) return;
        const bytes = atob(e.pixels);
        if (bytes.length !== w * h * 2) return;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        const ctx = canvas.getContext('2d', { alpha: false });
        const frame = ctx.createImageData(w, h);
        const dst = frame.data;
        for (let i = 0, j = 0; i < bytes.length; i += 2) {
            const px = bytes.charCodeAt(i) | bytes.charCodeAt(i + 1) << 8;
            dst[j++] = (px >> 11) * 255 / 31;
            dst[j++] = ((px >> 5) & 63) * 255 / 63;
            dst[j++] = (px & 31) * 255 / 31;
            dst[j++] = 255;
        }
        ctx.putImageData(frame, 0, 0);
        canvas.hidden = false;
    }

    function attach(inst) {
        const { el } = P.util;
        const t = inst.t, bag = inst.projectBag, view = inst.view;
        const tr = key => t('cyd_creator.sim.' + key);
        const button = (key, action, kind) => P.ui.button({
            label: tr(key), small: true, kind, dataset: { ccSim: key }, attrs: { onClick: action }
        });
        const builds = () => inst.dock.builds.list().filter(b => b.status === 'succeeded');
        const pick = el('select', { class: 'cydc-select', 'aria-label': t('cyd_creator.flash.build'), dataset: { ccSimBuild: '' } });
        const canvas = el('canvas', { hidden: true, 'aria-label': tr('title') });
        const empty = el('div', { class: 'cydc-sim-placeholder', text: tr('empty') });
        const serial = el('pre', { class: 'cydc-sim-log', tabindex: 0 });
        const verdict = el('span', { class: 'cydc-sim-verdict', role: 'status' });
        const live = el('span', { class: 'cydc-sim-live', role: 'status' });
        const notice = el('span', { class: 'cydc-sim-new', text: tr('new'), hidden: true });
        const setup = el('input', { type: 'checkbox' });
        const code = el('input', { type: 'checkbox' });
        const network = el('input', { type: 'checkbox' });
        const target = el('input', { class: 'cydc-input', type: 'text', hidden: true, maxlength: 21,
            placeholder: '192.168.1.40:8080', 'aria-label': tr('network'), autocomplete: 'off' });
        let active = null, activeID = '', last = '', heartbeat = 0, pointer = null, disposed = false;
        const start = button('start', launch, 'primary');
        const stop = button('stop', () => terminate());
        const test = button('retest', retest);
        const host = el('section', { class: 'cydc-sim', hidden: true, dataset: { ccSimulator: '' } },
            el('div', { class: 'cydc-sim-bar' }, pick, start, stop, test),
            el('div', { class: 'cydc-sim-info' }, verdict, live, notice),
            el('div', { class: 'cydc-sim-display' }, canvas, empty),
            el('div', { class: 'cydc-sim-opts' },
                el('label', {}, setup, tr('setup')),
                el('label', { class: 'cydc-sim-code' }, code, t('cyd_creator.toolbar.code')),
                el('label', {}, network, tr('network')), target),
            el('details', { class: 'cydc-sim-console' },
                el('summary', { text: t('cyd_creator.monitor.tab') + ' · UART' }), serial));
        view.center.insertBefore(host, view.codeHost);

        function refresh() {
            if (disposed) return;
            const list = builds(), newest = list[0]?.id || '';
            const selected = pick.value && (active || pick.value !== last) ? pick.value : newest;
            last = newest;
            pick.replaceChildren(...list.map(b => el('option', { value: b.id, text: b.board + ' · ' + b.id })));
            if (list.some(b => b.id === selected)) pick.value = selected;
            const build = list.find(b => b.id === pick.value);
            const tc = inst.caps.toolchain;
            const needsTools = !tc?.present || tc.pulling || tc.simulator_update_required;
            start.disabled = !build || inst.readonly || inst.caps.simulator_disabled || needsTools;
            start.ccLabel.textContent = active ? t('cyd_creator.monitor.reset') : tr('start');
            stop.disabled = !active;
            test.disabled = start.disabled || pending(build);
            pick.disabled = !build || !!active;
            setup.disabled = network.disabled = target.disabled = !!active || inst.readonly;
            verdict.textContent = build ? label(t, build) : '';
            verdict.dataset.state = blocked(build) && !pending(build) ? 'crash' : build?.simulation?.status || '';
            notice.hidden = !activeID || activeID === newest;
            if (!active) {
                empty.hidden = !!(build && needsTools && !inst.caps.simulator_disabled);
                empty.textContent = inst.caps.simulator_disabled ? tr('unsupported') : build ? tr('start') : tr('empty');
            }
        }

        function terminate(message) {
            const old = active;
            active = null;
            activeID = '';
            pointer = null;
            clearInterval(heartbeat);
            if (old?.readyState === 1) {
                old.send('{"stop":true}');
                setTimeout(() => { if (old.readyState === 1) old.close(); }, 5000);
            } else if (old) old.close();
            network.checked = false;
            target.value = '';
            target.hidden = true;
            live.textContent = message || '';
            canvas.hidden = true;
            empty.hidden = false;
            refresh();
        }

        async function retest() {
            if (test.disabled) return;
            test.disabled = true;
            try {
                const b = await inst.api.retest(pick.value);
                if (!disposed) inst.bus.emit('build:status', b);
            } catch (_) {
                live.textContent = tr('runtime');
            } finally { refresh(); }
        }

        function launch() {
            if (!pick.value || inst.readonly || disposed) return;
            if (active) {
                const old = active;
                const id = pick.value;
                terminate();
                // Wait for container removal before using the single interactive slot.
                old.onclose = () => { if (!active && !disposed && pick.value === id) launch(); };
                return;
            }
            const grant = network.checked ? target.value.trim() : '';
            if (network.checked && !/^\d{1,3}(\.\d{1,3}){3}:\d{1,5}$/.test(grant)) {
                live.textContent = tr('denied');
                target.focus();
                return;
            }
            const id = pick.value;
            const ws = inst.api.simulate(id);
            active = ws;
            activeID = id;
            serial.textContent = '';
            empty.textContent = tr('running');
            live.textContent = grant || tr('isolated');
            refresh();
            ws.onopen = () => {
                if (active !== ws) return;
                ws.send(JSON.stringify({ setup: setup.checked, target: grant }));
                heartbeat = setInterval(() => {
                    if (inst.readonly) terminate();
                    else if (ws.readyState === 1) ws.send('{"ping":true}');
                }, 20000);
            };
            ws.onmessage = event => {
                if (ws !== active) return;
                const e = JSON.parse(event.data);
                if (e.type === 'frame') {
                    draw(canvas, e);
                    empty.hidden = !canvas.hidden;
                } else if (e.type === 'serial') {
                    serial.textContent = (serial.textContent + e.text + '\n').slice(-32768);
                    serial.scrollTop = serial.scrollHeight;
                } else if (e.type === 'error') terminate(tr(e.text));
            };
            ws.onclose = () => { if (ws === active) terminate(tr('runtime')); };
        }

        function point(event, down) {
            if (!active || active.readyState !== 1 || canvas.hidden) return;
            const r = canvas.getBoundingClientRect();
            const pixel = (v, size, n) => Math.min(n - 1, Math.max(0, Math.floor(v * n / size)));
            active.send(JSON.stringify({ x: pixel(event.clientX - r.left, r.width, canvas.width),
                y: pixel(event.clientY - r.top, r.height, canvas.height), down }));
        }
        bag.on(canvas, 'pointerdown', e => {
            if (pointer !== null || e.button !== 0) return;
            pointer = e.pointerId;
            canvas.setPointerCapture(pointer);
            point(e, true);
        });
        bag.on(canvas, 'pointermove', e => { if (e.pointerId === pointer) point(e, true); });
        for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
            bag.on(canvas, type, e => {
                if (e.pointerId === pointer) { point(e, false); pointer = null; }
            });
        }
        bag.on(pick, 'change', refresh);
        bag.on(code, 'change', () => inst.setMode('simulator'));
        bag.on(network, 'change', () => { target.hidden = !network.checked; if (network.checked) target.focus(); });
        bag.add(inst.bus.on('build:status', refresh));
        bag.add(inst.bus.on('toolchain:changed', refresh));
        bag.add(inst.bus.on('readonly:changed', on => { if (on) terminate(); refresh(); }));
        bag.add(() => { disposed = true; terminate(); });
        return { refresh, code: () => code.checked, show(on) { host.hidden = !on; if (on) refresh(); } };
    }

    P.simulator = { attach, label, blocked, pending };
})();
