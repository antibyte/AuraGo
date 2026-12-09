/* AuraSaga rules: evaluate conditions, apply effects to a draft and pay costs. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function has(o, k) {
        return o !== null && typeof o === 'object' && Object.prototype.hasOwnProperty.call(o, k);
    }

    function list(v) {
        return Array.isArray(v) ? v : [];
    }

    function chapterOf(pack, state) {
        return pack.story.chapters[state.chapter] || null;
    }

    function meterTest(state, c) {
        const v = has(state.meters, c.meter) ? state.meters[c.meter] : undefined;
        if (typeof v !== 'number') return false;
        if (has(c, 'eq')) return v === c.eq;
        if (has(c, 'gte')) return v >= c.gte;
        if (has(c, 'lte')) return v <= c.lte;
        if (has(c, 'between')) return v >= c.between[0] && v <= c.between[1];
        return false;
    }

    function slotTest(state, c) {
        const s = has(state.slots, c.slot) ? list(state.slots[c.slot]) : [];
        if (has(c, 'contains')) return s.indexOf(c.contains) >= 0;
        if (has(c, 'gte')) return s.length >= c.gte;
        if (has(c, 'lte')) return s.length <= c.lte;
        return false;
    }

    function test(pack, state, cond, ctx) {
        if (cond === undefined || cond === null) return true;
        const c = cond;
        if (has(c, 'all')) return list(c.all).every((x) => test(pack, state, x, ctx));
        if (has(c, 'any')) return list(c.any).some((x) => test(pack, state, x, ctx));
        if (has(c, 'not')) return !test(pack, state, c.not, ctx);
        if (has(c, 'flag')) return has(state.flags, c.flag) && !!state.flags[c.flag];
        if (has(c, 'meter')) return meterTest(state, c);
        if (has(c, 'has')) return list(state.items).indexOf(c.has) >= 0;
        if (has(c, 'at')) return state.place === c.at;
        if (has(c, 'visited')) return has(state.visited, c.visited) && !!state.visited[c.visited];
        if (has(c, 'seen')) return has(state.seen, c.seen) && !!state.seen[c.seen];
        if (has(c, 'chapter')) {
            const ch = chapterOf(pack, state);
            return !!ch && ch.id === c.chapter;
        }
        if (has(c, 'phase')) {
            const ch = chapterOf(pack, state);
            return !!ch && ch.phases[state.phase] === c.phase;
        }
        if (has(c, 'slot')) return slotTest(state, c);
        if (has(c, 'inSet')) return has(state.sets, c.inSet) && list(state.sets[c.inSet]).indexOf(c.id) >= 0;
        if (has(c, 'record')) {
            const r = has(state.records, c.record) ? state.records[c.record] : null;
            if (typeof r !== 'string') return false;
            return has(c, 'is') ? r === c.is : true;
        }
        if (has(c, 'ending')) return !!ctx && Array.isArray(ctx.endings) && ctx.endings.indexOf(c.ending) >= 0;
        if (has(c, 'chance')) return SG.rng.fromSeed(state.seed, c.salt, state.turns).next() < c.chance;
        return false;
    }

    function current(pack, draft, id) {
        const v = draft.meters[id];
        return typeof v === 'number' ? v : pack.story.meters[id].start;
    }

    function setMeter(pack, draft, id, value, events) {
        const def = pack.story.meters[id];
        if (!def) return;
        const from = current(pack, draft, id);
        const to = SG.util.clamp(value, def.min, def.max);
        if (to === from) return;
        draft.meters[id] = to;
        events.push({ t: 'meter', id: id, from: from, to: to });
    }

    function addMeter(pack, draft, id, delta, events) {
        if (!pack.story.meters[id]) return;
        setMeter(pack, draft, id, current(pack, draft, id) + delta, events);
    }

    function slotPut(pack, draft, v, events) {
        const def = pack.story.slots[v.slot];
        if (!def || def.pool.indexOf(v.id) < 0) return;
        if (!Array.isArray(draft.slots[v.slot])) draft.slots[v.slot] = [];
        const slot = draft.slots[v.slot];
        if (slot.indexOf(v.id) >= 0) return;
        if (slot.length >= def.cap) {
            events.push({ t: 'refuse', why: 'full', key: 'saga.ui.refuse.full' });
            return;
        }
        slot.push(v.id);
        events.push({ t: 'slot', slot: v.slot, op: 'put', id: v.id });
    }

    function slotRemove(draft, v, events) {
        const slot = list(draft.slots[v.slot]);
        const i = slot.indexOf(v.id);
        if (i < 0) return;
        slot.splice(i, 1);
        events.push({ t: 'slot', slot: v.slot, op: 'remove', id: v.id });
    }

    function advance(pack, draft, what, events) {
        const chapters = pack.story.chapters;
        let c = draft.chapter;
        let p = draft.phase;
        if (what === 'phase') {
            const ch = chapters[c];
            if (ch && p + 1 < ch.phases.length) p += 1;
            else if (c + 1 < chapters.length) { c += 1; p = 0; }
            else return;
        } else if (what === 'chapter') {
            if (c + 1 < chapters.length) { c += 1; p = 0; }
            else return;
        } else {
            return;
        }
        draft.chapter = c;
        draft.phase = p;
        events.push({ t: 'phase', chapter: chapters[c].id, phase: chapters[c].phases[p] });
    }

    function applyOne(pack, draft, e, events) {
        if (!e || typeof e !== 'object') return;
        const key = Object.keys(e)[0];
        const v = e[key];
        switch (key) {
            case 'set': draft.flags[v] = true; break;
            case 'clear': delete draft.flags[v]; break;
            case 'add': Object.keys(v).forEach((id) => addMeter(pack, draft, id, v[id], events)); break;
            case 'setMeter': Object.keys(v).forEach((id) => setMeter(pack, draft, id, v[id], events)); break;
            case 'give':
                if (draft.items.indexOf(v) < 0) {
                    draft.items.push(v);
                    events.push({ t: 'item', op: 'give', id: v });
                }
                break;
            case 'take': {
                const i = draft.items.indexOf(v);
                if (i >= 0) {
                    draft.items.splice(i, 1);
                    events.push({ t: 'item', op: 'take', id: v });
                }
                break;
            }
            case 'move':
                SG.world.enter(pack, draft, v, events);
                // A move ends an open talk, as the leave command does (also when the target is the same place).
                if (draft.talk) {
                    const talker = draft.talk.person;
                    draft.talk = null;
                    events.push({ t: 'talk', person: talker, on: false });
                }
                break;
            case 'learn': {
                if (!Array.isArray(draft.sets[v.set])) draft.sets[v.set] = [];
                if (draft.sets[v.set].indexOf(v.id) < 0) {
                    draft.sets[v.set].push(v.id);
                    events.push({ t: 'learn', set: v.set, id: v.id });
                }
                break;
            }
            case 'slotPut': slotPut(pack, draft, v, events); break;
            case 'slotRemove': slotRemove(draft, v, events); break;
            case 'record':
                if (draft.records[v.entry] !== v.variant) {
                    draft.records[v.entry] = v.variant;
                    events.push({ t: 'record', entry: v.entry, variant: v.variant });
                }
                break;
            case 'beat': draft.queue.push(v); break;
            case 'advance': advance(pack, draft, v, events); break;
            case 'journal': {
                const jkey = SG.pack.textKey(pack, 'journal', v);
                if (draft.journal.indexOf(jkey) < 0) {
                    draft.journal.push(jkey);
                    events.push({ t: 'journal', key: jkey });
                }
                break;
            }
            case 'cue': events.push({ t: 'cue', kind: v.kind, id: v.id }); break;
            case 'ending':
                if (draft.ending === null || draft.ending === undefined) {
                    draft.ending = v;
                    events.push({ t: 'ending', id: v });
                }
                break;
            default: break;
        }
    }

    function apply(pack, draft, effects, events) {
        const items = list(effects);
        for (let i = 0; i < items.length; i++) applyOne(pack, draft, items[i], events);
        return draft;
    }

    function canPay(pack, state, cost) {
        if (!cost) return true;
        return Object.keys(cost).every((id) => {
            const def = pack.story.meters[id];
            if (!def) return false;
            const cur = has(state.meters, id) && typeof state.meters[id] === 'number' ? state.meters[id] : def.start;
            return cur - cost[id] >= def.min;
        });
    }

    function pay(pack, draft, cost, events) {
        if (!cost) return draft;
        Object.keys(cost).forEach((id) => addMeter(pack, draft, id, -cost[id], events));
        return draft;
    }

    SG.rules = { test: test, apply: apply, canPay: canPay, pay: pay };
})(typeof window !== 'undefined' ? window : globalThis);
