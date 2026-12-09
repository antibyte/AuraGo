// WasBas Handbook window, first shell (handbook Part 0 section 8; task M2-1). window.WasBasManualApp ({ render, open,
// dispose }) lists the chapters of /wasbas-manual/toc.json in the sidebar and shows the chapter of the context anchor
// (an anchor or chapter id, or a name of index.json; anything else opens the first chapter), scrolled to the anchor.
// Every navigation writes the anchor back with ctx.updateWindowContext. Task M2-2 replaces this file with the full
// window (toolbar, search, history, drawer, "On this page", the example buttons). Classic script; publishes
// window.WasBasManualApp only.
(function () {
    'use strict';

    const BASE = '/wasbas-manual/';
    const CHAPTER_FILE_RE = /^chapters\/[a-z0-9][a-z0-9-]*\.html$/;
    const instances = new Map();

    function fill(text, vars) {
        let out = String(text == null ? '' : text);
        Object.keys(vars || {}).forEach(name => {
            const value = String(vars[name] == null ? '' : vars[name]);
            out = out.split('{{' + name + '}}').join(value).split('{' + name + '}').join(value);
        });
        return out;
    }

    function escapeHTML(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    // lightScheme is the rule of wasbas-editor.js: body data-scheme first, then the Fruity mode, then the light theme.
    function lightScheme() {
        const body = document.body;
        if (!body) return false;
        if (body.dataset.scheme) return body.dataset.scheme === 'light';
        if (body.dataset.theme === 'fruity') return body.dataset.fruityMode !== 'dark';
        return body.dataset.theme === 'light';
    }

    function fetchText(url) {
        return fetch(url, { credentials: 'same-origin' }).then(res => {
            if (!res.ok) throw new Error(url + ': HTTP ' + res.status);
            return res.text();
        });
    }

    function own(table, key) {
        return table && typeof table === 'object' && Object.prototype.hasOwnProperty.call(table, key) ? table[key] : undefined;
    }

    function createApp(container, windowId, context) {
        const ctx = context || {};
        const t = (key, vars) => fill(typeof ctx.t === 'function' ? ctx.t(key, vars) : key, vars);
        const state = { model: null, chapter: null, requested: '', token: 0, disposed: false };
        const root = document.createElement('div');
        root.className = 'wbm-root wbm-app';
        root.dataset.wbm = 'app';
        root.dataset.anchor = '';
        root.dataset.scheme = lightScheme() ? 'light' : 'dark';
        root.innerHTML = '<div class="wbm-body"><nav class="wbm-nav" data-wbm="nav" aria-label="' + escapeHTML(t('wasbas.manual.contents')) + '"></nav>' +
            '<div class="wbm-main" data-wbm="main" tabindex="-1"><div class="wbm-page"><div class="wbm-column"><div class="wbm-content" data-wbm="content"></div></div></div></div>' +
            '<aside class="wbm-onpage" data-wbm="onpage"></aside></div>';
        container.innerHTML = '';
        container.appendChild(root);
        const nav = root.querySelector('[data-wbm="nav"]');
        const main = root.querySelector('[data-wbm="main"]');
        const content = root.querySelector('[data-wbm="content"]');
        const observer = typeof MutationObserver === 'function' && document.body
            ? new MutationObserver(() => {
                root.dataset.scheme = lightScheme() ? 'light' : 'dark';
            })
            : null;
        if (observer) observer.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-fruity-mode', 'data-scheme'] });

        function panel(kind, text, retry) {
            content.innerHTML = '<div class="wbm-state" data-kind="' + kind + '" role="' + (kind === 'error' ? 'alert' : 'status') + '"><p class="wbm-state-text">' +
                escapeHTML(text) + '</p>' + (retry ? '<button type="button" class="wbm-retry" data-wbm="retry">' + escapeHTML(t('wasbas.manual.retry')) + '</button>' : '') + '</div>';
        }

        async function loadModel() {
            if (state.model) return state.model;
            const [toc, index] = (await Promise.all([fetchText(BASE + 'toc.json'), fetchText(BASE + 'index.json')])).map(text => JSON.parse(text));
            const parts = (toc && Array.isArray(toc.parts) ? toc.parts : []).map(part => ({
                id: String(part.id || ''),
                title: String(part.title || ''),
                chapters: (Array.isArray(part.chapters) ? part.chapters : []).filter(ch => ch && typeof ch.id === 'string' && ch.id)
            })).filter(part => part.chapters.length);
            const model = { parts, chapters: [].concat(...parts.map(part => part.chapters)), anchors: (index && index.anchors) || {}, names: (index && index.names) || {} };
            if (!state.disposed) {
                nav.innerHTML = parts.map(part => '<section class="wbm-nav-part wbm-tint" data-part="' + escapeHTML(part.id) + '"><h2 class="wbm-nav-part-title">' +
                    escapeHTML(part.title) + '</h2><ul class="wbm-nav-list">' + part.chapters.map(ch => '<li class="wbm-nav-item"><button type="button" class="wbm-nav-link" data-anchor="' +
                    escapeHTML(ch.id) + '"><span class="wbm-nav-text">' + escapeHTML(ch.title || ch.id) + '</span></button></li>').join('') + '</ul></section>').join('');
                state.model = model;
            }
            return model;
        }

        function locate(model, id) {
            const chapter = model.chapters.find(ch => ch.id === id);
            if (chapter) return { chapter, target: '' };
            const hit = own(model.anchors, id);
            const owner = hit && model.chapters.find(ch => ch.id === hit.chapter);
            return owner ? { chapter: owner, target: id } : null;
        }

        function mount(chapter, html) {
            const template = document.createElement('template');
            template.innerHTML = html;
            template.content.querySelectorAll('[data-i18n]').forEach(el => {
                const key = el.dataset.i18n || '';
                const text = key.startsWith('wasbas.manual.') ? t(key) : key;
                if (text && text !== key) el.textContent = text;
            });
            template.content.querySelectorAll('a[href^="#"]').forEach(link => {
                if (!link.dataset.anchor) link.dataset.anchor = link.getAttribute('href').slice(1);
            });
            content.replaceChildren(template.content);
            state.chapter = chapter;
            nav.querySelectorAll('.wbm-nav-link').forEach(link => {
                if (link.dataset.anchor === chapter.id) link.setAttribute('aria-current', 'page');
                else link.removeAttribute('aria-current');
            });
        }

        async function show(anchor) {
            const token = ++state.token;
            state.requested = String(anchor == null ? '' : anchor).trim();
            let model;
            try {
                if (!state.model) panel('loading', t('wasbas.manual.loading'), false);
                model = await loadModel();
            } catch (err) {
                if (token === state.token && !state.disposed) panel('error', t('wasbas.manual.load_failed'), true);
                return;
            }
            if (token !== state.token || state.disposed) return;
            if (!model.chapters.length) {
                panel('empty', t('wasbas.manual.empty'), false);
                return;
            }
            const key = state.requested.toLowerCase();
            const named = own(model.names, key);
            const where = (key && locate(model, key)) || (typeof named === 'string' && locate(model, named)) || { chapter: model.chapters[0], target: '' };
            if (state.chapter !== where.chapter) {
                let html;
                try {
                    if (!CHAPTER_FILE_RE.test(String(where.chapter.file || ''))) throw new Error('unexpected chapter file ' + where.chapter.file);
                    html = await fetchText(BASE + where.chapter.file);
                } catch (err) {
                    if (token === state.token && !state.disposed) {
                        state.chapter = null;
                        panel('error', t('wasbas.manual.chapter_failed'), true);
                    }
                    return;
                }
                if (token !== state.token || state.disposed) return;
                mount(where.chapter, html);
            }
            const target = where.target ? content.querySelector('[id="' + where.target.replace(/[^a-z0-9-]/g, '') + '"]') : null;
            main.scrollTop = target ? Math.max(0, target.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop - 12) : 0;
            const current = where.target || where.chapter.id;
            root.dataset.anchor = current;
            if (typeof ctx.updateWindowContext === 'function') ctx.updateWindowContext(windowId, { anchor: current });
        }

        function onClick(event) {
            const target = event.target instanceof Element ? event.target.closest('a[data-anchor], button[data-anchor], [data-wbm="retry"]') : null;
            if (!target || !root.contains(target) || state.disposed) return;
            event.preventDefault();
            if (target.dataset.wbm === 'retry') show(state.requested);
            else show(target.dataset.anchor);
        }

        function dispose() {
            if (state.disposed) return;
            state.disposed = true;
            state.token += 1;
            if (observer) observer.disconnect();
            root.removeEventListener('click', onClick);
            root.remove();
        }

        root.addEventListener('click', onClick);
        show(typeof ctx.anchor === 'string' ? ctx.anchor : '');
        return { open: anchor => show(anchor), dispose };
    }

    function render(container, windowId, ctx) {
        dispose(windowId);
        if (!container) return;
        instances.set(windowId, createApp(container, windowId, ctx));
    }

    function dispose(windowId) {
        const app = instances.get(windowId);
        if (!app) return;
        instances.delete(windowId);
        app.dispose();
    }

    // open answers the desktop's reuse hook: an open handbook window moves to the anchor.
    function open(windowId, launch) {
        const app = instances.get(windowId);
        if (app && launch && typeof launch.anchor === 'string') app.open(launch.anchor);
    }

    window.WasBasManualApp = { render, open, dispose };
})();
