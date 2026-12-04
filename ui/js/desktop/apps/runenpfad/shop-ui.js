/* Runenpfad workshop and hero dialog: hero cards plus the upgrade shop. DOM built with createElement/textContent only. */
(function (root) {
    'use strict';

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

        function render() {
            const Levels = deps.Levels;
            const profile = deps.profile();
            coins.textContent = t('runenpfad.hud_coins') + ': ' + profile.coins + ' · ' + t('runenpfad.hud_stars') + ': ' + deps.Sim.totalStars(profile);
            heroGrid.replaceChildren();
            ['knight', 'ranger'].forEach(function (heroId) { // WP-C switches this to every HERO_DEFS key
                const def = Levels.HERO_DEFS[heroId];
                const chosen = profile.hero === heroId;
                const card = el('div', 'rp-hero-card' + (chosen ? ' is-selected' : ''));
                card.append(el('div', 'rp-shop-title', t(def.nameKey)));
                card.append(el('p', 'rp-shop-desc', t(def.descKey)));
                const pick = el('button', chosen ? 'rp-btn-primary' : 'rp-btn', t(chosen ? 'runenpfad.hero_selected' : deps.heroArmed() === heroId ? 'runenpfad.hero_switch_confirm' : 'runenpfad.hero_choose'));
                pick.type = 'button';
                pick.dataset.rpPickHero = heroId;
                pick.disabled = !!deps.lockReason();
                if (chosen) pick.setAttribute('aria-current', 'true');
                pick.addEventListener('click', function () {
                    deps.cue('ui_select');
                    deps.onChooseHero(heroId);
                    render();
                    const again = heroGrid.querySelector('[data-rp-pick-hero="' + heroId + '"]');
                    if (again) again.focus({ preventScroll: true });
                });
                card.append(pick);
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
        function isOpen() { return !!dialog.open; }

        return { dialog: dialog, closeBtn: closeBtn, paintCopy: paintCopy, open: open, close: close, render: render, isOpen: isOpen };
    }

    root.RunenpfadShopUi = { create: create };
})(typeof window !== 'undefined' ? window : globalThis);
