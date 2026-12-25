// Route each phase of the visible break to its own recorded perspective.
// A landing is driven by the settle event, never by a guessed drop time.
export function structureSound(e, dist, play) {
    const rate = 0.94 + Math.abs(e.z % 5) * 0.029;
    if (e.type === 'spall') {
        if (dist < 18) play('stone2', 0.37, Math.min(0.28, e.duration * 0.6), 0.85 * rate);
    } else if (e.type === 'timber') {
        if (dist < 45) {
            play('trunk-snap', 1.07, 0, rate * 0.85);
            play('timber', 0.54, 0.13, rate);
        }
    } else if (e.type === 'strain') {
        if (dist < 45) play('strain', 1.08, 0, rate);
    } else if (e.type === 'settle' && e.code === 'timber') {
        if (dist < 38) play('branches', 0.93, 0, rate);
    } else if (dist < (e.whole ? 78 : 42)) {
        if (e.type === 'collapse') {
            // Each recording carries its own debris cascade. Keep the final
            // contact tied to the simulation even for very short drops.
            play('fall', e.whole ? 1.46 : 0.78, 0, e.whole ? rate * 0.96 : rate * 1.04);
            if (e.panes.length) play('glass', 0.49, 0.06, 0.93);
        } else if (e.type === 'settle') {
            play('impact', e.whole ? 0.96 : 0.54, 0, rate * (e.whole ? 0.92 : 1.04));
            play('rubble', 0.27, 0.18, rate * 0.9);
        }
    }
}
