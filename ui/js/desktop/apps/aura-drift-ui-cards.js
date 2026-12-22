/* Aura Drift - menu cards: mode, car (list card and detail with stat bars), track (photo with an
   outline map as fallback), livery swatches and the arrow-key group helper. Pure DOM builders; the
   menu shell lives in aura-drift-ui.js, which loads first and provides AD.uiKit (el, button, humanize, tr). */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const kit = AD.uiKit;
    if (!kit) return;
    const el = kit.el;
    const cards = AD.uiCards = {};

    /* Stat bars normalise each value against the whole garage, so the weakest car
       still shows a stub and the strongest fills the bar. Top speed is in km/h. */
    const TOP_MS = { vektor: 71, kobalt: 70, lumen: 73, tundra: 68, softeis: 69, maehkoenig: 59, couch: 67, bertha: 72 };
    const STATS = [
        ['power', car => car.power, car => Math.round(car.power * 100)],
        ['grip', car => car.grip, car => Math.round(car.grip * 100)],
        ['mass', car => car.mass, car => Math.round(car.mass * 100)],
        ['top', car => TOP_MS[car.id] || 66, car => Math.round((TOP_MS[car.id] || 66) * 3.6)],
        ['air', car => car.airControl, car => Math.round(car.airControl * 100)]
    ];
    let ranges = null;
    function range(index) {
        if (!ranges) {
            ranges = STATS.map(stat => {
                const values = AD.CARS.map(stat[1]);
                return [Math.min.apply(null, values), Math.max.apply(null, values)];
            });
        }
        return ranges[index];
    }
    cards.statFill = function (index, car) {
        const r = range(index);
        const span = r[1] - r[0] || 1;
        return 0.16 + 0.84 * (STATS[index][1](car) - r[0]) / span;
    };

    /* ---- mode ---------------------------------------------------------- */
    cards.modeCard = function (mode, index, ctx) {
        const b = el('button', 'agdrift-card agdrift-mode-card');
        b.type = 'button';
        b.dataset.mode = mode.id;
        b.appendChild(el('span', 'agdrift-card-no', String(index + 1).padStart(2, '0')));
        b.appendChild(el('span', 'agdrift-card-name', ctx.modeName(mode.id)));
        const desc = ctx.L('aura_drift.mode.' + mode.id + '.desc', '');
        if (desc) b.appendChild(el('span', 'agdrift-card-desc', desc));
        const pips = el('span', 'agdrift-pips');
        pips.setAttribute('aria-hidden', 'true');
        const count = Math.max(1, mode.opponents);
        for (let i = 0; i < count; i++) pips.appendChild(el('i', mode.opponents > 0 ? '' : 'is-solo'));
        b.appendChild(pips);
        return b;
    };

    /* ---- car ----------------------------------------------------------- */
    /* The list card is short (colour, name, one character line); the five bars, the quirk and the
       liveries belong to the detail block under the list, which follows the selected car. */
    cards.carCard = function (car, ctx) {
        const b = el('button', 'agdrift-card agdrift-car-card');
        b.type = 'button';
        b.dataset.car = car.id;
        b.style.setProperty('--car', car.colour);
        b.appendChild(el('span', 'agdrift-car-chip'));
        b.appendChild(el('span', 'agdrift-card-name', car.name));
        const tag = ctx.L('aura_drift.car.' + car.id + '.tag', '');
        if (tag) b.appendChild(el('span', 'agdrift-card-tag', tag));
        return b;
    };

    cards.carDetail = function (ctx) {
        const node = el('div', 'agdrift-stats');
        const rows = STATS.map(stat => {
            const row = el('div', 'agdrift-stat');
            const bar = el('span', 'agdrift-stat-bar');
            const fill = el('i');
            bar.appendChild(fill);
            const value = el('span', 'agdrift-stat-value');
            row.append(el('span', 'agdrift-stat-label', ctx.L('aura_drift.stat.' + stat[0])), bar, value);
            node.appendChild(row);
            return { fill: fill, value: value };
        });
        return {
            node: node,
            update(car) {
                node.style.setProperty('--car', car.colour);
                STATS.forEach((stat, i) => {
                    rows[i].fill.style.setProperty('--fill', cards.statFill(i, car).toFixed(3));
                    rows[i].value.textContent = String(stat[2](car));
                });
            }
        };
    };

    cards.liverySwatch = function (car, index, label) {
        const b = el('button', 'agdrift-swatch');
        b.type = 'button';
        b.dataset.livery = String(index);
        b.style.setProperty('--sw', car.liveries[index] || car.colour);
        b.setAttribute('aria-label', label);
        return b;
    };

    /* ---- track --------------------------------------------------------- */
    function mix(hex, other, k) {
        const a = parseInt(hex.slice(1), 16), b = parseInt(other.slice(1), 16);
        const ch = shift => Math.round(((a >> shift) & 255) * (1 - k) + ((b >> shift) & 255) * k);
        return 'rgb(' + ch(16) + ',' + ch(8) + ',' + ch(0) + ')';
    }

    const MAP_W = 192, MAP_H = 108, MAP_DPR = 2;
    cards.drawMap = function (canvas, manifest, biome) {
        canvas.width = MAP_W * MAP_DPR;
        canvas.height = MAP_H * MAP_DPR;
        const c = canvas.getContext('2d');
        if (!c) return;
        c.scale(MAP_DPR, MAP_DPR);
        const pts = AD.trackPoints(manifest);
        let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
        for (const p of pts) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); y0 = Math.min(y0, p[1]); y1 = Math.max(y1, p[1]); }
        const pad = 16;
        const k = Math.min((MAP_W - pad * 2) / (x1 - x0 || 1), (MAP_H - pad * 2) / (y1 - y0 || 1));
        const ox = (MAP_W - (x1 - x0) * k) / 2 - x0 * k, oy = (MAP_H - (y1 - y0) * k) / 2 - y0 * k;
        const q = pts.map(p => [p[0] * k + ox, p[1] * k + oy]);
        const path = new Path2D();
        const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const start = mid(q[q.length - 1], q[0]);
        path.moveTo(start[0], start[1]);
        for (let i = 0; i < q.length; i++) {
            const m = mid(q[i], q[(i + 1) % q.length]);
            path.quadraticCurveTo(q[i][0], q[i][1], m[0], m[1]);
        }
        path.closePath();
        c.lineJoin = 'round';
        c.lineCap = 'round';
        c.strokeStyle = 'rgba(0,0,0,0.6)';
        c.lineWidth = 10;
        c.stroke(path);
        c.strokeStyle = mix(biome.road, '#ffffff', 0.38);
        c.lineWidth = 6.5;
        c.stroke(path);
        c.strokeStyle = biome.accent;
        c.lineWidth = 1.5;
        c.setLineDash([3, 4]);
        c.stroke(path);
        c.setLineDash([]);
        c.fillStyle = '#ffffff';
        c.strokeStyle = '#05080f';
        c.lineWidth = 2;
        c.beginPath();
        c.arc(start[0], start[1], 4, 0, Math.PI * 2);
        c.stroke();
        c.fill();
    };

    /* A 16:9 picture of a track. The photo is ui/3d/aura-drift/previews/<id>.webp (1280x720); while it is
       missing or still loading, the outline map fills the frame, and with the photo it shrinks to a small
       overlay in the corner. A missing file is remembered, so the menu asks for it only once. */
    const photoState = {};
    cards.previewURL = id => (typeof AD.assetURL === 'function' ? AD.assetURL('/3d/aura-drift/previews/' + id + '.webp') : '');
    cards.trackPicture = function (track, biome) {
        const pic = el('span', 'agdrift-pic');
        pic.style.setProperty('--ground', biome.ground);
        pic.setAttribute('aria-hidden', 'true');
        const map = el('canvas', 'agdrift-map');
        try { cards.drawMap(map, track, biome); } catch (_) { /* a missing 2D context leaves an empty thumbnail */ }
        const state = photoState[track.id];
        if (state !== 'missing' && cards.previewURL(track.id)) {
            const img = el('img', 'agdrift-photo-img');
            img.alt = '';
            img.decoding = 'async';
            img.draggable = false;
            img.addEventListener('load', () => { photoState[track.id] = 'ok'; pic.classList.add('has-photo'); });
            img.addEventListener('error', () => { photoState[track.id] = 'missing'; img.remove(); });
            img.src = cards.previewURL(track.id);
            pic.append(img, map);
        } else pic.appendChild(map);
        return pic;
    };

    /* The big picture of the selected track, over the garage while the track tab is open. show(null) fades it out. */
    cards.createStagePhoto = function (host) {
        const box = el('div', 'agdrift-stage-photo'), map = el('canvas', 'agdrift-stage-map');
        box.setAttribute('aria-hidden', 'true');
        box.appendChild(map);
        host.prepend(box);
        let shown = '', layer = null, turn = 0;
        return {
            get on() { return !!layer; },
            show(track) {
                const id = track && photoState[track.id] !== 'missing' && cards.previewURL(track.id) ? track.id : '';
                if (id === shown) return;
                shown = id;
                const old = layer;
                layer = null;
                if (!id) { box.classList.remove('is-on'); if (old) setTimeout(() => old.remove(), 500); return; }
                const img = el('img', 'agdrift-stage-img' + (turn++ % 2 ? ' is-alt' : ''));
                img.alt = '';
                img.draggable = false;
                /* the old picture stays until the new one covers it */
                img.addEventListener('load', () => { img.classList.add('is-in'); if (old) setTimeout(() => old.remove(), 500); });
                img.addEventListener('error', () => { photoState[id] = 'missing'; img.remove(); if (old) old.remove(); if (shown === id) { shown = ''; layer = null; box.classList.remove('is-on'); } });
                img.src = cards.previewURL(id);
                layer = img;
                box.insertBefore(img, map);
                try { cards.drawMap(map, track, (AD.BIOMES && AD.BIOMES[track.biome]) || { road: '#30343a', accent: '#9fd3ff' }); } catch (_) { /* a missing 2D context leaves the picture alone */ }
                box.classList.add('is-on');
            }
        };
    };

    cards.trackCard = function (track, ctx) {
        const biome = (AD.BIOMES && AD.BIOMES[track.biome]) || { road: '#30343a', accent: '#9fd3ff', ground: '#243b2b' };
        const b = el('button', 'agdrift-card agdrift-track-card');
        b.type = 'button';
        b.dataset.track = track.id;
        b.style.setProperty('--acc', biome.accent);
        b.style.setProperty('--ground', biome.ground);
        b.appendChild(cards.trackPicture(track, biome));
        b.appendChild(el('span', 'agdrift-card-name', track.name));
        const meta = el('span', 'agdrift-track-meta');
        meta.appendChild(el('span', 'agdrift-card-tag', ctx.L('aura_drift.biome.' + track.biome)));
        const best = el('span', 'agdrift-track-best');
        meta.appendChild(best);
        b.appendChild(meta);
        b._best = best;
        return b;
    };

    /* One instant print from the actual race view, later pinned to the results. */
    cards.createTrackCamera = function (root, t) {
        const nextCaption = new Map();
        let print = null, attempted = false, honked = false, previewUntil = 0, edition = 0;

        function update(race, source) {
            if (race.state !== 'running') return;
            if (previewUntil && race.time >= previewUntil) {
                print.remove();
                previewUntil = 0;
            }
            if (attempted || race.time < 2.5) return;
            const v = race.cars[0].v;
            let subject;
            if (v.airborne && v.z >= 1.2) subject = 'air';
            else if (v.driftLevel >= 1) subject = 'drift';
            else if (race.time >= 14 && AD.vehicleSpeedKmh(v) >= 20) subject = 'speed';
            else return;

            attempted = true;
            const image = el('canvas');
            image.width = 384;
            image.height = 216;
            image.setAttribute('aria-hidden', 'true');
            const ctx = image.getContext('2d');
            if (!ctx || !source.width || !source.height) return;
            const scale = Math.min(source.width / image.width, source.height / image.height);
            const w = image.width * scale, h = image.height * scale;
            const rng = AD.rng(race.seed ^ Math.imul(++edition, 0x9e3779b1));
            try {
                ctx.drawImage(source, (source.width - w) / 2, (source.height - h) * 0.65, w, h, 0, 0, image.width, image.height);
                const roll = rng();
                if ((honked || roll < 0.125) && AD.drawWeaponGlyph) {
                    subject = honked || roll < 0.0625 ? 'duck' : 'cow';
                    AD.drawWeaponGlyph(ctx, subject === 'duck' ? 'ducks' : 'cow', image.width - 20, image.height - 29, 112, 1);
                }
            } catch (_) { return; } // A lost drawing buffer only costs the souvenir.

            const lines = t('aura_drift.photo.' + subject, '').split('\n').filter(Boolean);
            const index = nextCaption.get(subject) ?? Math.floor(rng() * lines.length);
            if (lines.length) nextCaption.set(subject, (index + 1) % lines.length);
            const frame = el('div', 'agdrift-photo-frame');
            frame.append(image, el('span', 'agdrift-photo-speed', Math.round(AD.vehicleSpeedKmh(v)) + ' km/h'));
            const caption = el('figcaption');
            caption.append(el('small', null, t('aura_drift.photo.label') + ' · ' + AD.trackName(race.track, t)),
                el('span', null, lines[index]));
            print = el('figure', 'agdrift-photo');
            print.append(frame, caption);
            root.appendChild(print);
            if (AD.audioCue) AD.audioCue('photo.shutter');
            previewUntil = race.time + 3.6;
        }

        return {
            update,
            get print() { return print; },
            honk() { honked = true; },
            reset() {
                print?.remove();
                print = null;
                attempted = honked = false;
                previewUntil = 0;
            }
        };
    };

    /* ---- the loading page ---------------------------------------------- */
    /* The picture of the track over the whole window with a slow zoom, what is worth knowing about
       it, one driving tip and a bar that the real build stages move. Zoom, bar and shimmer are
       transforms: the compositor keeps them moving while the track is built on the main thread. */
    const TIPS = 10;
    let lastTip = 0;
    cards.createLoading = function (host, o) {
        const L = o.L;
        const art = el('div', 'agdrift-load-art');
        const head = el('div', 'agdrift-load-head');
        const kicker = el('p', 'agdrift-kicker');
        const name = el('h2', 'agdrift-load-name');
        const blurb = el('p', 'agdrift-load-blurb');
        const facts = el('dl', 'agdrift-load-facts');
        head.append(kicker, name, blurb, facts);
        const map = el('canvas', 'agdrift-load-map');
        map.setAttribute('aria-hidden', 'true');
        /* The rivals on the grid, sliding in one after the other. */
        const field = el('ul', 'agdrift-load-field');
        field.setAttribute('aria-label', L('aura_drift.rivals'));
        const foot = el('div', 'agdrift-load-foot');
        const tip = el('p', 'agdrift-load-tip');
        const tipText = el('span');
        tip.append(el('strong', null, L('aura_drift.load.tip')), tipText);
        const line = el('div', 'agdrift-load-line');
        const stage = el('p', 'agdrift-load-stage');
        stage.setAttribute('role', 'status');
        const pct = el('p', 'agdrift-load-pct');
        pct.setAttribute('aria-hidden', 'true');
        line.append(stage, pct);
        const bar = el('div', 'agdrift-progress');
        bar.setAttribute('role', 'progressbar');
        bar.setAttribute('aria-valuemin', '0');
        bar.setAttribute('aria-valuemax', '100');
        bar.setAttribute('aria-label', L('aura_drift.settings.loading_assets'));
        const fill = el('i');
        bar.appendChild(fill);
        foot.append(tip, line, bar, o.cancel);
        host.append(art, head, map, field, foot);
        let shown = 0;

        function fact(label, value) {
            const box = el('div', 'agdrift-load-fact');
            box.append(el('dt', null, label), el('dd', null, value));
            facts.appendChild(box);
        }
        return {
            /* info: { track, mode, laps, field (the rival drivers), car, best } */
            open(info) {
                info = info || {};
                const track = info.track;
                shown = 0;
                host.classList.remove('is-leaving');
                art.replaceChildren();
                facts.replaceChildren();
                const rivals = info.field || [];
                field.hidden = !rivals.length;
                field.replaceChildren(...rivals.map((driver, i) => {
                    const item = el('li', 'agdrift-load-rival');
                    item.style.setProperty('--i', String(i));
                    item.style.setProperty('--car', driver.portrait.helmet);
                    item.append(AD.driverBadgeNode(driver.id, 104), el('span', null, driver.name));
                    return item;
                }));
                kicker.textContent = [info.mode, info.car].filter(Boolean).join('  \u00b7  ');
                name.textContent = track ? info.name || track.name : o.labels.loading;
                blurb.textContent = track ? L('aura_drift.track.' + track.id + '.blurb', '') : '';
                map.hidden = !track;
                if (track) {
                    const biome = (AD.BIOMES && AD.BIOMES[track.biomeId]) || { road: '#30343a', accent: '#9fd3ff', ground: '#243b2b' };
                    host.style.setProperty('--acc', biome.accent);
                    host.style.setProperty('--ground', biome.ground);
                    /* A generated daily route has no photo of its own: the biome's track stands in. */
                    const pictured = AD.TRACKS.find(t => t.id === track.id) || AD.TRACKS.find(t => t.biome === track.biomeId);
                    const url = pictured && cards.previewURL(pictured.id);
                    if (url) {
                        const img = el('img');
                        img.alt = '';
                        img.decoding = 'async';
                        img.addEventListener('load', () => img.classList.add('is-in'));
                        img.addEventListener('error', () => img.remove());
                        img.src = url;
                        art.appendChild(img);
                    }
                    try {
                        const g = map.getContext('2d');
                        g.clearRect(0, 0, map.width, map.height);
                        const thumb = document.createElement('canvas');
                        cards.drawMap(thumb, AD.TRACKS.find(t => t.id === track.id) || track, biome);
                        map.width = thumb.width; map.height = thumb.height;
                        map.getContext('2d').drawImage(thumb, 0, 0);
                    } catch (_) { map.hidden = true; }
                    fact(L('aura_drift.load.length'), (track.length / 1000).toLocaleString(document.documentElement.lang || undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 }) + ' km');
                    if (info.laps > 0 && info.laps < 99) fact(o.labels.laps, String(info.laps));
                    fact(L('aura_drift.biome_label'), L('aura_drift.biome.' + track.biomeId));
                    if (rivals.length) fact(L('aura_drift.rivals'), String(rivals.length));
                    if (info.best) fact(o.labels.record, info.best);
                }
                lastTip = (lastTip + 1 + Math.floor(Math.random() * (TIPS - 1))) % TIPS;
                tipText.textContent = L('aura_drift.load.hint.' + (lastTip + 1));
                this.progress(0, 'assets');
            },
            /* p 0..1, stage 'assets' | 'track' | 'light' | 'detail' | 'ready' */
            progress(p, stageId) {
                const value = Math.max(shown, Math.min(1, isFinite(p) ? p : 0));
                shown = value;
                fill.style.transform = 'scaleX(' + value.toFixed(3) + ')';
                const whole = Math.round(value * 100);
                bar.setAttribute('aria-valuenow', String(whole));
                pct.textContent = whole + '%';
                if (stageId) {
                    const text = L('aura_drift.load.stage_' + stageId);
                    if (stage.textContent !== text) stage.textContent = text;
                }
            }
        };
    };

    /* ---- arrow-key groups ---------------------------------------------- */
    /* Roving tabindex: the pressed item takes the Tab stop, arrows move (and with
       `select` also choose) inside the group. Up and Down jump a grid row. */
    cards.roving = function (group, itemSelector, select) {
        const items = () => Array.prototype.filter.call(group.querySelectorAll(itemSelector), n => !n.disabled);
        function sync() {
            const list = items();
            const current = list.find(n => n.getAttribute('aria-pressed') === 'true' || n.getAttribute('aria-selected') === 'true') || list[0];
            for (const n of list) n.tabIndex = n === current ? 0 : -1;
        }
        group.addEventListener('keydown', event => {
            const list = items();
            const at = list.indexOf(document.activeElement);
            if (at < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
            let cols = 1;
            if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
                const template = getComputedStyle(group).gridTemplateColumns;
                cols = template && template !== 'none' ? template.split(' ').length : 1;
            }
            let next = -1;
            switch (event.key) {
            case 'ArrowRight': next = at + 1; break;
            case 'ArrowLeft': next = at - 1; break;
            case 'ArrowDown': next = at + cols; break;
            case 'ArrowUp': next = at - cols; break;
            case 'Home': next = 0; break;
            case 'End': next = list.length - 1; break;
            default: return;
            }
            event.preventDefault();
            event.stopPropagation();
            if (next < 0 || next >= list.length) return;
            list[next].focus();
            if (select) list[next].click();
        });
        group.addEventListener('focusin', sync);
        return sync;
    };
})();
