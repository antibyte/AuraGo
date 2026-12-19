/* Docker Manager stacks: HTML builders for the Stacks section, the stack list with its three groups and the host cards
   ("Prepare host", API too old, folder unavailable), the stack detail pane (header, tabs, overview, the static shell the editors
   and the follow panels are mounted into) and the pane of an external compose project (overview, logs). A classic script
   (window.DockerManagerStacks) with no DOM work at load. Every function
   takes a snapshot and returns a string; docker-manager.js inserts it and routes the events through data-action hooks.
   User data (names, paths, images, messages) always goes through esc(); colour comes from data-tone and data-host-color. */
(function () {
    'use strict';

    const FILE_NAMES = { compose: 'compose.yaml', env: '.env' };

    function create(deps) {
        const { t, esc, model, stackModel, views, uid } = deps;
        const { glyph, dot, chip } = views;
        const insight = deps.insight || window.DockerManagerInsight, charts = deps.charts || window.DockerManagerCharts, lang = deps.lang;
        const pref = typeof deps.pref === 'function' ? deps.pref : (key, fallback) => fallback;
        const ringOf = typeof deps.ring === 'function' ? deps.ring : () => [];
        const sm = stackModel;
        const Groups = deps.groups || window.DockerManagerGroups;

        const statusText = stack => t('stack_status_' + sm.stackStatusId(stack));
        const button = (action, label, o) => {
            const x = o || {};
            return '<button type="button" class="dm-btn' + (x.primary ? ' is-primary' : '') + (x.danger ? ' is-danger' : '') + '" data-action="' + action + '"' + (x.attrs || '')
                + ' data-focus-id="' + esc(x.focus || action) + '"' + (x.disabled ? ' disabled aria-busy="' + (x.busy ? 'true' : 'false') + '"' : '') + '>' + (x.glyph ? glyph(x.glyph) : '') + '<span>' + esc(label) + '</span></button>';
        };
        const iconButton = (action, label, glyphName, attrs, o) => {
            const x = o || {};
            return '<button type="button" class="dm-icon-btn' + (x.danger ? ' is-danger' : '') + '" data-action="' + action + '"' + (attrs || '') + ' data-focus-id="' + esc(x.focus || action)
                + '" aria-label="' + esc(label) + '" title="' + esc(label) + '"' + (x.disabled ? ' disabled' : '') + (x.busy ? ' aria-busy="true"' : '') + '>' + glyph(glyphName) + '</button>';
        };
        // An icon button that shows its label as well when the pane is wide enough (>= 560 px, see the stylesheet); the name stays in aria-label.
        const adaptiveButton = (action, label, shortLabel, glyphName, attrs, o) => iconButton(action, label, glyphName, attrs, o).replace('class="dm-icon-btn', 'class="dm-icon-btn dm-labeled').replace('</button>', '<span class="dm-btn-label">' + esc(shortLabel) + '</span></button>');
        const opBadge = op => (op ? '<span class="dm-opbadge" role="status"><span class="dm-spinner is-small" aria-hidden="true"></span>' + esc(t('op_kind_' + op.kind)) + '</span>' : '');
        const spinner = () => '<div class="dm-empty-inner is-loading" role="status"><span class="dm-spinner" aria-hidden="true"></span><p>' + esc(t('loading')) + '</p></div>';

        function ageText(created, now) {
            const age = sm.age(created, now);
            return age ? t('stack_up', { age: t('age_' + age.unit, { count: age.n }) }) : '';
        }

        // ---- host cards --------------------------------------------------------------------------------------------------

        function helperFacts(helpers) {
            const h = helpers || {};
            const line = (ok, label) => '<li>' + dot(ok ? 'ok' : 'bad') + '<span>' + esc(label) + '</span></li>';
            return '<ul class="dm-facts-inline">' + line(!!h.runner_image_present, t(h.runner_image_present ? 'prepare_image_ok' : 'prepare_image_missing'))
                + line(h.io_container === 'ok', t(h.io_container === 'ok' ? 'prepare_io_ok' : h.io_container === 'mismatch' ? 'prepare_io_mismatch' : 'prepare_io_missing')) + '</ul>';
        }

        function hostCard(snap, host, state) {
            const entry = snap.state.stacks[host.id] || {}, error = entry.error || {}, data = error.data || {};
            const id = uid + '-hostcard-' + host.id;
            const head = chip(host.name, model.colorOf(host.color));
            const card = (tone, glyphName, title, body, extra, action) => '<section class="dm-hostcard" data-tone="' + tone + '" data-host-card="' + esc(host.id) + '" aria-labelledby="' + esc(id) + '"><span class="dm-banner-icon">' + glyph(glyphName) + '</span>'
                + '<div class="dm-hostcard-body"><h3 id="' + esc(id) + '">' + head + ' <span>' + esc(title) + '</span></h3><p>' + esc(body) + '</p>' + (extra || '') + '</div>' + (action || '') + '</section>';
            if (state === 'not_prepared') {
                const busy = !!snap.prepareActive[host.id];
                const action = snap.canMutate ? button('prepare-host', busy ? t('prepare_running') : t('prepare_button'), { primary: true, glyph: 'download', attrs: ' data-host-id="' + esc(host.id) + '"', focus: 'prepare:' + host.id, disabled: busy, busy }) : '';
                return card('warn', 'download', t('prepare_title'), t('prepare_body', { image: data.helpers && data.helpers.runner_image ? data.helpers.runner_image : 'docker:29.9.2-cli' }), helperFacts(data.helpers), action);
            }
            if (state === 'api_too_old') return card('warn', 'warning', t('api_old_title'), t('error_api_too_old', { version: String(data.api_version || '?'), command: '' }));
            if (state === 'unreachable') return card('bad', 'warning', t('host_error'), views.reasonText(error.reason), '', '');
            return card('warn', 'warning', t('stacks_unavailable_title'), views.errorText(error), '', '');
        }

        // ---- the list ----------------------------------------------------------------------------------------------------

        // The rows of a host whose last listing failed are what it showed before: greyed out.
        const staleAttr = (snap, hostId) => (snap.state.stacks[hostId] && snap.state.stacks[hostId].error ? ' data-stale="true"' : '');

        // The CPU and memory of a stack are the sum of the rings of its containers; the cell is a placeholder that patch() fills in place.
        function figures(hostId, item, style) {
            const ids = (Array.isArray(item.container_ids) ? item.container_ids : []).map(id => String(id).slice(0, 12)).filter(Boolean);
            return '<span class="dm-sfigs is-' + style + '" data-stack-ring="' + esc(hostId) + '" data-ring-ids="' + esc(ids.join(',')) + '" data-ring-style="' + style + '"></span>';
        }
        // The containers of each stack by "host|project", built once per list of rows.
        const indexes = new WeakMap();
        function projectIndex(rows) {
            let index = indexes.get(rows);
            if (!index) {
                index = new Map();
                for (const row of rows) {
                    const project = row.c && row.c.compose_project;
                    if (!project) continue;
                    const key = row.hostId + '|' + project;
                    if (!index.has(key)) index.set(key, []);
                    index.get(key).push(row);
                }
                for (const list of index.values()) list.sort((a, b) => model.compareText(a.c.compose_service || model.containerName(a.c), b.c.compose_service || model.containerName(b.c)));
                indexes.set(rows, index);
            }
            return index;
        }
        // The tone of each container of a stack (a stack that is not created: its services as empty segments), and the tone the stack shows as a whole: its own
        // status tone, raised to red as soon as one of its containers failed, so the segment, the edge and the state word never disagree.
        function serviceTones(snap, row, s) {
            const found = (projectIndex(snap.rows || []).get(row.hostId + '|' + s.name) || []).map(item => model.statusOf(item.c).tone);
            const total = Math.max(found.length, s.services.total), tones = found.slice();
            while (tones.length < total) tones.push('idle');
            if (!found.length) for (let i = 0; i < Math.min(s.services.running, total); i += 1) tones[i] = 'ok';
            return tones;
        }
        const shownTone = (s, tones) => (tones.includes('bad') ? 'bad' : sm.stackTone(s));
        function serviceBar(tones) {
            return '<span class="dm-sbar" aria-hidden="true">' + tones.slice(0, 12).map(tone => '<i data-tone="' + tone + '"></i>').join('') + '</span>';
        }
        const countText = s => (s.services.total ? t('count_running_total', { running: s.services.running, total: s.services.total }) : t('stack_no_services'));

        function stackRow(snap, row) {
            const s = Object.assign({ services: { total: 0, running: 0 }, ports: [] }, row.stack), tone = shownTone(s, serviceTones(snap, row, s)), open = !!(snap.state.stack && snap.state.stack.key === row.key && !snap.state.detail);
            const op = s.operation && sm.isActiveState(s.operation.state) ? s.operation : null;
            // A running stack is the normal case: only its count says more; any other state is named first.
            const sub = (sm.stackStatusId(s) === 'running' ? [countText(s)] : [statusText(s), countText(s)]).join(' · ');
            return '<li class="dm-srow" data-tone="' + tone + '"' + staleAttr(snap, row.hostId) + '><button type="button" class="dm-srow-main" data-action="open-stack" data-stack-key="' + esc(row.key) + '" data-snav="' + esc(row.key) + '" data-focus-id="srow:' + esc(row.key)
                + '" tabindex="-1"' + (open ? ' aria-current="true"' : '') + '>' + dot(tone) + '<span class="dm-srow-text"><span class="dm-name-line"><span class="dm-name">' + esc(s.name) + '</span>' + (snap.multi ? chip(row.hostName, model.colorOf(row.hostColor)) : '')
                + '</span><span class="dm-sub">' + esc(sub) + '</span></span>' + figures(row.hostId, s, 'list') + opBadge(op) + '</button>' + stackPortLinks(snap, row.hostId, s.ports, true) + '</li>';
        }

        // The ports of a stack as links where the host has an address a browser can use (the same rule as the service lines of the pane).
        // quiet = a list row: the links are no tab stops of their own (the keyboard reaches them in the pane).
        function stackPortLinks(snap, hostId, ports, quiet) {
            const host = snap.hosts.find(item => item.id === hostId) || {}, links = sm.portLinks(ports, sm.linkAddress(host, snap.pageHost));
            if (!links.length) return '';
            const shown = links.slice(0, 4), rest = links.length - shown.length;
            return '<span class="dm-scard-ports' + (quiet ? ' is-row' : '') + '">' + shown.map(link => (link.url
                ? '<a class="dm-port dm-portlink" href="' + esc(link.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(link.url) + '"' + (quiet ? ' tabindex="-1"' : '') + '>' + esc(link.label) + glyph('external', 'dm-port-ext') + '</a>'
                : '<span class="dm-port" title="' + esc(t('port_not_linked')) + '">' + esc(link.label) + '</span>')).join('') + (rest > 0 ? '<span class="dm-port is-more" title="' + esc(links.slice(4).map(link => link.label).join(', ')) + '">+' + rest + '</span>' : '') + '</span>';
        }

        // The card of a stack: name, host, a word for any state but "running", the service bar, CPU and memory, the ports as links. The whole card opens the stack.
        function stackCard(snap, row) {
            const s = Object.assign({ services: { total: 0, running: 0 }, ports: [] }, row.stack), tones = serviceTones(snap, row, s), tone = shownTone(s, tones), status = sm.stackStatusId(s), open = !!(snap.state.stack && snap.state.stack.key === row.key && !snap.state.detail);
            const op = s.operation && sm.isActiveState(s.operation.state) ? s.operation : null, attrs = ' data-stack-key="' + esc(row.key) + '"';
            return '<li class="dm-srow dm-scard" data-tone="' + tone + '"' + staleAttr(snap, row.hostId) + attrs + '><button type="button" class="dm-srow-main dm-scard-main" data-action="open-stack"' + attrs + ' data-snav="' + esc(row.key) + '" data-focus-id="srow:' + esc(row.key)
                + '" tabindex="-1"' + (open ? ' aria-current="true"' : '') + '><span class="dm-scard-head">' + dot(tone) + '<span class="dm-name">' + esc(s.name) + '</span>' + (snap.multi ? chip(row.hostName, model.colorOf(row.hostColor)) : '')
                + (status !== 'running' ? '<span class="dm-scard-state" data-tone="' + tone + '">' + esc(statusText(s)) + '</span>' : '') + '</span>' + serviceBar(tones)
                + '<span class="dm-scard-count">' + esc(countText(s)) + '</span>' + figures(row.hostId, s, 'card') + '</button>'
                + '<span class="dm-scard-foot">' + stackPortLinks(snap, row.hostId, s.ports) + opBadge(op) + '</span>'
                + iconButton('stack-more', t('action_more') + ': ' + s.name, 'more', attrs, { focus: 'smore2:' + row.key }).replace('class="dm-icon-btn', 'class="dm-icon-btn dm-scard-more') + '</li>';
        }

        function externalRow(snap, row) {
            const p = Object.assign({ services: { total: 0, running: 0 }, ports: [] }, row.project), tone = shownTone(p, serviceTones(snap, { hostId: row.hostId }, { name: p.name, services: p.services })), busy = snap.state.busy.has(row.key);
            const sub = (sm.stackStatusId(p) === 'running' ? [] : [statusText(p)]).concat(t('count_running_total', { running: p.services.running, total: p.services.total })).join(' · ');
            const attrs = ' data-host-id="' + esc(row.hostId) + '" data-project="' + esc(p.name) + '"';
            const actions = snap.canMutate ? '<div class="dm-srow-actions" role="group" aria-label="' + esc(t('row_actions_label', { name: p.name })) + '">'
                + iconButton('project-action', t('action_start') + ': ' + p.name, 'play', attrs + ' data-act="start"', { focus: 'xp:' + row.key + ':start', disabled: busy })
                + iconButton('project-action', t('action_stop') + ': ' + p.name, 'stop', attrs + ' data-act="stop"', { focus: 'xp:' + row.key + ':stop', disabled: busy })
                + iconButton('project-action', t('action_restart') + ': ' + p.name, 'restart', attrs + ' data-act="restart"', { focus: 'xp:' + row.key + ':restart', disabled: busy }) + '</div>' : '';
            return '<li class="dm-srow" data-tone="' + tone + '"' + staleAttr(snap, row.hostId) + '><button type="button" class="dm-srow-main" data-action="open-project" data-host-id="' + esc(row.hostId) + '" data-project="' + esc(p.name) + '" data-snav="' + esc(row.key) + '" data-focus-id="srow:' + esc(row.key) + '" tabindex="-1"'
                + (snap.state.project && snap.state.project.key === row.key && !snap.state.detail ? ' aria-current="true"' : '') + '>'
                + dot(tone) + '<span class="dm-srow-text"><span class="dm-name-line"><span class="dm-name">' + esc(p.name) + '</span>' + (snap.multi ? chip(row.hostName, model.colorOf(row.hostColor)) : '')
                + '</span><span class="dm-sub" title="' + esc(p.working_dir) + '">' + esc(sub) + '</span></span>' + figures(row.hostId, p, 'list') + '</button>' + stackPortLinks(snap, row.hostId, p.ports, true) + actions + '</li>';
        }

        function singleRow(snap, row) {
            const c = row.c, status = model.statusOf(c), name = model.containerName(c), lock = model.isProtected(c);
            const sub = [views.statusLabel(status), model.shortImage(c.image)].join(' · ');
            return '<li class="dm-srow" data-tone="' + status.tone + '"><button type="button" class="dm-srow-main" data-action="open-container" data-row-key="' + esc(row.key) + '" data-snav="c:' + esc(row.key) + '" data-focus-id="srow:c:' + esc(row.key) + '" tabindex="-1"'
                + (snap.state.detail && snap.state.detail.key === row.key ? ' aria-current="true"' : '') + '>' + dot(status.tone) + '<span class="dm-srow-text"><span class="dm-name-line"><span class="dm-name">' + esc(name) + '</span>'
                + (lock ? '<span class="dm-lock" role="img" aria-label="' + esc(views.protectedText(c)) + '" title="' + esc(views.protectedText(c)) + '">' + glyph('lock') + '</span>' : '') + (snap.multi ? chip(row.hostName, row.hostColor) : '')
                + '</span><span class="dm-sub">' + esc(sub) + '</span></span>' + (['running', 'unhealthy', 'starting'].includes(status.id) ? figures(row.hostId, { container_ids: [c.id] }, 'list') : '') + '</button></li>';
        }

        // "Show 200 more (N hidden)" at the end of a bounded list; a list item of its own so that the arrow keys reach it.
        function moreRow(more) {
            return '<li class="dm-srow dm-smore"><button type="button" class="dm-srow-main" data-action="show-more" data-more-key="' + esc(more.key) + '" data-snav="more:' + esc(more.key) + '" data-focus-id="smore:' + esc(more.key)
                + '" tabindex="-1"><span class="dm-srow-text"><span class="dm-name">' + esc(views.moreText(more)) + '</span></span></button></li>';
        }

        // The stopped single containers of one image as one list item: a button that opens the members (a nested list) and closes them.
        function imageRow(snap, item) {
            const group = item.group, name = model.shortImage(group.image) || '—', tone = views.imageTone(group);
            const head = '<button type="button" class="dm-srow-main" data-action="toggle-group" data-group-key="' + esc(group.key) + '" data-snav="g:' + esc(group.key) + '" data-focus-id="sgroup:' + esc(group.key)
                + '" aria-expanded="' + item.open + '" tabindex="-1">' + glyph('chevron', 'dm-chevron') + dot(tone) + '<span class="dm-srow-text"><span class="dm-name-line"><span class="dm-name" title="' + esc(group.image) + '">' + esc(name)
                + '</span></span><span class="dm-sub">' + esc(views.imageSummary(snap, group)) + '</span></span></button>';
            const members = item.open ? '<ul class="dm-slist is-nested" aria-label="' + esc(name) + '">' + item.members.map(row => singleRow(snap, row)).join('') + (item.more ? moreRow(item.more) : '') + '</ul>' : '';
            return '<li class="dm-srow is-group" data-tone="' + tone + '">' + head + members + '</li>';
        }

        // The items of the single containers section: rows and image groups, at most 200 of them, then "show more".
        function singleItems(snap, groups, view) {
            const shown = Groups.plan(groups.singleEntries || Groups.entries(groups.singles), 'sec:singles', view), out = [];
            for (const item of shown.items) out.push(item.type === 'row' ? singleRow(snap, item.row) : imageRow(snap, item));
            if (shown.more) out.push(moreRow(shown.more));
            return out;
        }

        function group(key, title, count, items, extra) {
            const id = uid + '-g-' + key;
            return '<section class="dm-sgroup" data-sgroup="' + key + '" aria-labelledby="' + id + '"><h3 class="dm-sgroup-title" id="' + id + '">' + esc(title) + '<span class="dm-count">' + count + '</span></h3><ul class="dm-slist' + (extra || '') + '">' + items.join('') + '</ul></section>';
        }

        function ignoredNote(snap) {
            const names = [];
            for (const host of snap.scopeHosts) {
                const entry = snap.state.stacks[host.id], ignored = entry && entry.listing ? entry.listing.ignored : [];
                for (const item of ignored) names.push(snap.multi ? host.name + '/' + item.name : item.name);
            }
            return names.length ? '<p class="dm-hint dm-ignored">' + esc(t('ignored_note', { count: names.length, names: names.slice(0, 6).join(', ') })) + '</p>' : '';
        }

        // The whole list pane: host cards first, then the groups. '' means "nothing to show yet" (the loading state paints).
        function list(snap) {
            const cards = [];
            let loading = 0;
            for (const host of snap.scopeHosts) {
                const state = snap.hostStates[host.id];
                // The banner above the list already explains a host whose containers could not be read either.
                const banner = state === 'unreachable' && snap.state.byHost[host.id] && snap.state.byHost[host.id].error;
                if (state === 'loading') loading += 1;
                else if (state !== 'ok' && !banner) cards.push(hostCard(snap, host, state));
            }
            const g = snap.sgroups, shown = g.stacks.length + g.external.length + g.singles.length;
            const parts = cards.slice();
            // Every section shows at most 200 entries (snap.limit), the single containers of one image fold into a group (snap.open).
            const view = snap.groupView || Groups.view(Groups.state(), false);
            const bounded = (key, rows, render) => { const shownRows = Groups.page(rows, key, view.limit); return shownRows.items.map(render).concat(shownRows.more ? [moreRow(shownRows.more)] : []); };
            // While the stack pane is open the left side is the compact list, whatever the Cards / List switch says.
            const asCards = pref('stacks.view', 'cards') !== 'list' && !((snap.state.stack || snap.state.project) && !snap.state.detail);
            if (g.stacks.length) parts.push(group('stacks', t('group_stacks'), g.stacks.length, bounded('sec:stacks', g.stacks, row => (asCards ? stackCard(snap, row) : stackRow(snap, row))), asCards ? ' is-cards' : ''));
            if (g.external.length) parts.push(group('external', t('group_external'), g.external.length, bounded('sec:external', g.external, row => externalRow(snap, row))));
            if (g.singles.length) parts.push(group('singles', t('group_single'), g.singles.length, singleItems(snap, g, view)));
            const listed = snap.scopeHosts.length > 0 && snap.scopeHosts.every(host => snap.hostStates[host.id] === 'ok');
            if (!shown && !cards.length) {
                const failed = views.allFailed(snap);
                if (failed) return failed;
                if (loading || !snap.state.hostsLoaded) return spinner();
                if (snap.query) return '<div class="dm-empty-inner">' + glyph('search', 'dm-empty-glyph') + '<h3>' + esc(t('no_match_title')) + '</h3><p>' + esc(t('no_match_body')) + '</p>' + button('clear-filters', t('clear_filters'), {}) + '</div>';
                if (listed) return '<div class="dm-empty-inner">' + glyph('stacks', 'dm-empty-glyph') + '<h3>' + esc(t('empty_stacks_title')) + '</h3><p>' + esc(t('empty_stacks_body')) + '</p>'
                    + (snap.canMutate ? button('new-stack', t('new_stack'), { primary: true, glyph: 'plus' }) : '') + '</div>';
                return '';
            }
            if (loading && !shown) parts.push(spinner());
            parts.push(ignoredNote(snap));
            return parts.join('');
        }

        // ---- the detail pane ----------------------------------------------------------------------------------------------

        function serviceRow(snap, hostId, service, host) {
            const tone = sm.serviceTone(service), state = sm.serviceStateId(service);
            const exit = state === 'exited' && service.exit_code != null ? ' · ' + t('svc_exit', { code: service.exit_code }) : '';
            const health = service.health && service.health !== 'healthy' ? ' · ' + t('svc_health_' + (['unhealthy', 'starting'].includes(service.health) ? service.health : 'none')) : '';
            const links = sm.portLinks(service.ports, sm.linkAddress(host, snap.pageHost));
            const ports = links.length ? '<span class="dm-svc-ports">' + links.map(link => (link.url
                ? '<a class="dm-port dm-portlink" href="' + esc(link.url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(link.url) + '">' + esc(link.label) + glyph('external', 'dm-port-ext') + '</a>'
                : '<span class="dm-port" title="' + esc(t('port_not_linked')) + '">' + esc(link.label) + '</span>')).join('') + '</span>' : '';
            // The service's container id may be the full one; the container list, the stream and its rings use the 12-character id.
            const cid = String(service.container_id || '').slice(0, 12);
            const open = cid && snap.state.byHost[hostId] && snap.state.byHost[hostId].containers.some(c => c && String(c.id).slice(0, 12) === cid)
                ? iconButton('open-service-container', t('svc_open_container', { name: service.name }), 'inspect', ' data-container-id="' + esc(cid) + '"', { focus: 'svc:' + service.name }) : '';
            const load = cid && state === 'running' ? '<span class="dm-svc-load" data-load="' + esc(hostId + '/' + cid) + '" data-load-kind="svc"></span>' : '';
            return '<li class="dm-svc" data-tone="' + tone + '">' + dot(tone) + '<div class="dm-svc-text"><span class="dm-name">' + esc(service.name) + '</span><span class="dm-sub" title="' + esc(service.image) + '">'
                + esc([t('svc_state_' + state) + health + exit, model.shortImage(service.image)].filter(Boolean).join(' · ')) + '</span></div>' + load + ports + open + '</li>';
        }

        function tile(id, label) {
            const two = id === 'net';
            return '<figure class="dm-dchart" data-dchart="' + id + '"><figcaption><span class="dm-dchart-label">' + esc(label) + '</span><span class="dm-dchart-value" data-dchart-value' + (two ? ' hidden' : '') + '>–</span></figcaption>'
                + '<div class="dm-dchart-plot" data-dchart-plot><span data-dchart-svg></span></div>' + (two ? '<span class="dm-dchart-legend" data-dchart-legend></span>' : '') + '</figure>';
        }
        // The small total charts of the pane (CPU, memory, network of all containers of the stack), filled in place by patch().
        function totals(hostId, ids) {
            return '<section class="dm-dcharts is-stack" data-stack-total data-host="' + esc(hostId) + '" data-ring-ids="' + esc(ids.join(',')) + '" aria-label="' + esc(t('charts_label')) + '">'
                + tile('cpu', t('chart_cpu')) + tile('mem', t('chart_mem')) + tile('net', t('chart_net')) + '</section>';
        }

        // The real uptime of a stack: the age of its youngest running container (the stack folder's creation says nothing about it). null when nothing runs.
        const UNIT_SECONDS = { seconds: 1, minutes: 60, hours: 3600, days: 86400, weeks: 604800, months: 2592000, years: 31536000 };
        function uptimeOf(snap, stack, detail) {
            const entry = snap.state.byHost[stack.hostId], ids = new Set((Array.isArray(detail.service_list) ? detail.service_list : []).map(service => String(service.container_id || '').slice(0, 12)).filter(Boolean));
            let best = null;
            for (const c of (entry && Array.isArray(entry.containers) ? entry.containers : [])) {
                if (!c || String(c.state).toLowerCase() !== 'running' || !(ids.has(String(c.id).slice(0, 12)) || c.compose_project === stack.name)) continue;
                const info = insight.statusAge(c.status);
                if (!info || info.phase !== 'up') continue;
                const seconds = info.less ? 0 : info.n * (UNIT_SECONDS[info.unit] || 1);
                if (!best || seconds < best.seconds) best = { seconds, info };
            }
            return best ? t('stack_up', { age: views.ageWords(best.info) }) : '';
        }

        function overview(snap) {
            const stack = snap.state.stack, detail = stack && stack.detail;
            if (!detail) return '';
            const host = snap.hosts.find(item => item.id === stack.hostId) || {};
            const services = Array.isArray(detail.service_list) ? detail.service_list : [];
            const parts = [];
            const ids = services.map(service => String(service.container_id || '').slice(0, 12)).filter(Boolean);
            if (ids.length) parts.push(totals(stack.hostId, ids));
            if (detail.parse_error) parts.push('<p class="dm-note">' + glyph('warning') + '<span>' + esc(t('parse_error', { message: detail.parse_error })) + '</span></p>');
            if (!services.length) parts.push('<p class="dm-muted">' + esc(sm.stackStatusId(detail) === 'draft' ? t('overview_draft') : t('overview_no_services')) + '</p>');
            else parts.push('<ul class="dm-svclist" aria-label="' + esc(t('overview_services')) + '">' + services.map(service => serviceRow(snap, stack.hostId, service, host)).join('') + '</ul>');
            const facts = [
                '<div class="dm-fact"><dt>' + esc(t('ov_path')) + '</dt><dd>' + esc(detail.dir) + '</dd></div>',
                '<div class="dm-fact"><dt>' + esc(t('ov_files')) + '</dt><dd>' + esc(detail.compose_file || FILE_NAMES.compose) + (detail.has_env ? ' · .env' : '') + '</dd></div>'
            ];
            parts.push('<dl class="dm-facts">' + facts.join('') + '</dl>');
            return parts.join('');
        }

        // Header of the pane: name, host, path, age, the two icon buttons, the accent button and the more menu.
        function head(snap) {
            const stack = snap.state.stack;
            if (!stack) return '';
            const detail = stack.detail, summary = detail || { name: stack.name, status: 'stopped', services: { total: 0, running: 0 } };
            const status = sm.stackStatusId(summary), actions = sm.stackActions(summary), tone = sm.STACK_TONE[status];
            const host = snap.hosts.find(item => item.id === stack.hostId) || { id: stack.hostId, name: stack.hostId };
            const op = snap.stackOps[stack.key] || null, busy = !!op;
            const can = snap.canMutate && !!detail;
            const attrs = ' data-stack-key="' + esc(stack.key) + '"';
            // The primary action comes first and is the only filled button; restart and stop are icons beside it, the rest sits in "more".
            const buttons = can ? button('stack-op', t('action_' + actions.primary), { primary: true, glyph: actions.primary === 'update' ? 'refresh' : 'deploy', attrs: attrs + ' data-op="' + actions.primary + '"', focus: 'sd:primary', disabled: busy, busy })
                + adaptiveButton('stack-op', t('action_restart') + ': ' + stack.name, t('action_restart'), 'restart', attrs + ' data-op="restart"', { focus: 'sd:restart', disabled: busy || !actions.restart })
                + adaptiveButton('stack-op', t('action_stop') + ': ' + stack.name, t('action_stop'), 'stop', attrs + ' data-op="stop"', { focus: 'sd:stop', disabled: busy || !actions.stop })
                + iconButton('stack-more', t('action_more'), 'more', attrs, { focus: 'sd:more' }) : '';
            const meta = [detail ? detail.dir : '', detail ? uptimeOf(snap, stack, detail) : ''].filter(Boolean).join(' · ');
            const tabs = sm.STACK_TABS.map(tab => '<button type="button" role="tab" class="dm-tab" id="' + uid + '-stab-' + tab + '" data-action="stack-tab" data-tab="' + tab + '" data-focus-id="stab:' + tab + '" aria-selected="' + (stack.tab === tab)
                + '" aria-controls="' + uid + '-spanel-' + tab + '" tabindex="' + (stack.tab === tab ? '0' : '-1') + '">' + esc(t('stab_' + tab)) + (snap.dirty[tab] ? '<span class="dm-dirty" aria-hidden="true">●</span><span class="dm-sr-only">' + esc(t('unsaved')) + '</span>' : '') + '</button>').join('');
            return '<header class="dm-sd-head"><div class="dm-sd-line"><div class="dm-sd-title">' + dot(busy ? 'info' : tone) + '<h2 id="' + uid + '-stack-title">' + esc(stack.name) + '</h2>' + chip(host.name, model.colorOf(host.color))
                + '<span class="dm-sd-status" data-tone="' + tone + '">' + esc(statusText(summary)) + '</span>' + opBadge(op && op.op) + '</div>'
                + iconButton('close-stack', t('drawer_close'), 'close', '', { focus: 'sd:close' }) + '</div>'
                + (meta ? '<p class="dm-sd-meta" title="' + esc(meta) + '">' + esc(meta) + '</p>' : '')
                + (buttons ? '<div class="dm-sd-actions">' + buttons + '</div>' : '') + '</header>'
                + '<div class="dm-tabs" role="tablist" aria-label="' + esc(t('tabs_label')) + '">' + tabs + '</div>';
        }

        // The panels the editors live in. Rendered once per opened stack; docker-manager-editor.js fills the surfaces and
        // keeps the toolbars (Save, Save and deploy) in step with the drafts.
        function shell(stack) {
            const bar = file => '<div class="dm-ed-bar"><span class="dm-ed-file">' + esc(FILE_NAMES[file]) + '</span><span class="dm-ed-state" data-ed-state="' + file + '" role="status"></span><span class="dm-spacer"></span>'
                + '<button type="button" class="dm-btn" data-action="save-file" data-file="' + file + '" data-focus-id="save:' + file + '" disabled><span>' + esc(t('editor_save')) + '</span></button>'
                + '<button type="button" class="dm-btn is-primary" data-action="save-deploy" data-file="' + file + '" data-focus-id="savedeploy:' + file + '" disabled>' + glyph('deploy') + '<span>' + esc(t('editor_save_deploy')) + '</span></button></div>';
            const panel = (tab, inner, hidden) => '<div role="tabpanel" class="dm-sd-panel" id="' + uid + '-spanel-' + tab + '" aria-labelledby="' + uid + '-stab-' + tab + '" data-panel="' + tab + '"' + (hidden ? ' hidden' : '') + '>' + inner + '</div>';
            return panel('overview', '<div class="dm-sd-overview" data-stack-overview></div>', stack.tab !== 'overview')
                + panel('map', '<div class="dm-mount" data-mount="map"></div>', stack.tab !== 'map')
                + panel('compose', bar('compose') + '<div class="dm-ed-surface" data-ed-surface="compose"></div>', stack.tab !== 'compose')
                + panel('env', '<p class="dm-hint dm-env-note" data-env-note></p>' + bar('env') + '<div class="dm-ed-surface" data-ed-surface="env"></div>', stack.tab !== 'env')
                + panel('logs', '<div class="dm-mount" data-mount="logs"></div>', stack.tab !== 'logs')
                + panel('terminal', '<div class="dm-mount" data-mount="terminal"></div>', stack.tab !== 'terminal');
        }

        // ---- the pane of an external compose project -------------------------------------------------------------------------

        // The listing entry of the open project (GET /hosts/{h}/stacks, member "external"), or null once it is gone.
        function projectOf(snap, project) {
            const entry = snap.state.stacks[project.hostId], listing = entry && entry.listing;
            return (listing && Array.isArray(listing.external) ? listing.external : []).find(item => item && item.name === project.name) || null;
        }
        // Its containers: the compose project name on that host, and the same working directory when the listing knows it.
        function projectContainers(snap, project) {
            const entry = snap.state.byHost[project.hostId], p = projectOf(snap, project);
            return (entry && Array.isArray(entry.containers) ? entry.containers : []).filter(c => c && c.compose_project === project.name && (!p || !p.working_dir || !c.compose_working_dir || c.compose_working_dir === p.working_dir));
        }

        function projectHead(snap) {
            const project = snap.state.project;
            if (!project) return '';
            const p = projectOf(snap, project), summary = p || { status: 'stopped' }, status = sm.stackStatusId(summary), tone = sm.STACK_TONE[status];
            const host = snap.hosts.find(item => item.id === project.hostId) || { id: project.hostId, name: project.hostId };
            const attrs = ' data-host-id="' + esc(project.hostId) + '" data-project="' + esc(project.name) + '"', busy = snap.state.busy.has(project.key);
            const buttons = snap.canMutate && p ? adaptiveButton('project-action', t('action_start') + ': ' + project.name, t('action_start'), 'play', attrs + ' data-act="start"', { focus: 'pd:start', disabled: busy })
                + adaptiveButton('project-action', t('action_stop') + ': ' + project.name, t('action_stop'), 'stop', attrs + ' data-act="stop"', { focus: 'pd:stop', disabled: busy })
                + adaptiveButton('project-action', t('action_restart') + ': ' + project.name, t('action_restart'), 'restart', attrs + ' data-act="restart"', { focus: 'pd:restart', disabled: busy }) : '';
            const tabs = sm.PROJECT_TABS.map(tab => '<button type="button" role="tab" class="dm-tab" id="' + uid + '-ptab-' + tab + '" data-action="project-tab" data-tab="' + tab + '" data-focus-id="ptab:' + tab + '" aria-selected="' + (project.tab === tab)
                + '" aria-controls="' + uid + '-ppanel-' + tab + '" tabindex="' + (project.tab === tab ? '0' : '-1') + '">' + esc(t('stab_' + tab)) + '</button>').join('');
            return '<header class="dm-sd-head"><div class="dm-sd-line"><div class="dm-sd-title">' + dot(tone) + '<h2 id="' + uid + '-stack-title">' + esc(project.name) + '</h2>' + chip(host.name, model.colorOf(host.color))
                + '<span class="dm-sd-status" data-tone="' + tone + '">' + esc(p ? statusText(summary) : t('project_gone')) + '</span></div>' + iconButton('close-project', t('drawer_close'), 'close', '', { focus: 'pd:close' }) + '</div>'
                + (p && p.working_dir ? '<p class="dm-sd-meta" title="' + esc(p.working_dir) + '">' + esc(p.working_dir) + '</p>' : '')
                + (buttons ? '<div class="dm-sd-actions">' + buttons + '</div>' : '') + '</header>'
                + '<div class="dm-tabs" role="tablist" aria-label="' + esc(t('tabs_label')) + '">' + tabs + '</div>';
        }

        function projectShell(project) {
            const panel = (tab, inner) => '<div role="tabpanel" class="dm-sd-panel" id="' + uid + '-ppanel-' + tab + '" aria-labelledby="' + uid + '-ptab-' + tab + '" data-panel="' + tab + '"' + (project.tab === tab ? '' : ' hidden') + '>' + inner + '</div>';
            return panel('overview', '<div class="dm-sd-overview" data-project-overview></div>') + panel('logs', '<div class="dm-mount" data-mount="logs"></div>');
        }

        function projectRow(snap, project, c) {
            const status = model.statusOf(c), name = model.containerName(c), key = project.hostId + '/' + model.containerId(c);
            const address = views.hostLink(snap, project.hostId);
            const ports = model.portItems(c.ports).filter(item => item.published).map(item => views.portChip(item, address, false)).join('');
            const load = status.tone === 'ok' ? '<span class="dm-svc-load" data-load="' + esc(project.hostId + '/' + String(c.id).slice(0, 12)) + '" data-load-kind="svc"></span>' : '';
            return '<li class="dm-svc" data-tone="' + status.tone + '">' + dot(status.tone) + '<div class="dm-svc-text"><span class="dm-name">' + esc(name) + '</span><span class="dm-sub" title="' + esc(c.image) + '">'
                + esc([views.statusLabel(status), c.compose_service, model.shortImage(c.image)].filter(Boolean).join(' · ')) + '</span></div>' + load + (ports ? '<span class="dm-svc-ports">' + ports + '</span>' : '')
                + iconButton('open-container', t('svc_open_container', { name }), 'inspect', ' data-row-key="' + esc(key) + '"', { focus: 'pc:' + c.id }) + '</li>';
        }

        function projectOverview(snap) {
            const project = snap.state.project;
            if (!project) return '';
            const p = projectOf(snap, project), list = projectContainers(snap, project), parts = [];
            parts.push('<p class="dm-note">' + glyph('folder') + '<span>' + esc(t('project_note')) + '</span></p>');
            if (!list.length) parts.push('<p class="dm-muted">' + esc(p ? t('project_no_containers') : t('project_gone')) + '</p>');
            else parts.push('<ul class="dm-svclist" aria-label="' + esc(t('nav_containers')) + '">' + list.map(c => projectRow(snap, project, c)).join('') + '</ul>');
            parts.push(button('show-project', t('project_show_containers'), { glyph: 'containers', attrs: ' data-project="' + esc(project.name) + '"', focus: 'pd:show' }));
            return parts.join('');
        }

        // Loading, failed or vanished stack: the pane says so instead of the shell.
        function problem(snap) {
            const stack = snap.state.stack;
            if (!stack || stack.status === 'ok') return '';
            const head2 = '<header class="dm-sd-head"><div class="dm-sd-line"><div class="dm-sd-title"><h2 id="' + uid + '-stack-title">' + esc(stack.name) + '</h2></div>' + iconButton('close-stack', t('drawer_close'), 'close', '', { focus: 'sd:close' }) + '</div></header>';
            if (stack.status === 'loading') return head2 + spinner();
            const gone = stack.error && stack.error.code === 'stack_not_found';
            return head2 + '<div class="dm-empty-inner"><p class="dm-error" role="alert">' + esc(gone ? t('stack_gone') : t('stack_load_failed') + ' ' + views.errorText(stack.error)) + '</p>'
                + (gone ? '' : button('retry-stack', t('banner_retry'), { glyph: 'refresh' })) + '</div>';
        }

        // ---- live figures --------------------------------------------------------------------------------------------------

        const known = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;
        const rings = (hostId, ids) => insight.sumRings(ids.map(id => ringOf(hostId, id)));
        const idsOf = el => String(el.dataset.ringIds || '').split(',').filter(Boolean);
        function patchFigure(el) {
            const ids = idsOf(el), sum = ids.length ? rings(el.dataset.stackRing, ids) : [], last = sum[sum.length - 1], sig = last ? last.t + ':' + sum.length + ':' + ids.length : 'none';
            if (el.dataset.sig === sig) return;
            el.dataset.sig = sig;
            const cpu = last ? charts.percent(last.cpu, lang) : '–', mem = last ? charts.bytes(last.mem, lang) : '–';
            if (el.dataset.ringStyle === 'card') {
                const cpuList = charts.series(sum, 'cpu');
                el.innerHTML = '<span class="dm-sfig is-cpu"><b>' + esc(cpu) + '</b><span>' + esc(t('chart_cpu')) + '</span></span><span class="dm-sfig-curve">'
                    + (last ? charts.sparkline(cpuList, { width: 120, height: 24, max: Math.max(10, ...cpuList.filter(known)), window: 60 }) : '') + '</span><span class="dm-sfig is-mem"><b>' + esc(mem) + '</b><span>' + esc(t('col_ram')) + '</span></span>';
                return;
            }
            if (el.dataset.ringStyle === 'card') {
                const cpuList = charts.series(sum, 'cpu');
                el.innerHTML = '<span class="dm-sfig is-cpu"><b>' + esc(cpu) + '</b><span>' + esc(t('chart_cpu')) + '</span></span><span class="dm-sfig-curve">'
                    + (last ? charts.sparkline(cpuList, { width: 120, height: 24, max: Math.max(10, ...cpuList.filter(known)), window: 60 }) : '') + '</span><span class="dm-sfig is-mem"><b>' + esc(mem) + '</b><span>' + esc(t('col_ram')) + '</span></span>';
                return;
            }
            if (el.dataset.ringStyle === 'list') { el.innerHTML = '<span class="dm-sfig" title="' + esc(t('chart_cpu')) + '">' + esc(cpu) + '</span><span class="dm-sfig" title="' + esc(t('chart_mem')) + '">' + esc(mem) + '</span>'; return; }
            const cpuSeries = charts.series(sum, 'cpu');
            el.innerHTML = '<span class="dm-sfig"><b>' + esc(cpu) + '</b><span>' + esc(t('chart_cpu')) + '</span>' + (last ? charts.sparkline(cpuSeries, { width: 64, height: 18, max: Math.max(10, ...cpuSeries.filter(known)), window: 60 }) : '') + '</span>'
                + '<span class="dm-sfig"><b>' + esc(mem) + '</b><span>' + esc(t('col_mem')) + '</span></span>';
        }
        function patchTotals(box) {
            const ids = idsOf(box), sum = rings(box.dataset.host, ids), last = sum[sum.length - 1], sig = last ? last.t + ':' + sum.length : 'none';
            if (box.dataset.sig === sig) return;
            box.dataset.sig = sig;
            if (!last) return;
            const rate = window.DockerManagerContainers.rateSeries, times = sum.map(point => point.t), rx = rate(sum, 'net_rx'), tx = rate(sum, 'net_tx');
            const lastOf = list => { for (let i = list.length - 1; i >= 0; i -= 1) if (known(list[i])) return list[i]; return null; };
            const rateText = value => (known(value) ? charts.bytes(value, lang) + '/s' : '–');
            const draw = (id, svg, value, legend) => { const tileEl = box.querySelector('[data-dchart="' + id + '"]'); tileEl.querySelector('[data-dchart-svg]').innerHTML = svg; tileEl.querySelector('[data-dchart-value]').textContent = value; const slot = tileEl.querySelector('[data-dchart-legend]'); if (slot) slot.innerHTML = legend || ''; };
            draw('cpu', charts.areaChart(charts.series(sum, 'cpu'), { series: 'cpu', unit: 'percent', window: 60, times, height: 56, grid: 2, floor: 10, label: t('chart_cpu') }), charts.percent(last.cpu, lang));
            draw('mem', charts.areaChart(charts.series(sum, 'mem'), Object.assign({ series: 'mem', unit: 'bytes', window: 60, times, height: 56, grid: 2, label: t('chart_mem') }, charts.memoryScale(charts.series(sum, 'mem')))), charts.bytes(last.mem, lang));
            draw('net', charts.areaChart(rx, { series: 'rx', unit: 'rate', window: 60, times, height: 56, grid: 2, second: tx, label: t('chart_net') }), '', charts.legend([{ line: 'solid', text: t('chart_in') + ' ' + rateText(lastOf(rx)) }, { line: 'dashed', text: t('chart_out') + ' ' + rateText(lastOf(tx)) }]));
        }
        // Writes the numbers and curves into the placeholders of the stack list and of the open pane (every one when the markup was just replaced).
        function patch(rootEl) {
            for (const el of rootEl.querySelectorAll('[data-stack-ring]')) patchFigure(el);
            for (const el of rootEl.querySelectorAll('[data-stack-total]')) patchTotals(el);
        }

        return { patch, list, head, shell, overview, problem, statusText, ageText, projectOf, projectContainers, projectHead, projectShell, projectOverview };
    }

    window.DockerManagerStacks = { create, FILE_NAMES };
})();
