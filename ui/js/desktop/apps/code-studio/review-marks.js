    // The findings of a review: where they are kept, how they stand at their lines, and the card that opens below such a line.
    // What Aura has found is an opinion in plain text. Nothing happens because of it until somebody presses a button.
    //
    //   auraReview()                     what the window knows about reviews of this workspace, see newAuraReview()
    //   takeReview(answer, asked)        a new result in place of the one before
    //   reviewChanged()                  something about it is another one now: draws the view, the heads and the buttons
    //   findingActions(finding)          "Fix", "Ask", "Hide", for the card, the rows and the menus
    //   openFinding(finding)             goes to its line and opens the card
    //
    // At the lines they are marks of the source "review" (editor-marks.js), which follow every edit. A file that nobody has open
    // may change without that: when it opens, review-model.js looks for the line again.

    const REVIEW_MODEL = window.CodeStudioReviewModel;

    // job      the request that runs, see askAboutGit(), or null
    // asked    { scope, repository, base, unsaved } of the last request
    // trouble  what it has failed with, see aiTrouble(), or null
    // result   null | { asked, time, findings, notes }: it stays until the next one is there
    function newAuraReview() { return { job: null, asked: null, trouble: null, result: null }; }

    function auraReview() {
        const { workspaceId } = state;
        const reviews = state.auraReviews = state.auraReviews || new Map();
        if (!reviews.has(workspaceId)) reviews.set(workspaceId, newAuraReview());
        return reviews.get(workspaceId);
    }

    const shownFindings = path => (auraReview().result ? auraReview().result.findings : []).filter(finding => !finding.hidden && (path === undefined || finding.path === path));

    let reviewCount = 0;

    function takeReview(answer, asked) {
        const unsaved = asked.unsaved ? tr('codeStudio.reviewUnsaved', 'Not saved yet, so Aura has read the text of before: {{names}}', { names: asked.unsaved }) : '';
        const findings = REVIEW_MODEL.readFindings(answer.findings, path => GIT_MODEL.workspacePath(asked.repository, path));
        reviewCount += 1;
        // A mark of the review before never stands for one of this.
        findings.forEach(finding => { finding.id = `${reviewCount}/${finding.id}`; });
        auraReview().result = { asked, time: Date.now(), notes: [...aiReadNotes(answer), unsaved].filter(Boolean), findings };
        closeFindingCard();
        placeAllFindings();
        reviewChanged();
    }

    function clearReview() {
        Object.assign(auraReview(), { result: null, trouble: null });
        closeFindingCard();
        placeAllFindings();
        reviewChanged();
    }

    function reviewChanged() {
        const offered = viewAvailable('review');
        if (state.reviewOffered !== offered) {
            state.reviewOffered = offered;
            renderLayout(); // The view comes or goes.
        }
        renderReview();
        drawReviewButtons();
        refreshHeads();
        state.openTabs.forEach(({ diff }) => { if (diff) diff.redraw(); });
    }

    on('workspace', () => reviewChanged());

    /* ---- At the lines ---- */

    const findingMark = ({ id, title }, { line, where }) => ({ line, tone: 'ai', id, title, edited: where === 'edited' });

    function placeAllFindings() {
        state.openTabs.forEach(tab => {
            if (tab.diff) showReviewInDiff(tab.diff);
            else placeFindings(tab);
        });
    }

    // Looks up where the findings of a file stand in its text. known: marks that have followed the text already, they are right.
    function placeFindings(tab, known = []) {
        const doc = tabDoc(tab);
        if (!doc) return;
        const findings = shownFindings(tab.path);
        const text = { lines: doc.lines, textOf: line => doc.line(line).text };
        findings.forEach(finding => {
            if (known.some(mark => mark.id === finding.id)) return;
            const place = REVIEW_MODEL.relocate(finding, text);
            // "Deleted" says more than "not found".
            if (place.where !== 'lost' || finding.where !== 'gone') Object.assign(finding, place);
        });
        setEditorMarks(tab, 'review', findings.filter(REVIEW_MODEL.stands).map(finding => findingMark(finding, finding)));
    }

    on('editor-mount', ({ tab }) => {
        const [view] = editorViewsOf(tab);
        const marks = editorMarks(view.state, 'review');
        if (marks.length || shownFindings(tab.path).length) {
            placeFindings(tab, marks);
            renderReview();
        }
        forgetFindingCard(tab);
    });

    on('editor-marks', ({ tab, source, marks }) => {
        if (source !== 'review') return;
        const places = new Map(marks.map(mark => [mark.id, mark]));
        shownFindings(tab.path).forEach(finding => {
            const mark = places.get(finding.id);
            if (mark) Object.assign(finding, { line: mark.line, where: mark.edited ? 'edited' : 'here' });
            else if (REVIEW_MODEL.stands(finding)) finding.where = 'gone';
        });
        renderReview();
        Promise.resolve().then(bind(syncFindingCard)); // The editor is in the middle of its update.
    });

    // How the lines look on disk now: that is what the file has when it opens again.
    function rememberFindingLines({ tab }) {
        const doc = tab && !tab.modified ? tabDoc(tab) : null;
        if (doc) shownFindings(tab.path).forEach(finding => { if (REVIEW_MODEL.stands(finding) && finding.line <= doc.lines) finding.savedText = REVIEW_MODEL.startOfLine(doc.line(finding.line).text); });
    }

    on('file-save', rememberFindingLines);
    on('file-disk', rememberFindingLines);

    // A comparison has got its editors (diff-editor.js). The one with the new text is diff.surface.editors.b, also in one column:
    // it keeps marks like the editor of a file. Its signs come from lineCell() in diff-gutter.js, a click on them from diff-view.js.
    function showReviewInDiff(diff) {
        const { surface, tab, kind, right } = diff;
        if (!surface) return;
        const view = surface.editors.b;
        const { doc } = view.state;
        const isFile = !['commit', 'versions'].includes(kind) && right && !right.missing && !(tab.right.type === 'checkpoint');
        const text = { lines: doc.lines, textOf: line => doc.line(line).text };
        const marks = (isFile ? shownFindings(tab.path) : []).map(finding => [finding, REVIEW_MODEL.relocate(finding, text)]).filter(([, place]) => REVIEW_MODEL.stands(place));
        setEditorMarks(view, 'review', marks.map(([finding, place]) => findingMark(finding, place)));
        // Nobody else knows yet where they stand in the file.
        if (tab.right.type !== 'file' || state.openTabs.some(other => !other.diff && other.path === tab.path && tabDoc(other))) return;
        marks.forEach(([finding, place]) => Object.assign(finding, place));
        renderReview();
    }

    registerGutterSign('review', {
        lane: 'signs', order: 60,
        sign: mark => ({ icon: 'spark', title: mark.edited ? `${mark.title}\n${findingWhere({ where: 'edited' })}` : mark.title }),
        press: ({ tab, view, line }) => {
            const { findingCard } = state;
            const open = findingCard && findingCard.view === view && findingCard.ids.some(id => MARKS.marksAt(editorMarks(view.state, 'review'), line).some(mark => mark.id === id));
            if (open) closeFindingCard();
            else showFindingCard(tab, view, line);
        },
        menu: ({ tab, line, mark, event }) => {
            const finding = shownFindings().find(({ id }) => id === mark.id);
            if (finding) openMenu(event, () => [...findingItems(finding), ...breakpointLineItems(tab, line)]);
        }
    });

    /* ---- What can be done with a finding ---- */

    function findingSeverity(severity) {
        return { high: tr('codeStudio.reviewHigh', 'High'), medium: tr('codeStudio.reviewMedium', 'Medium'), low: tr('codeStudio.reviewLow', 'Low') }[severity];
    }

    // What the reader has to know about the place, '' while the line is as Aura has read it.
    function findingWhere({ where }) {
        return { edited: tr('codeStudio.reviewEdited', 'The line has changed since then'), gone: tr('codeStudio.reviewGone', 'The line was deleted'), lost: tr('codeStudio.reviewLost', 'The place is not to be found any more') }[where] || '';
    }

    const findingText = ({ title, detail }) => [title, detail].filter(Boolean).join('\n');

    // While its file is closed nobody follows the line. The file opens first, and then the finding is mended where it stands now.
    function fixFinding(finding) {
        closeFindingCard();
        const problem = () => ({ file: finding.path, line: finding.line, endLine: finding.line, column: 1, severity: 'warning', source: 'Aura', message: findingText(finding) });
        return fixProblems([problem()], () => {
            if (REVIEW_MODEL.stands(finding)) return [problem()];
            flashStatus(findingWhere(finding), 5000);
            return [];
        });
    }

    // Aura gets the finding and the user writes the question. The line goes along only when it is known, see above.
    async function askAboutFinding(finding) {
        if (auraIsMissing('ask')) return;
        const target = state;
        const here = sameWorkspace(target);
        if (!state.openTabs.some(tab => !tab.diff && tab.path === finding.path && tabDoc(tab))) await openSearchResult(finding.path, finding.line, 1);
        if (here()) runWithInstance(target, () => giveFindingToAura(finding));
    }

    function giveFindingToAura(finding) {
        const lines = REVIEW_MODEL.stands(finding) ? { from: finding.line, to: finding.line } : {};
        askAura({ text: '', mode: 'ask', attachments: [{ kind: 'problem', path: finding.path, ...lines, label: FIX_MODEL.shorten(finding.title, 160), text: findingText(finding) }], send: false });
    }

    function hideFinding(finding) {
        finding.hidden = true;
        state.openTabs.forEach(tab => {
            if (tab.diff) showReviewInDiff(tab.diff);
            else if (tab.path === finding.path) editorViewsOf(tab).slice(0, 1).forEach(view => setEditorMarks(tab, 'review', editorMarks(view.state, 'review').filter(mark => mark.id !== finding.id)));
        });
        syncFindingCard();
        reviewChanged();
    }

    function showHiddenFindings() {
        const { result } = auraReview();
        const hidden = result.findings.filter(finding => finding.hidden);
        hidden.forEach(finding => { finding.hidden = false; });
        state.openTabs.forEach(tab => {
            if (tab.diff) showReviewInDiff(tab.diff);
            else if (hidden.some(finding => finding.path === tab.path)) placeFindings(tab, editorViewsOf(tab).slice(0, 1).flatMap(view => editorMarks(view.state, 'review')));
        });
        reviewChanged();
    }

    function findingActions(finding) {
        const fix = aiState('edit').reason || (REVIEW_MODEL.stands(finding) ? '' : findingWhere(finding));
        const ask = aiState('ask').reason;
        return [
            { id: 'fix', label: tr('codeStudio.reviewFix', 'Fix'), icon: 'ai-fix', disabled: !!fix, reason: fix, run: () => fixFinding(finding) },
            { id: 'ask', label: tr('codeStudio.reviewAskAura', 'Ask'), icon: 'ask', disabled: !!ask, reason: ask, run: () => askAboutFinding(finding) },
            { id: 'hide', label: tr('codeStudio.reviewHide', 'Hide'), icon: 'eye-off', disabled: false, reason: '', run: () => hideFinding(finding) }
        ];
    }

    function findingItems(finding) {
        return [...findingActions(finding), { type: 'separator' }, { label: tr('codeStudio.copyText', 'Copy text'), icon: 'copy', run: () => copyTextToClipboard(`${searchResultLabel(finding.path)}:${finding.line}: ${findingText(finding)}`) }];
    }

    // The file opens, and only then it is known whether the line is still there.
    async function openFinding(finding) {
        const target = state;
        const here = sameWorkspace(target);
        await openSearchResult(finding.path, finding.line, 1);
        if (!here()) return;
        runWithInstance(target, () => {
            const tab = activeTab();
            const view = isSourceTab(tab) && tab.path === finding.path ? focusedEditorView(tab) : null;
            if (!view || !view.state || !view.state.doc) return;
            if (!REVIEW_MODEL.stands(finding)) {
                flashStatus(findingWhere(finding), 5000);
                return;
            }
            if (view.state.doc.lineAt(view.state.selection.main.head).number !== finding.line) jumpToLine(finding.line, 1, false);
            showFindingCard(tab, view, finding.line);
        });
    }

    /* ---- The card ---- */

    // One element for all findings of a line. It stays the same while its texts change, and so does the focus in it.
    function drawFindingCard(card, findings, close) {
        syncChildren(card, findings.map(finding => ({ key: finding.id, finding })), ({ finding: { id } }) => {
            const section = document.createElement('section');
            const text = document.createElement('div');
            const actions = document.createElement('div');
            section.className = 'cs-finding';
            text.className = 'cs-finding-text';
            text.innerHTML = `<p class="cs-finding-title"><span class="cs-finding-severity"></span><strong></strong></p><p class="cs-finding-detail"></p><p class="cs-finding-where"></p>`;
            actions.className = 'cs-finding-actions';
            ['fix', 'ask', 'hide'].forEach(name => {
                const button = studioButton(`cs-btn is-small ${name === 'fix' ? 'is-ai' : name === 'hide' ? 'is-ghost' : ''}`.trim(), () => {
                    const finding = shownFindings().find(item => item.id === id);
                    const action = finding && findingActions(finding).find(item => item.id === name);
                    if (action && !action.disabled) action.run();
                });
                button.dataset.findingAction = name;
                actions.append(button);
            });
            const shut = studioButton('cs-iconbtn is-small cs-finding-close', close);
            shut.innerHTML = csIcon('close', 14);
            shut.title = tr('desktop.close', 'Close');
            shut.setAttribute('aria-label', shut.title);
            section.append(text, shut, actions);
            return section;
        }, (section, { finding }) => {
            const severity = findingSeverity(finding.severity);
            setAttribute(section, 'data-severity', finding.severity);
            setAttribute(section, 'aria-label', `${severity}: ${finding.title}`);
            setText(section.querySelector('.cs-finding-severity'), severity);
            setText(section.querySelector('strong'), finding.title);
            [['.cs-finding-detail', finding.detail], ['.cs-finding-where', findingWhere(finding)]].forEach(([selector, words]) => {
                const element = section.querySelector(selector);
                setText(element, words);
                element.hidden = !words;
            });
            findingActions(finding).forEach(({ id, label, disabled, reason }) => {
                const button = section.querySelector(`[data-finding-action="${id}"]`);
                setText(button, label);
                setAttribute(button, 'aria-disabled', disabled ? 'true' : null);
                setAttribute(button, 'title', reason || null);
            });
        });
        return card;
    }

    function newFindingCard(close) {
        const card = document.createElement('div');
        card.className = 'cs-finding-card';
        card.setAttribute('role', 'group');
        card.setAttribute('aria-label', tr('codeStudio.reviewTitle', 'Review'));
        card.addEventListener('keydown', event => {
            if (event.key !== 'Escape') return;
            event.preventDefault();
            event.stopPropagation();
            close();
        });
        return card;
    }

    const findingParts = onceForEditor(cm => {
        const { Decoration, EditorView, Facet, StateEffect, StateField, WidgetType } = cm;
        const set = StateEffect.define();
        const face = Facet.define(); // (element or null) => the card, made or drawn again inside the window of its tab
        class FindingWidget extends WidgetType {
            constructor(look) {
                super();
                this.look = look;
            }

            eq(other) {
                return other.look === this.look;
            }

            get estimatedHeight() {
                return 96;
            }

            toDOM(view) {
                return view.state.facet(face)[0](null);
            }

            updateDOM(element, view) {
                view.state.facet(face)[0](element);
                return true;
            }

            ignoreEvent() {
                return true;
            }
        }
        const none = { place: -1, look: '', drawn: Decoration.none };
        const draw = (place, look, doc) => {
            const { at, side } = rowBelow(doc.lineAt(place), doc, -200); // Behind the line it would cost the line break, see there.
            return { place, look, drawn: Decoration.set([Decoration.widget({ widget: new FindingWidget(look), block: true, side }).range(at)]) };
        };
        const field = StateField.define({
            create: () => none,
            update(value, transaction) {
                let next = value;
                if (transaction.docChanged && value !== none) next = draw(Math.min(transaction.changes.mapPos(value.place, -1), transaction.newDoc.length), value.look, transaction.newDoc);
                transaction.effects.forEach(effect => {
                    if (effect.is(set)) next = effect.value ? draw(Math.min(effect.value.place, transaction.newDoc.length), effect.value.look, transaction.newDoc) : none;
                });
                return next;
            },
            provide: own => EditorView.decorations.from(own, value => value.drawn)
        });
        return { set, face, field, none };
    });

    registerEditorExtension('finding-card', {
        order: 6,
        create: (_tab, cm) => [
            findingParts(cm).field,
            findingParts(cm).face.of(bind(element => {
                const room = element || document.createElement('div');
                if (!element) {
                    room.className = 'cs-finding-room';
                    room.append(newFindingCard(bind(closeFindingCard)));
                    // The caret stays where it is, and the text in the card can be selected.
                    room.addEventListener('mousedown', event => event.stopPropagation());
                }
                drawFindingCard(room.firstChild, cardFindings(), closeFindingCard);
                return room;
            })),
            cm.keymap.of([{ key: 'Escape', run: bind(view => (cm.completionStatus(view.state) || !state.findingCard || state.findingCard.view !== view ? false : closeFindingCard())) }])
        ]
    });

    // state.findingCard: null | { tab, view, ids }. One is open at a time in a window.
    const cardFindings = () => (state.findingCard ? shownFindings().filter(({ id }) => state.findingCard.ids.includes(id)) : []);

    // Everything the card shows, so that it is drawn again exactly when something is different.
    const cardLook = () => JSON.stringify(cardFindings().map(finding => [finding.id, finding.where, findingActions(finding).map(action => action.reason)]));

    function showFindingCard(tab, view, line) {
        const parts = findingParts();
        const ids = MARKS.marksAt(editorMarks(view.state, 'review'), line).map(mark => mark.id);
        if (!parts || !ids.length || !view.state.field(parts.field, false)) return false;
        closeFindingCard();
        state.findingCard = { tab, view, ids };
        keepCodeRoom(view);
        const { from } = view.state.doc.line(line);
        view.dispatch({ effects: parts.set.of({ place: from, look: cardLook() }) });
        view.requestMeasure({
            key: 'finding-card',
            read: () => {
                const { doc } = view.state;
                const { from: start, to } = doc.lineAt(Math.min(from, doc.length));
                // The card stands in the block of the next line.
                return { block: view.lineBlockAt(start), bottom: view.lineBlockAt(Math.min(to + 1, doc.length)).bottom, top: view.scrollDOM.scrollTop, height: view.scrollDOM.clientHeight, pad: view.documentPadding.top };
            },
            write: ({ block, bottom, top, height, pad }) => {
                const next = Math.min(bottom + pad + 12 - height, block.top + pad - 8);
                if (next > top) view.scrollDOM.scrollTop = next;
            }
        });
        view.focus();
        sayInStudio(cardFindings().map(finding => `${findingSeverity(finding.severity)}: ${findingText(finding)}`).join('\n'));
        return true;
    }

    function closeFindingCard() {
        const { findingCard } = state;
        const parts = findingParts();
        state.findingCard = null;
        if (!findingCard || !parts) return false;
        const { view } = findingCard;
        const inside = view.dom.contains(document.activeElement);
        if (view.state.field(parts.field, false) !== parts.none) view.dispatch({ effects: parts.set.of(null) });
        if (inside) view.focus();
        return true;
    }

    // Something about its findings may be another one now.
    function syncFindingCard() {
        const { findingCard } = state;
        const parts = findingParts();
        if (!findingCard || !parts || !editorViewsOf(findingCard.tab).includes(findingCard.view)) return;
        const { view } = findingCard;
        const value = view.state.field(parts.field, false);
        if (!value || value === parts.none) return;
        const left = cardFindings().filter(REVIEW_MODEL.stands);
        if (!left.length) {
            closeFindingCard();
            return;
        }
        findingCard.ids = left.map(({ id }) => id);
        const look = cardLook();
        // It stands below its line, wherever an edit has moved that.
        const place = view.state.doc.line(Math.min(left[0].line, view.state.doc.lines)).from;
        if (look !== value.look || view.state.doc.lineAt(value.place).from !== place) view.dispatch({ effects: parts.set.of({ place, look }) });
    }

    on('ai', ({ kind }) => { if (kind === 'state') syncFindingCard(); });

    // An editor that comes back keeps its state, but nobody waits for the card of last time.
    function forgetFindingCard(tab) {
        const parts = findingParts();
        if (!parts) return;
        if (state.findingCard && state.findingCard.tab === tab && !editorViewsOf(tab).includes(state.findingCard.view)) state.findingCard = null;
        editorViewsOf(tab).forEach(view => {
            const value = view.state.field(parts.field, false);
            if (value && value !== parts.none && !(state.findingCard && state.findingCard.view === view)) view.dispatch({ effects: parts.set.of(null) });
        });
    }

    /* ---- In a comparison ---- */

    // The sign beside a line, for diff-gutter.js. It is a part of the numbers, which are there for the pointer only: from the
    // keyboard the findings are reached in their list.
    function drawDiffFinding({ id, title, edited }) {
        const sign = document.createElement('span');
        sign.className = 'cs-diff-finding';
        sign.dataset.diffFinding = id;
        sign.title = signName(title);
        if (edited) sign.dataset.edited = '';
        sign.innerHTML = csIcon('spark', 14);
        return sign;
    }

    // The rows of both sides stand beside each other there, so the card lies over them. It shows all findings of the line. sign: what
    // was clicked.
    function openDiffFinding(view, id, sign) {
        const marks = editorMarks(view.state, 'review');
        const pressed = marks.find(mark => mark.id === id);
        const ids = pressed ? MARKS.marksAt(marks, pressed.line).map(mark => mark.id) : [];
        const findings = shownFindings().filter(({ id }) => ids.includes(id));
        if (!findings.length) return;
        let handle = null;
        const close = () => { if (handle) handle.close(); };
        const card = drawFindingCard(newFindingCard(close), findings, close);
        // Whatever is chosen goes on somewhere else.
        card.addEventListener('click', event => { if (event.target.closest('[data-finding-action]:not([aria-disabled="true"])')) close(); });
        card.tabIndex = -1;
        handle = openPopover(sign, card, { placement: 'bottom-start', focus: card, label: tr('codeStudio.reviewTitle', 'Review'), className: 'cs-finding-popover' });
    }
