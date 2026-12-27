import { clamp, rank, sites, teams, wrap } from './maps.js';
import { chargeTimes } from './rules.js';
import { costFor } from './devices.js';
import { seconds } from './fieldwork.js';
import { reachablePack } from './supplies.js';
import { profile } from './loadout.js';
import { plantRadius } from './escort.js';
import { visible, atFlag } from './world.js';

const percent = n => Math.floor(clamp(n, 0, 1) * 100 + 1e-8) + '%';
const remaining = n => Math.max(0, Math.ceil(n)) + ' s';
const hold = (tr, key) => tr('holdKey').replace('{key}', key);

export function ammoReadout(a) {
    if (a.mounted) return '∞';
    const pistol = a.slot === 2;
    return (pistol ? a.pistol : a.ammo) + '/' + profile(a).clip + '  +' + (pistol ? a.spare : a.reserve);
}

// Wagon progress weights waypoints equally, even on routes with unequal legs.
function secondsLeft(s, rate) {
    const o = s.objective;
    if (rate < 0) return (Math.floor(s.progress * 4) / 4 - s.progress) / rate;
    if (!o.path || o.tank) return (1 - s.progress) / rate;
    const leg = i => Math.hypot(o.path[i][0] - o.path[i - 1][0], o.path[i][1] - o.path[i - 1][1]);
    let length = Math.hypot(o.x - o.path[o.part][0], o.z - o.path[o.part][1]);
    for (let i = o.part + 1; i < o.path.length; i++) length += leg(i);
    return length / (rate * (o.path.length - 1) * leg(o.part));
}

export function progressLine(s, tr, use) {
    const o = s.objective, v = o.rate || 0;
    const elements = [(s.stage + 1) + '/3', percent(s.progress)];
    if (o.path && o.broken) elements.push(tr('engineer') + ' · ' + tr('repair') + ' ' + percent(o.service || 0));
    else if (o.path && !o.moving && o.fired == null) elements.push(tr('waitEscort') + ' ≤ 4.5 m');
    else if (Math.abs(v) > 0.00001) {
        if (o.contested && !o.tank && !o.fuse) elements.push(tr('contested'));
        elements.push((v > 0 ? '▲ ' : '▼ ') + Math.abs(v * 100).toFixed(1) + '%/s');
        if (!o.fuse && o.kind !== 'demolish') elements.push('≈ ' + remaining(secondsLeft(s, v)));
    } else if (o.kind === 'claim') elements.push(tr(o.contested ? 'contested' : 'enterZone'));
    else if (o.kind === 'demolish') elements.push(tr('engineer') + ' · ' + tr('armCharge'));
    else elements.push((o.kind === 'build' ? tr('engineer') + ' · ' : '') +
        (s.team === s.attack && !s.botsOnly ? hold(tr, use) : tr('defend')));
    return elements.join('   ·   ');
}

export function objectiveHint(s, a, d, tr, use, task) {
    const o = s.objective, defending = s.team !== s.attack, engineer = a.role === 2;
    const command = hold(tr, use);
    if (o.path && d <= 4.5) {
        if (o.tank && defending) return a.flame ? tr('mortar') : tr('launcher') + ' / ' + tr('mortar');
        if (o.broken || (defending && !(o.protectedUntil > s.time))) {
            if (o.broken && defending) return tr('defend');
            const job = tr(o.broken ? 'repair' : 'sabotage') + '  ' + percent(o.service || 0);
            if (!engineer && (o.broken || a.role !== 4)) return tr('engineer') + ' · ' + job;
            if (s.access !== 'service') return tr(s.access === 'blocked' ? 'clearView' : 'moveCloser') + ' · ' + job;
            return command + ' · ' + job;
        }
        if (s.access === 'blocked') return tr('clearView');
        return defending ? tr('defend') : task;
    }
    if (d <= 4.5 && o.kind === 'demolish' && !defending) {
        if (o.fuse) return task;
        if (!engineer) return tr('engineer') + ' · ' + tr('bomb');
        if (d > plantRadius || Math.abs(a.y) >= 0.6) return tr('moveCloser');
        return chargeHint(s, a, 'bomb', tr, use);
    }
    if (d <= 4.5 && a.y <= 2.6 && a.y >= -0.3) {
        if (defending) return tr('defend');
        if (o.kind === 'build' && !engineer) return tr('engineer');
        if (o.kind !== 'claim') return command + ' · ' + task;
        return o.contested ? tr('contested') : task;
    }
    if (atFlag(sites[s.index], a, s.flagY ?? 0)) {
        const dir = Math.sign(s.flagForce), target = dir > 0 ? s.attack : 1 - s.attack;
        const flag = '⚑ ' + tr('flagPoint') + ' · ';
        if (!dir) return flag + tr('contested');
        const left = 4 - dir * s.flagTime;
        const span = s.flag === -1 ? 4 : 8;
        return flag + tr(teams[target]) + '  ' + percent(1 - left / span) +
            (left > 0 ? '  ·  ' + remaining(left) : '');
    }
    return '';
}

export function chargeHint(s, a, item, tr, use) {
    const site = s.chargeSite;
    const remote = item === 'satchel' && s.remote;
    const need = remote ? 0 : costFor(item, rank(s.xp[a.role]));
    const refill = (need - a.charge) * chargeTimes[a.role] / (s.post.owner === a.team ? 1.35 : 1);
    const wait = Math.max(refill, site?.delay || 0);
    if (site?.release) return tr('releaseKey');
    if (wait > 0) return tr(item) + ' · ' + tr('readyIn') + ' ' + remaining(wait);
    if (remote) return tr('leftClick') + ' · ' + tr('detonate');
    if (!use && !site?.valid) return tr('noGround');
    return item === 'satchel' ? tr('leftClick') + ' · ' + tr('placeCharge') :
        hold(tr, use || tr('leftClick')) + ' · ' + tr('armCharge') + '  ' + seconds.bomb + ' s';
}

export function aidHint(s, a, world, tr, use) {
    let refill = Infinity;
    for (const p of s.packs) {
        if (p.kind !== 'health' || !reachablePack(world, a, p)) continue;
        if (p.ready > s.time) {
            if (p.rack) refill = Math.min(refill, p.ready - s.time);
            continue;
        }
        if (a.hp >= a.max) return tr('fullHealth');
        return use + ' · ' + tr('takePack') + '  ✚' + Math.min(20, a.max - a.hp);
    }
    return refill === Infinity ? '' : tr('health') + ' · ' + tr('readyIn') + ' ' + remaining(refill);
}

// Vehicles already have a global objective marker. A broken emplacement is
// local information and should never point out a hidden position through walls.
export function repairMarkers(root, el, tr) {
    const make = () => {
        const node = el('span', 'repairBadge');
        node.hidden = true;
        node.setAttribute('role', 'img');
        node.append(el('i', 'spanner'), el('small', 'repairReadout'));
        root.append(node);
        return node;
    };
    const vehicle = make(), gun = make();
    function draw(node, target, vehicleMarker, eye, view) {
        if (!target?.broken || !eye) return false;
        const d = Math.hypot(target.x - eye.x, target.z - eye.z);
        const y = target.y ?? 0;
        if (!vehicleMarker && (d > 30 || !visible(view.world(), eye, { ...target, height: 1.86 }))) return false;
        const pos = view.project(target.x, y + (vehicleMarker ? target.tank ? 3.15 : 2.4 : 1.68), target.z);
        if (!pos || pos[0] < 0.03 || pos[0] > 0.97) return false;
        const progress = clamp(target.service || 0, 0, 1);
        const text = progress > 0 ? percent(progress) : Math.round(d) + ' m';
        const nearSight = Math.abs(pos[0] - 0.5) < 0.05 && Math.abs(pos[1] - 0.5) < 0.12;
        node.style.left = (pos[0] * 100).toFixed(2) + '%';
        node.style.top = (nearSight ? 38 : clamp(pos[1] * 100, 19, 80)).toFixed(2) + '%';
        node.style.setProperty('--repaired', percent(progress));
        if (node.lastChild.textContent !== text) {
            node.lastChild.textContent = text;
            node.setAttribute('aria-label', tr(vehicleMarker ? target.tank ? 'repairTank' : 'repair' : 'mgRepair') + ' ' + text);
        }
        return true;
    }
    return {
        update(s, view, actor) {
            const eye = s.camera ? { ...s.camera, height: 0 } : actor?.hp ? actor : null;
            vehicle.hidden = !draw(vehicle, s.objective, true, eye, view);
            gun.hidden = !draw(gun, s.gun, false, eye, view);
            return !vehicle.hidden;
        },
        reset() { vehicle.hidden = gun.hidden = true; },
    };
}

// Use the shot's contact zone, not the victim's later health in the snapshot.
export function hitCue(s, e) {
    if (!e.hit || e.id !== s.player || s.camera || s.botsOnly || s.watching >= 0 ||
        e.code === 'down' || s.time - e.time > 0.5) return;
    if (e.victim != null && s.actors[e.victim]?.team === s.actors[e.id].team) return 'friendly';
    return e.code === 'head' ? 'headshot' : 'bodyHit';
}

export function combatCues(labels, tr) {
    const { bearing, impact, deployCue } = labels;
    let hit = -2, spawn = -2;
    function update(s, a, events, reduced = false) {
        for (const e of events) {
            if (e.id !== a.id || s.time - e.time > 0.5) continue;
            if (e.type === 'action' && e.code === 'deploy') {
                spawn = s.time;
                deployCue.textContent = '◆  ' + tr('redeployed') + '  ◆';
            }
            if (e.type !== 'shot' && e.type !== 'swing') continue;
            const cue = hitCue(s, e);
            if (!cue) continue;
            hit = s.time;
            impact.classList.toggle('vt-critical', cue === 'headshot');
            impact.classList.toggle('vt-teamHit', cue === 'friendly');
            impact.textContent = tr(cue);
        }
        const age = s.time - a.hit;
        bearing.hidden = !a.hp || !s.directional || age < 0 || age > 1.15;
        if (!bearing.hidden) {
            bearing.style.transform = 'translate(-50%, -50%) rotate(' + wrap(s.hitYaw - a.yaw) + 'rad)';
            bearing.style.opacity = String(clamp((1.15 - age) * 2, 0, 1));
        }
        const since = s.time - hit;
        impact.hidden = !a.hp || since < 0 || since > 0.42;
        deployCue.hidden = !a.hp || s.time - spawn > 1.55;
        if (!impact.hidden) {
            impact.style.opacity = String(clamp((0.42 - since) * 5, 0, 1));
            const kick = reduced ? 0 : Math.max(0, 1 - since / 0.105);
            impact.style.setProperty('--punch', 1 + 0.34 * kick * kick);
        }
        if (!deployCue.hidden) deployCue.style.opacity = String(clamp((1.55 - s.time + spawn) * 2, 0, 1));
    }
    function reset() {
        hit = spawn = -2;
        bearing.hidden = impact.hidden = deployCue.hidden = true;
    }
    reset();
    return { update, reset };
}
