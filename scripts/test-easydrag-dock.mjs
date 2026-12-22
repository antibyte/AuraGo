#!/usr/bin/env node
// The run dock's "Step n of m" (easydrag-dock.js, progress): m holds only the steps that can still run, so a branch that
// was not taken leaves it and a finished run reads m of m.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const box = vm.createContext({ window: {}, console });
const file = new URL('../ui/js/desktop/apps/easydrag-dock.js', import.meta.url);
vm.runInContext(fs.readFileSync(file, 'utf8'), box, { filename: file.pathname });
const { progress } = box.window.EasyDrag.dock;

const node = (id, type, disabled) => ({ id, type: type || 'x', settings: { disabled: !!disabled } });
const edge = (a, b, port) => ({ source: { node: a, port: port || 'out' }, target: { node: b, port: 'in' } });
// trigger -> search -> if -(true)-> send -> light
//                        -(false)-> pdf -> mail        and a second trigger "hook" -> search
const doc = {
    nodes: [node('t', 'trigger'), node('hook', 'trigger'), node('search'), node('if'), node('send'), node('light'), node('pdf'), node('mail')],
    edges: [edge('t', 'search'), edge('hook', 'search'), edge('search', 'if'), edge('if', 'send', 'true'), edge('send', 'light'), edge('if', 'pdf', 'false'), edge('pdf', 'mail')]
};
const ed = (steps, extra, d = doc) => ({
    model: { doc: d, info: type => ({ trigger: type === 'trigger' }) },
    run: Object.assign({ steps: new Map(Object.entries(steps)) }, extra || {})
});
const ok = ports => ({ status: 'success', ports: ports || ['out'] });
const at = (steps, extra, d) => { const p = progress(ed(steps, extra, d)); return [p.step, p.total]; };

assert.equal(progress({ model: { doc }, run: null }), null, 'no run');
assert.deepEqual(at({ t: ok(), hook: { status: 'skipped' } }), [1, 7], 'the other trigger is not part of the run; both branches are open');
assert.deepEqual(at({ t: ok(), search: ok(), if: { status: 'running' } }), [3, 7], 'the running step is the current one');
assert.deepEqual(at({ t: ok(), search: ok(), if: ok(['false']), pdf: { status: 'running' } }), [4, 5], 'the branch not taken leaves the total');
assert.deepEqual(at({ t: ok(), search: ok(), if: ok(['false']), send: { status: 'skipped' }, light: { status: 'skipped' }, pdf: ok(), mail: ok() }), [5, 5], 'a finished run ends at m of m');
assert.deepEqual(at({ t: ok(), search: { status: 'error' } }), [2, 2], 'a failed step without an error port ends the walk');
const failing = { nodes: doc.nodes, edges: doc.edges.concat([edge('search', 'mail', 'error')]) };
assert.deepEqual(at({ t: ok(), search: { status: 'error', ports: ['error'] }, mail: { status: 'running' } }, null, failing), [3, 3], 'the error port leads on');
const off = { nodes: doc.nodes.map(n => (n.id === 'pdf' ? node('pdf', 'x', true) : n)), edges: doc.edges };
assert.deepEqual(at({ t: ok() }, null, off), [1, 5], 'a disabled step and what only it feeds do not count');
assert.deepEqual(at({ t: ok(), search: { status: 'running' } }, { onlyNode: 'if' }), [2, 3], 'a step test counts the step, its ancestors and the trigger');
assert.deepEqual(at({}), [0, 8], 'before the first report every enabled trigger may still fire');
console.log('easydrag dock progress: ok');
