// The test engine and the recordings of ui/testdata/code-studio-tests for Node tests. Not a part of the bundle.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const SAMPLES = path.join(__dirname, '../../../../testdata/code-studio-tests');
// In the order of the bundle, because each one finds the ones before it in window.
const FILES = ['run-codes.js', 'hidden-signs.js', 'server-limits.js', 'run-model.js', 'project-model.js', 'test-events.js', 'test-parse-go.js', 'test-parse-jest.js', 'test-parse-rust.js',
    'test-helpers-python.js', 'test-helpers.js', 'test-script.js', 'test-runners.js', 'test-scan.js', 'test-notices.js', 'test-model.js'];

const context = vm.createContext({ window: {} });
FILES.forEach(name => vm.runInContext(fs.readFileSync(path.join(__dirname, name), 'utf8'), context));
const { CodeStudioProjects: P, CodeStudioTestEvents: E, CodeStudioTestHelpers: H, CodeStudioTestModel: M, CodeStudioTestNotices: N, CodeStudioTestRunners: R, CodeStudioTestScan: T } = context.window;

const plain = value => JSON.parse(JSON.stringify(value));
const index = JSON.parse(fs.readFileSync(path.join(SAMPLES, 'index.json'), 'utf8'));
const SOURCES = JSON.parse(fs.readFileSync(path.join(SAMPLES, 'sources.json'), 'utf8'));
const textOf = name => fs.readFileSync(path.join(SAMPLES, name + '.txt'), 'utf8');

function piecesOf(text, size) {
    const pieces = [];
    for (let at = 0; at < text.length; at += size) pieces.push(text.slice(at, at + size));
    return pieces;
}

// Reads a run. tests: the last result of each test; open: those that began and have none.
function readRun(format, given, pieces, run) {
    const parser = E.createTestParser(format, { ...given });
    const results = [...pieces.map(piece => parser.push(piece)), parser.end(run)];
    const events = plain(results.flatMap(result => result.events));
    const ends = new Map(events.filter(event => event.type === 'end').map(event => [event.id, event]));
    return {
        events, text: results.map(result => result.text).join(''),
        tests: [...ends.values()].filter(event => !event.group), groups: [...ends.values()].filter(event => event.group),
        open: events.filter(event => event.type === 'start' && !ends.has(event.id)).map(event => event.id),
        notices: events.filter(event => event.type === 'notice')
    };
}

// change(text) -> text, size: the length of the pieces it comes in
function readSample(name, { size = Infinity, change = text => text, more = {} } = {}) {
    const { format, context: given, exit_code } = index[name];
    const text = change(textOf(name));
    return readRun(format, { ...given, ...more }, size === Infinity ? [text] : piecesOf(text, size), { state: 'exited', exit_code });
}

const count = tests => tests.reduce((all, { state }) => ({ ...all, [state]: all[state] + 1 }), { passed: 0, failed: 0, skipped: 0 });
// The test with this name, which has to be there once.
function named(read, name) {
    const found = read.tests.filter(test => test.name === name);
    if (found.length !== 1) throw new Error(`${found.length} tests with the name ${name}`);
    return found[0];
}

module.exports = { P, E, H, M, N, R, T, plain, index, SOURCES, textOf, piecesOf, readRun, readSample, count, named };
