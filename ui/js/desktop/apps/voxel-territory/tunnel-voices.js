// Local dialogue follows the observed journey, never the simulation RNG.
const shared = ['game', 'boots', 'echo', 'light', 'rent'];
export const tunnelLines = [...shared, 'bones', 'lost'];

export function tunnelVoices(random = Math.random) {
    const trips = new Map(), bags = [[], []], last = [];
    let ready = 0;
    function reset() {
        trips.clear();
        bags[0].length = bags[1].length = last.length = ready = 0;
    }
    function choose(team, crypt) {
        const bag = bags[team];
        if (!bag.length) bag.push(...shared, crypt ? 'bones' : 'lost');
        let i = Math.floor(random() * bag.length);
        if (bag[i] === last[team]) i = (i + 1) % bag.length;
        return last[team] = bag.splice(i, 1)[0];
    }
    function update(s, ear, tunnel, busy) {
        const crypt = tunnel.ports[0].well;
        let speaker, nearest = 20;
        for (const a of s.actors) {
            if (a.human || !a.hp || a.y > -3) {
                trips.delete(a.id);
                continue;
            }
            let trip = trips.get(a.id);
            if (!trip || trip.life !== a.life) {
                trip = { life: a.life, pending: 0 };
                trips.set(a.id, trip);
            }
            // The works have a second through-route south of the central bend.
            // Exclude the blind gallery to the north and deep street craters.
            if (!trip.pending && Math.abs(a.x - tunnel.via.x) <= 2.2 &&
                (crypt ? Math.abs(a.z - tunnel.via.z) < 2 : a.z > -5 && a.z < 19)) {
                trip.pending = ear.y < -1 ? s.time + 5.5 : -1;
            }
            if (busy || ear.y >= -1 || s.time < ready || trip.pending <= s.time) continue;
            const distance = Math.hypot(a.x - ear.x, a.z - ear.z, a.y - ear.y);
            if (distance < nearest) {
                nearest = distance;
                speaker = a;
            }
        }
        if (!speaker) return;
        trips.get(speaker.id).pending = -1;
        ready = s.time + 2.6;
        const dx = speaker.x - ear.x, dz = speaker.z - ear.z;
        return {
            path: 'tunnel/' + (speaker.team ? 'de-' : 'en-') + choose(speaker.team, crypt),
            gain: 0.62 * Math.min(1, (20 - nearest) / 6) / (1 + nearest * 0.125),
            pan: (dz * Math.cos(ear.yaw) - dx * Math.sin(ear.yaw)) / (nearest + 0.8),
        };
    }
    return { reset, update };
}
