// CYD Creator start screen (no project open): describe an app to the agent, start in the designer,
// import a ZIP (when the transfer module of plan 5 is loaded) and the recent projects as cards with a
// picture of their device. The picture is painted at once from the theme and upgraded with the start
// screen of the saved layout when the card scrolls into view. The new-project dialog is
// cyd-creator-newproject.js.
(function () {
    'use strict';

    const P = window.CYDCreatorParts = window.CYDCreatorParts || {};
    const NAME_MAX = 64;
    const THUMB_PARALLEL = 2;
    const THUMB_CACHE = 200;
    // Loaded layouts by project id and version, for the life of the page.
    const layouts = new Map();
    const CET = 'CET-1CEST,M3.5.0,M10.5.0/3';
    // Keys are IANA names plus the ICU legacy names Chrome and Edge report (Asia/Calcutta).
    const ZONES = {
        'Europe/Berlin': CET, 'Europe/Vienna': CET, 'Europe/Zurich': CET, 'Europe/Amsterdam': CET, 'Europe/Brussels': CET,
        'Europe/Paris': CET, 'Europe/Rome': CET, 'Europe/Madrid': CET, 'Europe/Stockholm': CET, 'Europe/Oslo': CET,
        'Europe/Copenhagen': CET, 'Europe/Prague': CET, 'Europe/Warsaw': CET, 'Europe/Luxembourg': CET,
        'Europe/London': 'GMT0BST,M3.5.0/1,M10.5.0', 'Europe/Dublin': 'IST-1GMT0,M10.5.0,M3.5.0/1', 'Europe/Lisbon': 'WET0WEST,M3.5.0/1,M10.5.0',
        'Europe/Athens': 'EET-2EEST,M3.5.0/3,M10.5.0/4', 'Europe/Helsinki': 'EET-2EEST,M3.5.0/3,M10.5.0/4',
        'America/New_York': 'EST5EDT,M3.2.0,M11.1.0', 'America/Chicago': 'CST6CDT,M3.2.0,M11.1.0',
        'America/Denver': 'MST7MDT,M3.2.0,M11.1.0', 'America/Los_Angeles': 'PST8PDT,M3.2.0,M11.1.0',
        'Asia/Tokyo': 'JST-9', 'Asia/Shanghai': 'CST-8', 'Asia/Kolkata': 'IST-5:30', 'Asia/Calcutta': 'IST-5:30', 'UTC': 'UTC0', 'Etc/UTC': 'UTC0'
    };

    // posixTimezone maps the browser's IANA zone to the POSIX TZ string the device firmware needs.
    function posixTimezone(iana) {
        return ZONES[String(iana || '')] || 'UTC0';
    }

    function browserZone() {
        try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (_) { return 'UTC'; }
    }

    function create(inst) {
        const { el, bag } = P.util;
        const t = inst.t;
        const b = bag();
        const state = { projects: [], query: '', seq: 0, disposed: false, loaded: false, active: 0, queue: [] };
        // Cards by project id: kept while nothing about the project changed, so pictures do not flicker.
        const cards = new Map();

        function actionCard(action, icon, titleKey, textKey) {
            return el('button', { type: 'button', class: 'cydc-action-card' + (action === 'new-agent' ? ' cydc-action-card--agent' : ''), dataset: { ccAction: action } },
                el('span', { class: 'cydc-action-plate', 'aria-hidden': 'true' }, P.ui.icon(icon)),
                P.ui.icon('arrow-right', 'cydc-action-arrow'),
                el('strong', { text: t(titleKey) }),
                el('span', { class: 'cydc-action-text', text: t(textKey) }));
        }

        const agentCard = actionCard('new-agent', 'sparkles', 'cyd_creator.home.new_agent', 'cyd_creator.home.new_agent_text');
        const designerCard = actionCard('new-designer', 'layout-design', 'cyd_creator.home.new_designer', 'cyd_creator.home.new_designer_text');
        const importCard = actionCard('import', 'import', 'cyd_creator.home.import', 'cyd_creator.home.import_text');
        const actionGrid = el('div', { class: 'cydc-home-actions' }, agentCard, designerCard, importCard);
        const toolchainHost = el('div', { class: 'cydc-home-toolchain', dataset: { ccToolchain: '' } });
        const filterInput = el('input', { type: 'search', class: 'cydc-input cydc-home-filter', placeholder: t('cyd_creator.home.filter_projects'), 'aria-label': t('cyd_creator.home.filter_projects'), dataset: { ccHomeFilter: '' }, hidden: true });
        const search = el('span', { class: 'cydc-home-search', hidden: true }, P.ui.icon('search'), filterInput);
        const list = el('ul', { class: 'cydc-project-list', dataset: { ccProjects: '' } }, [0, 1, 2].map(() =>
            el('li', { class: 'cydc-skeleton', 'aria-hidden': 'true' }, el('i'), el('i'), el('i'))));
        const listEmpty = el('div', { class: 'cydc-home-empty', hidden: true });
        const readonlyNote = el('p', { class: 'cydc-banner cydc-banner--info', hidden: true },
            el('span', { class: 'cydc-banner-text', text: t('cyd_creator.app.readonly_hint') }), P.ui.icon('eye'));
        const logoPath = '/img/cyd-creator-home.webp';
        const root = el('div', { class: 'cydc-home', dataset: { ccHome: '' } },
            el('header', { class: 'cydc-home-hero' },
                el('h2', { class: 'cydc-home-title', text: t('cyd_creator.home.title') }),
                el('p', { class: 'cydc-home-lead', text: t('cyd_creator.home.lead') })),
            readonlyNote,
            toolchainHost,
            actionGrid,
            el('section', { class: 'cydc-home-recent', 'aria-labelledby': inst.domId('home-recent') },
                el('div', { class: 'cydc-home-recent-head' },
                    el('h3', { id: inst.domId('home-recent'), text: t('cyd_creator.home.recent') }),
                    search),
                listEmpty, list),
            el('img', {
                class: 'cydc-home-logo', src: window.AuraLazyAssets?.versionedURL(logoPath) || logoPath,
                alt: '', width: 768, height: 384, decoding: 'async', draggable: 'false'
            }));

        function boardOf(id) {
            return ((inst.caps && inst.caps.boards) || []).find(x => x.id === id);
        }

        // ── thumbnails ──
        const nextFrame = fn => (typeof requestAnimationFrame === 'function' ? requestAnimationFrame(fn) : fn());

        // picture draws a card's device: the neutral sample of its theme, or the start screen of its
        // layout once that is known.
        function picture(card) {
            const known = layouts.get(card.layoutKey);
            const layout = known && known.project;
            const board = boardOf(card.project.board);
            const orientation = (layout && layout.orientation) || 'landscape';
            const size = P.geometry && typeof P.geometry.screenSize === 'function' ? P.geometry.screenSize(board, orientation) : { w: 320, h: 240 };
            const themeId = (layout && layout.theme) || card.project.theme;
            const theme = ((inst.caps && inst.caps.themes) || []).find(x => x.id === themeId);
            const screens = (layout && Array.isArray(layout.screens) && layout.screens) || [];
            const found = screens.find(x => x && x.id === layout.start_screen) || screens[0] || null;
            // An empty screen would be a blank rectangle: the sample of the theme says more.
            const screen = found && Array.isArray(found.widgets) && found.widgets.length ? found : null;
            const mini = P.thumbs.device({ size, pcb: P.thumbs.pcbOf(card.project.board) });
            card.shot.replaceChildren(mini.el);
            nextFrame(() => {
                if (!state.disposed) P.thumbs.paint(mini.canvas, { theme, size, screen, project: screen ? layout : null });
            });
        }

        function keepLayout(key, value) {
            layouts.set(key, value);
            if (layouts.size > THUMB_CACHE) layouts.delete(layouts.keys().next().value);
        }

        // pump loads queued layouts, THUMB_PARALLEL at a time. An answer for a removed card or a
        // closed start screen is dropped; a failure leaves the sample picture.
        function pump() {
            while (!state.disposed && state.active < THUMB_PARALLEL && state.queue.length) {
                const card = state.queue.shift();
                if (cards.get(card.project.id) !== card) continue;
                if (layouts.has(card.layoutKey)) { picture(card); continue; }
                state.active++;
                Promise.resolve()
                    .then(() => inst.api.getLayout(card.project.id))
                    .then(payload => {
                        if (state.disposed || !payload || !payload.project) return;
                        keepLayout(card.layoutKey, payload);
                        if (cards.get(card.project.id) === card) picture(card);
                    })
                    .catch(() => {})
                    .then(() => { state.active--; pump(); });
            }
        }

        const observer = typeof IntersectionObserver === 'function' ? new IntersectionObserver(entries => {
            entries.forEach(entry => {
                if (!entry.isIntersecting) return;
                observer.unobserve(entry.target);
                const card = entry.target.ccCard;
                if (card) state.queue.push(card);
            });
            pump();
        }) : null;
        // A changed card width changes the device's size: paint again.
        let listWidth = 0;
        const sizes = typeof ResizeObserver === 'function' ? new ResizeObserver(() => {
            const width = list.clientWidth || 0;
            if (width === listWidth) return;
            listWidth = width;
            nextFrame(() => cards.forEach(card => { if (card.node.isConnected) picture(card); }));
        }) : null;
        if (sizes) sizes.observe(list);
        b.add(() => {
            if (observer) observer.disconnect();
            if (sizes) sizes.disconnect();
        });

        // ── project cards ──
        function createCard(project) {
            const badges = [];
            if (project.locked_by_job) badges.push(el('span', { class: 'cydc-tag', dataset: { tone: 'accent' }, text: t('cyd_creator.home.badge_agent') }));
            if (project.has_draft) badges.push(el('span', { class: 'cydc-tag', dataset: { tone: 'warning' }, text: t('cyd_creator.home.badge_draft') }));
            if (project.last_build && project.last_build.status) {
                badges.push(el('span', { class: 'cydc-tag', dataset: { tone: project.last_build.status === 'succeeded' ? 'ok' : (project.last_build.status === 'failed' ? 'danger' : '') }, text: t('cyd_creator.build.status_' + project.last_build.status) }));
            }
            const board = boardOf(project.board);
            const label = board ? board.label : project.board;
            const time = P.format.time(project.updated_at);
            // The card names the model; chip and connector stay in the tooltip and the filter.
            const model = String(label).split(' (')[0];
            const shot = el('span', { class: 'cydc-card-shot', 'aria-hidden': 'true' });
            const open = el('button', { type: 'button', class: 'cydc-project-open', dataset: { ccAction: 'open', ccProjectId: project.id } },
                shot,
                el('span', { class: 'cydc-card-body' },
                    el('span', { class: 'cydc-project-name', text: project.name, title: project.name }),
                    el('span', { class: 'cydc-project-meta', title: [label, P.newProject.themeName(t, project.theme), time].filter(Boolean).join(' · ') },
                        el('span', { class: 'cydc-project-board', text: model }),
                        el('span', { class: 'cydc-project-time', text: time })),
                    badges.length ? el('span', { class: 'cydc-project-badges' }, badges) : null));
            open.addEventListener('click', () => inst.openProject(project.id));
            const locked = inst.readonly || !!project.locked_by_job;
            const rename = P.ui.iconButton({ label: t('cyd_creator.home.rename_project', { name: project.name }), icon: 'rename', dataset: { ccAction: 'rename-project', ccProjectId: project.id }, attrs: locked ? { disabled: true } : null });
            rename.addEventListener('click', () => renameProject(project));
            const del = P.ui.iconButton({ label: t('cyd_creator.home.delete_project', { name: project.name }), icon: 'trash', cls: 'cydc-icon-btn--danger', dataset: { ccAction: 'delete-project', ccProjectId: project.id }, attrs: locked ? { disabled: true } : null });
            del.addEventListener('click', () => deleteProject(project, del));
            const node = el('li', { class: 'cydc-project-row cydc-home-card' }, open, el('div', { class: 'cydc-card-tools' }, rename, del));
            return { project, node, shot, layoutKey: project.id + ':' + (project.version || project.updated_at || '') };
        }

        function cardOf(project) {
            const key = JSON.stringify([project.name, project.board, project.theme, project.updated_at, project.version,
                project.locked_by_job, project.has_draft, project.last_build && project.last_build.status, !!inst.readonly]);
            const known = cards.get(project.id);
            if (known && known.key === key) return known;
            const card = createCard(project);
            card.key = key;
            cards.set(project.id, card);
            picture(card);
            if (observer) {
                card.node.ccCard = card;
                observer.observe(card.node);
            }
            return card;
        }

        function renderEmpty(filtered) {
            listEmpty.replaceChildren(filtered
                ? P.ui.empty({ icon: 'search', text: t('cyd_creator.home.filter_empty') })
                : P.ui.empty({ icon: 'devices', text: t('cyd_creator.home.no_projects') }));
        }

        function renderProjects() {
            const filterable = state.projects.length >= 5;
            filterInput.hidden = !filterable;
            search.hidden = !filterable;
            const q = filterable ? state.query.trim().toLowerCase() : '';
            const boardLabel = id => { const board = boardOf(id); return board ? board.label : id; };
            const visible = q ? state.projects.filter(project => String(project.name || '').toLowerCase().includes(q) || String(boardLabel(project.board)).toLowerCase().includes(q)) : state.projects;
            const ids = new Set(state.projects.map(project => project.id));
            cards.forEach((card, id) => { if (!ids.has(id)) cards.delete(id); });
            listEmpty.hidden = visible.length > 0;
            if (!visible.length) renderEmpty(state.projects.length > 0 && !!q);
            list.replaceChildren(...visible.map(project => cardOf(project).node));
        }

        function renderActions() {
            const ro = !!inst.readonly;
            readonlyNote.hidden = !ro;
            agentCard.disabled = ro;
            designerCard.disabled = ro;
            importCard.hidden = !(P.transfer && typeof P.transfer.importZip === 'function');
            actionGrid.dataset.ccImport = importCard.hidden ? 'false' : 'true';
            importCard.disabled = ro;
        }

        // refresh applies only the newest list answer: an older request that arrives late is dropped.
        async function refresh() {
            if (state.disposed) return;
            const seq = ++state.seq;
            renderActions();
            inst.renderToolchain(toolchainHost);
            try {
                const projects = await inst.api.listProjects();
                if (state.disposed || seq !== state.seq) return;
                state.projects = projects.slice().sort((x, y) => String(y.updated_at || '').localeCompare(String(x.updated_at || '')));
                state.loaded = true;
                renderProjects();
            } catch (err) {
                if (state.disposed || seq !== state.seq) return;
                // The skeletons of a first load that failed give way to the empty list.
                if (!state.loaded) list.replaceChildren();
                inst.notify('error', P.errors.message(t, err));
            }
        }

        // deleteProject keeps the row's button disabled while the DELETE runs, so it is sent once.
        async function deleteProject(project, button) {
            const ok = await inst.confirm({ titleKey: 'cyd_creator.home.delete', bodyKey: 'cyd_creator.home.delete_confirm', vars: { name: project.name }, okKey: 'cyd_creator.home.delete', danger: true });
            if (!ok) return;
            button.disabled = true;
            try {
                await inst.api.deleteProject(project.id);
                await refresh();
            } catch (err) {
                button.disabled = !!inst.readonly || !!project.locked_by_job;
                inst.notify('error', P.errors.message(t, err));
            }
        }

        function field(labelKey, control) {
            return el('label', { class: 'cydc-form-field' }, el('span', { class: 'cydc-form-label', text: t(labelKey) }), control);
        }

        function renameProject(project) {
            if (inst.readonly || project.locked_by_job) return null;
            const input = el('input', { class: 'cydc-input', type: 'text', value: project.name || '', maxlength: String(NAME_MAX), autofocus: true, dataset: { ccField: 'rename-project' } });
            const d = P.dialog.open(inst.root, {
                title: t('cyd_creator.home.rename'),
                body: field('cyd_creator.home.name', input),
                actions: [{ id: 'cancel', label: t('cyd_creator.app.cancel') }, { id: 'ok', label: t('cyd_creator.app.ok'), kind: 'primary' }],
                owner: b,
                async onAction(id, dialog) {
                    if (id !== 'ok') { dialog.close(null); return; }
                    const next = input.value.trim();
                    if (!next) { dialog.setError(t('cyd_creator.home.name_required')); input.focus(); return; }
                    if (next === project.name) { dialog.close(null); return; }
                    dialog.setError('');
                    dialog.setBusy(true);
                    try {
                        const updated = await inst.api.renameProject(project.id, next);
                        if (dialog.closed) { if (!state.disposed) refresh(); return; }
                        dialog.close(updated);
                        await refresh();
                    } catch (err) {
                        if (dialog.closed) { inst.notify('error', P.errors.message(t, err)); return; }
                        dialog.setBusy(false);
                        dialog.setError(P.errors.message(t, err));
                    }
                }
            });
            input.addEventListener('input', () => d.setError(''));
            input.addEventListener('keydown', event => {
                if (event.key === 'Enter' && !event.isComposing) {
                    event.preventDefault();
                    const ok = d.el.querySelector('[data-cc-dialog-action="ok"]');
                    if (ok && !ok.disabled) ok.click();
                }
            });
            input.select();
            return d.promise;
        }

        function openNewProject(mode) {
            if (inst.readonly) return null;
            return P.newProject.open(inst, { mode, owner: b, refresh, disposed: () => state.disposed });
        }

        async function importZip() {
            if (!P.transfer || typeof P.transfer.importZip !== 'function') return;
            try {
                const project = await P.transfer.importZip(inst);
                if (project && project.id) await inst.openProject(project.id);
            } catch (err) {
                inst.notify('error', P.errors.message(t, err));
            }
        }

        b.on(filterInput, 'input', () => { state.query = filterInput.value; renderProjects(); });
        b.on(agentCard, 'click', () => openNewProject('agent'));
        b.on(designerCard, 'click', () => openNewProject('designer'));
        b.on(importCard, 'click', importZip);
        b.add(inst.bus.on('toolchain:changed', () => inst.renderToolchain(toolchainHost)));

        return {
            el: root,
            mount(host) { host.appendChild(root); return refresh(); },
            refresh,
            openNewProject,
            dispose() {
                state.disposed = true;
                b.dispose();
                root.remove();
            }
        };
    }

    P.home = { create, posixTimezone };
    P.home.browserZone = browserZone;
})();
