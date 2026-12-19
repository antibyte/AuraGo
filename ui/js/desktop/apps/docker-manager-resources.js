/* Docker Manager resources: the Images, Volumes and Networks sections. A classic script (window.DockerManagerResources) with no DOM work at
   load. create(deps) gets the deps of docker-manager.js (see "sections" there) and returns {images, volumes, networks}, each
   {id, html(snap), patch(el, snap), live(el, keys), loads(el), action(name, el, event), key(event), dispose()}.
   The data comes from deps.store.state.resources[kind][hostId] = {items, loading, error, at} (the root loads it when the section opens and
   when the scope changes), the disk usage from state.df[hostId], and the "used by" joins from DockerManagerInsight.usage.
   What a section shows: a storage header (images and volumes: the df of the hosts in scope as one segmented bar), filter chips All / In use /
   Unused with counts, the toolbar search applied, a sortable table (aria-sort) with a thin size bar, "used by" as container chips that open
   the container drawer, the host chip under All hosts, per-host loading, error and partial notices and a bounded list (200, then "show more").
   "Clean up..." (per section and per unused row) opens the cleanup dialog on that category; the dialog still decides what may be removed.
   The table is plain markup that the root inserts only when it changed, so there is nothing to patch: live/loads/patch do nothing. */
(function () {
    'use strict';

    const PAGE = 200, USED_MAX = 3, TAG_MAX = 1, SUBNET_MAX = 2;
    const SORT_KEYS = { images: ['name', 'size', 'used', 'age'], volumes: ['name', 'size', 'driver', 'used', 'age'], networks: ['name', 'driver', 'used'] };
    const SORT_DEFAULT = { images: ['size', 'desc'], volumes: ['size', 'desc'], networks: ['name', 'asc'] };
    const FILTERS = ['all', 'used', 'unused'];
    const HASHY = /^[0-9a-f]{24,}$/i;
    const SEGMENT_IDS = ['images', 'containers', 'volumes', 'cache'];
    const DAY = 86400;

    const array = value => (Array.isArray(value) ? value : []);
    const text = value => (value == null ? '' : String(value));
    const known = value => typeof value === 'number' && Number.isFinite(value) && value >= 0;

    // "ghcr.io/immich-app/immich-server:v1.118.2" -> {path: "ghcr.io/immich-app/", repo: "immich-server", tag: "v1.118.2"}.
    function splitImage(ref) {
        let name = text(ref), tag = '', digest = '';
        const at = name.indexOf('@');
        if (at >= 0) { digest = name.slice(at + 1); name = name.slice(0, at); }
        const colon = name.lastIndexOf(':');
        if (colon > name.lastIndexOf('/')) { tag = name.slice(colon + 1); name = name.slice(0, colon); }
        const slash = name.lastIndexOf('/');
        return { path: slash >= 0 ? name.slice(0, slash + 1) : '', repo: name.slice(slash + 1), tag: tag || (digest ? digest.slice(0, 15) : '') };
    }
    const realTags = tags => array(tags).map(text).filter(tag => tag && !/^<none>/.test(tag));
    const shortId = id => text(id).replace(/^sha256:/, '').slice(0, 12);
    // A long hash-like (anonymous) volume name is cut in the middle; everything else keeps its name and the CSS ellipsis.
    const shorten = name => (HASHY.test(name) ? name.slice(0, 8) + '…' + name.slice(-6) : name);

    // How long ago, as {unit, n} for the age_u_* texts of the app (seconds since the moment).
    function ageUnit(seconds) {
        const s = Math.max(0, Math.floor(seconds));
        if (s < 60) return { unit: 'seconds', n: s };
        if (s < 3600) return { unit: 'minutes', n: Math.floor(s / 60) };
        if (s < DAY) return { unit: 'hours', n: Math.floor(s / 3600) };
        if (s < 7 * DAY) return { unit: 'days', n: Math.floor(s / DAY) };
        if (s < 30 * DAY) return { unit: 'weeks', n: Math.floor(s / (7 * DAY)) };
        if (s < 365 * DAY) return { unit: 'months', n: Math.floor(s / (30 * DAY)) };
        return { unit: 'years', n: Math.floor(s / (365 * DAY)) };
    }

    function section(kind, deps) {
        const { t, esc, lang, model, views, charts, insight, store, state } = deps;
        const glyph = views.glyph;
        const numberFormat = (() => { try { return new Intl.NumberFormat(lang); } catch (error) { return new Intl.NumberFormat(); } })();
        const plural = (() => { try { return new Intl.PluralRules(lang); } catch (error) { return new Intl.PluralRules(); } })();
        const bytes = value => charts.bytes(value, lang);
        const dateText = ms => { try { return new Date(ms).toLocaleString(lang); } catch (error) { return new Date(ms).toISOString(); } };

        // ---- view state (kept in the saved window state as one short string) -------------------------------------------------

        const ui = { filter: 'all', key: SORT_DEFAULT[kind][0], dir: SORT_DEFAULT[kind][1], limit: PAGE };
        (() => {
            const [filter, key, dir] = text(deps.pref('res_' + kind, '')).split('|');
            if (FILTERS.includes(filter)) ui.filter = filter;
            if (SORT_KEYS[kind].includes(key)) ui.key = key;
            if (dir === 'asc' || dir === 'desc') ui.dir = dir;
        })();
        const save = () => deps.setPref('res_' + kind, [ui.filter, ui.key, ui.dir].join('|'));
        const memo = { items: model.memo(), storage: model.memo() };

        // ---- data ------------------------------------------------------------------------------------------------------------

        function ageWords(seconds) {
            const info = ageUnit(seconds), form = plural.select(info.n);
            const words = t('age_u_' + info.unit + '_' + (form === 'one' || form === 'few' ? form : 'other'), { count: numberFormat.format(info.n) });
            return t('res_age_ago', { age: words });
        }

        // The items of every host in scope as one list: {key, hostId, hostName, hostColor, id, name, size, used, uses, count, created, raw, search}.
        function collect(snap) {
            const hosts = snap.scopeHosts, entries = hosts.map(host => state.resources[kind][host.id]);
            return memo.items([snap.rows, snap.hosts, state.scope, snap.multi].concat(entries), () => {
                const usage = insight.usage(snap.rows, state.resources, kind)[kind], items = [];
                hosts.forEach((host, index) => {
                    const entry = entries[index];
                    if (!entry) return;
                    const color = model.colorOf(host.color);
                    for (const raw of array(entry.items)) {
                        const idOrName = kind === 'images' ? text(raw.id) : kind === 'volumes' ? text(raw.name) : text(raw.name);
                        const key = host.id + '/' + (kind === 'networks' ? text(raw.id) || idOrName : idOrName);
                        const uses = array(usage[host.id + '/' + (kind === 'networks' ? raw.name : idOrName)]);
                        const fallbackCount = kind === 'volumes' ? array(raw.used_by).length : Number(raw.containers) > 0 ? Number(raw.containers) : 0;
                        const count = uses.length || fallbackCount;
                        const item = { key, hostId: host.id, hostName: text(host.name), hostColor: color, id: text(raw.id), name: idOrName, size: -1, used: count > 0, uses, count, created: 0, raw, builtin: false, multi: snap.multi };
                        if (kind === 'images') {
                            const tags = realTags(raw.tags);
                            item.tags = tags;
                            item.name = tags[0] || '';
                            item.size = known(raw.size) ? raw.size : -1;
                            item.created = (Number(raw.created) || 0) * 1000;
                            item.search = [tags.join(' '), shortId(raw.id)];
                        } else if (kind === 'volumes') {
                            item.size = known(raw.size) ? raw.size : -1;
                            item.created = Date.parse(raw.created_at || '') || 0;
                            item.fallbackNames = array(raw.used_by).map(text);
                            item.search = [raw.driver, raw.mountpoint];
                        } else {
                            item.builtin = !!raw.builtin;
                            item.used = count > 0 || item.builtin;
                            item.search = [raw.driver, array(raw.subnets).join(' ')];
                        }
                        item.search = item.search.concat([item.name, host.name, uses.map(use => use.name).join(' ')]).map(text).join(' ').toLowerCase();
                        items.push(item);
                    }
                });
                return items;
            });
        }

        function filtered(all, query) {
            const words = text(query).trim().toLowerCase().split(/\s+/).filter(Boolean);
            const matched = words.length ? all.filter(item => words.every(word => item.search.includes(word))) : all;
            const counts = { all: matched.length, used: matched.filter(item => item.used).length, unused: matched.filter(item => !item.used).length };
            const shown = ui.filter === 'all' ? matched : matched.filter(item => (ui.filter === 'used') === item.used);
            return { shown, counts };
        }

        function sorted(list) {
            const sign = ui.dir === 'desc' ? -1 : 1;
            const byName = (a, b) => model.compareText(a.name || a.id, b.name || b.id) || model.compareText(a.hostName, b.hostName);
            const value = item => (ui.key === 'size' ? item.size : ui.key === 'used' ? item.count : ui.key === 'age' ? item.created : 0);
            return list.slice().sort((a, b) => {
                if (ui.key === 'name') return sign * byName(a, b);
                if (ui.key === 'driver') return sign * (model.compareText(a.raw.driver, b.raw.driver) || byName(a, b));
                // Unknown sizes and ages go last in either direction.
                if (ui.key === 'size' && (a.size < 0) !== (b.size < 0)) return a.size < 0 ? 1 : -1;
                if (ui.key === 'age' && (!a.created) !== (!b.created)) return a.created ? -1 : 1;
                return sign * (value(a) - value(b)) || byName(a, b);
            });
        }

        // ---- markup pieces ---------------------------------------------------------------------------------------------------

        const attr = value => esc(text(value));
        const copyButton = (value, label) => '<button type="button" class="dm-icon-btn is-mini" data-action="res-copy" data-copy="' + attr(value) + '" data-tip="' + attr(label) + '" aria-label="' + attr(label) + '">' + glyph('copy') + '</button>';
        const badge = (word, tone) => '<span class="dm-res-badge"' + (tone ? ' data-tone="' + tone + '"' : '') + '>' + esc(word) + '</span>';

        function usedBy(item) {
            if (item.uses.length) {
                const chips = item.uses.slice(0, USED_MAX).map(use => '<button type="button" class="dm-ub" data-action="open-container" data-row-key="' + attr(use.key) + '" data-focus-id="ub:' + attr(item.key + '>' + use.key) + '"'
                    + ' data-tip="' + attr(use.name) + '" aria-label="' + attr(t('res_open_container', { name: use.name })) + '">' + (use.tone === 'warn' || use.tone === 'bad' ? views.mark(use.tone) : '') + '<span class="dm-ub-name">' + esc(use.name) + '</span></button>');
                const rest = item.uses.slice(USED_MAX);
                if (rest.length) chips.push('<span class="dm-ub is-more" tabindex="0" data-tip="' + attr(rest.map(use => use.name).join('\n')) + '" aria-label="' + attr(t('res_more_users', { names: rest.map(use => use.name).join(', ') })) + '">+' + rest.length + '</span>');
                return '<div class="dm-ubs">' + chips.join('') + '</div>';
            }
            if (item.fallbackNames && item.fallbackNames.length) return '<div class="dm-ubs">' + item.fallbackNames.slice(0, USED_MAX).map(name => '<span class="dm-ub is-plain"><span class="dm-ub-name">' + esc(name) + '</span></span>').join('')
                + (item.fallbackNames.length > USED_MAX ? '<span class="dm-ub is-more" tabindex="0" data-tip="' + attr(item.fallbackNames.slice(USED_MAX).join('\n')) + '">+' + (item.fallbackNames.length - USED_MAX) + '</span>' : '') + '</div>';
            if (item.count > 0 && !item.builtin) return '<span class="dm-muted">' + esc(t('res_n_containers', { count: item.count })) + '</span>';
            return '<span class="dm-muted">' + esc(item.builtin ? t('res_builtin_used') : t('res_unused')) + '</span>';
        }

        function sizeCell(item, max) {
            if (item.size < 0) return '<span class="dm-res-size is-unknown"><span class="dm-res-size-val dm-muted">–</span></span>';
            return '<span class="dm-res-size"><span class="dm-res-size-val">' + esc(bytes(item.size)) + '</span>'
                + charts.meter(item.size, max, { label: item.name || item.id, unit: 'bytes', lang }) + '</span>';
        }

        function ageCell(ms) {
            if (!ms) return '<span class="dm-muted">–</span>';
            return '<span class="dm-res-age" data-tip="' + attr(dateText(ms)) + '">' + esc(ageWords((Date.now() - ms) / 1000)) + '</span>';
        }

        function nameCell(item) {
            if (kind === 'images') {
                const first = item.tags.length ? splitImage(item.tags[0]) : null;
                const more = item.tags.slice(TAG_MAX);
                const title = first ? '<span class="dm-img-name" data-tip="' + attr(item.tags.join('\n')) + '">' + (first.path ? '<span class="dm-img-reg">' + esc(first.path) + '</span>' : '') + '<span class="dm-img-repo">' + esc(first.repo) + '</span>'
                    + (first.tag ? '<span class="dm-img-tag">' + esc(first.tag) + '</span>' : '') + '</span>'
                    + (more.length ? '<span class="dm-img-more" tabindex="0" data-tip="' + attr(more.join('\n')) + '" aria-label="' + attr(t('res_more_tags', { tags: more.join(', ') })) + '">+' + more.length + '</span>' : '')
                    : '<span class="dm-img-name is-untagged"><span class="dm-img-repo dm-muted">' + esc(shortId(item.id)) + '</span></span>' + badge(t('res_untagged'));
                return '<div class="dm-rname"><div class="dm-rname-line">' + title + (item.used ? '' : badge(t('res_unused'), 'quiet')) + '</div>'
                    + '<div class="dm-rname-sub"><code data-tip="' + attr(item.id) + '">' + esc(shortId(item.id)) + '</code></div></div>';
            }
            if (kind === 'volumes') {
                const shortName = shorten(item.name), cut = shortName !== item.name;
                const mount = text(item.raw.mountpoint), mountShown = mount.replace(/^\/var\/lib\/docker\/volumes\//, '…/');
                return '<div class="dm-rname"><div class="dm-rname-line"><span class="dm-rtitle' + (cut ? ' is-hash' : '') + '" data-tip="' + attr(item.name) + '">' + esc(shortName) + '</span>'
                    + (cut ? copyButton(item.name, t('res_copy_name')) : '') + (item.used ? '' : badge(t('res_unused'), 'quiet')) + '</div>'
                    + (mount ? '<div class="dm-rname-sub"><code class="dm-rmount" data-tip="' + attr(mount) + '">' + esc(mountShown) + '</code>' + copyButton(mount, t('res_copy_mount')) + '</div>' : '') + '</div>';
            }
            return '<div class="dm-rname"><div class="dm-rname-line"><span class="dm-rtitle" data-tip="' + attr(item.name) + '">' + esc(item.name) + '</span>' + (item.builtin ? badge(t('res_builtin')) : '')
                + (item.used || item.builtin ? '' : badge(t('res_unused'), 'quiet')) + '</div><div class="dm-rname-sub"><code>' + esc(shortId(item.id)) + '</code></div></div>';
        }

        function subnetCell(item) {
            const nets = array(item.raw.subnets).map(text);
            if (!nets.length) return '<span class="dm-muted">–</span>';
            return nets.slice(0, SUBNET_MAX).map(net => '<code class="dm-subnet">' + esc(net) + '</code>').join('')
                + (nets.length > SUBNET_MAX ? '<span class="dm-ub is-more" tabindex="0" data-tip="' + attr(nets.slice(SUBNET_MAX).join('\n')) + '">+' + (nets.length - SUBNET_MAX) + '</span>' : '');
        }

        const canClean = item => store.canMutate() && !item.used && !item.builtin;
        function actionCell(item) {
            const parts = [];
            if (kind === 'networks') parts.push('<button type="button" class="dm-icon-btn" data-action="res-map" data-focus-id="rmap:' + attr(item.key) + '" data-tip="' + attr(t('res_on_map')) + '" aria-label="' + attr(t('res_on_map')) + '">' + glyph('map') + '</button>');
            if (canClean(item)) parts.push('<button type="button" class="dm-icon-btn is-danger" data-action="res-cleanup-row" data-host-id="' + attr(item.hostId) + '" data-item-id="' + attr(kind === 'volumes' ? item.name : item.id) + '" data-focus-id="rclean:' + attr(item.key) + '"'
                + ' data-tip="' + attr(t('res_clean_row')) + '" aria-label="' + attr(t('res_clean_row_named', { name: item.name || shortId(item.id) })) + '">' + glyph('trash') + '</button>');
            return '<div class="dm-ractions">' + parts.join('') + '</div>';
        }

        // The columns: id, label key, sort key, class, cell(item, ctx).
        function columns(multi) {
            const name = { id: 'name', label: 'res_col_name', sort: 'name', cell: item => nameCell(item).replace(/<\/div>$/, (item.multi ? '<div class="dm-rhost-narrow">' + esc(item.hostName) + '</div>' : '') + '</div>') };
            const size = { id: 'size', label: 'res_col_size', sort: 'size', cell: (item, c) => sizeCell(item, c.max) };
            const used = { id: 'used', label: 'res_col_used', sort: 'used', cell: usedBy };
            const host = { id: 'host', label: 'res_col_host', cell: item => views.chip(item.hostName, item.hostColor) };
            const actions = { id: 'act', label: 'res_col_actions', cell: actionCell };
            let list;
            if (kind === 'images') list = [name, size, used, { id: 'age', label: 'res_col_age', sort: 'age', cell: item => ageCell(item.created) }];
            else if (kind === 'volumes') list = [name, size, { id: 'driver', label: 'res_col_driver', sort: 'driver', cell: item => '<span class="dm-res-badge">' + esc(text(item.raw.driver) || 'local') + '</span>' }, used, { id: 'age', label: 'res_col_created', sort: 'age', cell: item => ageCell(item.created) }];
            else list = [name, { id: 'driver', label: 'res_col_driver', sort: 'driver', cell: item => '<span class="dm-res-badge">' + esc(text(item.raw.driver)) + '</span>' }, { id: 'subnets', label: 'res_col_subnets', cell: subnetCell }, used];
            if (multi) list.push(host);
            list.push(actions);
            return list;
        }

        function head(col) {
            if (!col.sort) return '<th class="dm-rc dm-rc-' + col.id + '" scope="col">' + (col.id === 'act' ? '<span class="dm-sr-only">' + esc(t(col.label)) + '</span>' : esc(t(col.label))) + '</th>';
            const on = ui.key === col.sort, dir = on ? (ui.dir === 'asc' ? 'ascending' : 'descending') : 'none';
            return '<th class="dm-rc dm-rc-' + col.id + '" scope="col" aria-sort="' + dir + '"><button type="button" class="dm-sortbtn" data-action="res-sort" data-key="' + col.sort + '" data-focus-id="rsort:' + col.sort + '"><span>' + esc(t(col.label)) + '</span>'
                + glyph(on && ui.dir === 'asc' ? 'sortup' : 'sortdown') + '</button></th>';
        }

        function table(list, shownCount, multi) {
            const cols = columns(multi), max = list.reduce((top, item) => Math.max(top, item.size), 0), ctx = { max };
            const rows = list.slice(0, shownCount).map(item => '<tr class="dm-rrow" data-unused="' + !item.used + '" data-res-key="' + attr(item.key) + '">'
                + cols.map(col => '<td class="dm-rc dm-rc-' + col.id + '">' + col.cell(item, ctx) + '</td>').join('') + '</tr>').join('');
            return '<div class="dm-res-tablewrap"><table class="dm-res-table" data-kind="' + kind + '"><thead><tr>' + cols.map(head).join('') + '</tr></thead><tbody>' + rows + '</tbody></table></div>';
        }

        function skeleton(multi) {
            const cols = kind === 'networks' ? 4 : 5;
            const row = '<tr class="dm-rrow is-skeleton" aria-hidden="true"><td class="dm-rc dm-rc-name"><span class="dm-skel is-wide"></span><span class="dm-skel is-thin"></span></td>'
                + Array.from({ length: cols - 1 }, () => '<td class="dm-rc"><span class="dm-skel"></span></td>').join('') + (multi ? '<td class="dm-rc dm-rc-host"><span class="dm-skel"></span></td>' : '') + '</tr>';
            return '<div class="dm-res-tablewrap" role="status" aria-label="' + attr(t('loading')) + '"><table class="dm-res-table is-skeleton"><tbody>' + row.repeat(6) + '</tbody></table></div>';
        }

        function panel(name, title, body, button) {
            return '<div class="dm-res-empty"><div class="dm-empty-inner">' + glyph(name, 'dm-empty-glyph') + '<h3>' + esc(title) + '</h3>' + (body ? '<p>' + esc(body) + '</p>' : '') + (button || '') + '</div></div>';
        }

        // ---- storage header --------------------------------------------------------------------------------------------------

        function storageHeader(snap) {
            // An unreachable host has its own banner and no numbers to wait for.
            const hosts = snap.scopeHosts.filter(host => model.hostHealth(host, state.byHost[host.id]).state !== 'error');
            // Every host in scope failed: the banners say it, the card has nothing to wait for and goes away.
            if (!hosts.length) return '';
            const entries = hosts.map(host => state.df[host.id]);
            const withData = entries.filter(entry => entry && entry.df), missing = hosts.length - withData.length;
            const busy = entries.some(entry => !entry || entry.busy || entry.status === 'loading');
            const refresh = '<button type="button" class="dm-icon-btn" data-action="res-refresh" data-focus-id="rrefresh" data-tip="' + attr(t('res_refresh_storage')) + '" aria-label="' + attr(t('res_refresh_storage')) + '">' + glyph('refresh') + '</button>';
            if (!withData.length) {
                const failed = entries.length && entries.every(entry => entry && entry.status === 'error');
                return '<section class="dm-card dm-res-store" aria-label="' + attr(t('res_storage')) + '"><div class="dm-res-store-head"><h3>' + esc(t('res_storage')) + '</h3>' + (failed ? refresh : '') + '</div>'
                    + (failed ? '<p class="dm-res-note-inline" data-tone="warn">' + glyph('warning') + '<span>' + esc(t('res_storage_failed')) + '</span></p>'
                        : '<div class="dm-res-store-skel" role="status" aria-label="' + attr(t('loading')) + '"><span class="dm-skel is-big"></span><span class="dm-skel is-bar"></span></div>') + '</section>';
            }
            const info = memo.storage(withData.map(entry => entry.df).concat([lang]), () => insight.storage(withData.map(entry => entry.df)));
            const names = { images: t('res_seg_images'), containers: t('res_seg_containers'), volumes: t('res_seg_volumes'), cache: t('res_seg_cache') };
            const parts = info.parts.filter(part => SEGMENT_IDS.includes(part.id)).map(part => ({ id: part.id, value: part.size, label: names[part.id], text: bytes(part.size) }));
            const own = info.parts.find(part => part.id === kind);
            const note = missing > 0 ? '<p class="dm-res-note-inline" data-tone="warn">' + glyph('warning') + '<span>' + esc(busy ? t('res_storage_partial_loading', { count: missing }) : t('res_storage_partial', { count: missing })) + '</span></p>' : '';
            return '<section class="dm-card dm-res-store" aria-label="' + attr(t('res_storage')) + '" data-own="' + kind + '"><div class="dm-res-store-head"><h3>' + esc(t('res_storage')) + '</h3>' + (busy ? '<span class="dm-spinner is-small" aria-hidden="true"></span>' : '') + refresh + '</div>'
                + '<div class="dm-res-store-figures"><div class="dm-res-fig"><span class="dm-res-fig-val">' + esc(bytes(info.total)) + '</span><span class="dm-res-fig-label">' + esc(t('res_total')) + '</span></div>'
                + '<div class="dm-res-fig"><span class="dm-res-fig-val">' + esc(bytes(info.reclaimable)) + '</span><span class="dm-res-fig-label">' + esc(t('res_reclaimable')) + '</span></div>'
                + (own ? '<div class="dm-res-fig is-own"><span class="dm-res-fig-val">' + esc(bytes(own.reclaimable)) + '</span><span class="dm-res-fig-label">' + esc(t('res_reclaimable_in', { kind: names[kind] })) + '</span></div>' : '') + '</div>'
                + charts.segments(parts, { legend: true, label: t('res_storage') }) + note + '</section>';
        }

        // ---- the section -----------------------------------------------------------------------------------------------------

        function notices(snap) {
            const out = [];
            for (const host of snap.scopeHosts) {
                const entry = state.resources[kind][host.id];
                const health = model.hostHealth(host, state.byHost[host.id]);
                const name = snap.multi ? host.name : '';
                if (entry && entry.error && health.state !== 'error') {
                    out.push('<div class="dm-res-note" data-tone="bad" role="alert">' + glyph('warning') + '<span>' + esc(t('res_host_error', { host: host.name, message: views.errorText(entry.error) })) + '</span>'
                        + '<button type="button" class="dm-btn" data-action="res-retry" data-host-id="' + attr(host.id) + '" data-focus-id="rretry:' + attr(host.id) + '"><span>' + esc(t('banner_retry')) + '</span></button></div>');
                } else if (entry && entry.loading && entry.items.length && name) {
                    out.push('<div class="dm-res-note" data-tone="info" role="status"><span class="dm-spinner is-small" aria-hidden="true"></span><span>' + esc(t('res_host_loading', { host: host.name })) + '</span></div>');
                }
            }
            return out.length ? '<div class="dm-res-notes">' + out.join('') + '</div>' : '';
        }

        function toolbar(counts, shownCount, total, actionable, down) {
            const chips = FILTERS.map(name => '<button type="button" class="dm-filter" data-action="res-filter" data-res-filter="' + name + '" aria-pressed="' + (ui.filter === name) + '" data-focus-id="rfilter:' + name + '"><span>'
                + esc(t('res_filter_' + name)) + '</span><span class="dm-filter-count">' + counts[name] + '</span></button>').join('');
            const count = total > shownCount ? t('res_showing', { shown: shownCount, total }) : t('res_total_items', { count: total });
            const clean = store.canMutate() ? '<button type="button" class="dm-btn" data-action="res-cleanup" data-focus-id="rcleanup"' + (down ? ' disabled' : actionable ? '' : ' data-quiet="true"') + '>' + glyph('trash') + '<span>' + esc(t('res_clean_' + kind)) + '</span></button>' : '';
            return '<div class="dm-res-bar"><div class="dm-filters" role="group" aria-label="' + attr(t('res_filter_label')) + '">' + chips + '</div><span class="dm-res-count" role="status">' + esc(count) + '</span><span class="dm-spacer"></span>' + clean + '</div>';
        }

        // html() runs on every paint of the app: while none of its inputs changed (by identity), the previous string comes back and nothing is rebuilt or sorted.
        let htmlDeps = null, htmlOut = '';
        function html(snap) {
            const s = snap.state, inputs = [snap.rows, snap.hosts, snap.scopeHosts, snap.multi, snap.query, snap.canMutate, s.disabled, s.hostsLoaded, s.hostsFailed, state.scope, ui.filter, ui.key, ui.dir, ui.limit, lang, [...state.busy].join(','), Math.floor(Date.now() / 60000)];
            for (const host of snap.scopeHosts) {
                const df = state.df[host.id];
                inputs.push(state.resources[kind][host.id], state.byHost[host.id], host.status, df, df && df.df);
            }
            if (htmlDeps && htmlDeps.length === inputs.length && htmlDeps.every((value, index) => value === inputs[index])) return htmlOut;
            htmlOut = build(snap);
            htmlDeps = inputs;
            return htmlOut;
        }
        function build(snap) {
            const gated = views.gate(snap);
            const frame = inner => '<div class="dm-res" data-kind="' + kind + '">' + inner + '</div>';
            if (gated) return frame('<div class="dm-res-empty">' + gated + '</div>');
            const hosts = snap.scopeHosts;
            if (!hosts.length) return frame(panel(kind, t('res_empty_' + kind), ''));
            const all = collect(snap), multi = snap.multi;
            // Every host in scope is unreachable or failed to answer: the banners say why, the page says there is nothing to show (and nothing to clean up).
            const down = hosts.every(host => model.hostHealth(host, state.byHost[host.id]).state === 'error' || !!(state.resources[kind][host.id] && state.resources[kind][host.id].error));
            const pending = hosts.some(host => { const entry = state.resources[kind][host.id]; return !entry || (entry.loading && !entry.items.length && !entry.at); });
            const header = kind === 'networks' ? '' : storageHeader(snap);
            const { shown, counts } = filtered(all, snap.query);
            const list = sorted(shown);
            let body;
            if (!all.length) {
                const failed = hosts.every(host => { const entry = state.resources[kind][host.id]; return entry && entry.error; });
                body = pending && !down ? skeleton(multi) : down ? '<p class="dm-res-quiet">' + esc(t('ovw_down_nodata')) + '</p>' : failed ? '' : panel(kind, t('res_empty_' + kind), '');
            } else if (!list.length) {
                body = panel('search', t('no_match_title'), t('no_match_body'), '<button type="button" class="dm-btn" data-action="res-clear" data-focus-id="rclear"><span>' + esc(t('clear_filters')) + '</span></button>');
            } else {
                const limit = Math.min(ui.limit, list.length);
                body = table(list, limit, multi) + (list.length > limit ? '<div class="dm-res-more"><button type="button" class="dm-btn" data-action="res-more" data-focus-id="rmore"><span>' + esc(t('res_more', { count: Math.min(PAGE, list.length - limit) })) + '</span></button></div>' : '');
            }
            return frame(header + toolbar(counts, Math.min(ui.limit, list.length), list.length, counts.unused > 0, down && !all.length) + notices(snap) + body);
        }

        // ---- actions ---------------------------------------------------------------------------------------------------------

        // The host the "Clean up..." of the section starts on: the host of the scope, else the first host in scope with something unused.
        function cleanupHost() {
            if (state.scope !== 'all') return state.scope;
            const hosts = state.hosts.filter(host => state.resources[kind][host.id]);
            for (const host of hosts) {
                const entry = state.resources[kind][host.id];
                if (array(entry.items).some(raw => kind === 'volumes' ? !array(raw.used_by).length : kind === 'images' ? !(Number(raw.containers) > 0) : !(Number(raw.containers) > 0) && !raw.builtin)) return host.id;
            }
            return hosts.length ? hosts[0].id : undefined;
        }

        function action(name, el) {
            switch (name) {
                case 'res-filter': if (FILTERS.includes(el.dataset.resFilter)) { ui.filter = el.dataset.resFilter; ui.limit = PAGE; save(); deps.repaint(); } return true;
                case 'res-sort': {
                    const key = el.dataset.key;
                    if (!SORT_KEYS[kind].includes(key)) return true;
                    if (ui.key === key) ui.dir = ui.dir === 'asc' ? 'desc' : 'asc';
                    else { ui.key = key; ui.dir = key === 'name' || key === 'driver' ? 'asc' : 'desc'; }
                    save();
                    deps.repaint();
                    return true;
                }
                case 'res-more': ui.limit += PAGE; deps.repaint(); return true;
                case 'res-clear': ui.filter = 'all'; ui.limit = PAGE; save(); deps.setQuery(''); return true;
                case 'res-copy': void deps.copyText(el.dataset.copy || ''); return true;
                case 'res-map': deps.setSection('map'); return true;
                case 'res-cleanup': deps.openCleanup({ kind, hostId: cleanupHost() }); return true;
                case 'res-cleanup-row': deps.openCleanup({ kind, hostId: el.dataset.hostId, select: [el.dataset.itemId] }); return true;
                case 'res-retry': void store.loadResources(kind, el.dataset.hostId); void store.loadDf(el.dataset.hostId, { refresh: true }); return true;
                case 'res-refresh':
                    for (const host of state.hosts) if (state.scope === 'all' || host.id === state.scope) { void store.loadDf(host.id, { refresh: true }); void store.loadResources(kind, host.id); }
                    return true;
                default: return false;
            }
        }

        return { id: kind, html, patch() {}, live() {}, loads: () => ({}), action, key: () => false, dispose() {} };
    }

    function create(deps) {
        return { images: section('images', deps), volumes: section('volumes', deps), networks: section('networks', deps) };
    }

    window.DockerManagerResources = { create, splitImage, shorten, ageUnit };
})();
