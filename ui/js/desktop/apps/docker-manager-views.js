/* Docker Manager views: HTML builders for the rail (hosts, sections, host gauges), the banners (unreachable hosts, paused live
   updates), the container table, the empty states and the detail drawer. A classic script (window.DockerManagerViews) with no
   DOM work at load. Every function takes a snapshot and returns a string; docker-manager.js inserts it, keeps the focus and routes
   the events through data-action hooks. Numbers that arrive by stream (the load cells of the table, the gauges) are never part of
   the markup of the table: the cells are empty placeholders (data-load) that docker-manager-panes.js fills in place.
   User data (names, images, labels, log lines) always goes through esc(). Colour comes from data-tone and
   data-host-color attributes, never from inline styles. */
(function () {
    'use strict';

    const GLYPHS = {
        play: '<path d="M8 5l11 7-11 7z"/>',
        stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
        restart: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v6h-6"/>',
        pause: '<path d="M9 6v12M15 6v12"/>',
        kill: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
        remove: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
        logs: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5M9 13h7M9 17h7"/>',
        inspect: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
        more: '<circle cx="5" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.5" fill="currentColor" stroke="none"/><circle cx="19" cy="12" r="1.5" fill="currentColor" stroke="none"/>',
        lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        chevron: '<path d="M9 6l6 6-6 6"/>',
        refresh: '<path d="M20 12a8 8 0 1 1-2.4-5.7"/><path d="M20 4v6h-6"/>',
        close: '<path d="M6 6l12 12M18 6L6 18"/>',
        copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
        edit: '<path d="M4 20l1-4L16 5l3 3L8 19z"/>',
        server: '<rect x="3" y="4" width="18" height="6" rx="2"/><rect x="3" y="14" width="18" height="6" rx="2"/><path d="M7 7h.01M7 17h.01"/>',
        containers: '<rect x="6" y="3" width="14" height="5" rx="1"/><rect x="3" y="9.5" width="14" height="5" rx="1"/><rect x="7" y="16" width="14" height="5" rx="1"/>',
        search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
        warning: '<path d="M12 3l10 18H2z"/><path d="M12 10v5M12 18v.01"/>',
        check: '<path d="M5 12l5 5 9-10"/>',
        download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
        stacks: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 12.5l9 5 9-5M3 17l9 5 9-5"/>',
        deploy: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
        link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
        folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
        command: '<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>',
        file: '<path d="M6 3h9l4 4v14H6z"/><path d="M14 3v5h5"/>',
        trash: '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/>',
        overview: '<rect x="3" y="3" width="8" height="8" rx="1.5"/><rect x="13" y="3" width="8" height="5" rx="1.5"/><rect x="13" y="10" width="8" height="11" rx="1.5"/><rect x="3" y="13" width="8" height="8" rx="1.5"/>',
        map: '<circle cx="6" cy="6" r="2.5"/><circle cx="18" cy="8" r="2.5"/><circle cx="12" cy="18" r="2.5"/><path d="M8.3 6.4l7.3 1.2M7.2 8.2l3.7 7.7M16.8 10.3l-3.7 5.7"/>',
        images: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 9"/>',
        volumes: '<ellipse cx="12" cy="6" rx="8" ry="3"/><path d="M4 6v12c0 1.7 3.6 3 8 3s8-1.3 8-3V6M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"/>',
        networks: '<circle cx="12" cy="5" r="2.5"/><circle cx="5" cy="19" r="2.5"/><circle cx="19" cy="19" r="2.5"/><path d="M12 7.5v4M12 11.5H5.5v5M12 11.5h6.5v5"/>',
        grid: '<rect x="4" y="4" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1"/>',
        list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
        activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
        cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 2v4M15 2v4M9 18v4M15 18v4M2 9h4M2 15h4M18 9h4M18 15h4"/>',
        memory: '<rect x="3" y="8" width="18" height="8" rx="1.5"/><path d="M7 8v8M12 8v8M17 8v8M6 19v-3M18 19v-3"/>',
        alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.5v.01"/>',
        xcircle: '<circle cx="12" cy="12" r="9"/><path d="M9 9l6 6M15 9l-6 6"/>',
        checkcircle: '<circle cx="12" cy="12" r="9"/><path d="M8 12.5l3 3 5-6"/>',
        minus: '<path d="M5 12h14"/>',
        fit: '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>',
        sortup: '<path d="M12 19V5M6 11l6-6 6 6"/>',
        sortdown: '<path d="M12 5v14M6 13l6 6 6-6"/>',
        filter: '<path d="M3 5h18l-7 8v6l-4-2v-4z"/>',
        external: '<path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
        clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
        box: '<path d="M12 3l9 4.5v9L12 21l-9-4.5v-9z"/><path d="M3 7.5l9 4.5 9-4.5M12 12v9"/>'
    };
    // The sections of the app, in the order of the rail, with their glyph.
    const NAV_GLYPH = { overview: 'overview', map: 'map', stacks: 'stacks', containers: 'containers', images: 'images', volumes: 'volumes', networks: 'networks' };
    const COUNTLESS = ['overview', 'map'];
    const ACTION_GLYPH = { start: 'play', unpause: 'play', stop: 'stop', restart: 'restart', pause: 'pause', kill: 'kill', remove: 'remove' };
    const ERROR_KEYS = ['read_only', 'container_not_found', 'invalid_host', 'network', 'timeout', 'forbidden', 'host_not_prepared', 'api_too_old', 'stacks_unavailable',
        'stack_name_invalid', 'stack_not_found', 'stack_exists', 'operation_in_progress', 'file_too_large', 'runner_image_missing', 'stacks_dir_unavailable', 'convert_failed', 'revision_conflict',
        'invalid_operation', 'operation_not_found', 'docker_error', 'host_not_found', 'invalid_action', 'internal_error', 'bad_request', 'project_conflict',
        'stream_not_found', 'too_many_streams', 'websocket_required', 'container_not_running', 'helper_container', 'project_not_found',
        'forbidden_origin', 'docker_hosts_unavailable', 'docker_disabled'];
    // Codes whose own sentence is followed by the server's message, because the message names the cause.
    const DETAIL_ERROR_CODES = ['invalid_host', 'stacks_dir_unavailable', 'convert_failed', 'docker_error', 'bad_request', 'project_conflict'];
    // The labels of AuraGo's container protection ("owner" of the 409 answer) that are no AuraGo owner name, and the
    // docker_manager.protected_<kind> sentence of each.
    const PROTECTED_LABEL_KINDS = { self: 'self', 'docker-endpoint': 'endpoint', 'shared-network': 'network', unverified: 'unverified', docker_manager: 'helper' };
    const PORTS_SHOWN = 2;
    const TABS = ['overview', 'logs', 'terminal', 'inspect'];
    // These two tabs are follow panels that live as long as the drawer is open; the drawer repaints around them.
    const LIVE_TABS = ['logs', 'terminal'];
    // Terminal colour codes in container logs would show as stray characters.
    const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g;

    function create(deps) {
        const { t, esc, model, lang, uid } = deps;
        const charts = deps.charts || window.DockerManagerCharts;
        const Groups = deps.groups || window.DockerManagerGroups;
        const numberFormat = (() => { try { return new Intl.NumberFormat(lang); } catch (error) { return new Intl.NumberFormat(); } })();
        const dateTimeFormat = (() => { try { return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'medium' }); } catch (error) { return new Intl.DateTimeFormat(); } })();
        const num = value => numberFormat.format(value);
        const glyph = (name, cls) => '<svg class="dm-glyph' + (cls ? ' ' + cls : '') + '" viewBox="0 0 24 24" aria-hidden="true" focusable="false">' + (GLYPHS[name] || '') + '</svg>';
        const dot = tone => '<span class="dm-dot" data-tone="' + esc(tone) + '" aria-hidden="true"></span>';
        const chip = (name, color) => '<span class="dm-chip" data-host-color="' + esc(color) + '"><span class="dm-chip-dot" aria-hidden="true"></span>' + esc(name) + '</span>';
        const keyOf = row => row.key;
        const insight = deps.insight || window.DockerManagerInsight;
        const plural = (() => { try { return new Intl.PluralRules(lang); } catch (error) { return new Intl.PluralRules(); } })();
        // The tone of a row as a mark: a dot for the calm states, a glyph (triangle, crossed circle) for warn and bad, so colour never stands alone.
        const mark = tone => (tone === 'warn' || tone === 'bad'
            ? '<span class="dm-dot has-glyph" data-tone="' + esc(tone) + '" aria-hidden="true">' + glyph(tone === 'bad' ? 'xcircle' : 'warning') + '</span>' : dot(tone));

        // "8 days", "1 hour", "under 1 s": the age of a statusAge() result in words (the wording per unit and plural form is a translation).
        function ageWords(info) {
            if (info.less) return t('age_less');
            const form = plural.select(info.n), words = t('age_u_' + info.unit + '_' + (form === 'one' || form === 'few' ? form : 'other'), { count: num(info.n) });
            return info.about ? t('age_about', { age: words }) : words;
        }
        // The status line of Docker ("Up 8 days (healthy)", "Exited (137) 3 minutes ago") in the user's language: "seit 8 Tagen", "beendet (137) vor 3 Minuten".
        // Text that is not of that kind ("Created", "Dead", an engine we do not know) is shown as it is.
        function statusAge(status) {
            const raw = String(status == null ? '' : status), info = insight.statusAge(raw);
            if (!info) return raw;
            const age = ageWords(info), code = info.code === null ? '' : String(info.code);
            const head = info.phase === 'up' ? t('status_age_up', { age }) : t(info.phase === 'exited' ? 'status_age_exited' : 'status_age_restarting', { code, age });
            // A healthy container is the normal case and not mentioned; an unhealthy or starting one says so in its status word.
            return head;
        }

        function statusLabel(status) {
            if (status.id !== 'exited') return t('status_' + status.id);
            return t(status.requestedStop ? 'status_requested_stop_code' : 'status_exited_code', { code: status.code });
        }
        function actionLabel(action) { return action === 'remove' ? t('action_remove') : t('action_' + action); }
        function reasonText(reason) { return t('reason_' + model.reasonCode(reason)); }
        function protectedText(container) {
            const reason = model.protectedReason(container);
            if (!reason) return '';
            return reason.kind === 'owner' ? t('protected_owner', { owner: reason.owner }) : t('protected_' + reason.kind);
        }
        // The same sentences for the `owner` of a 409 container_protected_confirmation_required answer: the server names the most
        // specific reason by a label (self, docker-endpoint, shared-network, unverified) or by the AuraGo owner of the container.
        function protectedLabelText(label) {
            const kind = PROTECTED_LABEL_KINDS[label];
            if (kind) return t('protected_' + kind);
            return label ? t('protected_owner', { owner: label }) : '';
        }
        // A user-facing sentence for a failure. Codes without their own text show the generic sentence plus the server's message,
        // because that message names the cause (an engine error, a validation problem).
        function errorText(info) {
            const e = info || {}, data = e.data || {};
            // A log stream that ends with host_unreachable carries no classified reason: the server's message names the cause then.
            if (e.code === 'host_unreachable') return reasonText(e.reason) + (!e.reason && e.message ? ' ' + e.message : '');
            const known = ERROR_KEYS.includes(e.code), base = known ? t('error_' + e.code, { version: String(data.api_version || ''), command: String(data.command || '') }) : t('error_unknown');
            return (!known || DETAIL_ERROR_CODES.includes(e.code)) && e.message ? base + ' ' + e.message : base;
        }
        function stripAnsi(value) { return String(value || '').replace(ANSI, ''); }

        // ---- rail --------------------------------------------------------------------------------------------------

        // The numbers of the rail are slots (<span data-rail-count>) in the markup and arrive as texts in document order, so the app can
        // write them in place when only the numbers changed: a poll or an event never replaces the rail buttons (and the focus on one).
        function hostLine(host, entry, health, slot) {
            if (health.state === 'error') return '<span class="dm-host-sub" data-tone="' + health.tone + '">' + esc(t('host_error')) + '</span>';
            if (!entry || !entry.loaded) return '<span class="dm-host-sub">' + esc(health.state === 'ok' ? t('loading') : t('host_unknown')) + '</span>';
            return slot('dm-host-sub', t('count_running_total', model.hostCounts(host.id, { [host.id]: entry })));
        }

        const stackModelSections = () => (deps.stackModel || window.DockerManagerStackModel).SECTIONS;
        // The number next to a section: stacks and containers as before; images and volumes from the loaded lists, else from Docker's disk usage; networks from
        // the loaded lists. '' while nothing is known (an empty slot is not shown).
        function sectionCount(snap, section, totals) {
            if (section === 'stacks') return snap.stackCounts.total;
            if (section === 'containers') return totals.total;
            const s = snap.state, ids = s.scope === 'all' ? snap.hosts.map(host => host.id) : [s.scope];
            let sum = 0, any = false;
            for (const id of ids) {
                const listed = s.resources && s.resources[section] && s.resources[section][id], df = s.df && s.df[id] && s.df[id].df;
                if (listed && listed.items && !listed.error) { sum += listed.items.length; any = true; } else if (df && df[section] && Number.isFinite(df[section].count)) { sum += df[section].count; any = true; }
            }
            return any ? sum : '';
        }

        // {html, counts}: the rail markup with empty count slots, and the text of every slot.
        function railParts(snap) {
            const s = snap.state, scope = s.scope, totals = model.totalCounts(snap.hosts, s.byHost), counts = [];
            const slot = (cls, text) => { counts.push(String(text)); return '<span class="' + cls + '" data-rail-count></span>'; };
            const option = (id, color, name, titleText, line, tone, word) => {
                const selected = scope === id;
                return '<button type="button" role="option" class="dm-host-btn" data-action="pick-host" data-host-id="' + esc(id) + '" data-focus-id="host:' + esc(id) + '" aria-selected="' + selected
                    + '" tabindex="' + (selected ? '0' : '-1') + '" title="' + esc(titleText) + '"><span class="dm-swatch" data-host-color="' + esc(color) + '" aria-hidden="true"></span>'
                    + '<span class="dm-host-text"><span class="dm-host-name">' + esc(name) + '</span>' + line + '</span>' + (tone ? dot(tone) + '<span class="dm-sr-only">' + esc(word) + '</span>' : '') + '</button>';
            };
            const allLine = slot('dm-host-sub', t('count_running_total', totals));
            const items = [option('all', 'all', t('all_hosts'), t('all_hosts'), allLine, '', '')];
            for (const host of snap.hosts) {
                const entry = s.byHost[host.id], health = model.hostHealth(host, entry);
                items.push(option(host.id, model.colorOf(host.color), host.name, host.name + ' · ' + model.hostAddress(host), hostLine(host, entry, health, slot), health.tone, t('host_' + health.state)));
            }
            const navButton = section => '<button type="button" class="dm-nav-btn" data-action="pick-section" data-section="' + section + '" data-focus-id="nav:' + section + '"'
                + (snap.section === section ? ' aria-current="page"' : '') + '>' + glyph(NAV_GLYPH[section]) + '<span class="dm-nav-label">' + esc(t('nav_' + section)) + '</span>'
                + (COUNTLESS.includes(section) ? '' : slot('dm-count', sectionCount(snap, section, totals))) + '</button>';
            const html = '<div class="dm-rail-section"><h2 class="dm-rail-title" id="' + uid + '-hosts">' + esc(t('hosts_heading')) + '</h2>'
                + '<div class="dm-hosts" role="listbox" aria-labelledby="' + uid + '-hosts" data-host-list>' + items.join('') + '</div></div>'
                + '<nav class="dm-nav" aria-label="' + esc(t('nav_label')) + '">' + stackModelSections().map(navButton).join('') + '</nav>'
                + '<div class="dm-rail-foot"><button type="button" class="dm-link-btn" data-action="manage-hosts" data-focus-id="manage">' + glyph('server') + '<span>' + esc(t('manage_hosts')) + '</span></button></div>';
            return { html, counts };
        }

        // The rail with its numbers filled in.
        function rail(snap) {
            const parts = railParts(snap);
            let index = 0;
            return parts.html.replace(/ data-rail-count><\/span>/g, () => '>' + esc(parts.counts[index++]) + '</span>');
        }

        // ---- host gauges (a single host in scope) -----------------------------------------------------------------------

        // CPU and memory of the selected host from the 10 s host stats of the stream, and Docker's own disk usage from GET /hosts/{h}/df.
        // '' under All hosts. snap.hostStats = {host: data}, snap.liveStatus = {host: live|paused|connecting|off}, snap.state.df = {host: entry}.
        function railGauges(snap) {
            const s = snap.state, id = s.scope;
            if (id === 'all' || !snap.hosts.some(host => host.id === id)) return '';
            const stats = snap.hostStats[id], df = s.df[id], status = snap.liveStatus[id];
            const hasStats = !!stats && stats.cpu >= 0;
            const total = df && df.df ? df.df : null;
            const detail = total ? t('gauge_disk_detail', {
                images: charts.bytes(total.images && total.images.size, lang), containers: charts.bytes(total.containers && total.containers.size, lang),
                volumes: charts.bytes(total.volumes && total.volumes.size, lang), cache: charts.bytes(total.build_cache && total.build_cache.size, lang)
            }) : '';
            const refresh = '<button type="button" class="dm-icon-btn" data-action="refresh-df" data-host-id="' + esc(id) + '" data-focus-id="refresh-df" aria-label="' + esc(t('gauge_refresh')) + '" title="' + esc(t('gauge_refresh')) + '"'
                + (df && df.busy ? ' disabled aria-busy="true"' : '') + '>' + glyph('refresh') + '</button>';
            const notes = [];
            if (stats && stats.partial) notes.push(t('gauge_partial', { sampled: stats.sampled, running: stats.running }));
            if (status === 'paused' || status === 'off') notes.push(t('gauge_paused'));
            else if (!hasStats) notes.push(t('gauge_waiting'));
            if (df && df.error && !total) notes.push(t('gauge_failed'));
            return '<section class="dm-gauges" aria-labelledby="' + uid + '-gauges-title" data-gauges><h2 class="dm-rail-title" id="' + uid + '-gauges-title">' + esc(t('gauges_heading')) + '</h2>'
                + charts.gauge(hasStats ? stats.cpu : -1, 100, { label: t('gauge_cpu'), unit: 'percent', lang })
                + charts.gauge(stats && stats.mem_total > 0 ? stats.mem_used : -1, stats ? stats.mem_total : 0, { label: t('gauge_ram'), unit: 'bytes', lang })
                + '<div class="dm-gauge-row" title="' + esc(detail) + '">' + charts.gauge(total ? total.total : -1, 0, { label: t('gauge_disk'), unit: 'bytes', lang }) + refresh + '</div>'
                + (notes.length ? '<p class="dm-hint dm-gauge-note">' + esc(notes.join(' ')) + '</p>' : '') + '</section>';
        }

        // ---- banners (one per unreachable host in scope) ----------------------------------------------------------------

        // One slim line per unreachable host (glyph, title, the reason muted, small buttons on the right, the technical details behind a small toggle).
        // Two or more failed hosts share ONE banner that expands to those lines. The two toggles keep their state here; the root repaints on toggle.
        const bannerUi = { open: false, details: new Set() };
        function bannerLine(snap, host, health, stale, tag) {
            const id = uid + '-banner-' + host.id, shown = bannerUi.details.has(host.id) && !!health.message, reason = reasonText(health.reason) + (stale ? ' ' + t('stale_notice') : '');
            const small = (action, label, glyphName) => '<button type="button" class="dm-btn is-small" data-action="' + action + '" data-host-id="' + esc(host.id) + '" data-focus-id="' + (action === 'retry-host' ? 'retry:' : 'edit:') + esc(host.id)
                + '" aria-label="' + esc(label + ': ' + host.name) + '" title="' + esc(label) + '">' + glyph(glyphName) + '<span>' + esc(label) + '</span></button>';
            return '<div class="dm-hline" data-host-line="' + esc(host.id) + '"><span class="dm-banner-icon">' + glyph('warning') + '</span><' + tag + ' class="dm-hline-title" id="' + esc(id) + '">' + esc(t('banner_title', { host: host.name })) + '</' + tag + '>'
                + '<span class="dm-hline-reason" title="' + esc(reason) + '">' + esc(reason) + '</span><span class="dm-hline-actions">'
                + (health.message ? '<button type="button" class="dm-btn is-small is-quiet" data-action="toggle-banner-details" data-host-id="' + esc(host.id) + '" data-focus-id="bdetails:' + esc(host.id) + '" aria-label="' + esc(t('banner_details') + ': ' + host.name) + '" aria-expanded="' + shown + '">' + glyph('chevron', 'dm-chevron') + '<span>' + esc(t('banner_details')) + '</span></button>' : '')
                + small('retry-host', t('banner_retry'), 'refresh') + (snap.canEditHosts && !host.builtin ? small('edit-host', t('host_edit_title'), 'edit') : '') + '</span></div>'
                + (shown ? '<pre class="dm-pre dm-hline-pre">' + esc(health.message) + '</pre>' : '');
        }
        function banners(snap) {
            const out = [], failed = [];
            // The overview lists unreachable hosts in its "needs attention" list instead.
            for (const host of snap.section === 'overview' ? [] : snap.scopeHosts) {
                const entry = snap.state.byHost[host.id], health = model.hostHealth(host, entry);
                if (health.state !== 'error') continue;
                failed.push({ host, health, stale: !!(entry && entry.containers && entry.containers.length > 0) });
            }
            if (failed.length === 1) {
                const one = failed[0];
                out.push('<section class="dm-banner is-slim" data-tone="' + one.health.tone + '" aria-labelledby="' + esc(uid + '-banner-' + one.host.id) + '">' + bannerLine(snap, one.host, one.health, one.stale, 'h3') + '</section>');
            } else if (failed.length > 1) {
                const gid = uid + '-banner-group', names = failed.map(item => item.host.name).join(', ');
                out.push('<section class="dm-banner is-slim is-group" data-tone="bad" aria-labelledby="' + esc(gid) + '"><div class="dm-hline"><span class="dm-banner-icon">' + glyph('warning') + '</span><h3 class="dm-hline-title" id="' + esc(gid) + '">' + esc(t('banner_many', { count: failed.length })) + '</h3>'
                    + '<span class="dm-hline-reason" title="' + esc(names) + '">' + esc(names) + '</span><span class="dm-hline-actions"><button type="button" class="dm-btn is-small is-quiet" data-action="toggle-banners" data-focus-id="banner-group" aria-expanded="' + bannerUi.open + '">'
                    + glyph('chevron', 'dm-chevron') + '<span>' + esc(bannerUi.open ? t('banner_hide') : t('banner_list')) + '</span></button></span></div>'
                    + (bannerUi.open ? '<ul class="dm-hlist">' + failed.map(item => '<li>' + bannerLine(snap, item.host, item.health, item.stale, 'span') + '</li>').join('') + '</ul>' : '') + '</section>');
            }
            // A host whose events cannot be followed is polled every few seconds instead; say so, without blocking anything. A host that
            // is unreachable has its own banner above.
            for (const host of snap.scopeHosts) {
                const entry = snap.state.byHost[host.id];
                if (snap.liveStatus[host.id] !== 'paused' || model.hostHealth(host, entry).state === 'error') continue;
                out.push('<section class="dm-banner is-compact" data-tone="info" role="status" data-live-banner="' + esc(host.id) + '"><span class="dm-banner-icon">' + glyph('inspect') + '</span><div class="dm-banner-body"><p>'
                    + esc(t('live_paused', { host: host.name })) + '</p></div></section>');
            }
            return out.join('');
        }

        // ---- table -------------------------------------------------------------------------------------------------------

        function iconButton(action, extra, label, glyphName, o) {
            const key = o.key;
            return '<button type="button" class="dm-icon-btn' + (o.danger ? ' is-danger' : '') + '" data-action="' + action + '"' + extra + ' data-row-key="' + esc(key) + '" data-row-btn data-focus-id="' + o.focus
                + '" aria-label="' + esc(t('row_action_label', { action: label, name: o.name })) + '" title="' + esc(label) + '" tabindex="-1"' + (o.busy ? ' disabled aria-busy="true"' : '') + '>' + glyph(glyphName) + '</button>';
        }

        const COLS = 8;
        const loopback = ip => ip === '127.0.0.1' || ip === '::1' || /^127\./.test(String(ip || ''));
        // The address a browser can use for a host ('' when none): the page's own host name for the local engine, else the host's address.
        function hostLink(snap, hostId) {
            const host = (snap.hosts || []).find(item => item.id === hostId);
            return host ? (deps.stackModel || window.DockerManagerStackModel).linkAddress(host, snap.pageHost) : '';
        }
        // The address of a published TCP port, or '' (UDP, bound to the engine host's loopback, or no address known).
        function portUrl(item, address) {
            if (!item.published || item.type !== 'tcp' || !address || loopback(item.ip)) return '';
            return 'http://' + (address.includes(':') && !address.startsWith('[') ? '[' + address + ']' : address) + ':' + item.published;
        }
        // One port as a chip: a link where the address is known (new tab), else plain text with the reason in the title. `row` marks it for the roving tab stop of the table.
        function portChip(item, address, inRow) {
            const url = portUrl(item, address), label = item.published ? String(item.published) : item.internal + '/' + item.type;
            if (url) return '<a class="dm-port dm-portlink" href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" title="' + esc(item.label + ' · ' + url) + '"' + (inRow ? ' data-row-btn tabindex="-1"' : '') + '>' + esc(label) + glyph('external', 'dm-port-ext') + '</a>';
            return '<span class="dm-port" title="' + esc(item.label) + '">' + esc(label) + '</span>';
        }
        function portsCell(snap, container, address, shown) {
            const items = model.portItems(container.ports);
            if (!items.length) return '<span class="dm-muted" aria-hidden="true">—</span><span class="dm-sr-only">' + esc(t('ov_none')) + '</span>';
            const limit = shown || PORTS_SHOWN, rest = items.slice(limit);
            return items.slice(0, limit).map(item => portChip(item, address, !shown)).join('') + (rest.length ? '<span class="dm-port is-more" title="' + esc(rest.map(item => item.label).join(', ')) + '">+' + rest.length + '</span>' : '');
        }

        // "up 8 days · healthy", or "3 minutes ago" for a container that is not up (the exit code is already in the status word).
        function statusSub(c) {
            const info = insight.statusAge(c.status);
            if (!info) return String(c.status == null ? '' : c.status);
            if (info.phase !== 'up') return t('age_ago', { age: ageWords(info) });
            return statusAge(c.status);
        }
        const loadCell = (r, kind, on) => '<td role="gridcell" class="dm-cell-' + kind + '"' + (on ? ' data-load="' + esc(r.hostId + '/' + String(r.c.id).slice(0, 12)) + '" data-load-kind="' + kind + '"' : '') + '>' + (on ? '' : '<span class="dm-muted" aria-hidden="true">–</span>') + '</td>';

        // level: the aria-level of the row (members of an image group sit one deeper than the rows beside the group). cx: {addr(hostId)} of this paint.
        // hostInHeader: the group header above the row already shows the host chip, so the row does not repeat it.
        function row(snap, r, level, cx, hostInHeader) {
            const c = r.c, status = model.statusOf(c), name = model.containerName(c), id = model.containerId(c);
            const actions = model.actionsFor(c, !snap.canMutate), busy = snap.state.busy.has(r.hostId + '/' + id);
            const open = !!(snap.state.detail && snap.state.detail.key === r.key), checked = !!(snap.sel && snap.sel.has(r.key));
            const sub = [c.compose_service, c.id].filter(Boolean).join(' · ');
            const lock = model.isProtected(c) ? '<span class="dm-lock" role="img" aria-label="' + esc(protectedText(c)) + '" title="' + esc(protectedText(c)) + '">' + glyph('lock') + '</span>' : '';
            const live = status.id === 'running' || status.id === 'unhealthy' || status.id === 'starting';
            // Empty slots keep the four buttons of every row in the same columns.
            const slot = '<span class="dm-icon-slot" aria-hidden="true"></span>', buttons = [];
            buttons.push(actions.toggle
                ? iconButton('act', ' data-act="' + actions.toggle + '"', actionLabel(actions.toggle), ACTION_GLYPH[actions.toggle], { key: r.key, name, busy, focus: 'act:' + esc(r.key) + ':toggle' })
                : slot);
            buttons.push(!actions.restart ? slot : iconButton('act', ' data-act="restart"', actionLabel('restart'), 'restart', { key: r.key, name, busy, focus: 'act:' + esc(r.key) + ':restart' }));
            buttons.push(iconButton('logs', '', t('action_logs'), 'logs', { key: r.key, name, busy: false, focus: 'act:' + esc(r.key) + ':logs' }));
            buttons.push(iconButton('more', '', t('action_more'), 'more', { key: r.key, name, busy: false, focus: 'act:' + esc(r.key) + ':more' }));
            const select = snap.canSelect
                ? '<td role="gridcell" class="dm-cell-select" data-action="select-row" data-row-key="' + esc(r.key) + '"><input type="checkbox" class="dm-check-box" data-action="select-row" data-row-key="' + esc(r.key) + '" data-row-btn data-focus-id="sel:' + esc(r.key)
                    + '" tabindex="-1" aria-label="' + esc(t('select_row', { name })) + '"' + (checked ? ' checked' : '') + '></td>'
                : '<td role="gridcell" class="dm-cell-select"></td>';
            return '<tr class="dm-row" role="row" data-nav-key="' + esc(r.key) + '" data-row-key="' + esc(r.key) + '" data-focus-id="row:' + esc(r.key) + '" data-tone="' + status.tone + '" data-checked="' + checked + '" aria-level="'
                + (level || (snap.headers ? 2 : 1)) + '" aria-selected="' + open + '" aria-busy="' + busy + '" tabindex="-1">' + select
                + '<td role="gridcell" class="dm-cell-status">' + mark(status.tone) + '<span class="dm-status"><span class="dm-status-text">' + esc(statusLabel(status)) + '</span><span class="dm-status-sub">' + esc(statusSub(c)) + '</span></span></td>'
                + '<td role="gridcell" class="dm-cell-name"><span class="dm-name-line"><span class="dm-name" title="' + esc(name) + '">' + esc(name) + '</span>' + lock + (snap.multi && !hostInHeader ? chip(r.hostName, r.hostColor) : '') + '</span><span class="dm-sub">' + esc(sub) + '</span></td>'
                + '<td role="gridcell" class="dm-cell-image"><span class="dm-image" title="' + esc(c.image) + '">' + esc(model.shortImage(c.image)) + '</span></td>'
                + '<td role="gridcell" class="dm-cell-ports"><span class="dm-ports">' + portsCell(snap, c, cx ? cx.addr(r.hostId) : '') + '</span></td>'
                + loadCell(r, 'cpu', live) + loadCell(r, 'mem', live)
                + '<td role="gridcell" class="dm-cell-actions"><div class="dm-actions" role="group" aria-label="' + esc(t('row_actions_label', { name })) + '">' + buttons.join('') + '</div></td></tr>';
        }

        // The head of the table: the select-all box, the five sortable columns as header buttons (aria-sort on the cell) and the actions column.
        function headRow(snap) {
            const sort = snap.sort || null;
            const th = (name, label, sortable) => {
                const active = !!sort && sort.key === name;
                return '<th scope="col" role="columnheader" class="dm-col-' + name + '"' + (sortable ? ' aria-sort="' + (active ? (sort.dir === 'desc' ? 'descending' : 'ascending') : 'none') + '"' : '') + '>'
                    + (sortable ? '<button type="button" class="dm-sortbtn" data-action="sort" data-sort="' + name + '" data-focus-id="sort:' + name + '" title="' + esc(t('sort_by', { column: label })) + '"><span>' + esc(label) + '</span>'
                        + glyph(active && sort.dir === 'desc' ? 'sortdown' : 'sortup') + '</button>' : esc(label)) + '</th>';
            };
            const select = '<th scope="col" role="columnheader" class="dm-col-select">' + (snap.canSelect ? '<input type="checkbox" class="dm-check-box" data-action="select-all" data-focus-id="select-all" aria-label="' + esc(t('select_all')) + '" title="' + esc(t('select_all')) + '">' : '') + '</th>';
            return select + th('status', t('col_status'), true) + th('name', t('col_name'), true) + th('image', t('col_image'), true) + th('ports', t('col_ports'), false) + th('cpu', t('col_cpu'), true) + th('mem', t('col_ram'), true)
                + '<th scope="col" role="columnheader" class="dm-col-actions"><span class="dm-sr-only">' + esc(t('col_actions')) + '</span></th>';
        }


        function groupRow(snap, group, collapsed) {
            const name = group.kind === 'project' ? group.project : t('group_single');
            const counts = group.counts;
            const text = t('count_running_total', { running: counts.running, total: counts.total }) + (counts.problem ? ' · ' + t('group_problems', { count: counts.problem }) : '');
            return '<tr class="dm-group-row" role="row" data-nav-key="g:' + esc(group.key) + '" data-group-key="' + esc(group.key) + '" data-focus-id="group:' + esc(group.key) + '" data-action="toggle-group" aria-level="1" aria-expanded="' + !collapsed + '" tabindex="-1">'
                + '<td role="gridcell" colspan="8"><span class="dm-group-main">' + glyph('chevron', 'dm-chevron') + (group.kind === 'project' ? dot(group.tone) : '') + '<strong class="dm-group-name">' + esc(name) + '</strong>'
                + (snap.multi && group.kind === 'project' ? chip(group.hostName, group.hostColor) : '') + '<span class="dm-group-count">' + esc(text) + '</span></span></td></tr>';
        }

        // "3,257 stopped · 40 with problems · newest 3 d ago": the facts of an image group (the single containers of one image).
        function imageSummary(snap, group) {
            const parts = [t('image_group_count', { count: num(group.counts.total) })];
            if (group.counts.problem) parts.push(t('group_problems', { count: num(group.counts.problem) }));
            const age = group.newest ? (deps.stackModel || window.DockerManagerStackModel).age(group.newest, snap.now) : null;
            if (age) parts.push(t('image_group_newest', { age: t('age_' + age.unit, { count: age.n }) }));
            return parts.join(' · ');
        }
        const moreText = more => t('show_more', { count: num(more.count), hidden: num(more.hidden) });
        const imageTone = group => (group.counts.problem ? 'bad' : 'idle');

        // The group row of an image: a treegrid parent that opens by click, Enter, Space and Right (and closes with Left).
        function imageRow(snap, item, level) {
            const group = item.group, name = model.shortImage(group.image) || '—';
            return '<tr class="dm-group-row dm-image-row" role="row" data-nav-key="g:' + esc(group.key) + '" data-group-key="' + esc(group.key) + '" data-focus-id="group:' + esc(group.key) + '" data-action="toggle-group" aria-level="'
                + level + '" aria-expanded="' + item.open + '" tabindex="-1"><td role="gridcell" colspan="8"><span class="dm-group-main">' + glyph('chevron', 'dm-chevron') + dot(imageTone(group))
                + '<strong class="dm-group-name" title="' + esc(group.image) + '">' + esc(name) + '</strong><span class="dm-group-count">' + esc(imageSummary(snap, group)) + '</span></span></td></tr>';
        }

        // "Show 200 more (3,057 hidden)": a row of its own, so the keyboard reaches it like any other row of the treegrid.
        function moreRow(more, level) {
            return '<tr class="dm-more-row" role="row" data-nav-key="more:' + esc(more.key) + '" data-focus-id="morerow:' + esc(more.key) + '" aria-level="' + level + '" tabindex="-1"><td role="gridcell" colspan="8">'
                + '<button type="button" class="dm-btn" data-action="show-more" data-more-key="' + esc(more.key) + '" data-row-btn data-focus-id="more:' + esc(more.key) + '" tabindex="-1">' + esc(moreText(more)) + '</button></td></tr>';
        }

        // The rows of the table, bounded: [{key, html}] in display order. Every section and every opened image group shows at most
        // 200 entries (snap.limit) and ends with a "show more" row. snap.open(key) says whether an image group is open. The app
        // patches the table from this list, row by row.
        function tbodyItems(snap) {
            const items = [], headers = snap.headers, base = headers ? 2 : 1, addrs = new Map();
            const cx = { addr: hostId => { if (!addrs.has(hostId)) addrs.set(hostId, hostLink(snap, hostId)); return addrs.get(hostId); } };
            const view = snap.groupView || Groups.view(Groups.state(), false);
            const more = (entry, level) => items.push({ key: 'more:' + entry.key, html: moreRow(entry, level) });
            for (const group of snap.groups) {
                const collapsed = headers && snap.collapsed.has(group.key);
                if (headers) items.push({ key: 'g:' + group.key, html: groupRow(snap, group, collapsed) });
                if (collapsed) continue;
                const shown = Groups.plan(group.entries || Groups.entries(group.rows), group.key, view);
                // The header of a compose project names its host; the header of the single containers does not (neither does an image group).
                const inHeader = !!headers && snap.multi && group.kind === 'project';
                for (const item of shown.items) {
                    if (item.type === 'row') { items.push({ key: item.row.key, html: row(snap, item.row, base, cx, inHeader) }); continue; }
                    items.push({ key: 'g:' + item.group.key, html: imageRow(snap, item, base) });
                    for (const member of item.members) items.push({ key: member.key, html: row(snap, member, base + 1, cx, false) });
                    if (item.more) more(item.more, base + 1);
                }
                if (shown.more) more(shown.more, base);
            }
            return items;
        }
        const tbody = snap => tbodyItems(snap).map(item => item.html).join('');

        // ---- empty states ------------------------------------------------------------------------------------------------

        function panel(glyphName, title, body, button) {
            return '<div class="dm-empty-inner">' + glyph(glyphName, 'dm-empty-glyph') + '<h3>' + esc(title) + '</h3><p>' + esc(body) + '</p>' + (button || '') + '</div>';
        }
        const actionButton = (action, label, primary) => '<button type="button" class="dm-btn' + (primary ? ' is-primary' : '') + '" data-action="' + action + '" data-focus-id="' + action + '">' + esc(label) + '</button>';

        // What replaces both sections while Docker is switched off or the host list has not loaded (yet); '' otherwise.
        function gate(snap) {
            const s = snap.state;
            if (s.disabled) return panel('server', t('disabled_title'), t('disabled_body'), actionButton('open-settings', t('open_settings'), true));
            if (!s.hostsLoaded) {
                if (s.hostsFailed) return panel('warning', t('load_error_title'), errorText(s.hostsFailed), actionButton('refresh', t('banner_retry'), true));
                return '<div class="dm-empty-inner is-loading" role="status"><span class="dm-spinner" aria-hidden="true"></span><p>' + esc(t('loading')) + '</p></div>';
            }
            return '';
        }

        // Every host in scope failed and there is nothing to show from before: one clear message with a retry (the banners above name each host).
        function allFailed(snap) {
            const s = snap.state, hosts = snap.scopeHosts || [];
            if (!hosts.length || (snap.rows && snap.rows.length) || !hosts.every(host => s.byHost[host.id] && model.hostHealth(host, s.byHost[host.id]).state === 'error')) return '';
            return panel('warning', hosts.length > 1 ? t('all_failed_title') : t('one_failed_title'), hosts.length > 1 ? t('all_failed_body') : t('one_failed_body'), actionButton('refresh', t('banner_retry'), true));
        }

        // '' when the table has rows. Unreachable hosts are explained by their banners; when every host in scope failed a message with a retry button stands in.
        function empty(snap) {
            const s = snap.state, gated = gate(snap);
            if (gated) return gated;
            if (snap.visible.length) return '';
            if (snap.rows.length === 0) {
                const failed = allFailed(snap);
                if (failed) return failed;
                if (snap.scopeHosts.some(host => !s.byHost[host.id])) return '<div class="dm-empty-inner is-loading" role="status"><span class="dm-spinner" aria-hidden="true"></span><p>' + esc(t('loading')) + '</p></div>';
                if (snap.scopeHosts.every(host => !(s.byHost[host.id] && s.byHost[host.id].loaded))) return '';
                return panel('containers', t('empty_title'), snap.multi ? t('empty_all_body') : t('empty_body'));
            }
            return panel('search', t('no_match_title'), t('no_match_body'), actionButton('clear-filters', t('clear_filters'), false));
        }

        // ---- line diff (the revision-conflict dialog) -------------------------------------------------------------------

        // rows come from stackModel.lineDiff; unchanged runs collapse into one "N unchanged lines" row.
        function diffHtml(rows) {
            const body = deps.stackModel.collapseDiff(rows, 2).map(row => {
                if (row.type === 'skip') return '<div class="dm-diff-skip" role="row">' + esc(t('diff_skipped', { count: row.count })) + '</div>';
                const mark = row.type === 'add' ? '+' : row.type === 'del' ? '-' : '';
                const word = row.type === 'add' ? t('diff_added') : row.type === 'del' ? t('diff_removed') : '';
                return '<div class="dm-diff-row" role="row" data-diff="' + row.type + '"><span class="dm-diff-no" aria-hidden="true">' + (row.oldNo || '') + '</span><span class="dm-diff-no" aria-hidden="true">' + (row.newNo || '') + '</span>'
                    + '<span class="dm-diff-mark" aria-hidden="true">' + mark + '</span>' + (word ? '<span class="dm-sr-only">' + esc(word) + '</span>' : '') + '<code class="dm-diff-text">' + esc(row.text) + '</code></div>';
            }).join('');
            return '<div class="dm-diff" role="table" aria-label="' + esc(t('diff_label')) + '" tabindex="0">' + body + '</div>';
        }

        // ---- detail drawer -----------------------------------------------------------------------------------------------

        function fact(label, html) { return '<div class="dm-fact"><dt>' + esc(label) + '</dt><dd>' + html + '</dd></div>'; }
        const none = () => '<span class="dm-muted">' + esc(t('ov_none')) + '</span>';
        const copyBtn = (value, label) => '<button type="button" class="dm-icon-btn dm-copy" data-action="copy-text" data-copy="' + esc(value) + '" aria-label="' + esc(t('copy_value', { value: label || value })) + '" title="' + esc(t('copy')) + '">' + glyph('copy') + '</button>';

        function engineTimestamp(value) {
            if (typeof value !== 'string' || !value.trim()) return '';
            const millis = Date.parse(value);
            if (!Number.isFinite(millis)) return '';
            const date = new Date(millis);
            return date.getUTCFullYear() <= 1 ? '' : dateTimeFormat.format(date);
        }

        function inspectSummary(data) {
            const state = data && data.state;
            if (!state || typeof state !== 'object') return '';
            const facts = [];
            const started = engineTimestamp(state.StartedAt), finished = engineTimestamp(state.FinishedAt);
            if (started) facts.push(fact(t('inspect_engine_started'), esc(started)));
            if (finished) {
                const previous = state.Running === true && started && Date.parse(state.FinishedAt) < Date.parse(state.StartedAt);
                facts.push(fact(t(previous ? 'inspect_previous_run_finished' : 'inspect_engine_finished'), esc(finished)));
            }

            const health = state.Health && typeof state.Health === 'object' ? state.Health : null;
            const healthStatus = String(health && health.Status || '').trim().toLowerCase();
            const statusKey = healthStatus === 'healthy' || healthStatus === 'unhealthy' || healthStatus === 'starting'
                ? 'svc_health_' + healthStatus : health ? 'status_unknown' : 'svc_health_none';
            facts.push(fact(t('inspect_health_status'), esc(t(statusKey))));

            const logs = health && Array.isArray(health.Log) ? health.Log : [];
            let lastSuccess = null;
            for (const entry of logs) {
                if (entry && (entry.ExitCode === 0 || entry.ExitCode === '0')) lastSuccess = entry;
            }
            const successTime = lastSuccess && engineTimestamp(lastSuccess.End);
            const successLabel = lastSuccess
                ? successTime || t('inspect_health_success_time_missing')
                : logs.length ? t('inspect_health_no_success') : t('inspect_health_no_results');
            facts.push(fact(t('inspect_health_last_success'), esc(successLabel)));
            return '<section class="dm-dsec dm-inspect-summary" data-inspect-summary aria-labelledby="' + uid + '-inspect-summary"><h3 id="' + uid + '-inspect-summary">' + esc(t('inspect_engine_summary')) + '</h3><dl class="dm-facts is-compact">' + facts.join('') + '</dl></section>';
        }

        // "Running · up 6 days · healthy" / "Exited (137) · 3 minutes ago": the state in words with its age.
        function statusLine(c) {
            const status = model.statusOf(c), sub = statusSub(c);
            return statusLabel(status) + (sub && sub !== statusLabel(status) ? ' · ' + sub : '');
        }

        function mountKind(mount) { const type = String(mount && mount.type || '').toLowerCase(); return ['volume', 'bind', 'tmpfs'].includes(type) ? type : 'other'; }
        // The mounts by kind (volumes, bind mounts, tmpfs), each as "source → destination" with a copy button for the source.
        function mountsHtml(c) {
            const groups = {};
            for (const mount of (Array.isArray(c.mounts) ? c.mounts : [])) (groups[mountKind(mount)] || (groups[mountKind(mount)] = [])).push(mount);
            const kinds = ['volume', 'bind', 'tmpfs', 'other'].filter(kind => groups[kind]);
            if (!kinds.length) return none();
            return kinds.map(kind => '<div class="dm-mounts-kind"><h4>' + esc(kind === 'volume' ? t('mount_kind_volume') : kind === 'bind' ? t('mount_kind_bind') : kind === 'tmpfs' ? t('mount_kind_tmpfs') : t('mount_kind_other')) + '<span class="dm-count">' + groups[kind].length + '</span></h4><ul class="dm-mount-list">'
                + groups[kind].map(mount => {
                    const from = String(mount.name || mount.source || mount.destination || ''), to = String(mount.destination || '');
                    return '<li><span class="dm-mount-path"><code title="' + esc(from) + '">' + esc(from) + '</code>' + (to && to !== from ? '<span aria-hidden="true">→</span><code title="' + esc(to) + '">' + esc(to) + '</code>' : '') + '</span>' + copyBtn(from) + '</li>';
                }).join('') + '</ul></div>').join('');
        }

        // The compose project of a container as a button that opens the stack (managed) or the project pane (external); plain text when the listing does not know it.
        function stackLink(snap, r) {
            const c = r.c, project = String(c.compose_project || '');
            if (!project) return none();
            const entry = snap.state.stacks && snap.state.stacks[r.hostId], listing = entry && entry.listing, text = project + (c.compose_service ? ' · ' + c.compose_service : '');
            const known = name => listing && (Array.isArray(listing[name]) ? listing[name] : []).some(item => item && item.name === project);
            const managed = known('stacks'), external = !managed && known('external');
            if (!managed && !external) return esc(text);
            return '<button type="button" class="dm-linkbtn" data-action="' + (managed ? 'drawer-open-stack' : 'drawer-open-project') + '" data-stack-key="' + esc(r.hostId + '/' + project) + '" data-host-id="' + esc(r.hostId) + '" data-project="' + esc(project)
                + '" data-focus-id="d:stack">' + glyph('stacks') + '<span>' + esc(text) + '</span></button>';
        }

        // Stack, ports (links where an address is known), networks, mounts by kind.
        function connections(snap, r) {
            const c = r.c, address = hostLink(snap, r.hostId), items = model.portItems(c.ports), networks = Array.isArray(c.networks) ? c.networks : [];
            const line = (label, html) => '<div class="dm-conn"><dt>' + esc(label) + '</dt><dd>' + html + '</dd></div>';
            return '<section class="dm-dsec" aria-labelledby="' + uid + '-conn"><h3 id="' + uid + '-conn">' + esc(t('connections')) + '</h3><dl class="dm-conns">'
                + line(t('ov_stack'), stackLink(snap, r))
                + line(t('col_ports'), items.length ? '<span class="dm-port-row">' + items.map(item => portChip(item, address, false)).join('') + '</span>' : none())
                + line(t('ov_networks'), networks.length ? '<span class="dm-port-row">' + networks.map(name => '<span class="dm-port">' + esc(name) + '</span>').join('') + '</span>' : none())
                + line(t('ov_mounts'), mountsHtml(c)) + '</dl></section>';
        }

        function chartTile(id, label) {
            // Network and disk have two series: their values sit in a legend under the chart (a solid and a dashed swatch), one line each.
            const two = id === 'net' || id === 'disk';
            return '<figure class="dm-dchart" data-dchart="' + id + '"><figcaption><span class="dm-dchart-label">' + esc(label) + '</span><span class="dm-dchart-value" data-dchart-value' + (two ? ' hidden' : '') + '>–</span></figcaption>'
                + '<div class="dm-dchart-plot" data-dchart-plot><span data-dchart-svg></span><span class="dm-dchart-cross" data-dchart-cross hidden></span><span class="dm-dchart-tip" data-dchart-tip hidden></span></div>'
                + (two ? '<span class="dm-dchart-legend" data-dchart-legend></span>' : '') + '</figure>';
        }
        // The four charts; docker-manager-containers.js fills them in place from the live ring of the container.
        function chartBlock(r) {
            return '<section class="dm-dcharts" data-dcharts data-dkey="' + esc(r.hostId + '/' + String(r.c.id).slice(0, 12)) + '" aria-label="' + esc(t('charts_label')) + '">'
                + chartTile('cpu', t('chart_cpu')) + chartTile('mem', t('chart_mem')) + chartTile('net', t('chart_net')) + chartTile('disk', t('chart_disk')) + '</section>';
        }

        // A container that is not running shows how it ended and what to do about it instead of empty charts.
        function stoppedNotice(snap, r, status) {
            const c = r.c, actions = model.actionsFor(c, !snap.canMutate), busy = snap.state.busy.has(r.hostId + '/' + model.containerId(c)), info = insight.statusAge(c.status);
            const age = info && info.phase !== 'up' ? t('age_ago', { age: ageWords(info) }) : '';
            const tone = status.tone === 'bad' || status.tone === 'warn' ? status.tone : 'idle';
            const toggle = actions.toggle && actions.toggle !== 'stop' ? '<button type="button" class="dm-btn is-primary" data-action="act" data-act="' + actions.toggle + '" data-row-key="' + esc(r.key) + '" data-focus-id="d:n-' + actions.toggle + '"'
                + (busy ? ' disabled aria-busy="true"' : '') + '>' + glyph(ACTION_GLYPH[actions.toggle]) + '<span>' + esc(actionLabel(actions.toggle)) + '</span></button>' : '';
            return '<div class="dm-stopped" data-tone="' + tone + '" role="status"><span class="dm-stopped-mark">' + glyph(tone === 'bad' ? 'xcircle' : tone === 'warn' ? 'warning' : 'pause') + '</span>'
                + '<div class="dm-stopped-text"><strong>' + esc(statusLabel(status)) + '</strong>' + (age ? '<span>' + esc(age) + '</span>' : '') + '<span class="dm-muted">' + esc(t('stopped_hint')) + '</span></div>'
                + '<div class="dm-stopped-actions">' + toggle + '<button type="button" class="dm-btn" data-action="logs" data-row-key="' + esc(r.key) + '" data-focus-id="d:n-logs">' + glyph('logs') + '<span>' + esc(t('action_logs')) + '</span></button></div></div>';
        }

        function overview(snap, r) {
            const c = r.c, status = model.statusOf(c), note = protectedText(c), charted = ['running', 'unhealthy', 'starting'].includes(status.id);
            const facts = [fact(t('ov_host'), chip(r.hostName, r.hostColor)), fact(t('col_image'), '<span class="dm-image-full">' + esc(c.image) + '</span>'), fact(t('ov_id'), '<span class="dm-id">' + esc(String(c.id).slice(0, 12)) + copyBtn(model.containerId(c), String(c.id).slice(0, 12)) + '</span>'), fact(t('ov_created'), esc(model.formatCreated(c.created, lang)))];
            if (c.compose_working_dir) facts.push(fact(t('ov_workdir'), esc(c.compose_working_dir)));
            return (note ? '<p class="dm-note">' + glyph('lock') + '<span>' + esc(note) + '</span></p>' : '') + (charted ? chartBlock(r) : stoppedNotice(snap, r, status)) + connections(snap, r)
                + '<section class="dm-dsec" aria-labelledby="' + uid + '-facts"><h3 id="' + uid + '-facts">' + esc(t('facts')) + '</h3><dl class="dm-facts is-compact">' + facts.join('') + '</dl></section>';
        }

        function copyButton(action) {
            return '<button type="button" class="dm-btn" data-action="' + action + '" data-focus-id="' + action + '">' + glyph('copy') + '<span>' + esc(t('copy')) + '</span></button>';
        }

        function inspectPanel(detail) {
            const inspect = detail.inspect;
            let body;
            if (inspect.status === 'error') body = '<p class="dm-error" role="alert">' + esc(t('inspect_failed')) + ' ' + esc(errorText(inspect.error)) + '</p>';
            else if (inspect.status === 'ok') body = inspectSummary(inspect.data) + '<pre class="dm-log dm-code" tabindex="0" data-inspect aria-label="' + esc(t('tab_inspect')) + '">' + esc(JSON.stringify(inspect.data, null, 2)) + '</pre>';
            else body = '<p class="dm-muted" role="status">' + esc(t('inspect_loading')) + '</p>';
            return '<div class="dm-panel-tools">' + copyButton('copy-inspect') + '</div>' + body;
        }

        // Start or Stop, Restart and a "more" menu (pause, kill, remove, inspect, copy the id: the menu of the row).
        function drawerActions(snap, r) {
            const actions = model.actionsFor(r.c, !snap.canMutate), name = model.containerName(r.c);
            const busy = snap.state.busy.has(r.hostId + '/' + model.containerId(r.c));
            const button = (act, label, glyphName, primary) => '<button type="button" class="dm-btn' + (primary ? ' is-primary' : '') + '" data-action="act" data-act="' + act + '" data-row-key="' + esc(r.key) + '" data-focus-id="d:' + act + '"'
                + (busy ? ' disabled aria-busy="true"' : '') + ' aria-label="' + esc(t('row_action_label', { action: label, name })) + '">' + glyph(glyphName) + '<span>' + esc(label) + '</span></button>';
            const out = [];
            if (actions.toggle) out.push(button(actions.toggle, actionLabel(actions.toggle), ACTION_GLYPH[actions.toggle], actions.toggle !== 'stop'));
            if (actions.restart) out.push(button('restart', actionLabel('restart'), 'restart', false));
            out.push('<span class="dm-spacer"></span><button type="button" class="dm-btn dm-more-btn" data-action="more" data-row-key="' + esc(r.key) + '" data-focus-id="d:more" aria-haspopup="menu" aria-label="' + esc(t('row_action_label', { action: t('action_more'), name })) + '">'
                + glyph('more') + '<span>' + esc(t('action_more_short')) + '</span></button>');
            return '<div class="dm-drawer-actions">' + out.join('') + '</div>';
        }

        // {top, body, live}: top is the header with the actions and the tabs, body the panel of the Overview and Inspect tabs. On the
        // Logs and Terminal tabs body is '' and live names the persistent follow panel the app shows instead.
        function drawer(snap, r) {
            const detail = snap.state.detail, c = r.c, status = model.statusOf(c), name = model.containerName(c);
            const live = LIVE_TABS.includes(detail.tab) ? detail.tab : '', shown = live || (detail.tab === 'inspect' ? 'inspect' : 'overview');
            const tabs = TABS.map(tab => '<button type="button" role="tab" class="dm-tab" id="' + uid + '-tab-' + tab + '" data-action="tab" data-tab="' + tab + '" data-focus-id="tab:' + tab + '" aria-selected="' + (shown === tab)
                + '" aria-controls="' + uid + '-tabpanel-' + tab + '" tabindex="' + (shown === tab ? '0' : '-1') + '">' + esc(t('tab_' + tab)) + '</button>').join('');
            const body = live ? '' : shown === 'inspect' ? inspectPanel(detail) : overview(snap, r);
            const lock = model.isProtected(c) ? '<span class="dm-lock" role="img" aria-label="' + esc(protectedText(c)) + '" title="' + esc(protectedText(c)) + '">' + glyph('lock') + '</span>' : '';
            const top = '<header class="dm-drawer-head"><div class="dm-drawer-title">' + mark(status.tone) + '<h2 id="' + uid + '-drawer-title" title="' + esc(name) + '">' + esc(name) + '</h2>' + lock + '</div>'
                + '<button type="button" class="dm-icon-btn" data-action="close-detail" data-focus-id="close-detail" aria-label="' + esc(t('drawer_close')) + '" title="' + esc(t('drawer_close')) + '">' + glyph('close') + '</button></header>'
                + '<p class="dm-drawer-sub" data-tone="' + status.tone + '">' + esc(statusLine(c)) + '</p><p class="dm-drawer-image" title="' + esc(c.image) + '">' + esc(model.shortImage(c.image)) + '</p>'
                + drawerActions(snap, r)
                + '<div class="dm-tabs" role="tablist" aria-label="' + esc(t('tabs_label')) + '">' + tabs + '</div>';
            return {
                top, live,
                body: live ? '' : '<div class="dm-drawer-body" role="tabpanel" id="' + uid + '-tabpanel-' + shown + '" aria-labelledby="' + uid + '-tab-' + shown + '" data-tab-body="' + esc(detail.tab) + '">' + body + '</div>'
            };
        }


        return { glyph, dot, mark, statusAge, NAV_GLYPH, chip, statusLabel, actionLabel, reasonText, protectedText, protectedLabelText, errorText, stripAnsi, rail, railParts, railGauges, banners, bannerUi, tbody, tbodyItems, imageSummary, imageTone, moreText, gate, empty, allFailed, drawer, diffHtml, keyOf, TABS, ageWords, headRow, portChip, portsCell, hostLink, statusSub, statusLine, copyBtn, panel, actionButton };
    }

    window.DockerManagerViews = { create, TABS, LIVE_TABS, ACTION_GLYPH, NAV_GLYPH, GLYPHS };
})();
