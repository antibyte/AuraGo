import { radioRotation } from './receiver.js';

// Team colour and pacing live in the presentation layer. A deferral never
// reserves airtime or creates a worker event. Keep each side's bag across maps.
export const chatterCodes = [
    ['pie', 'mud', 'coffee', 'brooklyn', 'boys', 'home', 'round', 'tough', 'ball', 'parade',
        'socks', 'eddie', 'fifty', 'promise', 'letter', 'lucky', 'dance', 'tin', 'brother', 'taxi',
        'answer', 'empty', 'shaking', 'shoulder', 'sunrise'],
    ['bier', 'mutter', 'gulasch', 'bahn', 'jungs', 'kamerad', 'feierabend', 'stur', 'urlaub', 'zirkus',
        'helm', 'otto', 'ordnung', 'heimweg', 'post', 'keller', 'lied', 'stiefel', 'hand', 'walzer',
        'fritz', 'stille', 'zittern', 'mut', 'morgen'],
];

export function chatterClip(team, code) {
    return (team ? 'de' : 'en') + '-aside-' + code;
}

// Match the health bar, including rank bonuses and the medic's extra HP.
export function needsMedic(a) {
    return a.hp > 0 && a.hp * 2 <= (a.max ?? a.base);
}

// Bots already seek supplies and reserve patients in the simulation. Give
// a nearby need a voice without replacing the human's order or consuming AI RNG.
function supportCall(s, ear, cooldown, take) {
    let best, code, score = 0;
    for (const a of s.actors) {
        if (a.team !== ear.team || a.human || a.id === ear.id || a.y < -1 || a.climbing ||
            a.using || a.disguise > s.time || cooldown[a.id] > s.time) continue;
        const distance = Math.hypot(a.x - ear.x, a.y - ear.y, a.z - ear.z);
        if (distance > 32) continue;
        const down = !a.hp && a.down > s.time + 4;
        const hurt = down || needsMedic(a);
        // Medics start with a single full magazine and no reserve.
        const empty = a.hp > 0 && a.capacity > 0 && a.reserve + a.ammo < a.capacity * 0.15;
        if (!hurt && !empty) continue;
        const needAmmo = empty && (!hurt || ear.role === 3);
        const role = needAmmo ? 3 : 1;
        const value = 35 - distance + (ear.role === role ? 24 : 0) + (down ? 12 : 0);
        if (value <= score || !s.actors.some(b => b.team === a.team && b.id !== a.id && b.hp > 0 &&
            b.role === role && (!down || b.syringes))) continue;
        if (down && s.actors.some(b => b.work?.patient === a.id)) continue;
        best = a;
        code = needAmmo ? 'supply' : 'medic';
        score = value;
    }
    if (!best) return;
    cooldown[best.id] = s.time + 65;
    return { id: best.id, life: best.life, casualty: !best.hp, code, time: s.time,
        clip: take((best.team ? 'de-' : 'en-') + code) };
}

export function radioChatter(random = Math.random) {
    const bags = [[], []], last = [], speakers = [];
    const cooldown = [], take = radioRotation(random);
    let due = Infinity, check = 0;
    function reset() {
        due = 55 + random() * 40;
        cooldown.length = 0;
        check = 9;
    }
    function update(s, ear, busy) {
        if (!(s.remaining > 18) || s.winner !== -1) return;
        if (s.time >= check && !s.camera && s.mode !== 'panzerfaust') {
            check = s.time + 1;
            if (!busy && ear.hp && ear.y >= 0 && !s.order) {
                const call = supportCall(s, ear, cooldown, take);
                if (call) {
                    check = s.time + 22 + random() * 10;
                    due = Math.max(due, s.time + 12);
                    return call;
                }
            }
        }
        if (!(s.time >= due)) return;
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
        check = Math.max(check, s.time + 10);
        return { id: speaker.id, code: 'aside_' + code, clip: chatterClip(team, code), time: s.time };
    }
    return { reset, update };
}
