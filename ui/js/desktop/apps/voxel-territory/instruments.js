import { clamp, roles } from './maps.js';
import { paintHead } from './field-portrait.js';
import { insignia } from './insignia.js';

export function faceFrame(a, time, reduced) {
    const fraction = a.hp / a.base;
    const column = fraction >= 0.85 ? 0 : fraction >= 0.55 ? 1 : fraction >= 0.28 ? 2 : 3;
    const phase = (time + 0.731 * a.id) % 12.5;
    const blink = (phase > 2.8 && phase < 2.92) || (phase > 6.1 && phase < 6.21) ||
        (phase > 11.6 && phase < 11.74);
    const flinch = a.hit > 0 && time >= a.hit && time - a.hit < 0.16;
    const closed = a.hp <= 0 || (!reduced && (blink || flinch));
    return column + (a.helmet ? 0 : 8) + (closed ? 4 : 0);
}

export function instruments(root, el, atlas, kit) {
    function gauge(icon, name) {
        const node = el('span', 'gauge');
        node.classList.add('vt-' + name);
        const scale = el('span', 'scale');
        node.append(scale, insignia(icon));
        return node;
    }
    const stamina = gauge('run', 'stamina'), health = gauge('medic', 'health');
    const face = el('canvas', 'portrait');
    face.width = face.height = 312;
    const ink = face.getContext('2d');
    const head = el('span', 'head'), hp = el('b', 'hp');
    head.append(face, hp);
    const awards = el('span', 'awards'), points = el('b', 'points');
    const stars = el('span', 'stars');
    const badges = el('span', 'badges');
    const cells = Array.from({ length: 12 }, () => {
        const cell = el('span');
        cell.append(insignia('star'));
        stars.append(cell);
        return cell;
    });
    awards.append(stars, badges, points);
    root.append(stamina, health, head, awards);
    let portrait, role, ranks;
    return (a, time, reduced, skirmish, hd) => {
        root.hidden = !a;
        if (!a) return;
        const frame = faceFrame(a, time, reduced);
        const next = [frame, a.id, a.team, a.role, a.appearance, hd].join('/');
        if (next !== portrait) {
            portrait = next;
            face.classList.toggle('vt-pixels', !hd);
            ink.clearRect(0, 0, 312, 312);
            if (!hd) paintHead(ink, kit, a, frame);
            else ink.drawImage(atlas, [1, 314, 628, 941][frame % 4], [0, 313, 625, 939][frame >> 2],
                312, 312, 0, 0, 312, 312);
        }
        const life = Math.round(100 * clamp(a.hp / a.max, 0, 1));
        const energy = Math.round(100 * clamp(a.energy, 0, 1));
        const label = Math.ceil(a.hp) + ' HP';
        if (hp.textContent !== label) hp.textContent = label;
        health.style.setProperty('--level', life + '%');
        stamina.style.setProperty('--level', energy + '%');
        root.classList.toggle('vt-wounded', a.hp < a.base * 0.35);
        root.classList.toggle('vt-still', reduced || !a.hp);
        awards.hidden = skirmish;
        if (skirmish) return;
        const value = a.points + ' XP';
        if (points.textContent !== value) points.textContent = value;
        if (role !== a.role) {
            role = a.role;
            badges.replaceChildren(insignia(roles[role]), insignia('signal'), insignia('focus'));
        }
        const key = a.ranks.join('');
        if (key !== ranks) {
            ranks = key;
            cells.forEach((cell, i) => cell.classList.toggle('vt-earned', a.ranks[i % 3] >= 4 - Math.floor(i / 3)));
        }
    };
}
