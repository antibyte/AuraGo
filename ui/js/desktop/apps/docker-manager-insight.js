/* Docker Manager insight: pure derivations for the cockpit (overview, fleet grid, attention list, storage bar, activity feed, the
   "used by" joins of images, volumes and networks). A classic script (window.DockerManagerInsight) with no DOM work at load and no
   state, so that scripts/test-docker-manager-ui.mjs can run it in a Node vm. It reads window.DockerManagerModel only inside its
   functions. Nothing here knows a colour or a translation: results carry ids, numbers and tones, the views turn them into words.
   Shapes (every list is a plain array, every number is finite or null):
     statusAge(text)        -> {phase: up|exited|restarting, n, unit: seconds|minutes|hours|days|weeks|months|years, code, paused, health, about, less} | null
     heat(cpu)              -> 0..5 | null (cpu = percent of one core, null when unknown)
     attention(snap, opts)  -> [{id, kind, tone, rank, hostId, hostName, hostColor, key, name, stack, code, age, reason, message, opId, actions}]
     fleet(rows, opts)      -> {groups: [{key, kind, project, hostId, hostName, hostColor, tone, cells, more}], hidden, shown, total}
     sumRings(rings)        -> [{t, cpu, mem, mem_limit, net_rx, net_tx, blk_r, blk_w, pids, n}]  (oldest first, at most 60)
     stackRings(stack, get) -> sumRings of the containers of a stack
     storage(df)            -> {known, total, reclaimable, parts: [{id: images|containers|volumes|cache, size, reclaimable, count, active, share}]}
     foldEvents(list, opts) -> [{key, host, name, action, health, code, count, t, first}]   (newest first, at most 30)
     usage(rows, resources) -> {images, volumes, networks}: {"host/id-or-name": [{key, name, tone, state}]} */
(function () {
    'use strict';

    const HEAT_LIMITS = [1, 5, 15, 40, 80];
    const FLEET_GROUP_MAX = 60, FLEET_TOTAL_MAX = 400, ACTIVITY_MAX = 30, RING_MAX = 60, BUCKET_MS = 3000;
    const UNIT_OF = { second: 'seconds', minute: 'minutes', hour: 'hours', day: 'days', week: 'weeks', month: 'months', year: 'years' };
    const EXIT_SEVERITY = ['host_unreachable', 'op_failed', 'dead', 'crashed', 'restarting', 'unhealthy', 'host_not_prepared'];

    const array = value => (Array.isArray(value) ? value : []);
    const text = value => (value == null ? '' : String(value));
    const lower = value => text(value).toLowerCase();
    const finite = value => (typeof value === 'number' && Number.isFinite(value) ? value : null);
    const known = value => finite(value) !== null && value >= 0;
    const model = () => window.DockerManagerModel;

    // ---- status text of the Docker engine ---------------------------------------------------------------------------------

    // "Up 8 days (healthy)", "Exited (137) 3 minutes ago", "Restarting (1) 5 seconds ago", "Up About an hour", "Up Less than a second",
    // "Up 2 hours (Paused)": the phase, the age and the exit code. null for text that is not of this kind ("Created", "Dead", "").
    function statusAge(status) {
        const match = /^(up|exited|restarting)\b(?:\s*\((-?\d+)\))?\s*(.*)$/i.exec(text(status).trim());
        if (!match) return null;
        const phase = lower(match[1]);
        const rest = match[3];
        const paused = /\(paused\)/i.test(rest);
        const health = /\(healthy\)/i.test(rest) ? 'healthy' : /\(unhealthy\)/i.test(rest) ? 'unhealthy' : /\(health: starting\)/i.test(rest) ? 'starting' : '';
        const body = rest.replace(/\([^)]*\)/g, ' ').replace(/\bago\b/i, ' ').trim();
        const code = match[2] === undefined ? null : Number(match[2]);
        if (/^less than a second/i.test(body)) return { phase, n: 0, unit: 'seconds', code, paused, health, about: false, less: true };
        const age = /^(about\s+)?(an?|\d+)\s+(second|minute|hour|day|week|month|year)s?\b/i.exec(body);
        if (!age) return null;
        const n = /^an?$/i.test(age[2]) ? 1 : Number(age[2]);
        return { phase, n, unit: UNIT_OF[lower(age[3])], code, paused, health, about: !!age[1], less: false };
    }

    // CPU in percent of one core -> 0 (<1) .. 5 (>= 80); null when unknown.
    function heat(cpu) {
        const value = finite(cpu);
        if (value === null || value < 0) return null;
        let step = 0;
        while (step < HEAT_LIMITS.length && value >= HEAT_LIMITS[step]) step += 1;
        return step;
    }

    // ---- attention ---------------------------------------------------------------------------------------------------------

    // What needs a look, worst first. snap = {hosts, scopeHosts, rows, state: {byHost, stacks, ops}, now}. One entry per problem:
    // a crashed (exit code), restarting, unhealthy or dead container, an unreachable host, a host that is not prepared and a failed
    // operation. `actions` names what a row may offer: logs, start, restart, retry, edit, prepare, open.
    function attention(snap, opts) {
        const s = snap || {}, state = s.state || {}, m = model(), items = [], limit = Number(opts && opts.max) > 0 ? Number(opts.max) : 500;
        const hostInfo = id => {
            const host = array(s.hosts).find(item => item && item.id === id) || { id, name: id, color: '' };
            return { hostId: id, hostName: text(host.name), hostColor: m.colorOf(host.color) };
        };
        const scope = array(s.scopeHosts).length ? s.scopeHosts : array(s.hosts);
        for (const host of scope) {
            const entry = state.byHost && state.byHost[host.id], health = m.hostHealth(host, entry);
            if (health.state === 'error') {
                items.push(Object.assign({ id: 'host:' + host.id, kind: 'host_unreachable', tone: health.tone === 'warn' ? 'warn' : 'bad', key: '', name: text(host.name), stack: '', code: null, age: null, reason: health.reason, message: health.message, opId: '', actions: ['retry', 'edit'] }, hostInfo(host.id)));
                continue;
            }
            const listing = state.stacks && state.stacks[host.id], code = listing && listing.error && listing.error.code;
            if (code === 'host_not_prepared') {
                items.push(Object.assign({ id: 'prep:' + host.id, kind: 'host_not_prepared', tone: 'warn', key: '', name: text(host.name), stack: '', code: null, age: null, reason: '', message: '', opId: '', actions: ['prepare'] }, hostInfo(host.id)));
            }
        }
        for (const row of array(s.rows)) {
            const c = row.c || {}, status = m.statusOf(c);
            let kind = '', tone = 'warn', actions = ['logs', 'restart'];
            if (status.id === 'dead') { kind = 'dead'; tone = 'bad'; actions = ['logs']; }
            else if (status.id === 'exited' && status.tone === 'bad') { kind = 'crashed'; tone = 'bad'; actions = ['logs', 'start']; }
            else if (status.id === 'restarting') kind = 'restarting';
            else if (status.id === 'unhealthy') kind = 'unhealthy';
            if (!kind) continue;
            const ageInfo = statusAge(c.status);
            const item = {
                id: 'c:' + row.key, kind, tone, key: row.key, name: m.containerName(c), stack: text(c.compose_project), code: status.id === 'exited' ? status.code : (ageInfo ? ageInfo.code : null),
                age: ageInfo ? { phase: ageInfo.phase, n: ageInfo.n, unit: ageInfo.unit, less: ageInfo.less } : null, reason: '', message: '', opId: '', actions
            };
            if (status.requestedStop) item.requestedStop = true;
            items.push(Object.assign(item, hostInfo(row.hostId)));
        }
        const seen = new Set();
        for (const entry of array(state.ops)) {
            const op = entry && entry.op;
            if (!op || op.state !== 'failed') continue;
            const id = 'op:' + text(op.host_id) + '/' + text(op.stack || op.kind);
            if (seen.has(id)) continue;
            seen.add(id);
            items.push(Object.assign({ id, kind: 'op_failed', tone: 'bad', key: '', name: text(op.stack || op.kind), stack: text(op.stack), code: null, age: null, reason: text(op.kind), message: text(op.error), opId: text(op.id), actions: op.stack ? ['open', 'retry'] : [] }, hostInfo(text(op.host_id))));
        }
        const rank = item => EXIT_SEVERITY.indexOf(item.kind);
        for (const item of items) item.rank = rank(item);
        items.sort((a, b) => a.rank - b.rank || (a.tone === b.tone ? 0 : a.tone === 'bad' ? -1 : 1) || m.compareText(a.name, b.name) || m.compareText(a.hostName, b.hostName));
        return items.slice(0, limit);
    }

    // ---- fleet grid --------------------------------------------------------------------------------------------------------

    // One cell per container, grouped by compose project (singles last, model.groupRows order). opts = {multi, hostOrder, ring(host, id) -> points,
    // groupMax: 60, totalMax: 400}. A cell: {key, hostId, id, name, state: run|stopped|paused|problem, tone, glyph: ''|warning|pause, heat: 0..5|null,
    // sample (a CPU value is known), cpu, mem}. Groups over their cap keep `more` (their own hidden count); groups that no longer fit in the total
    // budget are left out. `hidden` = every container that has no cell (all `more` plus the left-out groups): the one "+N" cell of the view.
    function fleet(rows, opts) {
        const o = opts || {}, m = model(), groupMax = Number(o.groupMax) > 0 ? Number(o.groupMax) : FLEET_GROUP_MAX, totalMax = Number(o.totalMax) > 0 ? Number(o.totalMax) : FLEET_TOTAL_MAX;
        const ring = typeof o.ring === 'function' ? o.ring : () => [];
        const all = array(rows), groups = [];
        let budget = totalMax, shown = 0;
        for (const group of m.groupRows(all, { multiHost: !!o.multi, hostOrder: o.hostOrder })) {
            if (budget <= 0) continue;
            const take = Math.min(groupMax, budget, group.rows.length), cells = [];
            for (const row of group.rows.slice(0, take)) {
                const c = row.c, status = m.statusOf(c), id = text(c.id).slice(0, 12), points = array(ring(row.hostId, id));
                const last = points[points.length - 1], cpu = last && known(last.cpu) ? last.cpu : null;
                const running = status.id === 'running' || status.id === 'unhealthy' || status.id === 'starting';
                const problem = status.tone === 'warn' || status.tone === 'bad';
                cells.push({
                    key: row.key, hostId: row.hostId, id, name: m.containerName(c), tone: status.tone,
                    state: problem ? 'problem' : status.id === 'paused' ? 'paused' : running ? 'run' : 'stopped',
                    glyph: problem ? 'warning' : status.id === 'paused' ? 'pause' : '',
                    heat: running && !problem ? heat(cpu) : null, sample: cpu !== null, cpu, mem: last && known(last.mem) ? last.mem : null
                });
            }
            budget -= take;
            shown += take;
            groups.push({ key: group.key, kind: group.kind, project: group.project, hostId: group.hostId, hostName: group.hostName, hostColor: group.hostColor, tone: group.tone, cells, more: group.rows.length - take });
        }
        return { groups, hidden: all.length - shown, shown, total: all.length };
    }

    // ---- sums of stats rings -----------------------------------------------------------------------------------------------

    const SUM_KEYS = ['mem', 'mem_limit', 'net_rx', 'net_tx', 'blk_r', 'blk_w', 'pids'];

    // Sums the StatsPoint rings of several containers. Samples of different containers are 3 s apart at different moments, so they are
    // bucketed by 3 s; for every bucket each ring contributes its latest point up to that moment (its first point before it has started),
    // which keeps the cumulative network and disk counters from jumping when a container joins. An unknown CPU (-1) counts as 0 unless
    // every ring is unknown in that bucket.
    function sumRings(rings) {
        const lists = array(rings).map(ring => array(ring).filter(point => point && finite(point.t) !== null)).filter(list => list.length);
        if (!lists.length) return [];
        const buckets = [...new Set(lists.flatMap(list => list.map(point => Math.round(point.t / BUCKET_MS))))].sort((a, b) => a - b).slice(-RING_MAX);
        const cursor = lists.map(() => 0), out = [];
        for (const bucket of buckets) {
            const at = (bucket + 0.5) * BUCKET_MS, sum = { t: bucket * BUCKET_MS, cpu: 0, n: 0 };
            for (const key of SUM_KEYS) sum[key] = 0;
            let cpuKnown = false;
            lists.forEach((list, index) => {
                while (cursor[index] + 1 < list.length && list[cursor[index] + 1].t <= at) cursor[index] += 1;
                const point = list[cursor[index]];
                if (known(point.cpu)) { sum.cpu += point.cpu; cpuKnown = true; }
                for (const key of SUM_KEYS) if (known(point[key])) sum[key] += point[key];
                sum.n += 1;
            });
            if (!cpuKnown) sum.cpu = -1;
            out.push(sum);
        }
        return out;
    }

    // The summed ring of the containers of one stack. stack = {container_ids | ids, hostId | host_id}; getRing(host, shortId) = the ring.
    function stackRings(stack, getRing) {
        const s = stack || {}, host = text(s.hostId || s.host_id), ids = array(s.container_ids || s.ids).map(id => text(id).slice(0, 12)).filter(Boolean);
        const get = typeof getRing === 'function' ? getRing : () => [];
        return sumRings(ids.map(id => get(host, id)));
    }

    // ---- storage ------------------------------------------------------------------------------------------------------------

    const STORAGE_PARTS = [['images', 'images'], ['containers', 'containers'], ['volumes', 'volumes'], ['cache', 'build_cache']];

    // The disk usage of Docker. df = the `df` object of GET /hosts/{h}/df, or a list of them (all hosts: the sums add up).
    function storage(df) {
        const list = (Array.isArray(df) ? df : [df]).filter(item => item && typeof item === 'object');
        const parts = STORAGE_PARTS.map(([id, field]) => {
            const part = { id, size: 0, reclaimable: 0, count: 0, active: 0, share: 0 };
            for (const item of list) {
                const group = item[field] || {};
                if (known(group.size)) part.size += group.size;
                if (known(group.reclaimable)) part.reclaimable += group.reclaimable;
                if (known(group.count)) part.count += group.count;
                if (known(group.active)) part.active += group.active;
            }
            return part;
        });
        const total = parts.reduce((sum, part) => sum + part.size, 0);
        for (const part of parts) part.share = total > 0 ? part.size / total : 0;
        return { known: list.length > 0, total, reclaimable: parts.reduce((sum, part) => sum + part.reclaimable, 0), parts };
    }

    // ---- activity -----------------------------------------------------------------------------------------------------------

    // The container events of the activity feed. Events arrive newest first, as the store keeps them ({t, host, action, name, id, short_id,
    // exit_code, health}). Repeats of one container and one action fold into the newest entry with `count`; health changes keep their
    // result in the key (healthy and unhealthy do not fold). At most 30 entries.
    function foldEvents(list, opts) {
        const max = Number(opts && opts.max) > 0 ? Number(opts.max) : ACTIVITY_MAX, byKey = new Map(), out = [];
        for (const event of array(list)) {
            if (!event) continue;
            const raw = text(event.action), health = text(event.health) || (raw.startsWith('health_status:') ? raw.slice(raw.indexOf(':') + 1).trim() : '');
            const action = raw.startsWith('health_status') ? 'health_status' : raw;
            const name = text(event.name) || text(event.short_id).slice(0, 12), key = text(event.host) + '/' + (text(event.short_id) || name) + '|' + action + '|' + health;
            const known1 = byKey.get(key);
            if (known1) { known1.count += 1; known1.first = Math.min(known1.first, Number(event.t) || known1.first); continue; }
            if (out.length >= max) continue;
            const entry = { key, host: text(event.host), name, id: text(event.short_id || event.id).slice(0, 12), action, health, code: finite(event.exit_code), count: 1, t: Number(event.t) || 0, first: Number(event.t) || 0, project: text(event.project) };
            byKey.set(key, entry);
            out.push(entry);
        }
        return out;
    }

    // ---- "used by" of images, volumes and networks ----------------------------------------------------------------------------

    // Which containers use which image, volume and network. rows = model.buildRows rows; resources = state.resources
    // ({images: {host: {items}}, ...}; only the hosts that are loaded). Keys: "host/<image id>" and "host/<volume or network name>".
    // Every value is a list of {key, name, tone, state}, sorted by name. A resource nobody uses has no entry.
    // `only` (images|volumes|networks) computes just that kind; the other two stay empty.
    function usage(rows, resources, only) {
        const m = model(), out = { images: {}, volumes: {}, networks: {} }, seen = new Map();
        const want = kind => !only || only === kind;
        const add = (kind, host, id, row) => {
            if (!id) return;
            const key = host + '/' + id, list = out[kind][key] || (out[kind][key] = []), mark = kind + '\u0000' + key + '\u0000' + row.key;
            if (seen.has(mark)) return;
            seen.set(mark, true);
            list.push({ key: row.key, name: m.containerName(row.c), tone: m.statusOf(row.c).tone, state: lower(row.c.state) });
        };
        const loaded = kind => (resources && resources[kind]) || {};
        for (const row of array(rows)) {
            const c = row.c || {}, host = row.hostId;
            if (want('images') && loaded('images')[host]) add('images', host, text(c.image_id), row);
            if (want('volumes') && loaded('volumes')[host]) for (const mount of array(c.mounts)) if (lower(mount && mount.type) === 'volume') add('volumes', host, text(mount.name), row);
            if (want('networks') && loaded('networks')[host]) for (const name of array(c.networks)) add('networks', host, text(name), row);
        }
        for (const kind of Object.keys(out)) for (const list of Object.values(out[kind])) list.sort((a, b) => m.compareText(a.name, b.name));
        return out;
    }

    window.DockerManagerInsight = { statusAge, heat, attention, fleet, sumRings, stackRings, storage, foldEvents, usage, HEAT_LIMITS, FLEET_GROUP_MAX, FLEET_TOTAL_MAX, ACTIVITY_MAX };
})();
