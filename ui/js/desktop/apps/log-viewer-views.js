(function () {
    'use strict';

    const ICONS = {
        sidebar: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2" y="2.5" width="12" height="11" rx="2"/><path d="M6 2.5v11"/></svg>',
        search: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="7" r="4.5"/><path d="m10.5 10.5 3 3"/></svg>',
        close: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 4 8 8M12 4l-8 8"/></svg>',
        refresh: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M13 8a5 5 0 1 1-1.5-3.5L13 6"/><path d="M13 2.5V6H9.5"/></svg>',
        pause: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="3" width="3" height="10" rx="0.8"/><rect x="9" y="3" width="3" height="10" rx="0.8"/></svg>',
        play: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 3 7.5 5L5 13z"/></svg>',
        follow: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8.5M4.5 7.5 8 11l3.5-3.5"/><path d="M3 13.5h10"/></svg>',
        copy: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="8" rx="1.5"/><path d="M3.5 10.5h-.5a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v.5"/></svg>',
        check: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m3 8.5 3.2 3.2L13 4.8"/></svg>',
        clear: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 4.5h10M6.2 4.5V3a.8.8 0 0 1 .8-.8h2a.8.8 0 0 1 .8.8v1.5M5 4.5l.6 8.3a1 1 0 0 0 1 .9h2.8a1 1 0 0 0 1-.9L11 4.5"/></svg>',
        download: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 2.5v8M5 7.5l3 3 3-3"/><path d="M2.5 12v1a1 1 0 0 0 1 1h9a1 1 0 0 0 1-1v-1"/></svg>',
        wrap: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h8a2 2 0 1 1 0 4H8.5M2.5 12h3.5"/><path d="m10 10.3-1.7 1.7 1.7 1.7"/></svg>',
        arrowUp: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 10 4-4 4 4"/></svg>',
        arrowDown: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m4 6 4 4 4-4"/></svg>',
        alert: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7.1 2.7 1.9 11.9a1 1 0 0 0 .9 1.5h10.4a1 1 0 0 0 .9-1.5L8.9 2.7a1 1 0 0 0-1.8 0z"/><path d="M8 6.2v3M8 11.3h.01"/></svg>',
        file: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.5 2H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V5.5z"/><path d="M9.5 2v3.5H13"/></svg>',
        keyboard: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="1.5" y="4" width="13" height="8.5" rx="1.5"/><path d="M4 7h.01M6.5 7h.01M9 7h.01M11.5 7h.01M5 10h6"/></svg>',
        filter: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.5 3.5h11l-4.2 4.8v3.9l-2.6 1.3V8.3z"/></svg>',
        json: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5.5 3C4 3 3.5 3.8 3.5 5v1.3c0 .9-.5 1.4-1.5 1.7 1 .3 1.5.8 1.5 1.7V11c0 1.2.5 2 2 2M10.5 3c1.5 0 2 .8 2 2v1.3c0 .9.5 1.4 1.5 1.7-1 .3-1.5.8-1.5 1.7V11c0 1.2-.5 2-2 2"/></svg>',
        reconnect: '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.5 7a4.8 4.8 0 0 0-8-2.6L3 6"/><path d="M3 2.5V6h3.5"/><path d="M3.5 9a4.8 4.8 0 0 0 8 2.6L13 10"/><path d="M13 13.5V10H9.5"/></svg>'
    };

    const MAX_INLINE_ATTRS = 5;
    const TAIL_OPTIONS = [200, 500, 1000, 2000];

    function el(tag, className) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        return node;
    }

    function icon(name) {
        return '<span class="vd-logviewer-ico" aria-hidden="true">' + (ICONS[name] || '') + '</span>';
    }

    function iconNode(name) {
        const span = el('span', 'vd-logviewer-ico');
        span.setAttribute('aria-hidden', 'true');
        span.innerHTML = ICONS[name] || '';
        return span;
    }

    function levelClass(level) {
        const key = String(level || '').toLowerCase();
        if (key === 'debug' || key === 'info' || key === 'warn' || key === 'error') return key;
        return '';
    }

    function formatShortTime(value) {
        const raw = String(value || '');
        if (!raw) return '';
        const date = new Date(raw);
        if (Number.isNaN(date.getTime())) return raw.length > 12 ? raw.slice(11, 19) : raw;
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    }

    function formatFullTime(value) {
        const raw = String(value || '');
        if (!raw) return '';
        const date = new Date(raw);
        if (Number.isNaN(date.getTime())) return raw;
        const pad = (n, len) => String(n).padStart(len || 2, '0');
        return date.getFullYear() + '-' + pad(date.getMonth() + 1) + '-' + pad(date.getDate()) +
            ' ' + pad(date.getHours()) + ':' + pad(date.getMinutes()) + ':' + pad(date.getSeconds()) +
            '.' + pad(date.getMilliseconds(), 3);
    }

    function formatRelativeMtime(value) {
        if (!value) return '';
        const ms = Date.parse(value);
        if (!Number.isFinite(ms)) return '';
        const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
        if (diffSec < 60) return diffSec + 's';
        const diffMin = Math.floor(diffSec / 60);
        if (diffMin < 60) return diffMin + 'm';
        const diffHr = Math.floor(diffMin / 60);
        if (diffHr < 24) return diffHr + 'h';
        const diffDay = Math.floor(diffHr / 24);
        if (diffDay < 30) return diffDay + 'd';
        const date = new Date(ms);
        return (date.getMonth() + 1) + '/' + date.getDate();
    }

    function tryPrettyJSON(value) {
        const raw = typeof value === 'string' ? value.trim() : '';
        if (!raw || (raw[0] !== '{' && raw[0] !== '[')) return null;
        try {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object') return JSON.stringify(parsed, null, 2);
        } catch (_) {}
        return null;
    }

    function appendHighlighted(parent, text, query, isRegex) {
        const source = String(text == null ? '' : text);
        const Filters = window.LogViewerFilters;
        if (!Filters || typeof Filters.highlightParts !== 'function' || !query || !String(query).trim()) {
            parent.appendChild(document.createTextNode(source));
            return;
        }
        const parts = Filters.highlightParts(source, query, isRegex);
        for (let i = 0; i < parts.length; i += 1) {
            const part = parts[i];
            if (!part.text) continue;
            if (part.match) {
                const mark = el('mark', 'vd-logviewer-mark');
                mark.textContent = part.text;
                parent.appendChild(mark);
            } else {
                parent.appendChild(document.createTextNode(part.text));
            }
        }
    }

    function shellMarkup(state, ctx, t, esc) {
        const tailOptions = TAIL_OPTIONS.map((n) => (
            '<option value="' + n + '"' + (n === state.tailLines ? ' selected' : '') + '>' + n + '</option>'
        )).join('');
        const cls = ['vd-logviewer', 'is-detail-closed'];
        if (!state.sidebarOpen) cls.push('is-sidebar-closed');
        if (state.wrap) cls.push('is-wrap');
        return '' +
            '<div class="' + cls.join(' ') + '" style="--lv-font:' + state.fontSize + 'px;--lv-row-h:' + Math.max(26, Math.round(state.fontSize * 1.9 + 5)) + 'px">' +
                '<header class="vd-logviewer-toolbar">' +
                    '<div class="vd-logviewer-toolbar-lead">' +
                        '<button type="button" class="vd-logviewer-icon-btn" data-role="sidebar-toggle" aria-pressed="' + (state.sidebarOpen ? 'true' : 'false') + '" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_toggle_sidebar')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_toggle_sidebar')) + '">' + icon('sidebar') + '</button>' +
                        '<span class="vd-logviewer-kicker">' + esc(ctx, t(ctx, 'desktop.app_log_viewer')) + '</span>' +
                    '</div>' +
                    '<div class="vd-logviewer-searchbox" data-role="searchbox">' +
                        icon('search') +
                        '<input class="vd-logviewer-search" type="search" data-role="search" autocomplete="off" spellcheck="false" placeholder="' + esc(ctx, t(ctx, 'desktop.log_viewer_search')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_search')) + '">' +
                        '<button type="button" class="vd-logviewer-search-clear" data-role="search-clear" hidden title="' + esc(ctx, t(ctx, 'desktop.log_viewer_clear_search')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_clear_search')) + '">' + icon('close') + '</button>' +
                        '<label class="vd-logviewer-opt" data-role="regex-opt" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_regex_help')) + '">' +
                            '<input class="vd-logviewer-sr-check" type="checkbox" data-role="regex"><span>.*</span>' +
                        '</label>' +
                        '<label class="vd-logviewer-opt" data-role="whole-opt" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_whole_file')) + '">' +
                            '<input class="vd-logviewer-sr-check" type="checkbox" data-role="whole">' + icon('file') + '<span class="vd-logviewer-opt-label">' + esc(ctx, t(ctx, 'desktop.log_viewer_whole_file')) + '</span>' +
                        '</label>' +
                    '</div>' +
                    '<div class="vd-logviewer-toolbar-actions">' +
                        '<span class="vd-logviewer-live" data-role="live" role="status">' + esc(ctx, t(ctx, 'desktop.log_viewer_live')) + '</span>' +
                        '<button type="button" class="vd-logviewer-btn" data-role="pause" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_pause')) + '">' + icon('pause') + '<span class="vd-logviewer-btn-label" data-role="pause-label">' + esc(ctx, t(ctx, 'desktop.log_viewer_pause')) + '</span></button>' +
                        '<button type="button" class="vd-logviewer-btn" data-role="autoscroll" aria-pressed="true" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_autoscroll')) + '">' + icon('follow') + '<span class="vd-logviewer-btn-label">' + esc(ctx, t(ctx, 'desktop.log_viewer_autoscroll')) + '</span></button>' +
                        '<select class="vd-logviewer-select" data-role="tail" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_tail_lines')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_tail_lines')) + '">' + tailOptions + '</select>' +
                        '<button type="button" class="vd-logviewer-btn" data-role="copy-visible" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_copy_visible')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_copy_visible')) + '">' + icon('copy') + '</button>' +
                        '<button type="button" class="vd-logviewer-btn" data-role="clear" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_clear')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_clear')) + '">' + icon('clear') + '</button>' +
                        '<button type="button" class="vd-logviewer-btn" data-role="download" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_download')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_download')) + '">' + icon('download') + '</button>' +
                    '</div>' +
                '</header>' +
                '<div class="vd-logviewer-filterbar">' +
                    '<div class="vd-logviewer-filterbar-left">' +
                        '<div class="vd-logviewer-levels" data-role="levels"></div>' +
                        '<div class="vd-logviewer-stepper vd-logviewer-issues" data-role="issues">' +
                            '<button type="button" data-role="prev-issue" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_prev_issue')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_prev_issue')) + '">' + icon('arrowUp') + '</button>' +
                            '<span class="vd-logviewer-issue-count" data-role="issue-count">0</span>' +
                            '<button type="button" data-role="next-issue" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_next_issue')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_next_issue')) + '">' + icon('arrowDown') + '</button>' +
                        '</div>' +
                        '<button type="button" class="vd-logviewer-link-btn" data-role="reset-filters" hidden>' + esc(ctx, t(ctx, 'desktop.log_viewer_reset_filters')) + '</button>' +
                    '</div>' +
                    '<div class="vd-logviewer-filterbar-right">' +
                        '<button type="button" class="vd-logviewer-btn is-compact" data-role="wrap" aria-pressed="' + (state.wrap ? 'true' : 'false') + '" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_wrap')) + '">' + icon('wrap') + '<span class="vd-logviewer-btn-label">' + esc(ctx, t(ctx, 'desktop.log_viewer_wrap')) + '</span></button>' +
                        '<div class="vd-logviewer-stepper" role="group" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_font_size')) + '">' +
                            '<button type="button" data-role="font-dec" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_font_dec')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_font_dec')) + '">−</button>' +
                            '<button type="button" class="vd-logviewer-font-val" data-role="font-reset" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_font_reset')) + '">' + state.fontSize + 'px</button>' +
                            '<button type="button" data-role="font-inc" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_font_inc')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_font_inc')) + '">+</button>' +
                        '</div>' +
                        '<button type="button" class="vd-logviewer-icon-btn is-compact" data-role="shortcuts-btn" aria-expanded="false" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcuts')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcuts')) + '">' + icon('keyboard') + '</button>' +
                    '</div>' +
                '</div>' +
                '<div class="vd-logviewer-body">' +
                    '<div class="vd-logviewer-scrim" data-role="scrim" hidden></div>' +
                    '<aside class="vd-logviewer-sidebar" data-role="sidebar">' +
                        '<div class="vd-logviewer-pane-head">' +
                            '<span class="vd-logviewer-pane-title">' + esc(ctx, t(ctx, 'desktop.log_viewer_files')) + '</span>' +
                            '<span class="vd-logviewer-pill" data-role="files-count">0</span>' +
                            '<button type="button" class="vd-logviewer-icon-btn is-xs" data-role="refresh-files" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_refresh_files')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_refresh_files')) + '">' + icon('refresh') + '</button>' +
                        '</div>' +
                        '<div class="vd-logviewer-file-filter-wrap" data-role="file-filter-wrap" hidden>' +
                            '<input class="vd-logviewer-file-filter" type="search" data-role="file-filter" autocomplete="off" spellcheck="false" placeholder="' + esc(ctx, t(ctx, 'desktop.log_viewer_filter_files')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_filter_files')) + '">' +
                        '</div>' +
                        '<div class="vd-logviewer-files" data-role="files"></div>' +
                        '<div class="vd-logviewer-sidebar-foot" data-role="log-dir"></div>' +
                    '</aside>' +
                    '<section class="vd-logviewer-list">' +
                        '<div class="vd-logviewer-banner" data-role="banner" role="alert" hidden>' +
                            icon('alert') +
                            '<span class="vd-logviewer-banner-text" data-role="banner-text"></span>' +
                            '<button type="button" class="vd-logviewer-banner-btn" data-role="reconnect" hidden>' + icon('reconnect') + '<span>' + esc(ctx, t(ctx, 'desktop.log_viewer_reconnect')) + '</span></button>' +
                            '<button type="button" class="vd-logviewer-icon-btn is-xs" data-role="banner-close" aria-label="' + esc(ctx, t(ctx, 'desktop.close')) + '">' + icon('close') + '</button>' +
                        '</div>' +
                        '<div class="vd-logviewer-colhead" aria-hidden="true">' +
                            '<span>#</span>' +
                            '<span class="vd-logviewer-col-time">' + esc(ctx, t(ctx, 'desktop.log_viewer_col_time')) + '</span>' +
                            '<span>' + esc(ctx, t(ctx, 'desktop.log_viewer_col_level')) + '</span>' +
                            '<span>' + esc(ctx, t(ctx, 'desktop.log_viewer_col_message')) + '</span>' +
                        '</div>' +
                        '<div class="vd-logviewer-scroller" data-role="scroller" tabindex="0" role="listbox" aria-label="' + esc(ctx, t(ctx, 'desktop.app_log_viewer')) + '">' +
                            '<div data-role="spacer-top"></div>' +
                            '<div data-role="rows"></div>' +
                            '<div data-role="spacer-bottom"></div>' +
                        '</div>' +
                        '<button type="button" class="vd-logviewer-jump" data-role="jump" hidden>' + esc(ctx, t(ctx, 'desktop.log_viewer_jump_latest')) + '</button>' +
                    '</section>' +
                    '<aside class="vd-logviewer-detail" data-role="detail">' +
                        '<div class="vd-logviewer-pane-head">' +
                            '<span class="vd-logviewer-pane-title">' + esc(ctx, t(ctx, 'desktop.log_viewer_details')) + '</span>' +
                            '<span class="vd-logviewer-pill" data-role="detail-line">—</span>' +
                            '<div class="vd-logviewer-detail-nav">' +
                                '<button type="button" class="vd-logviewer-icon-btn is-xs" data-role="detail-prev" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_prev_line')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_prev_line')) + '">' + icon('arrowUp') + '</button>' +
                                '<button type="button" class="vd-logviewer-icon-btn is-xs" data-role="detail-next" title="' + esc(ctx, t(ctx, 'desktop.log_viewer_next_line')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_next_line')) + '">' + icon('arrowDown') + '</button>' +
                                '<button type="button" class="vd-logviewer-icon-btn is-xs" data-role="detail-close" title="' + esc(ctx, t(ctx, 'desktop.close')) + '" aria-label="' + esc(ctx, t(ctx, 'desktop.close')) + '">' + icon('close') + '</button>' +
                            '</div>' +
                        '</div>' +
                        '<div class="vd-logviewer-detail-body" data-role="detail-body"></div>' +
                        '<div class="vd-logviewer-detail-actions">' +
                            '<button type="button" class="vd-logviewer-primary-btn" data-role="copy">' + icon('copy') + '<span>' + esc(ctx, t(ctx, 'desktop.log_viewer_copy_raw')) + '</span></button>' +
                            '<button type="button" class="vd-logviewer-btn" data-role="copy-json">' + icon('json') + '<span>' + esc(ctx, t(ctx, 'desktop.log_viewer_copy_json')) + '</span></button>' +
                        '</div>' +
                    '</aside>' +
                '</div>' +
                '<footer class="vd-logviewer-statusbar">' +
                    '<span class="vd-logviewer-status-file" data-role="status-file">—</span>' +
                    '<span class="vd-logviewer-status-sep" aria-hidden="true">·</span>' +
                    '<span class="vd-logviewer-status-item" data-role="status-count"></span>' +
                    '<span class="vd-logviewer-status-pill" data-role="status-mode" hidden></span>' +
                    '<span class="vd-logviewer-status-buffer" data-role="status-buffer"></span>' +
                    '<span class="vd-logviewer-status-hints" aria-hidden="true">' +
                        '<kbd>/</kbd> ' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_search')) + ' · ' +
                        '<kbd>[</kbd><kbd>]</kbd> ' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_issues')) + ' · ' +
                        '<kbd>p</kbd> ' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_pause')) +
                    '</span>' +
                '</footer>' +
                '<div class="vd-logviewer-shortcuts" data-role="shortcuts-popover" role="dialog" aria-label="' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcuts')) + '" hidden>' +
                    '<div class="vd-logviewer-pane-head">' +
                        '<span class="vd-logviewer-pane-title">' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcuts')) + '</span>' +
                        '<button type="button" class="vd-logviewer-icon-btn is-xs" data-role="shortcuts-close" aria-label="' + esc(ctx, t(ctx, 'desktop.close')) + '">' + icon('close') + '</button>' +
                    '</div>' +
                    '<dl class="vd-logviewer-shortcut-list">' +
                        '<dt><kbd>/</kbd> · <kbd>Ctrl+F</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_search')) + '</dd>' +
                        '<dt><kbd>↑</kbd>/<kbd>↓</kbd> · <kbd>j</kbd>/<kbd>k</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_nav')) + '</dd>' +
                        '<dt><kbd>[</kbd> / <kbd>]</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_issues')) + '</dd>' +
                        '<dt><kbd>p</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_pause')) + '</dd>' +
                        '<dt><kbd>w</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_wrap')) + '</dd>' +
                        '<dt><kbd>g</kbd> / <kbd>G</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_jump')) + '</dd>' +
                        '<dt><kbd>c</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_clear')) + '</dd>' +
                        '<dt><kbd>Esc</kbd></dt><dd>' + esc(ctx, t(ctx, 'desktop.log_viewer_shortcut_close')) + '</dd>' +
                    '</dl>' +
                '</div>' +
            '</div>';
    }

    function sortFiles(files) {
        return (Array.isArray(files) ? files.slice() : []).sort((a, b) => {
            if (a.name === 'aurago.log' && b.name !== 'aurago.log') return -1;
            if (b.name === 'aurago.log' && a.name !== 'aurago.log') return 1;
            const at = Date.parse(a.mtime || '') || 0;
            const bt = Date.parse(b.mtime || '') || 0;
            if (at !== bt) return bt - at;
            return String(a.name || '').localeCompare(String(b.name || ''));
        });
    }

    function renderFiles(state, helpers) {
        const host = helpers.q('files');
        const countEl = helpers.q('files-count');
        const filterWrap = helpers.q('file-filter-wrap');
        const dirEl = helpers.q('log-dir');
        if (!host) return;
        const sorted = sortFiles(state.files);
        if (countEl) countEl.textContent = String(sorted.length);
        if (filterWrap) filterWrap.hidden = sorted.length < 4 && !state.fileFilter;
        if (dirEl) {
            dirEl.textContent = state.logDir || '';
            dirEl.title = state.logDir || '';
            dirEl.hidden = !state.logDir;
        }
        host.textContent = '';
        if (!sorted.length) {
            const empty = el('div', 'vd-logviewer-empty');
            empty.textContent = helpers.t('desktop.log_viewer_no_files', { dir: state.logDir || '' });
            host.appendChild(empty);
            return;
        }
        const needle = String(state.fileFilter || '').trim().toLowerCase();
        const filtered = needle
            ? sorted.filter((file) => String(file.name || '').toLowerCase().indexOf(needle) !== -1)
            : sorted;
        if (!filtered.length) {
            const empty = el('div', 'vd-logviewer-empty');
            empty.textContent = helpers.t('desktop.log_viewer_empty');
            host.appendChild(empty);
            return;
        }
        filtered.forEach((file) => {
            const btn = el('button', 'vd-logviewer-file');
            btn.type = 'button';
            btn.setAttribute('data-file', file.name);
            const active = file.name === state.file;
            if (active) btn.classList.add('is-active');
            if (active && !state.paused && !state.wholeFile) btn.classList.add('is-live');
            const nameRow = el('div', 'vd-logviewer-file-name');
            const nameText = el('span', 'vd-logviewer-file-title');
            nameText.textContent = file.name;
            nameText.title = file.name;
            nameRow.appendChild(nameText);
            if (active && !state.paused && !state.wholeFile) {
                const dot = el('span', 'vd-logviewer-file-dot');
                dot.setAttribute('aria-hidden', 'true');
                nameRow.appendChild(dot);
            }
            const meta = el('div', 'vd-logviewer-file-meta');
            const parts = [helpers.formatFileSize(file)];
            if (file.lines_est > 0) parts.push(helpers.t('desktop.log_viewer_lines_est', { count: file.lines_est }));
            const rel = formatRelativeMtime(file.mtime);
            if (rel) parts.push(rel);
            meta.textContent = parts.join(' · ');
            if (file.mtime) meta.title = formatFullTime(file.mtime);
            btn.appendChild(nameRow);
            btn.appendChild(meta);
            btn.addEventListener('click', () => helpers.onSelectFile(file.name));
            host.appendChild(btn);
        });
    }

    function renderLevels(state, helpers) {
        const host = helpers.q('levels');
        if (!host || !state.filters) return;
        host.textContent = '';
        const counts = state.filters.countLevels
            ? state.filters.countLevels(state.records)
            : { DEBUG: 0, INFO: 0, WARN: 0, ERROR: 0 };
        (state.filters.LEVELS || ['DEBUG', 'INFO', 'WARN', 'ERROR']).forEach((level) => {
            const chip = el('button', 'vd-logviewer-chip');
            chip.type = 'button';
            chip.setAttribute('data-level', level);
            const isOn = state.filters.levels[level] !== false;
            chip.setAttribute('aria-pressed', isOn ? 'true' : 'false');
            if (isOn) chip.classList.add('is-on');
            const key = 'desktop.log_viewer_level_' + level.toLowerCase();
            chip.title = helpers.t('desktop.log_viewer_level_solo_hint');
            const dot = el('span', 'vd-logviewer-chip-dot');
            dot.setAttribute('aria-hidden', 'true');
            chip.appendChild(dot);
            chip.appendChild(document.createTextNode(helpers.t(key)));
            const count = el('span', 'vd-logviewer-chip-count');
            count.textContent = String(counts[level] || 0);
            chip.appendChild(count);
            chip.addEventListener('click', () => helpers.onToggleLevel(level));
            chip.addEventListener('dblclick', (event) => {
                event.preventDefault();
                helpers.onSoloLevel(level);
            });
            host.appendChild(chip);
        });
    }

    function renderRow(state, record, index, isSelected, helpers) {
        const row = el('button', 'vd-logviewer-row');
        row.type = 'button';
        row.setAttribute('role', 'option');
        row.setAttribute('aria-selected', isSelected ? 'true' : 'false');
        const lv = levelClass(record.level);
        if (lv) row.classList.add('is-lv-' + lv);
        if (isSelected) row.classList.add('is-selected');

        const no = el('span', 'vd-logviewer-row-no');
        no.textContent = String(record.line_no || index + 1);

        const time = el('span', 'vd-logviewer-row-time');
        time.textContent = formatShortTime(record.time);
        if (record.time) time.title = formatFullTime(record.time);

        const levelCell = el('span', 'vd-logviewer-row-level');
        const badge = el('span', 'vd-logviewer-level' + (lv ? ' is-' + lv : ''));
        badge.textContent = record.level || '—';
        levelCell.appendChild(badge);

        const msg = el('span', 'vd-logviewer-row-msg');
        const query = state.filters ? state.filters.query : '';
        const isRegex = state.filters ? state.filters.regex : false;
        const msgText = record.msg || record.raw || '';
        const msgSpan = el('span', 'vd-logviewer-msg-text');
        appendHighlighted(msgSpan, msgText, query, isRegex);
        msg.appendChild(msgSpan);

        if (record.truncated) {
            const trunc = el('span', 'vd-logviewer-trunc-pill');
            trunc.textContent = helpers.t('desktop.log_viewer_line_truncated');
            msg.appendChild(trunc);
        }

        const attrs = record.attrs && typeof record.attrs === 'object' ? record.attrs : null;
        if (attrs) {
            const keys = Object.keys(attrs).sort();
            if (keys.length) {
                const wrap = el('span', 'vd-logviewer-inline-attrs');
                const shown = Math.min(keys.length, MAX_INLINE_ATTRS);
                for (let i = 0; i < shown; i += 1) {
                    const key = keys[i];
                    const chip = el('span', 'vd-logviewer-inline-attr');
                    const keyEl = el('span', 'vd-logviewer-inline-attr-k');
                    keyEl.textContent = key + '=';
                    chip.appendChild(keyEl);
                    const valEl = el('span', 'vd-logviewer-inline-attr-v');
                    appendHighlighted(valEl, attrs[key] == null ? '' : String(attrs[key]), query, isRegex);
                    chip.appendChild(valEl);
                    wrap.appendChild(chip);
                }
                if (keys.length > MAX_INLINE_ATTRS) {
                    const more = el('span', 'vd-logviewer-inline-attr is-more');
                    more.textContent = '+' + (keys.length - MAX_INLINE_ATTRS);
                    wrap.appendChild(more);
                }
                msg.appendChild(wrap);
            }
        }

        row.appendChild(no);
        row.appendChild(time);
        row.appendChild(levelCell);
        row.appendChild(msg);
        row.addEventListener('click', () => helpers.onSelectRow(index, record));
        return row;
    }

    function renderEmpty(state, helpers) {
        const box = el('div', 'vd-logviewer-empty-card');
        const invalid = state.filters && state.filters.regexInvalid && state.filters.regexInvalid();
        const active = state.filters && state.filters.hasActiveFilters && state.filters.hasActiveFilters();
        box.appendChild(iconNode(invalid ? 'alert' : active ? 'filter' : 'file'));
        const msg = el('p', 'vd-logviewer-empty-text');
        if (invalid) {
            msg.textContent = helpers.t('desktop.log_viewer_invalid_regex');
        } else if (state.records.length) {
            msg.textContent = helpers.t('desktop.log_viewer_empty');
        } else {
            msg.textContent = state.file ? helpers.t('desktop.log_viewer_empty') : helpers.t('desktop.log_viewer_select_file');
        }
        box.appendChild(msg);
        if (invalid || (active && state.records.length)) {
            const btn = el('button', 'vd-logviewer-btn');
            btn.type = 'button';
            btn.textContent = helpers.t('desktop.log_viewer_reset_filters');
            btn.addEventListener('click', () => helpers.onResetFilters());
            box.appendChild(btn);
        }
        return box;
    }

    function renderContextLine(record, isCurrent) {
        const line = el('div', 'vd-logviewer-context-line' + (isCurrent ? ' is-current' : ''));
        const no = el('span', 'vd-logviewer-context-no');
        no.textContent = String(record.line_no || '');
        const text = el('span', 'vd-logviewer-context-text');
        text.textContent = record.raw || record.msg || '';
        line.appendChild(no);
        line.appendChild(text);
        return line;
    }

    function renderDetail(state, record, activeIndex, listLength, helpers) {
        const body = helpers.q('detail-body');
        const lineBadge = helpers.q('detail-line');
        const prevBtn = helpers.q('detail-prev');
        const nextBtn = helpers.q('detail-next');
        if (lineBadge) lineBadge.textContent = record ? helpers.t('desktop.log_viewer_line', { n: record.line_no || activeIndex + 1 }) : '—';
        if (prevBtn) prevBtn.disabled = !record || activeIndex <= 0;
        if (nextBtn) nextBtn.disabled = !record || activeIndex >= listLength - 1;
        if (!body) return;
        body.textContent = '';
        if (!record) {
            const empty = el('div', 'vd-logviewer-empty');
            empty.textContent = helpers.t('desktop.log_viewer_select_file');
            body.appendChild(empty);
            return;
        }

        const summary = el('div', 'vd-logviewer-detail-card');
        const topRow = el('div', 'vd-logviewer-detail-meta');
        const lv = levelClass(record.level);
        const badge = el('span', 'vd-logviewer-level' + (lv ? ' is-' + lv : ''));
        badge.textContent = record.level || '—';
        topRow.appendChild(badge);
        if (record.time) {
            const time = el('span', 'vd-logviewer-detail-time');
            time.textContent = formatFullTime(record.time);
            time.title = record.time;
            topRow.appendChild(time);
        }
        summary.appendChild(topRow);
        const dl = el('dl', 'vd-logviewer-kv');
        addKV(dl, helpers.t('desktop.log_viewer_col_file'), record.file || state.file || '—');
        if (record.time) addKV(dl, helpers.t('desktop.log_viewer_col_time'), record.time);
        addKV(dl, helpers.t('desktop.log_viewer_col_level'), record.level || '—');
        summary.appendChild(dl);
        body.appendChild(summary);

        if (record.msg) {
            const msgHead = el('div', 'vd-logviewer-section-head');
            const title = el('span', 'vd-logviewer-pane-title');
            title.textContent = helpers.t('desktop.log_viewer_col_message');
            msgHead.appendChild(title);
            const copyMsg = el('button', 'vd-logviewer-mini-btn');
            copyMsg.type = 'button';
            copyMsg.textContent = helpers.t('desktop.log_viewer_copy_value');
            copyMsg.addEventListener('click', () => helpers.onCopyText(record.msg, copyMsg));
            msgHead.appendChild(copyMsg);
            body.appendChild(msgHead);
            const pretty = tryPrettyJSON(record.msg);
            const msgBox = el('pre', 'vd-logviewer-detail-msg');
            msgBox.textContent = pretty || record.msg;
            body.appendChild(msgBox);
        }

        const attrs = record.attrs && typeof record.attrs === 'object' ? record.attrs : {};
        const keys = Object.keys(attrs).sort();
        if (keys.length) {
            const attrTitle = el('div', 'vd-logviewer-section-head');
            const title = el('span', 'vd-logviewer-pane-title');
            title.textContent = helpers.t('desktop.log_viewer_attr');
            attrTitle.appendChild(title);
            body.appendChild(attrTitle);

            const list = el('div', 'vd-logviewer-attr-list');
            keys.forEach((key) => {
                const value = attrs[key] == null ? '' : String(attrs[key]);
                const row = el('div', 'vd-logviewer-attr-row');
                const head = el('div', 'vd-logviewer-attr-head');
                const k = el('span', 'vd-logviewer-attr-key');
                k.textContent = key;
                head.appendChild(k);
                const actions = el('div', 'vd-logviewer-attr-actions');
                const filterBtn = el('button', 'vd-logviewer-mini-btn');
                filterBtn.type = 'button';
                filterBtn.title = helpers.t('desktop.log_viewer_filter_by_attr', { key });
                filterBtn.setAttribute('aria-label', helpers.t('desktop.log_viewer_filter_by_attr', { key }));
                filterBtn.appendChild(iconNode('filter'));
                filterBtn.addEventListener('click', () => helpers.onFilterAttr(key, value));
                const copyBtn = el('button', 'vd-logviewer-mini-btn');
                copyBtn.type = 'button';
                copyBtn.title = helpers.t('desktop.log_viewer_copy_value');
                copyBtn.setAttribute('aria-label', helpers.t('desktop.log_viewer_copy_value'));
                copyBtn.appendChild(iconNode('copy'));
                copyBtn.addEventListener('click', () => helpers.onCopyText(value, copyBtn));
                actions.appendChild(filterBtn);
                actions.appendChild(copyBtn);
                head.appendChild(actions);
                row.appendChild(head);
                const pretty = tryPrettyJSON(value);
                if (pretty) {
                    const pre = el('pre', 'vd-logviewer-attr-json');
                    pre.textContent = pretty;
                    row.appendChild(pre);
                } else {
                    const val = el('div', 'vd-logviewer-attr-val');
                    val.textContent = value;
                    row.appendChild(val);
                }
                list.appendChild(row);
            });
            body.appendChild(list);
        }

        const ctxData = record._context;
        if (ctxData && ((ctxData.before && ctxData.before.length) || (ctxData.after && ctxData.after.length))) {
            const ctxHead = el('div', 'vd-logviewer-section-head');
            const title = el('span', 'vd-logviewer-pane-title');
            title.textContent = helpers.t('desktop.log_viewer_context');
            ctxHead.appendChild(title);
            body.appendChild(ctxHead);
            const ctxBox = el('div', 'vd-logviewer-context');
            (ctxData.before || []).forEach((item) => ctxBox.appendChild(renderContextLine(item, false)));
            ctxBox.appendChild(renderContextLine(record, true));
            (ctxData.after || []).forEach((item) => ctxBox.appendChild(renderContextLine(item, false)));
            body.appendChild(ctxBox);
        }

        const rawHead = el('div', 'vd-logviewer-section-head');
        const rawTitle = el('span', 'vd-logviewer-pane-title');
        rawTitle.textContent = helpers.t('desktop.log_viewer_raw_line');
        rawHead.appendChild(rawTitle);
        body.appendChild(rawHead);
        const raw = el('pre', 'vd-logviewer-raw');
        raw.textContent = record.raw || '';
        body.appendChild(raw);
    }

    function addKV(dl, key, value) {
        const dt = el('dt');
        dt.textContent = key;
        const dd = el('dd');
        dd.textContent = value == null ? '' : String(value);
        dl.appendChild(dt);
        dl.appendChild(dd);
    }

    window.LogViewerViews = {
        ICONS,
        TAIL_OPTIONS,
        icon,
        iconNode,
        levelClass,
        shellMarkup,
        sortFiles,
        renderFiles,
        renderLevels,
        renderRow,
        renderEmpty,
        renderDetail,
        formatFullTime,
        formatShortTime,
        formatRelativeMtime,
        tryPrettyJSON
    };
}());
