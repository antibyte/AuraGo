/* Runenpfad workshop and hero dialog: hero cards plus the upgrade shop. DOM built with createElement/textContent only. */
(function (root) {
    'use strict';

    // stat bars: [key, label key, value of the hero stats, scale]
    const STAT_BARS = [
        ['hp', 'runenpfad.hero.stat_hp', 'maxHp', 7],
        ['speed', 'runenpfad.hero.stat_speed', 'speed', 320],
        ['jump', 'runenpfad.hero.stat_jump', 'jumpVel', 650],
        ['power', 'runenpfad.hero.stat_power', 'damage', 4]
    ];

    // deps: t, fill, el, setButton, pips, cue, Levels, Sim, profile(), setProfile(p), sim(), lockReason() -> '' | text,
    // heroArmed() -> id, flushStory(), onChanged(), onChooseHero(id), onOpen() before and onOpened() after showModal, audio().
    function create(deps) {
        const t = deps.t;
        const el = deps.el;
        const dialog = el('dialog', 'rp-dialog rp-shop-dialog');
        const head = el('div', 'rp-dialog-head');
        const title = el('h2');
        const closeBtn = el('button', 'rp-btn');
        closeBtn.type = 'button';
        head.append(title, closeBtn);
        const coins = el('p');
        const heroGrid = el('div', 'rp-hero-grid');
        const shopGrid = el('div', 'rp-shop-grid');
        let disposedPortraits = false;
        dialog.append(head, coins, heroGrid, shopGrid);

        function paintCopy() {
            title.textContent = t('runenpfad.shop_title');
            deps.setButton(closeBtn, t('runenpfad.close'), 'Esc');
        }

        function buy(track) {
            deps.flushStory();
            const Sim = deps.Sim;
            const res = Sim.buyUpgrade(deps.profile(), track.id);
            if (!res.ok) return;
            deps.setProfile(res.profile);
            const profile = res.profile;
            const audio = deps.audio ? deps.audio() : null;
            if (audio && typeof audio.play === 'function') audio.play('ui_buy'); else if (audio && audio.isEnabled()) audio.playUiClick();
            const sim = deps.sim();
            if (sim && sim.state === 'playing') {
                const ex = Sim.exportProfile(profile); // merge: keep the story state the sim already holds
                sim.profile.coins = ex.coins;
                sim.profile.upgrades = ex.upgrades;
                sim.stats = (Sim.heroStatsFor || Sim.heroStats)(sim.heroId, profile, sim.stage);
                sim.player.maxHp = sim.stats.maxHp + (sim.mealHp ? 1 : 0); // the stew heart survives the rebuild
                sim.player.hp = Math.min(sim.player.maxHp, sim.player.hp + 1);
                sim.player.potions = Math.max(sim.player.potions, sim.stats.potions);
            }
            deps.onChanged();
            render();
            const again = shopGrid.querySelector('[data-rp-buy-track="' + track.id + '"]:not(:disabled)') || closeBtn;
            again.focus({ preventScroll: true });
        }

        // 96x96 portrait from the painted atlas (portrait-heroes); the hero name stands in while the sheet loads.
        function portraitOf(heroId, def) {
            const A = root.RunenpfadArt;
            const atlas = A && typeof A.current === 'function' ? A.current() : null;
            const clip = 'portrait-heroes.' + heroId;
            const box = el('div', 'rp-hero-portrait');
            box.setAttribute('aria-hidden', 'true');
            function paint() {
                if (!atlas || !A.has(atlas, clip)) return false;
                const canvas = el('canvas', 'rp-hero-portrait-canvas');
                canvas.width = 96;
                canvas.height = 96;
                const cx = canvas.getContext('2d');
                if (!cx) return false;
                A.draw(cx, atlas, clip, 0, 48, 96, { height: 96, pixel: true });
                box.replaceChildren(canvas);
                box.classList.add('is-ready');
                return true;
            }
            if (!paint()) {
                box.textContent = t(def.nameKey);
                if (atlas && typeof A.loadSheet === 'function') A.loadSheet(atlas, 'portrait-heroes').then(function (ok) { if (ok && !disposedPortraits && box.isConnected) paint(); });
            }
            return box;
        }

        function statBars(heroId, def, profile) {
            const Sim = deps.Sim;
            const stats = (Sim.heroStats ? Sim.heroStats(heroId, profile) : null) || def;
            const list = el('div', 'rp-hero-stats');
            STAT_BARS.forEach(function (spec) {
                const raw = Number(stats[spec[2]] !== undefined ? stats[spec[2]] : def[spec[2]]) || 0;
                const row = el('div', 'rp-stat');
                const bar = el('span', 'rp-stat-bar');
                bar.style.setProperty('--rp-stat', String(Math.max(0.04, Math.min(1, raw / spec[3]))));
                bar.append(el('i'));
                row.append(el('span', 'rp-stat-label', t(spec[1])), bar);
                row.setAttribute('role', 'img');
                row.setAttribute('aria-label', t(spec[1]) + ' ' + (Math.round(raw * 10) / 10));
                list.append(row);
            });
            return list;
        }

        function render() {
            const Levels = deps.Levels;
            const profile = deps.profile();
            coins.textContent = t('runenpfad.hud_coins') + ': ' + profile.coins + ' · ' + t('runenpfad.hud_stars') + ': ' + deps.Sim.totalStars(profile);
            heroGrid.replaceChildren();
            Object.keys(Levels.HERO_DEFS).forEach(function (heroId) {
                const def = Levels.HERO_DEFS[heroId];
                const chosen = profile.hero === heroId;
                const card = el('div', 'rp-hero-card' + (chosen ? ' is-selected' : ''));
                card.dataset.rpHero = heroId;
                card.append(portraitOf(heroId, def));
                card.append(el('div', 'rp-shop-title', t(def.nameKey)));
                card.append(el('p', 'rp-shop-desc', t(def.descKey)));
                card.append(statBars(heroId, def, profile));
                const special = t('runenpfad.hero.special_' + heroId);
                if (special !== 'runenpfad.hero.special_' + heroId) card.append(el('p', 'rp-hero-special', special));
                const locked = deps.lockReason();
                const pick = el('button', chosen ? 'rp-btn-primary' : 'rp-btn', t(chosen ? 'runenpfad.hero_selected' : deps.heroArmed() === heroId ? 'runenpfad.hero_switch_confirm' : 'runenpfad.hero_choose'));
                pick.type = 'button';
                pick.dataset.rpPickHero = heroId;
                pick.disabled = !!locked;
                if (chosen) pick.title = t('runenpfad.hero_selected');
                if (locked) {
                    pick.title = locked;
                    pick.setAttribute('aria-describedby', 'rp-hero-reason-' + heroId);
                }
                if (chosen) pick.setAttribute('aria-current', 'true');
                pick.addEventListener('click', function () {
                    deps.cue('ui_select');
                    deps.onChooseHero(heroId);
                    render();
                    const again = heroGrid.querySelector('[data-rp-pick-hero="' + heroId + '"]');
                    if (again) again.focus({ preventScroll: true });
                });
                card.append(pick);
                if (locked) {
                    const reason = el('p', 'rp-hero-reason', locked);
                    reason.id = 'rp-hero-reason-' + heroId;
                    card.append(reason);
                }
                heroGrid.append(card);
            });

            shopGrid.replaceChildren();
            Levels.UPGRADE_DEFS.forEach(function (track) {
                const lvl = profile.upgrades[track.id] || 1;
                const cost = deps.Sim.upgradeCost(track.id, lvl, profile);
                const item = el('div', 'rp-shop-item');
                const itemHead = el('div', 'rp-shop-title', t(track.nameKey));
                itemHead.title = deps.fill('runenpfad.shop_level', { level: lvl, max: track.maxLevel });
                itemHead.append(deps.pips(lvl, track.maxLevel));
                item.append(itemHead, el('p', 'rp-shop-desc', t(track.descKey)));
                const buyBtn = el('button', 'rp-btn-gold', cost === null ? t('runenpfad.shop_max') : deps.fill('runenpfad.shop_buy', { cost: cost }));
                buyBtn.type = 'button';
                buyBtn.dataset.rpBuyTrack = track.id;
                buyBtn.disabled = cost === null || profile.coins < cost;
                buyBtn.addEventListener('click', function () { buy(track); });
                item.append(buyBtn);
                shopGrid.append(item);
            });
        }

        function open() {
            deps.flushStory();
            render();
            if (deps.onOpen) deps.onOpen();
            dialog.showModal();
            if (deps.onOpened) deps.onOpened();
        }

        function close() { if (dialog.open) dialog.close(); }
        function dispose() { disposedPortraits = true; }
        function isOpen() { return !!dialog.open; }

        return { dialog: dialog, closeBtn: closeBtn, paintCopy: paintCopy, open: open, close: close, render: render, isOpen: isOpen, dispose: dispose };
    }

    root.RunenpfadShopUi = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
