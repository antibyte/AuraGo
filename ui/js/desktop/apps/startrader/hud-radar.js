/* StarTrader hud-radar: the round radar scope of the flight HUD, its target panel (ships and rocks) and the line of the pod sweep. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const SHAPES = { trader: 'square', police: 'diamond', pirate: 'triangle', navy: 'hexagon', hunter: 'cross', civ: 'circle', player: 'chevron' };
    const STANCE = { hostile: '#ff5b45', neutral: '#ffcf6e', friendly: '#64e0a0' };
    const RANGE = 4000;
    const SIZE = 168;
    const ROCK = '#b3a68f';
    const HOT = '#ff8a3c';
    const LAIR = '#ff5b45';
    const SPRITE_PX = 112;
    const SWEEP_RANGE = 1500; // as far as the sweep of ST.simMining looks for pods
    const ROCK_PICTURE = { ore: 'vein-ore', ice: 'vein-ice', crystal: 'vein-crystal', gem: 'vein-gems' };
    const NOTE = 'startrader.mining.note_';
    // the notes of ST.simMining.targetInfo with their tone; note_volatile and note_fuse get the red box instead
    const NOTE_TONE = { far: 'warn', vein: 'good', away: 'dim' };
    const ROLES = ['trader', 'police', 'pirate', 'navy', 'hunter', 'civ'];
    const STANCES = ['hostile', 'neutral', 'friendly'];

    function shape(c, kind, x, y, s) {
        c.beginPath();
        switch (kind) {
        case 'square':
            c.rect(x - s * 0.8, y - s * 0.8, s * 1.6, s * 1.6);
            break;
        case 'diamond':
            c.moveTo(x, y - s * 1.2);
            c.lineTo(x + s, y);
            c.lineTo(x, y + s * 1.2);
            c.lineTo(x - s, y);
            c.closePath();
            break;
        case 'triangle':
            c.moveTo(x, y - s * 1.1);
            c.lineTo(x + s, y + s * 0.8);
            c.lineTo(x - s, y + s * 0.8);
            c.closePath();
            break;
        case 'hexagon':
            for (let k = 0; k < 6; k++) {
                const a = k * Math.PI / 3;
                const px = x + Math.cos(a) * s;
                const py = y + Math.sin(a) * s;
                if (k === 0) c.moveTo(px, py);
                else c.lineTo(px, py);
            }
            c.closePath();
            break;
        case 'cross':
            c.moveTo(x - s, y);
            c.lineTo(x + s, y);
            c.moveTo(x, y - s);
            c.lineTo(x, y + s);
            break;
        default:
            c.arc(x, y, s * 0.85, 0, Math.PI * 2);
        }
    }

    function skull(c, x, y, size, color, dark) {
        if (ST.mapMath && ST.mapMath.skull) ST.mapMath.skull(c, x, y, size, color, dark);
    }

    // The mining field: a faint disc at its true size and one dot per rock, drawn under everything that flies. The locked rock gets the
    // brackets of a target, a rock about to burst glows.
    function drawField(c, sim, map, C, R, scale) {
        const f = sim.field;
        const fm = map(f.x, f.y);
        const fx = C + fm[0] * scale;
        const fy = C - fm[1] * scale;
        const fr = f.r * scale;
        if (Math.hypot(fx - C, fy - C) <= R + fr && f.rocks.length) {
            c.beginPath();
            c.arc(fx, fy, fr, 0, Math.PI * 2);
            c.fillStyle = 'rgba(179,166,143,0.1)';
            c.fill();
            c.strokeStyle = 'rgba(179,166,143,0.35)';
            c.lineWidth = 1;
            c.stroke();
        }
        for (let i = 0; i < f.rocks.length; i++) {
            const k = f.rocks[i];
            const m = map(k.x, k.y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) > R) continue;
            c.beginPath();
            c.arc(px, py, k.state === 'fuse' ? 2.4 : 1.35, 0, Math.PI * 2);
            c.fillStyle = k.volatile ? HOT : ROCK;
            c.fill();
            if (k.id !== sim.rockTarget) continue;
            brackets(c, px, py, 6);
        }
    }

    function brackets(c, px, py, s) {
        c.strokeStyle = '#ffffff';
        c.lineWidth = 1;
        c.beginPath();
        [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((k) => {
            c.moveTo(px + k[0] * s, py + k[1] * s / 2);
            c.lineTo(px + k[0] * s, py + k[1] * s);
            c.lineTo(px + k[0] * s / 2, py + k[1] * s);
        });
        c.stroke();
    }

    function draw(canvas, sim, p, tgt, viewKind) {
        const c = canvas.getContext('2d');
        if (!c) return null;
        const S = SIZE;
        const C = S / 2;
        const R = C - 5;
        const scale = R / RANGE;
        const north = viewKind !== '3d';
        const h = p.heading || 0;
        const a = north ? 0 : Math.PI / 2 - h;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const map = (x, y) => {
            const dx = x - p.x;
            const dy = y - p.y;
            return [dx * ca - dy * sa, dx * sa + dy * ca];
        };
        c.setTransform(canvas.width / S, 0, 0, canvas.height / S, 0, 0);
        c.clearRect(0, 0, S, S);
        c.beginPath();
        c.arc(C, C, R + 3, 0, Math.PI * 2);
        c.fillStyle = 'rgba(8,10,24,0.94)';
        c.fill();
        c.save();
        c.beginPath();
        c.arc(C, C, R, 0, Math.PI * 2);
        c.clip();
        c.strokeStyle = 'rgba(255,179,71,0.22)';
        c.lineWidth = 1;
        c.beginPath();
        [1 / 3, 2 / 3].forEach((f) => {
            c.moveTo(C + R * f, C);
            c.arc(C, C, R * f, 0, Math.PI * 2);
        });
        c.moveTo(C - R, C);
        c.lineTo(C + R, C);
        c.moveTo(C, C - R);
        c.lineTo(C, C + R);
        c.stroke();
        // bodies: rings, so planets show their true size
        c.strokeStyle = '#8a97b8';
        for (let i = 0; i < sim.bodies.length; i++) {
            const b = sim.bodies[i];
            const m = map(b.x, b.y);
            const rr = Math.max(2, (b.r || 0) * scale);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) > R + rr) continue;
            c.beginPath();
            c.arc(px, py, rr, 0, Math.PI * 2);
            c.stroke();
        }
        // an ion storm (point of interest): a dashed violet ring at its true size
        const storm = sim.pois && sim.pois.storm;
        if (storm) {
            const sm = map(storm.x, storm.y);
            const sx = C + sm[0] * scale;
            const sy = C - sm[1] * scale;
            const sr = storm.r * scale;
            if (Math.hypot(sx - C, sy - C) <= R + sr) {
                c.save();
                c.strokeStyle = 'rgba(190,140,255,0.8)';
                c.setLineDash([4, 3]);
                c.beginPath();
                c.arc(sx, sy, Math.max(3, sr), 0, Math.PI * 2);
                c.stroke();
                c.restore();
            }
        }
        if (sim.field) drawField(c, sim, map, C, R, scale);
        c.restore();
        let plotted = 0;
        let rim = 0;
        const rimMark = (m, color, size) => {
            const ang = Math.atan2(-m[1], m[0]);
            const x = C + Math.cos(ang) * (R - 2);
            const y = C + Math.sin(ang) * (R - 2);
            c.beginPath();
            c.moveTo(x + Math.cos(ang) * size, y + Math.sin(ang) * size);
            c.lineTo(x + Math.cos(ang + 2.5) * size, y + Math.sin(ang + 2.5) * size);
            c.lineTo(x + Math.cos(ang - 2.5) * size, y + Math.sin(ang - 2.5) * size);
            c.closePath();
            c.fillStyle = color;
            c.fill();
            rim++;
        };
        for (let i = 0; i < sim.pods.length; i++) {
            const m = map(sim.pods[i].x, sim.pods[i].y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) > R) continue;
            c.fillStyle = '#c9b8ff';
            c.fillRect(px - 1.5, py - 1.5, 3, 3);
        }
        // the lair of a legend: a small skull, on the rim a hollow red mark
        const lair = sim.lair && sim.lair.state === 'hidden' ? sim.lair : null;
        if (lair) {
            const m = map(lair.x, lair.y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) <= R - 4) {
                skull(c, px, py, 4.6, LAIR, '#0a0818');
            } else {
                const ang = Math.atan2(-m[1], m[0]);
                skull(c, C + Math.cos(ang) * (R - 7), C + Math.sin(ang) * (R - 7), 3.8, LAIR, '#0a0818');
            }
        }
        // a crowd of ships in the middle of the scope gets smaller marks, so it does not melt into one bar
        let nearCount = 0;
        for (let i = 0; i < sim.ents.length; i++) {
            const q = sim.ents[i];
            if (q.id !== sim.playerId && Math.hypot(q.x - p.x, q.y - p.y) * scale < 14) nearCount++;
        }
        const blipSize = nearCount > 8 ? 2.0 : nearCount > 3 ? 2.6 : 3.6;
        for (let i = 0; i < sim.ents.length; i++) {
            const e = sim.ents[i];
            if (e.id === sim.playerId || e.cloaked) continue;
            const color = STANCE[e.stance] || STANCE.neutral;
            const m = map(e.x, e.y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            plotted++;
            if (Math.hypot(px - C, py - C) > R) {
                rimMark(m, color, 4);
                continue;
            }
            shape(c, SHAPES[e.role] || 'circle', px, py, blipSize);
            if (e.disabled) {
                c.strokeStyle = color;
                c.lineWidth = 1.2;
                c.stroke();
            } else {
                c.fillStyle = color;
                c.fill();
                c.strokeStyle = color;
                c.lineWidth = 1;
                c.stroke();
            }
            if (tgt && e.id === tgt.id) {
                brackets(c, px, py, 8);
            }
        }
        const nv = sim.nav;
        if (nv && nv.kind && Number.isFinite(nv.x) && Number.isFinite(nv.y)) {
            const m = map(nv.x, nv.y);
            const px = C + m[0] * scale;
            const py = C - m[1] * scale;
            if (Math.hypot(px - C, py - C) > R) {
                rimMark(m, '#6fe3ff', 5);
            } else {
                c.beginPath();
                c.moveTo(px, py - 6);
                c.lineTo(px + 5, py);
                c.lineTo(px, py + 6);
                c.lineTo(px - 5, py);
                c.closePath();
                c.strokeStyle = '#6fe3ff';
                c.lineWidth = 1.4;
                c.stroke();
            }
        }
        // player chevron at the centre
        const pa = north ? -(h - Math.PI / 2) : 0;
        c.save();
        c.translate(C, C);
        c.rotate(pa);
        c.beginPath();
        c.moveTo(0, -6);
        c.lineTo(5, 5);
        c.lineTo(0, 2.5);
        c.lineTo(-5, 5);
        c.closePath();
        c.fillStyle = '#fff4ea';
        c.fill();
        c.restore();
        c.beginPath();
        c.arc(C, C, R + 3, 0, Math.PI * 2);
        c.strokeStyle = 'rgba(255,179,71,0.55)';
        c.lineWidth = 1.5;
        c.stroke();
        return { plotted, rim };
    }

    // ---- the target panel: a ship, or a rock of the mining field --------------------------------------------------------
    // h = { mk, bar, gauge, t, fill, num, dist, setText, setAttr, setHidden, setBar, hullName, stats, keys }: the builders and write helpers
    // of the HUD. The helpers touch the DOM only when a value changed, and the picture is painted again only for another target.
    function targetPanel(h) {
        const { mk, t, fill, num, setText, setAttr, setHidden, setBar } = h;
        const tg = {
            root: mk('div', 'stt-hud-target stt-hud-panel'), sprite: mk('canvas', 'stt-hud-sprite'), name: mk('div', 'stt-hud-target-name', ''),
            sub: mk('div', 'stt-hud-target-sub', ''), tag: mk('div', 'stt-hud-target-tag', ''), dist: mk('div', 'stt-hud-target-dist', ''),
            hull: h.gauge('hull'), shield: h.gauge('shield'), cargo: mk('div', 'stt-hud-cargo'), bounty: mk('div', 'stt-hud-bounty', ''),
            intent: mk('div', 'stt-hud-target-intent', ''), threat: mk('div', 'stt-hud-target-threat', ''),
            danger: mk('div', 'stt-hud-rock-danger'), dangerText: mk('span', 'stt-hud-rock-danger-text', ''), fuse: h.bar('fuse'),
            vein: h.gauge('vein', t('startrader.hud.rock.vein')), notes: [0, 1].map(() => mk('div', 'stt-hud-rock-note', ''))
        };
        const hullLabel = tg.hull.label.textContent;
        let spriteKey = '';
        let painted = false; // the picture of the rock was there
        let cargoSig = null;
        let mode = null;
        let unsub = [];
        tg.sprite.width = SPRITE_PX;
        tg.sprite.height = SPRITE_PX;
        tg.root.hidden = true;
        const head = mk('div', 'stt-hud-target-head');
        head.appendChild(mk('span', 'stt-hud-target-title', t(h.keys.title)));
        head.appendChild(tg.dist);
        tg.danger.appendChild(tg.dangerText);
        tg.danger.appendChild(tg.fuse.root);
        const forShip = [tg.tag, tg.intent, tg.shield.root, tg.threat, tg.cargo, tg.bounty];
        const forRock = [tg.danger, tg.vein.root].concat(tg.notes);
        [head, tg.sprite, tg.name, tg.sub, tg.tag, tg.intent, tg.hull.root, tg.shield.root, tg.danger, tg.vein.root].concat(tg.notes, [tg.threat, tg.cargo, tg.bounty])
            .forEach((n) => tg.root.appendChild(n));
        forRock.forEach((n) => { n.hidden = true; });

        function setMode(next) {
            if (mode === next) return;
            mode = next;
            setAttr(tg.root, 'data-kind', next);
            forShip.forEach((n) => setHidden(n, next !== 'ship'));
            forRock.forEach((n) => setHidden(n, next !== 'rock'));
            setText(tg.hull.label, next === 'rock' ? t('startrader.hud.rock.body') : hullLabel);
        }

        // the pictures arrive when they are ready: the next write paints the panel again
        function watchArt() {
            if (unsub.length) return;
            const listen = (art, fn) => { if (art && typeof art.onChange === 'function') unsub.push(art.onChange(fn)); };
            listen(ST.shipArt, (id) => { if (id === '*manifest' || id === spriteKey.split('|')[1]) spriteKey = ''; });
            listen(ST.propArt, () => { if (mode === 'rock' && !painted) spriteKey = ''; });
        }

        function repaint(key, paint) {
            if (key === spriteKey) return;
            spriteKey = key;
            const c = tg.sprite.getContext('2d');
            if (!c) return;
            c.clearRect(0, 0, SPRITE_PX, SPRITE_PX);
            painted = paint(c) === true;
            h.stats.sprite++;
        }

        function write(sim, world, p, st, e) {
            const info = !e && sim.rockTarget && ST.simMining ? ST.simMining.targetInfo(sim) : null;
            setHidden(tg.root, !e && !info);
            if (!e && !info) {
                spriteKey = '';
                return;
            }
            watchArt();
            if (e) writeShip(sim, world, p, st, e);
            else writeRock(sim, info);
        }

        // ---- a ship ----
        function writeShip(sim, world, p, st, e) {
            setMode('ship');
            repaint(e.id + '|' + e.hull + '|' + (e.livery ? e.livery.a + e.livery.b + e.livery.glow : ''), (c) => {
                return !!(ST.shipArt && ST.shipArt.draw) && ST.shipArt.draw(c, e.hull, 'top', e.livery || null, SPRITE_PX / 2, SPRITE_PX / 2, { rot: 0, length: 96 });
            });
            setText(tg.name, e.name || t(h.keys.unknown));
            let sub = h.hullName(e.hull);
            if (e.faction && ST.factions && ST.factions.get) {
                let f = null;
                try {
                    f = ST.factions.get(world.seed, e.faction);
                } catch (err) {
                    f = null;
                }
                if (f && f.short) sub += ' · ' + f.short;
            }
            setText(tg.sub, sub);
            const role = ROLES.indexOf(e.role) >= 0 ? t('startrader.hud.role_' + e.role) : '';
            const stance = STANCES.indexOf(e.stance) >= 0 ? t('startrader.hud.stance_' + e.stance) : '';
            setText(tg.tag, role && stance ? role + ' · ' + stance : role || stance);
            setAttr(tg.tag, 'data-stance', e.stance || 'neutral');
            const d = Math.hypot(e.x - p.x, e.y - p.y);
            setText(tg.dist, h.dist(d));
            setBar(tg.hull.bar, e.maxHp > 0 ? e.hp / e.maxHp : 0);
            setBar(tg.shield.bar, e.maxShield > 0 ? e.shield / e.maxShield : 0);
            writeIntent(e, p, d);
            writeCargo(e, d, st);
            setHidden(tg.bounty, !(e.bounty > 0));
            if (e.bounty > 0) setText(tg.bounty, fill(h.keys.bounty, { amount: num(e.bounty) }));
        }

        // What the target is doing (its AI state), or its disabled timer with the boarding hint when the player can board it now.
        function writeIntent(e, p, d) {
            const C = (ST.sim && ST.sim.C) || {};
            let line;
            if (e.disabled > 0) {
                const adrift = !!(e.flags && (e.flags.derelict || e.flags.distress));
                line = adrift ? t('startrader.hud.target_adrift') : fill('startrader.hud.target_disabled', { s: num(Math.ceil(e.disabled)) });
                const near = d <= (e.stats.radius || 0) + (p.stats.radius || 0) + (C.BOARD_GAP || 60) && Math.hypot(e.vx - p.vx, e.vy - p.vy) <= (C.BOARD_SPEED || 30);
                if (near) line += ' · ' + t('startrader.hud.target_board');
            } else {
                const s = e.ai ? e.ai.state : 'idle';
                const key = s === 'attack' || s === 'pursue' ? (e.ai.target === p.id ? 'attack' : 'fight') : s === 'flee' ? 'flee' : s === 'loot' ? 'loot' : s === 'escort' ? 'escort' : s === 'wait' ? 'wait'
                    : s === 'patrol' || s === 'scan' ? 'patrol' : (s === 'travel' || s === 'dock' || s === 'jumpout' || s === 'leave') && e.role === 'trader' ? 'trade' : 'idle';
                line = t('startrader.hud.intent_' + key);
            }
            setText(tg.intent, line);
            const sw = ST.simWeapons;
            const hasDps = sw && typeof sw.dps === 'function';
            setHidden(tg.threat, !hasDps);
            if (hasDps) setText(tg.threat, fill('startrader.hud.target_threat', { theirs: num(sw.dps(e)), yours: num(sw.dps(p)) }));
        }

        function writeCargo(e, d, st) {
            let rows;
            if (!(st.scanCargo > 0) || !(d <= st.scan)) {
                rows = [t(h.keys.cargoUnknown)];
            } else {
                const list = e.cargo ? Object.keys(e.cargo).filter((k) => e.cargo[k] > 0).sort((a, b) => e.cargo[b] - e.cargo[a]).slice(0, 4) : [];
                rows = list.length
                    ? list.map((id) => fill(h.keys.cargoLine, { qty: num(e.cargo[id]), name: ST.goods && ST.goods.nameKey ? t(ST.goods.nameKey(id)) : id }))
                    : [t(h.keys.cargoEmpty)];
            }
            const sig = rows.join('\n');
            if (sig === cargoSig) return;
            cargoSig = sig;
            while (tg.cargo.firstChild) tg.cargo.removeChild(tg.cargo.firstChild);
            rows.forEach((r) => tg.cargo.appendChild(mk('div', 'stt-hud-cargo-line', r)));
        }

        // ---- a rock: what is in it, its strength, how much of the vein is hit, and a red box while it can hurt somebody ----
        function writeRock(sim, info) {
            setMode('rock');
            const picture = info.volatile ? 'volatile' : ROCK_PICTURE[info.kind];
            repaint('rock|' + info.id + '|' + picture, (c) => {
                return !!(ST.propArt && ST.propArt.draw) && ST.propArt.draw(c, picture, SPRITE_PX / 2, SPRITE_PX / 2, { length: 92 });
            });
            const rock = ST.simMining.locked(sim);
            setText(tg.name, t(info.nameKey));
            setText(tg.sub, fill('startrader.hud.rock.holds', { name: t(ST.goods.nameKey(info.commodity)), qty: num(rock ? ST.simMining.yieldOf(rock) : 0) }));
            setText(tg.dist, h.dist(info.dist));
            setBar(tg.hull.bar, info.maxHp > 0 ? info.hp / info.maxHp : 0);
            setBar(tg.vein.bar, info.share);
            const fuse = info.state === 'fuse';
            setHidden(tg.danger, !info.volatile);
            if (info.volatile) {
                setAttr(tg.danger, 'data-fuse', fuse ? '1' : '0');
                setText(tg.dangerText, t(NOTE + (fuse ? 'fuse' : 'volatile')));
                setHidden(tg.fuse.root, !fuse);
                if (fuse) setBar(tg.fuse, info.fuse / ST.simMining.M.FUSE);
            }
            const tones = info.notes.map((k) => k.slice(NOTE.length)).filter((k) => NOTE_TONE[k]);
            tg.notes.forEach((n, i) => {
                setHidden(n, !tones[i]);
                if (!tones[i]) return;
                setAttr(n, 'data-tone', NOTE_TONE[tones[i]]);
                setText(n, t(NOTE + tones[i]));
            });
        }

        function dispose() {
            unsub.forEach((fn) => { if (typeof fn === 'function') fn(); });
            unsub = [];
        }

        return { root: tg.root, write, dispose };
    }

    // ---- the pod sweep: how many pods are left and how much room the hold has ------------------------------------------------
    function sweepLine(h) {
        const root_ = h.mk('div', 'stt-hud-sweep stt-hud-panel');
        const main = h.mk('span', 'stt-hud-sweep-main', '');
        const room = h.mk('span', 'stt-hud-sweep-room', '');
        root_.appendChild(main);
        root_.appendChild(room);
        root_.hidden = true;

        function left(sim, p, skip) {
            let n = 0;
            for (let i = 0; i < sim.pods.length; i++) {
                const pod = sim.pods[i];
                if (pod.qty > 0 && pod.life > 1 && skip.indexOf(pod.id) < 0 && Math.hypot(pod.x - p.x, pod.y - p.y) <= SWEEP_RANGE) n++;
            }
            return n;
        }

        function write(sim, world, p) {
            h.setHidden(root_, !sim.sweep);
            if (!sim.sweep) return;
            const st = (sim.flags && sim.flags.podSweep) || {};
            const n = left(sim, p, st.skip || []);
            const over = st.over || (n ? null : 'swept');
            h.setAttr(root_, 'data-state', over || 'on');
            const key = over === 'hold_full' ? 'sweep_full' : over ? 'sweep_done' : (n === 1 ? 'sweep_one' : 'sweep_left');
            h.setText(main, h.fill('startrader.hud.rock.' + key, { n: h.num(n) }));
            const free = Math.floor(p.stats.cargo - ST.ships.cargoUsed(world.player, world));
            h.setHidden(room, over === 'hold_full');
            h.setText(room, h.fill('startrader.hud.rock.sweep_room', { qty: h.num(Math.max(0, free)) }));
        }

        return { root: root_, write };
    }

    // The name of the navigation points 'field' and 'lair'; the lair carries the name of its legend.
    function placeName(id, sim, t, fill) {
        const legend = id === 'lair' && sim && sim.lair ? sim.lair.legend : null;
        if (legend) return fill('startrader.map.lair.of', { name: t('startrader.legend.' + legend + '.name') });
        return t(id === 'lair' ? 'startrader.map.lair.name' : 'startrader.map.field.name');
    }

    // draw(canvas, sim, player, targetEnt|null, viewKind) -> { plotted, rim } | null
    ST.hudRadar = { SHAPES, STANCE, RANGE, SIZE, draw, targetPanel, sweepLine, placeName };
})(typeof window !== 'undefined' ? window : globalThis);
