'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(path.join(__dirname, 'start-model.js'), 'utf8'), { module: mod, window: {} });
const M = mod.exports;
const json = value => JSON.parse(JSON.stringify(value));
const facts = git => M.gitFacts(git).map(fact => fact.id + (fact.count ? ' ' + fact.count : '')).join(', ');

test('the sentence tells what waits, the most urgent first, and never more than three things', () => {
    const git = more => Object.assign({ isRepo: true, changes: 0, conflicts: 0, ahead: 0, behind: 0, published: true, remote: true }, more);
    assert.equal(facts(git({ ahead: 2, changes: 3 })), 'push 2, changed 3');
    assert.equal(facts(git({})), 'pushed');
    assert.equal(facts(git({ published: false, remote: false })), 'committed');
    assert.equal(facts(git({ published: false, changes: 1 })), 'unpublished 1, changed 1');
    assert.equal(facts(git({ published: false, remote: false, ahead: 4, changes: 1 })), 'changed 1', 'without a place to push to nothing waits for it');
    assert.equal(facts(git({ conflicts: 2, changes: 2 })), 'conflicts 2', 'a file with a conflict is told once');
    assert.equal(facts(git({ conflicts: 1, changes: 5, ahead: 1, behind: 7 })), 'conflicts 1, push 1, pull 7');
    assert.equal(facts({ isRepo: false }), 'no-git');
    assert.equal(facts({ isRepo: null }), 'unknown');
    assert.equal(facts(null), 'unknown');
});

test('numbers are words where the language has them', () => {
    const german = 'zwei,drei,vier,f\u00fcnf,sechs,sieben,acht,neun,zehn,elf,zw\u00f6lf';
    assert.equal(M.numberWord(2, german), 'zwei');
    assert.equal(M.numberWord(12, german), 'zw\u00f6lf');
    assert.equal(M.numberWord(13, german), '');
    assert.equal(M.numberWord(1, german), '');
    assert.equal(M.numberWord(3, '-'), '', 'a language without words shows digits');
    assert.equal(M.capitalize('zwei Commits', 'de'), 'Zwei Commits');
    assert.equal(M.capitalize('\u00f6ffne', 'de'), '\u00d6ffne');
    assert.equal(M.capitalize('3 files', 'en'), '3 files');
    assert.equal(M.capitalize('\u03ad\u03bd\u03b1 commit', 'el'), '\u0388\u03bd\u03b1 commit');
    assert.equal(M.capitalize('', 'en'), '');
});
