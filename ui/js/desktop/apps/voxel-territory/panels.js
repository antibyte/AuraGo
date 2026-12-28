import { captions, speechKey } from './captions.js';
import { tankCapacity, primary, items, gear, hasFlame } from './loadout.js';
import { progressLine, objectiveHint, chargeHint, combatCues, aidHint, repairMarkers, ammoReadout } from './signals.js';
import { mineLimit, costFor } from './devices.js';
import { chapterStart, missions, roles, sites, teams, teamSizes, respawnDelays, missionMinutes, clamp, rank, wrap, dist, spawns, arena, PANZER_SECONDS } from './maps.js';
import { teamTags } from './team-tags.js';
import { damageOpacity } from './hit-reaction.js';
import { instruments } from './instruments.js';
import { promotionNotice, scoreRank } from './promotions.js';
import { compass } from './compass.js';
import { observerStrip } from './observer.js';
import { bindings } from './store.js';
import { AUTO, ULTRA, qualityNames, TARGET_FPS } from './graphics.js';
import { visible, withinReach } from './world.js';
import { uniformSource, uniformSeconds } from './scouting.js';
import { mapView } from './command-map.js';
import { filmGrain, filmWear } from './newsreel.js';
import { masthead, insignia } from './insignia.js';
export { mapView };
let layout;
if (typeof navigator !== 'undefined') navigator.keyboard?.getLayoutMap?.().then(m => { layout = m; }).catch(() => {});
function keyName(code, tr) {
    if (code.startsWith('Key')) {
        const letter = layout?.get(code);
        if (letter) return letter.toUpperCase();
        if (/^de\b/i.test(document.documentElement.lang || navigator.language) && /^(KeyZ|KeyY)$/.test(code))
            return code === 'KeyZ' ? 'Y' : 'Z';
    }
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
// Titles follow stable site IDs, independent of campaign order and film variant.
export const mapTitle = (index, tr) => tr('mapName' + index);
export const missionKeys = [
    ['port', 'bridge', 'cargo'],
    ['pumps', 'water', 'transport'],
    ['access', 'cable', 'transmit'],
    ['power', 'locks', 'cross'],
    ['hall', 'crane', 'cargo'],
    ['valley', 'cable', 'evacuate'],
    ['passEscort', 'gateEscort', 'fuelDepot'],
];
function specialties(role, tr, menu = false, flame = false) {
    return Object.entries(items[role])
        .filter(([slot]) => slot !== '8' && slot !== '7')
        .map(([slot, kind]) => (slot === '10' ? '7' : slot) + '  ' + tr(flame && kind === 'launcher' ? 'flame' : kind))
        .join(menu ? ' · ' : '   ');
}
function kitText(role, tr, details = false, veteran = false) {
    return [
        '1 ' + tr('knife'),
        '2 ' + tr('pistol'),
        '3 ' + tr(primary[role].key),
        '4 ' + tr('grenade'),
        details && role === 1 ? '' : specialties(role, tr, true, veteran),
        role === 4 ? 'B ' + tr('spot') : role === 3 ? 'B ' + tr('support') : '',
    ]
        .filter(Boolean)
        .join(' · ');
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
    const logo = el('div', 'brand'), crest = el('div', 'crest');
    crest.append(insignia('wings'));
    logo.append(crest, masthead());
    const film = el('div', 'film');
    film.setAttribute('aria-hidden', 'true');
    film.append(el('div', 'grain'), el('div', 'scratches'));
    root.style.setProperty('--grain', filmGrain());
    root.style.setProperty('--wear', filmWear());
    const label = (title, ...nodes) => {
        const row = el('div', 'row');
        row.append(el('span', 'label', title), ...nodes);
        return row;
    };
    function choices(values, selected, change) {
        const group = el('div', 'choices');
        values.forEach((v, i) => {
            const option = button(v, () => change(i), 'option', i === selected);
            option.setAttribute('aria-pressed', String(i === selected));
            group.append(option);
        });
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
            const fixed = opts.raytracing && current.rayAvailable;
            quality.disabled = fixed;
            quality.value = fixed ? ULTRA : opts.quality;
            if (fixed) lines.push(tr('rayInfo'));
            else {
                if (!current.rayAvailable) lines.push(tr('rayUnavailable'));
                if (opts.quality === AUTO) {
                    lines.push(tr('autoInfo'));
                    if (current.choice !== AUTO || !current.fps) lines.push(choices[current.ultraAvailable ? ULTRA : 2]);
                    else lines.push(choices[current.level] + ' · ' + Math.round(current.scale * 100) + ' % · ' +
                        current.fps + ' FPS');
                } else if (!current.ultraAvailable && opts.quality === ULTRA) lines.push(tr('qualityFallback'));
            }
            description.textContent = [...lines, current.backend].filter(Boolean).join(' · ');
            description.hidden = !description.textContent;
        }
        describeQuality();
        panel.append(label(tr('quality'), quality), description);
        for (const id of ['raytracing', 'smoothing', 'comic', 'showFps', 'reduced', 'hdFace']) {
            const row = el('label', 'row');
            const input = el('input', id);
            input.type = 'checkbox';
            input.checked = opts[id];
            if (id === 'raytracing') {
                // A saved preference can still be cleared on a fallback device.
                input.disabled = !current.rayAvailable && !input.checked;
                row.title = tr(current.rayAvailable ? 'rayInfo' : 'rayUnavailable');
            }
            input.onchange = () => {
                opts[id] = input.checked;
                if (id === 'raytracing') {
                    input.disabled = !current.rayAvailable;
                    describeQuality();
                }
                profile.save();
            };
            row.append(el('span', 'label', tr(id)), input);
            panel.append(row);
        }
        const reset = el('div', 'rankReset');
        const clear = button(tr('resetRanks'), () => {
            const cancel = button(tr('back'), () => {
                reset.replaceChildren(clear);
                clear.focus();
            }, 'option');
            const confirm = button(tr('resetRanks'), () => {
                actions.resetRanks();
                const done = el('span', 'hint', tr('ranksReset'));
                done.setAttribute('role', 'status');
                reset.replaceChildren(done);
            }, 'option');
            reset.replaceChildren(el('p', 'hint', tr('resetRanksPrompt')), cancel, confirm);
            cancel.focus();
        }, 'option');
        if (!actions.online?.()) reset.append(clear);
        panel.append(reset, el('h3', 'sub', tr('controls')));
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
            keys.append(label(name === 'duck' ? tr('holdKey').replace('{key}', tr(name)) : tr(name), key));
        }
        panel.append(keys, el('p', 'hint', tr('mouse')), button(tr('back'), close, 'launch'),
            el('small', 'byline', 'Voxel Territory  /  AuraGo contributors · antibyte'));
        root.replaceChildren(panel);
        root.className = 'vt-layer vt-modal';
    }
    function menu(m) {
        const site = sites[m.index],
            sheet = el('section', 'sheet');
        const head = el('div', 'menuBar');
        const title = 'Die letzte Wache';
        const music = button('', actions.music, 'music');
        music.append(el('span', '', title));
        music.title = title;
        music.setAttribute('aria-label', title);
        music.setAttribute('aria-pressed', String(!!m.music));
        const settingsButton = button(tr('settings'), () => actions.settings(), 'gear');
        settingsButton.title = tr('settings');
        settingsButton.prepend(insignia('gear'));
        const training = button(tr('trainingFilm'), () => actions.training(keyName(opts.keys.use, tr)), 'training');
        training.title = roles.map(k => tr(k)).join(' · ');
        const online = button(tr('multiplayer'), actions.multiplayer, 'online');
        online.prepend(insignia('star'));
        head.append(training, online, music, settingsButton);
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
        mode.classList.add('vt-formats');
        const chapter = el('div', 'chapter');
        const side = chapterStart(m.index);
        const sandstorm = tr('campaignSandstorm'), winterLine = tr('campaignWinterLine');
        chapter.append(
            button('‹', () => actions.change({ index: 3 - side }), 'arrow'),
            el('strong', 'operation', side ? 'II  /  ' + winterLine : 'I  /  ' + sandstorm),
            button('›', () => actions.change({ index: 3 - side }), 'arrow'),
        );
        const tabs = el('div', 'tabs');
        const nextChapter = side ? sandstorm : winterLine;
        for (const arrow of chapter.querySelectorAll('button')) arrow.setAttribute('aria-label', nextChapter);
        missions(m.index).forEach((i, slot) => {
            const tab = button(mapTitle(i, tr), () => actions.change({ index: i }), 'tab', i === m.index);
            tab.prepend(el('span', 'number', '0' + (slot + 1)));
            tab.setAttribute('aria-pressed', String(i === m.index));
            if (i === m.index) tab.append(insignia('star'));
            tabs.append(tab);
        });
        const briefing = el('div', 'briefing'),
            paper = el('div', 'paper'),
            map = el('canvas', 'paperMap');
        map.width = 480;
        map.height = 320;
        mapView(map, m.index, null, false, arena(m.mode));
        const name = mapTitle(m.index, tr);
        map.setAttribute('aria-label', tr('map') + ' · ' + name);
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
                tr(m.index < 3 ? 'africa' : 'europe') + '   /   ' + (Number.isInteger(minutes) ? minutes : clockText(minutes * 60)) + ' MIN',
            ),
            el('h2', 'mission', name),
        );
        const replay = button('▶  ' + tr('showFilm'), actions.film, 'replay');
        orders.querySelector('.vt-kicker').append(replay);
        if (panzer) orders.append(el('div', 'task', tr('panzerfaustInfo').replace('{players}', 2 * m.teamSize)));
        else if (m.mode === 'survival') orders.append(el('div', 'task', tr('survivalInfo')));
        else
            for (const [idx, k] of missionKeys[m.index].entries()) {
                const text = site.depot && m.team !== m.index % 2
                    ? [tr('stopTank'), tr('launcher') + ' / ' + tr('mortar'), tr('defendDepot')][idx]
                    : tr(k);
                const task = el('div', 'task', text);
                task.prepend(el('span', 'step', String(idx + 1)));
                orders.append(task);
            }
        if (m.mode === 'stopwatch') orders.append(el('div', 'task', tr('stopwatchInfo')));
        briefing.append(orders, paper);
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
        if (!panzer) {
            kit[0].classList.add('vt-roles');
            const task = el('strong', 'roleTask', tr(roles[m.role] + 'Task'));
            kit[0].children[m.role].setAttribute('aria-description', task.textContent);
            kit[1].prepend(task);
            roles.forEach((role, i) => kit[0].children[i].prepend(insignia(role)));
        }
        const ff = el('input');
        ff.type = 'checkbox';
        ff.setAttribute('aria-label', tr('friendly'));
        ff.checked = opts.friendly;
        ff.onchange = () => {
            opts.friendly = ff.checked;
            profile.save();
        };
        const toggles = el('div', 'toggles');
        const difficulty = select(['easy', 'normal', 'hard'].map(tr), opts.difficulty, i => opts.difficulty = i);
        difficulty.setAttribute('aria-label', tr('difficulty'));
        toggles.append(label(tr('difficulty'), difficulty));
        if (m.mode !== 'survival') {
            const delay = select(respawnDelays.map(n => n + ' s'), respawnDelays.indexOf(opts.respawnDelay),
                i => opts.respawnDelay = respawnDelays[i]);
            delay.setAttribute('aria-label', tr('respawn'));
            toggles.append(label(tr('respawn'), delay));
        }
        toggles.append(label(tr('friendly'), ff));
        sheet.append(
            logo,
            mode,
            chapter,
            tabs,
            sides,
            ...kit,
            toggles,
        );
        const launch = el('div', 'launchRow'),
            saved = profile.data.campaign;
        launch.append(button(tr('deploy'), actions.launch, 'launch'));
        const observe = button(tr('observe'), actions.observe, 'observe');
        observe.title = tr('freeFlight') + '  /  ' + tr('botView');
        observe.prepend(insignia('scout'));
        launch.append(observe);
        if (saved) launch.append(button(tr('resume') + ' · ' + mapTitle(saved.index, tr), actions.resume, 'resume'));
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
        // Keep focus and scroll position when a class or mission is reselected.
        const old = root.querySelector('.vt-sheet');
        const scroll = old?.scrollTop || 0;
        const focus = [...root.querySelectorAll('button')].indexOf(document.activeElement);
        root.className = 'vt-layer vt-lobby';
        root.classList.toggle('vt-still', opts.reduced);
        root.dataset.mood = site.mood;
        root.replaceChildren(film, head, sheet, briefing);
        sheet.scrollTop = scroll;
        if (old && focus >= 0) root.querySelectorAll('button')[focus]?.focus({ preventScroll: true });
    }
    function modal(which, s) {
        const panzer = s?.mode === 'panzerfaust';
        const panel = card(tr(which));
        const add = (name, fn) => panel.append(button(tr(name), fn, 'option'));
        if (which === 'pause') {
            add('resume', actions.play);
            if (s?.online === 'free') add(actions.queued() ? 'stayViewer' : 'nextRound', actions.queue);
            if (s?.online === 'play') panel.append(el('small', 'netHint', 'Enter  /  ' + tr('teamChat')));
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
            const calls = panzer ? ['here'] : ['medic', 'supply', 'here', 'help'];
            calls.forEach((code, index) => {
                const digit = String(index + 1);
                const call = button(tr('call_' + code), () => actions.order(code), 'option');
                call.dataset.radioKey = digit;
                call.setAttribute('aria-keyshortcuts', digit);
                call.prepend(el('kbd', 'radioKey', digit));
                panel.append(call);
            });
        } else if (which === 'classes' && !panzer) {
            const base = el('input');
            base.type = 'checkbox';
            base.checked = s.baseSpawn;
            roles.forEach((role, i) =>
                panel.append(
                    button(
                        tr(role) + ' · ' + kitText(i, tr, false, hasFlame({ role: i, xp: s.xp, launcherOnly: panzer })),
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
                skills.append(scoreRank(el, s.team, s.xp));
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
                for (const a of s.actors.filter((a) => a.team === t && !a.hidden).sort((a, b) => b.points - a.points)) {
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
        root.className = which === 'radio' ? 'vt-layer vt-modal vt-liveRadio' : 'vt-layer vt-modal';
    }
    function result(s, next, seconds, report) {
        const p = s.actors[s.player], panzer = s.mode === 'panzerfaust';
        const won = s.winner === s.team, draw = s.winner === 2;
        const team = draw ? '' : tr(teams[s.winner]);
        const title = draw ? tr('draw') : s.botsOnly ? team + '  ·  ' + tr('win') : tr(won ? 'win' : 'defeat');
        const panel = el('section', 'dialog'), header = el('header', 'citation');
        panel.setAttribute('role', 'dialog');
        panel.setAttribute('aria-label', title);
        const flag = el('div', 'pennon'), words = el('div', 'verdict'), score = el('div', 'finalScore');
        flag.append(insignia(['star', 'soldier', 'wings'][s.winner]));
        const location = mapTitle(s.index, tr) + '  /  ' + clockText(s.time);
        words.append(el('small', 'dispatch', location), el('h2', 'heading', title));
        score.append(el('small', 'scoreTitle', tr('scores')), el('strong', '', s.score.join(' – ')));
        header.append(flag, words, score);
        const record = el('div', 'record');
        if (s.botsOnly) {
            for (const [i, name] of teams.entries()) {
                const squad = s.actors.filter(a => a.team === i);
                const best = squad.sort((a, b) => b.points - a.points || b.kills - a.kills)[0];
                const revives = panzer ? '' : '   ✚ ' + squad.reduce((total, a) => total + a.revives, 0);
                record.append(label(tr(name), el('strong', '', best.name + '   ' + best.kills + ' / ' + best.deaths + revives)));
            }
        } else {
            if (!panzer) record.append(
                label(tr('revives'), el('strong', '', String(p.revives))),
                label(tr('headshot'), el('strong', '', String(p.heads))),
            );
            const personal = arena(s.mode) ? p.kills + ' / ' + p.deaths : p.points + ' XP';
            record.append(label(tr('you'), el('strong', '', personal)));
        }
        if (report) {
            const row = el('div', 'lastCall', tr(speechKey(report)));
            row.setAttribute('role', 'status');
            panel.append(row);
        }
        panel.append(header, record);
        if (s.first) panel.append(label(tr('stopwatch'), el('strong', '', clockText(s.first.time) + '  /  ' + clockText(s.time))));
        if (!s.botsOnly && won && p.points >= 100) panel.append(el('strong', 'award', '★  ' + tr('award')));
        const actionsRow = el('footer', 'finalActions');
        let timer;
        if (next !== undefined) {
            const advance = button(tr('next'), actions.advanceCampaign, 'launch');
            timer = el('span', 'countdown', clockText(seconds));
            advance.append(el('br'), mapTitle(next, tr) + ' · ', timer);
            actionsRow.append(advance);
        }
        if (s.online) actionsRow.append(el('span', 'countdown', tr('next') + ' …'));
        actionsRow.append(button(tr('leave'), actions.leave, 'option'));
        panel.append(actionsRow);
        panel.dataset.side = String(s.winner);
        root.replaceChildren(panel);
        root.className = 'vt-layer vt-modal vt-result';
        return timer;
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

// Rasterize the masked arc and shadow once, before the first hit. Only the
// top quarter of the dial plus 1/16 of overscan for the arrow needs pixels.
function bearingSprite() {
    const arc = el('canvas'), sprite = el('canvas');
    arc.width = sprite.width = 1024;
    arc.height = sprite.height = 320;
    const c = arc.getContext('2d', { willReadFrequently: true });
    const sweep = c.createConicGradient(-122 * Math.PI / 180, 512, 576);
    sweep.addColorStop(0, '#db260100');
    sweep.addColorStop(22 / 360, '#ff3b18');
    sweep.addColorStop(32 / 360, '#ff9a67');
    sweep.addColorStop(42 / 360, '#ff3b18');
    sweep.addColorStop(64 / 360, '#ff3b1800');
    c.fillStyle = sweep;
    c.fillRect(0, 0, arc.width, arc.height);
    const rim = c.createRadialGradient(512, 576, 0, 512, 576, 512);
    rim.addColorStop(0.88, '#0000');
    rim.addColorStop(0.9, '#000');
    rim.addColorStop(0.97, '#000');
    rim.addColorStop(0.98, '#0000');
    c.globalCompositeOperation = 'destination-in';
    c.fillStyle = rim;
    c.fillRect(0, 0, arc.width, arc.height);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = '#ffcf99';
    c.beginPath();
    c.moveTo(512, 44);
    c.lineTo(553, 126);
    c.lineTo(512, 102);
    c.lineTo(471, 126);
    c.fill();
    const out = sprite.getContext('2d');
    out.shadowColor = '#340603';
    out.shadowBlur = 10;
    out.shadowOffsetY = 6;
    out.drawImage(arc, 0, 0);
    return sprite;
}

export function createHud(root, tr, opts, portraits, kit) {
    const labels = {};
    for (const id of [
        'flash',
        'impact',
        'bearing',
        'deployCue',
        'objective',
        'meter',
        'guide',
        'status',
        'vitals',
        'count',
        'radioText',
        'dialogue',
        'ability',
        'marker',
        'reticle',
        'timer',
        'fps',
        'roster',
        'notice',
        'aid',
        'gain',
    ]) {
        labels[id] = el('div', id);
        root.append(labels[id]);
    }
    labels.bearing.append(bearingSprite());
    const cues = combatCues(labels, tr);
    const repairs = repairMarkers(root, el, tr);
    const mission = el('section', 'missionStrip');
    mission.append(labels.objective, labels.meter);
    root.append(mission);
    const clock = el('section', 'clock');
    clock.append(labels.timer, labels.fps);
    root.append(clock);
    const comms = el('div', 'comms');
    comms.append(labels.radioText, labels.gain, labels.aid);
    root.append(comms);
    const promotion = promotionNotice(root, el, tr);
    const updateObserver = observerStrip(root, el, tr);
    const map = el('canvas', 'mini');
    const updateMap = compass(map);
    const updateInstruments = instruments(labels.vitals, el, portraits, kit);
    root.append(map);
    const tags = teamTags(root, el, tr);
    const speech = captions(labels.radioText, labels.dialogue, el, tr);
    let next = 0, lastFps = 0, empty;
    function update(s, view, zoom = false, events = []) {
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
        labels.meter.hidden = survival || panzer;
        const key = (name) => keyName(opts.keys[name], tr);
        if (!labels.meter.hidden) {
            labels.meter.style.setProperty('--progress', (s.progress * 100).toFixed(1) + '%');
            labels.meter.classList.toggle('vt-receding', objective.rate < 0);
            write('meter', progressLine(s, tr, key('use')));
        }
        write('timer', tr('roundTime') + '  ' + clockText(Math.ceil(s.remaining)));
        const fps = opts.showFps ? view.frameRate() : 0;
        if (fps !== lastFps) {
            write('fps', fps ? fps + ' FPS' : '');
            lastFps = fps;
        }
        const subject = s.watching >= 0 ? s.watching : s.player;
        const replacingMarker = repairs.update(s, view, s.actors[subject]);
        labels.marker.hidden = survival || panzer || replacingMarker;
        speech.draw(s, subject);
        promotion.update(s, events, opts.reduced);
        const actor = s.actors[subject];
        updateInstruments(actor, s.time, opts.reduced, survival || panzer, opts.hdFace);
        const cameraActor = actor && (actor.hp || actor.down || s.watching >= 0) ? actor : null;
        const signals = tags.update(s, view, cameraActor, speech.transmissions);
        updateMap(subject === s.player ? s : { ...s, player: subject, team: actor.team }, signals, opts.reduced);
        labels.flash.style.opacity = String(damageOpacity(cameraActor, s.time, s.viewSince, opts.reduced));
        if (s.botsOnly) {
            root.classList.remove('vt-watching', 'vt-optics', 'vt-scope');
            updateObserver(s, key, s.time >= next ? alive : null);
            if (s.time >= next) next = s.time + 0.15;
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
            if (!survival) status += '   /   [' + key('jump') + ']  ' + tr('giveUp') + '  ·  ' + s.respawnDelay + ' s';
        } else if (watching) {
            status =
                info +
                '\n' +
                (following ? tr('watching') + '  ' + a.name + '    ·    ' + tr('watchSwitch') : tr('noActive'));
        }
        write('status', status);
        labels.reticle.hidden = !self.hp;
        labels.guide.hidden = labels.vitals.hidden = watching && !following;
        const medic = a.role === 1;
        root.classList.toggle('vt-optics', a.hp > 0 && !a.climbing && a.slot === 7);
        root.classList.toggle('vt-scope', a.hp > 0 && !a.mounted && !a.climbing && a.slot === 3 && a.role === 4 && zoom);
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
                  ? num + '  ' + tool + (item === 'flame' ? '  ' + Math.ceil(100 * a.fuel / tankCapacity) + '%' : item === 'mine' ? '   ◈ ' + count : count !== null ? '  ×' + count : '')
                  : a.reload
                    ? tr('reload') + '…'
                    : tr(item) + '   ' + ammoReadout(a),
        );
        labels.count.hidden = !self.hp;
        const slots = specialties(a.role, tr, false, a.flame);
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
        labels.count.style.setProperty('--charge', 100 * a.charge + '%');
        const got = a.received;
        const delta = got?.hp
            ? '✚ +' + got.hp
            : got
              ? [got.ammo ? '+' + got.ammo + ' ' + tr('ammo') : '', got.syringes ? '+1 ' + tr('syringe') : '']
                    .filter(Boolean)
                    .join('  ·  ')
              : '';
        write('gain', a.hp && got && s.time - got.time < 1.6 ? delta : '');
        const hurt = a.hp < a.max;
        const needAmmo = !panzer && a.reserve < primary[a.role].clip;
        if (s.time >= next) {
            const items = s.packs.filter(
                (p) => p.ready <= s.time && Math.abs(p.y - a.y) <= 0.88 &&
                    (dist(a, p) > 3 || withinReach(view.world(), a, p)),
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
        const pos = view.project(o.x, o.tank ? o.y + 3.15 : 2.4, o.z);
        labels.marker.style.left = (pos ? clamp(pos[0] * 100, 8, 92) : angle < 0 ? 8 : 92) + '%';
        // Keep the line of fire and hit confirmation clear when aiming at the objective.
        const centred = pos && Math.abs(pos[0] - 0.5) < 0.062 && Math.abs(pos[1] - 0.5) < 0.095;
        labels.marker.style.top = (centred ? 39 : pos ? clamp(pos[1] * 100, 17, 76) : 46) + '%';
        write('marker', (pos ? '◆' : angle < 0 ? '❮' : '❯') + ' ' + Math.round(d) + ' m');
        const post = s.post;
        let action = '';
        const command = tr('holdKey').replace('{key}', key('use'));
        if (a.hp && !survival && !panzer) {
            action = objectiveHint(s, a, d, tr, key('use'), task);
            if (dist(a, post) < 2.6 && Math.abs(a.y) < 1 && withinReach(view.world(), a, post)) {
                const canAct = (a.role === 2 || (a.role === 4 && post.owner !== -1)) &&
                    (post.owner !== a.team || post.progress > 0);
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
        if (a.hp && !following && (item === 'satchel' || item === 'bomb'))
            action = chargeHint(s, a, item, tr);
        if (a.hp && item === 'mortar' && !a.shells) action = tr('ammo') + '  ×0';
        if (a.hp && s.spotted && !a.scan) action = '⚑  ' + tr('mineMarked');
        if (a.hp && a.exposedUntil > s.time) action = tr('exposed');
        if (a.hp && a.role === 3 && a.slot === 7) {
            const charge = costFor('support', rank(s.xp[3]));
            const target = a.charge < charge ? tr('charge') + ' ≥ ' + Math.ceil(charge * 100) + '%' :
                s.airMark ? '◉  ' + Math.round(dist(a, s.airMark)) + ' m' : tr('blocked');
            action = tr('support') + '  ' + s.remainingCalls + '/2' + (s.remainingCalls ? '  ·  ' + target : '');
        }
        const flight = s.flights?.find(f => f.owner === a.id && f.arrival > s.time);
        if (flight) action = '✈  ' + tr('support') + '   ' + Math.ceil(flight.arrival - s.time) + ' s';
        if (a.work) action = tr(a.work.kind === 'bomb' ? 'armCharge' : a.work.kind) + '   ' +
            (Math.ceil(a.work.left * 10) / 10).toFixed(1) + ' s';
        const m = s.gun, use = key('use');
        if (m && self.mounted) {
            const temp = Math.ceil(100 * m.heat) + '%';
            write('count', tr('heavyMG') + '  ∞');
            write('ability', m.cool > 0 ? tr('mgCool') + '  ' + m.cool.toFixed(1) + ' s' : tr('mgHeat') + '  ' + temp);
            labels.count.style.setProperty('--charge', temp);
            action = tr('mgLeave').replace('{key}', use);
        } else if (m?.near && (!a.work || a.work.kind === 'repair')) {
            if (m.broken) action = a.role !== 2 ? tr('mgBroken') :
                (a.work ? tr('mgRepair') + '  ' + a.work.left.toFixed(1) + ' s' : command + '  ' + tr('mgRepair'));
            else action = tr('mgMount').replace('{key}', use) + (m.cool > 0 ? '  ·  ' + m.cool.toFixed(1) + ' s' : '');
        }
        labels.count.classList.toggle('vt-hotBar', !!self.mounted && m?.heat > 0.7);
        if (self.hp && !action && !self.climbing) action = aidHint(s, a, w, tr, use);
        for (const e of events) if (e.type === 'empty' && e.id === self.id) empty = e;
        if (empty && (!self.hp || s.time < empty.time - 0.2 || s.time >= empty.time + 1.65)) empty = null;
        if (empty) {
            action = tr('empty_' + empty.code);
            if (empty.code !== 'grenade')
                action += '   ·   ' + tr('charge') + ' ≥ ' + Math.ceil(costFor(empty.code, rank(s.xp[a.role])) * 100) + '%';
        }
        write('notice', self.hp ? action : '');
        if (watching) write('guide', survival || panzer ? '' : key('classes') + '  ' + tr('classes'));
        cues.update(s, self, events, opts.reduced);
        if (s.time >= next) {
            next = s.time + 0.15;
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
        caption: speech.add,
        clearPromotion: promotion.reset,
        reset() {
            labels.flash.style.opacity = '0';
            empty = null;
            tags.reset();
            next = 0;
            speech.reset();
            promotion.reset();
            cues.reset();
            repairs.reset();
        },
    };
}
