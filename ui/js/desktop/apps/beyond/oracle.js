/* Hintertupfingen. Navigation follows the painted lanes, including detours
   around the fountain. The model never supplies pixels or art references. */
(function (BY) {
    'use strict';
    const places = [
        [346, 311],
        [666, 327],
        [1000, 325],
        [1251, 301],
        [251, 604],
        [502, 597],
        [995, 601],
        [1300, 620],
        [281, 891],
        [565, 877],
        [994, 865],
        [1360, 901],
        [784, 967],
        [1435, 428],
        [772, 611]
    ];
    const pets = ['Hilda', 'Zita', 'Rudi', 'Frieda', 'Minka', 'Berta', 'Waldi', 'Fiete'];
    const names = [
        'Otto',
        'Sepp',
        'Willi',
        'Resi',
        'Alois',
        'Hilde',
        'Franz',
        'Bruno',
        'Alma',
        'Kurt',
        'Theo',
        'Emil',
        'Fritz',
        'Rosa',
        'Lotte',
        'Max'
    ];
    const fx = [
        'sign',
        'unlock',
        'jam',
        'hide',
        'swap',
        'drop',
        'lure',
        'scare',
        'rain',
        'wind',
        'fog',
        'letter',
        'knock',
        'dream',
        'bell',
        'music',
        'light',
        'rumour',
        'wait'
    ];
    const spriteFX = [15, -1, -1, 12, 9, 9, 13, -1, -1, -1, -1, 9, -1, -1, 14, -1, -1, -1];
    const chimneys = [
        [294, 350],
        [440, 347],
        [1081, 358],
        [1323, 748],
        [694, 43],
        [1272, 102],
        [157, 637]
    ];
    function background({ sprite }, x, y) {
        sprite('village', 0, x, y, 1536, 1024);
    }
    function camera({ scene: s, age }) {
        if (!s.turn || s.turn === 16 || age > 4) return { x: 768, y: 512, zoom: 1 };
        const [x, y] = places[s.pending || s.goal.won ? s.destination : s.place] || places[14];
        return { x, y: y - 90, zoom: s.pending ? 2.36 : s.goal.won ? 1.86 : 1.55 };
    }
    function walk(before, after, u, i, t) {
        const from = places[before],
            to = places[after];
        const changing = before !== after && u < 1;
        const lane = (from[0] + to[0]) / 2;
        const junction = lane < 545 ? 408 : lane > 1050 ? 1130 : 751;
        const path = [from];
        if (Math.abs(to[1] - from[1]) > 160) {
            path.push([junction, from[1]], [junction, to[1]]);
        }
        path.push(to);
        const q = u * (path.length - 1);
        const j = Math.min(path.length - 2, Math.floor(q));
        const a = path[j],
            b = path[j + 1];
        const x = a[0] + (b[0] - a[0]) * (q - j) + ((i * 41) % 114) - 57;
        const y = a[1] + (b[1] - a[1]) * (q - j) + ((i * 11) % 35) - 17;
        const stride = changing ? Math.sin(t * 21 + i) : Math.sin(t * 2 + i) * 0.15;
        return {
            x: x + stride * 2.7,
            y: y - Math.abs(stride) * 5,
            tilt: stride * 0.075,
            left: changing ? a[0] > b[0] : i % 2 === 0
        };
    }
    function sparkle({ ctx, oval, t }, x, y, amount) {
        for (let i = 0; i < amount; i++) {
            const phase = (t * 0.68 + i * 0.137) % 1;
            const r = 28 + phase * 93;
            ctx.globalAlpha = 1 - phase;
            const px = x + Math.sin(i * 9.7 + t) * r;
            const py = y + Math.cos(i * 9.7 + t) * r * 0.69;
            oval(px, py, 2, 8, '#fff5b2');
            oval(px, py, 7, 2, '#fff8df');
        }
        ctx.globalAlpha = 1;
    }
    function miracle(a) {
        const { ctx, scene: s, sprite, t, age, oval } = a;
        const n = fx.indexOf(s.effect);
        if (n < 0 || n >= 18 || (age > 3.7 && a.motion)) return;
        const [x, y] = places[s.place];
        const q = Math.min(1, age / 1.35);
        const rise = Math.sin(Math.PI * q);
        const v = age < 0.8 ? Math.sin(age * 12) : 0;
        ctx.save();
        ctx.translate(x, y - 82);
        if (n === 16) {
            const glow = ctx.createRadialGradient(0, 0, 20, 0, 0, 258);
            glow.addColorStop(0, '#ffe770c9');
            glow.addColorStop(1, '#ffb10900');
            oval(0, 0, 260, 260, glow);
        }
        if (n === 4 || n === 11) sprite('curios', 9, 115 - 230 * q, -40 - 60 * rise, 82, 82, -rise);
        if (n >= 8 && n <= 10) {
            const cloud = ctx.createLinearGradient(0, -195, 0, -75);
            cloud.addColorStop(0, '#fffae7');
            cloud.addColorStop(0.38, n === 8 ? '#b1bfd7' : '#fffcee');
            cloud.addColorStop(1, n === 8 ? '#506080' : '#dbc6a0ad');
            ctx.shadowColor = '#492c3644';
            ctx.shadowBlur = 6;
            ctx.shadowOffsetY = 5;
            for (let i = 0; i < 7; i++) {
                const h = 21 + 14 * Math.sin(i * 0.53);
                oval(-88 + 29 * i, -104 - h * Math.sin(i * 0.49), h * 1.35, h, cloud);
            }
            ctx.shadowColor = 'transparent';
            ctx.strokeStyle = n === 8 ? '#b8deff' : '#fff7e2';
            ctx.lineWidth = 4;
            for (let j = 0; j < 8; j++) {
                const h = (t * 113 + 27 * j) % 81,
                    px = j * 27 - 99;
                ctx.beginPath();
                ctx.moveTo(px, h - 93);
                ctx.lineTo(px + (n === 8 ? -6 : 34), h - (n === 8 ? 75 : 93));
                ctx.stroke();
            }
        }
        if (n === 12 || n === 7 || n === 14 || n === 17) {
            for (let i = 0; i < 3; i++) {
                ctx.strokeStyle = '#fffbcd';
                ctx.lineWidth = 4;
                ctx.beginPath();
                ctx.arc(0, -32, 45 + i * 16 + rise * 43, -1.13, 1.04);
                ctx.stroke();
            }
        }
        if (n === 13 || n === 15 || n === 17) {
            ctx.font = 'bold 56px Georgia';
            ctx.fillStyle = '#fff4bc';
            ctx.strokeStyle = '#582846';
            ctx.lineWidth = 6;
            const mark = n === 15 ? '♫' : n === 13 ? 'Z z' : '…';
            ctx.strokeText(mark, 26, -100 - 24 * rise);
            ctx.fillText(mark, 26, -100 - 24 * rise);
        }
        if (n === 1 || n === 2) {
            ctx.save();
            ctx.translate(-72, -104);
            ctx.rotate(n === 1 ? q * 0.24 : -0.09);
            ctx.fillStyle = '#6b351e';
            ctx.fillRect(0, 0, 76, 108);
            ctx.fillStyle = '#d49345';
            ctx.fillRect(6, 5, 64 * (n === 1 ? 1 - 0.7 * q : 1), 96);
            if (n === 2) {
                ctx.fillStyle = '#853d26';
                ctx.fillRect(-10, 43, 96, 18);
            }
            ctx.restore();
        }
        const rot = [
            q * 3.14,
            -v,
            0.1,
            v * 0.3,
            -q * 3,
            v * 0.53,
            v * 0.06,
            v * 0.52,
            0,
            q * 6,
            0,
            rise,
            v * 0.3,
            -0.25,
            v * 0.57,
            0.32,
            v,
            v * 0.1
        ][n];
        if (n === 3) ctx.globalAlpha = 1 - 0.93 * q;
        const posX = n === 4 ? -115 + q * 230 : n === 6 ? Math.cos(t * 6) * 53 : 0;
        if (spriteFX[n] >= 0)
            sprite('curios', spriteFX[n], posX, n === 5 ? -350 * (1 - q * q) : -25 - rise * 36, 101, 101, rot);
        ctx.restore();
        sparkle(a, x, y - 134, 22);
    }

    function atmosphere(a) {
        const { ctx, oval, t, scene: s } = a;
        const night = BY.core.clamp((s.turn - 11) / 4, 0, 1);
        const dawn = Math.max(0, 1 - s.turn / 3);
        ctx.fillStyle = 'rgba(15,26,76,' + night * 0.61 + ')';
        ctx.fillRect(0, 0, 1536, 1024);
        ctx.fillStyle =
            'rgba(255,157,49,' + Math.max(dawn * 0.118, 0.21 * Math.max(0, 1 - Math.abs(s.turn - 11) / 2)) + ')';
        ctx.fillRect(0, 0, 1536, 1024);
        if (night > 0) {
            for (const [x, y] of places.slice(0, 12)) {
                const g = ctx.createRadialGradient(x, y - 107, 1, x, y - 107, 85);
                g.addColorStop(0, 'rgba(255,197,72,' + night * 0.86 + ')');
                g.addColorStop(1, '#ffbc4900');
                oval(x, y - 107, 90, 90, g);
            }
        }
        for (const [x, y] of chimneys)
            for (let j = 0; j < 4; j++) {
                const f = (t * 0.27 + j * 0.25 + x * 0.003) % 1;
                oval(
                    x + Math.sin(t + f * 5) * f * 17 + (s.weather === 'wind' ? f * 125 : 0),
                    y - 92 * f,
                    6 + f * 19,
                    6 + f * 11,
                    'rgba(251,250,242,' + (0.42 - f * 0.42) + ')'
                );
            }
        if (s.weather === 'fog') {
            for (let i = 0; i < 12; i++) oval(((i * 309 + t * 48) % 2190) - 340, i * 83 + 11, 662, 147, '#f4faff34');
        }
        if (s.weather === 'wind') {
            for (let i = 0; i < 62; i++)
                oval((i * 43 + t * 350) % 1536, (i * 97 + 16 * Math.sin(i + t * 4)) % 1024, 10, 3, '#937020b0');
        }
        if (s.weather === 'rain') {
            ctx.fillStyle = '#29426b38';
            ctx.fillRect(0, 0, 1536, 1024);
            ctx.strokeStyle = '#d5efffa1';
            ctx.lineWidth = 2;
            ctx.beginPath();
            for (let i = 0; i < 230; i++) {
                const y = (i * 89 + t * 729) % 1024,
                    x = (i * 233 - y * 0.21 + 2000) % 1536;
                ctx.moveTo(x, y);
                ctx.lineTo(x - 3, y + 17);
            }
            ctx.stroke();
            for (const [x, y] of places) oval(x, y, 37, 8, '#bbd9ed85');
        }
        for (let i = 0; i < 3; i++) {
            const px = ((i * 730 + t * 26) % 2400) - 450;
            const shade = ctx.createRadialGradient(px, 117 + 320 * i, 30, px, 117 + 320 * i, 426);
            shade.addColorStop(0, '#28365529');
            shade.addColorStop(1, '#11204200');
            oval(px, 117 + 320 * i, 430, 330, shade);
        }
    }

    function paint(a) {
        const { scene: s, prior, t, age, ctx, sprite, oval } = a;
        background(a, 768, 1024);
        const u = Math.min(1, age / 1.2);
        // Ripples and a drying line between the two cottages.
        for (let i = 0; i < 4; i++) {
            ctx.strokeStyle = '#f9ffff9e';
            ctx.lineWidth = 2;
            ctx.beginPath();
            ctx.ellipse(1452 + i * 19, 338 + i * 13, 8 + 7 * Math.sin(t * 2 + i), 2.6, 0, 0, Math.PI * 2);
            ctx.stroke();
        }
        ctx.strokeStyle = '#754c31';
        ctx.beginPath();
        ctx.moveTo(612, 770);
        ctx.quadraticCurveTo(658, 795, 715, 762);
        ctx.stroke();
        for (let i = 0; i < 5; i++) {
            ctx.save();
            ctx.translate(621 + i * 19, 770 + Math.sin(i * 0.65) * 8 - i);
            ctx.rotate(0.17 * Math.sin(i + t * 3));
            ctx.fillStyle = ['#fff5d4', '#a7d2ca', '#cc6244'][i % 3];
            ctx.fillRect(0, 0, 14, 16 + (i % 2) * 9);
            ctx.restore();
        }
        s.village.owners.forEach(function (owner, i) {
            const [x, y] = places[i];
            if (owner) {
                oval(x, y - 155, 49, 49, '#ffdfa1');
                sprite('curios', owner - 1, x, y - 116, 80, 80);
            }
            if (s.village.damage[i]) {
                ctx.save();
                ctx.translate(x, y - 55);
                ctx.rotate(-0.43);
                for (let j = 0; j < s.village.damage[i]; j++) {
                    ctx.fillStyle = '#733e26';
                    ctx.fillRect(-44, j * 14, 94, 12);
                    ctx.fillStyle = '#dc994e';
                    ctx.fillRect(-42, j * 14, 90, 8);
                }
                ctx.restore();
            }
        });
        const actors = [];
        for (const group of ['people', 'pets']) {
            s[group].forEach(function (loc, i) {
                const animal = group === 'pets';
                const p = walk(prior[group][i], loc, u, i + (animal ? 16 : 0), t);
                const star = animal ? i === s.goal.animal : i === s.actor;
                actors.push({ ...p, animal, i, star });
            });
        }
        actors.sort((a, b) => a.y - b.y);
        for (const p of actors) {
            const h = (p.animal ? 59 : 86) * (p.star ? 1.24 : 1);
            oval(p.x, p.y, h * 0.33, h * 0.084, '#48251350');
            if (p.star) {
                ctx.lineWidth = 3.5;
                ctx.strokeStyle = p.animal ? '#ffe872' : '#fcfff2';
                ctx.beginPath();
                ctx.ellipse(p.x, p.y, h * 0.49, h * 0.13, 0, 0, Math.PI * 2);
                ctx.stroke();
            }
            sprite(p.animal ? 'curios' : 'vfolk', p.i, p.x, p.y, h, h, p.tilt, p.left);
            if (p.star && s.goal.won && p.animal) sprite('curios', s.prop, p.x + 17, p.y - 21, 35, 35);
        }
        atmosphere(a);
        miracle(a);
        if (s.goal.won) sparkle(a, ...places[s.destination], 28);
        const [ox, oy] = places[s.destination];
        if (s.pending || s.goal.won) sprite('curios', s.prop, ox, oy - 143 + Math.cos(t * 3) * 6, 90, 90);
        const view = a.visible;
        const size = Math.min(view.height * 0.23, (view.right - view.left) * 0.22);
        const px = s.place === 0 ? view.right - size * 0.66 : view.left + size * 0.66;
        const py = view.top + size * (1.07 + Math.sin(t * 2) * 0.034);
        oval(px, py, size * 0.37, size * 0.055, '#64422132');
        sprite('oracle', a.mood, px, py, size, size, 0.034 * Math.sin(t * 1.9));
        if (a.speaking === 'oracle') sparkle(a, px, py - size * 0.49, 12);
    }
    BY.oracleStage = { camera, background, paint, names, pets, fx };
})(window.Beyond);
