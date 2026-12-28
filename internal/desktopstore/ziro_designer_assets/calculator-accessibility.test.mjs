import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { adaptRegulatorA11y } from './adapt-regulator-a11y.mjs';

const sourcePath = process.argv[2];
assert.ok(sourcePath, 'pass the pinned panel_regulator.tsx source path or - for stdin');
const source = sourcePath === '-'
    ? await new Promise((resolve, reject) => {
        const chunks = [];
        process.stdin.on('data', chunk => chunks.push(chunk));
        process.stdin.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
        process.stdin.on('error', reject);
    })
    : await readFile(sourcePath, 'utf8');
const adapted = adaptRegulatorA11y(source);
const controlsPath = process.argv[3];
if (controlsPath) {
    const controls = await readFile(controlsPath, 'utf8');
    assert.match(controls, /ariaLabel\?: string/);
    assert.match(controls, /'aria-label': ariaLabel/);
}

for (const name of [
    'Vref minimum (V)',
    'Vref typical (V)',
    'Vref maximum (V)',
    'Iadj typical (µA)',
    'Iadj maximum (µA)',
    'Overall tolerance minimum (%)',
    'Overall tolerance maximum (%)',
    'Resistor tolerance (%)',
    'Power comment',
    'aria-label="Name"',
]) {
    assert.ok(adapted.includes(name), `missing accessible field label: ${name}`);
}
for (const role of ['minimum', 'typical', 'maximum']) {
    assert.ok(adapted.includes(`label.replace(/:$/, '')} ${role} (\${unit})`), `missing R1/R2/Vout ${role} name`);
}
for (const solve of ['R1', 'R2', 'VOUT']) {
    assert.ok(adapted.includes(`radioRow(RegulatorSolve.${solve},`), `missing ${solve} row`);
}
assert.equal((adapted.match(/ariaLabel="Vref /g) || []).length, 3);
assert.equal((adapted.match(/ariaLabel="Iadj /g) || []).length, 2);
assert.equal((adapted.match(/ariaLabel="Overall tolerance /g) || []).length, 2);
assert.match(adapted, /value=\{min\} readOnly ariaLabel=/);
assert.match(adapted, /value=\{max\} readOnly ariaLabel=/);
assert.match(adapted, /value=\{tolMin\} readOnly ariaLabel="Overall tolerance minimum \(%\)"/);
assert.match(adapted, /value=\{tolMax\} readOnly ariaLabel="Overall tolerance maximum \(%\)"/);
assert.throws(() => adaptRegulatorA11y(source.replace('value={vrefMin}', 'value={missing}')), /Pinned upstream changed/);
console.log('Ziro regulator source adapter: min/typ/max, units, read-only outputs and strict pin seam passed.');
