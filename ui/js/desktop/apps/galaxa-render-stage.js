(function () {
    'use strict';
    const GC = window.GalaxaCore = window.GalaxaCore || {};
    GC.createRenderStage = function (ctx) {
        function label(value, x, y, size, color, align) {
            const c = ctx.c; c.textAlign = align || 'center'; c.fillStyle = color || '#e2ebf5';
            c.font = 'bold ' + size + 'px "Share Tech Mono", monospace'; c.fillText(value, x, y, ctx.W - 48);
        }
        function panel(x, y, w, h, selected) {
            const c = ctx.c; c.fillStyle = selected ? '#182c47' : '#0c1629'; c.fillRect(x, y, w, h);
            c.fillStyle = selected ? '#e1be7d' : '#32465f';
            c.fillRect(x, y, w, 2); c.fillRect(x, y + h - 2, w, 2); c.fillRect(x, y, 2, h); c.fillRect(x + w - 2, y, 2, h);
            if (selected) { c.fillRect(x + 5, y + 5, 3, 3); c.fillRect(x + w - 8, y + h - 8, 3, 3); }
        }
        function renderTitle() {
            const c = ctx.c, G = ctx.G;
            if (!ctx.settings.reducedMotion && G.titleParts && G.titleParts.length) {
                c.save();
                c.globalCompositeOperation = 'lighter';
                for (let i = 0; i < G.titleParts.length; i++) {
                    const tp = G.titleParts[i];
                    const a = Math.max(0, 1 - tp.t / tp.life) * 0.65;
                    if (a <= 0.02) continue;
                    c.globalAlpha = a;
                    c.fillStyle = tp.col || '#e1be7d';
                    c.beginPath();
                    c.arc(tp.x, tp.y, tp.r || 1.5, 0, Math.PI * 2);
                    c.fill();
                }
                c.restore();
            }
            label('GALAXA', ctx.W / 2 + 2, 99, 54, '#283e5c'); label('GALAXA', ctx.W / 2, 95, 54, '#d5e8f7');
            label('D E L U X E', ctx.W / 2, 126, 20, '#e1be7d');
            label(ctx.t('galaxa.ship_select'), ctx.W / 2, 165, 11, '#809bb6');
            const ships = Object.keys(ctx.SHIP_TYPES);
            for (let i = 0; i < ships.length; i++) {
                const x = 30 + i * 122, selected = ships[i] === ctx.settings.ship;
                panel(x, 180, 114, 122, selected);
                ctx.drawAnimation(ctx.c, 'player.' + ships[i] + '.idle', x + 57, 230, ctx.G.animTime, 72);
                label(ctx.t('galaxa.' + ships[i]), x + 57, 284, 12, selected ? '#ead2a1' : '#aec2d6');
            }
            label(ctx.t('galaxa.ship_hint'), ctx.W / 2, 324, 11, '#809bb6');
            label(ctx.t('galaxa.mode_label') + ' · ' + ctx.getModeLabel(), ctx.W / 2, 370, 14);
            panel(132, 397, 276, 49, true);
            label(ctx.t('galaxa.high_score') + '  ' + String(ctx.G.hi).padStart(8, '0'), ctx.W / 2, 486, 15, '#84afc9');
            const rows = ctx.G.hiScores.slice(0, 4);
            rows.forEach((row, i) => label((i + 1) + '  ' + row.name + '  ' + row.score + '  · ' + row.stage, ctx.W / 2, 513 + i * 19, 12, '#afbdd0'));
            label(ctx.t('galaxa.weapon_fire_hint'), ctx.W / 2, 592, 10, '#afbdd0');
            label(ctx.t('galaxa.weapon_mine_hint'), ctx.W / 2, 608, 10, '#afbdd0');
            label(ctx.t('galaxa.play_hint'), ctx.W / 2, 626, 11, '#afbdd0');
            label(ctx.t('galaxa.action_parry') + ' X  ·  ' + ctx.t('galaxa.action_super') + ' C', ctx.W / 2, 676, 11, '#e1be7d');
        }
        function renderStageIntro() {
            const plan = ctx.stagePlan();
            panel(42, 294, ctx.W - 84, 102, true);
            label(ctx.t('galaxa.stage') + ' ' + ctx.G.stage, ctx.W / 2, 325, 24, '#e1be7d');
            label(ctx.t('galaxa.sector_' + ctx.expansionSector()), ctx.W / 2, 354, 18);
            label(ctx.t('galaxa.stage_' + plan.kind), ctx.W / 2, 379, 12, '#91b4cd');
        }
        function renderPause() {
            ctx.c.fillStyle = 'rgba(5,10,23,0.85)'; ctx.c.fillRect(0, 0, ctx.W, ctx.H);
            label(ctx.t('galaxa.paused'), ctx.W / 2, 265, 28, '#e1be7d');
            label(ctx.t('galaxa.score') + ' ' + ctx.G.score, ctx.W / 2, 299, 16);
            ['resume', 'restart', 'quit'].forEach((item, i) => {
                panel(125, 329 + i * 53, 290, 42, i === ctx.G.pauseSel);
                label(ctx.t('galaxa.' + item), ctx.W / 2, 357 + i * 53, 16, i === ctx.G.pauseSel ? '#e1be7d' : '#a1b7cb');
            });
        }
        const settingKeys = { sound: 'sound', difficulty: 'difficulty', volume: 'volume', musicVolume: 'music_volume', sfxVolume: 'sfx_volume',
            reducedMotion: 'reduced_motion', ship: 'ship_select', mode: 'mode_label', crt: 'crt_effect', particles: 'particle_density',
            shake: 'shake_intensity', riskIt: 'risk_it', adaptiveMusic: 'adaptive_music', quit: 'quit' };
        function value(item) {
            const v = ctx.settings[item.key];
            if (item.type === 'toggle') return ctx.t('galaxa.' + ((item.key === 'mute' ? !v : v) ? 'on' : 'off'));
            if (item.type === 'slider') return v + '%';
            if (item.key === 'shake') return Math.round(v * 100) + '%';
            if (item.type === 'action') return '';
            if (item.key === 'mode') return ctx.getModeLabel();
            return ctx.t('galaxa.' + v);
        }
        function titleControls(menu) {
            // Keep the drawn title art. The native controls share its coordinates and scale.
            function add(action, name, x, y, width, height, keys, ship) {
                const b = document.createElement('button');
                b.type = 'button';
                b.dataset.titleAction = action;
                const label = ctx.t('galaxa.' + name);
                if (keys) {
                    b.setAttribute('aria-keyshortcuts', keys);
                    b.textContent = action === 'start' ? label + ' · Enter ↵' : keys + ' · ' + label;
                } else b.setAttribute('aria-label', label);
                if (ship) b.dataset.ship = ship;
                Object.assign(b.style, { left: x + 'px', top: y + 'px', width: width + 'px', height: height + 'px' });
                b.addEventListener('click', () => { ctx.resumeAudio(); ctx.titleAction(action, ship); });
                menu.appendChild(b);
            }
            add('start', 'insert_coin', 132, 397, 276, 49, 'Enter Space');
            add('settings', 'settings', 4, 633, 156, 31, 'S');
            add('daily', 'daily_challenge', 160, 633, 203, 31, 'D');
            add('relics', 'relics', 363, 633, 173, 31, 'R');
            Object.keys(ctx.SHIP_TYPES).forEach((ship, i) => add('ship', ship, 30 + 122 * i, 180, 114, 122, '', ship));
            add('mode', 'mode_label', 30, 350, 480, 39);
        }

        function pauseControls(menu) {
            const actions = ['resume', 'restart', 'quit'];
            const controls = actions.map((action, index) => {
                const button = document.createElement('button');
                const name = ctx.t('galaxa.' + action);
                button.type = 'button';
                button.dataset.pauseAction = action;
                button.setAttribute('aria-label', name);
                button.textContent = name;
                Object.assign(button.style, { left: '125px', top: (329 + index * 53) + 'px', width: '290px', height: '42px' });
                button.addEventListener('focus', () => { ctx.G.pauseSel = index; });
                button.addEventListener('click', () => { ctx.resumeAudio(); ctx.activatePauseSelection(index); });
                button.addEventListener('keydown', event => {
                    let next = -1;
                    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (index + 1) % controls.length;
                    else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') next = (index + controls.length - 1) % controls.length;
                    else if (event.key === 'Home') next = 0;
                    else if (event.key === 'End') next = controls.length - 1;
                    if (next >= 0) {
                        event.preventDefault(); event.stopPropagation(); controls[next].focus({ preventScroll: true });
                    } else if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault(); event.stopPropagation();
                        if (!event.repeat) button.click();
                    }
                });
                menu.appendChild(button);
                return button;
            });
            return controls;
        }

        function settingsControls(menu) {
            const heading = document.createElement('h2'), hint = document.createElement('p');
            heading.textContent = ctx.t('galaxa.settings');
            hint.textContent = ctx.t('galaxa.settings_hint') + ' · Esc ' + ctx.t('galaxa.back');
            menu.appendChild(heading);
            const controls = ctx.SETTINGS_ITEMS.map((item, index) => {
                const slider = item.type === 'slider';
                const row = document.createElement(slider ? 'label' : 'button');
                const name = ctx.t('galaxa.' + (item.action === 'quit' ? 'back' : settingKeys[item.id]));
                const amount = document.createElement('span');
                row.textContent = name;
                const control = slider ? document.createElement('input') : row;
                control.dataset.setting = item.id;
                if (slider) {
                    Object.assign(control, { type: 'range', min: item.min, max: item.max, step: item.step });
                    control.setAttribute('aria-label', name);
                    control.addEventListener('input', () => {
                        const steps = (control.valueAsNumber - ctx.settings[item.key]) / item.step;
                        GC.applySettingsInput(ctx, item, steps);
                    });
                    row.appendChild(control);
                } else {
                    control.type = 'button';
                    control.addEventListener('click', () => {
                        if (item.action === 'quit') ctx.G.st = 'TITLE';
                        else GC.applySettingsInput(ctx, item, 1);
                    });
                }
                control.addEventListener('focus', () => { ctx.G.settingsSel = index; });
                control.addEventListener('keydown', event => {
                    const key = event.key;
                    if (key === 'Escape') ctx.G.st = 'TITLE';
                    else if (key === 'ArrowUp' || key === 'ArrowDown') controls[index + (key === 'ArrowUp' ? -1 : 1)]?.focus();
                    else if (!slider && (key === 'ArrowLeft' || key === 'ArrowRight')) GC.applySettingsInput(ctx, item, key === 'ArrowLeft' ? -1 : 1);
                    else return;
                    event.preventDefault();
                    event.stopPropagation();
                });
                row.appendChild(amount);
                menu.appendChild(row);
                return control;
            });
            menu.appendChild(hint);
            return controls;
        }

        let page = '', controls, lastSelection, lastShip, lastMode;
        function syncMenu() {
            let next = '';
            if (ctx.G.st === 'PAUSED') next = 'pause';
            else if (ctx.G.st === 'SETTINGS') next = 'settings';
            else if (ctx.G.st === 'TITLE' && !ctx.overlayEl.classList.contains('active')) next = 'title';
            if (page !== next) {
                const previous = page;
                ctx.menu?.remove();
                ctx.menu = null;
                page = next;
                controls = lastSelection = lastShip = lastMode = null;
                if (!page) {
                    if (previous === 'pause' || previous === 'title') ctx.hostEl?.focus({ preventScroll: true });
                    return;
                }
                const menu = document.createElement('div');
                menu.className = 'galaxa-' + page + '-controls';
                menu.setAttribute('role', 'group');
                menu.setAttribute('aria-label', ctx.t(page === 'pause' ? 'galaxa.paused' : 'galaxa.' + page));
                ctx.menu = menu;
                if (page === 'settings') controls = settingsControls(menu);
                else if (page === 'pause') controls = pauseControls(menu);
                else titleControls(menu);
                ctx.wrapEl.appendChild(menu);
                if (page === 'pause') controls[Math.max(0, Math.min(2, ctx.G.pauseSel))]?.focus({ preventScroll: true });
                if (previous === 'settings' && page === 'title') {
                    ctx.G.tIdle = 0;
                    menu.querySelector('[data-title-action="settings"]').focus({ preventScroll: true });
                } else if (previous === 'pause' && page === 'title') {
                    menu.querySelector('[data-title-action="start"]').focus({ preventScroll: true });
                }
            }
            if (page === 'pause') {
                const selected = Math.max(0, Math.min(2, ctx.G.pauseSel));
                if (lastSelection !== selected) {
                    lastSelection = selected;
                    controls.forEach((button, index) => button.dataset.selected = String(index === selected));
                    if (document.activeElement === ctx.hostEl || ctx.menu.contains(document.activeElement)) controls[selected]?.focus({ preventScroll: true });
                }
                return;
            }
            if (page !== 'title') return;
            if (lastShip !== ctx.settings.ship) {
                lastShip = ctx.settings.ship;
                for (const b of ctx.menu.querySelectorAll('[data-ship]')) b.setAttribute('aria-pressed', String(b.dataset.ship === lastShip));
            }
            if (lastMode !== ctx.settings.mode) {
                lastMode = ctx.settings.mode;
                ctx.menu.querySelector('[data-title-action="mode"]').setAttribute('aria-label', ctx.t('galaxa.mode_label') + ' · ' + ctx.getModeLabel());
            }
        }

        function renderSettings() {
            if (lastSelection !== ctx.G.settingsSel) {
                lastSelection = ctx.G.settingsSel;
                controls[lastSelection]?.focus();
            }
            ctx.SETTINGS_ITEMS.forEach((item, i) => {
                const control = controls[i], v = ctx.settings[item.key];
                if (control.dataset.value === String(v)) return;
                control.dataset.value = String(v);
                if (item.type === 'slider') {
                    control.value = v;
                    control.nextElementSibling.textContent = value(item);
                    control.setAttribute('aria-valuetext', value(item));
                } else {
                    control.lastElementChild.textContent = value(item);
                    if (item.type === 'toggle') control.setAttribute('aria-pressed', String(item.key === 'mute' ? !v : !!v));
                }
            });
        }
        Object.assign(ctx, { renderTitle, renderStageIntro, renderPause, renderSettings, syncMenu });
    };
})();
