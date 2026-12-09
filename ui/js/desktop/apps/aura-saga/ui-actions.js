/* AuraSaga ui-actions: chips, compass, verb bar, inventory and talk topics. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const PULSE_MS = 600;
    const WHY_MS = 4000;
    const TOPIC_MAX = 9;
    const PULSE_PARTS = {
        target: ['chips'], unknown: ['chips'], chips: ['chips'], full: ['chips'],
        closed: ['compass'], exit: ['compass'], compass: ['compass'],
        cost: ['verbs'], verbs: ['verbs'],
        hint: ['chips', 'compass'], all: ['chips', 'compass', 'verbs']
    };

    function setClass(node, cls, on) {
        if (on) node.classList.add(cls);
        else node.classList.remove(cls);
    }

    function samePick(a, b) {
        return a.kind === b.kind && a.id === b.id;
    }

    // parent is an element, or { chips, rail } with one mount point for the chip row and one for the rail parts.
    function create(parent, session, cb) {
        const kit = SG.kit;
        const T = session.T;
        const handlers = cb || {};
        const chipsMount = parent && parent.chips ? parent.chips : parent;
        const railMount = parent && parent.rail ? parent.rail : parent;

        const chipsEl = kit.el('div', 'sg-chips');
        const whyEl = kit.el('span', 'sg-chips-why');
        kit.attr(whyEl, 'role', 'status');
        kit.attr(whyEl, 'hidden', true);
        const compass = kit.el('nav', 'sg-compass');
        kit.attr(compass, 'aria-label', T.p('a11y.compass'));
        const lookBtn = kit.el('button', 'sg-compass-look');
        kit.attr(lookBtn, 'type', 'button');
        kit.attr(lookBtn, 'hidden', true);
        const extra = kit.el('div', 'sg-exit-extra');
        const verbsEl = kit.el('div', 'sg-verbs');
        const storyEl = kit.el('div', 'sg-verbs-story');
        const inv = kit.el('div', 'sg-inv');
        kit.attr(inv, 'role', 'group');
        kit.attr(inv, 'aria-label', T.p('area.carried'));
        chipsMount.appendChild(chipsEl);
        chipsEl.appendChild(whyEl);
        railMount.appendChild(compass);
        railMount.appendChild(verbsEl);
        railMount.appendChild(storyEl);
        railMount.appendChild(inv);

        const parts = { chips: chipsEl, compass: compass, verbs: verbsEl, story: storyEl, inv: inv };
        const maps = { chips: new Map(), compass: new Map(), verbs: new Map(), story: new Map(), inv: new Map() };
        const offs = [];
        const timers = [];
        let set = null;
        let ctx = null;
        let mode = 'explore';
        let pending = null;
        let hinted = null;
        let focused = null;
        let whyCancel = null;
        let disposed = false;

        // ---- small helpers ----------------------------------------------------------------------

        function recOf(partName, node) {
            const b = node && typeof node.closest === 'function' ? node.closest('button') : null;
            if (!b || !parts[partName].contains(b)) return null;
            const rec = maps[partName].get(b);
            return rec ? { node: b, rec: rec } : null;
        }

        function button(partName, host, cls, text, rec) {
            const b = kit.el('button', cls, text);
            kit.attr(b, 'type', 'button');
            host.appendChild(b);
            maps[partName].set(b, rec);
            return b;
        }

        function off(b, on, why) {
            kit.attr(b, 'aria-disabled', on ? 'true' : null);
            kit.attr(b, 'data-sg-why', on && why ? why : null);
        }

        function resetPart(partName) {
            maps[partName] = new Map();
            kit.clear(parts[partName]);
            if (partName === 'chips') chipsEl.appendChild(whyEl);
        }

        function showWhy(text) {
            if (whyCancel) whyCancel();
            whyCancel = null;
            if (!text) {
                kit.attr(whyEl, 'hidden', true);
                whyEl.textContent = '';
                return;
            }
            whyEl.textContent = text;
            kit.attr(whyEl, 'hidden', false);
            whyCancel = kit.clock.after(WHY_MS, function () {
                whyCancel = null;
                kit.attr(whyEl, 'hidden', true);
                whyEl.textContent = '';
            });
        }

        function ctxOf() {
            return ctx || (set ? set.ctx : null) || undefined;
        }

        function pend(verb, picks) {
            return SG.offers.pend(set, verb, picks, ctxOf());
        }

        // ---- building ---------------------------------------------------------------------------

        function entityButton(partName, host, entity, cls) {
            const b = button(partName, host, cls, null, { kind: 'entity', entity: entity });
            kit.attr(b, 'data-sg-kind', entity.kind);
            kit.attr(b, 'data-sg-id', entity.id);
            b.appendChild(kit.el('span', 'sg-chip-name', entity.name));
            if (entity.primary && entity.primary.enabled === false) off(b, true, entity.primary.why);
            return b;
        }

        function group(name, label) {
            const g = kit.el('div', 'sg-chip-group');
            kit.attr(g, 'data-sg-group', name);
            kit.attr(g, 'role', 'group');
            kit.attr(g, 'aria-label', label);
            chipsEl.insertBefore(g, whyEl);
            return g;
        }

        function offerButton(partName, host, cls, offer, num) {
            const b = button(partName, host, cls, null, { kind: 'offer', offer: offer });
            if (num) {
                kit.attr(b, 'data-sg-num', num);
                b.appendChild(kit.el('span', 'sg-chip-num', num));
            }
            kit.attr(b, 'data-sg-id', offer.id);
            b.appendChild(kit.el('span', 'sg-chip-name', offer.label));
            const note = offer.enabled === false ? offer.whyText : offer.costText;
            if (note) b.appendChild(kit.el('span', 'sg-chip-cost', note));
            if (offer.enabled === false) off(b, true, offer.why);
            return b;
        }

        function buildChips() {
            resetPart('chips');
            if (mode === 'talk') {
                const g = group('topics', T.p('area.actions'));
                (set.topics || []).slice(0, TOPIC_MAX).forEach(function (o, i) {
                    const b = offerButton('chips', g, 'sg-chip', o, i + 1);
                    kit.attr(b, 'data-sg-kind', 'topic');
                });
                if (set.leave) {
                    const b = offerButton('chips', g, 'sg-chip sg-chip--leave', set.leave, 0);
                    kit.attr(b, 'data-sg-kind', 'leave');
                }
                return;
            }
            if (mode !== 'explore') return;
            if (set.things.length) {
                const g = group('things', T.p('area.here'));
                set.things.forEach(function (e) { entityButton('chips', g, e, 'sg-chip'); });
            }
            if (set.people.length) {
                const g = group('people', T.p('area.people'));
                set.people.forEach(function (e) { entityButton('chips', g, e, 'sg-chip'); });
            }
        }

        function buildInv() {
            resetPart('inv');
            set.items.forEach(function (e) { entityButton('inv', inv, e, 'sg-chip sg-chip--item'); });
        }

        function buildCompass() {
            resetPart('compass');
            kit.clear(extra);
            const lookOffer = set.look;
            maps.compass.set(lookBtn, { kind: 'offer', offer: lookOffer });
            lookBtn.textContent = T.p('verb.look_around');
            kit.attr(lookBtn, 'hidden', !lookOffer);
            set.exits.forEach(function (o) {
                const host = o.custom ? extra : compass;
                const b = button('compass', host, o.custom ? 'sg-exit sg-exit--custom' : 'sg-exit', null, { kind: 'offer', offer: o });
                kit.attr(b, 'data-sg-dir', o.dir);
                if (!o.custom) b.appendChild(kit.el('span', 'sg-exit-dir', T.p('dir_short.' + o.dir)));
                const toText = o.custom ? o.label : o.toName;
                const longest = String(toText || '').split(/\s+/).reduce(function (m, w) { return Math.max(m, Array.from(w).length); }, 0);
                b.appendChild(kit.el('span', 'sg-exit-to' + (longest >= 13 ? ' sg-exit-to--longer' : longest >= 10 ? ' sg-exit-to--long' : ''), toText));
                const note = o.enabled === false ? o.whyText : o.costText;
                b.appendChild(kit.el('span', 'sg-exit-cost', note));
                if (o.enabled === false) off(b, true, o.why);
            });
            compass.appendChild(lookBtn);
            compass.appendChild(extra);
            maps.compass.set(lookBtn, { kind: 'offer', offer: lookOffer });
        }

        function buildVerbs() {
            resetPart('verbs');
            resetPart('story');
            set.verbs.forEach(function (v) {
                const b = button('verbs', verbsEl, 'sg-verb', v.label, { kind: 'verb', verb: v });
                kit.attr(b, 'data-sg-verb', v.verb);
            });
            set.storyVerbs.forEach(function (o) {
                const b = button('story', storyEl, 'sg-verb sg-verb--story', o.label, { kind: 'offer', offer: o });
                kit.attr(b, 'data-sg-verb', o.verb);
                const note = o.enabled === false ? o.whyText : o.costText;
                b.appendChild(kit.el('span', 'sg-verb-cost', note));
                if (o.enabled === false) off(b, true, o.why);
            });
        }

        // ---- states -----------------------------------------------------------------------------

        function verbDim(rec) {
            if (mode !== 'explore' || !rec.verb.any) return true;
            return !!hinted && !hinted.verbs.some(function (o) { return o.verb === rec.verb.verb; });
        }

        function paint() {
            const rest = mode !== 'explore';
            maps.verbs.forEach(function (rec, b) {
                const on = !!pending && pending.verb === rec.verb.verb;
                setClass(b, 'sg-verb--pending', on);
                setClass(b, 'sg-verb--dim', verbDim(rec));
                kit.attr(b, 'aria-pressed', on ? 'true' : 'false');
                kit.attr(b, 'aria-disabled', rest ? 'true' : null);
            });
            ['story', 'compass', 'inv'].forEach(function (partName) {
                maps[partName].forEach(function (rec, b) {
                    const closed = rec.offer ? rec.offer.enabled === false : (rec.entity && rec.entity.primary && rec.entity.primary.enabled === false);
                    kit.attr(b, 'aria-disabled', rest || closed ? 'true' : null);
                });
            });
            kit.attr(lookBtn, 'aria-disabled', rest || (set && set.look && set.look.enabled === false) ? 'true' : null);
            const picks = pending ? pending.picks : [];
            [maps.chips, maps.inv].forEach(function (map) {
                map.forEach(function (rec, b) {
                    if (rec.kind !== 'entity') return;
                    const e = rec.entity;
                    const picked = picks.some(function (p) { return samePick(p, e); });
                    const lit = !!pending && (picked || pending.next.some(function (n) { return samePick(n, e); }));
                    setClass(b, 'sg-chip--lit', lit);
                    setClass(b, 'sg-chip--dim', !!pending && !lit);
                    kit.attr(b, 'aria-pressed', pending ? (picked ? 'true' : 'false') : null);
                });
            });
        }

        function announcePending(res) {
            if (typeof handlers.pend === 'function') handlers.pend(pending ? pending.verb : null, res || null);
        }

        function cancel() {
            if (!pending) return false;
            pending = null;
            paint();
            announcePending(null);
            return true;
        }

        function pickEntity(entity) {
            if (typeof handlers.pick === 'function') handlers.pick(entity);
            showWhy('');
            if (!pending) {
                const o = SG.offers.primary(entity);
                if (!o) return;
                if (o.enabled === false) {
                    showWhy(o.whyText);
                    return;
                }
                run(o);
                return;
            }
            const was = pending.picks;
            const next = was.some(function (p) { return samePick(p, entity); })
                ? was.filter(function (p) { return !samePick(p, entity); })
                : was.concat([{ kind: entity.kind, id: entity.id }]);
            const res = pend(pending.verb, next);
            if (res.done) {
                pending = null;
                paint();
                announcePending(null);
                run(res.done);
                return;
            }
            pending.picks = res.picks;
            pending.next = res.next;
            if (res.blocked) {
                showWhy(res.blocked.whyText);
                if (typeof handlers.blocked === 'function') handlers.blocked(res.blocked);
            }
            paint();
            announcePending(res);
        }

        function toggleVerb(v) {
            showWhy('');
            if (pending && pending.verb === v.verb) {
                cancel();
                return;
            }
            const res = pend(v.verb, []);
            pending = { verb: v.verb, picks: [], next: res.next };
            paint();
            announcePending(res);
        }

        function run(offer) {
            if (typeof handlers.run === 'function') handlers.run(offer);
        }

        function runOffer(o) {
            if (o.enabled === false) {
                showWhy(o.whyText);
                return;
            }
            showWhy('');
            if (pending) {
                pending = null;
                paint();
                announcePending(null);
            }
            run(o);
        }

        function onClick(partName) {
            return function (ev) {
                if (disposed || mode === 'ended' || mode === 'beat') return;
                const hit = recOf(partName, ev.target);
                if (!hit) return;
                const rec = hit.rec;
                if (rec.kind === 'entity') {
                    if (mode === 'explore') pickEntity(rec.entity);
                } else if (rec.kind === 'verb') {
                    if (mode === 'explore') toggleVerb(rec.verb);
                } else if (rec.offer && (mode === 'explore' || partName === 'chips')) {
                    runOffer(rec.offer);
                }
            };
        }

        function onHint(partName) {
            return function (ev) {
                const hit = recOf(partName, ev.target);
                if (hit && hit.rec.kind === 'entity') api.hint(hit.rec.entity);
            };
        }

        // ---- focus ------------------------------------------------------------------------------

        function keyOf(b) {
            return ['data-sg-kind', 'data-sg-id', 'data-sg-verb', 'data-sg-dir'].map(function (n) { return b.getAttribute(n) || ''; }).join('|');
        }

        function restoreFocus(was) {
            if (!was) return;
            const host = parts[was.part];
            const all = host.querySelectorAll('button');
            let hit = null;
            for (let i = 0; i < all.length && !hit; i += 1) if (keyOf(all[i]) === was.key) hit = all[i];
            if (!hit && was.part === 'compass') hit = lookBtn;
            if (!hit) hit = all[0] || null;
            if (hit) hit.focus();
            else api.focusFirst();
        }

        // ---- public -----------------------------------------------------------------------------

        const api = {
            el: chipsEl,
            parts: parts,
            render: function (offerSet, pendState) {
                if (disposed || !offerSet) return;
                const was = focused;
                set = offerSet;
                mode = offerSet.mode;
                if (pendState && pendState.ctx) ctx = pendState.ctx;
                if (pendState && pendState.verb) pending = { verb: pendState.verb, picks: pendState.picks || [], next: [] };
                hinted = null;
                buildChips();
                if (mode === 'explore') {
                    buildCompass();
                    buildVerbs();
                    buildInv();
                    if (pending) {
                        const res = pend(pending.verb, pending.picks);
                        pending.picks = res.picks;
                        pending.next = res.next;
                    }
                } else {
                    pending = null;
                }
                paint();
                restoreFocus(was);
            },
            pulse: function (kind, ids) {
                const names = PULSE_PARTS[kind] || PULSE_PARTS.all;
                const want = Array.isArray(ids) && ids.length ? ids : null;
                names.forEach(function (partName) {
                    maps[partName].forEach(function (rec, b) {
                        if (want && want.indexOf(b.getAttribute('data-sg-id') || b.getAttribute('data-sg-dir')) < 0) return;
                        b.classList.add('sg-pulse');
                        timers.push(kit.clock.after(PULSE_MS, function () { b.classList.remove('sg-pulse'); }));
                    });
                });
                if (kind === 'target' || kind === 'unknown') maps.inv.forEach(function (rec, b) {
                    b.classList.add('sg-pulse');
                    timers.push(kit.clock.after(PULSE_MS, function () { b.classList.remove('sg-pulse'); }));
                });
            },
            // Verbs and targets light each other: an entity dims the verbs that do not apply to it.
            hint: function (entity) {
                hinted = entity || null;
                paint();
            },
            focusFirst: function () {
                const order = ['chips', 'compass', 'verbs', 'story', 'inv'];
                for (let i = 0; i < order.length; i += 1) {
                    const b = parts[order[i]].querySelector('button');
                    if (b) {
                        b.focus();
                        return true;
                    }
                }
                return false;
            },
            cancel: cancel,
            pending: function () { return pending ? pending.verb : null; },
            names: function () {
                if (!set) return [];
                return [].concat(set.things, set.people, set.items).map(function (e) { return e.name; })
                    .concat((set.topics || []).map(function (o) { return o.label; }));
            },
            dispose: function () {
                if (disposed) return;
                disposed = true;
                offs.forEach(function (o) { o(); });
                timers.forEach(function (t) { t(); });
                if (whyCancel) whyCancel();
                [chipsEl, compass, verbsEl, storyEl, inv].forEach(function (n) { if (n.parentNode) n.parentNode.removeChild(n); });
            }
        };

        Object.keys(parts).forEach(function (partName) {
            const host = parts[partName];
            offs.push(kit.on(host, 'click', onClick(partName), session.signal));
            offs.push(kit.on(host, 'focusin', function (ev) {
                const b = ev.target && typeof ev.target.closest === 'function' ? ev.target.closest('button') : null;
                focused = b && host.contains(b) ? { part: partName, key: b === lookBtn ? '|||' : keyOf(b) } : null;
                onHint(partName)(ev);
            }, session.signal));
            offs.push(kit.on(host, 'focusout', function () { focused = null; }, session.signal));
            offs.push(kit.on(host, 'pointerover', onHint(partName), session.signal));
            offs.push(kit.on(host, 'pointerout', function () { if (hinted) api.hint(null); }, session.signal));
        });
        return api;
    }

    SG.uiActions = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
