import { colorValue, fillText, formatToPar, powerHex } from './minigolf-shared.js';
import { createMinimap } from './minigolf-minimap.js';

const formatters = new Map();
function numberFormat(lang, options) {
    const key = (lang || '') + JSON.stringify(options);
    if (!formatters.has(key)) {
        let format;
        try { format = new Intl.NumberFormat(lang || undefined, options); } catch (_) { format = new Intl.NumberFormat('en', options); }
        formatters.set(key, format);
    }
    return formatters.get(key);
}

// "54 %" and "≈ 11 m" in the page language; distance parts joined by no-break spaces.
export function formatPower(strength, meters, lang) {
    const percent = numberFormat(lang, { style: 'percent', maximumFractionDigits: 0 }).format(Math.round(Math.max(0, Math.min(1, strength)) * 100) / 100);
    let distance = '';
    if (Number.isFinite(meters) && meters >= 0) {
        const rounded = meters < 1 ? Math.round(meters * 10) / 10 : meters < 10 ? Math.round(meters * 2) / 2 : Math.round(meters);
        distance = '≈\xa0' + numberFormat(lang, { maximumFractionDigits: 1 }).format(rounded) + '\xa0m';
    }
    return { percent, distance, text: distance ? percent + ' · ' + distance : percent };
}

// "3,4 m" / "12 m": one decimal below 10 m, none above; unit joined by a no-break space.
export function formatDistance(meters, lang) {
    const value = Math.max(0, Number(meters) || 0);
    return numberFormat(lang, value < 10 ? { minimumFractionDigits: 1, maximumFractionDigits: 1 } : { maximumFractionDigits: 0 }).format(value) + '\xa0m';
}

// Top-left of the meter: 56 px right and 64 px above the ball, mirrored at the
// stage edges and clamped; bottom centre when the ball is not visible.
export function placeMeter(ball, width, height, size) {
    const half = size / 2;
    if (!ball?.visible) return { x: Math.round(width / 2 - half), y: Math.round(height - size - 12) };
    let cx = ball.x + 56, cy = ball.y - 64;
    if (cx + half > width) cx = ball.x - 56;
    if (cy - half < 0) cy = ball.y + 64;
    cx = Math.max(half, Math.min(width - half, cx)); cy = Math.max(half, Math.min(height - half, cy));
    return { x: Math.round(cx - half), y: Math.round(cy - half) };
}

// Edge pointer to the cup. `direction` is the unit screen direction from the stage centre ({ x: right, y: down });
// the pointer sits where that ray meets the stage box, `inset` px from the edge, and turns to the same angle.
// `zones` are the HUD panels in the corners ({ left: [right, bottom], right: [left, bottom] } in stage pixels): a
// pointer inside one slides along a top or bottom edge out of it, or drops below the panels from a side edge.
export function placePointer(direction, width, height, size, inset = 24, zones = null) {
    const half = size / 2, cx = width / 2, cy = height / 2, dx = Number(direction?.x) || 0, dy = Number(direction?.y) || 0;
    const reachX = (cx - inset) / Math.max(1e-6, Math.abs(dx)), reachY = (cy - inset) / Math.max(1e-6, Math.abs(dy));
    const reach = Math.max(0, Math.min(reachX, reachY)), sideEdge = reachX <= reachY;
    let x = cx + dx * reach, y = cy + dy * reach;
    if (zones) {
        const { left, right } = zones;
        const inLeft = !!left && x - half < left[0] && y - half < left[1], inRight = !!right && x + half > right[0] && y - half < right[1];
        if (inLeft || inRight) {
            const freeFrom = left ? left[0] + half + 6 : inset, freeTo = right ? right[0] - half - 6 : width - inset;
            if (!sideEdge && freeFrom <= freeTo) x = Math.max(freeFrom, Math.min(freeTo, x));
            else y = Math.max(left ? left[1] : 0, right ? right[1] : 0) + half + 6;
        }
    }
    return { x: Math.round(x - half), y: Math.round(y - half), angle: Math.atan2(dy, dx) };
}

// key: [kind, seconds] (spec 4.5)
export const TOASTS = Object.freeze({ sunk: ['success', 3], new_best: ['success', 6], water: ['warning', 3.5], out: ['warning', 3.5], limit: ['warning', 5], near_miss: ['info', 2.2], stuck: ['info', 4], limit_warning: ['warning', 3.5], limit_last: ['warning', 3.5], tutorial_camera: ['info', 3], quality_changed: ['info', 4], audio_error: ['warning', 6], storage_error: ['warning', 8], progress_reset: ['info', 8] });
const MAX_TOASTS = 3;
const MAX_TICK_MS = 120;
const POINTER_SIZE = 44;

// Heads-up display over the 3D stage. Every countdown follows the frame clock that
// the game feeds to tick(), so banners and toasts pause with the window.
export function createHud(elements, { tr, esc, icon }) {
    const { hud, toasts, announcer, hint } = elements;
    hud.innerHTML = `<div class="mg-plaque" data-plaque><span class="mg-plaque-world" data-plaque-world></span><strong class="mg-plaque-hole" data-plaque-hole></strong><span class="mg-plaque-name" data-plaque-name></span><span class="mg-plaque-meta" data-plaque-meta hidden></span><span class="mg-plaque-weather" data-plaque-weather hidden></span></div>
        <ol class="mg-chips" data-chips aria-label="${esc(tr('players'))}"></ol>
        <div class="mg-map" data-map></div>
        <div class="mg-banner" data-banner hidden><strong data-banner-title></strong><span data-banner-lines></span></div>
        <div class="mg-meter" data-meter hidden aria-hidden="true"><svg viewBox="0 0 96 96"><circle class="mg-meter-track" cx="48" cy="48" r="40"/><circle class="mg-meter-ticks" cx="48" cy="48" r="33" pathLength="100" transform="rotate(-90 48 48)"/><circle class="mg-meter-arc" data-meter-arc cx="48" cy="48" r="40" pathLength="100" stroke-dasharray="0 100" transform="rotate(-90 48 48)"/></svg><strong class="mg-meter-percent" data-meter-percent></strong><span class="mg-meter-distance" data-meter-distance></span></div>
        <div class="mg-cup-pointer" data-cup-pointer hidden aria-hidden="true">${icon('arrow')}</div>`;
    const $ = selector => hud.querySelector(selector);
    const plaque = { world: $('[data-plaque-world]'), hole: $('[data-plaque-hole]'), name: $('[data-plaque-name]'), meta: $('[data-plaque-meta]'), weather: $('[data-plaque-weather]') };
    const mapElement = $('[data-map]');
    mapElement.innerHTML = `<button class="mg-map-toggle" data-action="map" aria-pressed="true" aria-label="${esc(tr('map'))}" title="${esc(tr('map'))}">${icon('map')}</button><div class="mg-map-frame" role="img" aria-label="${esc(tr('hole_map'))}"><canvas class="mg-map-lane"></canvas><canvas class="mg-map-live"></canvas></div>`;
    const map = createMinimap(mapElement);
    const chips = $('[data-chips]'), banner = $('[data-banner]'), bannerTitle = $('[data-banner-title]'), bannerLines = $('[data-banner-lines]');
    const meter = $('[data-meter]'), arc = $('[data-meter-arc]'), percent = $('[data-meter-percent]'), distance = $('[data-meter-distance]'), pointer = $('[data-cup-pointer]');
    let clock = 0, bannerLeft = 0, bannerCount = 0, bannerText = null, hintText = '', meterAt = '', pointerAt = '';
    const live = []; // { key, el, left }

    function announce(text) { announcer.textContent = text; }
    // The HUD panels in the top corners as [inner x, bottom y] in stage pixels: plaque and map on the left, the chips on the right.
    function hudZones() {
        const base = hud.getBoundingClientRect();
        const box = selector => { const rect = hud.querySelector(selector).getBoundingClientRect(); return rect.width ? [rect.left - base.left, rect.right - base.left, rect.bottom - base.top] : null; };
        const left = [box('.mg-plaque'), box('.mg-map')].filter(Boolean), right = box('.mg-chips');
        return { left: left.length ? [Math.max(...left.map(rect => rect[1])), Math.max(...left.map(rect => rect[2]))] : null, right: right ? [right[0], right[2]] : null };
    }
    function dismiss(entry) { entry.el.remove(); const index = live.indexOf(entry); if (index >= 0) live.splice(index, 1); }
    function onToastClick(event) { const entry = live.find(item => item.el === event.target.closest('.mg-toast')); if (entry) dismiss(entry); }
    toasts.addEventListener('click', onToastClick);

    // Stroke counts seen at the last update() of this course; a changed count bumps the chip score once.
    let strokeCourse = null, strokeMemory = [];
    function chip(round, course, player, index, bump, shown) {
        const single = round.players.length === 1, active = index === round.turnIndex && !player.done;
        const score = player.done ? icon('check') + esc(formatToPar(player.strokes - course.par, tr('par'))) : String(shown);
        return `<li class="mg-chip" data-player="${index}"${active ? ' data-active' : ''}${player.done ? ` data-done title="${esc(tr('chip_done'))}"` : ''} style="--mg-player:${colorValue(player.color)}"><i class="mg-dot"></i><span class="mg-chip-name">${esc(single ? tr('strokes') : player.name)}</span><b class="mg-chip-score${bump ? ' mg-bump' : ''}">${score}</b>${active && !single ? `<span class="mg-chip-turn">${esc(tr('chip_active'))}</span>` : ''}</li>`;
    }

    return {
        map,
        update(round, course, busy) {
            plaque.world.textContent = tr(course.world);
            plaque.hole.textContent = tr('hole_par').replace('{hole}', course.number).replace('{par}', course.par);
            plaque.name.textContent = tr('course_' + course.number);
            const sameCourse = strokeCourse === course.id;
            // While a putt rolls the active chip already shows the stroke being played.
            const shown = round.players.map((player, index) => player.strokes + (busy && index === round.turnIndex && !player.done ? 1 : 0));
            chips.innerHTML = round.players.map((player, index) => chip(round, course, player, index, sameCourse && index in strokeMemory && strokeMemory[index] !== shown[index], shown[index])).join('');
            strokeCourse = course.id; strokeMemory = shown;
        },
        // info: { distance: metres or null, best: strokes or null, weather: line of text or '' }; text is written only when it changes.
        plaqueInfo({ distance, best, weather = '' } = {}, lang = document.documentElement.lang) {
            const parts = [];
            if (Number.isFinite(distance)) parts.push(fillText(tr('to_cup'), { distance: formatDistance(distance, lang) }));
            if (Number.isFinite(best)) parts.push(fillText(tr('best_value'), { n: best }));
            const text = parts.join(' · ');
            if (plaque.meta.textContent !== text) plaque.meta.textContent = text;
            plaque.meta.hidden = !text;
            if (plaque.weather.textContent !== weather) plaque.weather.textContent = weather;
            plaque.weather.hidden = !weather;
        },
        // formatted: result of formatPower(); the arc follows the 3D ring colours.
        power(strength, formatted) {
            percent.textContent = formatted.percent;
            distance.textContent = formatted.distance;
            distance.hidden = !formatted.distance;
            arc.setAttribute('stroke-dasharray', Math.round(strength * 1000) / 10 + ' 100');
            arc.setAttribute('stroke', powerHex(strength));
        },
        // position: result of scene.screenPosition(), or null to hide.
        meter(position, cancelled = false) {
            if (!position) { if (!meter.hidden) meter.hidden = true; delete meter.dataset.cancel; return; }
            if (meter.hidden) meter.hidden = false;
            if (cancelled) meter.dataset.cancel = 'true'; else delete meter.dataset.cancel;
            const at = placeMeter(position, hud.clientWidth, hud.clientHeight, meter.offsetWidth || 96);
            const next = `translate(${at.x}px, ${at.y}px)`;
            if (next !== meterAt) { meterAt = next; meter.style.transform = next; }
        },
        // direction: result of scene.offscreenDirection() while the cup is outside the stage, or null to hide.
        cupPointer(direction) {
            if (!direction) { if (!pointer.hidden) pointer.hidden = true; return; }
            if (pointer.hidden) pointer.hidden = false;
            const at = placePointer(direction, hud.clientWidth, hud.clientHeight, POINTER_SIZE, 24, hudZones());
            const next = `translate(${at.x}px, ${at.y}px) rotate(${at.angle.toFixed(3)}rad)`;
            if (next !== pointerAt) { pointerAt = next; pointer.style.transform = next; }
        },
        banner(title, lines, color, seconds, grade = '') {
            const extra = (lines || []).filter(Boolean);
            banner.style.setProperty('--mg-player', color);
            if (grade) banner.dataset.grade = grade; else delete banner.dataset.grade;
            bannerTitle.innerHTML = (grade === 'ace' ? `<span class="mg-banner-icon">${icon('star')}</span>` : '') + `<span>${esc(title)}</span>`;
            bannerLines.innerHTML = extra.map(text => `<span>${esc(text)}</span>`).join('');
            banner.hidden = false;
            banner.classList.remove('mg-banner-in');
            void banner.offsetWidth;
            banner.classList.add('mg-banner-in');
            bannerCount++; bannerText = [title, ...extra].join(' · '); bannerLeft = seconds * 1000;
            announce(bannerText);
        },
        toast(key, values) {
            const [kind, seconds] = TOASTS[key] || ['info', 4], text = values ? fillText(tr(key), values) : tr(key);
            const known = live.find(item => item.key === key);
            if (known) dismiss(known);
            const el = document.createElement('div');
            el.className = 'mg-toast'; el.dataset.toast = key; el.dataset.kind = kind;
            el.innerHTML = icon(kind === 'success' ? 'check' : kind === 'warning' ? 'alert' : 'info') + `<span>${esc(text)}</span>`;
            toasts.append(el);
            live.push({ key, el, left: seconds * 1000 });
            while (live.length > MAX_TOASTS) dismiss(live[0]);
            announce(text);
        },
        // Drops every toast at once, e.g. when the main menu opens over a finished round.
        clearToasts() { for (const entry of live.slice()) dismiss(entry); },
        hint(text) {
            if (text === hintText) return;
            hintText = text; hint.textContent = text; hint.hidden = !text;
        },
        announce,
        // now: the requestAnimationFrame timestamp of frame().
        tick(now) {
            const dt = clock ? Math.max(0, Math.min(MAX_TICK_MS, now - clock)) : 0;
            clock = now;
            if (!banner.hidden && (bannerLeft -= dt) <= 0) { banner.hidden = true; banner.classList.remove('mg-banner-in'); }
            for (const entry of live.slice()) if ((entry.left -= dt) <= 0) dismiss(entry);
        },
        inspect() { return { meter: !meter.hidden, pointer: !pointer.hidden, bannerCount, banner: bannerText, toasts: live.map(item => item.key), map: map.inspect() }; },
        dispose() {
            map.dispose();
            toasts.removeEventListener('click', onToastClick);
            live.length = 0; toasts.replaceChildren(); hud.replaceChildren(); hint.textContent = ''; hint.hidden = true;
        }
    };
}
