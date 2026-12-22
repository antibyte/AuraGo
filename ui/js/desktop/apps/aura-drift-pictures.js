/* Aura Drift - the painted picture pack: driver portraits and weapon icons (ui/3d/aura-drift/pictures-v1).
 *
 * The pack is fetched and decoded once, on the first request. Every picture is scaled once per device
 * pixel size into its own canvas, so a frame is a plain drawImage without resampling or allocations.
 * Until a picture is ready, or when it failed, a small neutral symbol stands in. DOM users get
 * canvases that repaint themselves when the picture arrives. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const ROOT = '/3d/aura-drift/pictures-v1/';
    const TAU = Math.PI * 2;
    const INK = '#0b1020';
    const MARSHAL_COLOUR = '#facc15';
    /* The room above the badge circle that the head may break into, as a share of the diameter. */
    const LIFT = 0.22;
    /* The head alone, as a share of the portrait. */
    const HEAD = { x: 0.13, y: 0.06, s: 0.72 };
    const SIZES_PER_PICTURE = 6;
    const BLUR_TAPS = 9;

    let manifest = null, started = false, generation = 0, users = 0;
    const images = new Map();       /* file -> decoded image */
    const cache = new Map();        /* picture key -> Map(device px -> canvas) */
    const painters = new Set();     /* DOM canvases that still show the stand-in */

    AD.pictureEpoch = 0;            /* bumps when a picture arrives: cached panels redraw */

    function changed() {
        AD.pictureEpoch++;
        for (const paint of painters) if (paint()) painters.delete(paint);
    }

    function fetchImage(file) {
        const mine = generation, img = new Image();
        img.decoding = 'async';
        img.src = AD.assetURL(ROOT + file);
        img.decode().then(() => {
            if (mine !== generation) return;
            images.set(file, img);
            changed();
        }, () => { /* the stand-in stays */ });
    }

    function portraitFile(id, mood) { return 'driver-' + id + (mood === 'mad' && id !== 'marshal' ? '-mad' : '') + '.webp'; }

    AD.loadPictures = function () {
        if (started || typeof Image !== 'function' || !AD.assetsFetchJson) return;
        started = true;
        const mine = generation;
        for (const d of AD.DRIVERS) { fetchImage(portraitFile(d.id)); fetchImage(portraitFile(d.id, 'mad')); }
        fetchImage(portraitFile('marshal'));
        AD.assetsFetchJson(ROOT + 'manifest.json').then(m => {
            if (mine !== generation) return;
            manifest = m;
            fetchImage(m.weapons.file);
            changed();
        }, () => { /* the stand-ins stay */ });
    };

    AD.disposePictures = function () {
        generation++;
        started = false;
        manifest = null;
        images.clear();
        cache.clear();
        painters.clear();
    };
    /* One per HUD; the last one to go frees the pictures. */
    AD.acquirePictures = () => { users++; AD.loadPictures(); };
    AD.releasePictures = () => { if (users > 0 && --users === 0) AD.disposePictures(); };

    AD.driverColour = function (id) {
        for (const d of AD.DRIVERS) if (d.id === id) return d.portrait.helmet;
        return MARSHAL_COLOUR;
    };

    function canvas(w, h) {
        const cv = document.createElement('canvas');
        cv.width = w; cv.height = h;
        return cv;
    }
    function smooth(g) { g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; return g; }

    /* A source rectangle brought to w x h: halved while it is more than twice too big, which keeps
       thin lines (glasses, sparks) from breaking up. */
    function scaled(source, sx, sy, sw, sh, w, h) {
        let src = source;
        while (sw > w * 2 && sh > h * 2) {
            const half = canvas(Math.round(sw / 2), Math.round(sh / 2));
            smooth(half.getContext('2d')).drawImage(src, sx, sy, sw, sh, 0, 0, half.width, half.height);
            src = half; sx = 0; sy = 0; sw = half.width; sh = half.height;
        }
        const out = canvas(w, h);
        smooth(out.getContext('2d')).drawImage(src, sx, sy, sw, sh, 0, 0, w, h);
        return out;
    }

    function cached(key, px) {
        const sizes = cache.get(key);
        return sizes ? sizes.get(px) : undefined;
    }
    function keep(key, px, cv) {
        let sizes = cache.get(key);
        if (!sizes) cache.set(key, sizes = new Map());
        if (sizes.size >= SIZES_PER_PICTURE) sizes.clear();
        sizes.set(px, cv);
        return cv;
    }
    const even = px => Math.max(8, Math.round(px / 2) * 2);

    function mix(hex, to, k) {
        const a = parseInt(hex.slice(1), 16);
        const ch = shift => Math.round(((a >> shift) & 255) * (1 - k) + to * k);
        return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
    }

    /* The disc behind a portrait: two tones of the driver's colour with a thin bright rim. */
    function disc(g, cx, cy, r, colour, rim) {
        const gr = g.createRadialGradient(cx - r * 0.25, cy - r * 0.35, r * 0.05, cx, cy, r);
        gr.addColorStop(0, mix(colour, 255, 0.45));
        gr.addColorStop(0.5, colour);
        gr.addColorStop(1, mix(colour, 0, 0.68));
        g.beginPath(); g.arc(cx, cy, r - rim / 2, 0, TAU);
        g.fillStyle = gr; g.fill();
        g.lineWidth = rim; g.strokeStyle = mix(colour, 255, 0.62); g.stroke();
    }

    /* The bust in its badge: px wide, px * (1 + LIFT) high; the head may leave the circle at the top. */
    function paintBadge(img, colour, px) {
        const lift = Math.round(px * LIFT), rim = Math.max(1.5, px * 0.035);
        const cv = canvas(px, px + lift), g = smooth(cv.getContext('2d'));
        const cx = px / 2, cy = lift + px / 2, r = px / 2 - rim;
        disc(g, cx, cy, px / 2, colour, rim);
        const w = Math.round(px * 1.16);
        const bust = scaled(img, 0, 0, img.naturalWidth, img.naturalHeight, w, w);
        g.save();
        g.beginPath();
        g.ellipse(cx, cy, r, r, 0, 0, Math.PI);
        g.ellipse(cx, cy, r, cy, 0, Math.PI, TAU);
        g.clip();
        g.drawImage(bust, Math.round((px - w) / 2), lift + px - w);
        g.restore();
        g.beginPath(); g.arc(cx, cy, px / 2 - rim / 2, 0.05, Math.PI - 0.05);
        g.lineWidth = rim; g.strokeStyle = mix(colour, 255, 0.62); g.stroke();
        return cv;
    }
    function paintHead(img, colour, px) {
        const cv = canvas(px, px), g = smooth(cv.getContext('2d'));
        const rim = Math.max(1.25, px * 0.055), s = img.naturalWidth;
        disc(g, px / 2, px / 2, px / 2, colour, rim);
        const head = scaled(img, HEAD.x * s, HEAD.y * s, HEAD.s * s, HEAD.s * s, px, px);
        g.save();
        g.beginPath(); g.arc(px / 2, px / 2, px / 2 - rim, 0, TAU); g.clip();
        g.drawImage(head, 0, 0);
        g.restore();
        return cv;
    }

    /* The portrait of a driver (or 'marshal') as a badge `px` device pixels wide, or with `head` the
       small round face. null while the picture is not there. */
    AD.driverPicture = function (id, mood, px, head) {
        AD.loadPictures();
        const file = portraitFile(id, mood), key = head ? 'h/' + file : file;
        px = even(px);
        let cv = cached(key, px);
        if (cv) return cv;
        const img = images.get(file);
        if (!img) return null;
        cv = (head ? paintHead : paintBadge)(img, AD.driverColour(id), px);
        return keep(key, px, cv);
    };

    /* A helmet in the driver's colour, centred in the square at (x, y). */
    function helmet(c, colour, x, y, size) {
        const cx = x + size / 2, cy = y + size / 2, r = size * 0.3;
        c.beginPath(); c.arc(cx, cy, size * 0.48, 0, TAU);
        c.fillStyle = '#1a2338'; c.fill();
        c.beginPath();
        c.arc(cx, cy, r, Math.PI * 0.8, Math.PI * 2.2);
        c.closePath();
        c.fillStyle = colour; c.fill();
        c.fillStyle = INK;
        c.fillRect(cx - r * 0.2, cy - r * 0.2, r * 1.2, r * 0.42);
    }

    /* (x, y, size) is the circle's square; the head reaches up to LIFT * size above it. */
    AD.drawPortrait = function (c, id, x, y, size, dpr, mood, head) {
        const pic = AD.driverPicture(id, mood, size * (dpr || 1), head);
        if (!pic) { helmet(c, AD.driverColour(id), x, y, size); return; }
        const h = size * pic.height / pic.width;
        c.drawImage(pic, x, y + size - h, size, h);
    };

    /* The weapon icon `px` device pixels square. With `blur` it is the smeared copy the slot machine
       spins: 1.5 times as high, the icon averaged over its vertical path. null while not there. */
    AD.weaponPicture = function (id, px, blur) {
        AD.loadPictures();
        px = even(px);
        const key = blur ? 'b/' + id : 'w/' + id;
        let cv = cached(key, px);
        if (cv) return cv;
        const sheet = manifest && images.get(manifest.weapons.file);
        if (!sheet) return null;
        const at = manifest.weapons.ids.indexOf(id);
        if (at < 0) return null;
        const cell = manifest.weapons.cell, cols = manifest.weapons.cols;
        if (!blur) return keep(key, px, scaled(sheet, (at % cols) * cell, Math.floor(at / cols) * cell, cell, cell, px, px));
        const sharp = AD.weaponPicture(id, px);
        cv = canvas(px, Math.round(px * 1.5));
        const g = cv.getContext('2d');
        g.globalCompositeOperation = 'lighter';
        g.globalAlpha = 1 / BLUR_TAPS;
        for (let i = 0; i < BLUR_TAPS; i++) g.drawImage(sharp, 0, (cv.height - px) * i / (BLUR_TAPS - 1));
        return keep(key, px, cv);
    };

    /* One solid symbol in the weapon's colour. */
    function emblem(c, colour, x, y, size) {
        const r = size * 0.34;
        c.beginPath();
        c.moveTo(x, y - r); c.lineTo(x + r, y); c.lineTo(x, y + r); c.lineTo(x - r, y);
        c.closePath();
        c.fillStyle = colour; c.fill();
    }

    /* Draws the weapon icon of `id` centred at (x, y), `size` CSS px wide. */
    AD.drawWeaponGlyph = function (c, id, x, y, size, dpr) {
        const def = AD.WEAPONS[id];
        if (!def) return;
        const pic = AD.weaponPicture(id, size * (dpr || 1));
        if (pic) c.drawImage(pic, x - size / 2, y - size / 2, size, size);
        else emblem(c, def.colour, x, y, size);
    };

    /* ---- DOM ------------------------------------------------------------- */
    /* Paints now and, while the stand-in still shows, again when pictures arrive. */
    function whenReady(paint) {
        if (!paint()) painters.add(paint);
    }
    const dpr = () => Math.min(2, window.devicePixelRatio || 1);

    /* A decorative canvas (the name stands next to it): the portrait badge, `size` CSS px wide. The
       CSS variable --s sets the shown size, so a style sheet may override it. */
    AD.driverBadgeNode = function (id, size) {
        const cv = canvas(even(size * dpr()), 0);
        const px = cv.width;
        cv.height = px + Math.round(px * LIFT);
        cv.className = 'agdrift-badge';
        cv.setAttribute('aria-hidden', 'true');
        cv.style.setProperty('--s', size + 'px');
        const g = cv.getContext('2d');
        if (g) whenReady(() => {
            const pic = AD.driverPicture(id, '', px);
            g.clearRect(0, 0, cv.width, cv.height);
            if (pic) g.drawImage(pic, 0, 0);
            else helmet(g, AD.driverColour(id), 0, cv.height - px, px);
            return !!pic;
        });
        return cv;
    };

    AD.weaponIconNode = function (id, size) {
        const cv = canvas(even(size * dpr()), even(size * dpr()));
        cv.setAttribute('aria-hidden', 'true');
        const g = cv.getContext('2d');
        if (g) whenReady(() => {
            g.clearRect(0, 0, cv.width, cv.height);
            AD.drawWeaponGlyph(g, id, cv.width / 2, cv.width / 2, cv.width, 1);
            return !!AD.weaponPicture(id, cv.width);
        });
        return cv;
    };
})();
