// Every operation admitted by the server fixture must be directly selectable.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const context = { window: {} };
vm.runInNewContext(read('../ui/js/desktop/apps/easydrag-palette.js'), context);
const search = context.window.EasyDrag.palette.search;
let count = 0;
for (const line of read('../internal/server/testdata/easydrag-coverage.txt').trim().split(/\r?\n/)) {
    const [name, kind, ...raw] = line.split(' ');
    if (!['generic', 'both'].includes(kind)) continue;
    const options = raw.filter(value => !value.startsWith('-'))
        .map(value => ({ value, label: value.replaceAll('_', ' ') }));
    const info = { type: 'tool.' + name, label: name, params: [{ name: 'operation', options }] };
    for (const { value } of options) {
        const results = search([info], value);
        assert(results.some(row => row.type === info.type && row.selectedValue === value), name + '.' + value);
        count++;
    }
}
assert(count > 1000, 'Expected the full EasyDrag coverage fixture');
console.log('EasyDrag searchable operations:', count);
