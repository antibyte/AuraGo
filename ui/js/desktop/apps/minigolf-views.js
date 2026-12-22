import { createHud, formatPower } from './minigolf-hud.js';
import { createMenus, percentText } from './minigolf-menus.js';
import { createScorecard } from './minigolf-scorecard.js';
import { createTrophy } from './minigolf-trophy.js';
import { createCoach } from './minigolf-tutorial.js';

export const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

// Inline 24 px line icons; .mg-icon strokes them with currentColor.
const ICONS = {
    scorecard: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
    settings: '<path d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12"/><circle cx="16" cy="6" r="2"/><circle cx="10" cy="12" r="2"/><circle cx="18" cy="18" r="2"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.9.7c0 1.7-2.4 2.1-2.4 3.8M12 17.2v.1"/>',
    pause: '<path d="M9 5v14M15 5v14"/>', play: '<path d="M7 5l12 7-12 7z"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>',
    ball: '<circle cx="12" cy="12" r="8"/><path d="M9 10h.01M12 8h.01M15 10h.01M10.5 13h.01M13.5 13h.01"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    map: '<path d="M3 6l6-2 6 2 6-2v14l-6 2-6-2-6 2z"/><path d="M9 4v14M15 6v14"/>',
    back: '<path d="M15 5l-7 7 7 7"/>', check: '<path d="M5 12.5l4.5 4.5L19 7"/>',
    star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z"/>',
    ship: '<path d="M4 16h16l-2 4H6z"/><path d="M12 3v13M12 4l6 9h-6M12 6l-5 7h5"/>',
    temple: '<path d="M3 20h18M5 20v-3h14v3M7 17v-3h10v3M9 14v-3h6v3M11 11V8h2v3"/>',
    moon: '<path d="M15 4a8 8 0 1 0 5 13A7 7 0 0 1 15 4z"/><circle cx="18" cy="7" r="1.5"/>',
    volcano: '<path d="M4 20l5.5-11h5L20 20z"/><path d="M10.5 9c.4 2 .9 3.2 1.5 4.5.6-1.3 1.1-2.5 1.5-4.5"/><path d="M12 6c-1.2-.3-1.7-1.3-1-2.2M14.6 6.2c.9-.6 1-1.7.3-2.5"/>',
    frost: '<path d="M12 3v18M4.5 7.5l15 9M19.5 7.5l-15 9"/><path d="M9.5 4.5L12 7l2.5-2.5M9.5 19.5L12 17l2.5 2.5"/>',
    mars: '<circle cx="12" cy="13" r="7.5"/><path d="M9 11.5h.01M14.5 15h.01M13.5 9.5h.01"/><circle cx="18.5" cy="5.5" r="1.5"/>',
    keyboard: '<rect x="3" y="6" width="18" height="12" rx="2"/><path d="M7 10h.01M11 10h.01M15 10h.01M7 14h10"/>',
    touch: '<path d="M9 11V5a2 2 0 0 1 4 0v6M13 10a2 2 0 0 1 4 0v4a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-3-4a1.6 1.6 0 0 1 2.4-2L9 15"/>',
    trophy: '<path d="M8 4h8v5a4 4 0 0 1-8 0zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M8 20h8"/>',
    sound: '<path d="M4 10v4h4l5 4V6L8 10z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    display: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8M12 17v4"/>',
    home: '<path d="M4 11l8-7 8 7"/><path d="M6 10v10h12V10"/>',
    flag: '<path d="M6 21V4M6 4h11l-2 4 2 4H6"/>', chevron: '<path d="M9 5l7 7-7 7"/>',
    alert: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17v.1"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.1"/>',
    arrow: '<path d="M4 12h15M13 6l6 6-6 6"/>',
    replay: '<path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v5h5"/>',
    weather: '<path d="M7 15a4 4 0 0 1 .6-7.96A5.5 5.5 0 0 1 18.2 8.2 3.4 3.4 0 0 1 17.5 15z"/><path d="M9 18l-1 2.5M13 18l-1 2.5M17 18l-1 2.5"/>'
};
export const icon = name => `<svg class="mg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ICONS.star}</svg>`;

export function createView(host, tr, { assetURL = path => path, onFocusLost } = {}) {
    const serial = createView.serial = (createView.serial || 0) + 1;
    const root = document.createElement('div'); root.className = 'mg-app';
    root.dataset.world = 'neutral'; root.dataset.panel = 'loading'; root.dataset.reduced = 'false';
    const topButton = (action, iconName, key) => `<button class="mg-top-button" data-action="${action}" aria-label="${esc(tr(key))}" title="${esc(tr(key))}">${icon(iconName)}<span class="mg-label">${esc(tr(key))}</span></button>`;
    root.innerHTML = `<header class="mg-topbar">
            <div class="mg-brand"><img src="${esc(host.dataset.golfIcon)}" alt="" width="32" height="32"><strong class="mg-brand-name">AuraGolf</strong></div>
            <div class="mg-progress"><span class="mg-progress-label" data-progress-label>${esc(tr('subtitle'))}</span><ol class="mg-progress-track" data-progress-track aria-hidden="true"></ol></div>
            <nav class="mg-topbar-actions">${topButton('menu', 'home', 'menu')}${topButton('scorecard', 'scorecard', 'scorecard')}${topButton('settings', 'settings', 'settings')}${topButton('help', 'help', 'help_short')}${topButton('pause', 'pause', 'pause')}</nav>
        </header>
        <div class="mg-stage">
            <div class="mg-canvas"></div><div class="mg-hud" data-hud></div><div class="mg-coach" data-coach hidden></div>
            <div class="mg-loading" data-loading hidden><span class="mg-spinner" aria-hidden="true"></span><span>${esc(tr('loading'))}</span></div>
            <div class="mg-overlay" hidden></div><div class="mg-bottom"><p class="mg-hint" data-hint hidden></p><div class="mg-toasts" data-toasts aria-hidden="true"></div></div>
            <div class="mg-announcer" data-announcer role="status" aria-live="polite"></div>
        </div>
        <footer class="mg-controls">
            <div class="mg-power"><label for="mg-power-${serial}"><span>${esc(tr('power'))}</span><output data-power-value></output></label><input id="mg-power-${serial}" data-power type="range" min="2" max="100" value="35"></div>
            <button class="mg-primary" data-action="shoot">${icon('play')}<span class="mg-label">${esc(tr('shoot'))}</span></button>
            <button data-action="focus" aria-label="${esc(tr('focus'))}" title="${esc(tr('focus'))}">${icon('ball')}<span class="mg-label">${esc(tr('focus'))}</span></button>
            <button data-action="camera" aria-pressed="false" aria-label="${esc(tr('camera'))}" title="${esc(tr('camera'))}">${icon('camera')}<span class="mg-label">${esc(tr('camera'))}</span></button>
        </footer>`;
    host.replaceChildren(root);
    const $ = selector => root.querySelector(selector);
    const panel = $('.mg-overlay'), loadingEl = $('[data-loading]'), slider = $('[data-power]'), powerOut = $('[data-power-value]');
    const progressLabel = $('[data-progress-label]'), progressTrack = $('[data-progress-track]'), cameraButton = $('[data-action="camera"]');
    const hud = createHud({ hud: $('[data-hud]'), toasts: $('[data-toasts]'), announcer: $('[data-announcer]'), hint: $('[data-hint]') }, { tr, esc, icon });
    const coach = createCoach($('[data-coach]'), { tr, esc, onFocusLost: () => onFocusLost?.() });
    const menus = createMenus({ showPanel, panel, tr, esc, icon, assetURL, logo: host.dataset.golfIcon });
    let restoreFocus = null, lastLabel = null, courseList = [];
    const trophy = createTrophy({ assetURL });

    // Fill level of a custom range slider as 0..1 for the track gradient.
    const rangeValue = input => { const min = Number(input.min || 0), max = Number(input.max || 100); return max > min ? Math.min(1, Math.max(0, (Number(input.value) - min) / (max - min))) : 0; };
    const syncRange = input => input.style.setProperty('--mg-value', String(rangeValue(input)));
    const onRangeInput = event => {
        const input = event.target;
        if (!(input instanceof HTMLInputElement) || input.type !== 'range') return;
        syncRange(input);
        const out = input.closest('.mg-field')?.querySelector('output');
        if (out && !input.matches('[data-power]')) out.textContent = percentText(Number(input.value) / 100);
    };
    root.addEventListener('input', onRangeInput);

    function showPanel(html, label, focus) {
        const wasHidden = panel.hidden, fresh = wasHidden || label !== lastLabel;
        if (wasHidden) restoreFocus = document.activeElement;
        lastLabel = label;
        trophy.release();
        panel.innerHTML = `<section class="mg-panel${fresh ? ' mg-panel-in' : ''}" role="dialog" aria-label="${esc(tr(label))}">${html}</section>`;
        panel.classList.toggle('mg-overlay-in', wasHidden);
        panel.hidden = false;
        panel.querySelectorAll('input[type="range"]').forEach(syncRange);
        // A focus selector may name a panel control or a top bar button.
        const target = focus && (panel.querySelector(focus) || root.querySelector(focus));
        (target && !target.disabled ? target : panel.querySelector('button:not(:disabled),input:not(:disabled),select:not(:disabled)'))?.focus({ preventScroll: true });
    }
    const worldOf = id => courseList.find(course => course.id === id)?.world || '';
    function progress(round) {
        if (!round) { progressLabel.textContent = tr('subtitle'); progressTrack.replaceChildren(); return; }
        const total = round.courseIds.length;
        progressLabel.textContent = tr('hole_progress').replace('{hole}', Math.min(round.holeIndex + 1, total)).replace('{total}', total);
        progressTrack.innerHTML = round.courseIds.map((_, index) => `<li data-state="${index < round.holeIndex ? 'done' : index === round.holeIndex ? 'current' : 'open'}"${worldOf(round.courseIds[index]) ? ` data-world="${esc(worldOf(round.courseIds[index]))}"` : ''}></li>`).join('');
    }
    function topbar(kind, hasRound) {
        const locked = kind === 'loading' || kind === 'error', idle = locked || kind === 'menu' || !hasRound;
        for (const [action, off] of [['menu', idle], ['scorecard', idle], ['pause', idle], ['settings', locked], ['help', locked]]) $(`.mg-topbar [data-action="${action}"]`).disabled = off;
    }
    // Tab stays on the open panel and the top bar.
    function trap(event) {
        if (event.key !== 'Tab' || panel.hidden) return;
        const controls = [...root.querySelectorAll('.mg-topbar button, .mg-overlay :is(button,input,select,textarea,summary,a[href])')].filter(el => !el.disabled && el.getClientRects().length);
        if (!controls.length) return;
        const first = controls[0], last = controls.at(-1);
        if (!controls.includes(document.activeElement)) { first.focus(); event.preventDefault(); }
        else if (event.shiftKey && document.activeElement === first) { last.focus(); event.preventDefault(); }
        else if (!event.shiftKey && document.activeElement === last) { first.focus(); event.preventDefault(); }
    }
    root.addEventListener('keydown', trap);
    const reducedMotion = () => root.dataset.reduced === 'true' || !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    return Object.assign({
        root, canvasHost: $('.mg-canvas'), panel, hud, coach, showPanel, progress, topbar,
        setCourses(courses) { courseList = Array.isArray(courses) ? courses : []; },
        close() { trophy.release(); panel.hidden = true; panel.replaceChildren(); if (restoreFocus?.isConnected && !restoreFocus.disabled) restoreFocus.focus({ preventScroll: true }); restoreFocus = null; },
        update(round, course, busy) {
            if (!round || !course) return;
            root.dataset.world = course.world || 'neutral'; root.dataset.course = course.id; root.dataset.turn = round.turnIndex; root.dataset.playing = String(busy);
            hud.update(round, course, busy); progress(round);
        },
        setCamera(pressed) {
            const text = tr(pressed ? 'aiming' : 'camera');
            cameraButton.setAttribute('aria-pressed', String(pressed)); cameraButton.setAttribute('aria-label', text); cameraButton.title = text;
            cameraButton.querySelector('.mg-label').textContent = text;
        },
        setReduced(on) { root.dataset.reduced = String(!!on); trophy.setReduced(reducedMotion()); },
        loading(on) { loadingEl.hidden = !on; },
        power(strength, meters, lang) {
            const formatted = formatPower(strength, meters, lang);
            slider.value = Math.round(strength * 100); syncRange(slider); slider.setAttribute('aria-valuetext', formatted.text);
            powerOut.textContent = formatted.text;
            hud.power(strength, formatted);
        },
        track(value) { const el = $('[data-track]'); if (el) el.textContent = value?.title || '♪'; },
        dispose() { trophy.release(); root.removeEventListener('keydown', trap); root.removeEventListener('input', onRangeInput); menus.disposeMenus(); hud.dispose(); coach.dispose(); this.disposeScorecard(); root.remove(); }
    }, menus, createScorecard({ showPanel, tr, esc, icon, panel, trophy, reduced: reducedMotion }));
}
