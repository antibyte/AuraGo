import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Round 12 documentation: the numbers in AGENTS.md are the numbers of the code. The line counts use the
// `wc -l` convention (one line per newline), so the claim of a file matches `wc -l` on it.
const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const appDir = path.join(rootDir, 'ui/js/desktop/apps/runenpfad');
const md = fs.readFileSync(path.join(appDir, 'AGENTS.md'), 'utf8');

let checks = 0;
function check(name, fn) {
    try {
        fn();
        checks++;
        console.log('ok  ' + name);
    } catch (err) {
        console.error('FAIL ' + name);
        console.error(err && err.stack ? err.stack : err);
        process.exitCode = 1;
    }
}

function lineCount(file) {
    const s = fs.readFileSync(file, 'utf8');
    return (s.match(/\n/g) || []).length;
}

check('every line count in AGENTS.md is the line count of the file', () => {
    const claims = [];
    for (const line of md.split('\n')) {
        const m = /`ui\/js\/desktop\/apps\/runenpfad\/([A-Za-z0-9._-]+\.js)`.*?(\d{2,4}) lines/.exec(line);
        if (m) claims.push({ file: m[1], claim: Number(m[2]) });
    }
    assert.ok(claims.length >= 20, 'the ownership list names line counts (' + claims.length + ')');
    const wrong = [];
    for (const c of claims) {
        const p = path.join(appDir, c.file);
        assert.ok(fs.existsSync(p), c.file + ' exists');
        const real = lineCount(p);
        if (real !== c.claim) wrong.push(c.file + ': documented ' + c.claim + ', real ' + real);
    }
    assert.deepEqual(wrong, [], 'stale line counts');
});

check('the atlas sheet count in AGENTS.md is the real sheet count', () => {
    const m = /the rebuilt atlas \((\d+) sheets/.exec(md);
    assert.ok(m, 'the atlas sheet count is documented');
    const claim = Number(m[1]);
    const atlas = JSON.parse(fs.readFileSync(path.join(rootDir, 'ui/img/runenpfad/atlas.json'), 'utf8'));
    const catalog = JSON.parse(fs.readFileSync(path.join(rootDir, 'assets/runenpfad-art/catalog.json'), 'utf8'));
    const prov = JSON.parse(fs.readFileSync(path.join(rootDir, 'ui/img/runenpfad/provenance.json'), 'utf8'));
    assert.equal(Object.keys(atlas.sheets).length, claim, 'atlas sheets');
    assert.equal(catalog.sheets.length, claim, 'catalog sheets');
    assert.equal(prov.files.length, claim, 'provenance files');
});

console.log('runenpfad docs: ' + checks + ' checks passed');
