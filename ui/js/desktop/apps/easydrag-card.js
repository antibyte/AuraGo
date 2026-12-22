// EasyDrag step cards: the markup, state and tool buttons of each step on the canvas. The canvas
// (easydrag-canvas.js) decides when a card is drawn; this module decides what it shows.
(function () {
    'use strict';

    const ED = window.EasyDrag = window.EasyDrag || {};
    // CARD_TEXT_MAX is how many characters a card's summary value keeps; a longer one ends at a word
    // with "…" and the card's tooltip holds the whole text.
    const CARD_TEXT_MAX = 56;

    // portLabels are the texts beside node n's outputs ('' for the one plain output), and stubWidth the
    // width the longest of them needs beside the card (0 without any). A label ends at 84px, which keeps
    // the "+" inside the gap between two laid-out columns. The wires keep their count pills clear of it.
    function portLabels(t, n, ports) {
        return ports.map(p => ports.length > 1 || p !== 'out' ? ED.canvas.portLabel(t, n, p) : '');
    }

    function stubWidth(labels) {
        const longest = Math.max(0, ...labels.map(l => l.length));
        return longest ? Math.round(Math.min(84, Math.max(36, longest * 6.8 + 12))) : 0;
    }

    // layoutRoom is the extra column distance a step with labelled outputs needs when flows are laid
    // out, so a wire's count pill still fits beside the labels.
    function layoutRoom(t, n, ports) {
        return stubWidth(portLabels(t, n, ports));
    }

    // create draws the cards of host into opts.host; opts.canvas is the canvas element (the focus of a
    // card tool that goes away lands there) and opts.later the canvas's tracked timeout.
    function create(ed, opts) {
        const core = ED.core;
        const G = ED.geometry;
        const { t, esc } = ed;
        const el = opts.canvas;
        const nodesHost = opts.host;
        const later = opts.later;
        const nodeEls = new Map();
        // signatures and states hold what each card's markup and its state (paintState) were
        // drawn from, by node id.
        const signatures = new Map();
        const states = new Map();
        // toolsOn holds the cards whose tool buttons are tab stops (the selected ones), by node id.
        const toolsOn = new Map();
        // named holds the key and label each card was drawn with; a change to them can alter
        // the summaries of other cards that reference the node.
        const named = new Map();
        // keyIndex maps node keys to nodes for summaries; it is rebuilt when the model or its version
        // changes (a run view brings its own model, which starts at version 0 again).
        let keyIndex = new Map();
        let keyIndexModel = null;
        let keyIndexVersion = -1;

        // forget drops what was cached for the current document (on a reset).
        function forget() {
            keyIndexModel = null;
            keyIndexVersion = -1;
        }

        // Whether a name needs two lines is measured from its text: the room beside the tile and the
        // label's font are read from one probe card per theme, never from the cards themselves.
        let nameBox = null;
        function nameMetrics() {
            const theme = (document.body && document.body.dataset && document.body.dataset.theme) || '';
            if (nameBox && nameBox.theme === theme) return nameBox;
            const box = { theme, room: 152, width: text => text.length * 8.4 };
            const probe = document.createElement('div');
            probe.className = 'ed-node';
            probe.style.visibility = 'hidden';
            probe.innerHTML = '<div class="ed-node-tile"></div><div class="ed-node-body"><div class="ed-node-label">x</div></div>';
            nodesHost.appendChild(probe);
            const label = probe.querySelector('.ed-node-label');
            const ink = document.createElement('canvas');
            const pen = label && label.clientWidth > 0 && ink.getContext && ink.getContext('2d');
            if (pen) {
                const style = getComputedStyle(label);
                pen.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
                if (style.letterSpacing !== 'normal') pen.letterSpacing = style.letterSpacing;
                box.room = label.clientWidth;
                box.width = text => pen.measureText(text).width;
            }
            probe.remove();
            // measured with a stand-in font while the real one still loads: measure again next time
            if (pen && !(document.fonts && document.fonts.status === 'loading')) nameBox = box;
            return box;
        }
        function twoLines(name) {
            const box = nameMetrics();
            return box.width(name) > box.room;
        }

        function info(n) { return ed.model.info(n.type); }

        function outCount(n) { return ed.model.outputs(n).length; }

        function displayValue(n, i, name, max) {
            const spec = (i.params || []).find(p => p.name === name);
            let value = n.params[name];
            if (value === undefined && spec) value = spec.default;
            if (value === undefined || value === null || value === '') return '';
            if (spec && Array.isArray(spec.options)) {
                const opt = spec.options.find(o => String(o.value) === String(value));
                if (opt) return opt.card_label || opt.label;
            }
            if (typeof value === 'object') return Array.isArray(value) ? t('easydrag.ui.summary_items', { count: value.length }) : '';
            let text = String(value).replace(/\{\{\s*([a-z][a-z0-9_]*)([^}]*)\}\}/g, (m, root, rest) => {
                const src = byKey(root);
                const label = src ? src.label : root;
                const field = rest.replace(/\|.*$/, '').trim().replace(/^\./, '');
                return '‹' + label + (field ? ' › ' + field : '') + '›';
            });
            text = text.replace(/\s+/g, ' ').trim();
            return ED.canvas.clip(text, max);
        }

        // byKey looks a node up by key like model.byKey (the first node wins), without a scan per call.
        function byKey(key) {
            if (keyIndexModel !== ed.model || keyIndexVersion !== ed.model.version) {
                keyIndex = new Map();
                ed.model.doc.nodes.forEach(n => { if (!keyIndex.has(n.key)) keyIndex.set(n.key, n); });
                keyIndexModel = ed.model;
                keyIndexVersion = ed.model.version;
            }
            return keyIndex.get(key) || null;
        }

        function summary(n, i, max) {
            if (!i) return n.type;
            const text = String(i.summary || '').replace(/\{([a-z_]+)\}/g, (m, name) => displayValue(n, i, name, max)).trim();
            return text.replace(/^[·\s]+|[·\s]+$/g, '');
        }

        function statusOf(id) {
            const step = ed.run && ed.run.steps && ed.run.steps.get(id);
            return step ? step.status : '';
        }

        // issueCounts counts the open error issues per step once per pass (a scan per card was O(V·I)).
        function issueCounts() {
            const counts = new Map();
            (ed.issues || []).forEach(is => { if (is && is.severity === 'error' && is.node_id) counts.set(is.node_id, (counts.get(is.node_id) || 0) + 1); });
            return counts;
        }

        // paintCard brings a card's run status, badges, error box and accessible name up to date when
        // they changed, without touching its markup: run events and new issues come through here (F6).
        // The signature holds everything a run event or an issue can change on a card.
        function paintCard(n, counts) {
            const card = nodeEls.get(n.id);
            if (!card) return;
            const status = statusOf(n.id);
            const step = ed.run && ed.run.steps && ed.run.steps.get(n.id);
            const issues = counts.get(n.id) || 0;
            const state = JSON.stringify([status, step && step.item_count, step && step.duration_ms, step && step.error_code, step && step.error_message, step && !!step.effect_uncertain, ed.run && ed.run.mode, issues]);
            if (states.get(n.id) === state) return;
            states.set(n.id, state);
            const nextClass = classesFor(n) + (card.classList.contains('is-new') ? ' is-new' : '');
            if (card.className !== nextClass) card.className = nextClass;
            paintState(card, n, info(n), status, step, issues);
            flash(card, status);
        }

        // flash marks a card once when a step that was running succeeds; a finished run that is only
        // opened shows the green border without it.
        function flash(card, status) {
            const was = card.dataset.edStatus || '';
            card.dataset.edStatus = status;
            if (was !== 'running' || status !== 'success') return;
            card.setAttribute('data-ed-flash', '');
            later(() => card.removeAttribute('data-ed-flash'), 900);
        }

        // cardName is a card's accessible name (U7): its label and its state (turned off, not set up or
        // blocked, open issues, the run status), so a screen reader hears more than the name.
        function cardName(n, i, status, issues) {
            const parts = [n.label || (i && i.label) || n.type];
            if (n.settings && n.settings.disabled) parts.push(t('easydrag.ui.card_state_off'));
            const avail = i ? (i.availability || {}).state : '';
            if (!i) parts.push(t('easydrag.ui.badge_unknown'));
            else if (avail === 'needs_setup') parts.push(t('easydrag.ui.badge_needs_setup'));
            else if (avail === 'blocked') parts.push(t('easydrag.ui.badge_blocked'));
            if (issues) parts.push(t('easydrag.ui.badge_incomplete'));
            if (status) parts.push(ED.status.word(t, ED.status.ofStep((ed.run && ed.run.steps && ed.run.steps.get(n.id)) || { status }, !!ed.run && ed.run.mode === 'simulation')));
            return parts.join(', ');
        }

        // badgesMarkup draws a card's badges: availability, risk, open issues and the run status
        // with its duration.
        function badgesMarkup(n, i, status, step, issues) {
            const avail = i ? (i.availability || {}).state : 'missing';
            const badges = [];
            if (!i) badges.push('<span class="ed-badge ed-badge--warn" title="' + esc(t('easydrag.ui.badge_unknown')) + '">' + core.icon('alert') + '</span>');
            else if (avail === 'needs_setup') badges.push('<span class="ed-badge ed-badge--warn" title="' + esc(t('easydrag.ui.badge_needs_setup')) + '">' + core.icon('settings') + '</span>');
            else if (avail === 'blocked') badges.push('<span class="ed-badge ed-badge--warn" title="' + esc(t('easydrag.ui.badge_blocked')) + '">' + core.icon('lock') + '</span>');
            if (i && i.risky) badges.push('<span class="ed-badge ed-badge--risk" title="' + esc(t('easydrag.ui.badge_risky')) + '">' + core.icon('alert') + '</span>');
            if (issues) badges.push('<span class="ed-badge ed-badge--issue" title="' + esc(t('easydrag.ui.badge_incomplete')) + '"></span>');
            if (status) {
                const value = ED.status.ofStep(step || { status }, !!ed.run && ed.run.mode === 'simulation');
                const dur = step && step.duration_ms ? ' · ' + core.fmt.duration(step.duration_ms) : '';
                badges.push(ED.status.disc(value, 18, { t, title: ED.status.word(t, value) + dur }));
            }
            return badges.join('');
        }

        // stateLine is the card's third line: the running or last run first, then why the step would not
        // run (turned off, not set up, unfinished). null: the card has no third line.
        function stateLine(n, i, status, step, issues) {
            // Text only: the corner badge carries the state's glyph and colour, the line says it in words.
            const record = step || (status ? { status } : null);
            if (record && status && status !== 'pending' && status !== 'queued') {
                const value = ED.status.ofStep(record, !!ed.run && ed.run.mode === 'simulation');
                const word = ED.status.word(t, value);
                const time = Number(record.duration_ms) > 0 ? core.fmt.duration(record.duration_ms) : '';
                if (value === 'running' || value === 'waiting') return { tone: 'run', text: t('easydrag.ui.card_active', { status: word }) };
                if (value === 'failed') {
                    // one line with the reason; the tooltip and the panel have all of it
                    const reason = core.stepErrorText(t, record);
                    return { tone: 'error', text: reason || word, title: reason ? t('easydrag.ui.card_failed', { status: word, reason }) : word };
                }
                const lead = value === 'ok' && Number.isFinite(record.item_count) ? ED.format.plural(t, 'easydrag.ui.run_items', record.item_count) : word;
                return { tone: value === 'uncertain' || value === 'blocked' ? 'warn' : '', text: time ? lead + ' · ' + time : lead };
            }
            if (n.settings && n.settings.disabled) return { tone: '', text: t('easydrag.ui.card_off') };
            const avail = i ? (i.availability || {}).state : 'missing';
            const warn = key => ({ tone: 'warn', text: t(key) });
            // short words here: the badge and the accessible name carry the full sentence
            if (!i) return warn('easydrag.ui.card_unknown');
            if (avail === 'needs_setup') return warn('easydrag.ui.card_needs_setup');
            if (avail === 'blocked') return warn('easydrag.ui.card_blocked');
            return issues ? warn('easydrag.ui.badge_incomplete') : null;
        }

        function paintLine(card, line) {
            const body = card.querySelector('.ed-node-body');
            if (!body) return;
            let row = body.querySelector('.ed-node-state');
            if (!line) { if (row) row.remove(); return; }
            if (!row) {
                row = document.createElement('div');
                row.className = 'ed-node-state';
                body.appendChild(row);
            }
            row.dataset.tone = line.tone;
            row.title = line.title || line.text;
            row.innerHTML = '<span>' + esc(line.text) + '</span>';
        }

        // paintState shows what runs and checks change on a card (third line, badges, run status, a failed
        // step's error) in place: the card's markup, its tool buttons among it, stays, so a focused
        // tool keeps the focus while a run goes on.
        function paintState(card, n, i, status, step, issues) {
            ed.renderStats.paints++;
            card.setAttribute('aria-label', cardName(n, i, status, issues));
            paintLine(card, stateLine(n, i, status, step, issues));
            const badges = card.querySelector('.ed-node-badges');
            if (badges) badges.innerHTML = badgesMarkup(n, i, status, step, issues);
            const text = status === 'error' && step ? core.stepErrorText(t, step) : '';
            let box = card.querySelector('.ed-node-error');
            if (!text) { if (box) box.remove(); return; }
            if (!box) {
                box = document.createElement('div');
                box.className = 'ed-node-error';
                card.appendChild(box);
            }
            box.textContent = text;
        }

        // cardMarkup draws a card without its state (paintState fills the badges and the error).
        function cardMarkup(n, sum, whole) {
            const i = info(n);
            const ports = ed.model.outputs(n);
            const ins = ed.model.inputs(n);
            const h = G.nodeHeight(Math.max(ports.length, ins.length));
            const portTop = (idx, count) => count > 1 ? G.PORT_TOP + idx * G.PORT_PITCH : h / 2;
            const inPorts = ins.map((p, idx) => '<span class="ed-port ed-port--in" data-ed-port="' + esc(p) + '" data-ed-side="in" style="top:' + portTop(idx, ins.length) + 'px"></span>').join('');
            const ro = ed.readonly || ed.runView;
            // An output carries its label, its open wire end (stub) and its "+" beside the card.
            const labels = portLabels(t, n, ports);
            // All stubs of a card are as long as its longest label needs, so their "+" line up.
            const stub = stubWidth(labels) || 36;
            const outPorts = ports.map((p, idx) => {
                const label = labels[idx];
                return '<span class="ed-port ed-port--out' + (ports.length > 1 ? ' is-multi' : '') + '" data-ed-port="' + esc(p) + '" data-ed-side="out" style="top:' + portTop(idx, ports.length) + 'px">' +
                    '<span class="ed-port-tail"><span class="ed-port-stub" style="width:' + stub + 'px">' + (label ? '<span class="ed-port-label" title="' + esc(label) + '">' + esc(label) + '</span>' : '') + '</span>' +
                    '<button type="button" class="ed-port-add" tabindex="-1" data-ed-port-add="' + esc(p) + '" aria-label="' + esc(t('easydrag.ui.port_add')) + '">' + core.icon('plus') + '</button></span></span>';
            }).join('');
            const more = esc(t('easydrag.ui.more'));
            const tools = ro ? '' : '<div class="ed-node-tools" role="toolbar" aria-label="' + esc(t('easydrag.ui.node_tools', { name: n.label || (i && i.label) || n.type })) + '">' +
                ED.actions.TOOLS.map(([tool, action]) => toolButton(tool, action, n.id)).join('') +
                '<button type="button" class="ed-node-tool" tabindex="-1" data-ed-node-more title="' + more + '" aria-label="' + more + '" aria-haspopup="menu">' + core.icon('dots') + '</button></div>';
            // Without a summary the second line names the type, or, while the step still carries the
            // type's own label, describes it: the card does not say the same thing twice.
            const typeLine = !i ? n.type : n.label && n.label !== i.label ? i.label : (i.description || '');
            const name = n.label || (i && i.label) || n.type;
            const label = esc(name);
            const bolt = i && i.trigger ? '<span class="ed-node-bolt" aria-hidden="true">' + core.icon('bolt') + '</span>' : '';
            return '<span class="ed-node-ring" aria-hidden="true"></span><div class="ed-node-badges"></div><div class="ed-node-tile">' + core.icon(i ? i.icon : 'tool') + '</div>' +
                '<div class="ed-node-body' + (twoLines(name) ? ' is-two-line' : '') + '"><div class="ed-node-label" title="' + label + '">' + label + '</div>' +
                (sum ? '<div class="ed-node-summary"' + (whole && whole !== sum ? ' title="' + esc(whole) + '"' : '') + '>' + esc(sum) + '</div>' : typeLine ? '<div class="ed-node-summary ed-node-summary--muted" title="' + esc(typeLine) + '">' + esc(typeLine) + '</div>' : '') + '</div>' +
                tools + inPorts + outPorts + bolt;
        }

        // Tool buttons start outside the tab order: one stop per action on every card would bury
        // the canvas. syncTools makes the selected card's tools tab stops. Each tool is a registry action: its
        // label, shortcut and the reason it is unavailable come from ED.actions.button (null: not bound here).
        function toolButton(tool, action, id) {
            const attrs = ED.actions.button(action, { host: ed, node: id, cached: true });
            return attrs ? '<button type="button" class="ed-node-tool" tabindex="-1" data-ed-node-tool="' + tool + '"' + ED.actions.attrString(attrs) + '>' + core.icon(ED.actions.row(action).glyph) + '</button>' : '';
        }

        function syncTools(card, id) {
            const on = ed.selection.has(id);
            if (toolsOn.get(id) === on) return;
            toolsOn.set(id, on);
            card.querySelectorAll('.ed-node-tool, .ed-port-add').forEach(b => b.setAttribute('tabindex', on ? '0' : '-1'));
        }

        function classesFor(n) {
            const i = info(n);
            const cls = ['ed-node'];
            if (i && i.trigger) cls.push('is-trigger');
            if (ed.selection.has(n.id)) cls.push('is-selected');
            if (n.settings.disabled) cls.push('is-disabled');
            if (!i || (i.availability && i.availability.state !== 'available')) cls.push('is-unavailable');
            const status = statusOf(n.id);
            if (status) cls.push('status-' + status);
            if (ed.readonly || ed.runView) cls.push('is-readonly');
            return cls.join(' ');
        }

        function renderNode(n, counts) {
            ed.renderStats.cards++;
            let card = nodeEls.get(n.id);
            if (!card) {
                card = document.createElement('div');
                card.dataset.nodeId = n.id;
                card.setAttribute('role', 'group');
                nodeEls.set(n.id, card);
                nodesHost.appendChild(card);
                if (!ed.initialRender) {
                    card.classList.add('is-new');
                    later(() => card.classList.remove('is-new'), 400);
                }
            }
            const i = info(n);
            card.className = classesFor(n) + (card.classList.contains('is-new') ? ' is-new' : '');
            card.hidden = !!(ed.groups && ed.groups.hidden(n.id));
            card.dataset.cat = core.catOf(i);
            card.style.transform = 'translate(' + n.position.x + 'px,' + n.position.y + 'px)';
            card.style.height = G.nodeHeight(outCount(n)) + 'px';
            named.set(n.id, n.key + '|' + n.label);
            // The summary shows the labels of referenced nodes, so it is part of the signature. The
            // selection is not: it only sets the is-selected class. A run's status, duration and
            // error and the open issues are not either: paintState updates them in place, so run
            // events never replace the tool buttons (a focused one would drop the focus to body).
            const sum = summary(n, i, CARD_TEXT_MAX);
            const sig = JSON.stringify([n.label, n.type, n.params, n.settings, i && i.availability, !!ed.runView, ed.readonly, ed.model.outputs(n), sum]);
            // A rebuild replaces the tool buttons: a tool that had the focus (Disable from the
            // keyboard changes the step) gives it to its new button with the same action.
            let focusedTool = null;
            let rebuilt = false;
            if (signatures.get(n.id) !== sig) {
                const active = document.activeElement;
                if (active && active !== card && card.contains(active) && active.dataset) focusedTool = ['edNodeTool', 'edPortAdd'].find(key => active.dataset[key] !== undefined && active.dataset[key] !== null) || null;
                if (focusedTool) focusedTool = [focusedTool, active.dataset[focusedTool]];
                signatures.set(n.id, sig);
                states.delete(n.id);
                card.innerHTML = cardMarkup(n, sum, summary(n, i, Infinity));
                rebuilt = true;
                toolsOn.delete(n.id);
            }
            paintCard(n, counts || issueCounts());
            syncTools(card, n.id);
            // Only a selected card's tools are tab stops: the focus of a card no longer selected
            // (Escape, then Ctrl+Z) goes to the canvas instead.
            if (focusedTool) {
                const [key, value] = focusedTool;
                const tool = ed.selection.has(n.id) && Array.from(card.querySelectorAll(key === 'edNodeTool' ? '[data-ed-node-tool]' : '[data-ed-port-add]')).find(b => b.dataset[key] === value);
                (tool || el).focus({ preventScroll: true });
            }
            return rebuilt;
        }

        // markPorts shows the open end (stub and "+") on every output without a wire; wired holds
        // "node id, line break, port" of the wired ones. A past run or a read-only flow has none.
        function markPorts(wired) {
            const open = !(ed.readonly || ed.runView);
            nodeEls.forEach((card, id) => card.querySelectorAll('.ed-port--out').forEach(port => port.classList.toggle('is-open', open && !wired.has(id + '\n' + port.dataset.edPort))));
        }

        // relabelled reports whether a change added or removed one of these nodes or gave it a new key
        // or label; each can change what the summaries of other cards show.
        function relabelled(ids) {
            return (ids || []).some(id => {
                const n = ed.model.node(id);
                const was = named.get(id);
                return n ? was !== n.key + '|' + n.label : was !== undefined;
            });
        }

        function removeNode(id) {
            const card = nodeEls.get(id);
            if (card) card.remove();
            nodeEls.delete(id);
            signatures.delete(id);
            states.delete(id);
            named.delete(id);
            toolsOn.delete(id);
        }

        // refresh updates a card's classes and its tools' tab stops only: card markup does not show
        // the selection.
        function refresh(n) {
            const card = nodeEls.get(n.id);
            if (!card) return;
            const nextClass = classesFor(n) + (card.classList.contains('is-new') ? ' is-new' : '');
            if (card.className !== nextClass) card.className = nextClass;
            syncTools(card, n.id);
        }

        return {
            render: renderNode, paint: paintCard, refresh, markPorts, remove: removeNode, relabelled, issueCounts, statusOf, forget,
            ids: () => Array.from(nodeEls.keys()),
            get: id => nodeEls.get(id) || null
        };
    }

    ED.card = { create, portLabels, stubWidth, layoutRoom };
})();
