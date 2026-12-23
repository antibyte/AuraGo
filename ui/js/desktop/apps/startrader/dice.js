/* StarTrader dice: the cantina dice game Comet: stakes, throws, hands, odds and the house cut. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const KEY = 'startrader.dice.';
    const K = Object.freeze({
        // games per port and day; a stake is never more than this share of the money
        GAMES: 8, SHARE: 0.2,
        // what the house keeps of a win; a tie costs nothing
        CUT: 0.06,
        LADDER: Object.freeze([10, 50, 100, 250, 500, 1000, 2500, 5000]), SHOW: 5,
        // the other side keeps every die from this value up, and any triple
        THEIR_KEEP: 4,
        // three alike beat every sum
        COMET: 18,
        // wins from here on are worth a line in the log
        LOG_WIN: 1000,
        // the other player changes with the faces in the cantina
        WINDOW: 5, LINES: 3
    });
    const MASKS = [0, 1, 2, 3, 4, 5, 6, 7].map(function (m) { return [!!(m & 1), !!(m & 2), !!(m & 4)]; });
    const FACES = Object.freeze(['m-human-1', 'm-human-2', 'p-human-1', 'm-saurid-2', 'p-saurid-1', 'm-aveni-2', 'p-aveni-1', 'm-chitari-1', 'p-chitari-1',
        'm-ossari-2', 'm-myrr-1', 'm-vitrae-1', 'm-synth-1', 'p-synth-1', 'm-gorr-1', 'p-gorr-1', 'm-pell-1', 'm-pell-2']);

    const odds = new Map();
    const hints = new Map();
    const rivals = new Map();

    function text(name, params) { return ST.util.text(KEY + name, params || {}); }
    function fail(reason, ref) { return { ok: false, reason: reason, text: ref || text('reason.' + reason), game: null }; }

    // ---- rules ------------------------------------------------------------------------------------------------

    function triple(d) { return d[0] === d[1] && d[1] === d[2]; }

    // 3 to 18 for a sum, 19 to 24 for three alike.
    function score(d) { return triple(d) ? K.COMET + d[0] : d[0] + d[1] + d[2]; }

    // A throw with its name: the sum, or the comet it makes.
    function hand(d) {
        return { dice: d.slice(), score: score(d), comet: triple(d) ? d[0] : 0, text: triple(d) ? text('hand.comet_' + d[0]) : text('hand.sum', { n: d[0] + d[1] + d[2] }) };
    }

    function theirKeep(d) {
        return triple(d) ? [true, true, true] : d.map(function (v) { return v >= K.THEIR_KEEP; });
    }

    function mix(d, keep, fresh) {
        return d.map(function (v, i) { return keep[i] ? v : fresh[i]; });
    }

    // What a winner gets on top of the stake.
    function gainOf(stake) { return Math.floor(stake * (1 - K.CUT) + 1e-9); }

    function cleanKeep(keep) {
        return [0, 1, 2].map(function (i) { return !!(Array.isArray(keep) && keep[i]); });
    }

    // ---- odds -------------------------------------------------------------------------------------------------

    // The share of every score after the second throw, for these dice and this choice. Index = score.
    function spread(d, keep) {
        const kept = d.filter(function (v, i) { return keep[i]; }).sort();
        const key = kept.join('');
        const hit = odds.get(key);
        if (hit) return hit;
        const out = new Array(K.COMET + 7).fill(0);
        const open = 3 - kept.length;
        const all = Math.pow(6, open);
        for (let n = 0; n < all; n++) {
            const x = kept.slice();
            for (let i = 0, r = n; i < open; i++, r = Math.floor(r / 6)) x.push(1 + r % 6);
            out[score(x)] += 1 / all;
        }
        odds.set(key, out);
        return out;
    }

    function versus(a, b) {
        const out = { win: 0, tie: 0, lose: 0 };
        let below = 0;
        for (let s = 0; s < a.length; s++) {
            out.win += a[s] * below;
            out.tie += a[s] * b[s];
            below += b[s];
        }
        out.lose = Math.max(0, 1 - out.win - out.tie);
        return out;
    }

    // The exact chances of this choice against the dice on the table.
    function chance(game, keep) {
        return versus(spread(game.you, cleanKeep(keep)), spread(game.them, game.keepThem));
    }

    function bestKeep(you, them) {
        const key = you.join('') + them.join('');
        const hit = hints.get(key);
        if (hit) return hit;
        const theirs = spread(them, theirKeep(them));
        let top = null;
        MASKS.forEach(function (keep) {
            const c = versus(spread(you, keep), theirs);
            const value = c.win * (1 - K.CUT) - c.lose;
            if (!top || value > top.value + 1e-12) top = { value: value, keep: keep, chance: c };
        });
        hints.set(key, top);
        return top;
    }

    // Which dice are worth keeping, and how likely the win is then.
    function hint(game) {
        const b = bestKeep(game.you, game.them);
        const kept = game.you.filter(function (v, i) { return b.keep[i]; }).sort();
        const p = { pct: { pct: b.chance.win }, dice: kept.join(', ') };
        const name = kept.length === 3 ? 'all' : (kept.length === 0 ? 'none' : (kept.length === 1 ? 'one' : 'two'));
        return { keep: b.keep.slice(), win: b.chance.win, tie: b.chance.tie, lose: b.chance.lose, text: text('hint.' + name, p) };
    }

    // ---- stakes -----------------------------------------------------------------------------------------------

    function dockOf(world, dockId) {
        const dock = typeof dockId === 'string' ? ST.galaxy.dock(world.seed, dockId) : dockId;
        return dock && dock.services && dock.services.cantina ? dock : null;
    }

    function played(world, dock) {
        const v = world.flags['dice.' + dock.id];
        const day = Math.floor(world.day);
        return typeof v === 'number' && Math.floor(v / 100) === day ? ST.util.clamp(Math.floor(v) - day * 100, 0, K.GAMES) : 0;
    }

    function ceiling(world) { return Math.floor(world.player.credits * K.SHARE); }

    // The stakes on the table: five steps around the highest one the captain may play. win is what comes on top of the stake.
    function limits(world, dockId) {
        const dock = dockOf(world, dockId);
        const left = dock ? K.GAMES - played(world, dock) : 0;
        const max = ceiling(world);
        const block = !dock ? 'closed' : (world.loc.dock !== dock.id ? 'not_docked' : (left < 1 ? 'left' : null));
        let top = 0;
        K.LADDER.forEach(function (cr, i) { if (cr <= max) top = i; });
        const from = ST.util.clamp(top - K.SHOW + 2, 0, K.LADDER.length - K.SHOW);
        const stakes = K.LADDER.slice(from, from + K.SHOW).map(function (cr) {
            const reason = block || (cr > max ? 'share' : null);
            return { cr: cr, win: gainOf(cr), ok: reason === null, reason: reason, text: reason ? text('reason.' + reason, { n: K.SHARE * 100 }) : null };
        });
        const reason = block || (max < K.LADDER[0] ? 'poor' : null);
        return {
            ok: reason === null, reason: reason, text: reason ? text('reason.' + reason) : text('left', { n: left }),
            left: left, games: K.GAMES, max: max, stakes: stakes, rival: dock ? rival(world, dock) : null
        };
    }

    // ---- the other side of the table --------------------------------------------------------------------------

    function rival(world, dockId) {
        const dock = dockOf(world, dockId);
        if (!dock) return null;
        const span = Math.floor(world.day / K.WINDOW);
        const key = world.seed + '|' + dock.id + '|' + span;
        const hit = rivals.get(key);
        if (hit) return hit;
        const rng = ST.rng.stream(world.seed, 'dice-rival', dock.id, span);
        const merchant = ST.npc.merchant(world.seed, dock);
        const char = rng.pick(FACES.filter(function (c) { return !merchant || c !== merchant.char; }));
        const species = ST.species.CHARACTERS[char].species;
        const out = Object.freeze({ char: char, species: species, name: ST.names.person(rng, species), line: text('say.greet.' + rng.int(K.LINES)) });
        if (rivals.size >= 64) rivals.delete(rivals.keys().next().value);
        rivals.set(key, out);
        return out;
    }

    function remark(game) {
        const name = game.hands.you.comet && game.result === 'win' ? 'comet' : game.result;
        return text('say.' + name + '.' + (game.no + game.you[0] + game.them[2]) % K.LINES);
    }

    // ---- a game -----------------------------------------------------------------------------------------------

    // All twelve dice of a game: they depend on port, day and number of the game, never on the stake or the choice.
    function throws(world, dockId, day, no) {
        const rng = ST.rng.stream(world.seed, 'dice', dockId, day, no);
        const out = [];
        for (let i = 0; i < 4; i++) out.push([rng.irange(1, 6), rng.irange(1, 6), rng.irange(1, 6)]);
        return { you: out[0], them: out[1], you2: out[2], them2: out[3] };
    }

    // Puts the stake on the table and throws for both.
    function start(world, dockId, stake) {
        const l = limits(world, dockId);
        if (!l.ok) return fail(l.reason, l.text);
        const dock = dockOf(world, dockId);
        const bet = Number(stake);
        if (K.LADDER.indexOf(bet) < 0) return fail('stake');
        if (bet > l.max) return fail('share', text('reason.share', { n: K.SHARE * 100 }));
        if (!ST.player.addCredits(world, -bet, 'dice')) return fail('poor');
        const day = Math.floor(world.day);
        const no = K.GAMES - l.left;
        world.flags['dice.' + dock.id] = day * 100 + no + 1;
        const t = throws(world, dock.id, day, no);
        const game = {
            stake: bet, dockId: dock.id, day: day, no: no, left: l.left - 1, you: t.you, them: t.them, keep: null, keepThem: theirKeep(t.them),
            phase: 'keep', result: null, pay: 0, net: 0, hands: { you: hand(t.you), them: hand(t.them) }, why: null, text: null, line: null
        };
        return { ok: true, reason: null, text: null, game: game };
    }

    function settle(game, a, b) {
        game.result = a > b ? 'win' : (a === b ? 'tie' : 'lose');
        game.pay = game.result === 'win' ? game.stake + gainOf(game.stake) : (game.result === 'tie' ? game.stake : 0);
        game.net = game.pay - game.stake;
    }

    // The second throw: keep[i] = true leaves the die on the table. Pays out and fills in the result; a finished game stays as it is.
    function reroll(world, game, keep) {
        if (!game || game.phase !== 'keep') return game;
        const t = throws(world, game.dockId, game.day, game.no);
        game.keep = cleanKeep(keep);
        game.you = mix(t.you, game.keep, t.you2);
        game.them = mix(t.them, game.keepThem, t.them2);
        game.phase = 'done';
        game.hands = { you: hand(game.you), them: hand(game.them) };
        settle(game, game.hands.you.score, game.hands.them.score);
        if (game.pay > 0) ST.player.addCredits(world, game.pay, 'dice');
        game.why = text('why', { you: game.hands.you.text, them: game.hands.them.text });
        game.text = text('result.' + game.result, { cr: { cr: Math.abs(game.net) }, stake: { cr: game.stake } });
        game.line = remark(game);
        if (game.net >= K.LOG_WIN) ST.player.log(world, text('log.win', { cr: { cr: game.net }, hand: game.hands.you.text }));
        return game;
    }

    // Plays an open game to its end with the advised dice, for a captain who gets up from the table.
    function finish(world, game) {
        return game && game.phase === 'keep' ? reroll(world, game, hint(game).keep) : game;
    }

    // ---- the house edge ---------------------------------------------------------------------------------------

    function pairKeep(d) {
        if (triple(d)) return [true, true, true];
        const twin = d.find(function (v, i) { return d.indexOf(v) !== i; });
        return twin ? d.map(function (v) { return v === twin; }) : theirKeep(d);
    }

    const STRATEGIES = {
        house: theirKeep,
        five: function (d) { return triple(d) ? [true, true, true] : d.map(function (v) { return v >= 5; }); },
        pair: pairKeep,
        all: function () { return [true, true, true]; },
        none: function () { return [false, false, false]; },
        best: function (d, them) { return bestKeep(d, them).keep; }
    };

    // Plays n games with a stake of 100. strategy: a name above or a function (you, them) -> [b, b, b].
    function tally(strategy, n, seed) {
        const pick = typeof strategy === 'function' ? strategy : STRATEGIES[strategy];
        const out = { games: 0, win: 0, tie: 0, lose: 0, net: 0, edge: 0 };
        if (!pick) return out;
        const rng = ST.rng.stream(seed === undefined ? 'edge' : seed, 'dice-edge');
        const three = function () { return [rng.irange(1, 6), rng.irange(1, 6), rng.irange(1, 6)]; };
        const game = { stake: 100 };
        for (; out.games < n; out.games++) {
            const you = three();
            const them = three();
            settle(game, score(mix(you, cleanKeep(pick(you, them)), three())), score(mix(them, theirKeep(them), three())));
            out[game.result] += 1;
            out.net += game.net;
        }
        out.edge = out.games ? -out.net / (100 * out.games) : 0;
        return out;
    }

    // The share of the stakes the house wins in the long run.
    function edge(strategy, n, seed) { return tally(strategy, n, seed).edge; }

    ST.dice = {
        K: K,
        STRATEGIES: Object.freeze(Object.keys(STRATEGIES)),
        limits: limits,
        rival: rival,
        start: start,
        reroll: reroll,
        finish: finish,
        score: score,
        hand: hand,
        chance: chance,
        hint: hint,
        tally: tally,
        edge: edge
    };
})(typeof window !== 'undefined' ? window : globalThis);
