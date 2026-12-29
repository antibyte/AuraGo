(function () {
    'use strict';

    const instances = new Map();
    const endpoint = '/api/desktop/disk-management';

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
        const button = (action, key, attr = '', enabled = true) => `<button type="button" data-action="${action}" ${attr} ${enabled ? '' : 'disabled'}>${text(key)}</button>`;
        const checked = value => value ? 'checked' : '';
        const condition = value => value ? '' : 'disabled';
        const mountRow = m => {
            const attr = `data-id="${esc(m.id)}"`;
            const available = !busy && writable;
            const header = `<strong>${esc(m.label)}</strong><span>${text('state_' + m.status)}</span>`;
            const action = m.kind === 'existing' ? '' : m.status === 'mounted'
                ? button('unmount', inventory.platform === 'windows' ? 'detach_path' : 'unmount', attr, available)
                : button('mount', 'mount', attr, available && m.status === 'idle');
            return `<article class="dm-record">
                <div class="dm-record-head">${header}</div>
                <code>${esc(m.path)}</code>
                ${m.result ? `<small role="status">${text(m.result)}</small>` : ''}
                <div class="dm-actions">
                    ${m.show && m.status === 'mounted' ? button('open', 'open_files', attr, !busy) : ''}
                    ${action}${button('edit', 'edit', attr, available && m.status !== 'missing')}
                    ${button('delete', 'remove', attr, available && (m.kind === 'existing' || ['idle', 'missing'].includes(m.status)))}
                </div>
            </article>`;
        };

        function editForm() {
            if (!editor) return '';
            const mode = editor.kind;
            const existing = mode === 'existing';
            const frozen = editor.status === 'mounted' || existing;
            const volume = volumeRows.find(row => row.volume.id === editor.volume_id)?.volume;
            let target = `<input name="target" required pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,62}" value="${esc(editor.target)}" ${frozen ? 'readonly' : ''}>`;
            if (mode === 'letter') {
                target = `<select name="target" required ${frozen ? 'disabled' : ''}>${Array.from(inventory.drive_letters || '').map(letter => `<option ${letter === editor.target ? 'selected' : ''}>${esc(letter)}</option>`).join('')}</select>`;
            } else if (existing) {
                target = `<input name="target" value="${esc(editor.target)}" readonly>`;
            }
            const typePicker = !editor.id && !existing && inventory.platform === 'windows' && inventory.drive_letters
                ? `<label>${text('target_type')}<select name="kind">
                    <option value="folder" ${mode === 'folder' ? 'selected' : ''}>${text('folder')}</option>
                    <option value="letter" ${mode === 'letter' ? 'selected' : ''}>${text('letter')}</option>
                  </select></label>` : '';
            return `<form class="dm-editor">
                ${typePicker}
                <label>${text('target')}${target}</label>
                <label>${text('name')}<input name="label" required maxlength="80" value="${esc(editor.label)}"></label>
                <label class="dm-check"><input name="show" type="checkbox" ${checked(editor.show)} ${condition(!existing)}>${text('show')}</label>
                <label class="dm-check"><input name="write" type="checkbox" ${checked(editor.write)}>${text('write')}</label>
                ${!existing && (volume?.auto || editor.auto_mount) ? `<label class="dm-check"><input name="auto_mount" type="checkbox" ${checked(editor.auto_mount)}>${text('auto')}</label>` : ''}
                <div class="dm-actions"><button type="submit" ${condition(!busy && writable)}>${text('save')}</button>${button('cancel', 'cancel', '', !busy)}</div>
            </form>`;
        }

        function paint() {
            if (abort.signal.aborted) return;
            volumeRows = (inventory?.disks || []).flatMap((disk, d) => (disk.volumes || []).map((volume, v) => ({
                key: `${d}/${v}`, disk: d, volume
            })));
            if (!volumeRows.some(row => row.key === selected)) {
                selected = (volumeRows.find(row => row.volume.supported && !row.volume.protected) || volumeRows[0])?.key || '';
            }
            const current = volumeRows.find(row => row.key === selected)?.volume;
            const mounts = (inventory?.mounts || []).filter(m => !current || m.volume_id === current.id);
            const missing = (inventory?.mounts || []).filter(m => !volumeRows.some(row => row.volume.id === m.volume_id));
            const paths = (current?.paths || []).map((location, index) => {
                const canShare = location.can_share && !current.protected && current.supported &&
                    !mounts.some(m => m.path.toLowerCase() === location.path.toLowerCase());
                return `<div class="dm-path"><code>${esc(location.path)}</code>
                    <span>${location.free == null ? '' : esc(bytes(location.free)) + ' ' + text('free')} ${location.readonly ? text('readonly') : ''}</span>
                    ${canShare ? button('share', 'share', `data-path="${index}"`, writable && !busy) : ''}
                </div>`;
            }).join('');
            const showSetup = !inventory && !busy && status;
            const canConfigure = ['disk_disabled', 'disk_unavailable', 'disk_pairing', 'disk_pairing_rejected'].includes(setupReason);
            const setupField = setupReason === 'disk_disabled'
                ? 'virtual_desktop.disk_management_enabled'
                : 'virtual_desktop.disk_service_setup';
            host.innerHTML = `<section class="dm-window" aria-busy="${busy}">
                <header class="dm-toolbar">${button('refresh', 'refresh', '', !busy)}
                    ${showSetup ? '' : `<div role="status" aria-live="polite">${esc(status)}</div>`}</header>
                ${showSetup ? `<aside class="dm-setup">
                    <p role="status">${esc(status)}</p>
                    ${canConfigure ? `<a href="/config#virtual_desktop?${setupField}" target="_blank" rel="noopener">${esc(t('desktop.open_config'))}</a>` : ''}
                </aside>` : ''}
                ${inventory ? `<div class="dm-layout">
                    <nav class="dm-drives" aria-label="${text('drives')}">
                        ${(inventory.disks || []).map((disk, index) => `<section><div class="dm-disk-head">
                            <strong>${esc(disk.name || disk.device)}</strong><small>${esc(bytes(disk.size))}</small>
                            </div>${volumeRows.filter(row => row.disk === index).map(({ key, volume }) => `<button type="button" data-action="select" data-key="${esc(key)}" aria-pressed="${selected === key}" ${condition(!busy)}>
                            <span>${esc(volume.name || (volume.format ? volume.format.toUpperCase() : volume.device))}</span><small>${esc(bytes(volume.size))}</small>
                        </button>`).join('')}</section>`).join('') || `<p>${text('empty')}</p>`}
                    </nav>
                    <div class="dm-detail">
                        ${current ? `<h2>${esc(current.name || current.device)}</h2>
                            <p class="dm-meta">${esc(current.format || '—')} · ${esc(bytes(current.size))} ${current.protected ? '· ' + text('state_protected') : !current.supported ? '· ' + text('unsupported_volume') : ''}</p>
                            ${paths}${current.id && !current.protected && current.supported && (inventory.platform !== 'linux' || !current.paths?.length)
                            ? `<div class="dm-actions">${button('add', 'add', '', writable && !busy && !editor)}</div>` : ''}
                        ` : ''}
                        ${editForm()}
                        ${mounts.filter(m => !missing.includes(m)).map(mountRow).join('')}
                        ${missing.length ? `<h3>${text('state_missing')}</h3>${missing.map(mountRow).join('')}` : ''}
                    </div>
                </div>` : ''}
            </section>`;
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
            const currentID = volumeRows.find(row => row.key === selected)?.volume.id;
            inventory = data.inventory;
            if (currentID) {
                const current = (inventory?.disks || []).flatMap((d, x) => (d.volumes || []).map((v, y) => [v.id, `${x}/${y}`])).find(([id]) => id === currentID);
                selected = current?.[1] || '';
            }
            writable = data.writable === true;
            setupReason = data.reason || '';
            status = setupReason ? label(setupReason) : writable ? '' : label('readonly');
        }

        async function work(callback, mutation = false) {
            if (busy) return;
            busy = true;
            status = t('desktop.loading');
            paint();
            try {
                await callback();
                await refresh();
                if (mutation) {
                    editor = null;
                    window.dispatchEvent(new CustomEvent('aurago:disk-mounts'));
                }
            } catch (error) {
                if (!abort.signal.aborted) {
                    if (mutation) await refresh().catch(() => {});
                    const message = error.message || 'disk_unavailable';
                    const key = 'disk_management.' + message;
                    const translated = t(key);
                    setupReason = translated && translated !== key ? message : 'disk_unavailable';
                    status = translated && translated !== key ? translated : label('disk_unavailable');
                }
            } finally {
                busy = false;
                paint();
            }
        }

        const opts = { signal: abort.signal };
        host.addEventListener('click', event => {
            const btn = event.target.closest('button[data-action]');
            if (!btn || btn.disabled || busy) return;
            const action = btn.dataset.action;
            const mount = inventory?.mounts?.find(m => m.id === btn.dataset.id);
            const current = volumeRows.find(row => row.key === selected)?.volume;
            if (action === 'refresh') { void work(async () => {}); return; }
            if (action === 'select') { selected = btn.dataset.key; editor = null; paint(); return; }
            if (action === 'cancel') { editor = null; paint(); return; }
            if (action === 'open' && mount) { openVolume(mount.id); return; }
            if (!writable) return;
            if (action === 'add' || action === 'share') {
                const path = current?.paths?.[Number(btn.dataset.path)]?.path;
                if (!current || action === 'share' && !path) return;
                editor = { volume_id: current.id, kind: path ? 'existing' : 'folder', target: path || '', label: current.name || current.device, show: !!path };
                paint();
                host.querySelector('form input:not([readonly])')?.focus();
                return;
            }
            if (!mount) return;
            if (action === 'edit') { editor = { ...mount }; paint(); return; }
            if (['mount', 'unmount', 'delete'].includes(action)) {
                const base = '/mounts/' + encodeURIComponent(mount.id);
                const url = action === 'delete' ? base : base + '/' + action;
                void work(() => request(url, action === 'delete' ? 'DELETE' : 'POST', { revision: mount.revision }), true);
            }
        }, opts);
        host.addEventListener('change', event => {
            if (!editor || event.target.name !== 'kind') return;
            const fields = new FormData(event.target.form);
            editor = {
                ...editor, kind: event.target.value, label: fields.get('label'),
                target: event.target.value === 'letter' ? (inventory.drive_letters || '')[0] : '',
                show: fields.has('show'), write: fields.has('write'), auto_mount: fields.has('auto_mount')
            };
            paint();
            host.querySelector('[name="target"]')?.focus();
        }, opts);
        host.addEventListener('submit', event => {
            if (!event.target.classList.contains('dm-editor') || !editor || busy || !writable) return;
            event.preventDefault();
            const form = new FormData(event.target);
            const record = editor;
            const assignment = {
                volume_id: record.volume_id, kind: record.kind, target: form.get('target') ?? record.target,
                label: form.get('label'), show: record.kind === 'existing' || form.has('show'),
                write: form.has('write'), auto_mount: form.has('auto_mount')
            };
            void work(() => request(record.id ? '/mounts/' + encodeURIComponent(record.id) : '/mounts',
                record.id ? 'PATCH' : 'POST', { revision: record.revision || 0, assignment }), true);
        }, opts);
        window.addEventListener('aurago:desktop-policy', () => { if (!busy) void work(async () => {}); }, opts);
        void work(async () => {});
    }

    function dispose(id) {
        instances.get(id)?.abort();
        instances.delete(id);
    }

    window.DiskManagementApp = { render, dispose };
})();
