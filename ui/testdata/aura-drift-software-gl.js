
/* Test fixture only: auraDriftFixtureServed appends this to aura-drift-render3d.js.
   Without a graphics card the CPU draws the 3D view, and one frame of the higher tiers takes up to
   40 seconds. Two measures keep the tests about the game:
   - The 3D canvas gets a quarter of its resolution. Tiers, passes, shaders, draw calls, triangles,
     the window and the HUD stay as they are. Multisampling has to stay on: the ultra tier, whose
     ambient occlusion is made for a multisampled target, draws a black picture without it.
   - The game asks for the next frame at once, so frames nobody looks at would fill the whole test.
     The page behaves like a slow display instead: the next frame waits four times as long as the
     last one took, at most 3 seconds. What a test draws itself (fastForward) does not wait. */
(() => {
    const probe = document.createElement('canvas').getContext('webgl2');
    if (!probe) return;
    const info = probe.getExtension('WEBGL_debug_renderer_info');
    const name = probe.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : probe.RENDERER);
    probe.getExtension('WEBGL_lose_context')?.loseContext();
    if (!/swiftshader|llvmpipe|software/i.test(name)) return;

    for (const tier of Object.values(window.AuraDriftCore.QUALITY)) tier.gl.dpr = 0.25;

    const nextFrame = window.requestAnimationFrame.bind(window), cancelFrame = window.cancelAnimationFrame.bind(window);
    let waiting = new Map(), due = new Map(), lastId = 1e9, scheduled = false, restUntil = 0;
    const frame = now => {
        if (performance.now() < restUntil) { nextFrame(frame); return; }
        scheduled = false;
        due = waiting;
        waiting = new Map();
        const start = performance.now();
        for (const callback of due.values()) {
            try { callback(now); } catch (error) { reportError(error); }
        }
        const gl = document.querySelector('canvas.agdrift-gl')?.getContext('webgl2');
        if (!gl) return;
        /* Reading one pixel waits until the CPU has finished the frame. */
        gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
        const end = performance.now();
        restUntil = end + Math.min(4 * (end - start), 3000);
    };
    window.requestAnimationFrame = callback => {
        waiting.set(++lastId, callback);
        if (!scheduled) { scheduled = true; nextFrame(frame); }
        return lastId;
    };
    window.cancelAnimationFrame = id => { waiting.delete(id); due.delete(id); cancelFrame(id); };
})();
