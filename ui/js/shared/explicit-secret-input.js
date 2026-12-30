// Knowledge and Desktop do not load Config's draft state.
(() => {
    'use strict';
    if (window.AuraSecretInput) return;
    const values = new WeakMap();

    function mobileInput(event) {
        return event.inputType === 'insertText' && (
            navigator.userAgentData?.mobile === true || window.matchMedia?.('(pointer: coarse)').matches === true
        );
    }

    function bind(input) {
        let pendingMarker = null;
        let userGestureAt = 0;
        let composing = false;
        ['keydown', 'keyup', 'paste', 'drop', 'compositionstart', 'compositionend', 'blur'].forEach(type => input.addEventListener(type, event => {
            if (type === 'keyup' || type === 'blur' || type === 'compositionend') userGestureAt = 0;
            if (type === 'compositionend' || type === 'blur') composing = false;
            if (type === 'blur') pendingMarker = null;
            if (type === 'keyup' || type === 'blur' || type === 'compositionend') return;
            if (event.isTrusted !== true) return;
            if (type === 'compositionstart') {
                composing = true;
            } else if (type === 'keydown') {
                const altGraph = event.getModifierState?.('AltGraph') === true;
                const commandModifier = event.metaKey || (event.ctrlKey && !altGraph) || (event.altKey && !altGraph);
                const deletion = (event.key === 'Backspace' || event.key === 'Delete') && !event.metaKey && (!event.altKey || altGraph);
                const printable = Array.from(event.key || '').length === 1 && !commandModifier && event.key !== 'Dead' && event.key !== 'Unidentified';
                if (deletion || printable) userGestureAt = Date.now();
            } else {
                userGestureAt = Date.now();
            }
        }, true));
        input.addEventListener('beforeinput', event => {
            const userGesture = userGestureAt !== 0 && Date.now() - userGestureAt <= 1500;
            userGestureAt = 0;
            const intentional = userGesture || mobileInput(event) ||
                composing && event.inputType === 'insertCompositionText' ||
                event.inputType === 'insertFromComposition' || event.inputType === 'insertFromDictation';
            if (event.isTrusted === true && event.inputType?.startsWith('delete') && input.value === '') {
                pendingMarker = null;
                return;
            }
            if (event.isTrusted !== true || !intentional || !event.inputType || event.inputType === 'insertReplacementText') return;
            if (!values.has(input) || values.get(input) !== input.value) {
                values.delete(input);
                input.value = '';
            }
            const marker = {};
            pendingMarker = marker;
            setTimeout(() => { if (pendingMarker === marker) pendingMarker = null; }, 0);
        }, true);
        input.addEventListener('input', event => {
            if (event.isTrusted === true && pendingMarker !== null) values.set(input, input.value);
            pendingMarker = null;
            if (values.get(input) !== input.value) {
                clear(input);
                event.stopPropagation();
            }
        }, true);
        input.addEventListener('change', event => {
            read(input);
            if (!values.has(input)) event.stopPropagation();
        }, true);
    }

    function read(input) {
        if (!input) return '';
        if (values.has(input) && values.get(input) === input.value) return input.value;
        clear(input);
        return '';
    }

    function clear(input) {
        if (!input) return;
        values.delete(input);
        if (input.value !== '') input.value = '';
    }

    window.AuraSecretInput = { bind, read, clear };
})();
