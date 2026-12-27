// Mailer actions: one table for hover buttons, selection bar, menus, palette, reader, swipe and
// keys, so names, permissions and reasons cannot drift apart. Also the queue's view callbacks.
(function () {
    'use strict';

    const LANES = 4;

    // icon: MailerIcons name. desk: name in the desktop's context menu icon set.
    const entry = (label, icon, desk, key, capability) => Object.freeze({ label, icon, desk, key, capability });
    const TABLE = Object.freeze({
        archive: entry('archive', 'archive', 'archive', 'E', 'archive'),
        restore: entry('restore', 'restore', 'undo', '', 'restore'),
        trash: entry('action_trash', 'trash', 'trash', 'Del', 'trash'),
        delete: entry('action_delete', 'deleteForever', 'trash', '', 'delete'),
        junk: entry('junk', 'junk', 'shield', '!', 'junk'),
        snooze: entry('snooze', 'snooze', 'clock', 'B', 'read'),
        unsnooze: entry('unsnooze', 'unsnooze', 'clock', '', 'read'),
        move: entry('move_to', 'move', 'folder', 'V', 'move'),
        label_add: entry('add_label', 'label', 'bookmark', 'L', 'labels_write'),
        label_remove: entry('remove_label', 'label', 'bookmark', 'L', 'labels_write'),
        mark_read: entry('mark_read', 'read', 'mail', 'M', 'read_state'),
        mark_unread: entry('mark_unread', 'unread', 'mail', 'M', 'read_state'),
        star: entry('star', 'star', 'star', 'S', 'star'),
        unstar: entry('unstar', 'unstar', 'star', 'S', 'star')
    });
    const GROUPS = [['archive', 'restore', 'trash', 'delete', 'junk'], ['snooze', 'unsnooze', 'move', 'label_add', 'label_remove'], ['mark_read', 'mark_unread', 'star', 'unstar']];

    const OPPOSITE = { star: 'unstar', unstar: 'star', mark_read: 'mark_unread', mark_unread: 'mark_read', label_add: 'label_remove', label_remove: 'label_add' };
    const FIELD = { star: 'starred', unstar: 'starred', mark_read: 'unread', mark_unread: 'unread' };
    const TARGET = { star: true, unstar: false, mark_read: false, mark_unread: true };
    const HANDLED = new Set(['archive', 'trash', 'junk', 'move', 'snooze', 'delete']);    // counted as "done today"
    const SINGLE_ACCOUNT = new Set(['move', 'label_add', 'label_remove']);
    const QUEUED = new Set(['delete', 'unsnooze']);
    const { SYSTEM_LABEL } = window.MailerViews;
    const TRASHED = ['trash', 'deleted'];

    // The i18n key naming why an account cannot do something, or '' when it can.
    function reasonKey(state, account, capability) {
        if (state?.readonly) return 'readonly';
        if (!account) return 'reason_unknown';
        if (account.disabled) return 'reason_account_disabled';
        if (account.read_only) return 'action_reason_account_readonly';
        return (account.capabilities || []).includes(capability) ? '' : 'action_reason_unsupported';
    }

    const labelId = label => String(typeof label === 'string' ? label : label?.id);
    const isPartial = error => error?.status === 409 && (error.body?.error === 'partial_action' || error.message === 'partial_action');
    const isGone = error => error?.status === 404;

    function create(inst) {
        const { app } = inst;
        const V = window.MailerViews;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const chains = new Map();          // thread id -> last request sent at once, to keep the order

        const folders = () => inst.state?.folders || [];
        const folderNow = () => inst.view === 'folder' ? folders().find(item => item.id === inst.folderId) : null;
        const placeOf = item => folders().find(folder => folder.id === item.folder_id)?.kind || '';
        const leaves = batch => V.leavesView(batch.kind, batch.payload, inst.view, folderNow());
        const rowOf = id => inst.threads.find(row => row.id === id) || (inst.activeThreadData?.id === id ? inst.activeThreadData : null);
        const resolve = list => (list || []).map(item => typeof item === 'string' ? rowOf(item) : item).filter(Boolean);
        const snoozed = item => new Date(item.snoozed_until || 0) > new Date();
        const hasLabel = (item, id) => (item.labels || []).some(label => labelId(label) === String(id));
        const labelsOf = accountId => (inst.state?.labels || []).filter(label => String(label.account_id) === String(accountId)
            && !SYSTEM_LABEL.test(label.provider_id || label.name || ''));

        const label = id => TABLE[id] ? t(inst.ctx, TABLE[id].label) : '';
        const icon = id => TABLE[id]?.icon || '';
        const key = id => id === 'trash' ? t(inst.ctx, 'action_key_delete') : TABLE[id]?.key || '';

        // ---- what is possible ---------------------------------------------------------------

        // True when the action would change nothing, or makes no sense for these mails.
        function senseless(id, items) {
            const every = test => items.every(test);
            if (id === 'archive') return every(item => placeOf(item) === 'archive');
            if (id === 'trash') return every(item => TRASHED.includes(placeOf(item)));
            if (id === 'junk') return every(item => placeOf(item) === 'junk');
            if (id === 'restore') return !every(item => ['archive', 'junk', ...TRASHED].includes(placeOf(item)));
            if (id === 'unsnooze') return !items.some(snoozed);
            if (id === 'star') return every(item => item.starred);
            if (id === 'unstar') return !items.some(item => item.starred);
            if (id === 'mark_read') return !items.some(item => item.unread);
            if (id === 'mark_unread') return every(item => item.unread);
            if (id === 'label_remove') return !items.some(item => (item.labels || []).some(value => labelsOf(item.account_id).some(known => String(known.id) === labelId(value))));
            return false;
        }

        function blocker(id, items) {
            const { capability } = TABLE[id];
            if (inst.state.readonly) return 'readonly';
            const stopped = items.find(item => !app.can(item, capability));
            if (stopped) return reasonKey(inst.state, app.accountOf(stopped), capability) || 'action_reason_unsupported';
            if (SINGLE_ACCOUNT.has(id) && new Set(items.map(item => item.account_id)).size > 1) return 'action_reason_mixed';
            if ((window.MailerQueue.DELAYED.has(id) || QUEUED.has(id)) && items.some(item => inst.queue.busy(item.id))) return 'action_reason_busy';
            return '';
        }

        function status(id, list) {
            const items = resolve(list);
            if (!TABLE[id] || !items.length) return { enabled: false, hidden: true, reason: '' };
            const why = blocker(id, items);
            return { enabled: !why, hidden: senseless(id, items), reason: why ? t(inst.ctx, why) : '' };
        }

        // ---- rows, next mail, focus ---------------------------------------------------------

        // The row that takes over: the next one below, else the one above.
        function neighbour(leaving, from) {
            const stays = row => !leaving.has(row.id) && !inst.queue.pendingKind(row.id);
            for (let at = from + 1; at < inst.threads.length; at++) if (stays(inst.threads[at])) return inst.threads[at].id;
            for (let at = from - 1; at >= 0; at--) if (stays(inst.threads[at])) return inst.threads[at].id;
            return '';
        }

        function focusArea() {
            const active = document.activeElement;
            if (!active || !inst.host.contains(active)) return '';
            if (active.closest('[data-thread-list], [data-bulk-tools], [data-mail-toast]')) return 'list';
            return active.closest('[data-reader]') ? 'reader' : '';
        }

        // Never to the page: with no rows left the list itself takes the focus.
        function restoreFocus(area) {
            if (area === 'list') inst.list.focusCursor();
            else if (area === 'reader') inst.reader.focus();
        }

        function leave(batch, entries) {
            if (inst.disposed) return;
            const leaving = new Set(entries.map(item => item.id));
            const area = focusArea();
            const goes = leaves(batch);
            const wasOpen = !!inst.activeThread && leaving.has(inst.activeThread);
            const openAt = inst.threads.findIndex(row => row.id === inst.activeThread);
            const nextOpen = wasOpen ? neighbour(leaving, openAt) : '';
            const cursorAt = inst.threads.findIndex(row => row.id === inst.cursorId);
            for (const item of entries) {
                item.scope = inst.listScopeKey;
                item.listed = inst.threads.some(row => row.id === item.id);
                inst.selected.delete(item.id);
            }
            if (wasOpen && !batch.opened) batch.opened = inst.activeThread;
            if (goes) {
                if (leaving.has(inst.cursorId)) inst.cursorId = neighbour(leaving, cursorAt);
                inst.leaving = leaving;
                inst.total = Math.max(0, (Number(inst.total) || 0) - entries.filter(item => item.listed).length);
                inst.threads = inst.threads.filter(row => !leaving.has(row.id));
            }
            if (wasOpen) {
                batch.autoOpened = inst.prefs.after === 'next' ? nextOpen : '';
                if (batch.autoOpened) app.openThread(batch.autoOpened, { auto: true });
                else app.closeReader({ focus: false });
            }
            if (HANDLED.has(batch.kind)) inst.home?.countHandled(entries.length);
            inst.paint.now('list');
            inst.paint.now('selection');
            inst.paint.invalidate('rail', 'head', 'home');
            restoreFocus(area);
            if (goes && inst.threads.length < 12 && inst.nextCursor && !inst.loadingMore) app.loadCurrent(true);
        }

        function back(batch, entries, options) {
            if (inst.disposed) return;
            const area = focusArea();
            const here = entries.filter(item => item.listed && item.scope === inst.listScopeKey && app.accountOf(item.item)?.capabilities?.includes('read'));
            const missing = here.filter(item => !inst.threads.some(row => row.id === item.id));
            if (missing.length) {
                inst.threads = V.insertRows(inst.threads, missing.map(item => item.item), inst.oldestFirst);
                inst.total = (Number(inst.total) || 0) + missing.length;
                inst.returned = new Set(missing.map(item => item.id));
            }
            if (here.length) inst.cursorId = here[0].id;
            if (HANDLED.has(batch.kind)) inst.home?.countHandled(-entries.length);
            // Reopen the mail only while the reader still shows what the app itself opened after it.
            const reopen = batch.opened && here.some(item => item.id === batch.opened) && (inst.activeThread || '') === batch.autoOpened;
            if (reopen && !options?.failed) app.openThread(batch.opened, { auto: true });
            inst.paint.now('list');
            inst.paint.invalidate('selection', 'rail', 'head', 'home', 'reader');
            restoreFocus(area);
            app.scheduleRefresh(600);
        }

        function settled(batch, failed) {
            if (inst.disposed) {
                if (failed.length) inst.ctx.notify?.({ title: t(inst.ctx, 'title'), message: V.tn(inst.ctx, 'failed_after_close', failed.length, { count: failed.length }) });
                return;
            }
            const plain = failed.filter(item => !isPartial(item.error) && !isGone(item.error)).map(item => item.entry);
            if (plain.length) {
                back(batch, plain, { failed: true });
                const visible = plain.filter(item => item.scope === inst.listScopeKey && rowOf(item.id));
                if (visible.length > 1) {
                    inst.selected = new Set(visible.map(item => item.id));
                    inst.paint.now('selection');
                    inst.paint.now('list');
                }
                const repeat = batch.kind !== 'snooze' || new Date(batch.payload.until) > new Date();
                app.notice(V.tn(inst.ctx, 'failed_' + batch.kind, plain.length, { count: plain.length }), {
                    error: true, keep: true,
                    label: repeat ? t(inst.ctx, 'retry') : '',
                    action: repeat ? () => {
                        if (inst.disposed || (batch.kind === 'snooze' && new Date(batch.payload.until) <= new Date())) return;
                        const allowed = plain.filter(entry => entry.scope === inst.listScopeKey && !blocker(batch.kind, [entry.item]));
                        if (allowed.length) inst.queue.retry(batch, allowed);
                    } : null
                });
            } else if (failed.some(item => isPartial(item.error))) {
                // Some messages of the conversation moved, some did not. Only the server knows which,
                // so the list is read again and nothing is repeated.
                app.notice(t(inst.ctx, 'partial_action'), { error: true, keep: true });
            } else if (failed.length) app.notice(t(inst.ctx, 'action_message_gone'), { error: true });
            app.scheduleRefresh(failed.length ? 0 : 400);
        }

        // ---- actions that are sent at once --------------------------------------------------

        const valueOf = (item, kind, payload) => FIELD[kind] ? !!item[FIELD[kind]] : hasLabel(item, payload.label_id);

        function apply(item, kind, value, payload) {
            const targets = [inst.threads.find(row => row.id === item.id), item];
            if (inst.activeThreadData?.id === item.id) targets.push(inst.activeThreadData);
            for (const target of new Set(targets.filter(Boolean))) {
                if (FIELD[kind]) {
                    target[FIELD[kind]] = value;
                    if (FIELD[kind] === 'unread' && 'unread_count' in target) target.unread_count = value ? Math.max(1, target.unread_count) : 0;
                } else {
                    const others = (target.labels || []).filter(known => labelId(known) !== String(payload.label_id));
                    target.labels = value ? others.concat([payload.label_id]) : others;
                }
            }
        }

        function paintDirect() {
            inst.paint.now('list');
            inst.paint.now('selection');
            inst.paint.invalidate('rail', 'head', 'reader');
        }

        async function direct(kind, items, payload, options) {
            const extra = payload || {};
            const wanted = FIELD[kind] ? TARGET[kind] : kind === 'label_add';
            const before = new Map(items.map(item => [item.id, valueOf(item, kind, extra)]));
            const scope = inst.listScopeKey;
            const turn = inst.queue.begin();
            const failed = new Map();
            const send = async item => {
                const request = (chains.get(item.id) || Promise.resolve()).then(() => inst.api.action(item.id, Object.assign({ action: kind }, extra)));
                const tail = request.catch(() => {});
                chains.set(item.id, tail);
                try { await request; } catch (error) {
                    failed.set(item.id, error);
                    // A later change of the same mail wins over putting back the old value.
                    if (chains.get(item.id) === tail && !inst.disposed) apply(item, kind, before.get(item.id), extra);
                }
                if (chains.get(item.id) === tail) chains.delete(item.id);
            };
            items.forEach(item => apply(item, kind, wanted, extra));
            const bulk = items.length > 1;
            if (bulk) inst.bulkBusy = true;
            paintDirect();
            for (let at = 0; at < items.length; at += LANES) await Promise.all(items.slice(at, at + LANES).map(send));
            if (bulk) inst.bulkBusy = false;
            if (inst.disposed) return;
            if (bulk && inst.listScopeKey === scope) inst.selected = new Set(items.filter(item => failed.has(item.id)).map(item => item.id));
            else if (inst.selected.size === 1 && inst.selected.has(items[0].id) && !failed.size) inst.selected.clear();
            paintDirect();
            if (failed.size) {
                app.notice(bulk ? t(inst.ctx, 'batch_failed', { failed: failed.size, count: items.length })
                    : t(inst.ctx, isPartial([...failed.values()][0]) ? 'partial_action' : 'action_failed'), { error: true });
            } else if (!options?.noUndo) {
                const changed = items.filter(item => before.get(item.id) !== wanted);
                if (changed.length) inst.queue.offer(kind, changed, () => {
                    if (inst.disposed || scope !== inst.listScopeKey) return;
                    const rows = changed.map(item => rowOf(item.id)).filter((row, i) => row &&
                        row.account_id === changed[i].account_id && valueOf(row, kind, extra) === wanted);
                    if (rows.length && !blocker(OPPOSITE[kind], rows)) direct(OPPOSITE[kind], rows, extra, { noUndo: true });
                },
                    { quiet: changed.length === 1 && !!FIELD[kind], turn });
            }
            app.scheduleRefresh(0);
        }

        // An action from the selection bar or its menus is done: the keyboard goes back to the rows.
        function leaveBar() {
            Promise.resolve().then(() => {
                if (!inst.disposed && document.activeElement?.closest?.('[data-bulk-tools]')) inst.list.focusCursor();
            });
        }

        async function run(kind, ids, payload) {
            const spec = TABLE[kind];
            const items = (ids || []).map(rowOf).filter(Boolean);
            if (!spec || inst.disposed || inst.bulkBusy || !items.length || items.length !== ids.length) return false;
            // Mails that are already where the action would put them stay out of it and out of the count.
            const moving = kind === 'move' ? items.filter(item => item.folder_id !== payload?.destination_folder_id)
                : ['archive', 'trash', 'junk'].includes(kind) ? items.filter(item => !senseless(kind, [item])) : items;
            // There is no trash for what lies in it: Delete then means for good, and asks.
            if (kind === 'trash' && !moving.length) return run('delete', ids);
            const why = blocker(kind, moving.length ? moving : items);
            if (why) { app.notice(t(inst.ctx, why), { error: true }); return false; }
            if ((kind === 'move' && !payload?.destination_folder_id) || (kind === 'snooze' && !payload?.until)) return false;
            if (kind !== 'delete') leaveBar();
            if (window.MailerQueue.DELAYED.has(kind)) {
                if (!moving.length) { app.notice(t(inst.ctx, 'action_already_there')); return false; }
                return !!inst.queue.enqueue(kind, moving, payload);
            }
            if (kind === 'delete') {
                const yes = await inst.ctx.confirmDialog(t(inst.ctx, 'action_delete'), t(inst.ctx, 'delete_threads', { count: items.length }));
                if (!yes || inst.disposed || blocker(kind, items)) return false;
                leaveBar();
                inst.queue.dispatch(kind, items, payload);
                return true;
            }
            if (kind === 'unsnooze') { inst.queue.dispatch(kind, items, payload); return true; }
            direct(kind, items, payload);
            return true;
        }

        // ---- pickers and menus --------------------------------------------------------------

        const anchorFor = (ids, anchor) => anchor || inst.list?.rowNode(ids[0]) || inst.host;
        const item = (id, extra) => Object.assign({ id, label: label(id), icon: TABLE[id].desk, mailerIcon: TABLE[id].icon, shortcut: key(id) }, extra);

        // Inbox, archive, then the own folders by name.
        function moveItems(ids, items) {
            const account = items[0].account_id;
            const current = new Set(items.map(row => row.folder_id));
            if (current.size > 1) current.clear();
            const rank = folder => ({ inbox: 0, archive: 1 })[folder.kind] ?? 2;
            return folders().filter(folder => folder.account_id === account && !folder.read_only && !current.has(folder.id)
                && !['sent', 'drafts', 'junk', ...TRASHED].includes(folder.kind) && !(folder.kind === 'label' && SYSTEM_LABEL.test(folder.provider_id || folder.name || '')))
                .sort((a, b) => rank(a) - rank(b) || window.MailerViews.folderName(inst.ctx, a, folders()).localeCompare(window.MailerViews.folderName(inst.ctx, b, folders())))
                .map(folder => ({
                    id: 'move:' + folder.id, label: window.MailerViews.folderName(inst.ctx, folder, folders()), icon: folder.kind === 'archive' ? 'archive' : 'folder',
                    mailerIcon: folder.kind === 'archive' ? 'archive' : folder.kind === 'inbox' ? 'inbox' : 'folder',
                    action: () => run('move', ids, { destination_folder_id: folder.id })
                }));
        }

        // A label that every mail has is taken off, any other is put on all of them.
        function labelItems(ids, items, onlyPresent) {
            return labelsOf(items[0].account_id).filter(known => !onlyPresent || items.some(row => hasLabel(row, known.id))).map(known => {
                const all = items.every(row => hasLabel(row, known.id));
                const kind = onlyPresent || all ? 'label_remove' : 'label_add';
                return {
                    id: kind + ':' + known.id, label: known.name, checked: all, icon: all ? 'check-square' : 'square', mailerIcon: all ? 'check' : 'label',
                    action: () => run(kind, ids, { label_id: known.id })
                };
            });
        }

        // The times and their order come from the date picker, so both offer the same.
        function snoozeItems(ids, anchor) {
            const timezone = inst.state.timezone;
            const time = V.formatter(document.documentElement.lang, { weekday: 'short', hour: '2-digit', minute: '2-digit', timeZone: timezone || undefined });
            return window.MailerPopover.presets(new Date(), timezone).map(preset => ({
                id: 'snooze:' + preset.kind, label: t(inst.ctx, preset.key), icon: 'clock', mailerIcon: preset.icon, shortcut: time.format(preset.date),
                action: () => run('snooze', ids, { until: preset.date.toISOString() })
            })).concat({ separator: true }, {
                id: 'snooze:pick', label: t(inst.ctx, 'action_snooze_pick'), icon: 'calendar', mailerIcon: 'calendar',
                action: () => pick('snooze', ids, anchor)
            });
        }

        function pick(kind, ids, anchor) {
            const items = (ids || []).map(rowOf).filter(Boolean);
            if (!TABLE[kind] || !items.length || items.length !== ids.length) return false;
            const why = blocker(kind, items);
            if (why) { app.notice(t(inst.ctx, why), { error: true }); return false; }
            const target = anchorFor(ids, anchor);
            if (kind === 'snooze') {
                inst.layer.datePicker(target, { mode: 'snooze', onPick: date => run('snooze', ids, { until: new Date(date).toISOString() }) });
                return true;
            }
            if (kind !== 'move' && kind !== 'label_add' && kind !== 'label_remove') return false;
            const list = kind === 'move' ? moveItems(ids, items) : labelItems(ids, items, kind === 'label_remove');
            if (!list.length) { app.notice(t(inst.ctx, kind === 'move' ? 'action_no_folders' : 'action_no_labels')); return false; }
            inst.layer.menu(target, list, { label: label(kind) });
            return true;
        }

        // Items for the context menu and the "more" menu: every action that makes sense.
        function menu(ids, anchor) {
            const items = (ids || []).map(rowOf).filter(Boolean);
            if (!items.length) return [];
            const out = [];
            for (const group of GROUPS) {
                const entries = [];
                for (const id of group) {
                    const state = status(id, items);
                    if (state.hidden) continue;
                    const extra = { disabled: !state.enabled, disabledHint: state.reason, danger: id === 'delete' };
                    if (id === 'snooze') extra.items = state.enabled ? snoozeItems(ids, anchor) : undefined;
                    else if (id === 'move' || id === 'label_add' || id === 'label_remove') {
                        const list = !state.enabled ? [] : id === 'move' ? moveItems(ids, items) : labelItems(ids, items, id === 'label_remove');
                        if (state.enabled && !list.length) continue;
                        if (list.length) extra.items = list;
                    }
                    if (!extra.items) extra.action = () => run(id, ids);
                    entries.push(item(id, extra));
                }
                if (!entries.length) continue;
                if (out.length) out.push({ separator: true });
                out.push(...entries);
            }
            return out;
        }

        return { label, icon, key, status, run, pick, menu, leaves, leave, back, settled };
    }

    window.MailerActions = { TABLE, reasonKey, create };
})();
