    // Who wrote a line. Git is asked once for each file and commit, for the lines as they are in HEAD; the changes of the file
    // (change-gutter.js) say where these lines are now. So the names stay beside their lines while somebody types, and a line
    // that was changed is "not committed yet".
    //
    //   blameOfLine(tab, line)    { entry } of a line from one, { fresh: true } for a changed one, null when nobody knows
    //   loadTabBlame(tab)         resolves when the answer for the shown commit is here; fails like every request
    //
    // This file also has the gutter beside the code. The text behind the line of the caret is in blame-line.js.

    function gitBlameUncommitted(entry) {
        return !entry || /^0+$/.test(String(entry.hash || ''));
    }

    const BLAME_RETRY_MS = 15000;

    function blameMayBeAsked(tab) {
        const { blame, gitBase } = tab;
        return !blame || blame.commit !== gitBase.commit || !blame.failed || performance.now() - blame.failed > BLAME_RETRY_MS;
    }

    // The answer belongs to a commit. After a new one the old answer stays until the next is here. again: somebody asks for it
    // by hand, so a failure of a moment ago does not count.
    function loadTabBlame(tab, again = false) {
        const target = state;
        const base = tab.gitBase;
        if (!base || base.state !== 'ready' || !base.commit || base.head.missing) return Promise.resolve(null);
        const known = tab.blame;
        const file = base.renamedFrom || base.file;
        const same = !!known && known.commit === base.commit && known.file === file && known.repository === base.repository;
        if (same && !(known.failed && (again || blameMayBeAsked(tab)))) return known.request;
        const ask = requestsOf(target);
        const blame = { commit: base.commit, file, repository: base.repository, lines: known && known.file === file ? known.lines : null };
        blame.request = ask(() => apiClient.gitBlame(file, base.repository)).then(answer => {
            const lines = [];
            (Array.isArray(answer.lines) ? answer.lines : []).forEach(entry => { if (entry && entry.line > 0) lines[entry.line - 1] = entry; });
            blame.lines = lines;
            return blame;
        });
        blame.request.catch(() => { blame.failed = performance.now(); });
        tab.blame = blame;
        return blame.request;
    }

    function blameOfLine(tab, line) {
        const base = tab.gitBase;
        if (!base || base.state !== 'ready') return null;
        const list = tabChanges(tab);
        if (!tab.changes) return null; // Too long to be compared: nobody knows where the lines are now.
        const place = base.head.missing ? null : CHANGES.baseLineFor(list, line - 1);
        if (place === null) return { fresh: true };
        const entry = tab.blame && tab.blame.lines && tab.blame.lines[place];
        return !entry ? null : gitBlameUncommitted(entry) ? { fresh: true } : { entry };
    }

    /* ---- The gutter ---- */

    const blameGutterParts = onceForEditor(cm => {
        const set = cm.StateEffect.define();
        class BlameMarker extends cm.GutterMarker {
            constructor(entry, first) {
                super();
                this.entry = entry;
                this.first = first;
            }

            eq(other) {
                return other.entry === this.entry && other.first === this.first;
            }

            toDOM() {
                return blameEntryElement(this.entry, this.first);
            }
        }
        const field = cm.StateField.define({
            create: () => cm.RangeSet.empty,
            update(value, transaction) {
                for (const effect of transaction.effects) if (effect.is(set)) return effect.value;
                return transaction.docChanged ? value.map(transaction.changes) : value;
            }
        });
        class BlameTop {
            constructor(view) {
                this.view = view;
                this.box = document.createElement('div');
                this.box.className = 'cs-blame-top';
                this.box.setAttribute('aria-hidden', 'true');
                this.box.hidden = true;
                this.shown = null;
                view.dom.append(this.box);
                this.measure = { key: this, read: () => this.read(), write: found => this.write(found) };
                this.onScroll = () => view.requestMeasure(this.measure);
                view.scrollDOM.addEventListener('scroll', this.onScroll, { passive: true });
                view.requestMeasure(this.measure);
            }

            update(update) {
                if (update.docChanged || update.geometryChanged || update.startState.field(field, false) !== update.state.field(field, false)) this.view.requestMeasure(this.measure);
            }

            markerAt(block) {
                let found = null;
                this.view.state.field(field).between(block.from, block.from, (_from, _to, marker) => { found = marker; });
                return found;
            }

            read() {
                const { view } = this;
                const top = view.scrollDOM.scrollTop - view.documentPadding.top;
                if (top <= 0) return null;
                const block = view.lineBlockAtHeight(top);
                const marker = this.markerAt(block);
                const next = block.to < view.state.doc.length ? this.markerAt(view.lineBlockAt(block.to + 1)) : null;
                const gutter = view.dom.querySelector('.cs-blame-gutter');
                if (!marker || !gutter || (next && next.first) || (marker.first && block.top >= top)) return null;
                return { marker, width: gutter.offsetWidth, height: view.defaultLineHeight };
            }

            write(found) {
                this.box.hidden = !found;
                if (!found) return;
                this.box.style.cssText = `width:${found.width}px;height:${found.height}px;line-height:${found.height}px`;
                if (this.shown === found.marker.entry && this.box.firstChild) return;
                this.shown = found.marker.entry;
                this.box.replaceChildren(blameEntryElement(this.shown, true));
            }

            destroy() {
                this.view.scrollDOM.removeEventListener('scroll', this.onScroll);
                this.box.remove();
            }
        }
        return { set, field, BlameMarker, top: cm.ViewPlugin.fromClass(BlameTop) };
    });

    function blameEntryElement(entry, named) {
        const element = document.createElement('div');
        element.className = `cs-blame-entry${named ? ' first' : ''}${entry ? '' : ' uncommitted'}`;
        if (entry) element.style.setProperty('--cs-blame-age', blameAge(entry.date));
        if (!named) return element;
        const part = (className, text) => {
            const span = document.createElement('span');
            span.className = className;
            span.textContent = text;
            element.append(span);
        };
        if (!entry) part('cs-blame-who', tr('codeStudio.gitNotCommitted', 'Not committed yet'));
        else {
            part('cs-blame-who', entry.author || '');
            part('cs-blame-when', gitRelativeDate(entry.date));
            part('cs-blame-hash', entry.short || String(entry.hash).slice(0, 7));
        }
        return element;
    }

    // One for a commit of today, a tenth for one that is years old: the stripe beside the names gets paler with the age.
    function blameAge(date) {
        const days = Math.max(0, (Date.now() - Date.parse(date || 0)) / 86400000);
        return Math.max(0.12, 1 - Math.log10(1 + days) / 3).toFixed(2);
    }

    // What the blame compartment of an editor holds, see createCodeMirrorEditor().
    function gitBlameExtensions(cm, tab) {
        if (!cm || typeof cm.gutter !== 'function' || !tab || !tab.blameOn) return [];
        const { field, top } = blameGutterParts(cm);
        const lineOf = (view, block) => view.state.doc.lineAt(block.from).number;
        return [field.init(() => blameMarkers(cm, tab, tab.view ? tab.view.state.doc : null)), top, cm.gutter({
            class: 'cs-blame-gutter',
            markers: view => view.state.field(field),
            domEventHandlers: {
                mousedown(_view, _block, event) {
                    event.preventDefault();
                    return true;
                },
                click: bind((view, block, event) => {
                    const found = blameOfLine(tab, lineOf(view, block));
                    if (!found || !found.entry) return false;
                    openBlameCard(tab, found.entry, event.target.closest('.cm-gutterElement') || event);
                    return true;
                })
            }
        })];
    }

    function blameMarkers(cm, tab, doc) {
        if (!doc || !tab.blame || !tab.blame.lines) return cm.RangeSet.empty;
        const { BlameMarker } = blameGutterParts(cm);
        const ranges = [];
        let before = null;
        let from = 0;
        let line = 0;
        for (const lines = doc.iterLines(); !lines.next().done;) {
            line += 1;
            const found = blameOfLine(tab, line);
            if (found) {
                const key = found.fresh ? 'fresh' : found.entry.hash;
                ranges.push(new BlameMarker(found.entry || null, key !== before).range(from));
                before = key;
            } else before = null;
            from += lines.value.length + 1;
        }
        return cm.RangeSet.of(ranges);
    }

    // After every change of the text or of Git. The gutter is only built again when lines have moved against HEAD.
    function blameLinesMoved(tab) {
        blameLineMoved(tab);
        const cm = state.cmModule;
        if (!cm || !tab.blameOn || !tab.gitBase) return;
        const { set, field } = blameGutterParts(cm);
        const look = tab.changes ? tab.changes.list.map(({ a0, a1, b0, b1 }) => [a0, a1, b0, b1].join()).join(' ') : '';
        editorViewsOf(tab).forEach(view => {
            if (!view.state.field(field, false)) return;
            const { shown } = tab.blameShown && tab.blameShown.view === view ? tab.blameShown : {};
            if (shown && shown.look === look && shown.blame === tab.blame && shown.lines === (tab.blame && tab.blame.lines)) return;
            view.dispatch({ effects: set.of(blameMarkers(cm, tab, view.state.doc)) });
            tab.blameShown = { view, shown: { look, blame: tab.blame, lines: tab.blame && tab.blame.lines } };
        });
    }

    function applyGitBlame(tab) {
        const cm = state.cmModule;
        if (!cm || !tab) return;
        tab.blameShown = null;
        editorViewsOf(tab).forEach(view => {
            // The gutter moves the text. CodeMirror draws the selection again only when it is set.
            if (view.csBlame) view.dispatch({ effects: view.csBlame.reconfigure(gitBlameExtensions(cm, tab)), selection: view.state.selection });
        });
        blameLinesMoved(tab);
    }

    // Command "Git: Toggle Blame" for the active editor.
    async function toggleGitBlame() {
        const tab = activeTab();
        if (!isSourceTab(tab)) return undefined;
        const target = state;
        tab.blameOn = !tab.blameOn;
        if (tab.blameOn) {
            showTabChanges(tab);
            try {
                await loadTabBlame(tab, true);
            } catch (err) {
                if (!isLiveInstance(target) || !target.openTabs.includes(tab)) return undefined;
                tab.blameOn = false;
                tab.blame = null;
                if (err.code !== 'workspace_changed') runWithInstance(target, () => showGitError(err));
                return undefined;
            }
            if (!isLiveInstance(target) || !target.openTabs.includes(tab)) return undefined;
        }
        runWithInstance(target, () => applyGitBlame(tab));
        return undefined;
    }

    // HEAD of the file is another commit now, or it is known for the first time.
    async function refreshGitBlame(tab) {
        const target = state;
        if (!tab.blameOn) {
            blameLineMoved(tab);
            return;
        }
        try {
            await loadTabBlame(tab);
        } catch (_) {
            return; // Nobody asked now. The names of before stay, for the lines they belong to.
        }
        if (isLiveInstance(target) && target.openTabs.includes(tab)) runWithInstance(target, () => blameLinesMoved(tab));
    }
