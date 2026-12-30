// Every operation admitted by the server fixture must be directly selectable.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const read = path => fs.readFileSync(new URL(path, import.meta.url), 'utf8');
const context = { window: {} };
vm.runInNewContext(read('../ui/js/desktop/apps/easydrag-palette.js'), context);
const search = context.window.EasyDrag.palette.search;
let count = 0;
const dynamicTools = [];
for (const line of read('../internal/server/testdata/easydrag-coverage.txt').trim().split(/\r?\n/)) {
    const [name, kind, ...raw] = line.split(' ');
    if (!['generic', 'both'].includes(kind)) continue;
    const options = raw.filter(value => !value.startsWith('-'))
        .map(value => ({ value, label: value.replaceAll('_', ' ') }));
    const info = { type: 'tool.' + name, label: name, params: [{ name: 'operation', options }] };
    dynamicTools.push(info);
    for (const { value } of options) {
        const results = search([info], value);
        assert(results.some(row => row.type === info.type && row.selectedValue === value), name + '.' + value);
        count++;
    }
}
assert(count > 1000, 'Expected the full EasyDrag coverage fixture');

const german = JSON.parse(read('../ui/lang/easydrag/de.json'));
const translateGerman = key => german[key] || key;
const typesFor = query => search(dynamicTools, query, translateGerman).map(row => row.type).sort();
const virtualDesktopTypes = [
    'tool.virtual_desktop_app_install', 'tool.virtual_desktop_apps',
    'tool.virtual_desktop_files', 'tool.virtual_desktop_widgets'
].sort();
assert.deepEqual(typesFor('Virtueller Desktop'), virtualDesktopTypes, 'German virtual-desktop alias must reach its four live dynamic tools');
assert.deepEqual(typesFor('Virtuellen Desktop'), virtualDesktopTypes, 'German accusative search must reach the same four tools');
assert.deepEqual(typesFor('Desktop Dateien'), ['tool.virtual_desktop_files'], 'German desktop-file search must identify the file tool');
assert.deepEqual(typesFor('Paketmanager'), ['tool.package_manager'], 'package manager alias must remain specific');
assert.deepEqual(typesFor('Virtuelle Computer'), ['tool.virtual_computers'], 'virtual-computer alias must not point at desktop actions');
const printer = search(dynamicTools, '3D-Drucker auflisten', translateGerman);
assert.equal(printer.length, 1, 'printer search should return only the matching operation');
assert.equal(printer[0]?.type, 'tool.three_d_printer');
assert.equal(printer[0]?.selectedParam, 'operation');
assert.equal(printer[0]?.selectedValue, 'list_printers');
console.log('EasyDrag searchable operations:', count);
