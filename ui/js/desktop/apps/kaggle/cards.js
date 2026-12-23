// KaggleCards: the cards and rows of Kaggle resources, used by the start page, the browse page and the item pages.
// A card opens its item as a whole; a small menu offers the site, the reference and the main action.
(function () {
    'use strict';

    const DAY = 86400000;
    const SOON_DAYS = 7;
    const OPEN_END_DAYS = 730;
    // Kaggle spells a framework as an enum, in capitals or in camel case: compare letters and digits only.
    const FRAMEWORKS = {
        tensorflow: ['TensorFlow', 'TENSOR_FLOW_2'], tensorflow1: ['TensorFlow 1', 'TENSOR_FLOW_1'], tensorflow2: ['TensorFlow 2', 'TENSOR_FLOW_2'],
        tflite: ['TF Lite', 'TF_LITE'], tfjs: ['TF.js', 'TF_JS'], pytorch: ['PyTorch', 'PY_TORCH'], jax: ['JAX', 'JAX'], flax: ['Flax', 'FLAX'], pax: ['PAX', 'PAX'],
        maxtext: ['MaxText', 'MAX_TEXT'], gemmacpp: ['gemma.cpp', 'GEMMA_CPP'], ggml: ['GGML', 'GGML'], gguf: ['GGUF', 'GGUF'], coral: ['Coral', 'CORAL'],
        scikitlearn: ['scikit-learn', 'SCIKIT_LEARN'], mxnet: ['MXNet', 'MXNET'], onnx: ['ONNX', 'ONNX'], keras: ['Keras', 'KERAS'], transformers: ['Transformers', 'TRANSFORMERS'],
        api: ['API', 'API'], other: ['Other', 'OTHER'], tensorrtllm: ['TensorRT-LLM', 'TENSOR_RT_LLM'], triton: ['Triton', 'TRITON'], vllm: ['vLLM', 'VLLM']
    };
    const TASK_STATES = { completed: ['br_state_completed', 'ok'], queued: ['br_state_queued', 'info'], running: ['br_state_running', 'info'], errored: ['br_state_errored', 'bad'] };

    function framework(value) {
        const key = String(value || '').replace(/^MODEL_FRAMEWORK_/i, '').replace(/[^a-z0-9]/gi, '').toLowerCase();
        const [label, name] = FRAMEWORKS[key] || [String(value || ''), ''];
        return { label, value: name ? 'MODEL_FRAMEWORK_' + name : '' };
    }

    function facts(kit, list) {
        const h = kit.h;
        return (list || []).filter(fact => fact && fact.text).map(fact => h('span', { title: fact.label, class: fact.class },
            fact.icon ? kit.icon(fact.icon) : null,
            fact.meter === undefined ? null : h('i', { class: 'kg-meter-mini', 'aria-hidden': 'true', vars: { '--v': String(fact.meter) } }),
            fact.label ? h('span', { class: 'kg-sr-only', text: fact.label + ': ' }) : null,
            fact.text));
    }

    // main: the action of this kind of resource; the site and the reference are offered for every card.
    function menuButton(kit, { title, domain, ref, url, main }) {
        const button = kit.h('button', { type: 'button', class: 'kg-card-menu', title: kit.t('nb_more_actions'), 'aria-label': kit.t('br_actions_for', title), 'aria-haspopup': 'menu', 'aria-expanded': 'false', data: { action: 'card_menu' } }, kit.icon('more'));
        button.addEventListener('click', event => {
            event.stopPropagation();
            const href = kit.site(domain, ref) || (String(url || '').startsWith('https://www.kaggle.com/') ? url : '');
            kit.menu(button, [
                main,
                href ? { key: 'open_on_kaggle', icon: 'out', href, action: 'menu_site' } : null,
                { key: 'copy', icon: 'copy', action: 'menu_copy', run: () => kit.copy(ref) }
            ]);
        });
        return button;
    }

    // The frame of every card: cover, title (the whole card opens), owner, summary and facts.
    function frame(kit, { kind, seed, ref, title, by, summary, facts: list, overlay, onOpen, menu }) {
        const h = kit.h;
        return h('article', { class: 'kg-card', data: { ref } },
            h('div', { class: 'kg-cover' }, kit.cover(kind, seed), overlay),
            h('div', { class: 'kg-card-body' },
                h('h3', {}, h('button', { type: 'button', class: 'kg-card-open', data: { action: 'open_item' }, text: title, on: { click: onOpen } })),
                by ? h('span', { class: 'kg-by', text: by }) : null,
                summary ? h('p', { text: summary }) : null,
                h('div', { class: 'kg-facts' }, facts(kit, list))),
            menu ? menuButton(kit, { title, ref, ...menu }) : null);
    }

    function open(kit, domain, ref, item, title) {
        kit.go({ page: 'item', domain, ref, item, title });
    }

    // Keeps the title of a reference, so that jobs and breadcrumbs can name it.
    function named(kit, item, ref, title) {
        const name = title || item.title || item.name || ref;
        kit.titles.set(ref, name);
        return name;
    }

    function downloadDataset(kit, item) {
        const ref = kit.ref(item);
        const [ownerSlug, datasetSlug] = ref.split('/');
        return window.KaggleTransfers.download(kit, { domain: 'datasets', operation: 'download_dataset', parameters: { ownerSlug, datasetSlug }, fileName: datasetSlug + '.zip', title: item.title || ref });
    }

    function privateMark(kit, item) {
        return item.isPrivate ? kit.h('span', { class: 'kg-cover-mark', title: kit.t('private') }, kit.icon('lock'), kit.h('span', { class: 'kg-sr-only', text: kit.t('private') })) : null;
    }

    function usability(kit, item) {
        const rating = Number(item.usabilityRating);
        if (!(rating > 0)) return null;
        return { class: 'kg-usability', label: kit.t('br_usability'), meter: Math.min(1, rating), text: kit.number(rating * 10, { maximumFractionDigits: 1 }) };
    }

    function dataset(item, kit) {
        const ref = kit.ref(item);
        const title = named(kit, item, ref);
        return frame(kit, {
            kind: 'datasets',
            seed: ref,
            ref,
            title,
            by: item.ownerRef || ref.split('/')[0],
            summary: item.subtitle,
            facts: [
                { icon: 'size', label: kit.t('size'), text: kit.bytes(item.totalBytes) },
                { icon: 'vote', label: kit.t('votes'), text: kit.count(item.voteCount) },
                { icon: 'down', label: kit.t('downloads'), text: kit.count(item.downloadCount) },
                usability(kit, item)
            ],
            overlay: privateMark(kit, item),
            onOpen: () => open(kit, 'datasets', ref, item, title),
            menu: { domain: 'datasets', url: item.url, main: { key: 'download_to_project', icon: 'down', action: 'menu_download', reason: kit.can('download', 'download_dataset'), run: () => { downloadDataset(kit, item); } } }
        });
    }

    function model(item, kit) {
        const ref = kit.ref(item);
        const title = named(kit, item, ref);
        const instances = item.instances || [];
        const names = [...new Set(instances.map(instance => framework(instance.framework).label).filter(Boolean))];
        return frame(kit, {
            kind: 'models',
            seed: ref,
            ref,
            title,
            by: item.author || ref.split('/')[0],
            summary: item.subtitle,
            facts: [
                { icon: 'models', label: kit.t('framework'), text: names.slice(0, 2).join(', ') + (names.length > 2 ? ' +' + (names.length - 2) : '') },
                { icon: 'grid', label: kit.t('br_variants'), text: instances.length ? kit.t(instances.length === 1 ? 'br_variants_one' : 'br_variants_n', kit.number(instances.length)) : '' },
                { icon: 'vote', label: kit.t('votes'), text: kit.count(item.voteCount) }
            ],
            overlay: privateMark(kit, item),
            onOpen: () => open(kit, 'models', ref, item, title),
            menu: { domain: 'models', url: item.url }
        });
    }

    function sources(item) {
        const list = [...(item.competitionDataSources || []), ...(item.datasetDataSources || []), ...(item.modelDataSources || [])];
        return list.map(entry => String(entry).split('/').slice(0, 2).join('/')).slice(0, 2).join(', ');
    }

    function language(value) {
        const text = String(value || '');
        return /^python/i.test(text) ? 'Python' : /^r(markdown)?$/i.test(text) ? 'R' : text;
    }

    function notebook(item, kit) {
        const ref = kit.ref(item);
        const title = named(kit, item, ref);
        const used = sources(item);
        return frame(kit, {
            kind: 'notebooks',
            seed: ref,
            ref,
            title,
            by: item.author || ref.split('/')[0],
            summary: used ? kit.t('br_uses', used) : '',
            facts: [
                { icon: 'notebooks', label: kit.t('language'), text: language(item.language) },
                { icon: 'vote', label: kit.t('votes'), text: item.totalVotes ? kit.count(item.totalVotes) : '' },
                { icon: 'time', label: kit.t('br_last_run'), text: kit.ago(item.lastRunTime) },
                item.enableGpu ? { class: 'kg-gpu', text: 'GPU' } : null
            ],
            overlay: privateMark(kit, item),
            onOpen: () => open(kit, 'notebooks', ref, item, title),
            menu: { domain: 'notebooks', url: 'https://www.kaggle.com/code/' + ref, main: { key: 'import_to_project', icon: 'down', action: 'menu_import', reason: kit.can('write'), run: () => { window.KaggleTransfers.importNotebook(kit, { ref, title }); } } }
        });
    }

    function deadline(value, kit) {
        const stamp = kit.time(value);
        const days = stamp === null ? Infinity : Math.ceil((stamp - Date.now()) / DAY);
        if (days > OPEN_END_DAYS) return { text: kit.t('no_deadline'), soon: false };
        if (stamp <= Date.now()) return { text: kit.t('ended'), soon: false };
        return { text: days <= 1 ? kit.t('ends', kit.until(stamp)) : kit.t('days_left', days), soon: days <= SOON_DAYS };
    }

    // Kaggle writes money as "1,000,000 Usd" and the other prizes as a word.
    function reward(value, kit) {
        const text = String(value || '');
        const money = /^\s*\$?([\d,.]+)\s*(usd|eur|gbp)\s*$/i.exec(text);
        if (money) return kit.number(Number(money[1].replace(/,/g, ''))) + ' ' + money[2].toUpperCase();
        const words = { knowledge: 'reward_knowledge', swag: 'reward_swag', kudos: 'reward_kudos' };
        const key = words[text.toLowerCase()];
        return key ? kit.t(key) : text;
    }

    // options.summary adds the description, for the wider cards of the browse page.
    function competition(item, kit, options) {
        const ref = kit.ref(item);
        const title = named(kit, item, ref);
        const due = deadline(item.deadline, kit);
        const teams = kit.number(item.teamCount);
        const rank = item.userRank ? kit.t('rank_of', kit.number(item.userRank), teams) : item.teamCount ? kit.t('teams_n', teams) : '';
        return frame(kit, {
            kind: 'competitions',
            seed: ref,
            ref,
            title,
            by: item.organizationName,
            summary: options && options.summary ? item.description : '',
            facts: [{ icon: 'team', text: rank }, { text: reward(item.reward, kit) }],
            overlay: kit.h('span', { class: 'kg-deadline' + (due.soon ? ' is-soon' : ''), text: due.text }),
            onOpen: () => open(kit, 'competitions', ref, item, title),
            menu: { domain: 'competitions', url: item.url }
        });
    }

    // Kaggle's state of a task version, "BENCHMARK_TASK_VERSION_CREATION_STATE_QUEUED" or the short word.
    function taskState(value, kit) {
        const word = String(value || '').replace(/^.*CREATION_STATE_/i, '').toLowerCase();
        const known = TASK_STATES[word];
        return known ? { text: kit.t(known[0]), tone: known[1] } : null;
    }

    // Benchmark tasks have no title of their own, only a slug.
    function taskTitle(slug, kit) {
        const words = String(slug).replace(/[-_]+/g, ' ');
        return words.charAt(0).toLocaleUpperCase(kit.lang) + words.slice(1);
    }

    function benchmark(item, kit) {
        const ref = kit.ref(item);
        const title = named(kit, item, ref, item.title || taskTitle(item.slug?.taskSlug || ref.split('/').pop(), kit));
        const state = taskState(item.creationState, kit);
        return frame(kit, {
            kind: 'benchmarks',
            seed: ref,
            ref,
            title,
            by: item.slug?.ownerSlug || ref.split('/')[0],
            summary: item.description,
            facts: [
                state ? { class: 'kg-tone is-' + state.tone, label: kit.t('br_state'), text: state.text } : null,
                { icon: 'time', label: kit.t('created'), text: kit.ago(item.createTime) },
                { label: kit.t('br_tags'), text: (item.tags || []).map(tag => tag.name || tag).slice(0, 2).join(', ') }
            ],
            overlay: item.isPublic === false ? privateMark(kit, { isPrivate: true }) : null,
            onOpen: () => open(kit, 'benchmarks', ref, item, title),
            menu: { domain: 'benchmarks', url: item.url }
        });
    }

    // Forum topics are rows: title, then forum, author and activity, votes and replies on the right.
    function topic(item, kit) {
        const h = kit.h;
        const ref = String(item.id);
        const title = named(kit, item, ref);
        const last = kit.ago(item.lastCommentDate || item.postDate);
        return h('article', { class: 'kg-row', data: { ref } },
            h('span', { class: 'kg-row-tile', 'aria-hidden': 'true' }, kit.icon('forums')),
            h('div', { class: 'kg-row-main' },
                h('h3', {}, h('button', { type: 'button', class: 'kg-card-open', data: { action: 'open_item' }, text: title, on: { click: () => open(kit, 'forums', ref, item, title) } })),
                h('span', { class: 'kg-by' }, [item.forumName, item.authorName, last ? kit.t('br_active_ago', last) : ''].filter(Boolean).join(' · '))),
            h('div', { class: 'kg-facts' }, facts(kit, [
                { icon: 'vote', label: kit.t('votes'), text: kit.count(item.votes || 0) },
                { icon: 'forums', label: kit.t('br_comments'), text: kit.count(item.commentCount || 0) }
            ])),
            menuButton(kit, { title, domain: 'forums', ref: String(item.url || ref), url: item.url }));
    }

    window.KaggleCards = { frame, facts, framework, language, taskState, taskTitle, downloadDataset, dataset, model, notebook, competition, benchmark, topic, deadline, reward };
})();
