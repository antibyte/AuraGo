// DOM-free Mailer helpers: dates, groups, list rules, senders, labels, attachment words, codes.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const context = { window: { location: { hostname: 'aurago.example' } }, Intl, URL };
vm.createContext(context);
for (const name of ['mailer-views', 'mailer-content']) {
    vm.runInContext(fs.readFileSync(path.join(root, `js/desktop/apps/${name}.js`), 'utf8'), context);
}
const views = context.window.MailerViews;
const content = context.window.MailerContent;
// Values from the other realm are compared as plain data.
const plain = value => JSON.parse(JSON.stringify(value === undefined ? null : value));
const same = (actual, expected, message) => assert.deepEqual(plain(actual), expected, message);

// Dates in the mail time zone. 2026-12-21 is a Monday.
const words = { today: 'Heute', yesterday: 'Gestern', week: 'Diese Woche', lastweek: 'Letzte Woche' };
const at = (now, extra) => Object.assign({ now, locale: 'de', timezone: 'Europe/Berlin', words }, extra);
const wednesday = '2026-12-23T12:00:00+01:00';
const smart = (value, now = wednesday, extra) => views.smartDate(value, at(now, extra));
const group = (value, now = wednesday, extra) => views.dayGroup(value, at(now, extra));

same(smart('2026-12-23T00:00:00+01:00'), '00:00');
same(smart('2026-12-22T23:59:59+01:00'), 'Gestern', 'one second before midnight');
same(smart('2026-12-22T23:30:00Z'), '00:30', 'UTC evening is already today in Berlin');
same(smart('2026-12-21T09:00:00+01:00'), 'Mo');
same(smart('2026-12-17T09:00:00+01:00'), 'Do', 'six days back');
same(smart('2026-12-16T09:00:00+01:00'), '16. Dez.', 'seven days back');
same(smart('2026-12-28T09:00:00+01:00'), '28. Dez.', 'a later day is not a weekday');
same(smart('2025-03-12T09:00:00+01:00'), '12.03.2025');
same(smart('2026-12-31T23:00:00+01:00', '2027-01-01T08:00:00+01:00'), 'Gestern', 'year end');
same(smart('2026-12-27T10:00:00+01:00', '2027-01-03T08:00:00+01:00'), '27.12.2026', 'last year');
same(smart('2026-03-28T23:30:00+01:00', '2026-03-29T12:00:00+02:00'), 'Gestern', 'daylight saving');
same(smart('', wednesday), '');
same(smart('nonsense'), '');
same(smart('2026-12-23T09:05:00+01:00', wednesday, { timezone: 'Not/AZone' }).length > 0, true);
same(smart('2026-12-22T09:00:00+01:00', wednesday, { words: {} }), 'Gestern', 'Intl gives the word without a catalogue');

same(group('2026-12-23T00:00:00+01:00'), { key: 'today', label: 'Heute' });
same(group('2026-12-24T10:00:00+01:00').key, 'today', 'clock skew');
same(group('2026-12-22T23:59:59+01:00'), { key: 'yesterday', label: 'Gestern' });
same(group('2026-12-21T00:00:00+01:00').key, 'week', 'Monday of this week');
same(group('2026-12-20T23:59:59+01:00').key, 'lastweek', 'Sunday before, German week');
same(group('2026-12-14T00:00:00+01:00').key, 'lastweek');
same(group('2026-12-13T23:00:00+01:00'), { key: '2026-12', label: 'Dezember' });
same(group('2025-12-13T12:00:00+01:00'), { key: '2025-12', label: 'Dezember 2025' });
const monday = '2026-12-21T08:00:00+01:00';
same(group('2026-12-20T12:00:00+01:00', monday).key, 'yesterday', 'Monday: Sunday is yesterday');
same(group('2026-12-19T12:00:00+01:00', monday).key, 'lastweek', 'Monday: Saturday was last week');
same(group('2026-12-20T12:00:00+01:00', wednesday, { locale: 'en-US' }).key, 'week', 'US week starts on Sunday');
same(group('2026-12-31T10:00:00+01:00', '2027-01-06T10:00:00+01:00').key, 'lastweek', 'a week across the year');
same(group('').key, '');
same(group('2026-11-02T09:00:00+01:00', wednesday, { locale: 'el' }).label, 'Νοέμβριος');
for (const locale of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
    for (const value of ['2026-12-19T09:00:00+01:00', '2026-11-02T09:00:00+01:00', '2025-03-12T09:00:00+01:00']) {
        assert.ok(smart(value, wednesday, { locale }), `smartDate ${locale}`);
        assert.ok(group(value, wednesday, { locale, words: { lastweek: 'x' } }).label, `dayGroup ${locale}`);
    }
}

// List rules.
const folder = kind => ({ id: 'f1', kind });
for (const [kind, view, place, expected, payload] of [
    ['delete', 'starred', null, true], ['delete', 'all', null, true],
    ['snooze', 'inbox', null, true], ['snooze', 'starred', null, true], ['snooze', 'snoozed', null, false], ['snooze', 'all', null, false],
    ['unsnooze', 'snoozed', null, true], ['unsnooze', 'inbox', null, false],
    ['archive', 'inbox', null, true], ['archive', 'starred', null, false], ['archive', 'all', null, false],
    ['archive', 'folder', 'archive', false], ['archive', 'folder', 'label', false], ['archive', 'folder', 'custom', true],
    ['trash', 'folder', 'trash', false], ['trash', 'folder', 'custom', true], ['junk', 'folder', 'junk', false], ['junk', 'inbox', null, true],
    ['restore', 'inbox', null, false], ['restore', 'folder', 'trash', true], ['restore', 'folder', 'inbox', false],
    ['move', 'folder', 'custom', true, { destination_folder_id: 'f2' }], ['move', 'folder', 'custom', false, { destination_folder_id: 'f1' }],
    ['star', 'folder', 'custom', false], ['mark_read', 'inbox', null, false]
]) {
    same(views.leavesView(kind, payload || {}, view, place ? folder(place) : null), expected, `${kind} in ${view}/${place}`);
}
same(views.insertRows([{ id: 'a', date: '2026-12-03' }], [{ id: 'b', date: '2026-12-04' }, { id: 'a', date: '2026-12-03' }]).map(row => row.id), ['b', 'a']);
same(views.insertRows([{ id: 'a', date: '2026-12-03' }], [{ id: 'b', date: '2026-12-04' }], true).map(row => row.id), ['a', 'b']);

// Senders.
for (const [sender, expected] of [
    ['Anna Berg <anna.berg@example.org>', true], ['anna@example.org', true], ['Emil Frings', true], ['norman.reply@example.org', true],
    ['Tom Newsome <tom.newsome@example.org>', true], ['serviceteam.mueller@example.org', true],
    ['no-reply@example.org', false], ['GitHub <noreply@github.com>', false], ['News <newsletter@shop.example>', false],
    ['info@verein.example', false], ['support@example.org', false], ['notifications@github.com', false],
    ['MAILER-DAEMON@mx.example', false], ['rechnung@stadtwerke.example', false], ['order-updates@shop.example', false]
]) same(views.isPerson(sender), expected, sender);
for (const [message, expected] of [
    [{ from: 'noreply@x.example' }, true], [{ from: 'X <no-reply+x@x.example>' }, true], [{ from: 'do_not_reply@x.example' }, true],
    [{ from: 'donotreply@x.example' }, true], [{ from: 'keine-antwort@x.example' }, true],
    [{ from: 'noreply@x.example', reply_to: ['team@x.example'] }, false], [{ from: 'anna@x.example', reply_to: ['no-reply@x.example'] }, true],
    [{ from: 'norman.reply@x.example' }, false], [{ from: 'news@x.example' }, false], [{}, false]
]) same(views.takesNoAnswers(message), expected, JSON.stringify(message));

// Labels.
const state = {
    folders: [
        { id: 'acc:Label_kunden', account_id: 'acc', provider_id: 'Label_kunden', name: 'Kunden', kind: 'label' },
        { id: 'acc:INBOX', account_id: 'acc', provider_id: 'INBOX', name: 'Posteingang', kind: 'inbox' },
        { id: 'other:Label_x', account_id: 'other', provider_id: 'Label_x', name: 'Fremd', kind: 'label' }
    ],
    labels: [{ id: 'blue', account_id: 'acc', name: 'Blau' }]
};
same(views.labelNames({ account_id: 'acc', labels: ['INBOX', 'UNREAD', 'CATEGORY_UPDATES', '\\Seen', '$Forwarded', 'Label_kunden', 'acc:Label_kunden', 'blue', 'Label_99', 'Label_x', 'AAMkAGI2TG93AAA=mxQ1234567', 'Steuer 2026'] }, state), ['Kunden', 'Blau', 'Steuer 2026']);
same(views.labelNames({}, {}), []);

// Files and colours.
for (const [name, type, kind, label] of [
    ['a.pdf', '', 'pdf', 'PDF'], ['scan', 'application/pdf', 'pdf', 'PDF'], ['b.JPG', '', 'image', 'JPG'], ['c.xlsx', 'application/octet-stream', 'sheet', 'XLSX'],
    ['d.docx', '', 'doc', 'DOCX'], ['e.pptx', '', 'slides', 'PPTX'], ['f.tar.gz', '', 'archive', 'GZ'], ['g.mp3', '', 'audio', 'MP3'], ['h.mov', '', 'video', 'MOV'],
    ['i.eml', '', 'mail', 'EML'], ['j.json', '', 'code', 'JSON'], ['k.unknownext', '', 'file', 'FILE'], ['', '', 'file', 'FILE']
]) {
    const found = views.fileKind(name, type);
    same([found.kind, found.label], [kind, label], name);
    assert.match(found.colour, /^#[0-9a-f]{6}$/);
}
assert.ok(views.toneFor('Anna') >= 0 && views.toneFor('Anna') < 8);
assert.match(views.accountColour('email:privat'), /^#[0-9a-f]{6}$/);
same(views.avatar('Anna Berg'), views.avatar('Anna Berg', ''));
// Accounts never share a colour, and adding one leaves the others as they were.
{
    const accounts = ['email:privat', 'gog:arbeit', 'email:projekte', 'a', 'b', 'c', 'd', 'e'].map(id => ({ id }));
    views.rememberAccounts(accounts.slice(0, 3));
    const before = accounts.slice(0, 3).map(account => views.accountColour(account.id));
    views.rememberAccounts(accounts);
    same(accounts.slice(0, 3).map(account => views.accountColour(account.id)), before);
    assert.equal(new Set(accounts.map(account => views.accountColour(account.id))).size, 8);
    // The first six also differ to the eye: never both blues or both oranges.
    views.rememberAccounts([]);
    views.rememberAccounts(accounts);
    const six = accounts.slice(0, 6).map(account => views.accountColour(account.id));
    assert.ok(!(six.includes('#4b7bec') && six.includes('#6a7bd9')) && !(six.includes('#d9822b') && six.includes('#b0762f')), six.join(' '));
    views.rememberAccounts([]);
}
assert.match(views.avatar('Anna Berg', 'x'), /^<span class="vd-mailer-avatar vd-mailer-avatar--tone-[0-5] x" aria-hidden="true">AB<\/span>$/);
assert.match(views.avatar('Shop News', { square: true, account: 'acc', className: 'big' }), /^<span class="vd-mailer-avatar vd-mailer-avatar--tone-[0-7] is-square has-account big" style="--c:#[0-9a-f]{6};--account:#[0-9a-f]{6}" aria-hidden="true">SN<\/span>$/);
same(views.tn({ t: (key, vars) => `${key}:${vars.count}` }, 'archived', 1), 'mailer.archived_one:1');
same(views.tn({ t: (key, vars) => `${key}:${vars.count}` }, 'archived', 0), 'mailer.archived_many:0');

// Attachment words.
for (const [language, ...texts] of [
    ['cs', 'V příloze posílám fakturu.', 'Přikládám smlouvu.', 'Přiložené soubory najdete níže.'],
    ['da', 'Jeg har vedhæftet filen.', 'Se venligst vedlagte.', 'Regningen ligger som bilag.'],
    ['de', 'Im Anhang findest du den Plan.', 'Die Anhänge sind unten.', 'Anbei die Rechnung.', 'Ich habe das Foto angehängt', 'Ich hänge dir die Datei an.', 'Ich hänge die Unterlagen an und melde mich.', 'Kannst du mir die Datei anhängen?', 'Ich füge den Vertrag bei.', 'Beigefügt ist das Angebot.'],
    ['el', 'Σας στέλνω το συνημμένο αρχείο.', 'Επισυνάπτω το τιμολόγιο.'],
    ['en', 'Please see the attached file.', 'I am attaching the report.', 'Two attachments follow.', 'Enclosed is the form.'],
    ['es', 'Te envío el archivo adjunto.', 'Adjunto la factura.', 'Va como anexo.'],
    ['fr', 'Veuillez trouver ci-joint le devis.', 'La pièce jointe contient le plan.', 'Je vous joins la facture.', 'Les pièces jointes suivent.'],
    ['hi', 'रिपोर्ट संलग्न है।', 'मैंने फ़ाइल अटैच की है।'],
    ['it', 'In allegato trovi il preventivo.', 'Ti allego la foto.', 'Ho messo gli allegati.'],
    ['ja', '資料を添付いたします。', '請求書を同封しました。'],
    ['nl', 'In de bijlage staat het plan.', 'Ik heb de bijlagen toegevoegd.', 'Bijgevoegd vind je de factuur.', 'Ik voeg het contract toe.'],
    ['no', 'Se vedlegget.', 'Jeg har lagt ved filen.', 'Vedlagt ligger fakturaen.'],
    ['pl', 'W załączniku przesyłam plan.', 'Załączam fakturę.', 'Plik w załączeniu.'],
    ['pt', 'Segue em anexo o orçamento.', 'Anexei o ficheiro.', 'Os anexos estão abaixo.'],
    ['sv', 'Jag bifogar filen.', 'Se bifogad faktura.', 'Bilagan innehåller planen.'],
    ['zh', '请查看附件。', '附上报价单。', '隨信附上檔案。']
]) {
    for (const text of texts) same(views.mentionsAttachment(text, language), true, `${language}: ${text}`);
    same(views.mentionsAttachment('> ' + texts[0] + '\nOk', language), false, `${language} quoted`);
}
for (const [language, text] of [
    ['de', 'Der Anhänger steht vor der Tür.'], ['de', 'Das hängt vom Wetter ab.'], ['de', 'Ruf mich an.'], ['de', 'Bis morgen, liebe Grüße'],
    ['de', 'Danke!\n\n-- \nDiese E-Mail und ihre Anhänge sind vertraulich.'],
    ['de', 'Passt.\n\nVon: Anna\nGesendet: Montag\nAn: Ben\n\nAnbei der Plan.'],
    ['en', 'Fine.\n\n-----Original Message-----\nSee the attached file.'], ['en', 'We are attached to this idea, no, wait: attaches nothing'.replace(/attach\w+/g, 'fond')],
    ['fr', 'Vous pouvez nous joindre par téléphone. Je vous rejoins.'], ['it', 'Una serata allegra.'], ['pl', 'Muszę to załatwić.'], ['es', 'Hasta mañana.'], ['nl', 'Tot morgen bij ons.']
]) same(views.mentionsAttachment(text, language), false, `${language}: ${text}`);
same(views.mentionsAttachment('see attachment', 'de-DE'), true, 'English is checked in every language');

// One-time codes.
for (const [text, code] of [
    ['Your verification code is 482913.', '482913'],
    ['482913 is your verification code', '482913'],
    ['G-482913 is your Google verification code.', '482913'],
    ['Dein Bestätigungscode lautet: 4821', '4821'],
    ['Sicherheitscode\n\n739 204\n\nEr ist 10 Minuten gültig.', '739204'],
    ['Your sign-in code:\n55012384', '55012384'],
    ['Deine TAN: 993817', '993817'],
    ['Votre code de vérification est 120934', '120934'],
    ['Tu código de verificación es 663201.', '663201'],
    ['Il tuo codice di verifica: 40912', '40912'],
    ['Je verificatiecode is 2231 9087', '22319087'],
    ['Twój kod weryfikacyjny: 118822', '118822'],
    ['Din verifieringskod är 904512', '904512'],
    ['認証コードは482913です。', '482913'],
    ['您的验证码是 384756，5分钟内有效。', '384756'],
    ['Enter this code to log in: 7781', '7781'],
    ['Use the code below to confirm your email.\n\n304 118', '304118'],
    ['Your OTP is 5521. Do not share it.', '5521'],
    ['Dein Code: 661423. Gib ihn beim Anmelden ein.', '661423'],
    ['Zugangscode für die Anmeldung: 4711', '4711'],
    ['Enter the code we sent to your phone:\n482913', '482913'],
    ['Your PIN is 4821 (valid until 2027)', '4821']
]) same(content.oneTimeCode(text)?.code, code, text);
same(content.oneTimeCode('Your verification code is 482913.').shown, '482 913');
same(content.oneTimeCode('Dein Bestätigungscode lautet: 4821').shown, '4821');
for (const text of [
    'Rechnung 482913 vom 3. Dezember',
    'Your invoice code 482913 is ready to log in and view.',
    'Call us on +49 30 1234567 about the security code.',
    'Unser Sicherheitscode-Verfahren: Telefon 030 901820',
    'The price is 1299 € with code SAVE',
    'Use promo code 123456 at checkout to confirm your order.',
    'Gutscheincode 50000 bis Sonntag gültig',
    'Security code of conduct, revised 2026.',
    'Order number: 4829130. Log in to confirm.',
    'Bestellnummer 88213, Code folgt. Bitte anmelden.',
    'Postal code 10115, please confirm your address.',
    'Código postal 28013, inicia sesión para confirmar.',
    'PLZ 80331 München, anmelden bis Freitag',
    'Error code 40412 when you log in',
    'Our dress code is casual. Table for 1234 guests confirmed.',
    'Code review at 14:00, room 2041, please confirm',
    'Your verification code was sent by SMS.',
    '> Your verification code is 482913.',
    'We confirm your payment of EUR 4500, code word: sun',
    'Ihr Kundencode 778812 für die Anmeldung',
    'Meeting code 884 213 991, please sign in',
    'Seit 2024 nutzen wir Code und Passwort zur Anmeldung'
]) same(content.oneTimeCode(text), null, text);

// Plain text bodies.
const body = content.plainBody('Hi <b>,\nsee https://example.org/a_(b). Or www.example.org, or me@example.org!\n\n> old <script>\n>> older', { quotedLabel: 'Zitat' });
assert.ok(body.includes('Hi &lt;b&gt;,'));
assert.ok(body.includes('<a href="https://example.org/a_(b)" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer">https://example.org/a_(b)</a>.'));
assert.ok(body.includes('href="https://www.example.org"'));
assert.ok(body.includes('href="mailto:me@example.org"'));
assert.ok(body.includes('<details><summary><span>Zitat</span></summary><blockquote>old &lt;script&gt;\nolder</blockquote></details>'));
assert.ok(!body.includes('<script'));
assert.ok(!content.plainBody('> only a quote').includes('<details>'));
assert.ok(!content.plainBody('javascript:alert(1) "><img src=x>').includes('<img'));

// Label colours, conversation headlines and key names.
views.rememberLabels([{ id: 'work:l1', provider_id: 'Label_1', name: 'Rechnungen', kind: 'label' }, { id: 'l2', name: 'Wichtig', kind: 'label' }]);
same(views.labelColour('work:l1'), views.labelColour('Rechnungen'), 'id and name give one colour');
same(views.labelColour('Label_1'), views.labelColour('rechnungen'));
assert.notEqual(views.labelColour('l2'), views.labelColour('work:l1'), 'known labels differ');
assert.match(views.labelColour('unknown'), /^#[0-9a-f]{6}$/);

const headline = (subject, count) => views.threadSubject({ subject, conversation_count: count });
same(headline('Re: AW: Re[2]: Angebot', 3), 'Angebot');
same(headline('WG: SV: Fwd: Plan', 2), 'Plan');
same(headline('Re: Angebot', 1), 'Re: Angebot', 'a single mail keeps its subject');
same(views.threadSubject({ subject: 'Re: A', count: 2 }), 'A');
same(headline('Reise: Wien', 4), 'Reise: Wien');
same(headline('回复：计划', 2), '计划');
same(headline('', 3), '');

same(views.keyName('Ctrl+K', 'de'), 'Strg K');
same(views.keyName('Entf', 'en'), 'Del');
same(views.keyName('Shift+F10', 'fr-FR'), 'Maj F10');
same(views.keyName('Enter', 'de'), 'Eingabe');
same(views.keyName('E', 'de'), 'E');
same(views.keyName('+', 'de'), '+');

// System folders speak the user's language whatever the server calls them.
const echo = { t: key => key };
const boxes = [
    { id: 'a:s', account_id: 'a', kind: 'sent', name: 'INBOX.Sent' },
    { id: 'a:s2', account_id: 'a', kind: 'sent', name: 'Sent Items' },
    { id: 'a:t', account_id: 'a', kind: 'trash', name: 'INBOX.Trash' },
    { id: 'a:j', account_id: 'a', kind: 'spam', name: 'SPAM' },
    { id: 'a:x', account_id: 'a', kind: 'user', name: '[Gmail]/All Mail' },
    { id: 'b:s', account_id: 'b', kind: 'sent', name: 'Sent' }
];
same(boxes.map(folder => views.folderName(echo, folder, boxes)),
    ['mailer.folder_sent', 'Sent Items', 'mailer.trash', 'mailer.junk', '[Gmail]/All Mail', 'mailer.folder_sent']);
same(views.folderName(echo, null, boxes), '');

// ---- what keeps hostile mail inert --------------------------------------------------------
for (const name of ['mailer-frame', 'mailer-compose-draft']) {
    vm.runInContext(fs.readFileSync(path.join(root, `js/desktop/apps/${name}.js`), 'utf8'), context);
}

// The frame shares AuraGo's origin: neither the sandbox nor the document may ever let a mail run.
const sandbox = context.window.MailerFrame.SANDBOX.split(/\s+/);
assert.ok(sandbox.includes('allow-same-origin'), 'measuring needs the origin');
assert.ok(!sandbox.some(token => /^allow-(scripts|forms|top-navigation)/.test(token)), `sandbox: ${sandbox.join(' ')}`);
const documents = [content.mailDocument({ body: '', css: '', allowRemote: false }), content.mailDocument({ body: '', css: '', allowRemote: true }), context.window.MailerComposeDraft.previewHTML('')];
for (const html of documents) {
    for (const rule of ["default-src 'none'", "script-src 'none'", "object-src 'none'", "frame-src 'none'", "connect-src 'none'", "form-action 'none'", "base-uri 'none'"]) assert.ok(html.includes(rule), rule);
    assert.ok(html.includes('<meta http-equiv="x-dns-prefetch-control" content="off">'), 'no lookups ahead');
    assert.ok(html.includes('<meta name="referrer" content="no-referrer">'), 'no referrer');
}

// Style sheets: url() of an accepted address survives, every other way to name a picture does not.
const address = 'https://pictures.example.org/a.png';
for (const css of [`url(${address})`, `url("${address}")`, `URL( '${address}' )`]) {
    assert.equal(content.cleanCSS(`a{background:${css}}`, true), `a{background:url("${address}")}`, css);
    assert.equal(content.cleanCSS(`a{background:${css}}`, false), 'a{background:none}', css);
}
for (const css of ['image("X")', 'IMAGE("X")', 'image ("X")', '-webkit-image("X")', 'im/**/age("X")', 'image/**/("X")', 'i\\mage("X")', 'ima<ge("X")',
    'image-set("X" 1x)', '-webkit-image-set("X" 1x)', 'Image-Set ("X" 1x)', 'cross-fade("X", red, 50%)', '-webkit-cross-fade("X", "X", 50%)',
    'src("X")', 'filter("X", blur(1px))', '-webkit-filter("X")', 'element(#a)', '-moz-element(#a)', 'url("X" crossorigin)', 'url(X', 'u/**/rl(//10.0.0.5/a)']) {
    const cleaned = content.cleanCSS(`a{background:${css.split('X').join(address)}}`, true);
    assert.ok(!/(?<![a-z])(?:(?:-[a-z]+-)?(?:image|image-set|cross-fade|element|filter)|src)\s*\(/i.test(cleaned), `${css}: ${cleaned}`);
    assert.ok(!/url\((?!"https:\/\/pictures\.example\.org\/)/i.test(cleaned), `${css}: ${cleaned}`);
}
for (const css of ['linear-gradient(red, blue)', 'rgb(1, 2, 3)', 'calc(100% - 4px)']) assert.equal(content.cleanCSS(`a{x:${css}}`, true), `a{x:${css}}`);
assert.equal(content.cleanCSS('mask-image:none;a::after{content:"image"}', true), 'mask-image:none;a::after{content:"image"}');

// Pictures come from public hosts only.
for (const url of [address, '//cdn.example.org/a.png', 'http://93.184.216.34/a.png', 'https://lan.example.org/a.png', 'https://home.example.org/a.png', 'https://myfritz.box.example.org/a.png']) {
    assert.ok(content.remoteURL(url).startsWith('https://'), url);
}
for (const host of ['router', 'router.', 'nas.lan', 'nas.lan.', 'NAS.LAN', 'printer.home', 'x.home.arpa', 'x.internal', 'x.intranet', 'x.corp', 'x.private', 'x.localdomain', 'fritz.box', 'fritz.box.', 'box.fritz.box',
    'nas.local', 'nas.local.', 'localhost', 'a.localhost', '10.0.0.5', '192.168.1.1', '127.1', '2130706433', '[::1]', 'aurago.example']) {
    assert.equal(content.remoteURL(`http://${host}/a.png`), '', host);
}

console.log('Mailer view helpers passed');
