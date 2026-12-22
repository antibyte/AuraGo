// KaggleKit: the one toolbox of the Kaggle app. This file holds DOM, texts, API, grants and formats;
// kit-ui.js adds the controls and kit-hub.js the event stream. All of them extend the same object.
(function () {
    'use strict';

    const SVG_NS = 'http://www.w3.org/2000/svg';
    // One stroke family (24 grid, 1.65 stroke). Every value is static markup of this file, never data.
    const ICONS = {
        home: '<path d="M3.5 10.8 12 4l8.5 6.8V19a1.2 1.2 0 0 1-1.2 1.2h-4.6v-5.7H9.3v5.7H4.7A1.2 1.2 0 0 1 3.5 19z"/>',
        datasets: '<rect x="3.5" y="4" width="17" height="16" rx="2.4"/><path d="M3.5 9.3h17M9.2 9.3V20M14.8 9.3V20"/>',
        models: '<circle cx="5.2" cy="7" r="1.9"/><circle cx="5.2" cy="17" r="1.9"/><circle cx="12.2" cy="12" r="2.2"/><circle cx="19" cy="7" r="1.9"/><circle cx="19" cy="17" r="1.9"/><path d="m6.9 8 3.5 2.6M6.9 16l3.5-2.6M14 10.7l3.4-2.6M14 13.3l3.4 2.6"/>',
        notebooks: '<path d="M6 3.8h11.2a1.6 1.6 0 0 1 1.6 1.6v13.2a1.6 1.6 0 0 1-1.6 1.6H6z"/><path d="M9 3.8v16.4M4 8h3.4M4 12h3.4M4 16h3.4M12 9h3.8M12 12.6h2.6"/>',
        competitions: '<path d="M6.5 20.5V4.2M6.5 5h11l-2.6 3.6 2.6 3.6h-11M3.8 20.5h5.4"/>',
        benchmarks: '<path d="M4.4 17.6a8.8 8.8 0 1 1 15.2 0"/><path d="m12 13.8 4-5.2"/><circle cx="12" cy="13.8" r="1.4"/>',
        forums: '<path d="M4 5.2h11.6a1.5 1.5 0 0 1 1.5 1.5v5a1.5 1.5 0 0 1-1.5 1.5H9.2L5.6 16v-2.8H4z"/><path d="M19.4 9.4h.6v8.2h-1.4v2.5l-3.2-2.5h-4.6v-1.4"/>',
        projects: '<path d="M3.6 7.4V18a1.6 1.6 0 0 0 1.6 1.6h13.6a1.6 1.6 0 0 0 1.6-1.6V9a1.6 1.6 0 0 0-1.6-1.6h-6.6L10 4.8H5.2a1.6 1.6 0 0 0-1.6 1.6z"/>',
        jobs: '<path d="M3.6 12h3.6l2.4-6.4 4.6 12.8L16.8 12h3.6"/>',
        api: '<path d="m5 8 4 4-4 4M12 17h7"/><rect x="2.6" y="4" width="18.8" height="16" rx="2.4"/>',
        search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m15.6 15.6 4.6 4.6"/>',
        up: '<path d="m7 14.4 5-5 5 5"/>',
        chevron_down: '<path d="m7 9.6 5 5 5-5"/>',
        down: '<path d="M12 4.6v10.6M7.6 11l4.4 4.4 4.4-4.4M4.6 19.6h14.8"/>',
        upload: '<path d="M12 15.4V4.8M7.6 9 12 4.6 16.4 9M4.6 19.6h14.8"/>',
        vote: '<path d="M12 5 5 13.4h4V19h6v-5.6h4z"/>',
        size: '<ellipse cx="12" cy="6.4" rx="7" ry="2.6"/><path d="M5 6.4v11.2c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6.4M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6"/>',
        time: '<circle cx="12" cy="12" r="8"/><path d="M12 7.4V12l3 2"/>',
        chev: '<path d="m9.4 6.4 5.4 5.6-5.4 5.6"/>',
        back: '<path d="M19 12H5.4M11 6.4 5.4 12l5.6 5.6"/>',
        out: '<path d="M13.6 4.6h5.8v5.8M19 5l-8 8M10 5.6H6a1.4 1.4 0 0 0-1.4 1.4v11A1.4 1.4 0 0 0 6 19.4h11a1.4 1.4 0 0 0 1.4-1.4v-4"/>',
        play: '<path d="M8 5.4v13.2L18.6 12z"/>',
        stop: '<rect x="6.6" y="6.6" width="10.8" height="10.8" rx="1.6"/>',
        plus: '<path d="M12 5v14M5 12h14"/>',
        close: '<path d="M6.4 6.4l11.2 11.2M17.6 6.4 6.4 17.6"/>',
        save: '<path d="M5 4.6h11l3.4 3.4V19.4H5z"/><path d="M8.4 4.6v4.8h6.4V4.6M8.4 19.4v-5.6h7.2v5.6"/>',
        trash: '<path d="M5 7h14M9.6 7V4.8h4.8V7M7 7l.8 12.4h8.4L17 7M10.4 10.6v5.4M13.6 10.6v5.4"/>',
        cloud: '<path d="M7.4 18.4a4 4 0 0 1-.4-8 5.4 5.4 0 0 1 10.4 1.2 3.5 3.5 0 0 1-.6 6.8z"/><path d="M12 16v-5M9.8 13 12 10.8l2.2 2.2"/>',
        team: '<circle cx="9" cy="9" r="3"/><path d="M3.6 19c.4-3.2 2.6-4.8 5.4-4.8s5 1.6 5.4 4.8M15.4 6.4a2.8 2.8 0 0 1 0 5.4M17 14.6c2 .5 3.2 2 3.4 4.4"/>',
        restart: '<path d="M5.4 12a6.6 6.6 0 1 0 2.2-4.9M5 4.8v3.6h3.6"/>',
        refresh: '<path d="M18.6 12a6.6 6.6 0 1 1-2.2-4.9M19 4.8v3.6h-3.6"/>',
        more: '<circle cx="6" cy="12" r=".9"/><circle cx="12" cy="12" r=".9"/><circle cx="18" cy="12" r=".9"/>',
        grid: '<rect x="4.4" y="4.4" width="6.2" height="6.2" rx="1.3"/><rect x="13.4" y="4.4" width="6.2" height="6.2" rx="1.3"/><rect x="4.4" y="13.4" width="6.2" height="6.2" rx="1.3"/><rect x="13.4" y="13.4" width="6.2" height="6.2" rx="1.3"/>',
        check: '<path d="m5.4 12.6 4.2 4.2 9-9.6"/>',
        warn: '<path d="M12 4.6 3.8 19h16.4zM12 10v4.2M12 16.7v.1"/>',
        info: '<circle cx="12" cy="12" r="8.4"/><path d="M12 11v5M12 8v.1"/>',
        filter: '<path d="M4 7h16M7 12h10M10 17h4"/>',
        copy: '<rect x="8.6" y="8.6" width="10.8" height="10.8" rx="1.8"/><path d="M15.4 8.6V6a1.4 1.4 0 0 0-1.4-1.4H6A1.4 1.4 0 0 0 4.6 6v8a1.4 1.4 0 0 0 1.4 1.4h2.6"/>',
        file: '<path d="M6.4 3.8h7.2l4 4v12.4H6.4z"/><path d="M13.6 3.8v4h4"/>',
        lock: '<rect x="5.6" y="10.6" width="12.8" height="9" rx="1.8"/><path d="M8.6 10.6V8a3.4 3.4 0 0 1 6.8 0v2.6"/>',
        key: '<circle cx="8.4" cy="14.6" r="4"/><path d="m11.4 11.6 7.8-7.4M16.4 6.8l2.4 2.4M14 9.2l2 2"/>',
        power: '<path d="M12 4.2v7.4M7.6 6.8a7.2 7.2 0 1 0 8.8 0"/>',
        settings: '<circle cx="12" cy="12" r="3"/><path d="M12 3.6v2.6M12 17.8v2.6M3.6 12h2.6M17.8 12h2.6M6 6l1.9 1.9M16.1 16.1 18 18M18 6l-1.9 1.9M7.9 16.1 6 18"/>'
    };

    const SITE_PATHS = { datasets: 'datasets', models: 'models', notebooks: 'code', competitions: 'competitions' };
    const READ_ONLY_GRANTS = ['read', 'cancel'];
    const extensions = [];
    // Fixed answers of the server that the user reads in their own language.
    const KNOWN_ERRORS = { 'job not found': 'job_not_found', 'project not found': 'project_not_found', 'file not found': 'file_not_found' };

    class ApiError extends Error {
        constructor(status, message, server) {
            super(message);
            this.name = 'ApiError';
            this.status = status;
            this.server = server;
        }
    }

    // Kaggle references arrive as slugs, paths, full URLs or slug objects.
    function ref(item) {
        if (typeof item === 'string') return item.replace(/^https?:\/\/(?:www\.)?kaggle\.com/i, '').replace(/^\/?(?:code|datasets|models|competitions)\//, '').replace(/^\//, '').replace(/[?#].*$/, '');
        if (!item || typeof item !== 'object') return '';
        if (item.fileName) return String(item.fileName);
        if (typeof item.ref === 'string' && item.ref) return ref(item.ref);
        if (item.slug && typeof item.slug === 'object') return [item.slug.ownerSlug, item.slug.taskSlug || item.slug.modelSlug].filter(Boolean).join('/');
        if (item.author && item.slug) return item.author + '/' + item.slug;
        return String(item.slug || item.name || item.id || '');
    }

    function site(domain, item) {
        const path = SITE_PATHS[domain];
        const reference = ref(item);
        if (!path) return '';
        const valid = domain === 'competitions' ? /^[a-zA-Z0-9_-]+$/ : /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_.-]+$/;
        return valid.test(reference) ? 'https://www.kaggle.com/' + path + '/' + reference : '';
    }

    // protobuf durations: number of seconds, "41400s", "11:30:00", "1.02:00:00" or {seconds, nanos}.
    function seconds(value) {
        if (typeof value === 'number') return Number.isFinite(value) ? value : null;
        if (value && typeof value === 'object') return value.seconds === undefined ? null : seconds(Number(value.seconds));
        if (typeof value !== 'string' || !value.trim()) return null;
        const text = value.trim();
        const plain = /^(-?\d+(?:\.\d+)?)s?$/.exec(text);
        if (plain) return Number(plain[1]);
        const clock = /^(?:(\d+)\.)?(\d+):(\d{2}):(\d{2}(?:\.\d+)?)$/.exec(text);
        if (!clock) return null;
        return Number(clock[1] || 0) * 86400 + Number(clock[2]) * 3600 + Number(clock[3]) * 60 + Number(clock[4]);
    }

    function create({ ctx, root, windowId }) {
        const lang = (document.documentElement.lang || window.SYSTEM_LANG || 'en').slice(0, 2);
        const requests = new Set();
        const disposers = [];
        let disposed = false;
        let status = {};
        let statusFailed = false;
        let statusPending = null;
        let projects = null;
        let projectsPending = null;
        let catalogPending = null;
        let announceTimer = null;

        const live = document.createElement('div');
        live.className = 'kg-sr-only';
        live.setAttribute('aria-live', 'polite');
        live.setAttribute('aria-atomic', 'true');
        root.append(live);

        const kit = {
            lang,
            root,
            windowId,
            ctx,
            titles: new Map(),
            // The shell installs itself here; kit.go, kit.back and kit.up are what pages use.
            router: { go() {}, back() {}, up() {}, route: null, setTitle() {} },
            get disposed() { return disposed; },
            get status() { return status; },
            get route() { return kit.router.route; }
        };

        kit.t = function (key, ...args) {
            const text = String(ctx.t('kaggle.' + key));
            return args.length ? text.replace(/\{(\d+)\}/g, (match, index) => (args[index] === undefined ? match : String(args[index]))) : text;
        };

        kit.h = function (tag, props, ...children) {
            const element = document.createElement(tag);
            for (const [name, value] of Object.entries(props || {})) {
                if (value === undefined || value === null || value === false) continue;
                if (name === 'class') element.className = value;
                else if (name === 'text') element.textContent = value;
                else if (name === 'data') Object.assign(element.dataset, value);
                else if (name === 'on') for (const [type, listener] of Object.entries(value)) element.addEventListener(type, listener);
                else if (name === 'vars') for (const [key, entry] of Object.entries(value)) element.style.setProperty(key, entry);
                else element.setAttribute(name, value === true ? '' : value);
            }
            element.append(...children.flat(Infinity).filter(child => child !== null && child !== undefined && child !== false && child !== ''));
            return element;
        };

        kit.icon = function (name) {
            const svg = document.createElementNS(SVG_NS, 'svg');
            svg.setAttribute('class', 'kg-i');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('aria-hidden', 'true');
            svg.setAttribute('focusable', 'false');
            // Static markup from ICONS only.
            svg.innerHTML = ICONS[name] || ICONS.info;
            return svg;
        };

        kit.api = async function (path, options = {}) {
            const controller = new AbortController();
            const abort = () => controller.abort();
            if (options.signal) options.signal.addEventListener('abort', abort, { once: true });
            // A save that is on its way when the window closes is allowed to finish.
            if (!options.outlive) requests.add(controller);
            try {
                const json = options.body !== undefined && !(options.body instanceof Blob);
                const init = {
                    credentials: 'same-origin',
                    ...options,
                    signal: controller.signal,
                    headers: { ...(json ? { 'Content-Type': 'application/json' } : {}), ...options.headers }
                };
                if (json) init.body = JSON.stringify(options.body);
                const response = await fetch('/api/kaggle' + path, init);
                let body = null;
                try {
                    body = await response.json();
                } catch (error) {
                    if (error.name === 'AbortError') throw error;
                }
                if (response.ok && body !== null) return body;
                const server = String((body && (body.error || body.message)) || '');
                let message = server || kit.t('http_error', response.status);
                if (response.status === 409) message = server && server !== kit.t('conflict') ? kit.t('conflict') + ' ' + server : kit.t('conflict');
                if (KNOWN_ERRORS[server]) message = kit.t(KNOWN_ERRORS[server]);
                else if (response.status === 413) message = kit.t('too_large');
                throw new ApiError(response.status, message, server);
            } catch (error) {
                if (error instanceof TypeError) throw new ApiError(0, kit.t('offline'), error.message);
                throw error;
            } finally {
                requests.delete(controller);
                if (options.signal) options.signal.removeEventListener('abort', abort);
            }
        };

        kit.catalog = function () {
            if (!catalogPending) {
                catalogPending = kit.api('/capabilities').catch(error => {
                    catalogPending = null;
                    throw error;
                });
            }
            return catalogPending;
        };

        kit.op = async function (domain, operation, parameters = {}, extra = {}) {
            const catalog = await kit.catalog().catch(error => {
                // Nothing was sent yet; callers must not treat this as a lost answer.
                error.unsent = true;
                throw error;
            });
            const known = catalog.operations.find(entry => entry.domain === domain && entry.operation === operation);
            const body = { domain, operation, parameters, ...extra };
            const reads = known && known.grant === 'read';
            if (!reads && !body.id) body.id = crypto.randomUUID().replaceAll('-', '');
            const result = await kit.api('/operations', { method: 'POST', body });
            if (!result.job) return result.data;
            kit.hub.put(result.job);
            return { job: result.job };
        };

        // '' when the grant is usable, otherwise the sentence that says why it is not.
        kit.can = function (grant, operation) {
            const policy = status.policy || {};
            const access = status.access || {};
            if (status.enabled === undefined) return kit.t(statusFailed ? 'offline' : 'loading');
            if (!status.enabled) return kit.t('enable_first');
            if (grant === 'local') {
                if (status.read_only) return kit.t('read_only');
                if (!policy.local?.enabled || !policy.local?.allow_execute || !access.write || !access.python || !access.docker) return kit.t('local_help');
                return '';
            }
            if (grant === 'write') return access.write ? '' : kit.t('write_off');
            if (!status.configured) return kit.t('credentials_missing');
            if (!access.network) return kit.t('allow_internet') + ': ' + kit.t('disabled');
            if (READ_ONLY_GRANTS.includes(grant)) return '';
            if (grant !== 'download' && status.read_only) return kit.t('read_only');
            const name = grant === 'execute' ? 'remote_execute' : grant;
            if (!policy['allow_' + name] && !(operation === 'save_kernel' && policy.allow_create)) return kit.t('allow_' + name) + ': ' + kit.t('disabled');
            return access.write ? '' : kit.t('write_off');
        };

        kit.refreshStatus = function () {
            if (!statusPending) {
                statusPending = kit.api('/status')
                    .then(next => {
                        status = next;
                        statusFailed = false;
                        if (!disposed) kit.hub.emit('status', status);
                        return status;
                    }, error => {
                        statusFailed = true;
                        throw error;
                    })
                    .finally(() => { statusPending = null; });
            }
            return statusPending;
        };

        kit.projects = function (force) {
            if (force) projects = null;
            if (projects) return Promise.resolve(projects);
            if (!projectsPending || force) {
                const request = kit.api('/projects').then(rows => {
                    if (projectsPending === request) projects = rows || [];
                    return rows || [];
                });
                projectsPending = request;
                request.catch(() => {}).finally(() => { if (projectsPending === request) projectsPending = null; });
            }
            return projectsPending;
        };
        kit.project = id => (projects || []).find(project => project.id === id) || null;

        const time = value => {
            const stamp = value instanceof Date ? value.getTime() : typeof value === 'number' ? value : Date.parse(value || '');
            return Number.isFinite(stamp) && stamp > 0 ? stamp : null;
        };
        kit.time = time;
        kit.number = function (value, options) {
            const number = Number(value);
            return value === '' || value === null || value === undefined || !Number.isFinite(number) ? '' : new Intl.NumberFormat(lang, options || { maximumFractionDigits: 5 }).format(number);
        };
        kit.count = function (value) {
            const number = Number(value);
            if (!Number.isFinite(number)) return '';
            if (Math.abs(number) < 10000) return kit.number(number, { maximumFractionDigits: 0 });
            if (Math.abs(number) < 999500) {
                const compact = new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 0 }).format(number);
                // Some locales (German among them) have no short word for thousands in Intl.
                return /[^\d.,\s]/.test(compact) ? compact : kit.t('count_thousands', kit.number(Math.round(number / 1000)));
            }
            return new Intl.NumberFormat(lang, { notation: 'compact', maximumFractionDigits: 1 }).format(number);
        };
        kit.bytes = function (value) {
            let amount = Number(value);
            if (!Number.isFinite(amount) || amount < 0) return '';
            const units = ['B', 'KB', 'MB', 'GB', 'TB'];
            let index = 0;
            while (amount >= 999.5 && index < units.length - 1) {
                amount /= 1000;
                index++;
            }
            return kit.number(amount, { maximumFractionDigits: index && amount < 9.95 ? 1 : 0 }) + ' ' + units[index];
        };
        kit.date = function (value) {
            const stamp = time(value);
            return stamp === null ? '' : new Intl.DateTimeFormat(lang, { dateStyle: 'medium' }).format(stamp);
        };
        function relative(value, style) {
            const stamp = time(value);
            if (stamp === null) return '';
            const delta = (stamp - Date.now()) / 1000;
            const size = Math.abs(delta);
            if (size < 45) return kit.t('time_now');
            const steps = [[3570, 'minute', 60], [84600, 'hour', 3600], [14 * 86400, 'day', 86400], [60 * 86400, 'week', 7 * 86400], [730 * 86400, 'month', 30.44 * 86400], [Infinity, 'year', 365.25 * 86400]];
            const [, unit, length] = steps.find(step => size < step[0]);
            const amount = Math.round(delta / length) || Math.sign(delta);
            return new Intl.RelativeTimeFormat(lang, { numeric: 'always', style: style || 'long' }).format(amount, unit);
        }
        kit.ago = relative;
        kit.until = relative;
        // Length of a running span: "3 min", "2 hr".
        kit.duration = function (milliseconds) {
            const total = Math.max(0, milliseconds / 1000);
            const [amount, unit] = total < 60 ? [Math.round(total), 'second'] : total < 3600 ? [Math.round(total / 60), 'minute'] : total < 172800 ? [Math.round(total / 3600), 'hour'] : [Math.round(total / 86400), 'day'];
            return new Intl.NumberFormat(lang, { style: 'unit', unit, unitDisplay: 'short' }).format(amount);
        };
        kit.seconds = seconds;
        kit.ref = ref;
        kit.site = site;

        kit.announce = function (text) {
            if (disposed || !text) return;
            clearTimeout(announceTimer);
            live.textContent = '';
            announceTimer = setTimeout(() => { live.textContent = text; }, 40);
        };

        kit.go = (route, options) => kit.router.go(route, options);
        kit.back = () => kit.router.back();
        kit.up = route => kit.router.up(route);
        kit.setTitle = text => kit.router.setTitle(text);
        kit.onDispose = fn => { disposers.push(fn); };
        kit.dispose = function () {
            if (disposed) return;
            disposed = true;
            clearTimeout(announceTimer);
            for (const fn of disposers.splice(0).reverse()) {
                try { fn(); } catch (error) { console.error(error); }
            }
            requests.forEach(controller => controller.abort());
            requests.clear();
        };

        for (const extend of extensions) extend(kit);
        return kit;
    }

    window.KaggleKit = { create, ApiError, extend: fn => extensions.push(fn) };
})();
