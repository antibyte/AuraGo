    // The findings of a review as a view of the bottom dock: by file, the worst first. It comes with the first review and stands
    // beside the problems, not among them: a problem is what a tool knows, a finding is what a language model thinks.

    registerView({
        id: 'review', dock: 'bottom', order: 25, icon: 'ai-review',
        title: () => tr('codeStudio.reviewTitle', 'Review'),
        badge: () => { const { length } = shownFindings(); return length ? formatNumber(length) : ''; },
        when: () => { const { job, trouble, result } = auraReview(); return !!(job || trouble || result); },
        mount: mountReviewView
    });

    function mountReviewView(host) {
        host.classList.add('cs-review');
        host.innerHTML = `<div class="cs-review-top" data-review-top hidden></div>
            <div class="cs-review-about" data-review-about hidden><span role="status"></span></div>
            <div class="cs-review-scroll cs-scroll" data-review-scroll hidden>
                <div class="cs-search-list cs-review-list" role="treegrid" aria-label="${esc(tr('codeStudio.reviewTitle', 'Review'))}"></div>
            </div>
            <div class="cs-empty" data-review-empty hidden></div>
            <div class="cs-review-notes" data-review-notes hidden></div>`;
        const more = studioButton('cs-btn is-small is-ghost', showHiddenFindings);
        more.dataset.reviewHidden = '';
        host.querySelector('[data-review-about]').append(more);
        const list = state.reviewList = createRowList(host.querySelector('.cs-review-list'), {
            scroller: host.querySelector('[data-review-scroll]'),
            sticky: item => item.kind === 'file',
            create: createReviewRow,
            update: updateReviewRow,
            activate: item => (item.kind === 'file' ? openFile(item.path, true) : openFinding(item.finding)),
            menu: (event, item) => openMenu(event, () => reviewRowMenu(item)),
            key: onReviewKey,
            emptied: () => host.focus({ preventScroll: true })
        });
        host.tabIndex = -1;
        renderReview();
        return {
            update: renderReview,
            focus() {
                if (list.items.length) list.focus(list.active);
                else (host.querySelector('[data-review-top] button') || host).focus({ preventScroll: true });
            },
            actions: reviewActions,
            dispose() {
                list.dispose();
                state.reviewList = null;
            }
        };
    }

    function reviewAgain() {
        const { asked } = auraReview();
        startReview(asked.scope, { repository: asked.repository, base: asked.base });
    }

    function reviewActions() {
        const { job, asked, result, trouble } = auraReview();
        const reason = reviewReason();
        const again = tr('codeStudio.reviewAgain', 'Review again');
        return [
            { id: 'review-again', icon: job ? 'loading' : 'refresh', title: [again, asked && reviewScopeText(asked.scope, asked.base), reason].filter(Boolean).join('\n'), disabled: !!reason || !asked, run: reviewAgain },
            { id: 'review-clear', icon: 'trash', title: tr('codeStudio.reviewClear', 'Forget this review'), disabled: !result && !trouble, run: clearReview }
        ];
    }

    /* ---- Rows ---- */

    function reviewRows() {
        return REVIEW_MODEL.groupFindings(shownFindings()).flatMap(({ path, worst, findings }) => [
            { key: 'file ' + path, kind: 'file', path, worst, count: findings.length }, ...findings.map(finding => ({ key: finding.id, kind: 'finding', finding }))
        ]);
    }

    function createReviewRow(item) {
        const row = document.createElement('div');
        row.setAttribute('role', 'row');
        if (item.kind === 'file') {
            row.className = 'cs-row cs-search-file';
            row.innerHTML = `<span class="cs-search-main" role="gridcell">${fileBadge(item.path)}<strong></strong><span class="cs-row-label"></span></span><span class="cs-count" role="gridcell"></span>`;
            return row;
        }
        row.className = 'cs-row cs-review-row';
        row.innerHTML = `<span class="cs-finding-severity" role="gridcell"></span><span class="cs-review-text" role="gridcell"><span class="cs-review-title"></span><span class="cs-finding-detail"></span><span class="cs-finding-where"></span></span><span class="cs-review-actions" role="gridcell"></span><span class="cs-review-line" role="gridcell"></span>`;
        const { id } = item.finding;
        findingActions(item.finding).forEach(({ id: name, icon }) => {
            const button = studioButton('cs-iconbtn is-small', event => {
                event.stopPropagation();
                const finding = shownFindings().find(entry => entry.id === id);
                const action = finding && findingActions(finding).find(entry => entry.id === name);
                if (action && !action.disabled) action.run();
            });
            button.innerHTML = csIcon(icon, 14);
            button.dataset.findingAction = name;
            button.tabIndex = -1;
            row.querySelector('.cs-review-actions').append(button);
        });
        return row;
    }

    function updateReviewRow(row, item) {
        setAttribute(row, 'aria-level', item.kind === 'file' ? 1 : 2);
        if (item.kind === 'file') {
            const { name, folder } = GIT_MODEL.splitPath(searchResultLabel(item.path));
            setAttribute(row, 'title', searchResultLabel(item.path));
            drawFileName(row.querySelector('strong'), name);
            setText(row.querySelector('.cs-row-label'), folder);
            setText(row.querySelector('.cs-count'), formatNumber(item.count));
            return;
        }
        const { finding } = item;
        const stands = REVIEW_MODEL.stands(finding);
        const where = findingWhere(finding);
        setAttribute(row, 'data-severity', finding.severity);
        setAttribute(row, 'data-where', finding.where);
        setText(row.querySelector('.cs-finding-severity'), findingSeverity(finding.severity));
        [['.cs-review-title', finding.title], ['.cs-finding-detail', finding.detail], ['.cs-finding-where', where]].forEach(([selector, words]) => {
            const element = row.querySelector(selector);
            setText(element, words);
            element.hidden = !words;
        });
        const line = row.querySelector('.cs-review-line');
        setText(line, formatNumber(finding.line));
        line.hidden = !stands;
        setAttribute(line, 'aria-label', tr('codeStudio.reviewLine', 'Line {{line}}', { line: formatNumber(finding.line) }));
        findingActions(finding).forEach(({ id, label, disabled, reason }) => {
            const button = row.querySelector(`[data-finding-action="${id}"]`);
            setAttribute(button, 'aria-label', label);
            setAttribute(button, 'aria-disabled', disabled ? 'true' : null);
            setAttribute(button, 'title', [label, reason].filter(Boolean).join('\n'));
        });
    }

    function reviewRowMenu(item) {
        if (item.kind === 'file') return [{ label: tr('codeStudio.gitOpenFile', 'Open file'), icon: 'file', run: () => openFile(item.path, true) }];
        const { finding } = item;
        return [{ label: tr('codeStudio.openPlace', 'Open the place'), icon: 'file', run: () => openFinding(finding) }, ...findingItems(finding)];
    }

    function onReviewKey(event, item) {
        if (event.altKey || event.shiftKey || !item.finding) return false;
        const { finding } = item;
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'c' && !String(document.getSelection())) copyTextToClipboard(findingText(finding));
        else if (event.key === 'Delete' && !event.ctrlKey && !event.metaKey) hideFinding(finding);
        else return false;
        return true;
    }

    /* ---- What stands around the rows ---- */

    function reviewAboutText({ asked, time, findings }) {
        const shown = findings.filter(finding => !finding.hidden);
        const files = new Set(shown.map(finding => finding.path)).size;
        const count = countedText('codeStudio.reviewCount', ['1 finding', '{{count}} findings in one file', '{{count}} findings in {{files}} files'], shown.length, files);
        const at = new Intl.DateTimeFormat(document.documentElement.lang || undefined, { timeStyle: 'short' }).format(time);
        return [shown.length ? count : '', reviewScopeText(asked.scope, asked.base), at].filter(Boolean).join(' · ');
    }

    function renderReview() {
        const host = viewHost('review');
        const list = state.reviewList;
        if (!host || !list) return;
        const { job, trouble, asked, result } = auraReview();
        const part = name => host.querySelector(`[data-review-${name}]`);
        const top = part('top');
        const had = top.contains(document.activeElement);
        top.hidden = !job && !trouble;
        if (job) drawAIWait(top, job);
        else if (trouble) {
            drawAITrouble(top, trouble, 'review-' + asked.scope, {
                'again': reviewAgain, 'show-changes': () => showChangesFor(asked.repository, asked.scope === 'staged' ? 'staged' : 'changes'),
                'choose-base': button => chooseGitBase(button, asked.repository, asked.base, base => startReview('branch', { repository: asked.repository, base }))
            }, () => {
                auraReview().trouble = null;
                reviewChanged();
            });
        } else top.replaceChildren();
        const rows = reviewRows();
        const hidden = result ? result.findings.filter(finding => finding.hidden).length : 0;
        part('about').hidden = !result;
        if (result) setText(part('about').firstElementChild, reviewAboutText(result));
        const more = part('hidden');
        more.hidden = !hidden;
        setText(more, hidden === 1 ? tr('codeStudio.reviewHiddenOne', 'Show 1 hidden') : tr('codeStudio.reviewHidden', 'Show {{count}} hidden', { count: formatNumber(hidden) }));
        part('scroll').hidden = !rows.length;
        list.set(rows);
        const notes = part('notes');
        notes.hidden = !result || !result.notes.length;
        syncChildren(notes, (notes.hidden ? [] : result.notes).map(text => ({ key: text, text })), () => document.createElement('p'), (element, { text }) => setText(element, text));
        renderReviewEmpty(part('empty'), { shown: !rows.length, job, result });
        if (had && !top.contains(document.activeElement)) host.focus({ preventScroll: true });
    }

    function renderReviewEmpty(empty, { shown, job, result }) {
        const why = !shown ? '' : result ? (result.findings.length ? 'hidden' : 'none') : job ? 'reading' : '';
        empty.hidden = !why;
        if (empty.dataset.shown === why) return;
        empty.dataset.shown = why;
        if (why === 'none') empty.innerHTML = emptyPageParts('check', tr('codeStudio.reviewNone', 'Nothing conspicuous was found'), tr('codeStudio.reviewNoneHint', 'That does not replace a look of your own.'));
        else if (why === 'hidden') empty.innerHTML = emptyPageParts('eye-off', '', tr('codeStudio.reviewAllHidden', 'All findings are hidden.'));
        else if (why === 'reading') empty.innerHTML = emptyPageParts('ai-review', tr('codeStudio.reviewReading', 'Aura is looking at your changes'), tr('codeStudio.reviewReadingHint', 'Go on working as you like. She only reads and changes nothing.'));
        else empty.replaceChildren();
    }
