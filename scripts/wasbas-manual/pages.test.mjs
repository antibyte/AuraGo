// Unit test of the PDF page pass arithmetic (Part 0 §13, M3): blank-page insertion and the outline-to-heading zip
// on fixed input.
import assert from 'node:assert/strict';
import test from 'node:test';
import {pageShifter, planPages, zipOutline} from './pages.mjs';

const MID = String.fromCodePoint(0x00b7);
const SHY = String.fromCodePoint(0x00ad);

function item(key, page, parity = '', blank = false) {
  return {key, page, parity, blank};
}

test('blank pages: right-hand starts, an even last page, a stable re-plan, a dropped blank', () => {
  // First print, no blank pages yet. Contents 5, part page 7, an opener on the even page 8, one of its sections 9,
  // the next part page 14, an opener on 15, the index on 20 and the last page 23.
  const first = [
    item('wbm-contents', 5, 'odd'),
    item('wbm-part-start', 7, 'odd'),
    item('loops', 8, 'odd'),
    item('loops--for', 9),
    item('wbm-part-reference', 14, 'odd'),
    item('reference-f', 15, 'odd'),
    item('wbm-index', 20, 'odd'),
    item('wbm-last', 23, 'even'),
  ];
  const plan = planPages(first);
  assert.deepEqual([...plan.blanks], ['loops', 'reference-f', 'wbm-index']);
  assert.deepEqual(Object.fromEntries(plan.pages), {
    'wbm-contents': 5,
    'wbm-part-start': 7,
    'loops': 9,
    'loops--for': 10,
    'wbm-part-reference': 15,
    'reference-f': 17,
    'wbm-index': 23,
    'wbm-last': 26,
  });
  // Pages between the items move with the item before them.
  assert.deepEqual([3, 12, 18, 21].map(pageShifter(first, plan)), [3, 13, 20, 24]);

  // The print with those blank pages measures the planned pages, and planning again changes nothing.
  const second = first.map((it) => item(it.key, plan.pages.get(it.key), it.parity, plan.blanks.has(it.key)));
  const again = planPages(second);
  assert.deepEqual([...again.blanks], [...plan.blanks]);
  assert.deepEqual(again.pages, plan.pages);

  // When the index starts one page earlier, its blank page is no longer needed and the last page follows.
  const third = second.map((it) => {
    if (it.key === 'wbm-index') return item(it.key, 22, 'odd', true);
    if (it.key === 'wbm-last') return item(it.key, 25, 'even');
    return it;
  });
  const dropped = planPages(third);
  assert.deepEqual([...dropped.blanks], ['loops', 'reference-f']);
  assert.equal(dropped.pages.get('wbm-index'), 21);
  assert.equal(dropped.pages.get('wbm-last'), 24);
});

test('outline zip: titles match after normalization, a mismatch names the entry', () => {
  const headings = [
    {id: 'wbm-contents', text: 'Contents'},
    {id: 'loops', text: 'Chapter 7 ' + MID + ' Repeating things'},
    {id: 'loops--for', text: 'For  loops'},
  ];
  const outline = [
    {title: 'Contents', page: 5},
    {title: 'chapter 7 ' + MID + ' repeat' + SHY + 'ing things', page: 9},
    {title: 'For loops ', page: 10},
  ];
  assert.deepEqual(Object.fromEntries(zipOutline(outline, headings)), {'wbm-contents': 5, 'loops': 9, 'loops--for': 10});
  assert.throws(() => zipOutline([outline[0], {title: 'While loops', page: 10}], headings.slice(0, 2)), /outline entry 2 does not match/);
  assert.throws(() => zipOutline(outline.slice(0, 2), headings), /outline entry 3 .*2 outline entries, 3 headings/);
});
