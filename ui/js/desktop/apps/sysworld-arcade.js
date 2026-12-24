// The games on the cabinets' screens: mount, keys, leaving, scores and the idle pictures.
//
// NS.createArcade(inst) -> {start(id, rect) -> Promise, resize(rect), stop(), dispose()}
// start() is called when the camera rests in front of cabinet `id` ('galaxa', 'corallo', 'regatta', 'pinball');
// rect is the glass {left, top, width, height} in pixels of the canvas host. The games load on demand. Leaving goes
// through inst.city.leaveScreen(), which ends in stop(). While playing inst.city.pace slows the city and
// inst.city.setDuck quiets it. The idle pictures go to the hall through inst.city.setScreenCanvas
// (sysworld-arcade-hall.js describes swFrame and swStill).
(function () {
    'use strict';
    const NS = window.SysWorld = window.SysWorld || {};
    const ENTRY = 'system-world-arcade';
    const PACE = 12, DUCK = .75, REST = 2500, MARGIN = 6, STRIP = 52, PHONE = 500;
    const ART = '/3d/system-world/arcade/', MUSIC = '/3d/system-world/island/audio/';
    const BEST = 'aurago.desktop.sysworld.arcade.best.';
    const PINBALL_SCORES = 'aurago.desktop.pinball.scores.v1';
    const CITY_SOUND = 'aurago.desktop.sysworld.sound';
    // app: the loader entry of the game; screen: size of the idle picture; strip: recorded frames in rows of four
    const CABINETS = {
        galaxa: { name: 'Galaxa', app: 'galaxa-deluxe', screen: [270, 360], strip: { file: 'galaxa-attract.webp', fps: 8 }, marquee: 'galaxa-marquee.webp', tint: '#2a1c5e' },
        corallo: { name: 'Corallo', screen: [384, 512], marquee: 'corallo-marquee.webp', tint: '#06404a' },
        regatta: { name: 'Regatta 88', screen: [512, 384], marquee: 'regatta-marquee.webp', tint: '#5a2418' },
        pinball: { name: 'AuraPinball', app: 'pinball', screen: [252, 480], strip: { file: 'pinball-attract.webp', fps: 6 }, tint: '#0b2747' },
    };

    const assetURL = path => window.AuraLazyAssets?.versionedURL?.(path) || path;
    const stored = key => { try { return window.localStorage.getItem(key); } catch (_) { return null; } };
    const keep = (key, value) => { try { window.localStorage.setItem(key, value); } catch (_) { /* a full or blocked store only forgets the score */ } };

    // Where the picture, the game inside it and the button go. Pure: rect is the glass, view the canvas host,
    // button {width, height} the measured button. The game lies on the glass; only a phone may show it larger.
    function layout(id, rect, view, button) {
        let left = rect.left - 1, top = rect.top - 1, width = rect.width + 2, height = rect.height + 2;
        let grown = false;
        if (Math.min(view.width, view.height) < PHONE) {
            const scale = Math.min((view.width - MARGIN * 2) / width, (view.height - STRIP - MARGIN) / height);
            if (scale >= 1.08) {
                grown = true;
                width *= scale; height *= scale;
                left = (view.width - width) / 2;
                top = STRIP + (view.height - STRIP - height) / 2;
            }
        }
        // AuraPinball lays itself out for any shape: on a short wide picture it takes the height and a wider frame, since the
        // tall glass would leave its menus unreadably small.
        const wide = Math.min(view.width - 2 * (button.width + 16), Math.round((view.height - 2 * MARGIN) * 1.6));
        if (id === 'pinball' && view.height < 500 && view.width > view.height && wide >= 420) {
            grown = true;
            width = wide; height = view.height - 2 * MARGIN;
            left = (view.width - width) / 2; top = MARGIN;
        }
        const bw = button.width, bh = button.height, within = (v, max) => Math.max(8, Math.min(v, max - 8));
        const atRight = within(left + width - bw, view.width - bw);
        let at;
        if (view.width - (left + width) >= bw + 16) at = { left: left + width + 8, top: within(top, view.height - bh) };
        else if (top >= bh + 8) at = { left: atRight, top: top - bh - 6 };
        else if (view.height - (top + height) >= bh + 8) at = { left: atRight, top: top + height + 6 };
        else if (left >= bw + 16) at = { left: left - bw - 8, top: within(top, view.height - bh) };
        else {
            // no room anywhere around the glass: the picture gives up a strip for the button
            const scale = Math.min(1, (view.height - STRIP - MARGIN) / height);
            left += width * (1 - scale) / 2; width *= scale; height *= scale; top = STRIP; grown = true;
            at = { left: atRight, top: 4 };
        }
        // the size the game believes it has, and the scale that brings it onto the glass
        let w = width, h = height, scale = 1;
        if (id === 'galaxa') { w = 540; h = 720; scale = Math.min(width / w, height / h); }
        else if (id === 'pinball' && width < 420) { w = 420; h = height * 420 / width; scale = width / 420; }
        return { box: { left, top, width, height }, grown, button: at,
            game: { width: w, height: h, scale, left: (width - w * scale) / 2, top: (height - h * scale) / 2 } };
    }

    function createArcade(inst) {
        const surfaces = {};
        const images = new Map();
        let current = null, generation = 0, disposed = false, galaxaBest = null, asked = false;

        const t = (key, fallback) => { const value = inst.ctx.t(key); return value && value !== key ? value : fallback; };
        const format = n => { try { return n.toLocaleString(document.documentElement.lang || undefined); } catch (_) { return String(n); } };
        const publish = id => inst.city?.setScreenCanvas?.(id, surfaces[id]);

        // --- scores -------------------------------------------------------------------------------------------------
        function best(id) {
            if (id === 'galaxa') return galaxaBest;
            if (id === 'pinball') {
                try { return JSON.parse(stored(PINBALL_SCORES))?.leviathan?.[0]?.score ?? null; } catch (_) { return null; }
            }
            const n = Number(stored(BEST + id));
            return Number.isFinite(n) && n > 0 ? n : null;
        }
        function askGalaxa() {
            if (!inst.ctx.api) return;
            asked = true;
            Promise.resolve(inst.ctx.api('/api/desktop/galaxa/highscore')).then(rows => {
                const score = Array.isArray(rows) ? Number(rows[0]?.score) : NaN;
                if (disposed || !Number.isFinite(score) || score <= 0 || score === galaxaBest) return;
                galaxaBest = score;
                publish('galaxa');
            }).catch(() => { asked = false; });
        }

        // --- idle pictures ------------------------------------------------------------------------------------------
        function picture(file, done) {
            let entry = images.get(file);
            if (!entry) {
                entry = { image: new window.Image(), ready: false, waiting: new Set() };
                images.set(file, entry);
                entry.image.onload = () => { entry.ready = true; for (const call of entry.waiting) call(); entry.waiting.clear(); };
                entry.image.onerror = () => console.warn('sysworld arcade: picture missing', file);
                entry.image.src = assetURL(ART + file);
            }
            if (entry.ready) return entry.image;
            if (done) entry.waiting.add(done);
            return null;
        }
        function plate(g, id, width, height) {
            const score = best(id);
            if (score == null) return;
            const size = Math.round(width / 16), y = height - size * 1.1;
            g.fillStyle = 'rgba(3,8,16,.72)';
            g.fillRect(0, y - size, width, size * 2.2);
            g.font = `700 ${size}px ui-monospace, Consolas, monospace`;
            g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#ffd76a';
            g.fillText(t('sysworld.arcade.best', 'Best') + '  ' + format(score), width / 2, y, width * .92);
        }
        function drawStrip(surface, spec) {
            const sheet = picture(spec.strip.file);
            if (!sheet) return false;
            const canvas = surface.canvas, [w, h] = spec.screen, fw = sheet.width / 4, fh = fw * h / w;
            const count = Math.max(1, Math.round(sheet.height / fh) * 4);
            const frame = Math.floor(surface.time * spec.strip.fps) % count;
            if (frame === surface.frame) return false;
            surface.frame = frame;
            surface.g.drawImage(sheet, (frame % 4) * fw, Math.floor(frame / 4) * fh, fw, fh, 0, 0, canvas.width, canvas.height);
            plate(surface.g, surface.id, canvas.width, canvas.height);
            return true;
        }
        // The resting picture: the first recorded frame, or the game's marquee on its colour.
        function still(surface) {
            const spec = CABINETS[surface.id], { g, canvas } = surface;
            if (surface.id === 'galaxa' && !asked) askGalaxa();
            if (surface.live) return;
            if (spec.strip && picture(spec.strip.file, () => publish(surface.id))) { surface.frame = -1; drawStrip(surface, spec); return; }
            const fade = g.createLinearGradient(0, 0, 0, canvas.height);
            fade.addColorStop(0, spec.tint); fade.addColorStop(1, '#04080f');
            g.fillStyle = fade; g.fillRect(0, 0, canvas.width, canvas.height);
            const art = spec.marquee && picture(spec.marquee, () => publish(surface.id));
            if (art) g.drawImage(art, canvas.width * .04, canvas.height * .26, canvas.width * .92, canvas.width * .92 * art.height / art.width);
            else {
                g.font = `700 ${Math.round(canvas.width / 9)}px ui-monospace, Consolas, monospace`;
                g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#dff6ff';
                g.fillText(spec.name, canvas.width / 2, canvas.height * .42, canvas.width * .9);
            }
            plate(g, surface.id, canvas.width, canvas.height);
        }
        const attractContext = id => ({
            t, asset: file => assetURL(ART + file), reduced: false,
            best: { get: () => best(id) || 0, set() {} },
        });
        // One step of the idle picture; true when the canvas changed.
        function play(surface, dt) {
            const id = surface.id, spec = CABINETS[id];
            surface.time += dt;
            if (current?.id === id) return false;
            if (spec.strip) {
                picture(spec.strip.file);
                const drawn = drawStrip(surface, spec);
                surface.live ||= drawn;
                return drawn;
            }
            const game = window.SysWorldGames?.[id];
            if (!game) {
                surface.loading ||= window.AuraDesktopModules?.loadAppScript(ENTRY).catch(error => { surface.loading = null; console.warn(error); });
                return false;
            }
            game.attract(surface.canvas, dt, surface.context ||= attractContext(id));
            // Corallo shows the best score in its own head line
            if (id === 'regatta') { surface.g.setTransform(1, 0, 0, 1, 0, 0); plate(surface.g, id, surface.canvas.width, surface.canvas.height); }
            surface.live = true;
            return true;
        }
        function makeSurface(id, [width, height]) {
            const canvas = document.createElement('canvas');
            canvas.width = width; canvas.height = height;
            const surface = { id, canvas, g: canvas.getContext('2d'), time: 0, frame: -1, live: false, loading: null, context: null };
            canvas.swFrame = dt => !disposed && play(surface, dt);
            canvas.swStill = () => { if (!disposed) still(surface); };
            surfaces[id] = canvas;
            return surface;
        }
        for (const [id, spec] of Object.entries(CABINETS)) makeSurface(id, spec.screen);
        // the little score window above the pinball playfield
        {
            const canvas = document.createElement('canvas');
            canvas.width = 504; canvas.height = 112;
            const g = canvas.getContext('2d');
            canvas.swStill = () => {
                const score = best('pinball');
                g.fillStyle = '#05070c'; g.fillRect(0, 0, 504, 112);
                g.textAlign = 'center'; g.textBaseline = 'middle';
                g.fillStyle = '#ffb13c'; g.font = '700 64px ui-monospace, Consolas, monospace';
                g.fillText(score == null ? '- - - - - -' : format(score), 252, 60, 470);
            };
            surfaces['pinball-score'] = canvas;
        }
        for (const id of Object.keys(surfaces)) publish(id);

        // --- playing ------------------------------------------------------------------------------------------------
        const view = () => ({ width: inst.canvasHost.clientWidth, height: inst.canvasHost.clientHeight });
        const windowActive = () => { const win = inst.root.closest('.vd-window'); return !win || win.classList.contains('active'); };
        const cityCanvas = () => inst.canvasHost.querySelector('canvas');
        const focusGame = session => (session.host.querySelector('[tabindex]') || session.host).focus({ preventScroll: true });

        function sound(session) {
            const Context = window.AudioContext || window.webkitAudioContext, Synth = window.SysWorldGameSynth;
            if (!Context || !Synth) return;
            const context = new Context(), out = context.createGain();
            // silent only when the visitor has switched the city's sound off
            out.gain.value = stored(CITY_SOUND) === 'false' ? 0 : .9;
            out.connect(context.destination);
            const buffers = new Map();
            session.audio = {
                context, out,
                load(name) {
                    if (!buffers.has(name)) buffers.set(name, window.fetch(assetURL(MUSIC + name + '.ogg'))
                        .then(reply => { if (!reply.ok) throw new Error(name + ' ' + reply.status); return reply.arrayBuffer(); })
                        .then(bytes => context.decodeAudioData(bytes)));
                    return buffers.get(name);
                },
            };
            session.synth = Synth.create(context, out);
            void context.resume?.().catch(() => {});
        }
        function isActive(session) {
            if (current !== session || document.hidden || !windowActive()) return false;
            const at = document.activeElement;
            return !at || at === document.body || session.stage.contains(at) || at === cityCanvas();
        }

        async function mount(session) {
            const { id } = session, spec = CABINETS[id], wid = inst.windowId + ':arcade';
            await window.AuraDesktopModules.loadAppScript(ENTRY);
            if (spec.app) await window.AuraDesktopModules.loadAppScript(spec.app);
            if (current !== session) return;
            session.host.replaceChildren();
            const active = () => isActive(session);
            if (id === 'galaxa') {
                window.GalaxaDeluxe.render(session.host, wid, { ...inst.ctx, isActive: active, onReady: game => {
                    if (stored(CITY_SOUND) === 'false') { game.G.muted = true; game.MusicEngine?.setMuted?.(true); }
                } });
            } else if (id === 'pinball') {
                await window.PinballApp.render(session.host, wid, { ...inst.ctx, isActive: active, table: 'leviathan' });
                if (current !== session) return;
                if (!window.PinballApp.inspect(wid)) throw new Error('pinball did not start');
            } else {
                sound(session);
                const game = window.SysWorldGames[id];
                game.render(session.host, wid, {
                    t, asset: file => assetURL(ART + file), synth: session.synth || null, audio: session.audio || null,
                    reduced: !!inst.reducedMotion?.(), isActive: active,
                    best: { get: () => best(id) || 0, set: score => keep(BEST + id, String(Math.floor(score))) },
                });
            }
            focusGame(session);
        }

        function place(session, rect) {
            session.rect = rect;
            const size = { width: Math.max(44, session.button.offsetWidth), height: Math.max(44, session.button.offsetHeight) };
            const plan = layout(session.id, rect, view(), size);
            const x = inst.canvasHost.offsetLeft || 0, y = inst.canvasHost.offsetTop || 0;
            const set = (node, left, top, width, height) => {
                node.style.left = left + 'px'; node.style.top = top + 'px';
                if (width !== undefined) { node.style.width = width + 'px'; node.style.height = height + 'px'; }
            };
            set(session.stage, x + plan.box.left, y + plan.box.top, plan.box.width, plan.box.height);
            session.stage.classList.toggle('is-grown', plan.grown);
            set(session.host, plan.game.left, plan.game.top, plan.game.width, plan.game.height);
            session.host.style.transform = plan.game.scale === 1 ? '' : `scale(${plan.game.scale})`;
            set(session.button, x + plan.button.left, y + plan.button.top);
        }

        function leave() {
            inst.city?.leaveScreen?.();
            // leaveScreen reports back through stop(); a city that no longer holds the view does not
            if (current) stop();
        }

        function build(id) {
            const node = (tag, name) => { const made = document.createElement(tag); made.className = name; return made; };
            const stage = node('div', 'sw-arcade'), screen = node('div', 'sw-arcade-screen'), host = node('div', 'sw-arcade-host');
            const glass = node('div', 'sw-arcade-glass'), button = node('button', 'sw-arcade-leave'), note = node('p', 'sw-arcade-note');
            stage.dataset.game = id;
            host.tabIndex = -1;
            stage.setAttribute('data-sw-own-keys', '');
            button.setAttribute('data-sw-own-keys', '');
            glass.setAttribute('aria-hidden', 'true');
            button.type = 'button';
            button.textContent = t('sysworld.arcade.stand', 'Stand up');
            note.setAttribute('role', 'status');
            note.textContent = t('sysworld.arcade.loading', 'Loading the game');
            host.appendChild(note);
            screen.appendChild(host);
            stage.appendChild(screen);
            stage.appendChild(glass);
            return { id, stage, host, button, rect: null, audio: null, synth: null, rest: 0, off: [] };
        }

        function listen(session) {
            const on = (target, type, fn, options) => { target.addEventListener(type, fn, options); session.off.push(() => target.removeEventListener(type, fn, options)); };
            // In capture and on the window: Escape leaves before any game can read it.
            on(window, 'keydown', event => {
                if (event.key !== 'Escape' || !windowActive()) return;
                // AuraPinball uses Escape to give up a key binding
                if (session.id === 'pinball' && window.PinballApp?.inspect(inst.windowId + ':arcade')?.panel === 'binding') return;
                event.preventDefault();
                event.stopImmediatePropagation();
                leave();
            }, true);
            const wake = () => {
                session.button.classList.remove('is-resting');
                clearTimeout(session.rest);
                session.rest = setTimeout(() => session.button.classList.add('is-resting'), REST);
            };
            on(inst.root, 'pointermove', wake, true);
            on(inst.root, 'pointerdown', wake, true);
            on(session.button, 'click', leave);
            // the button must not take the keys away from the game
            on(session.button, 'pointerdown', event => event.preventDefault());
            // the city's canvas never keeps the focus while a game is in front of it
            on(inst.canvasHost, 'focusin', () => focusGame(session));
            wake();
        }

        function start(id, rect) {
            if (disposed || !CABINETS[id]) return Promise.resolve();
            stop();
            const session = current = build(id), token = ++generation;
            inst.root.appendChild(session.stage);
            inst.root.appendChild(session.button);
            listen(session);
            place(session, rect);
            inst.city?.pace?.(PACE);
            inst.city?.setDuck?.(DUCK);
            return mount(session).catch(error => {
                console.warn('sysworld arcade', id, error);
                if (token !== generation || current !== session) return;
                inst.hud?.error?.('sysworld.arcade.failed');
                leave();
            });
        }

        function stop() {
            const session = current;
            if (!session) return;
            current = null;
            generation++;
            const wid = inst.windowId + ':arcade', hadFocus = session.stage.contains(document.activeElement) || session.button === document.activeElement;
            for (const off of session.off.splice(0)) off();
            clearTimeout(session.rest);
            if (session.id === 'galaxa') window.GalaxaDeluxe?.dispose(wid);
            else if (session.id === 'pinball') window.PinballApp?.dispose(wid);
            else window.SysWorldGames?.[session.id]?.dispose(wid);
            session.synth?.stop();
            void session.audio?.context.close?.().catch(() => {});
            session.stage.remove();
            session.button.remove();
            inst.city?.pace?.(0);
            inst.city?.setDuck?.(0);
            if (hadFocus || document.activeElement === document.body) cityCanvas()?.focus({ preventScroll: true });
            // the score may have changed
            if (session.id === 'galaxa') askGalaxa();
            if (session.id === 'pinball') publish('pinball-score');
            publish(session.id);
        }

        return {
            start,
            resize(rect) { if (current) place(current, rect); },
            stop,
            dispose() {
                if (disposed) return;
                stop();
                disposed = true;
                for (const id of Object.keys(surfaces)) inst.city?.setScreenCanvas?.(id, null);
                for (const entry of images.values()) { entry.image.onload = entry.image.onerror = null; entry.waiting.clear(); }
                images.clear();
            },
        };
    }

    NS.createArcade = createArcade;
    NS.arcadeLayout = layout;
})();
