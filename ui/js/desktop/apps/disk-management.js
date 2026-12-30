(function () {
    'use strict';

    const instances = new Map();
    const endpoint = '/api/desktop/disk-management';
    const symbols = {
        drive: 'M6 4h12l4 10v5H2v-5L6 4Zm-4 10h20M6 17h.1M10 17h.1',
        volume: 'M3 5h18v14H3zM3 14h18M6 16.5h2',
        search: 'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0Zm-2 5 6 6',
        clear: 'm6 6 12 12M6 18 18 6',
        refresh: 'M21 5v6h-6M3 19v-6h6M4 8a9 9 0 0 1 16.6 2M20 16a9 9 0 0 1-16.6-2',
        lock: 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3',
        open: 'M3 18V5h7l2 3h8v3M2 19l3-8h17l-3 8z',
        add: 'M4 12h16M12 4v16',
        mount: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
        unmount: 'M4 14 12 4l8 10zM4 19h16',
        edit: 'm4 15 12-12 5 5-12 12-6 1zM14 5l5 5',
        delete: 'M3 6h18M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7',
        warning: 'M12 3 2 21h20L12 3Zm0 6v5m0 3v.1',
        check: 'm4 12 5 5L20 6',
        expand: 'm6 9 6 6 6-6',
        auto: 'M21 12a9 9 0 1 1-9-9 9 9 0 0 1 9 9Zm-9-5v5l3 2'
    };
    const icon = name => symbols[name] ? `<svg aria-hidden="true" class="dm-icon" viewBox="0 0 24 24"><path d="${symbols[name]}"/></svg>` : '';

    function render(host, id, context) {
        if (!host) return;
        dispose(id);
        const { esc, t, openVolume } = context;
        const label = key => t('disk_management.' + key);
        const text = key => esc(label(key));
        const abort = new AbortController();
        instances.set(id, abort);
        let inventory = null;
        let writable = false;
        let selected = '';
        let busy = false;
        let editor = null;
        let original = null;
        let query = '';
        let browsing = false;
        let stale = false;
        let policyChanged = false;
        let feedback = '';
        let setupReason = '';
        let status = t('desktop.loading');
        let volumeRows = [];

        const bytes = size => {
            if (size == null) return '—';
            const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB', 'PiB'];
            let value = Number(size);
            let unit = 0;
            while (value >= 1024 && unit < units.length - 1) {
                unit++;
                value /= 1024;
            }
            return new Intl.NumberFormat(document.documentElement.lang || undefined, { maximumFractionDigits: 1 }).format(value) + ' ' + units[unit];
        };
        const button = (action, key, attr = '', enabled = true) => `<button type="button" data-action="${action}" ${attr} ${enabled ? '' : 'disabled'}>${icon(action)}<span>${text(key)}</span></button>`;
        const checked = value => value ? 'checked' : '';
        const condition = value => value ? '' : 'disabled';
        const currentRow = () => volumeRows.find(row => row.key === selected);
        const volumeName = volume => volume.name || volume.device || volume.format?.toUpperCase() || '—';
        const samePath = (a, b) => inventory.platform === 'windows' ? a.toLowerCase() === b.toLowerCase() : a === b;
        const canChange = () => writable && !busy && !stale;
        const badge = state => `<span class="dm-state" data-state="${esc(state)}">${state === 'protected' ? icon('lock') : ''}
            ${text(state === 'unsupported' ? 'unsupported_volume' : 'state_' + state)}</span>`;

        function mountRow(m) {
            const attr = `data-id="${esc(m.id)}"`;
            const available = canChange() && !editor;
            const mounted = m.status === 'mounted';
            const writeAllowed = mounted ? m.writable && writable : m.write;
            const access = !m.show ? 'hidden' : writeAllowed ? 'write_access' : 'read_access';
            const action = m.kind === 'existing' ? '' : mounted
                ? button('unmount', inventory.platform === 'windows' ? 'detach_path' : 'unmount', attr, available)
                : m.status === 'idle' ? button('mount', 'mount', attr, available) : '';
            const removable = m.kind === 'existing' || ['idle', 'missing'].includes(m.status);
            return `<article class="dm-record" aria-label="${esc(m.label)}">
                <div class="dm-record-head"><strong>${esc(m.label)}</strong>${badge(m.status)}</div>
                <code>${esc(m.path)}</code>
                <div class="dm-permissions">
                    <span>${icon(access === 'read_access' ? 'lock' : 'open')}${text(access)}</span>
                    ${m.auto_mount ? `<span>${icon('auto')}${text('auto')}</span>` : ''}
                </div>
                ${m.result ? `<small role="status">${text(m.result)}</small>` : ''}
                <div class="dm-actions">
                    ${m.show && mounted ? button('open', 'open_files', attr, !busy && !stale) : ''}
                    ${action}${button('edit', 'edit', attr, available && !['protected', 'missing'].includes(m.status))}
                    ${removable ? button('delete', 'remove', attr, available) : ''}
                </div>
            </article>`;
        }

        function editForm() {
            if (!editor) return '';
            const existing = editor.kind === 'existing';
            const frozen = existing || ['mounted', 'uncertain', 'conflict'].includes(editor.status);
            const volume = currentRow()?.volume;
            const title = editor.id ? 'edit' : existing ? 'share' : 'add';
            let target = `<input name="target" required pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,62}" maxlength="63" value="${esc(editor.target)}" ${frozen ? 'readonly' : ''}>
                ${frozen ? '' : `<small>${text('folder_hint')}</small>`}`;
            if (editor.kind === 'letter' && !frozen) {
                target = `<select name="target" required>${Array.from(inventory.drive_letters || '').map(letter => `<option ${letter === editor.target ? 'selected' : ''}>${esc(letter)}</option>`).join('')}</select>`;
            } else if (frozen) {
                target = `<input name="target" value="${esc(editor.target)}" readonly>`;
            }
            const typePicker = !editor.id && !existing && inventory.platform === 'windows' && inventory.drive_letters
                ? `<label>${text('target_type')}<select name="kind">
                    <option value="folder" ${editor.kind === 'folder' ? 'selected' : ''}>${text('folder')}</option>
                    <option value="letter" ${editor.kind === 'letter' ? 'selected' : ''}>${text('letter')}</option>
                  </select></label>` : '';
            return `<form class="dm-editor">
                <h3>${text(title)}</h3>
                <fieldset ${condition(canChange())}>
                    ${typePicker}
                    <label>${text('target')}${target}</label>
                    <label>${text('name')}<input name="label" required pattern=".*\\S.*" maxlength="80" value="${esc(editor.label)}"></label>
                    <label class="dm-check"><input name="show" type="checkbox" ${checked(editor.show)} ${condition(!existing)}>${text('show')}</label>
                    <label class="dm-check"><input name="write" type="checkbox" ${checked(editor.write)}>${text('write')}</label>
                    ${!existing && (volume?.auto || editor.auto_mount) ? `<label class="dm-check"><input name="auto_mount" type="checkbox" ${checked(editor.auto_mount)}>${text('auto')}</label>` : ''}
                </fieldset>
                <div class="dm-actions"><button type="submit" ${condition(canChange())}>${icon('check')}${text('save')}</button>${button('cancel', 'cancel', '', !busy)}</div>
            </form>`;
        }

        function indexInventory() {
            const previous = currentRow();
            const mounts = inventory?.mounts || [];
            volumeRows = (inventory?.disks || []).flatMap((disk, d) => (disk.volumes || []).map((volume, v) => ({
                key: `${d}/${v}`, disk: d, volume, mounts: mounts.filter(m => m.volume_id === volume.id)
            })));
            const known = new Set(volumeRows.map(row => row.volume.id));
            for (const mount of mounts) {
                if (!known.has(mount.volume_id)) {
                    volumeRows.push({ key: 'missing/' + mount.id, disk: -1, mounts: [mount] });
                }
            }
            const retained = previous?.volume?.id
                ? volumeRows.find(row => row.volume?.id === previous.volume.id)
                : previous && volumeRows.find(row => previous.mounts[0] && row.mounts.some(m => m.id === previous.mounts[0].id));
            const preferred = volumeRows.find(row => row.volume?.supported && !row.volume.protected);
            selected = (retained || preferred || volumeRows[0])?.key || '';
            if (editor && editor.volume_id !== currentRow()?.volume?.id) editor = original = null;
        }

        function stateOf(row) {
            const v = row.volume;
            if (!v) return 'missing';
            if (v.protected) return 'protected';
            if (!v.supported) return 'unsupported';
            return v.paths?.length || row.mounts.some(m => m.status === 'mounted') ? 'mounted' : 'idle';
        }

        function driveList() {
            const term = query.trim().toLocaleLowerCase();
            const matches = values => values.some(value => value && value.toLocaleLowerCase().includes(term));
            const disks = inventory.disks || [];
            const groups = [...disks.keys(), -1].map(index => {
                const disk = disks[index];
                const rows = volumeRows.filter(row => row.disk === index && (!term || matches([
                    disk?.name, disk?.device, row.volume?.name, row.volume?.format, row.volume?.device,
                    ...(row.volume?.paths || []).map(location => location.path),
                    ...row.mounts.flatMap(m => [m.label, m.path])
                ])));
                if (!rows.length && (!disk || term || disk.volumes?.length)) return '';
                return `<section>
                    <div class="dm-disk-head">${icon(disk ? 'drive' : 'warning')}
                        <strong>${disk ? esc(disk.name || disk.device) : text('state_missing')}</strong>
                        ${disk ? `<small>${esc(bytes(disk.size))}</small>` : ''}
                    </div>
                    ${rows.map(row => {
                        const { volume, key, mounts } = row;
                        const name = volume ? volumeName(volume) : mounts[0].label;
                        return `<button type="button" class="dm-volume" data-action="select" data-key="${esc(key)}" aria-pressed="${selected === key}" ${condition(!busy)}>
                            <strong>${esc(name)}</strong>${volume ? `<span>${esc(bytes(volume.size))}</span>` : ''}
                            <small>${volume ? esc(volume.format?.toUpperCase()) : esc(mounts[0].path)}</small>
                            ${badge(stateOf(row))}
                        </button>`;
                    }).join('')}
                </section>`;
            }).join('');
            return groups || `<p class="dm-empty" role="status">${text(term ? 'no_matches' : 'empty')}</p>`;
        }

        function capacity(volume) {
            // The broker reports space available to the OS account, not exact filesystem usage.
            const free = volume.paths?.find(p => Number.isFinite(p.free) && p.free >= 0 && p.free <= volume.size)?.free;
            const measured = free != null && volume.size > 0;
            const used = volume.size - free;
            return `<div class="dm-capacity">
                <div><span>${text('capacity')}</span><strong>${esc(bytes(volume.size))}</strong></div>
                ${measured ? `<meter min="0" max="${volume.size}" value="${used}" aria-label="${text('used')}" aria-valuetext="≈ ${esc(bytes(used))}"></meter>
                    <div class="dm-legend"><span>${text('used')} ≈ ${esc(bytes(used))}</span><strong>${esc(bytes(free))} ${text('free')}</strong></div>` : ''}
            </div>`;
        }

        function details(row) {
            if (!row) return `<div class="dm-empty">${icon('drive')}<p>${text('empty')}</p></div>`;
            const { volume: current, mounts } = row;
            if (!current) return `<h2>${text('state_missing')}</h2>${mounts.map(mountRow).join('')}`;
            const supported = current.id && !current.protected && current.supported;
            const paths = (current.paths || []).map((location, index) => {
                if (mounts.some(m => m.status === 'mounted' && samePath(m.path, location.path))) return '';
                const canShare = location.can_share && supported && !mounts.some(m => samePath(m.path, location.path));
                return `<div class="dm-path">
                    <code>${esc(location.path)}</code>
                    ${location.readonly ? `<span>${icon('lock')}${text('readonly')}</span>` : ''}
                    ${canShare ? button('share', 'share', `data-path="${index}"`, canChange() && !editor) : ''}
                </div>`;
            }).join('');
            const canAdd = supported && (inventory.platform !== 'linux' || !current.paths?.length);
            return `<header class="dm-summary">
                    <div class="dm-device" aria-hidden="true">${icon('drive')}</div>
                    <div class="dm-identity"><h2>${esc(volumeName(current))}</h2>
                        <div class="dm-meta">${current.format ? `<strong>${esc(current.format.toUpperCase())}</strong>` : ''}
                            ${current.name ? `<code>${esc(current.device)}</code>` : ''}</div>
                    </div>
                    ${badge(stateOf(row))}
                </header>
                ${capacity(current)}
                ${editor ? editForm() : ''}
                ${paths ? `<h3>${text('access_paths')}</h3>${paths}` : ''}
                ${!mounts.length && !paths && !editor ? `<p class="dm-empty">${text('no_paths')}</p>` : ''}
                ${mounts.length ? `<h3>${text('assignments')}</h3>${mounts.map(mountRow).join('')}` : ''}
                ${canAdd && !editor ? button('add', 'add', '', canChange()) : ''}`;
        }

        function paint() {
            if (abort.signal.aborted) return;
            const listScroll = host.querySelector('.dm-list')?.scrollTop || 0;
            const detailScroll = host.querySelector('.dm-detail')?.scrollTop || 0;
            const showSetup = !inventory && !busy && status;
            const canConfigure = ['disk_disabled', 'disk_unavailable', 'disk_pairing', 'disk_pairing_rejected'].includes(setupReason);
            const setupField = setupReason === 'disk_disabled'
                ? 'virtual_desktop.disk_management_enabled'
                : 'virtual_desktop.disk_service_setup';
            host.innerHTML = `<section class="dm-window" aria-busy="${busy}">
                <header class="dm-toolbar">
                    ${inventory ? `<button type="button" data-action="browse" aria-expanded="${browsing}" ${condition(!busy)}>
                        ${icon('drive')}${text('drives')}${icon('expand')}</button>
                        <strong class="dm-heading">${icon('drive')}${text('drives')} <span>${(inventory.disks || []).length}</span></strong>
                        ${!writable ? `<span class="dm-readonly">${icon('lock')}${text('readonly')}</span>` : ''}` : ''}
                    ${button('refresh', 'refresh', '', !busy)}
                </header>
                <div role="status" aria-live="polite" class="dm-feedback" data-tone="${feedback}" ${!status || showSetup ? 'hidden' : ''}>
                    ${icon(feedback === 'error' ? 'warning' : feedback === 'success' ? 'check' : '')}${showSetup ? '' : esc(status)}
                </div>
                ${showSetup ? `<aside class="dm-setup">
                    ${icon('drive')}<p role="status">${esc(status)}</p>
                    ${canConfigure ? `<a href="/config#virtual_desktop?${setupField}" target="_blank" rel="noopener">${esc(t('desktop.open_config'))}</a>` : ''}
                </aside>` : ''}
                ${inventory ? `<div class="dm-layout" data-browsing="${browsing}">
                    <nav class="dm-drives" aria-label="${text('drives')}">
                        <div class="dm-search">${icon('search')}
                            <input type="search" aria-label="${text('search')}" placeholder="${text('search')}" value="${esc(query)}">
                            <button type="button" data-action="clear" aria-label="${text('clear_search')}" ${query ? '' : 'hidden'}>${icon('clear')}</button>
                        </div>
                        <div class="dm-list">${driveList()}</div>
                    </nav>
                    <div class="dm-detail" tabindex="-1"><div class="dm-content">${details(currentRow())}</div></div>
                </div>` : ''}
            </section>`;
            if (inventory) {
                host.querySelector('.dm-list').scrollTop = listScroll;
                host.querySelector('.dm-detail').scrollTop = detailScroll;
            }
        }

        async function request(url, method = 'GET', body) {
            const response = await fetch(endpoint + url, {
                method, credentials: 'same-origin', cache: 'no-store', signal: abort.signal,
                headers: body ? { 'Content-Type': 'application/json' } : undefined,
                body: body ? JSON.stringify(body) : undefined
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.code || data.error || 'disk_unavailable');
            return data;
        }

        async function refresh() {
            const data = await request('');
            if (abort.signal.aborted) return;
            inventory = data.inventory;
            indexInventory();
            writable = data.writable === true;
            stale = false;
            setupReason = data.reason || '';
            status = setupReason ? label(setupReason) : '';
        }

        async function work(mutate, success) {
            if (busy) return;
            const restoreFocus = host.contains(document.activeElement);
            busy = true;
            feedback = '';
            status = t('desktop.loading');
            paint();
            let failure;
            if (mutate) {
                try {
                    await mutate();
                    editor = original = null;
                    if (!abort.signal.aborted) window.dispatchEvent(new CustomEvent('aurago:disk-mounts'));
                } catch (error) {
                    failure = error;
                }
            }
            try {
                do {
                    policyChanged = false;
                    await refresh();
                } while (policyChanged && !abort.signal.aborted);
                if (inventory && failure) {
                    const key = 'disk_management.' + failure.message;
                    status = t(key) && t(key) !== key ? t(key) : label('disk_unavailable');
                    feedback = 'error';
                } else if (inventory && success && !status) {
                    status = label(success);
                    feedback = 'success';
                }
            } catch (error) {
                stale = true;
                const key = 'disk_management.' + error.message;
                setupReason = t(key) && t(key) !== key ? error.message : 'disk_unavailable';
                status = inventory ? label('refresh_failed') : label(setupReason);
                feedback = 'error';
            } finally {
                busy = false;
                paint();
                if (!abort.signal.aborted && restoreFocus && document.activeElement === document.body) {
                    const target = editor ? '.dm-editor input:not([readonly])' : '[data-action=refresh]';
                    host.querySelector(target)?.focus({ preventScroll: true });
                }
            }
        }

        function ask(message, action, subject, proceed, cancel) {
            const dialog = document.createElement('dialog');
            dialog.className = 'dm-confirm';
            dialog.setAttribute('aria-label', label(action));
            dialog.innerHTML = `<form method="dialog">
                <strong>${esc(subject)}</strong>
                <p>${text(message)}</p>
                <div class="dm-actions">
                    <button value="cancel" autofocus>${text('cancel')}</button>
                    <button value="accept" data-action="confirm">${text(action)}</button>
                </div>
            </form>`;
            host.querySelector('.dm-window').append(dialog);
            dialog.addEventListener('close', () => {
                const active = dialog.isConnected && !abort.signal.aborted && !busy;
                dialog.remove();
                if (active && dialog.returnValue === 'accept') proceed();
                else if (active) cancel?.();
            }, { once: true });
            dialog.showModal();
        }

        function leaveEditor(proceed) {
            const finish = () => {
                editor = original = null;
                proceed();
            };
            if (editor && ['kind', 'target', 'label', 'show', 'write', 'auto_mount'].some(key => editor[key] !== original[key])) {
                ask('confirm_discard', 'discard', editor.label, finish, () => {
                    if (browsing) {
                        browsing = false;
                        paint();
                    }
                    host.querySelector('.dm-editor input:not([readonly])')?.focus();
                });
            } else finish();
        }

        function beginEditor(record) {
            editor = { show: false, write: false, auto_mount: false, ...record };
            original = { ...editor };
            feedback = status = '';
            paint();
            const form = host.querySelector('.dm-editor');
            form.querySelector('input:not([readonly]), select[name=target]')?.focus({ preventScroll: true });
            form.scrollIntoView({ block: 'nearest' });
        }

        function search(value) {
            query = value;
            host.querySelector('.dm-list').innerHTML = driveList();
            host.querySelector('[data-action=clear]').hidden = !query;
        }

        const opts = { signal: abort.signal };
        host.addEventListener('click', event => {
            const btn = event.target.closest('button[data-action]');
            if (!btn || btn.disabled || busy) return;
            const action = btn.dataset.action;
            const mount = inventory?.mounts?.find(m => m.id === btn.dataset.id);
            const current = currentRow()?.volume;
            if (action === 'refresh') { void work(); return; }
            if (action === 'browse') {
                browsing = !browsing;
                host.querySelector('.dm-layout').dataset.browsing = String(browsing);
                btn.setAttribute('aria-expanded', String(browsing));
                if (browsing) host.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
                return;
            }
            if (action === 'clear') {
                const input = host.querySelector('input[type=search]');
                input.value = '';
                search('');
                input.focus();
                return;
            }
            if (action === 'select') {
                const select = () => {
                    selected = btn.dataset.key;
                    browsing = false;
                    if (!stale) feedback = status = '';
                    paint();
                    const item = host.querySelector('[aria-pressed=true]');
                    const detail = host.querySelector('.dm-detail');
                    detail.scrollTop = 0;
                    (item?.offsetWidth ? item : detail).focus({ preventScroll: true });
                };
                if (selected === btn.dataset.key) select();
                else leaveEditor(select);
                return;
            }
            if (action === 'cancel') {
                leaveEditor(() => {
                    paint();
                    host.querySelector('[data-action=add], [data-action=share], [data-action=edit]')?.focus();
                });
                return;
            }
            if (action === 'open' && mount && !stale) { openVolume(mount.id); return; }
            if (!canChange() || editor) return;
            if (action === 'add' || action === 'share') {
                const path = current?.paths?.[Number(btn.dataset.path)]?.path;
                if (!current || action === 'share' && !path) return;
                beginEditor({ volume_id: current.id, kind: path ? 'existing' : 'folder', target: path || '', label: current.name || current.device, show: !!path });
                return;
            }
            if (!mount) return;
            if (action === 'edit') { beginEditor(mount); return; }
            if (['mount', 'unmount', 'delete'].includes(action)) {
                const base = '/mounts/' + encodeURIComponent(mount.id);
                const url = action === 'delete' ? base : base + '/' + action;
                const detach = action === 'unmount' && inventory.platform === 'windows';
                const success = action === 'delete' ? 'removed' : action === 'mount' ? 'mounted' : detach ? 'detached' : 'unmounted';
                const run = () => work(() => request(url, action === 'delete' ? 'DELETE' : 'POST', { revision: mount.revision }), success);
                if (action === 'mount') void run();
                else if (action === 'delete') ask('confirm_remove', 'remove', mount.path, run);
                else ask(detach ? 'confirm_detach' : 'confirm_unmount', detach ? 'detach_path' : 'unmount', mount.path, run);
            }
        }, opts);
        host.addEventListener('input', event => {
            const input = event.target;
            if (input.type === 'search') { search(input.value); return; }
            if (editor && input.form?.classList.contains('dm-editor') && input.name !== 'kind') {
                editor[input.name] = input.type === 'checkbox' ? input.checked : input.value;
            }
        }, opts);
        host.addEventListener('change', event => {
            if (!editor || event.target.name !== 'kind') return;
            editor[editor.kind + 'Target'] = editor.target;
            editor.kind = event.target.value;
            editor.target = editor[editor.kind + 'Target'] ?? (editor.kind === 'letter' ? inventory.drive_letters[0] : '');
            paint();
            host.querySelector('[name="target"]')?.focus();
        }, opts);
        host.addEventListener('submit', event => {
            if (!event.target.classList.contains('dm-editor')) return;
            event.preventDefault();
            if (!editor || !canChange()) return;
            const form = new FormData(event.target);
            const record = editor;
            const assignment = {
                volume_id: record.volume_id, kind: record.kind, target: form.get('target') ?? record.target,
                label: form.get('label'), show: record.kind === 'existing' || form.has('show'),
                write: form.has('write'), auto_mount: form.has('auto_mount')
            };
            Object.assign(editor, assignment);
            void work(() => request(record.id ? '/mounts/' + encodeURIComponent(record.id) : '/mounts',
                record.id ? 'PATCH' : 'POST', { revision: record.revision || 0, assignment }), 'saved');
        }, opts);
        window.addEventListener('aurago:desktop-policy', () => {
            if (busy) policyChanged = true;
            else void work();
        }, opts);
        void work();
    }

    function dispose(id) {
        instances.get(id)?.abort();
        instances.delete(id);
    }

    window.DiskManagementApp = { render, dispose };
})();
