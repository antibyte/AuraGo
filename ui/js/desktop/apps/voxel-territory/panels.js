import { roles, sites, teams, clamp, rank, wrap } from './maps.js';
import { bindings } from './store.js';
import { visible } from './world.js';
function keyName(code) {
    return (
        { ShiftLeft: '⇧ L', ShiftRight: '⇧ R', ControlLeft: 'Ctrl L', ControlRight: 'Ctrl R', Space: '␣' }[code] ||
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
];
export function mapView(canvas, index, s, heading = false) {
    const ctx = canvas.getContext('2d'),
        site = sites[index];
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
    for (const [x, z, width, depth] of site.blocks) {
        ctx.fillStyle = heading ? '#667770' : '#796e53';
        ctx.fillRect(x - width / 2, z - depth / 2, width, depth);
        ctx.strokeStyle = heading ? '#c5c6b8' : '#e0d1a7';
        ctx.lineWidth = 0.42;
        ctx.strokeRect(x - width / 2, z - depth / 2, width, depth);
    }
    ctx.fillStyle = heading ? '#999e8c' : '#756444';
    for (const [x, z] of site.cover) ctx.fillRect(x - 1, z - 0.8, 2, 1.6);
    const [gx, gz] = site.gate;
    if (!s || s.stage < 2) {
        ctx.fillStyle = '#952e22';
        ctx.fillRect(gx - 1, gz - 5, 2, 10);
    }
    function dot(x, z, r, color) {
        ctx.beginPath();
        ctx.arc(x, z, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
    }
    const [fx, fz] = site.flag;
    ctx.fillStyle = !s || s.flag < 0 ? '#e4d7b2' : s.flag === s.team ? '#80e1bf' : '#f2704c';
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
    if (s) {
        for (const a of s.actors)
            if (a.id !== s.player && a.hp && (a.team === s.team || a.mark > s.time))
                dot(a.x, a.z, 1.18, a.team === s.team ? '#7cd4c2' : '#ff5852');
        if (s.order) dot(s.order.x, s.order.z, 2.1, '#ffb647');
        const p = s.actors[s.player];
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
        panel.append(
            label(
                tr('quality'),
                select(['low', 'normal', 'high'].map(tr), opts.quality, (i) => (opts.quality = i)),
            ),
        );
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
                keyName(opts.keys[name]),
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
                            keys.children[i].lastChild.textContent = keyName(opts.keys[n]);
                    };
                    key.onblur = () => {
                        key.onkeydown = null;
                        key.textContent = keyName(opts.keys[name]);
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
        const mode = choices([tr('campaign'), tr('single')], +!m.campaign, (i) =>
            actions.change({ campaign: i === 0, index: i ? m.index : m.index - (m.index % 3) }),
        );
        const chapter = el('div', 'chapter');
        const side = Math.floor(m.index / 3);
        chapter.append(
            button('‹', () => actions.change({ index: (1 - side) * 3 }), 'arrow'),
            el('strong', 'operation', side ? 'II  /  WINTERLINIE' : 'I  /  SANDSTURM'),
            button('›', () => actions.change({ index: (1 - side) * 3 }), 'arrow'),
        );
        const tabs = el('div', 'tabs');
        sites.forEach((loc, i) => {
            if (Math.floor(i / 3) !== side) return;
            tabs.append(
                button(
                    '0' + ((i % 3) + 1) + '  ' + loc.name,
                    () => actions.change({ index: i, campaign: m.campaign && i % 3 === 0 }),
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
        mapView(map, m.index);
        paper.append(map, el('span', 'seal', tr(m.team === m.index % 2 ? 'attack' : 'defend')));
        const orders = el('div', 'orders');
        orders.append(
            el('small', 'kicker', tr(side ? 'europe' : 'africa') + '   /   ' + site.time + ' MIN'),
            el('h2', 'mission', site.name),
        );
        for (const [idx, k] of missionKeys[m.index].entries())
            orders.append(el('div', 'task', idx + 1 + '   ' + tr(k)));
        briefing.append(paper, orders);
        const factions = choices(teams.map(tr), m.team, (team) => actions.change({ team }));
        const classes = choices(roles.map(tr), m.role, (role) => actions.change({ role }));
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
            factions,
            classes,
            el('div', 'roleDesc', keyName(opts.keys.skill) + '  /  ' + tr(roles[m.role] + 'Info')),
            toggles,
        );
        const launch = el('div', 'launchRow'),
            saved = profile.data.campaign;
        launch.append(button(tr('deploy') + '   →', actions.launch, 'launch'));
        if (saved) launch.append(button(tr('resume') + ' · ' + sites[saved.index].name, actions.resume, 'resume'));
        const st = profile.data.stats;
        sheet.append(
            launch,
            el(
                'div',
                'service',
                profile.available
                    ? '8 × 8     /     ' +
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
        const panel = card(tr(which));
        const add = (name, fn) => panel.append(button(tr(name), fn, 'option'));
        if (which === 'pause') {
            add('resume', actions.play);
            add('classes', actions.classes);
            add('settings', actions.settings);
            add('fullscreen', actions.fullscreen);
            add('leave', actions.leave);
        } else if (which === 'map') {
            const map = el('canvas', 'fullmap');
            map.width = 900;
            map.height = 600;
            mapView(map, s.index, s, true);
            map.onclick = (e) => {
                const r = map.getBoundingClientRect();
                actions.order(
                    'here',
                    ((e.clientX - r.left) * 120) / r.width - 60,
                    ((e.clientY - r.top) * 80) / r.height - 40,
                );
            };
            panel.append(map, el('div', 'hint', tr('mapHint')));
        } else if (which === 'radio') {
            for (const code of ['medic', 'supply', 'here', 'help']) add('call_' + code, () => actions.order(code));
        } else if (which === 'classes') {
            roles.forEach((role, i) =>
                panel.append(
                    button(tr(role) + ' · ' + tr(role + 'Info'), () => actions.role(i), 'option', i === s.role),
                ),
            );
            panel.append(el('div', 'hint', tr('wave')));
        } else if (which === 'scores') {
            for (const [t, name] of teams.entries()) {
                panel.append(el('h3', 'sub', tr(name) + '    /    ' + s.score[t]));
                for (const a of s.actors.filter((a) => a.team === t).sort((a, b) => b.points - a.points)) {
                    const row = el('div', 'score');
                    row.append(
                        el('span', '', a.id === s.player ? tr('you') : a.name),
                        el('span', '', tr(roles[a.role])),
                        el('span', '', a.kills + ' / ' + a.deaths),
                        el('span', '', a.points + ' XP'),
                    );
                    panel.append(row);
                }
            }
        }
        if (which !== 'pause') add('back', actions.play);
        root.replaceChildren(panel);
        root.className = 'vt-layer vt-modal';
    }
    function result(s, next) {
        const p = s.actors[s.player],
            won = s.winner === s.team;
        const panel = card(tr(won ? 'win' : 'defeat'));
        panel.append(
            el('h3', 'sub', sites[s.index].name + '   /   ' + clockText(s.time)),
            label(tr('scores'), el('strong', '', s.score[0] + '  –  ' + s.score[1])),
            label(tr('revives'), el('strong', '', String(p.revives))),
            label(tr('you'), el('strong', '', p.points + ' XP')),
        );
        if (won && p.points >= 100) panel.append(el('strong', 'award', '★  ' + tr('award')));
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
        'flash',
        'timer',
        'roster',
        'notice',
    ]) {
        labels[id] = el('div', id);
        root.append(labels[id]);
    }
    const map = el('canvas', 'mini');
    map.width = 360;
    map.height = 240;
    root.append(map);
    const tags = Array.from({ length: 16 }, () => {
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
    function update(s, view) {
        const a = s.actors[s.player],
            o = s.objective;
        const d = Math.hypot(o.x - a.x, o.z - a.z);
        const angle = wrap(Math.atan2(o.z - a.z, o.x - a.x) - a.yaw);
        const write = (id, t) => {
            if (labels[id].textContent !== t) labels[id].textContent = t;
        };
        const task = tr(missionKeys[s.index][s.stage]);
        write('objective', tr(s.team === s.attack ? 'attack' : 'defend') + '   /   ' + task);
        labels.meter.style.setProperty('--progress', s.progress * 100 + '%');
        write('timer', clockText(Math.ceil(s.remaining)));
        write(
            'status',
            a.hp
                ? ''
                : tr(a.down > s.time ? 'downed' : 'wave') +
                      '  ' +
                      Math.ceil((a.down > s.time ? a.down : a.respawn) - s.time) +
                      ' s  ·  ' +
                      keyName(opts.keys.classes) +
                      '  ' +
                      tr('classes'),
        );
        write('vitals', '✚ ' + Math.ceil(a.hp) + '   /   ' + Math.round(a.energy * 100) + '%  ·  ' + a.points + ' XP');
        write('count', a.reload ? tr('reload') + '…' : a.ammo + '  /  ' + a.reserve);
        write(
            'ability',
            keyName(opts.keys.skill) +
                '   ' +
                tr(roles[a.role]) +
                '  ' +
                Math.floor(a.charge * 100) +
                '%   ' +
                '★'.repeat(rank(s.xp[a.role])),
        );
        write(
            'guide',
            keyName(opts.keys.radio) +
                ' ' +
                tr('radio') +
                '    ' +
                keyName(opts.keys.map) +
                ' ' +
                tr('map') +
                '    ' +
                keyName(opts.keys.classes) +
                ' ' +
                tr('classes'),
        );
        const pos = view.project(o.x, 2.4, o.z);
        labels.marker.style.left = (pos ? clamp(pos[0] * 100, 8, 92) : angle < 0 ? 8 : 92) + '%';
        labels.marker.style.top = (pos ? clamp(pos[1] * 100, 17, 76) : 46) + '%';
        write('marker', (pos ? '◆' : angle < 0 ? '❮' : '❯') + ' ' + Math.round(d) + ' m');
        write(
            'notice',
            a.hp && d < 4.5
                ? s.team === s.attack && o.kind === 'build' && a.role !== 2
                    ? tr('engineer')
                    : o.contested
                      ? tr('contested')
                      : s.team === s.attack
                        ? ['claim', 'escort'].includes(o.kind)
                            ? task
                            : keyName(opts.keys.use) + '  ' + task
                        : tr('defend')
                : '',
        );
        for (const actor of s.actors) {
            const tag = tags[actor.id],
                friendly = actor.team === a.team;
            tag.hidden = true;
            if (
                actor === a ||
                (!friendly && actor.mark <= s.time) ||
                (!actor.hp && (!friendly || actor.down <= s.time))
            )
                continue;
            const pos = view.project(actor.x, actor.y + (actor.hp ? actor.height + 0.29 : 0.66), actor.z);
            if (!pos || !visible(view.world(), a, actor)) continue;
            const nearby = Math.hypot(a.x - actor.x, a.z - actor.z) < 5;
            const name = actor.hp ? (friendly ? '▾' : '◆') : '✚';
            tag.textContent = name + (friendly && nearby ? ' ' + actor.name : '');
            tag.style.left = pos[0] * 100 + '%';
            tag.style.top = pos[1] * 100 + '%';
            tag.style.color = friendly ? (actor.hp ? '#99e3d2' : '#ffce67') : '#ff6e54';
            tag.hidden = false;
        }
        labels.flash.style.opacity = String(Math.max(0, 1 - (s.time - a.hit) * 2.5));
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
            mapView(map, s.index, s, true);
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
            next = 0;
            queue = [];
            lastEvent = -1;
        },
    };
}
