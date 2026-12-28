import { clamp, wrap, roles, teams } from './maps.js';
import { passages, opening, below, bed } from './passages.js';
import { gear } from './loadout.js';
import { flySurface } from './flight.js';

// One camera per window, independent of the worker and of the normal respawn view.
export function observerControls(readEye, readWorld) {
    const held = new Set();
    let camera,
        selected = -1,
        rendered = -1,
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
        if (down && selected >= 0 && (action === 'flight' || action === 'jump')) {
            // Detach at the interpolated eye, including lean, stance and
            // treatment. A new selection may not have had its first frame yet.
            const eye = selected === rendered && readEye?.();
            const a = s.actors[selected];
            camera = eye ? { ...eye } : {
                x: a.x - Math.sin(a.yaw) * (a.lean || 0),
                y: a.y + a.height * 0.9,
                z: a.z + Math.cos(a.yaw) * (a.lean || 0),
                yaw: a.yaw, pitch: a.pitch,
            };
            stop();
            selected = -1;
        } else if (action === 'use' && down) {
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
    // Free flight can enter either shaft. Keep the camera in excavated
    // space once below ground, otherwise a turn would reveal the void.
    function corridor(t, x, z) {
        if (t.chambers.some(([u, v, r]) => Math.max(Math.abs(x - u), Math.abs(z - v)) < r + 0.26)) return true;
        for (const path of t.paths) {
            for (let i = 1; i < path.length; i++) {
                const [u, v] = path[i - 1],
                    [a, b] = path[i];
                if (
                    x > Math.min(u, a) - 1.26 &&
                    x < Math.max(u, a) + 1.26 &&
                    z > Math.min(v, b) - 1.26 &&
                    z < Math.max(v, b) + 1.26
                )
                    return true;
            }
        }
        return false;
    }
    function fly(now, index) {
        const dt = clamp((now - (previous ?? now)) / 1000, 0, 0.1);
        previous = now;
        const forward = held.has('up') - held.has('down');
        const right = held.has('right') - held.has('left');
        const rise = held.has('jump') - held.has('duck');
        const { yaw, pitch } = camera;
        const along = forward * Math.cos(pitch);
        const dx = Math.cos(yaw) * along - Math.sin(yaw) * right;
        const dz = Math.sin(yaw) * along + Math.cos(yaw) * right;
        const dy = forward * Math.sin(pitch) + rise;
        const length = Math.hypot(dx, dy, dz);
        const speed = (dt * (held.has('sprint') ? 15 : 7.5)) / Math.max(1, length);
        const t = passages(index);
        const world = readWorld?.();
        const steps = Math.max(1, Math.ceil(length * speed / 0.16));
        for (let i = 0; i < steps; i++) {
            const x = clamp(camera.x + (dx * speed) / steps, -59, 59);
            const z = clamp(camera.z + (dz * speed) / steps, -39, 39);
            const y = camera.y + (dy * speed) / steps;
            const port = t && opening(t, x, z);
            if (port) {
                camera.y = clamp(y, below(port, x) + 0.38, 38);
            } else if (t && camera.y < 0.27 && (camera.y <= -1 || opening(t, camera.x, camera.z))) {
                if (camera.y > -1 || !corridor(t, x, z)) {
                    const old = opening(t, camera.x, camera.z);
                    camera.y = old ? clamp(y, below(old, camera.x) + 0.38, 38) : clamp(y, bed + 0.28, -1.08);
                    continue;
                }
                camera.y = clamp(y, bed + 0.28, -1.08);
            } else {
                flySurface(world?.index === index ? world : null, camera, x, y, z);
                continue;
            }
            camera.x = x;
            camera.z = z;
        }
    }
    function view(s, now) {
        if (!camera || leg !== s.leg) {
            leg = s.leg;
            stop();
            rendered = selected = last = -1;
            const x = -57,
                z = 5;
            camera = { x, y: 9.6, z, yaw: Math.atan2(s.objective.z - z, s.objective.x - x), pitch: -0.51 };
        }
        if (selected >= 0 && !s.actors[selected].hp) cycle(s, 1);
        if (now !== undefined) {
            rendered = selected;
            if (selected < 0) fly(now, s.index);
        }
        const actor = s.actors[selected];
        return { ...s, player: selected, watching: selected, camera: actor ? null : camera, team: actor?.team ?? 0 };
    }
    function watch(s, id) {
        if (!s?.botsOnly || !s.actors[id]?.hp) return false;
        stop();
        selected = last = id;
        return true;
    }
    return { stop, cycle, key, look, view, watch, following: () => selected >= 0 };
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
        const group = a && s.groups?.find(ids => ids.includes(a.id));
        const names = group
            ? [a.id, ...group.filter(id => id !== a.id)]
                  .map(id => (id === group[0] ? '▸ ' : '') + s.actors[id].name).join(' + ')
            : a?.name;
        const status = a
            ? [names + '   /   ' + tr(teams[a.team]), tr(roles[a.role]), '✚ ' + a.hp, tr(gear(a))]
            : [tr('freeFlight')];
        write(identity, status.join('   ·   '));
        const shortcut = a ? tr('space') + ' / ' + key('use') : key('use');
        const hints = ['[' + shortcut + ']  ' + tr(a ? 'freeFlight' : 'botView'), tr('watchSwitch')];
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
        write(controls, s.online === 'team'
            ? tr('waiting') + ' ' + s.pos + '   ·   ' + tr('watchSwitch')
            : hints.join('   ·   '));
        if (alive) for (const [i, name] of teams.entries()) write(teamsAlive[i], tr(name) + '  ' + alive(i) + '/' + s.teamSize);
    };
}
