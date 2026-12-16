// Storymaker app project list: the start screen. A new project asks for a title and a format; the list shows every project
// of the workspace (newest first) with open and delete (a confirmation through the desktop dialog). The titles are
// untrusted text and reach the page through textContent only. Classic script, publishes S.createProjects.
(function () {
    'use strict';

    const S = window.StorymakerParts = window.StorymakerParts || {};
    const ASPECTS = [['16:9', 'storymaker.aspect_16_9'], ['9:16', 'storymaker.aspect_9_16'], ['1:1', 'storymaker.aspect_1_1']];
    const MODES = [['catalog', 'storymaker.mode.catalog', 'storymaker.mode.catalog_hint'], ['free', 'storymaker.mode.free', 'storymaker.mode.free_hint']];

    // inst: {t, readonly, language, agentStatus, api, setAgentStatus(agent), createProject(spec), startAgent(spec), openProject(id), deleteProject(project),
    // confirm(title, message)}
    function createProjects(inst) {
        const { el, icon } = S;
        const t = inst.t;
        let projects = null;
        let aspect = '16:9';
        let busy = false;
        let message = '';
        let listError = '';
        let mode = 'catalog';
        const deleting = {};
        const cardRefs = [];
        let order = [];
        let preservedFocus = null;

        const errorId = inst.domId('projects-error');
        const title = el('input', { class: 'stm-input', type: 'text', id: inst.domId('new-title'), maxlength: '120', required: true, autocomplete: 'off', placeholder: t('storymaker.projects.new_title_placeholder'), ariaDescribedby: errorId, ariaInvalid: 'false', dataset: { stm: 'new-title' }, onInput: () => title.setAttribute('aria-invalid', 'false') });
        const errorLine = el('p', { class: 'stm-form-error', id: errorId, role: 'alert', hidden: true, dataset: { stm: 'projects-error' } });
        const offerButton = el('button', { type: 'button', class: 'stm-btn', dataset: { stm: 'create-without-voice' }, onClick: () => submit(true) }, el('span', { text: t('storymaker.projects.create_without_voice') }));
        const offer = el('div', { class: 'stm-offer stm-actions', hidden: true, dataset: { stm: 'projects-offer' } }, offerButton);
        const aspectButtons = ASPECTS.map(([value, key]) => el('button', {
            type: 'button', class: 'stm-chip', dataset: { stm: 'aspect', aspect: value }, ariaPressed: String(value === aspect),
            onClick: () => { aspect = value; syncAspect(); }
        }, t(key)));
        const modeButtons = MODES.map(([value, key]) => el('button', {
            type: 'button', class: 'stm-chip', dataset: { stm: 'mode-' + value, mode: value }, ariaPressed: String(value === mode),
            onClick: () => { mode = value; syncMode(); }
        }, t(key)));
        const modeLabelId = inst.domId('mode-label');
        const modeHintId = inst.domId('mode-hint');
        const modeHint = el('p', { class: 'stm-hint', id: modeHintId, role: 'status', dataset: { stm: 'mode-hint' } });
        const picker = el('div', { class: 'stm-field stm-mode', role: 'group', ariaLabelledby: modeLabelId, dataset: { stm: 'mode-picker' } },
            el('span', { class: 'stm-label', id: modeLabelId, text: t('storymaker.mode.label') }),
            el('div', { class: 'stm-chips', role: 'group', ariaLabel: t('storymaker.mode.label') }, modeButtons),
            modeHint);
        const createLabel = el('span', { text: t('storymaker.projects.create') });
        const create = el('button', { type: 'submit', class: 'stm-btn stm-btn-primary', dataset: { stm: 'create-project' } }, icon('plus'), createLabel);
        const form = el('form', { class: 'stm-new', novalidate: true, ariaDescribedby: modeHintId, onSubmit: event => { event.preventDefault(); submit(); } },
            el('h3', { class: 'stm-new-title', text: t('storymaker.projects.create') }),
            el('label', { class: 'stm-field', for: inst.domId('new-title') }, el('span', { class: 'stm-label', text: t('storymaker.projects.new_title_label') }), title),
            el('div', { class: 'stm-field' }, el('span', { class: 'stm-label', text: t('storymaker.projects.new_format') }), el('div', { class: 'stm-chips', role: 'group', ariaLabel: t('storymaker.projects.new_format') }, aspectButtons)),
            el('div', { class: 'stm-actions' }, create),
            errorLine, offer);
        const listErrorLine = el('p', { class: 'stm-form-error', role: 'alert', hidden: true, dataset: { stm: 'projects-list-error' } });
        const list = el('ul', { class: 'stm-project-list', dataset: { stm: 'project-list' } });
        const empty = el('div', { class: 'stm-empty', hidden: true, dataset: { stm: 'projects-empty' } },
            icon('film', 'stm-empty-icon'),
            el('h3', { text: t('storymaker.projects.empty_title') }),
            el('p', { text: t('storymaker.projects.empty_text') }));
        const loading = el('p', { class: 'stm-muted', role: 'status', text: t('storymaker.loading') });
        const agentStart = S.createAgentStart(inst, () => mode);
        if (agentStart && agentStart.el && typeof agentStart.el.setAttribute === 'function') agentStart.el.setAttribute('aria-describedby', modeHintId);
        const root = el('section', { class: 'stm-projects', ariaLabel: t('storymaker.projects.title') },
            el('header', { class: 'stm-projects-head' },
                el('h2', { text: t('storymaker.projects.title') }),
                el('p', { class: 'stm-muted', text: t('storymaker.projects.intro') })),
            picker, agentStart.el, form, loading, listErrorLine, empty, list);

        function syncAspect() {
            aspectButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.aspect === aspect)));
        }

        function syncMode() {
            modeButtons.forEach(button => button.setAttribute('aria-pressed', String(button.dataset.mode === mode)));
            modeHint.textContent = t(MODES.find(entry => entry[0] === mode)[2]);
        }

        // The create form busy state and labels; every delete button keeps its own per-card pending state.
        function syncDisabled() {
            const off = inst.readonly || busy;
            title.disabled = inst.readonly;
            aspectButtons.forEach(button => { button.disabled = off; });
            modeButtons.forEach(button => { button.disabled = off; });
            create.disabled = off;
            createLabel.textContent = t(busy ? 'storymaker.projects.creating' : 'storymaker.projects.create');
            create.setAttribute('aria-busy', busy ? 'true' : 'false');
            form.setAttribute('aria-busy', busy ? 'true' : 'false');
            offerButton.disabled = off;
            create.title = inst.readonly ? t('storymaker.banner.readonly') : '';
            cardRefs.forEach(syncCard);
        }

        // One project card: while its delete runs only that card waits, with the Deleting… label.
        function syncCard(ref) {
            const pending = !!deleting[ref.id];
            ref.open.disabled = pending;
            ref.remove.disabled = inst.readonly || busy || pending;
            ref.remove.setAttribute('aria-busy', pending ? 'true' : 'false');
            if (pending) {
                ref.remove.setAttribute('aria-label', t('storymaker.projects.deleting'));
                ref.remove.title = t('storymaker.projects.deleting');
            } else {
                ref.remove.setAttribute('aria-label', t('storymaker.projects.delete_label', { title: ref.title }));
                ref.remove.title = t('storymaker.delete');
            }
            if (ref.pending === pending) return;
            ref.pending = pending;
            S.clear(ref.remove);
            if (pending) ref.remove.appendChild(el('span', { text: t('storymaker.projects.deleting') }));
            else ref.remove.appendChild(icon('trash'));
        }

        // The create form error; the title field is marked invalid only when the title itself is missing.
        function setMessage(text, invalidTitle) {
            message = text || '';
            errorLine.textContent = message;
            errorLine.hidden = !message;
            title.setAttribute('aria-invalid', invalidTitle && message ? 'true' : 'false');
        }

        // Failures of the list itself (loading, opening, deleting) sit next to the list and not in the create form.
        function setListError(text) {
            listError = text || '';
            listErrorLine.textContent = listError;
            listErrorLine.hidden = !listError;
        }

        // No voice speaks the language: say which languages have one and offer a project without a voice. Other errors go to submit.
        async function send(value, withoutVoice) {
            const spec = { title: value, aspect };
            if (withoutVoice) spec.silent = true;
            if (!withoutVoice && inst.language) spec.language = inst.language;
            if (mode === 'free') spec.mode = 'free';
            try {
                await inst.createProject(spec);
            } catch (err) {
                const e = S.errors.normalize(err);
                if (e.code !== 'narration_unavailable') throw err;
                const languages = e.data && Array.isArray(e.data.languages) ? e.data.languages : [];
                setMessage([S.errors.describe(t, e), languages.length ? t('storymaker.projects.languages', { languages: languages.join(', ') }) : ''].filter(Boolean).join(' '));
                offer.hidden = false;
            }
        }

        async function submit(withoutVoice) {
            if (busy || inst.readonly) return;
            const value = title.value.trim();
            if (!value) { setMessage(t('storymaker.projects.title_required'), true); title.focus(); return; }
            busy = true;
            setMessage('');
            setListError('');
            offer.hidden = true;
            syncDisabled();
            try {
                await send(value, withoutVoice);
            } catch (err) {
                setMessage(S.errors.describe(t, err));
            } finally {
                busy = false;
                syncDisabled();
            }
        }

        // One project card; its delete is a per-card pending state that leaves the rest of the list usable.
        function card(project) {
            const meta = [project.aspect, project.fps ? project.fps + ' fps' : '', S.format.dateTime(project.updated_at)].filter(Boolean).join(' · ');
            const titleText = project.title || project.id;
            const children = [el('span', { class: 'stm-project-title', text: titleText })];
            if (project.mode === 'free') children.push(el('span', { class: 'stm-badge', dataset: { stm: 'project-mode' }, text: t('storymaker.mode.badge_free') }));
            children.push(el('span', { class: 'stm-project-meta', text: meta }));
            const open = el('button', { type: 'button', class: 'stm-project-open', dataset: { stm: 'open-project', id: project.id }, onClick: () => inst.openProject(project.id) }, ...children);
            const remove = el('button', {
                type: 'button', class: 'stm-btn stm-btn-quiet stm-btn-icon', dataset: { stm: 'delete-project', id: project.id },
                ariaLabel: t('storymaker.projects.delete_label', { title: titleText }), title: t('storymaker.delete'),
                onClick: async () => {
                    if (deleting[project.id] || inst.readonly) return;
                    const ok = await inst.confirm(t('storymaker.projects.delete_title'), t('storymaker.projects.delete_text', { title: titleText }));
                    if (!ok) return;
                    // The pending state disables this button and so drops focus; remember the card for the repaint.
                    preservedFocus = { stm: 'delete-project', id: project.id, index: order.indexOf(project.id) };
                    deleting[project.id] = true;
                    syncDisabled();
                    let failed = false;
                    try {
                        await inst.deleteProject(project);
                    } catch (err) {
                        failed = true;
                        setListError(S.errors.describe(t, err));
                    } finally {
                        delete deleting[project.id];
                        syncDisabled();
                        preservedFocus = null;
                        if (failed) {
                            const ref = cardRefs.find(item => item.id === project.id);
                            if (ref && !ref.remove.disabled) ref.remove.focus();
                        }
                    }
                }
            }, icon('trash'));
            return { id: project.id, title: titleText, node: el('li', { class: 'stm-project' }, open, remove), open, remove };
        }

        // Which list control held focus before a repaint, and where it sat, so paint can put focus back.
        function activeFocus() {
            const active = document.activeElement;
            if (!active || !active.dataset || typeof list.contains !== 'function' || !list.contains(active)) return null;
            const stm = active.dataset.stm;
            if (stm !== 'open-project' && stm !== 'delete-project') return null;
            return { stm, id: active.dataset.id, index: order.indexOf(active.dataset.id) };
        }

        // Focus after a repaint: the same card if it still exists, else the card now at its position, else the title field.
        // A focus that moved somewhere else in the meantime is left alone.
        function restoreFocus(lost) {
            const active = document.activeElement;
            if (active && active !== document.body) return;
            const same = cardRefs.find(ref => ref.id === lost.id);
            if (same) { (lost.stm === 'delete-project' ? same.remove : same.open).focus(); return; }
            if (cardRefs.length) {
                const index = Math.max(0, Math.min(lost.index, cardRefs.length - 1));
                cardRefs[index].open.focus();
                return;
            }
            title.focus();
        }

        function paint() {
            const lost = activeFocus() || preservedFocus;
            preservedFocus = null;
            S.clear(list);
            cardRefs.length = 0;
            loading.hidden = projects !== null;
            const sorted = (projects || []).slice().sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)));
            order = sorted.map(project => project.id);
            sorted.forEach(project => {
                const ref = card(project);
                cardRefs.push(ref);
                list.appendChild(ref.node);
            });
            empty.hidden = projects === null || sorted.length > 0;
            syncDisabled();
            if (lost) restoreFocus(lost);
        }

        syncMode();
        paint();
        return {
            el: root,
            mode: () => mode,
            setProjects(next) { projects = Array.isArray(next) ? next : []; setListError(''); paint(); },
            setError(text) { setListError(text); },
            refresh() { syncDisabled(); agentStart.refresh(); },
            focus() { title.focus(); },
            count: () => (projects ? projects.length : 0)
        };
    }

    S.createProjects = createProjects;
})();
