import { clamp, wrap, roles, teams } from './maps.js';
import { gear } from './loadout.js';

// One camera per window, independent of the worker and of the normal respawn view.
export function observerControls() {
    const held = new Set();
    let camera,
        selected = -1,
        last = -1,
        leg,
        previous;
    function stop() {
        held.clear();
        previous = undefined;
    }
    function cycle(s, direction) {
        const start = selected >= 0 ? selected : last >= 0 ? last : direction > 0 ? -1 : 0;
        const count = s.actors.length;
        selected = -1;
        stop();
        for (let i = 1; i <= count; i++) {
            const id = (start + direction * i + count) % count;
            if (s.actors[id].hp) {
                last = selected = id;
                break;
            }
        }
    }
    function key(s, action, down) {
        if (action === 'use' && down) {
            stop();
            if (selected >= 0) selected = -1;
            else if (s.actors[last]?.hp) selected = last;
            else cycle(s, 1);
        } else if (selected < 0 && down) held.add(action);
        else held.delete(action);
    }
    function look(x, y) {
        if (!camera || selected >= 0) return;
        camera.yaw = wrap(camera.yaw + x);
        camera.pitch = clamp(camera.pitch + y, -1.54, 1.54);
    }
    function fly(now) {
        const dt = clamp((now - (previous ?? now)) / 1000, 0, 0.1);
        previous = now;
        const forward = held.has('up') - held.has('down');
        const right = held.has('right') - held.has('left');
        const rise = held.has('jump') - held.has('duck');
        if (!forward && !right && !rise) return;
        const { yaw, pitch } = camera;
        const along = forward * Math.cos(pitch);
        const dx = Math.cos(yaw) * along - Math.sin(yaw) * right;
        const dz = Math.sin(yaw) * along + Math.cos(yaw) * right;
        const dy = forward * Math.sin(pitch) + rise;
        const speed = (dt * (held.has('sprint') ? 15 : 7.5)) / Math.max(1, Math.hypot(dx, dy, dz));
        camera.x = clamp(camera.x + dx * speed, -59, 59);
        camera.z = clamp(camera.z + dz * speed, -39, 39);
        camera.y = clamp(camera.y + dy * speed, 0.28, 38);
    }
    function view(s, now) {
        if (!camera || leg !== s.leg) {
            leg = s.leg;
            stop();
            selected = last = -1;
            const x = -57,
                z = 5;
            camera = { x, y: 9.6, z, yaw: Math.atan2(s.objective.z - z, s.objective.x - x), pitch: -0.51 };
        }
        if (selected >= 0 && !s.actors[selected].hp) cycle(s, 1);
        if (selected < 0 && now !== undefined) fly(now);
        const actor = s.actors[selected];
        return { ...s, player: selected, watching: selected, camera: actor ? null : camera, team: actor?.team ?? 0 };
    }
    return { stop, cycle, key, look, view };
}

// Match and camera state are read-only here. Key labels follow the user's bindings.
export function observerStrip(root, el, tr) {
    const observer = el('section', 'observer');
    const identity = el('strong', 'identity'),
        controls = el('div', 'flightKeys');
    const counter = el('div', 'counter');
    const teamsAlive = teams.map((name, i) => el('span', i ? 'rust' : 'jade', tr(name)));
    counter.append(...teamsAlive);
    observer.append(counter, identity, controls);
    root.append(observer);
    const write = (node, value) => {
        if (node.textContent !== value) node.textContent = value;
    };
    return (s, key, alive) => {
        const a = s.actors[s.player];
        const colour = a ? String(a.team) : '';
        if (observer.dataset.team !== colour) observer.dataset.team = colour;
        const status = a
            ? [a.name + '   /   ' + tr(teams[a.team]), tr(roles[a.role]), '✚ ' + a.hp, tr(gear(a))]
            : [tr('freeFlight')];
        write(identity, status.join('   ·   '));
        const hints = ['[' + key('use') + ']  ' + tr(a ? 'freeFlight' : 'botView'), tr('watchSwitch')];
        if (!a)
            hints.unshift(
                ['up', 'left', 'down', 'right'].map(key).join('') +
                    '   ' +
                    key('jump') +
                    ' ↑   ' +
                    key('duck') +
                    ' ↓   ' +
                    key('sprint') +
                    ' ×2',
            );
        write(controls, hints.join('   ·   '));
        if (alive) for (const [i, name] of teams.entries()) write(teamsAlive[i], tr(name) + '  ' + alive(i) + '/8');
    };
}
