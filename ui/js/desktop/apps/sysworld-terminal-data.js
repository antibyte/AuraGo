// What the information terminals show: pure views of the app's own data (NS.data sources, the island history and its
// events). No DOM, no fetch, no clock of its own; scripts/test-system-world-terminal-pages.mjs.
// Each build* returns {state: 'loading'|'ready'|'empty'|'offline'|'error', staleAt?} plus the page's fields.
// Only names and states that the app's own panels already show: no host names, prompts, outputs or error texts.
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const HOUR = 3600000, STALE = 90000, POINTS = 150;
    const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
    const stamp = v => { const at = typeof v === 'number' ? v : Date.parse(v); return Number.isFinite(at) && at > 0 ? at : 0; };
    const arr = v => (Array.isArray(v) ? v : []);
    // Configuration ids that are names: they read the same in every language.
    const BRANDS = {
        a2a: 'A2A', adguard: 'AdGuard Home', ai_gateway: 'AI Gateway', ansible: 'Ansible', bluetooth: 'Bluetooth', chromecast: 'Chromecast',
        cloudflare_tunnel: 'Cloudflare Tunnel', cyd: 'CYD', discord: 'Discord', docker: 'Docker', dograh: 'Dograh', evomap: 'EvoMap',
        fritzbox: 'FRITZ!Box', github: 'GitHub', google_workspace: 'Google Workspace', grafana: 'Grafana', here_now: 'here.now',
        home_assistant: 'Home Assistant', koofr: 'Koofr', mcp: 'MCP', mcp_server: 'MCP Server', meshcentral: 'MeshCentral', mqtt: 'MQTT',
        netlify: 'Netlify', ollama: 'Ollama', onedrive: 'OneDrive', paperless_ngx: 'Paperless-ngx', proxmox: 'Proxmox', rocketchat: 'Rocket.Chat',
        rustfs: 'RustFS', s3: 'S3', tailscale: 'Tailscale', telegram: 'Telegram', treg: 'treg', tts: 'TTS', truenas: 'TrueNAS',
        uptime_kuma: 'Uptime Kuma', webdav: 'WebDAV', whatsapp: 'WhatsApp', mqtt_relay: 'MQTT Relay',
    };
    // Switches of the agent itself, not of a service outside.
    const INTERNAL = new Set(['auth', 'budget', 'memory_analysis', 'personality_v2', 'user_profiling', 'fallback_llm', 'helper_llm',
        'indexing', 'co_agents', 'sandbox', 'llm_guardian', 'ollama_managed', 'piper_tts', 'supertonic_tts']);
    const pretty = id => BRANDS[id] || String(id).split('_').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

    // State of a page from the sources it reads. `online` is navigator.onLine.
    function sourceState(sources, keys, online) {
        const list = keys.map(k => sources?.[k]).filter(Boolean);
        const good = keys.filter(k => sources?.[k]?.data);
        if (good.length) {
            const failed = good.filter(k => sources[k].failed || online === false);
            return failed.length === good.length ? { state: 'ready', staleAt: Math.min(...failed.map(k => sources[k].at || 0)) } : { state: 'ready' };
        }
        if (online === false) return { state: 'offline' };
        // loading until every source has answered or failed
        return list.length === keys.length && list.every(s => s.failed) ? { state: 'error' } : { state: 'loading' };
    }

    // Samples of one key since `from`, averaged into at most POINTS buckets; null marks a gap in the record.
    function curve(samples, key, from, to) {
        const size = Math.max(60000, (to - from) / POINTS), buckets = new Map();
        for (const s of arr(samples)) {
            if (s?.key !== key || !(s.at >= from) || s.at > to || num(s.average) === undefined) continue;
            const i = Math.floor((s.at - from) / size), b = buckets.get(i) || buckets.set(i, { sum: 0, n: 0 }).get(i);
            b.sum += s.average; b.n++;
        }
        const out = [];
        let last = -1;
        for (const i of [...buckets.keys()].sort((a, b) => a - b)) {
            // a quiet stretch of more than three buckets and three minutes is a gap, not a line
            if (last >= 0 && (i - last) * size > Math.max(3 * size, 180000)) out.push(null);
            const b = buckets.get(i);
            out.push([(i + .5) * size / (to - from), b.sum / b.n]);
            last = i;
        }
        return out;
    }

    // history: {data: samples[], failed, offline} of /api/desktop/system-world/history, or null while not fetched.
    function overview(sources, history, span, now, online) {
        const base = sourceState(sources, ['system', 'overview'], online);
        const system = sources?.system?.data, world = sources?.world?.data?.metrics || {}, agent = sources?.overview?.data?.agent;
        const metrics = NS.data?.normalizeSystemMetrics ? NS.data.normalizeSystemMetrics(system) : {};
        const out = {
            ...base, span,
            cpu: metrics.cpu, ram: metrics.ram, disk: metrics.disk, uptime: metrics.uptime,
            cores: num(system?.cpu?.cores), memUsed: num(system?.memory?.used), memTotal: num(system?.memory?.total), diskFree: num(system?.disk?.free),
            temperature: num(world.temperature), netIn: num(world.network_received), netOut: num(world.network_sent),
            busy: typeof agent?.busy === 'boolean' ? agent.busy : undefined, model: typeof agent?.model === 'string' ? agent.model : '',
            history: null, historyState: history?.data ? 'ready' : history?.failed ? (history.offline ? 'offline' : 'error') : 'loading',
        };
        if (history?.data) {
            const from = now - span;
            out.history = { cpu: curve(history.data, 'cpu', from, now), ram: curve(history.data, 'ram', from, now), disk: curve(history.data, 'disk', from, now) };
            if (![out.history.cpu, out.history.ram, out.history.disk].some(c => c.length)) out.historyState = 'empty';
        }
        if (out.state === 'ready' && out.cpu === undefined && out.ram === undefined && out.disk === undefined) out.state = 'empty';
        return out;
    }

    function missions(sources, now, online) {
        const base = sourceState(sources, ['missions'], online);
        const data = sources?.missions?.data;
        const list = arr(data?.missions).filter(m => m && m.id != null);
        const queue = arr(data?.queue?.items), runningID = data?.queue?.running;
        const name = m => String(m.name || m.id);
        const running = list.filter(m => m.status === 'running' || (runningID && m.id === runningID));
        const queuedIds = new Set(queue.map(q => q?.mission_id ?? q?.id));
        const queued = list.filter(m => !running.includes(m) && (queuedIds.has(m.id) || m.status === 'queued'));
        const waiting = list.filter(m => !running.includes(m) && !queued.includes(m) && m.status === 'waiting');
        const out = {
            ...base, total: list.length, enabled: list.filter(m => m.enabled !== false).length,
            running: running.map(m => ({ name: name(m) })),
            queued: queued.map(m => ({ name: name(m) })), waiting: waiting.length,
            upcoming: list.filter(m => m.enabled !== false && stamp(m.next_run) > now - 60000)
                .map(m => ({ name: name(m), at: stamp(m.next_run) })).sort((a, b) => a.at - b.at),
            recent: list.filter(m => stamp(m.last_run)).map(m => ({ name: name(m), at: stamp(m.last_run), result: m.last_result === 'success' || m.last_result === 'error' ? m.last_result : '' }))
                .sort((a, b) => b.at - a.at),
        };
        if (out.state === 'ready' && !out.total) out.state = 'empty';
        return out;
    }

    const TONE = {
        running: 'ok', healthy: 'ok', configured: 'set', starting: 'warn', restarting: 'warn', paused: 'warn', unhealthy: 'bad', created: 'off', exited: 'off', stopped: 'off',
        disabled: 'off', removing: 'warn', dead: 'bad', error: 'bad', crashed: 'bad', failed: 'bad',
    };
    const ORDER = { bad: 0, warn: 1, ok: 2, set: 3, off: 4 };
    function services(sources, online) {
        const base = sourceState(sources, ['overview', 'containers', 'daemons'], online);
        const items = [];
        for (const c of arr(sources?.containers?.data?.containers)) {
            const name = String(arr(c?.names)[0] || c?.name || c?.id || '').replace(/^\//, '');
            if (!name) continue;
            const state = c.health === 'unhealthy' && c.state === 'running' ? 'unhealthy' : String(c.state || 'unknown');
            items.push({ id: 'container:' + (c.id || name), name, kind: 'container', state, image: String(c.image || ''), since: String(c.status || '') });
        }
        for (const d of arr(sources?.daemons?.data?.daemons)) {
            if (!d?.skill_id) continue;
            const state = d.auto_disabled ? 'disabled' : String(d.status || 'unknown');
            items.push({ id: 'daemon:' + d.skill_id, name: String(d.skill_name || d.skill_id), kind: 'daemon', state,
                startedAt: state === 'running' ? stamp(d.started_at) : 0, restarts: num(d.restart_count), lastActivity: stamp(d.last_activity) });
        }
        const integrations = sources?.overview?.data?.integrations || {};
        for (const [id, value] of Object.entries(integrations)) {
            const enabled = typeof value === 'boolean' ? value : value?.enabled;
            if (enabled === true && !INTERNAL.has(id)) items.push({ id: 'integration:' + id, name: pretty(id), kind: 'integration', state: 'configured' });
        }
        for (const item of items) item.tone = TONE[item.state] || 'off';
        // what needs a look comes first, then what runs, then what is merely set up
        items.sort((a, b) => ORDER[a.tone] - ORDER[b.tone] || a.name.localeCompare(b.name));
        const count = tone => items.filter(i => i.tone === tone).length;
        const out = { ...base, items, counts: { ok: count('ok'), set: count('set'), off: count('off'), attention: count('bad') + count('warn') } };
        if (out.state === 'ready' && !items.length) out.state = 'empty';
        return out;
    }

    const EVENT_TYPES = { mission: 'mission', tool: 'tool', container: 'service', daemon: 'service', integration: 'service', issue: 'issue' };
    // One server record {at, entity} as a line of the time line, or null when it tells nothing.
    function eventLine(record) {
        const e = record?.entity;
        if (!e || !(record.at > 0)) return null;
        let type = EVENT_TYPES[e.kind];
        if (e.kind === 'district') type = e.district === 'agent' ? 'agent' : e.district === 'memory' || e.district === 'graph' ? 'memory' : null;
        if (!type) return null;
        const state = String(e.state || 'unknown');
        if (type === 'agent' && state !== 'running' && state !== 'idle') return null;
        // switched off integrations and unknown states are not news
        if (e.kind === 'integration' && state !== 'configured') return null;
        if (type === 'memory' && state !== 'idle') return null;
        let label = String(e.label || '');
        if (e.kind === 'integration') label = pretty(label);
        if (e.kind === 'issue') label = label.replaceAll('_', ' ');
        if (type === 'memory') label = e.district;
        return { at: record.at, type, label, state, kind: e.kind };
    }
    // server: {data: records[], failed, offline} of /api/desktop/system-world/events (ascending), or null while not
    // fetched. filter: 'all' | 'mission' | 'tool' | 'service' | 'issue'.
    function events(server, filter, online) {
        const out = { state: 'loading', filter, items: [] };
        if (!server?.data) {
            if (server?.failed) out.state = server.offline ? 'offline' : 'error';
            else if (online === false) out.state = 'offline';
            return out;
        }
        if (server.failed || online === false) out.staleAt = server.at || 0;
        const lines = [];
        for (const record of server.data) {
            const line = eventLine(record);
            if (!line || (filter !== 'all' && line.type !== filter)) continue;
            const last = lines[lines.length - 1];
            // the same thing again within two minutes is one line with a count
            if (last && last.type === line.type && last.label === line.label && last.state === line.state && line.at - last.at < 120000) { last.at = line.at; last.count++; }
            else lines.push({ ...line, count: 1 });
        }
        out.items = lines.reverse();
        out.state = lines.length ? 'ready' : 'empty';
        return out;
    }

    NS.terminalData = { overview, missions, services, events, eventLine, curve, sourceState, pretty, HOUR, STALE };
})();
