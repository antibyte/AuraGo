// AuraGo Chat — History loading, session management, recovery

let historyGeneration = 0;

function nextAnimationFrame() {
    return new Promise((resolve) => window.requestAnimationFrame(resolve));
}

async function renderHistoryMessagesBatched(history, current = () => true) {
    if (!Array.isArray(history) || history.length === 0) return;
    const renderBatchSize = 20;
    for (let index = 0; index < history.length; index++) {
        if (!current()) return;
        const msg = history[index];
        if (!debugMode && isDebugOnlyHistoryMessage(msg)) {
            conversation.push(msg);
        } else if (msg.role === 'user' || msg.role === 'assistant') {
            if (msg.role === 'user' && msg.content &&
                (msg.content.startsWith('[Tool Output]') ||
                 msg.content.startsWith('Tool Output:'))) {
                conversation.push(msg);
            } else {
                appendMessage(msg.role, msg.content, msg.timestamp || msg.created_at);
                conversation.push(msg);
            }
        }
        if ((index + 1) % renderBatchSize === 0) {
            await nextAnimationFrame();
        }
    }
}

async function tryRecoverFromHistory(sessionId = getActiveSessionId(), generation = historyGeneration) {
    if (generation !== historyGeneration || sessionId !== getActiveSessionId()) return;
    try {
        const res = await fetch(buildHistoryUrl());
        if (!res.ok) return;
        const history = await res.json();
        if (generation !== historyGeneration || sessionId !== getActiveSessionId()) return;
        if (!Array.isArray(history) || history.length === 0) return;
        let lastAssistant = null;
        for (let i = history.length - 1; i >= 0; i--) {
            const m = history[i];
            if (m.role === 'assistant' && !m.is_internal) {
                lastAssistant = m;
                break;
            }
        }
        if (!lastAssistant || !lastAssistant.content) return;
        const alreadyShown = conversation.some(
            m => m.role === 'assistant' && m.content === lastAssistant.content
        );
        if (alreadyShown) return;
        appendMessage('assistant', lastAssistant.content, lastAssistant.timestamp || lastAssistant.created_at);
        conversation.push({ role: 'assistant', content: lastAssistant.content });
        if (conversation.length > 200) { conversation = conversation.slice(-200); }
        _httpResponseRendered = true;
        window.AuraChatActivity?.emit('received');
    } catch (e) { }
}

function getActiveSessionId() {
    return (window.SessionDrawer && window.SessionDrawer.getActiveSessionId()) || 'default';
}

function isCurrentSession(payload) {
    if (!payload) return true;
    const sid = payload.session_id;
    if (!sid) return true;
    return sid === getActiveSessionId();
}

function buildHistoryUrl() {
    const sid = getActiveSessionId();
    if (sid && sid !== 'default') {
        return '/history?session_id=' + encodeURIComponent(sid);
    }
    return '/history';
}

function buildClearUrl() {
    const sid = getActiveSessionId();
    if (sid && sid !== 'default') {
        return '/clear?session_id=' + encodeURIComponent(sid);
    }
    return '/clear';
}

async function loadActivePlanForSession(sessionId, current = () => true) {
    const sid = sessionId || getActiveSessionId();
    try {
        const res = await fetch('/api/plans/active?session_id=' + encodeURIComponent(sid || 'default'));
        if (!current()) return;
        if (res.ok) {
            const data = await res.json();
            if (!current()) return;
            if (data && data.plan) {
                updatePlanPanel(data.plan);
            } else {
                updatePlanPanel(null);
            }
        }
    } catch (err) {
        console.error('Failed to load active plan:', err);
    }
}

const PERSONA_PREVIEW_FALLBACK = 'custom';
const PERSONA_PREVIEW_KEYS = new Set([
    'evil', 'friend', 'mcp', 'mistress', 'neutral', 'professional', 'psycho',
    'punk', 'secretary', 'servant', 'terminator', 'thinker',
]);
const PERSONA_DESCRIPTION_KEYS = new Set([
    'evil', 'friend', 'mcp', 'mistress', 'neutral', 'professional', 'psycho',
    'punk', 'secretary', 'servant', 'terminator', 'thinker',
]);
function personaPreviewImageUrl(key) {
    return `/img/personas/${key}.png?v=${window.PERSONA_ASSET_VERSION || window.BUILD_VERSION || window.AURAGO_BUILD_VERSION || 'dev'}`;
}

function personaPreviewKey(name, isCore) {
    const key = String(name || '').toLowerCase();
    if (!isCore) return PERSONA_PREVIEW_FALLBACK;
    return PERSONA_PREVIEW_KEYS.has(key) ? key : PERSONA_PREVIEW_FALLBACK;
}

function personaDescriptionKey(name, isCore) {
    const key = String(name || '').toLowerCase();
    if (!isCore || !PERSONA_DESCRIPTION_KEYS.has(key)) return 'chat.persona_description_custom';
    return `chat.persona_description_${key}`;
}

function setActivePersonaIconKey(previewKey) {
    const key = previewKey || PERSONA_PREVIEW_FALLBACK;
    window._activePersonaIconKey = key;
    window._activePersonaImageUrl = personaPreviewImageUrl(key);
    const currentIcon = document.getElementById('personality-current-icon');
    if (currentIcon) currentIcon.src = personaIconUrl(key);
    document.querySelectorAll('.avatar.bot .persona-avatar-img').forEach(img => {
        img.src = personaPreviewImageUrl(key);
        img.dataset.personaIcon = key;
    });
    if (window.ChatRobotMascot && typeof window.ChatRobotMascot.setPersonaKey === 'function') {
        window.ChatRobotMascot.setPersonaKey(key);
    }
    window.dispatchEvent(new CustomEvent('aurago:persona-icon-change', { detail: { key } }));
}

function showPersonaPreview(previewKey, descriptionKey) {
    const personaPreview = document.getElementById('personality-preview');
    const img = document.getElementById('personality-preview-image');
    const description = document.getElementById('personality-preview-description');
    if (!personaPreview || !img) return;
    const key = previewKey || PERSONA_PREVIEW_FALLBACK;
    const textKey = descriptionKey || 'chat.persona_description_custom';
    const translated = t(textKey);
    const fallback = t('chat.persona_description_custom');
    const text = translated && translated !== textKey ? translated : fallback;
    const url = personaPreviewImageUrl(key);
    if (img.dataset.personaPreviewKey !== key) {
        img.dataset.personaPreviewKey = key;
        img.src = url;
    }
    if (description) description.textContent = text;
    personaPreview.hidden = false;
}

function hidePersonaPreview() {
    const personaPreview = document.getElementById('personality-preview');
    if (personaPreview) personaPreview.hidden = true;
}

window._hidePersonalityPreview = hidePersonaPreview;
window._setActivePersonaIconKey = setActivePersonaIconKey;

window.onSessionSwitch = async function (sessionId) {
    const generation = ++historyGeneration;
    _httpResponseRendered = false;
    _fetchConnectionLost = false;
    if (typeof userInput !== 'undefined' && userInput) userInput.disabled = false;
    if (typeof sendBtn !== 'undefined' && sendBtn) sendBtn.disabled = false;
    if (typeof stopBtn !== 'undefined' && stopBtn) stopBtn.disabled = true;
    if (typeof agentStatusDiv !== 'undefined' && agentStatusDiv) chatSetHidden(agentStatusDiv, true);
    window.AuraChatActivity?.emit('idle');
    const current = () => generation === historyGeneration && sessionId === getActiveSessionId();
    if (typeof window.handleVaultSecretSessionChange === 'function') {
        await window.handleVaultSecretSessionChange(sessionId);
    }
    if (!current()) return;
    chatContent.innerHTML = '';
    conversation = [];
    hideTodoPanel();
    try {
        const url = sessionId && sessionId !== 'default'
            ? '/history?session_id=' + encodeURIComponent(sessionId)
            : '/history';
        const res = await fetch(url);
        if (!current()) return;
        if (res.ok) {
            const history = await res.json();
            if (!current()) return;
            if (history && history.length > 0) {
                if (window.ChatRobotMascot && typeof window.ChatRobotMascot.anchorImmediately === 'function') {
                    window.ChatRobotMascot.anchorImmediately();
                }
                await renderHistoryMessagesBatched(history, current);
            } else {
                if (current()) appendMessage('assistant', t('chat.greeting'));
            }
        }
    } catch (err) {
        if (current()) {
            console.error('Failed to load session history:', err);
            appendMessage('assistant', t('chat.greeting'));
        }
    }
    if (current()) await loadActivePlanForSession(sessionId, current);
};

function chatSystemNotificationText(note) {
    if (note.type === 'security_advisory' && note.data && note.data.code === 'horizon_optional') {
        const modelBytes = Number(note.data.download_bytes);
        const runtimeBytes = Number(note.data.runtime_bytes);
        if (Number.isFinite(modelBytes) && modelBytes > 0 && Number.isFinite(runtimeBytes) && runtimeBytes >= 0) {
            const body = t('chat.horizon_optional_body')
                .replace('{{model_mb}}', String(Math.ceil(modelBytes / 1e6)))
                .replace('{{runtime_mb}}', String(Math.ceil(runtimeBytes / 1e6)));
            return t('chat.system_notification_prefix') + '**' + t('chat.horizon_optional_title') + '**\n\n' + body;
        }
    }
    const prefix = note.type === 'morning_briefing'
        ? t('chat.system_briefing_prefix') : t('chat.system_notification_prefix');
    const title = note.title ? `**${note.title}**\n\n` : '';
    return prefix + title + note.message;
}

// The optional-protection advisory waits until the conversation is under way (~3 exchanges).
const CHAT_ADVISORY_MIN_HISTORY = 6;

function chatAdvisoryDeferred(note, historyCount) {
    return !!note && note.type === 'security_advisory' && !!note.data && note.data.code === 'horizon_optional' &&
        !(Number(historyCount) >= CHAT_ADVISORY_MIN_HISTORY);
}

async function loadChatSystemNotifications(current = () => true, options = {}) {
    try {
        const res = await fetch('/api/system/notifications');
        if (!res.ok || !current()) return;
        const payload = await res.json();
        const notes = Array.isArray(payload.notifications) ? payload.notifications : [];
        const ids = [];
        for (const note of notes) {
            if (!current()) break;
            if (!note || typeof note.message !== 'string' || !note.message.trim()) continue;
            // Deferred notes are neither shown nor marked read, so they stay pending for a later visit.
            if (options.deferOptionalAdvisories && chatAdvisoryDeferred(note, 0)) continue;
            try {
                const previous = chatContent.lastElementChild;
                // Display-only: system advisories never enter conversation or model history.
                appendMessage('system', chatSystemNotificationText(note));
                const id = Number(note.id);
                if (chatContent.lastElementChild !== previous) {
                    if (note.type === 'security_advisory' && note.data && note.data.code === 'horizon_optional') {
                        // This application-owned action has a fixed destination, independent of source Markdown.
                        const action = document.createElement('a');
                        action.href = '/config#guardian';
                        action.textContent = t('chat.horizon_optional_settings');
                        action.target = '_blank';
                        action.rel = 'noopener noreferrer';
                        const paragraph = document.createElement('p');
                        paragraph.appendChild(action);
                        chatContent.lastElementChild.querySelector('.bubble').appendChild(paragraph);
                    }
                    if (Number.isInteger(id) && id > 0) ids.push(id);
                }
            } catch (err) {
                console.warn('Failed to display system notification:', err);
            }
        }
        if (ids.length > 0) {
            const read = await fetch('/api/system/notifications/read', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ ids })
            });
            if (!read.ok) console.warn('System notification acknowledgement failed:', read.status);
        }
    } catch (err) {
        console.error('Failed to load notifications:', err);
    }
}

async function initPage() {
    const generation = historyGeneration;
    applyI18n();
    if (window.SessionDrawer) {
        window.SessionDrawer.init();
    }
    try {
        const authRes = await fetch('/api/auth/status');
        if (authRes.ok) {
            const authData = await authRes.json();
            if (authData.enabled) {
                const lb = document.getElementById('logout-btn');
                const rl = document.getElementById('radialLogout');
                chatSetHidden(lb, false);
                chatSetHidden(rl, false);
            }
        }
    } catch (e) { }
    let historyCount = 0;
    try {
        const res = await fetch(buildHistoryUrl());
        if (res.ok) {
            const history = await res.json();
            historyCount = Array.isArray(history) ? history.length : 0;
            if (generation === historyGeneration && history && history.length > 0) {
                if (window.ChatRobotMascot && typeof window.ChatRobotMascot.anchorImmediately === 'function') {
                    window.ChatRobotMascot.anchorImmediately();
                }
                chatContent.innerHTML = '';
                await renderHistoryMessagesBatched(history, () => generation === historyGeneration);
            }
        }
    } catch (err) {
        console.error("Failed to load history:", err);
    }
    const planGeneration = historyGeneration;
    await loadActivePlanForSession(getActiveSessionId(), () => planGeneration === historyGeneration);
    await loadChatSystemNotifications(() => generation === historyGeneration, {
        deferOptionalAdvisories: historyCount < CHAT_ADVISORY_MIN_HISTORY
    });
    try {
        const res = await fetch('/api/personalities');
        if (res.ok) {
            const data = await res.json();
            const btn = document.getElementById('personality-select');
            const dropdown = document.getElementById('personality-dropdown');
            const label = document.getElementById('personality-label');
            if (btn && dropdown) {
                dropdown.innerHTML = '';
                function showPersonaPreviewFromOption(event) {
                    const opt = event.target.closest('.personality-option');
                    if (!opt || !dropdown.contains(opt)) return;
                    showPersonaPreview(opt.dataset.previewKey, opt.dataset.descriptionKey);
                }
                data.personalities.forEach(p => {
                    const opt = document.createElement('button');
                    opt.type = 'button';
                    opt.className = 'personality-option';
                    opt.dataset.value = p.name;
                    const previewKey = personaPreviewKey(p.name, p.core);
                    opt.dataset.previewKey = previewKey;
                    opt.dataset.descriptionKey = personaDescriptionKey(p.name, p.core);
                    opt.setAttribute('role', 'option');
                    const icon = document.createElement('img');
                    icon.className = 'personality-option-icon persona-option-avatar';
                    icon.src = `/img/persona-icons/${previewKey}.png?v=${window.PERSONA_ASSET_VERSION || window.BUILD_VERSION || window.AURAGO_BUILD_VERSION || 'dev'}`;
                    icon.alt = '';
                    icon.width = 32;
                    icon.height = 32;
                    icon.decoding = 'async';
                    opt.appendChild(icon);
                    const lbl = document.createElement('span');
                    lbl.className = 'personality-option-label';
                    lbl.textContent = p.name.charAt(0).toUpperCase() + p.name.slice(1);
                    opt.appendChild(lbl);
                    if (p.name === data.active) {
                        opt.classList.add('active');
                        opt.setAttribute('aria-selected', 'true');
                        if (label) label.textContent = p.name.charAt(0).toUpperCase() + p.name.slice(1);
                        setActivePersonaIconKey(opt.dataset.previewKey);
                    }
                    opt.addEventListener('click', () => {
                        if (typeof window._selectPersonality === 'function') {
                            window._selectPersonality(p.name);
                        }
                    });
                    dropdown.appendChild(opt);
                });
                dropdown.addEventListener('mouseover', showPersonaPreviewFromOption);
                dropdown.addEventListener('mousemove', showPersonaPreviewFromOption);
                dropdown.addEventListener('focusin', showPersonaPreviewFromOption);
                dropdown.addEventListener('mouseleave', hidePersonaPreview);
            }
        }
    } catch (err) {
        console.error("Failed to load personalities:", err);
    }
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initPage);
} else {
    initPage();
}
