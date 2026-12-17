import { random } from './maps.js';

// Local flight lines in site order. The camera travels on a closed oval
// between two passes, with a shorter tracking movement at ground level.
// [camera centre x/y/z, forward x/z, cross-track x/z, subject x/y/z]
const flights = [
    [-36, 18, 8, 15, 4, -3, 7, -15, 8.5, -8], // cathedral and harbour
    [-19, 20, -7, 19, -7, 3, 7, -4, 9, 16], // pumping station
    [13, 19, 4, 16, 7, -3, 8, 34, 8, -14], // observatory
    [-30, 15, -2, 20, -6, 2, 8, -14, 5, 16], // mill
    [8, 22, -1, 18, -7, 4, 8, 28, 10, 19], // foundry
    [5, 18, -3, 15, 8, -2, 7, 24, 7, -19], // cable station
    [6, 17, 7, 7, -17, 5, 2, 35, 3.5, 5], // pass road, spur and depot
];

export function newsreelCamera() {
    let site = -1, time = 0;
    return (camera, index, dt, reduced, width) => {
        if (site !== index || reduced) time = 0;
        else time += dt;
        site = index;
        const [x, y, z, ax, az, bx, bz, tx, ty, tz] = flights[index];
        const phase = time * Math.PI / 29 - 0.58;
        const along = Math.sin(phase), across = Math.cos(phase);
        const px = x + ax * along + bx * across;
        const pz = z + az * along + bz * across;
        const py = y + 2.8 * Math.cos(phase * 2 + 0.6) + across;
        // Hold the subject in the exposed part of the frame. Pan about world
        // up before pitching down so the horizon stays level at wide aspects.
        const dx = tx + ax * along * 0.47 - px, dz = tz + az * along * 0.47 - pz;
        const half = Math.tan(camera.fov * Math.PI / 360);
        const left = width <= 760 ? 0 : Math.min(640, Math.max(412, width * 0.38)) / width;
        const yaw = Math.atan2(dx, -dz) - Math.atan(left * camera.aspect * half);
        const pitch = Math.atan2(ty - py, Math.hypot(dx, dz)) - (width <= 760 ? 0.22 : 0.06);
        camera.position.set(px, py, pz);
        camera.rotation.set(pitch, -yaw, 0.012 * Math.sin(phase * 2), 'YXZ');
    };
}

// One compact silver-grain tile per game, shared by the print and film.
// Only its offset changes during projection. Never read back a game frame.
export function filmGrain() {
    const tile = document.createElement('canvas');
    tile.width = tile.height = 192;
    const ctx = tile.getContext('2d');
    const pixels = ctx.createImageData(tile.width, tile.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
        const value = Math.random() < 0.5 ? 255 : 0;
        pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = value;
        pixels.data[i + 3] = 255 * Math.random();
    }
    ctx.putImageData(pixels, 0, 0);
    return 'url(' + tile.toDataURL() + ')';
}

// Twelve independent exposures. Draw the dirt once on a transparent print
// instead of reading back or filtering the 3D framebuffer every frame.
export function filmWear() {
    const rnd = random(1944), w = 768, h = 432;
    const film = document.createElement('canvas');
    film.width = w * 4;
    film.height = h * 3;
    const c = film.getContext('2d');
    for (let frame = 0; frame < 12; frame++) {
        c.save();
        c.translate(frame % 4 * w, Math.floor(frame / 4) * h);
        c.beginPath();
        c.rect(0, 0, w, h);
        c.clip();
        // Dirt on the print is dark. Missing emulsion transmits the lamp.
        for (let j = 0; j < 108; j++) {
            const x = rnd() * w, y = rnd() * h;
            const size = 0.26 + 1.55 * rnd() ** 6;
            c.save();
            c.translate(x, y);
            c.rotate(rnd() * Math.PI);
            c.scale(size, size * (0.36 + rnd() * 0.86));
            c.fillStyle = rnd() < 0.65 ? '#130e09' : '#fffcec';
            c.globalAlpha = 0.21 + rnd() * 0.63;
            c.beginPath();
            for (let k = 0; k < 9; k++) {
                const radius = 0.5 + rnd() * 0.92, t = k * Math.PI * 2 / 9;
                c.lineTo(radius * Math.cos(t), radius * Math.sin(t));
            }
            c.fill();
            if (size > 1.2) {
                c.globalAlpha *= 0.52;
                for (let k = 0; k < 5; k++) c.fillRect(7 * rnd() - 3, 5 * rnd() - 2, 0.58, 0.68);
            }
            c.restore();
        }
        // Stray fibres often catch at the gate and curl back over the edge.
        for (let i = 0; i < (frame % 3 ? 1 : 3); i++) {
            const x = i ? rnd() * w : frame % 2 ? w - 3 : 3, y = h * rnd();
            const r = (x > w / 2 ? -1 : 1) * (8 + 30 * rnd());
            c.beginPath();
            c.moveTo(x, y);
            c.bezierCurveTo(x + r, y - 0.7 * r, x + r * 0.08, y - r, x + r, y - r * 1.8);
            c.lineWidth = 0.35 + rnd() * 0.68;
            c.strokeStyle = i ? '#fffcec73' : '#120e0aa8';
            c.stroke();
        }
        // A worn guide scratches several consecutive frames along the run.
        if (frame < 7) for (const offset of [0, 2.4, 192]) {
            const x = 482 + offset + rnd() * 0.8;
            const y = rnd() * h * 0.44;
            c.lineWidth = offset === 0 ? 0.73 : 0.4;
            c.strokeStyle = offset ? '#1b14106a' : '#fffeeeb0';
            c.beginPath();
            c.moveTo(x, y - 86);
            for (let k = 0; k < 16; k++) c.lineTo(x + rnd() * 0.72, y + 22 * k);
            c.stroke();
        }
        c.restore();
    }
    return 'url(' + film.toDataURL() + ')';
}
