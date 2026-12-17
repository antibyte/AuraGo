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
