    // A comparison that is too large for two editors: the patch that Git writes, in one read-only editor. Only the lines on the
    // screen are drawn, however long it is.

    // Answers { dispose, counts } at once and fills body when the patch is here.
    function mountDiffPatch(body, diff) {
        const target = state;
        const ask = requestsOf(target);
        const { tab, kind, left, right } = diff;
        const stop = new AbortController();
        const counts = { added: 0, removed: 0 };
        const patch = { counts, dispose() { stop.abort(); if (view) view.destroy(); view = null; tab.views = []; } };
        let view = null;
        const read = async () => {
            if (kind === 'unstaged' || kind === 'staged') {
                const answer = await ask(() => apiClient.gitDiff(gitFileIn(tab.left.repository, tab.path), kind === 'staged', kind === 'unstaged' && left.missing, tab.left.repository));
                return { text: answer.diff || '', cut: !!answer.truncated, binary: !!answer.binary };
            }
            if (tab.commitHash) {
                const known = target.gitRepository === tab.repository && target.gitReview.history.commits.get(tab.commitHash);
                const commit = known && known.commit || await ask(() => apiClient.gitShow(tab.commitHash, tab.repository));
                const text = gitPatchOfFile(commit.diff, tab.gitPath);
                return { text, cut: !!commit.truncated };
            }
            return { text: '' };
        };
        const large = () => {
            diff.patch = null;
            tellDiffReason(diff, { why: 'large' });
        };
        body.innerHTML = `<div class="cs-diff-waiting" role="status"><span class="cs-loader" aria-hidden="true"></span></div>`;
        runAsyncStep(target, read).then(bindInstance(target, ({ text, cut, binary }) => {
            if (stop.signal.aborted) return;
            const lines = patchLines(text);
            if (!lines.length || binary) {
                large();
                return;
            }
            lines.forEach(({ tone }) => { if (tone === 'add') counts.added += 1; else if (tone === 'del') counts.removed += 1; });
            const note = cut ? tr('codeStudio.diffPatchCut', 'Too much for a comparison. This is the beginning of the changes as Git writes them, only to read.') : tr('codeStudio.diffPatch', 'Too much for a comparison. These are the changes as Git writes them, only to read.');
            const host = diffElement('cs-diff-patch');
            body.innerHTML = `<div class="cs-diff-note">${csIcon('info', 14)}<span>${esc(note)}</span></div>`;
            body.append(host);
            view = patchEditor(host, tab, lines);
            tab.views = [view];
            diff.redraw();
        }), bindInstance(target, err => {
            if (stop.signal.aborted) return;
            if (left && right) large();
            else throw err;
        }));
        return patch;
    }

    // The part of a patch that belongs to one file. An empty text when it is not in it.
    function gitPatchOfFile(text, path) {
        const lines = String(text || '').split('\n');
        const heads = lines.reduce((found, line, index) => (line.startsWith('diff --') ? [...found, index] : found), []);
        const at = heads.findIndex(index => GIT_MODEL.patchFile(lines[index]) === path);
        return at < 0 ? '' : lines.slice(heads[at], heads[at + 1]).join('\n').replace(/\n$/, '');
    }

    // { text, tone: 'add' | 'del' | 'head' | '', a, b }: a and b are the numbers of the line on both sides.
    function patchLines(text) {
        let [a, b, inside] = [0, 0, false];
        return text.replace(/\n$/, '').split('\n').flatMap(line => {
            const head = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(line);
            if (head) {
                [a, b, inside] = [Number(head[1]), Number(head[2]), true];
                return [{ text: line, tone: 'head', a: 0, b: 0 }];
            }
            if (line.startsWith('diff --')) inside = false;
            if (!inside) return [];
            const tone = { '+': 'add', '-': 'del', ' ': '' }[line[0]];
            if (tone === undefined) return [{ text: line, tone: 'head', a: 0, b: 0 }];
            return [{ text: line.slice(1), tone, a: tone === 'add' ? 0 : a++, b: tone === 'del' ? 0 : b++ }];
        });
    }

    function patchEditor(host, tab, lines) {
        const cm = state.cmModule;
        const at = (view, block) => lines[view.state.doc.lineAt(block.from).number - 1];
        const cells = new Map();
        class Cell extends cm.GutterMarker {
            constructor(tone, text) {
                super();
                Object.assign(this, { text, elementClass: tone });
            }

            eq(other) { return other === this; }

            toDOM() { return document.createTextNode(this.text); }
        }
        const cell = (tone, text) => {
            const name = `${tone}/${text}`;
            if (cells.size > 20000) cells.clear();
            if (!cells.has(name)) cells.set(name, new Cell(tone ? 'is-' + tone : '', text));
            return cells.get(name);
        };
        const widest = side => cell('', '9'.repeat(Math.max(2, String(lines.reduce((most, line) => Math.max(most, line[side]), 0)).length)));
        const numbers = side => cm.gutter({
            class: 'cs-diff-gutter cs-diff-numbers', renderEmptyElements: false, initialSpacer: () => widest(side),
            lineMarker(view, block) { const line = at(view, block); return cell(line.tone, line[side] ? String(line[side]) : ''); }
        });
        const signs = cm.gutter({ class: 'cs-diff-gutter cs-diff-signs', renderEmptyElements: false, initialSpacer: () => cell('', '+'), lineMarker(view, block) { const { tone } = at(view, block); return cell(tone, { add: '+', del: '\u2212' }[tone] || ''); } });
        const looks = { add: cm.Decoration.line({ class: 'cs-diff-add' }), del: cm.Decoration.line({ class: 'cs-diff-del' }), head: cm.Decoration.line({ class: 'cs-diff-hunk' }) };
        const paint = cm.ViewPlugin.fromClass(class {
            constructor(view) { this.read(view); }

            update(update) { if (update.viewportChanged) this.read(update.view); }

            read(view) {
                const ranges = [];
                for (const { from, to } of view.visibleRanges) {
                    for (let pos = from; pos <= to;) {
                        const line = view.state.doc.lineAt(pos);
                        const look = looks[lines[line.number - 1].tone];
                        if (look) ranges.push(look.range(line.from));
                        pos = line.to + 1;
                    }
                }
                this.decorations = cm.Decoration.set(ranges, true);
            }
        }, { decorations: plugin => plugin.decorations });
        const [settings, scheme] = [new cm.Compartment(), new cm.Compartment()];
        const view = new cm.EditorView({
            parent: host, doc: cm.Text.of(lines.map(line => line.text)), extensions: [
                numbers('a'), numbers('b'), signs, paint, cm.EditorState.readOnly.of(true), cm.EditorView.editable.of(false), cm.EditorView.contentAttributes.of({ tabindex: '0', 'aria-label': baseName(tab.path) }),
                cm.highlightSpecialChars({ render: specialCharMark }), cm.drawSelection(), wrapIndentExtension(cm), settings.of(editorSettingsExtensions(cm)), scheme.of(codeMirrorSchemeExtensions(cm)), cm.keymap.of(cm.defaultKeymap)
            ]
        });
        Object.assign(view, { csSettings: settings, csScheme: scheme, csLight: usesLightEditorTheme() });
        return view;
    }
