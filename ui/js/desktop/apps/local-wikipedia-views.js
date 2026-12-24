(function () {
    'use strict';

    const CONTENT_PREFIX = '/api/desktop/local-wikipedia/content/';
    const ICONS = {
        back: '<path d="M15 18l-6-6 6-6"/>',
        forward: '<path d="M9 18l6-6-6-6"/>',
        home: '<path d="M3 11.5L12 4l9 7.5"/><path d="M5.5 10v10h13V10"/><path d="M10 20v-5h4v5"/>',
        random: '<path d="M16 4h4v4"/><path d="M4 20L20 4"/><path d="M20 16v4h-4"/><path d="M15 15l5 5"/><path d="M4 4l5 5"/>',
        search: '<circle cx="11" cy="11" r="6.5"/><path d="M20 20l-4.2-4.2"/>',
        external: '<path d="M14 4h6v6"/><path d="M20 4l-8.5 8.5"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        book: '<path d="M2 5h6a4 4 0 0 1 4 4v11a3 3 0 0 0-3-3H2z"/><path d="M22 5h-6a4 4 0 0 0-4 4v11a3 3 0 0 1 3-3h7z"/>'
    };

    function esc(value) {
        return String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function icon(name) {
        return '<svg class="lw-icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">' + (ICONS[name] || ICONS.search) + '</svg>';
    }

    // contentURL returns the frame address of a content path, or '' when the path
    // cannot be addressed safely. It mirrors localWikiContentURL on the server:
    // dot segments, empty segments (a//b) and a leading slash are refused because
    // the browser or the mux would clean them out of the route; a trailing slash
    // survives and is kept.
    function contentURL(path) {
        const value = String(path || '');
        if (!value) return '';
        const parts = value.split('/');
        if (parts.some((part, index) => part === '.' || part === '..' || (part === '' && index < parts.length - 1))) return '';
        return CONTENT_PREFIX + parts.map(part => encodeURIComponent(part)).join('/');
    }

    function isContentPath(pathname) {
        return String(pathname || '').startsWith(CONTENT_PREFIX);
    }

    function pathFromLocation(pathname) {
        const value = String(pathname || '');
        if (!isContentPath(value)) return '';
        try {
            return value.slice(CONTENT_PREFIX.length).split('/').map(part => decodeURIComponent(part)).join('/');
        } catch (_) {
            return '';
        }
    }

    // percent accepts a 0..1 fraction (Local LLM convention) or a 0..100 value.
    function percent(status) {
        const value = Number(status && status.progress);
        if (!Number.isFinite(value) || value <= 0) return 0;
        return Math.min(100, Math.floor(value <= 1 ? value * 100 : value));
    }

    // Codes of a finished or paused operation that left the installed edition in
    // place; only an administrator can do something about them.
    const UPDATE_FAILURE_CODES = ['download_failed', 'checksum_mismatch', 'insufficient_disk_space', 'zim_unreadable'];

    // readable: the server serves an installed edition. It stays true while an
    // update downloads or after one failed, so the app never guesses it from the
    // state or from the presence of an edition.
    function readable(status) {
        return !!status && status.readable === true;
    }

    // stateKind picks the full-page state of an edition that is not readable.
    // Texts are always derived from the state and the error code, never from the
    // server's English recommendation.
    function stateKind(status) {
        if (!status) return 'failed';
        if (status.loading === true) return 'loading';
        const state = status.state;
        if (state === 'downloading' || state === 'verifying') return state;
        if (status.error_code === 'state_unreadable') return 'state_unreadable';
        if (state === 'interrupted') return 'interrupted';
        if (state === 'error') return status.error_code === 'zim_unreadable' && status.edition ? 'error' : 'install_failed';
        if (state === 'not_installed' || state === 'ready') return 'not_installed';
        return 'failed';
    }

    function monthLabel(date, lang) {
        const match = /^(\d{4})-(\d{2})/.exec(String(date || ''));
        if (!match) return String(date || '');
        try {
            return new Intl.DateTimeFormat(lang || 'en', { year: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1)));
        } catch (_) {
            return match[1] + '-' + match[2];
        }
    }

    function languageLabel(code, lang) {
        try {
            return new Intl.DisplayNames([lang || 'en'], { type: 'language' }).of(code) || code;
        } catch (_) {
            return code;
        }
    }

    function variantLabel(variant, t) {
        if (variant === 'maxi') return t('desktop.local_wikipedia_variant_maxi');
        if (variant === 'nopic') return t('desktop.local_wikipedia_variant_nopic');
        return '';
    }

    function toolButton(iconName, action, label) {
        return '<button class="lw-tool" type="button" data-action="' + esc(action) + '" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + icon(iconName) + '</button>';
    }

    function settingsButton(t) {
        return '<button class="lw-button lw-primary" type="button" data-action="settings">' + icon('external') + '<span>' + esc(t('desktop.local_wikipedia_open_settings')) + '</span></button>';
    }

    function shell(t, ids) {
        const searchLabel = esc(t('desktop.local_wikipedia_search_button'));
        return '<div class="lw-app">'
            + '<header class="lw-toolbar">'
            + '<div class="lw-nav" role="toolbar" aria-label="' + esc(t('desktop.local_wikipedia_toolbar')) + '">'
            + toolButton('back', 'back', t('desktop.back'))
            + toolButton('forward', 'forward', t('desktop.forward'))
            + toolButton('home', 'main', t('desktop.local_wikipedia_main_page'))
            + toolButton('random', 'random', t('desktop.local_wikipedia_random'))
            + '</div>'
            + '<p class="lw-title" aria-live="polite"></p>'
            + '<form class="lw-search" role="search" autocomplete="off">'
            + '<div class="lw-combo">'
            + '<input class="lw-input" type="search" name="q" maxlength="200" spellcheck="false" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="' + esc(ids.list) + '" aria-label="' + esc(t('desktop.local_wikipedia_search_label')) + '" placeholder="' + esc(t('desktop.local_wikipedia_search_placeholder')) + '">'
            + '<ul class="lw-suggest" id="' + esc(ids.list) + '" role="listbox" aria-label="' + esc(t('desktop.local_wikipedia_suggestions')) + '" hidden></ul>'
            + '</div>'
            + '<button class="lw-submit" type="submit" aria-label="' + searchLabel + '">' + icon('search') + '<span>' + searchLabel + '</span></button>'
            + '</form>'
            + '</header>'
            + '<div class="lw-banners"></div>'
            + '<main class="lw-body">'
            + '<section class="lw-view lw-loading" data-view="loading"><span class="lw-spinner" aria-hidden="true"></span><span>' + esc(t('desktop.local_wikipedia_loading')) + '</span></section>'
            + '<section class="lw-view lw-state" data-view="state" hidden></section>'
            + '<section class="lw-view lw-results" data-view="results" hidden></section>'
            + '<section class="lw-view lw-article" data-view="article" hidden>'
            + '<iframe class="lw-frame" sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox" referrerpolicy="no-referrer" title="' + esc(t('desktop.local_wikipedia_loading')) + '"></iframe>'
            + '<div class="lw-frame-error" role="alert" hidden></div>'
            + '</section>'
            + '</main>'
            + '<footer class="lw-footer"></footer>'
            + '</div>';
    }

    function stateView(kind, status, t, canManage) {
        const pct = percent(status);
        const texts = {
            loading: [t('desktop.local_wikipedia_edition_loading_title'), t('desktop.local_wikipedia_edition_loading_text')],
            not_installed: [t('desktop.local_wikipedia_not_installed_title'), canManage ? t('desktop.local_wikipedia_not_installed_admin') : t('desktop.local_wikipedia_not_installed_user')],
            downloading: [t('desktop.local_wikipedia_downloading_title'), t('desktop.local_wikipedia_downloading_text', { percent: pct })],
            verifying: [t('desktop.local_wikipedia_verifying_title'), t('desktop.local_wikipedia_verifying_text')],
            interrupted: [t('desktop.local_wikipedia_interrupted_title'), canManage ? t('desktop.local_wikipedia_interrupted_admin') : t('desktop.local_wikipedia_interrupted_user')],
            error: [t('desktop.local_wikipedia_error_title'), canManage ? t('desktop.local_wikipedia_error_admin') : t('desktop.local_wikipedia_error_user')],
            state_unreadable: [t('desktop.local_wikipedia_error_title'), canManage ? t('desktop.local_wikipedia_state_error_admin') : t('desktop.local_wikipedia_state_error_user')],
            install_failed: [t('desktop.local_wikipedia_install_failed_title'), canManage ? t('desktop.local_wikipedia_install_failed_admin') : t('desktop.local_wikipedia_install_failed_user')],
            disabled: [t('desktop.local_wikipedia_disabled_title'), canManage ? t('desktop.local_wikipedia_disabled_admin') : t('desktop.local_wikipedia_disabled_user')],
            failed: [t('desktop.local_wikipedia_failed_title'), t('desktop.local_wikipedia_failed_text')]
        };
        const known = Object.prototype.hasOwnProperty.call(texts, kind) ? kind : 'failed';
        const [title, text] = texts[known];
        const progressLabel = esc(t('desktop.local_wikipedia_progress'));
        let extra = '';
        if (known === 'downloading') extra = '<progress class="lw-progress" max="100" value="' + pct + '" aria-label="' + progressLabel + '"></progress>';
        if (known === 'verifying') extra = '<progress class="lw-progress" aria-label="' + progressLabel + '"></progress>';
        if (known === 'loading') extra = '<span class="lw-spinner" aria-hidden="true"></span>';
        const actions = [];
        if (canManage && ['not_installed', 'interrupted', 'error', 'state_unreadable', 'install_failed', 'disabled'].includes(known)) actions.push(settingsButton(t));
        if (known === 'failed') actions.push('<button class="lw-button" type="button" data-action="retry">' + esc(t('desktop.local_wikipedia_retry')) + '</button>');
        return '<div class="lw-state-card" data-state="' + esc(known) + '" role="status">'
            + '<span class="lw-state-mark" aria-hidden="true">' + icon('book') + '</span>'
            + '<h2>' + esc(title) + '</h2>'
            + '<p>' + esc(text) + '</p>'
            + extra
            + (actions.length ? '<div class="lw-actions">' + actions.join('') + '</div>' : '')
            + '</div>';
    }

    function banner(kind, text, action) {
        return '<div class="lw-banner" data-kind="' + esc(kind) + '" role="status"><span>' + esc(text) + '</span>' + (action || '') + '</div>';
    }

    // staleBanner tells the reader that the status could not be refreshed while an
    // article stays on screen.
    function staleBanner(t) {
        return banner('warn', t('desktop.local_wikipedia_status_stale'), '');
    }

    function banners(status, t, lang, canManage) {
        if (!readable(status)) return '';
        const out = [];
        if (status.state === 'downloading' || status.state === 'verifying') {
            out.push(banner('info', t('desktop.local_wikipedia_update_downloading', { percent: percent(status) }), ''));
        } else if (status.state === 'interrupted') {
            out.push(banner('info', t('desktop.local_wikipedia_update_interrupted'), canManage ? settingsButton(t) : ''));
        } else {
            // A failed update keeps state "ready" and reports its code while the old edition is served.
            if (canManage && UPDATE_FAILURE_CODES.includes(status.error_code)) out.push(banner('warn', t('desktop.local_wikipedia_update_failed'), settingsButton(t)));
            if (status.update_available && status.update_available.date) {
                out.push(banner('info', t('desktop.local_wikipedia_update_available', { date: monthLabel(status.update_available.date, lang) }), canManage ? settingsButton(t) : ''));
            }
        }
        if (status.fulltext === false) out.push(banner('hint', t('desktop.local_wikipedia_title_only'), ''));
        return out.join('');
    }

    function results(list, query, t, state) {
        const heading = '<h2 class="lw-results-title">' + esc(t('desktop.local_wikipedia_results_title', { query })) + '</h2>';
        if (state === 'loading') return heading + '<p class="lw-muted" role="status">' + esc(t('desktop.local_wikipedia_searching')) + '</p>';
        if (state === 'error') return heading + '<p class="lw-error" role="alert">' + esc(t('desktop.local_wikipedia_search_failed')) + '</p>';
        const items = Array.isArray(list) ? list : [];
        if (!items.length) return heading + '<p class="lw-muted" role="status">' + esc(t('desktop.local_wikipedia_no_results')) + '</p>';
        return heading + '<ol class="lw-result-list">' + items.map(hit => '<li><button class="lw-result" type="button" data-path="' + esc(hit.path) + '"><strong>' + esc(hit.title || hit.path) + '</strong>' + (hit.snippet ? '<span>' + esc(hit.snippet) + '</span>' : '') + '</button></li>').join('') + '</ol>';
    }

    function suggestions(list, active, listId) {
        return (Array.isArray(list) ? list : []).map((ref, index) => '<li class="lw-option" role="option" id="' + esc(listId + '-' + index) + '" data-index="' + index + '" aria-selected="' + (index === active ? 'true' : 'false') + '">' + esc(ref.title || ref.path) + '</li>').join('');
    }

    function footer(edition, t, lang) {
        if (!edition) return '';
        const parts = [languageLabel(edition.language, lang), variantLabel(edition.variant, t)];
        if (edition.date) parts.push(t('desktop.local_wikipedia_edition_date', { date: monthLabel(edition.date, lang) }));
        return '<span class="lw-footer-label">' + esc(t('desktop.local_wikipedia_edition')) + '</span><span>' + esc(parts.filter(Boolean).join(' · ')) + '</span>';
    }

    // toolbarTarget maps an arrow, Home or End key to the index of the toolbar
    // button that takes focus next (-1 when the key does not move focus). `current`
    // is the index of the focused button among `count` enabled buttons, or -1.
    function toolbarTarget(key, current, count, rtl) {
        if (!(count > 0)) return -1;
        if (key === 'Home') return 0;
        if (key === 'End') return count - 1;
        const next = rtl ? 'ArrowLeft' : 'ArrowRight';
        const previous = rtl ? 'ArrowRight' : 'ArrowLeft';
        if (key === next) return (current + 1) % count;
        if (key === previous) return (current <= 0 ? count : current) - 1;
        return -1;
    }

    // adoptLinks applies the reader's link rules to a loaded article. The frame
    // sandbox has no scripts, so links are the only active content left:
    //  - ping and attributionsrc make the browser send a request on click, to any
    //    address and with the session cookie, so they are removed from every link;
    //  - links into the article route stay, other links of this origin lose their href;
    //  - http(s) links open in a new tab without opener or referrer, mailto stays,
    //    every other scheme (javascript:, data:, ...) and unparsable links lose their href.
    function adoptLinks(doc, origin) {
        doc.querySelectorAll('a, area').forEach(link => {
            link.removeAttribute('ping');
            link.removeAttribute('attributionsrc');
            const href = link.getAttribute('href');
            if (href === null || href === undefined) return;
            let target;
            try {
                target = new URL(href, doc.baseURI);
            } catch (_) {
                link.removeAttribute('href');
                return;
            }
            if (target.origin === origin) {
                if (!isContentPath(target.pathname)) link.removeAttribute('href');
                return;
            }
            if (target.protocol === 'http:' || target.protocol === 'https:') {
                link.setAttribute('target', '_blank');
                link.setAttribute('rel', 'noopener noreferrer');
            } else if (target.protocol !== 'mailto:') {
                link.removeAttribute('href');
            }
        });
    }

    function parseColor(value) {
        const text = String(value || '').trim();
        if (!text) return null;
        let match = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(text);
        if (match) {
            const hex = match[1].length === 3 ? match[1].split('').map(ch => ch + ch).join('') : match[1];
            return { r: parseInt(hex.slice(0, 2), 16), g: parseInt(hex.slice(2, 4), 16), b: parseInt(hex.slice(4, 6), 16), a: 1 };
        }
        match = /^rgba?\(([^)]+)\)$/i.exec(text);
        if (match) {
            const parts = match[1].split(/[\s,/]+/).filter(Boolean);
            if (parts.length < 3) return null;
            const channel = part => part.endsWith('%') ? Math.max(0, Math.min(255, parseFloat(part) * 2.55)) : Math.max(0, Math.min(255, Number(part)));
            const alpha = parts.length > 3 ? (parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : Number(parts[3])) : 1;
            const r = channel(parts[0]), g = channel(parts[1]), b = channel(parts[2]);
            if (![r, g, b, alpha].every(Number.isFinite)) return null;
            return { r, g, b, a: Math.max(0, Math.min(1, alpha)) };
        }
        match = /^color\(srgb\s+([^)]+)\)$/i.exec(text);
        if (match) {
            const parts = match[1].split(/[\s/]+/).filter(Boolean);
            if (parts.length < 3) return null;
            const channel = part => Math.max(0, Math.min(255, Number(part) * 255));
            const alpha = parts.length > 3 ? Number(parts[3]) : 1;
            const r = channel(parts[0]), g = channel(parts[1]), b = channel(parts[2]);
            if (![r, g, b, alpha].every(Number.isFinite)) return null;
            return { r, g, b, a: Math.max(0, Math.min(1, alpha)) };
        }
        return null;
    }

    function compositeOver(top, bottom) {
        const a = top && Number.isFinite(top.a) ? Math.max(0, Math.min(1, top.a)) : 1;
        return {
            r: top.r * a + bottom.r * (1 - a),
            g: top.g * a + bottom.g * (1 - a),
            b: top.b * a + bottom.b * (1 - a),
            a: 1
        };
    }

    function luminance(rgb) {
        const ch = v => {
            const s = v / 255;
            return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * ch(rgb.r) + 0.7152 * ch(rgb.g) + 0.0722 * ch(rgb.b);
    }

    function contrastRatio(a, b) {
        const la = luminance(a), lb = luminance(b);
        return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
    }

    function mixColor(a, b, t) {
        return {
            r: a.r + (b.r - a.r) * t,
            g: a.g + (b.g - a.g) * t,
            b: a.b + (b.b - a.b) * t,
            a: 1
        };
    }

    function rgbString(c) {
        return 'rgb(' + Math.round(Math.max(0, Math.min(255, c.r))) + ', ' + Math.round(Math.max(0, Math.min(255, c.g))) + ', ' + Math.round(Math.max(0, Math.min(255, c.b))) + ')';
    }

    function minContrast(fg, backgrounds) {
        let low = Infinity;
        for (const bg of backgrounds) low = Math.min(low, contrastRatio(fg, bg));
        return low;
    }

    function ensureContrast(fg, backgrounds, minRatio, toward) {
        const fgRgb = typeof fg === 'string' ? parseColor(fg) : fg;
        const bgs = (Array.isArray(backgrounds) ? backgrounds : [backgrounds]).map(bg => (typeof bg === 'string' ? parseColor(bg) : bg)).filter(Boolean);
        if (!fgRgb || !bgs.length) return typeof fg === 'string' ? fg : '#000000';
        const target = Number.isFinite(minRatio) ? minRatio : 4.5;
        if (minContrast(fgRgb, bgs) >= target) return rgbString(fgRgb);
        const white = { r: 255, g: 255, b: 255, a: 1 };
        const black = { r: 0, g: 0, b: 0, a: 1 };
        let goal = (typeof toward === 'string' ? parseColor(toward) : toward) || (minContrast(white, bgs) >= minContrast(black, bgs) ? white : black);
        if (minContrast(goal, bgs) < target) {
            goal = minContrast(white, bgs) >= minContrast(black, bgs) ? white : black;
        }
        if (minContrast(goal, bgs) < target) return rgbString(goal);
        let lo = 0, hi = 1;
        for (let i = 0; i < 16; i++) {
            const mid = (lo + hi) / 2;
            if (minContrast(mixColor(fgRgb, goal, mid), bgs) >= target) hi = mid;
            else lo = mid;
        }
        return rgbString(mixColor(fgRgb, goal, hi));
    }

    function cleanFont(value, fallback) {
        const cleaned = String(value || '').replace(/[<>{};]/g, '').trim();
        return cleaned || fallback;
    }

    function resolveArticleTheme(raw) {
        const src = raw || {};
        const white = { r: 255, g: 255, b: 255, a: 1 };
        const black = { r: 0, g: 0, b: 0, a: 1 };
        const parsedBg = parseColor(src.bg);
        const bgRgb = parsedBg ? compositeOver(parsedBg, white) : white;
        const scheme = luminance(bgRgb) < 0.25 ? 'dark' : 'light';
        const toward = scheme === 'dark' ? white : black;
        const fallbackText = scheme === 'dark' ? { r: 232, g: 236, b: 244, a: 1 } : { r: 24, g: 32, b: 44, a: 1 };
        const surfaceRgb = compositeOver(parseColor(src.surface) || bgRgb, bgRgb);
        const surfaceBarRgb = compositeOver(parseColor(src.surfaceBar) || surfaceRgb, bgRgb);
        const surfaceWellRgb = compositeOver(parseColor(src.surfaceWell) || surfaceRgb, bgRgb);
        const bgs = [bgRgb, surfaceRgb, surfaceBarRgb, surfaceWellRgb];
        const bodyBgs = [bgRgb, surfaceRgb, surfaceWellRgb];
        const rawText = parseColor(src.text);
        const textRgb = rawText ? compositeOver(rawText, bgRgb) : fallbackText;
        const rawHeading = parseColor(src.heading);
        const rawMuted = parseColor(src.muted);
        const rawAccent = parseColor(src.accent);
        const accentRgb = rawAccent ? compositeOver(rawAccent, bgRgb) : (scheme === 'dark' ? { r: 100, g: 180, b: 255, a: 1 } : { r: 11, g: 87, b: 208, a: 1 });
        const mutedRgb = rawMuted ? compositeOver(rawMuted, bgRgb) : textRgb;
        const rawAccent2 = parseColor(src.accent2);
        const accent2Rgb = rawAccent2 ? compositeOver(rawAccent2, bgRgb) : mutedRgb;
        const rawDanger = parseColor(src.danger);
        const dangerRgb = rawDanger ? compositeOver(rawDanger, bgRgb) : (scheme === 'dark' ? { r: 255, g: 128, b: 114, a: 1 } : { r: 179, g: 38, b: 30, a: 1 });
        const rawBorder = parseColor(src.border);
        const borderRgb = rawBorder ? compositeOver(rawBorder, bgRgb) : compositeOver(scheme === 'dark' ? { r: 255, g: 255, b: 255, a: 0.18 } : { r: 0, g: 0, b: 0, a: 0.18 }, bgRgb);
        const link = ensureContrast(accentRgb, bgs, 4.6, toward);
        const linkHover = ensureContrast(mixColor(parseColor(link), toward, 0.22), bgs, 4.6, toward);
        const rawSelBg = parseColor(src.selectionBg);
        const selectionBgRgb = rawSelBg ? compositeOver(rawSelBg, bgRgb) : accentRgb;
        const selToward = luminance(selectionBgRgb) < 0.25 ? white : black;
        const rawSelText = parseColor(src.selectionText);
        const selectionTextRgb = rawSelText ? compositeOver(rawSelText, selectionBgRgb) : selToward;
        return {
            scheme,
            bg: rgbString(bgRgb),
            surface: rgbString(surfaceRgb),
            surfaceBar: rgbString(surfaceBarRgb),
            surfaceWell: rgbString(surfaceWellRgb),
            text: ensureContrast(textRgb, bgs, 4.6, toward),
            heading: ensureContrast(rawHeading ? compositeOver(rawHeading, bgRgb) : textRgb, bgs, 4.6, toward),
            muted: ensureContrast(mutedRgb, bodyBgs, 4.6, toward),
            border: rgbString(borderRgb),
            link,
            linkHover,
            linkVisited: ensureContrast(mixColor(accent2Rgb, mutedRgb, 0.45), bgs, 4.6, toward),
            linkNew: ensureContrast(dangerRgb, bgs, 4.6, toward),
            selectionBg: rgbString(selectionBgRgb),
            selectionText: ensureContrast(selectionTextRgb, [selectionBgRgb], 4.6, selToward),
            font: cleanFont(src.font, 'system-ui, sans-serif'),
            headingFont: cleanFont(src.headingFont, 'inherit'),
            monoFont: cleanFont(src.monoFont, 'ui-monospace, Consolas, monospace')
        };
    }

    function articleThemeCSS(theme) {
        const t = theme || resolveArticleTheme({});
        return ':root,html,body{'
            + 'color-scheme:' + t.scheme + ';'
            + '--lw-bg:' + t.bg + ';'
            + '--lw-surface:' + t.surface + ';'
            + '--lw-surface-bar:' + t.surfaceBar + ';'
            + '--lw-surface-well:' + t.surfaceWell + ';'
            + '--lw-text:' + t.text + ';'
            + '--lw-heading:' + t.heading + ';'
            + '--lw-muted:' + t.muted + ';'
            + '--lw-border:' + t.border + ';'
            + '--lw-link:' + t.link + ';'
            + '--lw-link-hover:' + t.linkHover + ';'
            + '--lw-link-visited:' + t.linkVisited + ';'
            + '--lw-link-new:' + t.linkNew + ';'
            + '--lw-sel-bg:' + t.selectionBg + ';'
            + '--lw-sel-text:' + t.selectionText + ';'
            + '--lw-font:' + t.font + ';'
            + '--lw-heading-font:' + t.headingFont + ';'
            + '--lw-mono-font:' + t.monoFont + ';'
            + '--background-color-base:var(--lw-bg);'
            + '--background-color-neutral:var(--lw-surface);'
            + '--background-color-neutral-subtle:var(--lw-surface-well);'
            + '--background-color-interactive:var(--lw-surface-bar);'
            + '--background-color-interactive-subtle:var(--lw-surface);'
            + '--background-color-progressive-subtle:var(--lw-surface-bar);'
            + '--color-base:var(--lw-text);'
            + '--color-emphasized:var(--lw-heading);'
            + '--color-subtle:var(--lw-muted);'
            + '--color-progressive:var(--lw-link);'
            + '--color-progressive--hover:var(--lw-link-hover);'
            + '--color-progressive--active:var(--lw-link-hover);'
            + '--color-visited:var(--lw-link-visited);'
            + '--color-destructive:var(--lw-link-new);'
            + '--border-color-base:var(--lw-border);'
            + '--border-color-subtle:var(--lw-border);'
            + '--border-color-muted:var(--lw-border);'
            + '}'
            + 'html,body,.mw-page-container,.mw-page-container-inner,.mw-content-container,.mw-body,#content,#bodyContent,#mw-content-text,#mw-mf-viewport,#mw-mf-page-center{'
            + 'background:var(--lw-bg)!important;background-color:var(--lw-bg)!important;color:var(--lw-text)!important;font-family:var(--lw-font);scrollbar-color:var(--lw-muted) var(--lw-surface-well);'
            + '}'
            + 'h1,h2,h3,h4,h5,h6,.mw-first-heading,.firstHeading,.mw-headline{color:var(--lw-heading)!important;border-color:var(--lw-border)!important;font-family:var(--lw-heading-font);}'
            + 'a,a:link{color:var(--lw-link)!important;}'
            + 'a:visited{color:var(--lw-link-visited)!important;}'
            + 'a:hover,a:focus-visible{color:var(--lw-link-hover)!important;}'
            + 'a.new,.new{color:var(--lw-link-new)!important;}'
            + 'a.mw-selflink,a.selflink,a:not([href]){color:inherit!important;}'
            + '::selection{background:var(--lw-sel-bg);color:var(--lw-sel-text);}'
            + '.infobox,.infobox td,.wikitable,.wikitable td,.sidebar,.sidebar-content,.navbox,.navbox-list,.navbox-odd,.navbox-even,.klappleiste,.klappleiste-inhalt,.toc,#toc,.toccolours,.schwesterbox,.hatnote,.catlinks,.thumbinner,figure[typeof~="mw:File/Thumb"],.gallerybox .thumb,.ambox,.tmbox,.ombox,.cmbox,.fmbox,.mbox-text,.hintergrundfarbe1,.hintergrundfarbe2,.hintergrundfarbe3,.hintergrundfarbe4,.hintergrundfarbe5,.hintergrundfarbe6,.hintergrundfarbe7,.hintergrundfarbe8,.hintergrundfarbe9,.hintergrundfarbe-basis,.equation-box,.zim-footer{'
            + 'background:var(--lw-surface)!important;background-color:var(--lw-surface)!important;background-image:none!important;color:var(--lw-text)!important;border-color:var(--lw-border)!important;'
            + '}'
            + '.infobox th,.infobox-above,.infobox-header,.wikitable th,.navbox-title,.navbox-group,.navbox-abovebelow,.klappleiste-kopf,.sidebar-title,.sidebar-heading,.sidebar-list-title{'
            + 'background:var(--lw-surface-bar)!important;background-color:var(--lw-surface-bar)!important;background-image:none!important;color:var(--lw-heading)!important;border-color:var(--lw-border)!important;'
            + '}'
            + '.infobox th *:not(a),.infobox-above *:not(a),.infobox-header *:not(a),.wikitable th *:not(a),.navbox-title *:not(a),.navbox-group *:not(a),.navbox-abovebelow *:not(a),.klappleiste-kopf *:not(a),.sidebar-title *:not(a),.sidebar-heading *:not(a),.sidebar-list-title *:not(a){color:inherit!important;}'
            + 'pre,code,kbd,samp,.mw-code,.mw-highlight,blockquote{background:var(--lw-surface-well)!important;background-color:var(--lw-surface-well)!important;color:var(--lw-text)!important;border-color:var(--lw-border)!important;font-family:var(--lw-mono-font);}'
            + '.thumbcaption,figcaption,.infobox-caption,.hatnote,.catlinks,.zim-footer,.mw-content-subtitle,#contentSub{color:var(--lw-muted)!important;}'
            + 'div[style*="background-image:linear-gradient(180deg, #E8E8E8"]{background:var(--lw-surface)!important;background-image:none!important;color:var(--lw-muted)!important;border-color:var(--lw-border)!important;}'
            + 'hr{border-color:var(--lw-border)!important;}'
            + 'html[data-lw-scheme="dark"] :is(div,span,p,table,tr,td,th,li,blockquote,section,article,aside):not(img):not(svg):is([style*="background:#fff" i],[style*="background: #fff" i],[style*="background:white" i],[style*="background: white" i],[style*="background-color:#fff" i],[style*="background-color: #fff" i],[style*="background-color:white" i],[style*="background-color: white" i],[style*="background-color:#f" i],[style*="background-color: #f" i],[style*="background-color:#e" i],[style*="background-color: #e" i],[style*="background:#f" i],[style*="background: #f" i],[style*="background:#e" i],[style*="background: #e" i]){background:var(--lw-surface)!important;background-color:var(--lw-surface)!important;background-image:none!important;color:var(--lw-text)!important;border-color:var(--lw-border)!important;}'
            + 'html[data-lw-scheme="dark"] :is([style*="color:#000" i],[style*="color: #000" i],[style*="color:black" i],[style*="color: black" i]):not(img):not(svg){color:var(--lw-text)!important;}'
            + 'html[data-lw-scheme="dark"] :is(.mw-invert,.skin-invert,.skin-invert-image img,img.mwe-math-fallback-image-inline,img.mwe-math-fallback-image-display){filter:invert(1) hue-rotate(180deg);}'
            + 'html[data-lw-scheme="dark"] .mw-no-invert{filter:none;}';
    }

    function adoptTheme(doc, theme) {
        if (!doc || !doc.documentElement || !theme) return;
        const root = doc.documentElement;
        if (root.dataset) root.dataset.lwScheme = theme.scheme;
        if (root.style) root.style.colorScheme = theme.scheme;
        if (root.classList) {
            root.classList.remove('skin-theme-clientpref-os', 'skin-theme-clientpref-day', 'skin-theme-clientpref-night');
            root.classList.add(theme.scheme === 'dark' ? 'skin-theme-clientpref-night' : 'skin-theme-clientpref-day');
        }
        const css = articleThemeCSS(theme);
        const parent = doc.head || root;
        let style = doc.getElementById('aurago-lw-theme');
        if (!style && typeof doc.createElement === 'function') {
            style = doc.createElement('style');
            style.id = 'aurago-lw-theme';
        }
        if (style) {
            if (style.textContent !== css) style.textContent = css;
            if (parent && parent.lastElementChild !== style && typeof parent.appendChild === 'function') {
                parent.appendChild(style);
            }
        }
    }

    window.LocalWikipediaViews = { CONTENT_PREFIX, esc, icon, contentURL, isContentPath, pathFromLocation, percent, readable, stateKind, monthLabel, shell, stateView, banners, staleBanner, results, suggestions, footer, toolbarTarget, adoptLinks, parseColor, compositeOver, luminance, contrastRatio, ensureContrast, resolveArticleTheme, articleThemeCSS, adoptTheme };
})();
