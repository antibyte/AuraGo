// The docked result panel (A9, easydrag-results.js): when it opens by itself, the Escape order, selection in both
// directions, the stored last run and disposal. Runs on the c1d07 sandbox; test-easydrag.mjs calls run(env).
// Alone this file only has to import.
const T1 = 'n_tttttttt';
const A = 'n_aaaaaaaa';
const B = 'n_bbbbbbbb';

function flowDoc() {
    return {
        schema: 1, name: 'Flow',
        nodes: [
            { id: T1, key: 'start', type: 'trigger.manual', label: 'Start', position: { x: 0, y: 0 }, params: {}, settings: {} },
            { id: A, key: 'alpha', type: 'web.search', label: 'Alpha', position: { x: 360, y: 0 }, params: { query: 'x' }, settings: {} },
            { id: B, key: 'beta', type: 'web.search', label: 'Beta', position: { x: 720, y: 0 }, params: { query: 'y' }, settings: {} }
        ],
        edges: [
            { id: 'e1', source: { node: T1, port: 'out' }, target: { node: A, port: 'in' } },
            { id: 'e2', source: { node: A, port: 'out' }, target: { node: B, port: 'in' } }
        ]
    };
}

const record = (status, mode) => ({ id: 'r_' + status + mode, status, mode, duration_ms: 1000, started_at: '2026-01-01T10:00:00Z' });
const steps = failed => [
    { node_id: T1, status: 'success', output: { ok: true }, started_at: '2026-01-01T10:00:00Z', duration_ms: 10 },
    { node_id: A, status: failed ? 'error' : 'success', output: failed ? null : { items: [] }, error_code: failed ? 'FLOW_TOOL_FAILED' : '', started_at: '2026-01-01T10:00:00.100Z', duration_ms: 500 }
];
const runOf = (status, mode) => ({ id: 'r_' + status + mode, status, mode, record: record(status, mode), steps: new Map(steps(status === 'error').map(s => [s.node_id, s])) });

export async function run(env) {
    const { eq, guardAsync, settle, sandbox, openEditor } = env;

    const open = async () => {
        const h = sandbox(() => undefined);
        const editor = openEditor(h, { flow: { draft: flowDoc(), draft_revision: 1 } });
        await settle();
        const ed = editor.ed;
        const panel = () => editor.el.querySelector('.ed-run-results');
        const isOpen = () => !!ed.results && ed.results.isOpen();
        const show = async value => { ed.run = value; ed.bus.emit('run', value); await settle(); };
        const row = id => editor.el.querySelector('[data-ed-result-node="' + id + '"]');
        const current = () => editor.el.querySelectorAll('[data-ed-result-node]').filter(b => b.getAttribute('aria-current') === 'true').map(b => b.getAttribute('data-ed-result-node')).join();
        return { h, editor, ed, panel, isOpen, show, row, current };
    };

    await guardAsync('a9 the panel opens by itself only after a failed test', async () => {
        const rows = [];
        for (const [status, mode] of [['error', 'test'], ['error', 'simulation'], ['success', 'test'], ['success', 'simulation'], ['error', 'live']]) {
            const s = await open();
            await s.show(runOf(status, mode));
            rows.push([s.panel().hidden, s.isOpen()]);
            s.editor.dispose();
        }
        eq('a9 failed test and failed simulation open; success and a live failure stay shut', rows,
            [[false, true], [false, true], [false, false], [false, false], [false, false]]);
    });

    await guardAsync('a9 the last run of a reopened flow is there, closed, and the cards stay clean', async () => {
        const s = await open();
        s.ed.lastDetail = { run: record('error', 'test'), steps: steps(true) };
        s.ed.bus.emit('last-run', s.ed.lastDetail.run);
        await settle();
        eq('a9 stored run: present, shut, no run on the editor', [s.panel().hidden, s.isOpen(), s.ed.run, s.current()], [false, false, null, A]);
        s.editor.el.querySelector('[data-ed-cmd="result"]').fire('click');
        await settle();
        eq('a9 the dock button opens it', s.isOpen(), true);
        s.editor.dispose();
    });

    await guardAsync('a9 rows: run order, the failed step first chosen, not reached last, selection both ways', async () => {
        const s = await open();
        await s.show(runOf('error', 'test'));
        const ids = s.editor.el.querySelectorAll('[data-ed-result-node]').map(b => b.getAttribute('data-ed-result-node')).join();
        eq('a9 order and first choice', [ids, s.current()], [[T1, A, B].join(), A]);
        eq('a9 the step not reached is muted', s.row(B).className.includes('is-muted'), true);
        s.row(T1).fire('click');
        await settle();
        eq('a9 a row selects its card', [s.current(), Array.from(s.ed.selection).join()], [T1, T1]);
        s.row(T1).fire('keydown', { key: 'ArrowDown' });
        await settle();
        eq('a9 arrows move and select', [s.current(), Array.from(s.ed.selection).join()], [A, A]);
        s.ed.selection.clear(); s.ed.selection.add(B); s.ed.bus.emit('selection', s.ed.selection);
        await settle();
        eq('a9 a selected card selects its row', s.current(), B);
        s.editor.dispose();
    });

    await guardAsync('a9 Escape: inside closes and focuses the dock button, on the canvas only without a selection', async () => {
        const s = await open();
        await s.show(runOf('error', 'test'));
        // The step lies over the list (a phone): the first Escape uncovers the list.
        s.row(A).fire('click');
        await settle();
        const over = s.panel().classList.contains('is-step');
        s.row(A).fire('keydown', { key: 'Escape' });
        await settle();
        eq('a9 Escape on a covering step goes back to the list', [over, s.panel().classList.contains('is-step'), s.isOpen()], [true, false, true]);
        s.row(A).fire('keydown', { key: 'Escape' });
        await settle();
        eq('a9 Escape inside closes', [s.isOpen(), s.h.dom.document.activeElement === s.editor.el.querySelector('[data-ed-cmd="result"]')], [false, true]);
        s.editor.el.querySelector('[data-ed-cmd="result"]').fire('click');
        await settle();
        s.ed.selection.add(A); s.ed.bus.emit('selection', s.ed.selection);
        const canvas = s.editor.el.querySelector('.ed-canvas');
        const press = () => s.h.fireDoc('keydown', s.h.key('Escape', canvas));
        canvas.focus();
        press();
        await settle();
        eq('a9 first Escape on the canvas deselects, the panel stays', [s.ed.selection.size, s.isOpen()], [0, true]);
        press();
        await settle();
        eq('a9 second Escape closes the panel', s.isOpen(), false);
        s.editor.dispose();
        eq('a9 dispose takes the panel and its hooks', [s.ed.results, s.ed.focusStep, s.editor.el.querySelector('.ed-run-results')], [null, null, null]);
    });

    await guardAsync('a9 the input side names the step before, the error box holds the one way to the step', async () => {
        const s = await open();
        await s.show(runOf('error', 'test'));
        const q = sel => s.editor.el.querySelector(sel);
        eq('a9 input side: class and line, no second open button', [q('.ed-results-detail').className.includes('is-input'), q('.ed-results-from').textContent.includes('results_from'), q('[data-ed-results-open]').hidden], [true, true, true]);
        s.row(T1).fire('click');
        await settle();
        eq('a9 other steps keep the open button and no input line', [q('[data-ed-results-open]').hidden, q('.ed-results-from').hidden], [false, true]);
        s.ed.model.removeNodes([T1]);
        s.row(A).fire('click');
        s.row(T1).fire('click');
        await settle();
        eq('a9 a step deleted after its run keeps its data, without a way to open it', [q('.ed-results-bar').hidden, q('.ed-results-view').hidden, q('[data-ed-results-open]').hidden], [false, false, true]);
        s.editor.dispose();
    });

    await guardAsync('a9 a run that never started says why; the phone head names the chosen step', async () => {
        const s = await open();
        const failedStart = { id: 'r_start', status: 'error', mode: 'live', steps: new Map(), record: { id: 'r_start', status: 'error', mode: 'live', error_code: 'FLOW_START_FAILED', error_message: 'the flow is not published' } };
        await s.show(failedStart);
        eq('a9 run-level error without a failed step', s.editor.el.querySelector('.ed-results-notes').html.includes('<p class="ed-hint">'), true);
        await s.show(runOf('error', 'test'));
        eq('a9 step head: name and the way back', [s.editor.el.querySelector('.ed-results-stepmark').html.includes('Alpha'), !!s.editor.el.querySelector('.ed-results-stephead [data-ed-results-back]')], [true, true]);
        s.editor.dispose();
    });

    await guardAsync('a9 an open panel pans the canvas, never zooms it, and leaves a hand-moved canvas alone', async () => {
        const s = await open();
        await s.show(runOf('error', 'test'));
        const zoom = s.ed.view.zoom;
        eq('a9 not held after opening', s.ed.results.held(), false);
        s.editor.el.querySelector('[data-ed-zoom="in"]').fire('click');
        await settle();
        eq('a9 held once the person zoomed', [s.ed.view.zoom !== zoom, s.ed.results.held()], [true, true]);
        s.editor.dispose();
    });
}
