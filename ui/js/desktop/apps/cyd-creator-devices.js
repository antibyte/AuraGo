// CYD Creator devices (plan 5): the OTA dialog lists the boards flashed with the AuraGo link (name,
// board, current build, online/last seen, IP, RSSI, last update error), renames them, sets "Update to
// build …" (the board pulls it with its next heartbeat) and removes them (revokes the token). It follows
// device_changed events live and refreshes the online state every 30 s. Read-only users see the list
// without actions. Also adds the device API wrappers to P.api (the flasher mints through them).
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const REFRESH_MS = 30000;
    const enc = value => encodeURIComponent(String(value));

    Object.assign(P.api, {
        listDevices: projectId => P.api.request('GET', '/projects/' + enc(projectId) + '/devices').then(r => r.data.devices || []),
        mintDevice: (projectId, buildId, confirmedHTTPURL, confirmedCrashBuild) => P.api.request('POST', '/projects/' + enc(projectId) + '/devices', {
            json: { build_id: buildId, confirmed_crash_build: confirmedCrashBuild, confirmed_http_url: confirmedHTTPURL || undefined }
        }).then(r => r.data),
        updateDevice: (deviceId, patch) => P.api.request('PATCH', '/devices/' + enc(deviceId), { json: patch }).then(r => r.data.device),
        revokeDevice: deviceId => P.api.request('DELETE', '/devices/' + enc(deviceId)).then(() => true)
    });

    // errorText translates a stored last_error: "rolled_back[: detail]" or "failed[: reason]". A
    // rollback adds the hint that re-picking the failed build is reset until the board restarts (the
    // server resets that target during the boot that rolled back).
    function errorText(t, value) {
        const text = String(value || '');
        if (!text) return '';
        const [state, ...rest] = text.split(': ');
        const detail = rest.join(': ');
        if (state === 'rolled_back') return t('cyd_creator.devices.error_rolled_back') + (detail ? ' (' + detail + ')' : '') + ' ' + t('cyd_creator.devices.rollback_hint');
        if (state === 'failed') return detail ? t('cyd_creator.devices.error_failed', { reason: detail }) : t('cyd_creator.devices.error_failed_plain');
        return text;
    }

    // errorNodes lays errorText out as headline, raw detail and next step without changing its text:
    // the separators stay in the DOM and are only not shown.
    function errorNodes(t, value) {
        const { el } = P.util;
        const [state, ...rest] = String(value || '').split(': ');
        const detail = rest.join(': ');
        const hidden = text => el('span', { hidden: true, text });
        const line = (cls, text) => el('span', { class: cls, text });
        if (state !== 'rolled_back') return [line('cydc-device-error-title', errorText(t, value))];
        return [
            line('cydc-device-error-title', t('cyd_creator.devices.error_rolled_back')),
            ...(detail ? [hidden(' ('), line('cydc-device-error-detail', detail), hidden(')')] : []),
            hidden(' '),
            line('cydc-device-error-next', t('cyd_creator.devices.rollback_hint'))
        ];
    }

    function open(inst) {
        const { el } = P.util;
        const t = inst.t;
        const ota = (inst.caps && inst.caps.ota) || {};
        let readonly = !!inst.readonly;
        const state = { devices: [], loading: true, error: '', editing: '', draft: '' };
        const builds = () => ((inst.dock && inst.dock.builds.list()) || [])
            .filter(b => b.status === 'succeeded' && (b.artifacts || []).some(a => a.name === 'firmware.bin' && a.aurago_link === true));
        const buildName = id => {
            const all = (inst.dock && inst.dock.builds.list()) || [];
            const index = all.findIndex(b => b.id === id);
            if (index < 0) return id ? t('cyd_creator.devices.build_unknown', { id }) : t('cyd_creator.devices.build_none');
            const b = all[index];
            return t('cyd_creator.devices.build_label', { n: all.length - index, time: P.format.time(b.finished_at || b.created_at) });
        };
        const boardLabel = id => (((inst.caps && inst.caps.boards) || []).find(b => b.id === id) || {}).label || id;

        const list = el('ul', { class: 'cydc-device-list', dataset: { ccDeviceList: '' } });
        const banners = [];
        if (ota.enabled === false) banners.push(P.ui.callout({ tone: 'warn', text: t('cyd_creator.devices.ota_off'), dataset: { ccDevicesOta: 'off' } }));
        if (ota.insecure) banners.push(P.ui.callout({ tone: 'warn', text: t('cyd_creator.devices.insecure'), role: 'alert', dataset: { ccDevicesInsecure: '' } }));
        const readonlyBanner = P.ui.callout({ tone: 'info', icon: 'lock', text: t('cyd_creator.devices.readonly'), dataset: { ccDevicesReadonly: '' } });
        if (readonly) banners.push(readonlyBanner);
        if (ota.public_url) banners.push(el('p', { class: 'cydc-devices-url', dataset: { ccDevicesUrl: '' } }, P.ui.icon('wifi'), el('span', { text: t('cyd_creator.devices.url', { url: ota.public_url }) })));
        const errorBox = el('p', { class: 'cydc-dialog-error', role: 'alert', hidden: true });
        const d = P.dialog.open(inst.root, {
            title: t('cyd_creator.devices.title'),
            className: 'cydc-dialog--wide cydc-devices-dialog',
            body: el('div', { class: 'cydc-devices' }, banners, errorBox, list),
            actions: [{ id: 'close', label: t('cyd_creator.app.close') }],
            // The dialog belongs to the open project: switching projects or closing the window closes it.
            owner: inst.projectBag || inst.bag
        });

        // Every device of this list runs this project: the miniature shows its start screen.
        const layout = (typeof inst.layout === 'function' && (inst.layout() || {}).project) || {};
        function miniature(device) {
            const board = ((inst.caps && inst.caps.boards) || []).find(b => b.id === device.board) || {};
            const size = P.geometry && board.display ? P.geometry.screenSize(board, layout.orientation) : { w: 320, h: 240 };
            const mini = P.thumbs.device({ size, pcb: P.thumbs.pcbOf(device.board), cls: 'cydc-device-mini' });
            const theme = ((inst.caps && inst.caps.themes) || []).find(x => x.id === layout.theme);
            const screens = Array.isArray(layout.screens) ? layout.screens : [];
            const screen = screens.find(x => x && x.id === layout.start_screen) || screens[0] || null;
            // Painting reads the laid-out size: one frame after the card is in the list.
            requestAnimationFrame(() => P.thumbs.paint(mini.canvas, { theme, size, screen, project: layout }));
            return mini.el;
        }

        function showError(err) {
            errorBox.hidden = !err;
            errorBox.textContent = err ? P.errors.message(t, err) : '';
        }

        function statusTag(device) {
            const key = device.status === 'pending' ? 'pending' : (device.online ? 'online' : 'offline');
            return el('span', { class: 'cydc-pill cydc-device-state', dataset: { tone: key === 'online' ? 'ok' : (key === 'pending' ? 'warning' : 'off'), ccDeviceState: key }, text: t('cyd_creator.devices.state_' + key) });
        }

        function facts(device) {
            const rows = [
                ['chip', t('cyd_creator.devices.build'), buildName(device.build_id)],
                ['clock', t('cyd_creator.devices.last_seen'), device.last_seen ? P.format.time(device.last_seen) : t('cyd_creator.devices.never')]
            ];
            if (device.target_build_id && device.target_build_id !== device.build_id) rows.push(['upload', t('cyd_creator.devices.target'), buildName(device.target_build_id)]);
            if (device.ip) rows.push(['plug', t('cyd_creator.devices.ip'), device.ip]);
            if (device.rssi) rows.push(['signal', t('cyd_creator.devices.rssi'), t('cyd_creator.devices.rssi_value', { rssi: device.rssi })]);
            return el('dl', { class: 'cydc-device-facts' }, rows.map(([icon, k, v]) => el('div', { class: 'cydc-fact' }, P.ui.icon(icon), el('dt', { text: k }), el('dd', { text: v }))));
        }

        function actionsFor(device) {
            if (readonly) return null;
            const current = device.target_build_id || '';
            const choices = builds().filter(b => b.board && b.board === device.board);
            const select = el('select', { class: 'cydc-select', dataset: { ccDeviceTarget: device.id }, 'aria-label': t('cyd_creator.devices.update_to') },
                choices.map(b => el('option', { value: b.id, disabled: P.simulator.blocked(b), text: buildName(b.id) + ' · ' + P.simulator.label(t, b) })));
            // A missing or incompatible previous target must never preselect another firmware.
            select.value = current;
            select.disabled = !choices.length || ota.enabled === false;
            // Filled only once another build is chosen: until then there is nothing to do.
            const update = P.ui.button({ label: t('cyd_creator.devices.update'), icon: 'upload', kind: 'primary', dataset: { ccDeviceAction: 'update', ccDeviceId: device.id } });
            const syncUpdate = () => { update.disabled = select.disabled || !select.value || select.value === current || P.simulator.blocked(choices.find(b => b.id === select.value)); };
            select.addEventListener('change', syncUpdate);
            syncUpdate();
            update.addEventListener('click', async () => {
                update.disabled = true;
                P.ui.setBusy(update, true);
                try {
                    upsert(await P.api.updateDevice(device.id, { target_build_id: select.value }));
                    showError(null);
                } catch (err) { showError(err); P.ui.setBusy(update, false); syncUpdate(); }
            });
            const waiting = device.target_build_id && device.target_build_id !== device.build_id;
            return el('div', { class: 'cydc-device-actions' },
                el('label', { class: 'cydc-device-update' }, el('span', { text: t('cyd_creator.devices.update_to') }), select), update,
                waiting ? el('p', { class: 'cydc-device-waiting', text: t('cyd_creator.devices.pending_hint') }) : null);
        }

        function removeButton(device) {
            const remove = P.ui.iconButton({ label: t('cyd_creator.devices.remove'), icon: 'trash', cls: 'cydc-icon-btn--danger cydc-device-remove', dataset: { ccDeviceAction: 'remove', ccDeviceId: device.id } });
            remove.addEventListener('click', async () => {
                const ok = await inst.confirm({ titleKey: 'cyd_creator.devices.remove_title', bodyKey: 'cyd_creator.devices.remove_body', vars: { name: device.name }, okKey: 'cyd_creator.devices.remove', danger: true });
                if (!ok || readonly) return;
                try {
                    await P.api.revokeDevice(device.id);
                    state.devices = state.devices.filter(x => x.id !== device.id);
                    render();
                    showError(null);
                } catch (err) { showError(err); }
            });
            return remove;
        }

        function nameRow(device) {
            const name = () => el('strong', { class: 'cydc-device-name', dataset: { ccDeviceName: device.id }, text: device.name });
            if (readonly) return name();
            if (state.editing !== device.id) {
                const rename = P.ui.iconButton({ label: t('cyd_creator.devices.rename'), icon: 'rename', cls: 'cydc-btn--small', dataset: { ccDeviceAction: 'rename', ccDeviceId: device.id } });
                rename.addEventListener('click', () => { state.editing = device.id; state.draft = device.name; render(); });
                return el('span', { class: 'cydc-device-title' }, name(), rename);
            }
            // The draft survives the re-renders of live events and the 30 s refresh.
            const input = el('input', { class: 'cydc-input', value: state.draft, maxlength: '64', dataset: { ccDeviceNameInput: device.id }, 'aria-label': t('cyd_creator.devices.name') });
            input.addEventListener('input', () => { state.draft = input.value; });
            const save = async () => {
                const name = input.value.trim();
                if (!name || name === device.name) { state.editing = ''; render(); return; }
                try {
                    state.editing = '';
                    upsert(await P.api.updateDevice(device.id, { name }));
                    showError(null);
                } catch (err) { showError(err); render(); }
            };
            input.addEventListener('keydown', event => {
                if (event.key === 'Enter') { event.preventDefault(); save(); }
            });
            setTimeout(() => input.focus(), 0);
            return el('span', { class: 'cydc-device-rename' }, input,
                P.ui.button({ label: t('cyd_creator.devices.save'), icon: 'check', dataset: { ccDeviceAction: 'save-name' }, attrs: { onClick: save } }));
        }

        function emptyState() {
            const flash = P.ui.button({ label: t('cyd_creator.devices.flash_board'), icon: 'flash', kind: 'primary' });
            flash.hidden = readonly || !(P.flasher && typeof P.flasher.open === 'function');
            flash.addEventListener('click', () => { d.close(null); P.flasher.open(inst); });
            return P.ui.empty({ icon: 'devices', title: t('cyd_creator.devices.empty_title'), text: t('cyd_creator.devices.empty'), actions: [flash], dataset: { ccDevicesEmpty: '' } });
        }

        function card(device) {
            const online = device.status !== 'pending' && device.online;
            return el('li', { class: 'cydc-device', dataset: { ccDevice: device.id, online: online ? 'yes' : 'no' } },
                el('div', { class: 'cydc-device-head' },
                    el('span', { class: 'cydc-device-art', 'aria-hidden': 'true' }, miniature(device)),
                    el('div', { class: 'cydc-device-ident' },
                        nameRow(device),
                        el('span', { class: 'cydc-device-board', text: boardLabel(device.board) })),
                    statusTag(device),
                    readonly ? null : removeButton(device)),
                facts(device),
                device.last_error ? el('div', { class: 'cydc-device-error', role: 'status', dataset: { ccDeviceError: device.id } },
                    el('span', { class: 'cydc-device-error-body' }, errorNodes(t, device.last_error)), P.ui.icon('error')) : null,
                actionsFor(device));
        }

        function render() {
            if (state.loading) { list.replaceChildren(el('li', { class: 'cydc-loading' }, el('span', { class: 'cydc-spinner', 'aria-hidden': 'true' }), el('span', { text: t('cyd_creator.app.loading') }))); return; }
            if (!state.devices.length) { list.replaceChildren(el('li', {}, emptyState())); return; }
            // A rebuild keeps the chosen, not yet applied build of each card.
            const chosen = new Map(Array.from(list.querySelectorAll('[data-cc-device-target]')).filter(s => s.dataset.ccDirty).map(s => [s.dataset.ccDeviceTarget, s.value]));
            list.replaceChildren(...state.devices.map(card));
            list.querySelectorAll('[data-cc-device-target]').forEach(select => {
                select.addEventListener('change', () => { select.dataset.ccDirty = '1'; });
                const value = chosen.get(select.dataset.ccDeviceTarget);
                if (value) { select.value = value; select.dispatchEvent(new Event('change')); }
            });
        }

        function upsert(device) {
            if (!device || device.project_id !== inst.projectId) return;
            if (device.status === 'revoked') state.devices = state.devices.filter(x => x.id !== device.id);
            else {
                const index = state.devices.findIndex(x => x.id === device.id);
                if (index >= 0) state.devices[index] = device; else state.devices.push(device);
            }
            render();
        }

        async function load() {
            if (d.closed || !d.el.isConnected) { stop(); return; }
            try {
                state.devices = await P.api.listDevices(inst.projectId);
                showError(null);
            } catch (err) {
                showError(err);
            } finally {
                state.loading = false;
                render();
            }
        }

        // A desktop that turns read-only (or back) while the dialog is open shows or hides the actions.
        function onReadonly() {
            readonly = !!inst.readonly;
            if (readonly) { state.editing = ''; if (!readonlyBanner.isConnected) errorBox.before(readonlyBanner); }
            else readonlyBanner.remove();
            render();
        }

        const offs = [inst.bus.on('device:changed', upsert), inst.bus.on('readonly:changed', onReadonly)];
        const timer = setInterval(load, REFRESH_MS);
        function stop() { offs.forEach(off => off()); clearInterval(timer); }
        d.promise.then(stop);
        render();
        load();
        return d;
    }

    P.devices = { open, errorText };
})();
