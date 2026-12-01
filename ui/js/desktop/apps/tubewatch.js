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
    const LENGTHS = ['short', 'medium', 'detailed'];
    const STATES = ['queued', 'transcript', 'summarizing', 'done', 'no_transcript', 'failed', 'skipped'];
    const BUSY = ['queued', 'transcript', 'summarizing'];
    const REASONS = ['daily_limit', 'too_long', 'not_published', 'no_captions', 'llm_failed', 'invalid_summary', 'transcript_failed', 'disabled'];
    const CODES = ['invalid_input', 'not_found', 'duplicate', 'resolve_failed', 'consent_required', 'read_only', 'disabled', 'rate_limited', 'too_large', 'not_listed', 'unavailable', 'internal'];
    const BRANDS = { telegram: 'Telegram', discord: 'Discord', whatsapp: 'WhatsApp', ntfy: 'ntfy', pushover: 'Pushover' };
    const REFRESH_MS = 60000;
    const CSV_MAX = 1024 * 1024;
    let serial = 0;

    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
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

    function render(host, windowId, context) {
        dispose(windowId);
        const ctx = context || {};
        const controller = new AbortController();
        const uid = 'tw' + (++serial);
        const st = {
            controller, disposed: false, timer: 0, cleanup: [], state: null, videos: [], next: '', filter: 'new', channel: '',
            expanded: new Set(), busy: new Set(), readonly: !!ctx.readonly, sideOpen: false, dialog: null, loaded: false,
            error: '', refreshing: false, again: false, last: 0, gen: 0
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
        const langName = code => { try { return new Intl.DisplayNames([lang], { type: 'language' }).of(code) || code; } catch (_) { return code; } };
        const usable = node => !node.matches(':disabled') && node.getClientRects().length > 0;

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
            + `<nav class="tw-side" id="${uid}-side" aria-label="${esc(tr('channels'))}"></nav><section class="tw-list" aria-label="TubeWatch"></section></div>`
            + '<div class="tw-layer" hidden></div><input type="file" class="tw-file" accept=".csv,text/csv" hidden></div>';
        const app = host.firstElementChild;
        const pick = selector => app.querySelector(selector);
        const bar = pick('.tw-bar'), banners = pick('.tw-banners'), status = pick('.tw-status'), side = pick('.tw-side');
        const list = pick('.tw-list'), layer = pick('.tw-layer'), file = pick('.tw-file');
        const announce = text => { status.textContent = text || ''; };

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
            const view = viewKey();
            try {
                const [state, page] = await Promise.all([request('state'), request(listPath('', Math.min(200, Math.max(50, st.videos.length))))]);
                if (st.disposed) return;
                st.state = state || {};
                if (view === viewKey()) {
                    st.videos = Array.isArray(page && page.videos) ? page.videos : [];
                    st.next = (page && page.next) || '';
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
            if (!st.next || st.busy.has('more')) return;
            const view = viewKey(), gen = st.gen;
            st.busy.add('more');
            paint();
            try {
                const page = await request(listPath(st.next, 50));
                if (!st.disposed && view === viewKey() && gen === st.gen) {
                    const known = new Set(st.videos.map(item => item.id));
                    st.videos = st.videos.concat((Array.isArray(page && page.videos) ? page.videos : []).filter(item => item && !known.has(item.id)));
                    st.next = (page && page.next) || '';
                }
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete('more');
                paint();
            }
        }

        async function mutate(key, path, options, message) {
            if (st.busy.has(key)) return;
            st.busy.add(key);
            paint();
            try {
                const result = await request(path, options);
                if (!st.disposed) announce(message(result || {}));
            } catch (err) {
                if (!aborted(err)) announce(errorText(err));
            } finally {
                st.busy.delete(key);
                if (!st.disposed) refresh();
            }
        }

        function markSeen(id) {
            const video = st.videos.find(item => item.id === id);
            if (!video || video.seen || ro()) return;
            video.seen = true;
            const counts = st.state && st.state.counts;
            const channel = st.state && (st.state.channels || []).find(item => item.id === video.channel_id);
            if (counts) counts.new = Math.max(0, (counts.new || 0) - 1);
            if (channel) channel.unseen = Math.max(0, (channel.unseen || 0) - 1);
            request('videos/' + id + '/seen', { method: 'POST' }).catch(err => { if (!aborted(err)) announce(errorText(err)); });
        }

        function paint() {
            if (st.disposed) return;
            const active = document.activeElement;
            const keep = active && app.contains(active) && !layer.contains(active) ? active.closest('[data-fk]') : null;
            const fk = keep ? keep.dataset.fk : '';
            app.dataset.side = st.sideOpen ? 'open' : 'closed';
            bar.innerHTML = barHTML();
            banners.innerHTML = bannersHTML();
            side.innerHTML = sideHTML();
            const top = list.scrollTop;
            list.innerHTML = listHTML();
            list.scrollTop = top;
            if (fk) {
                const next = app.querySelector('[data-fk="' + CSS.escape(fk) + '"]');
                if (next && !next.disabled) next.focus();
            }
        }

        function barHTML() {
            const button = (act, label, cls) => {
                const off = ro() ? ' disabled' : st.busy.has(act) ? ' disabled aria-busy="true"' : '';
                return `<button type="button" class="tw-btn${cls || ''}" data-act="${act}" data-fk="${act}"${off}>${label}</button>`;
            };
            return `<button type="button" class="tw-btn tw-side-toggle" data-act="side" data-fk="side" aria-controls="${uid}-side" aria-expanded="${st.sideOpen}">☰ ${esc(tr('channels'))}</button>`
                + `<div class="tw-actions">${button('add', '+ ' + esc(tr('add')), ' tw-primary')}${button('import', esc(tr('import')))}`
                + `${button('check', '↻ ' + esc(tr('check')))}${button('seen-all', esc(tr('seen_all')))}`
                + `<button type="button" class="tw-btn tw-icon" data-act="settings" data-fk="settings" aria-label="${esc(tr('settings'))}" title="${esc(tr('settings'))}">⚙</button></div>`;
        }

        function bannersHTML() {
            const out = [], pause = st.state && st.state.pause;
            if (ro()) out.push(`<p class="tw-banner">${esc(tr('readonly'))}</p>`);
            if (pause && Date.parse(pause.until) > Date.now()) {
                out.push(`<p class="tw-banner tw-warn">${esc(tr(pause.reason === 'rate_limited' ? 'paused_rate' : 'paused_server', { time: clock(pause.until) }))}</p>`);
            }
            if (st.error) out.push(`<p class="tw-banner tw-warn">${esc(st.error)}</p>`);
            return out.join('');
        }

        function avatar(channel, cls) {
            const initial = esc(Array.from(String(channel.title || channel.id || '?').trim())[0] || '?');
            const img = channel.has_avatar && CHANNEL_ID.test(channel.id || '') ? `<img src="${base}avatar/${channel.id}" alt="" loading="lazy">` : '';
            return `<span class="tw-av ${cls}" aria-hidden="true">${initial}${img}</span>`;
        }

        function sideHTML() {
            const s = st.state || {}, counts = s.counts || {};
            const current = (filter, channel) => (st.channel === channel && (channel || st.filter === filter) ? ' aria-current="true"' : '');
            const filterItem = (filter, dot, label, count) => `<li><button type="button" class="tw-nav-item" data-act="filter" data-filter="${filter}" data-fk="f:${filter}"${current(filter, '')}>`
                + `<span class="tw-dot" aria-hidden="true">${dot}</span><span class="tw-name">${esc(label)}</span><span class="tw-count">${num(count)}</span></button></li>`;
            const channels = (Array.isArray(s.channels) ? s.channels : []).filter(c => CHANNEL_ID.test(c.id || '')).map(c => {
                const name = c.title || c.id, problem = tr('ch_error') + (codeText(c.last_error) ? ': ' + codeText(c.last_error) : '');
                const flags = (c.status === 'error' ? `<span class="tw-flag tw-err" role="img" aria-label="${esc(problem)}" title="${esc(problem)}">⚠</span>` : '')
                    + (c.paused ? `<span class="tw-flag" role="img" aria-label="${esc(tr('paused'))}" title="${esc(tr('paused'))}">⏸</span>` : '');
                return `<li><button type="button" class="tw-nav-item" data-act="channel-filter" data-id="${c.id}" data-fk="c:${c.id}"${current('', c.id)}>`
                    + `${avatar(c, 'tw-av-s')}<span class="tw-name">${esc(name)}</span>${flags}<span class="tw-count">${c.unseen ? num(c.unseen) : ''}</span></button>`
                    + `<button type="button" class="tw-more-btn" data-act="channel-menu" data-id="${c.id}" data-fk="m:${c.id}" aria-haspopup="menu" aria-label="${esc(tr('ch_menu') + ': ' + name)}">⋯</button></li>`;
            }).join('');
            return `<ul class="tw-nav">${filterItem('new', '●', tr('new'), counts.new)}${filterItem('all', '', tr('all'), counts.all)}</ul>`
                + `<h3 class="tw-side-title">${esc(tr('channels'))}</h3><ul class="tw-nav">${channels}</ul>`;
        }

        function chipsHTML(video, job) {
            const chips = [];
            if (video.summary) {
                chips.push(['tw-ok', '✦ ' + tr('st_done')]);
            } else if (job) {
                const why = ['failed', 'skipped', 'no_transcript'].includes(job.state) && REASONS.includes(job.reason) ? ' · ' + tr('r_' + job.reason) : '';
                const busy = BUSY.includes(job.state);
                chips.push([busy ? 'tw-busy' : job.state === 'done' ? 'tw-ok' : 'tw-fail', (busy ? '⏳ ' : '') + tr('st_' + job.state) + why]);
            }
            if (video.job && video.job.delivery === 'failed') chips.push(['tw-fail', tr('delivery_failed'), video.job.delivery_error]);
            return chips.map(([cls, text, title]) => ` · <span class="tw-chip ${cls}"${title ? ` title="${esc(title)}"` : ''}>${esc(text)}</span>`).join('');
        }

        function summaryHTML(video, sid) {
            const s = video.summary || {};
            const points = (Array.isArray(s.points) ? s.points : []).map(point => {
                const sec = point && Number.isInteger(point.seconds) && point.seconds >= 0 ? point.seconds : null;
                const url = sec === null ? '' : safeYouTubeURL(videoURL(video.id, sec));
                return `<li>${url ? `<a data-fk="t:${video.id}:${sec}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(stamp(sec))}</a> ` : ''}${esc(point && point.text)}</li>`;
            }).join('');
            return `<div class="tw-sum" id="${sid}"><p><strong>${esc(tr('tldr'))}</strong> ${esc(s.tldr)}</p>${points ? `<ul>${points}</ul>` : ''}</div>`;
        }

        function rowHTML(video) {
            const job = video.job && video.job.source !== 'notify' && STATES.includes(video.job.state) ? video.job : null;
            const open = !!video.summary && st.expanded.has(video.id), sid = uid + '-s-' + video.id;
            const canRun = !video.summary && !(job && BUSY.includes(job.state));
            const runOff = ro() || st.busy.has(video.id) ? ' disabled' : '';
            const runLabel = job && job.state === 'failed' ? dt('desktop.retry') : tr('summarize');
            const channel = CHANNEL_ID.test(video.channel_id || '') ? video.channel_id : '';
            return `<li class="tw-row${video.seen ? '' : ' tw-unseen'}" data-video="${video.id}" data-channel="${channel}">`
                + `<button type="button" class="tw-main" data-act="open-channel" data-fk="r:${video.id}" title="${esc(tr('open_channel'))}">`
                + `<span class="tw-thumb"><img src="${base}thumb/${video.id}" alt="" loading="lazy" width="120" height="68"></span>`
                + `<span class="tw-text"><span class="tw-vtitle">${esc(video.title)}</span><span class="tw-meta">${esc(video.channel_title)}${chipsHTML(video, job)}</span></span>`
                + `<span class="tw-age">${esc(ago(video.published_at))}</span></button><span class="tw-row-actions">`
                + (canRun ? `<button type="button" class="tw-btn tw-small" data-act="summarize" data-id="${video.id}" data-fk="s:${video.id}"${runOff}>${esc(runLabel)}</button>` : '')
                + `<button type="button" class="tw-btn tw-icon" data-act="play" data-id="${video.id}" data-fk="p:${video.id}" aria-label="${esc(tr('play'))}" title="${esc(tr('play'))}">▶</button>`
                + (video.summary ? `<button type="button" class="tw-btn tw-icon" data-act="summary" data-id="${video.id}" data-fk="x:${video.id}" aria-expanded="${open}"${open ? ` aria-controls="${sid}"` : ''} aria-label="${esc(tr('summary'))}" title="${esc(tr('summary'))}">✦</button>` : '')
                + `</span>${open ? summaryHTML(video, sid) : ''}</li>`;
        }

        function listHTML() {
            if (!st.loaded) return `<p class="tw-empty">${esc(dt('desktop.loading'))}</p>`;
            const rows = st.videos.filter(video => video && VIDEO_ID.test(video.id || '')).map(rowHTML).join('');
            if (!rows) return `<p class="tw-empty">${esc(tr('empty'))}</p>`;
            const moreButton = st.next ? `<button type="button" class="tw-btn tw-more" data-act="more" data-fk="more"${st.busy.has('more') ? ' disabled aria-busy="true"' : ''}>${esc(tr('more'))}</button>` : '';
            return `<ul class="tw-rows">${rows}</ul>${moreButton}`;
        }

        function openRow(row) {
            if (!row) return;
            openExternal(channelURL(row.dataset.channel));
            markSeen(row.dataset.video);
            paint();
        }

        function act(name, el) {
            const id = el.dataset.id || '';
            if (name === 'side') { st.sideOpen = !st.sideOpen; paint(); return; }
            if (name === 'filter' || name === 'channel-filter') {
                if (name === 'filter') { st.filter = el.dataset.filter === 'all' ? 'all' : 'new'; st.channel = ''; } else { st.channel = CHANNEL_ID.test(id) ? id : ''; }
                Object.assign(st, { videos: [], next: '', loaded: false, sideOpen: false });
                st.gen++;
                st.expanded.clear();
                paint();
                refresh();
                return;
            }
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
            const c = ((st.state && st.state.channels) || []).find(item => item.id === id);
            if (!c || typeof ctx.showContextMenu !== 'function') return;
            const rect = el.getBoundingClientRect(), off = ro(), key = 'ch:' + c.id;
            const patch = body => mutate(key, 'channels/' + c.id, { method: 'PATCH', json: body }, () => '');
            ctx.showContextMenu(rect.left, rect.bottom, [
                { label: tr('mode'), icon: 'tools', fallback: '≡', disabled: off, items: MODES.map(mode => ({ label: tr('mode_' + mode) + (c.mode === mode ? ' ✓' : ''), icon: 'tools', fallback: c.mode === mode ? '✓' : '·', action: () => patch({ mode }) })) },
                { label: tr('shorts') + (c.include_shorts ? ' ✓' : ''), icon: 'video', fallback: '▶', disabled: off, action: () => patch({ include_shorts: !c.include_shorts }) },
                { label: tr(c.paused ? 'resume' : 'pause'), icon: c.paused ? 'play' : 'pause', fallback: c.paused ? '▶' : '⏸', disabled: off, action: () => patch({ paused: !c.paused }) },
                { separator: true },
                { label: tr('remove'), icon: 'trash', fallback: '×', danger: true, disabled: off, action: () => removeChannel(c) }
            ]);
        }

        async function removeChannel(c) {
            if (ro() || typeof ctx.confirmDialog !== 'function') return;
            const ok = await ctx.confirmDialog(tr('remove'), tr('remove_ask', { name: c.title || c.id }));
            if (!ok || st.disposed) return;
            if (st.channel === c.id) { Object.assign(st, { channel: '', videos: [], next: '' }); st.gen++; }
            mutate('ch:' + c.id, 'channels/' + c.id, { method: 'DELETE' }, () => tr('removed'));
        }

        function openDialog(title, body) {
            closeDialog();
            const active = document.activeElement;
            const origin = active && app.contains(active) ? active.closest('[data-fk]') : null;
            layer.innerHTML = `<form class="tw-dlg" role="dialog" aria-modal="true" aria-labelledby="${uid}-dlg" novalidate><h3 class="tw-dlg-title" id="${uid}-dlg">${esc(title)}</h3>${body}</form>`;
            layer.hidden = false;
            const form = layer.firstElementChild;
            st.dialog = { form, returnKey: origin ? origin.dataset.fk : '' };
            form.addEventListener('click', ev => { if (ev.target.closest('[data-dlg="close"]')) closeDialog(); });
            form.addEventListener('keydown', ev => {
                if (ev.key === 'Escape') { ev.preventDefault(); ev.stopPropagation(); closeDialog(); return; }
                if (ev.key !== 'Tab') return;
                const items = [...form.querySelectorAll('a[href],button,input,select')].filter(usable);
                if (!items.length) return;
                const first = items[0], last = items[items.length - 1];
                if (ev.shiftKey && document.activeElement === first) { ev.preventDefault(); last.focus(); }
                else if (!ev.shiftKey && document.activeElement === last) { ev.preventDefault(); first.focus(); }
            });
            const start = [...form.querySelectorAll('input:not([type=checkbox]),select,button')].find(usable);
            if (start) start.focus();
            return form;
        }

        function closeDialog() {
            const dialog = st.dialog;
            if (!dialog) return;
            st.dialog = null;
            layer.hidden = true;
            layer.replaceChildren();
            if (st.disposed || !dialog.returnKey) return;
            const back = app.querySelector('[data-fk="' + CSS.escape(dialog.returnKey) + '"]');
            if (back && !back.disabled) back.focus();
        }

        function previewHTML(found) {
            return `<div class="tw-pv">${avatar(found, 'tw-av-l')}<div><strong>${esc(found.title || found.id)}</strong>${found.handle ? `<small>${esc(found.handle)}</small>` : ''}</div></div>`
                + `<label class="tw-field"><span>${esc(tr('mode'))}</span><select name="mode">${MODES.map(mode => `<option value="${mode}">${esc(tr('mode_' + mode))}</option>`).join('')}</select></label>`
                + `<label class="tw-check"><input type="checkbox" name="shorts"><span>${esc(tr('shorts'))}</span></label>`;
        }

        function openAdd() {
            if (ro()) return;
            let preview = null;
            const form = openDialog(tr('add'), `<label class="tw-field"><span>${esc(tr('add_input'))}</span><input name="input" type="text" required maxlength="300" autocomplete="off" spellcheck="false"></label>`
                + '<div class="tw-preview" hidden></div><p class="tw-dlg-msg" role="status"></p><div class="tw-dlg-actions">'
                + `<button type="button" class="tw-btn" data-dlg="close">${esc(dt('desktop.cancel'))}</button><button type="submit" class="tw-btn tw-primary">${esc(tr('find'))}</button></div>`);
            const input = form.elements.input, box = form.querySelector('.tw-preview'), msg = form.querySelector('.tw-dlg-msg'), submit = form.querySelector('[type=submit]');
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
                        box.innerHTML = previewHTML(found);
                        box.hidden = false;
                        submit.textContent = tr('add');
                        msg.textContent = found.exists ? tr('error.duplicate') : '';
                        if (!found.exists) form.elements.mode.focus();
                        return;
                    }
                    const body = { input: preview.id, mode: form.elements.mode.value, include_shorts: form.elements.shorts.checked };
                    const added = await request('channels', { method: 'POST', json: body });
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
            const errors = (Array.isArray(r.errors) ? r.errors : []).slice(0, 20).map(e => `<li>#${num(e && e.row)} ${esc(e && e.reason)}</li>`).join('');
            announce(text);
            openDialog(tr('import'), `<p>${esc(text)}</p>${errors ? `<ul class="tw-report">${errors}</ul>` : ''}`
                + `<div class="tw-dlg-actions"><button type="button" class="tw-btn tw-primary" data-dlg="close">${esc(dt('desktop.close'))}</button></div>`);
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
            const select = (name, label, options, extra) => `<label class="tw-field"><span>${esc(label)}</span><select name="${name}"${extra || ''}>${options}</select></label>`;
            const number = (name, label, min, max) => `<label class="tw-field"><span>${esc(label)}</span><input type="number" name="${name}" min="${min}" max="${max}" step="1" required value="${esc(s[name] ?? '')}"></label>`;
            const hints = [['ytdlp', 'no_ytdlp'], ['yepapi', 'no_yepapi'], ['stt', 'no_stt'], ['helper_llm', 'no_helper']]
                .filter(([cap]) => !caps[cap]).map(([, key]) => `<p class="tw-hint">${esc(tr(key))}</p>`).join('');
            const delivery = kinds.includes(s.delivery_channel) ? s.delivery_channel : '';
            const form = openDialog(tr('settings'), `<fieldset class="tw-fields"${off ? ' disabled' : ''}>`
                + number('poll_minutes', tr('poll'), 10, 1440)
                + select('summary_language', tr('lang'), LANGS.map(code => option(code, langName(code), s.summary_language)).join(''))
                + select('summary_length', tr('length'), LENGTHS.map(len => option(len, tr('len_' + len), s.summary_length)).join(''))
                + select('model', tr('model'), ['main', 'helper'].map(m => option(m, tr('model_' + m), caps.helper_llm ? s.model : 'main')).join(''), caps.helper_llm ? '' : ' disabled')
                + select('delivery_channel', tr('deliver'), option('', tr('deliver_none'), delivery) + kinds.map(kind => option(kind, kind === 'email' ? tr('email') : BRANDS[kind], delivery)).join(''))
                + `<div class="tw-email">${select('email_account_id', tr('email_account'), accounts.map(a => option(a.id, a.label || a.id, s.email_account_id)).join(''))}`
                + `<label class="tw-field"><span>${esc(tr('email_to'))}</span><input type="email" name="email_to" maxlength="254" autocomplete="off" value="${esc(s.email_to || '')}"></label></div>`
                + `<label class="tw-check"><input type="checkbox" name="stt_fallback"${s.stt_fallback ? ' checked' : ''}><span>${esc(tr('stt'))}</span></label>`
                + number('stt_max_minutes', tr('stt_max'), 5, 240) + number('daily_cap', tr('cap'), 0, 200)
                + `</fieldset>${hints}<p class="tw-dlg-msg" role="status"></p><div class="tw-dlg-actions">`
                + `<button type="button" class="tw-btn" data-dlg="close">${esc(dt('desktop.close'))}</button><button type="submit" class="tw-btn tw-primary"${off ? ' disabled' : ''}>${esc(dt('desktop.save'))}</button></div>`);
            const fields = form.elements, emailBox = form.querySelector('.tw-email'), msg = form.querySelector('.tw-dlg-msg'), save = form.querySelector('[type=submit]');
            const sync = () => {
                const hidden = fields.delivery_channel.value !== 'email';
                emailBox.hidden = hidden;
                fields.email_account_id.disabled = hidden;
                fields.email_to.disabled = hidden;
            };
            st.dialog.onReadonly = () => { save.disabled = true; msg.textContent = tr('readonly'); form.querySelector('fieldset').disabled = true; };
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
                    if (st.disposed) return;
                    if (st.state && saved) st.state.settings = saved;
                    closeDialog();
                    announce(tr('saved'));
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
        file.addEventListener('change', importFile);
        const onPolicy = ev => {
            const detail = (ev && ev.detail) || {};
            if (!('readonly' in detail) && !('read_only' in detail)) return;
            st.readonly = !!(detail.readonly ?? detail.read_only);
            if (ro() && st.dialog && st.dialog.onReadonly) st.dialog.onReadonly();
            paint();
        };
        const onVisible = () => { if (!document.hidden && Date.now() - st.last >= REFRESH_MS) refresh(); };
        document.addEventListener('aurago:desktop-policy', onPolicy);
        document.addEventListener('visibilitychange', onVisible);
        st.cleanup.push(
            () => document.removeEventListener('aurago:desktop-policy', onPolicy),
            () => document.removeEventListener('visibilitychange', onVisible),
            closeDialog
        );
        st.timer = setInterval(() => { if (!document.hidden && !st.dialog) refresh(); }, REFRESH_MS);
        paint();
        refresh();
    }

    function dispose(windowId) {
        const st = instances.get(windowId);
        if (!st) return;
        st.disposed = true;
        clearInterval(st.timer);
        st.controller.abort();
        st.cleanup.forEach(fn => { try { fn(); } catch (_) { /* the window is closing */ } });
        instances.delete(windowId);
    }

    window.TubeWatchApp = { render, dispose };
})();
