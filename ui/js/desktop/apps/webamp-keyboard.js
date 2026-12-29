    // Webamp renders its main window in a portal outside the AuraGo launcher.
    function bindWebampKeyboard() {
        const root = document.getElementById('webamp');
        if (!root) return;
        const labels = {
            option: 'winamp_menu', close: 'close', previous: 'audio_player_previous',
            play: 'audio_player_play', pause: 'audio_player_pause', stop: 'radio_stop',
            next: 'audio_player_next', shuffle: 'winamp_shuffle', repeat: 'winamp_repeat',
            'playlist-button': 'winamp_playlist', 'equalizer-button': 'winamp_equalizer'
        };
        const toggles = new Set(['playlist-button', 'equalizer-button', 'shuffle', 'repeat']);
        let menuButton, menu;
        const update = () => {
            const main = root.querySelector('#main-window');
            if (!main) return;
            for (const [id, key] of Object.entries(labels)) {
                const button = main.querySelector('#' + id);
                if (!button) continue;
                button.tabIndex = 0;
                button.setAttribute('role', 'button');
                button.title = t('desktop.' + key);
                button.setAttribute('aria-label', button.title);
                if (id === 'option') {
                    button.setAttribute('aria-haspopup', 'menu');
                    button.setAttribute('aria-expanded', String(!!menu?.isConnected));
                }
                if (toggles.has(id)) button.setAttribute('aria-pressed', String(button.classList.contains('selected')));
            }
            for (const [selector, key] of [['#volume input', 'audio_player_volume'], ['#balance', 'winamp_balance'], ['#position', 'audio_player_seek']]) {
                const slider = main.querySelector(selector);
                if (!slider) continue;
                slider.title = t('desktop.' + key);
                slider.setAttribute('aria-label', slider.title);
            }
        };
        update();
        const observer = new MutationObserver(changes => {
            if (menuButton && changes.some(change => change.target === document.body)) {
                if (menu && !menu.isConnected) {
                    menuButton.setAttribute('aria-expanded', 'false');
                    menuButton = menu = null;
                } else if (!menu) {
                    menu = document.querySelector('#webamp-context-menu .context-menu');
                    if (menu) focusWebampMenu(menuButton, menu);
                }
            }
            if (changes.some(change => change.type === 'attributes' ? toggles.has(change.target.id)
                : Array.from(change.addedNodes).some(node => node.nodeType === 1 && (node.closest('#main-window') || node.querySelector('#main-window'))))) update();
        });
        observer.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
        // The menu portal mounts directly on body, not inside the player.
        observer.observe(document.body, { childList: true });
        const onClick = event => {
            const option = event.target.closest('#main-window #option');
            if (option) menuButton = option;
        };
        const onKey = event => {
            if (event.altKey || event.ctrlKey || event.metaKey || event.defaultPrevented) return;
            const button = event.target.closest('#main-window [role="button"]');
            if (!button || !Object.hasOwn(labels, button.id) || !['Enter', ' '].includes(event.key)) return;
            event.preventDefault();
            event.stopPropagation();
            if (event.repeat) return;
            button.click();
        };
        root.addEventListener('click', onClick, true);
        root.addEventListener('keydown', onKey);
        return () => {
            observer.disconnect();
            root.removeEventListener('click', onClick, true);
            root.removeEventListener('keydown', onKey);
        };
    }

    function focusWebampMenu(button, menu) {
        button.setAttribute('aria-expanded', 'true');
        menu.setAttribute('role', 'menu');
        menu.setAttribute('aria-label', button.title);
        const control = item => item.querySelector(':scope > a') || item;
        const items = list => Array.from(list.querySelectorAll(':scope > li:not(.hr)'));
        for (const item of menu.querySelectorAll('li:not(.hr)')) {
            const target = control(item);
            target.tabIndex = 0;
            target.setAttribute('role', 'menuitem');
            const sub = item.querySelector(':scope > ul');
            if (!sub) continue;
            const label = item.lastChild.textContent.trim();
            item.setAttribute('aria-label', label);
            item.setAttribute('aria-haspopup', 'menu');
            item.setAttribute('aria-expanded', 'false');
            sub.setAttribute('role', 'menu');
            sub.setAttribute('aria-label', label);
            item.addEventListener('pointerenter', () => item.setAttribute('aria-expanded', 'true'));
            item.addEventListener('pointerleave', () => {
                if (!sub.contains(document.activeElement)) item.setAttribute('aria-expanded', 'false');
            });
            item.addEventListener('focusout', event => {
                if (!item.contains(event.relatedTarget)) item.setAttribute('aria-expanded', 'false');
            });
        }
        menu.addEventListener('keydown', event => {
            const item = event.target.closest('li');
            if (!item || event.altKey || event.ctrlKey || event.metaKey) return;
            const key = event.key;
            if (!['Escape', 'Enter', ' ', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
            event.preventDefault();
            event.stopPropagation();
            if (key === 'Escape') {
                button.click();
                button.focus({ preventScroll: true });
            } else if (key === 'ArrowLeft') {
                const parent = item.parentElement.closest('li.parent');
                if (parent) {
                    parent.focus();
                    parent.setAttribute('aria-expanded', 'false');
                }
            } else if (['Enter', ' ', 'ArrowRight'].includes(key)) {
                if (event.repeat) return;
                const child = item.querySelector(':scope > ul > li:not(.hr)');
                if (child) {
                    for (const other of item.parentElement.querySelectorAll(':scope > li[aria-expanded="true"]')) {
                        if (other !== item) other.setAttribute('aria-expanded', 'false');
                    }
                    item.setAttribute('aria-expanded', 'true');
                    control(child).focus();
                } else if (key !== 'ArrowRight') control(item).click();
            } else {
                const siblings = items(item.parentElement);
                let index = siblings.indexOf(item) + (key === 'ArrowUp' ? -1 : 1);
                if (key === 'Home') index = 0;
                if (key === 'End') index = siblings.length - 1;
                control(siblings[(index + siblings.length) % siblings.length]).focus();
            }
        });
        menu.querySelector('[tabindex="0"]')?.focus({ preventScroll: true });
    }
