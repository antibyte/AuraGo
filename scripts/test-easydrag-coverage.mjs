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

const aliases = {
    'easydrag.search_alias.virtual_computers': 'Virtuelle Computer|Virtueller Desktop',
    'easydrag.search_alias.package_manager': 'Paketmanager|Paketverwaltung',
    'easydrag.search_alias.three_d_printer': '3D-Drucker|Drucker'
};
const translateAlias = key => aliases[key] || key;
const localizedTools = [
    { type: 'tool.virtual_computers', label: 'virtual_computers', params: [] },
    { type: 'tool.package_manager', label: 'package_manager', params: [] },
    { type: 'tool.three_d_printer', label: 'three_d_printer', params: [{ name: 'operation', options: [{ value: 'list_printers', label: 'List printers' }] }] },
    { type: 'tool.package_inventory', label: 'Package inventory', description: 'Read package manager data', params: [] },
    { type: 'data_store', label: 'Store', description: '', params: [{ name: 'project_root', label: 'Project root' }] }
];
for (const [query, type] of [
    ['Virtueller Desktop', 'tool.virtual_computers'], ['Paketmanager', 'tool.package_manager'], ['3D-Drucker', 'tool.three_d_printer'],
    ['virtual computers', 'tool.virtual_computers'], ['package_manager', 'tool.package_manager'], ['package manager', 'tool.package_manager'], ['list printers', 'tool.three_d_printer'], ['project root', 'data_store']
]) {
    const results = search(localizedTools, query, translateAlias);
    assert.equal(results[0]?.type, type, query + ' should rank the matching step first');
}
console.log('EasyDrag searchable operations:', count);
