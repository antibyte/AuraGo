/* Manual Homepage Studio editor. External actions require an explicit user choice. */
(function () {
    'use strict';
    const B = window.HomepageStudioBlocks;
    const F = window.HomepageStudioFree, S = window.HomepageStudioSnap, St = window.HomepageStudioStyle, Ic = window.HomepageStudioIcons;
    const I = window.HomepageStudioInspector;
    const W = window.HomepageStudioWorkspace;
    const endpoint = '/api/desktop/integrations/homepage/studio-page';
    const pageLimit = 2 * 1024 * 1024 - 128;
    const historyLimit = 200;
    const shortcuts = { save: 'Ctrl+S', undo: 'Ctrl+Z', redo: 'Ctrl+Shift+Z', copy: 'Ctrl+C', paste: 'Ctrl+V', pasteStyle: 'Ctrl+Shift+V' };
    const shared = { save: 'annotate_save', delete: 'annotate_delete', cancel: 'annotate_cancel', close: 'newpage_close',
        preview: 'preview_tab', desktop: 'device_desktop', mobile: 'device_mobile', tablet: 'device_tablet',
        status: 'checking_status', readonly: 'readonly_hint', offline: 'status_disabled', sites: 'sites_tab' };
    const esc = B.esc;

    function create({ root, windowId, context, state: studio, tr }) {
        const { api, confirmDialog, readonly } = context;
        const label = (key, vars) => {
            const text = tr('homepage_studio.' + (shared[key] || 'builder_' + key), key);
            return vars && typeof vars === 'object' ? text.replace(/\{\{?(\w+)\}\}?/g, (m, n) => n in vars ? vars[n] : m) : text;
        };
        const lang = (window.SYSTEM_LANG || document.documentElement.lang || 'en').slice(0, 2).toLowerCase();
        // paths: selection (primary last), path: primary or '' for the page, group: entered group 'P:g'.
        const state = { page: null, preview: false, paths: [], path: '', slot: '', group: '', device: 'desktop', zoom: 'fit', guides: true, editing: null };
        const studioSites = studio.modules.sites;
        const launch = document.createElement('button');
        launch.type = 'button';
        launch.className = 'vd-hp-btn hpb-start';
        launch.dataset.hpBuilder = '';
        launch.textContent = label('builder');
        launch.title = readonly ? label('readonly') : label('hint');
        launch.disabled = readonly;
        root.querySelector('.vd-hp-header-actions').prepend(launch);
        let id = 0, name = 'index.html', version = '', pages = [];
        let localDrafts = new Map(), saved = null, serial = 0, generation = 0;
        let undo = [], redo = [], mergeKey = '', lastInput = 0, settling = '', msgStamp = 0, toastTimer = 0;
        let shell, canvas, lifetime, busy = false, lock = !!readonly;
        let clip = null, refreshPanel, dismissGallery, publication, meterTimer = 0;
        let reports = new Map();
        const listeners = new Map();
        const names = () => [...new Set([name, ...pages])];
        const q = selector => shell.querySelector(selector);
        const all = selector => [...shell.querySelectorAll(selector)];
        const dirty = () => !!state.page && !B.equal(state.page, saved);
        const revision = () => [name, generation, serial].join('/');
        const options = I.options;
        function block(path) {
            const parts = path ? String(path).split('.') : [];
            if (!state.page || ![1, 3].includes(parts.length)) return null;
            try { return B.locate(state.page, path).block || null; } catch (_) { return null; }
        }
        const selected = () => state.paths.map(block).filter(Boolean);
        const button = (action, glyph, key = action, show = false) => {
            const title = esc(label(key));
            const hint = shortcuts[action] ? ' (' + shortcuts[action] + ')' : '';
            const mark = Ic.has(glyph) ? Ic.svg(glyph) : `<span aria-hidden="true">${glyph}</span>`;
            return `<button type="button" data-do="${action}" title="${title}${hint}" aria-label="${title}">${mark}${show ? `<span class="hpb-bt">${title}</span>` : ''}</button>`;
        };

        // The system clipboard carries a marker after an internal copy, so the most recent copy wins on paste.
        const MARK = 'AuraGo Builder elements';
        let marking = false;
        function markClipboard() {
            if (!shell || !document.hasFocus()) return;
            marking = true;
            try { document.execCommand('copy'); } catch (_) { /* The internal clipboard still works. */ }
            marking = false;
        }
        function onCopy(e) {
            if (!marking || !e.clipboardData) return;
            e.clipboardData.setData('text/plain', MARK);
            e.preventDefault();
        }
        function onPaste(e) {
            if (!shell || lock || state.preview || !ed.canEdit() || ed.media?.active() || !shell.contains(document.activeElement)) return;
            if (e.composedPath().some(el => el.isContentEditable || el.matches?.('input,textarea,select'))) return;
            const data = e.clipboardData, text = data ? String(data.getData('text/plain') || '') : '';
            if (clip && (text.startsWith(MARK) || (!text && !data?.files?.length))) { e.preventDefault(); ed.arrange?.run('paste'); return; }
            if (!text.startsWith(MARK)) ed.arrange?.paste(e);
        }
        // The shared editor object. Modules are created in mount() and assigned onto it.
        const ed = {
            state, label, tr, lang, B, F, S, St, Ic, api, q, all, button, names, revision, block, selected, clipboard: {
                get: () => clip,
                set(payload) { clip = payload; if (shell) sidebar(); markClipboard(); }
            },
            documentInfo: () => ({ siteId: id, page: name, version }),
            get shell() { return shell; },
            get signal() { return lifetime?.signal; },
            get busy() { return busy; },
            set busy(value) { busy = !!value; update(); },
            get lock() { return lock; },
            bp: () => canvas.bp(),
            canEdit: () => !busy && !lock && !state.preview && !!state.page,
            commit, select, message, notice, act, settle, live, presettle, cancelGesture, openPage,
            refresh(what = 'all') {
                if (!shell || !state.page) return;
                if (what === 'inspector' || what === 'all') ed.inspector?.refresh();
                if (what === 'sidebar' || what === 'all') { ed.layers?.refresh(); sidebar(); }
                if (what === 'overlay' || what === 'all') ed.overlay?.update();
            },
            on(type, fn) {
                if (!listeners.has(type)) listeners.set(type, new Set());
                listeners.get(type).add(fn);
                return () => listeners.get(type)?.delete(fn);
            },
            emit(type, detail) {
                for (const fn of [...(listeners.get(type) || [])]) {
                    try { fn(detail); } catch (err) { setTimeout(() => { throw err; }); }
                }
            }
        };

        // A floating toast: errors stay until closed or replaced, notices fade out after a while.
        function armToast() {
            clearTimeout(toastTimer);
            const node = shell && q('.hpb-message');
            if (!node || node.hidden || node.classList.contains('is-error') || node.dataset.sticky) return;
            toastTimer = setTimeout(() => { if (!node.matches(':hover,:focus-within')) message(''); }, 6000);
        }
        function message(key, problem = false, vars) {
            if (!shell) return;
            // an open draft offer stays until the user decides; errors may cover it, closing them brings it back
            if (!problem && !['draftFound', 'draftConflict', 'saving', 'loading'].includes(key) && ed.drafts?.holding()) { ed.drafts.show(); return; }
            msgStamp++;
            const node = q('.hpb-message');
            node.textContent = key ? label(key, vars) : '';
            node.classList.toggle('is-error', problem);
            node.hidden = !key;
            node.dataset.sticky = ['saving', 'loading'].includes(key) ? '1' : '';
            if (key && problem) {
                const close = document.createElement('button');
                close.type = 'button';
                close.dataset.msg = 'close';
                close.setAttribute('aria-label', label('close'));
                close.innerHTML = Ic.svg('x', { size: 14 });
                node.append(close);
            }
            armToast();
        }
        function notice(key, { undo: offer = true, vars } = {}) {
            message(key, false, vars);
            if (!offer || !shell || ed.drafts?.holding()) return;
            const undoButton = document.createElement('button');
            undoButton.type = 'button';
            undoButton.dataset.do = 'undo';
            undoButton.textContent = label('undo');
            q('.hpb-message').append(' ', undoButton);
            armToast();
        }
        function cancelGesture() {
            ed.drag?.cancel();
            canvas?.endEdit(true);
            ed.emit('gesture', { active: false, cancelled: true });
        }

        // Footer: breadcrumb and page size.
        function crumbs() {
            const title = b => label(b.type) + (b.name ? ' · ' + b.name : '');
            const parts = [[label('page'), '']];
            if (state.path) {
                const top = state.path.split('.')[0];
                parts.push([title(state.page.blocks[top]), top]);
                if (state.path.includes('.')) parts.push([state.paths.length > 1 ? label('selectionCount', { count: state.paths.length }) : title(block(state.path)), state.path]);
            }
            const html = parts.map(([text, path], i) => `<button type="button" data-crumb="${path}"${i === parts.length - 1 ? ' aria-current="true"' : ''}>${esc(text)}</button>`).join('<span aria-hidden="true">›</span>');
            const nav = q('.hpb-crumbs');
            if (nav.dataset.html !== html) { nav.innerHTML = html; nav.dataset.html = html; }
        }
        function meter() {
            meterTimer = 0;
            if (!shell || !state.page) return;
            let bytes = -1;
            try { bytes = new TextEncoder().encode(B.serialize(state.page)).length; } catch (_) { /* Invalid pages show a dash. */ }
            const node = q('.hpb-size'), fmt = n => n < 1048576 ? Math.ceil(n / 1024) + ' KiB' : (n / 1048576).toFixed(1) + ' MiB';
            node.lastElementChild.textContent = bytes < 0 ? '—' : fmt(bytes) + ' / ' + fmt(pageLimit);
            node.querySelector('i').style.width = Math.min(100, Math.max(0, bytes) / pageLimit * 100) + '%';
            node.classList.toggle('is-warn', bytes > pageLimit * .8);
            node.classList.toggle('is-full', bytes > pageLimit);
        }
        function scheduleMeter() {
            clearTimeout(meterTimer);
            meterTimer = setTimeout(meter, 700);
        }
        function sidebar() {
            refreshPanel({ name, names: names(), limit: pageLimit, other: [...reports].filter(([file]) => file !== name) });
            q('[data-do=copy]').disabled = !state.path;
            q('[data-do=paste]').disabled = !clip;
            q('[data-do=pasteStyle]').disabled = !clip || !state.path;
        }
        function readout() {
            const value = q('[data-zoom-value]');
            value.firstElementChild.textContent = Math.round(canvas.scale() * 100) + '%';
            value.dataset.fit = String(state.zoom === 'fit');
            for (const item of all('.hpb-zoommenu [data-zoom]')) {
                item.setAttribute('aria-pressed', String(state.zoom === 'fit' ? item.dataset.zoom === 'fit' : Number(item.dataset.zoom) === state.zoom));
            }
        }
        // No horizontal scrolling while the scaled paper fits the stage.
        function fitStage() {
            const stage = q('.hpb-stage');
            stage.classList.toggle('is-fit', canvas.paperWidth() * canvas.scale() <= stage.clientWidth - 30);
        }
        function update() {
            if (!shell || !state.page) return;
            const edits = dirty();
            shell.classList.toggle('is-preview', state.preview);
            shell.classList.toggle('is-busy', busy);
            shell.setAttribute('aria-busy', String(busy && !ed.media?.active()));
            q('.hpb-work').inert = q('.hpb-tools').inert = q('.hpb-new').inert = busy || !!publication;
            q('.hpb-stage').classList.toggle('is-empty', !state.preview && !state.page.blocks.length);
            q('[data-do="publish"]').disabled = lock || !state.page.blocks.length;
            q('[data-do="undo"]').disabled = !undo.length || state.preview || !!ed.media?.active();
            q('[data-do="redo"]').disabled = !redo.length || state.preview || !!ed.media?.active();
            q('[data-do="save"]').disabled = lock || !state.page.blocks.length || (!edits && !!version);
            q('[data-do="newPage"]').disabled = !id || lock;
            q('[data-do="import"]').disabled = lock;
            q('[data-do="zip"]').disabled = !state.page.blocks.length;
            q('[data-do="preview"]').setAttribute('aria-pressed', String(state.preview));
            q('[data-do="guides"]').setAttribute('aria-pressed', String(state.guides));
            for (const el of all('[data-device]')) el.setAttribute('aria-pressed', String(el.dataset.device === state.device));
            q('.hpb-dirty').hidden = !edits;
            q('.hpb-file').textContent = name;
            q('.hpb-file').title = state.page.title;
            readout();
            fitStage();
            crumbs();
            sidebar();
        }
        function menus() {
            const sites = (studioSites?.getSites() || []).filter(site => site.status !== 'archived' && site.project_dir);
            const choices = sites.map(site => [site.id, site.name || site.project_dir]);
            if (id && !choices.some(([key]) => Number(key) === id)) choices.unshift([id, state.page.title]);
            q('[data-sites]').innerHTML = options([[0, label('newSite')], ...choices], id);
            const available = new Set([...names(), ...localDrafts.keys()]);
            q('[data-pages]').innerHTML = options([...available].map(p =>
                [p, pages.includes(p) ? p : p + ' · ' + label('unsaved')]), name);
            q('[data-pages]').hidden = !id;
        }

        // Selection. Every path resolves; several paths are items of one free section.
        function normalize() {
            const page = state.page;
            let list = [...new Set(state.paths.filter(block))];
            if (list.length > 1) {
                const primary = list.at(-1), top = primary.split('.')[0];
                const keep = list.filter(p => p.split('.').length === 3 && p.split('.')[0] === top && B.inFree(page, p));
                list = keep.includes(primary) ? keep : [primary];
            }
            const first = list[0];
            if (first && B.inFree(page, first)) {
                const top = first.split('.')[0], items = page.blocks[top].cols[0];
                const groups = new Set(list.map(p => block(p).group).filter(Boolean));
                for (const g of groups) {
                    if (state.group === top + ':' + g) continue;
                    items.forEach((item, j) => { if (item.group === g && !list.includes(top + '.0.' + j)) list.unshift(top + '.0.' + j); });
                }
            }
            if (state.group) {
                const [top, g] = state.group.split(':');
                if (!list.length || list.some(p => p.split('.')[0] !== top || String(block(p)?.group) !== g)) state.group = '';
            }
            if (state.slot) {
                const [top, col] = state.slot.split('.');
                if (!page.blocks[top]?.cols?.[col]) state.slot = '';
            }
            state.paths = list;
            state.path = list.at(-1) || '';
        }
        const sameSelection = s => s.slot === state.slot && s.group === state.group && s.paths.join() === state.paths.join();
        function showSelection(opts = {}) {
            canvas.highlight();
            ed.overlay?.update();
            ed.inspector.refresh();
            ed.layers?.refresh();
            update();
            if (opts.scroll) canvas.reveal(state.path);
            if (opts.focus) canvas.focus(state.path);
            ed.emit('select', { paths: [...state.paths] });
        }
        function select(paths, opts = {}) {
            if (!state.page) return;
            const before = { paths: [...state.paths], slot: state.slot, group: state.group };
            const incoming = [].concat(paths ?? []).filter(p => typeof p === 'string');
            let next;
            if (opts.toggle) {
                next = [...state.paths];
                for (const p of incoming.filter(Boolean)) { const i = next.indexOf(p); if (i < 0) next.push(p); else next.splice(i, 1); }
            } else if (opts.add) next = [...state.paths, ...incoming.filter(p => p && !state.paths.includes(p))];
            else next = incoming.filter(Boolean);
            Object.assign(state, { paths: next, slot: opts.slot || '' });
            if (opts.group === '') state.group = '';
            else if (opts.group) state.group = opts.group;   // entering a group: only the picked member stays selected
            normalize();
            if (sameSelection(before)) { if (opts.scroll && state.path) canvas.reveal(state.path); return; }
            mergeKey = '';
            if (!opts.silent) showSelection(opts);
        }

        // Cheap guard for the page format's numeric limits on free sections (frames and heights).
        function framesValid(page) {
            const whole = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
            for (const s of page.blocks) {
                if (s.type !== 'free') continue;
                if (s.h && Object.values(s.h).some(v => !whole(v, 40, 6000))) return false;
                for (const it of s.cols?.[0] || []) {
                    for (const r of Object.values(it.f || {})) {
                        if (!Array.isArray(r) || r.length !== 4 || !whole(r[0], -4000, 5600) || !whole(r[1], 0, 12000) || !whole(r[2], 1, 6000) || !whole(r[3], 1, 6000)) return false;
                    }
                }
            }
            return true;
        }
        // History. Entries share unchanged strings, so image data is never copied.
        function commit(change, { merge = '', mode = '', amend = false, settle: after = true, scroll = false } = {}) {
            if (!ed.canEdit()) return false;
            const before = B.clone(state.page), stamp = msgStamp;
            const sel0 = { paths: [...state.paths], slot: state.slot, group: state.group };
            change(state.page);
            normalize();
            if (!framesValid(state.page)) {
                // A command produced values the page format rejects: keep the previous page instead of storing it.
                state.page = before;
                Object.assign(state, { paths: sel0.paths, slot: sel0.slot, group: sel0.group });
                normalize();
                canvas.draw();
                ed.overlay?.update();
                message('invalidEdit', true);
                return false;
            }
            const same = B.equal(before, state.page);
            if (same) {
                if (sameSelection(sel0)) return false;
                mergeKey = '';
                showSelection();
                return false;
            }
            if (!amend) {
                if (!merge || merge !== mergeKey || Date.now() - lastInput > 900) undo.push({ page: before, ...sel0 });
                if (undo.length > historyLimit) undo.shift();
                mergeKey = merge;
                lastInput = Date.now();
                redo = [];
            }
            serial++;
            ed.drafts?.dismiss();
            if (mode !== 'settle' && stamp === msgStamp) message('');
            reports.delete(name);
            if (mode !== 'format' && mode !== 'settle') ed.inspector.hideFormat();
            if (mode === 'inline') {
                const index = Number(String(canvas.editing?.()?.path || state.path).split('.')[0]);
                if (Number.isInteger(index)) canvas.invalidate(index);
            }
            if (mode === 'format') canvas.refreshOpen?.();
            const changed = mode === 'inline' ? [] : canvas.draw({ scroll }) || [];
            if (mode !== 'control' && !(mode === 'settle' && settling === 'control')) ed.inspector.refresh();
            ed.layers?.refresh();
            ed.overlay?.update();
            update();
            ed.drafts?.schedule();
            scheduleMeter();
            ed.emit('commit');
            if (after && mode !== 'inline' && mode !== 'settle' && changed.length) settle(changed, mode);
            if (mode !== 'inline') keepFocus();
            return true;
        }
        // The stage keeps keyboard focus, so arrows and Delete work right after a commit.
        function keepFocus() {
            if (state.preview || !state.path || canvas.editing?.()) return;
            const active = document.activeElement, host = q('.hpb-paper');
            const lost = !active || active === document.body || active === host || q('.hpb-stage').contains(active) ||
                !!active.closest?.('.hpb-library [data-type],.hpb-library [data-preset]');
            if (lost && !host.shadowRoot?.activeElement) canvas.focus(state.path);
        }
        // Frames at the current breakpoint as they are on screen: pushed positions and grown text heights included.
        function live(P) {
            const section = state.page?.blocks[P];
            if (!section || section.type !== 'free') return null;
            const bp = canvas.bp(), frames = F.frames(section, bp).rects, measured = canvas.measureItems(P) || [];
            return section.cols[0].map((item, j) => {
                const f = frames[j], m = measured[j];
                if (!f) return null;
                const y = m && Math.abs(m[1] - f[1]) >= .5 ? Math.round(m[1]) : f[1];
                const h = m && m[3] >= 1 && F.isAuto(item.type) && (m[3] > f[3] + .05 || m[3] < f[3] - 1) ? Math.ceil(m[3] - .05) : f[3];
                return F.rect([f[0], y, f[2], h]);
            });
        }
        // Writes the on-screen frames into the page before a command changes it (call first inside a commit).
        function presettle(page, P) {
            const section = page.blocks[P], bp = canvas.bp();
            if (!section || section.type !== 'free' || (bp !== 'd' && F.mode(section, bp) === 'auto')) return false;
            const frames = live(P);
            if (!frames) return false;
            let changed = false, pushed = false, was = 0, now = 0;
            section.cols[0].forEach((item, j) => {
                const old = item.f?.[bp], next = frames[j];
                if (!old || !next) return;
                was = Math.max(was, old[1] + old[3]);
                now = Math.max(now, next[1] + next[3]);
                if (next[1] > old[1]) pushed = true;
                if (next.some((v, i) => v !== old[i])) { item.f[bp] = next; changed = true; }
            });
            if (pushed && now > was) section.h[bp] = F.height((section.h[bp] ?? was) + (now - was));
            return changed;
        }
        // C9: store the real height of auto items at the editing breakpoint, in one amended commit.
        function settle(changed = state.path ? [Number(state.path.split('.')[0])] : [], origin = '') {
            const bp = canvas.bp();
            for (const P of changed) {
                const section = state.page?.blocks[P];
                if (!section || section.type !== 'free' || (bp !== 'd' && F.mode(section, bp) === 'auto')) continue;
                const frames = live(P), patch = [];
                if (!frames) continue;
                section.cols[0].forEach((item, j) => {
                    const frame = item.f?.[bp], l = frames[j];
                    if (frame && l && l[3] >= 1 && (l[1] !== frame[1] || l[3] !== frame[3])) patch.push([j, l[1], l[3]]);
                });
                if (!patch.length) continue;
                settling = origin;
                commit(page => {
                    const target = page.blocks[P], items = target.cols[0];
                    let bottom = 0;
                    for (const [j, y, h] of patch) items[j].f[bp] = F.rect([items[j].f[bp][0], y, items[j].f[bp][2], h]);
                    for (const item of items) if (item.f?.[bp]) bottom = Math.max(bottom, item.f[bp][1] + item.f[bp][3]);
                    target.h[bp] = F.height(Math.max(target.h[bp] ?? 0, bottom));
                }, { mode: 'settle', amend: true, settle: false });
                settling = '';
            }
        }
        function step(back) {
            if (busy || state.preview || lock || !(back ? undo : redo).length) return;
            cancelGesture();
            const from = back ? undo : redo, to = back ? redo : undo;
            if (!from.length) return;
            to.push({ page: state.page, paths: [...state.paths], slot: state.slot, group: state.group });
            if (to.length > historyLimit) to.shift();
            const item = from.pop();
            ed.inspector.hideFormat();
            reports.delete(name);
            Object.assign(state, { page: item.page, paths: item.paths, slot: item.slot, group: item.group });
            normalize();
            serial++;
            ed.drafts?.dismiss();
            mergeKey = '';
            canvas.draw();
            ed.inspector.refresh();
            ed.layers?.refresh();
            ed.overlay?.update();
            message('');
            update();
            ed.drafts?.schedule();
            scheduleMeter();
            ed.emit('commit');
            keepFocus();
        }
        function replace(page, result = {}, isDraft = false, source = null) {
            ed.drafts?.begin();
            localDrafts.clear();
            cancelGesture();
            ed.inspector.hideFormat();
            if (!id || id !== result.site_id || isDraft) reports.clear();
            else if (reports.size) reports.set(name, W.check(state.page, names(), pageLimit));
            id = result.site_id || 0;
            name = result.page || 'index.html';
            version = result.version || '';
            pages = result.pages || [name];
            Object.assign(state, { page, paths: [], path: '', slot: '', group: '', preview: lock });
            saved = isDraft ? null : B.clone(page);
            generation++;
            undo = []; redo = []; mergeKey = '';
            q('.hpb-new').hidden = true;
            q('.hpb-stage').scrollTop = 0;
            canvas.draw();
            ed.inspector.refresh();
            ed.layers?.refresh();
            ed.overlay?.update();
            menus();
            update();
            scheduleMeter();
            if (isDraft && page.blocks.length && ed.drafts) {
                ed.drafts.schedule();
                ed.drafts.flush(source);
            }
            if (id && ed.drafts && !lock) {
                const current = generation;
                ed.drafts.list(id, pages).then(rows => {
                    if (!shell || current !== generation) return;
                    localDrafts = rows;
                    menus();
                });
            }
            if (!isDraft && (id || !page.blocks.length)) offerDraft();
        }
        // A newer local draft of the page is offered by the drafts module; its answer replaces the page.
        function offerDraft() {
            const current = revision(), loaded = state.page, result = { site_id: id, page: name, version, pages };
            ed.drafts?.offer(id, name, loaded, version)?.then(draft => {
                if (!draft || !shell || lock || busy || current !== revision()) return;
                replace(draft.page, draft.copy ? {} : result, true, draft);
            }).catch(() => {});
        }

        function bytes(html) {
            return new TextEncoder().encode(html).length;
        }
        async function save(expected = revision()) {
            if (busy || lock || !shell || expected !== revision() || !state.page.blocks.length) return false;
            let html;
            try { html = B.serialize(state.page); }
            catch (_) { message('invalid', true); return false; }
            if (bytes(html) > pageLimit) { message('tooLarge', true); return false; }
            busy = true;
            mergeKey = '';
            update();
            message('saving');
            try {
                const result = await api(endpoint, { method: 'POST', signal: lifetime.signal,
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ site_id: id, page: name, version, html }) });
                if (!shell || expected !== revision()) return false;
                if (!result?.site_id || !result.version || name !== result.page || (id && result.site_id !== id)) throw new Error();
                saved = B.clone(state.page);
                version = result.version;
                if (!id) ed.drafts?.clear(0, name);
                id = result.site_id;
                if (!pages.includes(name)) pages.push(name);
                ed.drafts?.clear(id, name);
                localDrafts.delete(name);
                menus();
                message('saved');
                // The normal selection callback refreshes details, history and
                // preview. A local save never publishes to a deployment target.
                studioSites?.setSelected(id);
                const refresh = studioSites?.load();
                refresh?.then(() => { if (shell) menus(); }).catch(() => {});
                return true;
            } catch (err) {
                message(({ 409: 'conflict', 403: 'readonly', 413: 'tooLarge', 422: 'invalid', 503: 'workspace' })[err.status] || 'failed', true);
                return false;
            } finally { busy = false; update(); }
        }

        function inspect() {
            return { dirty: dirty(), revision: revision(), title: label('builder'), label: state.page?.title || name };
        }
        async function canLeave() {
            if (busy) return false;
            if (!dirty()) return true;
            const current = inspect();
            const choice = context.decideSessionAction ? await context.decideSessionAction(current)
                : await confirmDialog?.(label('builder'), label('discard')) ? 'keep' : 'cancel';
            if (!shell || current.revision !== revision()) return false;
            return choice === 'keep' || (choice === 'save' && await save(current.revision));
        }

        async function openPage(filename, site = id, initial = false, jump = '') {
            if (busy || (!initial && !await canLeave())) { if (shell) menus(); return; }
            if (!site) {
                replace(B.newPage('', label, lang));
                message('');
                return;
            }
            const local = site === id && !pages.includes(filename) && localDrafts.get(filename);
            if (local && !lock) {
                replace(local.page, { site_id: id, page: filename, pages }, true, local);
                message('');
                return;
            }
            const preview = state.preview;
            busy = true;
            update(); message('loading');
            try {
                const data = await api(endpoint + '?site_id=' + encodeURIComponent(site) + '&page=' + encodeURIComponent(filename), { signal: lifetime.signal });
                if (!shell) return;
                if (data?.site_id !== site || data.page !== filename || !data.version) throw new Error();
                const page = B.parse(data.html);
                replace(page, data);
                if (preview) { state.preview = true; canvas.draw(); ed.overlay?.update(); }
                else if (jump) {
                    B.walk(page, (_, path) => { if (path === jump) select(path, { scroll: true }); });
                }
                message('');
            } catch (err) {
                if (!shell) return;
                menus();
                message(err.status === 503 ? 'workspace' : 'protected', true);
            } finally { busy = false; update(); }
        }

        async function importPage(file) {
            if (!file || busy || lock || !await canLeave()) return;
            busy = true; update();
            try {
                if (file.size > pageLimit + 128) throw new Error();
                const source = (await file.text()).replace(/\n<!-- AuraGo SHA256 [a-f0-9]{64} -->$/, '');
                if (shell) replace(B.parse(source), {}, true);
                message('');
            } catch (_) { message('protected', true); }
            finally { busy = false; update(); }
        }
        function downloadBlob(blob, filename) {
            const url = URL.createObjectURL(blob);
            const link = document.createElement('a');
            link.href = url; link.download = filename;
            link.click();
            setTimeout(() => URL.revokeObjectURL(url), 30000);
        }
        function download() {
            try {
                const html = B.serialize(state.page);
                downloadBlob(new Blob([html], { type: 'text/html;charset=utf-8' }), name);
            } catch (_) { message('invalid', true); }
        }
        async function collect(exportZip, signal) {
            const files = [], results = new Map();
            const versions = {};
            const encoder = new TextEncoder();
            let size = 0;
            async function fetchPage(file) {
                if (!B.filename.test(file)) throw new Error();
                const data = await api(endpoint + '?site_id=' + encodeURIComponent(id) + '&page=' + encodeURIComponent(file), { signal });
                if (signal.aborted || data?.site_id !== id || data.page !== file || !data.version) throw new Error();
                return data;
            }
            // Include the active draft even when it has never been saved.
            const first = id ? await fetchPage('index.html') : null;
            if (first?.pages) pages = first.pages;
            const list = names();
            if (list.length > 300) throw new Error();
            for (const file of list) {
                const current = file === name;
                const data = current ? null : file === 'index.html' ? first : await fetchPage(file);
                const page = current ? state.page : B.parse(data.html);
                const bytes = encoder.encode(current ? B.serialize(page) : data.html);
                versions[file] = current ? version : data.version;
                size += bytes.length;
                if (size > 64 * 1024 * 1024) throw new Error();
                if (exportZip) files.push([file,bytes]);
                else results.set(file, W.check(page, list, pageLimit));
            }
            return { files, results, versions, size };
        }
        async function website(exportZip) {
            const { signal } = lifetime;
            busy = true;
            update();
            message('loading');
            try {
                const {files, results} = await collect(exportZip,signal);
                if (signal.aborted) return;
                if (exportZip) downloadBlob(W.zip(files), 'website.zip');
                else reports = results;
                menus();
                message('');
            } catch (_) {
                if (!signal.aborted) message('collectFailed', true);
            } finally { if (!signal.aborted) { busy = false; update(); } }
        }
        function publish() {
            if (lock || busy || publication || !state.page.blocks.length) return;
            ed.inspector.hideFormat();
            cancelGesture();
            const expected = revision();
            publication = window.HomepageStudioPublish.open({
                shell, api, label, tr, title:state.page.title, lifetime:lifetime.signal,
                collect:signal => collect(false,signal),
                done() { publication = null; update(); },
                async submit(submitRequest, versions, signal) {
                    if (busy || lock || expected !== revision() || signal.aborted) return {state:'changed'};
                    if ((!version || dirty()) && !await save(expected)) {
                        return {state:'saveFailed',saveError:shell && q('.hpb-message').textContent};
                    }
                    if (signal.aborted || lock || !shell || expected !== revision()) return {state:'changed'};
                    busy = true;
                    update();
                    try {
                        const result = await submitRequest({site_id:id,versions:{...versions,[name]:version}});
                        if (!signal.aborted) studioSites?.load()?.catch(() => {});
                        return result;
                    } finally {
                        busy = false;
                        if (shell) update();
                    }
                }
            });
            update();
        }

        // Device and zoom. The canvas owns the geometry; the builder owns the values and the controls.
        function setDevice(device) {
            if (device && device !== state.device) canvas.device(device);
        }
        function setZoom(value, anchor) {
            canvas.zoom(value, anchor);
            q('.hpb-zoommenu').hidden = true;
            q('[data-zoom-value]').setAttribute('aria-expanded', 'false');
        }

        function panel(key) {
            shell.dataset.panel = shell.dataset.panel === key ? '' : key;
            for (const name of ['blocks', 'props']) q('[data-do="' + name + '"]').setAttribute('aria-pressed', String(shell.dataset.panel === name));
        }
        async function act(key) {
            if (busy) return;
            switch (key) {
                case 'blocks': case 'props': panel(key); break;
                case 'sizes': if (shell.dataset.panel !== 'blocks') panel('blocks'); q('[data-tab=checks]').click(); break;
                case 'close': if (await canLeave()) close(); break;
                case 'save': await save(); break;
                case 'publish': publish(); break;
                case 'undo': case 'redo': if (!ed.media?.active()) step(key === 'undo'); break;
                case 'page': select(''); break;
                case 'export': download(); break;
                case 'scan': case 'zip': await website(key === 'zip'); break;
                case 'copy': case 'paste': case 'pasteStyle': ed.arrange?.run(key); break;
                case 'guides':
                    state.guides = !state.guides;
                    ed.overlay?.update();
                    update();
                    break;
                case 'help': ed.arrange?.help(); break;
                case 'import': if (!lock) q('[data-import]').click(); break;
                case 'preview':
                    if (lock) return;
                    ed.inspector.hideFormat();
                    cancelGesture();
                    state.preview = !state.preview;
                    canvas.draw();
                    ed.overlay?.update();
                    update(); break;
                case 'newPage':
                    q('.hpb-new').hidden = false;
                    q('[data-slug]').focus(); break;
                case 'cancel': q('.hpb-new').hidden = true; break;
                case 'create': {
                    if (lock) return;
                    const slug = q('[data-slug]').value.trim().toLowerCase().replace(/\.html$/, '');
                    const filename = slug + '.html';
                    if (!B.filename.test(filename) || filename === name || pages.includes(filename)) { message('badName', true); return; }
                    if (ed.drafts) {
                        const stamp = revision(), rows = await ed.drafts.list(id, pages);
                        if (!shell || stamp !== revision() || busy || lock) return;
                        if (rows.has(filename)) { localDrafts = rows; await openPage(filename); return; }
                    }
                    if (!await canLeave()) return;
                    const layout = q('[data-reuse]').value;
                    const blocks = layout === 'duplicate' ? state.page.blocks :
                        layout === 'reuse' ? state.page.blocks.filter(b => ['nav','footer'].includes(b.type)) : [];
                    const page = { ...state.page, blocks: structuredClone(blocks), title: slug, description: '' };
                    replace(page, { site_id: id, page: filename, pages }, true);
                    q('.hpb-new').hidden = true;
                    q('[data-slug]').value = '';
                    message('');
                    break;
                }
                case 'delete': case 'duplicate':
                    if (state.paths.length > 1 && ed.arrange) ed.arrange.run(key);
                    else ed.inspector.mutate(key);
                    break;
                default: ed.inspector.mutate(key);
            }
        }
        function templates(trigger) {
            if (dismissGallery || lock || state.preview || busy) return;
            ed.inspector.hideFormat();
            cancelGesture();
            const expected = revision();
            dismissGallery = window.HomepageStudioGallery.open({
                shell, trigger, label, lang, signal:lifetime.signal, occupied:!!state.page.blocks.length || dirty(),
                done() { dismissGallery = null; },
                apply(page) {
                    if (lock || busy || state.preview || expected !== revision()) return;
                    if (shell.dataset.panel) panel(shell.dataset.panel);
                    q('.hpb-new').hidden = true;
                    commit(() => { state.page = page; state.paths = []; state.slot = state.group = ''; });
                    q('.hpb-stage').scrollTop = 0;
                    q('.hpb-props').scrollTop = 0;
                    q('[data-do=undo]').focus({ preventScroll:true });
                }
            });
        }
        function click(e) {
            const el = e.target.closest('button');
            if (!el || el.disabled) return;
            if ('msg' in el.dataset) { message(''); return; }
            if (busy) return;
            const data = el.dataset;
            if (!el.closest('.hpb-zoom')) q('.hpb-zoommenu').hidden = true;
            if ('gallery' in data) { templates(el); return; }
            if ('ai' in data) { ed.media?.ai(el); return; }
            if ('zoomValue' in data) {
                const menu = q('.hpb-zoommenu');
                menu.hidden = !menu.hidden;
                el.setAttribute('aria-expanded', String(!menu.hidden));
                return;
            }
            if (data.zoom) setZoom(['in', 'out', 'fit'].includes(data.zoom) ? data.zoom : Number(data.zoom));
            if (data.crumb !== undefined) select(data.crumb, { scroll: true });
            ed.inspector.click(el);
            if ('do' in data) act(data.do);
            if (data.device) setDevice(data.device);
            if (data.column) {
                select(state.path, { slot: data.column });
                q('[data-tab=blocks]').click();
                if (shell.dataset.panel) panel('blocks');
            }
            if (data.layout) {
                const page = B.newPage(data.layout, label, lang);
                commit(p => { Object.assign(p, page); state.paths = []; state.slot = state.group = ''; });
            }
        }
        function keyboardMenu() {
            const el = canvas.el(state.path), rect = el?.getBoundingClientRect();
            if (!rect) return;
            const path = state.path;
            const hit = { path, kind: !path.includes('.') ? 'section' : B.inFree(state.page, path) ? 'item' : 'block', section: Number(path.split('.')[0]), el };
            ed.arrange?.menu({ clientX: rect.left + Math.min(rect.width / 2, 48), clientY: rect.top + Math.min(rect.height, 28), target: el,
                preventDefault() {}, stopPropagation() {} }, hit);
        }
        function keydown(e) {
            if (e.isComposing) return;
            const ctrl = e.metaKey || e.ctrlKey;
            const key = e.key.toLowerCase();
            const path = e.composedPath();
            const modal = !!ed.media?.active();
            const typing = path.some(el => el.isContentEditable || el.matches?.('input,textarea,select'));
            const entry = path.some(el => el.isContentEditable || el.matches?.('textarea,input:not([type=checkbox],[type=radio],[type=range],[type=button],[type=color],[type=file])'));
            let action = '';
            if (key === 'escape') {
                e.stopPropagation();
                if (!q('.hpb-zoommenu').hidden) { e.preventDefault(); q('.hpb-zoommenu').hidden = true; q('[data-zoom-value]').focus(); return; }
                if (!q('.hpb-new').hidden) action = 'cancel';
                else if (state.preview) action = 'preview';
                else if (shell.dataset.panel) action = shell.dataset.panel;
            }
            if (key === 'contextmenu' || (e.shiftKey && key === 'f10')) {
                if (!typing && ed.canEdit() && state.path) { e.preventDefault(); e.stopPropagation(); keyboardMenu(); }
                return;
            }
            if (!action && !typing && !modal && !(['enter', ' '].includes(key) && path.some(el => el.matches?.('button,summary'))) && ed.arrange?.keydown(e)) {
                e.preventDefault(); e.stopPropagation();
                return;
            }
            if (ctrl && key === 's') action = 'save';
            else if ((modal || entry) && ctrl && ['z', 'y'].includes(key)) action = '';
            else if (ctrl && key === 'z') action = e.shiftKey ? 'redo' : 'undo';
            else if (ctrl && key === 'y') action = 'redo';
            else if (ctrl && ['+', '=', '-', '_', '0'].includes(e.key)) {
                e.preventDefault(); e.stopPropagation();
                setZoom(e.key === '0' ? 'fit' : '+='.includes(e.key) ? 'in' : 'out');
                return;
            }
            if (action) { e.preventDefault(); e.stopPropagation(); act(action); }
        }

        function mount() {
            if (shell || lock || studio.disposed) return;
            shell = document.createElement('section');
            shell.className = 'hpb';
            shell.setAttribute('aria-label', label('builder'));
            lifetime = new AbortController();
            const { signal } = lifetime;
            Object.assign(state, { device: 'desktop', zoom: 'fit', guides: true });
            const zoomItems = [['0.5', '50%'], ['0.75', '75%'], ['1', '100%'], ['fit', label('zoomFit')]];
            shell.innerHTML = `
                <div class="hpb-tools">
                    <div class="hpb-tg hpb-tg-nav">
                        ${button('close','arrow-left','close')}
                        <strong>${esc(label('builder'))}</strong>
                        <select data-sites aria-label="${esc(label('sites'))}"></select>
                        <select data-pages aria-label="${esc(label('page'))}"></select>
                        ${button('newPage','plus')}
                    </div>
                    <div class="hpb-tg hpb-tg-edit">
                        ${button('undo','undo-2')}${button('redo','redo-2')}
                        <div class="hpb-devices" role="group">${[['fluid','move-horizontal'], ['desktop','monitor'], ['tablet','tablet'], ['mobile','smartphone']].map(([key, icon]) =>
                            `<button type="button" aria-pressed="${key === state.device}" aria-label="${esc(label(key))}" title="${esc(label(key))}" data-device="${key}">${Ic.svg(icon)}</button>`).join('')}</div>
                        <div class="hpb-zoom" role="group" aria-label="${esc(label('zoom'))}">
                            <button type="button" data-zoom="out" title="${esc(label('zoomOut'))} (Ctrl+-)" aria-label="${esc(label('zoomOut'))}">${Ic.svg('minus')}</button>
                            <button type="button" class="hpb-zoomval" data-zoom-value aria-haspopup="true" aria-expanded="false" title="${esc(label('zoom'))}" aria-label="${esc(label('zoom'))}"><span></span>${Ic.svg('chevron-down', { size: 14 })}</button>
                            <button type="button" data-zoom="in" title="${esc(label('zoomIn'))} (Ctrl++)" aria-label="${esc(label('zoomIn'))}">${Ic.svg('plus')}</button>
                            <div class="hpb-zoommenu" role="group" aria-label="${esc(label('zoom'))}" hidden>${zoomItems.map(([value, text]) =>
                                `<button type="button" data-zoom="${value}" aria-pressed="false">${esc(text)}${value === 'fit' ? ' <small>Ctrl+0</small>' : ''}</button>`).join('')}</div>
                        </div>
                        ${button('guides','ruler')}
                    </div>
                    <div class="hpb-tg hpb-tg-out">
                        ${button('import','upload')}<input type="file" hidden data-import accept=".html,text/html" data-vd-picker="homepage-studio" data-vd-picker-path="Documents">
                        ${button('export','download')}${button('zip','file-archive')}${button('preview','eye','preview',true)}${button('save','save','save',true)}
                        ${button('publish','rocket','publish',true)}
                    </div>
                </div>
                <div class="hpb-new" hidden>
                    <label>${esc(label('newPage'))} <input data-slug placeholder="studio" maxlength="63">.html</label>
                    <select data-reuse aria-label="${esc(label('layout'))}">${options(['blank','reuse','duplicate'].map(key => [key,label(key)]), 'blank')}</select>
                    ${button('create','plus','create',true)}${button('cancel','x','cancel',true)}
                </div>
                <div class="hpb-work">
                    <div class="hpb-message" role="status" hidden></div>
                    <div class="hpb-small">${button('blocks','layout-dashboard','blocks',true)}${button('props','sliders-horizontal','props',true)}</div>
                    <aside class="hpb-library">
                        <button type="button" class="hpb-gallery" data-gallery>${Ic.svg('layout-dashboard')}${esc(label('tpl_gallery'))}</button>
                        <div class="hpb-tabs"></div>
                        <h3></h3>
                        <input type="search" data-search placeholder="${esc(label('search'))}" aria-label="${esc(label('search'))}">
                        <div class="hpb-blocks">
                            <div class="hpb-palette" lang="${lang}" aria-label="${esc(label('elements'))}"></div>
                            <div class="hpb-sections" aria-label="${esc(label('sections'))}"></div>
                        </div>
                        <div class="hpb-layers" aria-label="${esc(label('layers'))}" hidden></div>
                        <div class="hpb-list" hidden></div>
                        <div class="hpb-clipboard">${button('copy','copy','copy',true)}${button('paste','plus','paste',true)}${button('pasteStyle','pipette','pasteStyle',true)}</div>
                    </aside>
                    <div class="hpb-stage">
                        <div class="hpb-world"><div class="hpb-paper"></div><div class="hpb-overlay"></div></div>
                        <div class="hpb-empty">
                            <div class="hpb-empty-art" aria-hidden="true"><div></div><i></i><i></i><i></i></div>
                            <h2>${esc(label('hint'))}</h2>
                            <button type="button" class="hpb-gallery" data-gallery>${Ic.svg('layout-dashboard')}${esc(label('tpl_browse'))} →</button>
                            <div class="hpb-templates">
                                <button type="button" data-layout="portfolio"><span></span>${esc(label('portfolio'))}</button>
                                <button type="button" data-layout="service"><span></span>${esc(label('service'))}</button>
                            </div>
                        </div>
                    </div>
                    <aside class="hpb-settings">
                        <div class="hpb-context"></div>
                        <div class="hpb-props"></div>
                    </aside>
                </div>
                <div class="hpb-foot"><span class="hpb-dirty" title="${esc(label('unsaved'))}">● ${esc(label('unsaved'))}</span><span class="hpb-file"></span>
                    <nav class="hpb-crumbs" aria-label="${esc(label('breadcrumb'))}"></nav>
                    <span class="hpb-flex"></span>
                    <button type="button" class="hpb-size" data-do="sizes" title="${esc(label('pageSize'))}" aria-label="${esc(label('pageSize'))}"><span class="hpb-bar"><i></i></span><span></span></button>
                    ${button('help','circle-question-mark')}</div>`;
            root.classList.add('hpb-open');
            root.append(shell);
            canvas = ed.canvas = window.HomepageStudioCanvas.create(ed);
            ed.inspector = I.create(ed);
            ed.overlay = window.HomepageStudioOverlay?.create(ed);
            ed.drag = window.HomepageStudioDrag?.create(ed);
            ed.arrange = window.HomepageStudioArrange?.create(ed);
            refreshPanel = W.sidebar({ shell, label, state, commit, canEdit: ed.canEdit, button, pictures: () => ed.media?.sizes(), optimise: () => ed.media?.optimise(), jump(path, file) {
                if (busy) return;
                if (file && file !== name) openPage(file, id, false, path);
                else select(path, { scroll: true });
                if (shell.dataset.panel === 'blocks') panel('props');
            } });
            ed.layers = window.HomepageStudioLayers?.create(ed, q('.hpb-layers'));
            ed.sections = window.HomepageStudioSections?.create(ed, q('.hpb-sections'));
            ed.media = window.HomepageStudioMedia?.create(ed);
            ed.drafts = window.HomepageStudioDrafts?.create(ed);
            canvas.device(state.device);
            ed.palette = window.HomepageStudioPalette?.create(ed);
            replace(B.newPage('', label, lang));
            canvas.zoom(state.zoom);
            update();
            ed.media?.check();
            shell.addEventListener('keydown', keydown, { signal });
            document.addEventListener('copy', onCopy, { capture: true, signal });
            document.addEventListener('paste', onPaste, { signal });
            shell.addEventListener('click', click, { signal });
            q('.hpb-stage').addEventListener('contextmenu', e => {
                if (ed.drag?.active()) { e.preventDefault(); return; }
                if (!ed.canEdit() || ed.media?.active()) return;
                const hit = canvas.hit(e.clientX, e.clientY), editing = canvas.editing?.();
                if (editing && hit?.path === editing.path) return;
                e.preventDefault();
                if (!hit) return;
                if (hit.path && !state.paths.includes(hit.path)) select(hit.path);
                ed.arrange?.menu(e, hit);
            }, { signal });
            for (const type of ['mouseleave', 'focusout']) q('.hpb-message').addEventListener(type, armToast, { signal });
            document.addEventListener('pointerdown', e => {
                if (!e.target.closest?.('.hpb-zoom')) q('.hpb-zoommenu').hidden = true;
            }, { signal });
            signal.addEventListener('abort', () => { clearTimeout(meterTimer); clearTimeout(toastTimer); }, { once: true });
            // The canvas owns zoom, device and fitting; the top bar and overlay follow its events.
            ed.on('zoom', () => { update(); ed.overlay?.update(); });
            ed.on('layout', () => { readout(); ed.overlay?.update(); });
            ed.on('device', () => { ed.inspector.refresh(); ed.overlay?.update(); update(); });
            shell.addEventListener('input', e => {
                const el = e.target;
                if (el.hasAttribute('data-search')) ed.palette?.filter(el.value);
                else ed.inspector.input(el);
            }, { signal });
            shell.addEventListener('change', e => {
                const el = e.target;
                if (el.hasAttribute('data-sites')) openPage('index.html', Number(el.value));
                if (el.hasAttribute('data-pages')) openPage(el.value);
                if (el.hasAttribute('data-link') && el.value) ed.inspector.pick(el);
                if (el.hasAttribute('data-image')) ed.media?.upload(el.files[0], { path: state.path, suffix: el.dataset.image });
                if (el.hasAttribute('data-import')) importPage(el.files[0]);
                if (el.type === 'file') el.value = '';
            }, { signal });
            q('[data-do="close"]').focus();
            const current = studioSites?.getSelected() || studio.selectedSiteId;
            if (current) openPage('index.html', current, true);
            else if (studio.statusLoaded && !studio.homepageEnabled) message('workspace');
        }
        function close() {
            if (!shell) return;
            ed.drag?.cancel();
            ed.media?.dispose();
            lifetime.abort();
            shell.remove();
            root.classList.remove('hpb-open');
            shell = canvas = clip = refreshPanel = null;
            for (const key of ['canvas', 'inspector', 'overlay', 'drag', 'arrange', 'layers', 'sections', 'media', 'drafts']) ed[key] = null;
            listeners.clear();
            reports.clear();
            state.page = null;
            state.paths = [];
            state.path = state.slot = state.group = '';
            saved = null; undo = []; redo = [];
            if (!studio.disposed) launch.focus();
        }
        function policy(e) {
            if (typeof e.detail?.readonly !== 'boolean') return;
            lock = e.detail.readonly;
            launch.disabled = lock;
            if (shell) {
                cancelGesture();
                dismissGallery?.();
                if (lock) publication?.();
                if (lock) ed.media?.dispose();
                else ed.media?.check();
                state.preview = lock;
                canvas.draw();
                ed.overlay?.update();
                update();
                message(lock ? 'readonly' : '', lock);
                ed.emit('policy', { readonly: lock });
            }
        }
        launch.addEventListener('click', mount);
        document.addEventListener('aurago:desktop-policy', policy);
        context.setWindowBeforeClose?.(windowId, canLeave);
        context.registerSessionAction?.(windowId, {
            inspect, decide: snapshot => context.decideSessionAction(snapshot),
            save: async expected => await save(expected) && !dirty() ? { revision: expected } : null
        });
        return { refreshSites() { if (shell && !busy) menus(); }, dispose() {
            close();
            document.removeEventListener('aurago:desktop-policy', policy);
            context.registerSessionAction?.(windowId, null);
            context.setWindowBeforeClose?.(windowId, null);
            launch.remove();
        } };
    }

    window.HomepageStudioBuilder = { create };
})();
