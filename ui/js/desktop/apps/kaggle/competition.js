// Item page of a competition: head with the way to submit, overview pages, data, leaderboard, own submissions,
// notebooks and discussion. Everything loaded is kept on the history entry, so Back shows it again at once.
(function () {
    'use strict';

    const YEARS_AHEAD = 730 * 86400000;
    const BOARD_PAGE = 50;
    const SUBMISSION_PAGE = 20;
    const FILE_PAGE = 100;
    // Pages Kaggle names; the order is the reading order, unknown pages follow as Kaggle sends them.
    const KNOWN_PAGES = ['description', 'abstract', 'evaluation', 'data-description', 'timeline', 'prizes', 'code-requirements', 'rules'];

    const pageSlug = name => String(name || '').trim().toLowerCase().replace(/[\s_]+/g, '-');
    const baseName = path => String(path).split('/').pop();

    function mount(host, route, kit) {
        const h = kit.h;
        const slug = kit.ref(route.ref);
        const state = route.state || (route.state = {});
        const offs = [];
        const sides = new Set();
        let disposed = false;
        let talk = null;
        let frame = null;
        if (!state.competition && route.item?.ref) state.competition = route.item;

        const info = () => state.competition || {};
        const titleText = () => info().title || kit.titles.get(slug) || route.title || slug;
        const entered = () => info().userHasEntered !== false;
        const submitReason = () => kit.can('submit', 'create_submission')
            || (info().submissionsDisabled ? kit.t('submit_disabled') : '')
            || (state.limits && Number(state.limits.numAllowedNow) === 0 ? kit.t('submit_none_left') : '');
        const downloadReason = () => kit.can('download', 'download_data_files');
        const joinCallout = () => window.KaggleSubmit.joinCallout(kit, slug);
        // A button that only opens a dialog is not busy while the dialog is open.
        const opens = task => () => { task().catch(error => kit.fail(error)); };

        // Kaggle refuses data and submissions until the rules are accepted on its site.
        function refused(error) {
            if (!window.KaggleSubmit.needsRules(error?.message)) return false;
            state.competition = { ...info(), userHasEntered: false };
            paintHead();
            return true;
        }

        // ---- head -------------------------------------------------------------------------------------------------------
        const overlay = h('span', { class: 'kg-deadline', hidden: true });
        const headNote = h('div', { class: 'kg-head-note' });
        let actionKey = '';

        function deadlineBadge() {
            if (!state.competition) return;
            const due = window.KaggleCards.deadline(info().deadline, kit);
            overlay.textContent = due.text;
            overlay.classList.toggle('is-soon', due.soon);
            overlay.hidden = false;
        }

        function facts() {
            const c = info();
            const teams = kit.number(c.teamCount);
            return [
                { icon: 'team', label: kit.t('organizer'), text: c.organizationName },
                { icon: 'competitions', label: kit.t('reward'), text: window.KaggleCards.reward(c.reward, kit) },
                { label: kit.t('teams'), text: c.teamCount && !c.userRank ? kit.t('teams_n', teams) : '' },
                { icon: 'benchmarks', label: kit.t('your_place'), text: c.userRank ? kit.t('rank_of', kit.number(c.userRank), teams) : '' }
            ].filter(fact => fact.text);
        }

        function submitButton() {
            const left = Number(state.limits?.numAllowedNow);
            const button = kit.button({ key: 'submit_result', icon: 'cloud', variant: 'primary', action: 'submit', reason: submitReason(), onClick: opens(openSubmit) });
            if (state.limits && Number.isFinite(left)) button.append(h('span', { class: 'kg-btn-note', text: kit.t('submit_left_short', kit.number(left)) }));
            return button;
        }

        function actions() {
            let primary;
            if (entered()) primary = submitButton();
            else {
                primary = kit.link({ key: 'join_on_kaggle', href: window.KaggleSubmit.rulesUrl(slug), icon: 'out', variant: 'primary', action: 'join' });
            }
            const data = kit.button({ key: 'download_data', icon: 'down', action: 'download_data', reason: entered() ? downloadReason() : kit.t('join_first'), onClick: opens(downloadAll) });
            return [primary, data];
        }

        function menu() {
            const page = kit.site('competitions', slug);
            return [
                page ? { key: 'open_on_kaggle', icon: 'out', href: page, action: 'open_on_kaggle' } : null,
                page ? { key: 'rules_on_kaggle', icon: 'file', href: window.KaggleSubmit.rulesUrl(slug), action: 'rules_on_kaggle' } : null,
                { key: 'copy', icon: 'copy', action: 'copy_ref', run: () => kit.copy(slug) }
            ];
        }

        function paintHead() {
            if (disposed || !frame) return;
            const c = info();
            frame.setTitle(titleText());
            frame.setByline(c.description || '');
            frame.setFacts(facts());
            deadlineBadge();
            // The buttons are rebuilt only when what they offer changes, so focus stays on them.
            const key = JSON.stringify([entered(), submitReason(), downloadReason(), state.limits?.numAllowedNow]);
            if (key !== actionKey) {
                actionKey = key;
                frame.setActions(actions());
            }
            headNote.replaceChildren(...[
                entered() ? null : h('p', { class: 'kg-muted', data: { note: 'join' }, text: kit.t('join_text') }),
                c.isKernelsSubmissionsOnly ? h('p', { class: 'kg-muted', data: { note: 'kernels' }, text: kit.t('kernels_only') }) : null
            ].filter(Boolean));
        }

        // The list refreshes on the finished job, wherever it was started (see the hub listeners below).
        const openSubmit = () => window.KaggleSubmit.open(kit, { competition: slug, item: state.competition || null });

        function download(operation, parameters, fileName, title) {
            return window.KaggleTransfers.download(kit, { domain: 'competitions', operation, parameters, fileName, title });
        }
        const downloadAll = () => download('download_data_files', { competitionName: slug }, slug + '.zip', titleText());

        // ---- side box ---------------------------------------------------------------------------------------------------
        function limitsRing() {
            const limits = state.limits;
            const allowed = Number(limits?.numAllowedNow);
            if (!entered() || !limits || !Number.isFinite(allowed)) return null;
            const used = Number(limits.numToday);
            const total = Number(info().maxDailySubmissions) || (Number.isFinite(used) ? used + allowed : 0);
            return h('div', { class: 'kg-quality' },
                kit.ring({ value: total ? allowed / total : 0, tone: allowed ? 'info' : 'warn', label: kit.number(allowed), size: 54 }),
                h('div', {}, h('b', { text: kit.t('submit_free') }), total && Number.isFinite(used) ? h('small', { text: kit.t('submit_used_today', kit.number(used), kit.number(total)) }) : null));
        }

        function sideRows() {
            const c = info();
            // Kaggle writes a date far in the future where a competition has no end.
            const day = value => (kit.time(value) !== null && kit.time(value) - Date.now() < YEARS_AHEAD ? kit.date(value) : '');
            return [
                [kit.t('reward'), window.KaggleCards.reward(c.reward, kit)],
                [kit.t('teams'), c.teamCount ? kit.number(c.teamCount) : ''],
                [kit.t('deadline'), day(c.deadline) || (state.competition ? kit.t('no_deadline') : '')],
                [kit.t('entry_deadline'), day(c.newEntrantDeadline)],
                [kit.t('merger_deadline'), day(c.mergerDeadline)],
                [kit.t('metric'), c.evaluationMetric],
                [kit.t('daily_limit'), c.maxDailySubmissions ? kit.number(c.maxDailySubmissions) : ''],
                [kit.t('team_size'), c.maxTeamSize ? kit.t('team_size_up_to', kit.number(c.maxTeamSize)) : ''],
                [kit.t('category'), c.category]
            ];
        }

        function paintSide(node) {
            const tags = (info().tags || []).map(tag => tag.name || tag).filter(Boolean);
            node.replaceChildren(...[
                limitsRing(),
                window.KaggleItem.side(kit, '', sideRows()),
                tags.length ? h('ul', { class: 'kg-taglist', 'aria-label': kit.t('tags') }, tags.map(tag => h('li', { text: tag }))) : null
            ].filter(Boolean));
        }

        function sideBox() {
            const node = h('div', { class: 'kg-side-stack' });
            sides.add(node);
            paintSide(node);
            return node;
        }

        // ---- overview ---------------------------------------------------------------------------------------------------
        function pageTitle(name) {
            const key = pageSlug(name);
            if (KNOWN_PAGES.includes(key)) return kit.t('page_' + key.replace(/-/g, '_'));
            const text = String(name).replace(/[-_]+/g, ' ').trim();
            return text.charAt(0).toLocaleUpperCase(kit.lang) + text.slice(1);
        }

        async function fetchPages() {
            const data = await kit.op('competitions', 'list_competition_pages', { competitionName: slug });
            const order = page => {
                const index = KNOWN_PAGES.indexOf(pageSlug(page.name));
                return index < 0 ? KNOWN_PAGES.length : index;
            };
            return (data?.pages || data?.items || []).filter(page => page.content).sort((a, b) => order(a) - order(b));
        }

        async function loadOverview(panel) {
            if (!state.pages) {
                const pages = await fetchPages();
                if (disposed) return;
                state.pages = pages;
            }
            const article = h('div', { class: 'kg-page-text' });
            const nav = h('div', { class: 'kg-pagenav', role: 'group', 'aria-label': kit.t('page_sections') });
            const show = name => {
                const page = state.pages.find(entry => entry.name === name) || state.pages[0];
                state.page = page.name;
                for (const button of nav.children) button.setAttribute('aria-pressed', String(button.dataset.page === page.name));
                article.replaceChildren(h('h2', { text: pageTitle(page.name) }), kit.markdown(page.content, { html: page.mimeType === 'text/html', base: 'https://www.kaggle.com' }));
            };
            nav.append(...state.pages.map(page => h('button', { type: 'button', data: { page: page.name }, text: pageTitle(page.name), on: { click: () => show(page.name) } })));
            const main = h('div', { class: 'kg-stack' });
            if (state.pages.length) {
                show(state.page);
                if (state.pages.length > 1) main.append(nav);
                main.append(article);
            } else {
                main.append(kit.empty({ icon: 'file', title: kit.t('pages_empty'), text: kit.t('pages_empty_text') }));
            }
            panel.replaceChildren(window.KaggleItem.columns(kit, main, sideBox()));
        }

        // ---- data -------------------------------------------------------------------------------------------------------
        async function fetchFiles(token) {
            const parameters = { competitionName: slug, pageSize: FILE_PAGE };
            if (token) parameters.pageToken = token;
            const data = await kit.op('competitions', 'list_data_files', parameters);
            return { rows: data?.files || data?.items || [], next: data?.nextPageToken || data?.pageToken || '' };
        }

        function fileRow(file) {
            const name = file.name || file.ref;
            return h('tr', { class: 'kg-file', data: { file: name } },
                h('th', { scope: 'row', class: 'kg-cell-name' }, h('span', {}, kit.icon('file'), name)),
                h('td', { class: 'kg-cell-num', text: kit.bytes(file.totalBytes) }),
                h('td', { class: 'kg-cell-action' }, kit.button({ icon: 'down', title: kit.t('download_named', name), variant: 'quiet', action: 'download_file', reason: downloadReason(),
                    onClick: opens(() => download('download_data_file', { competitionName: slug, fileName: name }, baseName(name), name)) })));
        }

        function paintFiles(panel) {
            const rows = h('tbody', {}, state.files.rows.map(fileRow));
            const count = h('p', { class: 'kg-muted' });
            const more = h('div', { class: 'kg-more' });
            const paintCount = () => {
                const total = state.files.rows.reduce((sum, file) => sum + (Number(file.totalBytes) || 0), 0);
                count.textContent = state.files.next ? kit.t('files_loaded', kit.number(state.files.rows.length)) : kit.t('files_total', kit.number(state.files.rows.length), kit.bytes(total));
            };
            const paintMore = () => {
                more.replaceChildren();
                if (!state.files.next) return;
                more.append(kit.button({ key: 'load_more', action: 'load_more', onClick: async () => {
                    const answer = await fetchFiles(state.files.next);
                    if (disposed) return;
                    state.files = { rows: state.files.rows.concat(answer.rows), next: answer.next };
                    rows.append(...answer.rows.map(fileRow));
                    paintCount();
                    paintMore();
                } }));
            };
            paintCount();
            paintMore();
            const blocked = downloadReason();
            panel.replaceChildren(h('div', { class: 'kg-stack' },
                h('div', { class: 'kg-toolbar' }, count, kit.button({ key: 'download_all', icon: 'down', action: 'download_all', reason: blocked, onClick: opens(downloadAll) })),
                blocked ? h('p', { class: 'kg-muted', data: { note: 'download' } }, blocked + ' ', kit.link({ key: 'open_settings', href: '/config#kaggle' })) : null,
                h('div', { class: 'kg-scroll-x' }, h('table', { class: 'kg-table is-files' },
                    h('thead', {}, h('tr', {},
                        h('th', { scope: 'col', text: kit.t('file') }),
                        h('th', { scope: 'col', class: 'kg-cell-num', text: kit.t('size') }),
                        h('th', { scope: 'col' }, h('span', { class: 'kg-sr-only', text: kit.t('verb_download') })))),
                    rows)),
                more));
        }

        async function loadData(panel) {
            if (!entered()) {
                panel.replaceChildren(joinCallout());
                return;
            }
            if (!state.files) {
                try {
                    const files = await fetchFiles('');
                    if (disposed) return;
                    state.files = files;
                } catch (error) {
                    if (disposed) return;
                    if (!refused(error)) throw error;
                    panel.replaceChildren(joinCallout());
                    return;
                }
            }
            if (state.files.rows.length) paintFiles(panel);
            else panel.replaceChildren(kit.empty({ icon: 'datasets', title: kit.t('data_empty'), text: kit.t('data_empty_text') }));
        }

        // ---- leaderboard ------------------------------------------------------------------------------------------------
        // The score keeps the precision Kaggle sends.
        function score(value) {
            const text = String(value ?? '');
            const match = /^-?\d+(?:\.(\d+))?$/.exec(text);
            if (!match) return text;
            const digits = Math.min(match[1]?.length || 0, 20);
            return kit.number(Number(text), { minimumFractionDigits: digits, maximumFractionDigits: digits });
        }

        async function fetchBoard(token) {
            const parameters = { competitionName: slug, pageSize: BOARD_PAGE };
            if (token) parameters.pageToken = token;
            const data = await kit.op('competitions', 'get_leaderboard', parameters);
            return { rows: data?.submissions || data?.items || [], next: data?.nextPageToken || data?.pageToken || '' };
        }

        const youMark = () => h('span', { class: 'kg-you', text: kit.t('you') });
        const isMine = rank => rank === Number(info().userRank);

        function boardRow(row, rank) {
            return h('tr', { class: isMine(rank) ? 'is-me' : null, data: { rank: String(rank) } },
                h('td', { class: 'kg-cell-rank', text: kit.number(rank) }),
                h('th', { scope: 'row', class: 'kg-cell-team' }, row.teamName, isMine(rank) ? youMark() : null),
                h('td', { class: 'kg-cell-when', text: kit.ago(row.submissionDate) }),
                h('td', { class: 'kg-cell-score', text: score(row.score) }));
        }

        // Read in rank order; the style sheet puts the first place in the middle.
        function podium(rows) {
            return h('ol', { class: 'kg-podium', 'aria-label': kit.t('top_three') }, rows.map((row, index) => h('li', { class: 'kg-step' + (isMine(index + 1) ? ' is-me' : ''), data: { rank: String(index + 1) } },
                h('em', { text: kit.number(index + 1) }),
                h('b', { title: row.teamName, text: row.teamName }),
                h('span', { text: score(row.score) }),
                isMine(index + 1) ? youMark() : null)));
        }

        // The own place outside the loaded rows stands alone at the end: it is never sorted in between.
        function ownRows(loaded) {
            const rank = Number(info().userRank);
            if (!rank || rank <= loaded) return [];
            const teams = info().teamCount;
            return [
                h('tr', { class: 'kg-gap', 'aria-hidden': 'true' }, h('td', { colspan: '4', text: '⋯' })),
                h('tr', { class: 'is-me is-apart', data: { rank: String(rank) } },
                    h('td', { class: 'kg-cell-rank', text: kit.number(rank) }),
                    h('th', { scope: 'row', class: 'kg-cell-team', colspan: '3', text: teams ? kit.t('your_place_of', kit.number(teams)) : kit.t('your_place') }))
            ];
        }

        function boardTable(rows, top) {
            const body = h('tbody', {}, rows.slice(top).map((row, index) => boardRow(row, top + index + 1)), ownRows(rows.length));
            if (!body.children.length) return null;
            return h('div', { class: 'kg-scroll-x' }, h('table', { class: 'kg-table is-board' },
                h('thead', {}, h('tr', {},
                    h('th', { scope: 'col', class: 'kg-cell-rank', text: kit.t('rank') }),
                    h('th', { scope: 'col', text: kit.t('team') }),
                    h('th', { scope: 'col', class: 'kg-cell-when', text: kit.t('last_submission') }),
                    h('th', { scope: 'col', class: 'kg-cell-score', text: kit.t('score') }))),
                body));
        }

        function paintBoard(main) {
            const rows = state.board.rows;
            if (!rows.length) {
                main.replaceChildren(kit.empty({ icon: 'benchmarks', title: kit.t('board_empty'), text: kit.t('board_empty_text') }));
                return;
            }
            const top = rows.length >= 3 ? 3 : 0;
            const more = state.board.next ? kit.button({ key: 'load_more', action: 'load_more', onClick: async () => {
                const answer = await fetchBoard(state.board.next);
                if (disposed) return;
                state.board = { rows: state.board.rows.concat(answer.rows), next: answer.next };
                paintBoard(main);
                main.querySelector('[data-action="load_more"], [data-action="download_board"]')?.focus({ preventScroll: true });
            } }) : null;
            const file = kit.button({ key: 'download_board', icon: 'down', variant: 'quiet', action: 'download_board', reason: kit.can('download', 'download_leaderboard'),
                onClick: opens(() => download('download_leaderboard', { competitionName: slug }, slug + '-leaderboard.zip', kit.t('leaderboard') + ': ' + titleText())) });
            main.replaceChildren(...[
                top ? podium(rows.slice(0, top)) : null,
                boardTable(rows, top),
                h('div', { class: 'kg-more' }, more, file)
            ].filter(Boolean));
        }

        async function loadBoard(panel) {
            if (!state.board) {
                const board = await fetchBoard('');
                if (disposed) return;
                state.board = board;
            }
            const main = h('div', { class: 'kg-stack' });
            paintBoard(main);
            panel.replaceChildren(window.KaggleItem.columns(kit, main, sideBox()));
        }

        // ---- own submissions --------------------------------------------------------------------------------------------
        function statusOf(value) {
            const text = String(value || '');
            if (/error/i.test(text)) return ['bad', kit.t('submission_error')];
            if (/pending/i.test(text)) return ['info', kit.t('submission_pending')];
            return /complete/i.test(text) ? ['ok', kit.t('submission_complete')] : ['muted', text];
        }

        async function fetchSubmissions(token) {
            const parameters = { competitionName: slug, sortBy: 'SUBMISSION_SORT_BY_DATE', pageSize: SUBMISSION_PAGE };
            if (token) parameters.pageToken = token;
            const data = await kit.op('competitions', 'list_submissions', parameters);
            return { rows: data?.submissions || data?.items || [], next: data?.nextPageToken || data?.pageToken || '' };
        }

        function limitsText() {
            const left = Number(state.limits?.numAllowedNow);
            if (!state.limits || !Number.isFinite(left)) return '';
            const total = Number(info().maxDailySubmissions);
            return total ? kit.t('submit_left_of', kit.number(left), kit.number(total)) : kit.t('submit_left', kit.number(left));
        }

        function submissionRow(row, withPrivate) {
            const [tone, word] = statusOf(row.status);
            const cell = (label, className, content) => h('td', { class: className, data: { label } }, content);
            return h('tr', { data: { submission: String(row.ref) } },
                h('th', { scope: 'row', class: 'kg-cell-file' },
                    h('b', { text: row.fileName }),
                    row.description ? h('small', { text: row.description }) : null,
                    row.errorDescription ? h('small', { class: 'kg-cell-error', text: row.errorDescription }) : null),
                cell(kit.t('status'), 'kg-cell-state', h('span', { class: 'kg-state', data: { tone }, text: word })),
                cell(kit.t('public_score'), 'kg-cell-score', score(row.publicScore)),
                withPrivate ? cell(kit.t('private_score'), 'kg-cell-score', score(row.privateScore)) : null,
                cell(kit.t('submitted'), 'kg-cell-when', kit.ago(row.date)));
        }

        function paintSubmissions(panel) {
            const rows = state.submissions.rows;
            const toolbar = h('div', { class: 'kg-toolbar' },
                h('p', { class: 'kg-limits', data: { note: 'limits' }, text: limitsText() }),
                kit.button({ key: 'refresh', icon: 'refresh', action: 'refresh_submissions', onClick: refreshSubmissions }));
            if (!rows.length) {
                panel.replaceChildren(h('div', { class: 'kg-stack' }, toolbar, kit.empty({ icon: 'cloud', title: kit.t('submissions_empty'), text: kit.t('submissions_empty_text') })));
                return;
            }
            const withPrivate = rows.some(row => row.privateScore);
            const column = (key, className) => h('th', { scope: 'col', class: className, text: kit.t(key) });
            const more = state.submissions.next ? kit.button({ key: 'load_more', action: 'load_more', onClick: async () => {
                const answer = await fetchSubmissions(state.submissions.next);
                if (disposed) return;
                state.submissions = { rows: state.submissions.rows.concat(answer.rows), next: answer.next };
                paintSubmissions(panel);
            } }) : null;
            panel.replaceChildren(h('div', { class: 'kg-stack' }, toolbar,
                h('table', { class: 'kg-table is-submissions' },
                    h('thead', {}, h('tr', {}, column('file'), column('status'), column('public_score', 'kg-cell-score'), withPrivate ? column('private_score', 'kg-cell-score') : null, column('submitted', 'kg-cell-when'))),
                    h('tbody', {}, rows.map(row => submissionRow(row, withPrivate)))),
                h('div', { class: 'kg-more' }, more)));
        }

        async function loadSubmissions(panel) {
            if (!entered()) {
                panel.replaceChildren(joinCallout());
                return;
            }
            if (!state.submissions) {
                try {
                    const submissions = await fetchSubmissions('');
                    if (disposed) return;
                    state.submissions = submissions;
                } catch (error) {
                    if (disposed) return;
                    if (!refused(error)) throw error;
                    panel.replaceChildren(joinCallout());
                    return;
                }
            }
            paintSubmissions(panel);
        }

        // The limits belong to the head, the side box and the submissions toolbar.
        function paintLimits() {
            paintHead();
            sides.forEach(paintSide);
            const toolbarText = frame?.root.querySelector('[data-note="limits"]');
            if (toolbarText) toolbarText.textContent = limitsText();
        }

        async function loadLimits() {
            try {
                const limits = await kit.op('competitions', 'get_submission_limits', { competitionName: slug });
                if (disposed) return;
                state.limits = limits;
            } catch (error) {
                // The page works without the numbers; Kaggle decides when something is sent.
                if (disposed || error.name === 'AbortError' || refused(error)) return;
                state.limits = null;
            }
            paintLimits();
        }

        async function refreshSubmissions() {
            state.submissions = null;
            frame.reload('submissions');
            await loadLimits();
        }

        // ---- notebooks and discussion -----------------------------------------------------------------------------------
        async function loadNotebooks(panel) {
            if (!state.notebooks) {
                const data = await kit.op('notebooks', 'list_kernels', { competition: slug, sortBy: 'HOTNESS', pageSize: 20 });
                if (disposed) return;
                state.notebooks = data?.kernels || data?.items || [];
            }
            panel.replaceChildren(state.notebooks.length
                ? h('div', { class: 'kg-grid' }, state.notebooks.map(item => window.KaggleCards.notebook(item, kit)))
                : kit.empty({ icon: 'notebooks', title: kit.t('competition_notebooks_empty'), text: kit.t('competition_notebooks_empty_text') }));
        }

        function loadDiscussion(panel) {
            talk?.dispose();
            talk = window.KaggleTalk.list(kit, { domain: 'competitions', ref: slug, state: state.talk || (state.talk = {}) });
            panel.replaceChildren(talk);
        }

        // ---- page -------------------------------------------------------------------------------------------------------
        const tabs = [
            { id: 'overview', key: 'tab_overview', load: loadOverview },
            { id: 'data', key: 'tab_data', load: loadData, skeleton: 'row' },
            { id: 'leaderboard', key: 'leaderboard', load: loadBoard, skeleton: 'row' },
            { id: 'submissions', key: 'my_submissions', load: loadSubmissions, skeleton: 'row' },
            { id: 'notebooks', key: 'notebooks', load: loadNotebooks, skeleton: 'card' },
            { id: 'discussion', key: 'tab_discussion', load: loadDiscussion, skeleton: 'row' }
        ];

        function build() {
            kit.titles.set(slug, titleText());
            frame = window.KaggleItem.frame(kit, {
                kind: 'competitions',
                seed: slug,
                title: titleText(),
                overlay,
                menu,
                tabs,
                active: route.tab,
                state,
                onTab: id => { route.tab = id; }
            });
            frame.root.classList.add('kg-competition');
            frame.root.querySelector('.kg-item-head').after(headNote);
            host.append(frame.root);
            paintHead();
        }

        async function loadCompetition() {
            try {
                const answer = await kit.op('competitions', 'get_competition', { competitionName: slug });
                if (disposed) return;
                const before = entered();
                state.competition = answer;
                state.complete = true;
                kit.titles.set(slug, titleText());
                paintLimits();
                if (before !== entered()) ['data', 'submissions'].forEach(id => frame.reload(id));
                // A leaderboard drawn before the rank was known marks it now; its rows are kept.
                if (state.board) frame.reload('leaderboard');
            } catch (error) {
                if (disposed || error.name === 'AbortError') return;
                headNote.replaceChildren(kit.failure(error, loadCompetition));
            }
        }

        const unavailable = kit.can('read');
        if (unavailable) {
            host.append(kit.empty({ icon: 'competitions', title: titleText(), text: unavailable,
                action: kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'primary', action: 'open_settings' }) }));
        } else {
            build();
            if (!state.complete) loadCompetition();
            if (entered()) loadLimits();
            // A submission that finishes while the page is open changes the list and what is left for today.
            const seen = new Set();
            const finished = job => /^create_(code_)?submission$/.test(job.operation) && job.subject?.ref === slug && !kit.hub.isActive(job) && !seen.has(job.id);
            const note = jobs => {
                const news = jobs.filter(finished);
                news.forEach(job => seen.add(job.id));
                return news.length > 0;
            };
            const refresh = () => { refreshSubmissions().catch(error => kit.fail(error)); };
            // What was finished before the page opened is no news, even when the job list arrives later.
            let known = kit.hub.loaded;
            note(kit.hub.jobs());
            offs.push(kit.hub.on('job', job => { if (note([job])) refresh(); }));
            offs.push(kit.hub.on('jobs', jobs => {
                if (note(jobs) && known) refresh();
                known = true;
            }));
            offs.push(kit.hub.on('status', paintHead));
        }

        return {
            dispose() {
                disposed = true;
                offs.forEach(off => off());
                talk?.dispose();
                sides.clear();
            },
            search: () => (talk?.getClientRects().length ? talk.focusSearch() : false)
        };
    }

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.competition = { mount };
})();
