import { bores, contour, crosscut, east, west, perimeter, vessels, saddle, rampart, wicket } from './frostpass.js';
import { passages } from './passages.js';
import { liftTag } from './rungs.js';
import { facadeLadder, terrainFor } from './landscape.js';
import { groundMap, clearGroundMaps } from './verges.js';
import { sites, spawns, arena } from './maps.js';

// Cache a translucent copy of the exact surface mask, separate from the
// GPU data. Never copy device positions into this static map layer.
const groundLayers = [];
export function clearMapLayers() {
    groundLayers.length = 0;
    clearGroundMaps();
}
function groundLayer(index) {
    if (groundLayers[index]) return groundLayers[index];
    const { width, height, pixels } = groundMap(index);
    const layer = document.createElement('canvas');
    layer.width = width;
    layer.height = height;
    const ctx = layer.getContext('2d');
    const ink = ctx.createImageData(width, height);
    ink.data.set(pixels);
    for (let i = 3; i < ink.data.length; i += 4) if (ink.data[i]) ink.data[i] = 150;
    ctx.putImageData(ink, 0, 0);
    return (groundLayers[index] = layer);
}
export function mapView(canvas, index, s, heading = false, skirmish = arena(s?.mode)) {
    const ctx = canvas.getContext('2d'),
        site = sites[index];
    // Only free flight and the paused director's view have a neutral overview.
    const overview = s?.botsOnly && (!heading || !!s.camera);
    const jade = overview ? 0 : s?.team;
    const w = canvas.width,
        h = canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.scale(w / 120, h / 80);
    ctx.translate(60, 40);
    ctx.fillStyle = heading ? '#ddd4b9' : '#c3b994';
    ctx.fillRect(-60, -40, 120, 80);
    if (site.water) {
        ctx.fillStyle = heading ? '#789297' : '#739298';
        ctx.fillRect(-60, site.water, 120, 42 - site.water);
    }
    ctx.strokeStyle = heading ? '#73664946' : '#493b263b';
    ctx.lineWidth = 0.2;
    for (let i = -60; i <= 60; i += 10) {
        ctx.beginPath();
        ctx.moveTo(i, -40);
        ctx.lineTo(i, 40);
        ctx.moveTo(-60, i);
        ctx.lineTo(60, i);
        ctx.stroke();
    }
    ctx.drawImage(groundLayer(index), -60, -40, 120, 80);
    if (site.depot) {
        ctx.fillStyle = heading ? '#96b5c77a' : '#58677577';
        ctx.fillRect(west, -40, east - west, 80);
        ctx.fillStyle = heading ? '#243b45' : '#ded3b6';
        for (const { z, width } of bores) ctx.fillRect(west, z - width / 2, east - west, width);
        ctx.fillRect(crosscut - 2, 1, 4, 10);
        // Draw the same stepped contours that determine the walkable ridge.
        ctx.strokeStyle = heading ? '#556a76' : '#3a535b';
        ctx.lineWidth = 0.27;
        for (const level of [1, 6, 11, 16, 21]) {
            const bands = contour(level).sort((a, b) => a[1] - b[1]);
            ctx.beginPath();
            for (const side of [-1, 1]) {
                for (const [x, z, width, depth] of bands) {
                    ctx.lineTo(x + side * width / 2, z + side * depth / 2);
                    ctx.lineTo(x + side * width / 2, z - side * depth / 2);
                }
                bands.reverse();
            }
            ctx.closePath();
            ctx.fillStyle = '#e0edf459';
            ctx.fill();
            ctx.stroke();
        }
        ctx.fillStyle = heading ? '#d4dade' : '#424847';
        for (const [x, z, width, depth] of perimeter(site.gate))
            ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
        ctx.fillStyle = '#d7a648';
        ctx.fillRect(wicket.x - 0.65, wicket.z - wicket.width / 2, 1.3, wicket.width);
        ctx.fillStyle = heading ? '#657681' : '#2b414d';
        ctx.fillRect(west, saddle.z - 1.36, east + saddle.run - west, 2.72);
        const r = rampart;
        ctx.fillRect(r.x, r.z, r.width, r.end - r.z);
        ctx.fillRect(r.x + r.width, r.z, r.run, r.width);
        ctx.fillRect(r.x + r.width, r.end - r.length, r.extension, r.length);
        ctx.fillStyle = '#ffe5a0';
        for (let x = west + 1; x < east + saddle.run; x += 2.4)
            ctx.fillRect(x, saddle.z - 0.26, 1.27, 0.52);
        for (let x = 0.5; x < r.run; x += 1.25)
            ctx.fillRect(r.x + r.width + x, r.z + 0.14, 0.32, r.width - 0.28);
        if (!s?.lostLadders?.includes(saddle.tag)) ladder(west - 1.04, saddle.z);
        if (!s?.objective.blown) for (const [x, z] of vessels) dot(x, z, 2.65, '#863a27');
    }
    const terrain = terrainFor(index);
    for (const [x, z] of terrain.hills)
        for (let k = 0; k < 3; k++) {
            ctx.strokeStyle = heading ? '#828452' : '#686f40';
            ctx.lineWidth = 0.38;
            ctx.strokeRect(x - 5 + k * 1.6, z - 5 + k * 1.6, 10 - k * 3.2, 10 - k * 3.2);
        }
    for (const [i, [x, z, width, depth]] of site.blocks.entries()) {
        if (s?.lostFrames?.includes(i)) continue;
        ctx.fillStyle = heading ? '#968e7d' : '#796e53';
        ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
        ctx.strokeStyle = heading ? '#5d584e' : '#e0d1a7';
        ctx.lineWidth = 0.42;
        ctx.strokeRect(x - width / 2, z - depth / 2, width, depth);
        if (i === site.cathedral) {
            ctx.fillStyle = heading ? '#ffdf9f' : '#f5deb3';
            ctx.fillRect(x - 0.53, z - 4.1, 1.06, 7.6);
            ctx.fillRect(x - 2.43, z - 2.1, 4.86, 1.08);
        }
        if ((terrain.homes.includes(i) || i === site.cathedral) && !s?.lostLadders?.includes(liftTag(site, i)))
            ladder(x + width / 2 - 1.09, z + depth / 2 - 1.09);
        if (terrain.homes.includes(i)) {
            const l = facadeLadder(index, site, i);
            if (!s?.lostLadders?.includes(l.tag)) ladder(l.x, l.z);
        }
    }
    function ladder(x, z) {
        ctx.fillStyle = '#283838';
        ctx.fillRect(x - 1.64, z - 2.03, 3.28, 4.06);
        ctx.fillStyle = '#ffc764';
        for (const k of [-1, 1]) ctx.fillRect(x + k - 0.19, z - 1.7, 0.38, 3.4);
        for (let i = -1; i < 2; i++) ctx.fillRect(x - 1, z + i - 0.14, 2, 0.28);
    }
    for (const [i, [x, z]] of terrain.towers.entries())
        if (!s?.lostLadders?.includes(liftTag(site, site.blocks.length + i))) ladder(x, z);
    ctx.fillStyle = heading ? '#837455' : '#756444';
    for (const [i, [x, z]] of site.cover.entries()) if (!s?.broken?.includes(i)) ctx.fillRect(x - 1, z - 0.8, 2, 1.6);
    for (const m of s?.devices || []) {
        if (m.local || m.kind !== 'mine') continue;
        ctx.fillStyle = '#141d1c';
        ctx.fillRect(m.x - 0.29, m.z - 3.1, 0.58, 3.3);
        ctx.fillRect(m.x, m.z - 3.08, 2.52, 1.98);
        ctx.fillStyle = m.team === jade ? '#60f3bd' : '#ff5844';
        ctx.fillRect(m.x + 0.21, m.z - 2.85, 2.05, 1.48);
        dot(m.x, m.z, 0.52, ctx.fillStyle);
    }
    const [gx, gz] = site.gate;
    if (!skirmish && !s?.gateGone && (!s || s.stage < 2)) {
        ctx.fillStyle = '#952e22';
        ctx.fillRect(gx - 1, gz - 5, 2, 10);
    }
    function dot(x, z, r, color) {
        ctx.beginPath();
        ctx.arc(x, z, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }
    if (!skirmish) {
        const [fx, fz] = site.flag;
        ctx.fillStyle = !s || s.flag < 0 ? '#e4d7b2' : s.flag === jade ? '#80e1bf' : '#f2704c';
        ctx.fillRect(fx - 1.6, fz - 1.6, 3.2, 3.2);
        ctx.strokeStyle = heading ? '#986033' : '#933d26';
        ctx.lineWidth = 0.52;
        ctx.setLineDash([2, 1.2]);
        ctx.beginPath();
        for (const [x, z, , path] of site.route) {
            ctx.lineTo(x, z);
            if (path) for (const [u, v] of path) ctx.lineTo(u, v);
        }
        ctx.stroke();
        ctx.setLineDash([]);
        for (const [i, [x, z]] of site.route.entries()) {
            const pos = i === s?.stage ? s.objective : { x, z };
            dot(pos.x, pos.z, 3.7, i < s?.stage ? '#3c7263' : heading && i === s?.stage ? '#e59537' : '#a83925');
            if (heading) {
                dot(pos.x, pos.z, 2.45, i === s.stage ? '#ffda65' : '#e3ce9c');
                continue;
            }
            ctx.fillStyle = '#fff5d5';
            ctx.textAlign = 'center';
            ctx.font = 'bold 4.5px monospace';
            ctx.fillText(String(i + 1), pos.x, pos.z + 1.6);
        }
        if (s?.post) {
            const p = s.post;
            ctx.fillStyle = p.owner < 0 ? '#ead6a5' : p.owner === jade ? '#83e3c3' : '#ec8561';
            ctx.fillRect(p.x - 1.6, p.z - 1.6, 3.2, 3.2);
            ctx.fillRect(p.x - 0.35, p.z - 3.5, 0.7, 2.1);
        }
    }
    const tunnel = passages(index);
    const viewer = s && (s.camera ?? s.actors[s.player]);
    const underground = viewer?.y < -0.3;
    if (tunnel) {
        if (underground) {
            ctx.fillStyle = '#09171be8';
            ctx.fillRect(-60, -40, 120, 80);
            ctx.strokeStyle = ctx.fillStyle = '#856e51';
            ctx.lineWidth = 3;
            ctx.lineCap = 'square';
            for (const path of tunnel.paths) {
                ctx.beginPath();
                for (const [x, z] of path) ctx.lineTo(x, z);
                ctx.stroke();
            }
            for (const [x,z,r] of tunnel.chambers) ctx.fillRect(x-r-0.5,z-r-0.5,2*r+1,2*r+1);
            ctx.lineWidth = 0.24;
            ctx.strokeStyle = '#ffdda1';
            ctx.beginPath();
            for (const [x,z] of tunnel.paths[0]) ctx.lineTo(x,z);
            ctx.stroke();
        }
        for (const {x,z,well} of tunnel.ports) {
            dot(x,z,2.4,'#10232b');
            if (well) {
                dot(x,z,1.8,'#ffcc6d');
                dot(x,z,1.05,'#224856');
            } else {
                ctx.fillStyle = '#ffcc6d';
                for (let i=0; i<3; i++) ctx.fillRect(x-1.42+i*0.98,z+0.6-i*0.84,1.05,0.64);
            }
        }
    }
    if (s) {
        if (!skirmish && !underground) {
            const locations = s.botsOnly ? [] : spawns(s);
            for (const spawn of locations) {
                const { x, z, base } = spawn;
                dot(x, z, 2.4, s.baseSpawn === base || locations.length === 1 ? '#76d4ba' : '#efe1ba');
                ctx.fillStyle = '#192623';
                ctx.fillRect(x - 1, z - 0.5, 2, 1.65);
                ctx.beginPath();
                ctx.moveTo(x - 1.6, z - 0.4);
                ctx.lineTo(x, z - 1.7);
                ctx.lineTo(x + 1.6, z - 0.4);
                ctx.fill();
            }
        }
        for (const p of s.packs || []) {
            if ((p.y < -0.3) !== underground) continue;
            if (p.owner !== -1 && (p.ready > s.time || (!overview && s.actors[p.owner].team !== s.team))) continue;
            const x = p.x + (p.rack ? (p.kind === 'health' ? -1.35 : 1.35) : 0);
            ctx.globalAlpha = p.ready > s.time ? 0.25 : 1;
            dot(x, p.z, 1.66, '#101918');
            ctx.fillStyle = p.kind === 'health' ? '#82ffca' : '#ffce65';
            if (p.kind === 'health') {
                ctx.fillRect(x - 1.16, p.z - 0.37, 2.32, 0.74);
                ctx.fillRect(x - 0.37, p.z - 1.16, 0.74, 2.32);
            } else {
                ctx.fillRect(x - 0.95, p.z - 0.84, 1.9, 0.61);
                ctx.fillRect(x - 0.95, p.z + 0.22, 1.9, 0.61);
            }
            ctx.globalAlpha = 1;
        }
        if (overview && !heading && s.groups) {
            ctx.save();
            for (const ids of s.groups) {
                const lead = s.actors[ids[0]];
                if ((lead.y < -0.3) !== underground) continue;
                const selected = ids.includes(s.player);
                ctx.lineWidth = selected ? 0.72 : 0.38;
                ctx.strokeStyle = selected ? '#ffe99f' : lead.team === jade ? '#85e9d8bd' : '#ff8276bd';
                ctx.beginPath();
                ctx.arc(lead.x, lead.z, selected ? 2.45 : 1.79, 0, 2 * Math.PI);
                for (let i = 1; i < ids.length; i++) {
                    const b = s.actors[ids[i]];
                    if ((b.y < -0.3) !== underground) continue;
                    ctx.moveTo(lead.x, lead.z);
                    ctx.lineTo(b.x, b.z);
                    if (selected) {
                        ctx.moveTo(b.x + 1.82, b.z);
                        ctx.arc(b.x, b.z, 1.82, 0, 2 * Math.PI);
                    }
                }
                ctx.stroke();
            }
            ctx.restore();
        }
        // The rotating medic compass draws its own clustered revival layer.
        const aidLayer = heading && !overview && s.mode !== 'panzerfaust' && s.actors[s.player]?.role === 1;
        for (const a of s.actors) {
            if (aidLayer || (a.y < -0.3) !== underground || a.id === s.player || (!overview && a.team !== s.team) || !a.down) continue;
            dot(a.x, a.z, 1.55, '#ac392f');
            ctx.fillStyle = 'white';
            ctx.fillRect(a.x - 1.1, a.z - 0.34, 2.2, 0.68);
            ctx.fillRect(a.x - 0.34, a.z - 1.1, 0.68, 2.2);
        }
        for (const a of s.actors) {
            if ((a.y < -0.3) !== underground || a.id === s.player || !a.hp || (!overview && a.team !== s.team)) continue;
            dot(a.x, a.z, 1.65, '#233330');
            dot(a.x, a.z, 1.22, a.team === jade ? '#55dfc8' : '#ff5852');
        }
        // Never consult current enemy transforms, even for the floor or direction.
        if (!overview) for (const r of s.contacts?.[s.team] || []) {
            const age = s.time - r.at;
            if (age < 0 || age >= 30 || (r.y < -0.3) !== underground) continue;
            ctx.globalAlpha = Math.min(1, 0.4 + (30 - age) / 10);
            dot(r.x, r.z, 1.7, '#581b18');
            dot(r.x, r.z, 1.3, '#eb4838');
            if (age > 1) dot(r.x, r.z, 0.68, '#f4dfb9');
            ctx.globalAlpha = 1;
        }
        if (s.order) dot(s.order.x, s.order.z, 2.1, '#ffb647');
        if (heading) {
            ctx.restore();
            return;
        }
        const p = viewer;
        ctx.translate(p.x, p.z);
        ctx.rotate(p.yaw);
        ctx.fillStyle = 'white';
        ctx.beginPath();
        ctx.moveTo(3.2, 0);
        ctx.lineTo(-2, -2);
        ctx.lineTo(-1, 0);
        ctx.lineTo(-2, 2);
        ctx.fill();
    }
    ctx.restore();
}
