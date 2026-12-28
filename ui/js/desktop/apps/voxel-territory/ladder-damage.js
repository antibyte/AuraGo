import { applyCut, bounds, FALL, LADDER, overlaps } from './erosion.js';
import { ladderLayout } from './rungs.js';

function sever(g, l, frame) {
    applyCut(g.world, [...frame, l.tag, LADDER]);
    for (const a of g.actors) {
        if (a.perch?.lift === l) {
            a.perch = a.way = a.recover = null;
            a.seekAt = g.time + 3;
        }
        if (a.landingAt === l || a.topOut === l) {
            a.landingAt = a.topOut = null;
            a.landingDelay = 0;
        }
        if (a.rungs !== l && a.crossing?.ladder !== l) continue;
        a.rungs = a.way = a.crossing = null;
        a.climbing = false;
        a.apex = a.y;
        a.vy = 0;
    }
}

// Shafts and bridge ladders have one continuous pair of rails. A severed
// span has no second set of wall anchors like the exterior brackets.
function shaft(l) {
    const { x, top } = ladderLayout(l);
    return [x - 0.21, 0, l.z - 0.57, x + 0.21, top + 1.1, l.z + 0.57];
}

export function removeLadder(g, l) {
    if (l.gaps) return;
    const frame = shaft(l);
    if (l.side) {
        frame[0] = Math.min(l.x, l.exitX) - 0.2;
        frame[3] = Math.max(l.x, l.exitX) + 0.2;
    }
    sever(g, l, frame);
}

// A roof ladder has two long rails and bracket pairs every 1.6 m. Retain
// sections still anchored above or below the gap, never a floating stub.
export function damageLadders(g, first, panels = [], blast) {
    const w = g.world;
    const end = w.cuts.length;
    // Ground cuts cannot break ladder brackets. Skip long runs of crater
    // strips once, while still testing direct blasts and panel damage.
    while (first < end && w.cuts[first][7] !== FALL && w.cuts[first][7] !== 2) first++;
    for (const l of w.rungSets) {
        if (!l.side) {
            if (l.gaps) continue;
            const frame = shaft(l);
            const direct = blast && blast.y >= 0 && blast.y < frame[4] &&
                Math.hypot(blast.x - (frame[0] + frame[3]) / 2, Math.max(0, Math.abs(blast.z - l.z) - 0.48)) < 0.45;
            if (direct) sever(g, l, frame);
            else for (let i = first; i < end; i++) {
                const c = w.cuts[i];
                // Wall cuts extend beyond the plaster to take off trim. They
                // must not sever an independently supported shaft behind it.
                const part = w.walls[c[6]];
                if ((c[7] === FALL || (c[7] === 2 && (part?.kind === 'landing' ||
                    (l.deck && part?.kind === 'trim')))) && overlaps(c, frame)) {
                    sever(g, l, frame);
                    break;
                }
            }
            continue;
        }
        const top = l.levels[0];
        const brackets = [l.wall - 0.21, 0, l.z - 0.52, l.wall + 0.21, top, l.z + 0.52];
        const frame = [Math.min(l.x, l.exitX) - 0.2, 0, l.z - 0.56,
            Math.max(l.x, l.exitX) + 0.2, top + 1.1, l.z + 0.56];
        let low = Infinity, high = -Infinity;
        function lose(a, b) {
            low = Math.min(low, a);
            high = Math.max(high, b);
        }
        for (let i = first; i < end; i++) {
            const c = w.cuts[i];
            if (c[7] === FALL && overlaps(frame, c)) lose(c[1], c[4]);
            if (c[7] !== 2) continue;
            if (w.walls[c[6]]?.kind === 'landing' && overlaps(frame, c) && c[4] >= top)
                lose(top - 0.35, top + 1.1);
            if (!overlaps(brackets, c)) continue;
            const kind = w.walls[c[6]]?.kind;
            if (kind === 'lowerWall' || kind === 'sill' || kind === 'upperWall') lose(c[1], c[4]);
        }
        for (const b of panels)
            if (b.kind === 'panel' && overlaps(brackets, bounds(b))) lose(b.y, b.y + b.h);
        // A direct hit on the exposed rungs can miss the wall behind them.
        if (blast && blast.y >= 0) {
            const rail = l.x + (l.side > 0 ? -0.3 : 0.48);
            const d = Math.hypot(blast.x - rail, Math.max(0, Math.abs(blast.z - l.z) - 0.46));
            if (d < 0.85 && blast.y < top + 1.2) lose(blast.y - 0.8, blast.y + 0.8);
        }
        if (high <= low) continue;
        low = low < 1.25 ? 0 : low - 0.16;
        high = high > top - 1.6 ? top + 1.1 : high + 0.16;
        for (const [a, b] of l.gaps || []) {
            if (a > high + 1.6 || b < low - 1.6) continue;
            low = Math.min(a, low);
            high = Math.max(b, high);
        }
        if (l.gaps?.some(([a, b]) => low >= a && high <= b)) continue;
        frame[1] = low;
        frame[4] = high;
        sever(g, l, frame);
    }
}
