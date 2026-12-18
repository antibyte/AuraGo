// WasBas Handbook window (handbook Part 0 section 8). window.WasBasManualApp ({ render, open, dispose }) shows the
// chapter fragments under /wasbas-manual/ in one desktop window:
// - a toolbar: drawer button, back, forward, search field, Open WasBas, and the PDF in a new tab;
// - a sidebar with the parts, the chapters and the sections of the open chapter; it becomes a drawer below 760px;
// - the chapter at a 72ch measure, "On this page" from 1100px, previous and next links;
// - search results for "search:<words>" anchors and for the search field (WasBasManualParts.search);
// - example buttons: Copy puts the code on the clipboard; Open in editor calls ctx.openApp('wasbas', {source}).
// An anchor is a chapter id, an anchor or a name of index.json, or "search:<words>"; anything else is searched for.
// Every navigation writes {anchor} with ctx.updateWindowContext, so session restore reopens it.
// Keys: Ctrl+K and / focus the search; Alt+Left and Alt+Right walk the window's history; Escape closes the drawer.
// Classic script; reads WasBasManualParts.search and .view, publishes window.WasBasManualApp.
(function () {
    'use strict';

    const Parts = window.WasBasManualParts = window.WasBasManualParts || {};
    const BASE = '/wasbas-manual/';
    const CHAPTER_FILE_RE = /^chapters\/[a-z0-9][a-z0-9-]*\.html$/;
    const ANCHOR_RE = /^[a-z0-9][a-z0-9-]{0,127}$/;
    const SEARCH_PREFIX = 'search:';
    const COMPILE_ERRORS_CHAPTER = 'compile-errors';
    const RUNTIME_ERRORS_CHAPTER = 'runtime-errors';
    const WB_CODE_RE = /^wb-[0-9]+$/;
    const RT_CODE_RE = /^rt-[0-9]+$/;
    const HISTORY_MAX = 100;
    const SEARCH_DELAY_MS = 140;
    const CONTEXT_DELAY_MS = 400;
    const TOAST_MS = 2200;
    const FLASH_MS = 1600;
    const SPY_OFFSET = 32;
    const SCROLL_MARGIN = 16;
    const instances = new Map();
    const chapterCache = new Map();
    let dataPromise = null;
    let searchPromise = null;
    let uidCounter = 0;

    function fetchText(url) {
        return fetch(url, { credentials: 'same-origin' }).then(res => {
            if (!res.ok) throw new Error(url + ': HTTP ' + res.status);
            return res.text();
        });
    }

    function own(table, key) {
        return table && typeof table === 'object' && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
    }

    // buildModel joins toc.json and index.json: the parts with their chapters in reading order (chapter.order is the
    // position in the whole book), the chapter map, the anchors and the names.
    function buildModel(toc, index) {
        const parts = [];
        const chapters = [];
        (toc && Array.isArray(toc.parts) ? toc.parts : []).forEach(rawPart => {
            if (!rawPart || typeof rawPart !== 'object') return;
            const part = { id: String(rawPart.id || ''), numeral: String(rawPart.numeral || ''), title: String(rawPart.title || ''), chapters: [] };
            (Array.isArray(rawPart.chapters) ? rawPart.chapters : []).forEach(raw => {
                if (!raw || typeof raw.id !== 'string' || !ANCHOR_RE.test(raw.id) || !CHAPTER_FILE_RE.test(String(raw.file || ''))) return;
                const chapter = {
                    id: raw.id,
                    label: String(raw.label || ''),
                    title: String(raw.title || raw.id),
                    file: String(raw.file),
                    sections: (Array.isArray(raw.sections) ? raw.sections : [])
                        .filter(s => s && typeof s.id === 'string' && ANCHOR_RE.test(s.id))
                        .map(s => ({ id: s.id, title: String(s.title || s.id), level: Number(s.level) || 2 })),
                    part,
                    order: chapters.length
                };
                part.chapters.push(chapter);
                chapters.push(chapter);
            });
            if (part.chapters.length) parts.push(part);
        });
        const table = value => (value && typeof value === 'object' ? value : {});
        return { parts, chapters, byId: new Map(chapters.map(ch => [ch.id, ch])), anchors: table(index && index.anchors), names: table(index && index.names) };
    }

    // The book data is shared by every handbook window; a failed load is retried by the next request.
    function loadData() {
        if (!dataPromise) {
            dataPromise = Promise.all([fetchText(BASE + 'toc.json'), fetchText(BASE + 'index.json')])
                .then(([toc, index]) => buildModel(JSON.parse(toc), JSON.parse(index)));
            dataPromise.catch(() => {
                dataPromise = null;
            });
        }
        return dataPromise;
    }

    function loadSearch() {
        if (!searchPromise) {
            searchPromise = fetchText(BASE + 'search.json').then(text => {
                const data = JSON.parse(text);
                return Parts.search.prepare(data && data.docs);
            });
            searchPromise.catch(() => {
                searchPromise = null;
            });
        }
        return searchPromise;
    }

    function loadChapter(chapter) {
        let pending = chapterCache.get(chapter.file);
        if (!pending) {
            pending = fetchText(BASE + chapter.file);
            chapterCache.set(chapter.file, pending);
            pending.catch(() => chapterCache.delete(chapter.file));
        }
        return pending;
    }

    function locate(model, id) {
        if (!ANCHOR_RE.test(id)) return null;
        const chapter = model.byId.get(id);
        if (chapter) return { chapter, target: '' };
        const hit = own(model.anchors, id);
        const owner = hit && typeof hit.chapter === 'string' ? model.byId.get(hit.chapter) : null;
        return owner ? { chapter: owner, target: id } : null;
    }

    // resolve maps an anchor to {chapter, target} or {search}. "" is the first chapter and "search:<words>" a search.
    // Otherwise it tries a chapter id, an anchor of index.json, then a name of index.json (F1 words); anything else is
    // searched for.
    function resolve(model, raw) {
        const value = String(raw == null ? '' : raw).trim();
        if (!value) return { chapter: model.chapters[0], target: '' };
        const key = value.toLowerCase();
        if (key.startsWith(SEARCH_PREFIX)) return { search: value.slice(SEARCH_PREFIX.length).trim() };
        const named = own(model.names, key);
        const found = locate(model, key) || (typeof named === 'string' ? locate(model, named) : null);
        if (found) return found;
        // An undocumented WB code or runtime error opens its appendix chapter instead of a useless search.
        const compile = model.byId.get(COMPILE_ERRORS_CHAPTER);
        let fallback = null;
        if (WB_CODE_RE.test(key)) fallback = compile;
        else if (RT_CODE_RE.test(key)) fallback = model.byId.get(RUNTIME_ERRORS_CHAPTER) || compile;
        return fallback ? { chapter: fallback, target: '' } : { search: value };
    }

    function createApp(container, windowId, context) {
        const ctx = context || {};
        const V = Parts.view;
        const S = Parts.search;
        const t = (key, vars) => V.fill(typeof ctx.t === 'function' ? ctx.t(key, vars) : key, vars);
        const uid = 'wbm-' + (++uidCounter);
        const controller = new AbortController();
        const signal = controller.signal;
        const state = {
            model: null,
            chapter: null, // the mounted chapter; null while search results or a status panel show
            mode: '', // 'chapter', 'search' or 'state'
            current: '', // the anchor the window shows (root data-anchor, window context)
            lastChapter: '', // the last chapter anchor, where an emptied search returns
            requested: '', // the anchor of the last show, for "Try again"
            history: [],
            pos: -1,
            token: 0, // bumped by every show, so the answer of an older one is dropped
            pending: Promise.resolve(),
            headings: [], // [{id, el}]: the level 2 and 3 headings of the mounted chapter, in document order
            pinned: null, // {id, top}: after a jump the scroll spy keeps the anchor while the scroll position stays
            flashEl: null,
            spyFrame: 0,
            contextTimer: 0,
            searchTimer: 0,
            toastTimer: 0,
            flashTimer: 0,
            doneTimer: 0,
            disposed: false
        };

        const root = document.createElement('div');
        root.className = 'wbm-root wbm-app';
        root.dataset.wbm = 'app';
        root.dataset.anchor = '';
        root.dataset.busy = 'false';
        root.dataset.drawer = 'closed';
        root.dataset.scheme = V.lightScheme() ? 'light' : 'dark';
        root.innerHTML = V.shell(t, uid);
        container.innerHTML = '';
        container.appendChild(root);
        const nodes = {};
        ['menu', 'back', 'forward', 'search', 'nav', 'scrim', 'main', 'content', 'pager', 'onpage', 'toast'].forEach(name => {
            nodes[name] = root.querySelector('[data-wbm="' + name + '"]');
        });
        const observer = typeof MutationObserver === 'function' && document.body
            ? new MutationObserver(() => {
                root.dataset.scheme = V.lightScheme() ? 'light' : 'dark';
            })
            : null;

        // ---- Context and history ----

        function writeContext(anchor) {
            state.contextTimer = 0;
            if (typeof ctx.updateWindowContext === 'function') ctx.updateWindowContext(windowId, { anchor });
        }

        // setCurrent records the anchor the window shows. It updates the root attribute, the history entry and the
        // window context: at once after a navigation, debounced while the scroll spy or typing moves it.
        function setCurrent(anchor, quiet) {
            state.current = anchor;
            root.dataset.anchor = anchor;
            if (state.pos >= 0) state.history[state.pos] = anchor;
            if (state.mode === 'chapter') state.lastChapter = anchor;
            clearTimeout(state.contextTimer);
            state.contextTimer = 0;
            if (quiet) state.contextTimer = setTimeout(() => writeContext(state.current), CONTEXT_DELAY_MS);
            else writeContext(anchor);
        }

        function syncHistoryButtons() {
            nodes.back.disabled = state.pos <= 0;
            nodes.forward.disabled = state.pos < 0 || state.pos >= state.history.length - 1;
        }

        // record adds an anchor to the history. Repeating the current anchor, or a search after a search (typing),
        // replaces the entry; a push drops the forward entries.
        function record(anchor, how) {
            if (how === 'none') return;
            const here = state.pos >= 0 ? state.history[state.pos] : null;
            const replace = how === 'replace' || here === anchor || (here != null && here.startsWith(SEARCH_PREFIX) && anchor.startsWith(SEARCH_PREFIX));
            if (replace && state.pos >= 0) {
                state.history[state.pos] = anchor;
            } else {
                state.history = state.history.slice(0, state.pos + 1);
                state.history.push(anchor);
                if (state.history.length > HISTORY_MAX) state.history.shift();
                state.pos = state.history.length - 1;
            }
            syncHistoryButtons();
        }

        // go navigates: options.history is 'push' (default), 'replace' or 'none'; options.focus moves the keyboard
        // focus to the content; options.typing keeps the focus and the text of the search field.
        function go(anchor, options) {
            const o = options || {};
            if (!o.typing) {
                clearTimeout(state.searchTimer);
                state.searchTimer = 0;
            }
            const value = String(anchor == null ? '' : anchor).trim();
            record(value, o.history || 'push');
            state.pending = show(value, o).catch(err => {
                console.error('WasBas Handbook:', err);
                if (!state.disposed) panel('error', t('wasbas.manual.load_failed'), true);
            });
            return state.pending;
        }

        function step(delta) {
            const next = state.pos + delta;
            if (next < 0 || next >= state.history.length) return;
            state.pos = next;
            syncHistoryButtons();
            go(state.history[next], { history: 'none' });
        }

        // ---- Showing anchors ----

        function panel(kind, text, retry) {
            state.mode = 'state';
            state.chapter = null;
            state.headings = [];
            state.pinned = null;
            root.dataset.busy = 'false';
            nodes.content.innerHTML = V.state(kind, text, retry ? t('wasbas.manual.retry') : '');
            nodes.pager.innerHTML = '';
            nodes.onpage.innerHTML = '';
        }

        async function ensureModel() {
            if (state.model) return state.model;
            const model = await loadData();
            if (!state.disposed && !state.model) {
                state.model = model;
                nodes.nav.innerHTML = V.nav(model);
            }
            return model;
        }

        async function show(anchor, o) {
            const token = ++state.token;
            state.requested = anchor;
            let model;
            try {
                if (!state.model && !nodes.content.firstChild) panel('loading', t('wasbas.manual.loading'), false);
                model = await ensureModel();
            } catch (err) {
                if (token === state.token && !state.disposed) panel('error', t('wasbas.manual.load_failed'), true);
                return;
            }
            if (token !== state.token || state.disposed) return;
            if (!model.chapters.length) {
                panel('empty', t('wasbas.manual.empty'), false);
                return;
            }
            let where = resolve(model, anchor);
            if (where.search != null && !where.search) where = resolve(model, state.lastChapter);
            if (where.search != null) await showSearch(token, where.search, o);
            else await showChapter(token, where, o);
        }

        async function showChapter(token, where, o) {
            const chapter = where.chapter;
            if (state.chapter !== chapter) {
                root.dataset.busy = 'true'; // the old page stays until the new one is ready: no flash of a blank page
                let html;
                try {
                    html = await loadChapter(chapter);
                } catch (err) {
                    if (token === state.token && !state.disposed) panel('error', t('wasbas.manual.chapter_failed'), true);
                    return;
                }
                if (token !== state.token || state.disposed) return;
                mountChapter(chapter, html);
            }
            root.dataset.busy = 'false';
            state.mode = 'chapter';
            if (!o.typing && nodes.search.value) nodes.search.value = '';
            scrollToTarget(where.target);
            const heading = headingFor(where.target);
            markSection(heading ? heading.id : '');
            setCurrent(where.target || chapter.id, false);
            if (o.focus) nodes.main.focus({ preventScroll: true });
        }

        function mountChapter(chapter, html) {
            const template = document.createElement('template');
            template.innerHTML = html;
            const fragment = template.content;
            fragment.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.dataset.i18n || '';
                if (!key.startsWith('wasbas.manual.')) return;
                const text = t(key);
                if (text && text !== key) el.textContent = text;
            });
            fragment.querySelectorAll('[data-i18n-title]').forEach(el => {
                const key = el.dataset.i18nTitle || '';
                if (!key.startsWith('wasbas.manual.')) return;
                const text = t(key);
                if (text && text !== key) el.title = text;
            });
            fragment.querySelectorAll('a[href]').forEach(link => {
                const href = link.getAttribute('href') || '';
                if (href.startsWith('#')) {
                    if (!link.dataset.anchor) link.dataset.anchor = href.slice(1);
                } else {
                    link.target = '_blank';
                    link.rel = 'noopener noreferrer';
                }
            });
            fragment.querySelectorAll('img').forEach(img => {
                img.loading = 'lazy';
                img.decoding = 'async';
            });
            nodes.content.replaceChildren(fragment);
            state.chapter = chapter;
            state.pinned = null;
            state.headings = chapter.sections.filter(s => s.level === 2 || s.level === 3)
                .map(s => ({ id: s.id, el: nodes.content.querySelector('[id="' + s.id + '"]') }))
                .filter(h => h.el);
            markChapter(chapter);
            nodes.onpage.innerHTML = V.onPage(chapter, t);
            const list = state.model.chapters;
            nodes.pager.innerHTML = V.pager(list[chapter.order - 1] || null, list[chapter.order + 1] || null, t);
        }

        function chapterTitle(id) {
            const chapter = state.model ? state.model.byId.get(id) : null;
            return chapter ? chapter.title : '';
        }

        async function showSearch(token, q, o) {
            let entries;
            try {
                entries = await loadSearch();
            } catch (err) {
                if (token === state.token && !state.disposed) panel('error', t('wasbas.manual.load_failed'), true);
                return;
            }
            if (token !== state.token || state.disposed) return;
            state.mode = 'search';
            state.chapter = null;
            state.headings = [];
            state.pinned = null;
            root.dataset.busy = 'false';
            nodes.content.innerHTML = V.results(S.query(entries, q), q, t, chapterTitle);
            nodes.pager.innerHTML = '';
            nodes.onpage.innerHTML = '';
            markChapter(null);
            nodes.main.scrollTop = 0;
            if (!o.typing && nodes.search.value.trim() !== q) nodes.search.value = q;
            setCurrent(SEARCH_PREFIX + q, !!o.typing);
            if (o.focus) nodes.main.focus({ preventScroll: true });
        }

        // ---- Scrolling, marks and the scroll spy ----

        // reveal scrolls box just enough to show el; it never scrolls the desktop around the window.
        function reveal(box, el) {
            const outer = box.getBoundingClientRect();
            const inner = el.getBoundingClientRect();
            if (inner.top < outer.top + 8) box.scrollTop -= outer.top + 8 - inner.top;
            else if (inner.bottom > outer.bottom - 8) box.scrollTop += inner.bottom - outer.bottom + 8;
        }

        function scrollToTarget(id) {
            const main = nodes.main;
            const el = id ? nodes.content.querySelector('[id="' + id + '"]') : null;
            if (el) main.scrollTop = Math.max(0, el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - SCROLL_MARGIN);
            else main.scrollTop = 0;
            state.pinned = { id: el ? id : '', top: main.scrollTop };
            if (el) flashElement(el);
        }

        function flashElement(el) {
            clearTimeout(state.flashTimer);
            if (state.flashEl) state.flashEl.classList.remove('wbm-flash');
            el.classList.remove('wbm-flash');
            el.getBoundingClientRect(); // a fresh layout restarts the animation
            el.classList.add('wbm-flash');
            state.flashEl = el;
            state.flashTimer = setTimeout(() => {
                el.classList.remove('wbm-flash');
                state.flashEl = null;
            }, FLASH_MS);
        }

        // headingFor returns the last level 2 or 3 heading at or before the element with the given id.
        function headingFor(id) {
            const el = id ? nodes.content.querySelector('[id="' + id + '"]') : null;
            if (!el) return null;
            let found = null;
            for (const heading of state.headings) {
                if (heading.el === el || (heading.el.compareDocumentPosition(el) & Node.DOCUMENT_POSITION_FOLLOWING)) found = heading;
                else break;
            }
            return found;
        }

        function toggleCurrent(el, value, on) {
            if (on) el.setAttribute('aria-current', value);
            else el.removeAttribute('aria-current');
        }

        // markChapter marks the chapter in the sidebar and lists its sections under it (null: nothing is current).
        function markChapter(chapter) {
            nodes.nav.querySelectorAll('.wbm-nav-sections').forEach(el => el.remove());
            let active = null;
            nodes.nav.querySelectorAll('.wbm-nav-link').forEach(link => {
                const on = !!chapter && link.dataset.anchor === chapter.id;
                toggleCurrent(link, 'page', on);
                if (on) active = link;
            });
            if (active) {
                active.insertAdjacentHTML('afterend', V.sections(chapter));
                reveal(nodes.nav, active);
            }
        }

        // markSection marks a heading in "On this page" and its level 2 section in the sidebar.
        function markSection(id) {
            let owner = '';
            if (id && state.chapter) {
                for (const s of state.chapter.sections) {
                    if (s.level === 2) owner = s.id;
                    if (s.id === id) break;
                }
            }
            nodes.onpage.querySelectorAll('.wbm-onpage-link').forEach(link => {
                const on = link.dataset.anchor === id;
                toggleCurrent(link, 'location', on);
                if (on) reveal(nodes.onpage, link);
            });
            nodes.nav.querySelectorAll('.wbm-nav-section').forEach(link => toggleCurrent(link, 'location', !!owner && link.dataset.anchor === owner));
        }

        function spy() {
            state.spyFrame = 0;
            if (state.disposed || state.mode !== 'chapter' || !state.chapter) return;
            const main = nodes.main;
            if (state.pinned) {
                if (Math.abs(main.scrollTop - state.pinned.top) < 2) return;
                state.pinned = null;
            }
            const box = main.getBoundingClientRect();
            let current = null;
            for (const heading of state.headings) {
                if (heading.el.getBoundingClientRect().top <= box.top + SPY_OFFSET) current = heading;
                else break;
            }
            if (main.scrollTop > 0 && main.scrollTop + main.clientHeight >= main.scrollHeight - 2) {
                // At the end of the chapter the last headings cannot reach the top: take the last one in view.
                for (const heading of state.headings) {
                    if (heading.el.getBoundingClientRect().top < box.bottom) current = heading;
                }
            }
            markSection(current ? current.id : '');
            const anchor = current ? current.id : state.chapter.id;
            if (anchor !== state.current) setCurrent(anchor, true);
        }

        function onScroll() {
            if (!state.spyFrame && state.mode === 'chapter') state.spyFrame = requestAnimationFrame(spy);
        }

        // ---- Search field ----

        function runSearchInput() {
            clearTimeout(state.searchTimer);
            state.searchTimer = 0;
            const q = nodes.search.value.trim();
            if (q) go(SEARCH_PREFIX + q, { typing: true });
            else leaveSearch();
        }

        function onSearchInput() {
            clearTimeout(state.searchTimer);
            state.searchTimer = setTimeout(runSearchInput, SEARCH_DELAY_MS);
        }

        // leaveSearch goes back to the chapter the search started from and drops the search from the history.
        function leaveSearch() {
            if (state.mode !== 'search') return;
            const back = state.lastChapter;
            if (state.pos > 0 && state.history[state.pos - 1] === back) {
                state.history.splice(state.pos, 1);
                state.pos -= 1;
                syncHistoryButtons();
                go(back, { history: 'none', typing: true });
            } else {
                go(back, { history: 'replace', typing: true });
            }
        }

        function moveActive(delta) {
            const items = Array.from(nodes.content.querySelectorAll('.wbm-result'));
            if (!items.length) return;
            let at = items.findIndex(el => el.dataset.active === 'true');
            if (at >= 0) delete items[at].dataset.active;
            at = at < 0 ? 0 : Math.min(items.length - 1, Math.max(0, at + delta));
            items[at].dataset.active = 'true';
            reveal(nodes.main, items[at]);
        }

        function onSearchKeydown(event) {
            if (event.isComposing) return;
            if (event.key === 'Enter') {
                event.preventDefault();
                if (state.searchTimer) runSearchInput();
                state.pending.then(() => {
                    if (state.disposed || state.mode !== 'search') return;
                    const item = nodes.content.querySelector('.wbm-result[data-active="true"]') || nodes.content.querySelector('.wbm-result');
                    if (item) go(item.dataset.anchor, { focus: true });
                });
            } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                if (state.mode !== 'search') return;
                event.preventDefault();
                moveActive(event.key === 'ArrowDown' ? 1 : -1);
            } else if (event.key === 'Escape') {
                event.preventDefault();
                if (nodes.search.value) {
                    nodes.search.value = '';
                    clearTimeout(state.searchTimer);
                    state.searchTimer = 0;
                    leaveSearch();
                } else {
                    nodes.main.focus({ preventScroll: true });
                }
            }
        }

        function focusSearch() {
            nodes.search.focus();
            nodes.search.select();
        }

        // ---- Drawer, toast and the example buttons ----

        function setDrawer(open, returnFocus) {
            root.dataset.drawer = open ? 'open' : 'closed';
            nodes.menu.setAttribute('aria-expanded', open ? 'true' : 'false');
            if (open) {
                requestAnimationFrame(() => {
                    if (state.disposed || root.dataset.drawer !== 'open') return;
                    const link = nodes.nav.querySelector('.wbm-nav-link[aria-current="page"]') || nodes.nav.querySelector('.wbm-nav-link');
                    if (!link) return;
                    link.focus({ preventScroll: true });
                    reveal(nodes.nav, link);
                });
            } else if (returnFocus) {
                nodes.menu.focus();
            }
        }

        function toast(text) {
            clearTimeout(state.toastTimer);
            nodes.toast.textContent = text;
            nodes.toast.dataset.show = 'true';
            state.toastTimer = setTimeout(() => {
                nodes.toast.dataset.show = 'false';
            }, TOAST_MS);
        }

        function markDone(button) {
            clearTimeout(state.doneTimer);
            nodes.content.querySelectorAll('.wbm-btn[data-state="done"]').forEach(el => delete el.dataset.state);
            button.dataset.state = 'done';
            state.doneTimer = setTimeout(() => {
                delete button.dataset.state;
            }, FLASH_MS);
        }

        // openWasBas opens (or focuses) the IDE; with a source it loads the example as a preview (Part 0 section 8).
        function openWasBas(source) {
            if (typeof ctx.openApp !== 'function') return;
            if (!source) {
                ctx.openApp('wasbas', {});
                return;
            }
            ctx.openApp('wasbas', { source });
            toast(t('wasbas.manual.opening'));
        }

        function exampleAction(button) {
            const figure = button.closest('.wbm-example');
            if (!figure) return;
            const source = V.exampleSource(figure, t('wasbas.manual.example'));
            if (!source.files.length) return;
            if (button.dataset.wbmAction === 'open') {
                openWasBas(source);
                return;
            }
            V.copyText(V.sourceText(source)).then(ok => {
                if (state.disposed) return;
                toast(ok ? t('wasbas.manual.copied') : t('wasbas.manual.copy_failed'));
                if (ok) markDone(button);
            });
        }

        // ---- Events ----

        function onClick(event) {
            if (state.disposed || !(event.target instanceof Element)) return;
            const action = event.target.closest('[data-wbm-action]');
            if (action && nodes.content.contains(action)) {
                event.preventDefault();
                exampleAction(action);
                return;
            }
            const link = event.target.closest('a[data-anchor], button[data-anchor], a[href^="#"]');
            if (link && root.contains(link)) {
                event.preventDefault();
                const anchor = link.dataset.anchor || (link.getAttribute('href') || '').slice(1);
                const fromDrawer = root.dataset.drawer === 'open';
                if (fromDrawer) setDrawer(false, false);
                go(anchor, { focus: fromDrawer || !nodes.nav.contains(link) });
                return;
            }
            const tool = event.target.closest('[data-wbm]');
            if (!tool || !root.contains(tool) || tool.disabled) return;
            const name = tool.dataset.wbm;
            if (name === 'menu') setDrawer(root.dataset.drawer !== 'open', true);
            else if (name === 'scrim') setDrawer(false, true);
            else if (name === 'back') step(-1);
            else if (name === 'forward') step(1);
            else if (name === 'open-wasbas') openWasBas(null);
            else if (name === 'retry') go(state.requested, { history: 'none' });
        }

        function isTyping(target) {
            return target instanceof Element && !!target.closest('input, textarea, select, [contenteditable="true"]');
        }

        function onKeydown(event) {
            if (event.defaultPrevented || state.disposed) return;
            const mod = event.ctrlKey || event.metaKey;
            if (mod && !event.altKey && !event.shiftKey && (event.key === 'k' || event.key === 'K')) {
                event.preventDefault();
                focusSearch();
            } else if (event.key === '/' && !mod && !event.altKey && !isTyping(event.target)) {
                event.preventDefault();
                focusSearch();
            } else if (event.altKey && !mod && !event.shiftKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) {
                event.preventDefault();
                step(event.key === 'ArrowLeft' ? -1 : 1);
            } else if (event.key === 'Escape' && root.dataset.drawer === 'open') {
                event.preventDefault();
                setDrawer(false, true);
            }
        }

        function dispose() {
            if (state.disposed) return;
            if (state.contextTimer) {
                clearTimeout(state.contextTimer);
                writeContext(state.current);
            }
            state.disposed = true;
            state.token += 1;
            controller.abort();
            if (observer) observer.disconnect();
            [state.searchTimer, state.toastTimer, state.flashTimer, state.doneTimer].forEach(timer => clearTimeout(timer));
            if (state.spyFrame) cancelAnimationFrame(state.spyFrame);
            root.remove();
        }

        if (observer) observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-fruity-mode', 'data-scheme'] });
        root.addEventListener('click', onClick, { signal });
        root.addEventListener('keydown', onKeydown, { signal });
        nodes.main.addEventListener('scroll', onScroll, { signal, passive: true });
        nodes.search.addEventListener('input', onSearchInput, { signal });
        nodes.search.addEventListener('keydown', onSearchKeydown, { signal });
        go(typeof ctx.anchor === 'string' ? ctx.anchor : '', { history: 'push' });

        return { open: anchor => go(anchor, {}), dispose };
    }

    function render(container, windowId, ctx) {
        dispose(windowId);
        if (!container) return;
        if (!Parts.search || !Parts.view) throw new Error('WasBas Handbook: wasbas-manual-search.js and wasbas-manual-view.js did not load');
        instances.set(windowId, createApp(container, windowId, ctx));
    }

    function dispose(windowId) {
        const app = instances.get(windowId);
        if (!app) return;
        instances.delete(windowId);
        app.dispose();
    }

    // open answers the desktop's reuse hook: an open handbook window moves to the anchor (a name or "search:<words>"
    // works as well).
    function open(windowId, launch) {
        const app = instances.get(windowId);
        if (app && launch && typeof launch.anchor === 'string') app.open(launch.anchor);
    }

    window.WasBasManualApp = { render, open, dispose };
})();
