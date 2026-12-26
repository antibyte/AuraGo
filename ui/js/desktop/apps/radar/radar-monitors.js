/* radar-monitors.js - per-window editor, watch list and delivery history */
(function () {
    'use strict';

    function create(app) {
        const { root, state, client, tr, fmt } = app;
        const { el, iconEl } = window.RadarUI;
        const core = window.RadarCore;
        const dialog = el('dialog', 'rdr-mon');
        const head = el('header', 'rdr-mon-bar');
        const title = el('h2');
        const body = el('div', 'rdr-mon-body');
        const error = el('div', 'rdr-mon-error');
        error.setAttribute('role', 'alert');
        const foot = el('footer', 'rdr-mon-bar');
        const channelNames = { telegram: 'Telegram', whatsapp: 'WhatsApp', ntfy: 'ntfy', pushover: 'Pushover',
            push: 'Web Push', discord: 'Discord', telnyx: 'Telnyx SMS', cyd: 'CYD' };
        const status = {
            online: tr('status_online'), offline: tr('facet_offline'), unknown: tr('facet_unknown'), waiting: tr('mon_waiting'),
            pending: tr('mon_pending'), paused: tr('mon_paused'), down: tr('mon_down'), recovered: tr('mon_recovered'),
            reminder: tr('mon_reminder'), queued: tr('mon_queued'), started: tr('mon_started'), running: tr('mon_started'),
            sending: tr('mon_started'), success: tr('mon_success'), skipped: tr('mon_skipped'), cancelled: tr('run_cancelled'),
            error: tr('mon_delivery'), unavailable: tr('mon_unavailable'), restart: tr('mon_restart'), busy: tr('mon_busy'),
            changed: tr('mon_changed')
        };
        let generation = 0;
        let timer = 0;
        let opener;
        let busy = false;

        function button(label, act, fn, cls) {
            const b = el('button', 'rdr-btn ' + (cls || ''), label);
            b.type = 'button';
            b.dataset.act = 'mon-' + act;
            b.addEventListener('click', () => { if (!busy) fn(); });
            return b;
        }

        function close() {
            if (dialog.open) dialog.close();
            clearTimeout(timer);
            generation++;
            if (opener && !opener.isConnected) opener = root.querySelector('[data-act="act-monitor"]') || root.querySelector('[data-act="monitors"]');
            if (opener && opener.isConnected) opener.focus({ preventScroll: true });
        }
        const dismiss = button('×', 'close', close, 'rdr-btn-icon');
        dismiss.setAttribute('aria-label', tr('mon_close'));
        head.append(iconEl('shield-check', 20), title, dismiss);
        dialog.append(head, body, error, foot);
        dialog.addEventListener('keydown', ev => ev.stopPropagation());
        dialog.addEventListener('cancel', ev => { ev.preventDefault(); if (!busy) close(); });

        function page(label, back) {
            clearTimeout(timer);
            generation++;
            busy = false;
            dialog.removeAttribute('aria-busy');
            dialog.setAttribute('aria-label', label);
            title.textContent = label;
            body.replaceChildren();
            error.textContent = '';
            foot.replaceChildren(button(back ? tr('mon_back') : tr('mon_close'), 'back', back || close));
            body.scrollTop = 0;
            if (dialog.open) dismiss.focus();
            return generation;
        }
        const current = token => !app.isDisposed() && dialog.open && generation === token;
        function failure(err) {
            const code = err && (err.code || err.message);
            error.textContent = err.status === 409 || code === 'monitor_conflict' ? tr('mon_conflict')
                : code === 'monitor_unavailable' ? tr('mon_unavailable') : app.errorInfo(err).text;
        }

        async function mutate(fn, done) {
            if (busy || state.readonly) return;
            const token = generation;
            busy = true;
            dialog.setAttribute('aria-busy', 'true');
            error.textContent = '';
            try {
                await fn();
                if (current(token)) {
                    app.actions.announce(tr('meta_saved_short'));
                    done();
                }
            } catch (err) {
                if (current(token)) failure(err);
            } finally {
                if (generation === token) {
                    busy = false;
                    dialog.removeAttribute('aria-busy');
                }
            }
        }

        function info(text) { return el('p', 'rdr-mon-info', text); }
        function updateLabel() {
            const b = root.querySelector('[data-act="act-monitor"]');
            if (!b || state.readonly) return;
            b.title = state.monitoredHosts.has(state.selectedKey) ? tr('mon_edit') : tr('mon_watch');
            b.querySelector('.rdr-act-label').textContent = b.title;
        }
        function badge(value) {
            const b = el('span', 'rdr-mon-badge', status[value] || tr('facet_unknown'));
            b.dataset.state = value;
            return b;
        }
        function device(m) {
            const row = el('div', 'rdr-mon-device');
            row.append(el('strong', '', m.name || m.ip), el('span', 'rdr-mono', m.ip));
            if (m.status) row.append(badge(m.status));
            return row;
        }
        function actionNames(a) {
            return [...(a.channels || []).map(c => channelNames[c] || c),
                ...(a.agent ? [tr('mon_agent')] : []), ...(a.flow ? ['EasyDrag'] : [])].join(' · ');
        }
        function settings(m) {
            return { revision: m.revision, paused: !!m.paused, delay_seconds: m.delay_seconds,
                reminder_minutes: m.reminder_minutes, down: m.down, recovery: m.recovery };
        }
        function controls(m) {
            const row = el('div', 'rdr-mon-row');
            row.append(button(tr('mon_history'), 'history', () => history(m)));
            if (!state.readonly) {
                row.append(button(tr('mon_edit'), 'edit', () => loadEditor(m, true)),
                    button(m.paused ? tr('mon_resume') : tr('mon_pause'), 'pause', () =>
                        mutate(() => client.saveMonitor(m.id, { ...settings(m), paused: !m.paused }), overview)),
                    button(tr('mon_delete'), 'delete', () => confirmDelete(m), 'rdr-btn-ghost'));
            }
            return row;
        }
        function confirmDelete(m) {
            page(tr('mon_delete'), overview);
            body.append(device(m), info(tr('mon_confirm')));
            foot.append(button(tr('mon_delete'), 'confirm', () =>
                mutate(() => client.deleteMonitor(m.id, m.revision), () => {
                    state.monitoredHosts.delete(m.host_key);
                    updateLabel();
                    overview();
                }), 'rdr-btn-danger'));
        }
        function overview() {
            const token = page(tr('mon_title'));
            let last = '';
            async function refresh() {
                try {
                    const { monitors } = await client.monitors();
                    if (!current(token) || busy) return;
                    const sig = JSON.stringify(monitors.map(m => [m.id, m.revision, m.status, m.changed, m.ip]));
                    if (last !== sig) {
                        state.monitoredHosts = new Set(monitors.map(m => m.host_key));
                        updateLabel();
                        const focus = document.activeElement;
                        const index = Array.from(body.querySelectorAll('button')).indexOf(focus);
                        const top = body.scrollTop;
                        body.replaceChildren();
                        if (state.readonly) body.append(info(tr('errmsg_desktop_readonly')));
                        else if (monitors.length) body.append(info(tr('mon_pause_hint')));
                        if (!monitors.length) body.append(info(tr('mon_empty')));
                        for (const m of monitors) {
                            const card = el('section', 'rdr-mon-card');
                            card.append(device(m), info(tr('col_status') + ' · ' + fmt.dateTime(m.changed)),
                                info(tr('mon_delay') + ' · ' + m.delay_seconds));
                            if (actionNames(m.down)) card.append(info(tr('mon_down') + ' → ' + actionNames(m.down)));
                            if (actionNames(m.recovery)) card.append(info(tr('mon_recovered') + ' → ' + actionNames(m.recovery)));
                            card.append(controls(m));
                            body.append(card);
                        }
                        body.scrollTop = top;
                        if (index >= 0) (body.querySelectorAll('button')[index] || dismiss).focus({ preventScroll: true });
                        last = sig;
                    }
                } catch (err) {
                    if (current(token)) failure(err);
                } finally {
                    if (current(token)) timer = setTimeout(refresh, 5000);
                }
            }
            body.append(info(tr('stage_loading')));
            refresh();
        }
        function history(m) {
            const token = page(tr('mon_history'), overview);
            body.append(device(m));
            const older = button(tr('mon_older'), 'older', () => read(before));
            let before;
            async function read(cursor) {
                clearTimeout(timer);
                older.disabled = true;
                try {
                    const { events } = await client.monitorHistory(m.id, cursor);
                    if (!current(token)) return;
                    const top = body.scrollTop;
                    if (!cursor) body.replaceChildren(device(m));
                    if (!events.length) body.append(info(tr('mon_none')));
                    for (const e of events) {
                        const row = el('section', 'rdr-mon-card');
                        const line = el('div', 'rdr-mon-row');
                        line.append(badge(e.event), el('time', '', fmt.dateTime(e.time)), el('span', 'rdr-mono', fmt.duration(1000 * e.outage_seconds)));
                        row.append(line, info(e.ip + ' · ' + fmt.dateTime(e.since) + ' → ' + fmt.dateTime(e.time)));
                        for (const a of e.actions || []) {
                            const target = a.target === 'agent' ? tr('mon_agent') : a.target === 'flow' ? 'EasyDrag' : channelNames[a.target] || a.target;
                            const result = el('div', 'rdr-mon-row');
                            result.append(el('span', '', target), badge(a.state === 'pending' ? 'queued' : a.state));
                            if (a.reason && status[a.reason]) result.append(info(status[a.reason]));
                            if (a.run_id) result.append(el('small', 'rdr-mono', a.run_id));
                            row.append(result);
                        }
                        body.append(row);
                        before = e.seq;
                    }
                    body.scrollTop = top;
                    if (events.length === 25) foot.append(older);
                    else older.remove();
                    if (!cursor && events.some(e => (e.actions || []).some(a =>
                        ['pending', 'sending', 'queued', 'started', 'running'].includes(a.state)))) {
                        timer = setTimeout(() => read(), 5000);
                    }
                } catch (err) {
                    if (current(token)) failure(err);
                } finally { older.disabled = false; }
            }
            read();
        }

        function numeric(name, value, min, max) {
            const field = el('input', 'rdr-input rdr-mono');
            Object.assign(field, { type: 'number', name, min, max, required: true, value });
            return field;
        }
        function labelled(text, input) {
            const row = el('label', 'rdr-mon-field', text);
            row.append(input);
            return row;
        }
        function check(text, checked, name, wrap) {
            const label = el('label', 'rdr-mon-check');
            const box = el('input');
            Object.assign(box, { type: 'checkbox', name, checked: !!checked });
            label.append(box, el('span', '', text));
            wrap.append(label);
            return box;
        }
        function group(form, m, options, down) {
            const key = down ? 'down' : 'recovery';
            const a = m[key] || {};
            const group = el('fieldset', 'rdr-mon-card');
            group.append(el('legend', '', down ? tr('mon_down') : tr('mon_recovered')));
            const row = el('div', 'rdr-mon-row');
            const choices = [...new Set([...options.channels, ...(a.channels || [])])];
            group.append(info(choices.length ? tr('mon_channels') : tr('mon_no_channels')), row);
            const boxes = choices.map(c => {
                const label = (channelNames[c] || c) + (options.channels.includes(c) ? '' : ' · ' + tr('mon_unavailable'));
                const box = check(label, (a.channels || []).includes(c), key + '-' + c, row);
                box.value = c;
                return box;
            });
            if (choices.includes('telnyx')) group.append(info(tr('mon_sms')));
            const channels = () => boxes.filter(box => box.checked).map(box => box.value);
            let repeat;
            if (down) {
                repeat = numeric('reminder_minutes', m.reminder_minutes || 0, 0, 10080);
                const sync = () => { repeat.disabled = !channels().length; };
                row.addEventListener('change', sync);
                sync();
                group.append(labelled(tr('mon_repeat'), repeat));
            }

            const agent = check(tr('mon_agent'), a.agent, key + '-agent', group);
            const instruction = el('textarea', 'rdr-input');
            Object.assign(instruction, { rows: 2, maxLength: 2048, name: key + '-instruction', value: a.instruction || '', placeholder: tr('mon_instruction') });
            instruction.setAttribute('aria-label', tr('mon_instruction'));
            const syncAgent = () => { instruction.hidden = !agent.checked; };
            agent.addEventListener('change', syncAgent);
            syncAgent();
            group.append(instruction);

            const flows = options.flows.filter(f => f.kind === 'manual' ||
                (f.event === (down ? 'radar_down' : 'radar_recovered') && (!f.resource || f.resource === m.host_key)));
            const select = el('select', 'rdr-select');
            select.name = key + '-flow';
            select.append(new Option(flows.length || a.flow ? tr('mon_none') : tr('mon_no_flow'), ''));
            const matches = f => a.flow && f.flow_id === a.flow.flow_id && f.node_id === a.flow.node_id && f.kind === a.flow.kind;
            if (a.flow && !flows.some(matches)) flows.push({ ...a.flow, name: tr('mon_unavailable') });
            flows.forEach((f, index) => {
                const kind = f.kind === 'manual' ? tr('mon_manual') : 'Radar';
                const label = [f.name, kind, f.label || f.node_id].join(' · ');
                select.append(new Option(label, String(index), false, !!matches(f)));
            });
            select.disabled = !flows.length;
            group.append(labelled(tr('mon_flow'), select));
            form.append(group);
            return () => {
                const f = flows[select.value];
                return { channels: channels(), agent: agent.checked, instruction: agent.checked ? instruction.value.trim() : '',
                    flow: f ? { flow_id: f.flow_id, node_id: f.node_id, kind: f.kind } : null };
            };
        }

        function editor(m, options, fromList) {
            page(m.id ? tr('mon_edit') : tr('mon_watch'), fromList ? overview : null);
            const form = el('form', 'rdr-mon-form');
            const delay = numeric('delay_seconds', m.delay_seconds || 60, 1, 86400);
            form.append(device(m), info(m.mac ? tr('mon_follow') + ' · ' + m.mac : tr('mon_fixed')),
                labelled(tr('mon_delay'), delay));
            if (!m.id) form.append(info(tr('mon_arm_hint')));
            const down = group(form, m, options, true);
            const recovery = group(form, m, options, false);
            const save = button(tr('save_meta'), 'save', () => form.requestSubmit(), 'rdr-btn-primary');
            form.addEventListener('input', () => { error.textContent = ''; });
            form.addEventListener('submit', ev => {
                ev.preventDefault();
                const d = down(), r = recovery();
                if (!actionNames(d) && !actionNames(r)) {
                    error.textContent = tr('mon_required');
                    return;
                }
                const payload = {
                    host_key: m.host_key, scan_id: m.scan_id, revision: m.revision, paused: !!m.paused,
                    delay_seconds: delay.valueAsNumber, reminder_minutes: d.channels.length ? form.elements.reminder_minutes.valueAsNumber : 0,
                    down: d, recovery: r
                };
                mutate(() => client.saveMonitor(m.id, payload), () => {
                    state.monitoredHosts.add(m.host_key);
                    updateLabel();
                    if (fromList) overview();
                    else close();
                });
            });
            body.append(form);
            foot.append(save);
            delay.focus({ preventScroll: true });
        }
        async function loadEditor(m, fromList) {
            const token = page(tr('mon_watch'), fromList ? overview : null);
            body.append(info(tr('stage_loading')));
            try {
                const [options, data] = await Promise.all([client.monitorOptions(), client.monitors()]);
                if (!current(token)) return;
                const found = data.monitors.find(item => item.host_key === m.host_key);
                if (fromList && (!found || found.id !== m.id)) return overview();
                editor(found || m, options, fromList);
            } catch (err) {
                if (!current(token)) return;
                body.replaceChildren(button(tr('banner_retry'), 'retry', () => loadEditor(m, fromList)));
                failure(err);
            }
        }
        function open(host) {
            if (dialog.open || (host && state.readonly)) return;
            opener = document.activeElement;
            root.append(dialog);
            dialog.showModal();
            if (!host) return overview();
            loadEditor({ host_key: core.hostKey(host), scan_id: state.currentRun && state.currentRun.id,
                name: core.hostName(host), ip: host.ip, mac: host.mac_randomized ? '' : host.mac }, false);
        }
        return {
            open,
            policyChanged() { if (dialog.open) overview(); },
            dispose() { generation++; clearTimeout(timer); if (dialog.open) dialog.close(); dialog.remove(); }
        };
    }

    window.RadarMonitors = { create };
})();
