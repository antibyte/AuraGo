// WebGL still consumes the complete Three texture on needsUpdate. The native
// renderer can copy just the changed texels, in texture (not world) order.
const pending = new WeakMap();

// Bounds are half-open. Merge edits that share one upload, e.g. a line of
// shattered windows. A missed revision or a new GPU always gets a full copy.
export function markRegion(texture, x, y, z, endX, endY, endZ) {
    let box = pending.get(texture);
    if (!box || box.to !== texture.version) {
        box = { from: texture.version, x, y, z, endX, endY, endZ };
        pending.set(texture, box);
    } else {
        box.x = Math.min(box.x, x);
        box.y = Math.min(box.y, y);
        box.z = Math.min(box.z, z);
        box.endX = Math.max(box.endX, endX);
        box.endY = Math.max(box.endY, endY);
        box.endZ = Math.max(box.endZ, endZ);
    }
    texture.needsUpdate = true;
    box.to = texture.version;
}

export function textureUpload(queue, target, source, channels) {
    const { width, height, depth = 1, data } = source.image;
    let version = -1, staging;
    return () => {
        if (version === source.version) return;
        const box = pending.get(source);
        const partial = version >= 0 && box?.from === version && box.to === source.version;
        if (partial) {
            const { x, y, z, endX, endY, endZ } = box;
            const row = (endX - x) * channels;
            const size = row * (endY - y) * (endZ - z);
            // Pack adjacent rows so a tall, narrow breach can't transfer the
            // untouched space between floors through the browser's GPU process.
            if (!staging || staging.length < size) staging = new Uint8Array(size);
            let dst = 0;
            for (let k = z; k < endZ; k++)
                for (let j = y; j < endY; j++) {
                    const start = (x + width * (j + height * k)) * channels;
                    staging.set(data.subarray(start, start + row), dst);
                    dst += row;
                }
            queue.writeTexture({ texture: target, origin: [x, y, z] }, staging.subarray(0, size),
                { bytesPerRow: row, rowsPerImage: endY - y }, [endX - x, endY - y, endZ - z]);
        } else {
            queue.writeTexture({ texture: target }, data,
                { bytesPerRow: width * channels, rowsPerImage: height }, [width, height, depth]);
        }
        pending.delete(source);
        version = source.version;
    };
}
