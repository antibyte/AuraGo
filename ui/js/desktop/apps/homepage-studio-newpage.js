/* Homepage Studio "New page" dialog: target, design set, model and prompt in
   one place, plus ready-made prompt suggestions. The dialog is scoped to the
   studio window (not the browser top layer), traps focus while open and hands
   the choice back to the workbench, which starts the agent turn.
   The chosen model stays with the window for the follow-up turns; a pill in
   the assistant header shows it and resets it. */
(function () {
    'use strict';

    const DESIGN_ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/;
    const SUGGESTIONS = [
        { key: 'cafe', icon: 'globe' },
        { key: 'portfolio', icon: 'image' },
        { key: 'product', icon: 'run' },
        { key: 'event', icon: 'calendar' },
        { key: 'business', icon: 'sliders' },
        { key: 'blog', icon: 'file-plus' }
    ];
    const FOCUSABLE = 'button:not([disabled]), select:not([disabled]), textarea:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

    function safeDesignID(value) {
        const id = String(value == null ? '' : value).trim().toLowerCase();
        return DESIGN_ID_PATTERN.test(id) ? id : '';
    }

    function create(deps) {
        const { root, windowId, api, esc, tr, iconMarkup, readonly, isDisposed, isBusy, targetSelect, modules, getSiteId, expandChat, send } = deps;
        const chatHead = root ? root.querySelector('.vd-hp-chat-head') : null;
        const targetOptions = () => (targetSelect ? Array.from(targetSelect.options) : []).map(o => ({ value: o.value, label: o.textContent }));
        const getTarget = () => (targetSelect && targetSelect.value) || 'local';
        const getDesignId = () => (modules && modules.designs ? modules.designs.getSelectedId() : '');

        /* A new page starts clean: the old site is let go (its design with it),
           then the dialog's target and design are set and the turn goes out. */
        function onSubmit(result) {
            if (isDisposed && isDisposed()) return;
            const sites = modules && modules.sites;
            /* select() toggles: it lets go only of the site that is selected. */
            const siteId = sites ? sites.getSelected() : (getSiteId ? Number(getSiteId()) || 0 : 0);
            if (siteId && sites) sites.select(siteId);
            else sites?.setSelected?.(0);
            if (modules && modules.designs) modules.designs.setSelectedId(result.designId);
            if (targetSelect && result.target !== targetSelect.value && Array.from(targetSelect.options).some(o => o.value === result.target)) {
                targetSelect.value = result.target;
                targetSelect.dispatchEvent(new Event('change'));
            }
            if (expandChat) expandChat();
            if (send) send(result.prompt);
        }

        let overlay = null;
        let returnFocus = null;
        let providers = [];
        let providersLoaded = null;
        let designs = [];
        let designsLoaded = null;
        let pendingNewSite = false;
        const choice = { providerId: '', model: '' };
        const form = { target: 'local', designId: '', providerId: '', model: '' };

        /* ---------- data ---------- */

        function loadProviders() {
            if (!providersLoaded) {
                providersLoaded = Promise.resolve(api('/api/desktop/integrations/providers')).then(res => {
                    const list = Array.isArray(res) ? res : ((res && res.providers) || []);
                    providers = list.filter(p => p && p.id && p.usage !== 'decisions');
                }).catch(() => { providers = []; providersLoaded = null; });
            }
            return providersLoaded;
        }

        function loadDesigns() {
            if (!designsLoaded) {
                designsLoaded = Promise.resolve(api('/api/homepage/designs')).then(data => {
                    designs = (Array.isArray(data && data.designs) ? data.designs : []).filter(d => safeDesignID(d && d.id));
                }).catch(() => { designs = []; designsLoaded = null; });
            }
            return designsLoaded;
        }

        function modelsFor(providerId) {
            const provider = providers.find(p => p.id === providerId);
            const models = [];
            if (provider && provider.model) models.push(provider.model);
            (provider && Array.isArray(provider.models) ? provider.models : []).forEach(m => {
                const name = typeof m === 'string' ? m : (m && m.name) || '';
                if (name && models.indexOf(name) < 0) models.push(name);
            });
            return models;
        }

        /* ---------- markup ---------- */

        function designCard(id, name, selected) {
            const src = id ? '/api/homepage/designs/' + id + '/preview?variant=light' : '';
            return `<button type="button" class="vd-hp-np-design${selected ? ' is-selected' : ''}" data-hp-np-design="${esc(id)}" role="radio" aria-checked="${selected ? 'true' : 'false'}" tabindex="${selected ? '0' : '-1'}">
                <span class="vd-hp-np-design-preview">${src ? `<img src="${esc(src)}" alt="" loading="lazy" decoding="async">` : iconMarkup('sliders', '∅', 'vd-hp-btn-icon', 20)}</span>
                <span class="vd-hp-np-design-name" title="${esc(name)}">${esc(name)}</span>
            </button>`;
        }

        function renderDesigns() {
            const host = overlay && overlay.querySelector('[data-hp-np-designs]');
            if (!host) return;
            if (!designsLoaded) {
                host.innerHTML = `<p class="vd-hp-np-hint">${esc(tr('homepage_studio.newpage_design_loading', 'Loading design sets…'))}</p>`;
                return;
            }
            if (form.designId && !designs.some(d => safeDesignID(d.id) === form.designId)) form.designId = '';
            host.innerHTML = designCard('', tr('homepage_studio.newpage_design_none', 'No design set'), !form.designId)
                + designs.map(d => designCard(safeDesignID(d.id), d.name || d.id, safeDesignID(d.id) === form.designId)).join('');
        }

        function renderModels() {
            const providerSelect = overlay && overlay.querySelector('[data-hp-np-provider]');
            const modelSelect = overlay && overlay.querySelector('[data-hp-np-model]');
            if (!providerSelect || !modelSelect) return;
            if (form.providerId && !providers.some(p => p.id === form.providerId)) form.providerId = '';
            providerSelect.innerHTML = `<option value="">${esc(tr('homepage_studio.newpage_provider_default', 'Default (Desktop agent)'))}</option>`
                + providers.map(p => `<option value="${esc(p.id)}">${esc(p.name || p.id)}</option>`).join('');
            providerSelect.value = form.providerId;
            const models = form.providerId ? modelsFor(form.providerId) : [];
            if (form.model && models.indexOf(form.model) < 0) models.push(form.model);
            modelSelect.innerHTML = `<option value="">${esc(tr('homepage_studio.newpage_model_default', 'Provider default model'))}</option>`
                + models.map(m => `<option value="${esc(m)}">${esc(m)}</option>`).join('');
            modelSelect.value = form.model;
            modelSelect.disabled = !form.providerId;
        }

        function dialogMarkup() {
            const id = 'hp-np-' + windowId;
            const targets = (targetOptions ? targetOptions() : []).map(o => `<option value="${esc(o.value)}">${esc(o.label)}</option>`).join('');
            const chips = SUGGESTIONS.map(s => `<button type="button" class="vd-hp-chip vd-hp-np-chip" data-hp-np-suggest="${s.key}">${iconMarkup(s.icon, '•', 'vd-hp-btn-icon', 13)}<span>${esc(tr('homepage_studio.newpage_s_' + s.key + '_label', s.key))}</span></button>`).join('');
            return `<form class="vd-hp-np-dialog" role="dialog" aria-modal="true" aria-labelledby="${id}-title" aria-describedby="${id}-sub" novalidate>
                <header class="vd-hp-np-head">
                    <span class="vd-hp-np-head-icon" aria-hidden="true">${iconMarkup('file-plus', '+', '', 18)}</span>
                    <div class="vd-hp-np-head-text">
                        <h3 id="${id}-title">${esc(tr('homepage_studio.newpage_title', 'Create a new page'))}</h3>
                        <p id="${id}-sub">${esc(tr('homepage_studio.newpage_subtitle', 'Choose target, design set and model, then describe the page.'))}</p>
                    </div>
                    <button type="button" class="vd-hp-icon-btn" data-hp-np-close title="${esc(tr('homepage_studio.newpage_close', 'Close'))}" aria-label="${esc(tr('homepage_studio.newpage_close', 'Close'))}"><span class="vd-hp-np-x" aria-hidden="true">×</span></button>
                </header>
                <div class="vd-hp-np-body">
                    <div class="vd-hp-np-row">
                        <label class="vd-hp-np-field" for="${id}-target">
                            <span class="vd-hp-np-label">${esc(tr('homepage_studio.newpage_target', 'Target'))}</span>
                            <select class="vd-hp-target-select vd-hp-np-select" id="${id}-target" data-hp-np-target>${targets}</select>
                        </label>
                        <label class="vd-hp-np-field" for="${id}-provider">
                            <span class="vd-hp-np-label">${esc(tr('homepage_studio.newpage_model', 'Model'))}</span>
                            <select class="vd-hp-target-select vd-hp-np-select" id="${id}-provider" data-hp-np-provider aria-label="${esc(tr('homepage_studio.newpage_provider', 'Provider'))}"></select>
                        </label>
                        <label class="vd-hp-np-field" for="${id}-model">
                            <span class="vd-hp-np-label vd-hp-np-label-quiet">${esc(tr('homepage_studio.newpage_model_name', 'Model name'))}</span>
                            <select class="vd-hp-target-select vd-hp-np-select" id="${id}-model" data-hp-np-model></select>
                        </label>
                    </div>
                    <fieldset class="vd-hp-np-fieldset">
                        <legend class="vd-hp-np-label">${esc(tr('homepage_studio.newpage_design', 'Design set'))}</legend>
                        <div class="vd-hp-np-designs" data-hp-np-designs role="radiogroup" aria-label="${esc(tr('homepage_studio.newpage_design', 'Design set'))}"></div>
                    </fieldset>
                    <div class="vd-hp-np-field">
                        <div class="vd-hp-np-labelrow">
                            <label class="vd-hp-np-label" for="${id}-prompt">${esc(tr('homepage_studio.newpage_prompt', 'What should the page be?'))}</label>
                            ${window.AuraDictation ? window.AuraDictation.buttonMarkup({ target: '[data-hp-np-prompt]', scope: '.vd-hp-np-field' }) : ''}
                        </div>
                        <textarea class="vd-hp-np-prompt" id="${id}-prompt" data-hp-np-prompt rows="4" placeholder="${esc(tr('homepage_studio.newpage_prompt_placeholder', 'e.g. A one-page site for my bakery with opening hours, menu and contact form'))}"></textarea>
                        <p class="vd-hp-np-error" data-hp-np-error role="alert" hidden></p>
                    </div>
                    <div class="vd-hp-np-field">
                        <span class="vd-hp-np-label" id="${id}-suggest">${esc(tr('homepage_studio.newpage_suggestions', 'Suggestions'))}</span>
                        <div class="vd-hp-np-chips" role="group" aria-labelledby="${id}-suggest">${chips}</div>
                    </div>
                </div>
                <footer class="vd-hp-np-foot">
                    <button type="button" class="vd-hp-btn" data-hp-np-close><span>${esc(tr('homepage_studio.newpage_cancel', 'Cancel'))}</span></button>
                    <button type="submit" class="vd-hp-btn vd-hp-primary" data-hp-np-submit>${iconMarkup('file-plus', '+', 'vd-hp-btn-icon', 14)}<span>${esc(tr('homepage_studio.newpage_create', 'Create page'))}</span></button>
                </footer>
            </form>`;
        }

        /* ---------- dialog ---------- */

        function showError(message) {
            const el = overlay && overlay.querySelector('[data-hp-np-error]');
            if (!el) return;
            el.textContent = message || '';
            el.hidden = !message;
        }

        function open() {
            if (readonly || !root) return;
            if (overlay) { focusFirst(); return; }
            returnFocus = document.activeElement;
            form.target = getTarget ? getTarget() : 'local';
            form.designId = safeDesignID(getDesignId ? getDesignId() : '');
            form.providerId = choice.providerId;
            form.model = choice.model;
            overlay = document.createElement('div');
            overlay.className = 'vd-hp-np-overlay';
            overlay.innerHTML = dialogMarkup();
            root.appendChild(overlay);
            const targetSelect = overlay.querySelector('[data-hp-np-target]');
            if (targetSelect && targetSelect.querySelector(`option[value="${form.target}"]`)) targetSelect.value = form.target;
            renderDesigns();
            renderModels();
            bind(overlay);
            focusFirst();
            loadDesigns().then(() => { if (overlay && !(isDisposed && isDisposed())) renderDesigns(); });
            loadProviders().then(() => { if (overlay && !(isDisposed && isDisposed())) renderModels(); });
        }

        function close() {
            if (!overlay) return;
            overlay.remove();
            overlay = null;
            if (returnFocus && typeof returnFocus.focus === 'function' && returnFocus.isConnected) returnFocus.focus();
            returnFocus = null;
        }

        function focusFirst() {
            const prompt = overlay && overlay.querySelector('[data-hp-np-prompt]');
            if (prompt) prompt.focus();
        }

        function selectDesign(button, moveFocus) {
            if (!button) return;
            form.designId = safeDesignID(button.getAttribute('data-hp-np-design'));
            overlay.querySelectorAll('[data-hp-np-design]').forEach(card => {
                const on = card === button;
                card.classList.toggle('is-selected', on);
                card.setAttribute('aria-checked', on ? 'true' : 'false');
                card.setAttribute('tabindex', on ? '0' : '-1');
            });
            if (moveFocus) button.focus();
        }

        function bind(el) {
            el.addEventListener('click', event => {
                if (event.target === el) { close(); return; }
                if (event.target.closest('[data-hp-np-close]')) { close(); return; }
                const design = event.target.closest('[data-hp-np-design]');
                if (design) { selectDesign(design, false); return; }
                const chip = event.target.closest('[data-hp-np-suggest]');
                if (chip) {
                    const key = chip.getAttribute('data-hp-np-suggest');
                    const prompt = el.querySelector('[data-hp-np-prompt]');
                    prompt.value = tr('homepage_studio.newpage_s_' + key + '_prompt', '');
                    showError('');
                    prompt.focus();
                }
            });
            el.addEventListener('change', event => {
                if (event.target.matches('[data-hp-np-target]')) form.target = event.target.value;
                if (event.target.matches('[data-hp-np-provider]')) { form.providerId = event.target.value; form.model = ''; renderModels(); }
                if (event.target.matches('[data-hp-np-model]')) form.model = event.target.value;
            });
            el.addEventListener('input', event => { if (event.target.matches('[data-hp-np-prompt]')) showError(''); });
            el.addEventListener('keydown', event => {
                /* The workbench uses Escape to collapse panels: the dialog keeps it. */
                if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
                if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && event.target.matches('[data-hp-np-prompt]')) {
                    event.preventDefault();
                    submit();
                    return;
                }
                const design = event.target.closest('[data-hp-np-design]');
                if (design && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(event.key) >= 0) {
                    event.preventDefault();
                    const cards = Array.from(el.querySelectorAll('[data-hp-np-design]'));
                    const step = event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 1;
                    selectDesign(cards[(cards.indexOf(design) + step + cards.length) % cards.length], true);
                    return;
                }
                if (event.key !== 'Tab') return;
                const focusable = Array.from(el.querySelectorAll(FOCUSABLE)).filter(node => node.offsetParent !== null || node === document.activeElement);
                if (!focusable.length) return;
                const first = focusable[0];
                const last = focusable[focusable.length - 1];
                if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
                else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
            });
            el.querySelector('form').addEventListener('submit', event => { event.preventDefault(); submit(); });
        }

        function submit() {
            if (!overlay) return;
            const prompt = overlay.querySelector('[data-hp-np-prompt]');
            const text = prompt ? prompt.value.trim() : '';
            if (!text) {
                showError(tr('homepage_studio.newpage_prompt_required', 'Describe the page you want.'));
                if (prompt) prompt.focus();
                return;
            }
            if (isBusy && isBusy()) {
                showError(tr('homepage_studio.newpage_busy', 'The agent is still working. Wait until it has finished.'));
                return;
            }
            choice.providerId = form.providerId;
            choice.model = form.providerId ? form.model : '';
            pendingNewSite = true;
            renderPill();
            const result = { target: form.target, designId: form.designId, providerId: choice.providerId, model: choice.model, prompt: text };
            returnFocus = null;
            close();
            if (onSubmit) onSubmit(result);
        }

        /* ---------- model pill ---------- */

        function renderPill() {
            if (!chatHead) return;
            let pill = chatHead.querySelector('.vd-hp-np-model-pill');
            if (!choice.providerId) { if (pill) pill.remove(); return; }
            const provider = providers.find(p => p.id === choice.providerId);
            const label = choice.model || (provider && provider.model) || (provider && provider.name) || choice.providerId;
            if (!pill) {
                pill = document.createElement('span');
                pill.className = 'vd-hp-np-model-pill';
                const heading = chatHead.querySelector('.vd-hp-panel-label');
                if (heading && heading.nextSibling) chatHead.insertBefore(pill, heading.nextSibling);
                else chatHead.appendChild(pill);
            }
            const reset = tr('homepage_studio.newpage_model_reset', 'Reset model choice');
            pill.innerHTML = `<span class="vd-hp-np-model-name" title="${esc(label)}">${esc(label)}</span><button type="button" class="vd-hp-np-model-reset" data-hp-np-model-reset title="${esc(reset)}" aria-label="${esc(reset)}">×</button>`;
            pill.querySelector('[data-hp-np-model-reset]').addEventListener('click', () => {
                choice.providerId = '';
                choice.model = '';
                renderPill();
            });
        }

        return {
            open,
            close,
            isOpen() { return !!overlay; },
            /* The chat turn carries the pinned model; new_site rides along once. */
            chatContext() {
                const context = {};
                if (choice.providerId) {
                    context.provider_id = choice.providerId;
                    if (choice.model) context.model = choice.model;
                }
                if (pendingNewSite) { context.new_site = true; pendingNewSite = false; }
                return context;
            },
            dispose() {
                if (overlay) overlay.remove();
                overlay = null;
                returnFocus = null;
            }
        };
    }

    function buttonMarkup(windowId, esc, tr, iconMarkup, readonly) {
        const label = tr('homepage_studio.newpage_button', 'New page');
        return `<button type="button" class="vd-hp-btn vd-hp-primary vd-hp-np-open" id="hp-new-page-${windowId}" title="${esc(tr('homepage_studio.newpage_title', 'Create a new page'))}" aria-haspopup="dialog"${readonly ? ' disabled' : ''}>${iconMarkup('file-plus', '+', 'vd-hp-btn-icon', 14)}<span>${esc(label)}</span></button>`;
    }

    window.HomepageStudioNewPage = { create, buttonMarkup };
})();
