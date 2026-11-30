(function () {
    'use strict';

    const instances = new Map();
    let instanceSequence = 0;
    const dialKeys = [
        ['1', ''],
        ['2', 'ABC'],
        ['3', 'DEF'],
        ['4', 'GHI'],
        ['5', 'JKL'],
        ['6', 'MNO'],
        ['7', 'PQRS'],
        ['8', 'TUV'],
        ['9', 'WXYZ'],
        ['*', ''],
        ['0', '+'],
        ['#', '']
    ];
    const dtmfFrequencies = {
        1: [697, 1209], 2: [697, 1336], 3: [697, 1477],
        4: [770, 1209], 5: [770, 1336], 6: [770, 1477],
        7: [852, 1209], 8: [852, 1336], 9: [852, 1477],
        '*': [941, 1209], 0: [941, 1336], '#': [941, 1477]
    };

    function text(instance, key, fallback, params) {
        const translationKey = 'desktop.sip_phone_' + key;
        const value = instance.context.t(translationKey, params || {});
        return value === translationKey ? fallback : value;
    }

    function sharedText(instance, key, fallback, params) {
        const translationKey = 'desktop.' + key;
        const value = instance.context.t(translationKey, params || {});
        return value === translationKey ? fallback : value;
    }

    function focusAttribute(instance, key) {
        return ` data-sip-focus-key="${instance.context.esc(String(key))}"`;
    }

    function emptyStateMarkup(instance, icon, title, detail, action, hidden, emptyKey) {
        return `<div class="sip-phone-empty-state" role="status"${emptyKey ? ` data-sip-contact-empty="${instance.context.esc(emptyKey)}"` : ''}${hidden ? ' hidden' : ''}>
            <span class="sip-phone-empty-icon" aria-hidden="true">${instance.context.iconMarkup(icon, '•', 'sip-phone-glyph', 22)}</span>
            <strong>${instance.context.esc(title)}</strong>
            ${detail ? `<p>${instance.context.esc(detail)}</p>` : ''}
            ${action || ''}
        </div>`;
    }

    function launchDial(context) {
        return context && typeof context.dial === 'string' ? context.dial.trim() : '';
    }

    function normalizeParty(value) {
        let result = String(value || '').trim().toLowerCase();
        if (result.startsWith('sip:')) result = result.slice(4);
        return result.replace(/[\s().-]/g, '');
    }

    function contactDisplayName(contact) {
        const name = String(contact && contact.name || '').trim();
        if (name) return name;
        return [contact && contact.first_name, contact && contact.last_name]
            .filter(Boolean)
            .map(part => String(part).trim())
            .filter(Boolean)
            .join(' ');
    }

    function contactName(instance, remoteParty) {
        const target = normalizeParty(remoteParty);
        const user = target.includes('@') ? target.split('@')[0] : target;
        const contact = instance.contacts.find(item => {
            const candidates = [item.sip_address, item.email, item.phone, item.mobile]
                .filter(Boolean)
                .map(normalizeParty);
            return candidates.some(candidate => candidate === target || candidate === user);
        });
        return contact ? contactDisplayName(contact) : '';
    }

    function partyLabel(instance, remoteParty) {
        return contactName(instance, remoteParty) || String(remoteParty || text(instance, 'unknown_party', 'Unknown caller'));
    }

    function avatarHue(label) {
        const value = String(label || '');
        let hash = 0;
        for (let index = 0; index < value.length; index += 1) {
            hash = (hash * 31 + value.charCodeAt(index)) >>> 0;
        }
        return hash % 360;
    }

    function initialOf(label) {
        const first = Array.from(String(label || '').trim())[0];
        return first ? first.toUpperCase() : '?';
    }

    function formatDuration(seconds) {
        const value = Math.max(0, Number(seconds) || 0);
        const hours = Math.floor(value / 3600);
        const minutes = Math.floor((value % 3600) / 60);
        const remainder = Math.floor(value % 60);
        return hours
            ? [hours, minutes, remainder].map(part => String(part).padStart(2, '0')).join(':')
            : [minutes, remainder].map(part => String(part).padStart(2, '0')).join(':');
    }

    function callDuration(call) {
        if (!call || !call.answered_at) return 0;
        const end = call.ended_at ? new Date(call.ended_at).getTime() : Date.now();
        return Math.max(0, Math.floor((end - new Date(call.answered_at).getTime()) / 1000));
    }

    function callTime(call) {
        const value = new Date(call.started_at);
        return Number.isNaN(value.getTime()) ? '' : value.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    function backspaceGlyph() {
        return '<svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M8.2 5h10.3a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H8.2L2 12l6.2-7z" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"/><path d="m11 9.2 5.6 5.6m0-5.6L11 14.8" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>';
    }

    function ensureToneContext(instance) {
        const AudioContextClass = window.AudioContext || window.webkitAudioContext;
        if (!AudioContextClass) return null;
        if (!instance.toneContext) {
            try {
                instance.toneContext = new AudioContextClass();
            } catch (_) {
                return null;
            }
        }
        if (instance.toneContext.state === 'suspended') instance.toneContext.resume().catch(() => {});
        return instance.toneContext;
    }

    function startKeyTone(instance, digit) {
        const frequencies = dtmfFrequencies[digit];
        const context = ensureToneContext(instance);
        if (!frequencies || !context) return null;
        stopKeyTone(instance);
        const gain = context.createGain();
        gain.gain.setValueAtTime(0, context.currentTime);
        gain.gain.linearRampToValueAtTime(0.16, context.currentTime + 0.006);
        gain.connect(context.destination);
        const oscillators = frequencies.map(frequency => {
            const oscillator = context.createOscillator();
            oscillator.type = 'sine';
            oscillator.frequency.value = frequency;
            oscillator.connect(gain);
            oscillator.start();
            return oscillator;
        });
        const tone = { gain, oscillators, timeout: null, startedAt: context.currentTime };
        tone.timeout = setTimeout(() => stopKeyTone(instance, tone), 650);
        instance.keyTone = tone;
        return tone;
    }

    function stopKeyTone(instance, expectedTone) {
        const tone = instance.keyTone;
        const context = instance.toneContext;
        if (!tone || (expectedTone && tone !== expectedTone) || !context) return;
        instance.keyTone = null;
        clearTimeout(tone.timeout);
        const stopAt = Math.max(context.currentTime + 0.02, tone.startedAt + 0.07);
        tone.gain.gain.cancelScheduledValues(context.currentTime);
        tone.gain.gain.setValueAtTime(tone.gain.gain.value, context.currentTime);
        tone.gain.gain.linearRampToValueAtTime(0, stopAt);
        tone.oscillators.forEach(oscillator => {
            try {
                oscillator.stop(stopAt + 0.02);
            } catch (_) {}
        });
    }

    function wireKeyTones(instance, button) {
        button.addEventListener('pointerdown', () => {
            if (button.disabled) return;
            instance.keyToneFromPointer = true;
            startKeyTone(instance, button.dataset.sipDigit);
        });
        button.addEventListener('pointerup', () => stopKeyTone(instance));
        button.addEventListener('pointerleave', () => {
            instance.keyToneFromPointer = false;
            stopKeyTone(instance);
        });
        button.addEventListener('pointercancel', () => {
            instance.keyToneFromPointer = false;
            stopKeyTone(instance);
        });
    }

    function callIdentity(call) {
        if (!call) return '';
        return 'call:' + String(call.id || [call.remote_party, call.started_at].join(':'));
    }

    function viewIdentity(instance, snapshot) {
        return callIdentity(snapshot.call) || 'tab:' + (instance.tab || 'keypad');
    }

    function volumeValue(snapshot) {
        const value = Number(snapshot && snapshot.preferences && snapshot.preferences.volume);
        return Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    }

    function syncVolumeInput(input, value, instance) {
        if (!input) return;
        input.value = String(value);
        input.setAttribute('aria-valuetext', `${Math.round(value * 100)} %`);
    }

    function captureViewState(instance) {
        const active = document.activeElement;
        const owned = !!(active && active !== document.body && instance.host.contains(active));
        const focusNode = owned ? active.closest('[data-sip-focus-key]') : null;
        const focusKey = focusNode && instance.host.contains(focusNode) ? focusNode.dataset.sipFocusKey : '';
        let selection = null;
        if (owned && active && typeof active.selectionStart === 'number') {
            try {
                selection = {
                    start: active.selectionStart,
                    end: active.selectionEnd,
                    direction: active.selectionDirection || 'none'
                };
            } catch (_) {}
        }
        const scrollHost = instance.host.querySelector('.sip-phone-view, .sip-phone-active-call');
        return {
            key: instance.renderedViewKey || '',
            owned,
            focusKey,
            selection,
            scrollTop: scrollHost ? scrollHost.scrollTop : 0
        };
    }

    function findFocusTarget(instance, key) {
        if (!key) return null;
        return Array.from(instance.host.querySelectorAll('[data-sip-focus-key]'))
            .find(element => element.dataset.sipFocusKey === key) || null;
    }

    function focusElement(element) {
        if (!element) return;
        try {
            element.focus({ preventScroll: true });
        } catch (_) {
            element.focus();
        }
    }

    function restoreViewState(instance, state, snapshot) {
        if (!state.owned) return;
        if (state.key && state.key === instance.renderedViewKey) {
            const target = findFocusTarget(instance, state.focusKey);
            if (target && !target.disabled) {
                focusElement(target);
                if (state.selection && typeof target.setSelectionRange === 'function') {
                    try {
                        target.setSelectionRange(state.selection.start, state.selection.end, state.selection.direction);
                    } catch (_) {}
                }
            }
            const scrollHost = instance.host.querySelector('.sip-phone-view, .sip-phone-active-call');
            if (scrollHost) scrollHost.scrollTop = state.scrollTop;
            return;
        }
        const wasCall = state.key.startsWith('call:');
        const isCall = !!snapshot.call;
        if (wasCall === isCall) return;
        const incoming = isCall && snapshot.call.direction === 'inbound' && snapshot.call.state === 'ringing' && !snapshot.observer;
        const fallback = isCall
            ? (incoming ? '[data-sip-phone-action="answer"]' : '[data-sip-focus-key="call-status"]')
            : '[data-sip-phone-action="dial"]';
        focusElement(instance.host.querySelector(fallback));
    }

    function cancelLongPress(instance) {
        if (!instance.longPress) return;
        clearTimeout(instance.longPress.timer);
        instance.longPress = null;
    }

    function render(instance, snapshot) {
        if (!instance.host || !instance.host.isConnected) return;
        const appState = snapshot.appState || {};
        const status = appState.status || {};
        const call = snapshot.call;
        const capabilities = appState.capabilities || {};
        const viewState = captureViewState(instance);
        const nextViewKey = viewIdentity(instance, snapshot);
        const nextCallID = call ? String(call.id || '') : '';
        if (nextCallID !== instance.callID) {
            instance.keypadOpen = false;
            instance.callID = nextCallID;
        }
        instance.snapshot = snapshot;
        instance.renderedViewKey = nextViewKey;
        if (instance.suppressVolumeRender) {
            syncVolumeInput(instance.host.querySelector('[data-sip-phone="volume"]'), volumeValue(snapshot), instance);
            return;
        }
        cancelLongPress(instance);
        stopKeyTone(instance);
        instance.keyToneFromPointer = false;
        instance.host.innerHTML = `
            <div class="sip-phone ${call ? 'has-call' : ''} ${call && call.state === 'ringing' ? 'is-ringing' : ''}">
                <div class="sip-phone-audio-viz" aria-hidden="true">
                    <div class="sip-phone-viz-ring sip-phone-viz-mic"></div>
                    <div class="sip-phone-viz-ring sip-phone-viz-speaker"></div>
                </div>
                <div class="sip-phone-device">
                    <span class="sip-phone-hw sip-phone-hw-mute" aria-hidden="true"></span>
                    <span class="sip-phone-hw sip-phone-hw-vol-up" aria-hidden="true"></span>
                    <span class="sip-phone-hw sip-phone-hw-vol-down" aria-hidden="true"></span>
                    <span class="sip-phone-hw sip-phone-hw-power" aria-hidden="true"></span>
                    <div class="sip-phone-screen-clip">
                        <div class="sip-phone-screen">
                            <div class="sip-phone-wallpaper"></div>
                            ${renderStatusBar(instance, status, call)}
                            ${call ? renderActiveCall(instance, snapshot) : renderViews(instance, snapshot, capabilities, status)}
                            <div class="sip-phone-glare" aria-hidden="true"></div>
                        </div>
                    </div>
                </div>
            </div>`;
        wireEvents(instance);
        syncVolumeInput(instance.host.querySelector('[data-sip-phone="volume"]'), volumeValue(snapshot), instance);
        updateDuration(instance);
        restoreViewState(instance, viewState, snapshot);
    }

    function renderStatusBar(instance, status, call) {
        const level = !status.enabled ? 0 : (status.registered ? 4 : 1);
        return `<header class="sip-phone-statusbar">
            <span class="sip-phone-clock" data-sip-phone-clock>${instance.context.esc(new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}</span>
            <div class="sip-phone-island">${call
                ? `<span class="sip-phone-island-live" aria-hidden="true"><span class="sip-phone-island-pulse"></span><span class="sip-phone-island-label">${instance.context.esc(partyLabel(instance, call.remote_party))}</span></span>`
                : '<span class="sip-phone-island-camera" aria-hidden="true"></span>'}</div>
            <span class="sip-phone-status-right">
                <span class="sip-phone-signal" aria-hidden="true">${[1, 2, 3, 4].map(bar => `<i class="${bar <= level ? 'is-on' : ''}"></i>`).join('')}</span>
                <span class="sip-phone-carrier">${instance.context.esc(text(instance, 'carrier', 'AuraGo'))}</span>
                <span class="sip-phone-battery" aria-hidden="true"><i></i></span>
            </span>
        </header>`;
    }

    function renderViews(instance, snapshot, capabilities, status) {
        const tab = instance.tab || 'keypad';
        let view;
        if (tab === 'favorites') view = renderFavoritesView(instance, (snapshot.preferences || {}).favorites || []);
        else if (tab === 'recents') view = renderHistory(instance, (snapshot.appState || {}).recent_calls || []);
        else if (tab === 'contacts') view = renderContactsView(instance);
        else if (tab === 'settings') view = renderSettingsView(instance, snapshot, status);
        else view = renderKeypadView(instance, snapshot, capabilities, status);
        return `<div class="sip-phone-views" id="${instance.domID}-panel" role="tabpanel" aria-labelledby="${instance.domID}-tab-${tab}" tabindex="0"${focusAttribute(instance, 'panel:' + tab)}>${view}</div>
            ${renderTabBar(instance, tab)}
            <div class="sip-phone-home" aria-hidden="true"></div>`;
    }

    function renderTabBar(instance, active) {
        const tabs = [
            ['favorites', 'star', 'F', text(instance, 'favorites', 'Favorites')],
            ['recents', 'clock', 'R', text(instance, 'tab_recents', 'Recents')],
            ['contacts', 'users', 'C', text(instance, 'contacts', 'Contacts')],
            ['keypad', 'grid', 'K', text(instance, 'keypad', 'Keypad')],
            ['settings', 'settings', 'S', text(instance, 'settings', 'Settings')]
        ];
        return `<nav class="sip-phone-tabbar" role="tablist" aria-label="${instance.context.esc(text(instance, 'app_name', 'Phone'))}">${tabs.map(([id, icon, fallback, label]) => `
            <button type="button" id="${instance.domID}-tab-${id}" data-sip-tab="${id}"${focusAttribute(instance, 'tab:' + id)} class="${id === active ? 'is-active' : ''}" role="tab" aria-selected="${id === active}" aria-controls="${instance.domID}-panel" tabindex="${id === active ? '0' : '-1'}">
                ${instance.context.iconMarkup(icon, fallback, 'sip-phone-glyph', 22)}<span>${instance.context.esc(label)}</span>
            </button>`).join('')}
        </nav>`;
    }

    function setupBlocker(instance, snapshot) {
        const appState = snapshot.appState || {};
        const blockers = appState.blockers || [];
        if (!snapshot.secureContext) return ['insecure_context', text(instance, 'insecure_context', 'Open AuraGo over HTTPS or localhost to use the microphone.')];
        if (blockers.includes('disabled')) return ['disabled', text(instance, 'disabled_detail', 'Enable the SIP endpoint before using the phone.')];
        if (blockers.includes('readonly')) return ['readonly', text(instance, 'readonly_detail', 'SIP is in read-only mode. Calling controls are disabled.')];
        if (blockers.includes('browser_media_disabled')) return ['browser_media_disabled', text(instance, 'browser_media_disabled_detail', 'Enable browser media for the Virtual Desktop phone.')];
        if (blockers.includes('browser_media_restart_required')) return ['browser_media_restart_required', text(instance, 'browser_media_restart_required_detail', 'Restart AuraGo to apply the saved browser media settings.')];
        if (blockers.includes('outbound_policy_migration_required')) return ['outbound_policy_migration_required', text(instance, 'outbound_policy_migration_required_detail', 'Replace legacy wildcard outbound rules with exact destinations in SIP settings.')];
        if (blockers.includes('not_registered')) return ['not_registered', text(instance, 'not_registered_detail', 'The SIP account is not registered yet. Check the account and PBX connection.')];
        if (blockers.includes('outbound_disabled')) return ['outbound_disabled', text(instance, 'outbound_disabled_detail', 'Outgoing calls are not enabled or no allowed destinations are configured.')];
        return null;
    }

    function renderKeypadView(instance, snapshot, capabilities, status) {
        const blocker = setupBlocker(instance, snapshot);
        const disabled = blocker || !capabilities.dial;
        const preparing = snapshot.phase === 'preparing' && !disabled;
        const registered = !!status.registered;
        const favorites = (snapshot.preferences || {}).favorites || [];
        const saved = favorites.some(item => normalizeParty(item.target) === normalizeParty(instance.target));
        const state = status.enabled
            ? (registered ? text(instance, 'registered', 'Registered') : text(instance, 'not_registered', 'Not registered'))
            : text(instance, 'disabled', 'Disabled');
        return `<section class="sip-phone-view sip-phone-view-keypad">
            <div class="sip-phone-account-pill"><span class="sip-phone-status-dot ${registered ? 'is-ready' : ''}" aria-hidden="true"></span><span>${instance.context.esc(state)}</span></div>
            ${blocker ? `<div class="sip-phone-blocker" data-blocker="${instance.context.esc(blocker[0])}" role="status">
                <strong>${instance.context.esc(text(instance, 'unavailable', 'Calling is unavailable'))}</strong>
                <span>${instance.context.esc(blocker[1])}</span>
                <a href="/config#sip" target="_blank" rel="noopener">${instance.context.esc(text(instance, 'open_configuration', 'Open Configuration → SIP Phone'))}</a>
            </div>` : ''}
            ${snapshot.error ? `<div class="sip-phone-inline-error" role="alert">${instance.context.esc(snapshot.error)}</div>` : ''}
            <div class="sip-phone-target">
                <button type="button" data-sip-phone-action="favorite"${focusAttribute(instance, 'favorite')} class="${saved ? 'is-saved' : ''}" aria-label="${instance.context.esc(text(instance, 'add_favorite', 'Add to favorites'))}" aria-pressed="${saved}" title="${instance.context.esc(saved ? sharedText(instance, 'saved', 'Saved') : text(instance, 'add_favorite', 'Add to favorites'))}" ${disabled ? 'disabled' : ''}>${instance.context.iconMarkup('star', 'F', 'sip-phone-glyph', 15)}</button>
                <input type="text" data-sip-phone="target"${focusAttribute(instance, 'target')} value="${instance.context.esc(instance.target)}"
                    aria-label="${instance.context.esc(text(instance, 'dial_prompt', 'Enter a SIP number or name'))}"
                    placeholder="${instance.context.esc(text(instance, 'target_placeholder', 'SIP number or name'))}"
                    inputmode="text" autocapitalize="off" enterkeyhint="dial" autocomplete="off" spellcheck="false" ${disabled ? 'disabled' : ''}>
                <button type="button" data-sip-phone-action="clear"${focusAttribute(instance, 'clear')} aria-label="${instance.context.esc(text(instance, 'clear', 'Clear'))}" ${disabled ? 'disabled' : ''}>×</button>
            </div>
            ${renderKeypad(instance, disabled, false)}
            <div class="sip-phone-call-row">
                <span aria-hidden="true"></span>
                <button type="button" class="sip-phone-call-button${preparing ? ' is-preparing' : ''}" data-sip-phone-action="dial"${focusAttribute(instance, 'dial')} aria-busy="${preparing}" aria-disabled="${preparing || !!disabled}" ${disabled ? 'disabled' : ''}>
                    ${instance.context.iconMarkup('phone', 'P', 'sip-phone-glyph', 30)}
                    <span>${instance.context.esc(text(instance, preparing ? 'preparing' : 'call', preparing ? 'Preparing…' : 'Call'))}</span>
                </button>
                <button type="button" class="sip-phone-backspace" data-sip-phone-action="backspace"${focusAttribute(instance, 'backspace')} aria-label="${instance.context.esc(text(instance, 'backspace', 'Delete'))}" ${disabled ? 'disabled' : ''}>${backspaceGlyph()}</button>
            </div>
            ${blocker ? '' : `<p class="sip-phone-ready">${instance.context.esc(disabled ? text(instance, 'unavailable', 'Calling is unavailable') : text(instance, 'ready', 'Ready to call'))}</p>`}
        </section>`;
    }

    function renderKeypad(instance, disabled, compact) {
        return `<div class="sip-phone-keypad ${compact ? 'is-compact' : ''}">
            ${dialKeys.map(([digit, letters]) => `<button type="button" data-sip-digit="${digit}"${focusAttribute(instance, 'digit:' + digit)} ${disabled ? 'disabled' : ''}>
                <strong>${digit}</strong><small>${letters || '&nbsp;'}</small>
            </button>`).join('')}
        </div>`;
    }

    function renderFavoritesView(instance, favorites) {
        return `<section class="sip-phone-view sip-phone-view-favorites">
            <div class="sip-phone-view-header"><h2>${instance.context.esc(text(instance, 'favorites', 'Favorites'))}</h2><span class="sip-phone-count-badge">${favorites.length}/24</span></div>
            <div class="sip-phone-favorite-list">
                ${favorites.length
                    ? favorites.map((favorite, index) => {
                        const label = String(favorite.label || favorite.target);
                        return `<button type="button" data-sip-favorite="${index}"${focusAttribute(instance, 'favorite:' + normalizeParty(favorite.target))} title="${instance.context.esc(favorite.target)}">
                        <span class="sip-phone-avatar" style="--sip-hue:${avatarHue(label)}" aria-hidden="true">${instance.context.esc(initialOf(label))}</span>
                        <span><strong>${instance.context.esc(label)}</strong><small>${instance.context.esc(favorite.target)}</small></span>
                        <span aria-hidden="true">${instance.context.iconMarkup('phone', 'P', 'sip-phone-glyph', 14)}</span>
                    </button>`;
                    }).join('')
                    : emptyStateMarkup(instance, 'star', text(instance, 'favorites', 'Favorites'), text(instance, 'favorites_empty', 'Save frequently used numbers for one-click calling.'))}
            </div>
        </section>`;
    }

    function contactEntries(instance) {
        const entries = [];
        (instance.contacts || []).forEach(contact => {
            const name = contactDisplayName(contact);
            if (!name) return;
            [['phone', text(instance, 'phone_label', 'Phone')], ['mobile', text(instance, 'mobile_label', 'Mobile')]].forEach(([field, label]) => {
                const number = String(contact[field] || '').trim();
                if (number) entries.push({ name, number, label });
            });
        });
        return entries;
    }

    function contactsViewState(instance, entries, query, visible) {
        const visibleCount = Array.isArray(visible) ? visible.length : (Number(visible) || 0);
        if (instance.contactsStatus === 'loading' || instance.contactsStatus === 'idle') return 'loading';
        if (instance.contactsStatus === 'error') return 'error';
        if (instance.contactsStatus === 'ready') {
            if (!entries.length) return 'empty';
            if (query && !visibleCount) return 'no-results';
        }
        return 'ready';
    }

    function renderContactsView(instance) {
        const entries = contactEntries(instance);
        const query = String(instance.contactSearch || '').trim().toLowerCase();
        const visible = entries.filter(entry => !query || (entry.name + ' ' + entry.number).toLowerCase().includes(query));
        const loading = instance.contactsStatus === 'loading' || instance.contactsStatus === 'idle';
        const failed = instance.contactsStatus === 'error';
        const searchDisabled = !instance.contactsLoaded && entries.length === 0;
        const clearAction = `<button type="button" data-sip-phone-action="clear-contact-search" data-sip-contact-clear${focusAttribute(instance, 'clear-contact-search')}>${instance.context.esc(sharedText(instance, 'clear', 'Clear'))}</button>`;
        return `<section class="sip-phone-view sip-phone-view-contacts" data-sip-contacts-state="${contactsViewState(instance, entries, query, visible)}">
            <div class="sip-phone-view-header"><h2>${instance.context.esc(text(instance, 'contacts', 'Contacts'))}</h2><span class="sip-phone-count-badge" data-sip-contact-count>${visible.length}${query ? '/' + entries.length : ''}</span></div>
            <input type="text" class="sip-phone-contact-search" data-sip-phone="contact-search"${focusAttribute(instance, 'contact-search')} value="${instance.context.esc(instance.contactSearch)}"
                aria-label="${instance.context.esc(text(instance, 'contacts_search', 'Search contacts'))}"
                placeholder="${instance.context.esc(text(instance, 'contacts_search', 'Search contacts'))}"
                autocomplete="off" spellcheck="false" ${searchDisabled ? 'disabled' : ''}>
            ${loading ? `<div class="sip-phone-contact-notice is-loading" role="status"><span class="sip-phone-spinner" aria-hidden="true"></span><span>${instance.context.esc(sharedText(instance, 'loading', 'Loading...'))}</span></div>` : ''}
            ${failed ? `<div class="sip-phone-contact-notice is-error" role="alert"><span>${instance.context.esc(sharedText(instance, 'load_failed', 'Could not load this view.'))}</span><button type="button" data-sip-phone-action="retry-contacts" data-sip-contact-retry${focusAttribute(instance, 'retry-contacts')}>${instance.context.esc(sharedText(instance, 'retry', 'Retry'))}</button></div>` : ''}
            <div class="sip-phone-contact-list" aria-busy="${loading}">
                ${entries.map(entry => `<button type="button" data-sip-contact-dial="${instance.context.esc(entry.number)}" data-sip-contact-search="${instance.context.esc((entry.name + ' ' + entry.number).toLowerCase())}"${focusAttribute(instance, 'contact:' + normalizeParty(entry.number) + ':' + entry.name)} title="${instance.context.esc(entry.number)}"${query && !(entry.name + ' ' + entry.number).toLowerCase().includes(query) ? ' hidden' : ''}>
                    <span class="sip-phone-avatar" style="--sip-hue:${avatarHue(entry.name)}" aria-hidden="true">${instance.context.esc(initialOf(entry.name))}</span>
                    <span><strong>${instance.context.esc(entry.name)}</strong><small>${instance.context.esc(entry.label)} · ${instance.context.esc(entry.number)}</small></span>
                    <span aria-hidden="true">${instance.context.iconMarkup('phone', 'P', 'sip-phone-glyph', 14)}</span>
                </button>`).join('')}
            </div>
            ${emptyStateMarkup(instance, 'users', text(instance, 'contacts', 'Contacts'), text(instance, 'contacts_empty', 'No contacts with a phone number yet.'), '', !(instance.contactsStatus === 'ready' && !query && entries.length === 0), 'base')}
            ${emptyStateMarkup(instance, 'search', text(instance, 'contacts', 'Contacts'), text(instance, 'contacts_no_results', 'No contacts match your search.'), clearAction, !(instance.contactsStatus === 'ready' && entries.length > 0 && !!query && visible.length === 0), 'no-results')}
        </section>`;
    }

    function applyContactFilter(instance) {
        const input = instance.host.querySelector('[data-sip-phone="contact-search"]');
        if (!input) return;
        const query = String(input.value || '').trim().toLowerCase();
        instance.contactSearch = input.value || '';
        const entries = contactEntries(instance);
        let visibleCount = 0;
        instance.host.querySelectorAll('[data-sip-contact-dial]').forEach(row => {
            const visible = !query || (row.dataset.sipContactSearch || '').includes(query);
            row.hidden = !visible;
            if (visible) visibleCount += 1;
        });
        const count = instance.host.querySelector('[data-sip-contact-count]');
        if (count) count.textContent = `${visibleCount}${query ? '/' + entries.length : ''}`;
        const section = instance.host.querySelector('[data-sip-contacts-state]');
        if (section) section.dataset.sipContactsState = contactsViewState(instance, entries, query, visibleCount);
        const empty = instance.host.querySelector('[data-sip-contact-empty]');
        const noResults = instance.host.querySelector('[data-sip-contact-empty="no-results"]');
        if (empty) empty.hidden = !(instance.contactsStatus === 'ready' && !query && entries.length === 0);
        if (noResults) noResults.hidden = !(instance.contactsStatus === 'ready' && entries.length > 0 && !!query && visibleCount === 0);
    }

    function renderSettingsView(instance, snapshot, status) {
        const preferences = snapshot.preferences || {};
        const inputs = snapshot.devices.inputs || [];
        const outputs = snapshot.devices.outputs || [];
        const registered = !!status.registered;
        const state = status.enabled
            ? (registered ? text(instance, 'registered', 'Registered') : text(instance, 'not_registered', 'Not registered'))
            : text(instance, 'disabled', 'Disabled');
        return `<section class="sip-phone-view sip-phone-view-settings">
            <div class="sip-phone-view-header"><h2>${instance.context.esc(text(instance, 'settings', 'Settings'))}</h2></div>
            <div class="sip-phone-card">
                <h3>${instance.context.esc(text(instance, 'account', 'Account'))}</h3>
                <div class="sip-phone-account-row">
                    <span class="sip-phone-status-dot ${registered ? 'is-ready' : ''}" aria-hidden="true"></span>
                    <div><strong>${instance.context.esc(state)}</strong>
                        <small>${instance.context.esc(status.enabled ? (status.bind_address || '') : text(instance, 'configure_hint', 'Configure SIP to start calling.'))}</small>
                    </div>
                </div>
            </div>
            <div class="sip-phone-card">
                <h3>${instance.context.esc(text(instance, 'devices', 'Devices'))}</h3>
                <label class="sip-phone-row">
                    <span class="sip-phone-device-icon">${instance.context.iconMarkup('microphone', 'M', 'sip-phone-glyph', 16)}</span>
                    <span><strong>${instance.context.esc(text(instance, 'microphone', 'Microphone'))}</strong>
                        <select data-sip-phone="input-device"${focusAttribute(instance, 'input-device')} aria-label="${instance.context.esc(text(instance, 'microphone', 'Microphone'))}">
                            <option value="">${instance.context.esc(text(instance, 'system_default', 'System default'))}</option>
                            ${inputs.map((device, index) => `<option value="${instance.context.esc(device.deviceId)}" ${device.deviceId === preferences.input_device ? 'selected' : ''}>${instance.context.esc(device.label || text(instance, 'microphone_number', 'Microphone {number}', { number: index + 1 }))}</option>`).join('')}
                        </select>
                    </span>
                </label>
                <label class="sip-phone-row">
                    <span class="sip-phone-device-icon">${instance.context.iconMarkup('audio-player', 'S', 'sip-phone-glyph', 16)}</span>
                    <span><strong>${instance.context.esc(text(instance, 'speaker', 'Speaker'))}</strong>
                        ${snapshot.sinkSelectionSupported
                            ? `<select data-sip-phone="output-device"${focusAttribute(instance, 'output-device')} aria-label="${instance.context.esc(text(instance, 'speaker', 'Speaker'))}">
                                <option value="">${instance.context.esc(text(instance, 'system_default', 'System default'))}</option>
                                ${outputs.map((device, index) => `<option value="${instance.context.esc(device.deviceId)}" ${device.deviceId === preferences.output_device ? 'selected' : ''}>${instance.context.esc(device.label || text(instance, 'speaker_number', 'Speaker {number}', { number: index + 1 }))}</option>`).join('')}
                            </select>`
                            : `<small>${instance.context.esc(text(instance, 'speaker_browser_default', 'Browser default output'))}</small>`}
                    </span>
                </label>
                <label class="sip-phone-row sip-phone-ringtone">
                    <span class="sip-phone-device-icon">${instance.context.iconMarkup('audio', 'R', 'sip-phone-glyph', 16)}</span>
                    <span><strong>${instance.context.esc(text(instance, 'ringtone', 'Ringtone'))}</strong>
                        <input type="checkbox" data-sip-phone="ringtone"${focusAttribute(instance, 'ringtone')} ${preferences.ringtone_enabled !== false ? 'checked' : ''}>
                    </span>
                </label>
            </div>
            <div class="sip-phone-card">
                <a class="sip-phone-settings-link" href="/config#sip" target="_blank" rel="noopener"${focusAttribute(instance, 'open-configuration')}>
                    <span>${instance.context.esc(text(instance, 'open_configuration', 'Open Configuration → SIP Phone'))}</span>
                    ${instance.context.iconMarkup('settings', 'S', 'sip-phone-glyph', 16)}
                </a>
            </div>
        </section>`;
    }

    function renderActiveCall(instance, snapshot) {
        const call = snapshot.call;
        const name = partyLabel(instance, call.remote_party);
        const subtitle = name === call.remote_party ? '' : call.remote_party;
        const status = call.direction === 'outbound' && call.state === 'ringing'
            ? text(instance, 'outgoing_ringing', 'The other phone is ringing')
            : call.direction === 'outbound' && call.state === 'connecting'
                ? text(instance, 'calling', 'Calling…')
                : call.state === 'ringing'
                    ? text(instance, 'incoming_title', 'Incoming call')
                    : text(instance, 'call_active', 'Call active');
        const incomingRinging = call.direction === 'inbound' && call.state === 'ringing' && !snapshot.observer;
        const preparing = snapshot.phase === 'preparing';
        const callActive = call.state === 'active';
        return `<div class="sip-phone-active-call">
            ${snapshot.observer ? `<div class="sip-phone-observer" role="status">${instance.context.esc(text(instance, 'observer_mode', 'This tab cannot take over the call audio. You can still hang up here.'))}</div>` : ''}
            ${snapshot.error ? `<div class="sip-phone-inline-error" role="alert">${instance.context.esc(snapshot.error)}</div>` : ''}
            ${snapshot.audioPlaybackBlocked ? `<div class="sip-phone-audio-gate" role="status">
                <span>${instance.context.esc(text(instance, 'audio_blocked', 'The browser blocked call audio.'))}</span>
                <button type="button" data-sip-phone-action="enable-audio"${focusAttribute(instance, 'enable-audio')}>${instance.context.esc(text(instance, 'enable_audio', 'Enable sound'))}</button>
            </div>` : ''}
            <div class="sip-phone-call-avatar" style="--sip-hue:${avatarHue(name)}" aria-hidden="true">${instance.context.esc(initialOf(name))}</div>
            <p aria-live="polite"><span data-sip-focus-key="call-status" tabindex="-1">${instance.context.esc(status)}</span></p>
            <h1>${instance.context.esc(name)}</h1>
            ${subtitle ? `<span>${instance.context.esc(subtitle)}</span>` : ''}
            ${call.answered_at ? `<time data-sip-phone-duration>${formatDuration(callDuration(call))}</time>` : ''}
            ${incomingRinging ? `<div class="sip-phone-call-actions">
                <button type="button" class="sip-phone-call-action sip-phone-decline" data-sip-phone-action="reject"${focusAttribute(instance, 'reject')}>
                    <span aria-hidden="true">${instance.context.iconMarkup('phone', 'P', 'sip-phone-glyph', 27)}</span><span>${instance.context.esc(text(instance, 'reject', 'Reject'))}</span>
                </button>
                <button type="button" class="sip-phone-call-action sip-phone-answer${preparing ? ' is-preparing' : ''}" data-sip-phone-action="answer"${focusAttribute(instance, 'answer')} aria-busy="${preparing}" aria-disabled="${preparing}">
                    <span aria-hidden="true">${instance.context.iconMarkup('phone', 'P', 'sip-phone-glyph', 27)}</span><span>${instance.context.esc(text(instance, 'answer', 'Answer'))}</span>
                </button>
            </div>` : `<fieldset class="sip-phone-call-controls"${callActive ? '' : ' disabled'}>
                <button type="button" data-sip-phone-action="mute" class="${snapshot.muted ? 'is-active' : ''}" ${snapshot.observer ? 'disabled' : ''}${focusAttribute(instance, 'mute')} aria-label="${instance.context.esc(text(instance, 'mute', 'Mute'))}" aria-pressed="${snapshot.muted}" aria-disabled="${snapshot.observer || !callActive}">
                    ${instance.context.iconMarkup('microphone', 'M', 'sip-phone-glyph', 22)}<span>${instance.context.esc(text(instance, snapshot.muted ? 'unmute' : 'mute', snapshot.muted ? 'Unmute' : 'Mute'))}</span>
                </button>
                <button type="button" data-sip-phone-action="toggle-keypad" ${snapshot.observer ? 'disabled' : ''}${focusAttribute(instance, 'toggle-keypad')} aria-expanded="${instance.keypadOpen}" aria-controls="${instance.domID}-active-keypad" aria-disabled="${snapshot.observer || !callActive}">
                    ${instance.context.iconMarkup('grid', 'K', 'sip-phone-glyph', 22)}<span>${instance.context.esc(text(instance, 'keypad', 'Keypad'))}</span>
                </button>
            </fieldset>
            <label class="sip-phone-volume"><span>${instance.context.esc(text(instance, 'speaker_volume', 'Speaker volume'))}</span>
                <input type="range" data-sip-phone="volume" min="0" max="1" step="0.05" value="${Number(snapshot.preferences.volume || 0)}" ${snapshot.observer ? 'disabled' : ''}${focusAttribute(instance, 'volume')} aria-label="${instance.context.esc(text(instance, 'speaker_volume', 'Speaker volume'))}" aria-valuetext="${Math.round(volumeValue(snapshot) * 100)} %">
            </label>
            <div class="sip-phone-active-keypad" id="${instance.domID}-active-keypad" ${instance.keypadOpen ? '' : 'hidden'}>${renderKeypad(instance, snapshot.observer || !callActive, true)}</div>
            <button type="button" class="sip-phone-hangup" data-sip-phone-action="hangup"${focusAttribute(instance, 'hangup')}>
                ${instance.context.iconMarkup('phone', 'P', 'sip-phone-glyph', 27)}<span>${instance.context.esc(text(instance, 'hangup', 'Hang up'))}</span>
            </button>`}
        </div>`;
    }

    function renderHistory(instance, calls) {
        const runtime = window.SipPhoneRuntime;
        return `<section class="sip-phone-view sip-phone-view-recents">
            <div class="sip-phone-view-header"><h2>${instance.context.esc(text(instance, 'recent_calls', 'Recent calls'))}</h2><span class="sip-phone-count-badge">${Math.min(calls.length, 50)}</span></div>
            <div class="sip-phone-history-list">
                ${calls.length ? calls.slice(0, 50).map(call => {
                    const label = partyLabel(instance, call.remote_party);
                    const statusClass = call.direction === 'inbound' ? 'is-inbound' : 'is-outbound';
                    const endReason = runtime && typeof runtime.describeEndReason === 'function'
                        ? runtime.describeEndReason(call.end_reason)
                        : '';
                    return `<article class="sip-phone-history-item ${statusClass}">
                        <button type="button" class="sip-phone-history-main" data-sip-redial="${instance.context.esc(call.remote_party)}"${focusAttribute(instance, 'redial:' + normalizeParty(call.remote_party))}>
                            <span class="sip-phone-avatar-wrap"><span class="sip-phone-avatar" style="--sip-hue:${avatarHue(label)}" aria-hidden="true">${instance.context.esc(initialOf(label))}</span><span class="sip-phone-history-icon" aria-hidden="true">${instance.context.iconMarkup('phone', 'P', 'sip-phone-glyph', 9)}</span></span>
                            <span><strong>${instance.context.esc(label)}</strong><small>${instance.context.esc(call.remote_party)}</small></span>
                            <time>${instance.context.esc(callTime(call))}</time>
                        </button>
                        <div>
                            <small>${instance.context.esc(text(instance, call.direction === 'inbound' ? 'incoming' : 'outgoing', call.direction === 'inbound' ? 'Incoming' : 'Outgoing'))} · ${formatDuration(callDuration(call))}${endReason ? ` · ${instance.context.esc(endReason)}` : ''}</small>
                            <button type="button" data-sip-copy="${instance.context.esc(call.remote_party)}"${focusAttribute(instance, 'copy:' + normalizeParty(call.remote_party))} aria-label="${instance.context.esc(text(instance, 'copy', 'Copy'))}" title="${instance.context.esc(text(instance, 'copy', 'Copy'))}">${instance.context.iconMarkup('copy', 'C', 'sip-phone-glyph', 13)}</button>
                        </div>
                    </article>`;
                }).join('') : emptyStateMarkup(instance, 'clock', text(instance, 'recent_calls', 'Recent calls'), text(instance, 'history_empty', 'No calls yet.'))}
            </div>
        </section>`;
    }

    function isCallActive(call) {
        return !!call && call.state === 'active';
    }

    function selectTab(instance, id, moveFocus) {
        const nextTab = id || 'keypad';
        if (instance.tab === 'contacts' && nextTab !== 'contacts') instance.contactsRequest += 1;
        instance.tab = nextTab;
        render(instance, window.SipPhoneRuntime.getState());
        if (moveFocus) focusElement(instance.host.querySelector(`[data-sip-tab="${instance.tab}"]`));
        if (instance.tab === 'contacts') loadContacts(instance);
    }

    function notifyFeedback(instance, key, fallback, type) {
        if (!instance.context.notify || instances.get(instance.windowId) !== instance) return;
        instance.context.notify({
            title: text(instance, 'app_name', 'Phone'),
            message: sharedText(instance, key, fallback),
            type
        });
    }

    async function copyText(instance, value) {
        const previousFocus = document.activeElement;
        let copied = false;
        try {
            if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
                await navigator.clipboard.writeText(value);
                copied = true;
            }
        } catch (_) {}
        if (!copied) {
            const textarea = document.createElement('textarea');
            textarea.value = value;
            textarea.setAttribute('readonly', '');
            textarea.setAttribute('aria-hidden', 'true');
            textarea.tabIndex = -1;
            textarea.style.position = 'fixed';
            textarea.style.left = '-9999px';
            textarea.style.top = '0';
            document.body.appendChild(textarea);
            try {
                textarea.select();
                copied = !!document.execCommand('copy');
            } catch (_) {}
            textarea.remove();
        }
        if (previousFocus && previousFocus.isConnected) focusElement(previousFocus);
        notifyFeedback(instance, copied ? 'copied' : 'clipboard_write_unavailable', copied ? 'Copied!' : 'Clipboard write is not available.', copied ? 'success' : 'error');
    }

    function setVolumeInput(instance, input) {
        const value = Number(input.value);
        instance.suppressVolumeRender = true;
        try {
            const result = window.SipPhoneRuntime.setVolume(value);
            if (result && typeof result.catch === 'function') result.catch(error => showError(instance, error));
        } catch (error) {
            showError(instance, error);
        } finally {
            instance.suppressVolumeRender = false;
        }
        syncVolumeInput(input, volumeValue(window.SipPhoneRuntime.getState()), instance);
    }

    async function answerCall(instance) {
        const snapshot = instance.snapshot;
        if (!snapshot.call || snapshot.observer || snapshot.phase === 'preparing') return;
        if (snapshot.call.direction !== 'inbound' || snapshot.call.state !== 'ringing') return;
        try {
            await window.SipPhoneRuntime.answer();
        } catch (error) {
            showError(instance, error);
        }
    }

    function wireEvents(instance) {
        const runtime = window.SipPhoneRuntime;
        const input = instance.host.querySelector('[data-sip-phone="target"]');
        if (input) {
            input.addEventListener('input', event => { instance.target = event.target.value; });
            input.addEventListener('keydown', event => {
                if (event.key === 'Enter') {
                    event.preventDefault();
                    startDial(instance);
                }
            });
        }
        instance.host.querySelectorAll('[data-sip-digit="0"]').forEach(button => {
            let triggered = false;
            const clearLongPress = () => {
                if (instance.longPress && instance.longPress.button === button) {
                    clearTimeout(instance.longPress.timer);
                    instance.longPress = null;
                }
            };
            const insertPlus = () => {
                triggered = true;
                instance.longPress = null;
                instance.target += '+';
                const target = instance.host.querySelector('[data-sip-phone="target"]');
                if (target) target.value = instance.target;
            };
            button.addEventListener('pointerdown', () => {
                if (instance.snapshot.call || button.disabled) return;
                clearLongPress();
                triggered = false;
                instance.longPress = { button, timer: setTimeout(insertPlus, 550) };
            });
            ['pointerup', 'pointerleave', 'pointercancel', 'blur'].forEach(type => button.addEventListener(type, clearLongPress));
            button.addEventListener('click', event => {
                if (triggered) {
                    triggered = false;
                    instance.keyToneFromPointer = false;
                    stopKeyTone(instance);
                    event.preventDefault();
                    event.stopImmediatePropagation();
                }
            }, true);
        });
        instance.host.querySelectorAll('[data-sip-digit]').forEach(button => {
            wireKeyTones(instance, button);
            button.addEventListener('click', () => {
                if (button.disabled) return;
                const digit = button.dataset.sipDigit;
                if (instance.keyToneFromPointer) instance.keyToneFromPointer = false;
                else {
                    const tone = startKeyTone(instance, digit);
                    if (tone) setTimeout(() => stopKeyTone(instance, tone), 140);
                }
                if (instance.snapshot.call) {
                    if (isCallActive(instance.snapshot.call) && !instance.snapshot.observer) {
                        runtime.sendDTMF(digit).catch(error => showError(instance, error));
                    }
                } else {
                    instance.target += digit;
                    const target = instance.host.querySelector('[data-sip-phone="target"]');
                    if (target) target.value = instance.target;
                }
            });
        });
        instance.host.querySelectorAll('[data-sip-tab]').forEach(button => {
            button.addEventListener('click', () => selectTab(instance, button.dataset.sipTab, true));
            button.addEventListener('keydown', event => {
                const tabs = Array.from(instance.host.querySelectorAll('[data-sip-tab]'));
                const index = tabs.indexOf(button);
                let next = index;
                if (event.key === 'ArrowRight') next = (index + 1) % tabs.length;
                else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length;
                else if (event.key === 'Home') next = 0;
                else if (event.key === 'End') next = tabs.length - 1;
                else return;
                event.preventDefault();
                selectTab(instance, tabs[next].dataset.sipTab, true);
            });
        });
        instance.host.querySelector('[data-sip-phone-action="clear"]')?.addEventListener('click', () => {
            instance.target = '';
            const target = instance.host.querySelector('[data-sip-phone="target"]');
            if (target) target.value = '';
        });
        instance.host.querySelector('[data-sip-phone-action="backspace"]')?.addEventListener('click', () => {
            if (instance.snapshot.call) return;
            instance.target = instance.target.slice(0, -1);
            const target = instance.host.querySelector('[data-sip-phone="target"]');
            if (target) target.value = instance.target;
        });
        instance.host.querySelector('[data-sip-phone-action="dial"]')?.addEventListener('click', () => startDial(instance));
        instance.host.querySelector('[data-sip-phone-action="favorite"]')?.addEventListener('click', () => addFavorite(instance));
        instance.host.querySelector('[data-sip-phone-action="mute"]')?.addEventListener('click', () => {
            if (!isCallActive(instance.snapshot.call) || instance.snapshot.observer) return;
            runtime.setMuted(!instance.snapshot.muted);
        });
        instance.host.querySelector('[data-sip-phone-action="toggle-keypad"]')?.addEventListener('click', () => {
            if (!isCallActive(instance.snapshot.call) || instance.snapshot.observer) return;
            instance.keypadOpen = !instance.keypadOpen;
            render(instance, runtime.getState());
        });
        instance.host.querySelector('[data-sip-phone-action="hangup"]')?.addEventListener('click', () => runtime.hangup().catch(error => showError(instance, error)));
        instance.host.querySelector('[data-sip-phone-action="answer"]')?.addEventListener('click', () => answerCall(instance));
        instance.host.querySelector('[data-sip-phone-action="reject"]')?.addEventListener('click', () => runtime.reject().catch(error => showError(instance, error)));
        instance.host.querySelector('[data-sip-phone-action="enable-audio"]')?.addEventListener('click', () => runtime.enableAudio().catch(error => showError(instance, error)));
        instance.host.querySelector('[data-sip-phone="input-device"]')?.addEventListener('change', event => runtime.setInputDevice(event.target.value).catch(error => showError(instance, error)));
        instance.host.querySelector('[data-sip-phone="output-device"]')?.addEventListener('change', event => runtime.setOutputDevice(event.target.value).catch(error => showError(instance, error)));
        instance.host.querySelector('[data-sip-phone="volume"]')?.addEventListener('input', event => setVolumeInput(instance, event.target));
        instance.host.querySelector('[data-sip-phone="ringtone"]')?.addEventListener('change', event => {
            try {
                runtime.setPreferences({ ringtone_enabled: event.target.checked });
            } catch (error) {
                showError(instance, error);
            }
        });
        instance.host.querySelectorAll('[data-sip-favorite]').forEach(button => button.addEventListener('click', () => {
            const favorite = (instance.snapshot.preferences.favorites || [])[Number(button.dataset.sipFavorite)];
            if (!favorite) return;
            instance.target = favorite.target;
            if (!instance.snapshot.call) startDial(instance);
        }));
        instance.host.querySelectorAll('[data-sip-redial]').forEach(button => button.addEventListener('click', () => {
            instance.target = button.dataset.sipRedial || '';
            if (!instance.snapshot.call) startDial(instance);
        }));
        instance.host.querySelectorAll('[data-sip-copy]').forEach(button => button.addEventListener('click', () => {
            copyText(instance, button.dataset.sipCopy || '');
        }));
        instance.host.querySelectorAll('[data-sip-contact-dial]').forEach(button => button.addEventListener('click', () => {
            instance.target = button.dataset.sipContactDial || '';
            if (!instance.snapshot.call) startDial(instance);
        }));
        instance.host.querySelector('[data-sip-phone-action="retry-contacts"]')?.addEventListener('click', () => loadContacts(instance));
        instance.host.querySelector('[data-sip-phone-action="clear-contact-search"]')?.addEventListener('click', () => {
            instance.contactSearch = '';
            const search = instance.host.querySelector('[data-sip-phone="contact-search"]');
            if (search) search.value = '';
            applyContactFilter(instance);
            if (search) focusElement(search);
        });
        instance.host.querySelector('[data-sip-phone="contact-search"]')?.addEventListener('input', () => applyContactFilter(instance));
        applyContactFilter(instance);
    }

    async function startDial(instance) {
        const snapshot = instance.snapshot;
        if (!snapshot || snapshot.call || snapshot.phase === 'preparing') return;
        const appState = snapshot.appState || {};
        if (setupBlocker(instance, snapshot) || !(appState.capabilities || {}).dial) return;
        try {
            await window.SipPhoneRuntime.dial(instance.target);
        } catch (error) {
            showError(instance, error);
        }
    }

    function addFavorite(instance) {
        if (!instance.target.trim()) return;
        const preferences = instance.snapshot.preferences || {};
        const favorites = Array.isArray(preferences.favorites) ? preferences.favorites.slice() : [];
        const target = instance.target.trim();
        const saved = favorites.some(item => normalizeParty(item.target) === normalizeParty(target));
        if (saved) {
            notifyFeedback(instance, 'saved', 'Saved', 'success');
            return;
        }
        if (favorites.length >= 24) {
            showError(instance, new Error(text(instance, 'favorites_limit', 'A maximum of 24 favorites is supported.')));
            return;
        }
        favorites.push({ target, label: partyLabel(instance, target) });
        try {
            window.SipPhoneRuntime.setPreferences({ favorites });
            notifyFeedback(instance, 'saved', 'Saved', 'success');
        } catch (error) {
            showError(instance, error);
        }
    }

    function showError(instance, error) {
        if (instance.context.notify) {
            instance.context.notify({ title: text(instance, 'app_name', 'Phone'), message: error.message || String(error) });
        }
    }

    function updateDuration(instance) {
        const timer = instance.host.querySelector('[data-sip-phone-duration]');
        if (timer && instance.snapshot.call) timer.textContent = formatDuration(callDuration(instance.snapshot.call));
        const clock = instance.host.querySelector('[data-sip-phone-clock]');
        if (clock) clock.textContent = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    async function loadContacts(instance) {
        const request = ++instance.contactsRequest;
        instance.contactsStatus = 'loading';
        if (instance.tab === 'contacts' && !instance.snapshot.call) render(instance, window.SipPhoneRuntime.getState());
        try {
            const response = await instance.context.api('/api/desktop/integrations/contacts');
            if (request !== instance.contactsRequest || instances.get(instance.windowId) !== instance || !instance.host.isConnected) return;
            instance.contacts = Array.isArray(response) ? response : (response && Array.isArray(response.contacts) ? response.contacts : []);
            instance.contactsLoaded = true;
            instance.contactsStatus = 'ready';
            if (instance.tab === 'contacts' && !instance.snapshot.call) render(instance, window.SipPhoneRuntime.getState());
        } catch (_) {
            if (request !== instance.contactsRequest || instances.get(instance.windowId) !== instance || !instance.host.isConnected) return;
            instance.contactsStatus = 'error';
            if (instance.tab === 'contacts' && !instance.snapshot.call) render(instance, window.SipPhoneRuntime.getState());
        }
    }

    function mount(host, windowId, context) {
        dispose(windowId);
        const runtime = window.SipPhoneRuntime;
        if (!runtime) throw new Error('SIP phone runtime is unavailable');
        const snapshot = runtime.getState();
        const instance = {
            host,
            windowId,
            context,
            domID: 'sip-phone-' + (++instanceSequence),
            contacts: [],
            contactsRequest: 0,
            contactsStatus: 'idle',
            contactsLoaded: false,
            contactSearch: '',
            target: launchDial(context),
            tab: 'keypad',
            keypadOpen: false,
            callID: snapshot.call ? String(snapshot.call.id || '') : '',
            renderedViewKey: '',
            suppressVolumeRender: false,
            longPress: null,
            snapshot,
            unsubscribe: null,
            timer: null,
            toneContext: null,
            keyTone: null,
            keyToneFromPointer: false
        };
        instances.set(windowId, instance);
        instance.unsubscribe = runtime.subscribe(next => render(instance, next));
        instance.timer = setInterval(() => updateDuration(instance), 1000);
        runtime.initialize();
        runtime.refreshDevices().catch(() => {});
        loadContacts(instance);
    }

    function dispose(windowId) {
        const instance = instances.get(windowId);
        if (!instance) return;
        instance.contactsRequest += 1;
        cancelLongPress(instance);
        if (instance.unsubscribe) instance.unsubscribe();
        if (instance.timer) clearInterval(instance.timer);
        stopKeyTone(instance);
        instance.keyToneFromPointer = false;
        if (instance.toneContext) {
            instance.toneContext.close().catch(() => {});
            instance.toneContext = null;
        }
        instances.delete(windowId);
    }

    function open(windowId, context) {
        const instance = instances.get(windowId);
        const dial = launchDial(context);
        if (!instance || !dial) return;
        instance.target = dial;
        instance.tab = 'keypad';
        render(instance, window.SipPhoneRuntime.getState());
    }

    window.SipPhoneApp = { render: mount, dispose, open };
})();
