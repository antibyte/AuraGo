/* StarTrader music-tracks: deterministic Strudel pattern templates and seeded musical parameters. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SITUATIONS = Object.freeze(['title', 'port_core', 'port_frontier', 'port_pirate', 'cruise', 'tension', 'combat', 'hyper', 'win', 'loss']);
    const ROOTS = Object.freeze(['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b']);
    const MODES = Object.freeze(['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'harmonic:minor', 'major:pentatonic', 'minor:pentatonic', 'phrygian:dominant']);
    const TIMBRES = Object.freeze(['sine', 'triangle', 'square', 'sawtooth', 'supersaw', 'pulse']);
    const BRIGHT = Object.freeze(['major', 'lydian', 'mixolydian', 'major:pentatonic']);
    const DARK = Object.freeze(['minor', 'dorian', 'phrygian', 'harmonic:minor', 'minor:pentatonic', 'phrygian:dominant']);
    const PROGS = Object.freeze([[0, 5, 3, 4], [0, 3, 4, 0], [0, 6, 5, 4], [0, 2, 5, 4], [0, 4, 5, 3], [0, 5, 6, 4]]);
    const ARPS = Object.freeze([[0, 2, 4, 7, 4, 2, 4, 7], [0, 4, 2, 4, 7, 4, 2, 4], [0, 2, 4, 2, 7, 4, 2, 0], [0, 4, 7, 9, 7, 4, 2, 4]]);
    const TEMPO = Object.freeze({
        title: 0.8, port_core: 0.9, port_frontier: 0.85, port_pirate: 0.95, cruise: 0.85,
        tension: 0.9, combat: 1.25, hyper: 1.4, win: 0.9, loss: 0.6
    });
    const MAX_BYTES = 4096;

    function row(id, bpm, mode, lead, pad, lpfLo, lpfHi, room) {
        return Object.freeze({ id: id, bpm: bpm, mode: mode, lead: lead, pad: pad, lpfLo: lpfLo, lpfHi: lpfHi, room: room });
    }
    const ARCHETYPES = Object.freeze({
        league: row('league', 112, 'mixolydian', 'pulse', 'triangle', 800, 3200, 0.35),
        empire: row('empire', 96, 'harmonic:minor', 'sawtooth', 'supersaw', 500, 2200, 0.55),
        republic: row('republic', 104, 'major', 'triangle', 'supersaw', 900, 3600, 0.40),
        technocracy: row('technocracy', 120, 'lydian', 'square', 'sine', 1000, 4200, 0.30),
        theocracy: row('theocracy', 84, 'dorian', 'sine', 'supersaw', 400, 1800, 0.75),
        syndicate: row('syndicate', 116, 'minor', 'sawtooth', 'pulse', 600, 2400, 0.30),
        union: row('union', 100, 'major:pentatonic', 'triangle', 'triangle', 700, 3000, 0.45),
        nomads: row('nomads', 92, 'phrygian:dominant', 'pulse', 'sine', 500, 2000, 0.60),
        clans: row('clans', 108, 'minor:pentatonic', 'sawtooth', 'square', 600, 2600, 0.35),
        pirate: row('pirate', 124, 'phrygian', 'square', 'sawtooth', 400, 1800, 0.25),
        frontier: row('frontier', 98, 'dorian', 'triangle', 'sine', 600, 2400, 0.50)
    });

    /* Templates: line one is always setcpm({{cpm}}); the body follows. */
    const TEMPLATES = {
        title: [
            'stack(',
            '  n("{{prog}}").scale("{{scale}}").s("supersaw").unison(3).attack(1.5).decay(.8).sustain(.8).release(3)',
            '    .lpf(sine.range({{lpfLo}}, {{lpfHi}}).slow(16)).room({{room}}).gain({{g:.26}}).orbit(1),',
            '  n("{{arp}}").scale("{{scaleHigh}}").s("triangle").decay(.22).sustain(0).delay(.45).delayfeedback(.45)',
            '    .pan(sine.range(.25, .75).slow(8)).gain({{g:.16}}).orbit(2),',
            '  n("{{motif}}").slow(2).scale("{{scaleHigh}}").s("{{lead}}").attack(.06).release(1.2).lpf(2600).room({{room}}).gain({{g:.18}}).orbit(3),',
            '  n("{{bass}}").scale("{{scaleLow}}").s("sine").attack(.02).decay(1.4).sustain(.5).gain({{g:.32}}).orbit(4),',
            '  s("bd ~ ~ ~").gain({{g:.30}}).orbit(5)',
            ')'
        ],
        cruise: [
            'stack(',
            '  s("bd ~ ~ bd ~ ~ bd ~").gain({{g:.40}}).orbit(1),',
            '  s("~ hh ~ hh ~ hh ~ hh").hpf(6000).gain(perlin.range({{g:.08}}, {{g:.16}})).orbit(1),',
            '  n("{{bass}}").struct("t ~ t ~ t ~ t t").scale("{{scaleLow}}").s("triangle").decay(.3).sustain(.2).lpf(900).gain({{g:.30}}).orbit(2),',
            '  n("{{prog}}").scale("{{scale}}").s("{{pad}}").attack(.8).sustain(.7).release(2)',
            '    .lpf(perlin.range({{lpfLo}}, {{lpfHi}}).slow(8)).room({{room}}).gain({{g:.18}}).orbit(3),',
            '  n("{{motif}}").scale("{{scaleHigh}}").s("{{lead}}").decay(.25).sustain(.1).every(4, x => x.fast(2))',
            '    .delay(.3).delayfeedback(.35).pan(sine.range(.3, .7).slow(6)).gain({{g:.14}}).orbit(4)',
            ')'
        ],
        tension: [
            'stack(',
            '  n("{{bass}}").scale("{{scaleLow}}").s("sawtooth").attack(.5).sustain(1).release(1.5)',
            '    .lpf(perlin.range(180, 520).slow(4)).gain({{g:.26}}).orbit(1),',
            '  s("hh*16").hpf(7000).gain(perlin.range(0, {{g:.10}}).fast(2)).pan(perlin.range(.2, .8)).orbit(2),',
            '  s("bd ~ ~ ~ ~ ~ bd ~").gain({{g:.34}}).orbit(2),',
            '  n("{{motif}}").slow(2).scale("{{scale}}").s("{{lead}}").attack(.2).release(1).sometimesBy(.4, x => x.fast(2))',
            '    .lpf({{lpfLo}}).room({{room}}).gain({{g:.14}}).orbit(3),',
            '  n("[0,1]").slow(2).scale("{{scaleHigh}}").s("sine").attack(2).sustain(1).release(2).gain({{g:.08}}).orbit(4)',
            ')'
        ],
        combat: [
            'stack(',
            '  s("bd*4").gain({{g:.48}}).orbit(1),',
            '  s("~ sd ~ sd").room(.2).gain({{g:.38}}).orbit(1),',
            '  s("hh*16").hpf(7500).gain({{g:.12}}).orbit(1),',
            '  s("~ ~ ~ [~ oh]").gain({{g:.16}}).orbit(1),',
            '  n("{{bass}}").struct("t t ~ t t ~ t t t t ~ t t ~ t t").scale("{{scaleLow}}").s("sawtooth").decay(.14).sustain(.2)',
            '    .lpf(sine.range(400, 1600).slow(4)).gain({{g:.34}}).orbit(2),',
            '  n("{{prog}}").struct("t ~ ~ t ~ ~ t ~").scale("{{scale}}").s("supersaw").unison(3).decay(.2).sustain(0)',
            '    .lpf({{lpfHi}}).room(.3).gain({{g:.20}}).orbit(3),',
            '  n("{{motif}}").fast(2).scale("{{scaleHigh}}").s("{{lead}}").decay(.12).sustain(.3).every(2, x => x.slow(2))',
            '    .delay(.25).delayfeedback(.3).gain({{g:.15}}).orbit(4)',
            ')'
        ],
        hyper: [
            'stack(',
            '  n("{{arp}}").fast(2).scale("{{scaleHigh}}").s("square").decay(.08).sustain(0)',
            '    .lpf(sine.range(800, 5000).fast(2)).pan(sine.range(.1, .9).fast(2)).gain({{g:.12}}).orbit(1),',
            '  n("{{prog}}").scale("{{scale}}").s("supersaw").unison(4).attack(.4).sustain(.9).release(1)',
            '    .lpf(sine.range({{lpfLo}}, 6000).slow(2)).room(.5).gain({{g:.22}}).orbit(2),',
            '  n("{{bass}}").struct("t*8").scale("{{scaleLow}}").s("sawtooth").decay(.1).sustain(.3).lpf(1200).gain({{g:.28}}).orbit(3),',
            '  s("bd*2").gain({{g:.40}}).orbit(4),',
            '  s("hh*8").hpf(8000).gain(sine.range({{g:.04}}, {{g:.14}}).fast(4)).orbit(4)',
            ')'
        ],
        port_core: [
            'stack(',
            '  s("bd ~ ~ ~ bd ~ ~ ~").gain({{g:.32}}).orbit(1),',
            '  s("~ ~ cp ~").room(.3).gain({{g:.20}}).orbit(1),',
            '  s("hh*8").hpf(6500).gain("{{g:.06}} {{g:.12}}").orbit(1),',
            '  n("{{prog}}").scale("{{scale}}").s("triangle").attack(.05).decay(.5).sustain(.4).release(.8).room({{room}}).gain({{g:.18}}).orbit(2),',
            '  n("{{bass}}").struct("t ~ ~ t ~ ~ t ~").scale("{{scaleLow}}").s("sine").decay(.4).sustain(.3).gain({{g:.30}}).orbit(3),',
            '  n("{{motif}}").slow(2).scale("{{scaleHigh}}").s("{{lead}}").attack(.02).decay(.3).sustain(.2)',
            '    .delay(.35).delayfeedback(.3).pan(sine.range(.35, .65).slow(8)).gain({{g:.12}}).orbit(4)',
            ')'
        ],
        port_frontier: [
            'stack(',
            '  s("bd ~ ~ ~ ~ ~ bd ~").gain({{g:.30}}).orbit(1),',
            '  s("~ hh ~ ~ ~ hh ~ hh").hpf(5000).gain({{g:.08}}).orbit(1),',
            '  n("{{arp}}").scale("{{scale}}").s("pulse").decay(.18).sustain(0).lpf(perlin.range({{lpfLo}}, {{lpfHi}}).slow(6))',
            '    .delay(.4).delayfeedback(.4).gain({{g:.14}}).orbit(2),',
            '  n("{{bass}}").scale("{{scaleLow}}").s("triangle").attack(.1).sustain(.8).release(1).gain({{g:.28}}).orbit(3),',
            '  n("{{motif}}").slow(4).scale("{{scaleHigh}}").s("sine").attack(.3).release(1.5).room({{room}}).gain({{g:.12}}).orbit(4)',
            ')'
        ],
        port_pirate: [
            'stack(',
            '  s("bd ~ bd ~ bd ~ bd ~").gain({{g:.44}}).orbit(1),',
            '  s("~ sd ~ [sd sd]").gain({{g:.30}}).orbit(1),',
            '  s("[~ oh]*2").hpf(5000).gain({{g:.12}}).orbit(1),',
            '  n("{{bass}}").struct("t ~ t t ~ t ~ t").scale("{{scaleLow}}").s("sawtooth").lpf(perlin.range(250, 900).slow(4))',
            '    .decay(.2).sustain(.3).gain({{g:.34}}).orbit(2),',
            '  n("{{motif}}").scale("{{scale}}").s("square").decay(.15).sustain(.1).lpf(1400).sometimesBy(.3, x => x.fast(2))',
            '    .room(.25).gain({{g:.12}}).orbit(3)',
            ')'
        ],
        win: [
            'stack(',
            '  n("{{prog}}").scale("{{scale}}").s("supersaw").unison(4).attack(.3).sustain(.9).release(2.5).lpf({{lpfHi}}).room(.6).gain({{g:.26}}).orbit(1),',
            '  n("{{arp}}").scale("{{scaleHigh}}").s("triangle").decay(.2).sustain(.1).delay(.3).delayfeedback(.4).gain({{g:.16}}).orbit(2),',
            '  n("{{motif}}").scale("{{scaleHigh}}").s("{{lead}}").attack(.04).release(.8).room(.5).gain({{g:.18}}).orbit(3),',
            '  n("{{bass}}").scale("{{scaleLow}}").s("sine").decay(.8).sustain(.5).gain({{g:.30}}).orbit(4),',
            '  s("bd ~ ~ ~ bd ~ ~ ~").gain({{g:.36}}).orbit(5),',
            '  s("~ ~ cp ~").room(.4).gain({{g:.18}}).orbit(5)',
            ')'
        ],
        loss: [
            'stack(',
            '  n("{{prog}}").slow(2).scale("{{scale}}").s("sine").attack(2).sustain(.8).release(4).lpf({{lpfLo}}).room(.8).gain({{g:.24}}).orbit(1),',
            '  n("{{motif}}").slow(4).scale("{{scale}}").s("triangle").attack(.4).release(2).delay(.5).delayfeedback(.5).gain({{g:.12}}).orbit(2),',
            '  n("{{bass}}").slow(2).scale("{{scaleLow}}").s("sine").attack(1).sustain(1).release(3).gain({{g:.26}}).orbit(3)',
            ')'
        ]
    };

    function clamp(v, lo, hi) { return ST.util.clamp(v, lo, hi); }
    function round(v, d) { return ST.util.round(v, d); }

    function normaliseArchetype(archetype) {
        const key = typeof archetype === 'string' ? archetype.trim().toLowerCase() : '';
        return Object.prototype.hasOwnProperty.call(ARCHETYPES, key) ? key : 'frontier';
    }

    function makeMotif(r) {
        const m = [0];
        let last = 0;
        for (let i = 1; i < 8; i++) {
            if (r.chance(0.3)) {
                m.push(-1);
            } else {
                last = clamp(last + r.pick([-3, -2, -1, 1, 2, 3]), 0, 7);
                m.push(last);
            }
        }
        let notes = m.filter(function (v) { return v >= 0; }).length;
        // Fill rests in a fixed order (2, 4, 6, then 1, 3, 5, 7) until five notes exist.
        const order = [2, 4, 6, 1, 3, 5, 7];
        for (let k = 0; k < order.length && notes < 5; k++) {
            if (m[order[k]] === -1) { m[order[k]] = last; notes++; }
        }
        return m;
    }

    function paramsFor(seed, g, archetype) {
        const id = normaliseArchetype(archetype);
        const a = ARCHETYPES[id];
        const r = ST.rng.stream(seed, 'music', g, id);
        const rootNote = r.pick(ROOTS);
        const cpm = round((a.bpm + r.irange(-6, 6)) / 4, 2);
        let lpfLo = Math.round(a.lpfLo * r.range(0.9, 1.1) / 10) * 10;
        let lpfHi = Math.round(a.lpfHi * r.range(0.9, 1.1) / 10) * 10;
        if (lpfLo >= lpfHi) lpfHi = lpfLo + 400;
        const room = round(clamp(a.room + r.range(-0.05, 0.05), 0.1, 0.85), 2);
        const prog = r.pick(PROGS).slice();
        const arp = r.pick(ARPS).slice();
        const motif = makeMotif(r);
        return {
            archetype: id, root: rootNote, mode: a.mode, cpm: cpm, prog: prog, motif: motif, arp: arp,
            lead: a.lead, pad: a.pad, lpfLo: lpfLo, lpfHi: lpfHi, room: room, master: 1
        };
    }

    function isInt(v, lo, hi) { return typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi; }
    function isList(v, n, lo, hi) {
        if (!Array.isArray(v) || v.length !== n) return false;
        for (let i = 0; i < n; i++) if (!isInt(v[i], lo, hi)) return false;
        return true;
    }
    function isNum(v) { return typeof v === 'number' && Number.isFinite(v); }

    function validate(p) {
        if (!p || typeof p !== 'object') throw new Error('music params missing');
        if (ROOTS.indexOf(p.root) < 0) throw new Error('bad music root');
        if (MODES.indexOf(p.mode) < 0) throw new Error('bad music mode');
        if (TIMBRES.indexOf(p.lead) < 0) throw new Error('bad music lead timbre');
        if (TIMBRES.indexOf(p.pad) < 0) throw new Error('bad music pad timbre');
        if (!isNum(p.cpm) || p.cpm <= 0) throw new Error('bad music cpm');
        if (!isNum(p.lpfLo) || !isNum(p.lpfHi) || p.lpfLo <= 0 || p.lpfHi <= 0) throw new Error('bad music filter range');
        if (!isNum(p.room) || p.room < 0 || p.room > 1) throw new Error('bad music room');
        if (p.master !== undefined && p.master !== null && !isNum(p.master)) throw new Error('bad music master');
        if (!isList(p.prog, 4, 0, 6)) throw new Error('bad music progression');
        if (!isList(p.motif, 8, -1, 7)) throw new Error('bad music motif');
        if (!isList(p.arp, 8, 0, 9)) throw new Error('bad music arpeggio');
    }

    function build(situation, params) {
        if (typeof situation !== 'string' || !Object.prototype.hasOwnProperty.call(TEMPLATES, situation)) {
            throw new Error('unknown music situation: ' + String(situation));
        }
        validate(params);
        let mode = params.mode;
        if (situation === 'win' && BRIGHT.indexOf(mode) < 0) mode = 'major';
        else if (situation === 'loss' && DARK.indexOf(mode) < 0) mode = 'minor';
        else if (situation === 'port_pirate') mode = 'phrygian';
        else if (situation === 'tension' && BRIGHT.indexOf(mode) >= 0) mode = 'dorian';
        const cpm = clamp(round(params.cpm * TEMPO[situation], 2), 14, 44);
        const master = clamp(params.master === undefined || params.master === null ? 1 : params.master, 0, 1);
        const rootNote = params.root;
        const tokens = {
            cpm: String(cpm),
            scale: rootNote + '3:' + mode,
            scaleLow: rootNote + '2:' + mode,
            scaleHigh: rootNote + '4:' + mode,
            prog: '<' + params.prog.map(function (d) { return '[' + d + ',' + (d + 2) + ',' + (d + 4) + ']'; }).join(' ') + '>',
            bass: '<' + params.prog.join(' ') + '>',
            motif: params.motif.map(function (d) { return d < 0 ? '~' : String(d); }).join(' '),
            arp: params.arp.join(' '),
            lead: params.lead,
            pad: params.pad,
            lpfLo: String(params.lpfLo),
            lpfHi: String(params.lpfHi),
            room: String(params.room)
        };
        const body = 'setcpm({{cpm}})\n' + TEMPLATES[situation].join('\n');
        const out = body
            .replace(/\{\{g:([0-9.]+)\}\}/g, function (_, x) { return (Number(x) * master).toFixed(3); })
            .replace(/\{\{([A-Za-z]+)\}\}/g, function (all, name) {
                return Object.prototype.hasOwnProperty.call(tokens, name) ? tokens[name] : all;
            });
        if (out.indexOf('{{') >= 0 || out.indexOf('}}') >= 0) throw new Error('unresolved music token');
        if (out.length > MAX_BYTES) throw new Error('music code too long');
        return out;
    }

    function portSituation(dock) {
        if (dock && dock.clan) return 'port_pirate';
        if (dock && Number(dock.tech) >= 6) return 'port_core';
        return 'port_frontier';
    }

    function flightSituation(sim) {
        if (sim && sim.jump && sim.jump.charge > 0) return 'hyper';
        const alert = sim && Number.isFinite(sim.alert) ? sim.alert : 0;
        if (alert >= 0.6) return 'combat';
        if (alert >= 0.25) return 'tension';
        return 'cruise';
    }

    ST.musicTracks = {
        SITUATIONS: SITUATIONS,
        ARCHETYPES: ARCHETYPES,
        ROOTS: ROOTS,
        MODES: MODES,
        TIMBRES: TIMBRES,
        paramsFor: paramsFor,
        build: build,
        portSituation: portSituation,
        flightSituation: flightSituation
    };
})(typeof window !== 'undefined' ? window : globalThis);
