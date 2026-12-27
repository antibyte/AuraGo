// Mailer workflow: keys, pane sizes, density, the hook registry, painters and stored preferences.
// The module owns no lifecycle: all state lives on the instance object of the window.
(function () {
    'use strict';

    const SIZES = { side: ['--mail-side-w', 200, 320], list: ['--mail-list-w', 320, 600] };
    // Keys that act on the mail under the cursor, or on the open one while reading.
    const MAIL_KEYS = { s: 'star', e: 'archive', m: 'read', x: 'select', b: 'snooze', v: 'move', l: 'label_add', '#': 'trash', Delete: 'trash', '!': 'junk', Enter: 'open' };
    const REPLY_KEYS = { r: 'reply', a: 'reply_all', f: 'forward' };
    const OWN_KEYS = 'input, textarea, select, [contenteditable="true"], [data-settings], [data-mail-layer], [data-compose-form], [data-inline-reply], .vd-mailer-compose';

    function create(inst) {
        const V = window.MailerViews, { esc } = V;
        const t = (ctx, key, vars) => V.t(ctx, key, vars);
        const root = () => inst.mailerRoot;

        // Calculate local midnights separately so short and long DST days
        // include every message on the last selected calendar day.
        function dayBoundary(value, nextDay) {
            const [year, month, day] = value.split('-').map(Number);
            return new Date(year, month - 1, day + (nextDay ? 1 : 0)).toISOString();
        }

        function localParams() {
            const params = {};
            for (const [field, value] of Object.entries(inst.filters)) {
                if (field === 'since') params.since = dayBoundary(value, false);
                else if (field === 'through') params.before = dayBoundary(value, true);
                else params[field] = value;
            }
            if (inst.oldestFirst) params.sort = 'oldest';
            return params;
        }

        const workspace = () => root().querySelector('[data-mailer-workspace]');
        const sizeOf = which => parseInt(getComputedStyle(workspace()).getPropertyValue(SIZES[which][0]), 10) || inst.prefs[which];

        function setSize(which, value) {
            const [property, min, max] = SIZES[which];
            const next = V.clamp(value, min, max);
            workspace().style.setProperty(property, next + 'px');
            return next;
        }

        function startResize(_, event, which) {
            if (event.button !== 0) return;
            event.preventDefault();
            const startX = event.clientX, original = sizeOf(which), pointerId = event.pointerId;
            event.target.setPointerCapture?.(pointerId);
            let size = original;
            const move = current => { if (current.pointerId === pointerId) size = setSize(which, original + current.clientX - startX); };
            const stop = () => {
                document.removeEventListener('pointermove', move);
                document.removeEventListener('pointerup', end);
                document.removeEventListener('pointercancel', end);
            };
            const end = current => {
                if (current.pointerId !== pointerId) return;
                stop();
                writePrefs(inst, { [which]: size });
            };
            document.addEventListener('pointermove', move);
            document.addEventListener('pointerup', end);
            document.addEventListener('pointercancel', end);
            inst.cleanups.push(stop);
        }

        function resizeKeyboard(_, which, delta) {
            writePrefs(inst, { [which]: setSize(which, sizeOf(which) + delta) });
        }

        function restoreSizes() {
            for (const which of Object.keys(SIZES)) setSize(which, inst.prefs[which]);
        }

        // List density is a per-desktop preference, not a server setting. The
        // compact view only tightens spacing; it never drops message metadata.
        function syncDensity() {
            root().dataset.density = inst.density;
        }

        function toggleDensity() {
            inst.density = inst.density === 'compact' ? 'comfortable' : 'compact';
            writePrefs(inst, { density: inst.density });
            syncDensity();
        }

        function setBusy(_, busy) {
            workspace()?.setAttribute('aria-busy', String(!!busy));
        }

        // The mail a key press means: the selection when the cursor belongs to it, else one mail.
        function keyTargets(reading) {
            if (reading) return inst.activeThread ? [inst.activeThread] : [];
            const focused = document.activeElement?.closest?.('[data-thread-id]')?.dataset.threadId;
            const id = focused || (inst.list.rowNode(inst.cursorId) ? inst.cursorId : inst.threads[0]?.id);
            if (!id || !root().querySelector('[data-thread-list]').offsetParent) return [];
            return inst.selected.has(id) ? [...inst.selected] : [id];
        }

        function mailKey(command, ids) {
            const item = inst.threads.find(entry => entry.id === ids[0]) || inst.activeThreadData || {};
            if (command === 'open') inst.app.openThread(ids[0], { focus: true });
            else if (command === 'select') inst.list.toggle(ids[0]);
            else if (command === 'star') inst.actions.run(item.starred ? 'unstar' : 'star', ids);
            else if (command === 'read') inst.actions.run(item.unread || item.unread_count ? 'mark_read' : 'mark_unread', ids);
            else if (['snooze', 'move', 'label_add'].includes(command)) inst.actions.pick(command, ids);
            else if (command === 'trash' && ids.length === 1 && ids[0] === inst.activeThread && !inst.selected.size
                && root().querySelector('[data-reader-toolbar] [data-reader-action="delete"]')?.offsetParent) inst.actions.run('delete', ids);
            else inst.actions.run(command, ids);
        }

        // Shortcuts stay quiet in fields, menus, settings and the composer. Every action goes through
        // the action table, so a read-only account can never be changed by a stray key.
        function shortcutKey(_, event) {
            if (event.isComposing || !inst.state || event.defaultPrevented) return;
            if (!root().querySelector('[data-shortcuts]').hidden) return;
            const target = event.target.nodeType === 1 ? event.target : event.target.parentElement;
            if (!target) return;
            const key = event.key, mod = event.ctrlKey || event.metaKey;
            const done = () => event.preventDefault();
            // Search is reachable from every field of the mailbox.
            if (mod && !event.altKey && ['k', 'f'].includes(key.toLowerCase()) && !target.closest('[data-settings], .vd-mailer-compose')) { done(); inst.palette.open(); return; }
            if (target.closest(OWN_KEYS)) return;
            if (mod) {
                if (key.toLowerCase() === 'z' && !event.shiftKey && inst.queue.undo()) done();
                return;
            }
            if (event.altKey) return;
            // Enter and Space belong to a focused button.
            if ((key === 'Enter' || key === ' ') && target.closest('button, a, summary')) return;
            const reading = target.ownerDocument !== document || !!target.closest('[data-reader]');
            if (key === '?') { done(); openShortcuts(); return; }
            if (key === '/') { done(); inst.palette.open(); return; }
            if (key === '[') { done(); inst.rail.toggle(); return; }
            if (key === 'D' && event.shiftKey) { done(); toggleDensity(); return; }
            if (key === 'c') { done(); inst.app.openCompose(); return; }
            if (key === 'z') { if (inst.queue.undo()) done(); return; }
            if (key === 'j' || key === 'k') {
                if (reading ? inst.app.step(key === 'j' ? 1 : -1) : inst.list.moveCursor(key === 'j' ? 1 : -1)) done();
                return;
            }
            if ((key === 'ArrowDown' || key === 'ArrowUp') && !reading) {
                if (inst.list.moveCursor(key === 'ArrowDown' ? 1 : -1)) done();
                return;
            }
            if (REPLY_KEYS[key]) {
                if (inst.activeThreadData && inst.app.can(inst.activeThreadData, 'send')) { done(); inst.inline.open(REPLY_KEYS[key]); }
                return;
            }
            const command = MAIL_KEYS[key];
            if (!command || event.repeat) return;
            const ids = keyTargets(reading && command !== 'open' && command !== 'select');
            if (!ids.length) return;
            done();
            mailKey(command, ids);
        }

        function shortcutEscape() {
            const overlay = root().querySelector('[data-shortcuts]');
            if (!overlay.hidden) { closeShortcuts(); return true; }
            if (!root().querySelector('[data-settings]').hidden) { inst.settings.close(); return true; }
            if (inst.rail.closeDrawer()) return true;
            if (inst.selected.size && !inst.bulkBusy) {
                inst.list.selectAll(false);
                inst.list.focusCursor();
                return true;
            }
            const back = root().querySelector('[data-reader-back]');
            if (inst.activeThread && back && back.offsetParent) { back.click(); return true; }
            return false;
        }

        function shortcutsMarkup() {
            const rows = [
                ['J / K', 'shortcuts_move'], ['Enter', 'shortcuts_open'], ['E', 'archive'], ['Del / #', 'trash'], ['!', 'junk'],
                ['B', 'snooze'], ['V', 'move'], ['L', 'add_label'], ['S', 'shortcuts_star'], ['M', 'shortcuts_read'],
                ['X', 'shortcuts_select'], ['Shift + Click', 'shortcuts_range'], ['Z', 'undo'], ['R', 'reply'], ['A', 'reply_all'],
                ['F', 'forward'], ['C', 'compose'], ['/', 'search'], ['Mod+K', 'search'], ['Shift + D', 'density_compact'],
                ['[', 'rail_collapse'], ['?', 'shortcuts_title'], ['Esc', 'shortcuts_close']
            ];
            return `<section class="vd-mailer-shortcuts-card" role="dialog" aria-modal="true" aria-label="${esc(t(inst.ctx, 'shortcuts_title'))}">
            <header class="vd-mailer-shortcuts-head"><h2>${esc(t(inst.ctx, 'shortcuts_title'))}</h2><button type="button" class="vd-mailer-icon-button" data-close-shortcuts aria-label="${esc(t(inst.ctx, 'close'))}">${window.MailerIcons.icon('close', 16)}</button></header>
            <p class="vd-mailer-shortcuts-hint">${esc(t(inst.ctx, 'shortcuts_hint'))}</p>
            <dl class="vd-mailer-shortcuts-list">${rows.map(([keys, label]) => `<dt><kbd class="vd-mailer-key">${esc(keys.split(' / ').map(key => V.keyName(key)).join(' / '))}</kbd></dt><dd>${esc(t(inst.ctx, label))}</dd>`).join('')}</dl>
        </section>`;
        }

        function openShortcuts() {
            const overlay = root().querySelector('[data-shortcuts]');
            if (!overlay.hidden) return;
            inst.shortcutReturnFocus = document.activeElement;
            overlay.innerHTML = shortcutsMarkup();
            overlay.querySelector('button').onkeydown = event => {
                if (event.key === 'Tab') event.preventDefault();
            };
            overlay.hidden = false;
            overlay.querySelector('[data-close-shortcuts]').focus();
        }

        function closeShortcuts() {
            const overlay = root().querySelector('[data-shortcuts]');
            if (overlay.hidden) return;
            overlay.hidden = true;
            overlay.innerHTML = '';
            const previous = inst.shortcutReturnFocus;
            inst.shortcutReturnFocus = null;
            if (previous && previous.isConnected && typeof previous.focus === 'function') previous.focus();
        }

        return {
            localParams, setBusy, syncDensity, toggleDensity, startResize, resizeKeyboard, restoreSizes,
            shortcutKey, shortcutEscape, openShortcuts, closeShortcuts, writePrefs
        };
    }

    // One delegated listener per event type. The innermost matching element wins; a handler that
    // returns false passes the event on. Packages register here and never edit a shared click chain.
    function createHooks(host) {
        const rules = new Map();
        const dispatch = event => {
            const start = event.target.nodeType === 1 ? event.target : event.target.parentElement;
            // The composer owns its events, also when it is shown inside a conversation.
            if (!start || start.closest('[data-compose-form], [data-inline-reply]')) return;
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
    // What had the keyboard can vanish or turn off with any action: a bar button, a menu entry, a row
    // button, the undo button. Then it goes back to a row, or to the reader when it was in there.
    function keepFocus(inst) {
        const host = inst.host;
        let last = null, area = '', asked = false;
        const usable = node => node.isConnected && !node.disabled && node.getClientRects().length > 0
            && getComputedStyle(node).visibility !== 'hidden' && !node.closest('[inert]');
        function check() {
            asked = false;
            const active = document.activeElement;
            if (!area || inst.disposed || (active && active !== document.body && active !== last) || usable(last)) return;
            if (area === 'reader' && inst.activeThread) inst.reader?.focus();
            else inst.list?.focusCursor();
        }
        const later = () => { if (!asked && area) { asked = true; queueMicrotask(check); } };
        const entered = event => {
            const node = event.target;
            last = node;
            // A menu or picker belongs to the place it was opened from.
            if (node.closest('[data-mail-layer]')) return;
            if (node.closest('[data-reader]')) area = 'reader';
            else if (node.closest('[data-thread-list], [data-bulk-tools], [data-mail-toast], [data-list-head]') && !node.closest('[data-search-box]')) area = 'list';
            else area = '';
        };
        host.addEventListener('focusin', entered);
        host.addEventListener('focusout', later);
        inst.cleanups.push(() => { host.removeEventListener('focusin', entered); host.removeEventListener('focusout', later); });
        return later;
    }

    function createPainters(inst) {
        const parts = new Map(), dirty = new Set();
        const focusLater = keepFocus(inst);
        let queued = false;
        const run = name => {
            const paint = parts.get(name);
            if (!paint || inst.disposed || !inst.state) return;
            try { paint(inst); } catch (error) { setTimeout(() => { throw error; }); }
            focusLater();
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

    window.MailerWorkflow = { create, createHooks, createPainters, readPrefs, writePrefs };
})();
