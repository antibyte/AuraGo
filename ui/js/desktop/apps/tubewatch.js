// TubeWatch Virtual Desktop app (window.TubeWatchApp): followed YouTube channels, new videos and summaries.
// Data: /api/desktop/tubewatch/ (documentation/tubewatch/plans/2026-11-29-contract.md). Server and YouTube text is
// always escaped; links are built from validated IDs, and only https://www.youtube.com is opened.
(function () {
    'use strict';

    const instances = new Map();
    const base = '/api/desktop/tubewatch/';
    const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
    const CHANNEL_ID = /^UC[A-Za-z0-9_-]{22}$/;
    const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
    const MODES = ['list', 'notify', 'summarize'];
    const MODE_ICONS = { list: '≡', notify: '✉', summarize: '✦' };
    const LENGTHS = ['short', 'medium', 'detailed'];
    const STATES = ['queued', 'transcript', 'summarizing', 'done', 'no_transcript', 'failed', 'skipped'];
    const BUSY = ['queued', 'transcript', 'summarizing'];
    const REASONS = ['daily_limit', 'too_long', 'not_published', 'no_captions', 'llm_failed', 'invalid_summary', 'transcript_failed', 'disabled'];
    const CODES = ['invalid_input', 'not_found', 'duplicate', 'resolve_failed', 'consent_required', 'read_only', 'disabled', 'rate_limited', 'too_large', 'not_listed', 'unavailable', 'internal'];
    const BRANDS = { telegram: 'Telegram', discord: 'Discord', whatsapp: 'WhatsApp', ntfy: 'ntfy', pushover: 'Pushover' };
    const STATUSES = ['all', 'busy', 'ready', 'open', 'failed'];
    const STATUS_KEYS = { all: 'all', busy: 'sf_busy', ready: 'sf_ready', open: 'sf_open', failed: 'st_failed' };
    const SOURCES = { captions: 'src_captions', yepapi: 'src_yepapi', stt: 'src_stt' };
    const IMPORT_ERRORS = ['invalid_channel_id', 'channel_limit', 'store_failed'];
    const REFRESH_MS = 60000;
    const TOAST_MS = 6000;
    const CSV_MAX = 1024 * 1024;
    const LIST_CAP = 200;
    let serial = 0;
    let refreshTimer = 0;
    const refreshSubscribers = new Set();
    // Every open TubeWatch window shares one refresh timer and one conditional state request. ctx.api exposes the
    // response ETag as body.version and reports 304 Not Modified as an error with status 304.
    const sharedState = { etag: '', state: null, seq: 0, inflight: null, gen: 0 };

    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const clone = value => { try { return JSON.parse(JSON.stringify(value)); } catch (_) { return Object.assign({}, value); } };
    const channelURL = id => (CHANNEL_ID.test(id || '') ? 'https://www.youtube.com/channel/' + id : '');
    const videoURL = (id, seconds) => {
        if (!VIDEO_ID.test(id || '')) return '';
        return 'https://www.youtube.com/watch?v=' + id + (Number.isInteger(seconds) && seconds >= 0 ? '&t=' + seconds + 's' : '');
    };

    function stamp(total) {
        const h = Math.floor(total / 3600), m = Math.floor(total / 60) % 60, s = String(total % 60).padStart(2, '0');
        return h ? h + ':' + String(m).padStart(2, '0') + ':' + s : m + ':' + s;
    }

    function safeYouTubeURL(raw) {
        try {
            const u = new URL(String(raw || ''));
            return u.protocol === 'https:' && u.hostname === 'www.youtube.com' && !u.port && !u.username && !u.password ? u.href : '';
        } catch (_) {
            return '';
        }
    }

    function openExternal(raw) {
        const url = safeYouTubeURL(raw);
        if (url) window.open(url, '_blank', 'noopener,noreferrer');
        return !!url;
    }

    // A mutation must not be answered by a state request that started before it: such an answer can be a 304 and
    // would leave the sidebar stale until the next timer tick. Every successful mutation drops the shared ETag and
    // the in-flight request and counts a generation; an answer of an older generation is discarded and refetched.
    function invalidateSharedState() {
        sharedState.gen++;
        sharedState.etag = '';
        sharedState.inflight = null;
    }

    function loadSharedState(api) {
        if (sharedState.inflight) return sharedState.inflight;
        const options = sharedState.etag ? { headers: { 'If-None-Match': sharedState.etag } } : undefined;
        const gen = sharedState.gen;
        const own = { promise: null };
        own.promise = (async () => {
            try {
                // Deferred so that the request reference exists before the finally block can run.
                const payload = await Promise.resolve().then(() => api(base + 'state', options));
                if (gen !== sharedState.gen) return { state: sharedState.state || {}, seq: sharedState.seq, changed: false, stale: true };
                const etag = payload && typeof payload.version === 'string' ? payload.version : '';
                if (etag) sharedState.etag = etag;
                if (payload && typeof payload === 'object' && 'version' in payload) delete payload.version;
                sharedState.state = payload || {};
                sharedState.seq++;
                return { state: sharedState.state, seq: sharedState.seq, changed: true, stale: false };
            } catch (err) {
                if (err && err.status === 304) return { state: sharedState.state || {}, seq: sharedState.seq, changed: false, stale: gen !== sharedState.gen };
                throw err;
            } finally {
                if (sharedState.inflight === own.promise) sharedState.inflight = null;
            }
        })();
        sharedState.inflight = own.promise;
        return own.promise;
    }

    function subscribeRefresh(st) {
        refreshSubscribers.add(st);
        if (!refreshTimer) {
            refreshTimer = setInterval(() => {
                if (document.hidden) return;
                for (const sub of [...refreshSubscribers]) if (!sub.disposed) sub.tick();
            }, REFRESH_MS);
        }
    }

    function unsubscribeRefresh(st) {
        refreshSubscribers.delete(st);
        if (!refreshSubscribers.size && refreshTimer) { clearInterval(refreshTimer); refreshTimer = 0; }
    }

    function refreshPeers(except) {
        for (const sub of [...refreshSubscribers]) if (sub !== except && !sub.disposed) sub.tick();
    }

    function render(host, windowId, context) {
        dispose(windowId);
        const ctx = context || {};
        const controller = new AbortController();
        const uid = 'tw' + (++serial);
        const st = {
            controller, disposed: false, toast: 0, cleanup: [], state: null, videos: [], next: '', filter: 'new', channel: '',
            status: 'all', query: '', scope: '', expanded: new Set(), busy: new Set(), readonly: !!ctx.readonly, sideOpen: false,
            dialog: null, loaded: false, error: '', refreshing: false, again: false, last: 0, gen: 0, stateSeq: 0,
            cache: { bar: null, banners: null, side: null, items: null }, seenPending: new Set(), mutation: 0, tick: null
        };
        instances.set(windowId, st);
        const lang = document.documentElement.lang || 'en';
        const tr = (key, vars) => {
            const id = 'tubewatch.' + key;
            const value = typeof ctx.t === 'function' ? ctx.t(id) : '';
            const text = value && value !== id ? String(value) : key;
            return vars ? text.replace(/\{\{(\w+)\}\}/g, (all, name) => (name in vars ? String(vars[name]) : all)) : text;
        };
        const dt = key => (typeof ctx.t === 'function' ? ctx.t(key) : key);
        const ro = () => st.readonly || !!(st.state && st.state.read_only);
        const aborted = err => st.disposed || !!(err && err.name === 'AbortError');
        const num = n => { try { return new Intl.NumberFormat(lang).format(Number(n) || 0); } catch (_) { return String(Number(n) || 0); } };
        const codeText = code => (CODES.includes(code) ? tr('error.' + code) : '');
        const errorText = err => {
            const body = err && err.body;
            // Shared Desktop guards answer before TubeWatch runs: {"error":"desktop_readonly","code":"desktop_readonly"}.
            if (body && (body.code === 'desktop_readonly' || body.error === 'desktop_readonly')) return codeText('read_only');
            const code = body && body.error && body.error.code;
            return codeText(CODES.includes(code) ? code : (err && err.status ? 'internal' : 'unavailable'));
        };
        const viewKey = () => st.filter + '|' + st.channel;
        const clock = iso => { try { return new Intl.DateTimeFormat(lang, { hour: '2-digit', minute: '2-digit' }).format(new Date(iso)); } catch (_) { return ''; } };
        const when = iso => { try { return new Intl.DateTimeFormat(lang, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso)); } catch (_) { return ''; } };
        const langName = code => { try { return new Intl.DisplayNames([lang], { type: 'language' }).of(code) || code; } catch (_) { return code; } };
        const usable = node => !node.matches(':disabled') && node.getClientRects().length > 0;
        const fold = value => { try { return String(value ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLocaleLowerCase(lang); } catch (_) { return String(value ?? '').toLowerCase(); } };
        // A notify-mode row only records its delivery; it is not a summary job.
        const jobOf = video => (video.job && video.job.source !== 'notify' && STATES.includes(video.job.state) ? video.job : null);
        const statusOf = (video, job) => (job && (job.state === 'failed' || job.delivery === 'failed') ? 'failed'
            : job && BUSY.includes(job.state) ? 'busy' : video.summary ? 'ready' : 'open');
        const channelOf = id => ((st.state && st.state.channels) || []).find(item => item.id === id);

        function ago(iso) {
            const time = Date.parse(iso);
            if (!Number.isFinite(time)) return '';
            const sec = Math.round((time - Date.now()) / 1000), abs = Math.abs(sec);
            const [n, unit] = abs < 3600 ? [Math.round(sec / 60), 'minute'] : abs < 86400 ? [Math.round(sec / 3600), 'hour']
                : abs < 2592000 ? [Math.round(sec / 86400), 'day'] : abs < 31536000 ? [Math.round(sec / 2592000), 'month'] : [Math.round(sec / 31536000), 'year'];
            try { return new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(n, unit); } catch (_) { return ''; }
        }

        host.innerHTML = '<div class="tw-app" data-side="closed"><div class="tw-bar"></div><div class="tw-banners"></div>'
            + '<p class="tw-status" role="status" aria-live="polite"></p><div class="tw-body">'
            + `<nav class="tw-side" id="${uid}-side" aria-label="${esc(tr('channels'))}"></nav>`
            + `<section class="tw-list" aria-label="${esc(tr('videos'))}"><div class="tw-tools"></div><p class="tw-sr" role="status" aria-live="polite"></p><div class="tw-items" tabindex="-1"></div></section></div>`
            + '<div class="tw-layer" hidden></div><input type="file" class="tw-file" accept=".csv,text/csv" hidden data-vd-picker="tubewatch" data-vd-picker-path="Documents"></div>';
        const app = host.firstElementChild;
        const pick = selector => app.querySelector(selector);
        const bar = pick('.tw-bar'), banners = pick('.tw-banners'), toast = pick('.tw-status'), side = pick('.tw-side');
        const list = pick('.tw-list'), tools = pick('.tw-tools'), items = pick('.tw-items'), sr = pick('.tw-sr');
        const layer = pick('.tw-layer'), file = pick('.tw-file');
        // The search field and the status chips stay outside the re-rendered rows, so typing and focus survive a refresh.
        tools.innerHTML = '<div class="tw-scope" hidden></div><div class="tw-find"><span class="tw-find-ico" aria-hidden="true">⌕</span>'
            + `<input type="search" class="tw-search" data-fk="q" maxlength="120" autocomplete="off" spellcheck="false" placeholder="${esc(tr('search'))}" aria-label="${esc(tr('search'))}">`
            + `<button type="button" class="tw-clear" data-act="clear-query" aria-label="${esc(tr('search_clear'))}" title="${esc(tr('search_clear'))}" hidden>×</button></div>`
            + `<div class="tw-chips" role="group" aria-label="${esc(tr('status_filter'))}">`
            + STATUSES.map(name => `<button type="button" class="tw-chip-btn" data-act="status" data-status="${name}" data-fk="st:${name}" aria-pressed="false"><span>${esc(tr(STATUS_KEYS[name]))}</span><span class="tw-chip-n"></span></button>`).join('')
            + '</div>';
        const search = tools.querySelector('.tw-search'), clear = tools.querySelector('.tw-clear'), scope = tools.querySelector('.tw-scope');
        const announce = text => {
            toast.textContent = text || '';
            clearTimeout(st.toast);
            if (text) st.toast = setTimeout(() => { toast.textContent = ''; }, TOAST_MS);
        };

        function request(path, options) {
            const opts = Object.assign({ signal: controller.signal }, options || {});
            if ('json' in opts) {
                opts.headers = { 'Content-Type': 'application/json' };
                opts.body = JSON.stringify(opts.json);
                delete opts.json;
            }
            return ctx.api(base + path, opts);
        }

        function listPath(before, limit) {
            const query = new URLSearchParams({ filter: st.channel ? 'all' : st.filter, limit: String(limit) });
            if (st.channel) query.set('channel', st.channel);
            if (before) query.set('before', before);
            return 'videos?' + query;
        }

        async function refresh() {
            if (st.refreshing) { st.again = true; return; }
            st.refreshing = true;
            const view = viewKey(), mutation = st.mutation;
            try {
                const [stateResult, page] = await Promise.all([
                    loadSharedState(ctx.api),
                    request(listPath('', Math.min(LIST_CAP, Math.max(50, st.videos.length))))
                ]);
                if (st.disposed) return;
                // A seen mark or another mutation that landed while this response was on its way wins; fetch again
                // instead of overwriting it. The same holds for a state answer of an invalidated generation.
                if (mutation !== st.mutation || stateResult.stale === true) { st.again = true; return; }
                const fresh = stateResult.changed === true || st.stateSeq !== stateResult.seq;
                if (fresh || !st.state) {
                    st.state = clone(stateResult.state || {});
                    st.stateSeq = stateResult.seq;
                }
                if (view === viewKey()) {
                    st.videos = Array.isArray(page && page.videos) ? page.videos : [];
                    st.next = st.videos.length >= LIST_CAP ? '' : ((page && page.next) || '');
                    st.loaded = true;
                    st.gen++;
                } else {
                    st.again = true;
                }
                st.error = '';
                st.last = Date.now();
            } catch (err) {
                if (!aborted(err)) { st.error = errorText(err); st.loaded = true; }
            } finally {
                st.refreshing = false;
                if (!st.disposed) {
                    paint();
                    if (st.again) { st.again = false; refresh(); }
                }
            }
        }

        async function more() {
            if (!st.next || st.busy.has('more') || st.videos.length >= LIST_CAP) return;
            const view = viewKey(), gen = st.gen;
            st.busy.add('more');
            paint();
            try {
                const page = await request(listPath(st.next, 50));
                if (!st.disposed && view === viewKey() && gen === st.gen) {
                    const known = new Set(st.videos.map(item => item.id));
                    const incoming = (Array.isArray(page && page.videos) ? page.videos : []).filter(item => item && !known.has(item.id));
                    st.videos = st.videos.concat(incoming).slice(0, LIST_CAP);
                    st.next = st.videos.length >= LIST_CAP ? '' : ((page && page.next) || '');
                }
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete('more');
                paint();
            }
        }

        async function mutate(key, path, options, message) {
            if (st.busy.has(key)) {
                if (key.startsWith('ch:')) announce(tr('channel_busy'));
                return;
            }
            st.busy.add(key);
            paint();
            try {
                const result = await request(path, options);
                invalidateSharedState();
                if (!st.disposed) {
                    st.mutation++;
                    announce(message(result || {}));
                }
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete(key);
                if (!st.disposed) { refresh(); refreshPeers(st); }
            }
        }

        function markSeen(id) {
            const video = st.videos.find(item => item.id === id);
            if (!video || video.seen || ro() || st.seenPending.has(id)) return;
            st.seenPending.add(id);
            request('videos/' + id + '/seen', { method: 'POST' }).then(() => {
                st.seenPending.delete(id);
                invalidateSharedState();
                if (st.disposed) return;
                const current = st.videos.find(item => item.id === id);
                if (!current || current.seen) return;
                current.seen = true;
                st.mutation++;
                const counts = st.state && st.state.counts;
                const channel = channelOf(current.channel_id);
                if (counts) counts.new = Math.max(0, (counts.new || 0) - 1);
                if (channel) channel.unseen = Math.max(0, (channel.unseen || 0) - 1);
                paint();
                refreshPeers(st);
            }).catch(err => {
                st.seenPending.delete(id);
                if (!aborted(err)) announce(errorText(err));
            });
        }

        function visibleVideos() {
            const query = fold(st.query.trim());
            const newOnly = !st.channel && st.filter === 'new';
            return st.videos.filter(video => video && VIDEO_ID.test(video.id || '')
                && (!newOnly || !video.seen)
                && (!query || fold(video.title + ' ' + video.channel_title).includes(query))
                && (st.status === 'all' || statusOf(video, jobOf(video)) === st.status));
        }

        function scopeHTML() {
            const c = st.channel ? channelOf(st.channel) : null;
            if (!c) return '';
            const mode = MODES.includes(c.mode) ? c.mode : 'list';
            return `${avatar(c, 'tw-av-s')}<span class="tw-scope-name">${esc(c.title || c.id)}</span>`
                + `<span class="tw-scope-meta">${c.handle ? esc(c.handle) + ' · ' : ''}${esc(tr('mode_' + mode))}${c.unseen ? ' · ' + esc(tr('scope_new', { count: num(c.unseen) })) : ''}</span>`
                + `<button type="button" class="tw-btn tw-small" data-act="filter" data-filter="${st.filter}" data-fk="scope">${esc(tr('all_channels'))}</button>`;
        }

        function syncTools() {
            const query = fold(st.query.trim());
            const newOnly = !st.channel && st.filter === 'new';
            const counts = { all: 0, busy: 0, ready: 0, open: 0, failed: 0 };
            let shown = 0;
            for (const video of st.videos) {
                if (!video || !VIDEO_ID.test(video.id || '')) continue;
                if (query && !fold(video.title + ' ' + video.channel_title).includes(query)) continue;
                if (newOnly && video.seen) continue;
                const status = statusOf(video, jobOf(video));
                counts[status]++;
                counts.all++;
                if (st.status === 'all' || st.status === status) shown++;
            }
            for (const button of tools.querySelectorAll('[data-status]')) {
                const name = button.dataset.status;
                button.setAttribute('aria-pressed', String(name === st.status));
                button.classList.toggle('tw-zero', !counts[name]);
                button.querySelector('.tw-chip-n').textContent = num(counts[name] || 0);
            }
            clear.hidden = !st.query;
            const html = scopeHTML();
            if (html !== st.scope) { st.scope = html; scope.innerHTML = html; }
            scope.hidden = !html;
            if (st.loaded) {
                const text = tr('shown', { count: num(shown) });
                if (sr.textContent !== text) sr.textContent = text;
            }
        }

        function restoreFocus(fk, inItems) {
            if (!fk) return;
            const next = app.querySelector('[data-fk="' + CSS.escape(fk) + '"]');
            if (next && usable(next)) { next.focus(); return; }
            // The control became disabled while busy or disappeared with a removed row: use a sensible successor
            // instead of letting the focus fall back to document.body.
            if (!inItems && usable(search)) { search.focus(); return; }
            items.focus({ preventScroll: true });
        }

        function paintItems() {
            if (st.disposed) return;
            const active = document.activeElement;
            const keep = active && items.contains(active) ? active.closest('[data-fk]') : null;
            const fk = keep ? keep.dataset.fk : '';
            const html = itemsHTML();
            const changed = html !== st.cache.items;
            if (changed) {
                const top = list.scrollTop;
                st.cache.items = html;
                items.innerHTML = html;
                list.scrollTop = top;
            }
            syncTools();
            if (changed) restoreFocus(fk, true);
        }

        function paint() {
            if (st.disposed) return;
            const active = document.activeElement;
            const keep = active && app.contains(active) && !layer.contains(active) ? active.closest('[data-fk]') : null;
            const fk = keep ? keep.dataset.fk : '';
            const inItems = !!(keep && items.contains(keep));
            app.dataset.side = st.sideOpen ? 'open' : 'closed';
            const barHtml = barHTML();
            if (barHtml !== st.cache.bar) { st.cache.bar = barHtml; bar.innerHTML = barHtml; }
            const bannersHtml = bannersHTML();
            if (bannersHtml !== st.cache.banners) { st.cache.banners = bannersHtml; banners.innerHTML = bannersHtml; }
            const sideHtml = sideHTML();
            if (sideHtml !== st.cache.side) {
                const sideTop = side.scrollTop;
                st.cache.side = sideHtml;
                side.innerHTML = sideHtml;
                side.scrollTop = sideTop;
            }
            paintItems();
            restoreFocus(fk, inItems);
        }

        function barHTML() {
            const s = st.state || {}, counts = s.counts || {};
            const unseen = st.channel ? (channelOf(st.channel) || {}).unseen || 0 : counts.new || 0;
            const button = (act, label, cls, off) => {
                const disabled = ro() || off ? ' disabled' : st.busy.has(act) ? ' disabled aria-busy="true"' : '';
                return `<button type="button" class="tw-btn${cls || ''}" data-act="${act}" data-fk="${act}"${disabled}>${label}</button>`;
            };
            return `<button type="button" class="tw-btn tw-side-toggle" data-act="side" data-fk="side" aria-controls="${uid}-side" aria-expanded="${st.sideOpen}">☰ ${esc(tr('channels'))}</button>`
                + `<div class="tw-actions">${button('add', '+ ' + esc(tr('add')), ' tw-primary')}${button('import', esc(tr('import')))}`
                + `${button('check', '↻ ' + esc(tr('check')))}${button('seen-all', esc(tr('seen_all')), '', !unseen)}`
                + `<button type="button" class="tw-btn tw-icon" data-act="settings" data-fk="settings" aria-label="${esc(tr('settings'))}" title="${esc(tr('settings'))}">⚙</button></div>`;
        }

        function bannersHTML() {
            const out = [], pause = st.state && st.state.pause;
            if (ro()) out.push(`<p class="tw-banner">${esc(tr('readonly'))}</p>`);
            if (pause && Date.parse(pause.until) > Date.now()) {
                out.push(`<p class="tw-banner tw-warn">${esc(tr(pause.reason === 'rate_limited' ? 'paused_rate' : 'paused_server', { time: clock(pause.until) }))}</p>`);
            }
            if (st.error) {
                out.push(`<p class="tw-banner tw-warn"><span>${esc(st.error)}</span><button type="button" class="tw-btn tw-small" data-act="reload" data-fk="reload">${esc(dt('desktop.retry'))}</button></p>`);
            }
            return out.join('');
        }

        function avatar(channel, cls) {
            const initial = esc(Array.from(String(channel.title || channel.id || '?').trim())[0] || '?');
            const img = channel.has_avatar && CHANNEL_ID.test(channel.id || '') ? `<img src="${base}avatar/${channel.id}" alt="" loading="lazy">` : '';
            return `<span class="tw-av ${cls}" aria-hidden="true">${initial}${img}</span>`;
        }

        function budgetHTML() {
            const s = st.state;
            if (!s) return '';
            const cap = Number(s.settings && s.settings.daily_cap) || 0, used = Number(s.summaries_today) || 0;
            if (cap <= 0) return `<p class="tw-budget">${esc(tr('today_off'))}</p>`;
            return `<p class="tw-budget"><span>${esc(tr('today', { used: num(used), cap: num(cap) }))}</span>`
                + `<progress class="tw-meter" value="${Math.min(used, cap)}" max="${cap}" aria-hidden="true"></progress></p>`;
        }

        function sideHTML() {
            const s = st.state || {}, counts = s.counts || {};
            const current = (filter, channel) => (st.channel === channel && (channel || st.filter === filter) ? ' aria-current="true"' : '');
            const filterItem = (filter, dot, label, count) => `<li><button type="button" class="tw-nav-item" data-act="filter" data-filter="${filter}" data-fk="f:${filter}"${current(filter, '')}>`
                + `<span class="tw-dot" aria-hidden="true">${dot}</span><span class="tw-name">${esc(label)}</span><span class="tw-count">${num(count)}</span></button></li>`;
            const list = (Array.isArray(s.channels) ? s.channels : []).filter(c => CHANNEL_ID.test(c.id || ''));
            const channels = list.map(c => {
                const name = c.title || c.id, problem = tr('ch_error') + (codeText(c.last_error) ? ': ' + codeText(c.last_error) : '');
                const mode = MODES.includes(c.mode) ? c.mode : 'list';
                const busy = st.busy.has('ch:' + c.id);
                const flags = (c.status === 'error' ? `<span class="tw-flag tw-err" role="img" aria-label="${esc(problem)}" title="${esc(problem)}">⚠</span>` : '')
                    + (c.paused ? `<span class="tw-flag" role="img" aria-label="${esc(tr('paused'))}" title="${esc(tr('paused'))}">⏸</span>` : '');
                return `<li${busy ? ' aria-busy="true"' : ''}><button type="button" class="tw-nav-item" data-act="channel-filter" data-id="${c.id}" data-fk="c:${c.id}"${current('', c.id)}>`
                    + `${avatar(c, 'tw-av-s')}<span class="tw-name">${esc(name)}</span><span class="tw-sr">${esc(tr('mode_' + mode))}</span>${flags}`
                    + `<span class="tw-mode tw-mode-${mode}" aria-hidden="true" title="${esc(tr('mode_' + mode))}">${MODE_ICONS[mode]}</span>`
                    + `<span class="tw-count">${c.unseen ? num(c.unseen) : ''}</span></button>`
                    + `<button type="button" class="tw-more-btn" data-act="channel-menu" data-id="${c.id}" data-fk="m:${c.id}" aria-haspopup="menu" aria-label="${esc(tr('ch_menu') + ': ' + name)}">⋯</button></li>`;
            }).join('');
            return `<ul class="tw-nav">${filterItem('new', '●', tr('new'), counts.new)}${filterItem('all', '', tr('all'), counts.all)}</ul>`
                + `<h3 class="tw-side-title"><span>${esc(tr('channels'))}</span><span class="tw-count">${num(list.length)}</span></h3><ul class="tw-nav">${channels}</ul>`
                + budgetHTML();
        }

        function chipsHTML(video, job, preview) {
            const chips = [];
            if (video.summary) {
                if (!preview) chips.push(['tw-ok', '✦ ' + tr('st_done')]);
            } else if (job) {
                const why = ['failed', 'skipped', 'no_transcript'].includes(job.state) && REASONS.includes(job.reason) ? ' · ' + tr('r_' + job.reason) : '';
                const busy = BUSY.includes(job.state);
                chips.push([busy ? 'tw-busy' : job.state === 'failed' ? 'tw-fail' : 'tw-skip', (busy ? '⏳ ' : '') + tr('st_' + job.state) + why]);
            }
            if (video.job && video.job.delivery === 'failed') chips.push(['tw-fail', tr('delivery_failed'), video.job.delivery_error]);
            return chips.map(([cls, text, title]) => `<span class="tw-chip ${cls}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`).join('');
        }

        function previewHTML(video) {
            const tldr = String((video.summary || {}).tldr || '').trim();
            return tldr ? `<p class="tw-preview" data-act="summary" data-id="${video.id}" title="${esc(tr('summary'))}"><span class="tw-spark" aria-hidden="true">✦</span>${esc(tldr)}</p>` : '';
        }

        function summaryHTML(video, sid) {
            const s = video.summary || {};
            const points = (Array.isArray(s.points) ? s.points : []).map(point => {
                const sec = point && Number.isInteger(point.seconds) && point.seconds >= 0 ? point.seconds : null;
                const url = sec === null ? '' : safeYouTubeURL(videoURL(video.id, sec));
                return `<li>${url ? `<a data-fk="t:${video.id}:${sec}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(stamp(sec))}</a> ` : ''}${esc(point && point.text)}</li>`;
            }).join('');
            const meta = [SOURCES[s.source] ? tr(SOURCES[s.source]) : '', s.model === 'helper' ? tr('model_helper') : s.model === 'main' ? tr('model_main') : '', s.language ? langName(s.language) : ''].filter(Boolean).join(' · ');
            return `<div class="tw-sum" id="${sid}"><p><strong>${esc(tr('tldr'))}</strong> ${esc(s.tldr)}</p>${points ? `<ul>${points}</ul>` : ''}`
                + `${meta ? `<p class="tw-sum-meta">${esc(meta)}</p>` : ''}</div>`;
        }

        function rowHTML(video) {
            const job = jobOf(video);
            const open = !!video.summary && st.expanded.has(video.id), sid = uid + '-s-' + video.id;
            const canRun = !video.summary && !(job && BUSY.includes(job.state));
            const retry = !!job && job.state === 'failed';
            const runLabel = retry ? dt('desktop.retry') : tr('summarize');
            const runOff = ro() || st.busy.has(video.id) ? ' disabled' : '';
            const channel = CHANNEL_ID.test(video.channel_id || '') ? video.channel_id : '';
            const preview = open ? '' : previewHTML(video);
            const chips = chipsHTML(video, job, !!preview);
            return `<li class="tw-row${video.seen ? '' : ' tw-unseen'}" data-video="${video.id}" data-channel="${channel}">`
                + `<button type="button" class="tw-main" data-act="open-channel" data-fk="r:${video.id}" title="${esc(tr('open_channel'))}">`
                + `<span class="tw-thumb"><img src="${base}thumb/${video.id}" alt="" loading="lazy" width="120" height="68"></span>`
                + `<span class="tw-text"><span class="tw-vtitle">${esc(video.title)}${video.seen ? '' : `<span class="tw-sr"> ${esc(tr('unseen'))}</span>`}</span>`
                + `<span class="tw-meta"><span class="tw-ch">${esc(video.channel_title)}</span>${chips}`
                + `<span class="tw-age${chips ? '' : ' tw-sep'}" title="${esc(when(video.published_at))}">${esc(ago(video.published_at))}</span></span></span></button>`
                + `<span class="tw-row-actions">`
                + `<button type="button" class="tw-btn tw-icon" data-act="play" data-id="${video.id}" data-fk="p:${video.id}" aria-label="${esc(tr('play'))}" title="${esc(tr('play'))}">▶</button>`
                + (video.summary ? `<button type="button" class="tw-btn tw-icon" data-act="summary" data-id="${video.id}" data-fk="x:${video.id}" aria-expanded="${open}"${open ? ` aria-controls="${sid}"` : ''} aria-label="${esc(tr('summary'))}" title="${esc(tr('summary'))}">✦</button>`
                    : canRun ? `<button type="button" class="tw-btn tw-icon tw-run${retry ? ' tw-retry' : ''}" data-act="summarize" data-id="${video.id}" data-fk="s:${video.id}"${runOff} aria-label="${esc(runLabel)}" title="${esc(runLabel)}">${retry ? '↻' : '✎'}</button>` : '')
                + `</span>${preview}${open ? summaryHTML(video, sid) : ''}</li>`;
        }

        function emptyHTML() {
            if (st.error) {
                return `<div class="tw-empty"><p>${esc(st.error)}</p><button type="button" class="tw-btn" data-act="reload" data-fk="empty-reload">${esc(dt('desktop.retry'))}</button></div>`;
            }
            if (st.status !== 'all' || st.query.trim()) {
                return `<div class="tw-empty"><p>${esc(tr('empty_search'))}</p><button type="button" class="tw-btn" data-act="reset-filters" data-fk="reset">${esc(tr('reset_filters'))}</button></div>`;
            }
            if (st.channel) return `<p class="tw-empty">${esc(tr('empty_channel'))}</p>`;
            if (!((st.state && st.state.channels) || []).length) {
                const off = ro() ? ' disabled' : '';
                return `<div class="tw-empty"><p>${esc(tr('first_channel'))}</p><div class="tw-empty-actions">`
                    + `<button type="button" class="tw-btn tw-primary" data-act="add" data-fk="empty-add"${off}>+ ${esc(tr('add'))}</button>`
                    + `<button type="button" class="tw-btn" data-act="import" data-fk="empty-import"${off}>${esc(tr('import'))}</button></div></div>`;
            }
            if (st.filter === 'new') {
                return `<div class="tw-empty"><p>${esc(tr('empty_new'))}</p><button type="button" class="tw-btn" data-act="filter" data-filter="all" data-fk="empty-all">${esc(tr('show_all'))}</button></div>`;
            }
            return `<p class="tw-empty">${esc(tr('empty'))}</p>`;
        }

        function itemsHTML() {
            if (!st.loaded) return `<p class="tw-empty">${esc(dt('desktop.loading'))}</p>`;
            const rows = visibleVideos();
            const moreButton = st.next && st.videos.length < LIST_CAP ? `<button type="button" class="tw-btn tw-more" data-act="more" data-fk="more"${st.busy.has('more') ? ' disabled aria-busy="true"' : ''}>${esc(tr('more'))}</button>` : '';
            if (!rows.length) return emptyHTML() + moreButton;
            const group = videos => `<ul class="tw-rows">${videos.map(rowHTML).join('')}</ul>`;
            // A channel shows its unseen videos first, so the list matches the count in the sidebar.
            if (st.channel && st.status === 'all' && !st.query.trim()) {
                const fresh = rows.filter(video => !video.seen), seen = rows.filter(video => video.seen);
                return (fresh.length ? group(fresh) : '') + (seen.length ? `<h3 class="tw-split">${esc(tr('seen_before'))}</h3>` + group(seen) : '') + moreButton;
            }
            return group(rows) + moreButton;
        }

        function openRow(row) {
            if (!row) return;
            openExternal(channelURL(row.dataset.channel));
            markSeen(row.dataset.video);
            paint();
        }

        function clearQuery() {
            st.query = '';
            search.value = '';
            list.scrollTop = 0;
            paintItems();
            search.focus();
        }

        function act(name, el) {
            const id = el.dataset.id || '';
            if (name === 'side') { st.sideOpen = !st.sideOpen; paint(); return; }
            if (name === 'filter' || name === 'channel-filter') {
                if (name === 'filter') { st.filter = el.dataset.filter === 'all' ? 'all' : 'new'; st.channel = ''; } else { st.channel = CHANNEL_ID.test(id) ? id : ''; }
                Object.assign(st, { videos: [], next: '', loaded: false, sideOpen: false });
                st.gen++;
                st.expanded.clear();
                list.scrollTop = 0;
                paint();
                refresh();
                return;
            }
            if (name === 'status') {
                st.status = STATUSES.includes(el.dataset.status) ? el.dataset.status : 'all';
                list.scrollTop = 0;
                paintItems();
                return;
            }
            if (name === 'clear-query') { clearQuery(); return; }
            if (name === 'reset-filters') {
                st.status = 'all';
                st.query = '';
                search.value = '';
                list.scrollTop = 0;
                paintItems();
                return;
            }
            if (name === 'reload') { st.error = ''; paint(); refresh(); return; }
            if (name === 'open-channel') { openRow(el.closest('.tw-row')); return; }
            if (name === 'play') { if (openExternal(videoURL(id))) { markSeen(id); paint(); } return; }
            if (name === 'summary') {
                if (st.expanded.has(id)) st.expanded.delete(id); else { st.expanded.add(id); markSeen(id); }
                paint();
                return;
            }
            if (name === 'channel-menu') { channelMenu(id, el); return; }
            if (name === 'more') { more(); return; }
            if (name === 'settings') { openSettings(); return; }
            if (ro()) return;
            if (name === 'summarize' && VIDEO_ID.test(id)) mutate(id, 'videos/' + id + '/summarize', { method: 'POST' }, () => tr('requested'));
            else if (name === 'check') mutate('check', 'check-now', { method: 'POST' }, r => tr('checking', { count: num(r.channels) }));
            else if (name === 'seen-all') mutate('seen-all', 'videos/seen-all', { method: 'POST', json: { channel_id: st.channel } }, r => tr('marked', { count: num(r.count) }));
            else if (name === 'add') openAdd();
            else if (name === 'import') file.click();
        }

        function channelMenu(id, el) {
            const c = channelOf(id);
            if (!c || typeof ctx.showContextMenu !== 'function') return;
            const rect = el.getBoundingClientRect(), key = 'ch:' + c.id, busy = st.busy.has(key), locked = ro() || busy;
            const patch = body => mutate(key, 'channels/' + c.id, { method: 'PATCH', json: body }, () => tr('updated'));
            ctx.showContextMenu(rect.left, rect.bottom, [
                { label: tr('mode'), icon: 'tools', fallback: '≡', disabled: locked, items: MODES.map(mode => ({ label: tr('mode_' + mode) + (c.mode === mode ? ' ✓' : ''), icon: 'tools', fallback: c.mode === mode ? '✓' : '·', action: () => patch({ mode }) })) },
                { label: tr('shorts') + (c.include_shorts ? ' ✓' : ''), icon: 'video', fallback: '▶', disabled: locked, action: () => patch({ include_shorts: !c.include_shorts }) },
                { label: tr(c.paused ? 'resume' : 'pause'), icon: c.paused ? 'play' : 'pause', fallback: c.paused ? '▶' : '⏸', disabled: locked, action: () => patch({ paused: !c.paused }) },
                { separator: true },
                { label: tr('remove'), icon: 'trash', fallback: '×', danger: true, disabled: locked, action: () => removeChannel(c) }
            ]);
        }

        async function removeChannel(c) {
            if (ro() || typeof ctx.confirmDialog !== 'function') return;
            const ok = await ctx.confirmDialog(tr('remove'), tr('remove_ask', { name: c.title || c.id }));
            if (!ok || st.disposed) return;
            if (st.channel === c.id) { Object.assign(st, { channel: '', videos: [], next: '' }); st.gen++; }
            mutate('ch:' + c.id, 'channels/' + c.id, { method: 'DELETE' }, () => tr('removed'));
        }

        function openDialog(title, body, foot, wide) {
            closeDialog();
            const active = document.activeElement;
            const origin = active && app.contains(active) ? active.closest('[data-fk]') : null;
            layer.innerHTML = `<form class="tw-dlg${wide ? ' tw-wide' : ''}" role="dialog" aria-modal="true" aria-labelledby="${uid}-dlg" tabindex="-1" novalidate>`
                + `<h3 class="tw-dlg-title" id="${uid}-dlg">${esc(title)}</h3><div class="tw-dlg-body">${body}</div><div class="tw-dlg-foot">${foot}</div></form>`;
            layer.hidden = false;
            const form = layer.firstElementChild;
            st.dialog = { form, returnKey: origin ? origin.dataset.fk : '' };
            form.addEventListener('click', ev => { if (ev.target.closest('[data-dlg="close"]')) closeDialog(); });
            // The trap listens on the document so Escape and Tab stay inside the dialog even after read-only
            // disables the field that held the focus.
            const onKey = ev => {
                if (!st.dialog || st.dialog.form !== form) return;
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeDialog(); return; }
                if (ev.key !== 'Tab') return;
                const focusable = [...form.querySelectorAll('a[href],button,input,select')].filter(usable);
                if (!focusable.length) { ev.preventDefault(); form.focus(); return; }
                const first = focusable[0], last = focusable[focusable.length - 1];
                const current = document.activeElement;
                if (!form.contains(current)) { ev.preventDefault(); (ev.shiftKey ? last : first).focus(); return; }
                if (ev.shiftKey && current === first) { ev.preventDefault(); last.focus(); }
                else if (!ev.shiftKey && current === last) { ev.preventDefault(); first.focus(); }
            };
            st.dialog.onKey = onKey;
            document.addEventListener('keydown', onKey, true);
            const start = [...form.querySelectorAll('input:not([type=checkbox]),select,button')].find(usable);
            if (start) start.focus();
            return form;
        }

        function closeDialog() {
            const dialog = st.dialog;
            if (!dialog) return;
            st.dialog = null;
            if (dialog.onKey) document.removeEventListener('keydown', dialog.onKey, true);
            layer.hidden = true;
            layer.replaceChildren();
            if (st.disposed || !dialog.returnKey) return;
            const back = app.querySelector('[data-fk="' + CSS.escape(dialog.returnKey) + '"]');
            if (back && !back.disabled) back.focus();
        }

        function foundHTML(found) {
            return `<div class="tw-pv">${avatar(found, 'tw-av-l')}<div><strong>${esc(found.title || found.id)}</strong>${found.handle ? `<small>${esc(found.handle)}</small>` : ''}</div></div>`
                + `<label class="tw-field"><span>${esc(tr('mode'))}</span><select name="mode">${MODES.map(mode => `<option value="${mode}">${esc(tr('mode_' + mode))}</option>`).join('')}</select></label>`
                + `<label class="tw-check"><input type="checkbox" name="shorts"><span>${esc(tr('shorts'))}</span></label>`;
        }

        function openAdd() {
            if (ro()) return;
            let preview = null;
            const form = openDialog(tr('add'), `<label class="tw-field"><span>${esc(tr('add_input'))}</span><input name="input" type="text" required maxlength="300" autocomplete="off" spellcheck="false" aria-describedby="${uid}-hint"></label>`
                + `<p class="tw-note" id="${uid}-hint">${esc(tr('add_hint'))}</p><div class="tw-found" hidden></div>`,
                '<p class="tw-dlg-msg" role="status"></p><div class="tw-dlg-actions">'
                + `<button type="button" class="tw-btn" data-dlg="close">${esc(dt('desktop.cancel'))}</button><button type="submit" class="tw-btn tw-primary">${esc(tr('find'))}</button></div>`);
            const input = form.elements.input, box = form.querySelector('.tw-found'), msg = form.querySelector('.tw-dlg-msg'), submit = form.querySelector('[type=submit]');
            const current = () => !!st.dialog && st.dialog.form === form;
            input.addEventListener('input', () => {
                if (!preview) return;
                preview = null;
                box.hidden = true;
                box.replaceChildren();
                submit.textContent = tr('find');
                submit.disabled = ro();
                msg.textContent = '';
            });
            st.dialog.onReadonly = () => { submit.disabled = true; msg.textContent = tr('readonly'); };
            form.addEventListener('submit', async ev => {
                ev.preventDefault();
                const value = input.value.trim();
                if (submit.disabled || !current()) return;
                if (ro()) { msg.textContent = tr('readonly'); return; }
                if (!value) { msg.textContent = tr('error.invalid_input'); input.focus(); return; }
                submit.disabled = true;
                msg.textContent = dt('desktop.loading');
                try {
                    if (!preview) {
                        const found = await request('channels/resolve', { method: 'POST', json: { input: value } });
                        if (!current()) return;
                        if (!found || !CHANNEL_ID.test(found.id || '')) { msg.textContent = tr('error.resolve_failed'); return; }
                        preview = found;
                        box.innerHTML = foundHTML(found);
                        box.hidden = false;
                        submit.textContent = tr('add');
                        msg.textContent = found.exists ? tr('error.duplicate') : '';
                        if (!found.exists) form.elements.mode.focus();
                        return;
                    }
                    const body = { input: preview.id, mode: form.elements.mode.value, include_shorts: form.elements.shorts.checked };
                    const added = await request('channels', { method: 'POST', json: body });
                    invalidateSharedState();
                    if (st.disposed) return;
                    closeDialog();
                    announce(tr('added', { name: (added && added.title) || preview.title || preview.id }));
                    refresh();
                } catch (err) {
                    if (!aborted(err) && current()) msg.textContent = errorText(err);
                } finally {
                    if (current()) submit.disabled = !!(preview && preview.exists) || ro();
                }
            });
        }

        function showImport(result) {
            const r = result || {};
            const text = tr('import_done', { added: num(r.added), duplicates: num(r.duplicates), failed: num(r.failed) });
            const reasonText = code => tr(IMPORT_ERRORS.includes(code) ? 'import_error_' + code : 'import_error_unknown');
            const errors = (Array.isArray(r.errors) ? r.errors : []).slice(0, 20).map(e => `<li>#${num(e && e.row)} ${esc(reasonText(e && e.reason))}</li>`).join('');
            announce(text);
            openDialog(tr('import'), `<p>${esc(text)}</p>${errors ? `<ul class="tw-report">${errors}</ul>` : ''}`,
                `<div class="tw-dlg-actions"><button type="button" class="tw-btn tw-primary" data-dlg="close">${esc(dt('desktop.close'))}</button></div>`);
        }

        async function importFile() {
            const picked = file.files && file.files[0];
            file.value = '';
            if (!picked || ro() || st.busy.has('import')) return;
            if (picked.size > CSV_MAX) { announce(tr('error.too_large')); return; }
            st.busy.add('import');
            paint();
            try {
                const text = await picked.text();
                const result = await request('channels/import', { method: 'POST', headers: { 'Content-Type': 'text/csv' }, body: text });
                invalidateSharedState();
                if (!st.disposed) showImport(result);
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete('import');
                if (!st.disposed) refresh();
            }
        }

        function openSettings() {
            if (!st.state) return;
            const s = Object.assign({}, st.state.settings), caps = st.state.capabilities || {}, off = ro();
            const kinds = (Array.isArray(caps.delivery_channels) ? caps.delivery_channels : []).filter(kind => kind === 'email' || BRANDS[kind]);
            const accounts = (Array.isArray(caps.email_accounts) ? caps.email_accounts : []).filter(account => account && account.id);
            const option = (value, label, chosen) => `<option value="${esc(value)}"${String(chosen ?? '') === String(value) ? ' selected' : ''}>${esc(label)}</option>`;
            const select = (name, label, options, locked) => `<label class="tw-field"><span>${esc(label)}</span><select name="${name}"${off || locked ? ' disabled' : ''}>${options}</select></label>`;
            const number = (name, label, min, max) => `<label class="tw-field"><span>${esc(label)}</span><input type="number" name="${name}" min="${min}" max="${max}" step="1" required value="${esc(s[name] ?? '')}"${off ? ' disabled' : ''}></label>`;
            const section = (key, body) => `<div class="tw-sec" role="group" aria-labelledby="${uid}-${key}"><h4 class="tw-sec-title" id="${uid}-${key}">${esc(tr(key))}</h4>${body}</div>`;
            const pair = (left, right) => `<div class="tw-pair">${left}${right}</div>`;
            const cap = Number(s.daily_cap) || 0, used = Number(st.state.summaries_today) || 0;
            const hints = [['ytdlp', 'no_ytdlp'], ['yepapi', 'no_yepapi'], ['stt', 'no_stt'], ['helper_llm', 'no_helper']]
                .filter(([name]) => !caps[name]).map(([, key]) => `<p class="tw-hint">${esc(tr(key))}</p>`).join('');
            const delivery = kinds.includes(s.delivery_channel) ? s.delivery_channel : '';
            const form = openDialog(tr('settings'),
                section('sec_poll', pair(number('poll_minutes', tr('poll'), 10, 1440), ''))
                + section('sec_summary', pair(select('summary_language', tr('lang'), LANGS.map(code => option(code, langName(code), s.summary_language)).join('')),
                    select('summary_length', tr('length'), LENGTHS.map(len => option(len, tr('len_' + len), s.summary_length)).join('')))
                    + pair(select('model', tr('model'), ['main', 'helper'].map(m => option(m, tr('model_' + m), caps.helper_llm ? s.model : 'main')).join(''), !caps.helper_llm),
                        number('daily_cap', tr('cap'), 0, 200))
                    + `<p class="tw-note">${esc(cap > 0 ? tr('today', { used: num(used), cap: num(cap) }) : tr('today_off'))}</p>`)
                + section('sec_delivery', select('delivery_channel', tr('deliver'), option('', tr('deliver_none'), delivery) + kinds.map(kind => option(kind, kind === 'email' ? tr('email') : BRANDS[kind], delivery)).join(''))
                    + `<div class="tw-email"><div class="tw-pair">${select('email_account_id', tr('email_account'), accounts.map(a => option(a.id, a.label || a.id, s.email_account_id)).join(''))}`
                    + `<label class="tw-field"><span>${esc(tr('email_to'))}</span><input type="email" name="email_to" maxlength="254" autocomplete="off" value="${esc(s.email_to || '')}"${off ? ' disabled' : ''}></label></div></div>`)
                + section('sec_stt', pair(`<label class="tw-check"><input type="checkbox" name="stt_fallback"${s.stt_fallback ? ' checked' : ''}${off ? ' disabled' : ''}><span>${esc(tr('stt'))}</span></label>`,
                    number('stt_max_minutes', tr('stt_max'), 5, 240)))
                + hints,
                `<p class="tw-dlg-msg" role="status"></p><div class="tw-dlg-actions">`
                + `<button type="button" class="tw-btn" data-dlg="close">${esc(dt('desktop.close'))}</button><button type="submit" class="tw-btn tw-primary"${off ? ' disabled' : ''}>${esc(dt('desktop.save'))}</button></div>`, true);
            const fields = form.elements, emailBox = form.querySelector('.tw-email'), msg = form.querySelector('.tw-dlg-msg'), save = form.querySelector('[type=submit]');
            const sync = () => {
                const hidden = fields.delivery_channel.value !== 'email';
                const locked = hidden || ro();
                emailBox.hidden = hidden;
                fields.email_account_id.disabled = locked;
                fields.email_to.disabled = locked;
            };
            st.dialog.onReadonly = () => {
                save.disabled = true;
                msg.textContent = tr('readonly');
                form.querySelectorAll('input,select').forEach(node => { node.disabled = true; });
            };
            fields.delivery_channel.addEventListener('change', sync);
            sync();
            form.addEventListener('submit', async ev => {
                ev.preventDefault();
                if (save.disabled) return;
                if (ro()) { msg.textContent = tr('readonly'); return; }
                if (!form.checkValidity()) { form.reportValidity(); return; }
                const viaEmail = fields.delivery_channel.value === 'email';
                const body = {
                    poll_minutes: Number(fields.poll_minutes.value), summary_language: fields.summary_language.value, summary_length: fields.summary_length.value,
                    model: caps.helper_llm ? fields.model.value : 'main', delivery_channel: fields.delivery_channel.value,
                    email_account_id: viaEmail ? fields.email_account_id.value : '', email_to: viaEmail ? fields.email_to.value.trim() : '',
                    stt_fallback: fields.stt_fallback.checked, stt_max_minutes: Number(fields.stt_max_minutes.value), daily_cap: Number(fields.daily_cap.value)
                };
                save.disabled = true;
                msg.textContent = dt('desktop.loading');
                try {
                    const saved = await request('settings', { method: 'PUT', json: body });
                    invalidateSharedState();
                    if (st.disposed) return;
                    if (st.state && saved) st.state.settings = saved;
                    closeDialog();
                    announce(tr('saved'));
                    paint();
                    refreshPeers(st);
                } catch (err) {
                    if (!aborted(err) && st.dialog && st.dialog.form === form) { msg.textContent = errorText(err); save.disabled = ro(); }
                }
            });
        }

        app.addEventListener('click', ev => {
            if (layer.contains(ev.target)) return;
            const el = ev.target.closest('[data-act]');
            // The desktop closes any open context menu on a document click outside it, so the click that opens the
            // menu must not reach the document (same as the Docker Manager's stack menu).
            if (el) { if (!el.disabled) { if (el.dataset.act === 'channel-menu') ev.stopPropagation(); act(el.dataset.act, el); } return; }
            if (ev.target.closest('a, .tw-sum')) return;
            const row = ev.target.closest('.tw-row');
            if (row) openRow(row);
        });
        app.addEventListener('error', ev => { if (ev.target instanceof HTMLImageElement) ev.target.hidden = true; }, true);
        search.addEventListener('input', () => { st.query = search.value; list.scrollTop = 0; paintItems(); });
        file.addEventListener('change', importFile);
        const onPolicy = ev => {
            const detail = (ev && ev.detail) || {};
            if (!('readonly' in detail) && !('read_only' in detail)) return;
            st.readonly = !!(detail.readonly ?? detail.read_only);
            if (ro() && st.dialog && st.dialog.onReadonly) {
                st.dialog.onReadonly();
                const close = st.dialog.form.querySelector('[data-dlg="close"]');
                if (close && usable(close)) close.focus();
            }
            paint();
        };
        const onVisible = () => { if (!document.hidden && Date.now() - st.last >= REFRESH_MS) refresh(); };
        document.addEventListener('aurago:desktop-policy', onPolicy);
        document.addEventListener('visibilitychange', onVisible);
        st.cleanup.push(
            () => document.removeEventListener('aurago:desktop-policy', onPolicy),
            () => document.removeEventListener('visibilitychange', onVisible),
            () => clearTimeout(st.toast),
            closeDialog
        );
        st.tick = () => { if (!st.dialog) refresh(); };
        subscribeRefresh(st);
        paint();
        refresh();
    }

    function dispose(windowId) {
        const st = instances.get(windowId);
        if (!st) return;
        st.disposed = true;
        unsubscribeRefresh(st);
        clearTimeout(st.toast);
        st.controller.abort();
        st.cleanup.forEach(fn => { try { fn(); } catch (_) { /* the window is closing */ } });
        instances.delete(windowId);
    }

    window.TubeWatchApp = { render, dispose };
})();
