    // Aura: what goes along with a message. A chip above the field stands for each thing, and a click shows the very text that
    // goes out. The open file, the selection and its problems come along by themselves and can be taken out; the rest is added in
    // the menu behind the plus, with "@" (aura-mention.js) or by another part of the studio through askAura().
    //
    //   collectAura({ attachments })   everything of this moment: { context, chips, names, source }
    //
    // Text that holds credentials never leaves the page: Aura hears that there is such a file and nothing else.

    const AURA_CONTEXT = window.CodeStudioAuraContextModel;
    const AURA_KINDS = ['file', 'range', 'symbol', 'problem', 'diff', 'output'];
    const AURA_CHIPS = {
        file: { icon: 'file' }, selection: { icon: 'snippet' }, range: { icon: 'snippet' }, symbol: { icon: 'symbol' }, problem: { icon: 'warning' }, problems: { icon: 'warning' }, diff: { icon: 'diff' }, output: { icon: 'terminal' }, names: { icon: 'files' }
    };
    const AURA_CHIP_REST_MS = 400;
    const AURA_NEW_FILES = 20; // files that Git does not know yet, each needs a request

    // 'local' or the id of a saved folder on another computer.
    function agentWorkspaceId() {
        const id = state && state.workspaceId;
        return typeof id === 'string' && id ? id : 'local';
    }

    /* ---- What comes along by itself ---- */

    // leftOut: { file: path, selection: 'path:from:to', problems: path, names: 'all' }, what the user has taken out. It holds for this
    // very thing, and for the names of the open files until they are put back.
    // covered: the selected lines are among the attachments already, as with the tasks of the bar at the selection.
    function auraOwnParts(attachments) {
        const tab = activeTab();
        const { leftOut } = state.aura;
        if (!isSourceTab(tab) || leftOut.file === tab.path) return { tab: null, selection: null, covered: false, problems: [] };
        const selection = auraSelection(tab);
        const problems = leftOut.problems === tab.path ? [] : auraProblems(tab, selection);
        const covered = !!selection && attachments.some(({ kind, path, from, to, text }) => kind === 'range' && text && path === tab.path && from <= selection.line && to >= selection.last);
        return { tab, selection: covered || (selection && leftOut.selection === selection.key) ? null : selection, covered, problems };
    }

    // The other files that are open: Aura looks there first. Of one with login data not even the name goes.
    function auraOpenNames() {
        const active = activeTab();
        return state.aura.leftOut.names ? [] : state.openTabs.filter(tab => tab !== active && isSourceTab(tab) && !SENSITIVE_MODEL.isSensitivePath(tab.path)).map(tab => tab.path);
    }

    function auraNamesText(names) {
        return names.length === 1 ? tr('codeStudio.auraNamesOne', 'Name of one more open file') : tr('codeStudio.auraNames', 'Names of the open files ({{count}})', { count: formatNumber(names.length) });
    }

    function auraSelection(tab) {
        const { text, from, to } = codeStudioSelection();
        const view = text ? focusedEditorView(tab) : null;
        const doc = view && view.state && view.state.doc;
        if (!text || !text.trim()) return null;
        const place = { text, key: `${tab.path}:${from}:${to}`, line: 0, last: 0, whole: false };
        if (!doc) return place;
        const first = doc.lineAt(from);
        const last = doc.lineAt(to);
        // A selection that ends at the start of a line does not hold that line.
        return { ...place, line: first.number, last: last.from === to && last.number > first.number ? last.number - 1 : last.number, whole: first.from === from };
    }

    // Those in the selection, without one those of the whole file. A hint is not worth the attention of anybody here.
    function auraProblems(tab, selection) {
        return problemsForFile(tab.path).filter(({ severity, line }) => (severity === 'error' || severity === 'warning') && (!selection || !selection.line || (line >= selection.line && line <= selection.last)));
    }

    function auraLines(from, to) {
        return from === to || !to ? tr('codeStudio.agentLine', 'Line {{line}}', { line: from }) : tr('codeStudio.agentLines', 'Lines {{from}} to {{to}}', { from, to });
    }

    function auraProblemCount(problems) {
        const errors = problems.filter(problem => problem.severity === 'error').length;
        const count = errors || problems.length;
        return errors ? (count === 1 ? tr('codeStudio.auraOneError', '1 error') : tr('codeStudio.auraErrors', '{{count}} errors', { count }))
            : count === 1 ? tr('codeStudio.auraOneWarning', '1 warning') : tr('codeStudio.auraWarnings', '{{count}} warnings', { count });
    }

    /* ---- Everything of this moment ---- */

    // The attachments of the field. One with a mention belongs to its word in the text.
    function auraFieldAttachments() {
        return state.aura.attachments.filter(item => !item.loading && (!item.mention || AURA_CONTEXT.hasMention(state.aura.draft, item.mention)));
    }

    // A file of the list is read by Aura herself, except for what is not on disk yet.
    function auraLiveText(item) {
        if (item.kind !== 'file' || item.text) return item;
        const tab = textTabOf(item.path);
        return tab && tab.modified ? { ...item, text: editorValue(tab), unsaved: true } : item;
    }

    // context: for the server, see its codeStudioChatContext. chips: [{ key, state, text, sent }], what each of them sends. names:
    // the same in words, for the message in the log. source: the text that code of the answer may take the place of.
    function collectAura({ attachments = [] } = {}) {
        const { tab, selection, covered, problems } = auraOwnParts(attachments);
        const { ROOM } = AURA_CONTEXT;
        const content = tab ? editorValue(tab) : '';
        // Both are left out together: one of them alone can show too little of a key.
        const secret = !!tab && [content, selection ? selection.text : ''].some(text => holdsCredentials(tab.path, text));
        const only = !!selection || covered; // the lines, not the whole file
        const fileText = tab && !only && !secret ? AURA_CONTEXT.firstBytes(content, ROOM.file) : '';
        const selected = selection && !secret ? AURA_CONTEXT.firstBytes(selection.text, ROOM.selection) : '';
        const names = auraOpenNames();
        const cursor = tab ? codeStudioCursor() : { line: 0, column: 0 };
        const own = problems.length ? [{ kind: 'problem', path: tab.path, from: selection ? selection.line : 0, to: selection ? selection.last : 0, label: auraProblemCount(problems), text: AURA_CONTEXT.problemText(problems), chip: 'problems' }] : [];
        const list = AURA_CONTEXT.prepare([...own, ...attachments.map(auraLiveText)], holdsCredentials);
        const chips = [
            ...(tab ? [{ key: 'file', text: fileText, state: secret ? 'secret' : fileText.length < content.length && !only ? 'cut' : '' }] : []),
            ...(selection ? [{ key: 'selection', text: selected, state: secret ? 'secret' : selected.length < selection.text.length ? 'cut' : '' }] : []),
            ...(names.length ? [{ key: 'names', text: names.join('\n'), state: '' }] : []),
            ...list.map(({ item, state: mark, sent }) => ({ key: item.chip || auraItemKey(item), text: sent && sent.text || '', state: mark, sent }))
        ];
        // What Aura has seen only a part of cannot be replaced by her answer.
        const range = attachments.find(item => item.kind === 'range' && item.text && item.path);
        const place = secret ? null : selection ? selected === selection.text && { path: tab.path, text: selection.text, lineStart: selection.whole, line: selection.line }
            : range ? list.some(entry => entry.item === range && !entry.state) && { path: range.path, text: range.text, lineStart: true, line: Number(range.from) || 0 }
                : tab && fileText === content && { path: tab.path, text: content, lineStart: true, line: 1, file: true };
        return {
            chips, names: auraChipItems(attachments).map(item => item.text), source: place || null,
            context: {
                source: 'code-studio', workspace_id: agentWorkspaceId(),
                current_file: tab ? tab.path : '', current_language: tab ? tab.language : '', current_content: fileText,
                cursor_line: cursor.line, cursor_column: cursor.column, selected_text: selected,
                open_files: [...(tab && !SENSITIVE_MODEL.isSensitivePath(tab.path) ? [tab.path] : []), ...names],
                ...(list.some(item => item.sent) && { attachments: list.filter(item => item.sent).map(item => item.sent) })
            }
        };
    }

    function auraItemKey({ kind, path = '', from = 0, to = 0, label = '' }) { return [kind, path, from, to, label].join('|'); }

    /* ---- The chips ---- */

    // { key, icon | badge, text, title, state, item }. Drawn with every move of the cursor, so nothing here reads a whole text;
    // whether something is too long or holds a key is looked at in a pause, see markAuraChips().
    function auraChipItems(attachments = auraFieldAttachments()) {
        const { tab, selection, problems } = auraOwnParts(attachments);
        const items = [];
        if (tab) items.push({ key: 'file', badge: tab.path, text: baseName(tab.path), title: tab.path, secret: SENSITIVE_MODEL.isSensitivePath(tab.path) });
        if (selection) items.push({ key: 'selection', text: selection.line ? auraLines(selection.line, selection.last) : tr('codeStudio.auraSelection', 'Selection'), title: tr('codeStudio.auraOnlySelection', 'Only the selected lines go along.') });
        if (problems.length) items.push({ key: 'problems', text: auraProblemCount(problems), tone: problems.some(problem => problem.severity === 'error') ? 'danger' : 'warning' });
        const names = auraOpenNames();
        if (names.length) items.push({ key: 'names', text: auraNamesText(names), title: names.map(searchResultLabel).join('\n') });
        attachments.forEach(item => items.push({
            key: auraItemKey(item), icon: AURA_CHIPS[item.kind].icon, badge: item.kind === 'file' ? item.path : '', text: auraItemName(item), title: item.path || item.label || '', item,
            secret: item.secret || (!!item.path && SENSITIVE_MODEL.isSensitivePath(item.path))
        }));
        return items;
    }

    function auraItemName({ kind, path, from, to, label }) {
        if (label) return label;
        const name = path ? baseName(path) : '';
        return name && from ? `${name}, ${auraLines(from, to)}` : name || { diff: tr('codeStudio.changes', 'Changes'), output: tr('codeStudio.panelOutput', 'Output'), problem: tr('codeStudio.panelProblems', 'Problems') }[kind] || kind;
    }

    function renderAuraChips() {
        const panel = state && state.auraPanel;
        if (!panel) return;
        const waits = state.aura.attachments.filter(item => item.loading).map(item => ({ key: 'loading' + item.loading, loading: true, text: auraItemName(item), title: tr('codeStudio.loading', 'Loading…'), item }));
        const items = [...auraChipItems(), ...waits];
        panel.chips.hidden = !items.length;
        syncAuraParts(panel.chips, items, createAuraChip, updateAuraChip, ({ text }) => text);
        scheduleAuraMarks();
    }

    function createAuraChip({ key }) {
        const chip = document.createElement('span');
        chip.className = 'cs-chip';
        chip.dataset.chip = key.split('|')[0];
        const show = studioButton('cs-aura-chip-show', () => openAuraChip(chip));
        show.innerHTML = '<span class="cs-chip-badge"></span><span class="cs-row-label"></span><span class="cs-aura-chip-mark"></span>';
        setAttribute(show, 'aria-haspopup', 'dialog');
        const out = studioButton('cs-aura-chip-out', () => takeAuraChipOut(chip));
        setIcon(out, 'close', 11);
        chip.append(show, out);
        return chip;
    }

    function updateAuraChip(chip, item) {
        chip.auraItem = item;
        const [show, out] = chip.children;
        const [badge, label, mark] = show.children;
        const state = item.secret ? 'secret' : chip.dataset.sends || '';
        const sign = item.loading ? 'loading' : state === 'secret' ? 'lock' : item.badge ? 'path:' + item.badge : item.icon || AURA_CHIPS[item.key].icon;
        if (badge.dataset.sign !== sign) {
            badge.dataset.sign = sign;
            badge.innerHTML = sign === 'loading' ? '<span class="cs-loader"></span>' : sign.startsWith('path:') ? fileBadge(item.badge) : csIcon(sign, 13);
        }
        const words = auraChipMark(state);
        setText(label, item.text);
        setText(mark, ['cut', 'name', 'out'].includes(state) ? words : '');
        setAttribute(chip, 'data-cs-tone', state === 'out' ? 'warning' : item.tone || null);
        setAttribute(show, 'title', [item.title || item.text, words].filter(Boolean).join('\n'));
        setAttribute(show, 'aria-label', [item.text, words].filter(Boolean).join(', '));
        show.disabled = !!item.loading;
        const take = tr('codeStudio.auraLeaveOut', 'Leave {{name}} out', { name: item.text });
        setAttribute(out, 'title', take);
        setAttribute(out, 'aria-label', take);
    }

    function auraChipMark(mark) {
        return {
            secret: tr('codeStudio.auraNotSent', 'its content is not sent'), cut: tr('codeStudio.auraCut', 'shortened'), name: tr('codeStudio.auraNameOnly', 'only the name'), out: tr('codeStudio.auraNoRoom', 'no longer fits')
        }[mark] || '';
    }

    // Reads the texts once the typing rests, and marks what does not go along whole.
    function scheduleAuraMarks() {
        const panel = state.auraPanel;
        clearTimeout(panel.markTimer);
        panel.markTimer = setTimeout(bind(() => {
            if (!viewIsVisible('aura')) return;
            if (typeof requestIdleCallback === 'function') requestIdleCallback(bind(markAuraChips), { timeout: AURA_CHIP_REST_MS });
            else markAuraChips();
        }), AURA_CHIP_REST_MS);
    }

    function markAuraChips() {
        if (!state.auraPanel) return;
        const marks = new Map(collectAura({ attachments: auraFieldAttachments() }).chips.map(chip => [chip.key, chip.state]));
        Array.from(state.auraPanel.chips.children).forEach(chip => {
            const mark = marks.get(chip.dataset.key) || '';
            if (chip.auraPlain !== undefined || (chip.dataset.sends || '') === mark) return;
            chip.dataset.sends = mark;
            updateAuraChip(chip, chip.auraItem);
        });
    }

    // The very text, as it would go out now.
    function openAuraChip(chip) {
        const { key, text, item, badge } = chip.auraItem;
        const { chips } = collectAura({ attachments: auraFieldAttachments() });
        const sent = chips.find(entry => entry.key === key);
        if (!sent) return;
        const notes = [];
        if (sent.state === 'secret') notes.push(tr('codeStudio.auraSecret', 'This looks like login data. Its content is not sent, Aura only hears that the file is there.'));
        else if (sent.state === 'cut') notes.push(tr('codeStudio.auraCutText', 'There is room for the part below. Aura can read the rest herself.'));
        else if (sent.state === 'name') notes.push(tr('codeStudio.auraNameText', 'A message has room for 64 KB. Only the name of this goes along.'));
        else if (sent.state === 'out') notes.push(tr('codeStudio.auraOutText', 'The message is full. Nothing of this goes along.'));
        else if (key === 'file' && !sent.text && editorValue(activeTab())) notes.push(tr('codeStudio.auraNameSelection', 'Only the name goes along, because you have selected something in it.'));
        else if (!sent.text) notes.push(item && item.kind === 'file' ? tr('codeStudio.auraReadsHerself', 'The path goes along. Aura reads the file herself.') : tr('codeStudio.auraNoText', 'Only the name goes along.'));
        if (item && item.left && item.left.length) notes.push(tr('codeStudio.auraLeftOut', 'Not in it: {{files}}', { files: signNames(item.left.map(auraLeftName)) }));
        if (key === 'names') notes.push(tr('codeStudio.auraNamesText', 'Only where they are, nothing of what is in them. Names of files with login data are not among them.'));
        openPopover(chip, body => {
            const head = document.createElement('div');
            head.className = 'cs-popover-head';
            head.innerHTML = `<span class="cs-chip-badge">${badge ? fileBadge(badge) : csIcon(AURA_CHIPS[item ? item.kind : key].icon, 15)}</span><span class="cs-row-label"></span>`;
            setText(head.lastElementChild, sent.sent && sent.sent.path && !badge ? `${text} (${baseName(sent.sent.path)})` : text);
            body.append(head);
            notes.forEach(note => body.append(Object.assign(document.createElement('p'), { className: 'cs-aura-chip-note', textContent: signText(note) })));
            if (sent.text) {
                const pre = document.createElement('pre');
                pre.className = 'cs-popover-scroll cs-aura-chip-text';
                pre.tabIndex = 0;
                pre.dataset.autofocus = '';
                setSignText(pre, sent.text);
                const foot = document.createElement('div');
                foot.className = 'cs-popover-foot';
                foot.textContent = formatBytes(AURA_CONTEXT.byteLength(sent.text));
                body.append(pre, foot);
            }
        }, { placement: 'top-start', label: tr('codeStudio.auraSends', 'This goes along: {{name}}', { name: text }), title: text, className: 'cs-aura-chip-popover', sheet: true });
    }

    function auraLeftName(path) {
        const name = baseName(path.replace(/\/$/, ''));
        return SENSITIVE_MODEL.isSensitivePath(path) ? tr('codeStudio.auraLeftSecret', '{{file}} (login data)', { file: name }) : name;
    }

    function takeAuraChipOut(chip) {
        const { key, item } = chip.auraItem;
        const { aura } = state;
        const next = chip.nextElementSibling || chip.previousElementSibling;
        if (item) dropAuraAttachment(item);
        else {
            const tab = activeTab();
            const { selection } = auraOwnParts([]);
            aura.leftOut = { ...aura.leftOut, [key]: key === 'names' ? 'all' : key === 'selection' ? selection && selection.key : tab && tab.path };
        }
        renderAgentContext();
        if (next && next.isConnected) next.lastElementChild.focus({ preventScroll: true });
        else focusAgentInput();
    }

    /* ---- Adding ---- */

    function addAuraAttachment(item) {
        if (!item || !AURA_KINDS.includes(item.kind)) return;
        const { aura } = state;
        const key = auraItemKey(item);
        aura.attachments = [...aura.attachments.filter(other => auraItemKey(other) !== key), item];
        followAuraDraft();
        renderAuraChips();
    }

    // The word that stands for it goes from the text as well.
    function dropAuraAttachment(item) {
        const { aura } = state;
        aura.attachments = aura.attachments.filter(other => other !== item);
        const at = item.mention ? aura.draft.indexOf(item.mention) : -1;
        if (at >= 0) setAuraDraft(aura.draft.slice(0, at) + aura.draft.slice(at + item.mention.length).replace(/^ /, ''));
        followAuraDraft();
    }

    // Behind the plus: what comes along by itself can be switched, everything else is added once.
    function auraPlusItems() {
        const tab = activeTab();
        const { aura } = state;
        const { leftOut } = aura;
        const source = isSourceTab(tab);
        const selection = source ? auraSelection(tab) : null;
        const problems = source ? auraProblems(tab, selection) : [];
        const session = activeTerminalSession();
        const marked = session && session.term ? session.term.getSelection() : '';
        const own = (key, label, detail, value, there) => ({
            type: 'checkbox', id: 'along-' + key, label, detail, hidden: !there, checked: there && leftOut.file !== tab.path && leftOut[key] !== value, keepOpen: true,
            run() {
                const on = leftOut.file !== tab.path && leftOut[key] !== value;
                aura.leftOut = { ...aura.leftOut, ...(!on && { file: '' }), [key]: on ? value : '' };
                renderAgentContext();
            }
        });
        const all = (state.problems || []).filter(problem => problem.severity === 'error' || problem.severity === 'warning');
        const tasks = AURA_TASKS.filter(id => auraTaskFits(id));
        return [
            { header: tr('codeStudio.auraAdd', 'Send something along') },
            own('file', tr('codeStudio.auraOpenFile', 'The open file'), source ? baseName(tab.path) : '', source && tab.path, source),
            own('selection', tr('codeStudio.auraSelection', 'Selection'), selection && selection.line ? auraLines(selection.line, selection.last) : '', selection && selection.key, !!selection),
            own('problems', tr('codeStudio.auraFileProblems', 'Problems of this file'), formatNumber(problems.length), source && tab.path, problems.length > 0),
            {
                type: 'checkbox', id: 'along-names', label: tr('codeStudio.auraNamesItem', 'Names of the open files'), checked: !leftOut.names, keepOpen: true, hidden: state.openTabs.filter(isSourceTab).length < 2,
                run() {
                    aura.leftOut = { ...aura.leftOut, names: aura.leftOut.names ? '' : 'all' };
                    renderAgentContext();
                }
            },
            { id: 'add-file', label: tr('codeStudio.auraAddFile', 'File or symbol…'), icon: 'mention', shortcut: '@', run: startAuraMention },
            {
                id: 'add-problems', label: tr('codeStudio.auraAddProblems', 'All problems'), icon: 'warning', detail: all.length ? formatNumber(all.length) : '', disabled: !all.length, reason: tr('codeStudio.problemsNone', 'No problems found'),
                run: () => addAuraAttachment({ kind: 'problem', path: '', label: `${tr('codeStudio.auraAddProblems', 'All problems')} (${formatNumber(all.length)})`, text: AURA_CONTEXT.problemText(all) })
            },
            { id: 'add-diff', label: tr('codeStudio.auraAddDiff', 'Changes in Git'), icon: 'diff', disabled: !state.gitIsRepo || !(state.gitChanges || []).length, reason: gitWhy(() => (state.gitIsRepo ? tr('codeStudio.auraNoChanges', 'Nothing is changed') : tr('codeStudio.gitStillReading', 'The repository is still being read')))(), run: addAuraDiff },
            { id: 'add-selected-output', label: tr('codeStudio.auraAddMarked', 'Selection in the terminal'), icon: 'snippet', hidden: !marked.trim(), run: () => addAuraOutput(session, marked, true) },
            {
                id: 'add-output', label: tr('codeStudio.auraAddOutput', 'Last {{count}} lines of the terminal', { count: AURA_CONTEXT.OUTPUT_LINES }), icon: 'terminal', disabled: !session || !session.term, reason: tr('codeStudio.auraNoTerminal', 'No terminal is open'),
                run: () => addAuraOutput(session, auraTerminalLines(session.term))
            },
            ...(tasks.length ? [{ type: 'separator' }, { header: tr('codeStudio.auraTasks', 'Tasks') }, ...commandMenu(tasks)] : [])
        ];
    }

    function addAuraOutput(session, text, marked = false) {
        const lines = AURA_CONTEXT.lastLines(text, marked ? Infinity : AURA_CONTEXT.OUTPUT_LINES);
        if (!lines.trim()) {
            flashStatus(tr('codeStudio.auraEmptyTerminal', 'The terminal is empty'));
            return;
        }
        const count = lines.split('\n').length;
        const label = `${terminalName(session)}, ${count === 1 ? tr('codeStudio.auraOneLine', '1 line') : tr('codeStudio.auraLineCount', '{{count}} lines', { count: formatNumber(count) })}`;
        addAuraAttachment({ kind: 'output', path: '', label, text: lines });
    }

    // The lines as the program wrote them: the terminal breaks long ones.
    function auraTerminalLines(term) {
        const { active } = term.buffer;
        const lines = [];
        for (let index = active.baseY + active.cursorY; index >= 0 && lines.length <= AURA_CONTEXT.OUTPUT_LINES; index -= 1) {
            let text = active.getLine(index).translateToString(true);
            while (index > 0 && active.getLine(index).isWrapped) text = active.getLine(index -= 1).translateToString() + text;
            if (lines.length || text.trim()) lines.unshift(text);
        }
        return lines.join('\n');
    }

    // Everything that differs from the last commit, staged or not. A new file is read by itself; of a new folder Git only says
    // that it is there.
    async function addAuraDiff() {
        const target = state;
        const { aura, gitRepository } = target;
        const fresh = (target.gitChanges || []).filter(change => GIT_MODEL.isUntracked(change)).map(change => change.path);
        const readable = fresh.filter(path => !path.endsWith('/') && !SENSITIVE_MODEL.isSensitivePath(path)).slice(0, AURA_NEW_FILES);
        const missing = fresh.filter(path => !readable.includes(path));
        const waits = { kind: 'diff', path: '', label: tr('codeStudio.changes', 'Changes'), loading: ++auraTurnIds };
        const ask = requestsOf(target);
        aura.attachments = [...aura.attachments, waits];
        renderAuraChips();
        let patch = '';
        let error = null;
        try {
            const parts = [];
            for (const [path, staged] of [['', true], ['', false], ...readable.map(name => [name, false])]) {
                parts.push(String((await ask(() => apiClient.gitDiff(path, staged, !!path, gitRepository))).diff || '').trimEnd());
            }
            patch = parts.filter(Boolean).join('\n') + '\n';
        } catch (err) { error = err; }
        if (!ask.here()) return;
        runWithInstance(target, () => {
            const wanted = aura.attachments.includes(waits); // It can be taken out while it is read.
            aura.attachments = aura.attachments.filter(item => item !== waits);
            const { text, left } = AURA_CONTEXT.cleanDiff(patch, holdsCredentials);
            if (error) showOperationError(error);
            else if (wanted && (text.trim() || left.length || missing.length)) addAuraAttachment({ kind: 'diff', path: '', label: waits.label, text, left: [...left, ...missing] });
            else if (wanted) flashStatus(tr('codeStudio.auraNoChanges', 'Nothing is changed'));
            renderAuraChips();
        });
    }

    /* ---- Drawing with the editor ---- */

    // Called with every move of the cursor.
    function renderAgentContext() {
        if (!state || !state.auraPanel || !viewIsVisible('aura')) return; // It catches up when it is shown.
        renderAuraChips();
        state.auraPanel.list.querySelectorAll('[data-code-insert]').forEach(button => { if (!button.closest('.is-growing')) updateAuraInsert(button); });
        updateQuickActions();
    }

    ['selection', 'editor-focus', 'layout', 'problems'].forEach(event => on(event, renderAgentContext)); // and renderTabs()
