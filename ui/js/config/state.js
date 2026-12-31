// Config draft/session state for the Precision Workspace.
(function () {
    'use strict';

    let savedConfig = {};
    let draftConfig = {};
    let activeSection = '';
    let rules = {};
    let boundRoot = null;
    const changed = new Set();
    const listeners = new Set();
    let userSecretInputValues = new WeakMap();
    let pendingSecretInputEdits = new WeakMap();
    let userSecretEditGestures = new WeakMap();
    let composingSecretInputs = new WeakSet();
    // Values the server replaces wholesale, such as lists (go2rtc.streams). An
    // edit inside one marks the whole value, so the patch never carries a
    // sparse or partial copy that would replace the saved one.
    const atomicPaths = new Set();
    // Controls whose raw text is not valid (number/integer/JSON); the draft keeps the raw string.
    const invalidControls = new Map();

    function clone(value) {
        if (typeof structuredClone === 'function') return structuredClone(value);
        return JSON.parse(JSON.stringify(value == null ? {} : value));
    }

    function parts(path) {
        return String(path || '').split('.').filter(Boolean);
    }

    function read(object, path) {
        return parts(path).reduce((current, part) => {
            if (current == null) return undefined;
            return current[part];
        }, object);
    }

    function write(object, path, value) {
        const keys = parts(path);
        if (!keys.length) return;
        let current = object;
        keys.slice(0, -1).forEach((key, index) => {
            const nextKey = keys[index + 1];
            if (current[key] == null || typeof current[key] !== 'object') {
                current[key] = /^\d+$/.test(nextKey) ? [] : {};
            }
            current = current[key];
        });
        current[keys[keys.length - 1]] = clone(value);
    }

    function isMaskedSecret(value) {
        return value === '••••••••';
    }

    function isSecretInput(element) {
        return element && element.tagName === 'INPUT' &&
            (element.type === 'password' || element.dataset.cfgSecretInput === 'true');
    }

    function userEnteredSecretValue(element) {
        return element && userSecretInputValues.get(element) === element.value ? element.value : '';
    }

    function hasUserEnteredSecretValue(element) {
        return !!element && userSecretInputValues.has(element) && userSecretInputValues.get(element) === element.value;
    }

    function isMobileTextInputEvent(event) {
        return event.inputType === 'insertText' && (
            navigator.userAgentData?.mobile === true || window.matchMedia?.('(pointer: coarse)').matches === true
        );
    }

    function resetSecretInputState() {
        userSecretInputValues = new WeakMap();
        pendingSecretInputEdits = new WeakMap();
        userSecretEditGestures = new WeakMap();
        composingSecretInputs = new WeakSet();
    }

    function clearCleanSecretInputState() {
        if (!boundRoot || typeof boundRoot.querySelectorAll !== 'function') return;
        boundRoot.querySelectorAll('input[data-path]').forEach(element => {
            if (isSecretInput(element) && !changed.has(trackedPath(element.dataset.path))) {
                userSecretInputValues.delete(element);
                pendingSecretInputEdits.delete(element);
            }
        });
    }

    function same(left, right) {
        return JSON.stringify(left) === JSON.stringify(right);
    }

    function trackedPath(path) {
        const keys = parts(path);
        for (let end = 1; end < keys.length; end++) {
            const prefix = keys.slice(0, end).join('.');
            if (atomicPaths.has(prefix)) return prefix;
        }
        return keys.join('.');
    }

    function track(path) {
        const tracked = trackedPath(path);
        if (same(read(savedConfig, tracked), read(draftConfig, tracked))) changed.delete(tracked);
        else changed.add(tracked);
    }

    function markAtomic(path) {
        const atomic = parts(path).join('.');
        if (!atomic || atomicPaths.has(atomic)) return;
        atomicPaths.add(atomic);
        const inside = Array.from(changed).filter(entry => entry.startsWith(atomic + '.'));
        inside.forEach(entry => changed.delete(entry));
        if (inside.length) track(atomic);
    }

    function notify() {
        const detail = snapshot();
        listeners.forEach(listener => listener(detail));
        document.dispatchEvent(new CustomEvent('cfg:statechange', { detail: detail }));
    }

    function init(config) {
        savedConfig = clone(config || {});
        draftConfig = clone(config || {});
        changed.clear();
        invalidControls.clear();
        resetSecretInputState();
        notify();
        return snapshot();
    }

    function beginSection(section) {
        activeSection = String(section || '');
        notify();
    }

    function get(path, options) {
        const source = options && options.saved ? savedConfig : draftConfig;
        return read(source, path);
    }

    function set(path, value) {
        if (!path) return;
        const before = read(draftConfig, path);
        write(draftConfig, path, value);
        track(path);
        if (!same(before, value)) notify();
    }

    // Publish a new value for a list the section re-renders (an added or removed
    // entry). Listeners read every rendered control back into the draft
    // (setDirty -> syncFromDOM), so notify only after render() has replaced the
    // controls of the old list; otherwise they would be written over the new one.
    function replace(path, value, render) {
        if (!path) return;
        write(draftConfig, path, value);
        track(path);
        if (typeof render === 'function') render();
        notify();
    }

    function markSaved(path, value) {
        if (!path) return;
        write(savedConfig, path, value);
        write(draftConfig, path, value);
        track(path);
        clearCleanSecretInputState();
        notify();
    }

    function dirtyPaths() {
        return Array.from(changed).sort();
    }

    function isDirty() {
        return changed.size > 0;
    }

    function buildPatch() {
        const patch = {};
        dirtyPaths().forEach(path => write(patch, path, read(draftConfig, path)));
        return patch;
    }

    function controlValue(element) {
        if (element.classList.contains('toggle')) return element.classList.contains('on');
        if (element.type === 'checkbox') return element.checked;
        if (element.type === 'radio') return element.checked ? element.value : read(draftConfig, element.dataset.path);
        if (element.tagName === 'SELECT' && element.value === 'Other / Custom') {
            const custom = element.nextElementSibling;
            if (custom?.dataset.customFor === element.dataset.path) return custom.value.trim();
        }
        if (element.type === 'number' || element.type === 'range' || element.dataset.type === 'number') {
            if (element.dataset.path?.startsWith('cloudflare_tunnel.')) return element.value === '' ? 0 : Number(element.value);
            const issue = numericIssue(element);
            if (issue === 'number_required' && read(draftConfig, element.dataset.path) == null) {
                // The field never had a value: leave it unset instead of inventing 0.
                return read(draftConfig, element.dataset.path);
            }
            // Keep the raw text so validate() reports it; never save a silent 0 or truncation.
            if (issue) return element.value;
            return isFloatControl(element) ? parseFloat(element.value) : parseInt(element.value, 10);
        }
        if (element.dataset.type === 'array') {
            if (String(element.value).trim().startsWith('[')) {
                try { return JSON.parse(element.value); } catch (_) { /* use comma parsing below */ }
            }
            return String(element.value).split(',').map(value => value.trim()).filter(Boolean);
        }
        if (element.dataset.type === 'array-lines') {
            return String(element.value).split('\n').map(value => value.trim()).filter(Boolean);
        }
        if (element.dataset.type === 'json') {
            try { return JSON.parse(element.value); } catch (_) { return element.value; }
        }
        // Atomic list entries may have moved since the saved snapshot. Their
        // current draft owns the credential; an old array index cannot restore it.
        const secretSource = trackedPath(element.dataset.path) !== element.dataset.path ? draftConfig : savedConfig;
        // Password managers can fill these fields even when autocomplete is disabled.
        // Only a trusted edit event may contribute a new value.
        if (isSecretInput(element) && !hasUserEnteredSecretValue(element)) {
            // A field that is drawn again shows the secret already in the draft. It is a new
            // element without an edit of its own, and reading it must not drop that secret.
            if (element.value !== '' && element.value === read(draftConfig, element.dataset.path)) return element.value;
            return read(secretSource, element.dataset.path);
        }
        // A stored secret is shown as an empty field. Leaving it empty keeps the
        // stored mask: not a change, and no '' in the patch that would clear it.
        if (element.value === '' && isMaskedSecret(read(secretSource, element.dataset.path))) {
            return read(secretSource, element.dataset.path);
        }
        return element.value;
    }

    function isFloatControl(element) {
        return element.step === 'any' || (!!element.step && parseFloat(element.step) < 1);
    }

    // Returns 'number_required' (cleared), 'number_invalid', 'integer_required' or null.
    function numericIssue(element) {
        const raw = String(element.value).trim();
        if (raw === '') return 'number_required';
        const num = Number(raw);
        if (!Number.isFinite(num)) return 'number_invalid';
        if (!isFloatControl(element) && element.step !== 'any' && !Number.isInteger(num)) return 'integer_required';
        return null;
    }

    function controlIssue(element) {
        if (element.type === 'number' || element.type === 'range' || element.dataset.type === 'number') {
            if (element.dataset.path?.startsWith('cloudflare_tunnel.')) return null;
            const issue = numericIssue(element);
            if (issue === 'number_required' && read(draftConfig, element.dataset.path) == null) return null;
            return issue;
        }
        if (element.dataset.type === 'json') {
            if (String(element.value).trim() === '' && read(draftConfig, element.dataset.path) == null) return null;
            try { JSON.parse(element.value); } catch (_) { return 'json_invalid'; }
        }
        return null;
    }

    function syncElement(element) {
        if (!element || !element.dataset || !element.dataset.path) return false;
        if (element.type === 'radio' && !element.checked) return false;
        const path = element.dataset.path;
        const issue = controlIssue(element);
        if (issue) invalidControls.set(path, issue); else invalidControls.delete(path);
        const value = controlValue(element);
        const before = read(draftConfig, path);
        if (value === undefined && before === undefined) return false;
        write(draftConfig, path, value);
        track(path);
        return !same(before, value);
    }

    function syncFromDOM(root) {
        const scope = root || boundRoot || document;
        let didChange = false;
        scope.querySelectorAll('[data-path]').forEach(element => {
            didChange = syncElement(element) || didChange;
        });
        if (didChange) notify();
        return didChange;
    }

    function restoreDOM(root) {
        const scope = root || boundRoot || document;
        scope.querySelectorAll('[data-path]').forEach(element => {
            const value = read(draftConfig, element.dataset.path);
            if (element.classList.contains('toggle')) {
                element.classList.toggle('on', value === true);
                element.setAttribute('aria-checked', value === true ? 'true' : 'false');
            } else if (element.type === 'radio') {
                element.checked = String(value) === element.value;
            } else if (element.type === 'checkbox') {
                element.checked = value === true;
            } else if (element.dataset.type === 'array') {
                element.value = Array.isArray(value) ? value.join(', ') : (value == null ? '' : value);
            } else if (element.dataset.type === 'array-lines') {
                element.value = Array.isArray(value) ? value.join('\n') : (value == null ? '' : value);
            } else if (element.dataset.type === 'json') {
                element.value = typeof value === 'string' ? value : JSON.stringify(value == null ? {} : value, null, 2);
            } else if (element.tagName === 'SELECT' && element.nextElementSibling?.dataset.customFor === element.dataset.path && value != null) {
                const custom = element.nextElementSibling;
                const known = Array.from(element.options).some(option => option.value === String(value));
                element.value = known ? value : 'Other / Custom';
                custom.value = known ? '' : value;
                custom.classList.toggle('is-hidden', known);
            } else {
                // The mask is never written into a field; a stored secret reads as empty.
                element.value = value == null || isMaskedSecret(value) ? '' : value;
            }
        });
    }

    // Locked by any marker syncToggleA11y or toggleBool (main.js) honors.
    function lockedToggle(element) {
        return element.disabled === true || element.dataset.disabled === 'true' ||
            element.getAttribute('aria-disabled') === 'true' || element.classList.contains('cfg-toggle-disabled');
    }

    function bind(root) {
        boundRoot = root || document;
        if (boundRoot.__auraConfigStateBound === true) return;
        boundRoot.__auraConfigStateBound = true;
        ['keydown', 'keyup', 'paste', 'drop', 'compositionstart', 'compositionend'].forEach(type => boundRoot.addEventListener(type, event => {
            const element = event.target;
            if (!isSecretInput(element)) return;
            if (type === 'keyup' || type === 'compositionend') {
                userSecretEditGestures.delete(element);
                if (type === 'compositionend') composingSecretInputs.delete(element);
                return;
            }
            if (event.isTrusted !== true) return;
            if (type === 'compositionstart') {
                composingSecretInputs.add(element);
            } else if (type === 'keydown') {
                const altGraph = event.getModifierState?.('AltGraph') === true;
                const commandModifier = event.metaKey || (event.ctrlKey && !altGraph) || (event.altKey && !altGraph);
                const deletion = (event.key === 'Backspace' || event.key === 'Delete') && !event.metaKey && (!event.altKey || altGraph);
                const printable = Array.from(event.key || '').length === 1 && !commandModifier && event.key !== 'Dead' && event.key !== 'Unidentified';
                if (deletion || printable) userSecretEditGestures.set(element, Date.now());
            } else {
                userSecretEditGestures.set(element, Date.now());
            }
        }, true));
        boundRoot.addEventListener('blur', event => {
            const element = event.target;
            if (!isSecretInput(element)) return;
            userSecretEditGestures.delete(element);
            pendingSecretInputEdits.delete(element);
            composingSecretInputs.delete(element);
        }, true);
        boundRoot.addEventListener('beforeinput', event => {
            const element = event.target;
            const gestureAt = element ? userSecretEditGestures.get(element) : undefined;
            const userGesture = gestureAt != null && Date.now() - gestureAt <= 1500;
            if (element) userSecretEditGestures.delete(element);
            const intentional = userGesture || isMobileTextInputEvent(event) ||
                composingSecretInputs.has(element) && event.inputType === 'insertCompositionText' ||
                event.inputType === 'insertFromComposition' || event.inputType === 'insertFromDictation';
            if (event.isTrusted === true && isSecretInput(element) && event.inputType?.startsWith('delete') && element.value === '') {
                pendingSecretInputEdits.delete(element);
                return;
            }
            if (event.isTrusted === true && isSecretInput(element) && intentional &&
                event.inputType && event.inputType !== 'insertReplacementText') {
                if (!hasUserEnteredSecretValue(element)) {
                    userSecretInputValues.delete(element);
                    element.value = '';
                }
                const pendingMarker = {};
                pendingSecretInputEdits.set(element, pendingMarker);
                setTimeout(() => {
                    if (pendingSecretInputEdits.get(element) === pendingMarker) pendingSecretInputEdits.delete(element);
                }, 0);
            }
        }, true);
        const syncEvent = event => {
            const input = event.target;
            if (event.type === 'input' && isSecretInput(input)) {
                if (event.isTrusted === true && pendingSecretInputEdits.has(input)) {
                    userSecretInputValues.set(input, input.value);
                }
                pendingSecretInputEdits.delete(input);
                if (!hasUserEnteredSecretValue(input)) {
                    userSecretInputValues.delete(input);
                    input.value = '';
                    return;
                }
            }
            const custom = event.target?.dataset?.customFor ? event.target : null;
            const element = custom ? custom.previousElementSibling : event.target?.closest?.('[data-path]');
            if (!element) return;
            if (custom && element.dataset.path !== custom.dataset.customFor) return;
            if (isSecretInput(element) && event.type !== 'input') {
                if (!hasUserEnteredSecretValue(element)) {
                    userSecretInputValues.delete(element);
                    if (element.value !== '') element.value = '';
                    return;
                }
            }
            // A locked switch ignores the click, so the value it shows is not an edit.
            if (event.type === 'click' && (!element.classList.contains('toggle') || lockedToggle(element))) return;
            if (syncElement(element)) notify();
        };
        boundRoot.addEventListener('input', syncEvent);
        boundRoot.addEventListener('change', syncEvent);
        boundRoot.addEventListener('click', syncEvent);
    }

    function setRules(nextRules) {
        rules = Object.assign({}, nextRules || {});
    }

    function validationMessage(path, code, params) {
        const error = { path: path, code: code, message: code };
        if (params) error.params = params;
        return error;
    }

    // Rule kinds: type 'number' (min, max, integer, unit), type 'url' (schemes, schemeOptional),
    // 'range' as a spelling of a number rule with min/max, pattern, options. 'unit' is display-only.
    function isValidUrl(value, rule) {
        const text = String(value).trim();
        if (/\s/.test(text)) return false;
        const schemes = Array.isArray(rule.schemes) && rule.schemes.length ? rule.schemes : ['http', 'https'];
        if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
            try {
                const parsed = new URL(text);
                return schemes.includes(parsed.protocol.replace(/:$/, '').toLowerCase()) && !!parsed.hostname;
            } catch (_) {
                return false;
            }
        }
        // A bare host[:port] is only valid for rules that allow a missing scheme.
        return rule.schemeOptional === true && /^[^/?#:@]+(:\d{1,5})?$/.test(text);
    }

    // Error codes of one value against one rule; the same checks run on save and inline.
    function ruleErrors(path, rule, value) {
        const errors = [];
        const empty = value == null || String(value).trim() === '';
        if (rule.required && empty) return [validationMessage(path, 'required')];
        if (empty) return errors;
        if (rule.type === 'number' || rule.type === 'range') {
            if (typeof value !== 'number' || Number.isNaN(value)) return [validationMessage(path, 'number')];
            if (rule.integer === true && !Number.isInteger(value)) errors.push(validationMessage(path, 'integer_required'));
        }
        if (rule.min != null && Number(value) < Number(rule.min)) errors.push(validationMessage(path, 'min', { min: rule.min, max: rule.max }));
        if (rule.max != null && Number(value) > Number(rule.max)) errors.push(validationMessage(path, 'max', { min: rule.min, max: rule.max }));
        if (rule.pattern && !(new RegExp(rule.pattern)).test(String(value))) errors.push(validationMessage(path, 'pattern'));
        if (Array.isArray(rule.options) && !rule.options.includes(value)) errors.push(validationMessage(path, 'option'));
        if (rule.type === 'url' && !isValidUrl(value, rule)) errors.push(validationMessage(path, 'url'));
        return errors;
    }

    function pathErrors(path) {
        const rule = rules[path];
        const errors = [];
        const code = invalidControls.get(path);
        if (code) errors.push(validationMessage(path, code));
        if (!rule) return errors;
        // changedOnly rules check edits only; an unchanged saved value is not part of the patch.
        if (rule.changedOnly && !changed.has(trackedPath(path))) return errors;
        return errors.concat(ruleErrors(path, rule, read(draftConfig, path)));
    }

    // Inline check of one control: takes over its current value, then reports its errors only.
    function validateElement(element) {
        if (!element || !element.dataset || !element.dataset.path) return { valid: true, errors: [] };
        syncElement(element);
        const errors = pathErrors(element.dataset.path);
        return { valid: errors.length === 0, errors: errors };
    }

    function ruleFor(path) {
        return rules[path] || null;
    }

    function validate() {
        const errors = [];
        if (Array.isArray(draftConfig.ai_gateway?.metadata)) {
            errors.push({path: 'ai_gateway.metadata', code: 'pattern', message: window.t?.('config.ai_gateway.metadata_invalid') || 'Invalid metadata.'});
        }
        invalidControls.forEach((code, path) => {
            const current = read(draftConfig, path);
            // The draft was replaced by a valid value (reset/init): the issue is stale.
            if (code === 'json_invalid' ? typeof current !== 'string' : typeof current === 'number') {
                invalidControls.delete(path);
                return;
            }
            errors.push(validationMessage(path, code));
        });
        Object.keys(rules).forEach(path => {
            const rule = rules[path] || {};
            // changedOnly rules check edits only; an unchanged saved value is not part of the patch.
            if (rule.changedOnly && !changed.has(trackedPath(path))) return;
            ruleErrors(path, rule, read(draftConfig, path)).forEach(error => errors.push(error));
        });
        const cf = draftConfig.cloudflare_tunnel || {};
        const server = draftConfig.server || {};
        const https = server.https || {};
        const homepage = draftConfig.homepage || {};
        const listeners = https.enabled ? [https.https_port || 443, https.http_port] : [server.port];
        if (homepage.webserver_enabled) listeners.push(homepage.webserver_port || 8080);
        if (https.enabled && !cf.loopback_port && server.port !== https.https_port && server.port !== https.http_port) listeners.push(server.port);
        ['loopback_port', 'metrics_port'].forEach(key => {
            const port = cf[key];
            if (port > 0 && (listeners.includes(port) || key === 'metrics_port' && port === cf.loopback_port)) {
                errors.push({path: 'cloudflare_tunnel.' + key, code: 'cloudflare_port_conflict', message: window.t?.('config.cloudflare_tunnel.port_conflict') || 'Port conflicts with an active listener.'});
            }
        });
        if (cf.custom_ingress != null && !Array.isArray(cf.custom_ingress)) errors.push(validationMessage('cloudflare_tunnel.custom_ingress', 'pattern'));
        return { valid: errors.length === 0, errors: errors };
    }

    function commit(config) {
        return init(config == null ? draftConfig : config);
    }

    // A save acknowledges the sent draft. Inputs changed while it was in flight
    // remain a draft, including values changed back to the former baseline.
    function commitSent(config, sentDraft) {
        syncFromDOM();
        const latest = clone(draftConfig);
        const edits = [];
        function compare(sent, current, path) {
            if (same(sent, current)) return;
            if (sent && current && typeof sent === 'object' && typeof current === 'object' &&
                !Array.isArray(sent) && !Array.isArray(current)) {
                new Set([...Object.keys(sent), ...Object.keys(current)]).forEach(key => {
                    compare(sent[key], current[key], path ? path + '.' + key : key);
                });
            } else if (path) edits.push([path, current]);
        }
        compare(sentDraft, latest, '');
        savedConfig = clone(config == null ? sentDraft : config);
        draftConfig = clone(savedConfig);
        changed.clear();
        edits.forEach(([path, value]) => {
            write(draftConfig, path, value);
            track(path);
        });
        restoreDOM();
        clearCleanSecretInputState();
        notify();
        return snapshot();
    }

    // A section save must preserve other drafts and edits made while saving.
    function commitSectionSent(section, config, sent) {
        syncFromDOM();
        const current = clone(read(draftConfig, section) || {});
        write(savedConfig, section, config);
        for (const key of Object.keys(sent)) {
            if (same(current[key], sent[key])) current[key] = clone(config[key]);
        }
        write(draftConfig, section, current);
        Array.from(changed).filter(path => path === section || path.startsWith(section + '.')).forEach(path => changed.delete(path));
        new Set([...Object.keys(config), ...Object.keys(current)]).forEach(key => track(section + '.' + key));
        restoreDOM();
        clearCleanSecretInputState();
        notify();
        return snapshot();
    }

    function discard() {
        draftConfig = clone(savedConfig);
        changed.clear();
        invalidControls.clear();
        resetSecretInputState();
        restoreDOM();
        notify();
        return clone(draftConfig);
    }

    function subscribe(listener) {
        if (typeof listener !== 'function') return function () {};
        listeners.add(listener);
        return function () { listeners.delete(listener); };
    }

    function snapshot() {
        return {
            section: activeSection,
            dirty: isDirty(),
            dirtyPaths: dirtyPaths(),
            saved: clone(savedConfig),
            draft: clone(draftConfig)
        };
    }

    window.AuraConfigState = {
        init: init,
        beginSection: beginSection,
        get: get,
        set: set,
        replace: replace,
        markSaved: markSaved,
        markAtomic: markAtomic,
        dirtyPaths: dirtyPaths,
        isDirty: isDirty,
        buildPatch: buildPatch,
        validate: validate,
        validateElement: validateElement,
        ruleFor: ruleFor,
        setRules: setRules,
        commit: commit,
        commitSent: commitSent,
        commitSectionSent: commitSectionSent,
        discard: discard,
        getUserEnteredSecret: userEnteredSecretValue,
        bind: bind,
        syncFromDOM: syncFromDOM,
        subscribe: subscribe,
        snapshot: snapshot
    };
})();
