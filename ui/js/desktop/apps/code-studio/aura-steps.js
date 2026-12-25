    // Aura: the steps of a turn, a line for each thing she has done. A line opens to what it was about and what it brought.

    const AURA_STEPS_SHOWN = 4;     // of a turn that runs
    const AURA_LONG_MS = 3000;      // from there on the time of a step is worth a number

    // What cannot be said about the steps in words is said with the names of the tools.
    function auraStepLines(steps) {
        return tryAura(() => AURA_MODEL.stepLines(steps), null) || steps.map(({ id, tool, state: phase }) => ({ id, verb: 'other', joins: false, state: phase, steps: [], ms: 0, error: '', label: { key: '', text: String(tool || '') } }));
    }

    // Which lines are shown: the last ones while the turn runs, none when it is over, all when somebody has opened them. One line
    // needs no line above it.
    function auraStepPlan(turn) {
        const parts = turn.parts.filter(part => part.kind === 'steps').map(part => ({ part, lines: auraStepLines(part.steps) }));
        const count = parts.reduce((sum, { lines }) => sum + lines.length, 0);
        const runs = turn.status === 'running';
        const most = turn.open || count < 2 ? count : runs ? AURA_STEPS_SHOWN : 0;
        let before = 0;
        const shown = new Map(parts.map(({ part, lines }) => {
            const from = Math.max(0, count - most - before);
            before += lines.length;
            return [part, { lines, from }];
        }));
        return { shown, first: parts.length ? parts[0].part : null, head: count > 1 && (!runs || count > AURA_STEPS_SHOWN), sum: tryAura(() => AURA_MODEL.stepSum(turn), { count, failed: 0 }), open: !!turn.open };
    }

    function createAuraStepHead(turn) {
        const button = studioButton('cs-steps-head', () => {
            turn.open = !turn.open;
            redrawAuraTurn(turn);
        });
        button.dataset.auraSteps = '';
        button.innerHTML = `<span class="cs-aura-icon">${csIcon('chevron-right', 12)}</span><span></span>`;
        return button;
    }

    function updateAuraStepHead(button, { sum, open }, turn) {
        const steps = sum.count === 1 ? tr('codeStudio.auraOneStep', '1 step') : tr('codeStudio.auraSteps', '{{count}} steps', { count: formatNumber(sum.count) });
        setAttribute(button, 'aria-expanded', String(open));
        const failed = !sum.failed ? '' : sum.failed === 1 ? tr('codeStudio.auraOneFailed', '1 failed') : tr('codeStudio.auraFailedSteps', '{{count}} failed', { count: formatNumber(sum.failed) });
        setText(button.children[1], [steps, turn.took >= 1000 ? auraDuration(turn.took) : '', failed].filter(Boolean).join(', '));
    }

    function renderAuraSteps(element, part, { shown }) {
        const { lines, from } = shown.get(part);
        element.classList.toggle('is-folded', from >= lines.length);
        element.inert = from >= lines.length;
        // Folded lines stay until the fold is closed, so nothing vanishes in the middle of it.
        const first = from >= lines.length ? Math.max(0, lines.length - AURA_STEPS_SHOWN) : from;
        syncAuraParts(element.firstElementChild, lines.slice(first).map(line => ({ key: line.id, line })), createAuraStep, updateAuraStep, ({ line }) => line.label.code || line.label.text);
    }

    function createAuraStep({ line }) {
        const row = document.createElement('li');
        row.className = 'cs-step';
        row.innerHTML = `<div class="cs-step-line"><span class="cs-aura-icon"></span><span class="cs-step-text"></span><span class="cs-aura-time"></span></div>`;
        row.auraSince = line.state === 'running' ? Date.now() : 0;
        const more = studioButton('cs-iconbtn is-small cs-step-more', () => toggleAuraStep(row));
        setIcon(more, 'chevron-down', 12);
        const head = row.firstElementChild;
        head.append(more);
        head.addEventListener('click', bind(event => {
            if (more.hidden || event.target.closest('a, button') || String(window.getSelection())) return;
            toggleAuraStep(row);
        }));
        return row;
    }

    function updateAuraStep(row, { line }) {
        row.auraLine = line;
        const [icon, text, time, more] = row.firstElementChild.children;
        const states = { running: tr('codeStudio.auraStateRunning', 'Running'), waiting: tr('codeStudio.auraStateWaiting', 'Waits for your approval'),
            failed: tr('codeStudio.auraStateFailed', 'Failed'), cancelled: tr('codeStudio.auraStateCancelled', 'Not finished'), done: tr('codeStudio.auraStateDone', 'Done') };
        row.dataset.state = line.state;
        icon.classList.toggle('is-running', line.state === 'running');
        setIcon(icon, { running: '', waiting: 'lock', failed: 'error', cancelled: 'skipped', done: 'check' }[line.state], 14);
        setAttribute(icon, 'role', 'img');
        setAttribute(icon, 'aria-label', states[line.state]);
        const note = line.state === 'failed' ? line.error : line.state === 'waiting' ? states.waiting : '';
        const { key, code, vars } = line.label;
        const words = code || (key ? tr(key, line.label.text, vars) : line.label.text);
        const drawn = words + '|' + note;
        if (text.dataset.drawn !== drawn) {
            text.dataset.drawn = drawn;
            text.replaceChildren(...(code ? [auraSigned('code', code)] : auraStepWords(line)));
            if (note) text.append(auraSigned('small', note));
        }
        const ms = line.state === 'running' && row.auraSince ? Date.now() - row.auraSince : line.ms;
        setText(time, ms >= AURA_LONG_MS ? auraDuration(ms) : '');
        const details = AURA_MODEL.stepDetails(line);
        more.hidden = !details.length;
        setAttribute(more, 'aria-label', tr('codeStudio.auraStepDetails', 'Details: {{step}}', { step: words }));
        setAttribute(more, 'aria-expanded', String(!!row.children[1]));
        if (row.children[1]) fillAuraStep(row, details);
    }

    // The sentence with the names of its files as links to them. The place of a name in it is a matter of the language.
    function auraStepWords({ verb, steps, label }) {
        const { key, text, vars = {} } = label;
        if (!['read', 'write'].includes(verb)) return nameNodes(key ? tr(key, text, vars) : text);
        const names = Object.keys(vars).filter(name => name !== 'count');
        const mark = String.fromCharCode(1);
        const parts = tr(key, text, { ...vars, ...Object.fromEntries(names.map(name => [name, mark + name + mark])) }, { exact: true }).split(mark);
        return parts.flatMap((part, index) => {
            if (index % 2 === 0) return [part];
            const step = steps.find(item => baseName(item.subject) === vars[part]);
            return step ? [auraFileLink(step.subject, vars[part])] : nameNodes(vars[part]);
        });
    }

    // A file that a step or the answer names. What leads out of the workspace is only its name.
    function auraFileLink(path, text) {
        const target = AURA_MODEL.linkTarget(path);
        if (!target || target.kind !== 'file') return auraSigned('span', text);
        const link = auraLink(target);
        link.className = 'cs-md-file';
        setText(link, text);
        return link;
    }

    function auraSigned(tag, text) {
        const element = document.createElement(tag);
        setSignText(element, text);
        return element;
    }

    function toggleAuraStep(row) {
        keepAuraPlace(() => {
            if (row.children[1]) row.children[1].remove();
            else {
                row.append(Object.assign(document.createElement('div'), { className: 'cs-step-details' }));
                fillAuraStep(row, AURA_MODEL.stepDetails(row.auraLine));
            }
        });
        setAttribute(row.querySelector('.cs-step-more'), 'aria-expanded', String(!!row.children[1]));
    }

    function fillAuraStep(row, details) {
        const host = row.children[1];
        const drawn = JSON.stringify(details);
        if (host.auraDrawn === drawn) return;
        host.auraDrawn = drawn;
        host.replaceChildren(...details.flatMap(({ path, text }) => {
            const name = path ? document.createElement('p') : null;
            if (name) name.append(auraFileLink(path, codeStudioDesktopPath(path)));
            const body = text ? Object.assign(auraSigned('pre', text), { tabIndex: 0 }) : null;
            return [name, body].filter(Boolean);
        }));
    }
