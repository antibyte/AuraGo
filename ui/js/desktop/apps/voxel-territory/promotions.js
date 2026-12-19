import { roles } from './maps.js';
import { serviceGrade } from './rules.js';

// These are game grades. Intermediate officer grades give each of the 28
// stars its own title, including progress made before a class change.
const grades = [
    ['Private', 'Schütze'],
    ['Private First Class', 'Oberschütze'],
    ['Corporal', 'Gefreiter'],
    ['Sergeant', 'Obergefreiter'],
    ['Staff Sergeant', 'Stabsgefreiter'],
    ['Technical Sergeant', 'Unteroffizier'],
    ['Master Sergeant', 'Unterfeldwebel'],
    ['First Sergeant', 'Feldwebel'],
    ['Warrant Officer', 'Oberfeldwebel'],
    ['Chief Warrant Officer', 'Stabsfeldwebel'],
    ['Second Lieutenant I', 'Leutnant I'],
    ['Second Lieutenant II', 'Leutnant II'],
    ['Second Lieutenant III', 'Leutnant III'],
    ['First Lieutenant I', 'Oberleutnant I'],
    ['First Lieutenant II', 'Oberleutnant II'],
    ['First Lieutenant III', 'Oberleutnant III'],
    ['Captain I', 'Hauptmann I'],
    ['Captain II', 'Hauptmann II'],
    ['Major I', 'Major I'],
    ['Major II', 'Major II'],
    ['Lieutenant Colonel I', 'Oberstleutnant I'],
    ['Lieutenant Colonel II', 'Oberstleutnant II'],
    ['Colonel I', 'Oberst I'],
    ['Colonel II', 'Oberst II'],
    ['Brigadier General', 'Generalmajor'],
    ['Major General', 'Generalleutnant'],
    ['Lieutenant General', 'General der Infanterie'],
    ['General', 'Generaloberst'],
    ['General of the Army', 'Generalfeldmarschall'],
];
const skills = [...roles, 'accuracy', 'sense'];
export const rankName = (team, grade) => grades[grade][team];

// Draw the same embroidered patch on the field notice and score sheet.
// Stitches, nested borders and relief stay sharp at any HUD scale.
function patch(team, grade) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    svg.setAttribute('viewBox', '0 0 80 94');
    svg.setAttribute('aria-hidden', 'true');
    const metal = team ? '#dee5e4' : '#f7d894';
    const field = team ? '#263339' : '#394232';
    const edge = team ? '#919d9f' : '#ac905d';
    function path(d, fill, stroke = 'none', width = 1) {
        const node = document.createElementNS(svg.namespaceURI, 'path');
        node.setAttribute('d', d);
        node.setAttribute('fill', fill);
        node.setAttribute('stroke', stroke);
        node.setAttribute('stroke-width', width);
        svg.append(node);
        return node;
    }
    const outline = team ? 'M5 6H75V62L65 77 40 90 15 77 5 62Z' : 'M5 12Q40 -2 75 12V49Q75 75 40 90Q5 75 5 49Z';
    path(outline, field, '#101510', 6);
    path(outline, 'none', edge, 3);
    path(outline, 'none', metal, 1.4).setAttribute('stroke-dasharray', '2 2');
    path(outline, 'none', edge, 1).setAttribute('transform', 'translate(5 6) scale(.875 .86)');
    for (let y = 18; y < 63; y += 3) path('M14 ' + y + 'h52', 'none', '#ffffff0d');
    function relief(d) {
        path(d, '#111913').setAttribute('transform', 'translate(0 2)');
        path(d, metal, '#fffae5', 0.6);
    }
    function stars(n, y, size) {
        for (let i = 0; i < n; i++) {
            const x = 40 + (i - (n - 1) / 2) * size * 2.26;
            const points = Array.from({ length: 10 }, (_, j) => {
                const r = j % 2 ? size * 0.45 : size;
                return [x + Math.sin(j * Math.PI / 5) * r, y - Math.cos(j * Math.PI / 5) * r].join(' ');
            });
            relief('M' + points.join('L') + 'Z');
        }
    }
    if (grade < 10) {
        for (let i = 0; i < (grade ? (grade - 1) % 3 + 1 : 0); i++)
            relief('M18 ' + (33 + 10 * i) + 'l22 -12 22 12v6L40 ' + (27 + 10 * i) + 'l-22 12Z');
        if (!grade) relief('M25 42H55V48H25Z');
        else stars(Math.floor((grade - 1) / 3), 64, 5);
    } else if (grade < 24) {
        const n = grade - 10;
        stars(1 + n % 4, 33, n % 4 === 3 ? 5.3 : 7);
        for (let i = 0; i <= Math.floor(n / 4); i++) relief('M22 ' + (45 + i * 6) + 'h36v3H22Z');
    } else {
        const count = grade - 23;
        stars(Math.min(3, count), count > 3 ? 29 : 38, 7.6);
        if (count > 3) stars(count - 3, 46, 7.6);
        for (const sign of [-1, 1]) {
            const leaf = path('M39 71Q18 69 15 44Q23 50 23 56L23 48Q30 54 29 62L31 55Q36 60 39 71Z', metal);
            if (sign < 0) leaf.setAttribute('transform', 'translate(80 0) scale(-1 1)');
        }
    }
    return svg;
}

export function scoreRank(el, team, xp) {
    const n = serviceGrade(xp);
    const label = el('span', 'serviceGrade');
    label.append(patch(team, n), el('b', '', rankName(team, n)));
    return label;
}

export function promotionNotice(root, el, tr) {
    const notice = el('section', 'promotion');
    notice.setAttribute('role', 'status');
    notice.hidden = true;
    root.append(notice);
    let at;
    function reset() {
        at = undefined;
        notice.hidden = true;
    }
    function update(s, events, reduced) {
        if (s.botsOnly || s.winner >= 0) return reset();
        const earned = events.findLast(e => e.type === 'promotion' && e.id === s.player);
        if (earned) {
            const text = el('span', 'promotionText');
            const track = el('span', 'ribbon', tr(skills[earned.code]));
            track.append(el('b', '', '★'.repeat(earned.stars)));
            text.append(el('span', '', tr('promoted')), el('strong', '', rankName(earned.team, earned.grade)), track);
            notice.replaceChildren(patch(earned.team, earned.grade), text);
            notice.hidden = false;
            at = s.time;
        }
        if (at === undefined) return;
        const age = s.time - at;
        if (age < 0 || age >= 3.2) return reset();
        const enter = Math.min(1, age / 0.16);
        notice.style.opacity = String(Math.min(enter, (3.2 - age) / 0.45));
        notice.style.translate = reduced ? 'none' : '0 ' + (-10 * (1 - enter) ** 2) + 'px';
    }
    return { update, reset };
}
