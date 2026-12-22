// Item pages of datasets, models and notebooks. The head is drawn at once from the list row and refined by the
// detail call; every tab loads on its own. Benchmarks and forum topics register their own mount in KaggleItemPages.
(function () {
    'use strict';

    const REFERENCE = /^[A-Za-z0-9_-]+\/[A-Za-z0-9_.-]+$/;
    // Kaggle answers a read of a missing resource like a denied one; the server passes that on as text.
    const MISSING = /HTTP 404|denied access|not found/i;
    const CELL_STEP = 60;
    const LOG_LINES = 2000;
    const SOURCE_KINDS = [
        ['competitionDataSources', 'competitions', 'br_source_competition'],
        ['datasetDataSources', 'datasets', 'br_source_dataset'],
        ['modelDataSources', 'models', 'br_source_model'],
        ['kernelDataSources', 'notebooks', 'br_source_notebook']
    ];

    const baseName = path => String(path).split('/').pop();
    const isMissing = error => error.status === 404 || MISSING.test(error.server || '');
    const versionOf = value => (Number.isSafeInteger(Number(value)) && Number(value) > 0 ? Number(value) : null);

    function notFound(host, route, kit) {
        const domain = ['datasets', 'models', 'notebooks'].includes(route.domain) ? route.domain : '';
        const box = kit.empty({
            icon: domain || 'info',
            title: kit.t('it_not_found'),
            text: kit.t('it_not_found_text'),
            action: domain
                ? { key: 'it_back_to_list', icon: 'back', action: 'go_list', onClick: () => { kit.go({ page: 'browse', domain }); } }
                : { key: 'home', icon: 'home', action: 'go_home', onClick: () => { kit.go({ page: 'home' }); } }
        });
        box.dataset.state = 'not-found';
        host.replaceChildren(box);
    }

    // What every kind of item page needs: the frame, the detail call, paged lists and the note under a blocked action.
    function page(host, route, kit) {
        const h = kit.h;
        const reference = kit.ref(route.ref);
        const [owner, slug] = reference.split('/');
        const state = route.state || (route.state = {});
        const cleanups = [];
        const context = { host, route, kit, h, reference, owner, slug, state, disposed: false, view: null };
        let pending = null;

        context.onDispose = fn => cleanups.push(fn);
        context.dispose = () => {
            context.disposed = true;
            cleanups.splice(0).forEach(fn => fn());
        };

        // One detail request per visit, kept for Back. A failed one is forgotten, so that retry asks again.
        context.detail = (fetch, refine) => {
            if (!pending) {
                pending = (state.detail ? Promise.resolve(state.detail) : fetch()).then(value => {
                    if (context.disposed) return value;
                    if (!value) throw Object.assign(new Error(kit.t('it_not_found')), { status: 404 });
                    state.detail = value;
                    refine(value);
                    return value;
                }, error => {
                    pending = null;
                    // Without a list row there is nothing else to show of an item Kaggle does not have.
                    if (!context.disposed && !route.item && isMissing(error)) notFound(host, route, kit);
                    throw error;
                });
            }
            return pending;
        };

        // A list with "Load more", kept in state[name] = { rows, next }.
        context.paged = async (panel, name, { fetch, list, empty }) => {
            if (!state[name]) {
                const first = await fetch('');
                if (context.disposed) return;
                state[name] = first;
            }
            const data = state[name];
            if (!data.rows.length) {
                panel.replaceChildren(empty());
                return;
            }
            const view = list();
            const more = h('div', { class: 'kg-more' });
            function paintMore() {
                more.replaceChildren();
                if (!data.next) return;
                more.append(kit.button({ key: 'br_load_more', icon: 'chevron_down', action: 'load_more', onClick: async () => {
                    const next = await fetch(data.next);
                    if (context.disposed) return;
                    data.rows = data.rows.concat(next.rows);
                    data.next = next.next;
                    view.add(next.rows);
                    paintMore();
                } }));
            }
            view.add(data.rows);
            paintMore();
            panel.replaceChildren(view.node, more);
        };

        context.fileTable = (rows, download) => {
            const body = h('tbody', {});
            // Kaggle leaves the size out for some listings (notebook outputs): no empty column then.
            const sizeHead = h('th', { scope: 'col', class: 'kg-cell-num', text: kit.t('size'), hidden: true });
            const node = h('div', { class: 'kg-scroll-x' }, h('table', { class: 'kg-table is-files' },
                h('thead', {}, h('tr', {},
                    h('th', { scope: 'col', text: kit.t('file') }),
                    sizeHead,
                    h('th', { scope: 'col' }, h('span', { class: 'kg-sr-only', text: kit.t('verb_download') })))),
                body));
            const reason = download.reason;
            const add = list => {
                if (sizeHead.hidden && list.some(file => Number(file.totalBytes ?? file.size) >= 0)) {
                    sizeHead.hidden = false;
                    body.querySelectorAll('.kg-cell-num').forEach(cell => { cell.hidden = false; });
                }
                body.append(...list.map(file => {
                const size = Number(file.totalBytes ?? file.size);
                return h('tr', { class: 'kg-file', data: { file: file.name } },
                    h('td', { class: 'kg-cell-file' }, h('b', { text: file.name })),
                    h('td', { class: 'kg-cell-num', text: size >= 0 ? kit.bytes(size) : '', hidden: sizeHead.hidden }),
                    h('td', { class: 'kg-cell-action' }, kit.button({ icon: 'down', title: reason || kit.t('br_download_name', file.name), variant: 'quiet', size: 'small', action: 'download_file', reason, onClick: () => { download.run(file); } })));
                }));
            };
            if (rows) add(rows);
            return { node, add };
        };

        context.tags = list => {
            const names = (list || []).map(tag => tag.name || tag).filter(Boolean);
            return names.length ? h('ul', { class: 'kg-taglist', 'aria-label': kit.t('br_tags') }, names.map(name => h('li', { text: name }))) : null;
        };

        context.description = (text, url) => (text
            ? kit.markdown(text, { base: url || 'https://www.kaggle.com/' })
            : h('p', { class: 'kg-muted', text: kit.t('it_no_description') }));

        context.talk = (panel, domain) => {
            context.topics?.dispose();
            context.topics = window.KaggleTalk.list(kit, { domain, ref: reference, state: state.talk || (state.talk = {}) });
            panel.replaceChildren(context.topics);
        };

        context.siteLink = (domain, variant) => {
            const href = kit.site(domain, reference);
            return href ? kit.link({ key: 'open_on_kaggle', href, icon: 'out', variant, action: 'open_on_kaggle' }) : null;
        };

        context.menu = () => [{ key: 'copy', icon: 'copy', action: 'menu_copy', run: () => kit.copy(reference) }];

        // A disabled main action says why, with the way to the settings.
        context.blocked = reason => {
            const root = context.view.root;
            root.querySelector('.kg-item-note')?.remove();
            if (!reason) return;
            root.querySelector('.kg-item-head').after(h('div', { class: 'kg-item-note' },
                kit.icon('lock'),
                h('span', { text: reason }),
                kit.link({ key: 'open_settings', href: '/config#kaggle', icon: 'settings', variant: 'quiet', action: 'open_settings' })));
        };

        context.frame = options => {
            context.view = window.KaggleItem.frame(kit, {
                seed: reference,
                active: route.tab,
                state,
                menu: context.menu,
                onTab: id => { route.tab = id; },
                ...options
            });
            host.replaceChildren(context.view.root);
            return context.view;
        };

        return context;
    }

    // ---- datasets ------------------------------------------------------------------------------------------------------
    function dataset(context) {
        const { kit, h, route, reference, owner, slug, state } = context;
        const ids = { ownerSlug: owner, datasetSlug: slug };
        let info = state.detail || route.item || {};
        const title = () => info.title || route.title || reference;
        const byline = () => info.subtitle || info.ownerRef || owner;
        const detail = () => context.detail(() => kit.op('datasets', 'get_dataset', ids), refine);

        function actions() {
            const reason = kit.can('download', 'download_dataset');
            const download = kit.button({ key: 'download_to_project', icon: 'down', variant: 'primary', action: 'download_to_project', reason, onClick: () => { window.KaggleCards.downloadDataset(kit, { ref: reference, title: title() }); } });
            return [download, context.siteLink('datasets', 'secondary')];
        }

        const facts = () => (info.isPrivate ? [{ icon: 'lock', text: kit.t('private') }] : []);

        function refine(value) {
            info = value;
            kit.titles.set(reference, title());
            context.view.setTitle(title());
            context.view.setByline(byline());
            context.view.setFacts(facts());
            context.view.setTabCount('notebooks', value.kernelCount || undefined);
            context.view.setTabCount('discussion', value.topicCount || undefined);
        }

        function quality(rating) {
            if (!(rating > 0)) return null;
            const tone = rating >= 0.7 ? 'ok' : rating >= 0.4 ? 'warn' : 'bad';
            const score = kit.number(rating * 10, { maximumFractionDigits: 1 });
            return h('div', { class: 'kg-quality' },
                kit.ring({ value: rating, tone, label: score, size: 56 }),
                h('div', {}, h('b', { text: kit.t('br_quality') }), h('small', { text: kit.t('br_quality_by') })));
        }

        async function about(panel) {
            const value = await detail();
            const side = h('div', { class: 'kg-side-stack' },
                quality(Number(value.usabilityRating)),
                window.KaggleItem.side(kit, '', [
                    [kit.t('br_by'), value.ownerName || value.ownerRef || owner],
                    [kit.t('size'), kit.bytes(value.totalBytes)],
                    [kit.t('votes'), kit.count(value.voteCount)],
                    [kit.t('downloads'), kit.count(value.downloadCount)],
                    [kit.t('version'), kit.number(value.currentVersionNumber)],
                    [kit.t('br_updated'), kit.ago(value.lastUpdated)],
                    [kit.t('license'), value.licenseName]
                ]),
                context.tags(value.tags));
            panel.replaceChildren(window.KaggleItem.columns(kit, context.description(value.description, value.url), side));
        }

        function files(panel) {
            const reason = kit.can('download', 'download_dataset');
            const download = { reason, run: file => window.KaggleTransfers.download(kit, { domain: 'datasets', operation: 'download_dataset', parameters: { ...ids, fileName: file.name }, fileName: baseName(file.name), title: title() + ' · ' + file.name }) };
            return context.paged(panel, 'files', {
                fetch: async token => {
                    const data = await kit.op('datasets', 'list_dataset_files', token ? { ...ids, pageToken: token } : ids);
                    return { rows: data?.datasetFiles || data?.files || [], next: data?.nextPageToken || '' };
                },
                list: () => context.fileTable(null, download),
                empty: () => kit.empty({ icon: 'file', title: kit.t('br_no_files') })
            });
        }

        function notebooks(panel) {
            const grid = h('div', { class: 'kg-grid' });
            return context.paged(panel, 'notebooks', {
                fetch: async token => {
                    const values = { dataset: reference, sortBy: 'VOTE_COUNT' };
                    if (token) values.pageToken = token;
                    const data = await kit.op('notebooks', 'list_kernels', values);
                    return { rows: data?.kernels || [], next: data?.nextPageToken || '' };
                },
                list: () => ({ node: grid, add: rows => grid.append(...rows.map(row => window.KaggleCards.notebook(row, kit))) }),
                empty: () => kit.empty({ icon: 'notebooks', title: kit.t('br_no_notebooks'), text: kit.t('br_no_notebooks_text') })
            });
        }

        context.frame({
            kind: 'datasets',
            title: title(),
            byline: byline(),
            facts: facts(),
            actions: actions(),
            tabs: [
                { id: 'about', key: 'br_tab_about', load: about },
                { id: 'files', key: 'files', skeleton: 'row', skeletonCount: 4, load: files },
                { id: 'notebooks', key: 'notebooks', skeleton: 'card', skeletonCount: 3, load: notebooks },
                { id: 'discussion', key: 'br_tab_discussion', skeleton: 'row', load: panel => context.talk(panel, 'datasets') }
            ]
        });
        if (state.detail) refine(state.detail);
        else detail().catch(() => {});
        return () => {
            context.view.setActions(actions());
            context.blocked(kit.can('download', 'download_dataset'));
        };
    }

    // ---- models --------------------------------------------------------------------------------------------------------
    function model(context) {
        const { kit, h, route, reference, owner, slug, state } = context;
        const ids = { ownerSlug: owner, modelSlug: slug };
        let info = state.detail || route.item || {};
        const title = () => info.title || route.title || reference;
        const byline = () => info.subtitle || info.author || owner;
        const facts = () => (info.isPrivate ? [{ icon: 'lock', text: kit.t('private') }] : []);
        const detail = () => context.detail(() => kit.op('models', 'get_model', ids), refine);
        const operation = 'download_model_instance_version';

        function actions() {
            const variants = kit.button({ key: 'br_choose_variant', icon: 'down', variant: 'primary', action: 'choose_variant', onClick: () => context.view.select('variants') });
            return [variants, context.siteLink('models', 'secondary')];
        }

        function refine(value) {
            info = value;
            kit.titles.set(reference, title());
            context.view.setTitle(title());
            context.view.setByline(byline());
            context.view.setFacts(facts());
        }

        async function about(panel) {
            const value = await detail();
            const frameworks = [...new Set((value.instances || []).map(entry => window.KaggleCards.framework(entry.framework).label))];
            const side = h('div', { class: 'kg-side-stack' },
                window.KaggleItem.side(kit, '', [
                    [kit.t('br_by'), value.author || owner],
                    [kit.t('votes'), kit.count(value.voteCount)],
                    [kit.t('br_updated'), kit.ago(value.updateTime)],
                    [kit.t('framework'), frameworks.join(', ')]
                ]),
                context.tags(value.tags));
            panel.replaceChildren(window.KaggleItem.columns(kit, context.description(value.description, value.url), side));
        }

        function download(target, versionNumber, path) {
            const parameters = { ...target.parameters, versionNumber };
            if (path) parameters.path = path;
            const fileName = path ? baseName(path) : slug + '-' + target.parameters.instanceSlug + '-v' + versionNumber + '.tar.gz';
            return window.KaggleTransfers.download(kit, { domain: 'models', operation, parameters, fileName, title: title() + ' · ' + target.label + ' · ' + kit.t('version_n', versionNumber) });
        }

        function downloadButton(target, versionNumber, small) {
            const reason = target.reason;
            return kit.button({ key: 'verb_download', icon: 'down', size: 'small', variant: small ? 'quiet' : '', action: 'download_variant', reason, onClick: () => { download(target, versionNumber); } });
        }

        async function fileList(box, target, versionNumber) {
            const data = await kit.op('models', 'list_model_instance_version_files', { ...target.parameters, versionNumber });
            const rows = data?.files || [];
            if (context.disposed) return;
            box.replaceChildren(rows.length
                ? context.fileTable(rows, { reason: target.reason, run: file => download(target, versionNumber, file.name) }).node
                : kit.empty({ icon: 'file', title: kit.t('br_no_files') }));
        }

        async function versionList(box, target) {
            const data = await kit.op('models', 'list_model_instance_versions', target.parameters);
            const rows = data?.versionList || [];
            if (context.disposed) return;
            if (!rows.length) {
                box.replaceChildren(kit.empty({ icon: 'models', title: kit.t('br_no_versions') }));
                return;
            }
            box.replaceChildren(h('ul', { class: 'kg-versions' }, rows.map(entry => {
                const number = versionOf(entry.versionNumber);
                const note = [kit.date(entry.creationDate), entry.versionNotes].filter(Boolean).join(' · ');
                return h('li', { data: { version: String(number) } },
                    h('div', {}, h('b', { text: kit.t('version_n', number) }), note ? h('small', { text: note }) : null),
                    number ? downloadButton(target, number, true) : null);
            })));
        }

        // A button that opens a region below the variant and loads it the first time.
        function expander(key, action, load) {
            const region = h('div', { class: 'kg-variant-more', data: { region: action } });
            region.hidden = true;
            let loaded = false;
            const run = async () => {
                loaded = true;
                region.replaceChildren(kit.skeleton('row', 2));
                try {
                    await load(region);
                } catch (error) {
                    if (!context.disposed && error.name !== 'AbortError') region.replaceChildren(kit.failure(error, run));
                }
            };
            const button = kit.button({ key, icon: 'chevron_down', size: 'small', action, onClick: () => {
                region.hidden = !region.hidden;
                button.setAttribute('aria-expanded', String(!region.hidden));
                if (!region.hidden && !loaded) run();
            } });
            button.setAttribute('aria-expanded', 'false');
            return { button, region };
        }

        function variant(entry) {
            const framework = window.KaggleCards.framework(entry.framework);
            const number = versionOf(entry.versionNumber);
            const target = {
                label: framework.label + ' · ' + entry.slug,
                parameters: { ...ids, framework: framework.value, instanceSlug: entry.slug },
                reason: framework.value ? kit.can('download', operation) : kit.t('br_framework_unknown')
            };
            const files = number ? expander('files', 'variant_files', box => fileList(box, target, number)) : null;
            const versions = framework.value ? expander('br_versions', 'variant_versions', box => versionList(box, target)) : null;
            const size = Number(entry.totalUncompressedBytes);
            return h('article', { class: 'kg-variant', data: { variant: entry.slug } },
                h('div', { class: 'kg-variant-head' },
                    h('div', { class: 'kg-variant-name' },
                        h('h3', {}, h('span', { text: framework.label }), h('span', { class: 'kg-variant-slug', text: entry.slug })),
                        h('div', { class: 'kg-facts' }, window.KaggleCards.facts(kit, [
                            { label: kit.t('version'), text: number ? kit.t('version_n', number) : '' },
                            { icon: 'size', label: kit.t('size'), text: size > 0 ? kit.bytes(size) : '' },
                            { icon: 'file', label: kit.t('license'), text: entry.licenseName }
                        ]))),
                    h('div', { class: 'kg-actions' }, number ? downloadButton(target, number, false) : null, files?.button, versions?.button)),
                entry.overview && entry.overview !== info.subtitle ? h('p', { class: 'kg-muted', text: entry.overview }) : null,
                files?.region,
                versions?.region);
        }

        function variants(panel) {
            const list = h('div', { class: 'kg-variants' });
            return context.paged(panel, 'variants', {
                fetch: async token => {
                    const data = await kit.op('models', 'list_model_instances', token ? { ...ids, pageToken: token } : ids);
                    return { rows: data?.instances || [], next: data?.nextPageToken || '' };
                },
                list: () => ({ node: list, add: rows => list.append(...rows.map(variant)) }),
                empty: () => kit.empty({ icon: 'models', title: kit.t('br_no_variants') })
            });
        }

        context.frame({
            kind: 'models',
            title: title(),
            byline: byline(),
            facts: facts(),
            actions: actions(),
            tabs: [
                { id: 'about', key: 'br_tab_about', load: about },
                { id: 'variants', key: 'br_variants', skeleton: 'row', skeletonCount: 3, load: variants },
                { id: 'discussion', key: 'br_tab_discussion', skeleton: 'row', load: panel => context.talk(panel, 'models') }
            ]
        });
        if (state.detail) refine(state.detail);
        else detail().catch(() => {});
        return () => {
            context.view.setActions(actions());
            context.view.reload('variants');
        };
    }

    // ---- notebooks ---------------------------------------------------------------------------------------------------
    function notebook(context) {
        const { kit, h, route, reference, owner, slug, state } = context;
        const ids = { userName: owner, kernelSlug: slug };
        const model = window.KaggleNotebookModel;
        let info = state.detail?.metadata || route.item || {};
        let renderer = null;
        let sessionPending = null;
        const title = () => info.title || route.title || reference;
        const byline = () => [info.author || owner, window.KaggleCards.language(info.language), info.lastRunTime ? kit.t('br_ran', kit.ago(info.lastRunTime)) : ''].filter(Boolean).join(' · ');
        const facts = () => [
            { icon: 'vote', label: kit.t('votes'), text: info.totalVotes ? kit.count(info.totalVotes) : '' },
            { label: kit.t('version'), text: info.currentVersionNumber ? kit.t('version_n', info.currentVersionNumber) : '' },
            info.enableGpu ? { class: 'kg-gpu', text: 'GPU' } : null,
            info.isPrivate ? { icon: 'lock', text: kit.t('private') } : null
        ];
        const fetchKernel = () => kit.op('notebooks', 'get_kernel', ids).then(value => (value?.metadata || value?.blob ? value : null));
        const detail = () => context.detail(fetchKernel, refine);

        // The output renderer paints HTML frames with theme colours; it has to repaint when the theme changes.
        function outputRenderer() {
            if (renderer) return renderer;
            renderer = window.KaggleNotebookOutput.create({ kit, model });
            const themes = new MutationObserver(() => renderer.retheme());
            themes.observe(document.body, { attributes: true, attributeFilter: ['data-theme', 'data-scheme', 'data-fruity-mode'] });
            context.onDispose(() => {
                themes.disconnect();
                renderer.dispose();
            });
            return renderer;
        }

        function actions() {
            const reason = kit.can('write');
            const bring = kit.button({ key: 'import_to_project', icon: 'down', variant: 'primary', action: 'import_to_project', reason, onClick: () => { window.KaggleTransfers.importNotebook(kit, { ref: reference, title: title() }); } });
            return [bring, context.siteLink('notebooks', 'secondary')];
        }

        function sourcesOf(metadata) {
            return SOURCE_KINDS.flatMap(([field, domain, label]) => (metadata?.[field] || []).map(entry => ({ domain, label, ref: String(entry) })));
        }

        function refine(value) {
            info = { ...info, ...value.metadata };
            kit.titles.set(reference, title());
            context.view.setTitle(title());
            context.view.setByline(byline());
            context.view.setFacts(facts());
            context.view.setTabCount('sources', sourcesOf(value.metadata).length || undefined);
        }

        // ---- preview --------------------------------------------------------------------------------------------------
        const codeBlock = (source, language) => h('pre', { class: 'kg-source' }, h('code', {}, kit.code(source, language)));

        function cell(entry, language) {
            const source = model.textOf(entry.source);
            if (entry.cell_type === 'markdown') return h('div', { class: 'kg-preview-cell is-markdown' }, kit.markdown(source));
            if (entry.cell_type !== 'code') return source ? h('div', { class: 'kg-preview-cell' }, codeBlock(source, 'text')) : null;
            const outputs = h('div', { class: 'kg-outputs' });
            if (entry.outputs?.length) outputRenderer().mount(outputs).sync(entry);
            if (!source && !entry.outputs?.length) return null;
            return h('div', { class: 'kg-preview-cell is-code' }, source ? codeBlock(source, language) : null, outputs);
        }

        function cells(document, language) {
            const list = h('div', { class: 'kg-notebook kg-preview' });
            const more = h('div', { class: 'kg-more' });
            let shown = 0;
            const grow = () => {
                list.append(...document.cells.slice(shown, shown + CELL_STEP).map(entry => cell(entry, language)).filter(Boolean));
                shown += CELL_STEP;
                more.replaceChildren();
                if (shown < document.cells.length) more.append(kit.button({ key: 'br_load_more', icon: 'chevron_down', action: 'load_more', onClick: grow }));
            };
            grow();
            return [list, more];
        }

        function source(value) {
            const blob = value.blob || {};
            const script = String(blob.kernelType || value.metadata?.kernelType || '').toLowerCase() === 'script';
            const text = model.textOf(blob.source);
            const language = String(blob.language || value.metadata?.language || 'python');
            const empty = () => kit.empty({ icon: 'notebooks', title: kit.t('br_no_source') });
            if (!text) return empty();
            if (script) return h('div', { class: 'kg-notebook kg-preview' }, h('div', { class: 'kg-preview-cell is-code' }, codeBlock(text, language)));
            let document = null;
            try {
                document = JSON.parse(text);
            } catch (_) {}
            if (!Array.isArray(document?.cells)) return h('div', { class: 'kg-notebook kg-preview' }, codeBlock(text, language));
            if (!document.cells.length) return empty();
            model.mergeStoredStreams(document);
            return h('div', { class: 'kg-preview-wrap' }, cells(document, language));
        }

        async function preview(panel) {
            const value = await detail();
            const metadata = value.metadata || {};
            const yesNo = flag => (flag === undefined ? '' : kit.t(flag ? 'yes' : 'no'));
            const side = h('div', { class: 'kg-side-stack' },
                window.KaggleItem.side(kit, '', [
                    [kit.t('br_by'), metadata.author || owner],
                    [kit.t('language'), window.KaggleCards.language(metadata.language)],
                    [kit.t('version'), kit.number(metadata.currentVersionNumber)],
                    [kit.t('br_last_run'), kit.ago(metadata.lastRunTime)],
                    [kit.t('votes'), metadata.totalVotes ? kit.count(metadata.totalVotes) : ''],
                    [kit.t('gpu'), yesNo(metadata.enableGpu)],
                    [kit.t('internet'), yesNo(metadata.enableInternet)]
                ]));
            panel.replaceChildren(window.KaggleItem.columns(kit, source(value), side));
        }

        // ---- output and log ---------------------------------------------------------------------------------------------
        async function latestVersion() {
            const data = await kit.op('notebooks', 'get_kernel', ids);
            return versionOf(data?.metadata?.currentVersionNumber);
        }

        // The files of a session carry no version. The notebook's version is read before and after, and both must agree.
        async function readOutput(token) {
            const before = await latestVersion();
            const data = await kit.op('notebooks', 'list_kernel_session_output', token ? { ...ids, pageToken: token } : ids);
            if (before && (await latestVersion()) !== before) throw new Error(kit.t('version_changed'));
            return { version: before, files: data?.files || [], log: data?.log || '', next: data?.nextPageToken || '' };
        }

        function session() {
            if (state.session) return Promise.resolve(state.session);
            if (!sessionPending) {
                sessionPending = readOutput('').then(value => {
                    state.session = value;
                    return value;
                }).finally(() => { sessionPending = null; });
            }
            return sessionPending;
        }

        function askVersion() {
            const input = h('input', { type: 'number', min: '1', step: '1', inputmode: 'numeric' });
            const field = kit.field({ label: kit.t('version'), control: input, required: true });
            return kit.dialog({ title: kit.t('br_which_version'), body: field, submit: { key: 'continue', run: () => {
                const number = versionOf(input.value);
                if (!number) throw new Error(kit.t('required'));
                return number;
            } } });
        }

        async function downloadOutput(filePath, known) {
            const versionNumber = known || await askVersion();
            if (!versionNumber) return;
            await window.KaggleTransfers.download(kit, {
                domain: 'notebooks',
                operation: 'download_kernel_output',
                parameters: { ownerSlug: owner, kernelSlug: slug, filePath, versionNumber },
                fileName: baseName(filePath),
                title: filePath + ' · ' + kit.t('version_n', versionNumber)
            });
        }

        // A job names the version it produced; newer outputs must not pass for it.
        function otherVersion(panel) {
            panel.replaceChildren(kit.empty({
                icon: 'warn',
                title: kit.t('br_version_gone', route.version),
                text: kit.t('br_version_gone_text'),
                action: { key: 'br_show_latest', icon: 'refresh', action: 'show_latest', onClick: () => {
                    route.version = null;
                    state.session = null;
                    context.view.reload('output');
                } }
            }));
        }

        async function output(panel) {
            const value = await session();
            if (context.disposed) return;
            if (route.version && value.version !== Number(route.version)) {
                state.session = null;
                otherVersion(panel);
                return;
            }
            const reason = kit.can('download', 'download_kernel_output');
            const files = value.files.map(file => ({ ...file, name: file.fileName || file.name }));
            if (!files.length) {
                panel.replaceChildren(kit.empty({ icon: 'file', title: kit.t('br_no_output'), text: kit.t('br_no_output_text') }));
                return;
            }
            const table = context.fileTable(files, { reason, run: file => downloadOutput(file.name, value.version) });
            const more = h('div', { class: 'kg-more' });
            let token = value.next;
            const paintMore = () => {
                more.replaceChildren();
                if (!token) return;
                more.append(kit.button({ key: 'br_load_more', icon: 'chevron_down', action: 'load_more', onClick: async () => {
                    const next = await readOutput(token);
                    if (context.disposed) return;
                    if (next.version !== value.version) throw new Error(kit.t('version_changed'));
                    token = next.next;
                    table.add(next.files.map(file => ({ ...file, name: file.fileName || file.name })));
                    paintMore();
                } }));
            };
            paintMore();
            panel.replaceChildren(h('div', { class: 'kg-stack' },
                value.version ? h('p', { class: 'kg-muted', data: { note: 'version' }, text: kit.t('br_output_of', value.version) }) : null,
                table.node,
                more));
        }

        // The log is a JSON list of stream chunks; anything else is shown as it is.
        function logParts(text) {
            try {
                const rows = JSON.parse(text);
                if (Array.isArray(rows)) return rows.slice(-LOG_LINES).map(row => ({ error: row.stream_name === 'stderr', text: model.stripAnsi(String(row.data || '')) }));
            } catch (_) {}
            return [{ error: false, text: model.stripAnsi(text) }];
        }

        async function log(panel) {
            const value = await session();
            if (context.disposed) return;
            if (!value.log) {
                panel.replaceChildren(kit.empty({ icon: 'jobs', title: kit.t('br_no_log') }));
                return;
            }
            const parts = logParts(value.log);
            const all = parts.map(part => part.text).join('');
            const copy = kit.button({ icon: 'copy', title: kit.t('copy_output'), variant: 'quiet', size: 'small', action: 'copy_log', onClick: () => { kit.copy(all, copy); } });
            panel.replaceChildren(h('div', { class: 'kg-log' }, copy,
                h('pre', { tabindex: '0', 'aria-label': kit.t('br_tab_log') }, parts.map(part => h('span', { class: part.error ? 'is-stderr' : null, text: part.text })))));
        }

        async function sources(panel) {
            const value = await detail();
            const list = sourcesOf(value.metadata);
            if (!list.length) {
                panel.replaceChildren(kit.empty({ icon: 'datasets', title: kit.t('br_no_sources') }));
                return;
            }
            panel.replaceChildren(h('div', { class: 'kg-feed is-sources' }, list.map(entry => {
                const parts = entry.ref.split('/');
                const target = entry.domain === 'competitions' ? parts[parts.length - 1] : parts.slice(0, 2).join('/');
                return h('article', { class: 'kg-row', data: { ref: target } },
                    h('span', { class: 'kg-row-tile', 'aria-hidden': 'true' }, kit.icon(entry.domain)),
                    h('div', { class: 'kg-row-main' },
                        h('h3', {}, h('button', { type: 'button', class: 'kg-card-open', data: { action: 'open_source' }, text: entry.ref, on: { click: () => kit.go({ page: 'item', domain: entry.domain, ref: target }) } })),
                        h('span', { class: 'kg-by', text: kit.t(entry.label) })),
                    kit.icon('chev'));
            })));
        }

        context.frame({
            kind: 'notebooks',
            title: title(),
            byline: byline(),
            facts: facts(),
            actions: actions(),
            tabs: [
                { id: 'preview', key: 'br_tab_preview', skeletonCount: 8, load: preview },
                { id: 'output', key: 'br_tab_output', skeleton: 'row', skeletonCount: 3, load: output },
                { id: 'log', key: 'br_tab_log', load: log },
                { id: 'sources', key: 'br_tab_sources', skeleton: 'row', skeletonCount: 3, load: sources },
                { id: 'discussion', key: 'br_tab_discussion', skeleton: 'row', load: panel => context.talk(panel, 'notebooks') }
            ]
        });
        if (state.detail) refine(state.detail);
        else detail().catch(() => {});
        return () => {
            context.view.setActions(actions());
            context.blocked(kit.can('write'));
        };
    }

    const VIEWS = { datasets: dataset, models: model, notebooks: notebook };
    const BLOCKED = { datasets: kit => kit.can('download', 'download_dataset'), models: kit => kit.can('download', 'download_model_instance_version'), notebooks: kit => kit.can('write') };

    function mount(host, route, kit) {
        const other = window.KaggleItemPages?.[route.domain];
        if (other) return other.mount(host, route, kit);
        const view = VIEWS[route.domain];
        if (!view || !REFERENCE.test(kit.ref(route.ref))) {
            notFound(host, route, kit);
            return {};
        }
        const context = page(host, route, kit);
        const gate = () => [kit.can('read'), kit.can('write'), kit.can('download', 'download_dataset')].join(' ');
        const repaint = view(context);
        context.blocked(BLOCKED[route.domain](kit));
        let last = gate();
        const off = kit.hub.on('status', () => {
            if (gate() === last) return;
            last = gate();
            repaint();
            context.blocked(BLOCKED[route.domain](kit));
        });

        return {
            dispose() {
                off();
                context.topics?.dispose();
                context.dispose();
            },
            search: () => (context.topics?.getClientRects().length ? context.topics.focusSearch() : false)
        };
    }

    window.KagglePages = window.KagglePages || {};
    window.KagglePages.item = { mount };
})();
