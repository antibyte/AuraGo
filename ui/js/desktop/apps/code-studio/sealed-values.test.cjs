// The locked notes of sealed-values.js with the real lock of sealing.js, without a browser.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = name => fs.readFileSync(path.join(__dirname, name), 'utf8');

function openPage() {
    const values = new Map(), page = { values, tries: 0 };
    const storage = {
        getItem: name => (values.has(name) ? values.get(name) : null),
        setItem: (name, text) => { values.set(name, String(text)); }, removeItem: name => { values.delete(name); }
    };
    const window = { crypto: globalThis.crypto, addEventListener() {}, localStorage: storage, sessionStorage: storage };
    const sandbox = vm.createContext({ window, crypto: globalThis.crypto, btoa, atob, TextEncoder, TextDecoder, setTimeout, clearTimeout, console, document: { addEventListener() {} } });
    ['seal-model.js', 'session-names-model.js', 'session-model.js'].forEach(name => vm.runInContext(read(name), sandbox));
    // A loop without a pause would never let the test end.
    const { note } = window.CodeStudioSealModel;
    window.CodeStudioSealModel = {
        ...window.CodeStudioSealModel,
        note(...args) { if ((page.tries += 1) > 100) throw new Error('again and again'); return note(...args); }
    };
    Object.assign(page, vm.runInContext(`(() => {
        const sendRequest = async () => ({ key: btoa('k'.repeat(32)), id: 'a1a1a1a1' });
        const emitToAll = () => {};
        ${read('sealing.js')}
        ${read('sealed-values.js')}
        return { sealedValue, sealedValuesKnown, sealing };
    })()`, sandbox));
    return page;
}

test('a value that is larger than what is left of the pad is written once there is a new one', async () => {
    const page = openPage();
    const names = page.sealedValue('browser', 'names');
    await page.sealedValuesKnown();
    // More is left than the pad keeps at least, and less than this value needs.
    const left = page.sealing.pad.stream.length - page.sealing.pad.at;
    const long = { names: 'n'.repeat(left + 1) };
    assert.ok(left >= 128 * 1024);
    assert.equal(names.set(long), true);
    for (let i = 0; i < 100 && page.tries <= 100 && !page.values.has('names'); i += 1) await new Promise(resolve => setTimeout(resolve, 10));
    assert.ok(page.values.has('names'), `it is stored, after ${page.tries} tries`);
    assert.deepEqual(names.get(), long);
    assert.ok(!page.values.get('names').includes('nnnnnnnn'), 'it is locked');
});
