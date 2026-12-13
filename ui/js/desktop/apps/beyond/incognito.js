/* Staged physical comedy. The shoulders of the lower actor support the next
   one, with separate pivots for the lining, tail, performers and loose props. */
(function (BY) {
    'use strict';
    const missions = ['restaurant', 'kindergarten', 'apartment', 'driving', 'wedding'];
    const backdrops = [0, 1, 2, -1, 3];
    function background({ sprite, scene }, x, y) {
        const n = backdrops[missions.indexOf(scene.mission)];
        sprite(n < 0 ? 'driving' : 'theatres', Math.max(0, n), x, y, 1536, 1024);
    }
    function camera({ scene, speaking, age, showInside }) {
        if (scene.outcome === 'exposed') return { x: 705, y: 580, zoom: 1 };
        if (showInside) return { x: 570, y: 525, zoom: 1.13 };
        if (age < 1.6 && scene.pose === 'trip') return { x: 515, y: 570, zoom: 1.24 };
        if (speaking === 'host') return { x: 1085, y: 360, zoom: scene.suspicion > 50 ? 1.64 : 1.34 };
        if (speaking === 'head') return { x: 490, y: 380, zoom: 1.36 };
        return { x: 768, y: 520, zoom: 1.03 };
    }

    function paint(a) {
        const { ctx, sprite, oval, t, age, scene: s, speaking, showInside, motion } = a;
        const mission = missions.indexOf(s.mission);
        const drive = mission === 3;
        const floor = drive ? 1150 : 950;
        const gait = age < 1.2 && s.pose === 'step';
        const trip = s.pose === 'trip' && age < 2.1;
        const falling = s.outcome === 'exposed';
        const bow = s.outcome === 'won';
        const pulse = motion ? Math.sin(t * 2.7) : 0;
        const tip = trip ? Math.sin(age * 3.1) * 0.16 : 0;
        const sway = pulse * 0.013 + tip;
        const walk = gait ? Math.sin(age * 10) : 0;
        const x = drive ? 435 : 486 + Math.sin((s.round || 0) * 1.5) * 27 + walk * 17;
        const y = floor - Math.abs(walk) * 22;
        background(a, 768, 1024);
        if (drive && s.moves?.[2] === 'drive') {
            ctx.save();
            ctx.beginPath();
            ctx.roundRect(138, 119, 1240, 587, 76);
            ctx.clip();
            const f = 1 + ((t * 0.26) % 1) * 0.14;
            ctx.translate(877, 532);
            ctx.scale(f, f);
            ctx.translate(-877, -532);
            background(a, 768, 1024);
            ctx.restore();
        }
        const light = ctx.createRadialGradient(788, 505, 395, 788, 505, 980);
        light.addColorStop(0, 'rgba(76,24,16,0)');
        light.addColorStop(1, 'rgba(37,13,16,.47)');
        ctx.fillStyle = light;
        ctx.fillRect(0, 0, 1536, 1024);
        if (!drive) {
            oval(x, floor - 7, 222, 39, '#39111b55');
            oval(1095, 945, 191, 34, '#39111b55');
        }
        const interrogating = speaking === 'host';
        const reaction = mission === 0 && (falling || s.suspicion > 65 || trip);
        const hostH = drive ? 910 : 750;
        const hx = drive ? 1130 : 1105;
        const hy = (drive ? 1110 : 958) + pulse * 3;
        sprite(
            'hosts',
            reaction ? 5 : mission,
            hx,
            hy,
            hostH,
            hostH,
            interrogating ? -0.035 + Math.sin(t * 8) * 0.009 : tip * 0.35
        );
        if (interrogating && !reaction) {
            const mouths = [
                [0.447, 0.269],
                [0.43, 0.252],
                [0.43, 0.235],
                [0.411, 0.295],
                [0.426, 0.246]
            ];
            const [mx, my] = mouths[mission];
            oval(
                hx + (mx - 0.5) * hostH + 21,
                hy - hostH * (1 - my),
                10,
                3 + Math.abs(Math.sin(t * 16)) * 8,
                '#5b2418'
            );
        }
        if (s.suspicion >= 45 && !falling) {
            ctx.font = '900 100px Georgia';
            ctx.fillStyle = '#ffed9d';
            ctx.strokeStyle = '#632e14';
            ctx.lineWidth = 7;
            ctx.strokeText('?', 1285, 245 + pulse * 12);
            ctx.fillText('?', 1285, 245 + pulse * 12);
        }
        if (falling && age > 0.95) {
            sprite('coats', 5, x + 50, 975, 825, 825);
        } else if (showInside || falling) {
            const drop = falling ? Math.min(1, age / 0.95) : 0;
            const compression = Math.max(0, 100 - (s.balance ?? 100)) * 0.38;
            const hip = x + Math.sin(t * 3) * 11,
                shoulder = hip + Math.sin(t * 3 - 0.4) * 18;
            const stack = y - 245 + compression;
            sprite('troupe', 3, x, y, 770, 805, sway * 0.72);
            sprite('troupe', 2, hip, y, 361, 361, sway + 0.45 * drop);
            sprite('troupe', 1, shoulder + drop * 224, stack + drop * drop * 256, 372, 372, -0.07 + sway - drop * 0.67);
            sprite(
                'troupe',
                0,
                shoulder - 206 * drop,
                stack - 251 + pulse * 8 + drop * drop * 454,
                356,
                356,
                sway + 0.8 * drop
            );
            if (s.signals)
                s.signals.forEach(function (signal, i) {
                    if (!signal || signal === 'none' || age > 1.3) return;
                    const px = shoulder + 139,
                        py = stack - 367 + i * 212;
                    ctx.fillStyle = '#fff3c9';
                    ctx.font = 'bold 54px Georgia';
                    ctx.fillText(signal === 'tap' ? '· ·' : signal === 'nudge' ? '↕' : '…', px, py);
                });
        } else {
            const idx = trip ? 3 : s.suspicion >= 55 ? 2 : gait || bow ? 1 : 0;
            const h = drive ? 982 : 847;
            const tilt = sway + (bow ? 0.08 : 0);
            if (s.suspicion > 30 && idx === 0) sprite('troupe', 4, x - 136, y - 129, 241, 269, -1.1 + pulse * 0.17);
            sprite('coats', idx, x, y, h, h, tilt);
            if (idx === 0) {
                // Facial marks are attached to the actor's local pivot.
                ctx.save();
                ctx.translate(x, y);
                ctx.rotate(tilt);
                ctx.scale(h / 512, h / 512);
                if (speaking === 'head') {
                    oval(42, -393, 10, 2 + Math.abs(Math.sin(t * 16)) * 6, '#511b0f');
                    oval(43, -390, 5, 2, '#ee9677');
                }
                if (motion && t % 4.5 > 4.36) {
                    oval(18, -423, 12, 12, '#332621');
                    oval(42, -429, 7, 9, '#332621');
                }
                if (s.moves?.[1] === 'wave' && age < 1.6) {
                    ctx.strokeStyle = '#743e16';
                    ctx.lineWidth = 39;
                    ctx.lineCap = 'round';
                    const angle = Math.sin(t * 13) * 0.38;
                    ctx.beginPath();
                    ctx.moveTo(67, -237);
                    ctx.lineTo(120, -270);
                    ctx.lineTo(120 + Math.sin(angle) * 63, -270 - Math.cos(angle) * 63);
                    ctx.stroke();
                    ctx.strokeStyle = '#e49a24';
                    ctx.lineWidth = 32;
                    ctx.stroke();
                    oval(120 + Math.sin(angle) * 63, -270 - Math.cos(angle) * 63, 19, 23, '#432d22');
                }
                ctx.restore();
            }
        }
        if (s.surprise && age < 2.7 && !falling) {
            const u = Math.min(1, age / 2.7);
            sprite(
                'props',
                [0, 1, 8, 9, 10][mission],
                1300 - 1190 * u,
                915 - (mission === 2 || drive ? 58 : 485) * Math.sin(Math.PI * u),
                260,
                260,
                drive ? 0 : u * 1.6
            );
            for (let k = 0; k < 3; k++)
                sprite('props', 11, x + 100 + 330 * u, 570 - 185 * Math.sin(Math.PI * u) + k * 75, 54, 54, u * 7);
        } else if (!falling && !drive && !trip) {
            const lift = s.moves?.[1] === 'lift' ? Math.sin(Math.min(1, age / 1.2) * Math.PI) : 0;
            if (mission === 0 && !reaction) {
                // Attach the trout to the waiter's illustrated tray.
                sprite('props', 0, 945 - lift * 257, 463 + pulse * 3 - lift * 95, 207, 207, -lift * 0.14);
            } else if (mission === 1 && !showInside) {
                oval(762, 955, 88, 17, '#4e1b1440');
                sprite('props', 1, 762, 958 - lift * 400, 191, 191, pulse * 0.025);
            } else if (mission === 4) {
                // A chrome stand supports the microphone, even between lines.
                oval(749, 946, 90, 17, '#29151770');
                oval(749, 937, 77, 14, '#483b34');
                oval(749, 933, 63, 7, '#cfa681');
                ctx.fillStyle = '#594237';
                ctx.fillRect(739, 526, 20, 408);
                ctx.fillStyle = '#f9e3be';
                ctx.fillRect(744, 526, 5, 408);
                sprite('props', 4, 749, 554, 200, 200, -0.16);
                if (s.progress >= 3) sprite('props', 5, 927, 615, 125, 125, pulse * 0.075);
            }
            if (s.moves?.[1] === 'sign' || (mission === 2 && s.progress === 5)) {
                sprite('props', s.moves[1] === 'sign' ? 6 : 2, x + 171, y - 299, 170, 170, -0.15);
            }
        }
        if (drive) {
            ctx.save();
            ctx.beginPath();
            ctx.rect(0, 808, 1536, 216);
            ctx.clip();
            background(a, 768, 1024);
            ctx.restore();
            if (s.moves?.[1] === 'steer') {
                ctx.save();
                ctx.translate(260, 960);
                ctx.rotate(pulse * 0.32);
                sprite('props', 3, 0, 254, 508, 508);
                ctx.restore();
            }
        }
        if (bow)
            for (let i = 0; i < 45; i++) {
                ctx.fillStyle = ['#ffd647', '#d64345', '#88cfc0'][i % 3];
                ctx.fillRect((199 * i + Math.sin(t * 3 + i) * 31) % 1536, (i * 157 + t * 128) % 1024, 11, 18);
            }
    }
    BY.incognitoStage = { paint, camera, background, missions };
})(window.Beyond);
