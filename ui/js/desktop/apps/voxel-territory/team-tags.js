import { maxActors } from './maps.js';
import { visible } from './world.js';

export function teamTags(root, el, tr) {
    const onScreen = new Uint8Array(maxActors);
    const tags = Array.from({ length: maxActors }, () => {
        const tag = el('small', 'tag');
        root.append(tag);
        tag.hidden = true;
        return tag;
    });
    function update(s, view, a) {
        const medic = a?.role === 1;
        // Cull tags in screen space before ray tests. Leave the objective,
        // minimap, side roster and reticle unobstructed in a full match.
        onScreen.fill(0);
        const placed = [];
        for (const actor of s.actors) {
            if (!a) break;
            const ally = actor !== a && actor.team === a.team && actor.hp > 0 && actor.disguise > s.time;
            if (s.botsOnly && !ally) continue;
            const tag = tags[actor.id],
                masked = actor.hp && actor.team !== a.team && actor.disguise > s.time,
                friendly = actor.team === a.team || masked;
            if (
                actor === a ||
                (!friendly && actor.mark <= s.time) ||
                (!actor.hp && (!friendly || actor.down <= s.time))
            )
                continue;
            const pos = view.project(actor.x, actor.y + (actor.hp ? actor.height + 0.29 : 0.66), actor.z);
            if (!pos) continue;
            const [x, y] = pos;
            if (ally) {
                if (x < 0.02 || x > 0.98 || y < 0.025 || y > 0.96 || !visible(view.world(), a, actor)) continue;
            } else if (x < 0.02 || x > 0.98 || y < 0.035 || y > 0.86 ||
                (x > 0.2 && x < 0.8 && y < 0.13) || (x > 0.74 && y < 0.31) ||
                (x < 0.14 && y < (s.teamSize === 16 ? 0.7 : 0.43))) continue;
            const nearby = friendly && x > 0.065 && x < 0.935 && Math.hypot(a.x - actor.x, a.z - actor.z) < 5;
            const half = nearby ? (medic ? 0.056 : 0.036) : 0.012;
            if (!ally && ((Math.abs(x - 0.5) < half + 0.012 && Math.abs(y - 0.5) < 0.036) ||
                placed.some(p => Math.abs(x - p.x) < half + p.half && Math.abs(y - p.y) < 0.033) ||
                !visible(view.world(), a, actor))) continue;
            placed.push({ x, y, half });
            tag.classList.toggle('vt-infiltrator', ally);
            if (ally) tag.title = tr('disguise') + ' · ' + actor.name;
            else if (tag.title) tag.removeAttribute('title');
            const name = ally ? '' : actor.hp ? (friendly ? (medic && actor.hp < actor.max ? '✚' : '▾') : '◆') : '✚';
            const caption = name +
                (nearby && !ally
                    ? ' ' +
                      (masked ? actor.coverName : actor.name) +
                      (medic && actor.hp ? '  ' + Math.ceil(actor.hp) : '')
                    : '');
            if (tag.textContent !== caption) tag.textContent = caption;
            tag.style.left = pos[0] * 100 + '%';
            tag.style.top = pos[1] * 100 + '%';
            tag.style.color = friendly ? (actor.hp ? '#99e3d2' : '#ff6151') : '#ff6e54';
            onScreen[actor.id] = 1;
        }
        for (let i = 0; i < tags.length; i++)
            if (tags[i].hidden === !!onScreen[i]) tags[i].hidden = !onScreen[i];
    }
    function reset() {
        for (const tag of tags) tag.hidden = true;
    }
    return { update, reset };
}
