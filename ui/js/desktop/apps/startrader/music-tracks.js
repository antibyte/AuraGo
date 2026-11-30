/* StarTrader music-tracks: deterministic Strudel arrangements (sections over several minutes) and seeded musical parameters. DOM-free. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SITUATIONS = Object.freeze([
        'title', 'port_core', 'port_frontier', 'port_pirate', 'port_market', 'port_shipyard', 'port_outfitter', 'port_cantina',
        'port_admin', 'port_map', 'cruise', 'deep_space', 'approach', 'travel', 'tension', 'combat', 'combat_heavy', 'victory',
        'hyper', 'win', 'loss'
    ]);
    const ROOTS = Object.freeze(['c', 'db', 'd', 'eb', 'e', 'f', 'gb', 'g', 'ab', 'a', 'bb', 'b']);
    const MODES = Object.freeze(['major', 'minor', 'dorian', 'phrygian', 'lydian', 'mixolydian', 'harmonic:minor', 'major:pentatonic', 'minor:pentatonic', 'phrygian:dominant']);
    const TIMBRES = Object.freeze(['sine', 'triangle', 'square', 'sawtooth', 'supersaw', 'pulse']);
    const PORT_TYPES = Object.freeze(['core', 'frontier', 'pirate']);
    const BRIGHT = Object.freeze(['major', 'lydian', 'mixolydian', 'major:pentatonic']);
    const DARK = Object.freeze(['minor', 'dorian', 'phrygian', 'harmonic:minor', 'minor:pentatonic', 'phrygian:dominant']);
    const PROGS = Object.freeze([[0, 5, 3, 4], [0, 3, 4, 0], [0, 6, 5, 4], [0, 2, 5, 4], [0, 4, 5, 3], [0, 5, 6, 4]]);
    const ARPS = Object.freeze([[0, 2, 4, 7, 4, 2, 4, 7], [0, 4, 2, 4, 7, 4, 2, 4], [0, 2, 4, 2, 7, 4, 2, 0], [0, 4, 7, 9, 7, 4, 2, 4]]);
    const TEMPO = Object.freeze({
        title: 0.8, port_core: 0.9, port_frontier: 0.85, port_pirate: 0.95, port_market: 1.0, port_shipyard: 0.9, port_outfitter: 0.95,
        port_cantina: 0.85, port_admin: 0.7, port_map: 0.6, cruise: 0.85, deep_space: 0.55, approach: 0.8, travel: 1.15,
        tension: 0.9, combat: 1.25, combat_heavy: 1.35, victory: 1.0, hyper: 1.4, win: 0.9, loss: 0.6
    });
    const MAX_BYTES = 12288;
    const SECTION_CYCLES = 8;       // one section is eight bars: exactly one pass through the eight chords
    const MIN_SECONDS = 180;        // an arrangement runs at least three minutes before it repeats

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

    /* ---- sections -------------------------------------------------------------------------------------------------
       Nine digits per section: pad, bass, lead, arp, kick, snare, hat, texture, bridge. 0 is silent; 1 is light, 2 is full;
       lead 3 is the first motif an octave up; bridge 1 plays the second eight chords. */
    const SECTIONS = Object.freeze({
        i: '100000020', a: '221122210', b: '222222201', c: '223222210', d: '202100021', e: '110200121',
        f: '101000020', g: '220211211', h: '223222201', o: '111000020', v: '223221100'
    });
    const FORMS = Object.freeze({
        drive: 'iaabcdghbcabdfghcbo',
        groove: 'iabacdebghcabdfhcgbo',
        calm: 'ifafbdfeafcdfehfbdfo',
        ambient: 'ifdfefdfefdfefdfefdo',
        battle: 'aabcabdghbcabdghcbah',
        victory: 'vfdfeadfefcdfefbfd'
    });

    /* ---- kits -----------------------------------------------------------------------------------------------------
       A kit says which instruments a situation has and how they sound. A role that a kit leaves out stays silent. Drum lists
       hold the light pattern first and the full variants after it; the groove number of the system picks one of those. */
    const BASS_R = ['t ~ t ~ t ~ t t', 't ~ ~ t ~ t ~ ~', 't t ~ t t ~ t ~', 't ~ t t ~ ~ t ~'];
    const KITS = {
        title: {
            tex: ['noise'], form: 'calm', pad: { t: 'supersaw', a: 1.5, r: 3, g: 0.26, u: 3 },
            bass: { t: 'sine', d: 1.4, s: 0.5, lpf: 700, g: 0.32, r: ['t ~ ~ ~ ~ ~ ~ ~', 't ~ ~ ~ t ~ ~ ~'] },
            lead: { t: 'L', a: 0.06, r: 1.2, del: 0.35, g: 0.18, slow: 2 }, arp: { t: 'triangle', d: 0.22, g: 0.16, del: 0.45, slow: 2 },
            k: ['~', 'bd ~ ~ ~', 'bd ~ ~ ~ ~ ~ bd ~'], kg: 0.28
        },
        port_core: {
            tex: ['bell'], form: 'groove', pad: { t: 'triangle', a: 0.05, d: 0.5, r: 0.8, g: 0.18, st: 't ~ ~ t ~ ~ t ~' },
            bass: { t: 'sine', d: 0.4, s: 0.3, lpf: 900, g: 0.30, r: ['t ~ ~ t ~ ~ t ~', 't ~ ~ t ~ t ~ ~', 't ~ t ~ ~ t ~ ~'] },
            lead: { t: 'L', a: 0.02, d: 0.3, s: 0.2, del: 0.35, g: 0.13, slow: 2 }, arp: { t: 'triangle', d: 0.2, g: 0.11, del: 0.35 },
            k: ['bd ~ ~ ~ bd ~ ~ ~', 'bd ~ ~ ~ bd ~ ~ bd', 'bd ~ ~ bd bd ~ ~ ~'], s: ['~ ~ cp ~', '~ ~ cp ~', '~ cp ~ cp'],
            h: ['hh*4', 'hh*8', '~ hh hh hh'], kg: 0.32, sg: 0.20, hg: 0.10
        },
        port_frontier: {
            tex: ['noise', 'bell'], form: 'calm', pad: { t: 'sine', a: 1, r: 2, g: 0.2 },
            bass: { t: 'triangle', d: 0.6, s: 0.8, lpf: 700, g: 0.28, r: ['t ~ ~ ~ ~ ~ ~ ~', 't ~ ~ ~ t ~ t ~', 't ~ t ~ ~ ~ t ~'] },
            lead: { t: 'sine', a: 0.3, r: 1.5, g: 0.12, slow: 4, del: 0.4 }, arp: { t: 'pulse', d: 0.18, g: 0.14, del: 0.4, f: 1 },
            k: ['bd ~ ~ ~ ~ ~ bd ~', 'bd ~ ~ ~ ~ ~ bd ~'], h: ['~ hh ~ ~ ~ hh ~ hh'], kg: 0.28, hg: 0.08
        },
        port_pirate: {
            tex: ['noise'], form: 'drive', pad: { t: 'sawtooth', a: 0.1, d: 0.3, r: 0.5, g: 0.14, st: 't ~ t ~ t ~ ~ t' },
            bass: { t: 'sawtooth', d: 0.2, s: 0.3, lpf: 600, g: 0.34, r: ['t ~ t t ~ t ~ t', 't t ~ t ~ t t ~', 't ~ t ~ t t ~ ~'] },
            lead: { t: 'square', d: 0.15, s: 0.1, lpf: 1400, g: 0.12, del: 0.2 }, arp: { t: 'square', d: 0.1, g: 0.09, lpf: 1800 },
            k: ['bd ~ bd ~ bd ~ bd ~', 'bd ~ bd ~ bd ~ bd ~', 'bd ~ bd bd ~ bd bd ~'], s: ['~ sd ~ sd', '~ sd ~ [sd sd]', '~ sd [~ sd] sd'],
            h: ['[~ oh]*2', '[~ oh]*2', 'hh*8'], kg: 0.44, sg: 0.30, hg: 0.12
        },
        port_market: {
            tex: ['bell'], form: 'groove', pad: { t: 'triangle', a: 0.05, d: 0.4, r: 0.6, g: 0.17, st: '~ t ~ t ~ t ~ t' },
            bass: { t: 'triangle', d: 0.25, s: 0.2, lpf: 1100, g: 0.30, r: BASS_R },
            lead: { t: 'L', a: 0.01, d: 0.18, s: 0.1, del: 0.3, g: 0.14, f: 1 }, arp: { t: 'pulse', d: 0.14, g: 0.12, del: 0.3, f: 2 },
            k: ['bd ~ ~ ~ bd ~ ~ ~', 'bd ~ ~ ~ bd ~ bd ~', 'bd ~ bd ~ bd ~ ~ bd', 'bd ~ ~ bd ~ ~ bd ~'], s: ['~ ~ cp ~', '~ cp ~ cp', '~ ~ cp ~'],
            h: ['hh*4', 'hh*8', '~ hh ~ hh ~ hh ~ [hh hh]', 'hh*16'], kg: 0.34, sg: 0.20, hg: 0.10
        },
        port_shipyard: {
            tex: ['noise', 'drone'], form: 'groove', pad: { t: 'sawtooth', a: 0.3, r: 1, g: 0.12, lp: 0.5 },
            bass: { t: 'square', d: 0.12, s: 0.2, lpf: 500, g: 0.28, c: 6, r: ['t ~ ~ t ~ ~ t ~', 't ~ t ~ ~ t ~ ~', 't t ~ ~ t ~ ~ t'] },
            lead: { t: 'square', d: 0.1, s: 0.05, lpf: 1200, g: 0.10, del: 0.15, slow: 2, c: 5 }, arp: { t: 'square', d: 0.06, g: 0.08, lpf: 1500, f: 2, c: 5 },
            k: ['bd ~ ~ ~ bd ~ ~ ~', 'bd ~ bd ~ bd ~ bd ~', 'bd ~ ~ bd bd ~ ~ ~'], s: ['~ ~ ~ ~', '~ sd ~ ~', '~ ~ sd ~ ~ sd ~ ~'],
            h: ['~ ~ white ~', '~ white ~ white', 'white*4'], kg: 0.38, sg: 0.26, hg: 0.07
        },
        port_outfitter: {
            tex: ['drone'], form: 'groove', pad: { t: 'square', a: 0.2, r: 1, g: 0.10, lp: 0.45 },
            bass: { t: 'sawtooth', d: 0.14, s: 0.2, lpf: 700, g: 0.28, r: ['t t t t t t t t', 't ~ t t ~ t t ~', 't t ~ t t ~ t t'] },
            lead: { t: 'pulse', d: 0.12, s: 0.1, lpf: 2200, g: 0.11, del: 0.25 }, arp: { t: 'square', d: 0.07, g: 0.10, lpf: 2400, f: 2, del: 0.25 },
            k: ['bd ~ ~ ~ bd ~ ~ ~', 'bd ~ ~ ~ bd ~ ~ ~', 'bd*4'], s: ['~ ~ ~ ~', '~ cp ~ ~', '~ ~ ~ cp'], h: ['hh*8', 'hh*16', 'hh*16'], kg: 0.30, sg: 0.18, hg: 0.07
        },
        port_cantina: {
            tex: [], form: 'groove', jazz: true, pad: { t: 'triangle', a: 0.04, d: 0.35, r: 0.5, g: 0.16, st: '~ t ~ [t ~ t] ~ t ~ ~' },
            bass: { t: 'sine', d: 0.35, s: 0.4, lpf: 700, g: 0.34, walk: true, r: ['t ~ t ~ t ~ t ~'] },
            lead: { t: 'square', a: 0.03, d: 0.3, s: 0.3, r: 0.4, lpf: 1800, g: 0.11, del: 0.3, slow: 2 }, arp: { t: 'triangle', d: 0.25, g: 0.10, del: 0.35, slow: 2 },
            k: ['bd ~ ~ ~ ~ ~ ~ bd', 'bd ~ ~ ~ ~ ~ ~ bd', 'bd ~ ~ [~ bd] ~ ~ ~ ~'], s: ['~ ~ ~ ~', '~ sd ~ sd', '~ [~ sd] ~ sd'],
            h: ['hh@2 hh hh@2 hh hh@2 hh hh@2 hh', 'hh@2 hh hh@2 hh hh@2 hh hh@2 hh'], kg: 0.22, sg: 0.12, hg: 0.07, swing: true
        },
        port_admin: {
            tex: ['bell'], form: 'calm', pad: { t: 'sine', a: 1.2, r: 2.5, g: 0.16, lp: 0.6 },
            bass: { t: 'sine', d: 1.2, s: 0.6, lpf: 500, g: 0.22, r: ['t ~ ~ ~ ~ ~ ~ ~'] },
            lead: { t: 'sine', a: 0.1, d: 0.8, s: 0.2, r: 1, g: 0.10, del: 0.4, slow: 4 }, arp: { t: 'sine', d: 0.5, g: 0.08, del: 0.5, slow: 2 },
            h: ['~ ~ ~ ~ ~ ~ hh ~'], hg: 0.04
        },
        port_map: {
            tex: ['noise', 'drone', 'bell'], form: 'ambient', pad: { t: 'supersaw', a: 2.5, r: 4, g: 0.15, u: 2, lp: 0.7 },
            bass: { t: 'sine', d: 2, s: 0.7, lpf: 400, g: 0.20, r: ['t ~ ~ ~ ~ ~ ~ ~'] },
            lead: { t: 'sine', a: 0.5, d: 1.2, s: 0.3, r: 2, g: 0.09, del: 0.6, slow: 4 }, arp: { t: 'sine', d: 1.0, g: 0.07, del: 0.6, slow: 4 }
        },
        cruise: {
            tex: ['noise'], form: 'groove', pad: { t: 'P', a: 0.8, r: 2, g: 0.18 },
            bass: { t: 'triangle', d: 0.3, s: 0.2, lpf: 900, g: 0.30, r: BASS_R },
            lead: { t: 'L', d: 0.25, s: 0.1, del: 0.3, g: 0.14, f: 1 }, arp: { t: 'triangle', d: 0.2, g: 0.10, del: 0.4 },
            k: ['bd ~ ~ bd ~ ~ bd ~', 'bd ~ ~ bd ~ ~ bd ~', 'bd ~ ~ ~ bd ~ ~ ~'], h: ['~ hh ~ hh ~ hh ~ hh', '~ hh ~ hh ~ hh ~ hh', 'hh*8'], kg: 0.38, hg: 0.12
        },
        deep_space: {
            tex: ['noise', 'drone', 'bell'], form: 'ambient', pad: { t: 'sine', a: 3, r: 5, g: 0.18, lp: 0.5 },
            bass: { t: 'sine', d: 3, s: 0.8, lpf: 300, g: 0.20, r: ['t ~ ~ ~ ~ ~ ~ ~'] },
            lead: { t: 'sine', a: 1, d: 1.5, s: 0.2, r: 3, g: 0.08, del: 0.6, slow: 4 }, arp: { t: 'triangle', d: 0.9, g: 0.06, del: 0.6, slow: 4 }
        },
        approach: {
            tex: ['drone', 'bell'], form: 'groove', pad: { t: 'P', a: 0.9, r: 2, g: 0.17, lp: 0.8 },
            bass: { t: 'triangle', d: 0.5, s: 0.5, lpf: 700, g: 0.28, r: ['t ~ ~ ~ t ~ ~ ~', 't ~ ~ t ~ ~ t ~'] },
            lead: { t: 'L', a: 0.1, d: 0.3, s: 0.2, r: 1.2, del: 0.4, g: 0.12, slow: 2 }, arp: { t: 'triangle', d: 0.16, g: 0.12, del: 0.35 },
            k: ['bd ~ ~ ~ ~ ~ ~ ~', 'bd ~ ~ ~ bd ~ ~ ~'], h: ['~ hh ~ hh ~ hh ~ hh'], kg: 0.26, hg: 0.06
        },
        travel: {
            tex: ['noise'], form: 'drive', pad: { t: 'supersaw', a: 0.6, r: 1.5, g: 0.18, u: 3 },
            bass: { t: 'sawtooth', d: 0.12, s: 0.3, lpf: 1000, g: 0.26, r: ['t*8', 't t ~ t t ~ t t', 't ~ t t t ~ t t'] },
            lead: { t: 'L', d: 0.12, s: 0.2, del: 0.3, g: 0.12, f: 2 }, arp: { t: 'square', d: 0.08, g: 0.11, lpf: 3200, f: 2, del: 0.3 },
            k: ['bd ~ ~ ~ bd ~ ~ ~', 'bd ~ ~ ~ bd ~ ~ ~', 'bd*4'], h: ['hh*8', 'hh*8', 'hh*16'], kg: 0.34, hg: 0.10
        },
        tension: {
            tex: ['cluster', 'noise'], form: 'calm', pad: { t: 'sawtooth', a: 0.5, r: 1.5, g: 0.20, lp: 0.3 },
            bass: { t: 'sawtooth', d: 0.6, s: 1, lpf: 350, g: 0.26, r: ['t ~ ~ ~ ~ ~ ~ ~', 't ~ ~ ~ ~ ~ t ~'] },
            lead: { t: 'L', a: 0.2, r: 1, lpf: 1800, g: 0.14, slow: 2, f: 1 }, arp: { t: 'sine', d: 0.3, g: 0.08, del: 0.4, slow: 2 },
            k: ['bd ~ ~ ~ ~ ~ bd ~', 'bd ~ ~ ~ ~ ~ bd ~'], h: ['hh*16'], kg: 0.34, hg: 0.10, ghost: true
        },
        combat: {
            tex: [], form: 'battle', pad: { t: 'supersaw', a: 0.01, d: 0.2, r: 0.2, g: 0.20, u: 3, st: 't ~ ~ t ~ ~ t ~' },
            bass: { t: 'sawtooth', d: 0.14, s: 0.2, lpf: 1200, g: 0.34, r: ['t t ~ t t ~ t t', 't t ~ t t ~ t t', 't t t ~ t t ~ t'] },
            lead: { t: 'L', d: 0.12, s: 0.3, del: 0.25, g: 0.15, f: 2 }, arp: { t: 'square', d: 0.07, g: 0.10, f: 2, lpf: 3000 },
            k: ['bd*4', 'bd*4', 'bd [bd bd] bd bd'], s: ['~ sd ~ sd', '~ sd ~ sd', '~ sd ~ [sd sd]'], h: ['hh*8', 'hh*16', 'hh*16'], kg: 0.48, sg: 0.38, hg: 0.12
        },
        combat_heavy: {
            tex: [], form: 'battle', dark: true, pad: { t: 'supersaw', a: 0.01, d: 0.2, r: 0.2, g: 0.22, u: 4, st: 't ~ t ~ t ~ t ~' },
            bass: { t: 'sawtooth', d: 0.1, s: 0.3, lpf: 1500, g: 0.36, r: ['t*8', 't t t ~ t t t ~', 't*8'] },
            lead: { t: 'L', d: 0.1, s: 0.3, del: 0.2, g: 0.16, f: 2 }, arp: { t: 'square', d: 0.06, g: 0.12, f: 2, lpf: 3600 },
            k: ['bd*4', 'bd*4', 'bd*8'], s: ['~ sd ~ sd', '[~ sd]*2', '~ sd [sd sd] sd'], h: ['hh*16', 'hh*16', 'hh*16'], kg: 0.50, sg: 0.40, hg: 0.13
        },
        victory: {
            tex: ['bell'], form: 'victory', bright: true, pad: { t: 'supersaw', a: 0.3, r: 2.5, g: 0.26, u: 4, lp: 1 },
            bass: { t: 'sine', d: 0.8, s: 0.5, lpf: 800, g: 0.30, r: ['t ~ ~ ~ ~ ~ ~ ~', 't ~ ~ ~ t ~ ~ ~'] },
            lead: { t: 'L', a: 0.04, r: 0.8, del: 0.3, g: 0.18, f: 1 }, arp: { t: 'triangle', d: 0.2, g: 0.15, del: 0.3 },
            k: ['bd ~ ~ ~ bd ~ ~ ~', 'bd ~ ~ ~ bd ~ ~ ~'], s: ['~ ~ cp ~', '~ ~ cp ~'], kg: 0.36, sg: 0.20
        },
        hyper: {
            tex: ['noise'], form: 'drive', pad: { t: 'supersaw', a: 0.4, r: 1, g: 0.22, u: 4, lp: 1.3 },
            bass: { t: 'sawtooth', d: 0.1, s: 0.3, lpf: 1200, g: 0.28, r: ['t*8', 't*8', 't t t ~ t t t ~'] },
            lead: { t: 'L', d: 0.1, s: 0.2, del: 0.3, g: 0.12, f: 2 }, arp: { t: 'square', d: 0.08, g: 0.12, f: 2, lpf: 5000 },
            k: ['bd*2', 'bd*2', 'bd*4'], h: ['hh*8', 'hh*8', 'hh*16'], kg: 0.40, hg: 0.12
        },
        win: {
            tex: ['bell'], form: 'drive', bright: true, pad: { t: 'supersaw', a: 0.3, r: 2.5, g: 0.26, u: 4, lp: 1 },
            bass: { t: 'sine', d: 0.8, s: 0.5, lpf: 800, g: 0.30, r: ['t ~ ~ ~ ~ ~ ~ ~', 't ~ ~ ~ t ~ ~ ~', 't ~ t ~ ~ ~ ~ ~'] },
            lead: { t: 'L', a: 0.04, r: 0.8, del: 0.3, g: 0.18, f: 1 }, arp: { t: 'triangle', d: 0.2, g: 0.16, del: 0.3 },
            k: ['bd ~ ~ ~ bd ~ ~ ~', 'bd ~ ~ ~ bd ~ ~ ~'], s: ['~ ~ cp ~', '~ ~ cp ~'], kg: 0.36, sg: 0.18
        },
        loss: {
            tex: ['noise', 'drone'], form: 'ambient', dark: true, pad: { t: 'sine', a: 2, r: 4, g: 0.24, lp: 0.4 },
            bass: { t: 'sine', d: 2, s: 1, r: ['t ~ ~ ~ ~ ~ ~ ~'], lpf: 500, g: 0.26 },
            lead: { t: 'triangle', a: 0.4, r: 2, del: 0.5, g: 0.12, slow: 4 }, arp: { t: 'sine', d: 0.6, g: 0.08, del: 0.5, slow: 4 }
        }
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

    // The faction (archetype and galaxy) fixes key, mode, tempo, the first eight chords, the first motif and the arpeggio.
    // The system adds the second half of the chords, the bridge chords, the second motif, the groove and a small tempo shift.
    function paramsFor(seed, g, archetype, sys) {
        const id = normaliseArchetype(archetype);
        const a = ARCHETYPES[id];
        const r = ST.rng.stream(seed, 'music', g, id);
        const rootNote = r.pick(ROOTS);
        const cpm = round((a.bpm + r.irange(-6, 6)) / 4, 2);
        let lpfLo = Math.round(a.lpfLo * r.range(0.9, 1.1) / 10) * 10;
        let lpfHi = Math.round(a.lpfHi * r.range(0.9, 1.1) / 10) * 10;
        if (lpfLo >= lpfHi) lpfHi = lpfLo + 400;
        const room = round(clamp(a.room + r.range(-0.05, 0.05), 0.1, 0.85), 2);
        const base = r.pick(PROGS).slice();
        const arp = r.pick(ARPS).slice();
        const motif = makeMotif(r);
        const rs = ST.rng.stream(seed, 'music-sys', g, id, sys === undefined || sys === null ? 0 : sys);
        const second = base.slice();
        second[1] = rs.pick([1, 2, 3, 4, 5, 6]);
        second[2] = rs.pick([2, 3, 4, 5, 6]);
        second[3] = rs.pick([3, 4, 4, 5]);
        const prog = base.concat(second);
        const bridge = [base[2], base[3], base[0], rs.pick([1, 3, 5]), base[1], rs.pick([2, 4, 6]), base[3], 4];
        const motif2 = makeMotif(rs);
        const groove = rs.irange(0, 3);
        const cpm2 = round(clamp(cpm + rs.pick([-0.5, 0, 0.5]), 12, 36), 2);
        return {
            archetype: id, root: rootNote, mode: a.mode, cpm: cpm2, prog: prog, prog2: bridge, motif: motif, motif2: motif2, arp: arp,
            lead: a.lead, pad: a.pad, lpfLo: lpfLo, lpfHi: lpfHi, room: room, groove: groove, master: 1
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
        if (!isList(p.prog, 8, 0, 6) || !isList(p.prog2, 8, 0, 6)) throw new Error('bad music progression');
        if (!isList(p.motif, 8, -1, 7) || !isList(p.motif2, 8, -1, 7)) throw new Error('bad music motif');
        if (!isList(p.arp, 8, 0, 9)) throw new Error('bad music arpeggio');
        if (!isInt(p.groove, 0, 3)) throw new Error('bad music groove');
        if (p.port !== undefined && p.port !== null && PORT_TYPES.indexOf(p.port) < 0) throw new Error('bad music port type');
    }

    function modeFor(situation, kit, mode, type) {
        if (situation === 'port_pirate' || type === 'pirate') return 'phrygian';
        if (kit.bright && BRIGHT.indexOf(mode) < 0) return 'major';
        if (kit.dark && DARK.indexOf(mode) < 0) return 'minor';
        if (situation === 'tension' && BRIGHT.indexOf(mode) >= 0) return 'dorian';
        if (kit.jazz) return BRIGHT.indexOf(mode) >= 0 ? 'mixolydian' : 'dorian';
        return mode;
    }

    // The port type colours every hub screen: the pirate port is hard and phrygian, the frontier port sparse and soft, the core port bright.
    function colour(situation, p) {
        const implied = { port_core: 'core', port_frontier: 'frontier', port_pirate: 'pirate' };
        const type = implied[situation] || (situation.indexOf('port_') === 0 && PORT_TYPES.indexOf(p.port) >= 0 ? p.port : null);
        const o = { type: type, mode: p.mode, lead: p.lead, pad: p.pad, lo: p.lpfLo, hi: p.lpfHi, room: p.room, tempo: 1, bassT: null };
        if (type === 'core') { o.hi = Math.round(p.lpfHi * 1.15); o.room = round(p.room * 0.9, 2); }
        else if (type === 'frontier') { o.hi = Math.round(p.lpfHi * 0.85); o.room = round(clamp(p.room + 0.1, 0.1, 0.85), 2); o.tempo = 0.94; o.pad = 'sine'; }
        else if (type === 'pirate') { o.mode = 'phrygian'; o.tempo = 1.08; o.lead = 'square'; o.pad = 'sawtooth'; o.bassT = 'sawtooth'; o.room = round(p.room * 0.7, 2); }
        return o;
    }

    function arrangementOf(situation, params) {
        const kit = KITS[situation];
        const c = colour(situation, params);
        const form = FORMS[kit.form];
        const cpm = clamp(round(params.cpm * TEMPO[situation] * c.tempo, 2), 14, 44);
        const cycles = form.length * SECTION_CYCLES;
        return { form: form, sections: form.length, cpm: cpm, cycles: cycles, seconds: round(cycles * 60 / cpm, 1) };
    }

    function chordsOf(prog) { return '<' + prog.map(function (d) { return '[' + d + ',' + (d + 2) + ',' + (d + 4) + ']'; }).join(' ') + '>'; }
    function rootsOf(prog) { return '<' + prog.join(' ') + '>'; }
    function stepsOf(m) { return m.map(function (d) { return d < 0 ? '~' : String(d); }).join(' '); }
    function pickAt(list, level, groove) {
        if (!list || !list.length) return null;
        if (level <= 1 || list.length === 1) return list[0];
        return list[1 + (groove % (list.length - 1))];
    }

    // Each role returns Strudel code for one level, or null where the kit has no such instrument. Bus numbers keep reverb and delay apart.
    function makeRoles(situation, kit, p, c, mode, gm) {
        const G = function (x) { return (x * gm).toFixed(3); };
        const S = p.root + '3:' + mode, SL = p.root + '2:' + mode, SH = p.root + '4:' + mode;
        const lead = kit.lead && kit.lead.t === 'L' ? c.lead : (kit.lead && kit.lead.t);
        const pad = kit.pad && kit.pad.t === 'P' ? c.pad : (kit.pad && kit.pad.t);
        const mid = function (lo, hi, k) { return Math.round(lo + (hi - lo) * k); };
        const crush = function (o) { return o && o.c ? '.crush(' + o.c + ')' : ''; };
        const roles = {};
        roles.pad = function (lvl, q) {
            const k = kit.pad, prog = q ? p.prog2 : p.prog;
            const hi = mid(c.lo, c.hi, (k.lp === undefined ? 1 : k.lp) * (lvl > 1 ? 1 : 0.6));
            let code = 'n("' + chordsOf(prog) + '")' + (k.st && lvl > 1 ? '.struct("' + k.st + '")' : '') + '.scale("' + S + '").s("' + pad + '")';
            if (k.u) code += '.unison(' + k.u + ')';
            code += '.attack(' + k.a + ')' + (k.d ? '.decay(' + k.d + ').sustain(.4)' : '.sustain(.7)') + '.release(' + k.r + ')';
            return code + '.lpf(perlin.range(' + c.lo + ', ' + Math.max(hi, c.lo + 100) + ').slow(8)).room(' + c.room + ').gain(' + G(k.g * (lvl > 1 ? 1 : 0.7)) + ').orbit(1)';
        };
        roles.bass = function (lvl, q) {
            const k = kit.bass, prog = q ? p.prog2 : p.prog;
            let seq = '<' + prog.join(' ') + '>';
            let rhythm = pickAt(k.r, lvl, p.groove + (q ? 1 : 0));
            if (k.walk) { seq = '<' + prog.map(function (d) { return '[' + d + ' ' + (d + 2) + ' ' + (d + 4) + ' ' + (d + 3) + ']'; }).join(' ') + '>'; rhythm = lvl > 1 ? 't t t t' : 't ~ t ~'; }
            return 'n("' + seq + '").struct("' + rhythm + '").scale("' + SL + '").s("' + (c.bassT && !k.walk ? c.bassT : k.t) + '").decay(' + k.d + ').sustain(' + k.s + ')'
                + '.lpf(' + (lvl > 1 ? k.lpf : Math.round(k.lpf * 0.7)) + ')' + crush(k) + '.gain(' + G(k.g * (lvl > 1 ? 1 : 0.75)) + ').orbit(2)';
        };
        roles.lead = function (lvl, q) {
            const k = kit.lead;
            const motif = lvl === 2 ? p.motif2 : p.motif;
            let code = 'n("' + stepsOf(motif) + '")';
            if (lvl === 2) code += '.add(n("' + rootsOf(q ? p.prog2 : p.prog) + '"))';
            else if (lvl === 3) code += '.add(n(7))';
            code += '.scale("' + SH + '").s("' + lead + '")';
            if (k.a) code += '.attack(' + k.a + ')';
            if (k.d) code += '.decay(' + k.d + ').sustain(' + (k.s === undefined ? 0.1 : k.s) + ')';
            code += '.release(' + (k.r || 0.5) + ')' + crush(k);
            const slow = k.slow && lvl < 2 ? k.slow : 1;
            if (slow > 1) code += '.slow(' + slow + ')';
            else if (k.f && lvl > 1) code += '.every(4, x => x.fast(' + k.f + '))';
            if (k.lpf) code += '.lpf(' + k.lpf + ')'; else code += '.lpf(' + Math.min(c.hi, 3000) + ')';
            if (k.del) code += '.delay(' + k.del + ').delayfeedback(.35)';
            return code + '.pan(sine.range(.3, .7).slow(6)).room(' + c.room + ').gain(' + G(k.g * (lvl === 1 ? 0.8 : 1)) + ').orbit(3)';
        };
        roles.arp = function (lvl, q) {
            const k = kit.arp, prog = q ? p.prog2 : p.prog;
            let code = 'n("' + p.arp.join(' ') + '").add(n("' + rootsOf(prog) + '")).scale("' + SH + '").s("' + k.t + '").decay(' + k.d + ').sustain(0)' + crush(k);
            const slow = k.slow && lvl < 2 ? k.slow : 1;
            if (slow > 1) code += '.slow(' + slow + ')';
            else if (k.f && lvl > 1) code += '.fast(' + k.f + ')';
            if (k.lpf) code += '.lpf(' + k.lpf + ')';
            else code += '.lpf(perlin.range(' + c.lo + ', ' + c.hi + ').slow(6))';
            if (k.del) code += '.delay(' + k.del + ').delayfeedback(.4)';
            return code + '.degradeBy(' + (lvl > 1 ? '.1' : '.35') + ').pan(sine.range(.25, .75).slow(8)).gain(' + G(k.g * (lvl > 1 ? 1 : 0.7)) + ').orbit(4)';
        };
        roles.kick = function (lvl) {
            const pat = pickAt(kit.k, lvl, p.groove);
            if (!pat) return null;
            const fill = lvl > 1 ? '.lastOf(8, x => s("bd*8").gain(' + G(kit.kg * 0.8) + '))' : '';
            return 's("' + pat + '").gain(' + G(kit.kg * (lvl > 1 ? 1 : 0.8)) + ')' + fill + '.orbit(5)';
        };
        roles.snr = function (lvl) {
            const pat = pickAt(kit.s, lvl, p.groove);
            if (!pat || !kit.sg) return null;
            const fill = lvl > 1 ? '.lastOf(4, x => s("[sd sd sd sd]*2").gain(' + G(kit.sg * 0.7) + ')).lastOf(8, x => s("sd*16").gain(' + G(kit.sg * 0.6) + '))' : '';
            return 's("' + pat + '").room(.2).gain(' + G(kit.sg * (lvl > 1 ? 1 : 0.7)) + ')' + fill + '.orbit(5)';
        };
        roles.hat = function (lvl) {
            const pat = pickAt(kit.h, lvl, p.groove);
            if (!pat || !kit.hg) return null;
            const gain = kit.ghost ? 'perlin.range(0, ' + G(kit.hg) + ').fast(2)' : (lvl > 1 ? 'perlin.range(' + G(kit.hg * 0.6) + ', ' + G(kit.hg * 1.3) + ')' : G(kit.hg * 0.7));
            const noise = pat.indexOf('white') >= 0;
            return 's("' + pat + '")' + (noise ? '.decay(.05).sustain(0)' : '') + (kit.swing ? '.swingBy(1/3, 4)' : '') + '.hpf(' + (noise ? 1800 : 6000) + ').degradeBy(' + (lvl > 1 ? '.08' : '.2') + ').gain(' + gain + ').orbit(5)';
        };
        roles.tex = function (lvl) {
            const parts = [];
            kit.tex.forEach(function (name) {
                const v = lvl > 1 ? 1 : 0.7;
                if (name === 'noise') parts.push('s("pink").slow(4).attack(2).release(3).lpf(sine.range(300, 1500).slow(16)).pan(sine.range(.2, .8).slow(11)).gain(' + G(0.05 * v) + ').orbit(6)');
                else if (name === 'drone') parts.push('n("[0,4]").scale("' + SL + '").s("sine").slow(8).attack(2).release(3).gain(' + G(0.12 * v) + ').orbit(6)');
                else if (name === 'cluster') parts.push('n("[0,1]").slow(2).scale("' + SH + '").s("sine").attack(2).sustain(1).release(2).gain(' + G(0.08 * v) + ').orbit(6)');
                else if (name === 'bell') parts.push('n("0 ~ ~ ~ 4 ~ 2 ~").add(n("' + rootsOf(p.prog.slice(0, 4)) + '")).slow(2).scale("' + SH + '").s("sine").decay(1.4).sustain(0).delay(.55).delayfeedback(.5).room(.8).degradeBy(.3).gain(' + G(0.09 * v) + ').orbit(6)');
            });
            return parts.length ? 'stack(' + parts.join(', ') + ')' : null;
        };
        return roles;
    }

    function build(situation, params) {
        if (typeof situation !== 'string' || !Object.prototype.hasOwnProperty.call(KITS, situation)) {
            throw new Error('unknown music situation: ' + String(situation));
        }
        validate(params);
        const kit = KITS[situation];
        const c = colour(situation, params);
        const mode = modeFor(situation, kit, c.mode, c.type);
        const pl = arrangementOf(situation, params);
        const master = clamp(params.master === undefined || params.master === null ? 1 : params.master, 0, 1);
        const roles = makeRoles(situation, kit, params, c, mode, master);
        const order = ['pad', 'bass', 'lead', 'arp', 'kick', 'snr', 'hat', 'tex'];
        const defs = [], lines = [];
        order.forEach(function (role, ri) {
            const names = {}, segs = [];
            pl.form.split('').forEach(function (letter) {
                const d = SECTIONS[letter].split('').map(Number);
                const level = d[ri], q = d[8] === 1 && ri < 4 && (ri !== 2 || level === 2) ? 1 : 0;
                let name = null;
                if (level > 0) {
                    const key = role + level + (q ? 'q' : '');
                    if (!Object.prototype.hasOwnProperty.call(names, key)) {
                        const code = roles[role](level, q);
                        names[key] = code === null ? null : 'x' + role + level + (q ? 'q' : '');
                        if (code !== null) defs.push('const ' + names[key] + ' = ' + code + ';');
                    }
                    name = names[key];
                }
                const last = segs.length ? segs[segs.length - 1] : null;
                if (last && last.name === name) last.n += SECTION_CYCLES; else segs.push({ name: name, n: SECTION_CYCLES });
            });
            if (segs.every(function (s) { return s.name === null; })) return;
            lines.push('arrange(' + segs.map(function (s) { return '[' + s.n + ', ' + (s.name || 'silence') + ']'; }).join(', ') + ')');
        });
        const out = 'setcpm(' + pl.cpm + ')\n' + defs.join('\n') + '\nstack(\n  ' + lines.join(',\n  ') + '\n)';
        if (out.length > MAX_BYTES) throw new Error('music code too long');
        return out;
    }

    function plan(situation, params) {
        if (typeof situation !== 'string' || !Object.prototype.hasOwnProperty.call(KITS, situation)) throw new Error('unknown music situation: ' + String(situation));
        validate(params);
        return arrangementOf(situation, params);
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
        PORT_TYPES: PORT_TYPES,
        MIN_SECONDS: MIN_SECONDS,
        SECTION_CYCLES: SECTION_CYCLES,
        paramsFor: paramsFor,
        build: build,
        plan: plan,
        portSituation: portSituation,
        flightSituation: flightSituation
    };
})(typeof window !== 'undefined' ? window : globalThis);
