// One IDE per desktop window. The root owns the active project, unsaved changes
// and session path. Child panels publish factories on window.WasBasIDE.
// Checks and builds receive all buffers and let the compiler resolve the entry.
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const PROFILE_KEY = 'aurago.wasbas.profile.v1';
    const LAST_PROJECT_KEY = 'aurago.wasbas.lastProject.v1';
    const PROFILES = ['debug', 'ide', 'release'];
    const MANIFEST = 'wasbas.json';
    const FLASH_MS = 4000;
    const BAS_RE = /\.bas$/i;
    const MANUAL_INDEX_URL = '/wasbas-manual/index.json';
    const NODE_NAMES = [
        'run', 'stop', 'restart', 'profile', 'format', 'save', 'fullscreen', 'handbook', 'project-name', 'message', 'cursor', 'status',
        'projects', 'projects-empty', 'new-project', 'examples-host', 'tabs', 'new-file', 'editor', 'editor-empty', 'runner',
        'console-host', 'insert-effect', 'insert-asset', 'mic', 'cam', 'server', 'install', 'export', 'play', 'ready'
    ];
    const instances = new Map();
    let uidCounter = 0;
    let manualNamesPromise = null;
    const ICONS = {
        effect: '<path d="M1 3h7v2H5v2h3v2H5v4H3V5H1zm7.6 3H11l1.5 2.2L14 6h2l-2.4 3.4L16 13h-2.4l-1.3-2.2-1.5 2.2H8.5l2.7-3.6zM12 0l.7 1.8L15 2.5l-2.3.7L12 5l-.7-1.8L9 2.5l2.3-.7z"/>',
        agent: '<path d="M7 1l1.8 5.2L14 8l-5.2 1.8L7 15l-1.8-5.2L0 8l5.2-1.8zM13 0l.8 2.2L16 3l-2.2.8L13 6l-.8-2.2L10 3l2.2-.8z"/>',
        design: '<path fill-rule="evenodd" d="M1 1.5h14v13H1zM2.5 5v8h11V5zM4 6.5h8V8H4zm0 3h4v2H4z"/>',
        server: '<path fill-rule="evenodd" d="M1 1h14v6H1zm1.5 1.5v3h11v-3zM4 3.2h1.7v1.6H4zM1 9h14v6H1zm1.5 1.5v3h11v-3zM4 11.2h1.7v1.6H4z"/>',
        install: '<path d="M1 2h14v10H9v1h3v1.5H4V13h3v-1H1zm1.5 1.5v7h11v-7zM7.25 4.4h1.5v1.85h1.85v1.5H8.75V9.6h-1.5V7.75H5.4v-1.5h1.85z" fill-rule="evenodd"/>',
        export: '<path d="M7.25 1h1.5v7L11 5.75l1 1L8 11 4 6.75l1-1L7.25 8zM1.5 10H3v3h10v-3h1.5v4.5h-13z"/>',
        side: '<path fill-rule="evenodd" d="M1 2h14v12H1zM2.5 3.5v9h2v-9zm3.5 0v9h7.5v-9z"/>',
        code: '<path d="M5 4 1 8l4 4m6-8 4 4-4 4M9 2l-2 12" fill="none" stroke="currentColor" stroke-width="1.5"/>',
        split: '<path fill-rule="evenodd" d="M1 2h14v12H1zM2.5 3.5v9h4.75v-9zm6.25 0v9h4.75v-9z"/>',
        preview: '<path fill-rule="evenodd" d="M1 2h14v10H1zM2.5 3.5v7h11v-7zM5 13h6v1.5H5z"/>',
        search: '<circle cx="6.5" cy="6.5" r="4.75" stroke="currentColor" stroke-width="1.5" fill="none"/><path d="m10 11 4 4 1-1-4-4z"/>',
        down: '<path d="m3 6 5 5 5-5" fill="none" stroke="currentColor" stroke-width="1.5"/>',
        cam: '<rect x="1.5" y="4" width="9" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M10.5 7l4-2.2v6.4l-4-2.2z"/>', mic: '<rect x="5.5" y="1" width="5" height="9" rx="2.5"/><path d="M3 7a5 5 0 0 0 10 0M8 12v3M5 15h6" fill="none" stroke="currentColor" stroke-width="1.5"/>',
        run: '<path d="M4.5 2.75v10.5L13 8z"/>',
        stop: '<rect x="3.5" y="3.5" width="9" height="9" rx="1.5"/>',
        restart: '<path d="M8 2.5a5.5 5.5 0 1 0 5.45 6.25h-1.52A4 4 0 1 1 8 4v2l3-2.75L8 .5z"/>',
        format: '<path d="M2 2.5h12V4H2zm3 3.5h9v1.5H5zm0 3.5h9V11H5zM2 13h12v1.5H2z"/>',
        save: '<path fill-rule="evenodd" d="M2.5 2h8.8L14 4.7v8.8a.5.5 0 0 1-.5.5h-11a.5.5 0 0 1-.5-.5v-11a.5.5 0 0 1 .5-.5zm2 1.5V6h6V3.5zM8 8.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>',
        fullscreen: '<path d="M2 2h4.5v1.5h-3v3H2zm7.5 0H14v4.5h-1.5v-3h-3zM2 9.5h1.5v3h3V14H2zm10.5 0H14V14H9.5v-1.5h3z"/>',
        asset: '<path fill-rule="evenodd" d="M1 2h14v12H1zM2.5 3.5v8l3.6-4 2.5 2.8 1.8-2 3.1 3.2v-8zM10 5a1.2 1.2 0 1 1 0 2.4A1.2 1.2 0 0 1 10 5z"/>',
        plus: '<path d="M7.25 2.5h1.5v4.75h4.75v1.5H8.75v4.75h-1.5V8.75H2.5v-1.5h4.75z"/>',
        handbook: '<path d="M1.5 3.1c2.1-.9 4.3-.8 5.75.4v10c-1.45-.95-3.65-1.05-5.75-.2zm13 0c-2.1-.9-4.3-.8-5.75.4v10c1.45-.95 3.65-1.05 5.75-.2z"/>'
    };

    // fill replaces {name} and {{name}} placeholders; the desktop t() returns the key itself for a missing key.
    function fill(text, vars) {
        let out = String(text == null ? '' : text);
        if (!vars) return out;
        Object.keys(vars).forEach(name => {
            const value = String(vars[name] == null ? '' : vars[name]);
            out = out.split('{{' + name + '}}').join(value).split('{' + name + '}').join(value);
        });
        return out;
    }

    function escapeHTML(value) {
        return String(value == null ? '' : value).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    }

    function glyph(name) {
        return '<svg class="wb-glyph" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' + ICONS[name] + '</svg>';
    }

    // manualNames loads the names table of the handbook index once, for F1. A failed load answers an empty table, and
    // the next F1 tries again.
    function manualNames() {
        if (!manualNamesPromise) {
            manualNamesPromise = fetch(MANUAL_INDEX_URL, { credentials: 'same-origin' })
                .then(res => {
                    if (!res.ok) throw new Error(MANUAL_INDEX_URL + ': HTTP ' + res.status);
                    return res.json();
                })
                .then(index => (index && index.names && typeof index.names === 'object' ? index.names : {}));
            manualNamesPromise.catch(() => {
                manualNamesPromise = null;
            });
        }
        return manualNamesPromise.catch(() => ({}));
    }

    // helpAnchor maps an F1 word to a handbook anchor (handbook CR-M2-3). It tries the names table first. A member
    // access a.b missing from the table maps to the only <class>.b entry. Otherwise it searches for the word, or for
    // the member name alone.
    function helpAnchor(names, word) {
        const named = key => (Object.prototype.hasOwnProperty.call(names, key) && typeof names[key] === 'string' ? names[key] : '');
        if (named(word)) return named(word);
        const dot = word.lastIndexOf('.');
        if (dot < 0) return 'search:' + word;
        const member = word.slice(dot + 1);
        const owners = Object.keys(names).filter(key => key.endsWith('.' + member) && named(key));
        return owners.length === 1 ? named(owners[0]) : 'search:' + member;
    }

    function readStore(key) {
        try {
            return window.localStorage.getItem(key) || '';
        } catch (err) {
            return '';
        }
    }
    function writeStore(key, value) {
        try {
            if (value) window.localStorage.setItem(key, value);
            else window.localStorage.removeItem(key);
        } catch (err) {
            // Storage may be unavailable (private mode, quota); the IDE works without it.
        }
    }

    function basename(path) {
        const text = String(path || '');
        return text.slice(text.lastIndexOf('/') + 1);
    }

    function joinPath(dir, rel) {
        return dir ? dir + '/' + rel : String(rel || '');
    }

    function isBas(path) {
        return BAS_RE.test(String(path || ''));
    }

    function isAbort(err) {
        return !!err && err.name === 'AbortError';
    }

    function errorText(err) {
        if (!err) return '';
        const body = err.body && typeof err.body === 'object' ? err.body : null;
        return String((body && (body.message || body.error)) || err.message || err);
    }

    function createApp(container, windowId, context) {
        const ctx = context || {};
        const api = ctx.api;
        const esc = typeof ctx.esc === 'function' ? ctx.esc : escapeHTML;
        const t = (key, vars) => fill(typeof ctx.t === 'function' ? ctx.t(key, vars) : key, vars);
        const readonly = !!ctx.readonly;
        const lang = typeof ctx.lang === 'string' && ctx.lang ? ctx.lang : 'en';
        const util = IDE.projectUtil || {};
        const uid = 'wb-app-' + (++uidCounter);
        const state = {
            project: null, // {root, single, preview, entry, title}
            buffers: [], // [{path, text, saved, version}]; a buffer is dirty while text !== saved
            current: '',
            token: 0, // bumped by every open, so the answer of an older open is dropped
            lastRunKey: '',
            exitSeq: 0,
            projectList: [],
            editorReady: false,
            editorFailed: false,
            flashTimer: 0,
            stdoutOpen: false, // the last stdout text in the console did not end with a newline
            disposed: false
        };
        let editor = null;

        const root = document.createElement('div');
        root.className = 'wb-app';
        root.dataset.wb = 'app';
        root.dataset.runState = 'idle';
        root.dataset.lastExit = '';
        root.dataset.exitSeq = '0';
        root.dataset.runReplaced = 'false';
        root.dataset.project = '';
        root.innerHTML = markup();
        container.innerHTML = '';
        container.appendChild(root);
        const nodes = {};
        NODE_NAMES.forEach(name => {
            nodes[name] = root.querySelector('[data-wb="' + name + '"]');
        });

        const projects = IDE.createProjects({ api, t, readonly });
        const consolePanel = IDE.createConsole(nodes['console-host'], { t, onJump: jumpTo, onHelp: openHandbook });
        const examples = IDE.createExamples(nodes['examples-host'], {
            api, t, lang, readonly, readStore, writeStore,
            onOpen: (detail, play) => act(() => openExample(detail, play))
        });
        const panel = IDE.createServerPanel({ api, root, t, esc, readonly, util, state, syncCurrent, findBuffer, syncButtons,
            notifyError, showBuffer, projectFiles, assetRoot, errorText, examples });
        const threads = IDE.createThreadStatus(root, nodes.status, t), models = IDE.createModelStatus(root, nodes.status, t);
        const runner = IDE.createRunner({ host: nodes.runner, api, t, onStdout, onStatus, onExit, onShortcut, onBuild, assetRoot, onAudioBlocked, onStoreError,
            agentTools: panel.tools, onThreads: info => threads.show(info), micButton: nodes.mic, onMicError: () => onStdout('\n' + t('wasbas.run.mic_failed') + '\n'), camButton: nodes.cam, onCamError: () => onStdout('\n' + t('wasbas.run.cam_failed') + '\n'), modelStatus: models });

        const layout = IDE.createLayout(root, { readStore, writeStore, showcase: examples.showcase });
        const library = IDE.createLibrary({ root, nodes, ctx, api, state, projects, t, esc, readonly, readStore, writeStore,
            act, confirmDiscard, projectFiles, projectErrorText, notifyError, flash, switchRoot, kept, assetRoot, layout, getEditor: () => editor });
        const agent = IDE.createAgent({ root, api, t, esc, state, openSource, runner });
        const commands = IDE.createCommands({ root, t, state, layout, showBuffer, projectFiles, jumpTo, isBas, readStore, writeStore, getEditor: () => editor });
        const designer = IDE.createDesigner(root.querySelector('.wb-designer'), {
            t, esc, menu: ctx.showContextMenu,
            assets: () => state.project?.assets || (assetRoot() ? projects.listAssets(assetRoot()) : []),
            write: text => {
                editor.setText(text, state.current);
                onChange(text);
                Promise.resolve(editor.check()).catch(() => {});
            },
            reveal: line => {
                layout.mode('code');
                editor.revealLine(line, 5);
                editor.focus();
            }
        });
        const exporter = IDE.createExporter(root, {
            api, t, esc, lang, projects, desktop: ctx,
            onErrors(diagnostics) {
                consolePanel.showProblems(diagnostics);
                consolePanel.selectTab('problems');
                layout.problems();
                flash(t('wasbas.run.build_failed', { count: diagnostics.length }), 'error');
            },
            onSuccess: name => flash(t('wasbas.export.sent', { name }))
        });

        function toolButton(name, label, title, icon, variant) {
            return '<button type="button" class="wb-btn" data-wb="' + name + '"' + (variant ? ' data-variant="' + variant + '"' : '') +
                ' aria-label="' + esc(label) + '" title="' + esc(title) + '">' + glyph(icon) + '<span>' + esc(label) + '</span></button>';
        }

        function iconButton(name, label, icon = 'plus') {
            return '<button type="button" class="wb-icon-btn" data-wb="' + name + '" title="' + esc(label) + '" aria-label="' + esc(label) + '">' +
                glyph(icon) + '</button>';
        }

        function markup() {
            const options = PROFILES.map(p => '<option value="' + p + '">' + esc(t('wasbas.toolbar.profile_' + p)) + '</option>').join('');
            const word = key => esc(t('wasbas.layout.' + key));
            const search = word('search');
            const preview = word('preview');
            const label = esc(t('wasbas.app.title'));
            const saveKey = t('wasbas.toolbar.save_title').match(/[（(]([^()（）]+)[）)]$/);
            const views = ['code', 'design', 'split', 'preview'].map(mode =>
                toolButton('view-' + mode, t('wasbas.layout.' + mode), t('wasbas.layout.' + mode), mode)).join('');
            return '<div class="wb-toolbar" role="toolbar" aria-label="' + label + '">' +
                iconButton('commands', t('wasbas.library.commands') + ' (Ctrl+Shift+P)', 'search') +
                iconButton('library', t('wasbas.layout.library'), 'side') +
                '<span class="wb-project-name" data-wb="project-name">' + label + '</span>' +
                '<div class="wb-controls">' +
                toolButton('run', t('wasbas.toolbar.run'), t('wasbas.toolbar.run_title'), 'run', 'primary') +
                iconButton('stop', t('wasbas.toolbar.stop_title'), 'stop') +
                iconButton('restart', t('wasbas.toolbar.restart_title'), 'restart') +
                '<label class="wb-field"><span class="wb-sr">' + esc(t('wasbas.toolbar.profile')) + '</span>' +
                '<select class="wb-select" data-wb="profile" title="' + esc(t('wasbas.toolbar.profile')) + '">' + options + '</select></label>' +
                '<span class="wb-sep" aria-hidden="true"></span>' +
                toolButton('keep', t('wasbas.library.keep'), t('wasbas.library.keep') + ' (Ctrl+S)', 'save') +
                iconButton('save', t('wasbas.toolbar.save_title'), 'save') +
                iconButton('format', t('wasbas.toolbar.format_title'), 'format') +
                toolButton('mic', t('wasbas.toolbar.mic'), t('wasbas.toolbar.mic_off'), 'mic') + toolButton('cam', t('wasbas.toolbar.cam'), t('wasbas.toolbar.cam_off'), 'cam') +
                '</div><span class="wb-fill"></span>' +
                '<div class="wb-views">' + views + '</div>' +
                iconButton('server', t('wasbas.export.server'), 'server') +
                toolButton('install', t('wasbas.install.action'), t('wasbas.install.title'), 'install') +
                toolButton('export', t('wasbas.export.action'), t('wasbas.export.title'), 'export') +
                toolButton('handbook', t('wasbas.toolbar.handbook'), t('wasbas.toolbar.handbook_title'), 'handbook') +
                '</div>' +
                '<p class="wb-readonly" role="note"' + (readonly ? '' : ' hidden') + '>' + esc(t('wasbas.app.readonly')) + '</p>' +
                '<div class="wb-body">' +
                '<aside class="wb-side" aria-label="' + word('library') + '">' +
                '<div class="wb-search">' + glyph('search') + '<input type="search" data-wb="filter" placeholder="' + search + '" aria-label="' + search + '"></div>' +
                '<div class="wb-directory">' +
                '<section class="wb-side-section" aria-labelledby="' + uid + '-projects">' +
                '<div class="wb-side-head"><h2 class="wb-side-title" id="' + uid + '-projects">' + esc(t('wasbas.project.heading')) + '</h2>' +
                '<span class="wb-fill"></span>' + (readonly ? '' : iconButton('add-form', t('wasbas.form.new'), 'design')) +
                iconButton('new-project', t('wasbas.project.new')) + '</div>' +
                (readonly ? '' : toolButton('generate', t('wasbas.agent.create'), t('wasbas.agent.create'), 'agent')) +
                '<ul class="wb-list" data-wb="projects" aria-labelledby="' + uid + '-projects"></ul>' +
                '<p class="wb-side-note" data-wb="projects-empty">' + esc(t('wasbas.project.empty')) + '</p>' +
                '</section>' +
                '<section class="wb-side-section" data-wb="examples-host"></section>' +
                '<p class="wb-side-note" data-wb="no-results" role="status" hidden>' + word('none') + '</p></div>' +
                '</aside>' +
                '<section class="wb-welcome"><div class="wb-intro">' +
                '<div class="wb-lead"><div class="wb-kicker">BASIC &nbsp; / &nbsp; WebAssembly</div><h1>WasBas</h1>' +
                '<p>' + word('welcome') + '</p><div class="wb-actions">' +
                (readonly ? '' : toolButton('start-project', t('wasbas.project.new'), t('wasbas.project.new'), 'plus', 'primary')) +
                (readonly ? '' : toolButton('generate-start', t('wasbas.agent.create'), t('wasbas.agent.create'), 'agent')) +
                (readonly ? '' : toolButton('new-form', t('wasbas.form.new'), t('wasbas.form.new'), 'design')) +
                toolButton('browse', t('wasbas.examples.heading'), t('wasbas.layout.search'), 'search') + '</div></div>' +
                '<button type="button" class="wb-feature" data-wb="feature" disabled>' +
                '<img src="/img/wasbas-pulse.jpg" alt=""><span><b>PULSE 128</b><small>SIMD &nbsp; / &nbsp; AUDIO</small><span class="wb-sr">' + esc(t('wasbas.toolbar.run')) + '</span>' + glyph('run') + '</span></button>' +
                '<div class="wb-keys"><span><kbd>F5</kbd>' + esc(t('wasbas.toolbar.run')) + '</span>' +
                '<span><kbd>' + esc(saveKey ? saveKey[1] : 'Ctrl+S') + '</kbd>' + esc(t('wasbas.toolbar.save')) + '</span>' +
                '<span><kbd>F1</kbd>' + esc(t('wasbas.toolbar.handbook')) + '</span></div></div></section>' +
                '<div class="wb-designer" data-wb="designer"></div>' +
                '<div class="wb-main">' +
                '<div class="wb-tabs-row"><div class="wb-tabs" role="tablist" data-wb="tabs" aria-label="' + label + '"></div>' +
                toolButton('insert-effect', t('wasbas.effects.title'), t('wasbas.effects.title'), 'effect') +
                toolButton('insert-asset', t('wasbas.assets.insert'), t('wasbas.assets.insert'), 'asset') +
                iconButton('new-file', t('wasbas.project.new_file')) + '</div>' +
                '<div class="wb-editor-host" data-wb="editor" hidden></div>' +
                '<div class="wb-empty" data-wb="editor-empty">' + esc(t('wasbas.app.loading')) + '</div></div>' +
                '<div class="wb-divider" data-wb="divider" tabindex="0" role="separator" aria-orientation="vertical" aria-label="' + preview + '"></div>' +
                '<div class="wb-stage"><div class="wb-stage-bar"><strong>' + preview + '</strong>' +
                '<span class="wb-run-status" data-wb="status" data-state="idle">' + esc(t('wasbas.run.idle')) + '</span><span class="wb-fill"></span>' +
                (readonly ? '' : toolButton('test-preview', t('wasbas.agent.test'), t('wasbas.agent.test'), 'agent')) +
                iconButton('fullscreen', t('wasbas.toolbar.fullscreen_title'), 'fullscreen') + '</div>' +
                '<div class="wb-runner-pane" data-wb="runner"></div>' +
                '<div class="wb-ready" data-wb="ready">' +
                toolButton('play', t('wasbas.toolbar.run'), t('wasbas.toolbar.run_title'), 'run') + '<kbd>F5</kbd></div></div></div>' +
                '<div class="wb-console-divider" data-wb="console-divider" tabindex="0" role="separator" aria-orientation="horizontal" aria-label="' + esc(t('wasbas.console.tab_console')) + '"></div>' +
                '<div data-wb="console-host"></div>' +
                '<div class="wb-meta"><span class="wb-flash" data-wb="message" role="status" aria-live="polite"></span>' +
                '<span class="wb-cursor" data-wb="cursor"></span>' +
                iconButton('toggle-console', t('wasbas.console.tab_console'), 'down') + '</div>';
        }

        // ---- Buffers, tabs and the editor ----

        function findBuffer(path) {
            return state.buffers.find(buf => buf.path === path) || null;
        }

        function dirtyBuffers() {
            return state.buffers.filter(buf => buf.text !== buf.saved);
        }

        // syncCurrent copies the editor text into the current buffer. onChange keeps it current; this is the safety net.
        function syncCurrent() {
            if (!editor || !state.current || editor.getPath() !== state.current) return;
            const buf = findBuffer(state.current);
            if (buf) buf.text = editor.getText();
        }

        // projectFiles is the editor's getFiles and the run request: every file of the project, entry always ''.
        function projectFiles() {
            syncCurrent();
            return { files: state.buffers.map(buf => ({ path: buf.path, text: buf.text })), entry: '' };
        }

        function startEditor() {
            const host = nodes.editor;
            let pending;
            try {
                if (typeof IDE.createEditor !== 'function') throw new Error('WasBasIDE.createEditor is missing');
                pending = IDE.createEditor(host, {
                    t, api, readonly: false, lang,
                    getFiles: projectFiles,
                    onChange,
                    onDiagnostics: list => {
                        if (!state.disposed) consolePanel.showProblems(Array.isArray(list) ? list : []);
                    },
                    onCursor,
                    onRequestRun: () => act(runProgram),
                    onHelp: word => act(() => helpFor(word))
                });
            } catch (err) {
                pending = Promise.reject(err);
            }
            Promise.resolve(pending).then(onEditorReady, onEditorFailed);
        }

        function onEditorReady(handle) {
            if (state.disposed) {
                if (handle && typeof handle.destroy === 'function') handle.destroy();
                return;
            }
            editor = handle;
            commands.ready();
            state.editorReady = true;
            if (state.current) showBuffer(state.current);
            if (state.pendingDesign) openDesigner();
            updateEmpty();
            syncButtons();
        }

        // A failed editor leaves the rest of the IDE usable: projects, examples and Run work on the loaded files.
        function onEditorFailed(err) {
            if (state.disposed) return;
            state.editorFailed = true;
            const host = nodes.editor;
            if (host.dataset.editor !== 'failed') {
                host.innerHTML = '<p class="wb-editor-error" role="alert">' + esc(t('wasbas.editor.load_failed')) + '</p>';
                host.dataset.editor = 'failed';
            }
            console.warn('WasBas: the editor could not be loaded', err);
            updateEmpty();
            syncButtons();
        }

        function onChange(text) {
            if (state.disposed || !editor) return;
            const buf = findBuffer(state.current);
            if (!buf || editor.getPath() !== buf.path) return;
            buf.text = String(text == null ? '' : text);
            updateTabDirty(buf);
            syncButtons();
        }

        function onCursor(pos) {
            if (state.disposed || !pos) return;
            nodes.cursor.textContent = t('wasbas.app.cursor', { line: pos.line, col: pos.col });
        }

        function showBuffer(path) {
            if (state.disposed) return;
            designer.flush(); syncCurrent(); // pending design edits still belong to the old buffer
            const buf = findBuffer(path);
            if (!buf) return;
            // Design edits belong to the entry file, even if a new module opens from the sidebar.
            if (root.dataset.view === 'design' && buf.path !== state.current) layout.mode('code');
            state.current = buf.path;
            if (editor) {
                editor.setText(buf.text, buf.path);
                Promise.resolve(editor.check()).catch(() => {});
            }
            renderTabs();
            updateEmpty();
            syncButtons();
        }

        function renderTabs() {
            nodes.tabs.innerHTML = state.buffers.filter(buf => isBas(buf.path)).map(buf => {
                const dirty = buf.text !== buf.saved;
                const selected = buf.path === state.current;
                return '<button type="button" class="wb-tab" role="tab" data-wb="tab" data-path="' + esc(buf.path) + '" data-dirty="' + dirty +
                    '" aria-selected="' + selected + '" tabindex="' + (selected ? '0' : '-1') + '" title="' +
                    esc(dirty ? t('wasbas.app.unsaved_tab', { path: buf.path }) : buf.path) + '"><span class="wb-tab-label">' +
                    esc(basename(buf.path)) + '</span></button>';
            }).join('');
        }

        function updateTabDirty(buf) {
            const tab = Array.from(nodes.tabs.querySelectorAll('[data-wb="tab"]')).find(el => el.dataset.path === buf.path);
            const dirty = String(buf.text !== buf.saved);
            if (!tab || tab.dataset.dirty === dirty) return;
            tab.dataset.dirty = dirty;
            tab.title = dirty === 'true' ? t('wasbas.app.unsaved_tab', { path: buf.path }) : buf.path;
        }

        // moveTab answers ArrowLeft and ArrowRight on a focused tab (roving tabindex).
        function moveTab(path, step) {
            const paths = state.buffers.filter(buf => isBas(buf.path)).map(buf => buf.path);
            if (!paths.length) return;
            const next = paths[(paths.indexOf(path) + step + paths.length) % paths.length];
            showBuffer(next);
            const tab = Array.from(nodes.tabs.querySelectorAll('[data-wb="tab"]')).find(el => el.dataset.path === next);
            if (tab) tab.focus();
        }

        function updateEmpty() {
            const showEditor = state.editorFailed || (state.editorReady && !!state.current);
            nodes.editor.hidden = !showEditor;
            nodes['editor-empty'].hidden = showEditor;
            nodes['editor-empty'].textContent = state.editorReady || state.editorFailed ? t('wasbas.app.no_project') : t('wasbas.app.loading');
        }

        function syncButtons() {
            if (state.disposed) return;
            const p = state.project;
            const running = runner.isRunning() || root.dataset.runState !== 'idle';
            const hasBas = state.buffers.some(buf => isBas(buf.path));
            nodes.run.disabled = nodes.play.disabled = nodes.export.disabled = !hasBas;
            nodes.install.disabled = readonly || !hasBas;
            nodes.restart.disabled = !hasBas;
            nodes.stop.disabled = !running;
            nodes.format.disabled = !editor || !state.current;
            root.querySelector('[data-wb="view-design"]').disabled = !editor || !hasBas;
            nodes.save.hidden = !!p?.preview && !readonly;
            root.querySelector('[data-wb="keep"]').hidden = readonly || !p?.preview;
            nodes.save.disabled = readonly || !p || (!p.preview && !dirtyBuffers().length);
            nodes['insert-effect'].hidden = readonly;
            nodes['insert-effect'].disabled = !library.canInsertAsset();
            nodes['insert-asset'].hidden = readonly;
            nodes['insert-asset'].disabled = !library.canInsertAsset();
            nodes['new-file'].disabled = readonly || !p || !!p.single || !!p.preview;
            nodes['new-project'].disabled = readonly;
        }

        // ---- Runner ----

        function onStdout(text) {
            if (state.disposed) return;
            consolePanel.appendStdout(text);
            state.stdoutOpen = !String(text).endsWith('\n');
        }

        // onAudioBlocked prints the sound hint as a line of its own (P3 Part 0 §6.2). The runner reports blocked sound
        // at most once per run.
        function onAudioBlocked() {
            if (state.disposed) return;
            consolePanel.appendStdout((state.stdoutOpen ? '\n' : '') + t('wasbas.run.audio_blocked') + '\n');
            state.stdoutOpen = false;
        }

        // onStoreError prints the save hint as a line of its own (P4c Part K): the program's saved data could not be
        // loaded or saved. The runner reports it at most once per run.
        function onStoreError() {
            if (state.disposed) return;
            consolePanel.appendStdout((state.stdoutOpen ? '\n' : '') + t('wasbas.run.store_failed') + '\n');
            state.stdoutOpen = false;
        }

        // assetRoot is the project folder WasBas/<name> that the runner's asset requests read from (P3 Part 0 §6.2,
        // §8). A file below a project uses that project's assets. An example preview or a file directly in WasBas/
        // has none.
        function assetRoot() {
            const p = state.project;
            if (!p || p.preview || !p.root) return null;
            const parts = String(p.root).split('/');
            return parts.length >= 2 && parts[0] === 'WasBas' && parts[1] ? parts[0] + '/' + parts[1] : null;
        }

        function onStatus(next) {
            if (state.disposed) return;
            const value = typeof next === 'string' && next ? next : 'idle';
            if (value === 'building') {
                // The old runner may still report its exit while a replacement is requested.
                agent?.dismissTest();
                consolePanel.clear();
                consolePanel.selectTab('console');
                state.stdoutOpen = false;
                layout.running();
            }
            root.dataset.runState = value;
            consolePanel.setStatus(value);
            nodes.status.dataset.state = value;
            nodes.status.textContent = t('wasbas.run.' + value);
            threads.sync(value);
            syncButtons();
        }

        // onExit runs after the runner's own onStatus('idle'). lastExit and runReplaced are set before exitSeq moves,
        // so a reader that waits for exitSeq sees the matching exit.
        function onExit(exit) {
            if (state.disposed) return;
            const info = exit || {};
            consolePanel.showExit(info);
            if (info.status === 'build_failed' || info.status === 'trap' || info.status === 'error') layout.problems();
            root.dataset.lastExit = String(info.status || '');
            root.dataset.runReplaced = info.replaced ? 'true' : 'false';
            state.exitSeq += 1;
            root.dataset.exitSeq = String(state.exitSeq);
            onStatus('idle');
        }

        function onBuild(info) {
            if (state.disposed || !info) return;
            if (info.ok) layout.built();
            consolePanel.showBuild(info);
            if (info.ok === false) consolePanel.showProblems(Array.isArray(info.diagnostics) ? info.diagnostics : []);
        }

        // F5 and Shift+F5 pressed inside the runner frame.
        function onShortcut(key) {
            act(key === 'Shift+F5' ? stopRun : runProgram);
        }

        function currentProfile() {
            const value = nodes.profile.value;
            return PROFILES.indexOf(value) >= 0 ? value : 'ide';
        }

        function runKey(files, profile) {
            return profile + '\n' + JSON.stringify(files);
        }

        async function runProgram() {
            if (state.disposed || !state.project) return;
            const request = projectFiles();
            if (!request.files.some(file => isBas(file.path))) return;
            const profile = currentProfile();
            state.lastRunKey = runKey(request.files, profile);
            try {
                await runner.run({ files: request.files, entry: '', profile, assets: state.project.assets });
            } catch (err) {
                if (!state.disposed) notifyError(t('wasbas.app.run_failed', { error: errorText(err) }));
            }
            syncButtons();
        }

        // Restart reruns the last request when nothing changed since; otherwise it is a fresh Run.
        async function restartProgram() {
            if (state.disposed || !state.project) return;
            const request = projectFiles();
            if (!state.lastRunKey || state.lastRunKey !== runKey(request.files, currentProfile())) return runProgram();
            try {
                await runner.restart();
            } catch (err) {
                if (!state.disposed) notifyError(t('wasbas.app.run_failed', { error: errorText(err) }));
            }
        }

        async function stopRun() {
            if (!state.disposed) await runner.stop();
        }

        // ---- Projects ----

        function projectLocation(p) {
            if (!p || p.preview) return '';
            return p.single ? joinPath(p.root, p.entry) : p.root;
        }

        // pickEntry chooses the file the editor shows first: the store's entry, the manifest entry, src/main.bas,
        // main.bas, then the first .bas file. The build does not use it (entry is always '').
        function pickEntry(entry) {
            const bas = state.buffers.filter(buf => isBas(buf.path)).map(buf => buf.path);
            if (entry && bas.indexOf(entry) >= 0) return entry;
            const manifest = findBuffer(MANIFEST);
            if (manifest) {
                try {
                    const named = JSON.parse(manifest.text).entry;
                    if (typeof named === 'string' && bas.indexOf(named) >= 0) return named;
                } catch (err) {
                    // A broken manifest is reported by the live check.
                }
            }
            if (bas.indexOf('src/main.bas') >= 0) return 'src/main.bas';
            if (bas.indexOf('main.bas') >= 0) return 'main.bas';
            return bas.length ? bas[0] : '';
        }

        function loadProject(project, files) {
            if (runner.isRunning()) runner.stop();
            consolePanel.clear();
            panel.reset();
            library.closeEffects();
            exporter.dispose();
            state.pendingDesign = false;
            designer.reset();
            layout.project(!!project);
            agent?.dismissTest();
            state.project = project;
            state.buffers = (Array.isArray(files) ? files : []).map(file => ({
                path: String(file.path || ''),
                text: String(file.text == null ? '' : file.text),
                saved: String(file.text == null ? '' : file.text),
                version: file.version == null ? '' : file.version
            })).filter(buf => buf.path);
            state.current = '';
            state.lastRunKey = '';
            if (project) project.entry = pickEntry(project.entry);
            if (editor) editor.setText('', ''); // park the old file, so the new project starts with fresh editor states
            consolePanel.showProblems([]);
            setProjectLabel();
            library.mark();
            if (project?.entry) {
                showBuffer(project.entry);
            } else {
                renderTabs();
                updateEmpty();
                syncButtons();
            }
        }

        function setProjectLabel() {
            const p = state.project;
            let text = '';
            if (p && p.preview) text = t('wasbas.app.preview', { name: p.title });
            else if (p && p.single) text = t('wasbas.app.single_file', { name: p.title });
            else if (p) text = p.title;
            nodes['project-name'].textContent = text;
            nodes['project-name'].title = projectLocation(p) || text;
            root.dataset.project = projectLocation(state.project);
            root.dataset.example = p?.gallery?.id || '';
        }

        function refreshProjects() { return library.refresh(); }

        function remember(location) {
            if (typeof ctx.updateWindowContext === 'function') ctx.updateWindowContext(windowId, { path: location });
            writeStore(LAST_PROJECT_KEY, location);
        }

        function switchRoot(from, to) {
            const inside = path => path === from || path?.startsWith(from + '/');
            const move = path => to ? to + path.slice(from.length) : '';
            const last = readStore(LAST_PROJECT_KEY);
            if (inside(last)) writeStore(LAST_PROJECT_KEY, move(last));
            const p = state.project;
            if (!inside(p?.root)) return;
            state.token++;
            if (!to) loadProject(null, []);
            else {
                runner.stop();
                p.root = move(p.root);
                if (!p.single) p.title = basename(p.root);
                setProjectLabel();
            }
            remember(projectLocation(state.project));
        }

        function kept(path, versions, snapshot) {
            // Preserve editor history and any changes typed while the files were being written.
            for (const file of snapshot) {
                let buf = findBuffer(file.path);
                if (!buf) state.buffers.push(buf = { ...file });
                buf.saved = file.text;
                buf.version = versions.get(file.path);
            }
            state.project = { root: path, single: false, preview: false, title: basename(path), entry: state.project.entry };
            state.lastRunKey = '';
            remember(path);
            setProjectLabel();
            renderTabs();
            syncButtons();
        }

        // openPath opens a WasBas/<name> folder, its wasbas.json, or any .bas file (a one-file project, P2-14).
        async function openPath(target, options) {
            const o = options || {};
            const path = typeof target === 'string' ? target.trim() : '';
            if (state.disposed || !path) return false;
            if (o.ask !== false && !(await confirmDiscard('wasbas.app.switch_unsaved'))) return false;
            const token = ++state.token;
            let opened;
            try {
                opened = await projects.open(path);
            } catch (err) {
                if (state.disposed || token !== state.token) return false;
                if (o.quiet) writeStore(LAST_PROJECT_KEY, '');
                else notifyError(t('wasbas.app.open_failed', { path, error: projectErrorText(err) }));
                return false;
            }
            if (state.disposed || token !== state.token) return false;
            const single = !!opened.single;
            loadProject({
                root: String(opened.root || ''),
                single,
                preview: false,
                entry: String(opened.entry || ''),
                title: basename(single ? opened.entry : opened.root)
            }, opened.files);
            if (opened.truncated) notify(t('wasbas.project.too_many', { limit: util.MAX_BAS || 200 }));
            remember(projectLocation(state.project));
            return true;
        }

        function openDesigner() {
            if (!editor) { state.pendingDesign = true; return; }
            state.pendingDesign = false;
            const entry = state.project && state.project.entry;
            const buf = findBuffer(entry || state.current);
            if (!buf || !isBas(buf.path)) return;
            syncCurrent();
            if (buf.path !== state.current) showBuffer(buf.path);
            if (!designer.open(buf.text)) {
                layout.mode('code');
                notifyError(t('wasbas.form.protected'));
                return;
            }
            layout.mode('design');
        }

        async function newProject(form = false) {
            if (state.disposed || readonly || typeof ctx.promptDialog !== 'function') return;
            if (!(await confirmDiscard('wasbas.app.switch_unsaved'))) return;
            const base = t('wasbas.project.default_name');
            const suggestion = util.freeName(base, state.projectList.map(item => item.name)) || base;
            const answer = await ctx.promptDialog(t('wasbas.project.new_prompt'), suggestion);
            if (answer == null || state.disposed) return;
            try {
                const created = await projects.create(answer, form ? IDE.formSource.template(false) : undefined);
                if (state.disposed) return;
                await refreshProjects();
                if (await openPath(created.root, { ask: false })) {
                    flash(t('wasbas.project.created', { name: basename(created.root) }));
                    if (form) openDesigner();
                }
            } catch (err) {
                if (!state.disposed && !isAbort(err)) notifyError(projectErrorText(err));
            }
        }

        async function newFile() {
            const p = state.project;
            if (state.disposed || readonly || !p || p.single || p.preview || typeof ctx.promptDialog !== 'function') return;
            const taken = new Set(state.buffers.map(buf => buf.path.toLowerCase()));
            let suggestion = 'src/util.bas';
            for (let n = 2; taken.has(suggestion) && n < 100; n++) suggestion = 'src/util' + n + '.bas';
            const answer = await ctx.promptDialog(t('wasbas.project.new_file_prompt'), suggestion);
            if (answer == null || state.disposed || state.project !== p) return;
            const path = util.normalize(String(answer).trim());
            if (!util.validNewFile(path)) {
                notifyError(t('wasbas.project.bad_file'));
                return;
            }
            if (taken.has(path.toLowerCase())) {
                notifyError(t('wasbas.project.file_exists', { path }));
                return;
            }
            const text = "' " + basename(path) + '\n';
            try {
                const result = await projects.createFile(p.root, path, text);
                if (state.disposed || state.project !== p) return;
                const finalPath = result && result.path ? result.path : path;
                state.buffers.push({ path: finalPath, text, saved: text, version: result && result.version != null ? result.version : '' });
                showBuffer(finalPath);
                flash(t('wasbas.project.file_created', { path: finalPath }));
            } catch (err) {
                if (!state.disposed && !isAbort(err)) notifyError(projectErrorText(err));
            }
        }

        async function openExample(detail, play) {
            if (state.disposed || !detail || !Array.isArray(detail.files)) return;
            if (state.project?.gallery?.id !== detail.id) {
                if (!await confirmDiscard('wasbas.app.switch_unsaved') || state.disposed) return;
                const assets = new Map(util.exampleAssets(detail).map(asset => ['assets/' + asset.name, asset.bytes]));
                state.token++;
                loadProject({ root: null, single: false, preview: true, entry: '', gallery: detail, assets,
                    title: String(detail.title || detail.id || '') }, detail.files);
                if (detail.tags?.includes('gui')) play = true;
            }
            if (play) {
                if (detail.id === 'pulse') nodes.profile.value = 'release';
                await runProgram();
            }
        }

        // ---- Handbook (handbook Part 0 section 8) ----

        function openHandbook(anchor) {
            if (typeof ctx.openApp === 'function') ctx.openApp('wasbas-manual', anchor ? { anchor } : {});
        }

        // helpFor answers F1 in the editor: the word's handbook anchor, else a handbook search for it.
        async function helpFor(word) {
            const key = String(word || '').trim().toLowerCase();
            if (!key) {
                openHandbook('');
                return;
            }
            const names = await manualNames();
            if (!state.disposed) openHandbook(helpAnchor(names, key));
        }

        // A generated preview is unique and must participate in the discard guard.
        async function openSource(source, generated = false) {
            const token = state.token;
            const files = util.sourceFiles(source);
            if (state.disposed || !files.length) return false;
            const assets = generated ? util.catalogAssets(source.assets) : undefined;
            if (!(await confirmDiscard('wasbas.app.switch_unsaved')) || state.disposed || state.token !== token) return false;
            state.token += 1;
            const title = String(source.title || '').replace(/\s+/g, ' ').trim().slice(0, 120) || basename(files[0].path);
            loadProject({ root: null, single: false, preview: true, entry: '', title, assets }, files);
            if (generated) {
                state.buffers[0].saved = null;
                updateTabDirty(state.buffers[0]);
                layout.mode('code');
                syncButtons();
            }
            return true;
        }

        // saveAll writes every dirty buffer with If-Match. A conflict answered with "keep both" saves under another
        // path; the buffer then stays dirty against its own file. A cancelled conflict also leaves the buffer dirty.
        async function saveAll() {
            const p = state.project;
            if (state.disposed || readonly || !p) return;
            if (p.preview) return library.keep();
            syncCurrent();
            const token = state.token;
            let complete = true;
            for (const buf of dirtyBuffers()) {
                const text = buf.text;
                try {
                    const result = await projects.save(p.root, buf.path, text, buf.version);
                    if (state.disposed || token !== state.token) return;
                    if (result && result.path && result.path !== buf.path) {
                        complete = false;
                        notify(t('wasbas.app.saved_copy', { path: joinPath(p.root, result.path) }));
                        continue;
                    }
                    buf.saved = text;
                    if (result && result.version != null) buf.version = result.version;
                } catch (err) {
                    if (state.disposed || token !== state.token) return;
                    complete = false;
                    if (isAbort(err)) continue;
                    notifyError(t('wasbas.app.save_failed', { error: projectErrorText(err) }));
                    break;
                }
            }
            if (complete) flash(t('wasbas.app.saved'));
            renderTabs();
            syncButtons();
        }

        // The editor shows its own notice (formatted, or fix the syntax errors first).
        async function formatCurrent() {
            if (root.dataset.view === 'design') layout.mode('code');
            if (state.disposed || !editor || !state.current) return;
            await editor.format();
            if (!state.disposed && editor) editor.focus();
        }

        function jumpTo(target) {
            if (state.disposed || !target || !editor) return;
            layout.editor();
            const file = String(target.file || '') || state.current;
            if (!findBuffer(file)) return;
            if (file !== state.current) showBuffer(file);
            editor.revealLine(target.line, target.col);
        }

        function projectErrorText(err) {
            const code = err && err.code;
            const vars = (err && err.vars) || {};
            if (code === 'readonly') return t('wasbas.app.readonly');
            if (code === 'bad_name') return t('wasbas.project.bad_name');
            if (code === 'exists') return t('wasbas.project.exists', { name: vars.name || '' });
            if (code === 'bad_path') return t('wasbas.project.bad_file');
            if (code === 'file_exists') return t('wasbas.project.file_exists', { path: vars.path || '' });
            return errorText(err);
        }

        function flash(text, kind) {
            const el = nodes.message;
            clearTimeout(state.flashTimer);
            el.textContent = String(text || '');
            el.title = el.textContent;
            if (kind) el.dataset.kind = kind;
            else delete el.dataset.kind;
            state.flashTimer = setTimeout(() => {
                el.textContent = '';
                el.title = '';
                delete el.dataset.kind;
            }, FLASH_MS);
        }

        function notify(message) {
            if (typeof ctx.notify === 'function') ctx.notify({ title: t('wasbas.app.title'), message });
        }

        function notifyError(message) {
            flash(message, 'error');
            notify(message);
        }

        async function confirmDiscard(key) {
            designer.flush(); syncCurrent();
            if (!dirtyBuffers().length) return true;
            if (typeof ctx.confirmDialog !== 'function') return false;
            return !!(await ctx.confirmDialog(t('wasbas.app.unsaved_title'), t(key)));
        }

        // The window's beforeClose: a truthy answer lets the desktop close the window.
        async function confirmClose() {
            if (state.disposed) return true;
            designer.flush(); syncCurrent();
            if (!dirtyBuffers().length || typeof ctx.confirmDialog !== 'function') return true;
            return !!(await ctx.confirmDialog(t('wasbas.app.unsaved_title'), t('wasbas.app.unsaved_message')));
        }

        // act runs one user action; an unexpected failure becomes a notice instead of an unhandled rejection.
        function act(fn) {
            return Promise.resolve().then(() => { designer.flush(); return fn(); }).catch(err => {
                if (state.disposed || isAbort(err)) return;
                notifyError(errorText(err));
            });
        }

        function onClick(event) {
            const target = event.target && event.target.closest ? event.target.closest('[data-wb]') : null;
            if (!target || target.disabled || state.disposed) return;
            if (target === nodes.run || target === nodes.play) act(runProgram);
            else if (target === nodes['insert-effect']) act(library.insertEffect);
            else if (target === nodes['insert-asset']) act(library.insertAsset);
            else if (target === nodes.server) act(panel.open);
            else if ((target === nodes.export || target === nodes.install) && state.project) act(() => exporter.open({
                install: target === nodes.install, title: target === nodes.install ? state.project.title : state.project.gallery?.id || state.project.title, files: projectFiles().files, root: assetRoot(), gallery: state.project.gallery, projectAssets: state.project.assets
            }));
            else if (target === nodes.stop) act(stopRun);
            else if (target === nodes.restart) act(restartProgram);
            else if (target === nodes.format) act(formatCurrent);
            else if (target === nodes.save || target.dataset.wb === 'keep') act(saveAll);
            else if (target === nodes.fullscreen) runner.fullscreen();
            else if (target === nodes.handbook) openHandbook('');
            else if (target.dataset.wb === 'view-design') act(openDesigner);
            else if (target.dataset.wb === 'new-form' || target.dataset.wb === 'add-form') act(() => newProject(true));
            else if (target === nodes['new-project']) act(newProject);
            else if (target === nodes['new-file']) act(newFile);
            else if (target.dataset.wb === 'project' && nodes.projects.contains(target) && target.dataset.root !== root.dataset.project) act(() => openPath(target.dataset.root, { ask: true }));
            else if (target.dataset.wb === 'tab' && nodes.tabs.contains(target) && target.dataset.path !== state.current) showBuffer(target.dataset.path);
        }

        // The editor handles F1, F5, F12 and Shift+Alt+F itself and marks them defaultPrevented; the root covers the rest
        // of the window (F1 there opens the handbook without a word).
        function onKeydown(event) {
            if (event.defaultPrevented || state.disposed) return;
            const mod = event.ctrlKey || event.metaKey;
            if (root.dataset.view === 'design' && (event.key === 'F5' || (mod && event.key.toLowerCase() === 's'))) {
                designer.flush();
            }
            if (event.key === 'F5' && !mod && !event.altKey) {
                event.preventDefault();
                act(event.shiftKey ? stopRun : runProgram);
            } else if (event.key === 'F1' && !mod && !event.altKey && !event.shiftKey) {
                event.preventDefault();
                openHandbook('');
            } else if (mod && !event.altKey && !event.shiftKey && (event.key === 's' || event.key === 'S')) {
                event.preventDefault();
                act(saveAll);
            } else if (event.shiftKey && event.altKey && !mod && event.code === 'KeyF') {
                event.preventDefault();
                act(formatCurrent);
            } else if ((event.key === 'ArrowLeft' || event.key === 'ArrowRight') && event.target && event.target.dataset &&
                event.target.dataset.wb === 'tab' && nodes.tabs.contains(event.target)) {
                event.preventDefault();
                moveTab(event.target.dataset.path, event.key === 'ArrowRight' ? 1 : -1);
            }
        }

        // start opens what launched the window, first match wins:
        // - a handbook source ("Open in editor");
        // - the launch path (file manager, agent, restored session);
        // - the last project of this browser.
        // The source is dropped from the window context, so a re-render does not reopen it (it is no session key).
        async function start() {
            await refreshProjects();
            // A user may already have selected a demo while a slow project listing was in flight.
            if (state.disposed || state.token !== 0) return;
            const launch = typeof ctx.path === 'string' ? ctx.path.trim() : '';
            const last = readStore(LAST_PROJECT_KEY);
            const source = ctx.source && typeof ctx.source === 'object' ? ctx.source : null;
            let opened = false;
            if (source) {
                if (typeof ctx.updateWindowContext === 'function') ctx.updateWindowContext(windowId, { source: null });
                opened = await openSource(source);
            }
            if (!opened && launch) await openPath(launch, { ask: false });
            else if (!opened && last) await openPath(last, { ask: false, quiet: true });
            if (state.disposed) return;
            updateEmpty();
            syncButtons();
        }

        function disposeApp() {
            if (state.disposed) return;
            state.disposed = true;
            state.token += 1;
            clearTimeout(state.flashTimer);
            if (typeof ctx.setWindowBeforeClose === 'function') ctx.setWindowBeforeClose(windowId, null);
            panel.reset();
            [agent, commands, library, designer, exporter, layout, runner, consolePanel, examples].forEach(part => {
                try {
                    if (part && typeof part.dispose === 'function') part.dispose();
                } catch (err) {
                    console.warn('WasBas: a panel failed to dispose', err);
                }
            });
            if (editor && typeof editor.destroy === 'function') {
                try {
                    editor.destroy();
                } catch (err) {
                    console.warn('WasBas: the editor failed to dispose', err);
                }
            }
            editor = null;
            root.remove();
        }

        const storedProfile = readStore(PROFILE_KEY);
        nodes.profile.value = PROFILES.indexOf(storedProfile) >= 0 ? storedProfile : 'ide';
        nodes.profile.addEventListener('change', () => writeStore(PROFILE_KEY, currentProfile()));
        root.addEventListener('click', onClick);
        root.addEventListener('keydown', onKeydown);
        if (typeof ctx.setWindowBeforeClose === 'function') ctx.setWindowBeforeClose(windowId, confirmClose);
        syncButtons();
        startEditor();
        act(() => examples.refresh());
        act(start);

        return {
            openPath: target => act(() => openPath(target, { ask: true })),
            openSource: source => act(() => openSource(source)),
            dispose: disposeApp
        };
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

    function open(windowId, launch) {
        const app = instances.get(windowId);
        if (!app || !launch) return;
        if (launch.source && typeof launch.source === 'object') app.openSource(launch.source);
        else if (typeof launch.path === 'string' && launch.path) app.openPath(launch.path);
    }

    window.WasBasApp = { render, dispose, open };
})();
