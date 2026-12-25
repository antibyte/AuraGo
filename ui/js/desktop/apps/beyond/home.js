/* Beyond home: a programme of illustrated, watch-only experiments. */
(function (root) {
    'use strict';
    const BY = root.Beyond = root.Beyond || {};
    const core = BY.core;
    const el = core.el;

    function button(className, label, onClick) {
        const b = el('button', className, label);
        b.type = 'button';
        b.addEventListener('click', onClick);
        return b;
    }

    function card(session, id, titleKey, textKey) {
        const T = session.T;
        const box = el('section', 'by-card by-poster by-poster-' + id);
        const art = el('div', 'by-poster-art');
        const image = el('img');
        image.alt = '';
        image.decoding = 'async';
        const posters = { incognito: 'scenes/posters.webp', oracle: 'scenes/posters.webp',
            stuhkreis: 'scenes/studio-poster.webp', robinson: 'robinson-bg.webp' };
        image.src = BY.art.BASE + posters[id];
        art.appendChild(image);
        box.appendChild(art);
        box.appendChild(el('h2', 'by-card-title', T.t(titleKey)));
        box.appendChild(el('p', 'by-card-text', T.t(textKey)));
        const open = button('by-btn by-btn-primary', T.t('desktop.beyond_home_open'), function () {
            session.go(id);
        });
        open.setAttribute('aria-label', open.textContent + ' · ' + T.t(titleKey));
        box.appendChild(open);
        box.addEventListener('click', (event) => {
            if (!open.contains(event.target) && !root.getSelection()?.toString()) open.click();
        });
        return box;
    }

    function status(session) {
        const T = session.T;
        const meta = session.meta || {};
        const box = el('div', 'by-status');
        if (session.metaError || meta.available === false) {
            const reason = T.pick('desktop.beyond_unavailable_', meta.reason);
            const banner = el('div', 'by-banner by-banner-warn', session.metaError || reason || T.t('desktop.beyond_error_unknown'));
            banner.setAttribute('role', 'status');
            const retry = button('by-btn by-retry', T.t('desktop.retry'), function () {
                retry.disabled = true;
                session.refreshMeta();
            });
            const warning = el('div', 'by-warning');
            warning.append(banner, retry);
            box.appendChild(warning);
        }
        const facts = el('div', 'by-facts');
        if (typeof meta.model === 'string' && meta.model !== '') {
            const item = el('span', 'by-fact');
            item.appendChild(el('span', 'by-fact-label', T.t('desktop.beyond_model')));
            item.appendChild(el('span', 'by-fact-value', meta.model));
            facts.appendChild(item);
        }
        if (typeof meta.calls_left === 'number') {
            const item = el('span', 'by-fact');
            item.appendChild(el('span', 'by-fact-label', T.t('desktop.beyond_calls_left', { count: meta.calls_left })));
            facts.appendChild(item);
        }
        box.appendChild(facts);
        if (meta.readonly === true) {
            box.appendChild(el('p', 'by-hint', T.t('desktop.beyond_readonly_hint')));
        }
        return box;
    }

    // The model chooser for administrators: provider and model, empty means the main route.
    function modelBox(session) {
        const T = session.T;
        const box = el('section', 'by-model');
        box.appendChild(el('h2', 'by-card-title', T.t('desktop.beyond_model')));
        const row = el('div', 'by-model-row');
        const provider = el('select', 'by-select');
        provider.setAttribute('aria-label', T.t('desktop.beyond_model_provider'));
        const model = el('input', 'by-input');
        model.type = 'text';
        model.setAttribute('aria-label', T.t('desktop.beyond_model'));
        model.maxLength = 200;
        const list = el('datalist');
        list.id = root.document.getElementById('by-model-list') ? 'by-model-list-' + session.windowId : 'by-model-list';
        model.setAttribute('list', list.id);
        const note = el('p', 'by-hint');
        note.setAttribute('role', 'status');
        let providers = [];
        row.appendChild(provider);
        row.appendChild(model);
        row.appendChild(list);
        const save = button('by-btn', T.t('desktop.beyond_model_save'), function () {
            lock(true);
            note.textContent = T.t('desktop.beyond_loading');
            BY.net.saveModel(session.ctx, provider.value, model.value.trim()).then(function (res) {
                if (!box.isConnected) return;
                lock(false);
                note.textContent = res.ok ? T.t('desktop.beyond_model_saved') : session.errorText(res);
                if (res.ok) session.refreshMeta();
            });
        });
        row.appendChild(save);
        box.appendChild(row);
        box.appendChild(note);
        function lock(value) {
            save.disabled = model.disabled = provider.disabled = value;
        }

        const fillModels = function () {
            core.clear(list);
            const entry = providers.find(function (p) {
                return p.id === provider.value;
            });
            if (!entry) return;
            const names = [entry.model].concat(core.asArray(entry.models));
            const seen = Object.create(null);
            names.forEach(function (name) {
                if (typeof name !== 'string' || name === '' || seen[name]) return;
                seen[name] = true;
                const option = el('option');
                option.value = name;
                list.appendChild(option);
            });
        };
        provider.addEventListener('change', fillModels);

        lock(true);
        note.textContent = T.t('desktop.beyond_loading');
        BY.net.models(session.ctx).then(function (res) {
            if (!box.isConnected) return;
            if (!res.ok || !core.isObj(res.value)) {
                note.textContent = session.errorText(res);
                note.appendChild(button('by-btn by-retry', T.t('desktop.retry'), () => box.replaceWith(modelBox(session))));
                return;
            }
            note.textContent = '';
            lock(false);
            providers = core.asArray(res.value.providers).filter(core.isObj);
            const choice = core.isObj(res.value.choice) ? res.value.choice : {};
            const def = core.isObj(res.value.default) ? res.value.default : {};
            const none = el('option', '', T.t('desktop.beyond_model_default'));
            none.value = '';
            provider.appendChild(none);
            providers.forEach(function (p) {
                if (!core.isObj(p) || typeof p.id !== 'string') return;
                const option = el('option', '', typeof p.name === 'string' && p.name !== '' ? p.name : p.id);
                option.value = p.id;
                provider.appendChild(option);
            });
            provider.value = typeof choice.provider === 'string' ? choice.provider : '';
            model.value = typeof choice.model === 'string' ? choice.model : '';
            model.placeholder = typeof def.model === 'string' ? def.model : '';
            fillModels();
        });
        return box;
    }

    function render(session) {
        const T = session.T;
        const node = el('div', 'by-home');
        const hero = el('header', 'by-hero');
        const logo = el('img', 'by-hero-logo');
        logo.src = BY.art.BASE + 'logo.webp';
        logo.alt = '';
        logo.decoding = 'async';
        hero.appendChild(logo);
        const head = el('div', 'by-hero-text');
        head.appendChild(el('h1', 'by-hero-title', T.t('desktop.beyond_title')));
        head.appendChild(el('p', 'by-hero-sub', T.t('desktop.beyond_subtitle')));
        hero.appendChild(head);
        let statusBox = status(session);
        hero.appendChild(statusBox);
        node.appendChild(hero);
        const parked = BY.store.saved();
        if (parked.length) {
            const shelf = el('section', 'by-parked');
            shelf.append(el('h2', '', T.t('desktop.beyond_status_paused')));
            for (const run of parked) {
                const open = button('by-btn by-reopen', '', () => session.go(run.kind, run));
                open.append(el('strong', '', T.pick('desktop.beyond_home_', run.kind + '_title')),
                    el('span', '', session.deadline(run.until)), el('b', '', T.t('desktop.beyond_home_open')));
                shelf.append(open);
            }
            node.append(shelf);
        }
        const cards = el('div', 'by-cards');
        cards.appendChild(card(session, 'incognito', 'desktop.beyond_home_incognito_title', 'desktop.beyond_home_incognito_text'));
        cards.appendChild(card(session, 'oracle', 'desktop.beyond_home_oracle_title', 'desktop.beyond_home_oracle_text'));
        cards.appendChild(card(session, 'stuhkreis', 'desktop.beyond_home_stuhkreis_title', 'desktop.beyond_home_stuhkreis_text'));
        cards.appendChild(card(session, 'robinson', 'desktop.beyond_home_robinson_title', 'desktop.beyond_home_robinson_text'));
        node.appendChild(cards);
        function syncModel() {
            const current = node.querySelector('.by-model');
            if (session.meta?.admin && !session.meta.readonly) {
                if (!current) node.appendChild(modelBox(session));
            } else current?.remove();
        }
        syncModel();
        return {
            node: node,
            // A refreshed meta (the administrator's saved model) replaces the facts; the model box keeps its note.
            refresh: function () {
                if (!node.contains(statusBox)) return;
                const fresh = status(session);
                statusBox.replaceWith(fresh);
                statusBox = fresh;
                syncModel();
            },
            dispose: function () {}
        };
    }

    BY.home = { render: render };
})(typeof window !== 'undefined' ? window : globalThis);
