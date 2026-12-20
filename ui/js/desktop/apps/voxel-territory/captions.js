// The radio log is team-scoped. Nearby voices belong to the scene and
// disappear as soon as the mixer cuts the line, even in spectator mode.
import { missionCalls } from './receiver.js';

export function speechKey(clip) {
    if (clip.startsWith('medic/')) return 'speech_medic_' + clip.split('-').at(-1);
    // All four HQ voices read the same order. Teams swap roles at halftime.
    const order = clip.slice(3).replace(/-[2-4]$/, '');
    if (missionCalls.includes(order)) return 'call_' + order.replaceAll('-', '_');
    const id = clip.replace(/^tunnel\//, '').replaceAll('-', '_');
    return 'speech_' + (clip.startsWith('tunnel/') && id.endsWith('_lost') ? 'tunnel_' : '') + id;
}

export function captions(log, dialogue, el, tr) {
    let messages = [], local, visible = [];
    log.setAttribute('role', 'log');
    log.setAttribute('aria-label', tr('radio'));
    dialogue.setAttribute('aria-live', 'polite');
    function add(e, delay = 0) {
        const from = e.time + delay;
        if (e.type === 'shout' && e.code === 'grenade') {
            local = { from, until: from + e.duration, text: tr('grenade') + '!' };
            return;
        }
        if (e.path) {
            if (e.type === 'pain' && local?.until > from) return;
            const cue = local = { from, until: from + e.duration, text: tr(speechKey(e.path)) };
            return () => { if (local === cue) local = null; };
        }
        if (e.command) messages = messages.filter(m => m.from < from);
        const aside = e.code.startsWith('aside_');
        if (!aside) messages = messages.filter(m => !m.aside || m.end <= from);
        const end = from + (e.duration || 2.35);
        messages.push({ ...e, from, end, aside, until: end + 4.5 });
    }
    function draw(s, subject) {
        const text = local && local.from <= s.time && local.until > s.time ? local.text : '';
        if (dialogue.textContent !== text) dialogue.textContent = text;
        const team = s.camera ? undefined : s.actors[subject]?.team;
        if (!messages.length && !visible.length) return;
        messages = messages.filter(q => q.until > s.time && (team === undefined || q.team === team));
        const current = messages.filter(q => q.from <= s.time).slice(-3);
        if (current.length === visible.length && current.every((q, i) => q === visible[i])) return;
        visible = current;
        log.replaceChildren(...current.map(q => {
            const name = !s.botsOnly && q.id === s.player ? tr('you') : s.actors[q.id]?.name || tr('radio');
            const row = el('div', 'transmission');
            row.dataset.side = q.team;
            const message = tr(q.aside || !q.clip ? 'call_' + q.code : speechKey(q.clip));
            row.append(el('b', 'callsign', name), document.createTextNode('  ' + message));
            return row;
        }));
    }
    function reset() {
        messages = [];
        visible = [];
        local = null;
        log.replaceChildren();
        dialogue.textContent = '';
    }
    // Tags share the radio log's timing, team filter and HQ interruptions.
    return { add, draw, reset, get transmissions() { return messages; } };
}
