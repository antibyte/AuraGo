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
                    <button type="button" class="cs-button" data-cancel>${buttonIcon('x', 'X')}<span>${esc(tr('desktop.cancel', 'Cancel'))}</span></button>
                    <button type="submit" class="cs-button primary">${buttonIcon('check-square', 'Y')}<span>${esc(tr('desktop.ok', 'OK'))}</span></button>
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
                    <button type="button" class="cs-button" data-cancel>${buttonIcon('x', 'X')}<span>${esc(tr('desktop.cancel', 'Cancel'))}</span></button>
                    <button type="button" class="cs-button danger" data-confirm>${buttonIcon(confirmIcon, 'X')}<span>${esc(confirmLabel)}</span></button>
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

    function showStudioContextMenu(x, y, items) {
        const ctx = state && state.context || {};
        const visible = (items || []).filter(item => item && !item.hidden).map(item => ({ ...item, disabled: !!item.disabled || policyDisables(item.id) }));
        if (!visible.length) return;
        if (typeof ctx.showContextMenu === 'function') {
            ctx.showContextMenu(x, y, visible);
            return;
        }
        document.querySelectorAll('.cs-context-menu').forEach(menu => {
            if (typeof menu.__codeStudioCleanup === 'function') menu.__codeStudioCleanup();
            else menu.remove();
        });
        const instance = state;
        const menu = document.createElement('div');
        menu.className = 'cs-context-menu';
        menu.setAttribute('role', 'menu');
        menu.innerHTML = visible.map((item, index) => item.separator
            ? '<div class="cs-context-separator" role="separator"></div>'
            : `<button type="button" role="menuitem" data-context-index="${index}"${item.disabled ? ' disabled' : ''}>${buttonIcon(item.icon || 'tools', '')}<span>${esc(item.label || '')}</span>${item.shortcut ? `<kbd>${esc(item.shortcut)}</kbd>` : ''}</button>`).join('');
        document.body.appendChild(menu);
        const rect = menu.getBoundingClientRect();
        menu.style.left = Math.max(8, Math.min(x, window.innerWidth - rect.width - 8)) + 'px';
        menu.style.top = Math.max(8, Math.min(y, window.innerHeight - rect.height - 8)) + 'px';
        let closed = false;
        let boundClose = null;
        let unregister = () => {};
        const onKey = event => { if (event.key === 'Escape') cleanupMenu(); };
        const cleanupMenu = () => {
            if (closed) return;
            closed = true;
            unregister();
            if (boundClose) document.removeEventListener('mousedown', boundClose);
            document.removeEventListener('keydown', onKey);
            menu.remove();
        };
        menu.__codeStudioCleanup = cleanupMenu;
        runWithInstance(instance, () => {
            unregister = registerDisposer(cleanupMenu);
        });
        menu.querySelectorAll('[data-context-index]').forEach(btn => {
            btn.addEventListener('click', () => {
                const item = visible[Number(btn.dataset.contextIndex)];
                cleanupMenu();
                if (item && typeof item.action === 'function') item.action();
            });
        });
        setTimeout(() => {
            if (closed) return;
            boundClose = event => { if (!menu.contains(event.target)) cleanupMenu(); };
            document.addEventListener('mousedown', boundClose);
            document.addEventListener('keydown', onKey);
        }, 0);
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
