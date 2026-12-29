(function () {
    'use strict';

    let host, ctx;
    let settingsListener;
    let sidebarReturnFocus = null;


    // The active theme descriptor from the registry; null when the host context predates it.
    function activeThemeInfo() {
        return typeof ctx.currentDesktopTheme === 'function' ? ctx.currentDesktopTheme() : null;
    }

    function settingsSections() {
        return window.AuraDesktopSettingsCatalog.sections(ctx);
    }

    function screensaverThumb(id) {
        const src = '/img/screensaver/' + id + '-thumb.webp';
        return window.AuraLazyAssets && typeof window.AuraLazyAssets.versionedURL === 'function' ? window.AuraLazyAssets.versionedURL(src) : src;
    }

    function renderScreensaverThemes(item) {
        const { esc, t, settingValue } = ctx;
        const active = settingValue('screensaver.theme') || 'abyss';
        const mosaic = ['abyss', 'event_horizon', 'aurora', 'stardust'];
        return `<article class="vd-setting-row vd-setting-row-stack">
            <div>
                <div class="vd-setting-label">${esc(t('desktop.settings_screensaver_theme'))}</div>
                <div class="vd-setting-help">${esc(t('desktop.settings_screensaver_theme_desc'))}</div>
            </div>
            <div class="vd-screensaver-grid">${(item.themes || []).map(theme => `<div class="vd-screensaver-card${active === theme.id ? ' active' : ''}" data-screensaver-theme="${esc(theme.id)}" tabindex="0" role="button" aria-pressed="${active === theme.id ? 'true' : 'false'}">
                <div class="vd-screensaver-thumb${theme.id === 'random' ? ' is-mosaic' : ''}" data-thumb="${esc(theme.id)}">${theme.id === 'random'
                    ? mosaic.map(id => `<img src="${esc(screensaverThumb(id))}" alt="" loading="lazy" decoding="async">`).join('')
                    : `<img src="${esc(screensaverThumb(theme.id))}" alt="" loading="lazy" decoding="async">`}</div>
                <div class="vd-screensaver-title">${esc(t(theme.label))}</div>
                <div class="vd-screensaver-desc">${esc(t(theme.desc))}</div>
                <button type="button" class="vd-button vd-screensaver-preview" data-screensaver-preview="${esc(theme.id)}">${esc(t('desktop.settings_screensaver_preview'))}</button>
            </div>`).join('')}</div>
        </article>`;
    }

    function themeThumb(theme) {
        const src = theme.thumb || '/img/themes/' + theme.id + '.svg';
        return window.AuraLazyAssets && typeof window.AuraLazyAssets.versionedURL === 'function' ? window.AuraLazyAssets.versionedURL(src) : src;
    }

    // The card of the stored theme is active; an id the registry does not know shows as Standard,
    // exactly like the shell does.
    function activeThemeId(themes) {
        const stored = ctx.settingValue('appearance.theme') || 'standard';
        return themes.some(theme => theme.id === stored) ? stored : 'standard';
    }

    // A native disclosure keeps long preset lists out of the way of the individual controls.
    function presetGallery(kind, label, description, selected, grid) {
        const { esc, t } = ctx;
        return `<article class="vd-setting-row vd-setting-row-stack vd-preset-gallery">
            <details data-gallery="${kind}" open>
                <summary><span class="vd-setting-label">${esc(t(label))}</span>
                    <span class="vd-preset-current">${esc(selected)}</span></summary>
                <div class="vd-setting-help">${esc(t(description))}</div>
                ${grid}
            </details>
        </article>`;
    }

    function previewButton(kind, id, label) {
        const { esc, t } = ctx;
        const name = t('desktop.settings_sound_preview_category', { name: label });
        const attr = kind === 'category' ? 'data-sound-category-preview' : 'data-sound-preview';
        return `<button type="button" class="vd-audition vd-sound-${kind}-preview" ${attr}="${esc(id)}"
                aria-label="${esc(name)}" title="${esc(name)}" data-label="${esc(name)}">
            <svg class="vd-audition-icon" viewBox="0 0 20 20" fill="currentColor" aria-hidden="true">
                <path d="M5 4a1 1 0 0 1 1.53-.85l10 6a1 1 0 0 1 0 1.7l-10 6A1 1 0 0 1 5 16Z"/>
                <rect x="4" y="4" width="12" height="12" rx="2"/>
            </svg>
            <span class="vd-audition-label">${esc(t('desktop.settings_sound_preview'))}</span>
            <svg class="vd-audition-wave" aria-hidden="true" viewBox="0 0 108 24" preserveAspectRatio="none">
                <path stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect width="1" height="24" fill="currentColor"/>
            </svg>
        </button>`;
    }

    function renderDesktopThemes(item) {
        const { esc, t } = ctx;
        const themes = typeof ctx.desktopThemes === 'function' ? ctx.desktopThemes() : [];
        if (!themes.length) return '';
        const active = activeThemeId(themes);
        const cards = themes.map(theme => {
            const selected = active === theme.id;
            const src = soundArtworkURL('/img/themes/previews/' + theme.id + '.webp');
            return `<div class="vd-preset${selected ? ' active' : ''}">
                <button type="button" class="vd-theme-card${selected ? ' active' : ''}" data-desktop-theme="${esc(theme.id)}" aria-pressed="${selected}">
                    <span class="vd-theme-thumb"><img src="${esc(src)}" data-fallback="${esc(themeThumb(theme))}" alt="" loading="lazy" decoding="async"></span>
                    <span class="vd-theme-title">${esc(t(theme.labelKey))}</span>
                    <span class="vd-theme-desc">${esc(t(theme.descKey))}</span>
                </button>
                ${previewButton('preset', theme.soundTheme, t(theme.labelKey))}
            </div>`;
        }).join('');
        return presetGallery('appearance', item.label, item.desc, t(themes.find(theme => theme.id === active).labelKey),
            `<div class="vd-theme-grid" role="group" aria-label="${esc(t('desktop.settings_theme_picker_label'))}">${cards}</div>`);
    }

    function renderSoundThemes(item) {
        const { esc, t, settingValue } = ctx;
        const active = settingValue('sound.theme') || 'desktop';
        const cards = item.themes.map(theme => `<article class="vd-sound-theme-card${active === theme.id ? ' active' : ''}">
            <button type="button" class="vd-sound-theme-select" data-sound-theme="${esc(theme.id)}" aria-pressed="${active === theme.id}">
                ${soundThemeArtwork(theme)}
                <span class="vd-sound-theme-title">${esc(t(theme.label))}</span>
                <span class="vd-sound-theme-desc">${esc(t(theme.desc))}</span>
            </button>
            ${previewButton('theme', theme.id, t(theme.label))}
        </article>`).join('');
        const selected = item.themes.find(theme => theme.id === active) || item.themes[0];
        return presetGallery('sound', item.label, item.desc, t(selected.label),
            `<div class="vd-sound-theme-grid" role="group" aria-label="${esc(t(item.label))}">${cards}</div>`);
    }

    function render(hostEl, renderCtx) {
        ctx = renderCtx || {};
        host = hostEl;
        if (!host) return;
        const category = String((renderCtx && renderCtx.category) || host.dataset.activeSettings || 'appearance');
        host.dataset.activeSettings = category;
        if (settingsListener) window.removeEventListener('aurago:desktop-settings', settingsListener);
        settingsListener = event => {
            if (!host?.isConnected) return;
            const keys = event.detail?.keys;
            if (keys?.length === 1 && keys[0] === 'sound.volume') {
                const range = host.querySelector('[data-setting-key="sound.volume"]');
                if (range && !range.matches(':active')) {
                    range.value = ctx.settingValue('sound.volume');
                    host.querySelector('[data-volume-label="sound.volume"]').textContent = Math.round(range.value * 100) + '%';
                }
                return;
            }
            renderSettingsShell();
        };
        window.addEventListener('aurago:desktop-settings', settingsListener);
        renderSettingsShell();
        if (ctx.settingKey) {
            const row = Array.from(host.querySelectorAll('[data-setting-row]')).find(item => item.dataset.settingRow === ctx.settingKey);
            if (row) { row.scrollIntoView({ block: 'nearest' }); row.querySelector('input, select, button, [tabindex]')?.focus({ preventScroll: true }); }
        }
    }

    function dispose(windowId) {
        stopAudition();
        if (settingsListener) window.removeEventListener('aurago:desktop-settings', settingsListener);
        settingsListener = null;
        sidebarReturnFocus = null;
        if (typeof host?._settingsSidebarMediaCleanup === 'function') {
            host._settingsSidebarMediaCleanup();
            host._settingsSidebarMediaCleanup = null;
        }
        if (host) host.innerHTML = '';
        host = null;
        ctx = null;
    }

    function renderSettingsShell() {
        stopAudition();
        const closed = host.querySelector('details[data-gallery]:not([open])')?.dataset.gallery;
        const focusKey = host.contains(document.activeElement) ? document.activeElement.dataset.settingKey : '';
        const pane = host.querySelector('.vd-settings-pane');
        const paneScroll = pane ? pane.scrollTop : 0;
        const sidebarEl = host.querySelector('.vd-settings-sidebar');
        const sidebarScroll = sidebarEl ? sidebarEl.scrollTop : 0;
        if (typeof host._settingsSidebarMediaCleanup === 'function') {
            host._settingsSidebarMediaCleanup();
            host._settingsSidebarMediaCleanup = null;
        }
        const searchEl = host.querySelector('.vd-settings-search-input');
        const searchValue = searchEl ? searchEl.value : '';
        const sidebarWasOpen = sidebarEl && sidebarEl.classList.contains('open');
        const sections = settingsSections();
        const active = sections.find(section => section.id === host.dataset.activeSettings) || sections[0];
        const { esc, t, iconMarkup } = ctx;
        host.innerHTML = `<div class="vd-settings-app">
            <button type="button" class="vd-settings-hamburger" data-toggle-sidebar aria-label="${esc(t('desktop.app_settings'))}" aria-expanded="false">
                ${iconMarkup('menu-symbolic', 'M', 'vd-settings-hamburger-icon', 20)}
            </button>
            <aside class="vd-settings-sidebar" aria-label="${esc(t('desktop.app_settings'))}">
                <div class="vd-settings-sidebar-header">
                    <div class="vd-settings-sidebar-title">${esc(t('desktop.app_settings'))}</div>
                </div>
                <div class="vd-settings-search">
                    <input type="search" class="vd-settings-search-input" placeholder="${esc(t('desktop.settings_search_placeholder'))}" autocomplete="off" spellcheck="false" inputmode="search" enterkeyhint="search" autocapitalize="off">
                    <div class="vd-settings-search-meta">
                        <div class="vd-settings-search-scope"><span>${esc(t('desktop.settings_search_scope'))}:</span> <strong data-settings-search-section>${esc(t(active.title))}</strong></div>
                        <div class="vd-settings-search-results" data-settings-search-results role="status" aria-live="polite" hidden>
                            <span data-settings-search-count></span>
                            <span data-settings-search-no-results hidden>${esc(t('desktop.settings_search_no_results'))}</span>
                            <button type="button" class="vd-button vd-settings-search-reset" data-settings-search-reset hidden>${esc(t('desktop.settings_search_reset'))}</button>
                        </div>
                    </div>
                </div>
                <nav class="vd-settings-nav-list">
                    ${sections.map(section => `<button type="button" class="vd-settings-nav ${section.id === active.id ? 'active' : ''}" data-section="${esc(section.id)}">
                        <span class="vd-settings-nav-icon">${iconMarkup(section.icon, section.fallback || section.icon, 'vd-settings-nav-icon', 20)}</span>
                        <span class="vd-settings-nav-text">
                            <span class="vd-settings-nav-title">${esc(t(section.title))}</span>
                            <span class="vd-settings-nav-desc">${esc(t(section.desc))}</span>
                        </span>
                    </button>`).join('')}
                </nav>
            </aside>
            <div class="vd-settings-backdrop" data-toggle-sidebar></div>
            <section class="vd-settings-pane">
                <div class="vd-settings-pane-head">
                    <div class="vd-settings-pane-icon">${iconMarkup(active.icon, active.fallback || active.icon, 'vd-settings-pane-papirus-icon', 28)}</div>
                    <div>
                        <div class="vd-settings-pane-title">${esc(t(active.title))}</div>
                        <div class="vd-settings-pane-desc">${esc(t(active.desc))}</div>
                    </div>
                </div>
                <div class="vd-settings-list">${active.items.map(item => `<div data-setting-row="${esc(item.key || '')}">${renderSettingItem(item)}</div>`).join('')}</div>
            </section>
        </div>`;
        if (closed) host.querySelector('details[data-gallery="' + closed + '"]')?.removeAttribute('open');
        if (sidebarWasOpen) {
            host.querySelector('.vd-settings-sidebar')?.classList.add('open');
            host.querySelector('.vd-settings-backdrop')?.classList.add('visible');
        }
        wireNav(sections);
        wireSettings();
        wireSearch();
        wireSidebarToggle();
        if (ctx.desktopReadonly()) {
            host.querySelectorAll('[data-setting-key], [data-settings-action]:not([data-settings-action="workspaces"]), [data-default-extension], [data-default-reset], [data-default-add], [data-default-new], [data-default-choice], [data-sound-theme], [data-desktop-theme], [data-screensaver-theme]').forEach(control => {
                control.disabled = true;
                control.setAttribute('aria-disabled', 'true');
                control.tabIndex = -1;
            });
        }
        if (focusKey) Array.from(host.querySelectorAll('[data-setting-key]')).find(control => control.dataset.settingKey === focusKey)?.focus({ preventScroll: true });
        const nextPane = host.querySelector('.vd-settings-pane');
        if (nextPane) nextPane.scrollTop = paneScroll;
        const nextSidebar = host.querySelector('.vd-settings-sidebar');
        if (nextSidebar) nextSidebar.scrollTop = sidebarScroll;
        if (searchValue) {
            const nextSearch = host.querySelector('.vd-settings-search-input');
            if (nextSearch) {
                nextSearch.value = searchValue;
                nextSearch.dispatchEvent(new Event('input'));
            }
        }
    }

    function wireNav(sections) {
        host.querySelectorAll('[data-section]').forEach(btn => {
            btn.addEventListener('click', () => {
                const sidebarWasOpen = host.querySelector('.vd-settings-sidebar')?.classList.contains('open');
                const sectionId = btn.dataset.section;
                host.dataset.activeSettings = btn.dataset.section;
                host.querySelector('.vd-settings-pane').scrollTop = 0;
                closeSidebar(false);
                renderSettingsShell();
                const focusTarget = sidebarWasOpen
                    ? host.querySelector('.vd-settings-hamburger')
                    : Array.from(host.querySelectorAll('[data-section]')).find(item => item.dataset.section === sectionId);
                focusTarget?.focus({ preventScroll: true });
            });
        });
    }

    function wireSettings() {
        wireDefaultApps();
        const owner = host, environment = ctx;
        owner.querySelectorAll('[data-settings-action]').forEach(button => button.addEventListener('click', async () => {
            if (button.dataset.settingsAction === 'workspaces') {
                window.AuraDesktopWorkspaceManager?.open();
                return;
            }
            if (environment.desktopReadonly()) return;
            button.disabled = true;
            button.setAttribute('aria-busy', 'true');
            try {
                if (button.dataset.settingsAction === 'wallpaper-choose') await environment.chooseDesktopWallpaper();
                else await environment.saveDesktopWallpaper(environment.currentDesktopTheme()?.wallpaper || 'groupshoot');
            } finally {
                if (host === owner && owner.isConnected) {
                    renderSettingsShell();
                    owner.querySelector(`[data-settings-action="${button.dataset.settingsAction}"]`)?.focus({ preventScroll: true });
                }
            }
        }));
        host.querySelectorAll('[data-setting-key]').forEach(control => {
            control.addEventListener('change', async event => {
                const key = event.currentTarget.dataset.settingKey;
                const value = event.currentTarget.type === 'checkbox' ? String(event.currentTarget.checked) : event.currentTarget.value;
                if (key === 'appearance.wallpaper' && typeof ctx.saveDesktopWallpaper === 'function') {
                    await ctx.saveDesktopWallpaper(value);
                    if (host && host.isConnected) renderSettingsShell();
                    return;
                }
                await saveDesktopSetting(key, value);
            });
            if (control.type === 'range') {
                control.addEventListener('input', event => {
                    const value = parseFloat(event.currentTarget.value);
                    const pct = host.querySelector(`[data-volume-label="${event.currentTarget.dataset.settingKey}"]`);
                    if (pct) pct.textContent = Math.round(value * 100) + '%';
                    if (typeof ctx.setDesktopSoundVolume === 'function') ctx.setDesktopSoundVolume(value);
                });
            }
        });
        host.querySelectorAll('[data-sound-theme]').forEach(card => {
            const owner = host;
            const choose = async () => {
                if (card.disabled || owner.dataset.soundSaving === 'true') return;
                const focused = document.activeElement === card;
                owner.dataset.soundSaving = 'true';
                card.setAttribute('aria-busy', 'true');
                try { await saveDesktopSetting('sound.theme', card.dataset.soundTheme); }
                finally {
                    delete owner.dataset.soundSaving;
                    card.removeAttribute('aria-busy');
                    if (focused && owner.isConnected) owner.querySelector('[data-sound-theme][aria-pressed="true"]')?.focus({ preventScroll: true });
                }
            };
            card.addEventListener('click', async event => {
                if (event.target.closest('[data-sound-preview]')) return;
                await choose();
            });
            card.addEventListener('keydown', event => {
                if (event.target !== card || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                choose();
            });
        });
        host.querySelectorAll('[data-screensaver-theme]').forEach(card => {
            const choose = () => saveDesktopSetting('screensaver.theme', card.dataset.screensaverTheme);
            card.addEventListener('click', event => {
                if (event.target.closest('[data-screensaver-preview]')) return;
                choose();
            });
            card.addEventListener('keydown', event => {
                if (event.target !== card || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                choose();
            });
        });
        host.querySelectorAll('[data-screensaver-preview]').forEach(btn => {
            btn.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                if (typeof ctx.previewDesktopScreensaver === 'function') ctx.previewDesktopScreensaver(btn.dataset.screensaverPreview);
            });
        });
        wireDesktopThemes();
        wireAuditions();
    }

    let auditionButton = null, auditionSequence = 0;

    function clearAudition() {
        const button = auditionButton;
        if (!button) return;
        auditionButton = null;
        delete button.dataset.audition;
        button.setAttribute('aria-label', button.dataset.label);
        button.title = button.dataset.label;
        button.querySelector('path[stroke]').removeAttribute('d');
    }

    function stopAudition() {
        if (!auditionButton) return;
        clearAudition();
        window.DesktopSounds?.stopPreview?.();
    }

    async function audition(button) {
        const replay = button === auditionButton;
        stopAudition();
        if (replay) return;
        const sounds = window.DesktopSounds;
        const environment = ctx;
        const sequence = ++auditionSequence;
        auditionButton = button;
        button.dataset.audition = 'loading';
        button.title = environment.t('desktop.settings_sound_preview_stop');
        button.setAttribute('aria-label', button.title);
        const onCue = ({ peaks, duration }) => {
            if (sequence !== auditionSequence || auditionButton !== button || !button.isConnected) return;
            const wave = button.querySelector('.vd-audition-wave');
            wave.querySelector('path').setAttribute('d', peaks.map((value, i) => {
                const h = Math.round(1 + 9 * value);
                return 'M' + (i * 3 + 1.5) + ' ' + (12 - h) + 'v' + (2 * h);
            }).join(''));
            button.dataset.audition = 'playing';
            wave.style.setProperty('--vd-cue-length', duration + 's');
            const cursor = wave.lastElementChild;
            if (cursor) cursor.replaceWith(cursor.cloneNode());
        };
        try {
            if (button.dataset.soundCategoryPreview) {
                await sounds.previewCategory(button.dataset.soundCategoryPreview, environment.settingValue('sound.theme') || 'desktop', onCue);
            } else {
                await sounds.preview(button.dataset.soundPreview, onCue);
            }
        } catch (err) {
            if (button === auditionButton && sequence === auditionSequence) environment.showDesktopNotification({
                title: environment.t('desktop.notification'), message: environment.t('desktop.settings_sound_preview_failed')
            });
        } finally {
            if (button === auditionButton && sequence === auditionSequence) clearAudition();
        }
    }

    function wireAuditions() {
        host.querySelectorAll('.vd-audition').forEach(button => {
            button.addEventListener('click', () => audition(button));
        });
        host.querySelectorAll('[data-gallery]').forEach(details => {
            details.addEventListener('toggle', () => {
                if (!details.open && details.contains(auditionButton)) stopAudition();
            });
            const grid = details.querySelector('[role="group"]');
            grid.addEventListener('keydown', event => {
                if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
                const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
                if (!keys.includes(event.key)) return;
                const selector = event.target.closest('.vd-audition') ? '.vd-audition' : '[aria-pressed]';
                const buttons = [...grid.querySelectorAll(selector)].filter(el => !el.disabled && el.getClientRects().length);
                const index = buttons.indexOf(event.target.closest(selector));
                if (index < 0) return;
                event.preventDefault();
                const columns = getComputedStyle(grid).gridTemplateColumns.split(' ').length;
                const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -columns, ArrowDown: columns,
                    Home: -index, End: buttons.length - 1 - index };
                buttons[index + step[event.key]]?.focus();
            });
        });
        host.querySelector('.vd-settings-pane').addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !auditionButton) return;
            event.preventDefault();
            event.stopPropagation();
            stopAudition();
        });
    }

    // Click, Enter and Space pick a theme card. A pick is ignored while the previous one is still being
    // saved, and focus returns to the active card afterwards because the re-render replaces every node.
    function wireDesktopThemes() {
        const owner = host;
        owner.querySelectorAll('img[data-fallback]').forEach(image => {
            image.addEventListener('error', () => { image.src = image.dataset.fallback; }, { once: true });
        });
        owner.querySelectorAll('[data-desktop-theme]').forEach(card => {
            const choose = async () => {
                const id = card.dataset.desktopTheme;
                if (!id || card.disabled || owner.dataset.themeSaving === 'true') return;
                const focused = document.activeElement;
                const hadFocus = !!focused && owner.contains(focused) && !!focused.closest('[data-desktop-theme]');
                owner.dataset.themeSaving = 'true';
                card.setAttribute('aria-busy', 'true');
                try {
                    await saveDesktopSetting('appearance.theme', id);
                } finally {
                    delete owner.dataset.themeSaving;
                    card.removeAttribute('aria-busy');
                    if (hadFocus) focusActiveThemeCard(owner);
                }
            };
            card.addEventListener('click', choose);
            card.addEventListener('keydown', event => {
                if (event.target !== card || (event.key !== 'Enter' && event.key !== ' ')) return;
                event.preventDefault();
                choose();
            });
        });
    }

    function focusActiveThemeCard(owner) {
        if (host !== owner || !owner.isConnected) return;
        const card = owner.querySelector('[data-desktop-theme][aria-pressed="true"]');
        if (card) card.focus({ preventScroll: true });
    }

    function wireSearch() {
        const searchInput = host.querySelector('.vd-settings-search-input');
        if (!searchInput) return;
        const { t } = ctx;
        const searchResults = host.querySelector('[data-settings-search-results]');
        const searchCount = host.querySelector('[data-settings-search-count]');
        const noResults = host.querySelector('[data-settings-search-no-results]');
        const resetSearch = host.querySelector('[data-settings-search-reset]');
        searchInput.addEventListener('input', () => {
            const query = searchInput.value.trim().toLowerCase();
            const allItems = host.querySelectorAll('.vd-setting-row');
            allItems.forEach(row => {
                const label = row.querySelector('.vd-setting-label');
                const help = row.querySelector('.vd-setting-help');
                const text = ((label ? label.textContent : '') + ' ' + (help ? help.textContent : '')).toLowerCase();
                const matches = text.includes(query);
                const gallery = row.querySelector('[data-gallery]');
                if (gallery) {
                    const cards = [...gallery.querySelectorAll('.vd-preset, .vd-sound-theme-card')];
                    for (const card of cards) {
                        card.hidden = !matches && !card.querySelector('[aria-pressed]').textContent.toLowerCase().includes(query);
                    }
                    row.hidden = cards.every(card => card.hidden);
                    if (query && !row.hidden) gallery.open = true;
                    if (gallery.contains(auditionButton) && auditionButton.closest('[hidden]')) stopAudition();
                } else row.hidden = !matches;
            });
            const matched = Array.from(allItems).filter(row => !row.hidden).length;
            searchCount.textContent = matched + ' ' + t('desktop.settings_search_count');
            noResults.hidden = !query || matched > 0;
            resetSearch.hidden = !query;
            searchResults.hidden = !query;
        });
        resetSearch.addEventListener('click', () => {
            searchInput.value = '';
            searchInput.dispatchEvent(new Event('input', { bubbles: true }));
            searchInput.focus({ preventScroll: true });
        });
    }

    function wireSidebarToggle() {
        const sidebar = host.querySelector('.vd-settings-sidebar');
        const backdrop = host.querySelector('.vd-settings-backdrop');
        if (!sidebar) return;
        const toggle = host.querySelector('.vd-settings-hamburger');
        const app = host.querySelector('.vd-settings-app');
        if (toggle) {
            toggle.setAttribute('aria-expanded', String(sidebar.classList.contains('open')));
            toggle.addEventListener('click', () => {
                if (sidebar.classList.contains('open')) {
                    closeSidebar(false);
                    return;
                }
                sidebarReturnFocus = toggle;
                sidebar.classList.add('open');
                if (backdrop) backdrop.classList.add('visible');
                toggle.setAttribute('aria-expanded', 'true');
                const firstVisibleSection = Array.from(sidebar.querySelectorAll('[data-section]')).find(section => {
                    const style = window.getComputedStyle(section);
                    return !section.disabled && !section.closest('[hidden], [inert], [aria-hidden="true"]')
                        && section.tabIndex >= 0 && style.display !== 'none' && style.visibility === 'visible'
                        && section.getClientRects().length > 0;
                });
                firstVisibleSection?.focus({ preventScroll: true });
            });
        }
        if (backdrop) {
            backdrop.addEventListener('click', e => {
                if (e.target === backdrop) closeSidebar();
            });
        }
        app?.addEventListener('keydown', event => {
            if (event.key !== 'Escape' || !sidebar.classList.contains('open')) return;
            event.preventDefault();
            event.stopPropagation();
            closeSidebar();
        });
        const mobileSidebar = window.matchMedia('(max-width: 767px)');
        const syncSidebarViewport = () => {
            if (mobileSidebar.matches) {
                if (!sidebar.classList.contains('open') && sidebar.contains(document.activeElement)) toggle?.focus({ preventScroll: true });
                return;
            }
            if (sidebar.classList.contains('open')) {
                sidebar.classList.remove('open');
                backdrop?.classList.remove('visible');
                toggle?.setAttribute('aria-expanded', 'false');
            }
        };
        mobileSidebar.addEventListener('change', syncSidebarViewport);
        host._settingsSidebarMediaCleanup = () => mobileSidebar.removeEventListener('change', syncSidebarViewport);
    }

    function closeSidebar(restoreFocus = true) {
        const sidebar = host.querySelector('.vd-settings-sidebar');
        const backdrop = host.querySelector('.vd-settings-backdrop');
        if (sidebar) sidebar.classList.remove('open');
        if (backdrop) backdrop.classList.remove('visible');
        const toggle = host.querySelector('.vd-settings-hamburger');
        toggle?.setAttribute('aria-expanded', 'false');
        const target = sidebarReturnFocus?.isConnected && host.contains(sidebarReturnFocus) ? sidebarReturnFocus : toggle;
        sidebarReturnFocus = null;
        if (restoreFocus) target?.focus({ preventScroll: true });
    }

    function renderSettingItem(item) {
        const { esc, t, settingBool, settingValue } = ctx;
        if (item.type === 'default_apps') return renderDefaultApps();
        if (item.type === 'workspaces' || item.type === 'custom_wallpaper') {
            const custom = item.type === 'custom_wallpaper';
            const path = custom ? window.AuraDesktopCustomWallpaper?.path(ctx.wallpaperForActiveSpace()) || '' : '';
            return `<article class="vd-setting-row vd-setting-row-stack"><div><div class="vd-setting-label">${esc(t(item.label))}</div>
                <div class="vd-setting-help">${esc(t(item.desc))}</div>${path ? `<div class="vd-setting-help vd-wallpaper-path">${esc(path)}</div>` : ''}</div>
                <div class="vd-setting-actions"><button type="button" class="vd-button" data-settings-action="${custom ? 'wallpaper-choose' : 'workspaces'}">${esc(t(item.label))}</button>
                ${custom && path ? `<button type="button" class="vd-button" data-settings-action="wallpaper-remove">${esc(t('desktop.wallpaper_remove'))}</button>` : ''}</div></article>`;
        }
        if (item.type === 'cursor_preview') {
            return `<article class="vd-setting-row vd-setting-row-stack"><div class="vd-setting-help">${esc(t('desktop.settings_cursor_preview'))}</div><img class="vd-cursor-preview" src="${esc(soundArtworkURL('/img/cursors/' + item.theme + '/preview.svg'))}" alt="" width="288" height="88"></article>`;
        }
        if (item.type === 'info') {
            return `<article class="vd-setting-row readonly">
                <div><div class="vd-setting-label">${esc(t(item.label))}</div></div>
                <div class="vd-setting-value">${esc(item.value)}</div>
            </article>`;
        }
        if (item.type === 'sound_theme') return renderSoundThemes(item);
        if (item.type === 'screensaver_theme') {
            return renderScreensaverThemes(item);
        }
        if (item.type === 'desktop_theme') {
            return renderDesktopThemes(item);
        }
        if (item.type === 'range') {
            const currentValue = parseFloat(settingValue(item.key) || '0.6');
            const safe = isFinite(currentValue) ? Math.min(item.max, Math.max(item.min, currentValue)) : 0.6;
            return `<article class="vd-setting-row">
                <div>
                    <div class="vd-setting-label">${esc(t(item.label))}</div>
                    <div class="vd-setting-help">${esc(t(item.desc))}</div>
                </div>
                <div class="vd-setting-range-wrap">
                    <input type="range" class="vd-setting-range" aria-label="${esc(t(item.label))}" data-setting-key="${esc(item.key)}" min="${item.min}" max="${item.max}" step="${item.step}" value="${safe}">
                    <span class="vd-setting-range-value" data-volume-label="${esc(item.key)}">${Math.round(safe * 100)}%</span>
                </div>
            </article>`;
        }
        const currentValue = item.key === 'appearance.wallpaper' && typeof ctx.wallpaperForActiveSpace === 'function'
            ? ctx.wallpaperForActiveSpace()
            : settingValue(item.key);
        const toggle = `<label class="vd-switch"><input type="checkbox" data-setting-key="${esc(item.key)}" aria-label="${esc(t(item.label))}" ${settingBool(item.key) ? 'checked' : ''}><span></span></label>`;
        const control = item.type === 'toggle'
            ? (item.previewCategory
                ? `<div class="vd-setting-actions vd-sound-category-actions">${previewButton('category', item.previewCategory, t(item.label))}${toggle}</div>`
                : toggle)
            : `<select class="vd-setting-select" data-setting-key="${esc(item.key)}">${item.key === 'appearance.wallpaper' && window.AuraDesktopCustomWallpaper?.isCustom(currentValue) ? `<option value="${esc(currentValue)}" selected>${esc(window.AuraDesktopCustomWallpaper.path(currentValue))}</option>` : ''}${item.options.map(option => {
                const normalized = normalizeSettingOption(option);
                return `<option value="${esc(normalized.value)}" ${currentValue === normalized.value ? 'selected' : ''}>${esc(normalized.label)}</option>`;
            }).join('')}</select>`;
        return `<article class="vd-setting-row">
            <div>
                <div class="vd-setting-label">${esc(t(item.label))}</div>
                <div class="vd-setting-help">${esc(t(item.desc))}</div>
            </div>
            ${control}
        </article>`;
    }

    function normalizeSettingOption(option) {
        if (Array.isArray(option)) {
            return { value: String(option[0] || ''), label: ctx.t(option[1]) };
        }
        const value = String((option && option.value) || '');
        const label = option && option.labelKey ? ctx.t(option.labelKey) : String((option && option.label) || value);
        return { value, label };
    }

    function renderDefaultApps() {
        const { esc, t } = ctx;
        const rows = window.AuraDesktopFileAssociations.list(ctx.settingValue('files.default_apps'), ctx.allApps(), extension =>
            ctx.desktopAssociationCandidates({ name: 'file.' + extension, path: 'Shared/file.' + extension, type: 'file' }));
        return `<article class="vd-setting-row vd-setting-row-stack">
            <div><div class="vd-setting-label">${esc(t('desktop.settings_default_apps'))}</div><div class="vd-setting-help">${esc(t('desktop.settings_default_apps_desc'))}</div></div>
            ${rows.length ? rows.map(row => `<div class="vd-default-app-row"><label>.${esc(row.extension)} <select data-default-extension="${esc(row.extension)}" aria-label=".${esc(row.extension)}">
                ${!row.candidates.some(app => app.appId === row.appId) ? `<option value="${esc(row.appId)}" selected disabled>${esc(row.app?.name || row.appId)} (${esc(t('desktop.default_apps_unavailable'))})</option>` : ''}
                ${row.candidates.map(app => `<option value="${esc(app.appId)}" ${app.appId === row.appId ? 'selected' : ''}>${esc(app.label)}</option>`).join('')}</select></label>
                <button type="button" class="vd-button" data-default-reset="${esc(row.extension)}">${esc(t('desktop.default_apps_reset'))}</button></div>`).join('') : `<p>${esc(t('desktop.default_apps_empty'))}</p>`}
            <div class="vd-default-app-row"><label>${esc(t('desktop.default_apps_extension'))}<input data-default-new type="text" maxlength="32" placeholder="pdf" autocapitalize="off" spellcheck="false"></label>
            <select data-default-choice aria-label="${esc(t('desktop.settings_default_apps'))}" disabled></select>
            <button type="button" class="vd-button" data-default-add disabled>${esc(t('desktop.default_apps_add'))}</button></div>
        </article>`;
    }

    function wireDefaultApps() {
        const save = async (extension, appId) => {
            const owner = host, environment = ctx;
            const windowEl = owner.closest('.vd-window');
            const focused = owner.contains(document.activeElement);
            try { await environment.setDefaultAppForExtension(extension, appId); }
            catch (err) { environment.showDesktopNotification({ title: environment.t('desktop.notification'), message: err.message }); }
            if (host !== owner || !owner.isConnected) return;
            renderSettingsShell();
            if (focused && (!windowEl || environment.state.activeWindowId === windowEl.id)) {
                const normalized = extension.toLowerCase().replace(/^\./, '');
                const control = Array.from(owner.querySelectorAll('[data-default-extension]')).find(item => item.dataset.defaultExtension === normalized);
                (control || owner.querySelector('[data-default-new]'))?.focus({ preventScroll: true });
            }
        };
        host.querySelectorAll('[data-default-extension]').forEach(select => select.addEventListener('change', () => save(select.dataset.defaultExtension, select.value)));
        host.querySelectorAll('[data-default-reset]').forEach(button => button.addEventListener('click', () => save(button.dataset.defaultReset, '')));
        const input = host.querySelector('[data-default-new]');
        if (!input) return;
        const select = host.querySelector('[data-default-choice]');
        const add = host.querySelector('[data-default-add]');
        input.addEventListener('input', () => {
            const extension = input.value.trim().toLowerCase().replace(/^\./, '');
            const candidates = /^[a-z0-9][a-z0-9_+.-]{0,31}$/.test(extension) ? ctx.desktopAssociationCandidates({ name: 'file.' + extension, path: 'Shared/file.' + extension, type: 'file' }) : [];
            select.innerHTML = candidates.map(app => `<option value="${ctx.esc(app.appId)}">${ctx.esc(app.label)}</option>`).join('');
            select.disabled = add.disabled = !candidates.length || ctx.desktopReadonly();
        });
        add.addEventListener('click', () => save(input.value.trim(), select.value));
    }

    function soundArtworkURL(path) {
        return window.AuraLazyAssets ? window.AuraLazyAssets.versionedURL(path) : path;
    }

    function soundThemeArtwork(theme) {
        const current = activeThemeInfo();
        const art = theme.id === 'desktop' ? current?.soundTheme || 'crystal' : theme.art || theme.id;
        return `<img class="vd-sound-theme-art" src="${ctx.esc(soundArtworkURL('/img/themes/sounds/' + art + '.svg'))}" alt="" width="288" height="88" loading="lazy">`;
    }

    async function saveDesktopSetting(key, value) {
        const owner = host, environment = ctx, pane = owner.querySelector('.vd-settings-pane');
        if (environment.desktopReadonly()) return false;
        try {
            await environment.saveDesktopPreference(key, value);
            if (key !== 'sound.volume' && host === owner && owner.isConnected && pane === owner.querySelector('.vd-settings-pane')) renderSettingsShell();
            return true;
        } catch (err) {
            if (key === 'sound.volume') environment.setDesktopSoundVolume?.(Number(environment.settingValue(key)));
            environment.showDesktopNotification({ title: environment.t('desktop.notification'), message: err.message });
            if (host === owner && owner.isConnected) renderSettingsShell();
            return false;
        }
    }

    window.SettingsApp = { render, dispose };
}());
