(function () {
    'use strict';

    // Incidents: every half minute something happens on the paper stage that nobody asked for. Each one is a function of its age,
    // sets the moments that other figures react to (`s.lift`, `s.nose`, `s.tickle`) and is over when it returns.

    const { clamp, mix, smooth, hash, swell, hop } = window.AuraPaperTheatrePlan;
    const EVERY = 27, FIRST = 13, HAND = 236;

    const GAGS = [
        { id: 'ufo', long: 13, draw(b, plan, s, q, t) {                    // a flying teacup borrows the cow and gives it back upside down
            const cow = s.cow || [plan.W * .5, plan.F * .45], high = Math.max(cow[1] - 330, 70), here = [cow[0], high + 9 * Math.sin(t * 2.3)], from = [plan.W + 160, -90], to = [-190, -60];
            const come = smooth(q / 2.4), go = smooth((q - 10.4) / 2.2), x = mix(mix(from[0], here[0], come), to[0], go), y = mix(mix(from[1], here[1], come), to[1], go) - 50 * Math.sin(Math.PI * come), taken = smooth((q - 3) / 1.5) - smooth((q - 8.2) / 1.4);
            s.lift = clamp(taken, 0, 1); s.liftHigh = cow[1] - high - 20;
            if (q > 2.6 && q < 10) b.beam(x, y + 34, 26, 96, cow[1] - y - 20, .82 * swell(q, 2.6, .3, 6.6, .3));
            b.sprite('ufo', x, y, { scale: plan.narrow ? .8 : 1.05, turn: .12 * Math.sin(t * 1.9) + (go - (1 - come)) * -.3, depth: 1.6 });
            if (q > 5 && q < 8) b.sprite('and', x + 100, y - 40, { scale: smooth((q - 5) * 4) * smooth((8 - q) * 4), turn: .2 * Math.sin(t * 6) });
        } },
        { id: 'pig', long: 9, draw(b, plan, s, q, t) {                     // the pig pilot flies a loop
            const k = q / 9, x = mix(plan.W + 150, -190, k), loop = swell(k, .3, .001, .3, .001) ? (k - .3) / .3 * Math.PI * 2 : 0, y = plan.F * .3 + 40 * Math.sin(q * 1.4) - 110 * (1 - Math.cos(loop)), xx = x + 110 * Math.sin(loop);
            for (let i = 1; i < 5; i++) b.sprite('streak', xx + 60 + i * 120 * Math.cos(loop * .4), y + 12 * Math.sin(q * 3 - i), { scale: .34 - i * .05, depth: .5 });
            window.AuraPaperTheatreCast.winged(b, 'pig', xx, y, 1, t, -loop + .1 * Math.sin(q * 3), 1);
        } },
        { id: 'balloon', long: 16, draw(b, plan, s, q, t) { const k = q / 16; b.sprite('balloon', plan.L + (plan.W - plan.L) * (.3 + .3 * k) + 30 * Math.sin(q * .7), mix(plan.F + 130, -130, k), { scale: 1.06, turn: .09 * Math.sin(q * 1.1), depth: 1.6 }); } },
        { id: 'duster', long: 8, draw(b, plan, s, q, t) {                  // housekeeping comes for the sun and the moon
            const p = plan.sky, down = swell(q, 0, .8, 4.2, .9), rub = Math.sin(t * 9), x = p.x + 46 * rub * p.scale, y = p.y - 250 * p.scale - (1 - down) * 360;
            s.tickle = q > 1.2 && q < 6.6 ? swell(q, 1.2, 1.4, 1.6, 2) : 0;
            b.sprite('duster', x, y, { scale: 1.02, turn: rub * .15, depth: 1.8 });
            if (q > 1) for (let i = 0; i < 12; i++) { const a = q - 1 - i * .34; if (a > 0 && a < 1.6) b.sprite('scrap' + (1 + i % 4), p.x + (hash(i) - .5) * 260, p.y + 40 + 150 * a * a, { scale: .5, turn: a * 6 * (hash(i + 9) - .5) }); }
            if (q > 5 && q < 6.8) b.sprite('star', p.x - 130 * p.scale, p.y + 90 * p.scale, { scale: smooth((q - 5) * 6) * smooth((6.8 - q) * 5) * .9, turn: .2 });
        } },
        { id: 'poke', long: 7.5, draw(b, plan, s, q, t) {                  // a stranger's finger wants to know whether the professor is real
            const p = plan.professor, tip = p.x - 84 * p.scale, far = 1 - swell(q, 0, 1.1, 4.6, .8), stab = Math.max(0, Math.sin((q - 1.4) * 4.2)) * (q > 1.4 && q < 5.4 ? 1 : 0);
            s.nose = stab * .8;
            b.sprite('point', tip - far * 460 - 46 + 58 * stab, p.y - 186 * p.scale, { scale: 1.06, turn: -.12 + .06 * stab, depth: 1.8 });
            if (stab > .7) b.sprite('bolt', tip - 6, p.y - 262 * p.scale, { scale: 1.1, turn: .3 });
        } },
        { id: 'sardines', long: 11, draw(b, plan, s, q, t) {               // light showers, umbrella advised
            const cow = s.cow || [0, 0], shade = swell(q, .3, .8, 8, .8);
            for (let i = 0; i < 44; i++) {
                const a = q - .8 - hash(i * 1.9) * 6.6; if (a < 0) continue;
                const x = plan.L * .4 + hash(i * 3.7) * (plan.W - plan.L * .4), y = -30 + 250 * a + 160 * a * a; if (y > plan.F + 30) continue;
                b.sprite('sardine', x + 12 * Math.sin(a * 5 + i), y, { turn: 1.3 + .7 * Math.sin(a * 6 + i * 2), scale: .9 + .4 * hash(i) });
            }
            const y = cow[1] - 300 - (1 - shade) * 420; b.sprite('umbrella', cow[0] + 6, y, { scale: 1.25, turn: .1 * Math.sin(t * 4) }); b.sprite('hand', cow[0] + 6, y + 6, { scale: .95, turn: .06 * Math.sin(t * 2), depth: 1.4 });
        } },
        { id: 'fishmonger', long: 12, draw(b, plan, s, q, t) {             // the hatted fish takes the air route
            for (let i = 0; i < 3; i++) { const k = (q - i * 1.1) / 9.4; if (k > 0 && k < 1) window.AuraPaperTheatreCast.winged(b, 'dandy', mix(-160, plan.W + 160, k), plan.F * (.24 + .12 * i) - 90 * Math.sin(k * Math.PI) + 16 * Math.sin(q * 2 + i), .9 - i * .14, t + i, -.12 + .1 * Math.sin(q * 1.6 + i), 1); }
        } }
    ];

    function moment(t, s) {                                                // the incident of this moment, or none
        if (s.gag) { const q = t - s.gag.at, g = GAGS[s.gag.index]; if (q >= 0 && q < g.long) return [g, q]; if (q >= g.long) s.gag = null; }
        const n = Math.floor((t - FIRST) / EVERY), q = t - FIRST - n * EVERY;
        if (n < 0) return null;
        const g = GAGS[(n * 3 + Math.floor(n / GAGS.length)) % GAGS.length];
        return q < g.long ? [g, q] : null;
    }
    function draw(b, plan, s, t) {
        s.lift = s.nose = s.tickle = 0;
        const now = moment(t, s); s.playing = now ? now[0].id : '';
        return now ? () => now[0].draw(b, plan, s, now[1], t) : null;
    }

    window.AuraPaperTheatreGags = Object.freeze({ draw, names: GAGS.map(g => g.id) });
})();
