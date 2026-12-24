    // Both versions of a file with conflicts, whole and side by side; below each other where there is little room. Only to look
    // at: what counts is decided in the file.
    //
    // The data of the tab has the form of the contract for comparisons: { key, title, path, left, right, reveal }, left and
    // right are document sources (doc-sources.js), reveal is a line of the left text.

    const COMPARE_NARROW = 640; // pixels

    registerEditorKind('conflict-compare', {
        title: tab => tr('codeStudio.conflictCompareTab', '{{name}} (both versions)', { name: baseName(tab.path) }),
        icon: () => 'compare',
        mount: mountConflictCompare
    });

    // Without a conflict in Git (marks somebody has committed) only the lines of the two sides can be compared.
    function compareConflict(tab, view, block) {
        const { ours, theirs } = conflictNames(block, tab);
        const { doc } = view.state;
        const lines = docLines(doc, block.ours.from, block.ours.to);
        const inGit = !!tab.gitBase && tab.gitBase.conflicted;
        const side = (ref, name, part) => (inGit ? { type: 'git', ref, path: tab.path, repository: tab.gitBase.repository, name }
            : { type: 'text', text: docLines(doc, part.from, part.to).join('\n'), name });
        return openEditorKind('conflict-compare', {
            key: tab.path, path: tab.path, language: tab.language, left: side(':2', ours, block.ours), right: side(':3', theirs, block.theirs),
            find: inGit ? lines.join('\n') : ''
        });
    }

    // Where the lines of the conflict stand in the version of one side; the first line when they are not to be found.
    function placeOfLines(text, part) {
        const at = part ? `\n${text}\n`.indexOf(`\n${part}\n`) : -1;
        return at < 0 ? 0 : text.slice(0, at).split('\n').length - (at ? 0 : 1);
    }

    function mountConflictCompare(host, tab) {
        const target = state;
        const cm = state.cmModule;
        const page = document.createElement('div');
        page.className = 'cs-conflict-compare';
        page.tabIndex = -1;
        host.append(page);
        const stop = new AbortController();
        const alive = () => !stop.signal.aborted && isLiveInstance(target) && target.openTabs.includes(tab);
        let merge = null;
        let sizes = null;
        const tell = (icon, title, reason = '') => {
            const again = `<button type="button" class="cs-btn">${csIcon('refresh', 14)}<span>${esc(tr('codeStudio.tryAgain', 'Try again'))}</span></button>`;
            page.innerHTML = emptyPage(icon, title, reason, reason ? { actions: again, role: 'alert' } : {});
            if (reason) page.querySelector('button').addEventListener('click', bind(() => load()));
        };
        const extensions = () => [
            cm.lineNumbers(), cm.highlightSpecialChars({ render: specialCharMark }), cm.drawSelection(),
            cm.EditorState.readOnly.of(true), cm.EditorView.editable.of(false), cm.EditorView.contentAttributes.of({ tabindex: '0' }),
            editorSettingsExtensions(cm), codeMirrorSchemeExtensions(cm), languageExtension(cm, tab.language), cm.keymap.of(cm.defaultKeymap)
        ];
        const phrases = { '$ unchanged lines': tr('codeStudio.compareSameLines', '$ unchanged lines') };
        const named = name => [cm.EditorState.phrases.of(phrases), cm.EditorView.contentAttributes.of({ 'aria-label': name })];
        const draw = (left, right) => {
            if (merge) merge.destroy();
            const narrow = page.clientWidth < COMPARE_NARROW;
            page.innerHTML = `<div class="cs-conflict-compare-head${narrow ? ' is-narrow' : ''}"><span class="is-ours"><i class="cs-conflict-side is-ours" aria-hidden="true"></i><span>${esc(tab.left.name)}</span></span><span class="is-theirs"><i class="cs-conflict-side is-theirs" aria-hidden="true"></i><span>${esc(tab.right.name)}</span></span></div><div class="cs-conflict-compare-body cs-editor"></div>`;
            const body = page.lastChild;
            const options = { collapseUnchanged: { margin: 3, minSize: 6 }, diffConfig: changeDiffConfig(cm), highlightChanges: true, gutter: true };
            if (narrow) {
                merge = new cm.EditorView({
                    parent: body, doc: right.text, extensions: [extensions(), named(tab.right.name), cm.unifiedMergeView({ ...options, original: left.text, mergeControls: false })]
                });
            } else {
                merge = new cm.MergeView({
                    parent: body, ...options,
                    a: { doc: left.text, extensions: [extensions(), named(tab.left.name)] }, b: { doc: right.text, extensions: [extensions(), named(tab.right.name)] }
                });
            }
            const editor = narrow ? merge : merge.a;
            if (page.contains(document.activeElement) || document.activeElement === document.body) editor.contentDOM.focus({ preventScroll: true });
            const doc = editor.state.doc;
            const line = narrow ? 1 : Math.min(doc.lines, placeOfLines(left.text, tab.find) + 1);
            if (!narrow && line > 1) editor.dispatch({ effects: cm.EditorView.scrollIntoView(doc.line(line).from, { y: 'center' }) });
            return narrow;
        };
        const load = async () => {
            page.innerHTML = '';
            try {
                const [left, right] = await Promise.all([tab.left, tab.right].map(source => runAsyncStep(target, () => loadDocSource(source, { signal: stop.signal }))));
                if (!alive()) return;
                runWithInstance(target, () => {
                    if ([left, right].some(side => side.binary || side.truncated)) {
                        tell('file-binary', tr('codeStudio.conflictCompareNot', 'These versions cannot be shown as text'));
                        return;
                    }
                    if (left.missing && right.missing) {
                        tell('check', tr('codeStudio.conflictCompareGone', 'This conflict is solved. Git no longer has the two versions.'));
                        return;
                    }
                    let narrow = draw(left, right);
                    if (sizes) sizes.disconnect();
                    sizes = new ResizeObserver(bind(() => { if (page.clientWidth && page.clientWidth < COMPARE_NARROW !== narrow) narrow = draw(left, right); }));
                    sizes.observe(page);
                });
            } catch (err) {
                if (alive() && err.name !== 'AbortError') runWithInstance(target, () => tell('error', tr('codeStudio.conflictCompareFailed', 'The two versions could not be loaded'), errorText(err)));
            }
        };
        load();
        return {
            focus: () => (page.querySelector('.cm-content') || page).focus({ preventScroll: true }),
            dispose() {
                stop.abort();
                if (sizes) sizes.disconnect();
                if (merge) merge.destroy();
                merge = null;
            }
        };
    }
