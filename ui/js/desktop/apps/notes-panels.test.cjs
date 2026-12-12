'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
global.window = {};
require('./notes-index.js');
require('./notes-panels.js');
require('./notes-templates.js');
global.NotesTemplates = global.window.NotesTemplates;
const {contextHtml} = global.window.NotesPanels;
const index = {resolve: (from, value) => /^ideen-neu/.test(value) ? 'N/ideen-neu.md' : null};

test('only explicit trailing local deadlines count, including leap days', () => {
    const {taskDate, taskGroup} = window.NotesPanels;
    for (const suffix of ['@2028-02-29', '📅 2028-02-29', '📅2028-02-29']) {
        assert.deepEqual(taskDate('Water plants ' + suffix), {label:'Water plants', date:'2028-02-29'});
    }
    for (const text of ['Due @2027-02-29', 'Day @2026-04-31', 'Meet 2027-08-03', 'Ref@2026-12-01', 'Code @2027-01-01 here']) {
        assert.deepEqual(taskDate(text), {label:text, date:''});
    }
    assert.deepEqual(['', '2026-12-31', '2027-01-01', '2027-01-02'].map(date => taskGroup(false, date, '2027-01-01')),
        ['undated', 'overdue', 'today', 'future']);
    assert.equal(taskGroup(true, '2027-01-01', '2027-01-02'), 'done');
});

test('context lines show link text, strip light marks and never inject HTML', () => {
    const html = contextHtml('Siehe [[ideen-neu]] und [[Brandneu|Alias]] **fett** `code` *kursiv* #tag <b>x</b>', 'N/a.md', 'N/ideen-neu.md', index);
    assert.ok(html.includes('<span class="notes-context-link is-current">ideen-neu</span>'));
    assert.ok(html.includes('<span class="notes-context-link">Alias</span>'));
    assert.ok(html.includes(' fett code kursiv '));
    assert.ok(html.includes('<span class="notes-context-tag">#tag</span>'));
    assert.ok(html.includes('&lt;b&gt;x&lt;/b&gt;'));
    assert.ok(!html.includes('[['));
});
