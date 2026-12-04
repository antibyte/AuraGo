/* AuraSaga world: place variants, visible things and people, exits, distances and entering a place. DOM-free. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    function placeOf(pack, id) {
        return typeof id === 'string' && Object.prototype.hasOwnProperty.call(pack.places, id) ? pack.places[id] : null;
    }

    function variant(pack, state, placeId) {
        const place = placeOf(pack, placeId);
        if (!place) return null;
        for (let i = 0; i < place.variants.length; i++) {
            if (SG.rules.test(pack, state, place.variants[i].when)) return place.variants[i];
        }
        return null;
    }

    function isOpen(pack, state, placeId) {
        const place = placeOf(pack, placeId);
        return !!place && SG.rules.test(pack, state, place.open);
    }

    function mergedExits(place, v) {
        const merged = {};
        Object.keys(place.exits).forEach((dir) => { merged[dir] = place.exits[dir]; });
        if (v && v.exits) {
            Object.keys(v.exits).forEach((dir) => {
                if (v.exits[dir] === null) delete merged[dir];
                else merged[dir] = v.exits[dir];
            });
        }
        return merged;
    }

    function exits(pack, state, placeId) {
        const place = placeOf(pack, placeId);
        if (!place) return [];
        const merged = mergedExits(place, variant(pack, state, placeId));
        const out = [];
        Object.keys(merged).forEach((dir) => {
            const ex = merged[dir];
            if (!SG.rules.test(pack, state, ex.when)) return;
            out.push({ dir: dir, to: ex.to, cost: ex.cost, open: isOpen(pack, state, ex.to) });
        });
        return out;
    }

    function visible(pack, state, list) {
        return list.filter((e) => SG.rules.test(pack, state, e.when)).map((e) => e.id);
    }

    function descKey(pack, placeId, v) {
        return v && v.text
            ? SG.pack.textKey(pack, 'place', placeId, 'variant', v.id)
            : SG.pack.textKey(pack, 'place', placeId, 'desc');
    }

    function view(pack, state) {
        const id = state.place;
        const place = placeOf(pack, id);
        if (!place) {
            return { place: id, variant: null, image: null, descKey: descKey(pack, id, null), exits: [], things: [], people: [] };
        }
        const v = variant(pack, state, id);
        return {
            place: id,
            variant: v ? v.id : null,
            image: v && typeof v.image === 'string' ? v.image : place.image,
            descKey: descKey(pack, id, v),
            exits: exits(pack, state, id),
            things: visible(pack, state, v && v.things ? v.things : place.things),
            people: visible(pack, state, v && v.people ? v.people : place.people)
        };
    }

    function distance(pack, state, from, targets, max) {
        const goal = new Set(SG.util.asArray(targets));
        if (goal.has(from)) return 0;
        const limit = typeof max === 'number' ? max : Infinity;
        const seen = new Set([from]);
        let frontier = [from];
        let d = 0;
        while (frontier.length && d < limit) {
            d += 1;
            const next = [];
            for (let i = 0; i < frontier.length; i++) {
                const list = exits(pack, state, frontier[i]);
                for (let k = 0; k < list.length; k++) {
                    const to = list[k].to;
                    if (seen.has(to)) continue;
                    if (goal.has(to)) return d;
                    seen.add(to);
                    next.push(to);
                }
            }
            frontier = next;
        }
        return Infinity;
    }

    function enter(pack, draft, placeId, events) {
        if (!placeOf(pack, placeId)) return;
        const first = !draft.visited[placeId];
        draft.place = placeId;
        draft.visited[placeId] = true;
        const v = variant(pack, draft, placeId);
        events.push({ t: 'place', id: placeId, variant: v ? v.id : null, first: first });
        events.push({ t: 'text', key: descKey(pack, placeId, v) });
    }

    SG.world = { variant: variant, view: view, exits: exits, isOpen: isOpen, distance: distance, enter: enter };
})(typeof window !== 'undefined' ? window : globalThis);
