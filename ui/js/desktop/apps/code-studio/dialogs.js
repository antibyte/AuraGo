    // Small shared dialogs: prompt, confirmation, the context menu of tabs and tree, and the focus trap they use.
    // They are mounted on document.body and close with their window.

    function promptValue(title, value) {
        return new Promise(resolve => {
            const instance = state;
            const overlay = document.createElement('div');
            overlay.className = 'cs-modal-backdrop';
            overlay.innerHTML = `<form class="cs-modal" role="dialog" aria-modal="true" aria-label="${esc(title)}">
                <label>${esc(title)}<input name="value" value="${esc(value || '')}" autocomplete="off" spellcheck="false"></label>
                <div class="cs-modal-actions">
                    <button type="button" class="cs-btn" data-cancel>${csIcon('x', 15)}<span>${esc(tr('desktop.cancel', 'Cancel'))}</span></button>
                    <button type="submit" class="cs-btn is-primary">${csIcon('check-square', 15)}<span>${esc(tr('desktop.ok', 'OK'))}</span></button>
                </div>
            </form>`;
            document.body.appendChild(overlay);
            const releaseFocus = trapDialogFocus(overlay);
            const input = overlay.querySelector('input');
            let settled = false;
            let unregister = () => {};
            const cleanup = result => {
                if (settled) return;
                settled = true;
                unregister();
                overlay.remove();
                releaseFocus();
                resolve(result);
            };
            runWithInstance(instance, () => {
                unregister = registerDisposer(() => cleanup(''));
            });
            overlay.querySelector('form').addEventListener('submit', bind(event => {
                event.preventDefault();
                cleanup(input.value);
            }));
            overlay.querySelector('[data-cancel]').addEventListener('click', bind(() => cleanup('')));
            overlay.addEventListener('click', bind(event => {
                if (event.target === overlay) cleanup('');
            }));
            overlay.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    cleanup('');
                }
            });
            input.focus();
            input.select();
        });
    }

    function confirmValue(message, options) {
        const settings = options || {};
        const confirmLabel = settings.confirmLabel || tr('desktop.delete', 'Delete');
        const confirmIcon = settings.confirmIcon || 'trash';
        return new Promise(resolve => {
            const instance = state;
            const overlay = document.createElement('div');
            overlay.className = 'cs-modal-backdrop';
            overlay.innerHTML = `<div class="cs-modal" role="alertdialog" aria-modal="true">
                <p>${esc(message)}</p>
                <div class="cs-modal-actions">
                    <button type="button" class="cs-btn" data-cancel>${csIcon('x', 15)}<span>${esc(tr('desktop.cancel', 'Cancel'))}</span></button>
                    <button type="button" class="cs-btn is-danger" data-confirm>${csIcon(confirmIcon, 15)}<span>${esc(confirmLabel)}</span></button>
                </div>
            </div>`;
            document.body.appendChild(overlay);
            const releaseFocus = trapDialogFocus(overlay);
            let settled = false;
            let unregister = () => {};
            const cleanup = result => {
                if (settled) return;
                settled = true;
                unregister();
                overlay.remove();
                releaseFocus();
                resolve(result);
            };
            runWithInstance(instance, () => {
                unregister = registerDisposer(() => cleanup(false));
            });
            overlay.querySelector('[data-confirm]').addEventListener('click', bind(() => cleanup(true)));
            overlay.querySelector('[data-cancel]').addEventListener('click', bind(() => cleanup(false)));
            overlay.addEventListener('click', bind(event => {
                if (event.target === overlay) cleanup(false);
            }));
            overlay.addEventListener('keydown', event => {
                if (event.key === 'Escape') {
                    event.preventDefault();
                    event.stopPropagation();
                    cleanup(false);
                }
            });
            overlay.querySelector('[data-confirm]').focus();
        });
    }

    function trapDialogFocus(overlay) {
        const previous = document.activeElement;
        const onKey = event => {
            if (event.key !== 'Tab') return;
            const controls = Array.from(overlay.querySelectorAll('button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]'));
            if (!controls.length) return;
            const index = controls.indexOf(document.activeElement);
            if (event.shiftKey && index <= 0 || !event.shiftKey && index === controls.length - 1) {
                event.preventDefault();
                controls[event.shiftKey ? controls.length - 1 : 0].focus();
            }
            event.stopPropagation();
        };
        overlay.addEventListener('keydown', onKey);
        return () => {
            overlay.removeEventListener('keydown', onKey);
            if (previous && previous.isConnected && (overlay.contains(document.activeElement) || document.activeElement === document.body)) previous.focus();
        };
    }

    // The menu at the pointer, or below the control that opened it. anchor: a mouse event, an element or { x, y }.
    function showStudioContextMenu(anchor, items) {
        return openMenu(anchor, items.map(item => (item && item.id && policyDisables(item.id) ? Object.assign({}, item, { disabled: true }) : item))
            .map(item => (item && item.shortcut ? Object.assign({}, item, { shortcut: shortcutText(item.shortcut) }) : item)));
    }

    function copyTextToClipboard(text) {
        const value = String(text || '');
        const done = () => flashStatus(tr('desktop.copied', 'Copied'));
        if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
            navigator.clipboard.writeText(value).then(bind(done)).catch(() => {});
            return;
        }
        try {
            const area = document.createElement('textarea');
            area.value = value;
            area.setAttribute('readonly', '');
            area.style.position = 'fixed';
            area.style.opacity = '0';
            document.body.appendChild(area);
            area.select();
            document.execCommand('copy');
            area.remove();
            done();
        } catch (_) {}
    }
