// KaggleTalk: the discussion list of a dataset, model, notebook, competition or benchmark, and the thread of
// one topic. Reading only: answers are written on Kaggle.
(function () {
    'use strict';

    const SITE = 'https://www.kaggle.com';
    const SORTS = [['hot', 'TOPIC_LIST_SORT_BY_HOT'], ['top', 'TOPIC_LIST_SORT_BY_TOP'], ['new', 'TOPIC_LIST_SORT_BY_NEW']];
    const PAGE_SIZE = 20;
    const MESSAGE_STEP = 40;
    const DEBOUNCE = 350;
    const INDENT_LIMIT = 3;
    // A branch with more direct replies than this is folded after the first FOLD_KEEP.
    const FOLD_OVER = 3;
    const FOLD_KEEP = 2;
    let sequence = 0;

    // How each kind of resource is asked for its topics. Competition topics are numbered pages without a search.
    const SOURCES = {
        datasets: { domain: 'forums', operation: 'list_dataset_topics', keys: ['ownerSlug', 'datasetSlug'] },
        models: { domain: 'forums', operation: 'list_model_topics', keys: ['ownerSlug', 'modelSlug'] },
        notebooks: { domain: 'forums', operation: 'list_kernel_topics', keys: ['ownerSlug', 'kernelSlug'] },
        benchmarks: { domain: 'forums', operation: 'list_benchmark_topics', keys: ['ownerSlug', 'benchmarkSlug'] },
        competitions: { domain: 'competitions', operation: 'list_competition_topics', keys: ['competitionName'], numbered: true }
    };

    // Kaggle addresses arrive absolute or as a path; anything else is not linked.
    function siteUrl(value) {
        const text = String(value || '');
        if (text.startsWith(SITE + '/')) return text;
        return /^\/[a-zA-Z0-9]/.test(text) ? SITE + text : '';
    }

    function body(kit, text, className) {
        const source = String(text || '');
        const node = kit.markdown(source, { html: /^\s*<(p|div|h\d|ul|ol|table|blockquote|pre)\b/i.test(source), base: SITE });
        node.classList.add(className);
        return node;
    }

    function meta(kit, parts) {
        return kit.h('span', { class: 'kg-meta' }, parts.filter(part => part && part.text).map(part => kit.h('span', { title: part.label },
            part.icon ? kit.icon(part.icon) : null,
            part.label ? kit.h('span', { class: 'kg-sr-only', text: part.label + ': ' }) : null,
            part.text)));
    }

    function openTopic(kit, topic, competition) {
        const ref = String(topic.id);
        kit.titles.set(ref, topic.title);
        const route = { page: 'item', domain: 'forums', ref, item: topic, title: topic.title };
        if (competition) route.competition = competition;
        return kit.go(route);
    }

    function topicRow(kit, topic, competition) {
        const h = kit.h;
        const last = kit.ago(topic.lastCommentDate || topic.postDate);
        return h('li', { class: 'kg-topic', data: { topic: String(topic.id) } },
            h('span', { class: 'kg-votes', title: kit.t('votes') },
                kit.icon('vote'),
                h('b', { text: kit.count(topic.votes || 0) }),
                h('span', { class: 'kg-sr-only', text: kit.t('votes') })),
            h('div', { class: 'kg-topic-main' },
                h('h3', {}, h('button', { type: 'button', class: 'kg-topic-open', data: { action: 'open_topic' }, text: topic.title || kit.t('topic'), on: { click: () => openTopic(kit, topic, competition) } })),
                meta(kit, [
                    { text: topic.authorName },
                    { icon: 'forums', text: topic.commentCount ? kit.t('talk_replies_n', kit.count(topic.commentCount)) : '' },
                    { icon: 'time', text: last ? kit.t('talk_active', last) : '' }
                ])),
            h('span', { class: 'kg-topic-go', 'aria-hidden': 'true' }, kit.icon('chev')));
    }

    // Kept on the history entry, so Back shows the same topics without a request.
    function routeStore(kit, key) {
        const route = kit.route;
        if (!route) return {};
        const state = route.state || (route.state = {});
        return state[key] || (state[key] = {});
    }

    function list(kit, { domain, ref, state } = {}) {
        const h = kit.h;
        const source = SOURCES[domain];
        const reference = kit.ref(ref);
        const parts = source.keys.length === 1 ? [reference] : reference.split('/').slice(0, 2);
        const store = state || routeStore(kit, 'talk');
        if (!store.sort) Object.assign(store, { sort: 'hot', query: '', items: null, next: '', page: 1 });
        let request = 0;
        let timer = null;

        const results = h('div', { class: 'kg-talk-results' });
        const more = h('div', { class: 'kg-more' });
        const search = source.numbered ? null : h('input', { type: 'search', placeholder: kit.t('talk_search'), 'aria-label': kit.t('talk_search') });
        const sorts = h('div', { class: 'kg-segments', role: 'group', 'aria-label': kit.t('talk_sort') }, SORTS.map(([name]) => h('button', {
            type: 'button', data: { sort: name }, 'aria-pressed': String(store.sort === name), text: kit.t('talk_sort_' + name),
            on: { click: () => {
                if (store.sort === name) return;
                store.sort = name;
                for (const button of sorts.children) button.setAttribute('aria-pressed', String(button.dataset.sort === name));
                load();
            } }
        })));
        const node = h('div', { class: 'kg-talk', data: { talk: domain } },
            h('div', { class: 'kg-toolbar' },
                search ? h('label', { class: 'kg-omni kg-find-small' }, kit.icon('search'), search) : null,
                sorts),
            results,
            more);
        kit.strip(sorts, '[aria-pressed="true"]');

        function parameters(page, token) {
            const values = {};
            source.keys.forEach((key, index) => { values[key] = parts[index]; });
            values.sortBy = SORTS.find(([name]) => name === store.sort)[1];
            if (source.numbered) {
                values.page = page;
                return values;
            }
            values.pageSize = PAGE_SIZE;
            if (token) values.pageToken = token;
            if (store.query) values.searchQuery = store.query;
            return values;
        }

        async function fetchPage(page, token) {
            const data = await kit.op(source.domain, source.operation, parameters(page, token));
            const topics = data?.topics || data?.items || [];
            for (const topic of topics) kit.titles.set(String(topic.id), topic.title);
            return { topics, total: Number(data?.totalCount) || 0, next: data?.nextPageToken || data?.pageToken || '' };
        }

        // A numbered page has no token: there is more while Kaggle counts more topics than are shown.
        function following(answer, shown, added) {
            if (!source.numbered) return answer.next;
            if (!added) return '';
            const more = answer.total ? shown < answer.total : answer.topics.length >= PAGE_SIZE;
            return more ? 'page' : '';
        }

        function paint() {
            if (!store.items.length) {
                results.replaceChildren(store.query
                    ? kit.empty({ icon: 'search', title: kit.t('talk_no_match'), text: kit.t('talk_no_match_text', store.query) })
                    : kit.empty({ icon: 'forums', title: kit.t('talk_empty'), text: kit.t('talk_empty_text') }));
                more.replaceChildren();
                return;
            }
            const competition = domain === 'competitions' ? reference : '';
            results.replaceChildren(h('ul', { class: 'kg-topics' }, store.items.map(topic => topicRow(kit, topic, competition))));
            paintMore();
        }

        function paintMore() {
            more.replaceChildren();
            if (!store.next) return;
            more.append(kit.button({ key: 'load_more', action: 'load_more', onClick: async () => {
                const current = request;
                const page = store.page + 1;
                const answer = await fetchPage(page, store.next);
                if (current !== request || kit.disposed) return;
                const seen = new Set(store.items.map(topic => topic.id));
                const added = answer.topics.filter(topic => !seen.has(topic.id));
                store.items = store.items.concat(added);
                store.page = page;
                store.next = following(answer, store.items.length, added.length);
                const list = results.querySelector('.kg-topics');
                const rows = added.map(topic => topicRow(kit, topic, domain === 'competitions' ? reference : ''));
                list.append(...rows);
                paintMore();
                rows[0]?.querySelector('.kg-topic-open').focus({ preventScroll: true });
            } }));
        }

        async function load() {
            const current = ++request;
            if (results.querySelector('.kg-topics')) {
                results.setAttribute('aria-busy', 'true');
            } else {
                results.replaceChildren(kit.skeleton('row', 4));
                more.replaceChildren();
            }
            try {
                const answer = await fetchPage(1, '');
                if (current !== request || kit.disposed) return;
                results.removeAttribute('aria-busy');
                store.items = answer.topics;
                store.page = 1;
                store.next = following(answer, answer.topics.length, answer.topics.length);
                paint();
                kit.announce(kit.t('talk_found', store.items.length));
            } catch (error) {
                if (current !== request || kit.disposed || error.name === 'AbortError') return;
                results.removeAttribute('aria-busy');
                more.replaceChildren();
                results.replaceChildren(kit.failure(error, load));
            }
        }

        function type(value, delay) {
            clearTimeout(timer);
            timer = setTimeout(() => {
                if (value === store.query || kit.disposed) return;
                store.query = value;
                load();
            }, delay);
        }

        if (search) {
            search.value = store.query;
            search.addEventListener('input', () => type(search.value.trim(), DEBOUNCE));
            search.addEventListener('keydown', event => {
                if (event.key === 'Enter') type(search.value.trim(), 0);
                if (event.key !== 'Escape' || !search.value) return;
                event.preventDefault();
                event.stopPropagation();
                search.value = '';
                type('', 0);
            });
        }
        node.focusSearch = () => {
            if (!search || !search.getClientRects().length) return false;
            search.focus();
            search.select();
            return true;
        };
        node.dispose = () => {
            clearTimeout(timer);
            request++;
        };

        if (store.items) paint();
        else load();
        return node;
    }

    // ---- thread ------------------------------------------------------------------------------------------------------

    const countReplies = comments => comments.reduce((sum, comment) => sum + 1 + countReplies(comment.replies || []), 0);

    function comment(kit, entry, depth) {
        const h = kit.h;
        const id = 'kg-comment-' + (++sequence);
        const author = entry.authorName || kit.t('talk_someone');
        const heading = h(depth ? 'h4' : 'h3', { class: 'kg-comment-head', id },
            h('b', { text: author }),
            meta(kit, [
                { text: kit.ago(entry.postDate) },
                { icon: 'vote', label: kit.t('votes'), text: entry.votes ? kit.count(entry.votes) : '' }
            ]));
        const article = h('article', { 'aria-labelledby': id }, heading, body(kit, entry.content || entry.message, 'kg-comment-text'));
        const node = h('li', { class: 'kg-comment' }, article);
        const replies = entry.replies || [];
        if (replies.length) node.append(branch(kit, replies, depth + 1, author));
        return node;
    }

    function branch(kit, replies, depth, author) {
        const h = kit.h;
        const indented = depth <= INDENT_LIMIT;
        const list = h('ol', { class: 'kg-replies' + (indented ? '' : ' is-flat'), 'aria-label': kit.t('talk_replies_to', author) },
            replies.map(entry => comment(kit, entry, depth)));
        const wrap = h('div', { class: 'kg-branch' }, list);
        if (replies.length <= FOLD_OVER) return wrap;
        const folded = [...list.children].slice(FOLD_KEEP);
        const hidden = countReplies(replies.slice(FOLD_KEEP));
        const toggle = h('button', { type: 'button', class: 'kg-link kg-fold', data: { action: 'fold' } });
        const show = open => {
            for (const child of folded) child.hidden = !open;
            toggle.textContent = open ? kit.t('talk_fold') : kit.t('talk_unfold', hidden);
            toggle.setAttribute('aria-expanded', String(open));
        };
        toggle.addEventListener('click', () => show(toggle.getAttribute('aria-expanded') !== 'true'));
        show(false);
        wrap.append(toggle);
        return wrap;
    }

    // topic: what the list already knew (may be null). competition: slug, when the topic belongs to one.
    function thread(kit, { id, topic, competition, state, onTopic } = {}) {
        const h = kit.h;
        const store = state || routeStore(kit, 'thread');
        const topicBox = h('div', { class: 'kg-post' });
        const heading = h('h2', { class: 'kg-thread-title', text: kit.t('talk_replies') });
        const comments = h('div', { class: 'kg-thread-comments' });
        const more = h('div', { class: 'kg-more' });
        const reply = h('div', { class: 'kg-reply' });
        const node = h('div', { class: 'kg-thread' }, topicBox, heading, comments, more, reply);
        let request = 0;

        function paintTopic() {
            const value = store.topic;
            const text = value.content || '';
            topicBox.replaceChildren(text ? body(kit, text, 'kg-post-text') : h('p', { class: 'kg-muted', text: kit.t('talk_no_text') }));
            const url = siteUrl(value.url);
            reply.replaceChildren();
            if (url) {
                reply.append(kit.link({ key: 'talk_reply', href: url, icon: 'out', variant: 'quiet', action: 'reply' }),
                    h('span', { class: 'kg-muted', text: kit.t('talk_reply_hint') }));
            }
            if (onTopic) onTopic(value);
        }

        async function loadTopic() {
            topicBox.replaceChildren(kit.skeleton('text', 4));
            try {
                const data = await kit.op('forums', 'get_topic', { id: Number(id) });
                if (kit.disposed) return;
                store.topic = { ...topic, ...(data?.topic || data) };
                paintTopic();
            } catch (error) {
                if (kit.disposed || error.name === 'AbortError') return;
                topicBox.replaceChildren(kit.failure(error, loadTopic));
                // What the list knew still names the thread.
                if (topic && onTopic) onTopic(topic);
            }
        }

        async function fetchComments(token, size) {
            if (competition) {
                const data = await kit.op('competitions', 'list_topic_messages', { competitionName: competition, topicId: Number(id), sortBy: 'COMMENT_LIST_SORT_BY_OLD', pageSize: size });
                const rows = data?.messages || data?.items || [];
                // This operation has no page token: more means asking for a longer list.
                return { rows, next: rows.length >= size ? 'more' : '' };
            }
            const values = { topicId: Number(id), pageSize: size };
            if (token) values.pageToken = token;
            const data = await kit.op('forums', 'list_comments', values);
            return { rows: data?.comments || data?.items || [], next: data?.nextPageToken || data?.pageToken || '' };
        }

        // Some message lists start with the topic text itself; it is shown once.
        function answers() {
            const first = store.rows[0];
            const own = first && store.topic?.content && (first.content || first.message) === store.topic.content;
            return own ? store.rows.slice(1) : store.rows;
        }

        function paintComments() {
            const rows = answers();
            comments.replaceChildren(rows.length
                ? h('ol', { class: 'kg-replies is-root', 'aria-label': kit.t('talk_replies') }, rows.map(entry => comment(kit, entry, 0)))
                : kit.empty({ icon: 'forums', title: kit.t('talk_no_replies'), text: kit.t('talk_no_replies_text') }));
            more.replaceChildren();
            if (!store.next) return;
            more.append(kit.button({ key: 'load_more', action: 'load_more', onClick: async () => {
                const before = store.rows.length;
                if (competition) {
                    const answer = await fetchComments('', before + MESSAGE_STEP);
                    if (kit.disposed) return;
                    store.rows = answer.rows;
                    store.next = answer.rows.length > before ? answer.next : '';
                } else {
                    const answer = await fetchComments(store.next, MESSAGE_STEP);
                    if (kit.disposed) return;
                    store.rows = store.rows.concat(answer.rows);
                    store.next = answer.next;
                }
                paintComments();
            } }));
        }

        async function loadComments() {
            const current = ++request;
            comments.replaceChildren(kit.skeleton('row', 3));
            try {
                const answer = await fetchComments('', MESSAGE_STEP);
                if (current !== request || kit.disposed) return;
                store.rows = answer.rows;
                store.next = answer.next;
                paintComments();
            } catch (error) {
                if (current !== request || kit.disposed || error.name === 'AbortError') return;
                comments.replaceChildren(kit.failure(error, loadComments));
            }
        }

        async function start() {
            if (store.topic) paintTopic();
            else if (topic?.content) {
                store.topic = topic;
                paintTopic();
            } else await loadTopic();
            if (kit.disposed) return;
            if (store.rows) paintComments();
            else loadComments();
        }

        start();
        return node;
    }

    // ---- forum topic page ------------------------------------------------------------------------------------------

    // A topic address names its forum: .../discussions/<forum>/<id>.
    function forumUrl(topic) {
        const match = /^(.*\/discussions\/[a-zA-Z0-9-]+)\/\d+$/.exec(siteUrl(topic.url));
        return match ? match[1] : '';
    }

    function mountTopic(host, route, kit) {
        const h = kit.h;
        const back = kit.button({ key: 'talk_back', icon: 'back', variant: 'quiet', size: 'small', action: 'talk_back', onClick: () => kit.back() });
        const eyebrow = h('div', { class: 'kg-topic-forum' });
        const title = h('h1', { text: route.title || kit.titles.get(route.ref) || kit.t('topic') });
        const facts = h('div', { class: 'kg-topic-facts' });
        const head = h('header', { class: 'kg-topic-head' }, eyebrow, title, facts);
        let disposed = false;

        // The topic may arrive after the user has left: the title in the top bar is another page's by then.
        function paintHead(topic) {
            if (disposed) return;
            if (topic.title) {
                title.textContent = topic.title;
                kit.titles.set(route.ref, topic.title);
                if (route.title !== topic.title) kit.setTitle(topic.title);
            }
            const forum = forumUrl(topic);
            const name = topic.forumName;
            eyebrow.replaceChildren(...[
                name && forum ? kit.link({ label: name, href: forum }) : name ? h('span', { text: name }) : null,
                route.competition ? h('button', { type: 'button', class: 'kg-link', data: { action: 'open_competition' }, text: kit.titles.get(route.competition) || route.competition,
                    on: { click: () => kit.go({ page: 'item', domain: 'competitions', ref: route.competition }) } }) : null
            ].filter(Boolean));
            facts.replaceChildren(meta(kit, [
                { icon: 'team', label: kit.t('talk_author'), text: topic.authorName },
                { icon: 'time', label: kit.t('created'), text: kit.ago(topic.postDate) },
                { icon: 'vote', label: kit.t('votes'), text: topic.votes === undefined ? '' : kit.count(topic.votes) },
                { icon: 'forums', text: topic.commentCount ? kit.t('talk_replies_n', kit.count(topic.commentCount)) : '' }
            ]));
            const url = siteUrl(topic.url);
            if (url) facts.append(kit.link({ key: 'open_on_kaggle', href: url, icon: 'out', action: 'open_on_kaggle' }));
        }

        host.append(h('div', { class: 'kg-topic-page', data: { kgReady: 'topic' } },
            h('div', {}, back),
            head,
            thread(kit, { id: route.ref, topic: route.item, competition: route.competition, onTopic: paintHead })));
        return { dispose() { disposed = true; } };
    }

    window.KaggleItemPages = window.KaggleItemPages || {};
    window.KaggleItemPages.forums = { mount: mountTopic };

    window.KaggleTalk = { list, thread, siteUrl };
})();
