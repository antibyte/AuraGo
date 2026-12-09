// WasBas Handbook view helpers (handbook Part 0 section 8). They provide:
// - the window markup: toolbar, sidebar, "On this page", previous and next links, search results, status panels;
// - the toolbar glyphs and the scheme rule of the WasBas editor;
// - the example helpers, which read an example figure as WasBas source and copy text.
// Every text that does not come from a trusted chapter fragment is escaped here. Classic script; adds
// window.WasBasManualParts.view.
(function () {
    'use strict';

    const Parts = window.WasBasManualParts = window.WasBasManualParts || {};
    // The PDF is not in the asset pack (handbook H-19): the toolbar link opens the committed book on GitHub in a new
    // tab (target="_blank", rel="noopener" in shell below).
    const PDF_URL = 'https://github.com/antibyte/AuraGo/raw/main/ui/wasbas-manual/wasbas-handbook.pdf';
    // 16 x 16 stroke glyphs; .wbm-glyph draws them with currentColor.
    const GLYPHS = {
        menu: '<path d="M2.5 4h11M2.5 8h11M2.5 12h11"/>',
        back: '<path d="M10 3 5 8l5 5"/>',
        forward: '<path d="m6 3 5 5-5 5"/>',
        search: '<circle cx="7" cy="7" r="4.25"/><path d="m10.25 10.25 3.25 3.25"/>',
        ide: '<rect x="2" y="2.75" width="12" height="10.5" rx="2"/><path d="m5 6.5 2 1.5-2 1.5M8.5 10h2.5"/>',
        pdf: '<path d="M4 1.75h5.25L12.5 5v9.25H4z"/><path d="M9 1.75V5.25h3.5M6 8.5h4.5M6 11h4.5"/>'
    };
    const KINDS = {
        chapter: 'wasbas.manual.kind_chapter',
        section: 'wasbas.manual.kind_section',
        ref: 'wasbas.manual.kind_ref',
        cls: 'wasbas.manual.kind_cls',
        wb: 'wasbas.manual.kind_wb',
        rt: 'wasbas.manual.kind_rt'
    };

    // fill replaces {name} and {{name}} placeholders; the desktop t() returns the key itself for a missing key.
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

    function glyph(name, extraClass) {
        return '<svg class="wbm-glyph' + (extraClass ? ' ' + extraClass : '') + '" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' + GLYPHS[name] + '</svg>';
    }

    // lightScheme is the rule of wasbas-editor.js: body data-scheme first, then the Fruity mode, then the light theme.
    function lightScheme() {
        const body = document.body;
        if (!body) return false;
        if (body.dataset.scheme) return body.dataset.scheme === 'light';
        if (body.dataset.theme === 'fruity') return body.dataset.fruityMode !== 'dark';
        return body.dataset.theme === 'light';
    }

    // shortLabel is the sidebar number of a chapter: "7" stays, "Reference F" gives "F", "Appendix A" gives "A".
    function shortLabel(label) {
        const words = String(label || '').trim().split(/\s+/);
        return words[words.length - 1] || '';
    }

    function iconTool(name, label, icon, extra) {
        return '<button type="button" class="wbm-tool" data-wbm="' + name + '" title="' + escapeHTML(label) + '" aria-label="' + escapeHTML(label) + '"' +
            (extra || '') + '>' + glyph(icon) + '</button>';
    }

    // shell is the fixed markup of one window; uid keeps the ids unique when several handbook windows are open.
    function shell(t, uid) {
        const contents = t('wasbas.manual.contents');
        const search = t('wasbas.manual.search');
        return '<header class="wbm-bar">' +
            '<button type="button" class="wbm-tool wbm-menu" data-wbm="menu" aria-expanded="false" aria-controls="' + uid + '-nav" title="' + escapeHTML(contents) +
            '" aria-label="' + escapeHTML(contents) + '">' + glyph('menu') + '</button>' +
            iconTool('back', t('wasbas.manual.back'), 'back', ' disabled') +
            iconTool('forward', t('wasbas.manual.forward'), 'forward', ' disabled') +
            '<div class="wbm-search" role="search">' + glyph('search', 'wbm-search-icon') +
            '<input class="wbm-search-input" data-wbm="search" type="search" maxlength="100" autocomplete="off" spellcheck="false" placeholder="' +
            escapeHTML(search) + '" aria-label="' + escapeHTML(search) + '" aria-controls="' + uid + '-main">' +
            '<kbd class="wbm-kbd" aria-hidden="true">' + escapeHTML(t('wasbas.manual.search_key')) + '</kbd></div>' +
            '<span class="wbm-fill"></span>' +
            '<button type="button" class="wbm-tool" data-wbm="open-wasbas" title="' + escapeHTML(t('wasbas.manual.open_wasbas_title')) + '">' + glyph('ide') +
            '<span class="wbm-tool-label">' + escapeHTML(t('wasbas.manual.open_wasbas')) + '</span></button>' +
            '<a class="wbm-tool" data-wbm="pdf" href="' + PDF_URL + '" target="_blank" rel="noopener" title="' + escapeHTML(t('wasbas.manual.pdf_title')) + '">' +
            glyph('pdf') + '<span class="wbm-tool-label">' + escapeHTML(t('wasbas.manual.pdf')) + '</span></a>' +
            '</header>' +
            '<div class="wbm-body">' +
            '<nav class="wbm-nav" id="' + uid + '-nav" data-wbm="nav" aria-label="' + escapeHTML(contents) + '"></nav>' +
            '<div class="wbm-scrim" data-wbm="scrim" aria-hidden="true"></div>' +
            '<div class="wbm-main" id="' + uid + '-main" data-wbm="main" tabindex="-1"><div class="wbm-page"><div class="wbm-column">' +
            '<div class="wbm-content" data-wbm="content"></div>' +
            '<nav class="wbm-pager" data-wbm="pager" aria-label="' + escapeHTML(t('wasbas.manual.pager')) + '"></nav>' +
            '</div></div></div>' +
            '<aside class="wbm-onpage" data-wbm="onpage" aria-label="' + escapeHTML(t('wasbas.manual.on_this_page')) + '"></aside>' +
            '</div>' +
            '<div class="wbm-toast" data-wbm="toast" role="status" aria-live="polite"></div>';
    }

    // nav lists the parts (tinted by data-part) and their chapters; the sections of the open chapter are inserted later.
    function nav(model) {
        return model.parts.map(part => '<section class="wbm-nav-part wbm-tint" data-part="' + escapeHTML(part.id) + '">' +
            '<h2 class="wbm-nav-part-title">' + (part.numeral ? '<span class="wbm-nav-numeral">' + escapeHTML(part.numeral) + '</span>' : '') +
            '<span>' + escapeHTML(part.title) + '</span></h2><ul class="wbm-nav-list">' +
            part.chapters.map(ch => '<li class="wbm-nav-item" data-chapter="' + escapeHTML(ch.id) + '"><button type="button" class="wbm-nav-link" data-anchor="' +
                escapeHTML(ch.id) + '"><span class="wbm-nav-num">' + escapeHTML(shortLabel(ch.label)) + '</span><span class="wbm-nav-text">' +
                escapeHTML(ch.title) + '</span></button></li>').join('') +
            '</ul></section>').join('');
    }

    // sections lists the level 2 sections of a chapter under its sidebar entry.
    function sections(chapter) {
        const list = chapter.sections.filter(s => s.level === 2);
        if (!list.length) return '';
        return '<ul class="wbm-nav-sections">' + list.map(s => '<li><button type="button" class="wbm-nav-section" data-anchor="' + escapeHTML(s.id) + '">' +
            escapeHTML(s.title) + '</button></li>').join('') + '</ul>';
    }

    // onPage lists the level 2 and 3 sections of the open chapter.
    function onPage(chapter, t) {
        const list = chapter.sections.filter(s => s.level === 2 || s.level === 3);
        if (!list.length) return '';
        return '<p class="wbm-onpage-title">' + escapeHTML(t('wasbas.manual.on_this_page')) + '</p><ul class="wbm-onpage-list">' +
            list.map(s => '<li><button type="button" class="wbm-onpage-link" data-anchor="' + escapeHTML(s.id) + '" data-level="' + s.level + '">' +
                escapeHTML(s.title) + '</button></li>').join('') + '</ul>';
    }

    function pagerLink(chapter, dir, t) {
        return '<button type="button" class="wbm-pager-link" data-dir="' + dir + '" data-anchor="' + escapeHTML(chapter.id) + '"><span class="wbm-pager-hint">' +
            escapeHTML(dir === 'next' ? t('wasbas.manual.next') : t('wasbas.manual.previous')) + '</span><span class="wbm-pager-title">' +
            escapeHTML(chapter.title) + '</span></button>';
    }

    function pager(prev, next, t) {
        return (prev ? pagerLink(prev, 'prev', t) : '') + (next ? pagerLink(next, 'next', t) : '');
    }

    function snippetHTML(text, q) {
        const parts = Parts.search ? Parts.search.snippet(text, q) : [{ text: String(text || ''), mark: false }];
        return parts.map(part => (part.mark ? '<mark>' + escapeHTML(part.text) + '</mark>' : escapeHTML(part.text))).join('');
    }

    // results renders the search results for q; the first result is active (Enter opens it).
    function results(list, q, t, chapterTitle) {
        if (!list.length) {
            return '<div class="wbm-empty" role="status"><p class="wbm-empty-title">' + escapeHTML(t('wasbas.manual.no_results', { query: q })) +
                '</p><p class="wbm-empty-text">' + escapeHTML(t('wasbas.manual.no_results_hint')) + '</p></div>';
        }
        const head = list.length === 1 ? t('wasbas.manual.result_one', { query: q }) : t('wasbas.manual.results', { count: list.length, query: q });
        return '<p class="wbm-results-head" role="status">' + escapeHTML(head) + '</p><ul class="wbm-results">' + list.map((doc, i) => {
            const kind = Object.prototype.hasOwnProperty.call(KINDS, doc.kind) ? doc.kind : '';
            const chapter = doc.kind === 'chapter' ? '' : chapterTitle(doc.chapter);
            return '<li><button type="button" class="wbm-result" data-anchor="' + escapeHTML(doc.id) + '"' + (i === 0 ? ' data-active="true"' : '') + '>' +
                '<span class="wbm-result-top"><span class="wbm-result-title">' + escapeHTML(doc.title) + '</span>' +
                (kind ? '<span class="wbm-result-kind" data-kind="' + kind + '">' + escapeHTML(t(KINDS[kind])) + '</span>' : '') +
                (chapter ? '<span class="wbm-result-where">' + escapeHTML(t('wasbas.manual.in_chapter', { chapter })) + '</span>' : '') + '</span>' +
                (doc.text ? '<span class="wbm-result-snippet">' + snippetHTML(doc.text, q) + '</span>' : '') +
                '</button></li>';
        }).join('') + '</ul>';
    }

    function state(kind, text, retryLabel) {
        return '<div class="wbm-state" data-kind="' + kind + '" role="' + (kind === 'error' ? 'alert' : 'status') + '"><p class="wbm-state-text">' +
            escapeHTML(text) + '</p>' + (retryLabel ? '<button type="button" class="wbm-retry" data-wbm="retry">' + escapeHTML(retryLabel) + '</button>' : '') + '</div>';
    }

    // exampleSource reads an example figure as WasBas source: {title, files: [{path, text}]}. The title is the caption
    // (CR-M1-8); a project example has one pre.wbm-code[data-file] per file, a one-file example becomes main.bas.
    function exampleSource(figure, fallbackTitle) {
        const caption = figure.querySelector('.wbm-example-title');
        const title = (caption ? caption.textContent : '').replace(/\s+/g, ' ').trim() || String(fallbackTitle || '');
        const blocks = Array.from(figure.querySelectorAll('pre.wbm-code'));
        const files = blocks.map((pre, i) => ({
            path: pre.dataset.file || (blocks.length > 1 ? 'file' + (i + 1) + '.bas' : 'main.bas'),
            text: pre.textContent.replace(/\s+$/, '') + '\n'
        }));
        return { title, files };
    }

    // sourceText is the clipboard text: one file as it is, several files each under a BASIC comment with its name.
    function sourceText(source) {
        if (source.files.length === 1) return source.files[0].text;
        return source.files.map(file => "' ---- " + file.path + ' ----\n' + file.text).join('\n');
    }

    function legacyCopy(text) {
        const active = document.activeElement;
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.top = '-1000px';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        let ok = false;
        try {
            ok = document.execCommand('copy');
        } catch (err) {
            ok = false;
        }
        area.remove();
        if (active && typeof active.focus === 'function') active.focus({ preventScroll: true });
        return ok;
    }

    // copyText resolves true when the text reached the clipboard.
    function copyText(text) {
        if (window.isSecureContext && navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            return navigator.clipboard.writeText(text).then(() => true, () => legacyCopy(text));
        }
        return Promise.resolve(legacyCopy(text));
    }

    Parts.view = { PDF_URL, fill, escapeHTML, glyph, lightScheme, shortLabel, shell, nav, sections, onPage, pager, results, state, exampleSource, sourceText, copyText };
})();
