(function () {
    'use strict';

    var codeMirrorModulePromise = null;

    var FONT_KEY = 'aurago.desktop.openscad.editor.fontsize';
    var WRAP_KEY = 'aurago.desktop.openscad.editor.wrap';
    var DEFAULT_FONT_SIZE = 13;
    var MIN_FONT_SIZE = 10;
    var MAX_FONT_SIZE = 22;
    var INDENT_UNIT = '  ';

    function loadCodeMirror() {
        if (!codeMirrorModulePromise) {
            codeMirrorModulePromise = import('/js/vendor/codemirror-bundle.esm.js');
        }
        return codeMirrorModulePromise;
    }

    function translate(ctx, key, fallback) {
        return ctx && typeof ctx.t === 'function' ? ctx.t(key, fallback) : fallback;
    }

    function formatErrorTitle(ctx, err) {
        var message = err && err.message ? String(err.message) : '';
        var line = err && typeof err.line === 'number' ? err.line : 0;
        var template = translate(ctx, 'desktop.openscad.error_line', 'Line {line}: {message}');
        return String(template).replace('{line}', String(line)).replace('{message}', message);
    }

    function esc(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, function (ch) {
            return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch];
        });
    }

    function readPref(key, fallback) {
        try {
            var raw = window.localStorage.getItem(key);
            return raw == null ? fallback : raw;
        } catch (_) {
            return fallback;
        }
    }

    function writePref(key, value) {
        try { window.localStorage.setItem(key, String(value)); } catch (_) {}
    }

    // A rejected dispatch leaves the editor unusable but otherwise silent, so report each
    // distinct failure once instead of swallowing it.
    var warnedKeys = {};

    function warnOnce(key, error) {
        if (warnedKeys[key]) return;
        warnedKeys[key] = true;
        try { console.warn('[OpenSCAD editor] ' + key, error); } catch (_) {}
    }

    function clampFontSize(value) {
        var size = Math.round(Number(value) || DEFAULT_FONT_SIZE);
        return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size));
    }

    function iconMarkup(ctx, name, fallback, size) {
        if (ctx && typeof ctx.iconMarkup === 'function') {
            try { return ctx.iconMarkup(name, fallback, 'oscad-btn-icon', size); } catch (_) {}
        }
        return '<span class="oscad-editor-glyph" aria-hidden="true">' + esc(fallback) + '</span>';
    }

    function escapeRegExp(text) {
        return String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    }

    function fontTheme(cm, size) {
        return cm.EditorView.theme({
            '&': { fontSize: size + 'px' },
            '.cm-scroller': { fontSize: size + 'px' },
            '.cm-gutters': { fontSize: size + 'px' }
        });
    }

    function create(hostState, mountEl, onChangeCallback, options) {
        var opts = options || {};
        var ctx = opts.ctx || (hostState && hostState.ctx) || null;
        var editorView = null;
        var currentErrors = [];
        var cmModule = null;
        var disposed = false;
        var isFallback = false;
        var fallbackTextarea = null;
        var editableCompartment = null;
        var fontCompartment = null;
        var wrapCompartment = null;
        var diagnostics = null;
        var find = null;
        var flash = null;
        var flashTimer = null;
        var readOnly = !!(ctx && ctx.readonly);
        var fontSize = clampFontSize(readPref(FONT_KEY, DEFAULT_FONT_SIZE));
        var wrapLines = readPref(WRAP_KEY, '1') !== '0';

        if (!mountEl) {
            return {
                getValue: function () { return (hostState && hostState.source) || ''; },
                setValue: function () {},
                setReadOnly: function () {},
                setErrors: function () {},
                clearErrors: function () {},
                revealLine: function () {},
                focus: function () {},
                refresh: function () {},
                openFind: function () {},
                dispose: function () {}
            };
        }

        var ui = buildShell();

        function buildShell() {
            mountEl.innerHTML = '';
            var shell = document.createElement('div');
            shell.className = 'oscad-editor-shell';

            var findBar = document.createElement('div');
            findBar.className = 'oscad-editor-find';
            findBar.hidden = true;
            findBar.setAttribute('data-oscad-find-bar', '');
            findBar.innerHTML =
                '<span class="oscad-editor-find-glyph" aria-hidden="true">⌕</span>' +
                '<input type="text" class="oscad-editor-find-input" data-oscad-find-input spellcheck="false" autocomplete="off" placeholder="' + esc(translate(ctx, 'desktop.openscad.editor_find_placeholder', 'Find in model')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_search', 'Search')) + '">' +
                '<span class="oscad-editor-find-count" data-oscad-find-count></span>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-find-prev title="' + esc(translate(ctx, 'desktop.openscad.editor_find_previous', 'Previous match (Shift+Enter)')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_find_previous', 'Previous match (Shift+Enter)')) + '">↑</button>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-find-next title="' + esc(translate(ctx, 'desktop.openscad.editor_find_next', 'Next match (Enter)')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_find_next', 'Next match (Enter)')) + '">↓</button>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-find-close title="' + esc(translate(ctx, 'desktop.openscad.editor_find_close', 'Close search (Esc)')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_find_close', 'Close search (Esc)')) + '">✕</button>';

            var body = document.createElement('div');
            body.className = 'oscad-editor-body';

            var bar = document.createElement('div');
            bar.className = 'oscad-editor-bar';
            bar.setAttribute('data-oscad-editor-bar', '');
            bar.innerHTML =
                '<span class="oscad-editor-stat oscad-editor-pos" data-oscad-editor-pos></span>' +
                '<span class="oscad-editor-stat oscad-editor-sel" data-oscad-editor-sel hidden></span>' +
                '<span class="oscad-editor-stat oscad-editor-lines" data-oscad-editor-lines></span>' +
                '<span class="oscad-editor-stat oscad-editor-issues" data-oscad-editor-issues hidden></span>' +
                '<span class="oscad-editor-stat oscad-editor-readonly" data-oscad-editor-readonly hidden>' + esc(translate(ctx, 'desktop.openscad.editor_readonly', 'Read-only')) + '</span>' +
                '<span class="oscad-editor-spacer"></span>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-editor-act="undo" title="' + esc(translate(ctx, 'desktop.openscad.editor_undo', 'Undo')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_undo', 'Undo')) + '">' + iconMarkup(ctx, 'undo', '↶', 14) + '</button>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-editor-act="redo" title="' + esc(translate(ctx, 'desktop.openscad.editor_redo', 'Redo')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_redo', 'Redo')) + '">' + iconMarkup(ctx, 'redo', '↷', 14) + '</button>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-editor-act="search" title="' + esc(translate(ctx, 'desktop.openscad.editor_search', 'Search')) + ' (Ctrl+F)" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_search', 'Search')) + '">' + iconMarkup(ctx, 'search', '⌕', 14) + '</button>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-editor-act="comment" title="' + esc(translate(ctx, 'desktop.openscad.editor_comment', 'Toggle comment')) + ' (Ctrl+/)" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_comment', 'Toggle comment')) + '"><span class="oscad-editor-glyph" aria-hidden="true">//</span></button>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-editor-act="wrap" title="' + esc(translate(ctx, 'desktop.openscad.editor_wrap', 'Toggle word wrap')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_wrap', 'Toggle word wrap')) + '"><span class="oscad-editor-glyph" aria-hidden="true">↵</span></button>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-editor-act="font-dec" title="' + esc(translate(ctx, 'desktop.openscad.editor_font_smaller', 'Decrease font size')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_font_smaller', 'Decrease font size')) + '"><span class="oscad-editor-glyph" aria-hidden="true">A−</span></button>' +
                '<span class="oscad-editor-font" data-oscad-editor-font></span>' +
                '<button type="button" class="oscad-editor-btn" data-oscad-editor-act="font-inc" title="' + esc(translate(ctx, 'desktop.openscad.editor_font_larger', 'Increase font size')) + '" aria-label="' + esc(translate(ctx, 'desktop.openscad.editor_font_larger', 'Increase font size')) + '"><span class="oscad-editor-glyph" aria-hidden="true">A+</span></button>';

            shell.appendChild(findBar);
            shell.appendChild(body);
            shell.appendChild(bar);
            mountEl.appendChild(shell);

            var refs = {
                shell: shell,
                body: body,
                findBar: findBar,
                findInput: findBar.querySelector('[data-oscad-find-input]'),
                findCount: findBar.querySelector('[data-oscad-find-count]'),
                pos: bar.querySelector('[data-oscad-editor-pos]'),
                sel: bar.querySelector('[data-oscad-editor-sel]'),
                lines: bar.querySelector('[data-oscad-editor-lines]'),
                issues: bar.querySelector('[data-oscad-editor-issues]'),
                readonly: bar.querySelector('[data-oscad-editor-readonly]'),
                font: bar.querySelector('[data-oscad-editor-font]'),
                wrapBtn: bar.querySelector('[data-oscad-editor-act="wrap"]')
            };
            refs.font.textContent = String(fontSize);
            refs.wrapBtn.classList.toggle('active', wrapLines);
            refs.readonly.hidden = !readOnly;

            bar.addEventListener('click', function (event) {
                var btn = event.target && event.target.closest ? event.target.closest('[data-oscad-editor-act]') : null;
                if (btn) {
                    event.preventDefault();
                    runAction(btn.getAttribute('data-oscad-editor-act'));
                    return;
                }
            });
            findBar.addEventListener('click', function (event) {
                var btn = event.target && event.target.closest ? event.target.closest('button') : null;
                if (!btn) return;
                event.preventDefault();
                if (btn.hasAttribute('data-oscad-find-prev')) findStep(-1);
                else if (btn.hasAttribute('data-oscad-find-next')) findStep(1);
                else if (btn.hasAttribute('data-oscad-find-close')) closeFind();
            });
            refs.findInput.addEventListener('input', function () { applyFindQuery(); });
            refs.findInput.addEventListener('keydown', function (event) {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    findStep(event.shiftKey ? -1 : 1);
                } else if (event.key === 'Escape') {
                    event.preventDefault();
                    closeFind();
                }
            });
            return refs;
        }

        function safeOnChange(text) {
            if (readOnly || disposed || !onChangeCallback) return;
            try { onChangeCallback(text); } catch (_) {}
        }

        // ---------- Status bar ----------

        function updateStatus() {
            if (disposed || !ui) return;
            var line = 1;
            var col = 1;
            var selected = 0;
            var lines = 1;
            if (isFallback) {
                var ta = fallbackTextarea;
                if (!ta) return;
                var pos = ta.selectionStart || 0;
                var before = ta.value.slice(0, pos);
                line = before.split('\n').length;
                col = pos - (before.lastIndexOf('\n') + 1) + 1;
                selected = Math.abs((ta.selectionEnd || 0) - (ta.selectionStart || 0));
                lines = ta.value.split('\n').length;
            } else if (editorView) {
                var state = editorView.state;
                var main = state.selection.main;
                var info = state.doc.lineAt(main.head);
                line = info.number;
                col = main.head - info.from + 1;
                selected = Math.abs(main.to - main.from);
                lines = state.doc.lines;
            } else {
                return;
            }
            ui.pos.textContent = 'Ln ' + line + ', Col ' + col;
            ui.sel.hidden = !selected;
            ui.sel.textContent = selected ? selected + ' ' + translate(ctx, 'desktop.openscad.editor_selected', 'selected') : '';
            ui.lines.textContent = lines + ' ' + translate(ctx, 'desktop.openscad.editor_lines', 'lines');
            ui.issues.hidden = !currentErrors.length;
            ui.issues.textContent = currentErrors.length
                ? currentErrors.length + ' ' + translate(ctx, 'desktop.openscad.editor_issues', 'issues')
                : '';
            ui.issues.classList.toggle('is-warning', currentErrors.length > 0 && currentErrors.every(function (err) { return err && err.severity === 'warning'; }));
        }

        // ---------- Diagnostics ----------

        function createDiagnostics(cm) {
            if (!cm.StateField || !cm.StateEffect || !cm.Decoration || !cm.RangeSet || !cm.GutterMarker || !cm.gutter) return null;
            var effect = cm.StateEffect.define();

            function DiagnosticMarker(kind, title) {
                this.kind = kind;
                this.title = title;
            }
            DiagnosticMarker.prototype = Object.create(cm.GutterMarker.prototype);
            DiagnosticMarker.prototype.constructor = DiagnosticMarker;
            DiagnosticMarker.prototype.eq = function (other) {
                return !!other && other.kind === this.kind && other.title === this.title;
            };
            DiagnosticMarker.prototype.toDOM = function () {
                var el = document.createElement('span');
                el.className = this.kind === 'warning' ? 'oscad-warning-gutter' : 'oscad-error-gutter';
                el.title = this.title;
                el.setAttribute('aria-label', this.title);
                el.textContent = this.kind === 'warning' ? '!' : '✕';
                return el;
            };

            function normalize(state, errors) {
                var byPos = new Map();
                (Array.isArray(errors) ? errors : []).forEach(function (err) {
                    if (!err || typeof err.line !== 'number' || err.line < 1) return;
                    var line = state.doc.line(Math.min(Math.round(err.line), state.doc.lines));
                    var warning = err.severity === 'warning';
                    var issue = {
                        pos: line.from,
                        line: line.number,
                        warning: warning,
                        title: formatErrorTitle(ctx, err),
                        message: String(err.message || '')
                    };
                    var existing = byPos.get(issue.pos);
                    if (existing && (existing.warning || !warning)) return;
                    byPos.set(issue.pos, issue);
                });
                return Array.from(byPos.values()).sort(function (a, b) { return a.pos - b.pos; });
            }

            function build(issues) {
                var lines = [];
                var markers = [];
                issues.forEach(function (issue) {
                    lines.push(cm.Decoration.line({
                        class: issue.warning ? 'oscad-warning-line' : 'oscad-error-line',
                        attributes: { title: issue.title }
                    }).range(issue.pos));
                    markers.push(new DiagnosticMarker(issue.warning ? 'warning' : 'error', issue.title).range(issue.pos));
                });
                return {
                    issues: issues,
                    lines: cm.Decoration.set(lines, true),
                    markers: cm.RangeSet.of(markers, true)
                };
            }

            var field = cm.StateField.define({
                create: function () { return build([]); },
                update: function (value, tr) {
                    var issues = value.issues;
                    if (tr.docChanged && issues.length) {
                        var mapped = new Map();
                        issues.forEach(function (issue) {
                            var line = tr.state.doc.lineAt(Math.min(tr.changes.mapPos(issue.pos), tr.state.doc.length));
                            var next = Object.assign({}, issue, { pos: line.from, line: line.number });
                            var existing = mapped.get(next.pos);
                            if (existing && (existing.warning || !next.warning)) return;
                            mapped.set(next.pos, next);
                        });
                        issues = Array.from(mapped.values()).sort(function (a, b) { return a.pos - b.pos; });
                    }
                    for (var i = 0; i < tr.effects.length; i++) {
                        if (tr.effects[i].is(effect)) issues = normalize(tr.state, tr.effects[i].value);
                    }
                    if (issues === value.issues) return value;
                    return build(issues);
                },
                provide: function (f) {
                    return cm.EditorView.decorations.from(f, function (value) { return value.lines; });
                }
            });

            var gutterExtension = cm.gutter({
                class: 'oscad-diag-gutter',
                markers: function (view) { return view.state.field(field).markers; }
            });

            var tooltipExtension = cm.hoverTooltip ? cm.hoverTooltip(function (view, pos) {
                var value = view.state.field(field, false);
                if (!value || !value.issues.length) return null;
                var line = view.state.doc.lineAt(pos);
                var issue = null;
                for (var i = 0; i < value.issues.length; i++) {
                    if (value.issues[i].pos === line.from) { issue = value.issues[i]; break; }
                }
                if (!issue) return null;
                return {
                    pos: line.from,
                    end: line.to,
                    above: true,
                    create: function () {
                        var dom = document.createElement('div');
                        dom.className = 'oscad-editor-tooltip ' + (issue.warning ? 'is-warning' : 'is-error');
                        var kind = document.createElement('strong');
                        kind.textContent = issue.warning
                            ? translate(ctx, 'desktop.openscad.warning', 'Warning')
                            : translate(ctx, 'desktop.openscad.error', 'Error');
                        var text = document.createElement('span');
                        text.textContent = issue.message;
                        var meta = document.createElement('em');
                        meta.textContent = 'Ln ' + issue.line;
                        dom.appendChild(kind);
                        dom.appendChild(text);
                        dom.appendChild(meta);
                        return { dom: dom };
                    }
                };
            }) : null;

            return { effect: effect, field: field, extensions: [field, gutterExtension, tooltipExtension].filter(Boolean) };
        }

        function applyErrors() {
            if (disposed) return;
            if (!isFallback && editorView && diagnostics) {
                try { editorView.dispatch({ effects: diagnostics.effect.of(currentErrors) }); } catch (err) { warnOnce('diagnostics dispatch failed', err); }
            }
            updateStatus();
        }

        // ---------- Find bar ----------

        function createFind(cm) {
            if (!cm.StateField || !cm.StateEffect || !cm.Decoration) return null;
            var effect = cm.StateEffect.define();
            var mark = cm.Decoration.mark({ class: 'oscad-find-match' });

            function build(state, query) {
                var text = String(query || '');
                if (!text) return { query: '', matches: [], decorations: cm.Decoration.none };
                var matches = [];
                var re = new RegExp(escapeRegExp(text), 'gi');
                var source = state.doc.toString();
                var match;
                while ((match = re.exec(source)) !== null && matches.length < 2000) {
                    matches.push(match.index);
                    if (re.lastIndex === match.index) re.lastIndex++;
                }
                return {
                    query: text,
                    matches: matches,
                    decorations: cm.Decoration.set(matches.map(function (from) {
                        return mark.range(from, from + text.length);
                    }), true)
                };
            }

            var field = cm.StateField.define({
                create: function () { return { query: '', matches: [], decorations: cm.Decoration.none }; },
                update: function (value, tr) {
                    var next = value;
                    for (var i = 0; i < tr.effects.length; i++) {
                        if (tr.effects[i].is(effect)) next = build(tr.state, tr.effects[i].value);
                    }
                    if (next === value && tr.docChanged && value.query) next = build(tr.state, value.query);
                    return next;
                },
                provide: function (f) {
                    return cm.EditorView.decorations.from(f, function (value) { return value.decorations; });
                }
            });

            return { effect: effect, field: field, extensions: [field] };
        }

        function createFlash(cm) {
            if (!cm.StateField || !cm.StateEffect || !cm.Decoration) return null;
            var effect = cm.StateEffect.define();
            var field = cm.StateField.define({
                create: function () { return cm.Decoration.none; },
                update: function (value, tr) {
                    var next = value.map(tr.changes);
                    for (var i = 0; i < tr.effects.length; i++) {
                        if (!tr.effects[i].is(effect)) continue;
                        var pos = tr.effects[i].value;
                        if (pos == null) return cm.Decoration.none;
                        var line = tr.state.doc.lineAt(Math.min(Math.max(0, pos), tr.state.doc.length));
                        return cm.Decoration.set([cm.Decoration.line({ class: 'oscad-flash-line' }).range(line.from)]);
                    }
                    return next;
                },
                provide: function (f) { return cm.EditorView.decorations.from(f); }
            });
            return { effect: effect, field: field, extensions: [field] };
        }

        function updateFindCount(current, total) {
            if (!ui.findCount) return;
            ui.findCount.textContent = total ? current + '/' + total : (ui.findInput.value ? '0/0' : '');
        }

        function applyFindQuery(query) {
            var value = query == null ? ui.findInput.value : query;
            if (query != null) ui.findInput.value = value;
            if (isFallback) {
                updateFindCount(0, 0);
                return;
            }
            if (!editorView || !find) return;
            try { editorView.dispatch({ effects: find.effect.of(value) }); } catch (err) { warnOnce('find dispatch failed', err); }
            var info = editorView.state.field(find.field);
            updateFindCount(info.matches.length ? 1 : 0, info.matches.length);
        }

        function findStep(direction) {
            if (disposed) return false;
            if (isFallback) return fallbackFindStep(direction);
            if (!editorView || !find) return false;
            var state = editorView.state;
            var info = state.field(find.field);
            if (!info.matches.length) {
                updateFindCount(0, 0);
                return true;
            }
            var head = state.selection.main.from;
            var index;
            if (direction > 0) {
                index = info.matches.findIndex(function (pos) { return pos > head; });
                if (index < 0) index = 0;
            } else {
                index = -1;
                for (var i = info.matches.length - 1; i >= 0; i--) {
                    if (info.matches[i] < head) { index = i; break; }
                }
                if (index < 0) index = info.matches.length - 1;
            }
            var from = info.matches[index];
            try {
                editorView.dispatch({ selection: { anchor: from, head: from + info.query.length }, scrollIntoView: true });
            } catch (err) {
                warnOnce('find selection failed', err);
                return true;
            }
            updateFindCount(index + 1, info.matches.length);
            return true;
        }

        function fallbackFindStep(direction) {
            var ta = fallbackTextarea;
            if (!ta) return false;
            var query = ui.findInput.value;
            if (!query) {
                updateFindCount(0, 0);
                return true;
            }
            var lower = ta.value.toLowerCase();
            var needle = query.toLowerCase();
            var index;
            if (direction > 0) {
                index = lower.indexOf(needle, ta.selectionEnd || 0);
                if (index < 0) index = lower.indexOf(needle);
            } else {
                index = lower.lastIndexOf(needle, Math.max(0, (ta.selectionStart || 0) - needle.length - 1));
                if (index < 0) index = lower.lastIndexOf(needle);
            }
            if (index < 0) {
                updateFindCount(0, 0);
                return true;
            }
            try {
                ta.focus();
                ta.setSelectionRange(index, index + query.length);
                var line = ta.value.slice(0, index).split('\n').length - 1;
                ta.scrollTop = Math.max(0, (line - 3) * fontSize * 1.55);
            } catch (_) {}
            updateFindCount(1, 1);
            return true;
        }

        function openFind() {
            if (disposed || !ui.findBar) return;
            ui.findBar.hidden = false;
            var seed = '';
            if (isFallback) {
                if (fallbackTextarea) seed = fallbackTextarea.value.substring(fallbackTextarea.selectionStart, fallbackTextarea.selectionEnd);
            } else if (editorView) {
                var main = editorView.state.selection.main;
                if (!main.empty) seed = editorView.state.doc.sliceString(main.from, main.to);
            }
            if (seed && seed.indexOf('\n') < 0 && seed.length <= 120) {
                ui.findInput.value = seed;
                applyFindQuery();
            } else if (ui.findInput.value) {
                applyFindQuery();
            }
            try {
                ui.findInput.focus();
                ui.findInput.select();
            } catch (_) {}
        }

        function closeFind() {
            if (!ui.findBar) return;
            ui.findBar.hidden = true;
            applyFindQuery('');
            focusEditor();
        }

        // ---------- Actions ----------

        function focusEditor() {
            if (isFallback) {
                if (fallbackTextarea) { try { fallbackTextarea.focus(); } catch (_) {} }
                return;
            }
            if (editorView && typeof editorView.focus === 'function') {
                try { editorView.focus(); } catch (_) {}
            }
        }

        function setFontSize(value) {
            fontSize = clampFontSize(value);
            writePref(FONT_KEY, fontSize);
            if (ui.font) ui.font.textContent = String(fontSize);
            if (isFallback) {
                if (fallbackTextarea) fallbackTextarea.style.fontSize = fontSize + 'px';
                return;
            }
            if (!editorView || !cmModule || !fontCompartment) return;
            try {
                editorView.dispatch({ effects: fontCompartment.reconfigure(fontTheme(cmModule, fontSize)) });
            } catch (err) { warnOnce('font reconfigure failed', err); }
        }

        function setWrap(value) {
            wrapLines = !!value;
            writePref(WRAP_KEY, wrapLines ? '1' : '0');
            if (ui.wrapBtn) ui.wrapBtn.classList.toggle('active', wrapLines);
            if (isFallback) {
                if (fallbackTextarea) {
                    fallbackTextarea.style.whiteSpace = wrapLines ? 'pre-wrap' : 'pre';
                    fallbackTextarea.setAttribute('wrap', wrapLines ? 'soft' : 'off');
                }
                return;
            }
            if (!editorView || !cmModule || !wrapCompartment) return;
            try {
                editorView.dispatch({
                    effects: wrapCompartment.reconfigure(wrapLines ? cmModule.EditorView.lineWrapping : [])
                });
            } catch (err) { warnOnce('wrap reconfigure failed', err); }
        }

        function runAction(action) {
            if (disposed) return;
            if (action === 'undo') {
                if (isFallback) fallbackExec('undo');
                else if (editorView && cmModule && cmModule.undo) cmModule.undo(editorView);
                return;
            }
            if (action === 'redo') {
                if (isFallback) fallbackExec('redo');
                else if (editorView && cmModule && cmModule.redo) cmModule.redo(editorView);
                return;
            }
            if (action === 'search') { openFind(); return; }
            if (action === 'comment') {
                if (isFallback) fallbackToggleComment();
                else if (editorView && cmModule && cmModule.toggleComment) cmModule.toggleComment(editorView);
                return;
            }
            if (action === 'wrap') { setWrap(!wrapLines); return; }
            if (action === 'font-dec') { setFontSize(fontSize - 1); return; }
            if (action === 'font-inc') { setFontSize(fontSize + 1); }
        }

        function fallbackExec(command) {
            if (!fallbackTextarea || readOnly) return;
            try {
                fallbackTextarea.focus();
                document.execCommand(command);
            } catch (_) {}
        }

        function fallbackEmitInput(textarea) {
            textarea.dispatchEvent(new Event('input', { bubbles: true }));
        }

        function fallbackToggleComment() {
            var ta = fallbackTextarea;
            if (!ta || readOnly) return;
            var value = ta.value;
            var start = ta.selectionStart || 0;
            var end = ta.selectionEnd || 0;
            var lineStart = value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
            var lineEnd = value.indexOf('\n', end);
            if (lineEnd < 0) lineEnd = value.length;
            var lines = value.slice(lineStart, lineEnd).split('\n');
            var commented = lines.every(function (line) { return !line.trim() || /^\s*\/\//.test(line); });
            var next = lines.map(function (line) {
                if (!line.trim()) return line;
                return commented ? line.replace(/^(\s*)\/\/ ?/, '$1') : line.replace(/^(\s*)/, '$1// ');
            }).join('\n');
            ta.setRangeText(next, lineStart, lineEnd, 'preserve');
            ta.setSelectionRange(lineStart, lineStart + next.length);
            fallbackEmitInput(ta);
        }

        function fallbackKeydown(event) {
            var ta = fallbackTextarea;
            if (!ta) return;
            var mod = event.ctrlKey || event.metaKey;
            if (mod && (event.key === 'f' || event.key === 'F')) {
                event.preventDefault();
                openFind();
                return;
            }
            if (event.key === 'F3') {
                event.preventDefault();
                findStep(event.shiftKey ? -1 : 1);
                return;
            }
            if (readOnly) return;
            if (mod && (event.key === '/' || event.code === 'Slash')) {
                event.preventDefault();
                fallbackToggleComment();
                return;
            }
            if (event.key === 'Tab' && !mod && !event.altKey) {
                event.preventDefault();
                var start = ta.selectionStart || 0;
                var end = ta.selectionEnd || 0;
                if (start === end) {
                    ta.setRangeText(INDENT_UNIT, start, end, 'end');
                } else {
                    var lineStart = ta.value.lastIndexOf('\n', Math.max(0, start - 1)) + 1;
                    var block = ta.value.slice(lineStart, end).split('\n').map(function (line) {
                        return INDENT_UNIT + line;
                    }).join('\n');
                    ta.setRangeText(block, lineStart, end, 'end');
                }
                fallbackEmitInput(ta);
            }
        }

        // ---------- CodeMirror ----------

        function setupCodeMirror(cm) {
            if (disposed) return;
            cmModule = cm;
            editableCompartment = cm.Compartment ? new cm.Compartment() : null;
            fontCompartment = cm.Compartment ? new cm.Compartment() : null;
            wrapCompartment = cm.Compartment ? new cm.Compartment() : null;

            diagnostics = createDiagnostics(cm);
            find = createFind(cm);
            flash = createFlash(cm);

            var languageExtensions = null;
            var completionSource = null;
            if (window.OpenSCADLanguage) {
                try { languageExtensions = window.OpenSCADLanguage.create(cm); } catch (_) { languageExtensions = null; }
                try { completionSource = window.OpenSCADLanguage.completionSource(cm); } catch (_) { completionSource = null; }
            }
            if (!languageExtensions && cm.javascript) languageExtensions = cm.javascript();

            var extension = [
                cm.lineNumbers && cm.lineNumbers(),
                cm.highlightActiveLineGutter && cm.highlightActiveLineGutter(),
                cm.highlightSpecialChars && cm.highlightSpecialChars(),
                cm.history && cm.history(),
                cm.closeBrackets && cm.closeBrackets(),
                cm.bracketMatching && cm.bracketMatching(),
                cm.indentOnInput && cm.indentOnInput(),
                cm.indentUnit && cm.indentUnit.of(INDENT_UNIT),
                cm.EditorState && cm.EditorState.tabSize ? cm.EditorState.tabSize.of(2) : null,
                cm.drawSelection && cm.drawSelection(),
                cm.dropCursor && cm.dropCursor(),
                cm.highlightActiveLine && cm.highlightActiveLine(),
                cm.highlightSelectionMatches && cm.highlightSelectionMatches(),
                cm.rectangularSelection && cm.rectangularSelection(),
                cm.crosshairCursor && cm.crosshairCursor(),
                cm.codeFolding && cm.codeFolding(),
                cm.foldGutter && cm.foldGutter(),
                languageExtensions,
                diagnostics && diagnostics.extensions,
                find && find.extensions,
                flash && flash.extensions,
                completionSource && cm.autocompletion ? cm.autocompletion({
                    // `override` must be an array of sources; a bare function makes every
                    // transaction throw inside CompletionState.update.
                    override: [completionSource],
                    icons: false,
                    activateOnTyping: true,
                    maxRenderedOptions: 60,
                    tooltipClass: function () { return 'oscad-editor-completions'; }
                }) : null,
                fontCompartment ? fontCompartment.of(fontTheme(cm, fontSize)) : null,
                wrapCompartment ? wrapCompartment.of(wrapLines ? cm.EditorView.lineWrapping : []) : null,
                cm.EditorView.contentAttributes ? cm.EditorView.contentAttributes.of({
                    spellcheck: 'false',
                    autocorrect: 'off',
                    autocapitalize: 'off'
                }) : null,
                cm.EditorView.theme({
                    '&': {
                        fontFamily: 'var(--vd-mat-mono-font, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
                        backgroundColor: 'var(--oscad-surface)',
                        color: 'var(--oscad-text)',
                        height: '100%'
                    },
                    '.cm-scroller': {
                        fontFamily: 'inherit',
                        lineHeight: '1.55',
                        overflow: 'auto'
                    },
                    '.cm-content': { padding: '8px 0', caretColor: 'var(--oscad-accent)' },
                    '.cm-content .cm-line': { padding: '0 12px' },
                    '.cm-gutters': {
                        backgroundColor: 'var(--oscad-surface)',
                        borderRight: '1px solid var(--oscad-border)',
                        color: 'var(--oscad-muted)',
                        userSelect: 'none'
                    },
                    '.cm-lineNumbers .cm-gutterElement': { padding: '0 8px 0 6px', minWidth: '26px' },
                    '.cm-activeLineGutter': { backgroundColor: 'color-mix(in srgb, var(--oscad-accent) 10%, transparent)' },
                    '.cm-activeLine': { backgroundColor: 'color-mix(in srgb, var(--oscad-accent) 8%, transparent)' },
                    '.cm-cursor': { borderLeftColor: 'var(--oscad-accent)', borderLeftWidth: '2px' },
                    '.cm-selectionBackground, ::selection': { backgroundColor: 'color-mix(in srgb, var(--oscad-accent) 22%, transparent) !important' },
                    '.cm-focused .cm-selectionBackground': { backgroundColor: 'color-mix(in srgb, var(--oscad-accent) 28%, transparent) !important' },
                    '.cm-matchingBracket, &.cm-focused .cm-matchingBracket': {
                        backgroundColor: 'color-mix(in srgb, var(--oscad-accent) 24%, transparent)',
                        outline: '1px solid color-mix(in srgb, var(--oscad-accent) 55%, transparent)'
                    },
                    '.cm-nonmatchingBracket': { color: 'var(--oscad-danger)' },
                    '.cm-selectionMatch': { backgroundColor: 'color-mix(in srgb, var(--oscad-mark) 22%, transparent)' },
                    '.cm-foldGutter .cm-gutterElement': { padding: '0 3px', cursor: 'pointer', color: 'var(--oscad-muted)' },
                    '.cm-foldGutter .cm-gutterElement:hover': { color: 'var(--oscad-accent)' },
                    '.cm-foldPlaceholder': {
                        backgroundColor: 'color-mix(in srgb, var(--oscad-accent) 14%, transparent)',
                        border: '1px solid color-mix(in srgb, var(--oscad-accent) 40%, transparent)',
                        color: 'var(--oscad-accent)',
                        padding: '0 6px',
                        margin: '0 2px',
                        borderRadius: '4px'
                    },
                    '.cm-tooltip': {
                        backgroundColor: 'var(--vd-mat-card-color, var(--oscad-surface-strong))',
                        border: '1px solid var(--oscad-border)',
                        borderRadius: '8px',
                        boxShadow: 'var(--vd-mat-card-shadow, 0 10px 28px rgba(0, 0, 0, 0.28))',
                        color: 'var(--oscad-text)'
                    },
                    '.cm-tooltip.cm-tooltip-autocomplete > ul': {
                        fontFamily: 'var(--vd-mat-mono-font, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace)',
                        fontSize: '12px',
                        maxHeight: '260px'
                    },
                    '.cm-tooltip.cm-tooltip-autocomplete > ul > li': {
                        padding: '3px 10px',
                        display: 'flex',
                        alignItems: 'baseline',
                        gap: '10px'
                    },
                    '.cm-tooltip.cm-tooltip-autocomplete > ul > li[aria-selected]': {
                        backgroundColor: 'color-mix(in srgb, var(--oscad-accent) 24%, transparent)',
                        color: 'var(--oscad-text)'
                    },
                    '.cm-completionDetail': {
                        color: 'var(--oscad-muted)',
                        fontSize: '11px',
                        fontStyle: 'normal',
                        marginLeft: 'auto'
                    },
                    '.cm-completionInfo': {
                        backgroundColor: 'var(--vd-mat-card-color, var(--oscad-surface-strong))',
                        borderLeft: '1px solid var(--oscad-border)',
                        color: 'var(--oscad-muted)',
                        fontSize: '11.5px',
                        maxWidth: '260px',
                        padding: '6px 10px'
                    },
                    '.oscad-find-match': {
                        backgroundColor: 'color-mix(in srgb, var(--oscad-warm) 32%, transparent)',
                        outline: '1px solid color-mix(in srgb, var(--oscad-warm) 60%, transparent)'
                    },
                    '.oscad-error-line': { backgroundColor: 'rgba(255,113,128,0.16) !important', borderBottom: '1px dashed rgba(255,113,128,0.45)' },
                    '.oscad-warning-line': { backgroundColor: 'rgba(255,184,92,0.12) !important', borderBottom: '1px dashed rgba(255,184,92,0.40)' },
                    '.oscad-error-gutter': { color: '#ff7180 !important', fontWeight: '700' },
                    '.oscad-warning-gutter': { color: '#ffb85c !important', fontWeight: '700' }
                })
            ];

            if (editableCompartment && cm.EditorView && cm.EditorView.editable) {
                extension.push(editableCompartment.of(cm.EditorView.editable.of(!readOnly)));
            }

            if (cm.keymap) {
                var keys = []
                    .concat(cm.closeBracketsKeymap || [])
                    .concat(cm.defaultKeymap || [])
                    .concat(cm.searchKeymap || [])
                    .concat(cm.historyKeymap || [])
                    .concat(cm.foldKeymap || [])
                    .concat(cm.completionKeymap || []);
                keys.push(cm.indentWithTab);
                extension.push(cm.keymap.of(keys.filter(Boolean)));
                // Ctrl/Cmd+Enter is the app's render shortcut. Swallow CodeMirror's
                // "insert blank line" so the host key handler renders without editing the model.
                if (cm.Prec && cm.Prec.highest) {
                    extension.push(cm.Prec.highest(cm.keymap.of([
                        { key: 'Mod-Enter', run: function () { return true; } },
                        { key: 'Mod-f', run: function () { openFind(); return true; } },
                        { key: 'Mod-Shift-f', run: function () { openFind(); return true; } },
                        { key: 'F3', run: function () { return findStep(1); }, shift: function () { return findStep(-1); } }
                    ])));
                }
            }

            extension.push(cm.EditorView.updateListener.of(function (update) {
                if (disposed) return;
                if (update.docChanged && !readOnly) safeOnChange(update.state.doc.toString());
                if (update.docChanged || update.selectionSet || update.focusChanged) updateStatus();
            }));

            extension = extension.filter(Boolean);

            try {
                var state = cm.EditorState.create({
                    doc: (hostState && hostState.source) || '',
                    extensions: extension
                });
                editorView = new cm.EditorView({
                    state: state,
                    parent: ui.body
                });
                updateStatus();
                window.setTimeout(function () {
                    if (!disposed) applyErrors();
                }, 100);
            } catch (e) {
                warnOnce('CodeMirror setup failed, using the plain text editor', e);
                createFallback();
            }
        }

        function createFallback() {
            if (disposed) return;
            isFallback = true;
            var textarea = document.createElement('textarea');
            textarea.className = 'oscad-source-fallback';
            textarea.setAttribute('data-oscad-source', '');
            textarea.spellcheck = false;
            textarea.value = (hostState && hostState.source) || '';
            textarea.readOnly = readOnly;
            textarea.style.fontSize = fontSize + 'px';
            textarea.style.whiteSpace = wrapLines ? 'pre-wrap' : 'pre';
            textarea.setAttribute('wrap', wrapLines ? 'soft' : 'off');
            ui.body.innerHTML = '';
            ui.body.appendChild(textarea);
            ui.shell.classList.add('is-fallback');
            fallbackTextarea = textarea;
            textarea.addEventListener('input', function () {
                safeOnChange(textarea.value);
                updateStatus();
            });
            textarea.addEventListener('keydown', fallbackKeydown);
            ['keyup', 'click', 'select', 'focus'].forEach(function (type) {
                textarea.addEventListener(type, updateStatus);
            });
            updateStatus();
        }

        loadCodeMirror().then(setupCodeMirror).catch(function (error) {
            warnOnce('CodeMirror bundle failed to load, using the plain text editor', error);
            if (!disposed && !isFallback) createFallback();
        });

        return {
            getValue: function () {
                if (isFallback) return fallbackTextarea ? fallbackTextarea.value : ((hostState && hostState.source) || '');
                if (!editorView) return (hostState && hostState.source) || '';
                try { return editorView.state.doc.toString(); } catch (_) { return (hostState && hostState.source) || ''; }
            },
            setValue: function (value) {
                var newValue = value != null ? String(value) : '';
                if (isFallback) {
                    if (fallbackTextarea) fallbackTextarea.value = newValue;
                    updateStatus();
                    return;
                }
                if (!editorView || !cmModule) return;
                try {
                    var current = editorView.state.doc.toString();
                    if (current !== newValue) {
                        editorView.dispatch({
                            changes: { from: 0, to: current.length, insert: newValue }
                        });
                    }
                } catch (err) { warnOnce('setValue failed', err); }
            },
            setReadOnly: function (value) {
                readOnly = !!value;
                if (ui.readonly) ui.readonly.hidden = !readOnly;
                if (fallbackTextarea) fallbackTextarea.readOnly = readOnly;
                if (!editorView || !cmModule || !editableCompartment || !cmModule.EditorView || !cmModule.EditorView.editable) return;
                try {
                    editorView.dispatch({
                        effects: editableCompartment.reconfigure(cmModule.EditorView.editable.of(!readOnly))
                    });
                } catch (err) { warnOnce('read-only reconfigure failed', err); }
            },
            setErrors: function (errors) {
                currentErrors = Array.isArray(errors) ? errors.slice() : [];
                applyErrors();
            },
            clearErrors: function () {
                currentErrors = [];
                applyErrors();
            },
            revealLine: function (line) {
                var l = parseInt(line, 10);
                if (!isFinite(l) || l < 1) return;
                if (isFallback) {
                    if (!fallbackTextarea) return;
                    var text = fallbackTextarea.value || '';
                    var idx = 0;
                    var remaining = l - 1;
                    var pos = 0;
                    while (remaining > 0 && pos < text.length) {
                        if (text.charAt(pos) === '\n') remaining--;
                        pos++;
                    }
                    idx = remaining > 0 ? text.length : pos;
                    try {
                        fallbackTextarea.focus();
                        fallbackTextarea.setSelectionRange(idx, idx);
                        fallbackTextarea.scrollTop = Math.max(0, (l - 4) * fontSize * 1.55);
                    } catch (_) {}
                    return;
                }
                if (!editorView || !cmModule) return;
                try {
                    var total = editorView.state.doc.lines;
                    var target = Math.min(Math.max(1, l), total);
                    var info = editorView.state.doc.line(target);
                    var effects = flash ? [flash.effect.of(info.from)] : [];
                    editorView.dispatch({
                        selection: { anchor: info.from },
                        scrollIntoView: true,
                        effects: effects
                    });
                    if (typeof editorView.focus === 'function') editorView.focus();
                    if (flash) {
                        if (flashTimer) window.clearTimeout(flashTimer);
                        flashTimer = window.setTimeout(function () {
                            flashTimer = null;
                            if (disposed || !editorView || !flash) return;
                            try { editorView.dispatch({ effects: flash.effect.of(null) }); } catch (err) { warnOnce('flash clear failed', err); }
                        }, 900);
                    }
                } catch (err) { warnOnce('reveal line failed', err); }
            },
            focus: focusEditor,
            refresh: function () {
                if (editorView && typeof editorView.requestMeasure === 'function') {
                    try { editorView.requestMeasure(); } catch (_) {}
                }
            },
            openFind: openFind,
            closeFind: closeFind,
            setFontSize: setFontSize,
            getFontSize: function () { return fontSize; },
            setWrap: setWrap,
            getWrap: function () { return wrapLines; },
            getCursor: function () {
                if (isFallback) {
                    if (!fallbackTextarea) return { line: 1, col: 1 };
                    var before = fallbackTextarea.value.slice(0, fallbackTextarea.selectionStart || 0);
                    return { line: before.split('\n').length, col: before.length - before.lastIndexOf('\n') };
                }
                if (!editorView) return { line: 1, col: 1 };
                var info = editorView.state.doc.lineAt(editorView.state.selection.main.head);
                return { line: info.number, col: editorView.state.selection.main.head - info.from + 1 };
            },
            isFallback: function () { return isFallback; },
            dispose: function () {
                disposed = true;
                if (flashTimer) {
                    window.clearTimeout(flashTimer);
                    flashTimer = null;
                }
                if (isFallback) {
                    if (fallbackTextarea && fallbackTextarea.parentNode) {
                        try { fallbackTextarea.parentNode.removeChild(fallbackTextarea); } catch (_) {}
                    }
                    fallbackTextarea = null;
                    return;
                }
                if (editorView && typeof editorView.destroy === 'function') {
                    try { editorView.destroy(); } catch (_) {}
                }
                editorView = null;
            }
        };
    }

    function parseOpenSCADErrors(stderr) {
        if (!stderr) return [];
        var results = [];
        var re = /^(ERROR|WARNING):\s*(.+?)\s*(?:in file\s+.+?,\s*)?(?:on\s+)?line\s+(\d+)/gim;
        var match;
        while ((match = re.exec(stderr)) !== null) {
            var severity = (match[1] || '').toUpperCase() === 'WARNING' ? 'warning' : 'error';
            results.push({
                line: Number(match[3]) || 0,
                message: String(match[2] || '').trim(),
                severity: severity
            });
        }
        return results;
    }

    window.OpenSCADEditor = { create: create, parse: parseOpenSCADErrors, revealLine: revealLineExternal };

    function revealLineExternal(editor, line) {
        if (editor && typeof editor.revealLine === 'function') {
            editor.revealLine(line);
        }
    }
})();
