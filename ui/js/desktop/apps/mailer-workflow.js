// Mailer workflow: local search, list controls, layout, shortcuts and snooze.
//
// The module loads before mailer.js and receives the shell's own
// capability-checked actions as dependencies. It never renders the window and
// owns no lifecycle: all state lives on the shell's instance object. Keeping
// these helpers here keeps mailer.js inside the Desktop JS line budget.
(function () {
    'use strict';

    function create(deps) {
        const {
            t, esc, clamp, savePrefs, localPrefs, localDateTime,
            openCompose, runOneAction, openThread, selectedReadOnly,
            showError, setStatus, refreshCurrent, iconSVG, loadCurrent, paintList, selectedHasCapability, hasMutableSelection
        } = deps;

        const fieldKeys = { sender: 'from', recipient: 'filter_recipient', subject: 'subject', since: 'filter_since', through: 'filter_through' };
        const quickKeys = { unread: 'unread', starred: 'starred', has_attachments: 'has_attachments' };
        const capabilities = {
            archive: 'archive', junk: 'junk', trash: 'trash', restore: 'restore', delete: 'delete',
            mark_read: 'read_state', mark_unread: 'read_state', star: 'star', unstar: 'star',
            move: 'move', label_add: 'labels_write', label_remove: 'labels_write', snooze: 'read', unsnooze: 'read'
        };

        function searchPanel(inst) {
            const label = key => esc(t(inst.ctx, key));
            const fields = Object.entries(fieldKeys).map(([field, key]) => {
                const date = field === 'since' || field === 'through';
                const type = date ? 'type="date" min="1678-01-01" max="2261-12-31"' : 'type="text" maxlength="240"';
                return `<label>${label(key)}<input ${type} name="${field}" autocomplete="off"></label>`;
            });
            return `<form class="vd-mailer-filters" data-filter-form aria-label="${label('filter_title')}" hidden>
                <div class="vd-mailer-filter-fields">${fields.join('')}</div>
                <div class="vd-mailer-filter-controls"><span>${label('local_search_notice')}</span>
                <button type="button" class="vd-mailer-button" data-reset-filters>${label('filter_reset')}</button>
                <button type="button" class="vd-mailer-button" data-close-filters>${label('cancel')}</button>
                <button type="submit" class="vd-mailer-button vd-mailer-primary">${label('search')}</button></div>
            </form>`;
        }

        function listToolbar(inst) {
            const label = key => esc(t(inst.ctx, key));
            const control = (attribute, title, icon) => `<button type="button" ${attribute} title="${title}" aria-label="${title}">${iconSVG(icon)}</button>`;
            const quick = Object.entries(quickKeys).map(([field, key]) =>
                control(`data-quick-filter="${field}" aria-pressed="false"`, label(key), { unread: 'unread', starred: 'star', has_attachments: 'attach' }[field]));
            const actions = ['mark_read', 'mark_unread', 'star', 'unstar', 'archive', 'junk', 'trash', 'restore', 'snooze', 'unsnooze', 'delete'];
            const bulk = actions.map(action => control(`data-action="${action}"`, label(action), { mark_read: 'read', mark_unread: 'unread' }[action] || action));
            return `<div class="vd-mailer-list-toolbar">
                <div class="vd-mailer-list-actions vd-mailer-tools">
                    <label class="vd-mailer-select-all"><input type="checkbox" data-select-all aria-label="${label('select_all')}" title="${label('select_all')}" disabled><span data-selection-count aria-live="polite"></span></label>
                    <div class="vd-mailer-quick" data-quick-tools>${quick.join('')}
                        <select data-sort aria-label="${label('sort_date')}"><option value="newest">${label('sort_newest')}</option><option value="oldest">${label('sort_oldest')}</option></select>
                    </div>
                    ${control('data-density-toggle aria-pressed="false"', esc(densityLabel(inst)), 'density')}
                </div>
                <div class="vd-mailer-filter-tags" data-filter-tags hidden></div>
                <div class="vd-mailer-list-actions" data-bulk-tools hidden>${bulk.join('')}
                    <select data-move-folder aria-label="${label('move_to')}"></select>
                    <select data-label-select aria-label="${label('add_label')}"></select>
                </div>
            </div>`;
        }

        // Calculate local midnights separately so short and long DST days
        // include every message on the last selected calendar day.
        function dayBoundary(value, nextDay) {
            const [year, month, day] = value.split('-').map(Number);
            return new Date(year, month - 1, day + (nextDay ? 1 : 0)).toISOString();
        }

        function localParams(inst) {
            const params = {};
            for (const [field, value] of Object.entries(inst.filters)) {
                if (field === 'since') params.since = dayBoundary(value, false);
                else if (field === 'through') params.before = dayBoundary(value, true);
                else params[field] = value;
            }
            if (inst.oldestFirst) params.sort = 'oldest';
            return params;
        }

        function toggleFilters(inst, open) {
            const form = inst.host.querySelector('[data-filter-form]');
            const toggle = inst.host.querySelector('[data-toggle-filters]');
            form.hidden = !open;
            toggle.setAttribute('aria-expanded', String(open));
            if (open) {
                for (const field of Object.keys(fieldKeys)) form.elements[field].value = inst.filters[field] || '';
                form.elements.through.setCustomValidity('');
                form.elements.sender.focus();
            } else if (form.contains(document.activeElement)) toggle.focus();
        }

        function applyFilters(inst, form) {
            const { since, through } = form.elements;
            if (since.value && through.value && through.value < since.value) {
                through.setCustomValidity(t(inst.ctx, 'filter_range_error'));
                through.reportValidity();
                return;
            }
            for (const field of Object.keys(fieldKeys)) {
                const value = form.elements[field].value.trim();
                if (value) inst.filters[field] = value;
                else delete inst.filters[field];
            }
            toggleFilters(inst, false);
            loadCurrent(inst);
        }

        function filterClick(inst, event) {
            const button = event.target.closest('button');
            if (!button) return false;
            const data = button.dataset;
            if ('toggleFilters' in data || 'closeFilters' in data) {
                toggleFilters(inst, 'toggleFilters' in data && inst.host.querySelector('[data-filter-form]').hidden);
            } else if ('resetFilters' in data || 'clearSearch' in data) {
                inst.filters = {};
                inst.oldestFirst = false;
                toggleFilters(inst, false);
                if ('clearSearch' in data) {
                    inst.query = '';
                    inst.remoteSearch = false;
                    const search = inst.host.querySelector('[data-search]');
                    search.value = '';
                    search.focus();
                }
                loadCurrent(inst);
            } else if (data.quickFilter || data.dropFilter) {
                const field = data.quickFilter || data.dropFilter;
                if (inst.filters[field]) delete inst.filters[field];
                else if (Object.hasOwn(quickKeys, field)) inst.filters[field] = true;
                if (data.dropFilter) inst.host.querySelector('[data-toggle-filters]').focus();
                loadCurrent(inst);
            } else return false;
            return true;
        }

        function syncFilters(inst) {
            const host = inst.host;
            const special = ['drafts', 'outbox'].includes(inst.view);
            const enabled = !special && !inst.remoteSearch;
            const filters = Object.keys(inst.filters);
            host.querySelector('[data-search]').disabled = special;
            host.querySelector('[data-clear-search]').hidden = special || !(inst.query || filters.length || inst.oldestFirst);
            const toggle = host.querySelector('[data-toggle-filters]');
            toggle.disabled = !enabled;
            toggle.classList.toggle('is-filtered', enabled && !!filters.length);
            if (!enabled) toggleFilters(inst, false);
            host.querySelector('.vd-mailer-list-toolbar').hidden = special;
            host.querySelector('[data-quick-tools]').hidden = !enabled || !!inst.selected.size;
            host.querySelector('[data-sort]').value = inst.oldestFirst ? 'oldest' : 'newest';
            for (const button of host.querySelectorAll('[data-quick-filter]')) {
                const key = button.dataset.quickFilter;
                const fixed = inst.view === key;
                button.disabled = fixed;
                button.setAttribute('aria-pressed', String(fixed || !!inst.filters[key]));
            }
            const tags = host.querySelector('[data-filter-tags]');
            const fields = filters.filter(key => Object.hasOwn(fieldKeys, key));
            tags.hidden = !enabled || !fields.length;
            const markup = fields.map(key => {
                const text = esc(t(inst.ctx, fieldKeys[key]) + ' · ' + inst.filters[key]);
                return `<button type="button" data-drop-filter="${key}" title="${text}" aria-label="${esc(t(inst.ctx, 'filter_remove', { filter: t(inst.ctx, fieldKeys[key]) }))}"><span>${text}</span> ×</button>`;
            }).join('');
            if (inst.filterTags !== markup) { tags.innerHTML = markup; inst.filterTags = markup; }
        }

        function updateSelection(inst) {
            const { host, selected, threads } = inst;
            const selectAll = host.querySelector('[data-select-all]');
            selectAll.disabled = inst.state.readonly || !threads.length || !!inst.bulkBusy;
            selectAll.checked = threads.length > 0 && selected.size === threads.length;
            selectAll.indeterminate = selected.size > 0 && !selectAll.checked;
            host.querySelector('[data-selection-count]').textContent = selected.size ? t(inst.ctx, 'selected_count', { count: selected.size }) : '';
            host.querySelector('[data-bulk-tools]').hidden = !selected.size;
            host.querySelector('[data-quick-tools]').hidden = !!selected.size || inst.remoteSearch;
            host.querySelectorAll('[data-bulk-tools] [data-action]').forEach(button => {
                const capability = capabilities[button.dataset.action];
                if (button.dataset.action === 'unsnooze') button.hidden = inst.view !== 'snoozed';
                button.disabled = !!inst.bulkBusy || (capability ? !selectedHasCapability(inst, capability) : !hasMutableSelection(inst));
            });
            const accounts = new Set(threads.filter(row => selected.has(row.id)).map(row => row.account_id));
            const move = host.querySelector('[data-move-folder]');
            const label = host.querySelector('[data-label-select]');
            const account = accounts.size === 1 ? [...accounts][0] : '';
            for (const option of move.options) option.hidden = !!option.value && option.dataset.accountId !== account;
            move.disabled = !!inst.bulkBusy || !account || !selectedHasCapability(inst, 'move');
            label.hidden = !inst.accountId || label.options.length < 2;
            label.disabled = !!inst.bulkBusy || label.hidden || !selectedHasCapability(inst, 'labels_write');
            move.value = label.value = '';
        }

        function toggleSelection(inst, id, range) {
            if (inst.state.readonly || inst.bulkBusy) return;
            const end = inst.threads.findIndex(item => item.id === id);
            if (end < 0) return;
            const start = range ? inst.threads.findIndex(item => item.id === inst.selectionAnchor) : -1;
            const select = !inst.selected.has(id);
            const items = start < 0 ? [inst.threads[end]] : inst.threads.slice(Math.min(start, end), Math.max(start, end) + 1);
            for (const item of items) {
                if (select) inst.selected.add(item.id);
                else inst.selected.delete(item.id);
            }
            inst.selectionAnchor = id;
            paintList(inst);
        }

        function startResize(inst, event, which) {
            if (event.button !== 0) return;
            event.preventDefault();
            const workspace = inst.host.querySelector('[data-mailer-workspace]');
            const computed = getComputedStyle(workspace);
            const vars = {
                side: parseInt(computed.getPropertyValue('--mail-side-w')) || 230,
                list: parseInt(computed.getPropertyValue('--mail-list-w')) || 360
            };
            inst.resizeState = { pointerId: event.pointerId, which, startX: event.clientX, original: vars[which], handle: event.currentTarget };
            event.currentTarget.setPointerCapture(event.pointerId);
            const move = current => {
                if (!inst.resizeState || current.pointerId !== inst.resizeState.pointerId) return;
                const delta = current.clientX - inst.resizeState.startX;
                const next = clamp(inst.resizeState.original + delta, which === 'side' ? 170 : 260, which === 'side' ? 340 : 600);
                workspace.style.setProperty(which === 'side' ? '--mail-side-w' : '--mail-list-w', next + 'px');
            };
            const end = current => {
                if (!inst.resizeState || current.pointerId !== inst.resizeState.pointerId) return;
                const endValue = parseInt(getComputedStyle(workspace).getPropertyValue(which === 'side' ? '--mail-side-w' : '--mail-list-w'));
                savePrefs(Object.assign(localPrefs(), { [which]: endValue }));
                document.removeEventListener('pointermove', move); document.removeEventListener('pointerup', end); inst.resizeState = null;
            };
            document.addEventListener('pointermove', move); document.addEventListener('pointerup', end);
        }

        function resizeKeyboard(inst, which, delta) {
            const workspace = inst.host.querySelector('[data-mailer-workspace]');
            const key = which === 'side' ? 'side' : 'list';
            const prop = key === 'side' ? '--mail-side-w' : '--mail-list-w';
            const current = parseInt(getComputedStyle(workspace).getPropertyValue(prop)) || (key === 'side' ? 230 : 360);
            const next = clamp(current + delta, key === 'side' ? 170 : 260, key === 'side' ? 340 : 600);
            workspace.style.setProperty(prop, next + 'px');
            savePrefs(Object.assign(localPrefs(), { [key]: next }));
        }

        function restoreSizes(inst) {
            const prefs = localPrefs();
            const workspace = inst.host.querySelector('[data-mailer-workspace]');
            if (prefs.side) workspace.style.setProperty('--mail-side-w', clamp(prefs.side, 170, 340) + 'px');
            if (prefs.list) workspace.style.setProperty('--mail-list-w', clamp(prefs.list, 260, 600) + 'px');
        }

        // List density is a per-desktop preference, not a server setting. The
        // compact view only tightens spacing; it never drops message metadata.
        function densityLabel(inst) {
            return t(inst.ctx, 'density_toggle', { mode: t(inst.ctx, inst.density === 'compact' ? 'density_comfortable' : 'density_compact') });
        }

        function syncDensity(inst) {
            inst.mailerRoot.dataset.density = inst.density;
            const button = inst.host.querySelector('[data-density-toggle]');
            if (!button) return;
            const label = densityLabel(inst);
            button.setAttribute('aria-pressed', String(inst.density === 'compact'));
            button.title = label;
            button.setAttribute('aria-label', label);
        }

        function toggleDensity(inst) {
            inst.density = inst.density === 'compact' ? 'comfortable' : 'compact';
            savePrefs(Object.assign(localPrefs(), { density: inst.density }));
            syncDensity(inst);
        }

        function setBusy(inst, busy) {
            const workspace = inst.host.querySelector('[data-mailer-workspace]');
            if (workspace) workspace.setAttribute('aria-busy', String(!!busy));
            const refresh = inst.host.querySelector('[data-refresh]');
            if (refresh) {
                refresh.setAttribute('aria-busy', String(!!busy));
                refresh.disabled = !!busy;
            }
        }

        // Keyboard shortcuts only act outside text inputs, selects, settings and
        // the composer. Every action reuses the existing capability checks, so a
        // read-only account can never be changed by a stray keypress.
        function shortcutRows(inst) {
            const root = inst.host.querySelector('[data-thread-list]');
            if (!root || !root.offsetParent) return [];
            return Array.from(root.querySelectorAll('[data-thread-id]'));
        }

        function shortcutRow(inst) {
            const rows = shortcutRows(inst);
            if (!rows.length) return null;
            const active = rows.indexOf(document.activeElement);
            return active >= 0 ? rows[active] : rows[clamp(inst.keyboardIndex, 0, rows.length - 1)] || null;
        }

        function moveListCursor(inst, delta) {
            const rows = shortcutRows(inst);
            if (!rows.length) return false;
            const active = rows.indexOf(document.activeElement);
            const next = active < 0 ? (delta > 0 ? 0 : rows.length - 1) : clamp(active + delta, 0, rows.length - 1);
            rows[next].focus();
            inst.keyboardIndex = next;
            return true;
        }

        function shortcutKey(inst, event) {
            if (event.ctrlKey || event.metaKey || event.altKey || event.isComposing || !inst.state) return;
            if (!inst.host.querySelector('[data-shortcuts]').hidden) return;
            if (event.target.closest('input, textarea, select, [contenteditable="true"], button, a, [data-settings], .vd-mailer-compose')) return;
            const key = event.key;
            if (key === '?') { event.preventDefault(); openShortcuts(inst); return; }
            if (key === '/') {
                event.preventDefault();
                const search = inst.host.querySelector('[data-search]');
                if (!search.disabled) { search.focus(); search.select(); }
                return;
            }
            if (key === 'c') { event.preventDefault(); openCompose(inst); return; }
            if (key === 'j' || key === 'k' || key === 'ArrowDown' || key === 'ArrowUp') {
                if (!moveListCursor(inst, key === 'j' || key === 'ArrowDown' ? 1 : -1)) return;
                event.preventDefault();
                return;
            }
            if (['s', 'e', 'm', 'x', 'Enter'].includes(key)) {
                const row = shortcutRow(inst);
                if (!row) return;
                event.preventDefault();
                const threadId = row.dataset.threadId;
                if (key === 'Enter') { openThread(inst, threadId); return; }
                const item = inst.threads.find(entry => entry.id === threadId) || {};
                inst.pendingFocusThread = threadId;
                if (key === 'x') { toggleSelection(inst, threadId, false); return; }
                if (key === 'm') { runOneAction(inst, threadId, item.unread || item.unread_count ? 'mark_read' : 'mark_unread'); return; }
                runOneAction(inst, threadId, key === 's' ? (item.starred ? 'unstar' : 'star') : 'archive');
            }
        }

        function shortcutEscape(inst) {
            const host = inst.host;
            const shortcuts = host.querySelector('[data-shortcuts]');
            if (!shortcuts.hidden) { closeShortcuts(inst); return true; }
            if (host.querySelector('[data-snooze-time]')) { closeSnooze(inst); return true; }
            const settings = host.querySelector('[data-settings]');
            if (!settings.hidden) { settings.hidden = true; return true; }
            if (!host.querySelector('[data-filter-form]').hidden) { toggleFilters(inst, false); return true; }
            if (inst.selected.size && !inst.bulkBusy) {
                inst.selected.clear();
                inst.selectionAnchor = '';
                paintList(inst);
                return true;
            }
            const back = host.querySelector('[data-reader-back]');
            if (inst.activeThread && back && back.offsetParent) { back.click(); return true; }
            return false;
        }

        function shortcutsMarkup(inst) {
            const rows = [
                ['J / K', 'shortcuts_move'],
                ['Enter', 'shortcuts_open'],
                ['S', 'shortcuts_star'],
                ['M', 'shortcuts_read'],
                ['X', 'shortcuts_select'],
                ['⇧ + 🖱', 'shortcuts_range'],
                ['E', 'archive'],
                ['C', 'compose'],
                ['/', 'search'],
                ['?', 'shortcuts_title'],
                ['Esc', 'shortcuts_close'],
                ['Ctrl / ⌘ + F', 'search']
            ];
            return `<section class="vd-mailer-shortcuts-card" role="dialog" aria-modal="true" aria-label="${esc(t(inst.ctx, 'shortcuts_title'))}">
            <header class="vd-mailer-shortcuts-head"><h2>${esc(t(inst.ctx, 'shortcuts_title'))}</h2><button type="button" data-close-shortcuts aria-label="${esc(t(inst.ctx, 'close'))}">×</button></header>
            <p class="vd-mailer-shortcuts-hint">${esc(t(inst.ctx, 'shortcuts_hint'))}</p>
            <dl class="vd-mailer-shortcuts-list">${rows.map(([keys, label]) => `<dt><kbd>${esc(keys)}</kbd></dt><dd>${esc(t(inst.ctx, label))}</dd>`).join('')}</dl>
        </section>`;
        }

        function openShortcuts(inst) {
            const overlay = inst.host.querySelector('[data-shortcuts]');
            if (!overlay || !overlay.hidden) return;
            inst.shortcutReturnFocus = document.activeElement;
            overlay.innerHTML = shortcutsMarkup(inst);
            overlay.hidden = false;
            overlay.querySelector('[data-close-shortcuts]')?.focus();
        }

        function closeShortcuts(inst) {
            const overlay = inst.host.querySelector('[data-shortcuts]');
            if (!overlay || overlay.hidden) return;
            overlay.hidden = true;
            overlay.innerHTML = '';
            const previous = inst.shortcutReturnFocus;
            inst.shortcutReturnFocus = null;
            if (previous && previous.isConnected && typeof previous.focus === 'function') previous.focus();
        }

        // Presets are computed at click time, not when the dialog opens, so a
        // long-open dialog can never snooze a message into the past.
        function snoozePresetDate(kind) {
            const now = new Date();
            if (kind === 'later') return new Date(now.getTime() + 3 * 3600000);
            const date = new Date(now);
            date.setHours(9, 0, 0, 0);
            date.setDate(date.getDate() + (kind === 'week' ? 7 : 1));
            return date;
        }

        function openSnooze(inst) {
            if (inst.state.readonly || !inst.selected.size || selectedReadOnly(inst)) return;
            const until = new Date(Date.now() + 86400000);
            const presets = [
                ['later', 'snooze_preset_later'],
                ['tomorrow', 'snooze_preset_tomorrow'],
                ['week', 'snooze_preset_week']
            ];
            inst.host.querySelector('[data-status]').innerHTML = `<span class="vd-mailer-snooze-dialog" role="group" aria-label="${esc(t(inst.ctx, 'snooze'))}"><span class="vd-mailer-snooze-presets">${presets.map(([kind, key]) => `<button type="button" class="vd-mailer-button" data-snooze-preset="${kind}">${esc(t(inst.ctx, key))}</button>`).join('')}</span><label>${esc(t(inst.ctx, 'snooze_until'))}<input type="datetime-local" data-snooze-time value="${localDateTime(until)}"></label><button type="button" class="vd-mailer-button" data-snooze-submit>${esc(t(inst.ctx, 'snooze'))}</button><button type="button" class="vd-mailer-button" data-close-snooze>${esc(t(inst.ctx, 'cancel'))}</button></span>`;
            inst.host.querySelector('[data-snooze-time]').focus();
        }

        function closeSnooze(inst) { inst.host.querySelector('[data-status]').textContent = ''; }

        async function submitSnooze(inst, presetValue) {
            if (inst.snoozing) return;
            const until = presetValue || inst.host.querySelector('[data-snooze-time]')?.value;
            const target = new Date(until);
            if (!until || !(target > new Date())) {
                // Keep the picker open: an invalid time is a correction, not a
                // reason to throw away the whole dialog.
                const dialog = inst.host.querySelector('.vd-mailer-snooze-dialog');
                let notice = inst.host.querySelector('[data-snooze-error]');
                if (!notice && dialog) {
                    notice = document.createElement('span');
                    notice.className = 'vd-mailer-snooze-error';
                    notice.dataset.snoozeError = '';
                    notice.setAttribute('role', 'alert');
                    dialog.append(notice);
                }
                if (notice) notice.textContent = t(inst.ctx, 'snooze_future_required');
                return;
            }
            const ids = Array.from(inst.selected);
            inst.snoozing = true;
            try {
                for (const threadId of ids) {
                    const detail = await inst.api.thread(threadId);
                    for (const message of detail.messages || []) await inst.api.snooze(message.id, target.toISOString());
                }
                inst.selected.clear(); closeSnooze(inst); await refreshCurrent(inst, true);
                setStatus(inst, t(inst.ctx, 'snoozed'));
            } catch (error) { showError(inst, error); }
            finally { inst.snoozing = false; }
        }

        return {
            searchPanel, listToolbar, localParams, toggleFilters, applyFilters, filterClick, syncFilters, toggleSelection,
            startResize, resizeKeyboard, restoreSizes, updateSelection, capabilities,
            densityLabel, syncDensity, toggleDensity, setBusy,
            shortcutKey, shortcutEscape, openShortcuts, closeShortcuts,
            snoozePresetDate, openSnooze, closeSnooze, submitSnooze
        };
    }

    // File-only clipboard data goes through the same revisioned queue as
    // dropped files. Leave rich text and ordinary pastes to the editor.
    function bindComposer(inst, { listen, validAddress, editingLocked, addRecipient, renderRecipients, changed, trackUpload }) {
        const form = inst.host.querySelector('[data-compose-form]');
        const save = form.querySelector('[data-save-now]');
        save.setAttribute('aria-keyshortcuts', 'Control+S Meta+S');
        save.title = save.textContent + ' (Ctrl / ⌘ + S)';
        listen(inst, form, 'keydown', event => {
            if (!(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey || event.isComposing || event.key.toLowerCase() !== 's') return;
            event.preventDefault();
            if (!editingLocked(inst) && !event.repeat) save.click();
        }, true);
        listen(inst, form, 'keydown', event => {
            const input = event.target.closest('[data-recipient-input]');
            if (!input || event.isComposing || editingLocked(inst)) return;
            const field = input.dataset.recipientInput;
            if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
                event.preventDefault(); addRecipient(inst, field, input.value);
            } else if (event.key === 'Backspace' && !input.value && inst.recipients[field].length) {
                inst.recipients[field].pop(); renderRecipients(inst); changed(inst);
            } else if (event.key === 'ArrowDown') {
                const first = form.querySelector(`[data-suggestions="${field}"] button`);
                if (first) { event.preventDefault(); first.focus(); }
            }
        });
        listen(inst, form, 'paste', event => {
            const data = event.clipboardData;
            if (!data || editingLocked(inst)) return;
            const input = event.target.closest('[data-recipient-input]');
            if (input && !input.value.trim()) {
                const text = data.getData('text/plain');
                if (!/[;,\n<>]/.test(text)) return;
                const addresses = text.split(/[,;\r\n]+/).map(entry => entry.trim()).filter(Boolean)
                    .map(entry => entry.replace(/^[^<>@]*<([^<>]+)>$/, '$1'));
                // Accept the entire list or let the user edit the original input.
                if (!addresses.length || !addresses.every(validAddress)) return;
                event.preventDefault();
                addRecipient(inst, input.dataset.recipientInput, addresses);
                return;
            }
            if (!event.target.closest('[data-compose-body]') || !data.files.length ||
                data.types.includes('text/plain') || data.types.includes('text/html')) return;
            event.preventDefault();
            event.stopPropagation();
            trackUpload(inst, Array.from(data.files));
        }, true);
    }

    // One delegated listener per event type. The innermost matching element wins; a handler that
    // returns false passes the event on. Packages register here and never edit a shared click chain.
    function createHooks(host) {
        const rules = new Map();
        const dispatch = event => {
            const start = event.target.nodeType === 1 ? event.target : event.target.parentElement;
            // The composer owns its events, also when it is shown inside a conversation.
            if (!start || start.closest('[data-compose-form]')) return;
            for (let node = start; node; node = node.parentElement) {
                if (event.type === 'click' && node.getAttribute('aria-disabled') === 'true') { event.preventDefault(); return; }
                for (const rule of rules.get(event.type) || []) {
                    if (node.matches(rule.selector) && rule.handler(event, node) !== false) return;
                }
                if (node === host) return;
            }
        };
        function on(type, selector, handler) {
            if (!rules.has(type)) { rules.set(type, []); host.addEventListener(type, dispatch); }
            const rule = { selector, handler };
            rules.get(type).push(rule);
            return () => { const list = rules.get(type) || []; const at = list.indexOf(rule); if (at >= 0) list.splice(at, 1); };
        }
        function dispose() { for (const type of rules.keys()) host.removeEventListener(type, dispatch); rules.clear(); }
        return { on, dispose };
    }

    // invalidate() collects parts and paints them once in a microtask; now() paints in the same frame.
    function createPainters(inst) {
        const parts = new Map(), dirty = new Set();
        let queued = false;
        const run = name => {
            const paint = parts.get(name);
            if (!paint || inst.disposed || !inst.state) return;
            try { paint(inst); } catch (error) { setTimeout(() => { throw error; }); }
        };
        return {
            set(name, paint) { parts.set(name, paint); },
            now(name) { dirty.delete(name); run(name); },
            invalidate(...names) {
                names.forEach(name => dirty.add(name));
                if (queued) return;
                queued = true;
                queueMicrotask(() => { queued = false; const list = [...dirty]; dirty.clear(); list.forEach(run); });
            }
        };
    }

    const PREFS_KEY = 'aurago.desktop.mailer.prefs';
    const pick = (value, allowed, fallback) => allowed.includes(value) ? value : fallback;

    // Also read and written by email-export-runtime.js (accountId), so every write merges.
    function storedPrefs() {
        try { const value = JSON.parse(localStorage.getItem(PREFS_KEY) || '{}'); return value && typeof value === 'object' ? value : {}; }
        catch (_) { return {}; }
    }

    const within = (value, fallback, min, max) => Math.min(max, Math.max(min, Number(value) || fallback));

    function readPrefs() {
        const old = storedPrefs();
        return {
            accountId: String(old.accountId || ''),
            view: pick(old.view, ['inbox', 'all', 'starred', 'snoozed', 'drafts', 'outbox'], 'inbox'),
            unreadOnly: old.view === 'unread', // the old view became a filter pill
            side: within(old.side, 236, 200, 320),
            list: within(old.list, 404, 320, 600),
            density: pick(old.density, ['comfortable', 'compact'], 'comfortable'),
            rail: pick(old.rail, ['full', 'icons'], 'full'),
            after: pick(old.after, ['next', 'list'], 'next'),
            markRead: pick(old.markRead, ['now', '3s', 'manual'], 'now'),
            groups: old.groups && typeof old.groups === 'object' ? old.groups : {}   // account id -> true when collapsed
        };
    }

    function writePrefs(inst, patch) {
        Object.assign(inst.prefs, patch);
        try { localStorage.setItem(PREFS_KEY, JSON.stringify(Object.assign(storedPrefs(), patch))); } catch (_) {}
    }

    window.MailerWorkflow = { create };
    Object.assign(window.MailerWorkflow, { createHooks, createPainters, readPrefs, writePrefs });
    window.MailerWorkflow.bindComposer = bindComposer;
})();
