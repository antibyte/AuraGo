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
            play('fall', e.whole ? 1.46 : 0.78, 0, Math.min(1.3, Math.max(0.82, 1.87 / e.duration)));
            if (e.panes.length) play('glass', 0.49, 0.06, 0.93);
            play('rubble', 0.57, e.duration * 0.55, rate);
        } else if (e.type === 'settle') {
            play('impact', e.whole ? 1.42 : 0.84, 0, e.whole ? 0.94 : 1.13);
            play('rubble', 0.44, 0.18, rate * 0.9);
        }
    }
}
