import { maxActors } from './maps.js';
import { needsMedic } from './radio-chatter.js';
import { looksFriendly } from './scouting.js';
import { visible } from './world.js';

// A pickup can be followed by another one before the call leaves the log.
// Retire that specific transmission permanently, even while looking away.
function currentCalls(s, messages, calls, done) {
    calls.fill(null);
    for (const q of messages) {
        if (q.code !== 'medic' && q.code !== 'supply') continue;
        const b = s.actors[q.id];
        if (!b || b.team !== q.team || done.has(q) || q.until <= s.time) continue;
        const pack = b.received;
        const served = pack && pack.time >= q.time &&
            (q.code === 'medic' ? pack.hp : pack.ammo || pack.syringes);
        if (served || (q.code === 'medic' && !b.human && b.hp && !needsMedic(b)) ||
            (q.life != null && q.life !== b.life) ||
            (q.casualty != null && q.casualty !== !b.hp) || (!b.hp && !(b.down > s.time))) {
            done.add(q);
            continue;
        }
        if (q.from <= s.time && (b.hp || q.code === 'medic')) calls[q.id] = q.code;
    }
}

// Use complete linkage so a line of casualties cannot merge across a street.
// Keep a real patient's position for projection, bearings and visibility.
function groupPatients(signals, viewer) {
    const groups = [];
    for (const signal of signals) {
        const p = signal.actor;
        if (signal.kind !== 'revive' || (p.x - viewer.x) ** 2 + (p.y - viewer.y) ** 2 +
            (p.z - viewer.z) ** 2 <= 100) {
            groups.push(signal);
            continue;
        }
        const group = groups.find(g => g.members && g.members.every(({ actor: q }) =>
            (p.y < -0.3) === (q.y < -0.3) && Math.abs(p.y - q.y) <= 1.35 &&
            (p.x - q.x) ** 2 + (p.z - q.z) ** 2 <= 16));
        if (group) {
            group.members.push(signal);
            group.call ||= signal.call;
        } else groups.push({ ...signal, members: [signal] });
    }
    return groups;
}

export function teamTags(root, el, tr) {
    const onScreen = new Uint8Array(maxActors);
    const tags = Array.from({ length: maxActors }, () => {
        const tag = el('small', 'tag');
        root.append(tag);
        tag.hidden = true;
        return tag;
    });
    // Independent of the uniform badge, so a disguised ally can still ask
    // for supplies. Keep the nodes pooled across views and respawns.
    const marks = Array.from({ length: maxActors }, () => {
        const mark = el('small', 'aidMark');
        root.append(mark);
        mark.hidden = true;
        return mark;
    });
    const calls = new Array(maxActors), done = new WeakSet(), priority = [], ordinary = [];
    const signals = Array.from({ length: maxActors }, () => ({}));
    function update(s, view, a, messages = []) {
        const medic = a?.role === 1 && s.mode !== 'panzerfaust';
        // Cull tags in screen space before ray tests. Leave the objective,
        // minimap, side roster and reticle unobstructed in a full match.
        onScreen.fill(0);
        currentCalls(s, messages, calls, done);
        priority.length = ordinary.length = 0;
        if (a && !s.camera) {
            for (const b of s.actors) {
                if (b.id === a.id) continue;
                const call = calls[b.id];
                const hurt = medic && (b.hp ? needsMedic(b) : b.down > s.time);
                if (b.team !== a.team || (!call && !hurt)) {
                    ordinary.push(b);
                    continue;
                }
                // The compass uses the same pooled signals before any sight
                // or screen-space culling, including calls behind the viewer.
                const signal = signals[b.id];
                signal.actor = b;
                signal.call = call;
                signal.kind = !b.hp ? 'revive' : call === 'supply' ? 'rounds' : 'heal';
                signal.both = call === 'supply' && hurt;
                priority.push(signal);
            }
        }
        const mapSignals = medic && priority.length > 1 ? groupPatients(priority, a) : priority;
        const placed = [];
        for (let i = 0; i < mapSignals.length + ordinary.length; i++) {
            const aid = i < mapSignals.length;
            const signal = mapSignals[i];
            let actor = aid ? signal.actor : ordinary[i - mapSignals.length];
            let count = 0, call = signal?.call;
            if (signal?.members?.length > 1) {
                // A hidden group leader must neither erase a visible patient
                // nor reveal a casualty through a wall or a smoke screen.
                call = null;
                for (const member of signal.members) {
                    const p = member.actor, pos = view.project(p.x, p.y + 0.66, p.z);
                    if (!pos || pos[0] < 0.02 || pos[0] > 0.98 || pos[1] > 0.96 ||
                        pos[1] < 0.025 || !visible(view.world(), a, p)) continue;
                    if (!count) actor = p;
                    call ||= member.call;
                    count++;
                }
                if (!count) continue;
            }
            const friendly = looksFriendly(a, actor, s.time);
            const masked = friendly && actor.team !== a.team;
            const ally = actor.team === a.team && actor.hp > 0 && actor.disguise > s.time;
            const revealed = !friendly && actor.hp > 0 && actor.exposedUntil > s.time;
            const badge = ally || revealed;
            if (s.botsOnly && !badge && !aid) continue;
            if ((!friendly && !(actor.mark > s.time)) || (!actor.hp && (!friendly || actor.down <= s.time))) continue;
            const tag = tags[actor.id];
            let pos = view.project(actor.x, actor.y + (actor.hp ? actor.height + 0.29 : 0.66), actor.z);
            // At inspection distance the top of the head can be outside
            // binocular view. Anchor to a visible part of the upper body.
            if ((revealed || aid) && (!pos || pos[1] < 0.04)) {
                const body = view.project(actor.x, actor.y + actor.height * 0.9, actor.z) ??
                    view.project(actor.x, actor.y + actor.height * 0.62, actor.z);
                if (body) pos = [body[0], Math.max(0.15, body[1] - 0.09)];
            }
            if (!pos) continue;
            const [x, top] = pos;
            let y = (revealed || aid) && Math.abs(x - 0.5) < 0.04 && Math.abs(top - 0.5) < 0.055 ? 0.445 : top;
            if (badge || aid) {
                if (x < 0.02 || x > 0.98 || y < 0.025 || y > 0.96 || (!count && !visible(view.world(), a, actor))) continue;
            } else if (x < 0.02 || x > 0.98 || y < 0.035 || y > 0.86 ||
                (x > 0.2 && x < 0.8 && y < 0.13) || (x > 0.74 && y < 0.31) ||
                (x < 0.14 && y < (s.teamSize === 16 ? 0.7 : 0.43))) continue;
            const nearby = !s.botsOnly && friendly && x > 0.065 && x < 0.935 && Math.hypot(a.x - actor.x, a.z - actor.z) < 5;
            const half = nearby ? (medic ? 0.056 : 0.036) : aid ? 0.02 : 0.012;
            if (!badge && !aid && ((Math.abs(x - 0.5) < half + 0.012 && Math.abs(y - 0.5) < 0.036) ||
                placed.some(p => Math.abs(x - p.x) < half + p.half && Math.abs(y - p.y) < 0.033) ||
                !visible(view.world(), a, actor))) continue;
            if (aid) {
                // Keep both crosses visible on stacked patients. Never discard a
                // support request just because a name or the reticle overlaps it.
                for (let j = 0; j < 3 && y > 0.09 &&
                    placed.some(p => Math.abs(x - p.x) < 0.03 && Math.abs(y - p.y) < 0.044); j++) y -= 0.05;
                const mark = marks[actor.id], { kind, both } = signal;
                const number = count > 1 ? count : 0;
                if (number) y = Math.min(y, 0.925);
                const style = 'vt-aidMark vt-' + kind + (call ? ' vt-request' : '') +
                    (ally ? ' vt-besideMask' : '') + (both ? ' vt-alsoHurt' : '');
                if (mark.className !== style || mark.caller !== actor.name || mark.number !== number) {
                    mark.className = style;
                    mark.caller = actor.name;
                    mark.number = number;
                    mark.textContent = both ? '✚' : '';
                    if (number) {
                        const label = el('b', 'aidCount');
                        label.textContent = String(number);
                        mark.append(label);
                    }
                    const key = call ? 'call_' + call : actor.hp ? 'health' : 'downed';
                    mark.title = actor.name + ' · ' + tr(key);
                }
                mark.style.left = x * 100 + '%';
                mark.style.top = y * 100 + '%';
                onScreen[actor.id] = 2;
            }
            placed.push({ x, y, half });
            if (aid && !badge && !nearby) continue;
            tag.classList.toggle('vt-underAid', aid && !badge);
            tag.classList.toggle('vt-infiltrator', ally);
            tag.classList.toggle('vt-unmasked', revealed);
            if (badge) tag.title = tr(revealed ? 'exposed' : 'disguise') + ' · ' + actor.name;
            else if (tag.title) tag.removeAttribute('title');
            const name = badge || aid ? '' : actor.hp ? (friendly ? '▾' : '◆') : '✚';
            const caption = name +
                (nearby && !ally
                    ? ' ' +
                      (masked ? actor.coverName : actor.name) +
                      (medic && actor.hp ? '  ' + Math.ceil(actor.hp) : '')
                    : '');
            if (tag.textContent !== caption) tag.textContent = caption;
            tag.style.left = x * 100 + '%';
            tag.style.top = y * 100 + '%';
            tag.style.color = friendly ? (actor.hp ? '#99e3d2' : '#ff6151') : '#ff6e54';
            onScreen[actor.id] |= 1;
        }
        for (let i = 0; i < tags.length; i++) {
            const hideTag = !(onScreen[i] & 1), hideMark = !(onScreen[i] & 2);
            if (tags[i].hidden !== hideTag) tags[i].hidden = hideTag;
            if (marks[i].hidden !== hideMark) marks[i].hidden = hideMark;
        }
        return mapSignals;
    }
    function reset() {
        for (const tag of tags) tag.hidden = true;
        for (const mark of marks) mark.hidden = true;
    }
    return { update, reset };
}
