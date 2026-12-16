import { primary, items, gear } from './loadout.js';
import { bores, east, west, perimeter, vessels } from './frostpass.js';
import { repairRadius, plantRadius } from './escort.js';
import { passages } from './passages.js';
import { mineLimit, costFor } from './devices.js';
import { facadeLadder, terrainFor } from './landscape.js';
import { chapterStart, roles, sites, teams, teamSizes, missionMinutes, maxActors, clamp, rank, wrap, dist, spawns, arena, PANZER_SECONDS } from './maps.js';
import { observerStrip } from './observer.js';
import { RESPAWN_DELAY } from './rules.js';
import { bindings } from './store.js';
import { AUTO, ULTRA, qualityNames, TARGET_FPS } from './graphics.js';
import { visible } from './world.js';
import { uniformSource, uniformSeconds } from './scouting.js';
import { groundMap } from './verges.js';
function keyName(code, tr) {
    if (code === 'Space') return tr('space');
    return (
        { ShiftLeft: '⇧ L', ShiftRight: '⇧ R', ControlLeft: 'Ctrl L', ControlRight: 'Ctrl R' }[code] ||
        code.replace(/^(Key|Digit)/, '')
    );
}
export function el(tag, cls = '', text = '') {
    const n = document.createElement(tag);
    if (cls) n.className = 'vt-' + cls;
    if (text) n.textContent = text;
    return n;
}
export function button(text, action, cls = '', active = false) {
    const b = el('button', cls, text);
    b.type = 'button';
    b.onclick = action;
    if (active) b.classList.add('vt-chosen');
    return b;
}
export const clockText = (seconds) =>
    String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');
export const missionKeys = [
    ['port', 'bridge', 'cargo'],
    ['pumps', 'water', 'transport'],
    ['access', 'cable', 'transmit'],
    ['power', 'locks', 'cross'],
    ['hall', 'crane', 'cargo'],
    ['valley', 'cable', 'evacuate'],
    ['passEscort', 'gateEscort', 'fuelDepot'],
];
function specialties(role, tr, menu = false) {
    return Object.entries(items[role])
        .filter(([slot]) => slot !== '8' && slot !== '7')
        .map(([slot, kind]) => (slot === '10' ? '7' : slot) + '  ' + tr(kind))
        .join(menu ? ' · ' : '   ');
}
function kitText(role, tr, details = false) {
    return [
        '1 ' + tr('knife'),
        '2 ' + tr('pistol'),
        '3 ' + tr(primary[role].key),
        '4 ' + tr('grenade'),
        details && role === 1 ? '' : details && role === 3 ? '5 ' + tr('support') : specialties(role, tr, true),
        role === 4 ? 'B ' + tr('spot') : '',
    ]
        .filter(Boolean)
        .join(' · ');
}

// Cache a translucent copy of the exact surface mask, separate from the
// GPU data. Never copy device positions into this static map layer.
const groundLayers = [];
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
    // Keep faction colours stable when the observer follows the other team.
    const jade = s?.botsOnly ? 0 : s?.team;
    const w = canvas.width,
        h = canvas.height;
    ctx.save();
    ctx.clearRect(0, 0, w, h);
    ctx.scale(w / 120, h / 80);
    ctx.translate(60, 40);
    ctx.fillStyle = heading ? '#192726e6' : '#c3b994';
    ctx.fillRect(-60, -40, 120, 80);
    if (site.water) {
        ctx.fillStyle = heading ? '#31535a' : '#739298';
        ctx.fillRect(-60, site.water, 120, 42 - site.water);
    }
    ctx.strokeStyle = heading ? '#d8dcdd25' : '#493b263b';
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
        ctx.fillRect(-8, 1, 4, 10);
        ctx.fillStyle = heading ? '#d4dade' : '#424847';
        for (const [x, z, width, depth] of perimeter(site.gate))
            ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
        if (!s?.objective.blown) for (const [x, z] of vessels) dot(x, z, 2.65, '#863a27');
    }
    const terrain = terrainFor(index);
    for (const [x, z] of terrain.hills)
        for (let k = 0; k < 3; k++) {
            ctx.strokeStyle = heading ? '#87ae8c' : '#686f40';
            ctx.lineWidth = 0.38;
            ctx.strokeRect(x - 5 + k * 1.6, z - 5 + k * 1.6, 10 - k * 3.2, 10 - k * 3.2);
        }
    for (const [i, [x, z, width, depth]] of site.blocks.entries()) {
        if (s?.lostFrames?.includes(i)) continue;
        ctx.fillStyle = heading ? '#667770' : '#796e53';
        ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
        ctx.strokeStyle = heading ? '#c5c6b8' : '#e0d1a7';
        ctx.lineWidth = 0.42;
        ctx.strokeRect(x - width / 2, z - depth / 2, width, depth);
        if (i === site.cathedral) {
            ctx.fillStyle = heading ? '#ffdf9f' : '#f5deb3';
            ctx.fillRect(x - 0.53, z - 4.1, 1.06, 7.6);
            ctx.fillRect(x - 2.43, z - 2.1, 4.86, 1.08);
        }
        if (terrain.homes.includes(i) || i === site.cathedral) ladder(x + width / 2 - 1.09, z + depth / 2 - 1.09);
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
        if (!s?.lostFrames?.includes(site.blocks.length + i)) ladder(x, z);
    ctx.fillStyle = heading ? '#999e8c' : '#756444';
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
        ctx.strokeStyle = heading ? '#ffcc6d' : '#933d26';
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
            if (p.owner !== -1 && (p.ready > s.time || (!s.botsOnly && s.actors[p.owner].team !== s.team))) continue;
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
        if (s.botsOnly && s.groups) {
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
        for (const a of s.actors) {
            if ((a.y < -0.3) !== underground || a.id === s.player || (!s.botsOnly && a.team !== s.team) || !a.down) continue;
            dot(a.x, a.z, 1.55, '#ac392f');
            ctx.fillStyle = 'white';
            ctx.fillRect(a.x - 1.1, a.z - 0.34, 2.2, 0.68);
            ctx.fillRect(a.x - 0.34, a.z - 1.1, 0.68, 2.2);
        }
        for (const a of s.actors)
            if ((a.y < -0.3) === underground && a.id !== s.player && a.hp && (s.botsOnly || a.team === s.team || a.mark > s.time))
                dot(a.x, a.z, 1.18, a.team === jade ? '#7cd4c2' : '#ff5852');
        if (s.order) dot(s.order.x, s.order.z, 2.1, '#ffb647');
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
// The map is a paused snapshot. Preview a member on the map without
// moving the live camera until the spectator chooses a name.
function watchGroups(s, actions, map, tr) {
    const list = el('section', 'watchGroups');
    list.append(el('h3', 'sub', tr('botView')));
    const reset = () => mapView(map, s.index, s, true);
    for (const [t, team] of teams.entries()) {
        const groups = s.groups.filter(ids => s.actors[ids[0]].team === t);
        if (!groups.length) continue;
        const side = el('section', t ? 'rust' : 'jade');
        list.append(side);
        side.append(el('div', 'watchTeam', tr(team)));
        for (const ids of groups.sort((a, b) => b.length - a.length)) {
            const row = el('div', 'watchRow');
            side.append(row);
            for (const id of ids) {
                const name = s.actors[id].name;
                const pick = button((id === ids[0] ? '▸ ' : '') + name, () => actions.watch(id), 'watchBot', id === s.player);
                pick.setAttribute('aria-label', tr('botView') + ' · ' + name);
                pick.setAttribute('aria-pressed', String(id === s.player));
                pick.onfocus = pick.onmouseenter = () => mapView(map, s.index, { ...s, player: id, camera: null }, true);
                pick.onblur = pick.onmouseleave = reset;
                row.append(pick);
            }
        }
    }
    return list;
}
export function createPanels(root, tr, actions, profile) {
    const opts = profile.data.options;
    const label = (title, ...nodes) => {
        const row = el('div', 'row');
        row.append(el('span', 'label', title), ...nodes);
        return row;
    };
    function choices(values, selected, change) {
        const group = el('div', 'choices');
        values.forEach((v, i) => group.append(button(v, () => change(i), 'option', i === selected)));
        return group;
    }
    function card(title) {
        const n = el('div', 'dialog');
        n.append(el('h2', 'heading', title));
        return n;
    }
    function select(values, value, fn) {
        const n = el('select', 'select');
        values.forEach((v, i) => {
            const o = el('option', '', v);
            o.value = i;
            n.append(o);
        });
        n.value = value;
        n.onchange = () => {
            fn(+n.value);
            profile.save();
        };
        return n;
    }
    function settings(close) {
        const panel = card(tr('settings'));
        for (const [id, min, max, step] of [
            ['volume', 0, 1, 0.05],
            ['sensitivity', 0.15, 3, 0.05],
            ['fov', 55, 108, 1],
        ]) {
            const r = el('input');
            r.type = 'range';
            r.min = min;
            r.max = max;
            r.step = step;
            r.value = opts[id];
            r.setAttribute('aria-label', tr(id));
            const value = el('output', 'num', String(opts[id]));
            r.oninput = () => {
                opts[id] = +r.value;
                value.textContent = r.value;
                actions.volume();
            };
            r.onchange = () => profile.save();
            panel.append(label(tr(id), r, value));
        }
        const current = actions.graphics();
        const choices = qualityNames.map(tr);
        choices[AUTO] += ' · ' + TARGET_FPS + ' FPS';
        const quality = select(choices, opts.quality, (i) => {
            opts.quality = i;
            describeQuality();
        });
        quality.classList.add('vt-quality');
        quality.setAttribute('aria-label', tr('quality'));
        quality.options[ULTRA].disabled = !current.ultraAvailable;
        const description = el('p', 'hint');
        function describeQuality() {
            const lines = [];
            if (opts.quality === AUTO) {
                lines.push(tr('autoInfo'));
                if (current.choice !== AUTO || !current.fps) lines.push(choices[current.ultraAvailable ? ULTRA : 2]);
                else
                    lines.push(
                        choices[current.level] +
                            ' · ' +
                            Math.round(current.scale * 100) +
                            ' % · ' +
                            current.fps +
                            ' FPS',
                    );
            }
            if (!current.ultraAvailable && opts.quality >= ULTRA) lines.push(tr('qualityFallback'));
            description.textContent = [lines.join(' '), current.backend].filter(Boolean).join(' · ');
            description.hidden = !description.textContent;
        }
        describeQuality();
        panel.append(label(tr('quality'), quality), description);
        const reduce = el('input');
        reduce.type = 'checkbox';
        reduce.checked = opts.reduced;
        reduce.onchange = () => {
            opts.reduced = reduce.checked;
            profile.save();
        };
        panel.append(label(tr('reduced'), reduce), el('h3', 'sub', tr('controls')));
        const keys = el('div', 'keys');
        for (const name of Object.keys(bindings)) {
            const key = button(
                keyName(opts.keys[name], tr),
                () => {
                    key.textContent = '…';
                    key.onkeydown = (e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        if (e.code && e.code !== 'Escape') {
                            const other = Object.keys(opts.keys).find((id) => opts.keys[id] === e.code);
                            if (other) opts.keys[other] = opts.keys[name];
                            opts.keys[name] = e.code;
                            profile.save();
                        }
                        key.onkeydown = null;
                        for (const [i, n] of Object.keys(bindings).entries())
                            keys.children[i].lastChild.textContent = keyName(opts.keys[n], tr);
                    };
                    key.onblur = () => {
                        key.onkeydown = null;
                        key.textContent = keyName(opts.keys[name], tr);
                    };
                },
                'bind',
            );
            keys.append(label(tr(name), key));
        }
        panel.append(keys, el('p', 'hint', tr('mouse')), button(tr('back'), close, 'launch'));
        root.replaceChildren(panel);
        root.className = 'vt-layer vt-modal';
    }
    function menu(m) {
        const site = sites[m.index],
            sheet = el('section', 'sheet'),
            headline = el('div', 'title');
        headline.append(el('span', 'titleA', 'VOXEL'), el('span', 'titleB', 'TERRITORY'));
        const logo = el('div', 'brand');
        logo.append(el('i', 'badge'), headline);
        const head = el('div', 'menuBar');
        const title = 'Die letzte Wache';
        const music = button('', actions.music, 'music');
        music.append(el('span', '', title));
        music.title = title;
        music.setAttribute('aria-label', title);
        music.setAttribute('aria-pressed', String(!!m.music));
        head.append(
            logo,
            music,
            button('⚙  ' + tr('settings'), () => actions.settings(), 'gear'),
        );
        const panzer = m.mode === 'panzerfaust';
        const versus = size => size + ' × ' + size;
        const size = el('div', 'sizes');
        for (const n of teamSizes) {
            const option = button(versus(n), () => {
                opts.teamSize = n;
                profile.save();
                actions.change({ teamSize: n });
            }, 'size', m.teamSize === n);
            option.setAttribute('aria-pressed', String(m.teamSize === n));
            size.append(option);
        }
        const modes = ['campaign', 'single', 'stopwatch', 'survival', 'panzerfaust'];
        const names = modes.map(k => k === 'panzerfaust' ? tr('launcher') + ' ∞' : tr(k));
        const mode = choices(names, m.campaign ? 0 : m.mode === 'objective' ? 1 : modes.indexOf(m.mode), (i) =>
            actions.change({
                campaign: i === 0,
                mode: i < 2 ? 'objective' : modes[i],
                index: i ? m.index : chapterStart(m.index),
            }),
        );
        const chapter = el('div', 'chapter');
        const side = chapterStart(m.index);
        chapter.append(
            button('‹', () => actions.change({ index: 3 - side }), 'arrow'),
            el('strong', 'operation', side ? 'II  /  WINTERLINIE' : 'I  /  SANDSTURM'),
            button('›', () => actions.change({ index: 3 - side }), 'arrow'),
        );
        const tabs = el('div', 'tabs');
        sites.forEach((loc, i) => {
            if (chapterStart(i) !== side) return;
            tabs.append(
                button(
                    '0' + (i - side + 1) + '  ' + loc.name,
                    () => actions.change({ index: i, campaign: m.campaign && i === side }),
                    'tab',
                    i === m.index,
                ),
            );
        });
        const briefing = el('div', 'briefing'),
            paper = el('div', 'paper'),
            map = el('canvas', 'paperMap');
        map.width = 480;
        map.height = 320;
        mapView(map, m.index, null, false, arena(m.mode));
        paper.append(
            map,
            el('span', 'seal', arena(m.mode) ? versus(m.teamSize) : tr(m.team === m.index % 2 ? 'attack' : 'defend')),
        );
        const orders = el('div', 'orders');
        const minutes = panzer ? PANZER_SECONDS / 60 : m.mode === 'survival' ? 3 : missionMinutes(site, m.teamSize);
        orders.append(
            el(
                'small',
                'kicker',
                tr(side ? 'europe' : 'africa') + '   /   ' + (Number.isInteger(minutes) ? minutes : clockText(minutes * 60)) + ' MIN',
            ),
            el('h2', 'mission', site.name),
        );
        if (panzer) orders.append(el('div', 'task', tr('panzerfaustInfo')));
        else if (m.mode === 'survival') orders.append(el('div', 'task', tr('survivalInfo')));
        else
            for (const [idx, k] of missionKeys[m.index].entries()) {
                const text = site.depot && m.team !== m.index % 2
                    ? [tr('stopTank'), tr('launcher') + ' / ' + tr('mortar'), tr('defendDepot')][idx]
                    : tr(k);
                orders.append(el('div', 'task', idx + 1 + '   ' + text));
            }
        if (m.mode === 'stopwatch') orders.append(el('div', 'task', tr('stopwatchInfo')));
        briefing.append(paper, orders);
        const factions = choices(teams.map(tr), m.team, (team) => actions.change({ team }));
        const sides = el('div', 'sides');
        sides.append(factions, size);
        const kit = panzer
            ? [el('div', 'roleDesc', tr('launcher') + '  ∞   ·   ' + tr('panzerfaustKit'))]
            : [
                  choices(roles.map(tr), m.role, (role) => actions.change({ role })),
                  el('div', 'roleDesc', kitText(m.role, tr, true) + '\n' +
                      ([1, 2, 3].includes(m.role) ? '' : keyName(opts.keys.skill, tr) + '  /  ') +
                      tr(roles[m.role] + 'Info')),
              ];
        const ff = el('input');
        ff.type = 'checkbox';
        ff.checked = opts.friendly;
        ff.onchange = () => {
            opts.friendly = ff.checked;
            profile.save();
        };
        const toggles = el('div', 'toggles');
        toggles.append(
            label(
                tr('difficulty'),
                select(['easy', 'normal', 'hard'].map(tr), opts.difficulty, (i) => (opts.difficulty = i)),
            ),
            label(tr('friendly'), ff),
        );
        sheet.append(
            mode,
            chapter,
            tabs,
            briefing,
            sides,
            ...kit,
            toggles,
        );
        const launch = el('div', 'launchRow'),
            saved = profile.data.campaign;
        launch.append(button(tr('deploy') + '   →', actions.launch, 'launch'));
        const observe = button(tr('observe'), actions.observe, 'observe');
        observe.title = tr('freeFlight') + '  /  ' + tr('botView');
        launch.append(observe);
        if (saved) launch.append(button(tr('resume') + ' · ' + sites[saved.index].name, actions.resume, 'resume'));
        const st = profile.data.stats;
        sheet.append(
            launch,
            el(
                'div',
                'service',
                profile.available
                    ? versus(m.teamSize) + '     /     ' +
                          tr('wins') +
                          ' ' +
                          st.wins +
                          ' / ' +
                          st.rounds +
                          '     /     ' +
                          tr('revives') +
                          ' ' +
                          st.revives +
                          '     /     ★ ' +
                          st.awards
                    : tr('storage'),
            ),
        );
        root.className = 'vt-layer vt-lobby';
        root.replaceChildren(head, sheet);
    }
    function modal(which, s) {
        const panzer = s?.mode === 'panzerfaust';
        const panel = card(tr(which));
        const add = (name, fn) => panel.append(button(tr(name), fn, 'option'));
        if (which === 'pause') {
            add('resume', actions.play);
            if (!s?.botsOnly && !panzer) add('classes', actions.classes);
            add('settings', actions.settings);
            add('fullscreen', actions.fullscreen);
            add('leave', actions.leave);
        } else if (which === 'map') {
            const map = el('canvas', 'fullmap');
            map.width = 900;
            map.height = 600;
            mapView(map, s.index, s, true);
            function spawnPoint(e) {
                const r = map.getBoundingClientRect();
                const x = ((e.clientX - r.left) * 120) / r.width - 60;
                const z = ((e.clientY - r.top) * 80) / r.height - 40;
                const spawn = !arena(s.mode) && spawns(s).find((p) => Math.hypot(x - p.x, z - p.z) < 2.8);
                if (spawn) actions.role(s.role, spawn.base);
                else actions.order('here', x, z);
            }
            if (!s.botsOnly) map.onclick = spawnPoint;
            const legend = el('div', 'mapLegend');
            legend.append(
                map,
                el(
                    'div',
                    'hint',
                    '✚  ' +
                        tr('health') +
                        (panzer ? '' : '    ▰  ' + tr('ammo')) +
                        (arena(s.mode) ? '' : '    ⚑  ' + tr('post')),
                ),
                el(
                    'div',
                    'hint',
                    s.botsOnly
                        ? tr('watchSwitch')
                        : tr('mapHint') + (arena(s.mode) ? '' : '   ⌂  ' + tr('baseSpawn')),
                ),
            );
            if (s.botsOnly && s.groups?.length) {
                panel.classList.add('vt-groupMap');
                const layout = el('div', 'watchLayout');
                layout.append(legend, watchGroups(s, actions, map, tr));
                panel.append(layout);
            } else panel.append(legend);
        } else if (which === 'radio') {
            for (const code of panzer ? ['here'] : ['medic', 'supply', 'here', 'help'])
                add('call_' + code, () => actions.order(code));
        } else if (which === 'classes' && !panzer) {
            const base = el('input');
            base.type = 'checkbox';
            base.checked = s.baseSpawn;
            roles.forEach((role, i) =>
                panel.append(
                    button(
                        tr(role) + ' · ' + kitText(i, tr),
                        () => actions.role(i, base.checked),
                        'option',
                        i === s.role,
                    ),
                ),
            );
            if (s.mode !== 'survival') {
                base.onchange = () => actions.role(s.role, base.checked);
                panel.append(label(tr('baseSpawn'), base));
                const until = s.actors[s.player].respawn;
                if (until) panel.append(el('div', 'hint', tr('wave') + '  ' + Math.ceil(until - s.time) + ' s'));
            }
        } else if (which === 'scores') {
            if (!s.botsOnly && !arena(s.mode)) {
                const skills = el('div', 'skills');
                [...roles, 'accuracy', 'sense'].forEach((key, i) =>
                    skills.append(el('span', '', tr(key) + '  ' + s.xp[i] + '  ' + '★'.repeat(rank(s.xp[i])))),
                );
                panel.append(skills);
            }
            panel.classList.add('vt-scoreboard');
            const board = el('div', 'teamScores');
            panel.append(board);
            for (const [t, name] of teams.entries()) {
                const team = el('section', 'teamScore');
                board.append(team);
                team.append(el('h3', 'sub', tr(name) + '    /    ' + s.score[t]));
                for (const a of s.actors.filter((a) => a.team === t).sort((a, b) => b.points - a.points)) {
                    const row = el('div', 'score');
                    row.append(
                        el('span', '', !s.botsOnly && a.id === s.player ? tr('you') : a.name),
                        el('span', '', tr(roles[a.role])),
                        el('span', '', a.kills + ' / ' + a.deaths),
                        el('span', '', panzer ? '∞' : s.mode === 'survival' ? '✚ ' + a.revives : a.points + ' XP'),
                    );
                    if (!s.botsOnly && a.id === s.player) row.classList.add('vt-ownScore');
                    team.append(row);
                }
            }
        }
        if (which !== 'pause') add('back', actions.play);
        root.replaceChildren(panel);
        root.className = 'vt-layer vt-modal';
    }
    function result(s, next) {
        const panzer = s.mode === 'panzerfaust';
        const p = s.actors[s.player],
            won = s.winner === s.team;
        const panel = card(
            s.botsOnly && s.winner !== 2
                ? tr(teams[s.winner]) + '  ·  ' + tr('win')
                : tr(s.winner === 2 ? 'draw' : won ? 'win' : 'defeat'),
        );
        panel.append(
            el('h3', 'sub', sites[s.index].name + '   /   ' + clockText(s.time)),
            label(tr('scores'), el('strong', '', s.score[0] + '  –  ' + s.score[1])),
        );
        if (s.botsOnly) {
            for (const [i, name] of teams.entries()) {
                const squad = s.actors.filter((a) => a.team === i);
                const best = squad.sort((a, b) => b.points - a.points || b.kills - a.kills)[0];
                panel.append(
                    label(
                        tr(name),
                        el(
                            'strong',
                            '',
                            best.name +
                                '  ·  ' +
                                best.kills +
                                ' / ' +
                                best.deaths +
                                (panzer ? '' : '    ✚ ' + squad.reduce((total, a) => total + a.revives, 0)),
                        ),
                    ),
                );
            }
        } else if (panzer) {
            panel.append(label(tr('you'), el('strong', '', p.kills + ' / ' + p.deaths)));
        } else
            panel.append(
                label(tr('revives'), el('strong', '', String(p.revives))),
                label(tr('headshot'), el('strong', '', String(p.heads))),
                label(
                    tr('you'),
                    el('strong', '', s.mode === 'survival' ? p.kills + ' / ' + p.deaths : p.points + ' XP'),
                ),
            );
        if (s.first)
            panel.append(
                label(tr('stopwatch'), el('strong', '', clockText(s.first.time) + '  /  ' + clockText(s.time))),
            );
        if (!s.botsOnly && won && p.points >= 100) panel.append(el('strong', 'award', '★  ' + tr('award')));
        if (next) panel.append(button(tr('next') + '  →', actions.resume, 'launch'));
        panel.append(button(tr('leave'), actions.leave, 'option'));
        root.replaceChildren(panel);
        root.className = 'vt-layer vt-modal';
    }
    return {
        menu,
        modal,
        settings,
        result,
        clear() {
            root.replaceChildren();
            root.className = 'vt-layer vt-empty';
        },
    };
}
export function createHud(root, tr, opts) {
    const labels = {};
    for (const id of [
        'flash',
        'objective',
        'meter',
        'guide',
        'status',
        'vitals',
        'count',
        'radioText',
        'ability',
        'marker',
        'reticle',
        'timer',
        'roster',
        'notice',
        'aid',
        'gain',
    ]) {
        labels[id] = el('div', id);
        root.append(labels[id]);
    }
    const updateObserver = observerStrip(root, el, tr);
    const map = el('canvas', 'mini');
    map.width = 360;
    map.height = 240;
    root.append(map);
    const tags = Array.from({ length: maxActors }, () => {
        const tag = el('small', 'tag');
        root.append(tag);
        tag.hidden = true;
        return tag;
    });
    let next = 0,
        queue = [],
        lastEvent = -1;
    function caption(e, delay) {
        queue.push({ ...e, from: e.time + delay, until: e.time + delay + 2.35 });
    }
    function update(s, view, zoom = false) {
        root.classList.toggle('vt-observing', !!s.botsOnly);
        const write = (id, t) => {
            if (labels[id].textContent !== t) labels[id].textContent = t;
        };
        const survival = s.mode === 'survival';
        const panzer = s.mode === 'panzerfaust';
        const objective = s.objective;
        const defending = !s.botsOnly && s.team !== s.attack;
        let task = tr(missionKeys[s.index][s.stage]);
        if (objective.tank) {
            if (defending) task = tr('stopTank');
            else if (objective.broken) task = tr('repairTank');
            else if (!objective.working) task = tr('tank') + ' · ' + tr('waitEscort');
            task += '  ' + Math.round(objective.integrity) + '%';
        } else if (objective.kind === 'demolish') {
            if (defending) task = tr('defendDepot');
            if (objective.fuse > s.time) task = tr(defending ? 'defuse' : 'bomb') +
                '  ' + Math.ceil(objective.fuse - s.time) + ' s';
        }
        const alive = (team) => s.actors.filter((b) => b.hp && b.team === team).length;
        const leg = s.mode === 'stopwatch' ? s.leg + 1 + '/2   ·   ' : '';
        write(
            'objective',
            panzer
                ? tr(teams[0]) + '   ' + s.score[0] + '  –  ' + s.score[1] + '   ' + tr(teams[1])
                : s.botsOnly
                ? leg + (survival ? tr('survival') : task)
                : survival
                  ? tr('survival') + '    ' + alive(s.team) + '  /  ' + alive(1 - s.team)
                  : leg + tr(s.team === s.attack ? 'attack' : 'defend') + '   /   ' + task,
        );
        labels.marker.hidden = labels.meter.hidden = survival || panzer;
        labels.meter.style.setProperty('--progress', s.progress * 100 + '%');
        write('timer', clockText(Math.ceil(s.remaining)));
        const key = (name) => keyName(opts.keys[name], tr);
        if (s.botsOnly) {
            root.classList.remove('vt-watching', 'vt-optics', 'vt-scope');
            updateObserver(s, key, s.time >= next ? alive : null);
            if (s.time >= next) {
                next = s.time + 0.15;
                mapView(map, s.index, s, true);
            }
            queue = [];
            return;
        }
        const self = s.actors[s.player],
            following = s.watching >= 0,
            a = following ? s.actors[s.watching] : self,
            o = s.objective;
        const d = Math.hypot(o.x - a.x, o.z - a.z);
        const angle = wrap(Math.atan2(o.z - a.z, o.x - a.x) - a.yaw);
        const hint = '[' + key('radio') + ']  ' + tr('medic');
        const left = (until) => Math.max(0, Math.ceil(until - s.time)) + ' s';
        const watching = !self.hp && !self.down;
        root.classList.toggle('vt-watching', watching);
        const info = survival ? tr('survival') : tr('wave') + '  ' + left(self.respawn);
        let status = '';
        if (self.down) {
            const down = tr('downed') + (self.headshot ? '  ·  ' + tr('headshot') : '');
            status = down + '  ·  ' + tr('reviveTime') + '  ' + left(self.down) + '\n' + hint;
            if (!survival) status += '   /   [' + key('jump') + ']  ' + tr('giveUp') + '  ·  ' + RESPAWN_DELAY + ' s';
        } else if (watching) {
            status =
                info +
                '\n' +
                (following ? tr('watching') + '  ' + a.name + '    ·    ' + tr('watchSwitch') : tr('noActive'));
        }
        write('status', status);
        labels.reticle.hidden = !self.hp;
        labels.guide.hidden = labels.vitals.hidden = watching && !following;
        write(
            'vitals',
            '✚ ' +
                Math.ceil(a.hp) +
                ' / ' +
                a.max +
                '   ·   ' +
                Math.round(a.energy * 100) +
                '%' +
                (survival || panzer ? '' : '   ·   ' + a.points + ' XP'),
        );
        labels.vitals.classList.toggle('vt-wounded', a.hp < a.max * 0.5);
        labels.vitals.style.setProperty('--life', (100 * a.hp) / a.max + '%');
        labels.vitals.style.setProperty('--stamina', 100 * a.energy + '%');
        const medic = a.role === 1;
        root.classList.toggle('vt-optics', a.hp > 0 && !a.climbing && a.slot === 7);
        root.classList.toggle('vt-scope', a.hp > 0 && !a.climbing && a.slot === 3 && a.role === 4 && zoom);
        const item = gear(a);
        const tool = [2, 3].includes(a.slot)
            ? ''
            : tr(item === 'binoculars' ? 'optics' : item === 'satchel' && s.remote ? 'detonate' : item);
        const count =
            item === 'mortar'
                ? a.shells
                : item === 'launcher'
                  ? a.rockets
                  : item === 'grenade'
                    ? a.grenades
                    : item === 'mine'
                      ? s.mineCount + '/' + mineLimit
                      : (a.slot === 5 || a.slot === 8) && medic
                        ? a.syringes
                        : null;
        const num = a.slot === 8 ? '5 × 2' : a.slot === 7 ? 'B' : a.slot === 10 ? '7' : a.slot;
        write(
            'count',
            !a.hp
                ? ''
                : panzer
                  ? tool + '  ∞'
                  : tool
                  ? num + '  ' + tool + (item === 'mine' ? '   ◈ ' + count : count !== null ? '  ×' + count : '')
                  : a.reload
                    ? tr('reload') + '…'
                    : tr(item) + '   ' + (a.slot === 2 ? a.pistol + ' / ' + a.spare : a.ammo + ' / ' + a.reserve),
        );
        labels.count.hidden = !self.hp;
        const slots = specialties(a.role, tr);
        write(
            'ability',
            panzer
                ? tr('reload') + '  ' + Math.floor(a.charge * 100) + '%'
                : a.hp
                ? (a.slot !== 3 ? '3  ↩    ' : '') +
                      slots +
                      '    ' +
                      Math.floor(a.charge * 100) +
                      '%  ' +
                      '★'.repeat(rank(s.xp[a.role]))
                : '',
        );
        labels.ability.hidden = !self.hp || (panzer && a.charge >= 1);
        labels.ability.style.setProperty('--charge', 100 * a.charge + '%');
        const got = a.received;
        const delta = got?.hp
            ? '✚ +' + got.hp
            : got
              ? [got.ammo ? '+' + got.ammo + ' ' + tr('ammo') : '', got.syringes ? '+1 ' + tr('syringe') : '']
                    .filter(Boolean)
                    .join('  ·  ')
              : '';
        write('gain', a.hp && got && s.time - got.time < 1.6 ? delta : '');
        const hurt = a.hp < a.base;
        const needAmmo = !panzer && a.reserve < primary[a.role].clip;
        if (s.time >= next) {
            const items = s.packs.filter(
                (p) => p.ready <= s.time && (p.owner === -1 || s.actors[p.owner].team === a.team),
            );
            const anchor = items
                .filter((p) => p.kind === (hurt ? 'health' : 'ammo'))
                .sort((p, q) => dist(a, p) - dist(a, q))[0];
            const bearing = anchor ? wrap(Math.atan2(anchor.z - a.z, anchor.x - a.x) - a.yaw) : 0;
            const arrow = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖'][(Math.round((bearing * 4) / Math.PI) + 8) % 8];
            write(
                'aid',
                a.hp && anchor && (hurt || needAmmo)
                    ? arrow + '  ' + tr(anchor.kind) + '   ' + Math.round(dist(a, anchor)) + ' m'
                    : '',
            );
        }
        write(
            'guide',
            ([3, 4].includes(a.role) || rank(s.xp[6]) >= 1 ? 'B ' + tr('optics') + '    ' : '') +
                keyName(opts.keys.radio, tr) +
                ' ' +
                tr('radio') +
                '    ' +
                keyName(opts.keys.map, tr) +
                ' ' +
                tr('map') +
                (panzer ? '' : '    ' + keyName(opts.keys.classes, tr) + ' ' + tr('classes')),
        );
        const pos = view.project(o.x, o.tank ? 3.15 : 2.4, o.z);
        labels.marker.style.left = (pos ? clamp(pos[0] * 100, 8, 92) : angle < 0 ? 8 : 92) + '%';
        labels.marker.style.top = (pos ? clamp(pos[1] * 100, 17, 76) : 46) + '%';
        write('marker', (pos ? '◆' : angle < 0 ? '❮' : '❯') + ' ' + Math.round(d) + ' m');
        const post = s.post;
        let action = '';
        const command = a.role === 2 ? '5  +  ◉' : key('use');
        if (a.hp && !survival && !panzer) {
            if (d < 4.5) {
                if (o.tank) {
                    if (defending) action = tr('launcher') + ' / ' + tr('mortar');
                    else if (o.broken) action = (a.role === 2 && d <= repairRadius ? key('use') : tr('engineer')) +
                        '  ' + tr('repair') + '  ' + Math.round(o.service * 100) + '%';
                    else action = tr(missionKeys[s.index][s.stage]);
                } else if (o.kind === 'demolish' && !defending) {
                    const need = costFor('bomb', rank(s.xp[2]));
                    action = o.fuse ? task : a.role !== 2 ? tr('engineer') + ' · ' + tr('bomb') :
                        d > plantRadius ? task : a.charge < need ? tr('charge') + '  ≥ ' + Math.ceil(need * 100) + '%' :
                        key('use') + '  ' + task + '  ' + Math.round((o.arm || 0) * 100) + '%';
                } else if (o.path && (o.broken || (s.team !== s.attack && !(o.protectedUntil > s.time)))) {
                    const canAct = o.broken
                        ? s.team === s.attack && a.role === 2
                        : s.team !== s.attack && (a.role === 2 || a.role === 4);
                    action =
                        (canAct ? command + '  ' : '') +
                        tr(o.broken ? 'repair' : 'sabotage') +
                        '   ' +
                        Math.round((o.service || 0) * 100) +
                        '%';
                } else if (s.team === s.attack && o.kind === 'build')
                    action = a.role === 2 ? command + '  ' + task : tr('engineer');
                else if (o.contested) action = tr('contested');
                else if (s.team !== s.attack) action = tr('defend');
                else action = ['claim', 'escort'].includes(o.kind) ? task : key('use') + '  ' + task;
            }
            if (dist(a, post) < 2.6 && Math.abs(a.y) < 1) {
                const canAct = post.owner !== a.team && (a.role === 2 || (a.role === 4 && post.owner !== -1));
                action =
                    (canAct ? command + '  ' : '') +
                    tr('post') +
                    '  ' +
                    (post.owner < 0 ? '' : tr(teams[post.owner])) +
                    (post.progress ? '  ' + Math.round(post.progress * 100) + '%' : '');
            }
        }
        if (a.lean)
            action = key(a.lean < 0 ? 'leanLeft' : 'leanRight') + '  ' + tr(a.lean < 0 ? 'leanLeft' : 'leanRight');
        if (a.hp && [1, 3].includes(a.role) && a.slot === 6 && a.charge < 0.5) action = tr('charge') + '   ≥ 50%';
        if (
            a.hp &&
            medic &&
            s.actors.some(
                (b) =>
                    b.team === a.team &&
                    b.down > s.time &&
                    dist(a, b) < 2.25 &&
                    Math.abs(a.y - b.y) < 1 &&
                    visible(view.world(), a, { ...b, height: 0.45 }),
            )
        )
            action = '5  +  ◉   ' + tr('syringe') + '   ×' + a.syringes;
        const w = view.world();
        if (a.hp && a.role === 4) {
            if (a.disguise > s.time) action = tr('disguise') + '  ·  ' + a.coverName;
            else if (uniformSource(w, s.actors, a, s.time))
                action =
                    key('use') +
                    '  ' +
                    tr('disguise') +
                    '   ' +
                    Math.floor((a.disguiseTime / uniformSeconds) * 100) +
                    '%';
        }
        if (a.hp && item === 'mortar') action = s.arc ? '◎  ' + Math.round(dist(a, s.arc)) + ' m' : tr('blocked');
        if (a.hp && (w.access.some((l) => dist(a, l) < 1.9) || w.ladders.some((l) => dist(a, l) < 1.55))) {
            action = key('up') + ' / ' + key('down') + '   ' + tr('climb') + '   ' + Math.round(a.y * 10) / 10 + ' m';
        }
        if (a.hp && !a.climbing && a.slot === 7 && a.role === 4) action = tr('spot');
        if (a.hp && a.scan) action = tr(a.role === 2 ? 'defuse' : 'spot') + '   ' + Math.round(a.scan * 100) + '%';
        if (
            a.hp &&
            a.slot === 5 &&
            a.role === 2 &&
            !a.scan &&
            s.devices.some((m) => m.team !== s.team && m.kind !== 'support' && dist(a, m) < 1.8)
        )
            action = '◉  ' + tr('defuse');
        if (
            a.hp &&
            !panzer && ['mine', 'satchel', 'bomb', 'launcher', 'mortar', 'smoke', 'support'].includes(item) &&
            !(item === 'satchel' && s.remote)
        ) {
            if (item === 'mine' && s.placement) {
                action = s.placement.valid ? '◉  ' + tr('mineFree') : tr(s.placement.soil ? 'mineBlocked' : 'mineSoil');
            }
            const need = costFor(item, rank(s.xp[a.role]));
            if (a.charge < need) action = tr('charge') + '   ≥ ' + Math.ceil(need * 100) + '%';
            if (item === 'mine' && s.mineCount >= mineLimit)
                action = tr('mine') + '   ' + mineLimit + ' / ' + mineLimit;
        }
        if (a.hp && item === 'mortar' && !a.shells) action = tr('ammo') + '  ×0';
        if (a.hp && s.spotted && !a.scan) action = '⚑  ' + tr('mineMarked');
        if (a.hp && a.exposedUntil > s.time) action = tr('exposed');
        write('notice', self.hp ? action : '');
        if (watching) write('guide', survival || panzer ? '' : key('classes') + '  ' + tr('classes'));
        // Cull tags in screen space before ray tests. Leave the objective,
        // minimap, side roster and reticle unobstructed in a full match.
        const placed = [];
        for (const actor of s.actors) {
            const tag = tags[actor.id],
                masked = actor.hp && actor.team !== a.team && actor.disguise > s.time,
                friendly = actor.team === a.team || masked;
            tag.hidden = true;
            if (
                actor === a ||
                (!friendly && actor.mark <= s.time) ||
                (!actor.hp && (!friendly || actor.down <= s.time))
            )
                continue;
            const pos = view.project(actor.x, actor.y + (actor.hp ? actor.height + 0.29 : 0.66), actor.z);
            if (!pos) continue;
            const [x, y] = pos;
            if (x < 0.02 || x > 0.98 || y < 0.035 || y > 0.86 ||
                (x > 0.2 && x < 0.8 && y < 0.13) || (x > 0.74 && y < 0.31) ||
                (x < 0.14 && y < (s.teamSize === 16 ? 0.7 : 0.43))) continue;
            const nearby = friendly && x > 0.065 && x < 0.935 && Math.hypot(a.x - actor.x, a.z - actor.z) < 5;
            const half = nearby ? (medic ? 0.056 : 0.036) : 0.012;
            if ((Math.abs(x - 0.5) < half + 0.012 && Math.abs(y - 0.5) < 0.036) ||
                placed.some(p => Math.abs(x - p.x) < half + p.half && Math.abs(y - p.y) < 0.033) ||
                !visible(view.world(), a, actor)) continue;
            placed.push({ x, y, half });
            const name = actor.hp ? (friendly ? (medic && actor.hp < actor.max ? '✚' : '▾') : '◆') : '✚';
            tag.textContent =
                name +
                (nearby
                    ? ' ' +
                      (masked ? actor.coverName : actor.name) +
                      (medic && actor.hp ? '  ' + Math.ceil(actor.hp) : '')
                    : '');
            tag.style.left = pos[0] * 100 + '%';
            tag.style.top = pos[1] * 100 + '%';
            tag.style.color = friendly ? (actor.hp ? '#99e3d2' : '#ff6151') : '#ff6e54';
            tag.hidden = false;
        }
        // Damage belongs to the local player. Do not replay a teammate's hit on a camera switch.
        const age = s.time - self.hit;
        const pulse = watching || age < 0 ? 0 : 1 - clamp((age - 0.05) / 0.25, 0, 1);
        labels.flash.style.opacity = String(pulse * pulse * (3 - 2 * pulse) * (opts.reduced ? 0.32 : 1));
        labels.reticle.classList.toggle('vt-hit', s.time - lastEvent < 0.18);
        queue = queue.filter((q) => q.until > s.time);
        const call = queue.filter((q) => q.from <= s.time).at(-1);
        write(
            'radioText',
            call
                ? (s.actors[call.id].id === s.player ? tr('you') : s.actors[call.id].name) +
                      '   /   ' +
                      tr('call_' + call.code)
                : '',
        );
        if (s.time >= next) {
            next = s.time + 0.15;
            mapView(map, s.index, following ? { ...s, player: a.id } : s, true);
            write(
                'roster',
                s.actors
                    .filter((b) => b.team === s.team && b.id !== a.id)
                    .map((b) => (b.hp ? '• ' : '× ') + b.name + '  ' + Math.ceil(b.hp))
                    .join('\n'),
            );
        }
    }
    return {
        update,
        caption,
        hit: (t) => (lastEvent = t),
        reset() {
            for (const tag of tags) tag.hidden = true;
            next = 0;
            queue = [];
            lastEvent = -1;
        },
    };
}
