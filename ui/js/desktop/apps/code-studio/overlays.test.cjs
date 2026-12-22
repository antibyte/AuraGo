const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

// icons.js is a part of the shared closure of the bundle, so the test gives it a closure of its own.
function part(file, names) {
    const source = fs.readFileSync(path.join(__dirname, file), 'utf8');
    return vm.runInNewContext(`(() => {\n${source}\nreturn { ${names.join(', ')} };\n})()`, {});
}

const icons = part('icons.js', ['CS_ICONS', 'CS_ICON_ALIASES', 'csIcon', 'fileBadge', 'fileBadgeType']);

test('every icon draws at every size and no two functions share a picture', () => {
    const pictures = new Map();
    for (const [name, picture] of Object.entries(icons.CS_ICONS)) {
        assert.ok(!pictures.has(picture), `${name} looks like ${pictures.get(picture)}`);
        pictures.set(picture, name);
        for (const size of [12, 14, 16, 19, 20, 48]) {
            const markup = icons.csIcon(name, size);
            assert.match(markup, new RegExp(`^<svg class="cs-icon" width="${size}" height="${size}"`));
            assert.doesNotMatch(markup, /NaN|undefined|Infinity/, `${name} ${size}`);
        }
    }
    for (const [alias, target] of Object.entries(icons.CS_ICON_ALIASES)) {
        assert.ok(icons.CS_ICONS[target] && !icons.CS_ICONS[alias], `${alias} -> ${target}`);
        assert.equal(icons.csIcon(alias, 16), icons.csIcon(target, 16));
    }
});

test('straight lines lie on the middle of a pixel at 14, 16 and 20 px', () => {
    for (const size of [14, 16, 20]) {
        const [, x, y, width, height] = /<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)"/.exec(icons.csIcon('panel-left', size));
        for (const edge of [Number(x), Number(y), Number(x) + Number(width), Number(y) + Number(height)]) assert.equal(edge % 1, 0.5, `${size}: ${edge}`);
    }
});

test('an unknown icon name gives the neutral picture', () => {
    const fallback = icons.csIcon('no-such-icon', 16);
    for (const name of ['', null, undefined, 'constructor', '__proto__', 'toString', {}]) assert.equal(icons.csIcon(name, 16), fallback);
    assert.match(icons.csIcon('files', 'wrong'), /width="16"/);
});

test('badges follow the file name first and the extension second', () => {
    const cases = {
        'internal/store/store.go': 'GO', 'go.mod': 'GO', 'go.sum': 'lock', 'web/App.TSX': 'TSX', 'types.d.ts': 'TS', 'package.json': 'braces',
        'package-lock.json': 'lock', 'yarn.lock': 'lock', 'C:\\work\\Dockerfile': 'ship', 'Dockerfile.dev': 'ship', 'Makefile': 'MK', '.gitignore': 'git',
        '.env': 'key', '.env.local': 'key', LICENSE: 'law', 'LICENSE-MIT.txt': 'law', 'license.go': 'GO', 'CMakeLists.txt': 'CMK', 'README.md': 'markdown',
        'demo.bas': 'BAS', 'lib.hpp': 'H++', 'photo.JPEG': 'picture', 'logo.svg': 'SVG', '/workspace/src/': 'paper', 'a.constructor': 'paper', noext: 'paper'
    };
    for (const [file, mark] of Object.entries(cases)) assert.equal(icons.fileBadgeType(file).mark, mark, file);
    for (const file of [...Object.keys(cases), '', null, undefined]) {
        const badge = icons.fileBadge(file);
        assert.match(badge, /^<svg class="cs-badge" data-tone="[a-z]+" width="16"/);
        assert.doesNotMatch(badge, /NaN|undefined/, String(file));
    }
});
