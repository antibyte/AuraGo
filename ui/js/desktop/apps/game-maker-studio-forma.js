(function () {
    'use strict';

    const base = '/api/forma/models';
    const pageSize = 12;

    function mount(state, host, onChange) {
        const { esc, t, api } = state.context;
        const abort = new AbortController();
        const signal = abort.signal;
        let currentRead, timer, page = 0;
        const versionURL = (id, version) => base + '/' + encodeURIComponent(id) + '/artifacts/png?revision=' + version;
        host.innerHTML = `<div class="gm-forma-controls">
                <input type="search" data-gm-forma-search maxlength="40" aria-label="${esc(t('forma.search'))}" placeholder="${esc(t('forma.search'))}">
                <button type="button" data-gm-forma-prev hidden>${esc(t('forma.previous'))}</button>
                <button type="button" data-gm-forma-next hidden>${esc(t('forma.next'))}</button>
            </div><p role="status" data-gm-forma-notice></p>
            <div class="gm-forma-cards" data-gm-forma-cards></div>`;
        const search = host.querySelector('[data-gm-forma-search]');
        const cards = host.querySelector('[data-gm-forma-cards]');
        const notice = host.querySelector('[data-gm-forma-notice]');
        const previous = host.querySelector('[data-gm-forma-prev]');
        const next = host.querySelector('[data-gm-forma-next]');
        const selected = (id, version) => state.selectedFormaModels?.some(item => item.model_id === id && item.version === version);

        function renderCard(item) {
            const card = document.createElement('article');
            const versionLabel = version => t('forma.revision', { number: version });
            const initialVersion = state.selectedFormaModels?.find(model => model.model_id === item.id)?.version || item.revision;
            card.className = 'gm-asset-card gm-forma-card';
            card.innerHTML = `<img src="${esc(versionURL(item.id, initialVersion))}" alt="" loading="lazy">
                <div><strong>${esc(item.name)}</strong>
                <select aria-label="${esc(t('forma.history') + ' · ' + item.name)}">
                    <option value="${esc(initialVersion)}">${esc(versionLabel(initialVersion))}</option></select>
                <label><input type="checkbox" ${selected(item.id, initialVersion) ? 'checked' : ''}>
                    ${esc(t('game_maker.assets_use_next'))}</label></div>`;
            const versions = card.querySelector('select');
            const checkbox = card.querySelector('input');
            checkbox.setAttribute('aria-label', item.name + ' · ' + t('game_maker.assets_use_next'));
            let loaded = false, loading = false;
            function applyVersion() {
                const version = Number(versions.value);
                card.querySelector('img').src = versionURL(item.id, version);
                checkbox.checked = Boolean(selected(item.id, version));
            }
            async function loadVersions() {
                if (loaded || loading) return;
                loading = true;
                try {
                    const data = await api(base + '/' + encodeURIComponent(item.id) + '/revisions', { signal });
                    if (signal.aborted || !card.isConnected) return;
                    const value = versions.value;
                    versions.replaceChildren(...(data.revisions || []).map(row => new Option(versionLabel(row.revision), row.revision)));
                    if (!versions.options.length) versions.add(new Option(versionLabel(item.revision), item.revision));
                    if ([...versions.options].some(option => option.value === value)) versions.value = value;
                    applyVersion();
                    notice.textContent = '';
                    loaded = true;
                } catch {
                    if (!signal.aborted && card.isConnected) notice.textContent = t('game_maker.assets_load_failed');
                } finally { loading = false; }
            }
            versions.addEventListener('focus', loadVersions, { signal });
            versions.addEventListener('pointerdown', loadVersions, { signal });
            versions.onchange = applyVersion;
            checkbox.onchange = () => {
                const version = Number(versions.value);
                const chosen = (state.selectedFormaModels || []).filter(model => model.model_id !== item.id || model.version !== version);
                if (checkbox.checked && chosen.length >= 8) {
                    checkbox.checked = false;
                    notice.textContent = t('forma.pick_limit');
                    return;
                }
                if (checkbox.checked) chosen.push({ model_id: item.id, version, name: item.name });
                state.selectedFormaModels = chosen;
                notice.textContent = '';
                onChange();
            };
            return card;
        }

        async function load(nextPage) {
            currentRead?.abort();
            currentRead = new AbortController();
            const requestSignal = AbortSignal.any([signal, currentRead.signal]);
            const params = new URLSearchParams({ q: search.value.trim(), offset: nextPage * pageSize, limit: pageSize });
            notice.textContent = t('game_maker.loading');
            try {
                const data = await api(base + '?' + params, { signal: requestSignal });
                if (requestSignal.aborted) return;
                const models = data.models || [];
                page = nextPage;
                cards.replaceChildren(...models.map(renderCard));
                previous.hidden = page === 0;
                next.hidden = models.length < pageSize;
                notice.textContent = models.length ? '' : t(search.value.trim() ? 'forma.no_matches' : 'forma.no_models');
            } catch {
                if (!requestSignal.aborted) notice.textContent = t('game_maker.assets_load_failed');
            }
        }
        search.oninput = () => {
            clearTimeout(timer);
            timer = setTimeout(() => load(0), 180);
        };
        previous.onclick = () => load(Math.max(0, page - 1));
        next.onclick = () => load(page + 1);
        void load(0);
        return () => { abort.abort(); clearTimeout(timer); host.replaceChildren(); };
    }

    window.GameMakerStudioForma = { mount };
})();
