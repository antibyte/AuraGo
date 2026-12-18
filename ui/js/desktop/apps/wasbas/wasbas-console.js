/* WasBas console panel (Part 0 §8.2): the bottom panel of the IDE with three tabs.
   - Console: the program's stdout (at most 200,000 characters, trimmed from the front without splitting a surrogate
     pair) and one line about how the last run ended. A runner failure (it did not start, the server could not be
     reached, an HTTP error) arrives as onExit info.message and is printed as it is; a runtime error offers a jump to
     its line.
   - Problems: the diagnostics of the last check or build, localized through wasbas.diag.<code> (the server message
     otherwise); a click calls onJump({file, line, col}).
   - Output: what the last build produced (entry, profile, sizes, modules, imports).
   A "?" button beside each WB code row and on a runtime error line calls onHelp with the handbook anchor
   ("wb-<digits>" or "rt-<n>"). The run state texts come from wasbas.run.<state>. Publishes
   WasBasIDE.createConsole(host, {t, onJump, onHelp}) and WasBasIDE.consoleUtil (the pure helpers, unit-tested by
   scripts/wasbas/test-desktop-console.mjs). */
(function () {
    'use strict';

    const IDE = window.WasBasIDE = window.WasBasIDE || {};
    const MAX_CHARS = 200000;
    const TABS = ['console', 'problems', 'output'];
    const SEVERITIES = ['error', 'warning', 'info', 'hint'];
    const PROFILES = ['debug', 'ide', 'release'];
    const CLEAR_ICON = '<svg class="wb-glyph" viewBox="0 0 16 16" aria-hidden="true"><circle cx="8" cy="8" r="5.5" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M4.1 11.9l7.8-7.8" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>';
    let serial = 0;

    // The house translator inserts {{name}}; the WasBas texts use {name}. fill handles both.
    function fill(text, vars) {
        let out = String(text);
        for (const [name, value] of Object.entries(vars || {})) out = out.split('{{' + name + '}}').join(String(value)).split('{' + name + '}').join(String(value));
        return out;
    }

    // trimFront keeps the last max characters of text; a cut inside a surrogate pair moves one unit forward.
    function trimFront(text, max) {
        if (text.length <= max) return text;
        let cut = text.length - max;
        const unit = text.charCodeAt(cut);
        if (unit >= 0xdc00 && unit <= 0xdfff) cut++;
        return text.slice(cut);
    }

    // diagMessage localizes a diagnostic; the desktop translator returns the key itself when it has no text.
    function diagMessage(t, diagnostic) {
        const d = diagnostic || {};
        const code = String(d.code || '');
        if (code) {
            const key = 'wasbas.diag.' + code;
            const text = t(key, d.args || {});
            if (text !== key) return text;
        }
        return String(d.message || '');
    }

    function locationText(file, line, col) {
        if (!line) return String(file || '');
        return (file ? file + ':' : '') + line + ':' + col;
    }

    // errorCount counts the errors of a failed build; a list without error-severity entries counts every entry.
    function errorCount(diagnostics) {
        const list = Array.isArray(diagnostics) ? diagnostics : [];
        return list.filter(d => d && d.severity === 'error').length || list.length;
    }

    // runtimeMessage localizes the error through wasbas.rt.<n>, else keeps the runner's English message. An uncaught
    // exception (error 1000, P4a) carries its own message as detail, shown after the localized text.
    function runtimeMessage(t, error) {
        const e = error || {};
        const key = 'wasbas.rt.' + (Number(e.number) || 0);
        const text = t(key);
        if (text === key) return String(e.message || '');
        return e.detail ? text + ': ' + String(e.detail) : text;
    }

    // exitInfo turns an onExit payload into the exit line {status, text, jump}; info.message wins over the template.
    function exitInfo(t, info) {
        const data = info || {};
        const status = String(data.status || 'trap');
        const error = data.error || null;
        const line = error ? Number(error.line) || 0 : 0;
        let text;
        if (data.message) text = String(data.message);
        else if (status === 'done') text = t('wasbas.run.done', { code: Number(data.exitCode) || 0 });
        else if (status === 'stopped') text = data.replaced ? t('wasbas.run.replaced') : t('wasbas.run.stopped');
        else if (status === 'error') text = t('wasbas.run.error', { number: Number(error && error.number) || 0, message: runtimeMessage(t, error), line });
        else if (status === 'build_failed') text = t('wasbas.run.build_failed', { count: errorCount(data.diagnostics) });
        else text = t('wasbas.run.trap', { detail: String(data.detail || '') });
        const jump = !data.message && status === 'error' && line > 0 ? { file: String(error.file || ''), line, col: Math.max(1, Number(error.col) || 1) } : null;
        return { status, text, jump };
    }

    function el(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text != null) node.textContent = String(text);
        return node;
    }

    function createConsole(host, options) {
        const opts = options || {};
        const rawT = typeof opts.t === 'function' ? opts.t : key => key;
        const t = (key, vars) => fill(rawT(key, vars), vars);
        const onJump = typeof opts.onJump === 'function' ? opts.onJump : () => {};
        const onHelp = typeof opts.onHelp === 'function' ? opts.onHelp : null;
        const uid = 'wb-console-' + (++serial);
        const controller = new AbortController();
        const signal = controller.signal;

        host.classList.add('wb-console');
        const bar = el('div', 'wb-console-bar');
        const tablist = el('div', 'wb-console-tabs');
        tablist.setAttribute('role', 'tablist');
        tablist.setAttribute('aria-label', t('wasbas.app.title'));
        const labels = { console: t('wasbas.console.tab_console'), problems: t('wasbas.console.tab_problems'), output: t('wasbas.console.tab_output') };
        const tabs = {};
        for (const name of TABS) {
            const tab = el('button', 'wb-console-tab', labels[name]);
            tab.type = 'button';
            tab.id = uid + '-tab-' + name;
            tab.dataset.wb = 'console-tab';
            tab.dataset.tab = name;
            tab.setAttribute('role', 'tab');
            tab.setAttribute('aria-controls', uid + '-panel-' + name);
            tabs[name] = tab;
            tablist.append(tab);
        }
        const badge = el('span', 'wb-badge', '0');
        badge.dataset.wb = 'problem-count';
        badge.hidden = true;
        tabs.problems.append(badge);
        const status = el('span', 'wb-console-status');
        status.dataset.wb = 'console-status';
        status.setAttribute('role', 'status');
        status.setAttribute('aria-live', 'polite');
        const clearButton = el('button', 'wb-icon-btn');
        clearButton.type = 'button';
        clearButton.dataset.wb = 'console-clear';
        clearButton.title = t('wasbas.console.clear');
        clearButton.setAttribute('aria-label', clearButton.title);
        clearButton.innerHTML = CLEAR_ICON;
        bar.append(tablist, status, clearButton);

        const pane = el('div', 'wb-console-pane');
        pane.dataset.wb = 'console-pane';
        const out = el('pre', 'wb-console-out');
        out.dataset.wb = 'console-out';
        out.tabIndex = 0;
        const outText = document.createTextNode('');
        out.append(outText);
        const exitLine = el('div', 'wb-console-exit');
        exitLine.dataset.wb = 'console-exit';
        exitLine.hidden = true;
        pane.append(out, exitLine);
        const problems = el('div', 'wb-problems');
        problems.dataset.wb = 'problems';
        const problemList = el('ul', 'wb-problem-list');
        problems.append(problemList);
        const output = el('div', 'wb-output');
        output.dataset.wb = 'output';
        const panels = { console: pane, problems, output };
        for (const name of TABS) {
            panels[name].id = uid + '-panel-' + name;
            panels[name].setAttribute('role', 'tabpanel');
            panels[name].setAttribute('aria-labelledby', uid + '-tab-' + name);
        }
        host.replaceChildren(bar, pane, problems, output);

        function nearBottom() {
            return pane.scrollHeight - pane.scrollTop - pane.clientHeight < 24;
        }

        function appendStdout(text) {
            if (text == null || text === '') return;
            const stick = nearBottom();
            outText.data = trimFront(outText.data + String(text), MAX_CHARS);
            if (stick) pane.scrollTop = pane.scrollHeight;
        }

        function clear() {
            outText.data = '';
            exitLine.replaceChildren();
            exitLine.hidden = true;
            exitLine.dataset.status = '';
        }

        function setStatus(state, info) {
            const name = String(state || 'idle');
            status.dataset.state = name;
            status.textContent = t('wasbas.run.' + name, info || {});
        }

        // helpButton is the "?" beside a problem row or on the runtime error line, never inside the row button; the
        // click handler passes its anchor to onHelp.
        function helpButton(anchor, label) {
            const button = el('button', 'wb-help', '?');
            button.type = 'button';
            button.dataset.wb = 'help';
            button.dataset.anchor = anchor;
            button.title = label;
            button.setAttribute('aria-label', label);
            return button;
        }

        function showProblems(diagnostics) {
            const list = Array.isArray(diagnostics) ? diagnostics.filter(Boolean) : [];
            problems.dataset.count = String(list.length);
            badge.textContent = String(list.length);
            badge.hidden = list.length === 0;
            if (!list.length) {
                problemList.replaceChildren(el('li', 'wb-problems-empty', t('wasbas.console.no_problems')));
                return;
            }
            problemList.replaceChildren(...list.map(d => {
                const start = (d.range && d.range.start) || {};
                const line = Math.max(0, Number(start.line) || 0);
                const col = Math.max(0, Number(start.col) || 0);
                const severity = SEVERITIES.includes(d.severity) ? d.severity : 'error';
                const file = String(d.file || '');
                const button = el('button', 'wb-problem');
                button.type = 'button';
                Object.assign(button.dataset, { wb: 'problem', code: String(d.code || ''), file, line: String(line), col: String(col), severity });
                const dot = el('span', 'wb-sev');
                dot.dataset.severity = severity;
                dot.setAttribute('role', 'img');
                dot.setAttribute('aria-label', t('wasbas.console.severity_' + severity));
                dot.title = dot.getAttribute('aria-label');
                button.append(dot, el('span', 'wb-problem-code', d.code || ''), el('span', 'wb-problem-msg', diagMessage(t, d)), el('span', 'wb-problem-loc', locationText(file, line, col)));
                const item = el('li', 'wb-problem-item');
                item.append(button);
                const code = String(d.code || '');
                if (onHelp && /^WB\d+$/i.test(code)) item.append(helpButton('wb-' + code.slice(2), t('wasbas.console.help_code', { code: code.toUpperCase() })));
                return item;
            }));
        }

        function listText(items) {
            return Array.isArray(items) && items.length ? items.join(', ') : t('wasbas.console.none');
        }

        function showBuild(info) {
            const lines = [];
            if (!info) lines.push([t('wasbas.console.no_build'), '']);
            else if (info.ok) {
                const sizes = info.sizes || {};
                const size = n => String(Math.max(0, Number(n) || 0));
                const profile = PROFILES.includes(info.profile) ? t('wasbas.toolbar.profile_' + info.profile) : String(info.profile || '');
                lines.push([t('wasbas.console.build_ok', { entry: info.entry || '', profile, total: size(sizes.total) }), 'ok']);
                lines.push([t('wasbas.console.build_sizes', { code: size(sizes.code), data: size(sizes.data) }), '']);
                lines.push([t('wasbas.console.build_modules', { list: listText(info.modules) }), '']);
                lines.push([t('wasbas.console.build_imports', { list: listText(info.imports) }), '']);
            } else lines.push([t('wasbas.run.build_failed', { count: errorCount(info.diagnostics) }), 'error']);
            output.replaceChildren(...lines.map(([text, kind]) => {
                const line = el('p', 'wb-output-line', text);
                if (kind) line.dataset.kind = kind;
                return line;
            }));
        }

        function showExit(info) {
            const exit = exitInfo(t, info);
            const stick = nearBottom();
            exitLine.dataset.status = exit.status;
            exitLine.replaceChildren(el('span', 'wb-console-exit-text', exit.text));
            const threads = info && Number(info.threads) > 0 ? Math.floor(Number(info.threads)) : 0;
            if (threads > 0) exitLine.append(el('span', 'wb-console-exit-threads', t('wasbas.run.threads_stopped', { count: threads })));
            if (exit.jump) {
                const jump = el('button', 'wb-link', t('wasbas.console.jump', { line: exit.jump.line }));
                jump.type = 'button';
                Object.assign(jump.dataset, { wb: 'console-jump', file: exit.jump.file, line: String(exit.jump.line), col: String(exit.jump.col) });
                exitLine.append(jump);
            }
            const number = !(info && info.message) && exit.status === 'error' && info.error ? Number(info.error.number) || 0 : 0;
            if (onHelp && number > 0) exitLine.append(helpButton('rt-' + number, t('wasbas.console.help_runtime', { number })));
            exitLine.hidden = false;
            if (exit.status === 'build_failed') {
                if (info && Array.isArray(info.diagnostics)) showProblems(info.diagnostics);
                selectTab('problems');
            }
            setStatus('idle');
            if (stick) pane.scrollTop = pane.scrollHeight;
        }

        function selectTab(name) {
            const chosen = TABS.includes(name) ? name : 'console';
            for (const tab of TABS) {
                const on = tab === chosen;
                tabs[tab].setAttribute('aria-selected', on ? 'true' : 'false');
                tabs[tab].tabIndex = on ? 0 : -1;
                panels[tab].hidden = !on;
            }
            host.dataset.tab = chosen;
        }

        host.addEventListener('click', event => {
            const target = event.target instanceof Element ? event.target.closest('[data-wb="console-tab"], [data-wb="console-clear"], [data-wb="problem"], [data-wb="console-jump"], [data-wb="help"]') : null;
            if (!target || !host.contains(target)) return;
            const kind = target.dataset.wb;
            if (kind === 'console-tab') selectTab(target.dataset.tab);
            else if (kind === 'console-clear') clear();
            else if (kind === 'help') {
                if (onHelp) onHelp(target.dataset.anchor || '');
            }
            else onJump({ file: target.dataset.file || '', line: Number(target.dataset.line) || 0, col: Number(target.dataset.col) || 0 });
        }, { signal });

        tablist.addEventListener('keydown', event => {
            const at = TABS.indexOf(host.dataset.tab);
            let next = -1;
            if (event.key === 'ArrowRight') next = (at + 1) % TABS.length;
            else if (event.key === 'ArrowLeft') next = (at + TABS.length - 1) % TABS.length;
            else if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = TABS.length - 1;
            if (next < 0) return;
            event.preventDefault();
            selectTab(TABS[next]);
            tabs[TABS[next]].focus();
        }, { signal });

        function dispose() {
            controller.abort();
            host.replaceChildren();
            host.classList.remove('wb-console');
            delete host.dataset.tab;
        }

        selectTab('console');
        setStatus('idle');
        showProblems([]);
        showBuild(null);
        return { appendStdout, clear, setStatus, showProblems, showBuild, showExit, selectTab, dispose };
    }

    IDE.createConsole = createConsole;
    IDE.consoleUtil = { fill, trimFront, diagMessage, locationText, errorCount, runtimeMessage, exitInfo };
})();
