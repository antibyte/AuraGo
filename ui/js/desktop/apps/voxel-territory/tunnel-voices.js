import { inTunnel } from './tunnel-defense.js';

// Local dialogue follows the observed journey, never the simulation RNG.
const shared = ['game', 'boots', 'echo', 'light', 'rent'];
export const combatLines = Array.from({ length: 6 }, (_, i) => 'fight-' + (i + 1));
export const tunnelLines = [...shared, 'bones', 'lost', ...combatLines];

export function tunnelVoices(random = Math.random) {
    const trips = new Map(), bags = [[], [], [], []], last = [];
    let ready = 0, reply = -1;
    function reset() {
        trips.clear();
        for (const bag of bags) bag.length = 0;
        last.length = ready = 0;
        reply = -1;
    }
    function choose(team, crypt, combat) {
        const index = combat ? team + 2 : team;
        const bag = bags[index];
        if (!bag.length) bag.push(...(combat ? combatLines : [...shared, crypt ? 'bones' : 'lost']));
        let i = Math.floor(random() * bag.length);
        if (bag[i] === last[index]) i = (i + 1) % bag.length;
        return last[index] = bag.splice(i, 1)[0];
    }
    function update(s, ear, tunnel, busy, pass) {
        const crypt = tunnel?.ports?.[0].well;
        const audible = pass ? inTunnel({ pass }, ear) : ear.y < -1;
        let speaker, nearest = 20, combat = false;
        for (const a of s.actors) {
            if (a.human || !a.hp || (pass ? !inTunnel({ pass }, a) : a.y > -3)) {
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
            if (a.fighting) trip.pending = -1;
            if (tunnel && !trip.pending && Math.abs(a.x - tunnel.via.x) <= 2.2 &&
                (crypt ? Math.abs(a.z - tunnel.via.z) < 2 : a.z > -5 && a.z < 19)) {
                trip.pending = ear.y < -1 ? s.time + 5.5 : -1;
            }
            if (busy || !audible || s.time < ready || (!a.fighting && (combat || trip.pending <= s.time))) continue;
            const distance = Math.hypot(a.x - ear.x, a.z - ear.z, a.y - ear.y);
            if (distance >= 20) continue;
            const answering = combat && a.team !== speaker.team && reply >= 0;
            if ((a.fighting && !combat) || (answering ? a.team === reply : distance < nearest)) {
                nearest = distance;
                speaker = a;
                combat = !!a.fighting;
            }
        }
        if (!speaker) return;
        trips.get(speaker.id).pending = -1;
        reply = combat ? 1 - speaker.team : -1;
        ready = s.time + (combat ? 3.15 + random() * 1.15 : 2.6);
        const dx = speaker.x - ear.x, dz = speaker.z - ear.z;
        return {
            path: 'tunnel/' + (speaker.team ? 'de-' : 'en-') + choose(speaker.team, crypt, combat),
            id: speaker.id, life: speaker.life, combat,
            gain: 0.62 * Math.min(1, (20 - nearest) / 6) / (1 + nearest * 0.125),
            pan: (dz * Math.cos(ear.yaw) - dx * Math.sin(ear.yaw)) / (nearest + 0.8),
        };
    }
    return { reset, update };
}
