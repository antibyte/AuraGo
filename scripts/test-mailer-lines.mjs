// Round trip of the Mailer composer's line model: stored markdown -> editor lines -> stored markdown
// must be stable, and the HTML sent must show the same lines.
// node scripts/test-mailer-lines.mjs   (AURAGO_PLAYWRIGHT=<path to playwright> if it is not installed here)
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {createRequire} from 'node:module';
import path from 'node:path';
import {fileURLToPath} from 'node:url';

const require = createRequire(import.meta.url);
const {chromium} = require(process.env.AURAGO_PLAYWRIGHT || 'playwright');
const ui = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'ui');
const server = createServer(async (request, response) => {
    const name = new URL(request.url, 'http://localhost').pathname;
    try {
        if (name === '/') {
            response.setHeader('Content-Type', 'text/html; charset=utf-8');
            response.end('<!doctype html><meta charset="utf-8"><div id="host"></div><script src="/js/vendor/marked.min.js"></script><script src="/js/desktop/apps/mailer-compose-lines.js"></script>');
            return;
        }
        response.setHeader('Content-Type', name.endsWith('.js') ? 'text/javascript; charset=utf-8' : 'text/css');
        response.end(await readFile(path.join(ui, path.normalize(name))));
    } catch {
        response.statusCode = 404;
        response.end();
    }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));

// [name, stored text, editor lines ('' = blank line), expected HTML fragments]
const cases = [
    ['lines and paragraphs', 'Hallo Tom,\n\nViele Grüße\\\nLena', ['Hallo Tom,', '', 'Viele Grüße', 'Lena'], ['<p>Viele Grüße<br>Lena</p>']],
    ['list', 'Liste:\n\n* eins\n* zwei', null, ['<ul>', '<li>eins</li>']],
    ['nested list', '* eins\n  * innen\n* zwei', ['eins', 'innen', 'zwei'], ['<ul>']],
    ['numbered list', '1. eins\n2. zwei\n\nDanach', null, ['<ol>', '<p>Danach</p>']],
    ['quote', 'Antwort\n\n> erste\\\n> zweite\n>\n> dritte', ['Antwort', '', 'erste', 'zweite', '', 'dritte'], ['<blockquote>', '<p>erste<br>zweite</p>']],
    ['heading', '## Titel\n\nText', ['Titel', '', 'Text'], ['<h2']],
    ['link', 'Siehe [hier](https://example.org/a_b)\\\nbitte', ['Siehe hier', 'bitte'], ['<a href="https://example.org/a_b">hier</a><br>']],
    ['image and sticker', 'Schau ![Sticker](/img/stickers/a.png)\n\n![](/img/b.png)', null, ['<img']],
    ['signature', 'Text\n\n\\--\\\nViele Grüße\\\nLena', ['Text', '', '--', 'Viele Grüße', 'Lena'], ['<p>--<br>Viele Grüße<br>Lena</p>']],
    ['quoted reply', 'Passt.\n\nAm 3.1. schrieb Tom:\n\n> Kommst du?\\\n> Gruß', ['Passt.', '', 'Am 3.1. schrieb Tom:', '', 'Kommst du?', 'Gruß'], ['<blockquote>']],
    ['forwarded text', 'FYI\n\n\\---------- Weitergeleitet ----------\\\nVon: <tom@example.org>\\\nBetreff: Plan', ['FYI', '', '---------- Weitergeleitet ----------', 'Von: tom@example.org', 'Betreff: Plan'], ['----------<br>Von: <a href="mailto:tom@example.org">', '</a><br>Betreff: Plan']],
    ['extra blank lines', 'Oben\n\n\u00a0\n\n\u00a0\n\nUnten', ['Oben', '', '', '', 'Unten'], ['<p>Oben</p>']],
    ['special characters at line starts', 'a\\\n\\* Stern\\\n\\_Strich\\_\\\n\\# Raute\\\n\\- Minus\\\n1\\. Punkt', ['a', '* Stern', '_Strich_', '# Raute', '- Minus', '1. Punkt'], ['<br>* Stern<br>']],
    ['emoji', 'Hallo 👋\\\n🎉 Fest', ['Hallo 👋', '🎉 Fest'], ['<p>Hallo 👋<br>🎉 Fest</p>']]
];
// Older drafts: single newlines were hard-wrapped lines, blank lines the paragraphs.
const older = [
    ['old paragraphs', 'Hallo,\n\nzweiter Absatz', ['Hallo,', '', 'zweiter Absatz']],
    ['old empty paragraph markers', 'A\n\n<br />\n\nB', ['A', '', 'B']],
    ['old soft breaks', 'Von: a\nBetreff: b', ['Von: a', 'Betreff: b']]
];

const browser = await chromium.launch();
try {
    const page = await browser.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(`http://127.0.0.1:${server.address().port}/`);
    await page.evaluate(async () => {
        const lib = await import('/js/vendor/notes/engine.js');
        const crepe = new lib.CrepeBuilder({root: document.querySelector('#host'), defaultValue: ''});
        await crepe.create();
        const run = action => crepe.editor.action(action);
        window.roundTrip = text => {
            const lines = window.MailerComposeLines;
            const editor = lines.explode(run(ctx => ctx.get(lib.parserCtx)(text)));
            const shown = [];
            editor.descendants(node => { if (node.isTextblock) shown.push(node.textContent); });
            const doc = lines.implode(editor);
            const out = (doc ? run(ctx => ctx.get(lib.serializerCtx)(doc)) : '').trimEnd();
            return {shown, out, html: window.marked.parse(out)};
        };
    });
    const failures = [];
    for (const [name, text, shown, html] of [...cases, ...older.map(item => [...item, []])]) {
        const first = await page.evaluate(value => window.roundTrip(value), text);
        const second = await page.evaluate(value => window.roundTrip(value), first.out);
        try {
            if (!older.some(item => item[0] === name)) assert.equal(first.out, text, 'text changed');
            assert.equal(second.out, first.out, 'second round trip changed the text');
            assert.deepEqual(second.shown, first.shown, 'editor lines changed');
            if (shown) assert.deepEqual(first.shown, shown, 'editor lines');
            for (const part of html) assert.ok(first.html.includes(part), `HTML lacks ${part}: ${first.html}`);
            assert.ok(!/<br\s*\/>/.test(first.out), 'blank line written as <br />');
            console.log('ok   ' + name);
        } catch (error) {
            failures.push(name);
            console.log(`FAIL ${name}: ${error.message}\n${JSON.stringify(first)}`);
        }
    }
    assert.deepEqual(errors, []);
    assert.deepEqual(failures, []);
    console.log(`${cases.length + older.length} cases stable`);
} finally {
    await browser.close();
    server.close();
}
