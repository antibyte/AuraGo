// Milliseconds into the two CC0 takes at which to start, then tail length.
// Align the heel transients and lose the late scuffs that sound like an
// extra step at running speed. The unedited takes still serve other effects.
const cuts = {
    stone: [0, 11, 345],
    wood: [28, 17, 246],
    sand: [15, 5, 394],
    snow: [0, 11, 480],
};

// Keep the same boot on both sides. A little more of the second recording
// changes the sole texture without changing the heel sound every other step.
export function stepBuffer(context, surface, take, first, second, sole) {
    if (!first || !second) return first || second;
    const [start, other, duration] = cuts[surface];
    const rate = first.sampleRate;
    const out = context.createBuffer(1, Math.round(duration * rate / 1000), rate);
    const samples = out.getChannelData(0), a = first.getChannelData(0), b = second.getChannelData(0);
    const i0 = Math.round(start * rate / 1000), j0 = Math.round(other * rate / 1000);
    const blend = [0.06, 0.94, 0.21, 0.73][take];
    // Low frequencies from one recorded heel give the boot a consistent weight.
    const heel = sole?.getChannelData(0), offset = Math.round(0.031 * rate);
    const body = 1 - Math.exp(-2 * Math.PI * 610 / rate);
    const lowpass = 1 - Math.exp(-2 * Math.PI * 6800 / rate);
    let energy = 0, peak = 0, low = 0, base = 0;
    for (let i = 0; i < samples.length; i++) {
        const x = (a[i + i0] || 0) * (1 - blend) + (b[i + j0] || 0) * blend;
        low += (x - low) * lowpass;
        const fade = Math.min(1, i / (rate * 0.002), (samples.length - i - 1) / (samples.length * 0.14));
        base += ((heel?.[i + offset] || 0) - base) * body;
        const y = (low + 0.28 * base) * fade * fade;
        samples[i] = y;
        energy += y * y;
        peak = Math.max(peak, Math.abs(y));
    }
    // Match energy per contact, with enough headroom for several nearby actors.
    const gain = Math.min(0.78 / (peak || 1), 0.033 * Math.sqrt(rate / (energy || 1)));
    for (let i = 0; i < samples.length; i++) samples[i] *= gain;
    return out;
}

export function groundSurface(index) {
    return index === 5 || index === 6 ? 'snow' : index === 1 || index === 2 ? 'sand' : 'stone';
}

// Odd-length sequences give each foot every variation over successive cycles.
const takes = [0, 1, 2, 3, 0, 1, 2, 0, 3];
const rates = [0.96, 0.987, 0.945, 0.975, 0.992];
export function stepCue(actor, index, n, y) {
    const surface = y > 0.4 ? 'wood' : groundSurface(index);
    const speed = Math.min(1, (actor.speed ?? 5.8) / 5.8);
    const soft = actor.height < 1.5;
    const level = soft && actor.role === 4 ? 0.075 : (soft ? 0.16 : 0.21) + 0.09 * speed;
    const rate = rates[(n + actor.id) % rates.length] + 0.04 * (speed - 0.5);
    return { path: 'steps/' + surface + takes[(n + actor.id) % takes.length], rate, level };
}
