// Team colour and pacing live in the presentation layer. A deferral never
// reserves airtime or creates a worker event. Keep each side's bag across maps.
export const chatterCodes = [
    ['pie', 'mud', 'coffee', 'brooklyn', 'boys', 'home', 'round', 'tough', 'ball', 'parade',
        'socks', 'eddie', 'fifty', 'promise', 'letter', 'lucky', 'dance', 'tin', 'brother', 'taxi'],
    ['bier', 'mutter', 'gulasch', 'bahn', 'jungs', 'kamerad', 'feierabend', 'stur', 'urlaub', 'zirkus',
        'helm', 'otto', 'ordnung', 'heimweg', 'post', 'keller', 'lied', 'stiefel', 'hand', 'walzer'],
];

export function chatterClip(team, code) {
    return (team ? 'de' : 'en') + '-aside-' + code;
}

export function radioChatter(random = Math.random) {
    const bags = [[], []], last = [], speakers = [];
    let due = Infinity;
    function reset() {
        due = 55 + random() * 40;
    }
    function update(s, ear, busy) {
        if (!(s.time >= due) || !(s.remaining > 18) || s.winner !== -1) return;
        // Never speak over a report, underground dialogue or a casualty.
        if (busy || ear.y < -1 || (!s.camera && !ear.hp)) {
            due = s.time + 9 + random() * 9;
            return;
        }
        const team = s.camera ? Number(random() < 0.5) : ear.team;
        const available = s.actors.filter(a => a.team === team && !a.human && a.hp > 0 &&
            a.y >= -1 && !a.climbing && !a.using && a.disguise <= s.time && s.time - a.hit > 4);
        if (!available.length) {
            due = s.time + 12;
            return;
        }
        let index = Math.floor(random() * available.length);
        if (available[index].id === speakers[team]) index = (index + 1) % available.length;
        const speaker = available[index];
        speakers[team] = speaker.id;
        const bag = bags[team];
        if (!bag.length) bag.push(...chatterCodes[team]);
        index = Math.floor(random() * bag.length);
        if (bag[index] === last[team]) index = (index + 1) % bag.length;
        const code = last[team] = bag.splice(index, 1)[0];
        due = s.time + 85 + random() * 60;
        return { id: speaker.id, code: 'aside_' + code, clip: chatterClip(team, code), time: s.time };
    }
    return { reset, update };
}
