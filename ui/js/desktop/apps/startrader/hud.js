/* StarTrader hud: the DOM flight HUD (radar, target panel, bars, navigation, flags, ticker, weapons, wanted badge). */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    // The 31 SimReason codes of ST.sim; each has a text startrader.sim.reason.<code>.
    const SIM_REASONS = ['mass_lock', 'near_body', 'too_far', 'too_fast', 'hostiles', 'refused', 'disabled', 'charging', 'range',
        'fuel', 'no_gate', 'gate_far', 'gate_fee', 'no_dock', 'no_target', 'not_disabled', 'busy', 'unsafe', 'no_nav', 'docking',
        'ended', 'fire', 'hit', 'gravity', 'ion', 'manual', 'auto', 'no_cloak', 'no_energy', 'no_port', 'travel_unsafe'];
    const REASON_SET = {};
    SIM_REASONS.forEach((r) => { REASON_SET[r] = true; });
    const FALLBACK = { dock: 'startrader.hud.msg_dock_denied', jump: 'startrader.hud.msg_jump_blocked' };
    const STANCES = ['hostile', 'neutral', 'friendly'];
    const TONES = { info: 'info', good: 'good', warn: 'warn', alert: 'alert', bad: 'alert' };
    const FLAGS = ['cruise', 'auto', 'mass', 'jump', 'warp', 'cloak'];
    const WEAPON_SLOTS = ['primary', 'secondary', 'turret'];

    const WRITE_MS = 66;
    const RADAR_MS = 33;
    const LAW_MS = 1000;
    const TTL = 4000;
    const TTL_ALERT = 6000;
    const MAX_VISIBLE = 4;
    const QUEUE_CAP = 12;
    const DEDUPE_MS = 1500;
    const CACHE_MS = 5000;
    const STATS_MS = 500;
    const RADAR_PX = 168;
    const SPRITE_PX = 112;

    function isRef(v) {
        return !!v && typeof v === 'object' && typeof v.key === 'string';
    }

    function clamp(v, lo, hi) {
        return v < lo ? lo : v > hi ? hi : v;
    }

    // Last-resort element builder, used only when neither the context nor the kit supplies `el`.
    function plainEl(tag, props) {
        const n = root.document.createElement(tag);
        const p = props || {};
        if (p.className) n.className = p.className;
        if (p.text !== undefined && p.text !== null) n.textContent = String(p.text);
        if (p.attrs) Object.keys(p.attrs).forEach((k) => n.setAttribute(k, String(p.attrs[k])));
        return n;
    }

    function refusal(kind, result) {
        if (result === true) return null;
        let reason = null;
        if (result && typeof result === 'object') {
            if (result.ok === true) return null;
            if (isRef(result.deny)) return result.deny;
            reason = result.reason;
        } else if (typeof result === 'string') {
            reason = result;
        }
        if (isRef(reason)) return reason;
        if (typeof reason === 'string' && REASON_SET[reason]) return { key: 'startrader.sim.reason.' + reason, params: {} };
        return { key: FALLBACK[kind] || 'startrader.hud.msg_refused', params: {} };
    }

    function create(opts) {
        const o = opts || {};
        const ac = new AbortController();
        const el = o.el || (ST.kit && ST.kit.el) || plainEl;
        const t = typeof o.t === 'function' ? o.t : (k) => k;
        const fill = typeof o.fill === 'function' ? o.fill : (k) => k;
        const lang = o.lang || 'en';
        const stats = { writes: 0, radar: 0, plotted: 0, rim: 0, sprite: 0 };
        const cache = new Map();
        const queue = [];
        const nameCache = new Map();
        let nf = null;
        let nf1 = null;
        let disposed = false;
        let lastNow = 0;
        let jumpPrompt = null;
        let lastWrite = -1e9;
        let lastRadar = -1e9;
        let lawAt = -1e9;
        let lawDirty = true;
        let lawText = null;
        let lastEvents = null;
        let viewKind = '2d';
        let idle = null;
        let statsAt = -1e9;
        let statsVal = null;
        let lowFuelFor = null;
        let spriteKey = '';
        let unsub = null;
        let weaponSig = null;
        let cargoSig = null;

        function res(x) {
            if (typeof x === 'string') return x;
            if (!isRef(x)) return '';
            if (typeof o.text === 'function') return o.text(x);
            return fill(x.key, x.params || {});
        }

        function num(n) {
            const v = Math.round(Number(n) || 0);
            if (o.fmt && typeof o.fmt.num === 'function') return o.fmt.num(v, 0);
            if (!nf) {
                try {
                    nf = new Intl.NumberFormat(lang, { maximumFractionDigits: 0 });
                } catch (e) {
                    nf = { format: (x) => String(x) };
                }
            }
            return nf.format(v);
        }

        function dec1(n) {
            if (!nf1) {
                try {
                    nf1 = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
                } catch (e) {
                    nf1 = { format: (x) => x.toFixed(1) };
                }
            }
            return nf1.format(n);
        }

        function dist(d) {
            return d < 10000 ? num(d) + ' ' + t('startrader.hud.unit_u') : dec1(d / 1000) + ' ' + t('startrader.hud.unit_ku');
        }

        // A HUD button reaches the input module the way the keyboard does: it sends the key's own events to the window.
        function pressKey(code, key) {
            const KE = root.KeyboardEvent;
            if (typeof KE !== 'function' || typeof root.dispatchEvent !== 'function') return;
            root.dispatchEvent(new KE('keydown', { code, key, bubbles: true, cancelable: true }));
            root.dispatchEvent(new KE('keyup', { code, key, bubbles: true }));
        }

        // ---- DOM ------------------------------------------------------------------------------------------------
        function mk(tag, cls, text, attrs) {
            const n = el(tag, { className: cls, text: text === undefined ? null : text, attrs: attrs || null });
            return n;
        }

        function bar(kind) {
            const fillEl = mk('i');
            const b = mk('div', 'stt-hud-bar', null, null);
            b.setAttribute('data-kind', kind);
            b.appendChild(fillEl);
            return { root: b, fill: fillEl, v: -1 };
        }

        function gauge(kind) {
            const b = bar(kind);
            const value = mk('span', 'stt-hud-value', '');
            const row = mk('div', 'stt-hud-gauge');
            row.setAttribute('data-kind', kind);
            row.appendChild(mk('span', 'stt-hud-label', t('startrader.hud.bar_' + kind)));
            row.appendChild(b.root);
            row.appendChild(value);
            return { root: row, bar: b, value, v: '' };
        }

        const root_ = mk('div', 'stt-hud');
        root_.setAttribute('data-view', '2d');
        const nav = {
            root: mk('div', 'stt-hud-nav stt-hud-panel'), name: mk('span', 'stt-hud-nav-name', ''),
            dist: mk('span', 'stt-hud-nav-dist', ''), eta: mk('span', 'stt-hud-nav-eta', ''),
            noport: mk('span', 'stt-hud-nav-noport', t('startrader.hud.nav_noport')),
            clear: mk('span', 'stt-hud-nav-clear', '')
        };
        nav.noport.hidden = true;
        nav.clear.hidden = true;
        nav.root.appendChild(mk('span', 'stt-hud-nav-tag', t('startrader.hud.nav')));
        nav.root.appendChild(nav.name);
        nav.root.appendChild(nav.noport);
        nav.root.appendChild(nav.dist);
        nav.root.appendChild(nav.eta);
        nav.root.appendChild(nav.clear);
        const flagsRoot = mk('div', 'stt-hud-flags stt-hud-panel');
        const flagEls = {};
        FLAGS.forEach((f) => {
            const s = mk('span', 'stt-hud-flag', t('startrader.hud.flag_' + (f === 'jump' ? 'jump_idle' : f)));
            s.setAttribute('data-flag', f);
            s.setAttribute('data-on', '0');
            flagEls[f] = s;
            flagsRoot.appendChild(s);
        });
        flagEls.cloak.hidden = true;
        const law = mk('div', 'stt-hud-law stt-hud-panel', '');
        law.hidden = true;
        const top = mk('div', 'stt-hud-top');
        top.appendChild(nav.root);
        const topSide = mk('div', 'stt-hud-top-side');
        topSide.appendChild(flagsRoot);
        topSide.appendChild(law);
        top.appendChild(topSide);

        const ticker = mk('div', 'stt-hud-ticker', null, { 'aria-live': 'polite', 'aria-label': t('startrader.hud.ticker') });
        const lines = [];
        for (let i = 0; i < MAX_VISIBLE; i++) {
            const l = mk('div', 'stt-hud-line', '');
            l.hidden = true;
            lines.push(l);
            ticker.appendChild(l);
        }

        const radarCanvas = mk('canvas', 'stt-hud-radar-canvas', null, { role: 'img', 'aria-label': t('startrader.hud.radar') });
        // the backing store follows the device pixel ratio (the window may move to another monitor)
        let radarDpr = 0;
        function fitRadar() {
            const dpr = Math.min(2, Number(root.devicePixelRatio) || 1);
            if (dpr === radarDpr) return;
            radarDpr = dpr;
            radarCanvas.width = Math.round(RADAR_PX * dpr);
            radarCanvas.height = Math.round(RADAR_PX * dpr);
        }
        fitRadar();
        const radarBox = mk('div', 'stt-hud-radar');
        radarBox.appendChild(radarCanvas);
        const gauges = { hull: gauge('hull'), shield: gauge('shield'), energy: gauge('energy'), fuel: gauge('fuel') };
        const speed = { root: mk('div', 'stt-hud-speed'), value: mk('span', 'stt-hud-value', '') };
        speed.root.appendChild(mk('span', 'stt-hud-label', t('startrader.hud.speed')));
        speed.root.appendChild(speed.value);
        const gaugeBox = mk('div', 'stt-hud-gauges stt-hud-panel');
        ['hull', 'shield', 'energy', 'fuel'].forEach((k) => gaugeBox.appendChild(gauges[k].root));
        gaugeBox.appendChild(speed.root);
        const weaponsBox = mk('div', 'stt-hud-weapons stt-hud-panel', null, { 'aria-label': t('startrader.hud.weapons') });
        const dash = mk('div', 'stt-hud-dash');
        dash.appendChild(radarBox);
        dash.appendChild(gaugeBox);
        dash.appendChild(weaponsBox);

        const tg = {
            root: mk('div', 'stt-hud-target stt-hud-panel'), sprite: mk('canvas', 'stt-hud-sprite'), name: mk('div', 'stt-hud-target-name', ''),
            sub: mk('div', 'stt-hud-target-sub', ''), tag: mk('div', 'stt-hud-target-tag', ''), dist: mk('div', 'stt-hud-target-dist', ''),
            hull: gauge('hull'), shield: gauge('shield'), cargo: mk('div', 'stt-hud-cargo'), bounty: mk('div', 'stt-hud-bounty', ''),
            intent: mk('div', 'stt-hud-target-intent', ''), threat: mk('div', 'stt-hud-target-threat', '')
        };
        tg.sprite.width = SPRITE_PX;
        tg.sprite.height = SPRITE_PX;
        tg.root.hidden = true;
        const tgHead = mk('div', 'stt-hud-target-head');
        tgHead.appendChild(mk('span', 'stt-hud-target-title', t('startrader.hud.target')));
        tgHead.appendChild(tg.dist);
        tg.root.appendChild(tgHead);
        tg.root.appendChild(tg.sprite);
        tg.root.appendChild(tg.name);
        tg.root.appendChild(tg.sub);
        tg.root.appendChild(tg.tag);
        tg.root.appendChild(tg.intent);
        tg.root.appendChild(tg.hull.root);
        tg.root.appendChild(tg.shield.root);
        tg.root.appendChild(tg.threat);
        tg.root.appendChild(tg.cargo);
        tg.root.appendChild(tg.bounty);

        // The call for help appears when the tank is below a quarter; it raises the same action as the G key.
        const sosBtn = mk('button', 'stt-hud-sos', null, { type: 'button', 'aria-label': t('startrader.hud.sos') });
        sosBtn.appendChild(mk('span', 'stt-hud-sos-label', t('startrader.hud.sos')));
        sosBtn.appendChild(mk('kbd', 'stt-hud-sos-key', 'G'));
        sosBtn.hidden = true;
        sosBtn.addEventListener('click', (ev) => {
            ev.preventDefault();
            if (typeof o.onAction === 'function') o.onAction('sos');
            else pressKey('KeyG', 'g');
            if (typeof sosBtn.blur === 'function') sosBtn.blur();
        }, { signal: ac.signal });

        // The centre prompts: the landing prompt (inside the landing range of a port) and the quick travel progress.
        const land = mk('div', 'stt-hud-land', '', { role: 'status' });
        land.hidden = true;
        const travel = { root: mk('div', 'stt-hud-travel stt-hud-panel'), label: mk('span', 'stt-hud-travel-label', ''), bar: bar('travel') };
        travel.root.appendChild(travel.label);
        travel.root.appendChild(travel.bar.root);
        travel.root.hidden = true;
        const prompts = mk('div', 'stt-hud-prompts');
        prompts.appendChild(travel.root);
        prompts.appendChild(land);

        [top, ticker, dash, tg.root, sosBtn, prompts].forEach((n) => root_.appendChild(n));
        const panels = [top, dash, tg.root, prompts];
        if (o.host && typeof o.host.appendChild === 'function') o.host.appendChild(root_);

        // ---- write helpers (DOM is touched only when a value changed) ------------------------------------------
        function setText(node, s) {
            if (node._v !== s) {
                node._v = s;
                node.textContent = s;
            }
        }

        function setAttr(node, name, v) {
            const k = '_a_' + name;
            if (node[k] !== v) {
                node[k] = v;
                node.setAttribute(name, v);
            }
        }

        function setHidden(node, h) {
            if (node.hidden !== h) node.hidden = h;
        }

        function setBar(b, v) {
            const c = clamp(Number.isFinite(v) ? v : 0, 0, 1);
            if (Math.abs(c - b.v) < 0.005 && !((c === 0 || c === 1) && c !== b.v)) return;
            b.v = c;
            b.fill.style.transform = 'scaleX(' + c.toFixed(3) + ')';
            setAttr(b.root, 'data-low', c < 0.25 ? '1' : '0');
        }

        function setIdle(on) {
            if (idle === on) return;
            idle = on;
            setAttr(root_, 'data-idle', on ? '1' : '0');
            panels.forEach((p) => { p.hidden = on; });
        }

        // ---- last-seen cache and queries -----------------------------------------------------------------------
        function findEnt(sim, id) {
            for (let i = 0; i < sim.ents.length; i++) if (sim.ents[i].id === id) return sim.ents[i];
            return null;
        }

        function refreshCache(sim, now) {
            for (let i = 0; i < sim.ents.length; i++) {
                const e = sim.ents[i];
                let r = cache.get(e.id);
                if (!r) {
                    r = {};
                    cache.set(e.id, r);
                }
                r.hull = e.hull;
                r.name = e.name || '';
                const h = ST.hulls && ST.hulls.get ? ST.hulls.get(e.hull) : null;
                r.radius = h && h.radius ? h.radius : 0;
                r.x = e.x;
                r.y = e.y;
                r.seen = now;
            }
            cache.forEach((r, id) => { if (now - r.seen > CACHE_MS) cache.delete(id); });
        }

        function playerStats(world, now) {
            if (statsVal && now - statsAt < STATS_MS) return statsVal;
            let s = null;
            try {
                s = ST.ships && ST.ships.stats ? ST.ships.stats(world.player.ship) : null;
            } catch (e) {
                s = null;
            }
            statsVal = s || statsVal || {};
            statsAt = now;
            return statsVal;
        }

        function hullName(id) {
            return ST.hulls && ST.hulls.nameKey ? t(ST.hulls.nameKey(id)) : '';
        }

        // ---- ticker ---------------------------------------------------------------------------------------------
        function push(text, tone, ttl, now) {
            if (!text) return;
            const tn = TONES[tone] || 'info';
            const life = Number.isFinite(ttl) && ttl > 0 ? ttl : (tn === 'alert' ? TTL_ALERT : TTL);
            for (let i = queue.length - 1; i >= 0; i--) {
                const l = queue[i];
                if (l.text === text && now - l.at <= DEDUPE_MS && l.until > now) {
                    l.count++;
                    l.at = now;
                    l.until = now + life;
                    return;
                }
            }
            queue.push({ text, tone: tn, at: now, until: now + life, count: 1 });
            while (queue.length > QUEUE_CAP) queue.shift();
        }

        function say(key, params, tone, now) {
            push(fill(key, params || {}), tone, 0, now);
        }

        function message(textOrRef, mo) {
            if (disposed) return;
            const text = res(textOrRef);
            const now = lastNow || (root.performance && root.performance.now ? root.performance.now() : 0);
            push(text, mo && mo.tone, mo && mo.ttl, now);
        }

        function renderTicker(now) {
            for (let i = queue.length - 1; i >= 0; i--) if (queue[i].until <= now) queue.splice(i, 1);
            const vis = queue.slice(-MAX_VISIBLE);
            for (let i = 0; i < MAX_VISIBLE; i++) {
                const l = lines[i];
                const m = vis[i];
                if (!m) {
                    setHidden(l, true);
                    continue;
                }
                setHidden(l, false);
                setText(l, m.count > 1 ? m.text + ' ×' + m.count : m.text);
                setAttr(l, 'data-tone', m.tone);
            }
        }

        // ---- events ---------------------------------------------------------------------------------------------
        function onEvent(ev, sim, now) {
            if (!ev || typeof ev !== 'object') return;
            const pid = sim ? sim.playerId : 1;
            switch (ev.type) {
            case 'msg':
                if (isRef(ev.text)) push(res(ev.text), ev.level, 0, now);
                break;
            case 'crime':
                if (ev.by === pid) {
                    say('startrader.hud.msg_crime', { crime: t('startrader.law.crime.' + ev.crime) }, 'alert', now);
                    lawDirty = true;
                }
                break;
            case 'kill':
                if (ev.byPlayer === true || ev.killer === pid) {
                    const rec = cache.get(ev.id);
                    let name = rec && rec.name;
                    if (!name) name = ev.name;
                    if (!name) {
                        const h = (rec && rec.hull) || ev.hull;
                        name = h ? hullName(h) : '';
                    }
                    const kn = name || t('startrader.hud.unknown');
                    if (ev.bounty > 0) say('startrader.hud.msg_kill_bounty', { name: kn, amount: { cr: ev.bounty } }, 'good', now);
                    else say('startrader.hud.msg_kill', { name: kn }, 'good', now);
                }
                break;
            // The core posts its own line for the moment of a scoop, a missile lock, the hull alarm, the police call, a stopped
            // cruise, a jump charge or its cancel and a lost shield (startrader.sim.*): the HUD adds none for those.
            case 'alarm':
                if ((ev.level === 'warn' || ev.level === 'danger') && ev.reason !== 'missile' && ev.reason !== 'hull' && ev.reason !== 'police') {
                    say('startrader.hud.msg_alarm', null, 'alert', now);
                }
                break;
            case 'cruise':
                // only the changes the core says nothing about: a cruise the player switched off or the autopilot started or ended
                if (ev.on === true ? ev.reason === 'auto' : ev.reason === 'manual' || ev.reason === 'auto') {
                    say(ev.on ? 'startrader.hud.msg_cruise_on' : 'startrader.hud.msg_cruise_off', null, 'info', now);
                }
                break;
            case 'warp':
                say(ev.speed === 4 ? 'startrader.sim.warp.on' : 'startrader.sim.warp.off', null, ev.reason === 'unsafe' ? 'warn' : 'info', now);
                break;
            default:
                break;
            }
        }

        function localChecks(sim, world, p, now) {
            const s = playerStats(world, now);
            const cap = s && s.fuel > 0 ? s.fuel : 0;
            const key = sim.g + '-' + sim.s;
            if (cap > 0 && world.player.ship.fuel / cap < 0.15 && lowFuelFor !== key) {
                lowFuelFor = key;
                say('startrader.hud.msg_low_fuel', null, 'warn', now);
            }
        }

        // ---- target panel ---------------------------------------------------------------------------------------
        function redrawSprite(e) {
            const c = tg.sprite.getContext('2d');
            if (!c) return;
            c.clearRect(0, 0, SPRITE_PX, SPRITE_PX);
            if (ST.shipArt && ST.shipArt.draw) ST.shipArt.draw(c, e.hull, 'top', e.livery || null, SPRITE_PX / 2, SPRITE_PX / 2, { rot: 0, length: 96 });
            stats.sprite++;
        }

        function watchArt() {
            if (unsub || !ST.shipArt || typeof ST.shipArt.onChange !== 'function') return;
            unsub = ST.shipArt.onChange((id) => {
                if (id === '*manifest' || id === spriteKey.split('|')[1]) spriteKey = '';
            });
        }

        function writeTarget(sim, world, p, st) {
            const e = sim.target ? findEnt(sim, sim.target) : null;
            if (!e) {
                setHidden(tg.root, true);
                spriteKey = '';
                return;
            }
            setHidden(tg.root, false);
            watchArt();
            const key = e.id + '|' + e.hull + '|' + (e.livery ? e.livery.a + e.livery.b + e.livery.glow : '');
            if (key !== spriteKey) {
                spriteKey = key;
                redrawSprite(e);
            }
            setText(tg.name, e.name || t('startrader.hud.unknown'));
            let sub = hullName(e.hull);
            if (e.faction && ST.factions && ST.factions.get) {
                let f = null;
                try {
                    f = ST.factions.get(world.seed, e.faction);
                } catch (err) {
                    f = null;
                }
                if (f && f.short) sub += ' · ' + f.short;
            }
            setText(tg.sub, sub);
            const role = ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ'].indexOf(e.role) >= 0 ? t('startrader.hud.role_' + e.role) : '';
            const stance = STANCES.indexOf(e.stance) >= 0 ? t('startrader.hud.stance_' + e.stance) : '';
            setText(tg.tag, role && stance ? role + ' · ' + stance : role || stance);
            setAttr(tg.tag, 'data-stance', e.stance || 'neutral');
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            setText(tg.dist, dist(d));
            setBar(tg.hull.bar, e.maxHp > 0 ? e.hp / e.maxHp : 0);
            setBar(tg.shield.bar, e.maxShield > 0 ? e.shield / e.maxShield : 0);
            writeIntent(sim, e, p, d);
            writeCargo(e, d, st);
            setHidden(tg.bounty, !(e.bounty > 0));
            if (e.bounty > 0) setText(tg.bounty, fill('startrader.hud.bounty', { amount: num(e.bounty) }));
        }

        // What the target is doing (its AI state), or its disabled timer with the boarding hint when the player can board it now.
        function writeIntent(sim, e, p, d) {
            const C = (ST.sim && ST.sim.C) || {};
            let line;
            if (e.disabled > 0) {
                const adrift = !!(e.flags && (e.flags.derelict || e.flags.distress));
                line = adrift ? t('startrader.hud.target_adrift') : fill('startrader.hud.target_disabled', { s: num(Math.ceil(e.disabled)) });
                const near = d <= (e.stats.radius || 0) + (p.stats.radius || 0) + (C.BOARD_GAP || 60) && Math.hypot(e.vx - p.vx, e.vy - p.vy) <= (C.BOARD_SPEED || 30);
                if (near) line += ' · ' + t('startrader.hud.target_board');
            } else {
                const s = e.ai ? e.ai.state : 'idle';
                const key = s === 'attack' || s === 'pursue' ? (e.ai.target === p.id ? 'attack' : 'fight') : s === 'flee' ? 'flee' : s === 'loot' ? 'loot' : s === 'escort' ? 'escort' : s === 'wait' ? 'wait'
                    : s === 'patrol' || s === 'scan' ? 'patrol' : (s === 'travel' || s === 'dock' || s === 'jumpout' || s === 'leave') && e.role === 'trader' ? 'trade' : 'idle';
                line = t('startrader.hud.intent_' + key);
            }
            setText(tg.intent, line);
            const sw = ST.simWeapons;
            const hasDps = sw && typeof sw.dps === 'function';
            setHidden(tg.threat, !hasDps);
            if (hasDps) setText(tg.threat, fill('startrader.hud.target_threat', { theirs: num(sw.dps(e)), yours: num(sw.dps(p)) }));
        }

        function writeCargo(e, d, st) {
            let rows;
            if (!(st.scanCargo > 0) || !(d <= st.scan)) {
                rows = [t('startrader.hud.cargo_unknown')];
            } else {
                const list = e.cargo ? Object.keys(e.cargo).filter((k) => e.cargo[k] > 0).sort((a, b) => e.cargo[b] - e.cargo[a]).slice(0, 4) : [];
                rows = list.length
                    ? list.map((id) => fill('startrader.hud.cargo_line', { qty: num(e.cargo[id]), name: ST.goods && ST.goods.nameKey ? t(ST.goods.nameKey(id)) : id }))
                    : [t('startrader.hud.cargo_empty')];
            }
            const sig = rows.join('\n');
            if (sig === cargoSig) return;
            cargoSig = sig;
            while (tg.cargo.firstChild) tg.cargo.removeChild(tg.cargo.firstChild);
            rows.forEach((r) => tg.cargo.appendChild(mk('div', 'stt-hud-cargo-line', r)));
        }

        // ---- weapons --------------------------------------------------------------------------------------------
        let weaponRows = [];

        function groupMounts(p) {
            const groups = [];
            const idx = {};
            (p.mounts || []).forEach((m) => {
                if (!m || WEAPON_SLOTS.indexOf(m.slot) < 0 || !m.item) return;
                const k = m.slot + '|' + m.item;
                if (idx[k] === undefined) {
                    idx[k] = groups.length;
                    groups.push({ key: k, slot: m.slot, item: m.item, mounts: [] });
                }
                groups[idx[k]].mounts.push(m);
            });
            return groups;
        }

        function writeWeapons(p) {
            const groups = groupMounts(p);
            const sig = groups.map((g) => g.key + 'x' + g.mounts.length).join(',');
            if (sig !== weaponSig) {
                weaponSig = sig;
                while (weaponsBox.firstChild) weaponsBox.removeChild(weaponsBox.firstChild);
                weaponRows = groups.map((g) => {
                    const row = mk('div', 'stt-hud-weapon');
                    row.setAttribute('data-slot', g.slot);
                    const name = mk('span', 'stt-hud-weapon-name', ST.equipment && ST.equipment.nameKey ? t(ST.equipment.nameKey(g.item)) : g.item);
                    const count = mk('span', 'stt-hud-weapon-count', g.mounts.length > 1 ? '×' + g.mounts.length : '');
                    const b = bar('cool');
                    const ammo = mk('span', 'stt-hud-weapon-ammo', '');
                    [name, count, b.root, ammo].forEach((n) => row.appendChild(n));
                    weaponsBox.appendChild(row);
                    return { g, row, bar: b, ammo };
                });
            }
            weaponRows.forEach((r) => {
                const it = ST.equipment && ST.equipment.get ? ST.equipment.get(r.g.item) : null;
                const w = it && it.weapon;
                let ready = 0;
                let beam = false;
                r.g.mounts.forEach((m) => {
                    if (m.beam > 0) beam = true;
                    ready += w && w.rate > 0 ? clamp(1 - (m.cool || 0) * w.rate, 0, 1) : 1;
                });
                ready /= r.g.mounts.length;
                let stock = 1;
                if (r.g.slot === 'secondary') {
                    stock = 0;
                    r.g.mounts.forEach((m) => { stock += m.ammo || 0; });
                }
                // the bar and the count come from one stock: no ammunition, no bar
                setBar(r.bar, stock > 0 ? (beam ? 1 : ready) : 0);
                setAttr(r.row, 'data-beam', beam ? '1' : '0');
                setAttr(r.row, 'data-low', w && p.energy < w.energy ? '1' : '0');
                setAttr(r.row, 'data-empty', stock > 0 ? '0' : '1');
                if (r.g.slot === 'secondary') {
                    let n = 0;
                    r.g.mounts.forEach((m) => { n += m.ammo || 0; });
                    setText(r.ammo, fill('startrader.hud.ammo', { n: num(n) }));
                }
            });
        }

        // ---- navigation and flags ---------------------------------------------------------------------------------
        function bodyName(world, id) {
            if (nameCache.has(id)) return nameCache.get(id);
            let n = '';
            try {
                const b = ST.galaxy.body(world.seed, id);
                n = b && b.name ? b.name : '';
            } catch (e) {
                n = '';
            }
            if (nameCache.size > 256) nameCache.clear();
            nameCache.set(id, n);
            return n;
        }

        function writeNav(sim, world, p) {
            const nv = sim.nav;
            if (!nv || !nv.kind) {
                setHidden(nav.noport, true);
                setText(nav.name, t('startrader.hud.nav_none'));
                setText(nav.dist, '');
                setText(nav.eta, '');
                return;
            }
            let name = '';
            let x = nv.x;
            let y = nv.y;
            if (nv.kind === 'body') {
                name = bodyName(world, nv.id) || t('startrader.hud.unknown');
                if (!Number.isFinite(x)) {
                    const sb = sim.bodies.find((b) => b.id === nv.id);
                    if (sb) {
                        x = sb.x;
                        y = sb.y;
                    }
                }
            } else {
                name = t(nv.kind === 'gate' ? 'startrader.hud.nav_gate' : (nv.kind === 'ship' ? 'startrader.hud.nav_ship' : 'startrader.hud.nav_jump'));
            }
            setText(nav.name, name);
            const sb = nv.kind === 'body' ? sim.bodies.find((b) => b.id === nv.id) : null;
            setHidden(nav.noport, !(sb && !sb.dock));
            if (!Number.isFinite(x) || !Number.isFinite(y)) {
                setText(nav.dist, '');
                setText(nav.eta, '');
                return;
            }
            const d = Math.hypot(x - p.x, y - p.y);
            setText(nav.dist, dist(d));
            const vc = d > 0 ? ((p.vx || 0) * (x - p.x) + (p.vy || 0) * (y - p.y)) / d : 0;
            let time = '--:--';
            if (vc > 1) {
                const secs = d / vc;
                if (secs <= 99 * 60) {
                    const s = Math.round(secs);
                    time = String(Math.floor(s / 60)).padStart(2, '0') + ':' + String(s % 60).padStart(2, '0');
                }
            }
            // no label without a value: the time appears once the ship closes in on the target
            setText(nav.eta, time === '--:--' ? '' : fill('startrader.hud.eta', { time }));
        }

        // JUMP flag: off (no course or jump target), blocked (a course is set but the sim's canJump refuses), ready (J starts the charge).
        // The sim's own canJump is the single source; a body too close adds the distance still to fly to clear it.
        function writeJump(sim, world) {
            let state = 'off';
            let need = 0;
            let why = null;
            jumpPrompt = null;
            if (sim.jump) {
                state = 'charging';
                // the charging jump keeps its own prompt (never the nearest body's "charging" refusal)
                jumpPrompt = jumpPromptText(sim, world, sim.jump.gate ? { kind: 'gate' } : { kind: 'jump', id: sim.jump.toS }, 'startrader.hud.jump_charging');
            } else {
                let hop = null;
                try {
                    hop = ST.course && ST.course.nextHop ? ST.course.nextHop(world) : null;
                } catch (e) {
                    hop = null;
                }
                const nv = sim.nav;
                const gate = (nv && nv.kind === 'gate') || (hop && hop.kind === 'gate');
                const has = gate || (nv && nv.kind === 'jump') || (hop && hop.kind === 'jump');
                if (has) {
                    const cj = ST.sim && ST.sim.canJump ? ST.sim.canJump(sim, world) : { ok: true };
                    // a gate jump ignores the clearance and flies to the gate when out of range (what J does); it needs the fee or a pass
                    let ok = cj.ok || (gate && cj.reason === 'near_body');
                    if (!ok && cj.reason !== 'near_body') why = cj.reason;
                    if (ok && gate && nv && nv.kind !== 'jump') {
                        try {
                            const g = ST.routes && ST.world ? ST.routes.gateOf(ST.world.galaxy(world), sim.s) : null;
                            const pl = world.player;
                            if (g && !(pl.passes && pl.passes.gate) && pl.credits < ST.routes.gateFee(world.seed, sim.g, g.toG)) {
                                ok = false;
                                why = 'gate_fee';
                            }
                        } catch (e) {
                            ok = true;
                        }
                    }
                    if (ok && !gate) {
                        why = hopReason(sim, world, nv, hop);
                        if (why) ok = false;
                    }
                    state = ok ? 'ready' : 'blocked';
                    if (state === 'blocked' && cj.reason === 'near_body') need = cj.need;
                    if (state === 'ready' && nv && (nv.kind === 'jump' || nv.kind === 'gate')) jumpPrompt = jumpPromptText(sim, world, nv);
                }
            }
            setAttr(flagEls.jump, 'data-state', state);
            // one short line in the NAV slot: the crew to take aboard first, else why J does not start (the clearance distance or the refusal)
            const C = ST.sim && ST.sim.C;
            let line = '';
            if (sim.flags && sim.flags.rescueSlow === true && !sim.end) line = fill('startrader.hud.nav_rescue_slow', { speed: C && C.RESCUE_SPEED > 0 ? C.RESCUE_SPEED : 60 });
            else if (need > 0) line = fill('startrader.hud.nav_jump_clear', { dist: dist(Math.ceil(need)) });
            else if (state === 'blocked' && why && REASON_SET[why]) line = fill('startrader.sim.reason.' + why, {});
            setHidden(nav.clear, line === '');
            setText(nav.clear, line);
        }

        // The jump reason a course hop adds to canJump: the destination is out of range or the tank is too low for a hop the lane does not allow strained.
        function hopReason(sim, world, nv, hop) {
            const toS = nv && nv.kind === 'jump' && Number.isInteger(nv.id) ? nv.id : (hop && hop.kind === 'jump' ? hop.s : null);
            if (toS === null || !ST.routes || typeof ST.routes.check !== 'function' || !ST.world || typeof ST.world.galaxy !== 'function') return null;
            try {
                const p = sim.ents && sim.ents[0];
                if (!p || !p.stats) return null;
                const c = ST.routes.check(ST.world.galaxy(world), sim.s, toS, p.stats, world.player.ship.fuel);
                if (!c || c.ok || (c.reason === 'fuel' && c.lane)) return null;
                return c.reason === 'fuel' ? 'fuel' : 'range';
            } catch (e) {
                return null;
            }
        }

        // JUMP [J] · system (the gate: the galaxy behind it), shown in the landing prompt's place.
        function jumpPromptText(sim, world, nv, key) {
            let name = '';
            try {
                if (nv.kind === 'jump') {
                    const sys = ST.galaxy && ST.galaxy.system ? ST.galaxy.system(world.seed, sim.g, nv.id) : null;
                    name = sys && sys.name ? sys.name : '';
                } else {
                    const gate = ST.routes && ST.world ? ST.routes.gateOf(ST.world.galaxy(world), sim.s) : null;
                    const gs = gate && ST.galaxy ? ST.galaxy.universe(world.seed).galaxies : null;
                    name = gs && gs[gate.toG] && gs[gate.toG].name ? gs[gate.toG].name : '';
                }
            } catch (e) {
                name = '';
            }
            return fill(key || 'startrader.hud.jump_ready', { name: name || navLabel(nv, world) });
        }

        function navLabel(nv, world) {
            if (nv.kind === 'body') return bodyName(world, nv.id) || t('startrader.hud.unknown');
            return t(nv.kind === 'gate' ? 'startrader.hud.nav_gate' : (nv.kind === 'ship' ? 'startrader.hud.nav_ship' : 'startrader.hud.nav_jump'));
        }

        // The landing prompt: LAND [L] inside the range of a port, the reason when it is blocked, and a body without a port.
        function writeLand(sim, world) {
            let info = null;
            try {
                info = ST.sim && ST.sim.landInfo ? ST.sim.landInfo(sim, world) : null;
            } catch (e) {
                info = null;
            }
            if (sim.travel || sim.jump || (jumpPrompt && !(info && info.kind === 'ready'))) {
                // a ready jump takes the landing prompt's place unless a port is in landing range
                if (jumpPrompt && !sim.travel) {
                    setHidden(land, false);
                    setAttr(land, 'data-kind', 'ready');
                    setText(land, jumpPrompt);
                } else {
                    setHidden(land, true);
                }
                return;
            }
            if (!info) {
                setHidden(land, true);
                return;
            }
            const name = bodyName(world, info.bodyId) || t('startrader.hud.unknown');
            let text;
            if (info.kind === 'ready') {
                text = fill(info.auto ? 'startrader.hud.land_auto' : 'startrader.hud.land_ready', { name });
            } else if (info.kind === 'noport') {
                text = fill('startrader.hud.land_noport', { name });
            } else {
                const why = info.deny ? res(info.deny) : fill('startrader.sim.reason.' + info.reason, {});
                text = fill('startrader.hud.land_blocked', { name, reason: why });
            }
            setHidden(land, false);
            setAttr(land, 'data-kind', info.kind);
            setText(land, text);
        }

        function writeTravel(sim, world) {
            const tv = sim.travel;
            setHidden(travel.root, !tv);
            if (!tv) return;
            const nv = sim.nav && sim.nav.kind ? sim.nav : { kind: 'body', id: tv.to };
            setText(travel.label, fill('startrader.hud.travel', { name: navLabel(nv, world) }));
            setBar(travel.bar, tv.total > 0 ? tv.t / tv.total : 0);
        }

        function writeFlags(sim, p, st) {
            const C = ST.sim && ST.sim.C;
            const full = C && C.JUMP_CHARGE > 0 ? C.JUMP_CHARGE : 3;
            const on = {
                cruise: !!sim.cruise, auto: !!sim.autopilot, mass: !!(ST.sim && ST.sim.massLocked && ST.sim.massLocked(sim)),
                jump: !!sim.jump, warp: sim.speed === 4, cloak: !!p.cloaked
            };
            FLAGS.forEach((f) => setAttr(flagEls[f], 'data-on', on[f] ? '1' : '0'));
            if (on.jump) {
                const pct = Math.round(clamp(sim.jump.charge / full, 0, 1) * 100);
                setText(flagEls.jump, fill('startrader.hud.flag_jump', { pct: String(pct) }));
            } else {
                setText(flagEls.jump, t('startrader.hud.flag_jump_idle'));
            }
            setHidden(flagEls.cloak, !(st.cloak > 0 || on.cloak));
        }

        function writeLaw(sim, world, now) {
            if (!lawDirty && now - lawAt < LAW_MS) return;
            lawDirty = false;
            lawAt = now;
            let txt = null;
            let state = '';
            try {
                const j = ST.law && ST.law.jurisdiction ? ST.law.jurisdiction(world) : null;
                const key = j && j.factionKey;
                const s = key && ST.law.status ? ST.law.status(world, key) : null;
                if (s && s.state === 'offender') txt = fill('startrader.hud.law_fine', { amount: num(s.fine) });
                else if (s && s.state === 'wanted') txt = fill('startrader.hud.law_wanted', { amount: num(s.bounty || s.fine) });
                else if (s && s.state === 'fugitive') txt = t('startrader.hud.law_fugitive');
                state = s ? s.state : '';
            } catch (e) {
                txt = null;
            }
            lawText = txt;
            setAttr(law, 'data-state', state);
            setHidden(law, txt === null);
            if (txt !== null) setText(law, txt);
        }

        // ---- main update ------------------------------------------------------------------------------------------
        let warned = false;

        function update(sim, world, frame) {
            if (disposed) return;
            try {
                run(sim, world, frame);
            } catch (e) {
                if (!warned && root.console && root.console.warn) root.console.warn('StarTrader hud update failed', e);
                warned = true;
            }
        }

        function run(sim, world, frame) {
            const f = frame || {};
            const now = Number.isFinite(f.now) ? f.now : (lastNow || 0);
            lastNow = now;
            const vk = f.viewKind || (typeof f.view === 'string' ? f.view : null) || '2d';
            if (vk !== viewKind) {
                viewKind = vk;
                setAttr(root_, 'data-view', vk);
            }
            const live = !!(sim && world && sim.ents);
            if (live) refreshCache(sim, now);
            if (f.events && f.events !== lastEvents) {
                lastEvents = f.events;
                for (let i = 0; i < f.events.length; i++) {
                    try {
                        onEvent(f.events[i], live ? sim : null, now);
                    } catch (e) {
                        if (root.console && root.console.warn) root.console.warn('StarTrader hud event failed', e);
                    }
                }
            }
            const p = live ? findEnt(sim, sim.playerId) : null;
            if (live && p) localChecks(sim, world, p, now);
            if (now - lastWrite < WRITE_MS) return;
            lastWrite = now;
            stats.writes++;
            renderTicker(now);
            if (!live || !p) {
                setIdle(true);
                return;
            }
            setIdle(false);
            const st = playerStats(world, now);
            setBar(gauges.hull.bar, p.maxHp > 0 ? p.hp / p.maxHp : 0);
            setBar(gauges.shield.bar, p.maxShield > 0 ? p.shield / p.maxShield : 0);
            setBar(gauges.energy.bar, p.maxEnergy > 0 ? p.energy / p.maxEnergy : 0);
            const fuel = world.player.ship.fuel;
            setBar(gauges.fuel.bar, st.fuel > 0 ? fuel / st.fuel : 0);
            setText(gauges.fuel.value, dec1(fuel));
            setHidden(sosBtn, !(st.fuel > 0 && fuel < st.fuel * 0.25 && !sim.end));
            setText(speed.value, num(sim.end || !(p.hp > 0) ? 0 : Math.hypot(p.vx || 0, p.vy || 0)) + ' ' + t('startrader.hud.unit_speed'));
            writeNav(sim, world, p);
            writeJump(sim, world);
            writeLand(sim, world);
            writeTravel(sim, world);
            writeFlags(sim, p, st);
            writeLaw(sim, world, now);
            writeWeapons(p);
            writeTarget(sim, world, p, st);
            if (now - lastRadar >= RADAR_MS) {
                lastRadar = now;
                fitRadar();
                const rs = ST.hudRadar ? ST.hudRadar.draw(radarCanvas, sim, p, sim.target ? findEnt(sim, sim.target) : null, viewKind) : null;
                if (rs) {
                    stats.radar++;
                    stats.plotted = rs.plotted;
                    stats.rim = rs.rim;
                }
            }
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            ac.abort();
            if (unsub) unsub();
            unsub = null;
            if (root_.parentNode) root_.parentNode.removeChild(root_);
            queue.length = 0;
            cache.clear();
            nameCache.clear();
        }

        if (o.signal) {
            if (o.signal.aborted) dispose();
            else o.signal.addEventListener('abort', dispose, { once: true, signal: ac.signal });
        }

        return {
            root: root_, update, message, dispose,
            stats() {
                return {
                    writes: stats.writes, radar: stats.radar, plotted: stats.plotted, rim: stats.rim, sprite: stats.sprite,
                    queued: queue.length, law: lawText,
                    lines: lines.filter((l) => !l.hidden).map((l) => ({ text: l._v, tone: l['_a_data-tone'] }))
                };
            }
        };
    }

    ST.hud = {
        create, refusal,
        get SHAPES() {
            return ST.hudRadar ? ST.hudRadar.SHAPES : {};
        }
    };
})(typeof window !== 'undefined' ? window : globalThis);
