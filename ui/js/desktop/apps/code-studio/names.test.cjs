// All parts of the studio end in one function of the bundle. Two functions of the same name are no error there: the later one
// silently takes the place of the other.
// Run: node --test ui/js/desktop/apps/code-studio/names.test.cjs
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

test('no two parts have a function of the same name', () => {
    const owner = new Map();
    const twice = [];
    fs.readdirSync(__dirname).filter(name => name.endsWith('.js')).forEach(name => {
        const source = fs.readFileSync(path.join(__dirname, name), 'utf8');
        // A model that opens and closes its own function keeps its names. core.js only opens the shared one.
        if (/^\((?:function|\()/m.test(source) && /^\}\)/m.test(source)) return;
        for (const [, found] of source.matchAll(/^ {4}(?:async )?function\*? ([\w$]+)/gm)) {
            if (owner.has(found)) twice.push(`${found}: ${owner.get(found)} and ${name}`);
            owner.set(found, name);
        }
    });
    assert.ok(owner.size > 500 && owner.get('runWithInstance') === 'core.js', 'the functions are found');
    assert.deepEqual(twice, []);
});
