/* AuraSaga offers: command list to grouped offers with labels, sentences, cost text, disabled reasons and default actions. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function hasOwn(obj, key) {
        return obj !== null && typeof obj === 'object' && Object.prototype.hasOwnProperty.call(obj, key);
    }

    function meterOf(pack, id) {
        return hasOwn(pack.story.meters, id) ? pack.story.meters[id] : null;
    }

    function isHidden(pack, id) {
        const def = meterOf(pack, id);
        return !!def && def.hud === 'hidden';
    }

    function slotOf(pack, id) {
        return hasOwn(pack.story.slots, id) ? pack.story.slots[id] : null;
    }

    // The first meter of the cost that the state cannot pay, or null.
    function lacking(pack, state, cost) {
        const ids = cost && typeof cost === 'object' ? Object.keys(cost) : [];
        for (let i = 0; i < ids.length; i += 1) {
            const def = meterOf(pack, ids[i]);
            if (!def) return ids[i];
            const have = state && state.meters && typeof state.meters[ids[i]] === 'number' ? state.meters[ids[i]] : def.start;
            if (have - cost[ids[i]] < def.min) return ids[i];
        }
        return null;
    }

    function why(pack, state, command) {
        if (!command || typeof command.id !== 'string') return null;
        const parts = SG.sentence.split(command.id);
        if (parts.verb === 'slot' && parts.op === 'put') {
            const slot = slotOf(pack, parts.slot);
            const used = state && state.slots && Array.isArray(state.slots[parts.slot]) ? state.slots[parts.slot].length : 0;
            if (slot && used >= slot.cap) return 'full';
        }
        if (parts.verb === 'go' && typeof command.to === 'string' && !SG.world.isOpen(pack, state, command.to)) return 'closed';
        if (command.cost && lacking(pack, state, command.cost) !== null) return 'cost';
        return command.enabled === false ? 'closed' : null;
    }

    function costText(ctx, cost) {
        if (!ctx || !cost || typeof cost !== 'object') return '';
        const out = [];
        let hidden = false;
        Object.keys(cost).forEach(function (id) {
            const n = cost[id];
            if (typeof n !== 'number' || !(n > 0)) return;
            if (isHidden(ctx.pack, id)) {
                hidden = true;
                return;
            }
            out.push(SG.words.ui(ctx.lang, ctx.pack, 'hud.cost', { meter: SG.words.name(ctx.lang, ctx.pack, 'meter', id), n: n }));
        });
        if (hidden) out.push(SG.words.ui(ctx.lang, ctx.pack, 'hud.cost_hidden'));
        return out.join(', ');
    }

    function whyText(ctx, command, reason) {
        if (reason === 'closed') return SG.words.ui(ctx.lang, ctx.pack, 'why.closed');
        if (reason === 'full') {
            const parts = SG.sentence.split(command.id);
            return SG.words.ui(ctx.lang, ctx.pack, 'why.full', { slot: SG.words.name(ctx.lang, ctx.pack, 'slot', parts.slot) });
        }
        if (reason === 'cost') {
            const id = lacking(ctx.pack, ctx.state, command.cost);
            if (id === null || isHidden(ctx.pack, id)) return SG.words.ui(ctx.lang, ctx.pack, 'refuse.cost');
            return SG.words.ui(ctx.lang, ctx.pack, 'why.cost', { meter: SG.words.name(ctx.lang, ctx.pack, 'meter', id) });
        }
        return '';
    }

    function makeOffer(ctx, cmd) {
        const reason = cmd.enabled === false ? why(ctx.pack, ctx.state, cmd) || 'closed' : null;
        const cost = cmd.cost && Object.keys(cmd.cost).length ? SG.util.clone(cmd.cost) : null;
        return {
            id: cmd.id,
            verb: cmd.verb,
            label: SG.sentence.labelOf(ctx, cmd),
            sentence: SG.sentence.build(ctx, cmd),
            cost: cost,
            costText: costText(ctx, cost),
            enabled: cmd.enabled !== false,
            why: reason,
            whyText: reason ? whyText(ctx, cmd, reason) : ''
        };
    }

    function verbOffers(ctx, commands) {
        const story = ctx.pack.story.verbs;
        const out = [];
        SG.BASE_VERBS.forEach(function (v) {
            out.push({ verb: v, label: SG.words.ui(ctx.lang, ctx.pack, 'verb.' + v), any: false, needs: v === 'give' ? 'item' : 'target' });
        });
        Object.keys(story).forEach(function (v) {
            if (story[v].target === 'none') return;
            out.push({ verb: v, label: SG.words.name(ctx.lang, ctx.pack, 'verb', v), any: false, needs: 'target' });
        });
        out.forEach(function (o) {
            o.any = commands.some(function (c) { return c.verb === o.verb && (typeof c.target === 'string'); });
        });
        return out;
    }

    function entityOf(ctx, commands, offerOf, kind, id) {
        const verbs = [];
        commands.forEach(function (c) {
            if ((c.target === id && c.kind === kind) || (kind === 'item' && c.with === id)) verbs.push(offerOf(c));
        });
        const byId = function (want) {
            for (let i = 0; i < verbs.length; i += 1) if (verbs[i].id === want) return verbs[i];
            return null;
        };
        const primary = kind === 'person' ? (byId('talk:' + id) || byId('look:' + id)) : byId('look:' + id);
        return { kind: kind, id: id, name: SG.words.name(ctx.lang, ctx.pack, kind, id), primary: primary, verbs: verbs };
    }

    function slotGroups(ctx, commands, offerOf) {
        const out = [];
        Object.keys(ctx.pack.story.slots).forEach(function (slotId) {
            const def = ctx.pack.story.slots[slotId];
            const content = ctx.state.slots && Array.isArray(ctx.state.slots[slotId]) ? ctx.state.slots[slotId] : [];
            const items = [];
            (Array.isArray(def.pool) ? def.pool : []).forEach(function (item) {
                const inSlot = content.indexOf(item) >= 0;
                const want = 'slot:' + slotId + (inSlot ? '-' : '+') + item;
                const cmd = SG.commands.find(commands, want);
                if (!cmd && !inSlot) return;
                items.push({
                    id: item,
                    name: SG.words.name(ctx.lang, ctx.pack, 'slot', slotId + '.' + item),
                    inSlot: inSlot,
                    offer: cmd ? offerOf(cmd) : null
                });
            });
            out.push({ slot: slotId, name: SG.words.name(ctx.lang, ctx.pack, 'slot', slotId), cap: def.cap, used: content.length, items: items });
        });
        return out;
    }

    function modeOf(state) {
        if (state.ending) return 'ended';
        if (state.beat) return 'beat';
        if (state.talk) return 'talk';
        return 'explore';
    }

    function build(ctx) {
        const pack = ctx.pack;
        const state = ctx.state;
        const commands = SG.commands.list(pack, state);
        const sctx = { pack: pack, state: state, lang: ctx.lang, commands: commands, names: null };
        const cache = Object.create(null);
        const offerOf = function (cmd) {
            if (!cache[cmd.id]) cache[cmd.id] = makeOffer(sctx, cmd);
            return cache[cmd.id];
        };
        const mode = modeOf(state);
        const set = {
            mode: mode, look: null, exits: [], things: [], people: [], items: [], verbs: [], storyVerbs: [],
            topics: [], choices: [], leave: null, slots: []
        };
        if (mode === 'talk') {
            commands.forEach(function (c) {
                if (c.verb === 'topic') set.topics.push(offerOf(c));
                else if (c.verb === 'leave') set.leave = offerOf(c);
            });
        } else if (mode === 'beat') {
            commands.forEach(function (c) { if (c.verb === 'choose') set.choices.push(offerOf(c)); });
        } else if (mode === 'explore') {
            const view = SG.world.view(pack, state);
            commands.forEach(function (c) {
                if (c.id === 'look') {
                    set.look = offerOf(c);
                } else if (c.verb === 'go') {
                    const o = Object.assign({}, offerOf(c));
                    o.dir = c.dir;
                    o.to = c.to;
                    o.toName = SG.words.name(ctx.lang, pack, 'place', c.to);
                    o.custom = SG.DIRS.indexOf(c.dir) < 0;
                    set.exits.push(o);
                } else if (hasOwn(pack.story.verbs, c.verb) && typeof c.target !== 'string') {
                    set.storyVerbs.push(offerOf(c));
                }
            });
            view.things.forEach(function (id) { set.things.push(entityOf(sctx, commands, offerOf, 'thing', id)); });
            view.people.forEach(function (id) { set.people.push(entityOf(sctx, commands, offerOf, 'person', id)); });
            (Array.isArray(state.items) ? state.items : []).forEach(function (id) {
                set.items.push(entityOf(sctx, commands, offerOf, 'item', id));
            });
            set.verbs = verbOffers(sctx, commands);
            set.slots = slotGroups(sctx, commands, offerOf);
        }
        // The context stays with the set (not enumerable, so the set remains plain data) for the pending sentence.
        Object.defineProperty(set, 'ctx', { value: sctx, enumerable: false });
        return set;
    }

    function primary(entity) {
        if (!entity) return null;
        if (entity.primary) return entity.primary;
        return Array.isArray(entity.verbs) && entity.verbs.length ? entity.verbs[0] : null;
    }

    function sameEntity(a, b) {
        return a.kind === b.kind && a.id === b.id;
    }

    // picks: { kind, id } entries from the entities of the set (a bare id finds the first entity of that id).
    // A pick is kept only when an offer of this verb uses that entity. A completed offer that is disabled is
    // returned as `blocked` (done stays null) so the caller can show its reason.
    function pend(set, verb, picks, ctxArg) {
        const entities = [].concat(set.things, set.people, set.items);
        const offers = Object.create(null);
        entities.forEach(function (e) { e.verbs.forEach(function (o) { offers[o.id] = o; }); });
        set.storyVerbs.forEach(function (o) { offers[o.id] = o; });
        const listed = function (id) { return hasOwn(offers, id) ? offers[id] : null; };
        const chosen = [];
        (Array.isArray(picks) ? picks : []).forEach(function (p) {
            const found = entities.filter(function (e) {
                return typeof p === 'string' ? e.id === p : (p && sameEntity(e, p));
            })[0];
            if (found && found.verbs.some(function (o) { return o.verb === verb; })) chosen.push({ kind: found.kind, id: found.id });
        });
        const ref = function (e) { return { kind: e.kind, id: e.id }; };
        const own = listed(verb);
        const story = !!(own && own.verb === verb && set.storyVerbs.indexOf(own) >= 0);
        const resolve = function (list) {
            const tgt = list.filter(function (p) { return p.kind !== 'item'; })[0] || null;
            const itm = list.filter(function (p) { return p.kind === 'item'; })[0] || null;
            let done = null;
            let next = [];
            if (story) {
                done = own;
            } else if (tgt && itm) {
                done = listed(verb + ':' + tgt.id + '>' + itm.id);
            } else if (tgt) {
                done = verb === 'give' ? null : listed(verb + ':' + tgt.id);
                if (!done) {
                    next = set.items.filter(function (e) { return listed(verb + ':' + tgt.id + '>' + e.id); }).map(ref);
                }
            } else if (itm) {
                done = listed(verb + ':' + itm.id);
                if (!done) {
                    next = entities.filter(function (e) {
                        return e.kind !== 'item' && listed(verb + ':' + e.id + '>' + itm.id);
                    }).map(ref);
                }
            } else {
                next = entities.filter(function (e) {
                    return e.verbs.some(function (o) { return o.verb === verb; });
                }).map(ref);
            }
            return { done: done, next: next };
        };
        let res = resolve(chosen);
        let done = res.done;
        let blocked = null;
        if (done && done.enabled === false) {
            blocked = done;
            done = null;
            res = resolve(story ? chosen : chosen.slice(0, -1));
            if (res.done) res = { done: null, next: [] };
        }
        const ctx = ctxArg || set.ctx;
        const sentence = done || blocked ? (done || blocked).sentence : (ctx ? SG.sentence.pending(ctx, verb, chosen) : '');
        return { done: done, next: res.next, sentence: sentence, picks: chosen, blocked: blocked };
    }

    SG.offers = { build: build, why: why, costText: costText, primary: primary, pend: pend };
})(typeof window !== 'undefined' ? window : globalThis);
