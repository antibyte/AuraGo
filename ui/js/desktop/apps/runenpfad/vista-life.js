/* Moving details on the six painted horizons. Authored in the same 640×360
   coordinate system as the paintings, then projected with their exact crop. */
(function (root) {
    'use strict';
    const TAU = Math.PI * 2;
    const wind = root.RunenpfadPixelForms.wind;
    // Each spill starts at the ledge. Width, drop and horizontal drift are in painting pixels.
    const scenes = {
        woodland: {
            key: [392, 43], hue: '#ffe196',
            falls: [[317,152,4,36,-2], [351,154,6,56,-5], [421,127,7,48,-4], [392,194,9,47,-4], [292,206,4,21,-1]],
            windows: [[313,140], [367,118], [418,106], [442,104], [442,80], [569,80]]
        },
        cavern: {
            key: [399, 76], hue: '#de9fff',
            falls: [[100,129,8,31,3], [114,164,7,43,0], [133,164,6,37,2], [260,135,7,27,-1],
                [285,182,12,16,-3], [382,169,6,43,-3], [249,216,12,32,1], [344,233,27,42,-1]],
            windows: [[31,112], [89,84], [408,107], [429,66], [476,68], [528,121], [566,118]]
        },
        desert: {
            key: [443, 45], hue: '#ffac42',
            windows: [[67,139], [100,142], [447,106], [239,191]]
        },
        glacier: {
            key: [428, 108], hue: '#80f6ff',
            falls: [[117,167,4,31,0], [281,155,13,51,-3], [271,213,10,26,-2], [397,140,41,53,-5],
                [377,194,38,61,-4], [526,170,27,54,-3]],
            windows: [[417,112], [429,109], [439,112], [404,36]]
        },
        citadel: {
            key: [452, 85], hue: '#ffad47',
            falls: [[75,128,3,35,3], [410,179,6,19,-6], [386,204,6,47,-8], [353,190,4,26,-7], [601,217,5,39,-6]],
            windows: [[65,179], [301,69], [361,68], [430,84], [480,57], [578,61]]
        },
        skyreach: {
            key: [422, 52], hue: '#ffec9e',
            falls: [[80,132,19,80,11], [329,117,22,72,-6], [568,145,20,48,-5], [562,199,12,44,0]],
            windows: [[379,95], [423,87], [469,95]]
        }
    };

    function pool(g, x, y, r, hue, a) {
        const light = g.createRadialGradient(x, y, 0, x, y, r);
        light.addColorStop(0, hue);
        light.addColorStop(0.38, hue + '68');
        light.addColorStop(1, hue + '00');
        g.fillStyle = light;
        g.globalAlpha = a;
        g.fillRect(x - r, y - r, r * 2, r * 2);
    }

    function cascade(g, fall, hot, t, alpha) {
        const [x, y, w, h, dx] = fall;
        const colour = hot ? '#ff8427' : '#9eefff';
        const speed = hot ? 0.39 : 1.27;
        pool(g, x, y + 1, 6 + w * 0.62, colour, alpha * 0.32);
        for (let i = 0; i < Math.min(37, w * 2 + 5); i++) {
            // Accelerating filaments, clipped to their own drop. Dissolve in mist at the foot.
            const u = (i * 0.618 + x * 0.17) % 1;
            const p = (t * speed * (0.63 + (i % 5) * 0.096) + i * 0.376 + y * 0.1) % 1;
            const v = 0.3 * p + 0.7 * p * p;
            const px = x + w * (u - 0.5) + dx * Math.sqrt(v) + v * Math.sin(i + t * 1.7);
            const length = Math.min(h * (1 - v), 1 + (0.06 + i % 3 * 0.052) * h * p);
            g.fillStyle = i % 3 ? colour : '#fffad6';
            g.globalAlpha = (1 - v) * (hot ? 0.42 : 0.26) * alpha;
            g.fillRect(Math.round(px), y + Math.floor(h * v), 1, Math.ceil(length));
        }
        const foot = x + dx;
        pool(g, foot, y + h, w * 0.64 + 9, colour, alpha * (0.15 + 0.06 * Math.sin(x + t * 4)));
        g.fillStyle = hot ? '#ffb440' : '#b0fcff';
        for (let j = 0; j < 8; j++) {
            const u = (t * (hot ? 0.63 : 1.5) + j * 0.41 + x) % 1;
            const reach = 2 + (j % 4) * 2;
            g.globalAlpha = alpha * 0.52 * (1 - u);
            g.fillRect(Math.round(foot + (j % 2 ? 1 : -1) * (w * 0.28 + u * reach)),
                Math.round(y + h - reach * (hot ? 1.8 * u : 3 * u * (1 - u))), 1, 1);
        }
    }

    function shafts(g, scene, t, alpha) {
        const [x, y] = scene.key;
        const light = g.createLinearGradient(x, y, x, y + 175);
        light.addColorStop(0, scene.hue);
        light.addColorStop(1, scene.hue + '00');
        g.fillStyle = light;
        for (let i = 0; i < 7; i++) {
            const drift = Math.sin(i * 19 + t * 0.42);
            const to = x - 314 + 79 * i + drift * 12;
            const spread = 8 + (i * 7) % 23;
            g.globalAlpha = alpha * (0.051 + drift * 0.021);
            g.beginPath();
            g.moveTo(x + i * 4 - 15, y);
            g.lineTo(to + spread, y + 182);
            g.lineTo(to - spread, y + 182);
            g.fill();
        }
    }

    function wheel(g, scene, t, alpha, clock) {
        const [x, y] = scene.key;
        // A gear tooth catches the light on each tick. The eclipse arcs continuously.
        const angle = (clock ? Math.floor(t * 4) / 4 / 60 : t / 19) * TAU - Math.PI / 2;
        const r = clock ? 41 : 26;
        for (let i = 0; i < 23; i++) {
            const a = angle - i * 0.035;
            const px = Math.round(x + r * Math.cos(a)), py = Math.round(y + r * Math.sin(a));
            if (!i) pool(g, px, py, 18, scene.hue, 0.54 * alpha);
            g.fillStyle = '#ffee89';
            g.globalAlpha = alpha * 0.8 * (1 - i / 23);
            g.fillRect(px, py, 1, 2);
        }
        if (!clock) return;
        for (let i = 0; i < 12; i++) {
            const a = TAU * i / 12;
            const v = Math.max(0, Math.cos(a - angle)) ** 16;
            if (v > 0.01) pool(g, x + Math.cos(a) * 35, y + Math.sin(a) * 35, 10, '#fff0a1', v * alpha * 0.55);
        }
    }

    function aurora(g, t, alpha) {
        // Two folded curtains follow the existing ribbon above the snowy ridge.
        const veil = g.createLinearGradient(0, 0, 0, 88);
        veil.addColorStop(0, '#4edaff');
        veil.addColorStop(0.57, '#27ffd8');
        veil.addColorStop(1, '#c898ff');
        g.fillStyle = veil;
        for (let i = 0; i < 133; i++) {
            const u = i / 133;
            const wave = u * 11 + t * 0.58;
            const x = Math.round(44 + 276 * u + 16 * Math.sin(wave));
            const y = Math.round(3 + 73 * u + Math.sin(2.2 * wave + t) * 6);
            const h = Math.round(7 + 4 * (1 + Math.cos(u * 84 + t * 2)));
            g.globalAlpha = alpha * Math.sin(u * Math.PI) * (0.08 + 0.06 * Math.cos(wave * 3));
            g.fillRect(x, y - h, 2, h);
            g.fillRect(x, y - h * 2, 1, h);
        }
    }

    // Follow the painted constellation from the tree line towards the moon.
    const stars = [[254, 36], [276, 36], [300, 31], [315, 24], [343, 11]];
    function moonlight(g, t, alpha) {
        const phase = t * TAU / 6;
        for (let i = 0; i < stars.length; i++) {
            const [x, y] = stars[i];
            const k = Math.max(0, Math.cos(phase - i * 0.73)) ** 4;
            if (k < 0.03) continue;
            pool(g, x, y, 22, '#70dbff', k * 0.49 * alpha);
            const half = Math.ceil(2.5 * k);
            g.fillStyle = '#d4fcff';
            g.globalAlpha = k * alpha;
            g.fillRect(x - half, y, 1 + 2 * half, 1);
            g.fillRect(x, y - half - 1, 1, 3 + 2 * half);
        }
        // Two shallow clouds pass in front of the source. Keep a warm upper
        // edge as they cross the light, then let that rim disappear again.
        g.save();
        g.scale(1, 0.25);
        for (let i = 0; i < 2; i++) {
            const x = 392 + (t * 8 + i * 110 + 74) % 220 - 110;
            const y = 44 + i * 12 + Math.cos(phase + i) * 2;
            const cover = Math.max(0, 1 - ((x - 392) / 93) ** 2) * alpha;
            if (cover <= 0) continue;
            for (let j = -2; j <= 2; j++) {
                const py = y + Math.abs(j) * 1.6;
                g.globalCompositeOperation = 'source-over';
                pool(g, x + j * 13, py * 4, 25 - 4 * Math.abs(j), '#153758', 0.42 * cover);
                g.globalCompositeOperation = 'lighter';
                pool(g, x + j * 13, py * 4 - 15, 17 - 3 * Math.abs(j), '#ffdf83', 0.27 * cover);
            }
        }
        g.restore();
        // The break in the foliage on the left admits a second warm key.
        // The fan follows the same gusts as the canopy directly above it.
        const gust = wind(68, t);
        const beam = g.createLinearGradient(64, 18, 123, 108);
        beam.addColorStop(0, '#ffbf56');
        beam.addColorStop(1, '#fff19600');
        g.fillStyle = beam;
        for (let i = 0; i < 4; i++) {
            const origin = 42 + i * 18;
            const end = origin + 85 + gust * (22 - i * 2);
            g.globalAlpha = alpha * (0.09 + 0.035 * Math.sin(i + phase));
            g.beginPath();
            g.moveTo(origin, 14);
            g.lineTo(origin + 7, 14);
            g.lineTo(end + 10, 112);
            g.lineTo(end - 11, 112);
            g.fill();
        }
    }

    function flight(g, id, t, alpha) {
        const bats = id === 'cavern';
        const white = id === 'skyreach' || id === 'glacier';
        const beat = Math.floor(t * 12);
        const travel = (t * (bats ? 32 : 21) + 286) % 840;
        const lift = wind(208, t) * 4;
        g.globalCompositeOperation = 'source-over';
        for (let i = 0; i < (bats ? 7 : 5); i++) {
            const x = Math.round(travel - 60 - i * 14 - 5 * Math.sin(i * 3 + t));
            const y = Math.round(78 + Math.cos(i * 4 + t * 0.63) * (bats ? 20 : 6) + lift + (i % 2 ? 8 : -6));
            const raised = Math.sin(beat * (bats ? 1.4 : 0.84) + i * 2.4) > 0;
            const tip = (beat + i * 3) % 9 < 3 ? 0 : raised ? -2 : 2;
            g.globalAlpha = (0.85 - i * 0.084) * alpha;
            g.fillStyle = white ? '#fffbdd' : '#10142e';
            g.fillRect(x - 1, y, 3, 1);
            for (const side of [-1, 1]) {
                g.fillRect(x + side * 2, y + tip * 0.5, 1, bats ? 2 : 1);
                g.fillRect(x + side * 3 - (side < 0 ? 1 : 0), y + tip, 2, 1);
            }
            if (!white) {
                g.fillStyle = '#c9c1a8';
                g.fillRect(x + 2, y + tip - 1, 1, 1);
            }
        }
    }

    function draw(g, id, x, y, width, time, alpha) {
        const scene = scenes[id];
        if (!scene || !alpha) return null;
        const t = Math.floor(time * 30) / 30;
        const scale = width / 640;
        g.save();
        g.translate(x, y);
        g.scale(scale, scale);
        g.globalCompositeOperation = 'lighter';
        const [cx, cy] = scene.key;
        pool(g, cx, cy, 69, scene.hue, (0.15 + 0.028 * Math.cos(t * 1.8)) * alpha);
        shafts(g, scene, t, alpha);
        for (const fall of scene.falls || []) cascade(g, fall, id === 'citadel', t, alpha);
        for (const [px, py] of scene.windows) {
            const k = 0.42 + Math.cos(t * 1.7 + px) * 0.17 + Math.cos(t * 3.2 + py) * 0.07;
            pool(g, px, py, 9 + Math.round(4 * k), scene.hue, alpha * k);
        }
        if (id === 'glacier') aurora(g, t, alpha);
        if (id === 'woodland') moonlight(g, t, alpha);
        if (id === 'citadel' || id === 'desert') wheel(g, scene, t, alpha, id === 'citadel');
        if (id !== 'citadel') flight(g, id, t, alpha);
        g.restore();
        return { x: x + cx * scale, y: y + cy * scale, strength: 0.23 * alpha };
    }

    root.RunenpfadVistaLife = { draw };
})(typeof window !== 'undefined' ? window : globalThis);
