/* StarTrader portraits: character busts from the char sheets, DOM portraits with mood and talk flap, species silhouettes. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MOODS = ['neutral', 'talk', 'pleased', 'annoyed'];
    const FRAMINGS = { bust: true, head: true, thumb: true, card: true };
    const TINTS = {
        human: '#c89f84', saurid: '#6f9a5a', aveni: '#c8a04a', chitari: '#7a8a4a', ossari: '#b8b0a0',
        myrr: '#6a7ab8', vitrae: '#9fd0e0', synth: '#9aa0a8', gorr: '#8a6a5a', pell: '#b08a6a'
    };
    const STRIPES = { merchant: '#d9a441', pirate: '#c8443a', police: '#4a7fd0', navy: '#8a96a8' };
    const STEP_MS = 150;

    function moodIndex(m) {
        if (typeof m === 'number' && m >= 0 && m < MOODS.length) return Math.floor(m);
        const at = MOODS.indexOf(m);
        return at < 0 ? 0 : at;
    }

    function charInfo(charId) {
        const all = ST.species && ST.species.CHARACTERS;
        return (all && all[charId]) || null;
    }

    function shade(hex, amount) {
        return ST.util && ST.util.shadeHex ? ST.util.shadeHex(hex, amount) : hex;
    }

    // ---- species silhouettes -------------------------------------------------------------------------------
    function path(ctx, pts, X, Y, s) {
        ctx.beginPath();
        for (let i = 0; i < pts.length; i++) {
            const px = X + pts[i][0] * s;
            const py = Y + pts[i][1] * s;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
        }
        ctx.closePath();
    }

    function oval(ctx, cx, cy, rx, ry, X, Y, s) {
        ctx.beginPath();
        ctx.ellipse(X + cx * s, Y + cy * s, rx * s, ry * s, 0, 0, Math.PI * 2);
    }

    function silhouette(ctx, species, role, talk, X, Y, s) {
        const tint = TINTS[species] || TINTS.human;
        const dark = shade(tint, -0.45);
        const mid = shade(tint, -0.2);
        const g = ctx.createRadialGradient(X + s * 0.5, Y + s * 0.4, s * 0.05, X + s * 0.5, Y + s * 0.5, s * 0.8);
        g.addColorStop(0, '#2a2140');
        g.addColorStop(1, '#120e1c');
        ctx.fillStyle = g;
        ctx.fillRect(X, Y, s, s);
        // shoulders
        ctx.fillStyle = mid;
        ctx.beginPath();
        ctx.moveTo(X + s * 0.1, Y + s);
        ctx.bezierCurveTo(X + s * 0.1, Y + s * 0.8, X + s * 0.3, Y + s * 0.72, X + s * 0.5, Y + s * 0.72);
        ctx.bezierCurveTo(X + s * 0.7, Y + s * 0.72, X + s * 0.9, Y + s * 0.8, X + s * 0.9, Y + s);
        ctx.closePath();
        ctx.fill();
        ctx.fillStyle = tint;
        ctx.strokeStyle = dark;
        ctx.lineWidth = Math.max(1, s * 0.012);
        let ex = [0.43, 0.57];
        let ey = 0.4;
        let mouthY = 0.52;
        let eyeR = 0.018;
        switch (species) {
            case 'saurid':
                path(ctx, [[0.4, 0.2], [0.44, 0.12], [0.5, 0.2], [0.55, 0.1], [0.6, 0.2]], X, Y, s);
                ctx.fill();
                oval(ctx, 0.46, 0.4, 0.15, 0.2, X, Y, s);
                ctx.fill();
                ctx.beginPath();
                ctx.rect(X + s * 0.5, Y + s * 0.36, s * 0.26, s * 0.14);
                ctx.fill();
                ex = [0.45, 0.55];
                mouthY = 0.48;
                break;
            case 'aveni':
                path(ctx, [[0.42, 0.2], [0.46, 0.08], [0.5, 0.18], [0.55, 0.06], [0.58, 0.2]], X, Y, s);
                ctx.fill();
                oval(ctx, 0.5, 0.4, 0.15, 0.19, X, Y, s);
                ctx.fill();
                ctx.fillStyle = shade(tint, 0.25);
                path(ctx, [[0.46, 0.42], [0.62, 0.5], [0.46, 0.58]], X, Y, s);
                ctx.fill();
                ex = [0.42, 0.54];
                mouthY = 0.55;
                break;
            case 'chitari':
                oval(ctx, 0.5, 0.42, 0.18, 0.18, X, Y, s);
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(X + s * 0.44, Y + s * 0.26);
                ctx.quadraticCurveTo(X + s * 0.36, Y + s * 0.08, X + s * 0.3, Y + s * 0.1);
                ctx.moveTo(X + s * 0.56, Y + s * 0.26);
                ctx.quadraticCurveTo(X + s * 0.64, Y + s * 0.08, X + s * 0.7, Y + s * 0.1);
                ctx.stroke();
                path(ctx, [[0.42, 0.56], [0.46, 0.66], [0.49, 0.56]], X, Y, s);
                ctx.fill();
                path(ctx, [[0.51, 0.56], [0.54, 0.66], [0.58, 0.56]], X, Y, s);
                ctx.fill();
                eyeR = 0.04;
                ex = [0.4, 0.6];
                mouthY = 0.58;
                break;
            case 'ossari':
                oval(ctx, 0.5, 0.36, 0.18, 0.24, X, Y, s);
                ctx.fill();
                ctx.beginPath();
                ctx.arc(X + s * 0.5, Y + s * 0.34, s * 0.14, Math.PI * 1.1, Math.PI * 1.9);
                ctx.stroke();
                ctx.beginPath();
                ctx.arc(X + s * 0.5, Y + s * 0.34, s * 0.09, Math.PI * 1.1, Math.PI * 1.9);
                ctx.stroke();
                eyeR = 0.03;
                ey = 0.42;
                mouthY = 0.56;
                break;
            case 'myrr':
                oval(ctx, 0.5, 0.36, 0.17, 0.19, X, Y, s);
                ctx.fill();
                for (let i = 0; i < 4; i++) {
                    ctx.beginPath();
                    ctx.moveTo(X + (0.4 + i * 0.067) * s, Y + s * 0.5);
                    ctx.quadraticCurveTo(X + (0.36 + i * 0.09) * s, Y + s * 0.62, X + (0.4 + i * 0.067) * s, Y + s * 0.74);
                    ctx.lineWidth = s * 0.03;
                    ctx.strokeStyle = tint;
                    ctx.stroke();
                }
                ctx.lineWidth = Math.max(1, s * 0.012);
                ctx.strokeStyle = dark;
                ey = 0.36;
                mouthY = 0.5;
                break;
            case 'vitrae':
                path(ctx, [[0.5, 0.12], [0.67, 0.26], [0.65, 0.5], [0.5, 0.62], [0.35, 0.5], [0.33, 0.26]], X, Y, s);
                ctx.fill();
                ctx.beginPath();
                ctx.moveTo(X + s * 0.5, Y + s * 0.12);
                ctx.lineTo(X + s * 0.5, Y + s * 0.62);
                ctx.moveTo(X + s * 0.33, Y + s * 0.26);
                ctx.lineTo(X + s * 0.65, Y + s * 0.5);
                ctx.moveTo(X + s * 0.67, Y + s * 0.26);
                ctx.lineTo(X + s * 0.35, Y + s * 0.5);
                ctx.stroke();
                ey = 0.34;
                mouthY = 0.5;
                break;
            case 'synth':
                ctx.beginPath();
                ctx.rect(X + s * 0.34, Y + s * 0.2, s * 0.32, s * 0.4);
                ctx.fill();
                ctx.fillStyle = '#1a2230';
                ctx.fillRect(X + s * 0.36, Y + s * 0.34, s * 0.28, s * 0.07);
                ctx.fillStyle = '#7fd0ff';
                ctx.fillRect(X + s * 0.4, Y + s * 0.36, s * 0.2, s * 0.03);
                ex = [];
                mouthY = 0.52;
                break;
            case 'gorr':
                oval(ctx, 0.5, 0.42, 0.22, 0.2, X, Y, s);
                ctx.fill();
                ctx.fillStyle = dark;
                ctx.fillRect(X + s * 0.3, Y + s * 0.32, s * 0.4, s * 0.06);
                ctx.fillStyle = '#e8e0cc';
                path(ctx, [[0.38, 0.54], [0.4, 0.44], [0.43, 0.54]], X, Y, s);
                ctx.fill();
                path(ctx, [[0.57, 0.54], [0.6, 0.44], [0.62, 0.54]], X, Y, s);
                ctx.fill();
                ey = 0.43;
                mouthY = 0.56;
                break;
            case 'pell':
                oval(ctx, 0.3, 0.26, 0.09, 0.1, X, Y, s);
                ctx.fill();
                oval(ctx, 0.7, 0.26, 0.09, 0.1, X, Y, s);
                ctx.fill();
                oval(ctx, 0.5, 0.42, 0.19, 0.2, X, Y, s);
                ctx.fill();
                break;
            default:
                oval(ctx, 0.5, 0.4, 0.17, 0.22, X, Y, s);
                ctx.fill();
        }
        ctx.fillStyle = '#120e1c';
        for (let i = 0; i < ex.length; i++) {
            oval(ctx, ex[i], ey, eyeR, eyeR * (species === 'chitari' ? 1.4 : 1), X, Y, s);
            ctx.fill();
        }
        ctx.strokeStyle = '#120e1c';
        ctx.lineWidth = Math.max(1, s * 0.012);
        if (talk) {
            oval(ctx, 0.5, mouthY + 0.01, 0.045, 0.03, X, Y, s);
            ctx.fill();
        } else {
            ctx.beginPath();
            ctx.moveTo(X + s * 0.44, Y + s * mouthY);
            ctx.lineTo(X + s * 0.56, Y + s * mouthY);
            ctx.stroke();
        }
        ctx.fillStyle = STRIPES[role] || '#6a6a78';
        ctx.fillRect(X, Y + s * 0.94, s, s * 0.06);
    }

    // ---- drawing -------------------------------------------------------------------------------------------
    function speciesOf(charId, species) {
        const info = charInfo(charId);
        return species || (info && info.species) || 'human';
    }

    function draw(ctx, charId, mood, x, y, h) {
        try {
            const idx = moodIndex(mood);
            if (ST.art && ST.art.draw(ctx, 'char-' + charId, idx, x - h / 2, y - h, h, h)) return true;
            const info = charInfo(charId);
            silhouette(ctx, speciesOf(charId), info && info.role, idx === 1, x - h / 2, y - h, h);
        } catch (e) { /* a broken context must not break the game */ }
        return false;
    }

    function drawFramed(ctx, st, frameIdx) {
        const S = st.px;
        const id = 'char-' + st.charId;
        const framing = st.framing;
        ctx.save();
        if (st.mirror) {
            ctx.translate(S, 0);
            ctx.scale(-1, 1);
        }
        let real = false;
        const sheet = ST.art && ST.art.sheet(id);
        const r0 = sheet && ST.art.frame(id, 0);
        if (framing === 'head' || framing === 'thumb') {
            if (sheet && r0) {
                const c = 0.64 * r0[3];
                const x0 = r0[4] + r0[2] / 2 - c / 2;
                const y0 = r0[5];
                const k = S / c;
                ctx.save();
                ctx.beginPath();
                if (framing === 'thumb') ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
                else ctx.rect(0, 0, S, S);
                ctx.clip();
                real = ST.art.draw(ctx, id, frameIdx, -x0 * k, -y0 * k, sheet.cw * k, sheet.ch * k, { fallback: 'none' });
                ctx.restore();
            }
        } else {
            real = ST.art ? ST.art.draw(ctx, id, frameIdx, 0, 0, S, S, { fit: 'contain', fallback: 'none' }) : false;
        }
        if (!real) {
            const info = charInfo(st.charId);
            ctx.save();
            if (framing === 'thumb') {
                ctx.beginPath();
                ctx.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2);
                ctx.clip();
            }
            silhouette(ctx, speciesOf(st.charId, st.species), st.role || (info && info.role), frameIdx === 1, 0, 0, S);
            ctx.restore();
        }
        if (framing === 'card') {
            const g = ctx.createLinearGradient(0, S * 0.86, 0, S);
            g.addColorStop(0, 'rgba(0,0,0,0)');
            g.addColorStop(1, 'rgba(0,0,0,1)');
            ctx.globalCompositeOperation = 'destination-out';
            ctx.fillStyle = g;
            ctx.fillRect(0, S * 0.86, S, S * 0.14);
        }
        ctx.restore();
        return real;
    }

    // ---- DOM portrait --------------------------------------------------------------------------------------
    function mk(tag, props) {
        if (ST.kit && typeof ST.kit.el === 'function') return ST.kit.el(tag, props || {});
        const node = root.document.createElement(tag);
        const p = props || {};
        if (p.className) node.className = Array.isArray(p.className) ? p.className.filter(Boolean).join(' ') : p.className;
        return node;
    }

    function create(opts) {
        const o = opts || {};
        const st = {
            charId: o.charId || '', species: o.species || null, role: o.role || null, base: moodIndex(o.mood),
            shown: 0, framing: FRAMINGS[o.framing] ? o.framing : 'bust', px: Math.max(8, Math.round(o.size || 280)),
            mirror: !!o.mirror, talking: false, disposed: false, stepTimer: 0, endTimer: 0
        };
        if (st.base === 1) st.base = 0;
        st.shown = o.mood === 'talk' || o.mood === 1 ? 1 : st.base;
        const node = mk('div', { className: 'stt-portrait' });
        const canvas = mk('canvas', { className: 'stt-portrait-canvas' });
        node.appendChild(canvas);
        if (o.label) {
            node.setAttribute('role', 'img');
            node.setAttribute('aria-label', o.label);
        } else {
            node.setAttribute('aria-hidden', 'true');
        }
        const unsub = ST.art ? ST.art.onChange(function (id) {
            if (id === '*atlas' || id === 'char-' + st.charId) redraw();
        }) : function () {};

        function reduced() {
            try {
                return typeof o.reducedMotion === 'function' && !!o.reducedMotion();
            } catch (e) {
                return false;
            }
        }

        function redraw() {
            if (st.disposed) return;
            const dpr = Math.min(2, root.devicePixelRatio || 1);
            const b = Math.max(1, Math.round(st.px * dpr));
            if (canvas.width !== b) canvas.width = b;
            if (canvas.height !== b) canvas.height = b;
            canvas.style.width = st.px + 'px';
            canvas.style.height = st.px + 'px';
            node.style.width = st.px + 'px';
            node.style.height = st.px + 'px';
            const ctx = canvas.getContext && canvas.getContext('2d');
            let real = false;
            if (ctx) {
                ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
                ctx.clearRect(0, 0, st.px, st.px);
                try {
                    real = drawFramed(ctx, st, st.shown);
                } catch (e) { /* keep the empty canvas */ }
            }
            node.setAttribute('data-framing', st.framing);
            node.setAttribute('data-mood', MOODS[st.shown]);
            node.setAttribute('data-fallback', real ? '0' : '1');
        }

        function clearTimers() {
            if (st.stepTimer) clearTimeout(st.stepTimer);
            if (st.endTimer) clearTimeout(st.endTimer);
            st.stepTimer = 0;
            st.endTimer = 0;
        }

        function step() {
            st.stepTimer = 0;
            if (st.disposed || !st.talking) return;
            if (Math.random() >= 0.25) {
                st.shown = st.shown === 1 ? st.base : 1;
                redraw();
            }
            st.stepTimer = setTimeout(step, STEP_MS);
        }

        function stopTalk() {
            clearTimers();
            st.talking = false;
            st.shown = st.base;
            redraw();
        }

        function talk(arg) {
            if (st.disposed) return;
            clearTimers();
            if (arg === true || (typeof arg === 'number' && arg > 0)) {
                st.talking = true;
                st.shown = 1;
                redraw();
                if (!reduced()) st.stepTimer = setTimeout(step, STEP_MS);
                if (typeof arg === 'number') st.endTimer = setTimeout(stopTalk, arg);
            } else {
                stopTalk();
            }
        }

        redraw();
        return {
            root: node,
            setChar: function (charId, species) {
                st.charId = charId || '';
                st.species = species || null;
                redraw();
            },
            setMood: function (mood) {
                st.base = moodIndex(mood);
                if (st.base === 1) st.base = 0;
                if (!st.talking) st.shown = moodIndex(mood);
                redraw();
            },
            talk: talk,
            resize: function (px) {
                st.px = Math.max(8, Math.round(px || st.px));
                redraw();
            },
            dispose: function () {
                st.disposed = true;
                clearTimers();
                unsub();
            }
        };
    }

    ST.portraits = { MOODS: MOODS, create: create, draw: draw };
})(typeof window !== 'undefined' ? window : globalThis);
