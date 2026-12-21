// The step inspector's settings: data name, what happens on an error, retries and time limit, the
// position, off, and the step's connections. It draws into the pane [data-pane="settings"] of the
// inspector; the key field is written by the inspector (commitKey), which keeps a refused key on screen.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};

    // create: hooks {node() (the step shown now), commitKey()}.
    function create(ed, el, hooks) {
        const core = ED.core;
        const { t, esc } = ed;
        const current = hooks.node;
        const commitKey = hooks.commitKey;

        // The settings and the note belong to the node they were drawn for (id), not to the
        // node shown when a change event fires.
        function render() {
            const host = el.querySelector('[data-pane="settings"]');
            const node = current();
            const id = node.id;
            const info = ed.model.info(node.type);
            const s = node.settings || {};
            const ro = !!(ed.readonly || ed.runView);
            const fenv = { t, esc, readonly: ro };
            const existingKey = host.querySelector('input.ed-code');
            // A refused or uncommitted key stays in the field. Rebuilding from the model would wipe it.
            if (existingKey && existingKey.dataset.edNode === id && existingKey.dataset.edDirty === '1') return;
            host.innerHTML = '';
            const onError = core.el('<div class="ed-field" data-ed-on-error><div class="ed-field-head"><label>' + esc(t('easydrag.ui.settings_on_error')) + '</label></div></div>');
            const allowedErrors = Array.isArray(info && info.error_modes) && info.error_modes.length ? info.error_modes : ['stop', 'continue', 'error_port'];
            const errorOptions = [
                { value: 'stop', label: t('easydrag.ui.on_error_stop') },
                { value: 'continue', label: t('easydrag.ui.on_error_continue') },
                { value: 'error_port', label: t('easydrag.ui.on_error_port') }
            ].filter(option => allowedErrors.includes(option.value));
            onError.appendChild(ED.fields.segmented(fenv, errorOptions,
                s.on_error || 'stop', v => ed.model.setSettings(id, { on_error: v === 'stop' ? undefined : v }), { label: t('easydrag.ui.settings_on_error') }));
            onError.appendChild(core.el('<p class="ed-hint">' + esc(t('easydrag.ui.settings_on_error_hint')) + '</p>'));
            host.appendChild(onError);
            const retry = core.el('<div class="ed-field ed-field--row"><label>' + esc(t('easydrag.ui.settings_retries')) +
                '<input type="number" min="0" max="5" class="ed-input" data-k="count" value="' + esc((s.retry && s.retry.count) || 0) + '"' + (ro ? ' disabled' : '') + '></label>' +
                '<label>' + esc(t('easydrag.ui.settings_retry_delay')) + '<input type="number" min="0" max="600" class="ed-input" data-k="delay_seconds" value="' + esc((s.retry && s.retry.delay_seconds) || 10) + '"' + (ro ? ' disabled' : '') + '></label>' +
                '<label>' + esc(t('easydrag.ui.settings_timeout')) + '<input type="number" min="0" max="3600" class="ed-input" data-k="timeout" value="' + esc(s.timeout_seconds || '') + '" placeholder="' + esc(t('easydrag.ui.settings_default')) + '"' + (ro ? ' disabled' : '') + '></label></div>');
            retry.addEventListener('change', () => {
                const current = ed.model.node(id); if (!current || ed.readonly || ed.runView) return;
                const count = ['component.call', 'component.each'].includes(current.type) ? Number((current.settings.retry || {}).count) || 0 : core.clamp(Number(retry.querySelector('[data-k="count"]').value) || 0, 0, 5);
                const delay = core.clamp(Number(retry.querySelector('[data-k="delay_seconds"]').value) || 0, 0, 600);
                const timeout = Number(retry.querySelector('[data-k="timeout"]').value) || undefined;
                ed.model.setSettings(id, { retry: count ? { count, delay_seconds: delay } : undefined, timeout_seconds: timeout });
            });
            host.appendChild(retry);
            if (['component.call', 'component.each'].includes(node.type)) {
                const count = retry.querySelector('[data-k="count"]'), delay = retry.querySelector('[data-k="delay_seconds"]');
                count.max = '0'; count.disabled = true; delay.disabled = true;
                retry.appendChild(core.el('<p class="ed-hint">' + esc(t('easydrag.ui.block_retry_hint')) + '</p>'));
                if (s.retry && s.retry.count) {
                    const reset = core.el('<button type="button" class="ed-btn" data-ed-block-reset-retry>' + esc(t('easydrag.ui.block_reset_retry')) + '</button>');
                    reset.disabled = ro; reset.addEventListener('click', () => { if (!ed.readonly && !ed.runView && ed.model.node(id)) { ed.model.setSettings(id, { retry: { count: 0 } }); render(); host.querySelector('[data-k="timeout"]').focus(); } });
                    retry.appendChild(reset);
                }
            }
            const disabled = core.el('<div class="ed-field ed-field--inline"><label>' + esc(t('easydrag.ui.settings_disabled')) + '</label></div>');
            disabled.appendChild(ED.fields.toggle(fenv, !!s.disabled, () => ed.model.toggleDisabled([id]), t('easydrag.ui.settings_disabled')));
            host.appendChild(disabled);
            const keyId = 'ed-key-' + ed.windowId + '-' + id;
            const keyField = core.el('<div class="ed-field"><div class="ed-field-head"><label for="' + esc(keyId) + '">' + esc(t('easydrag.ui.settings_key')) + '</label></div>' +
                '<input class="ed-input ed-code" id="' + esc(keyId) + '" data-ed-node="' + esc(id) + '" value="' + esc(node.key) + '"' + (ro ? ' disabled' : '') + ' spellcheck="false"><p class="ed-hint">' + esc(t('easydrag.ui.settings_key_hint')) + '</p><p class="ed-error" role="alert" hidden></p></div>');
            const keyInput = keyField.querySelector('input');
            keyInput.addEventListener('input', () => { keyInput.dataset.edDirty = '1'; ed.sessionActionEdit?.(); });
            keyInput.addEventListener('change', () => { commitKey(); });
            host.appendChild(keyField);
            // WCAG 2.5.7 (U10): the step moves without dragging. Whole pixels; an empty or broken value
            // is refused and the current position shown again. Each change is one undo step.
            const pos = node.position || { x: 0, y: 0 };
            const posId = 'ed-pos-' + ed.windowId + '-' + id;
            const place = core.el('<div class="ed-field" data-ed-position><div class="ed-field-head"><label id="' + esc(posId) + '">' + esc(t('easydrag.ui.settings_position')) + '</label></div>' +
                '<div class="ed-input-unit ed-input-unit--pair" role="group" aria-labelledby="' + esc(posId) + '">' +
                '<label>' + esc(t('easydrag.ui.settings_position_x')) + ' <input type="number" step="1" class="ed-input" data-ed-pos="x" value="' + esc(pos.x) + '"' + (ro || ed.groups && !ed.groups.movable([id]).length ? ' disabled' : '') + '></label>' +
                '<label>' + esc(t('easydrag.ui.settings_position_y')) + ' <input type="number" step="1" class="ed-input" data-ed-pos="y" value="' + esc(pos.y) + '"' + (ro || ed.groups && !ed.groups.movable([id]).length ? ' disabled' : '') + '></label></div>' +
                '<p class="ed-hint">' + esc(t('easydrag.ui.settings_position_hint')) + '</p></div>');
            place.addEventListener('change', () => {
                const input = k => place.querySelector('[data-ed-pos="' + k + '"]');
                const current = ed.model.node(id);
                if (!current || ed.readonly || ed.runView || ed.groups && !ed.groups.movable([id]).length) return;
                const x = Number(input('x').value);
                const y = Number(input('y').value);
                if (input('x').value === '' || input('y').value === '' || !Number.isFinite(x) || !Number.isFinite(y)) {
                    input('x').value = String(current.position.x);
                    input('y').value = String(current.position.y);
                    return;
                }
                ed.model.moveNodes({ [id]: { x: Math.round(x), y: Math.round(y) } });
                const moved = ed.model.node(id);
                if (moved) { input('x').value = String(moved.position.x); input('y').value = String(moved.position.y); }
            });
            host.appendChild(place);
            const titleId = 'ed-conns-' + ed.windowId + '-' + id;
            host.appendChild(core.el('<section class="ed-conns" data-ed-connections aria-labelledby="' + esc(titleId) + '">' +
                '<h3 class="ed-conns-title" id="' + esc(titleId) + '" tabindex="-1" data-ed-conns-title>' + esc(t('easydrag.ui.connections_title')) + '</h3>' +
                '<ul class="ed-conns-list" role="list"></ul><p class="ed-hint" data-ed-conns-empty hidden>' + esc(t('easydrag.ui.connections_none')) + '</p></section>'));
            renderConnections();
        }

        // ── connections of the step ─────────────────────────────────────────────

        // The settings pane ends with the step's connections, incoming first: the keyboard way to see
        // and remove a wire, or to put a step into it. The canvas offers these on hover only. The port
        // is the one the wire leaves (the other step's for an incoming wire, this step's for an outgoing one).
        function connectionRows() {
            const node = current();
            const out = [];
            const name = n => n.label || n.type;
            const add = (e, dir) => {
                const from = ed.model.node(e.source.node);
                const to = ed.model.node(e.target.node);
                if (!from || !to) return;
                out.push({ id: e.id, dir, other: name(dir === 'in' ? from : to), from: name(from), to: name(to), port: ED.canvas.portLabel(t, from, e.source.port) });
            };
            ed.model.incoming(node.id).forEach(e => add(e, 'in'));
            ed.model.outgoing(node.id).forEach(e => add(e, 'out'));
            return out;
        }

        const connectionButtons = kind => Array.from(el.querySelectorAll('[data-ed-conn-' + kind + ']'));

        // focusConnection puts the focus on the button of that kind for the wire (still there), else on
        // the one now at the same place in the list (the next row, or the last), else on the heading.
        function focusConnection(kind, index, wire) {
            const list = connectionButtons(kind);
            const key = kind === 'remove' ? 'edConnRemove' : 'edConnInsert';
            const target = (wire && list.find(b => b.dataset[key] === wire)) || list[Math.min(index, list.length - 1)] || el.querySelector('[data-ed-conns-title]');
            if (target) target.focus({ preventScroll: true });
        }

        // renderConnections draws the rows again when they changed. A redraw replaces the button that has
        // the focus: the focus stays in the list.
        function renderConnections() {
            const section = el.querySelector('[data-ed-connections]');
            if (!section) return;
            const ro = !!(ed.readonly || ed.runView);
            const rows = connectionRows();
            const signature = JSON.stringify([ro, rows]);
            if (section.dataset.edSig === signature) return;
            section.dataset.edSig = signature;
            const active = document.activeElement;
            const held = ['remove', 'insert'].map(kind => ({ kind, at: connectionButtons(kind).indexOf(active) })).find(x => x.at >= 0);
            const wire = held ? (active.dataset.edConnRemove || active.dataset.edConnInsert) : '';
            const button = (r, kind, icon, text) => '<button type="button" class="ed-icon-btn" data-ed-conn-' + kind + '="' + esc(r.id) + '" title="' + esc(text) + '" aria-label="' + esc(text) + '">' + core.icon(icon) + '</button>';
            section.querySelector('ul').innerHTML = rows.map(r => '<li class="ed-conn" data-ed-conn="' + esc(r.id) + '" data-ed-conn-dir="' + r.dir + '">' +
                '<span class="ed-conn-text">' + esc(t(r.dir === 'in' ? 'easydrag.ui.connections_from' : 'easydrag.ui.connections_to', { name: r.other })) + '</span>' +
                '<span class="ed-chip ed-chip--muted ed-conn-port">' + esc(r.port) + '</span>' +
                (ro ? '' : button(r, 'insert', 'plus', t('easydrag.ui.connections_insert', { from: r.from, to: r.to })) + button(r, 'remove', 'x', t('easydrag.ui.connections_remove', { from: r.from, to: r.to }))) +
                '</li>').join('');
            section.querySelector('[data-ed-conns-empty]').hidden = rows.length > 0;
            if (held) focusConnection(held.kind, held.at, wire);
        }

        // click handles the buttons of the connection rows; false means the click was none of them.
        function click(event) {
            const rm = event.target.closest('[data-ed-conn-remove]');
            if (rm) { if (!ed.readonly && !ed.runView) core.removeConnection(ed, rm.dataset.edConnRemove); return true; }
            const ins = event.target.closest('[data-ed-conn-insert]');
            if (!ins) return false;
            const index = connectionButtons('insert').indexOf(ins);
            if (!ed.readonly && !ed.runView) ED.palette.requestInsert(ed, ins.dataset.edConnInsert, ins, { restoreFocus: () => focusConnection('insert', index) });
            return true;
        }

        return { render, renderConnections, click };
    }

    ED.inspectorSettings = { create };
})();
