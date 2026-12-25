/* Top bar of the 8Bit chat theme. It shows only real values: three hearts for the link to AuraGo,
   a coin for every tool that finished successfully since the page was opened, and the processor and
   memory load. Until the first system_metrics sample and after a lost link the gauges stay empty.
   The status readouts of the chat stand beside them. */
(() => {
    'use strict';
    if (window.AuraGoBitHud) return;
    const root = document.documentElement;
    const byId = id => document.getElementById(id);
    const translate = key => typeof t === 'function' ? t('chat.bit_' + key) : key;
    const SEGMENTS = 12;
    const BUMP = 120;

    let hud = null, parts = null, observer = null, budgetObserver = null, latest = null, coins = 0, bumpTimer = null;
    const counted = new Set();

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text) node.textContent = text;
        return node;
    }
    function hidden(node) {
        node.setAttribute('aria-hidden', 'true');
        return node;
    }

    // ── Values ────────────────────────────────────────────────────────────────
    function renderLink() {
        const pill = byId('connectionPill');
        if (!parts || !pill) return;
        const state = pill.classList.contains('pill-reconnecting') ? 'reconnecting'
            : pill.classList.contains('pill-disconnected') ? 'offline' : 'connected';
        if (state !== 'connected' && latest) {
            latest = null;
            renderLoad();
        }
        parts.hearts.dataset.state = state;
        const label = `${translate('link')}: ${pill.textContent.trim()}`;
        parts.hearts.setAttribute('aria-label', label);
        parts.hearts.title = label;
    }
    // Without a budget value the readout is only currency signs: leave it out until there is a number.
    function renderBudget() {
        const pill = byId('budgetPill');
        pill?.classList.toggle('bit-void', !/\d/.test(pill.textContent));
    }
    function renderCoins() {
        if (!parts) return;
        parts.count.textContent = `\u00d7${coins}`;
        parts.coins.setAttribute('aria-label', `${translate('coins')}: ${coins}`);
        parts.coins.title = `${translate('coins')}: ${coins}`;
    }
    function renderLoad() {
        if (!parts) return;
        for (const name of ['cpu', 'ram']) {
            const gauge = parts.gauges[name];
            const percent = latest ? latest[name] : NaN;
            const known = Number.isFinite(percent);
            const lit = known && percent > 0 ? Math.max(1, Math.min(SEGMENTS, Math.round(percent / 100 * SEGMENTS))) : 0;
            gauge.cells.forEach((cell, index) => cell.classList.toggle('is-lit', index < lit));
            const value = known ? `${Math.round(percent)}%` : '\u2013';
            gauge.value.textContent = value;
            const label = `${translate(name)}: ${known ? value : translate('waiting')}`;
            gauge.node.setAttribute('aria-label', label);
            gauge.node.title = label;
        }
    }

    // ── Events ────────────────────────────────────────────────────────────────
    function onMetrics(payload) {
        if (!payload) return;
        const read = (name, value) => payload.available?.[name] === false || value === null || value === undefined ? NaN : Number(value);
        latest = {cpu: read('cpu', payload.cpu?.usage_percent), ram: read('memory', payload.memory?.used_percent)};
        renderLoad();
    }
    function onError() {
        latest = null;
        renderLoad();
        renderLink();
    }
    function onAction(payload) {
        if (!payload) return;
        if (typeof isCurrentSession === 'function' && !isCurrentSession(payload)) return;
        const state = String(payload.state || '').toLowerCase();
        if (state !== 'succeeded' && state !== 'sanitized') return;
        const id = payload.id || payload.correlation_id;
        if (id) {
            if (counted.has(id)) return;
            counted.add(id);
        }
        coins++;
        renderCoins();
    }
    // The world sends this when a flying coin arrives at the counter.
    function bump() {
        if (!parts) return;
        parts.coins.classList.add('is-bumped');
        clearTimeout(bumpTimer);
        bumpTimer = setTimeout(() => parts?.coins.classList.remove('is-bumped'), BUMP);
    }

    // ── Build ─────────────────────────────────────────────────────────────────
    function gauge(name) {
        const node = element('div', `bit-gauge bit-gauge-${name}`);
        node.setAttribute('role', 'img');
        const label = hidden(element('span', 'bit-gauge-label', name.toUpperCase() + ' '));
        const value = element('b', '', '\u2013');
        label.append(value);
        const bar = hidden(element('span', 'bit-cells'));
        for (let index = 0; index < SEGMENTS; index++) bar.append(element('i'));
        node.append(label, bar);
        return {node, value, cells: [...bar.children]};
    }
    function build() {
        const node = element('div', 'bit-hud');
        node.setAttribute('role', 'group');
        node.setAttribute('aria-label', translate('hud'));
        const hearts = element('div', 'bit-hearts');
        hearts.setAttribute('role', 'img');
        hearts.append(element('i'), element('i'), element('i'));
        const purse = element('div', 'bit-coins');
        purse.id = 'bit-coins';
        purse.setAttribute('role', 'img');
        const count = hidden(element('b'));
        purse.append(hidden(element('i')), count);
        const gauges = {cpu: gauge('cpu'), ram: gauge('ram')};
        node.append(hearts, purse, gauges.cpu.node, gauges.ram.node);
        parts = {hearts, coins: purse, count, gauges};
        return node;
    }

    function mount() {
        const actions = document.querySelector('.app-header .header-actions');
        const status = document.querySelector('.bit-status');
        if (hud || !actions || !status) return;
        hud = build();
        actions.before(hud, status);
        latest = null;
        const pill = byId('connectionPill');
        observer = new MutationObserver(renderLink);
        observer.observe(pill, {attributes: true, attributeFilter: ['class'], childList: true, characterData: true, subtree: true});
        const budget = byId('budgetPill');
        if (budget) {
            budgetObserver = new MutationObserver(renderBudget);
            budgetObserver.observe(budget, {childList: true, characterData: true, subtree: true});
        }
        renderBudget();
        window.AuraSSE?.on('agent_action', onAction);
        window.AuraSSE?.on('system_metrics', onMetrics);
        window.AuraSSE?.on('_error', onError);
        renderLink();
        renderCoins();
        renderLoad();
    }
    function unmount() {
        if (!hud) return;
        window.AuraSSE?.off('agent_action', onAction);
        window.AuraSSE?.off('system_metrics', onMetrics);
        window.AuraSSE?.off('_error', onError);
        observer?.disconnect();
        budgetObserver?.disconnect();
        byId('budgetPill')?.classList.remove('bit-void');
        clearTimeout(bumpTimer);
        hud.remove();
        hud = parts = observer = budgetObserver = null;
    }
    function sync() {
        if (root.dataset.theme === '8bit') mount();
        else unmount();
    }

    window.AuraGoBitHud = {sync};
    window.addEventListener('aurago:bit-coin', bump);
    // rail-interface.js listens first, so the status column exists when this runs.
    window.addEventListener('aurago:themechange', sync);
    sync();
})();
