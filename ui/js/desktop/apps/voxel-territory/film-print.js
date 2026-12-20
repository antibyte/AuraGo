import { filmCaption, runningTime } from './briefing.js';
import { clamp, roles, sites, teams } from './maps.js';
import { drill } from './training.js';
import { insignia } from './insignia.js';
import { button, el, mapTitle, missionKeys } from './panels.js';

// Draw the etched insignia in film coordinates. All strokes and optical
// titles share the same gate weave and retain the output display resolution.
function wings(c, x, y, size) {
    c.save();
    c.translate(x, y);
    c.scale(size, size);
    c.lineWidth = 0.045;
    for (const sign of [-1, 1]) {
        c.save();
        c.scale(sign, 1);
        for (let i = 0; i < 5; i++) {
            const tip = 4.65 - i * 0.63;
            c.beginPath();
            c.moveTo(1.09, -0.46 + i * 0.24);
            c.lineTo(tip, -0.91 + i * 0.35);
            c.lineTo(tip - 0.28, -0.68 + i * 0.35);
            c.lineTo(1.01, -0.29 + i * 0.24);
            c.fill();
        }
        c.restore();
    }
    for (const r of [0.89, 1]) {
        c.beginPath();
        c.arc(0, 0, r, 0, 2 * Math.PI);
        c.stroke();
    }
    c.beginPath();
    for (let i = 0; i < 10; i++) {
        const a = i * Math.PI / 5, r = i % 2 ? 0.34 : 0.8;
        c.lineTo(Math.sin(a) * r, -Math.cos(a) * r);
    }
    c.fill();
    c.restore();
}

// Animated grease pencil on the objective, with a second pass over the
// start of the ellipse. Use a dark underprint against snow or bright sky.
function pencil(c, x, y, r, amount) {
    const n = Math.round(99 * amount);
    c.beginPath();
    for (let j = 0; j <= n; j++) {
        const a = j * 0.073 - 1.09, k = r * (1 + 0.046 * Math.sin(2.35 * a) + 0.012 * Math.cos(7.6 * a));
        c.lineTo(x + k * Math.cos(a), y + k * (0.57 * Math.sin(a) - 0.17 * Math.cos(a)));
    }
    c.lineCap = 'round';
    c.lineWidth = r * 0.078;
    c.strokeStyle = '#141310af';
    c.stroke();
    c.lineWidth = r * 0.045;
    c.strokeStyle = '#fffae7';
    c.stroke();
}

export function printFilm(root, m, reel, tr, reduced, skip, spectator) {
    const canvas = el('canvas', 'titles'), c = canvas.getContext('2d');
    const dust = el('div', 'grain'), gate = el('div', 'projector');
    const exit = button(tr('skipFilm') + '  »', skip, 'skipFilm');
    exit.title = tr('space') + '  /  Esc';
    gate.append(canvas, dust, el('div', 'scratches'));
    root.className = 'vt-layer vt-reel' + (reduced ? ' vt-still' : '');
    const training = reel.training, site = sites[training ? 1 : m.index], attack = m.index % 2;
    const badges = training && roles.map(k => new Path2D(insignia(k).firstChild.getAttribute('d')));
    root.dataset.mood = site.mood;
    root.replaceChildren(gate, exit);
    const subtitle = reel.subtitles && el('div', 'filmSubtitle');
    if (subtitle) {
        subtitle.setAttribute('aria-live', 'polite');
        root.append(subtitle);
    }
    const arena = reel.id >= 7;
    const steps = missionKeys[m.index].map(tr);
    const rules = reel.id === 8 ? tr('panzerfaustInfo').replace('{players}', 2 * m.teamSize) : tr('survivalInfo');
    const name = mapTitle(m.index, tr);
    const title = arena ? (reel.id === 7 ? tr('survival') : tr('launcher') + ' ∞') : name;
    const side = spectator ? attack : m.team;
    const role = arena ? name : tr(teams[side]) + '   /   ' + tr(side === attack ? 'attack' : 'defend');
    const locale = document.documentElement.lang.split(/[-_]/)[0] || 'de';
    const heading = name.toLocaleUpperCase(locale);
    const roleHeading = role.toLocaleUpperCase(locale);
    const stamp = tr('trainingFilm').toLocaleUpperCase(locale) + '   ·   VT  ' + String(m.index + 1).padStart(2, '0');
    const tasks = arena ? rules : steps.join(' · ');
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', training ? [tr('trainingFilm'), ...roles.map(tr)].join('. ') : [title, role, tasks].join('. '));
    return (s, time) => {
        const ratio = Math.min(2, window.devicePixelRatio || 1);
        const w = Math.round(root.clientWidth * ratio), h = Math.round(root.clientHeight * ratio);
        if (!w || !h) return;
        if (canvas.width !== w || canvas.height !== h) {
            canvas.width = w;
            canvas.height = h;
        }
        c.clearRect(0, 0, w, h);
        const unit = Math.min(h, w * 0.75), cx = w / 2, cy = h / 2;
        const margin = Math.min(w * 0.052, unit * 0.095);
        const bar = clamp((h - w / 1.85) / 2, 0.046 * h, (training && w < h ? 0.215 : 0.125) * h);
        const { shot, age } = s;
        if (subtitle) {
            const id = filmCaption(reel, time);
            const cue = id ? tr(id) : '';
            if (subtitle.textContent !== cue) subtitle.textContent = cue;
        }
        const opening = shot === 0, finale = shot === (training ? 6 : 4);
        const ink = '#f9f6e8';
        c.save();
        c.fillStyle = opening ? 'rgba(0,0,0,.37)' : finale ? 'rgba(0,0,0,.39)' : 'rgba(0,0,0,.04)';
        c.fillRect(0, 0, w, h);
        const shade = c.createLinearGradient(0, cy, 0, h - bar);
        shade.addColorStop(0, '#0000');
        shade.addColorStop(1, '#000c');
        c.fillStyle = shade;
        c.fillRect(0, cy, w, cy);
        c.fillStyle = '#090908';
        c.fillRect(0, 0, w, bar);
        c.fillRect(0, h - bar, w, bar);
        c.fillStyle = c.strokeStyle = ink;
        c.textBaseline = 'middle';
        c.textAlign = 'center';
        c.shadowBlur = unit * 0.009;
        c.shadowColor = '#000';
        c.shadowOffsetY = unit * 0.003;
        const text = (value, x, y, height, face = 'VTHead, sans-serif', width = w - 2 * margin) => {
            c.font = height + 'px ' + face;
            c.fillText(value, x, y, width);
        };
        const mono = 'VTType, monospace';
        const line = (x, y, size, weight) => c.fillRect(x - size / 2, y, size, weight);
        const lines = (str, y, size) => {
            const width = Math.min(w - 2 * margin, unit * 1.32);
            c.font = size + 'px VTHead, sans-serif';
            if (c.measureText(str).width < width) return text(str, cx, y, size);
            let p = str.lastIndexOf(' ', Math.round(str.length * 0.57));
            if (p < str.length * 0.3) p = Math.round(str.length / 2);
            text(str.slice(0, p), cx, y - size * 0.6, size);
            text(str.slice(p).trim(), cx, y + size * 0.6, size);
        };
        if (training) {
            const badge = (i, x, y, d) => {
                c.save();
                c.translate(x - d / 2, y - d / 2);
                c.scale(d / 24, d / 24);
                c.fill(badges[i], 'evenodd');
                c.restore();
            };
            const cap = key => tr(key).toLocaleUpperCase(locale);
            if (opening || finale) {
                const span = Math.min(w * 0.79, unit * 1.21);
                wings(c, cx, cy - unit * 0.213, unit * 0.053);
                text('VOXEL TERRITORY    /    ' + cap('trainingFilm'), cx, cy - unit * 0.11, unit * 0.034, mono, span);
                line(cx, cy - unit * 0.074, span, unit * 0.003);
                line(cx, cy + unit * 0.069, span, unit * 0.005);
                line(cx, cy + unit * 0.08, span, unit * 0.0016);
                text(opening ? cap('filmLine9_0') : cap('filmLine9_7'), cx, cy, unit * 0.099, undefined, span);
                for (let i = 0; i < 5; i++) {
                    if (!reduced && opening && age < 0.38 + i * 0.27) continue;
                    const x = cx + (i - 2) * span * 0.203;
                    badge(i, x, cy + unit * 0.151, unit * 0.057);
                    text(cap(roles[i]), x, cy + unit * 0.216, unit * 0.028, undefined, span * 0.189);
                }
            } else {
                const i = shot - 1;
                const optics = shot === 4 && s.second || shot === 5 && !s.second;
                if (optics) {
                    // Draw one continuous cutout so both eyepieces share the centre.
                    const rad = Math.min(w * 0.318, (cy - bar) * 0.91);
                    const offset = rad * 0.55, theta = Math.acos(offset / rad);
                    c.save();
                    c.beginPath();
                    c.rect(0, 0, w, h);
                    c.moveTo(cx, cy + rad * Math.sin(theta));
                    c.arc(cx - offset, cy, rad, theta, 2 * Math.PI - theta);
                    c.arc(cx + offset, cy, rad, Math.PI + theta, 3 * Math.PI - theta);
                    c.closePath();
                    c.fillStyle = '#090908ed';
                    c.fill('evenodd');
                    c.shadowBlur = 0;
                    for (let k = -10; k <= 10; k++) {
                        if (!k) continue;
                        const x = cx + k * rad * 0.063, height = rad * (k % 5 ? 0.031 : 0.079);
                        line(x, cy - height / 2, unit * 0.0018, height);
                    }
                    line(cx, cy - 1, unit * 0.011, 2);
                    c.restore();
                    pencil(c, cx, cy, rad * 0.51, reduced ? 1 : clamp((s.elapsed - 0.49) * 1.68, 0, 1));
                }
                const y = bar + unit * 0.073;
                const tab = Math.min(w * 0.079, unit * 0.089);
                c.save();
                c.fillStyle = '#100f0ce0';
                c.fillRect(margin - tab * 0.39, y - tab * 0.62, tab * 5.85, tab * 1.24);
                c.restore();
                for (let n = 0; n < 5; n++) {
                    c.globalAlpha = n === i ? 1 : 0.39;
                    badge(n, margin + (n + 0.54) * tab, y, tab * (n === i ? 0.75 : 0.56));
                }
                c.globalAlpha = 1;
                line(margin + (i + 0.54) * tab, y + tab * 0.52, tab * 0.86, unit * 0.004);
                const baseline = h - bar - (subtitle && w >= h ? 0.226 : 0.106) * unit;
                const [key, tool] = drill[i][Number(s.second)];
                const control = key || reel.use;
                const label = shot === 3 && s.second && s.u < 0.44 ? '7  ' + cap('mine') :
                    control + '  ' + cap(tool) + (shot === 2 && s.second ? '   ·   ' + (3.5).toLocaleString(locale) + ' s' : '');
                const width = Math.min(0.82 * w, unit * 0.8);
                text(['I', 'II', 'III', 'IV', 'V'][i] + '   /   ' + cap(roles[i]), cx, baseline - unit * 0.051,
                    unit * 0.072, undefined, width);
                line(cx, baseline, width * 0.72, unit * 0.0025);
                text(label, cx, baseline + unit * 0.042, unit * (w < h ? 0.044 : 0.033), mono, width);
            }
        } else if (opening || finale) {
            const length = Math.min(w * 0.72, unit * 1.15);
            wings(c, cx, cy - unit * 0.207, unit * 0.057);
            text(opening ? stamp : roleHeading, cx, cy - unit * 0.092, unit * 0.034, mono);
            line(cx, cy - unit * 0.053, length, unit * 0.0025);
            if (opening) {
                text(heading, cx, cy + unit * 0.031, unit * 0.145, 'VTHead, sans-serif', length * 1.04);
                line(cx, cy + unit * 0.12, length, unit * 0.005);
                line(cx, cy + unit * 0.13, length, unit * 0.0016);
                text(arena ? title : roleHeading, cx, cy + unit * 0.188, unit * 0.036, mono);
            } else if (arena || m.mode === 'stopwatch') {
                lines(arena ? rules : tr('stopwatchInfo'), cy + unit * 0.057, unit * 0.047);
            } else if (side !== attack) {
                text(tr('stopAdvance').toUpperCase(), cx, cy + unit * 0.026, unit * 0.073);
                lines(steps.join('   ·   '), cy + unit * 0.131, unit * 0.037);
            } else {
                steps.forEach((v, i) => text(['I', 'II', 'III'][i] + '    ' + v.toUpperCase(),
                    cx, cy + unit * (0.01 + i * 0.08), unit * 0.055));
            }
        } else {
            const y = h - bar - (subtitle ? 0.214 : 0.103) * unit;
            if (arena) lines(rules, y, unit * 0.045);
            else {
                pencil(c, cx, cy, unit * 0.115, reduced ? 1 : clamp((age - 0.14) * 1.95, 0, 1));
                text(tr(teams[attack]).toUpperCase() + '    /    ' + tr('attack').toUpperCase(),
                    cx, y - 0.064 * unit, unit * 0.027, mono);
                line(cx, y - unit * 0.04, unit * 0.4, unit * 0.002);
                text(['I', 'II', 'III'][shot - 1] + '   ' + steps[shot - 1].toUpperCase(), cx, y + unit * 0.015,
                    unit * 0.068);
            }
            c.textAlign = 'left';
            text(stamp, margin, bar + unit * 0.063, unit * 0.023, mono, w * 0.5);
        }
        c.restore();
        // Leader black, splice flashes and a short fade through black into play.
        const black = Math.max(1 - time * 4.3, 1 - ((reel.duration ?? runningTime) - time) * 2.45);
        if (black > 0) {
            c.fillStyle = 'rgba(6,6,6,' + black + ')';
            c.fillRect(0, 0, w, h);
        } else if (!reduced && age < 0.084) {
            c.fillStyle = 'rgba(252,239,213,' + (0.17 - age * 2) + ')';
            c.fillRect(0, bar, w, h - 2 * bar);
        }
    };
}
