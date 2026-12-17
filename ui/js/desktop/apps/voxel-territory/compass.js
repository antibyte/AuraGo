import { mapView } from './command-map.js';
import { arena } from './maps.js';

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

// Cache the plan at 8 pixels/metre. Only the transform, heading and needles
// follow the camera at display rate, independent of the worker tick rate.
export function compass(canvas) {
    canvas.width = canvas.height = 512;
    const c = canvas.getContext('2d'), frame = bezel();
    const plan = document.createElement('canvas');
    plan.width = 960;
    plan.height = 640;
    let next = -1, previous, expires = Infinity, painted = -1, yaw, x, z;
    return s => {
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
        // The plan changes at 8 Hz. Redraw between plan updates only
        // when the bearing or the player's position has actually changed.
        if (painted === next && p.yaw === yaw && p.x === x && p.z === z) return;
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
