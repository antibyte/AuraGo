    // Quick Connect upload queue and its strip, bundled inside the Desktop shell IIFE
    // (scripts/build-ui-bundles.js). One queue per window: it sends one file at a
    // time, keeps running while the Files tab is closed or another device is in use,
    // and ends only with the window. The strip is a view of one device's items.
    window.QuickConnectUploads = (() => {
        const UPLOAD_URL = '/api/desktop/sftp/upload';
        const AUTO_CLOSE_MS = 6000;
        const NAMES_SHOWN = 5;
        const PENDING = ['waiting', 'asking', 'uploading', 'finishing'];

        const isPending = item => PENDING.includes(item.state);

        // "a, b, c, d, e and 3 more" for notices.
        function shortNames(t, names) {
            const shown = names.slice(0, NAMES_SHOWN).join(', ');
            const rest = names.length - NAMES_SHOWN;
            return rest > 0 ? shown + ' ' + t('desktop.qc_sftp_overwrite_more').replace('{{count}}', String(rest)) : shown;
        }

        // deps: t, root (the app element dialogs are appended to), confirm, notify,
        // formatSize, isDisposed.
        function create(deps) {
            const t = deps.t;
            const items = [];
            const runs = new Map();
            const timers = new Map();
            const listeners = new Set();
            const lifecycle = new AbortController();
            let nextItemId = 0;
            let nextRunId = 0;
            let revision = 0;
            let active = null;
            let disposed = false;
            let questions = Promise.resolve();

            const emit = event => listeners.forEach(listener => listener(event));
            const deviceItems = deviceId => items.filter(item => item.deviceId === deviceId);
            const busy = deviceId => items.some(item => isPending(item) && (!deviceId || item.deviceId === deviceId));

            function subscribe(listener) {
                listeners.add(listener);
                return () => listeners.delete(listener);
            }

            // Queue questions come one at a time and never on top of another dialog.
            function whenNoDialog() {
                return new Promise(resolve => {
                    if (!deps.root.querySelector('.vd-qc-modal-overlay')) { resolve(); return; }
                    const observer = new MutationObserver(() => {
                        if (deps.root.querySelector('.vd-qc-modal-overlay')) return;
                        observer.disconnect();
                        resolve();
                    });
                    observer.observe(deps.root, { childList: true });
                    lifecycle.signal.addEventListener('abort', () => observer.disconnect());
                });
            }

            function ask(question) {
                const answer = questions.then(async () => {
                    await whenNoDialog();
                    return disposed ? false : question();
                });
                questions = answer.catch(() => {});
                return answer;
            }

            // A batch for a device with nothing running starts a new run: earlier
            // successes go away, earlier errors stay listed but are no longer counted.
            function runFor(deviceId) {
                const run = runs.get(deviceId);
                if (run && !run.reported) return run;
                clearTimeout(timers.get(deviceId));
                timers.delete(deviceId);
                for (let index = items.length - 1; index >= 0; index -= 1) {
                    const item = items[index];
                    if (item.deviceId === deviceId && !isPending(item) && item.state !== 'error') items.splice(index, 1);
                }
                const next = { id: ++nextRunId, reported: false };
                runs.set(deviceId, next);
                return next;
            }

            function push(batch, name, extra) {
                const run = runFor(batch.deviceId);
                items.push(Object.assign({
                    id: ++nextItemId, run: run.id, deviceId: batch.deviceId, deviceName: batch.deviceName,
                    root: batch.root, path: batch.path, name, file: null, size: null,
                    overwrite: false, state: 'waiting', progress: 0, error: '', xhr: null
                }, extra));
                revision += 1;
            }

            // batch: { deviceId, deviceName, root, path, folderLabel, files, folders,
            // entries (listing of the target folder), ignoreCase, maxBytes }.
            async function add(batch) {
                if (disposed) return;
                const fold = name => batch.ignoreCase ? String(name).toLowerCase() : String(name);
                const listed = new Map((batch.entries || []).map(entry => [fold(entry.name), entry]));
                const accepted = [];
                const conflicts = new Set();
                const refused = (name, message, size) => push(batch, name, { state: 'error', error: message, size });
                (batch.folders || []).forEach(name => refused(name, t('desktop.qc_sftp_err_folder_upload'), null));
                for (const file of batch.files || []) {
                    const entry = listed.get(fold(file.name));
                    if (batch.maxBytes > 0 && file.size > batch.maxBytes) {
                        refused(file.name, t('desktop.qc_sftp_err_too_large_limit').replace('{{limit}}', () => deps.formatSize(batch.maxBytes)), file.size);
                    } else if (entry && entry.is_dir) {
                        refused(file.name, t('desktop.qc_sftp_err_is_directory'), file.size);
                    } else {
                        accepted.push(file);
                        if (entry) conflicts.add(file);
                    }
                }
                emit({ type: 'change' });

                let choice = true;
                if (conflicts.size) {
                    const names = accepted.filter(file => conflicts.has(file)).map(file => file.name);
                    const options = {
                        okLabel: t('desktop.qc_sftp_overwrite_all'), okIcon: 'upload', keepOnSessionSwitch: true,
                        list: {
                            names: names.slice(0, NAMES_SHOWN),
                            more: names.length > NAMES_SHOWN ? t('desktop.qc_sftp_overwrite_more').replace('{{count}}', String(names.length - NAMES_SHOWN)) : ''
                        }
                    };
                    if (conflicts.size < accepted.length) options.extra = { label: t('desktop.qc_sftp_overwrite_new_only'), icon: 'plus' };
                    const message = t('desktop.qc_sftp_overwrite_message').replace('{{folder}}', () => batch.folderLabel);
                    choice = await ask(() => deps.confirm(t('desktop.qc_sftp_overwrite_title'), message, options));
                    if (disposed) return;
                    // The refused files are all that is left of this batch.
                    if (!choice) { settle(batch.deviceId); return; }
                }
                for (const file of accepted) {
                    const conflict = conflicts.has(file);
                    push(batch, file.name, conflict && choice === 'extra'
                        ? { state: 'skipped', size: file.size }
                        : { file, size: file.size, overwrite: conflict });
                }
                emit({ type: 'change' });
                pump();
                settle(batch.deviceId);
            }

            function pump() {
                if (active || disposed) return;
                const item = items.find(candidate => candidate.state === 'waiting');
                if (item) send(item);
            }

            function send(item) {
                active = item;
                item.state = 'uploading';
                item.progress = 0;
                const form = new FormData();
                form.append('device_id', item.deviceId);
                form.append('remote_path', joinSFTPPath(item.path, item.name));
                form.append('root', item.root);
                form.append('overwrite', item.overwrite ? 'true' : 'false');
                form.append('file', item.file);
                const url = UPLOAD_URL + '?device_id=' + encodeURIComponent(item.deviceId);
                const xhr = new XMLHttpRequest();
                item.xhr = xhr;
                const current = () => item.xhr === xhr && active === item;
                const allSent = () => {
                    if (!current() || item.state !== 'uploading') return;
                    item.state = 'finishing';
                    item.progress = 1;
                    emit({ type: 'item', item });
                };
                xhr.upload.addEventListener('progress', event => {
                    if (!current() || item.state !== 'uploading' || !event.lengthComputable || !event.total) return;
                    if (event.loaded >= event.total) { allSent(); return; }
                    item.progress = event.loaded / event.total;
                    emit({ type: 'item', item });
                });
                xhr.upload.addEventListener('load', allSent);
                xhr.addEventListener('load', () => { if (current()) answered(item, xhr, url); });
                xhr.addEventListener('error', () => { if (current()) finish(item, 'error', t('desktop.qc_sftp_err_network')); });
                xhr.addEventListener('abort', () => { if (current()) finish(item, 'cancelled'); });
                xhr.open('POST', url);
                xhr.send(form);
                emit({ type: 'item', item });
            }

            function answered(item, xhr, url) {
                if (xhr.status >= 200 && xhr.status < 300) { finish(item, 'done'); return; }
                // XHR does not pass through the fetch wrapper that sends a lost session to the login.
                window.AuraAuth?.handleFetchAuthResponse?.(url, { status: xhr.status });
                let body = {};
                try { body = JSON.parse(xhr.responseText) || {}; } catch (_) { /* not JSON, e.g. a proxy page */ }
                if (xhr.status === 413 && !body.code) body = { code: 'upload_too_large' };
                if (body.code === 'destination_exists' && !item.overwrite) { askReplace(item); return; }
                finish(item, 'error', QuickConnectFiles.messageFor({
                    status: xhr.status, body, retryAfter: xhr.getResponseHeader('Retry-After'), message: 'HTTP ' + xhr.status
                }, t));
            }

            // The server found a file the listing did not show: ask for this one.
            async function askReplace(item) {
                item.state = 'asking';
                item.xhr = null;
                emit({ type: 'item', item });
                const replace = await ask(() => item.state !== 'asking' ? false : deps.confirm(
                    t('desktop.qc_sftp_replace_title'),
                    t('desktop.qc_sftp_replace_message').replace('{{name}}', () => item.name),
                    { okLabel: t('desktop.qc_sftp_replace_confirm'), okIcon: 'upload', keepOnSessionSwitch: true }
                ));
                if (disposed || item.state !== 'asking') return;
                if (!replace) { finish(item, 'skipped'); return; }
                item.overwrite = true;
                send(item);
            }

            function finish(item, state, error) {
                item.state = state;
                item.error = error || '';
                item.xhr = null;
                item.file = null;
                if (active === item) active = null;
                emit({ type: 'item', item });
                folderSettled(item);
                settle(item.deviceId);
                pump();
            }

            function folderSettled(item) {
                const more = items.some(other => isPending(other) && other.deviceId === item.deviceId && other.root === item.root && other.path === item.path);
                if (!more) emit({ type: 'folder', deviceId: item.deviceId, root: item.root, path: item.path });
            }

            // Reports the run of a device once nothing of it is left to do.
            function settle(deviceId) {
                const run = runs.get(deviceId);
                if (!run || run.reported || busy(deviceId)) return;
                const all = deviceItems(deviceId);
                const counted = all.filter(item => item.run === run.id);
                if (!counted.length) return;
                run.reported = true;
                emit({
                    type: 'run', deviceId, deviceName: counted[0].deviceName, total: counted.length,
                    done: counted.filter(item => item.state === 'done').length,
                    failed: counted.filter(item => item.state === 'error').map(item => item.name)
                });
                if (all.some(item => item.state === 'error')) return;
                timers.set(deviceId, setTimeout(() => dismiss(deviceId), AUTO_CLOSE_MS));
            }

            function dismiss(deviceId) {
                if (busy(deviceId)) return;
                clearTimeout(timers.get(deviceId));
                timers.delete(deviceId);
                for (let index = items.length - 1; index >= 0; index -= 1) {
                    if (items[index].deviceId === deviceId) items.splice(index, 1);
                }
                runs.delete(deviceId);
                emit({ type: 'change' });
            }

            function cancel(id) {
                const item = items.find(candidate => candidate.id === id);
                if (!item || !isPending(item)) return;
                const xhr = item.xhr;
                // finish() clears item.xhr first, so the abort event finds nothing to do.
                finish(item, 'cancelled');
                if (xhr) xhr.abort();
            }

            function cancelAll(deviceId) {
                const pending = items.filter(item => isPending(item) && (!deviceId || item.deviceId === deviceId));
                // The waiting ones first, so that ending the active one does not start them.
                pending.filter(item => item !== active).forEach(item => {
                    item.state = 'cancelled';
                    item.file = null;
                    emit({ type: 'item', item });
                });
                pending.filter(item => item !== active).forEach(folderSettled);
                if (active && pending.includes(active)) cancel(active.id);
                else [...new Set(pending.map(item => item.deviceId))].forEach(settle);
            }

            function dispose() {
                if (disposed) return;
                disposed = true;
                lifecycle.abort();
                timers.forEach(timer => clearTimeout(timer));
                timers.clear();
                listeners.clear();
                const xhr = active && active.xhr;
                active = null;
                items.length = 0;
                if (xhr) xhr.abort();
            }

            // Asks before the window closes, the user logs out or the browser tab
            // goes away while files are still on their way.
            function guardWindow(windowId) {
                const win = typeof state !== 'undefined' && state.windows ? state.windows.get(windowId) : null;
                if (win) {
                    win.beforeClose = async () => {
                        if (!busy()) return true;
                        // A minimised window would hide the question.
                        if (typeof focusWindow === 'function') focusWindow(windowId);
                        const ok = await deps.confirm(t('desktop.qc_sftp_close_title'), t('desktop.qc_sftp_close_message'),
                            { okLabel: t('desktop.qc_sftp_close_confirm'), okIcon: 'x', keepOnSessionSwitch: true });
                        if (ok) cancelAll();
                        return !!ok;
                    };
                }
                // Logout refuses a window that has a close guard but no session action.
                if (typeof registerWindowSessionAction === 'function') {
                    registerWindowSessionAction(windowId, {
                        inspect: () => ({ dirty: busy(), revision, label: t('desktop.qc_sftp_uploads_title') }),
                        decide: async () => await modalDialog({ title: t('desktop.qc_sftp_close_title'), message: t('desktop.qc_sftp_logout_message'), confirmOnly: true }) ? 'keep' : 'cancel',
                        save: async saved => ({ revision: saved })
                    });
                }
                window.addEventListener('beforeunload', event => {
                    if (!busy()) return;
                    event.preventDefault();
                    event.returnValue = '';
                }, { signal: lifecycle.signal });
            }

            function stateText(item) {
                if (item.state === 'uploading') return Math.min(99, Math.floor(item.progress * 100)) + ' %';
                if (item.state === 'asking') return t('desktop.qc_sftp_upload_waiting');
                if (item.state === 'error') return '';
                return t('desktop.qc_sftp_upload_' + item.state);
            }

            function createRow(item) {
                const row = document.createElement('li');
                row.className = 'vd-qc-upload';
                row.innerHTML = `<bdi class="vd-qc-upload-name"></bdi>
                    <span class="vd-qc-upload-size"></span>
                    <span class="vd-qc-upload-state"></span>
                    <button class="vd-qc-btn vd-qc-btn-sm vd-qc-icon-only vd-qc-upload-cancel" type="button">${iconMarkup('x', 'X', 'vd-qc-btn-icon', 14)}</button>
                    <div class="vd-qc-upload-bar" role="progressbar" aria-valuemin="0" aria-valuemax="100"><span></span></div>
                    <div class="vd-qc-upload-error"></div>`;
                const name = row.querySelector('.vd-qc-upload-name');
                name.textContent = item.name;
                name.title = item.name;
                row.querySelector('.vd-qc-upload-size').textContent = item.size === null ? '' : deps.formatSize(item.size);
                const button = row.querySelector('button');
                const label = t('desktop.qc_sftp_upload_cancel_item').replace('{{name}}', () => item.name);
                button.title = label;
                button.setAttribute('aria-label', label);
                button.addEventListener('click', () => cancel(item.id));
                row.querySelector('.vd-qc-upload-bar').setAttribute('aria-label', item.name);
                return row;
            }

            function updateRow(row, item) {
                const pending = isPending(item);
                row.dataset.state = item.state;
                row.querySelector('.vd-qc-upload-state').textContent = stateText(item);
                const button = row.querySelector('button');
                // Keeps the column, so that names do not jump when a file is done.
                button.style.visibility = pending ? '' : 'hidden';
                button.disabled = !pending;
                const bar = row.querySelector('.vd-qc-upload-bar');
                bar.hidden = item.state === 'error';
                const percent = item.state === 'done' ? 100 : Math.floor(item.progress * 100);
                bar.setAttribute('aria-valuenow', String(percent));
                bar.firstElementChild.style.width = percent + '%';
                const error = row.querySelector('.vd-qc-upload-error');
                error.hidden = item.state !== 'error';
                error.textContent = item.error;
            }

            // Fills container (empty, hidden while there is nothing to show) with the
            // strip of one device. Returns { dispose }.
            function mountStrip(container, deviceId) {
                const cancelAllLabel = t('desktop.qc_sftp_upload_cancel_all');
                const dismissLabel = t('desktop.qc_sftp_upload_dismiss');
                container.hidden = true;
                container.innerHTML = `<div class="vd-qc-uploads-head">
                        <span class="vd-qc-uploads-title">${esc(t('desktop.qc_sftp_uploads_title'))}</span>
                        <span class="vd-qc-uploads-count"></span>
                        <button class="vd-qc-btn vd-qc-btn-sm" type="button" data-uploads-cancel>${esc(cancelAllLabel)}</button>
                        <button class="vd-qc-btn vd-qc-btn-sm vd-qc-icon-only" type="button" data-uploads-dismiss title="${esc(dismissLabel)}" aria-label="${esc(dismissLabel)}">${iconMarkup('x', 'X', 'vd-qc-btn-icon', 14)}</button>
                    </div>
                    <ul class="vd-qc-uploads-list"></ul>
                    <div class="vd-qc-sr" role="status"></div>`;
                const count = container.querySelector('.vd-qc-uploads-count');
                const list = container.querySelector('.vd-qc-uploads-list');
                const cancelButton = container.querySelector('[data-uploads-cancel]');
                const dismissButton = container.querySelector('[data-uploads-dismiss]');
                const live = container.querySelector('[role="status"]');
                const rows = new Map();
                cancelButton.addEventListener('click', () => cancelAll(deviceId));
                dismissButton.addEventListener('click', () => dismiss(deviceId));

                function head() {
                    const all = deviceItems(deviceId);
                    const run = runs.get(deviceId);
                    const counted = run ? all.filter(item => item.run === run.id) : [];
                    const pending = all.some(isPending);
                    count.textContent = counted.length ? t('desktop.qc_sftp_uploads_progress')
                        .replace('{{done}}', String(counted.filter(item => item.state === 'done').length))
                        .replace('{{total}}', String(counted.length)) : '';
                    cancelButton.hidden = !pending;
                    dismissButton.hidden = pending;
                }

                // Scrolls the list only; scrollIntoView would move the desktop as well.
                function reveal(row) {
                    const box = list.getBoundingClientRect();
                    const rect = row.getBoundingClientRect();
                    if (rect.top < box.top) list.scrollTop -= box.top - rect.top;
                    else if (rect.bottom > box.bottom) list.scrollTop += rect.bottom - box.bottom;
                }

                function render() {
                    const all = deviceItems(deviceId);
                    container.hidden = !all.length;
                    rows.forEach((row, id) => {
                        if (all.some(item => item.id === id)) return;
                        row.remove();
                        rows.delete(id);
                    });
                    all.forEach(item => {
                        let row = rows.get(item.id);
                        if (!row) {
                            row = createRow(item);
                            rows.set(item.id, row);
                            list.appendChild(row);
                        }
                        updateRow(row, item);
                    });
                    head();
                }

                const unsubscribe = subscribe(event => {
                    if (event.type === 'folder') return;
                    if (event.type === 'run') {
                        if (event.deviceId === deviceId) live.textContent = resultText(t, event);
                        return;
                    }
                    if (event.type === 'item') {
                        if (event.item.deviceId !== deviceId) return;
                        const row = rows.get(event.item.id);
                        if (row) {
                            updateRow(row, event.item);
                            head();
                            if (event.item.state === 'uploading' && event.item.progress === 0) reveal(row);
                            return;
                        }
                    }
                    render();
                });
                render();
                return { dispose: unsubscribe };
            }

            return { add, busy, subscribe, mountStrip, guardWindow, cancel, cancelAll, dismiss, dispose };
        }

        // The one sentence about a finished run, for the live region and the notice.
        function resultText(t, run) {
            const text = t('desktop.qc_sftp_upload_result')
                .replace('{{device}}', () => String(run.deviceName || ''))
                .replace('{{done}}', String(run.done))
                .replace('{{total}}', String(run.total));
            if (!run.failed.length) return text;
            const names = shortNames(t, run.failed);
            return text + ' ' + t('desktop.qc_sftp_upload_result_failed').replace('{{names}}', () => names);
        }

        return { create, resultText };
    })();
