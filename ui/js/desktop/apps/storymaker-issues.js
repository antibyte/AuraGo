// Storymaker issues panel: the list behind the issues button (story, report and run-time errors of code scenes in one list), the
// count on the button, the jump to the scene of an issue and to its place in the code. The window (storymaker.js) hands in how it
// selects a scene and changes the tab. Classic script, publishes S.createIssues.
(function () {
    'use strict';

    const S = window.StorymakerParts = window.StorymakerParts || {};

    S.createIssues = function ({ select, setTab }) {
        function allIssues(inst) {
            const report = inst.report || {};
            return S.model.visibleIssues(S.model.mergeIssues(inst.issues, report.issues, report.unverified, codeRuntimeIssues(inst)));
        }

        // Errors of code scenes found at run time (the bundle exists but its frame or build failed) join the list.
        function codeRuntimeIssues(inst) {
            return inst.playerErrors.filter(error => error.scene_id && (error.code === 'code_error' || error.code === 'deadline')).map(error => ({
                severity: 'error', code: error.code, path: '', scene_id: error.scene_id, message: error.message + (error.line ? ' (' + error.line + (error.column ? ':' + error.column : '') + ')' : '')
            }));
        }

        function toggleIssues(inst, force) {
            const panel = inst.parts.issuesPanel;
            const open = typeof force === 'boolean' ? force : panel.hidden;
            if (open && inst.tab === 'code') { setTab(inst, 'stage'); }
            panel.hidden = !open;
            inst.parts.issuesButton.setAttribute('aria-expanded', String(open));
            if (open) paintIssues(inst);
        }

        function focusIssue(inst, issue) {
            const index = S.model.sceneIndexOfIssue(issue, inst.story);
            if (index >= 0) select(inst, index, { seek: true });
        }

        function paintIssues(inst) {
            if (inst.disposed || !inst.parts.issuesPanel) return;
            const { el, icon } = S;
            const t = inst.t;
            const list = allIssues(inst);
            const counts = S.model.issueCounts(list);
            const button = inst.parts.issuesButton;
            // The badge counts what needs a look (errors and warnings); the notes of severity minor are in the list only.
            const total = counts.error + counts.warning;
            button.querySelector('[data-stm="issues-count"]').textContent = String(total);
            button.dataset.tone = counts.error ? 'bad' : counts.warning ? 'warn' : 'ok';
            button.setAttribute('aria-label', t('storymaker.issues.count', { count: total }));
            const panel = inst.parts.issuesPanel;
            if (panel.hidden) return;
            S.clear(panel);
            panel.appendChild(el('div', { class: 'stm-issues-head' }, el('h3', { text: t('storymaker.issues.title') }),
                el('button', { type: 'button', class: 'stm-btn stm-btn-quiet stm-btn-icon', ariaLabel: t('storymaker.close'), title: t('storymaker.close'), onClick: () => toggleIssues(inst, false) }, icon('close'))));
            if (!list.length) { panel.appendChild(el('p', { class: 'stm-muted', text: t('storymaker.issues.none') })); return; }
            const rows = el('ul', { class: 'stm-issue-list' });
            list.slice(0, 200).forEach(issue => {
                const index = S.model.sceneIndexOfIssue(issue, inst.story);
                rows.appendChild(el('li', { class: 'stm-issue', dataset: { severity: issue.severity, code: issue.code } },
                    el('button', { type: 'button', class: 'stm-issue-go', onClick: () => focusIssue(inst, issue) },
                        icon(issue.severity === 'error' ? 'alert' : 'info'),
                        el('span', { class: 'stm-issue-body' },
                            el('strong', { text: S.errors.issueTitle(t, issue.code) }),
                            index >= 0 ? el('span', { class: 'stm-badge', text: t('storymaker.strip.scene_n', { n: index + 1 }) }) : null,
                            el('span', { class: 'stm-issue-text', text: issue.message }),
                            issue.fix ? el('span', { class: 'stm-issue-fix', text: issue.fix }) : null)),
                    issue.path ? el('button', { type: 'button', class: 'stm-btn stm-btn-quiet', dataset: { stm: 'issue-code' }, title: t('storymaker.issues.show_in_code'), onClick: () => showIssueInCode(inst, issue) }, icon('code')) : null));
            });
            panel.appendChild(rows);
        }

        async function showIssueInCode(inst, issue) {
            inst.parts.issuesPanel.hidden = true;
            inst.codeFile = 'story';
            await setTab(inst, 'code');
            await inst.parts.code.show('story');
            return inst.parts.code.gotoPath(issue);
        }

        return { paint: paintIssues, toggle: toggleIssues };
    };
})();
