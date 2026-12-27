    // Small shared dialogs and the focus trap they use. They lie over their window and close with it, see dialog-layer.js.
    //
    //   promptValue(title, value)      => the text, '' when given up
    //   confirmValue(message, options) => true or false
    //   askChoice(question)            => the id of the pressed button, 'cancel' for everything that is no answer
    //   askUnsaved(tabs, options)      => 'save', 'discard' or 'cancel'
    //
    // A button that destroys something never has the first focus: Enter on a dialog nobody has read must do no harm.

    let dialogSerial = 0;

    // markup: the inside of the box. wire(box, close) connects it and returns the element that gets the first focus.
    // Everything that is no answer closes with cancelValue.
    function openStudioDialog({ tag = 'div', role = 'dialog', className = '', label = '', markup, wire, cancelValue }) {
        return new Promise(resolve => {
            const instance = state;
            const overlay = document.createElement('div');
            overlay.className = 'cs-modal-backdrop';
            const box = document.createElement(tag);
            const id = 'cs-dialog-' + (++dialogSerial);
            box.className = ('cs-modal ' + className).trim();
            box.setAttribute('role', role);
            box.setAttribute('aria-modal', 'true');
            box.innerHTML = markup;
            const title = box.querySelector('[data-dialog-title]');
            const text = box.querySelector('[data-dialog-text]');
            if (title) { title.id = id + '-title'; box.setAttribute('aria-labelledby', title.id); }
            else if (label) box.setAttribute('aria-label', label);
            if (text) { text.id = id + '-text'; box.setAttribute(title || label ? 'aria-describedby' : 'aria-labelledby', text.id); }
            overlay.append(box);
            let settled = false;
            let layer = null;
            let unregister = () => {};
            const close = result => {
                if (settled) return;
                settled = true;
                unregister();
                instance.questions.delete(cancel);
                layer.release();
                resolve(result);
            };
            const cancel = () => close(cancelValue);
            instance.questions = instance.questions || new Set();
            instance.questions.add(cancel);
            unregister = registerDisposer(cancel);
            // A press that starts on the text and ends beside the box is no click beside it.
            let pressedBeside = false;
            overlay.addEventListener('pointerdown', event => { pressedBeside = event.target === overlay; });
            overlay.addEventListener('click', event => { if (event.target === overlay && pressedBeside) cancel(); });
            overlay.addEventListener('keydown', event => {
                if (event.key !== 'Escape' || event.isComposing) return;
                event.preventDefault();
                event.stopPropagation();
                cancel();
            });
            const first = wire(box, close) || box.querySelector('input, [data-cancel], button');
            layer = mountDialogLayer(overlay, () => first);
            if (first && first.select) first.select();
        });
    }

    function promptValue(title, value) {
        return openStudioDialog({
            tag: 'form', label: title, cancelValue: '',
            markup: `<label>${signHTML(title)}<input name="value" value="${esc(value || '')}" autocomplete="off" spellcheck="false"></label>
                <div class="cs-modal-actions">
                    <button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="submit" class="cs-btn is-primary">${esc(tr('desktop.ok', 'OK'))}</button>
                </div>`,
            wire(form, close) {
                const input = form.querySelector('input');
                form.addEventListener('submit', event => {
                    event.preventDefault();
                    close(input.value);
                });
                form.querySelector('[data-cancel]').addEventListener('click', () => close(''));
                return input;
            }
        });
    }

    // options: confirmLabel, confirmIcon, danger. Without danger: true or false the icon tells: a check mark confirms a plan,
    // everything else takes something away.
    function confirmValue(message, options) {
        const settings = options || {};
        const icon = settings.confirmIcon || 'trash';
        const danger = typeof settings.danger === 'boolean' ? settings.danger : icon !== 'check';
        return openStudioDialog({
            role: 'alertdialog', cancelValue: false,
            markup: `<p data-dialog-text>${signHTML(message)}</p>
                ${settings.detail ? `<pre class="cs-confirm-detail">${signHTML(settings.detail)}</pre>` : ''}
                <div class="cs-modal-actions">
                    <button type="button" class="cs-btn" data-cancel>${esc(tr('desktop.cancel', 'Cancel'))}</button>
                    <button type="button" class="cs-btn ${danger ? 'is-danger' : 'is-primary'}" data-confirm>${csIcon(icon, 15)}<span>${signHTML(settings.confirmLabel || tr('desktop.delete', 'Delete'))}</span></button>
                </div>`,
            wire(box, close) {
                const confirm = box.querySelector('[data-confirm]');
                const cancel = box.querySelector('[data-cancel]');
                confirm.addEventListener('click', () => close(true));
                cancel.addEventListener('click', () => close(false));
                return danger ? cancel : confirm;
            }
        });
    }

    // A question with several answers. question:
    //   title     one line that asks
    //   message   what happens otherwise, one or two sentences
    //   details   names the question is about: a list of texts, long ones scroll. prose: they are sentences and wrap
    //   also      { text, details }   a second list with a line above it, for something that is not saved or lost but happens too
    //   choices   [{ id, label, kind: 'primary' | 'danger' | '', undoable, icon, disabled, reason }], the main answer first.
    //             undoable: a danger that can be taken back whole, so it may have the focus
    //   focus     id of the choice with the first focus, or 'cancel'. Default: the first one that is no such danger and not disabled,
    //             else Cancel.
    // Cancel is always there, with cancelLabel in other words. The answer is the id, or 'cancel' for Cancel, Escape, a click
    // beside the box and a window that closes meanwhile. In every dialog Cancel is the first button and the main answer the last.
    function askChoice(question) {
        const { title = '', message = '', details = [], also = null, choices = [], focus = '', prose = false, cancelLabel = tr('desktop.cancel', 'Cancel') } = question || {};
        const list = (texts, wraps) => `<ul class="cs-ask-list${wraps ? ' is-prose' : ''}"${texts.length > 7 ? ' tabindex="0"' : ''}>${texts.map(askLineHTML).join('')}</ul>`;
        return openStudioDialog({
            role: 'alertdialog', className: 'cs-ask', cancelValue: 'cancel',
            markup: `<h2 class="cs-ask-title" data-dialog-title>${signHTML(title)}</h2>
                ${message ? `<p data-dialog-text>${signHTML(message)}</p>` : ''}
                ${details.length ? list(details, prose) : ''}
                ${also ? `<p>${signHTML(also.text)}</p>${list(also.details, true)}` : ''}
                <div class="cs-modal-actions"><button type="button" class="cs-btn" data-choice="cancel" data-cancel>${esc(cancelLabel)}</button>${choices.slice().reverse().map(choice => {
                    const { icon = '' } = choice;
                    const tone = { primary: ' is-primary', danger: ' is-danger' }[choice.kind] || '';
                    return `<button type="button" class="cs-btn${tone}" data-choice="${esc(choice.id)}"${choice.disabled ? ' disabled' : ''}${choice.disabled && choice.reason ? ` title="${esc(choice.reason)}"` : ''}>${icon ? csIcon(icon, 15) : ''}<span>${signHTML(choice.label)}</span></button>`;
                }).join('')}</div>`,
            wire(box, close) {
                box.querySelectorAll('[data-choice]').forEach(button => button.addEventListener('click', () => close(button.dataset.choice)));
                const usable = choices.filter(choice => !choice.disabled);
                const harmless = usable.filter(choice => choice.kind !== 'danger' || choice.undoable);
                const first = focus !== 'cancel' && (harmless.find(choice => choice.id === focus) || harmless[0]);
                const buttons = Array.from(box.querySelectorAll('[data-choice]'));
                return buttons.find(button => button.dataset.choice === (first ? first.id : 'cancel')) || buttons[0];
            }
        });
    }

    // A line of the details: a text, or [mark, text] for one that begins with the hash of a commit.
    function askLineHTML(line) {
        const [mark, text] = Array.isArray(line) ? line : ['', line];
        return `<li title="${esc(signName([mark, text].filter(Boolean).join(' ')))}">${mark ? `<code>${esc(mark)}</code> ` : ''}${signHTML(text)}</li>`;
    }

    // What should happen with the unsaved text of these tabs? options: title, message (both have a text of their own), also.
    function askUnsaved(tabs, options) {
        const settings = options || {};
        const one = tabs.length === 1 ? baseName(tabs[0].path) : '';
        const writable = canWrite();
        return askChoice({
            title: settings.title || (one ? tr('codeStudio.unsavedOneTitle', 'Save {{name}}?', { name: one }) : tr('codeStudio.unsavedManyTitle', 'Save {{count}} files?', { count: tabs.length })),
            message: settings.message || (writable ? tr('codeStudio.unsavedText', 'Without saving, your changes are lost.')
                : tr('codeStudio.unsavedReadOnly', 'The desktop is read-only, so saving is not possible now. Your changes are lost when you discard them.')),
            details: one ? [] : tabs.map(tab => codeStudioDesktopPath(tab.path)), also: settings.also,
            choices: [
                { id: 'save', kind: 'primary', label: one ? tr('codeStudio.save', 'Save') : tr('codeStudio.saveAll', 'Save All'), disabled: !writable, reason: tr('codeStudio.readOnlyReason', 'The desktop is read-only.') },
                { id: 'discard', kind: 'danger', label: tr('codeStudio.discard', 'Discard') }
            ]
        });
    }

    // Tab walks in a circle through the overlay. A control that a narrow window hides, or that only the arrow keys reach, is no
    // end of it: the browser would go past it and out of the dialog. Returns a function that gives the focus back.
    function trapDialogFocus(overlay) {
        const previous = document.activeElement;
        const onKey = event => {
            if (event.key !== 'Tab') return;
            event.stopPropagation();
            const controls = Array.from(overlay.querySelectorAll(OVERLAY_FOCUSABLE)).filter(element => element.tabIndex >= 0 && overlayShown(element));
            const index = controls.indexOf(document.activeElement);
            if (controls.length && (event.shiftKey ? index > 0 : index < controls.length - 1)) return;
            event.preventDefault();
            if (controls.length) controls[event.shiftKey ? controls.length - 1 : 0].focus();
        };
        overlay.addEventListener('keydown', onKey);
        return () => {
            overlay.removeEventListener('keydown', onKey);
            if (previous && previous.isConnected && (overlay.contains(document.activeElement) || document.activeElement === document.body)) previous.focus();
        };
    }

    // The menu at the pointer, or below the control that opened it. anchor: a mouse event, an element or { x, y }.
    function showStudioContextMenu(anchor, items) {
        return openMenu(anchor, items.map(item => (item && item.id && policyDisables(item.id) ? Object.assign({}, item, { disabled: true, reason: unavailableReason(item.id) }) : item))
            .map(item => (item && item.shortcut ? Object.assign({}, item, { shortcut: shortcutText(item.shortcut) }) : item)));
    }

    function copyTextToClipboard(text) {
        const instance = state;
        writeClipboardText(String(text || ''), document.activeElement).then(copied => {
            if (isLiveInstance(instance)) runWithInstance(instance, () => flashClipboard(copied));
        });
    }

    function flashClipboard(copied) {
        flashStatus(copied ? tr('desktop.copied', 'Copied!') : tr('codeStudio.copyFailed', 'The browser does not allow copying here'));
    }

    // True when the text is in the clipboard. A page without a secure connection has only the old way, which needs a field with
    // the focus; back is the element that gets it again.
    async function writeClipboardText(text, back) {
        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(text);
                return true;
            }
        } catch (_) {}
        const area = document.createElement('textarea');
        area.value = text;
        area.readOnly = true;
        area.style.cssText = 'position:fixed;top:0;opacity:0';
        document.body.append(area);
        area.select();
        let copied = false;
        try { copied = document.execCommand('copy'); } catch (_) {}
        area.remove();
        if (back && back.isConnected) back.focus({ preventScroll: true });
        return copied;
    }
