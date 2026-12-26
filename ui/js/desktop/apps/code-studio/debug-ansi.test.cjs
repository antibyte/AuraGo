const test = require('node:test');
const assert = require('node:assert/strict');
const { pureModel } = require('./commands.fixture.cjs');

const ANSI = pureModel('debug-ansi.js');

const ESC = '\x1b';

// Colours as short words, so that a whole output is one text: <1 bold>red</>
function shown(...messages) {
    const reader = ANSI.newReader();
    return messages.flatMap(text => ANSI.read(reader, text)).map(piece => {
        if (piece.end) return '|';
        if (piece.again) return '<again>';
        if (piece.back) return '<back>';
        const { style, text } = piece;
        if (!style) return text;
        return `<${[style.color >= 0 ? style.color : '', style.fill >= 0 ? 'on ' + style.fill : '', style.bold ? 'bold' : '', style.faint ? 'faint' : ''].filter(word => word !== '').join(' ')}>${text}</>`;
    }).join('');
}

test('the sixteen colours, bold and faint', () => {
    assert.equal(shown(`a ${ESC}[31mred${ESC}[0m b`), 'a <1>red</> b');
    assert.equal(shown(`${ESC}[1;92mok${ESC}[22m ok${ESC}[39m.`), '<10 bold>ok</><10> ok</>.');
    assert.equal(shown(`${ESC}[1m${ESC}[30m${ESC}[46m RUN ${ESC}[49m${ESC}[39m${ESC}[22m x`), '<0 on 6 bold> RUN </> x', 'as vitest writes it');
    assert.equal(shown(`${ESC}[2mold${ESC}[mnew`), '<faint>old</>new', 'no number is a zero');
    assert.equal(shown(`${ESC}[32;7mx${ESC}[27my`), '<on 2>x</><2>y</>', 'reverse video fills');
});

test('more colours than that become the nearest one of the theme', () => {
    const color = parameters => shown(`${ESC}[${parameters}mx`);
    assert.equal(color('38;5;9'), '<9>x</>');
    assert.equal(color('38;5;196'), '<1>x</>');
    assert.equal(color('38;5;208'), '<3>x</>', 'orange');
    assert.equal(color('38;5;244'), '<8>x</>');
    assert.equal(color('38;2;80;200;120'), '<2>x</>');
    assert.equal(color('38:2::30:100:220'), '<4>x</>', 'with colons');
    assert.equal(color('48:5:22;1'), '<on 2 bold>x</>');
    assert.equal(color('58;5;196;4;31'), '<1>x</>', 'the colour of a line below the words has its own numbers');
    assert.equal(color('38;5'), 'x', 'half of one is none');
    assert.equal(color('38;9;31'), '<1>x</>');
});

test('nothing but colours: movements, titles, links, the clipboard and questions leave nothing behind', () => {
    const sequences = {
        'moves and clears': `${ESC}[2J${ESC}[H${ESC}[10;5H${ESC}[3A${ESC}[K${ESC}[?25l${ESC}[1 q${ESC}7${ESC}8${ESC}c`,
        'a title': `${ESC}]0;evil\x07`, 'a title with the other end': `${ESC}]2;evil${ESC}\\`,
        'the clipboard': `${ESC}]52;c;cm0gLXJmIH4=\x07`, 'a question for the clipboard': `${ESC}]52;c;?${ESC}\\`,
        'questions': `${ESC}[6n${ESC}[c${ESC}[>0q${ESC}[21t${ESC}]11;?\x07${ESC}P$qm${ESC}\\`, 'letters': `${ESC}(0${ESC})B`,
        'a device string': `${ESC}Pq#0;2;0;0;0~~${ESC}\\`, 'the same in one byte': `\x9b2J\x9d0;evil\x9c\x90x\x9c\x84`, 'bells and zeros': '\x07\x00\x0e\x0f\x7f',
        'far too many numbers': `${ESC}[${'1;'.repeat(5000)}1H`
    };
    Object.entries(sequences).forEach(([name, text]) => assert.equal(shown(`a${text}b`), 'ab', name));
    assert.equal(shown(`${ESC}]8;;https://example.com/evil${ESC}\\safe${ESC}]8;;${ESC}\\`), 'safe', 'the words of a link stay, its address does not');
    assert.equal(shown('<img src=x onerror=alert(1)>&amp;'), '<img src=x onerror=alert(1)>&amp;', 'words are words');
    assert.equal(shown(`${ESC}[31;x`), 'x'.slice(1), 'x ends it');
});

test('a sequence that comes in parts, wherever it is cut', () => {
    const whole = `1${ESC}[1;31mred${ESC}[0m${ESC}]0;title${ESC}\\2${ESC}]8;;http://a\x073\r\n4`;
    const expected = shown(whole);
    assert.equal(expected, '1<1 bold>red</>23|4');
    const joined = text => text.replace(/<\/><1 bold>/g, '');
    for (let cut = 1; cut < whole.length; cut++) assert.equal(joined(shown(whole.slice(0, cut), whole.slice(cut))), expected, `cut at ${cut}`);
    assert.equal(joined(shown(...whole)), expected, 'sign by sign');
});

test('one that nobody ends hides no more than its line', () => {
    assert.equal(shown(`a${ESC}]0;never ends`, ' still not\nhere again'), 'a|here again');
    assert.equal(shown(`a${ESC}[31\nb`), 'a|b', 'a line end is not swallowed');
    assert.equal(shown(`a${ESC}`, `${ESC}[32mb`), 'a<2>b</>');
    assert.equal(shown(`a${ESC}]0;x${ESC}[31mb`), 'a<1>b</>', 'another one begins');
});

test('line ends, the carriage return of a progress bar, and backspaces', () => {
    assert.equal(shown('a\r\nb\nc\r', '\nd'), 'a|b|c|d', 'also when a message ends between the two');
    assert.equal(shown('10%\r20%\r', '30%\n'), '10%<again>20%<again>30%|');
    assert.equal(shown('done\r\r\n'), 'done|', 'two of them, as Windows programs write through a pipe');
    assert.equal(shown(`10%\r${ESC}[K20%`), '10%<again>20%');
    assert.equal(shown('|\b/\b-'), '|<back>/<back>-');
    assert.equal(shown('\tx\u{fffd}'), '\tx\u{fffd}', 'a tab stays, and what was no text is a sign for that');
});

test('five million characters and a flood of sequences take a moment', () => {
    const begin = performance.now();
    ANSI.read(ANSI.newReader(), 'x'.repeat(5e6));
    ANSI.read(ANSI.newReader(), `${ESC}]0;` + 'x'.repeat(5e6));
    ANSI.read(ANSI.newReader(), `${ESC}[31mx${ESC}[0m`.repeat(1e5));
    assert.ok(performance.now() - begin < 10000, `${performance.now() - begin} ms`);
});
