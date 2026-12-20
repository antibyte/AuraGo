import { mapView } from './command-map.js';
import { arena, maxActors } from './maps.js';

export const compassAngle = yaw => -Math.PI / 2 - yaw;
const tau = Math.PI * 2;
const ring = 208;

function circle(ctx, radius, fill, width = 0, stroke = '') {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, tau);
    ctx.fillStyle = fill;
    ctx.fill();
    if (width) {
        ctx.strokeStyle = stroke;
        ctx.lineWidth = width;
        ctx.stroke();
    }
}

function bezel() {
    const layer = document.createElement('canvas');
    layer.width = layer.height = 512;
    const c = layer.getContext('2d');
    c.translate(256, 256);
    const metal = c.createLinearGradient(-90, -240, 90, 240);
    const tones = ['#d4d0b9', '#737773', '#505451', '#757975', '#363935', '#a7a58f'];
    tones.forEach((v, i) => metal.addColorStop(i / (tones.length - 1), v));
    circle(c, 253, metal, 5, '#251f18');
    circle(c, 246, '#191d1b55', 2, '#fff7d6a8');
    circle(c, ring + 4, '#433c33', 3, '#c2bda6');
    c.globalCompositeOperation = 'destination-out';
    circle(c, ring, '#000');
    c.globalCompositeOperation = 'source-over';
    const shade = c.createRadialGradient(0, 0, 174, 0, 0, ring);
    shade.addColorStop(0, '#35240800');
    shade.addColorStop(1, '#35240878');
    circle(c, ring, shade);
    return layer;
}

// Stamp upright symbols over the rotating plan. Cache the few combinations
// of patient, equipment and radio states independently of the map bearing.
function aidStamp({ kind, call, both }) {
    const layer = document.createElement('canvas');
    layer.width = layer.height = 80;
    const c = layer.getContext('2d');
    c.translate(40, 40);
    const ammo = kind === 'rounds', down = kind === 'revive';
    const ink = ammo ? '#ffda7c' : down ? '#fff7df' : '#83f7d1';
    const radius = down || call ? 18 : 15;
    circle(c, radius + 3, '#121915');
    circle(c, radius, down ? '#b62519' : ammo ? '#271d0e' : '#092421', 2, ink);
    c.fillStyle = ink;
    if (ammo) {
        for (const x of [-8, 0, 8]) {
            c.beginPath();
            c.moveTo(x - 3, 10);
            c.lineTo(x - 3, -6);
            c.lineTo(x, -11);
            c.lineTo(x + 3, -6);
            c.lineTo(x + 3, 10);
            c.fill();
        }
    } else {
        c.fillRect(-11, -4, 22, 8);
        c.fillRect(-4, -11, 8, 22);
    }
    if (call) {
        c.beginPath();
        for (const r of [12, 21]) {
            c.moveTo(14 + r * Math.cos(0.65), -r * Math.sin(0.65));
            c.arc(14, 0, r, -0.65, 0.65);
        }
        c.lineWidth = 8;
        c.strokeStyle = '#211c13';
        c.stroke();
        c.lineWidth = 4;
        c.strokeStyle = '#fff6cf';
        c.stroke();
    }
    if (both) {
        c.translate(-18, 12);
        circle(c, 11, '#092421', 2, '#83f7d1');
        c.fillStyle = '#83f7d1';
        c.fillRect(-8, -3, 16, 6);
        c.fillRect(-3, -8, 6, 16);
    }
    return layer;
}

function drawSignals(c, stamps, positions, signals, p, angle) {
    const cos = Math.cos(angle), sin = Math.sin(angle);
    let used = 0;
    // Keep requests and revives above minor injuries in a crowded squad.
    for (let pass = 0; pass < 3; pass++) for (const signal of signals) {
        const { actor, kind, call, both } = signal;
        const priority = call ? 2 : kind === 'revive' ? 1 : 0;
        if (priority !== pass || (actor.y < -0.3) !== (p.y < -0.3)) continue;
        const dx = (actor.x - p.x) * 8, dz = (actor.z - p.z) * 8;
        const d = Math.hypot(dx, dz);
        const x = d ? (dx * cos - dz * sin) / d : 0;
        const y = d ? (dx * sin + dz * cos) / d : -1;
        const count = signal.members?.length ?? 0;
        const edge = count > 1 ? ring - 55 : ring - 31;
        let r = Math.max(39, Math.min(d, edge));
        if (d > ring) {
            if (call) r -= 18 * Math.max(0, Math.min(1, (x - 0.7) * 5)); // Room for radio waves.
            c.beginPath();
            c.moveTo(x * ring, y * ring);
            c.lineTo(x * (ring - 18) - y * 12, y * (ring - 18) + x * 12);
            c.lineTo(x * (ring - 18) + y * 12, y * (ring - 18) - x * 12);
            c.closePath();
            c.lineWidth = 4;
            c.strokeStyle = '#201e14';
            c.stroke();
            c.fillStyle = '#fff6cf';
            c.fill();
        }
        // Stagger a stack along its bearing. Do not scatter patients onto
        // adjacent streets or cover the player arrow at treatment distance.
        const anchor = r;
        let best = -1;
        for (let step = 0; step < 3; step++) {
            const at = anchor + (step === 0 ? 0 : step === 1 ? 29 : -29);
            if (at < 39 || at > edge) continue;
            let gap = 24 ** 2;
            for (let i = 0; i < used; i += 2)
                gap = Math.min(gap, (positions[i] - x * at) ** 2 + (positions[i + 1] - y * at) ** 2);
            if (gap > best) {
                best = gap;
                r = at;
            }
            if (gap === 24 ** 2) break;
        }
        positions[used++] = x * r;
        positions[used++] = y * r;
        const key = both ? 'both' : call ? kind + 'Call' : kind;
        c.drawImage(stamps[key] ??= aidStamp(signal), x * r - 40, y * r - 40);
        if (count > 1) {
            c.font = 'bold 29px Arial, sans-serif';
            c.textAlign = 'center';
            c.textBaseline = 'middle';
            c.fillStyle = '#191510';
            c.fillRect(x * r - 19, y * r + 20, 38, 31);
            c.fillStyle = '#fff7df';
            c.fillText(String(count), x * r, y * r + 37);
        }
    }
}

// The two aircraft can overlap. A centre beyond the bezel can still put
// the viewer inside the near edge of a strike.
export function raidMask(s, p) {
    if (s.camera || !s.flights?.length) return 0;
    let mask = 0;
    for (let i = 0; i < s.flights.length; i++) {
        const f = s.flights[i];
        if (f.team === s.team && f.warningRadius > 0 &&
            (p.x - f.x) ** 2 + (p.z - f.z) ** 2 < (ring / 8 + f.warningRadius) ** 2) mask |= 1 << i;
    }
    return mask;
}

function drawRaids(c, s, p, mask, reduced) {
    for (let i = 0; i < s.flights.length; i++) {
        if (!(mask & (1 << i))) continue;
        const f = s.flights[i], radius = f.warningRadius * 8;
        c.save();
        c.translate((f.x - p.x) * 8, (f.z - p.z) * 8);
        // Pulse only the ink. The boundary stays at the actual warning range.
        c.globalAlpha = reduced ? 0.9 : 0.64 + 0.36 * Math.cos((s.time - f.arrival) * tau);
        circle(c, radius, 'rgba(230,24,16,0.22)', 11, '#671c13');
        c.lineWidth = 7;
        c.strokeStyle = '#ff3426';
        c.stroke();
        circle(c, 9, '#ff3426', 3, '#64180e');
        c.restore();
    }
}

// Cache the plan at 8 pixels/metre. Only the transform, heading and needles
// follow the camera at display rate, independent of the worker tick rate.
export function compass(canvas) {
    canvas.width = canvas.height = 512;
    const c = canvas.getContext('2d'), frame = bezel();
    const plan = document.createElement('canvas');
    plan.width = 960;
    plan.height = 640;
    let next = -1, previous, expires = Infinity, painted = -1, yaw, x, z;
    const stamps = {};
    const positions = new Float32Array(maxActors * 2);
    let lastRaid = 0, lastPulse = -1;
    return (s, signals, reduced = false) => {
        const p = s.camera ?? s.actors[s.player];
        const angle = compassAngle(p.yaw);
        const key = [s.index, s.leg, s.player, s.team, p.y < -0.3].join('/');
        if (previous !== key || s.time >= next || s.time >= expires || next - s.time > 0.16) {
            mapView(plan, s.index, s, true);
            previous = key;
            next = s.time + 0.12;
            expires = Infinity;
            for (const r of s.contacts?.[s.team] || [])
                if (r.at + 30 > s.time) expires = Math.min(expires, r.at + 30);
        }
        const raids = raidMask(s, p);
        const pulse = raids && !reduced ? Math.floor(s.time * 24) : -1;
        if (painted === next && p.yaw === yaw && p.x === x && p.z === z &&
            raids === lastRaid && pulse === lastPulse) return;
        lastRaid = raids;
        lastPulse = pulse;
        painted = next;
        yaw = p.yaw;
        x = p.x;
        z = p.z;
        c.clearRect(0, 0, 512, 512);
        c.save();
        c.translate(256, 256);
        c.save();
        circle(c, ring + 1, '#ab9e81');
        c.clip();
        c.rotate(angle);
        c.drawImage(plan, -480 - p.x * 8, -320 - p.z * 8);
        if (raids) drawRaids(c, s, p, raids, reduced);
        if (!arena(s.mode)) {
            const dx = (s.objective.x - p.x) * 8, dz = (s.objective.z - p.z) * 8;
            if (Math.hypot(dx, dz) > ring - 24) {
                c.rotate(Math.atan2(dz, dx));
                c.translate(ring - 16, 0);
                circle(c, 13, '#ffcb52', 4, '#493324');
                circle(c, 5, '#412721');
            }
        }
        c.restore();
        if (signals?.length) drawSignals(c, stamps, positions, signals, p, angle);
        c.drawImage(frame, -256, -256);
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = 'bold 29px Arial, sans-serif';
        c.lineWidth = 3;
        c.strokeStyle = '#24231e';
        c.fillStyle = '#fff8d9';
        for (let i = 0; i < 72; i++) {
            const a = angle + i * tau / 72;
            if (i % 18 === 0) {
                const x = Math.sin(a) * 229, y = -Math.cos(a) * 229;
                const letter = 'NESW'[i / 18];
                c.strokeText(letter, x, y);
                c.fillText(letter, x, y);
            } else {
                c.save();
                c.rotate(a);
                const major = i % 3 === 0;
                c.fillRect(major ? -2 : -1, -239, major ? 4 : 2, major ? 17 : 8);
                c.restore();
            }
        }
        // Fixed lubber mark and player chevron point along the view.
        c.lineWidth = 4;
        c.beginPath();
        c.moveTo(-14, -209);
        c.lineTo(0, -181);
        c.lineTo(14, -209);
        c.closePath();
        c.fillStyle = '#e04735';
        c.stroke();
        c.fill();
        c.beginPath();
        c.moveTo(0, -21);
        c.lineTo(15, 15);
        c.lineTo(0, 9);
        c.lineTo(-15, 15);
        c.closePath();
        c.fillStyle = '#fffceb';
        c.fill();
        c.stroke();
        c.restore();
    };
}
