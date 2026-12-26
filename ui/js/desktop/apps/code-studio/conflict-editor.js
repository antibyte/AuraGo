    // Merge conflicts, solved where they are: both sides coloured and named, a row of buttons above each conflict, and a bar
    // above the editor with what is left and the way out. Which lines belong to a conflict says conflict-model.js.
    //
    //   conflictsOf(view)                       the conflicts in an editor, [{ start, end, ours, theirs, ... }] in lines from zero
    //   goToConflict(1), goToConflict(-1)       around the end of the file
    //   resolveConflict(tab, view, block, keep)     'ours', 'theirs' or 'both', one step of undo
    //   finishConflict(tab, action)             'mark' saves the file and tells Git, 'delete' removes it
    //
    // The rows and colours are there for every file with complete marks, the bar only while Git waits for this file.

    const CONFLICTS = window.CodeStudioConflictModel;

    const conflictParts = onceForEditor(cm => {
        const { Decoration, EditorView, Facet, GutterMarker, RangeSet, StateEffect, StateField, WidgetType } = cm;
        const redraw = StateEffect.define();        // the names or what is allowed have changed
        const names = Facet.define({ combine: values => values[0] });
        const act = Facet.define({ combine: values => values[0] });
        class ConflictRow extends WidgetType {
            constructor(shown) {
                super();
                this.shown = shown;
                this.look = JSON.stringify(shown);
            }

            eq(other) {
                return other.look === this.look;
            }

            get estimatedHeight() {
                return 32;
            }

            toDOM(view) {
                return drawConflictRow(buildConflictRow((action, row) => view.state.facet(act)(action, view, row)), this.shown);
            }

            updateDOM(element) {
                drawConflictRow(element, this.shown);
                return true;
            }

            ignoreEvent() {
                return true;
            }
        }
        const line = {};
        const beside = {};
        ['ours', 'base', 'theirs'].forEach(side => {
            line[side] = Decoration.line({ class: `cs-conflict-line is-${side}` });
            beside[side] = new class extends GutterMarker { elementClass = `cs-conflict-line is-${side}`; }();
        });
        const markLine = (side, name) => Decoration.line({ class: `cs-conflict-line cs-conflict-mark is-${side}`, attributes: name ? { 'data-conflict-name': name } : {} });
        const none = { blocks: [], places: [], drawn: Decoration.none, beside: RangeSet.empty };

        // Without a changed mark the conflicts only move. Their lines are known by the places of the marks.
        const read = editorState => {
            const { doc } = editorState;
            const blocks = CONFLICTS.conflictBlocks(doc.iterLines());
            return blocks.length ? draw(editorState, blocks) : none;
        };
        const draw = (editorState, blocks) => {
            const { doc } = editorState;
            const drawn = [];
            const gutter = [];
            const writable = !editorState.readOnly;
            const start = number => doc.line(number + 1).from;
            blocks.forEach((block, index) => {
                const named = editorState.facet(names)(block);
                drawn.push(Decoration.widget({ widget: new ConflictRow({ ...named, index, total: blocks.length, writable }), block: true, side: -100 }).range(start(block.start)));
                const add = (number, side, decoration) => {
                    drawn.push(decoration.range(start(number)));
                    gutter.push(beside[side].range(start(number)));
                };
                add(block.start, 'ours', markLine('ours', named.oursLong));
                for (let number = block.ours.from; number < block.ours.to; number += 1) add(number, 'ours', line.ours);
                if (block.base) {
                    add(block.common, 'base', markLine('base', named.baseLong));
                    for (let number = block.base.from; number < block.base.to; number += 1) add(number, 'base', line.base);
                }
                drawn.push(markLine('middle', '').range(start(block.middle)));
                for (let number = block.theirs.from; number < block.theirs.to; number += 1) add(number, 'theirs', line.theirs);
                add(block.end, 'theirs', markLine('theirs', named.theirsLong));
            });
            const places = blocks.map(block => [block.start, block.common, block.middle, block.end].map(number => (number < 0 ? -1 : start(number))));
            return { blocks, places, drawn: Decoration.set(drawn, true), beside: RangeSet.of(gutter) };
        };
        const move = (value, transaction) => {
            const places = value.places.map(marks => marks.map(place => (place < 0 ? -1 : transaction.changes.mapPos(place, 1))));
            let lines = false;
            transaction.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
                lines = lines || inserted.lines > 1 || transaction.startState.doc.lineAt(fromA).to < toA;
            });
            if (!lines) return { blocks: value.blocks, places, drawn: value.drawn.map(transaction.changes), beside: value.beside.map(transaction.changes) };
            const numberAt = place => (place < 0 ? -1 : transaction.newDoc.lineAt(place).number - 1);
            return draw(transaction.state, value.blocks.map((block, index) => {
                const [start, common, middle, end] = places[index].map(numberAt);
                return {
                    ...block, start, common, middle, end,
                    ours: { ...block.ours, from: start + 1, to: common < 0 ? middle : common },
                    base: block.base && { ...block.base, from: common + 1, to: middle },
                    theirs: { ...block.theirs, from: middle + 1, to: end }
                };
            }));
        };
        const touchesMark = transaction => {
            const marked = (doc, from, to) => {
                const last = doc.lineAt(to).number;
                for (let number = doc.lineAt(from).number; number <= last; number += 1) if (CONFLICTS.looksLikeMark(doc.line(number).text)) return true;
                return false;
            };
            let touched = false;
            transaction.changes.iterChanges((fromA, toA, fromB, toB) => {
                touched = touched || marked(transaction.startState.doc, fromA, toA) || marked(transaction.newDoc, fromB, toB);
            });
            return touched;
        };
        const field = StateField.define({
            create: read,
            update(value, transaction) {
                if (transaction.docChanged) return touchesMark(transaction) ? read(transaction.state) : value.blocks.length ? move(value, transaction) : value;
                const other = value.blocks.length && (transaction.reconfigured || transaction.effects.some(effect => effect.is(redraw)));
                return other ? draw(transaction.state, value.blocks) : value;
            },
            provide: own => [EditorView.decorations.from(own, value => value.drawn), cm.gutterLineClass.from(own, value => value.beside)]
        });
        return { redraw, names, act, field };
    });

    registerEditorExtension('conflicts', {
        order: 4,
        create: (tab, cm) => {
            const parts = conflictParts(cm);
            return [
                parts.names.of(bind(block => conflictNames(block, tab))),
                parts.act.of(bind((action, view, index) => runConflictAction(tab, view, action, index))),
                parts.field,
                cm.EditorView.updateListener.of(bind(update => {
                    const before = update.startState.field(parts.field, false);
                    const now = update.state.field(parts.field, false);
                    if (before && now && (before.blocks !== now.blocks || update.startState.readOnly !== update.state.readOnly)) scheduleTabConflicts(tab);
                }))
            ];
        }
    });

    function conflictsOf(view) {
        const parts = conflictParts();
        const value = parts && view && view.state && view.state.doc && view.state.field(parts.field, false);
        return value ? value.blocks : [];
    }

    /* ---- Names ---- */

    // Git writes HEAD for the side that is here. During a rebase that is the new base, and the other side is the own commit. For a
    // stash it writes the two names below.
    function conflictNames({ ours, base, theirs }, tab) {
        const rebase = state.gitReview.operation === 'rebase' && !!tab.gitBase && tab.gitBase.conflicted;
        const name = side => CONFLICTS.refName(side.name);
        const stash = name(ours) === 'Updated upstream' && name(theirs) === 'Stashed changes';
        const own = stash || name(ours) === 'HEAD';
        const here = rebase && own ? tr('codeStudio.conflictNewBase', 'New base') : own && state.gitBranch ? state.gitBranch : stash ? '' : name(ours);
        const there = stash ? tr('codeStudio.conflictStash', 'Stash') : name(theirs);
        const long = (label, text) => (text ? `${label}: ${text}` : label);
        const oursLabel = tr('codeStudio.conflictOurs', 'Current version');
        const theirsLabel = tr('codeStudio.conflictTheirs', 'Incoming version');
        const alike = here === there;
        return {
            ours: here && !alike ? here : oursLabel, theirs: there && !alike ? there : theirsLabel,
            oursLong: long(oursLabel, here), theirsLong: long(theirsLabel, there),
            baseLong: base ? tr('codeStudio.conflictBase', 'Common version of before') : ''
        };
    }

    /* ---- The row above a conflict ---- */

    const CONFLICT_ACTIONS = ['ours', 'theirs', 'both', 'compare', 'next'];

    function buildConflictRow(run) {
        const row = document.createElement('div');
        row.className = 'cs-conflict-row';
        row.setAttribute('role', 'group');
        row.addEventListener('mousedown', event => event.preventDefault()); // The caret stays where it is.
        const title = document.createElement('span');
        title.className = 'cs-conflict-title';
        const lead = document.createElement('span');
        lead.className = 'cs-conflict-lead';
        row.append(title, lead);
        CONFLICT_ACTIONS.forEach(action => {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = action === 'next' ? 'cs-iconbtn is-small' : `cs-btn is-small${action === 'compare' ? ' is-ghost' : ''}`;
            button.dataset.conflictAction = action;
            button.innerHTML = action === 'next' ? csIcon('change-next', 15) : `<i class="cs-conflict-side is-${action}" aria-hidden="true"></i><span></span>`;
            button.addEventListener('click', () => run(action, Number(row.dataset.conflict)));
            row.append(button);
        });
        return row;
    }

    function drawConflictRow(row, { ours, theirs, index, total, writable }) {
        row.dataset.conflict = index;
        const title = total > 1 ? tr('codeStudio.conflictNumber', 'Conflict {{number}} of {{total}}', { number: formatNumber(index + 1), total: formatNumber(total) }) : tr('codeStudio.conflictOne', 'Conflict');
        row.firstChild.innerHTML = `${csIcon('conflict', 14)}<span>${signHTML(title)}</span>`;
        setAttribute(row, 'aria-label', title);
        setText(row.children[1], writable ? tr('codeStudio.conflictKeep', 'Keep:') : '');
        const looks = {
            ours: [ours, tr('codeStudio.conflictTakeHint', 'Keep only the lines of {{name}}', { name: ours }), writable],
            theirs: [theirs, tr('codeStudio.conflictTakeHint', 'Keep only the lines of {{name}}', { name: theirs }), writable],
            both: [tr('codeStudio.conflictBoth', 'Both'), tr('codeStudio.conflictBothHint', 'Keep the lines of both, {{ours}} first', { ours }), writable],
            compare: [tr('codeStudio.conflictCompare', 'Compare'), tr('codeStudio.conflictCompareHint', 'Shows both versions side by side'), true],
            next: ['', tr('codeStudio.conflictNext', 'Next conflict'), total > 1]
        };
        row.querySelectorAll('[data-conflict-action]').forEach(button => {
            const [text, hint, shown] = looks[button.dataset.conflictAction];
            button.hidden = !shown;
            setAttribute(button, 'title', hint);
            setAttribute(button, 'aria-label', text ? (button.dataset.conflictAction === 'compare' ? text : hint) : hint);
            if (text) setText(button.lastChild, text);
        });
        return row;
    }

    function runConflictAction(tab, view, action, index) {
        const block = conflictsOf(view)[index];
        if (!block) return;
        if (action === 'next') goToConflict(1, index, view);
        else if (action === 'compare') compareConflict(tab, view, block);
        else resolveConflict(tab, view, block, action);
    }

    function resolveConflict(tab, view, block, keep) {
        if (!canWrite() || !block) return false;
        const { doc } = view.state;
        const changes = CONFLICTS.conflictCuts(block, keep).map(([from, to]) => {
            const start = doc.line(from + 1).from;
            if (to < doc.lines) return { from: start, to: doc.line(to + 1).from };
            return { from: Math.max(0, start - 1), to: doc.length }; // Nothing comes behind: the line break in front goes.
        });
        if (!applyTabChanges(tab, changes, 'input.conflict')) return false;
        const { head } = view.state.selection.main;
        const start = Math.min(view.state.doc.length, changes[0].from);
        if (head < start || head > view.state.doc.length) view.dispatch({ selection: { anchor: start }, userEvent: 'select' });
        view.focus();
        const left = conflictsOf(view).length;
        sayInStudio(left ? conflictCountText(left) : tr('codeStudio.conflictNoneLeft', 'No conflicts left in this file'));
        return true;
    }

    function goToConflict(step, from = -1, view = null) {
        const tab = activeTab();
        const editor = view || (isSourceTab(tab) ? focusedEditorView(tab) : null);
        const blocks = conflictsOf(editor);
        if (!blocks.length) return false;
        const { doc, selection } = editor.state;
        const line = doc.lineAt(selection.main.head).number - 1;
        const here = from >= 0 ? from : blocks.findIndex(block => line >= block.start && line <= block.end);
        const next = blocks.findIndex(block => block.start > line);
        const at = here >= 0 ? here + step : step > 0 ? (next < 0 ? 0 : next) : (next < 0 ? blocks.length : next) - 1;
        const block = blocks[(at + blocks.length) % blocks.length];
        const first = doc.line(block.start + 1).from;
        editor.dispatch({
            selection: { anchor: doc.line(Math.min(block.start + 2, block.end + 1)).from }, userEvent: 'select',
            effects: editor.constructor.scrollIntoView(first, { y: 'start', yMargin: 72 })
        });
        editor.focus();
        // The row with the buttons stands above the first line, and in a narrow editor it is higher than the margin.
        requestAnimationFrame(() => {
            if (!editor.dom.isConnected || editor.state.doc !== doc) return;
            const top = Math.max(0, editor.lineBlockAt(first).top + editor.documentPadding.top - 8);
            if (editor.scrollDOM.scrollTop > top) editor.scrollDOM.scrollTop = top;
        });
        return true;
    }

    /* ---- The bar above the editor ---- */

    function conflictCountText(count) {
        return countedText('codeStudio.conflictsLeft', ['1 conflict left in this file', '1 conflict left in this file', '{{count}} conflicts left in this file'], count);
    }

    // What Git says about this file, and what is left to do in it. null when Git does not wait for it.
    function conflictStateOf(tab) {
        const base = tab.gitBase;
        const change = base && base.conflicted ? gitConflictAt(base.repository, base.file) : null;
        if (!change) return null;
        const kind = GIT_MODEL.conflictKind(change);
        return { kind, left: kind === 'both' ? conflictsOf(tab.view).length : 0 };
    }

    function gitConflictAt(repository, file) {
        return GIT_MODEL.changeGroups(gitChangesOf(repository)).conflicts.find(change => change.path === file) || null;
    }

    function scheduleTabConflicts(tab) {
        if (!tab.conflictFrame) tab.conflictFrame = requestAnimationFrame(bind(() => { if (state.openTabs.includes(tab)) showTabConflicts(tab); }));
    }

    function showTabConflicts(tab) {
        cancelAnimationFrame(tab.conflictFrame);
        tab.conflictFrame = 0;
        const parts = conflictParts();
        const views = editorViewsOf(tab);
        if (!parts || !views.length) return;
        const blocks = conflictsOf(views[0]);
        // The names come from Git, which may know more now.
        const named = blocks.length ? JSON.stringify([state.gitBranch, state.gitReview.operation, tab.gitBase && tab.gitBase.conflicted]) : '';
        if (tab.conflictNamed !== named && blocks.length) views.forEach(view => view.dispatch({ effects: parts.redraw.of(null) }));
        tab.conflictNamed = named;
        const marks = blocks.map(block => ({ line: block.start + 1, toLine: block.end + 1, tone: 'warning' }));
        const shown = editorMarks(views[0].state, 'conflict');
        if (marks.length !== shown.length || marks.some((mark, index) => mark.line !== shown[index].line || mark.toLine !== shown[index].toLine)) setEditorMarks(tab, 'conflict', marks);
        const facts = conflictStateOf(tab);
        views.forEach(view => {
            if (blocks.length) keepCodeRoom(view);
            drawConflictBar(tab, view, facts);
        });
    }

    function drawConflictBar(tab, view, facts) {
        const host = view.dom.parentElement;
        if (!host) return;
        let bar = host.querySelector(':scope > .cs-conflict-bar');
        if (!facts) {
            if (bar) bar.remove();
            return;
        }
        const { kind, left } = facts;
        const deleted = kind !== 'both';
        const text = kind === 'ours-deleted' ? tr('codeStudio.conflictOursDeleted', 'Deleted here, changed in the incoming version')
            : kind === 'theirs-deleted' ? tr('codeStudio.conflictTheirsDeleted', 'Changed here, deleted in the incoming version')
                : left ? conflictCountText(left) : tr('codeStudio.conflictNoneLeft', 'No conflicts left in this file');
        const writable = canWrite();
        const look = JSON.stringify([kind, left, writable, tab.gitBase.file]);
        if (bar && bar.dataset.look === look) return;
        const focused = bar && bar.contains(document.activeElement) && document.activeElement.dataset.conflictBar;
        const button = (action, icon, label, { primary, reason } = {}) => `<button type="button" class="cs-btn is-small${primary ? ' is-primary' : ''}" data-conflict-bar="${action}" aria-label="${esc(signName(label))}" title="${esc(signName(reason || label))}"${reason ? ' aria-disabled="true"' : ''}>${csIcon(icon, 14)}<span>${signHTML(label)}</span></button>`;
        const fresh = document.createElement('div');
        fresh.className = 'cs-conflict-bar';
        fresh.dataset.look = look;
        fresh.setAttribute('role', 'group');
        fresh.setAttribute('aria-label', tr('codeStudio.gitConflicts', 'Merge conflicts'));
        fresh.innerHTML = `<span class="cs-conflict-state" role="status" data-cs-tone="${left || deleted ? 'warning' : 'success'}">${csIcon(left || deleted ? 'conflict' : 'check', 15)}<span>${signHTML(text)}</span></span>
            <span class="cs-conflict-ways">${[
                left > 0 && button('previous', 'change-previous', tr('codeStudio.conflictPreviousShort', 'Previous')),
                left > 0 && button('next', 'change-next', tr('codeStudio.conflictNextShort', 'Next')),
                writable && deleted && button('delete', 'trash', tr('codeStudio.gitResolveDelete', 'Delete the file')),
                writable && deleted && button('mark', 'check', tr('codeStudio.conflictKeepFile', 'Keep the file'), { primary: true }),
                writable && !deleted && button('mark', 'check', tr('codeStudio.gitResolved', 'Mark as resolved'), { primary: !left, reason: left ? conflictCountText(left) : '' })
            ].filter(Boolean).join('')}</span>`;
        fresh.addEventListener('click', bind(event => {
            const chosen = event.target.closest('[data-conflict-bar]');
            if (!chosen || chosen.getAttribute('aria-disabled') === 'true') return;
            const action = chosen.dataset.conflictBar;
            if (action === 'next' || action === 'previous') goToConflict(action === 'next' ? 1 : -1, -1, view);
            else finishConflict(tab, action);
        }));
        if (bar) bar.replaceWith(fresh);
        else host.prepend(fresh);
        const again = focused && fresh.querySelector(`[data-conflict-bar="${focused}"]`);
        if (again) again.focus({ preventScroll: true });
    }

    /* ---- Telling Git ---- */

    async function finishConflict(tab, action) {
        const target = state;
        const review = target.gitReview;
        const here = sameWorkspace(target);
        const { repository, file } = tab.gitBase;
        if (action === 'mark' && tab.modified && !await saveTab(target, tab)) return false;
        if (!here() || !await whenGitIsFree(target, review)) return false;
        const clean = !tabHasLocalState(tab);
        return runWithInstance(target, () => withGitRepository(repository, async () => {
            const change = gitConflictAt(repository, file);
            if (!change) return false;
            const done = await resolveGitConflict(change, action);
            if (!done || !isLiveInstance(target)) return done;
            // Nothing is left to show of a file that was deleted here. Undo brings it back.
            if (action === 'delete' && clean && target.openTabs.includes(tab)) await runWithInstance(target, () => closeTab(target.openTabs.indexOf(tab), true));
            // After a deletion the notice with the way back is there.
            if (action === 'mark' && isLiveInstance(target)) runWithInstance(target, () => tellConflictsLeft(file));
            return done;
        }));
    }

    // Where it goes on: the next file with conflicts, or the end of the merge.
    function tellConflictsLeft(file) {
        const { conflicts } = gitChangeGroups();
        const text = tr('codeStudio.gitResolvedDone', 'Resolved: {{name}}', { name: baseName(file) });
        const next = conflicts.find(change => GIT_MODEL.conflictKind(change) !== 'both-deleted');
        if (next) {
            showNotice({
                tone: 'success', text, detail: countedText('codeStudio.conflictFilesLeft', ['1 file still has conflicts', '1 file still has conflicts', '{{count}} files still have conflicts'], conflicts.length),
                actions: [{ id: 'next', icon: 'conflict', label: tr('codeStudio.conflictNextFile', 'Next file'), run: () => openGitConflict(next) }]
            });
        } else if (!conflicts.length && state.gitReview.operation) {
            const { label, blocked } = gitCommitButton(gitCommitPlan(), false);
            showNotice({
                tone: 'success', text, detail: tr('codeStudio.gitNoConflict', 'There are no conflicts left.'),
                actions: [
                    !blocked && OPERATION.endsHere(state.gitReview.operation) && { id: 'continue', icon: 'continue', label, run: () => continueGitOperation() },
                    { id: 'git', icon: 'git', label: tr('codeStudio.conflictOpenGit', 'Open Git'), run: () => showView('git', { focus: true }) }
                ].filter(Boolean)
            });
        }
    }

    // The conflict at the caret, for commands.
    function chosenConflict() {
        const tab = activeTab();
        const view = isSourceTab(tab) ? focusedEditorView(tab) : null;
        const blocks = conflictsOf(view);
        if (!blocks.length) return null;
        const line = view.state.doc.lineAt(view.state.selection.main.head).number - 1;
        const block = blocks.find(item => line >= item.start && line <= item.end);
        return block ? { tab, view, block } : null;
    }

    on('editor-mount', ({ tab }) => showTabConflicts(tab));
    on('git-status', () => { state.openTabs.forEach(tab => { if (editorViewsOf(tab).length) showTabConflicts(tab); }); });
