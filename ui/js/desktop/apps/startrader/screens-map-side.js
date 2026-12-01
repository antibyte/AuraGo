/* StarTrader screens-map-side: the side-panel cards of the star map screen (system, body, galaxy, course line). Presentation module. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SERVICES = ['shipyard', 'outfitter', 'cantina', 'admin', 'blackMarket'];
    const SERVICE_KEY = { shipyard: 'shipyard', outfitter: 'outfitter', cantina: 'cantina', admin: 'admin', blackMarket: 'black' };

    function safe(fn, fallback) {
        try {
            return fn();
        } catch (e) {
            return fallback;
        }
    }

    function build(h) {
        const ctx = h.ctx;
        const E = h.E;
        const T = h.T;
        const F = h.F;
        const num = h.num;
        const repaints = h.repaints;
        const sideHead = h.head;
        const sideBody = h.body;
        const iconCanvas = h.iconCanvas;
        const emblemCanvas = h.emblemCanvas;
        const pips = h.pips;
        const kv = h.kv;
        const section = h.section;
        const panel = function (w, g, s) { return ST.mapModel.panel(w, g, s); };
        const tooltip = function (w, g, s) { return ST.mapModel.tooltip(w, g, s); };
        const checkLabel = function (m, here) { return ST.mapModel.checkLabel(m, here); };

        // A planet picture as a canvas element of our own: the art module may return an OffscreenCanvas or a
        // canvas that is still being painted, so the picture is copied in and copied again when art changes.
        function thumbNode(body, px) {
            if (!ctx.planetArt || !ctx.planetArt.thumb || !body || body.kind === 'station') return null;
            const ratio = Math.min(2, root.devicePixelRatio || 1);
            const size = Math.round(px * ratio);
            const c = h.el('canvas', { className: 'stt-map__thumb', attrs: { width: size, height: size }, style: { width: px + 'px', height: px + 'px' } });
            const g2 = c.getContext && c.getContext('2d');
            if (!g2) return null;
            const paint = function () {
                const src = ctx.planetArt.thumb(body, size);
                g2.clearRect(0, 0, size, size);
                if (src) g2.drawImage(src, 0, 0, size, size);
            };
            safe(paint, null);
            repaints.push(function () { safe(paint, null); });
            return c;
        }

        // In system mode a row or card selects its body like the icon on the canvas: button semantics, focusable, Enter and Space.
        function pickable(props, g, s, bodyId) {
            if (typeof g !== 'number' || typeof s !== 'number' || !bodyId || !h.selectBody || !(h.canSelect && h.canSelect())) return props;
            const go = function () { h.selectBody(g, s, bodyId); };
            props.className += ' stt-map__pick';
            props.attrs = { role: 'button', tabindex: '0' };
            props.data = { body: bodyId };
            props.on = {
                click: go,
                keydown: function (ev) {
                    if (ev.key === 'Enter' || ev.key === ' ' || ev.key === 'Spacebar') {
                        if (ev.preventDefault) ev.preventDefault();
                        go();
                    }
                }
            };
            return props;
        }

        function bodyRow(b, g, s) {
            const thumb = thumbNode(b.body, 40);
            return E('div', pickable({ className: 'stt-map__row' }, g, s, b.body.id), [
                thumb ? thumb : E('span', { className: 'stt-map__thumb stt-map__thumb--station' }),
                E('div', { className: 'stt-map__row-text' }, [E('span', { className: 'stt-map__row-name', text: b.body.name }), E('span', { className: 'stt-map__muted', text: T(b.kindKey) })]),
                b.dock ? E('span', { className: 'stt-map__tag', text: T('startrader.map.port') }) : null
            ]);
        }

        function dockBlock(entry, visited, g, s) {
            const dock = entry.dock;
            const box = E('div', pickable({ className: 'stt-map__dock' }, g, s, dock.id));
            box.appendChild(E('div', { className: 'stt-map__dock-head' }, [
                E('strong', { className: 'stt-map__dock-name', text: dock.name }),
                E('span', { className: 'stt-map__dock-line', text: F('startrader.map.dock_line', { economy: T(ST.goods.econKey(dock.economy)), government: T('startrader.gov.' + dock.government) }) })
            ]));
            box.appendChild(E('div', { className: 'stt-map__muted', text: ST.mapModel.econLabel(dock.economy, T, F) }));
            if (visited) {
                const tags = [E('span', { className: 'stt-map__tag stt-num', text: F('startrader.map.tech', { tech: dock.tech }) })];
                SERVICES.forEach(function (key) {
                    const v = dock.services[key];
                    if (v) tags.push(E('span', { className: 'stt-map__tag', text: T('startrader.map.svc_' + SERVICE_KEY[key]) }));
                });
                box.appendChild(E('div', { className: 'stt-map__tags' }, tags));
            } else {
                box.appendChild(E('div', { className: 'stt-map__muted', text: T('startrader.map.no_survey') }));
            }
            if (entry.prices) {
                const age = entry.prices.age;
                box.appendChild(E('div', { className: 'stt-map__age', text: age < 1 ? T('startrader.map.today') : F('startrader.map.age', { days: Math.floor(age) }) }));
                const table = E('div', { className: 'stt-map__prices' });
                table.appendChild(E('span', { className: 'stt-map__ph' }));
                table.appendChild(E('span', { className: 'stt-map__ph' }));
                table.appendChild(E('span', { className: 'stt-map__ph', text: T('startrader.map.buy') }));
                table.appendChild(E('span', { className: 'stt-map__ph', text: T('startrader.map.sell') }));
                entry.prices.rows.forEach(function (row) {
                    const good = ST.goods.get(row.id);
                    table.appendChild(iconCanvas(good.icon, 30, repaints));
                    table.appendChild(E('span', { className: 'stt-map__pn', text: T(ST.goods.nameKey(row.id)) }));
                    table.appendChild(E('span', { className: 'stt-map__pv stt-num', text: row.buy === null ? '-' : num(row.buy) }));
                    table.appendChild(E('span', { className: 'stt-map__pv stt-num', text: row.sell === null ? '-' : num(row.sell) }));
                });
                box.appendChild(table);
            }
            return box;
        }

        function systemCard(w, g, s) {
            const model = panel(w, g, s);
            if (!model) return false;
            const sys = model.system;
            const owner = model.owner;
            sideHead.appendChild(E('div', { className: 'stt-map__head-row' }, [
                owner ? emblemCanvas(owner, 40, repaints) : E('span', { className: 'stt-map__head-star' }),
                E('div', { className: 'stt-map__head-text' }, [
                    E('h3', { className: 'stt-map__name', text: sys.name }),
                    E('span', { className: 'stt-map__sub', text: T('startrader.star.' + sys.star.cls) + (sys.star.binary ? ' · ' + T('startrader.map.binary') : '') })
                ]),
                E('span', { className: model.visited ? 'stt-map__badge stt-is-on' : 'stt-map__badge', text: T(model.visited ? 'startrader.map.visited' : 'startrader.map.unvisited') })
            ]));
            sideBody.appendChild(E('div', { className: 'stt-map__owner', text: owner ? F('startrader.map.owner', { faction: owner.name }) : T('startrader.map.unclaimed') }));
            sideBody.appendChild(kv('startrader.map.security', pips(model.security, ST.mapMath.securityColor(model.security))));
            sideBody.appendChild(kv('startrader.map.traffic', pips(model.traffic, 'var(--stt-h-accent)')));
            if (g === w.loc.g) {
                const tm = tooltip(w, g, s);
                const here = s === w.loc.s;
                if (!here && tm.dist !== null) {
                    sideBody.appendChild(E('div', { className: 'stt-map__jump stt-num', text: F('startrader.map.tip_line', { dist: num(tm.dist, 1), days: num(tm.days, 2), fuel: num(tm.fuel || 0, 2) }) }));
                }
                const key = checkLabel(tm, here);
                if (key) sideBody.appendChild(E('div', { className: 'stt-map__state', data: { state: here || (tm.check && tm.check.ok) ? 'ok' : 'bad' }, text: T(key) }));
            }
            if (model.poi) {
                if (model.poi.debris) sideBody.appendChild(E('div', { className: 'stt-map__muted', text: T('startrader.map.poi_debris') }));
                if (model.poi.storm) sideBody.appendChild(E('div', { className: 'stt-map__muted', text: T('startrader.map.poi_storm') }));
            }
            if (model.gate) {
                const lines = [E('strong', { text: F('startrader.map.gate_to', { galaxy: model.gate.toName }) })];
                lines.push(E('span', { text: model.gate.fee === null ? T('startrader.map.gate_pass') : F('startrader.map.gate_fee', { fee: ctx.fmt.credits(model.gate.fee) }) }));
                sideBody.appendChild(E('div', { className: 'stt-map__gate' }, lines));
            }
            sideBody.appendChild(section('startrader.map.bodies'));
            model.bodies.forEach(function (b) {
                const row = safe(function () { return bodyRow(b, g, s); }, null);
                if (row) sideBody.appendChild(row);
            });
            if (model.docks.length) {
                sideBody.appendChild(section('startrader.map.ports'));
                model.docks.forEach(function (d) {
                    const blk = safe(function () { return dockBlock(d, model.visited, g, s); }, null);
                    if (blk) sideBody.appendChild(blk);
                });
            }
            if (g !== w.loc.g) sideBody.appendChild(E('div', { className: 'stt-map__note', text: T('startrader.map.other_galaxy') }));
            return true;
        }

        // From flight: how far the ship is from the body, and about how long the autopilot needs (cruise counts past its start range).
        function shipLines(bodyId) {
            const sim = h.sim ? h.sim() : null;
            const p = sim && Array.isArray(sim.ents) ? sim.ents[0] : null;
            const b = sim && Array.isArray(sim.bodies) ? sim.bodies.find(function (e) { return e.id === bodyId; }) : null;
            if (!p || !b || !p.stats || !(p.stats.speed > 0)) return;
            const d = Math.hypot(b.x - p.x, b.y - p.y);
            sideBody.appendChild(kv('startrader.map.ship_dist', F('startrader.map.dist_value', { dist: num(Math.round(d)) })));
            const mult = ST.sim && ST.sim.C && ST.sim.C.CRUISE_MULT > 1 && d > 2500 + 12 * p.stats.speed ? ST.sim.C.CRUISE_MULT : 1;
            const secs = Math.round(d / (p.stats.speed * mult));
            if (secs > 0 && secs <= 99 * 60) {
                const time = String(Math.floor(secs / 60)).padStart(2, '0') + ':' + String(secs % 60).padStart(2, '0');
                sideBody.appendChild(kv('startrader.map.ship_eta', time));
            }
        }

        // The name of the navigation point the ship flies to (a body, a jump point or the gate), or null.
        function navName(w) {
            const sim = h.sim ? h.sim() : null;
            const nv = sim && sim.nav;
            if (!nv || !nv.kind) return null;
            if (nv.kind === 'gate') return T('startrader.hud.nav_gate');
            if (nv.kind === 'ship') return T('startrader.hud.nav_ship');
            if (nv.kind === 'jump') {
                const sys = safe(function () { return ST.galaxy.system(w.seed, w.loc.g, nv.id); }, null);
                return sys && sys.name ? sys.name : T('startrader.hud.nav_jump');
            }
            const body = safe(function () { return ST.galaxy.body(w.seed, nv.id); }, null);
            return body && body.name ? body.name : null;
        }

        function bodyCard(w, pick) {
            const body = ST.galaxy.body(w.seed, pick.bodyId);
            if (!body) return false;
            const thumb = safe(function () { return thumbNode(body, 56); }, null);
            sideHead.appendChild(E('div', { className: 'stt-map__head-row' }, [
                thumb || E('span', { className: 'stt-map__thumb stt-map__thumb--station' }),
                E('div', { className: 'stt-map__head-text' }, [E('h3', { className: 'stt-map__name', text: body.name }), E('span', { className: 'stt-map__sub', text: T('startrader.body.' + body.kind) })])
            ]));
            sideBody.appendChild(kv('startrader.map.radius', F('startrader.map.radius_value', { radius: num(Math.round(body.radius)) })));
            shipLines(pick.bodyId);
            if (body.dock) {
                const model = panel(w, pick.g, ST.galaxy.parseId(body.id).s);
                const entry = model && model.docks.find(function (d) { return d.dock.id === body.dock.id; });
                if (entry) sideBody.appendChild(dockBlock(entry, model.visited));
            }
            return true;
        }

        function galaxyCard(w, g) {
            const stub = ST.galaxy.stub(w.seed, g);
            if (!stub) return false;
            const known = !!(w.known && w.known[g]);
            sideHead.appendChild(E('div', { className: 'stt-map__head-row' }, [
                E('span', { className: 'stt-map__head-star', style: { 'background-color': stub.palette.a } }),
                E('div', { className: 'stt-map__head-text' }, [E('h3', { className: 'stt-map__name', text: stub.name }), E('span', { className: 'stt-map__sub', text: T('startrader.galaxy.shape.' + stub.shape) })]),
                E('span', { className: known ? 'stt-map__badge stt-is-on' : 'stt-map__badge', text: T(known ? 'startrader.map.visited' : 'startrader.map.unvisited') })
            ]));
            if (typeof stub.size === 'number') sideBody.appendChild(kv('startrader.map.g_systems', num(stub.size)));
            if (g === w.loc.g) {
                sideBody.appendChild(E('div', { className: 'stt-map__state', data: { state: 'ok' }, text: T('startrader.map.home_galaxy') }));
            } else {
                const path = ST.course.galaxyPath(ST.galaxy.universe(w.seed), w.loc.g, g);
                sideBody.appendChild(kv('startrader.map.hops', path ? String(path.length - 1) : '-'));
                const gp = ST.course.gatePlan(w, w.loc.g, w.loc.s, g);
                if (gp) {
                    const sys = ST.galaxy.system(w.seed, w.loc.g, gp.gate.s);
                    const next = ST.galaxy.stub(w.seed, gp.gate.toG);
                    sideBody.appendChild(kv('startrader.map.gate_jumps', String(gp.jumps)));
                    sideBody.appendChild(E('div', { className: 'stt-map__gate' }, [E('span', { text: F('startrader.map.gate_hint', { system: sys ? sys.name : '', galaxy: next ? next.name : '' }) })]));
                } else {
                    sideBody.appendChild(E('div', { className: 'stt-map__note', text: T('startrader.map.no_route') }));
                }
            }
            const links = Array.isArray(stub.links) ? stub.links : [];
            if (links.length) {
                sideBody.appendChild(section('startrader.map.g_links'));
                links.forEach(function (j) {
                    const other = ST.galaxy.stub(w.seed, j);
                    if (!other) return;
                    sideBody.appendChild(E('div', { className: 'stt-map__row' }, [
                        E('span', { className: 'stt-map__head-star', style: { 'background-color': other.palette.a } }),
                        E('div', { className: 'stt-map__row-text' }, [E('span', { className: 'stt-map__row-name', text: other.name }), E('span', { className: 'stt-map__muted', text: T('startrader.galaxy.shape.' + other.shape) })])
                    ]));
                });
            }
            return true;
        }

        function courseLine(w) {
            const c = ST.course.get(w);
            if (!c) {
                const nn = navName(w);
                if (nn) return E('div', { className: 'stt-map__course', text: F('startrader.map.nav_line', { name: nn }) });
                return E('div', { className: 'stt-map__course stt-is-none', text: T('startrader.map.no_course') });
            }
            let text;
            if (c.toG !== null && c.toG !== undefined) {
                const stub = ST.galaxy.stub(w.seed, c.toG);
                const n = ST.course.counts(w) || { hops: 0, jumps: 0 };
                text = F('startrader.map.course_gate', { galaxy: stub ? stub.name : '', hops: n.hops, jumps: n.jumps });
            } else {
                const dest = ST.galaxy.system(w.seed, c.g, c.path[c.path.length - 1]);
                const n = ST.course.counts(w) || { jumps: 0 };
                text = F('startrader.map.course_line', { name: dest ? dest.name : '', jumps: n.jumps });
            }
            // what the rest of the course asks of this ship: a hop out of its range, or more fuel than the tanks hold
            const out = ST.course.outlook ? ST.course.outlook(w) : null;
            const warn = out && out.blocked ? 'startrader.map.course_range' : (out && out.short ? 'startrader.map.route_fuel' : null);
            return E('div', { className: 'stt-map__course' }, [text, warn ? E('div', { className: 'stt-map__warn', text: T(warn) }) : null]);
        }

        // The cards of a gate and of a ship picked on the canvas.
        function gateCard(w, g, s) {
            const galaxy = ST.galaxy.galaxy(w.seed, g);
            const info = galaxy ? ST.routes.gateOf(galaxy, s) : null;
            if (!info) return false;
            const stub = ST.galaxy.stub(w.seed, info.toG);
            sideHead.appendChild(E('h3', { className: 'stt-map__name', text: F('startrader.map.gate_to', { galaxy: stub ? stub.name : '' }) }));
            sideBody.appendChild(E('div', { className: 'stt-map__gate' }, [E('span', { text: T('startrader.map.gate_note') })]));
            return true;
        }

        function shipCard(entId) {
            const sim = h.sim ? h.sim() : null;
            const ent = sim && ST.sim ? safe(function () { return ST.sim.ent(sim, entId); }, null) : null;
            if (!ent) return false;
            sideHead.appendChild(E('h3', { className: 'stt-map__name', text: ent.name || '' }));
            sideBody.appendChild(E('div', { className: 'stt-map__sub', text: T('startrader.stance.' + (ent.stance || 'neutral')) }));
            return true;
        }

        // The reason a refused quick travel gives, said the way the P key says it.
        function travelRefusal(r) {
            const ref = ST.hud && ST.hud.refusal ? safe(function () { return ST.hud.refusal('travel', r); }, null) : null;
            const use = ref || { key: 'startrader.reason.generic', params: {} };
            refused();
            h.toast(F(use.key, use.params || {}), 'warn');
        }

        function refused() {
            safe(function () { if (ctx.sfx && typeof ctx.sfx.play === 'function') ctx.sfx.play('error'); }, null);
        }

        // Fly there: the body becomes the navigation point and quick travel starts at once (the P action). A refusal is shown;
        // where P would fall back to the autopilot, so does this.
        function flyThere(bodyId) {
            const busy = h.sim();
            if (busy && busy.travel) {
                travelRefusal({ ok: false, reason: 'busy' });
                return Promise.resolve(false);
            }
            return h.setNav(bodyId, true).then(function (ok) {
                const w = h.world();
                const sim = h.sim();
                if (!ok || !w || !sim || !ST.sim || typeof ST.sim.quickTravel !== 'function' || sim.travel) {
                    if (!ok) refused();
                    return false;
                }
                const r = safe(function () { return ST.sim.quickTravel(sim, w); }, { ok: false, reason: 'generic', fallback: false });
                if (r && r.ok) {
                    h.close();
                    return true;
                }
                if (r && r.fallback) {
                    if (!r.silent) h.toast(T('startrader.sim.travel.fallback'), 'warn');
                    safe(function () { return ST.sim.setAutopilot(sim, true); }, null);
                    h.close();
                    return true;
                }
                travelRefusal(r);
                return false;
            });
        }

        return { gateCard: gateCard, shipCard: shipCard, flyThere: flyThere, dockBlock: dockBlock, systemCard: systemCard, bodyCard: bodyCard, galaxyCard: galaxyCard, courseLine: courseLine };
    }

    ST.mapSide = { build: build };
})(typeof window !== 'undefined' ? window : globalThis);
