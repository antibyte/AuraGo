(function () {
    'use strict';

    let host, ctx, esc, t, showDesktopNotification, registerWindowCleanup, showContextMenu, wireContextMenuBoundary;
    const calculatorInstances = new Map();

    function evaluateCalculatorExpression(expression) {
        if (!window.AuraCalculatorExpression || typeof window.AuraCalculatorExpression.evaluate !== 'function') {
            throw new Error('Calculator parser is unavailable');
        }
        return window.AuraCalculatorExpression.evaluate(expression);
    }

    function calculatorErrorMessage(err) {
        if (err && err.message === 'Invalid expression' && typeof t === 'function') {
            return t('desktop.calc_invalid_expression');
        }
        return err && err.message ? err.message : String(err || '');
    }

    const CALCULATOR_KEY_LABELS = {
        C: 'desktop.calc_key_clear',
        CE: 'desktop.calc_key_clear_entry',
        negate: 'desktop.calc_key_negate',
        square: 'desktop.calc_key_square',
        power: 'desktop.calc_key_power',
        'n!': 'desktop.calc_key_factorial'
    };

    const CALCULATOR_KEY_GLYPHS = {
        '/': '&divide;',
        '*': '&times;',
        '-': '&minus;',
        negate: '&plusmn;',
        pi: '&pi;',
        sqrt: '&radic;',
        square: 'x<sup>2</sup>',
        power: 'x<sup>y</sup>'
    };

    function calculatorKeyLabel(def) {
        const key = CALCULATOR_KEY_LABELS[def.key];
        return key ? t(key) : '';
    }

    function calcButton(def) {
        const labelHtml = Object.prototype.hasOwnProperty.call(CALCULATOR_KEY_GLYPHS, def.key)
            ? CALCULATOR_KEY_GLYPHS[def.key]
            : esc(def.label || def.key);
        const classes = [def.kind || '', def.className || ''].filter(Boolean).join(' ');
        const aria = calculatorKeyLabel(def);
        const ariaAttr = aria ? ` aria-label="${esc(aria)}" title="${esc(aria)}"` : '';
        return `<button type="button" class="${esc(classes)}" data-key="${esc(def.key)}"${ariaAttr}>${labelHtml}</button>`;
    }

    // CE clears the entry that is being typed: the trailing number, or the trailing
    // operator when no number follows it. C clears the whole expression.
    function clearCalculatorEntry(expression, mode, base) {
        const text = String(expression || '');
        const logicalOperatorMatch = text.match(/(?:^|\s)(?:AND|OR|XOR|SHL|SHR|MOD|NOT)\s*$/i);
        if (logicalOperatorMatch) return text.slice(0, text.length - logicalOperatorMatch[0].length).replace(/\s+$/, '');
        let numberMatch;
        if (mode === 'programmer') {
            const digits = base === 16 ? '0-9A-Fa-f' : base === 8 ? '0-7' : base === 2 ? '01' : '0-9';
            numberMatch = text.match(new RegExp(`[${digits}]+$`));
        } else {
            numberMatch = text.match(/[0-9]*\.?[0-9]*$/);
            if (numberMatch && !numberMatch[0]) numberMatch = null;
        }
        if (numberMatch && numberMatch[0]) return text.slice(0, text.length - numberMatch[0].length);
        const operatorMatch = text.match(/[+\-*/^%()]\s*$/);
        if (operatorMatch) return text.slice(0, text.length - operatorMatch[0].length).replace(/\s+$/, '');
        return text;
    }

    // The sign toggle negates the number that is being typed instead of wrapping the
    // whole expression, so the visible expression stays readable.
    function negateCalculatorExpression(expression) {
        const text = String(expression || '');
        if (!text) return '-';
        const numberMatch = text.match(/(-?)([0-9]*\.?[0-9]+)$/);
        if (numberMatch && numberMatch[2]) {
            const head = text.slice(0, text.length - numberMatch[0].length);
            return numberMatch[1] ? head + numberMatch[2] : `${head}-${numberMatch[2]}`;
        }
        return `(-${text})`;
    }

    function render(hostEl, windowId, renderCtx) {
        ctx = renderCtx || {};
        esc = ctx.esc;
        t = ctx.t;
        showDesktopNotification = ctx.showDesktopNotification;
        registerWindowCleanup = ctx.registerWindowCleanup;
        showContextMenu = ctx.showContextMenu;
        wireContextMenuBoundary = ctx.wireContextMenuBoundary;
        host = hostEl;
        if (!host) return;
        renderCalculator(windowId, renderCtx || {});
    }

    function dispose(windowId) {
        calculatorInstances.delete(windowId);
        if (host) host.innerHTML = '';
        host = null;
        ctx = null;
    }

    function renderCalculator(id, renderCtx) {
        const keySets = {
            standard: [
                { key: 'C', kind: 'danger' },
                { key: 'CE', kind: 'danger' },
                { key: 'backspace', label: t('desktop.calc_back') },
                { key: '/', kind: 'op' },
                { key: '7' },
                { key: '8' },
                { key: '9' },
                { key: '*', kind: 'op' },
                { key: '4' },
                { key: '5' },
                { key: '6' },
                { key: '-', kind: 'op' },
                { key: '1' },
                { key: '2' },
                { key: '3' },
                { key: '+', kind: 'op' },
                { key: 'negate', label: '+/-' },
                { key: '0' },
                { key: '.' },
                { key: '=', kind: 'eq' }
            ],
            scientific: [
                { key: 'sin', kind: 'fn' },
                { key: 'C', kind: 'danger' },
                { key: 'CE', kind: 'danger' },
                { key: 'backspace', label: t('desktop.calc_back') },
                { key: '/', kind: 'op' },
                { key: 'cos', kind: 'fn' },
                { key: '7' },
                { key: '8' },
                { key: '9' },
                { key: '*', kind: 'op' },
                { key: 'tan', kind: 'fn' },
                { key: '4' },
                { key: '5' },
                { key: '6' },
                { key: '-', kind: 'op' },
                { key: 'log', kind: 'fn' },
                { key: '1' },
                { key: '2' },
                { key: '3' },
                { key: '+', kind: 'op' },
                { key: 'ln', kind: 'fn' },
                { key: 'negate', label: '+/-' },
                { key: '0' },
                { key: '.' },
                { key: '=', kind: 'eq' },
                { key: 'pi', label: 'pi', kind: 'fn' },
                { key: 'e', kind: 'fn' },
                { key: 'square', label: 'x^2', kind: 'fn' },
                { key: 'power', label: 'x^y', kind: 'fn' },
                { key: 'n!', kind: 'fn' },
                { key: 'sqrt', kind: 'fn' },
                { key: '(', kind: 'fn' },
                { key: ')', kind: 'fn' },
                { key: '%', kind: 'op' },
                { key: '00' }
            ],
            programmer: [
                { key: 'AND', kind: 'fn' },
                { key: 'C', kind: 'danger' },
                { key: 'CE', kind: 'danger' },
                { key: 'backspace', label: t('desktop.calc_back') },
                { key: '/', kind: 'op' },
                { key: 'OR', kind: 'fn' },
                { key: '7' },
                { key: '8' },
                { key: '9' },
                { key: '*', kind: 'op' },
                { key: 'XOR', kind: 'fn' },
                { key: '4' },
                { key: '5' },
                { key: '6' },
                { key: '-', kind: 'op' },
                { key: 'NOT', kind: 'fn' },
                { key: '1' },
                { key: '2' },
                { key: '3' },
                { key: '+', kind: 'op' },
                { key: 'MOD', kind: 'fn' },
                { key: '0' },
                { key: 'A', kind: 'fn' },
                { key: 'B', kind: 'fn' },
                { key: '=', kind: 'eq' },
                { key: 'SHL', kind: 'fn' },
                { key: 'SHR', kind: 'fn' },
                { key: 'HEX_C', label: 'C', kind: 'fn' },
                { key: 'D', kind: 'fn' },
                { key: 'E', kind: 'fn' },
                { key: 'F', kind: 'fn' },
                { key: '(', kind: 'fn' },
                { key: ')', kind: 'fn' }
            ]
        };
        host.innerHTML = `<div class="vd-calc" tabindex="0">
            <div class="vd-calc-tabs" role="tablist" aria-label="${esc(t('desktop.calc_mode_label'))}">
                <button type="button" role="tab" class="active" data-mode="standard" aria-selected="true">${esc(t('desktop.calc_standard'))}</button>
                <button type="button" role="tab" data-mode="scientific" aria-selected="false">${esc(t('desktop.calc_scientific'))}</button>
                <button type="button" role="tab" data-mode="programmer" aria-selected="false">${esc(t('desktop.calc_programmer'))}</button>
            </div>
            <label class="vd-calc-mode-select-wrap"><select class="vd-calc-mode-select" data-mode-select aria-label="${esc(t('desktop.calc_mode_label'))}">
                <option value="standard">${esc(t('desktop.calc_standard'))}</option>
                <option value="scientific">${esc(t('desktop.calc_scientific'))}</option>
                <option value="programmer">${esc(t('desktop.calc_programmer'))}</option>
            </select></label>
            <details class="vd-calc-prog-section" data-prog-section hidden open>
                <summary class="vd-calc-prog-summary">${esc(t('desktop.calc_base_label'))}</summary>
                <div class="vd-calc-prog-content">
                <div class="vd-calc-base" data-base-selector role="group" aria-label="${esc(t('desktop.calc_base_label'))}">
                    <button type="button" class="active" data-base="10" aria-pressed="true">${esc(t('desktop.calc_dec'))}</button>
                    <button type="button" data-base="16" aria-pressed="false">${esc(t('desktop.calc_hex'))}</button>
                    <button type="button" data-base="2" aria-pressed="false">${esc(t('desktop.calc_bin'))}</button>
                    <button type="button" data-base="8" aria-pressed="false">${esc(t('desktop.calc_oct'))}</button>
                </div>
                <div class="vd-calc-prog-display" data-prog-display>
                    <div class="vd-calc-prog-cell" data-prog-row="16"><span class="vd-calc-prog-label">HEX</span><span class="vd-calc-prog-value" data-hex>0</span></div>
                    <div class="vd-calc-prog-cell active" data-prog-row="10"><span class="vd-calc-prog-label">DEC</span><span class="vd-calc-prog-value" data-dec>0</span></div>
                    <div class="vd-calc-prog-cell" data-prog-row="8"><span class="vd-calc-prog-label">OCT</span><span class="vd-calc-prog-value" data-oct>0</span></div>
                    <div class="vd-calc-prog-cell" data-prog-row="2"><span class="vd-calc-prog-label">BIN</span><span class="vd-calc-prog-value" data-bin>0</span></div>
                </div>
                </div>
            </details>
            <div class="vd-calc-display" aria-label="${esc(t('desktop.calc_display_label'))}"><button type="button" class="vd-calc-copy" data-copy aria-label="${esc(t('desktop.calc_copy'))}" title="${esc(t('desktop.calc_copy'))}"><svg class="vd-calc-copy-icon vd-calc-copy-icon-idle" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5.5" y="5.5" width="7.5" height="8" rx="1.6"></rect><path d="M10.5 5.5V4.1A1.6 1.6 0 0 0 8.9 2.5H4.6A1.6 1.6 0 0 0 3 4.1v5.8a1.6 1.6 0 0 0 1.6 1.6h.9"></path></svg><svg class="vd-calc-copy-icon vd-calc-copy-icon-ok" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.2 8.4 6.4 11.6 12.8 4.8"></path></svg><svg class="vd-calc-copy-icon vd-calc-copy-icon-fail" width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5"></path></svg></button><div class="vd-calc-expression" data-expression>0</div><strong class="vd-calc-result" data-result aria-live="polite" aria-atomic="true">0</strong></div>
            <div class="vd-calc-keys" role="group" aria-label="${esc(t('desktop.calc_keys_label'))}">
                ${keySets.standard.map(calcButton).join('')}
            </div>
            <details class="vd-calc-history" data-history-panel open><summary class="vd-calc-history-summary"><span class="vd-calc-history-meta"><span class="vd-calc-history-title">${esc(t('desktop.calc_history'))}</span><span class="vd-calc-history-count" data-history-count hidden></span></span></summary><button type="button" class="vd-calc-history-clear" data-clear-history aria-label="${esc(t('desktop.calc_clear_history'))}" title="${esc(t('desktop.calc_clear_history'))}" hidden><svg width="12" height="12" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 4 12 12M12 4 4 12"></path></svg></button><ol class="vd-calc-history-list" data-history-list></ol><p class="vd-calc-history-empty" data-history-empty>${esc(t('desktop.calc_history_empty'))}</p></details>
        </div>`;
        const root = host.querySelector('.vd-calc');
        const focusRoot = () => {
            if (!root || typeof root.focus !== 'function' || root.isConnected === false) return;
            const desktopWindow = root.closest('.vd-window');
            if (desktopWindow && !desktopWindow.classList.contains('active')) return;
            const active = typeof document !== 'undefined' ? document.activeElement : null;
            if (active && active !== document.body && active !== document.documentElement && active.closest &&
                active.closest('[role="menu"], [role="dialog"], [aria-modal="true"], dialog[open], .vd-context-menu')) return;
            root.focus();
        };
        const displayEl = host.querySelector('.vd-calc-display');
        const expressionEl = host.querySelector('[data-expression]');
        const resultEl = host.querySelector('[data-result]');
        const historyEl = host.querySelector('[data-history-list]');
        const historyCountEl = host.querySelector('[data-history-count]');
        const historyEmptyEl = host.querySelector('[data-history-empty]');
        const historyClearEl = host.querySelector('[data-clear-history]');
        const copyEl = host.querySelector('[data-copy]');
        const keysEl = host.querySelector('.vd-calc-keys');
        const modeSelector = host.querySelector('[data-mode-select]');
        const historyPanel = host.querySelector('[data-history-panel]');
        const baseSelector = host.querySelector('[data-base-selector]');
        const progDisplay = host.querySelector('[data-prog-display]');
        const progSection = host.querySelector('[data-prog-section]');
        let expression = '';
        let mode = 'standard';
        let progBase = 10;
        let lastResult = 0;
        let copyTimer = null;
        let evalTimer = null;
        const history = [];
        const syncCompactSections = () => {
            const compact = root.clientHeight < 460;
            if (historyPanel) historyPanel.open = !compact;
            if (progSection && mode === 'programmer') progSection.open = !compact;
        };
        const compactObserver = typeof ResizeObserver === 'function' ? new ResizeObserver(syncCompactSections) : null;
        if (compactObserver) compactObserver.observe(root);
        syncCompactSections();
        const showCalculatorContextMenu = event => {
            if (!event.target.closest('.vd-calc-display')) return false;
            showContextMenu(event.clientX, event.clientY, [
                { labelKey: 'desktop.fm.copy', icon: 'copy', action: async () => {
                    try {
                        if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(resultEl.textContent || '0');
                    } catch (err) {
                        showDesktopNotification({ title: t('desktop.notification'), message: err.message });
                    }
                } }
            ]);
            return true;
        };
        wireContextMenuBoundary(root, { onContextMenu: showCalculatorContextMenu });
        const formatCalculatorValue = value => {
            if (value === 0 || value === -0) return '0';
            return String(value);
        };
        const setResultState = (text, state) => {
            resultEl.textContent = text;
            resultEl.classList.toggle('error', state === 'error');
            resultEl.classList.toggle('pending', state === 'pending');
            if (displayEl) displayEl.classList.toggle('has-error', state === 'error');
            const length = String(text || '').length;
            const scale = length > 18 ? 0.5 : length > 14 ? 0.62 : length > 11 ? 0.75 : length > 8 ? 0.88 : 1;
            resultEl.style.setProperty('--calc-result-scale', String(scale));
            updateProgrammerDisplay();
        };
        const syncProgrammerBaseRows = () => {
            if (!progDisplay) return;
            const current = String(progBase);
            progDisplay.querySelectorAll('[data-prog-row]').forEach(row => {
                row.classList.toggle('active', row.dataset.progRow === current);
            });
        };
        const syncActiveOperator = () => {
            if (!keysEl) return;
            const text = String(expression || '');
            let activeKey = '';
            if (mode === 'programmer') {
                const logicMatch = text.match(/(?:^|\s)(AND|OR|XOR|SHL|SHR|MOD|NOT)\s*$/);
                if (logicMatch) activeKey = logicMatch[1];
                else {
                    const opMatch = text.match(/([+\-*/])$/);
                    if (opMatch) activeKey = opMatch[1];
                }
            } else {
                const opMatch = text.match(/([+\-*/%^])$/);
                if (opMatch) activeKey = opMatch[1] === '^' ? 'power' : opMatch[1];
            }
            keysEl.querySelectorAll('[data-key]').forEach(btn => {
                btn.classList.toggle('op-active', activeKey !== '' && btn.dataset.key === activeKey);
            });
        };
        const updateProgrammerDisplay = () => {
            if (mode !== 'programmer' || !progDisplay) return;
            const num = parseInt(resultEl.textContent || '0', 10);
            const safeNum = Number.isFinite(num) ? num : 0;
            progDisplay.querySelector('[data-hex]').textContent = safeNum.toString(16).toUpperCase();
            progDisplay.querySelector('[data-dec]').textContent = String(safeNum);
            progDisplay.querySelector('[data-oct]').textContent = safeNum.toString(8);
            progDisplay.querySelector('[data-bin]').textContent = safeNum.toString(2);
        };
        const refresh = () => {
            expressionEl.textContent = expression || '0';
            const hasOverflow = expressionEl.scrollWidth > expressionEl.clientWidth + 1;
            expressionEl.classList.toggle('has-overflow', hasOverflow);
            if (hasOverflow) expressionEl.scrollLeft = expressionEl.scrollWidth;
            syncActiveOperator();
        };
        const previewExpression = () => {
            if (!expression) {
                setResultState('0', '');
                return;
            }
            try {
                const value = mode === 'programmer'
                    ? evaluateProgrammerExpression(expression, progBase)
                    : evaluateCalculatorExpression(expression);
                const result = mode === 'programmer' ? value : Number(value.toFixed(10));
                lastResult = result;
                setResultState(formatCalculatorValue(result), '');
            } catch (err) {
                setResultState(formatCalculatorValue(lastResult), 'pending');
            }
        };
        const renderHistory = () => {
            if (historyEl) {
                historyEl.innerHTML = history.map((item, index) => {
                    const separator = item.lastIndexOf(' = ');
                    const expr = separator >= 0 ? item.slice(0, separator) : item;
                    const value = separator >= 0 ? item.slice(separator + 3) : '';
                    const restore = `${esc(t('desktop.calc_history_restore'))}: ${esc(value)}`;
                    return `<li><button type="button" class="vd-calc-history-entry" data-history-index="${index}" aria-label="${restore}" title="${esc(expr)} = ${esc(value)}"><span class="vd-calc-history-expr">${esc(expr)}</span><span class="vd-calc-history-value">${esc(value)}</span></button></li>`;
                }).join('');
            }
            if (historyCountEl) {
                historyCountEl.textContent = String(history.length);
                historyCountEl.hidden = history.length === 0;
            }
            if (historyEmptyEl) historyEmptyEl.hidden = history.length > 0;
            if (historyClearEl) historyClearEl.hidden = history.length === 0;
        };
        const evaluate = () => {
            if (!expression) return;
            let value;
            if (mode === 'programmer') {
                value = evaluateProgrammerExpression(expression, progBase);
            } else {
                value = evaluateCalculatorExpression(expression);
            }
            let result;
            if (mode === 'programmer') {
                result = value;
            } else {
                result = Number(value.toFixed(10));
            }
            history.unshift(`${expression} = ${result}`);
            history.splice(8);
            renderHistory();
            expression = String(result);
            lastResult = result;
            setResultState(formatCalculatorValue(result), '');
            refresh();
            resultEl.classList.remove('evaluated');
            void resultEl.offsetWidth;
            resultEl.classList.add('evaluated');
            if (evalTimer) clearTimeout(evalTimer);
            evalTimer = setTimeout(() => {
                resultEl.classList.remove('evaluated');
                evalTimer = null;
            }, 220);
        };
        const animateButton = key => {
            const btn = host.querySelector(`[data-key="${esc(key)}"]`);
            if (!btn) return;
            btn.classList.add('pressed');
            setTimeout(() => btn.classList.remove('pressed'), 120);
        };
        const flashDisplay = () => {
            resultEl.classList.add('typing');
            setTimeout(() => resultEl.classList.remove('typing'), 150);
        };
        const setSearchExpression = rawExpression => {
            if (typeof rawExpression !== 'string') return false;
            const nextExpression = rawExpression.trim();
            if (!nextExpression || nextExpression.length > 80) return false;
            try { evaluateCalculatorExpression(nextExpression); } catch (_) { return false; }
            if (mode === 'programmer') selectMode('standard');
            expression = nextExpression;
            refresh();
            previewExpression();
            flashDisplay();
            focusRoot();
            return true;
        };
        const validDigitForBase = ch => {
            if (ch === 'HEX_C') return progBase === 16;
            if (progBase === 2) return /[01]/.test(ch);
            if (progBase === 8) return /[0-7]/.test(ch);
            if (progBase === 10) return /[0-9]/.test(ch);
            if (progBase === 16) return /[0-9A-Fa-f]/.test(ch);
            return true;
        };
        const press = key => {
            try {
                if (key === 'C') expression = '';
                else if (key === 'CE') expression = clearCalculatorEntry(expression, mode, progBase);
                else if (key === 'backspace') expression = expression.slice(0, -1);
                else if (key === '=') {
                    evaluate();
                    animateButton('=');
                    return;
                }
                else if (mode === 'programmer') {
                    if (['AND','OR','XOR','SHL','SHR','MOD'].includes(key)) expression += ` ${key} `;
                    else if (key === 'NOT') expression += 'NOT ';
                    else if (key === 'HEX_C') {
                        if (validDigitForBase(key)) expression += 'C';
                    }
                    else if (/^[0-9A-Fa-f]$/.test(key)) {
                        if (validDigitForBase(key)) expression += key;
                    }
                    else if (['+','-','*','/','(',')'].includes(key)) expression += key;
                }
                else if (key === 'negate') expression = negateCalculatorExpression(expression);
                else if (key === 'square') expression += '^2';
                else if (key === 'power') expression += '^';
                else if (key === 'n!') expression += '!';
                else if (['sin', 'cos', 'tan', 'log', 'ln', 'sqrt'].includes(key)) expression += `${key}(`;
                else expression += key;
                refresh();
                previewExpression();
                flashDisplay();
            } catch (err) {
                resultEl.classList.remove('pending');
                resultEl.classList.add('error');
                resultEl.textContent = calculatorErrorMessage(err);
                if (displayEl) displayEl.classList.add('has-error');
            }
        };
        const bindKeyButtons = () => {
            host.querySelectorAll('[data-key]').forEach(btn => btn.addEventListener('click', () => {
                btn.classList.add('pressed');
                setTimeout(() => btn.classList.remove('pressed'), 120);
                press(btn.dataset.key);
            }));
        };
        const syncProgrammerKeyStates = () => {
            if (!keysEl) return;
            keysEl.querySelectorAll('[data-key]').forEach(btn => {
                const key = btn.dataset.key;
                let disabled = false;
                if (mode === 'programmer') {
                    if (key === 'HEX_C') disabled = progBase !== 16;
                    else if (key === 'A' || key === 'B' || key === 'D' || key === 'E' || key === 'F') disabled = !validDigitForBase(key);
                    else if (/^[0-9]$/.test(key)) disabled = !validDigitForBase(key);
                }
                btn.disabled = disabled;
                btn.setAttribute('aria-disabled', disabled ? 'true' : 'false');
            });
        };
        const renderCalculatorKeys = () => {
            if (!keysEl) return;
            keysEl.innerHTML = (keySets[mode] || keySets.standard).map(calcButton).join('');
            bindKeyButtons();
            syncProgrammerKeyStates();
            syncActiveOperator();
        };
        renderCalculatorKeys();
        renderHistory();
        syncProgrammerBaseRows();
        const carryCalculatorValue = (text, fromMode, toMode, base) => {
            if (!text) return '';
            let value;
            try {
                value = fromMode === 'programmer'
                    ? evaluateProgrammerExpression(text, progBase)
                    : evaluateCalculatorExpression(text);
            } catch (err) {
                return '';
            }
            if (!Number.isFinite(value)) return '';
            const result = fromMode === 'programmer' ? value : Number(value.toFixed(10));
            if (toMode !== 'programmer') return String(result);
            const integer = Math.trunc(result);
            return integer.toString(base).toUpperCase();
        };
        const selectMode = nextMode => {
            if (!['standard', 'scientific', 'programmer'].includes(nextMode) || nextMode === mode) return;
            const carried = carryCalculatorValue(expression, mode, nextMode, progBase);
            host.querySelectorAll('[data-mode]').forEach(item => {
                const active = item.dataset.mode === nextMode;
                item.classList.toggle('active', active);
                item.setAttribute('aria-selected', active ? 'true' : 'false');
            });
            mode = nextMode;
            root.classList.toggle('scientific-on', mode === 'scientific');
            root.classList.toggle('programmer-on', mode === 'programmer');
            if (progSection) progSection.hidden = mode !== 'programmer';
            if (modeSelector) modeSelector.value = mode;
            syncCompactSections();
            renderCalculatorKeys();
            expression = carried;
            syncProgrammerBaseRows();
            refresh();
            previewExpression();
        };
        const selectBase = nextBase => {
            if (!Number.isFinite(nextBase) || nextBase === progBase) return;
            const carried = carryCalculatorValue(expression, mode, 'programmer', nextBase);
            host.querySelectorAll('[data-base]').forEach(item => {
                const active = parseInt(item.dataset.base, 10) === nextBase;
                item.classList.toggle('active', active);
                item.setAttribute('aria-pressed', active ? 'true' : 'false');
            });
            progBase = nextBase;
            expression = carried;
            syncProgrammerBaseRows();
            refresh();
            previewExpression();
            syncProgrammerKeyStates();
        };
        host.querySelectorAll('[data-mode]').forEach(btn => btn.addEventListener('click', () => {
            selectMode(btn.dataset.mode);
        }));
        if (modeSelector) modeSelector.addEventListener('change', () => selectMode(modeSelector.value));
        host.querySelectorAll('[data-base]').forEach(btn => btn.addEventListener('click', () => {
            selectBase(parseInt(btn.dataset.base, 10));
        }));
        if (progDisplay) {
            progDisplay.querySelectorAll('[data-prog-row]').forEach(row => row.addEventListener('click', () => {
                selectBase(parseInt(row.dataset.progRow, 10));
            }));
        }
        if (historyEl) historyEl.addEventListener('click', event => {
            const btn = event.target.closest('[data-history-index]');
            if (!btn) return;
            const item = history[Number(btn.dataset.historyIndex)];
            if (!item) return;
            const separator = item.lastIndexOf(' = ');
            expression = separator >= 0 ? item.slice(separator + 3) : item;
            refresh();
            previewExpression();
            flashDisplay();
        });
        if (historyClearEl) historyClearEl.addEventListener('click', () => {
            history.splice(0, history.length);
            renderHistory();
        });
        const setCopyFeedback = state => {
            if (!copyEl) return;
            copyEl.classList.toggle('copied', state === 'copied');
            copyEl.classList.toggle('failed', state === 'failed');
            const label = state === 'copied' ? t('desktop.calc_copied') : state === 'failed' ? t('desktop.calc_copy_failed') : t('desktop.calc_copy');
            copyEl.setAttribute('aria-label', label);
            copyEl.setAttribute('title', label);
            if (copyTimer) clearTimeout(copyTimer);
            copyTimer = setTimeout(() => {
                copyEl.classList.remove('copied', 'failed');
                copyEl.setAttribute('aria-label', t('desktop.calc_copy'));
                copyEl.setAttribute('title', t('desktop.calc_copy'));
            }, 1400);
        };
        const copyResult = async () => {
            const text = resultEl.textContent || '0';
            try {
                if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('clipboard unavailable');
                // A clipboard write that never settles must not leave the button without feedback.
                await Promise.race([
                    navigator.clipboard.writeText(text),
                    new Promise((resolve, reject) => setTimeout(() => reject(new Error('clipboard timeout')), 1500))
                ]);
                setCopyFeedback('copied');
            } catch (err) {
                setCopyFeedback('failed');
                if (typeof showDesktopNotification === 'function') {
                    showDesktopNotification({ title: t('desktop.notification'), message: t('desktop.calc_copy_failed') });
                }
            }
        };
        if (copyEl) copyEl.addEventListener('click', copyResult);
        root.addEventListener('keydown', event => {
            if (event.target !== root && (event.key === 'Enter' || event.key === ' ')) return;
            if ((event.ctrlKey || event.metaKey) && (event.key === 'c' || event.key === 'C')) {
                event.preventDefault();
                copyResult();
                return;
            }
            if (event.key === 'Escape') {
                event.preventDefault();
                animateButton('C');
                press('C');
                return;
            }
            const map = { Enter: '=', Backspace: 'backspace', Escape: 'C', '*': '*', '/': '/' };
            const key = map[event.key] || event.key;
            if (mode === 'programmer') {
                const programmerKey = key === 'backspace' ? 'backspace' : (key === 'c' ? 'HEX_C' : key.toUpperCase());
                if (/^[0-9A-Fa-f]$/.test(key) || ['+','-','*','/','(',')','=','backspace'].includes(key)) {
                    event.preventDefault();
                    animateButton(programmerKey);
                    press(programmerKey);
                    return;
                }
            }
            if (/^[0-9.+\-()%*/^!]$/.test(key) || ['=', 'backspace', 'C'].includes(key)) {
                event.preventDefault();
                animateButton(key);
                press(key);
            }
        });
        focusRoot();
        calculatorInstances.set(id, setSearchExpression);
        registerWindowCleanup(id, () => {
            calculatorInstances.delete(id);
            if (compactObserver) compactObserver.disconnect();
            if (copyTimer) clearTimeout(copyTimer);
            if (evalTimer) clearTimeout(evalTimer);
            host.innerHTML = '';
        });
        if (typeof renderCtx.expression === 'string') setSearchExpression(renderCtx.expression);
    }

    function openExpression(windowId, expression) {
        const setExpression = calculatorInstances.get(windowId);
        return typeof setExpression === 'function' ? setExpression(expression) : false;
    }

    function evaluateProgrammerExpression(expression, base) {
        const tokens = tokenizeProgrammerExpression(expression, base);
        return parseProgrammerExpression(tokens);
    }

    function rejectZeroDivisor(operator, right) {
        if ((operator === '/' || operator === '%' || operator === 'MOD') && right === 0) {
            throw new Error('Invalid expression');
        }
    }

    function tokenizeProgrammerExpression(expression, base) {
        const tokens = [];
        let index = 0;
        const isDigit = ch => {
            if (base === 2) return ch === '0' || ch === '1';
            if (base === 8) return ch >= '0' && ch <= '7';
            if (base === 10) return ch >= '0' && ch <= '9';
            if (base === 16) return (ch >= '0' && ch <= '9') || (ch >= 'A' && ch <= 'F') || (ch >= 'a' && ch <= 'f');
            return false;
        };
        while (index < expression.length) {
            const char = expression[index];
            if (/\s/.test(char)) {
                index += 1;
                continue;
            }
            if (isDigit(char)) {
                const start = index;
                while (index < expression.length && isDigit(expression[index])) index += 1;
                const numStr = expression.slice(start, index);
                const value = parseInt(numStr, base);
                if (!Number.isFinite(value)) throw new Error('Invalid expression');
                tokens.push({ type: 'number', value });
                continue;
            }
            if ((char >= 'a' && char <= 'z') || (char >= 'A' && char <= 'Z')) {
                const start = index;
                while (index < expression.length) {
                    const current = expression[index];
                    if ((current >= 'a' && current <= 'z') || (current >= 'A' && current <= 'Z')) {
                        index += 1;
                    } else {
                        break;
                    }
                }
                tokens.push({ type: 'identifier', value: expression.slice(start, index) });
                continue;
            }
            if ('+-*/%^()!'.includes(char)) {
                tokens.push({ type: 'operator', value: char });
                index += 1;
                continue;
            }
            throw new Error('Invalid expression');
        }
        tokens.push({ type: 'eof', value: '' });
        return tokens;
    }

    function parseProgrammerExpression(tokens) {
        let position = 0;
        const peek = () => tokens[position] || { type: 'eof', value: '' };
        const consume = () => tokens[position++] || { type: 'eof', value: '' };
        const expectOperator = (value) => {
            const token = consume();
            if (token.type !== 'operator' || token.value !== value) throw new Error('Invalid expression');
        };
        const parseExpression = () => parseBitwiseOr();
        const parseBitwiseOr = () => {
            let value = parseBitwiseXor();
            while (peek().type === 'identifier' && peek().value === 'OR') {
                consume();
                value = value | parseBitwiseXor();
            }
            return value;
        };
        const parseBitwiseXor = () => {
            let value = parseBitwiseAnd();
            while (peek().type === 'identifier' && peek().value === 'XOR') {
                consume();
                value = value ^ parseBitwiseAnd();
            }
            return value;
        };
        const parseBitwiseAnd = () => {
            let value = parseShift();
            while (peek().type === 'identifier' && peek().value === 'AND') {
                consume();
                value = value & parseShift();
            }
            return value;
        };
        const parseShift = () => {
            let value = parseAdditive();
            while (peek().type === 'identifier' && (peek().value === 'SHL' || peek().value === 'SHR')) {
                const op = consume().value;
                const right = parseAdditive();
                value = op === 'SHL' ? value << right : value >> right;
            }
            return value;
        };
        const parseAdditive = () => {
            let value = parseMultiplicative();
            while (peek().type === 'operator' && (peek().value === '+' || peek().value === '-')) {
                const operator = consume().value;
                const right = parseMultiplicative();
                value = operator === '+' ? value + right : value - right;
            }
            return value;
        };
        const parseMultiplicative = () => {
            let value = parseUnary();
            while ((peek().type === 'operator' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) || (peek().type === 'identifier' && peek().value === 'MOD')) {
                const operator = peek().type === 'identifier' ? consume().value : consume().value;
                const right = parseUnary();
                rejectZeroDivisor(operator, right);
                if (operator === '*') value *= right;
                else if (operator === '/') value = Math.floor(value / right);
                else if (operator === '%' || operator === 'MOD') value %= right;
            }
            return value;
        };
        const parseUnary = () => {
            if (peek().type === 'identifier' && peek().value === 'NOT') {
                consume();
                return ~parseUnary();
            }
            if (peek().type === 'operator' && (peek().value === '+' || peek().value === '-')) {
                const operator = consume().value;
                const value = parseUnary();
                return operator === '-' ? -value : value;
            }
            return parsePrimary();
        };
        const parsePrimary = () => {
            const token = consume();
            if (token.type === 'number') return token.value;
            if (token.type === 'operator' && token.value === '(') {
                const value = parseExpression();
                expectOperator(')');
                return value;
            }
            throw new Error('Invalid expression');
        };
        const value = parseExpression();
        if (peek().type !== 'eof') throw new Error('Invalid expression');
        return value;
    }

    window.CalculatorApp = { render, dispose, openExpression };
}());
