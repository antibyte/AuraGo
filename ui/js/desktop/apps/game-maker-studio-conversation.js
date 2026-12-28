(function () {
    'use strict';

    const studio = window.GameMakerStudioParts ||= {};
    async function loadOlderMessages(state) {
        const before = state.messages[0]?.id;
        if (!state.hasOlder || !before || state.historyRequest) return;
        const current = studio.currentView(state), request = state.historyRequest = {};
        const log = state.container.querySelector('[data-gm-conversation]');
        const button = log.querySelector('[data-gm-action="older"]');
        button.disabled = true;
        try {
            const body = await state.api.olderMessages(state.project.id, before);
            if (!current() || state.historyRequest !== request || state.messages[0]?.id !== before) return;
            const older = (body.messages || []).filter(item => item.id < before);
            const height = log.scrollHeight, top = log.scrollTop;
            state.messages.unshift(...older);
            state.hasOlder = older.length > 0 && Boolean(body.has_older);
            state.stickBottom = false;
            const anchor = log.querySelector('[data-gm-action="older"]');
            anchor.insertAdjacentHTML('afterend', older.map(item => messageMarkup(state, item)).join(''));
            if (!state.hasOlder) anchor.remove();
            log.scrollTop = top + log.scrollHeight - height;
        } catch (error) {
            if (current()) studio.fail(state, error);
        } finally {
            if (state.historyRequest === request) {
                state.historyRequest = null;
                const active = log.querySelector('[data-gm-action="older"]');
                if (active) active.disabled = false;
            }
        }
    }

    function renderConversation(state) {
        const { esc, t } = state.context;
        state.container.querySelector('[data-gm-conversation]').innerHTML = state.messages.length
            ? (state.hasOlder ? `<button type="button" data-gm-action="older">${esc(t('game_maker.load_older'))}</button>` : '') + state.messages.map(message => messageMarkup(state, message)).join('')
            : `<div class="gm-empty"><strong>${esc(t('game_maker.agent_ready'))}</strong><span>${esc(state.project.description)}</span></div>`;
        renderPlanCard(state);
        if (!state.jobActive) renderOutcomeCard(state);
    }

    function messageMarkup(state, message) {
        const { esc, t } = state.context;
        const role = message.role === 'assistant' ? 'assistant' : 'user';
        // The internal "continue" prompt is not something the user wrote.
        if (role === 'user' && message.continuation === true) {
            return `<div class="gm-activity gm-message-system">${esc(t('game_maker.continued_job'))}</div>`;
        }
        return `<article class="gm-message gm-message-${role}">
            <span>${esc(role === 'assistant' ? t('game_maker.agent') : t('game_maker.you'))}${esc(formatTime(message.created_at))}</span>
            <p>${esc(message.content)}</p>
        </article>`;
    }

    function formatTime(iso) {
        const stamp = Date.parse(iso || '');
        if (!stamp) return '';
        try {
            return ' · ' + new Date(stamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        } catch (_) {
            return '';
        }
    }

    function renderPlanCard(state) {
        const log = state.container.querySelector('[data-gm-conversation]');
        if (!log) return;
        const existing = log.querySelector('[data-gm-plan]');
        const html = planCardMarkup(state);
        if (!html) {
            existing?.remove();
            return;
        }
        if (existing) {
            existing.outerHTML = html;
            return;
        }
        const outcome = log.querySelector('[data-gm-outcome]');
        if (outcome) outcome.insertAdjacentHTML('beforebegin', html);
        else log.insertAdjacentHTML('beforeend', html);
    }

    function planCardMarkup(state) {
        const plan = state.planSummary;
        if (!plan || typeof plan !== 'object') return '';
        const { esc, t } = state.context;
        const controls = Array.isArray(plan.controls) ? plan.controls.filter(Boolean) : [];
        const assets = Array.isArray(plan.assets) ? plan.assets : [];
        const rows = [];
        const template = [plan.template, plan.perspective].filter(Boolean).join(' · ');
        if (template) rows.push(`<div><dt>${esc(t('game_maker.plan_template'))}</dt><dd>${esc(template)}</dd></div>`);
        if (plan.objective) rows.push(`<div><dt>${esc(t('game_maker.plan_objective'))}</dt><dd>${esc(plan.objective)}</dd></div>`);
        if (controls.length) rows.push(`<div><dt>${esc(t('game_maker.plan_controls'))}</dt><dd>${esc(controls.join(', '))}</dd></div>`);
        if (assets.length) {
            const listed = assets.map(asset => [asset.role, asset.id].filter(Boolean).join(' · ')).filter(Boolean);
            if (listed.length) rows.push(`<div><dt>${esc(t('game_maker.plan_assets'))}</dt><dd>${esc(listed.join(', '))}</dd></div>`);
        }
        return `<article class="gm-result-card is-plan" data-gm-plan><strong>${esc(t('game_maker.plan_summary_title'))}</strong><dl>${rows.join('')}</dl></article>`;
    }

    function renderOutcomeCard(state) {
        const log = state.container.querySelector('[data-gm-conversation]');
        if (!log) return;
        log.querySelector('[data-gm-outcome]')?.remove();
        if (state.jobActive) return;
        const job = state.latestJob;
        if (!job || !studio.terminalStatuses.has(job.status)) return;
        const kind = job.status === 'ready' ? 'success' : (job.status === 'failed' ? 'error' : 'cancelled');
        const message = kind === 'success'
            ? state.context.t('game_maker.revision_ready', { n: job.result_revision || state.project?.current_revision || '' })
            : (job.error || state.context.t(kind === 'cancelled' ? 'game_maker.status_cancelled' : 'game_maker.job_failed_title'));
        log.appendChild(outcomeCardElement(state, kind, message, job));
        scrollConversation(state);
    }

    // Old jobs carry the code "internal" with the raw agent message, so the
    // message decides when the code does not.
    function failureCode(kind, job) {
        const code = String(job && job.error_code || '');
        if (code && code !== 'internal') return code;
        const text = String(job && job.error || '');
        if (text.includes('model stream stalled')) return 'stream_idle_timeout';
        if (text.includes('model response incomplete')) return 'model';
        if (text.includes('tool_limit_final_response_invalid')) return 'tool_limit';
        if (text.includes('agent stopped without finish')) return 'unfinished';
        if (text.includes('exceeded its time limit')) return 'timeout';
        return kind === 'cancelled' ? 'cancelled' : (code || 'generic');
    }

    function failureHint(state, kind, job) {
        const { t } = state.context;
        const key = 'game_maker.failure_hint_' + failureCode(kind, job);
        const hint = t(key);
        return hint && hint !== key ? hint : t('game_maker.failure_hint_generic');
    }

    function outcomeCardElement(state, kind, message, job) {
        const { esc, t } = state.context;
        const card = document.createElement('div');
        card.className = `gm-result-card is-${kind}`;
        card.setAttribute('data-gm-outcome', '');
        const usage = usageMarkup(state, job);
        if (kind === 'success') {
            card.innerHTML = `<strong>${esc(message)}</strong>${usage}<button type="button" class="gm-primary" data-gm-play>${esc(t('game_maker.play_now'))}</button>`;
        } else {
            card.setAttribute('role', 'alert');
            const live = Number(state.project && state.project.current_revision) || 0;
            const titleKey = kind === 'cancelled' ? 'game_maker.status_cancelled'
                : (live > 0 ? 'game_maker.job_failed_edit_title' : 'game_maker.job_failed_title');
            const raw = job && job.error ? String(job.error) : '';
            card.innerHTML = `<strong>${esc(t(titleKey))}</strong>${usage}
                <p class="gm-result-hint">${esc(failureHint(state, kind, job))}</p>
                ${raw ? `<details class="gm-result-details"><summary>${esc(t('game_maker.failure_details'))}</summary><p>${esc(raw)}</p></details>` : ''}
                ${live > 0 ? `<p class="gm-result-note">${esc(t('game_maker.failure_live_unchanged', { n: live }))}</p>` : ''}
                <p class="gm-result-note">${esc(t('game_maker.draft_retained'))}</p>
                <div class="gm-result-actions">
                    <button type="button" class="gm-primary" data-gm-retry>${esc(t('game_maker.retry'))}</button>
                    <button type="button" data-gm-retry-model>${esc(t('game_maker.retry_model'))}</button>
                </div>`;
        }
        return card;
    }

    function usageMarkup(state, job) {
        const usage = job && job.usage;
        if (!usage || !Number(usage.calls)) return '';
        const { esc, t } = state.context;
        const tokens = usage.tokens == null
            ? t('game_maker.usage_tokens_unknown')
            : t('game_maker.usage_tokens', { count: usage.tokens });
        const cost = usage.cost_usd == null || !Number.isFinite(Number(usage.cost_usd)) || Number(usage.cost_usd) < 0
            ? t('game_maker.usage_cost_unknown')
            : t('game_maker.usage_cost', { cost: formatUsageCost(usage.cost_usd) });
        return `<p class="gm-result-usage">${esc(t('game_maker.usage_line', { calls: usage.calls, tokens, cost }))}</p>`;
    }

    function formatUsageCost(value) {
        const n = Number(value);
        const digits = n === 0 || n >= 0.01 ? 4 : 6;
        return n.toFixed(digits).replace(/\.?0+$/, '');
    }

    function appendActivity(state, content) {
        const log = state.container.querySelector('[data-gm-conversation]');
        const item = document.createElement('div');
        item.className = 'gm-activity';
        item.textContent = content;
        log.appendChild(item);
        scrollConversation(state);
    }

    // The conversation follows new content only while the reader is at the
    // bottom; scrolling up pauses it until they come back.
    function scrollConversation(state, force) {
        const log = state.container.querySelector('[data-gm-conversation]');
        if (!log) return;
        if (force) state.stickBottom = true;
        if (state.stickBottom === false) return;
        log.scrollTop = log.scrollHeight;
    }

    function trackConversationScroll(state) {
        const log = state.container.querySelector('[data-gm-conversation]');
        state.conversationResize?.disconnect();
        state.conversationResize = null;
        if (!log) return;
        state.stickBottom = true;
        // Only real input pauses following; layout resets and clamping also fire
        // scroll events and must not.
        let userScrollAt = -Infinity;
        const noteUser = () => { userScrollAt = performance.now(); };
        ['wheel', 'touchmove', 'pointerdown', 'keydown'].forEach(type =>
            log.addEventListener(type, noteUser, { passive: true }));
        log.addEventListener('scroll', () => {
            // A hidden pane (display:none) resets its scroll position; that is not the reader.
            if (log.clientHeight === 0) return;
            const nearBottom = log.scrollHeight - log.scrollTop - log.clientHeight <= 32;
            if (nearBottom) state.stickBottom = true;
            else if (performance.now() - userScrollAt < 1000) state.stickBottom = false;
            else if (state.stickBottom !== false) log.scrollTop = log.scrollHeight;
        });
        if (typeof ResizeObserver === 'function') {
            state.conversationResize = new ResizeObserver(() => {
                if (state.stickBottom !== false) log.scrollTop = log.scrollHeight;
            });
            state.conversationResize.observe(log);
        }
    }

    Object.assign(studio, {
        appendActivity, loadOlderMessages, renderConversation, renderOutcomeCard,
        renderPlanCard, scrollConversation, trackConversationScroll,
    });
})();
