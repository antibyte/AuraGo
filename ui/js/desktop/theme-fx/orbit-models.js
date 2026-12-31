(function () {
    'use strict';

    // Orbit models (global AuraOrbitModels): the station, the courier ship and the ring ice. The meshes come packed from
    // assets/desktop-theme-orbit/models.mjs (16 bytes per vertex). Every group is drawn with its own small camera into one
    // multisampled buffer, only as large as the group, and laid over the picture; the station also casts its own shadow.
    // create({ gl, program, S }) -> { load, station, ship, ice, dispose }. All positions are canvas pixels from the top left.
    const MAX_W = 1600, MAX_H = 1000, SHADOW = 1024, SAMPLES = 4;

    const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const normal = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    function multiply(a, b) { const o = new Float32Array(16); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; } return o; }
    // Columns x, y, z scaled by s and an origin.
    const matrix = (x, y, z, o, s = 1) => new Float32Array([x[0] * s, x[1] * s, x[2] * s, 0, y[0] * s, y[1] * s, y[2] * s, 0, z[0] * s, z[1] * s, z[2] * s, 0, o[0], o[1], o[2], 1]);
    const apply = (m, p) => [0, 1, 2].map(r => m[r] * p[0] + m[4 + r] * p[1] + m[8 + r] * p[2] + m[12 + r]);
    // Off-centre perspective: `focal` in pixels, the optical axis at (cx, cy) of a box of w x h pixels, y up.
    function lens(focal, cx, cy, w, h, near, far) {
        return new Float32Array([2 * focal / w, 0, 0, 0, 0, 2 * focal / h, 0, 0, 1 - 2 * cx / w, 1 - 2 * cy / h, (far + near) / (near - far), -1, 0, 0, 2 * far * near / (near - far), 0]);
    }

    function create({ gl, program, S }) {
        const mesh = program(S.MESH_VS, S.MESH), depth = program(S.MESH_VS, S.DEPTH), copy = program(S.COPY_VS, S.COPY), empty = gl.createVertexArray();
        const parts = {}; let points = null, target = null, shadow = null, data = null;

        function upload(name, info, buffer) {
            const vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(), size = info.wide ? 4 : 2;
            gl.bindVertexArray(vao);
            gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, new Uint8Array(buffer, info.vertexOffset, info.vertices * 16), gl.STATIC_DRAW);
            gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint8Array(buffer, info.indexOffset, info.indices * size), gl.STATIC_DRAW);
            [[0, 3, gl.SHORT, true, 0], [1, 1, gl.UNSIGNED_SHORT, true, 6], [2, 3, gl.BYTE, true, 8], [3, 1, gl.UNSIGNED_BYTE, false, 11], [4, 2, gl.SHORT, true, 12]].forEach(([slot, n, type, unit, at]) => { gl.enableVertexAttribArray(slot); gl.vertexAttribPointer(slot, n, type, unit, 16, at); });
            gl.bindVertexArray(null);
            parts[name] = { vao, count: info.indices, type: info.wide ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT, scale: info.scale };
        }
        function load(info, buffer) {
            data = info; points = info.points;
            for (const name of Object.keys(info.parts)) upload(name, info.parts[name], buffer);
            const attach = (point, format) => { const rb = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, rb); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(SAMPLES, gl.getParameter(gl.MAX_SAMPLES)), format, MAX_W, MAX_H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, point, gl.RENDERBUFFER, rb); return rb; };
            const many = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, many); attach(gl.COLOR_ATTACHMENT0, gl.RGBA8); attach(gl.DEPTH_ATTACHMENT, gl.DEPTH_COMPONENT24);
            const flat = map => { const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0); return fb; };
            const plane = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, MAX_W, MAX_H); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); return t; };
            const map = plane(); target = { many, map, flat: flat(map) };
            const dm = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, dm); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.DEPTH_COMPONENT24, SHADOW, SHADOW);
            for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
            const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, dm, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE);
            shadow = { fb, map: dm }; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        }

        // items: [{ part, model, spin, copies, tint, blink, glow, power }]
        function drawItems(prog, items) {
            for (const item of items) {
                const part = parts[item.part], u = prog.u, m = new Float32Array(item.model);
                for (let i = 0; i < 12; i++) m[i] *= part.scale;
                gl.uniformMatrix4fv(u.uModel, false, m); gl.uniform1f(u.uSpin, item.spin || 0); gl.uniform1i(u.uCopies, item.copies || 1);
                if (u.uTint) { gl.uniform3fv(u.uTint, item.tint || [1, 1, 1]); gl.uniform1f(u.uBlink, item.blink || 0); gl.uniform1f(u.uGlow, item.glow === undefined ? 1 : item.glow); gl.uniform1f(u.uPower, item.power || 0); gl.uniform1f(u.uGain, item.gain || 1); }
                gl.bindVertexArray(part.vao); gl.drawElementsInstanced(gl.TRIANGLES, part.count, part.type, 0, item.copies || 1);
            }
        }
        // Draws a group into the box [x, y, w, h] of the canvas. `shade` is the radius of the shadow volume around its centre.
        function group(items, { box, focal, axis, near, far, sun, shine, shade, centre, size, into = null }) {
            const x0 = Math.max(0, Math.floor(box[0])), y0 = Math.max(0, Math.floor(box[1])), x1 = Math.min(size[0], Math.ceil(box[0] + box[2])), y1 = Math.min(size[1], Math.ceil(box[1] + box[3]));
            const w = Math.min(MAX_W, x1 - x0), h = Math.min(MAX_H, y1 - y0);
            if (w < 2 || h < 2 || !target) return;
            gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.disable(gl.BLEND);
            let shadowM = null;
            if (shade) {
                const z = sun, x = normal(cross(Math.abs(z[1]) > .9 ? [1, 0, 0] : [0, 1, 0], z)), y = cross(z, x), s = 1 / shade;
                shadowM = new Float32Array([x[0] * s, y[0] * s, -z[0] * s, 0, x[1] * s, y[1] * s, -z[1] * s, 0, x[2] * s, y[2] * s, -z[2] * s, 0, -dot(x, centre) * s, -dot(y, centre) * s, dot(z, centre) * s, 1]);
                gl.bindFramebuffer(gl.FRAMEBUFFER, shadow.fb); gl.viewport(0, 0, SHADOW, SHADOW); gl.clear(gl.DEPTH_BUFFER_BIT);
                gl.useProgram(depth.p); gl.uniformMatrix4fv(depth.u.uProj, false, shadowM); gl.colorMask(false, false, false, false); drawItems(depth, items); gl.colorMask(true, true, true, true);
            }
            gl.bindFramebuffer(gl.FRAMEBUFFER, target.many); gl.viewport(0, 0, w, h); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, w, h);
            gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            const u = mesh.u; gl.useProgram(mesh.p);
            gl.uniformMatrix4fv(u.uProj, false, lens(focal, axis[0] - x0, h - (axis[1] - y0), w, h, near, far)); gl.uniform3fv(u.uSun, sun); gl.uniform3fv(u.uShine, shine); gl.uniform1f(u.uShadowOn, shadowM ? 1 : 0);
            if (shadowM) gl.uniformMatrix4fv(u.uShadowM, false, shadowM);
            gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, shadow.map); gl.uniform1i(u.uShadow, 0);
            drawItems(mesh, items);
            gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE);
            gl.bindFramebuffer(gl.READ_FRAMEBUFFER, target.many); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, target.flat); gl.blitFramebuffer(0, 0, w, h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.NEAREST);
            gl.invalidateFramebuffer(gl.READ_FRAMEBUFFER, [gl.COLOR_ATTACHMENT0, gl.DEPTH_ATTACHMENT]);
            gl.disable(gl.SCISSOR_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.viewport(0, 0, size[0], size[1]);
            gl.useProgram(copy.p); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.bindTexture(gl.TEXTURE_2D, target.map); gl.uniform1i(copy.u.uMap, 0);
            gl.uniform4f(copy.u.uBox, x0 / size[0] * 2 - 1, 1 - (y0 + h) / size[1] * 2, (x0 + w) / size[0] * 2 - 1, 1 - y0 / size[1] * 2); gl.uniform2f(copy.u.uPart, w / MAX_W, h / MAX_H);
            gl.bindVertexArray(empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); gl.bindVertexArray(null);
        }
        // The ice shapes from 32 sides each, 16 x 8 cells of 128 pixels: that is how thousands of turning pieces stay cheap.
        function atlas(sun, shine) {
            const size = [2048, 1024], cell = 128, map = gl.createTexture(), into = gl.createFramebuffer();
            gl.bindTexture(gl.TEXTURE_2D, map); gl.texStorage2D(gl.TEXTURE_2D, 6, gl.RGBA8, size[0], size[1]); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
            gl.bindFramebuffer(gl.FRAMEBUFFER, into); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, map, 0); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
            for (let shape = 0; shape < 4; shape++) for (let i = 0; i < 32; i++) {
                const a = i / 32 * Math.PI * 2, axis = normal([.3 + shape * .2, 1, .4 - shape * .25]), side = normal(cross(axis, [0, 0, 1])), front = cross(side, axis), c = Math.cos(a), s = Math.sin(a), n = shape * 32 + i;
                const x = [0, 1, 2].map(k => side[k] * c + front[k] * s), z = [0, 1, 2].map(k => front[k] * c - side[k] * s), px = [(n % 16) * cell, Math.floor(n / 16) * cell];
                group([{ part: 'ice' + shape, model: matrix(x, axis, z, [0, 0, -8]), tint: [.72, .71, .70] }], { box: [px[0], px[1], cell, cell], axis: [px[0] + cell / 2, px[1] + cell / 2], focal: cell / 2.56 * 8, near: 4, far: 12, sun, shine, size, into });
            }
            gl.bindTexture(gl.TEXTURE_2D, map); gl.generateMipmap(gl.TEXTURE_2D); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.deleteFramebuffer(into);
            return map;
        }
        return { load, group, atlas, points: () => points, parts: () => (data ? data.parts : null) };
    }

    window.AuraOrbitModels = { create, matrix, multiply, apply, normal, cross, dot, sub };
}());
