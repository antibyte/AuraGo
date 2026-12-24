import assert from 'node:assert/strict';
import test from 'node:test';
import { openSelector, openSelectors, splitList, weight } from './css-selector-buckets.mjs';

test('a list at the end becomes one selector for each entry', () => {
  assert.deepEqual(openSelector('.menu :is(.item, .head):hover'), ['.menu .item:hover', '.menu .head:hover']);
  assert.deepEqual(openSelector('.menu > :is(a[href], input[type="text"])::before'), ['.menu > a[href]::before', '.menu > input[type="text"]::before']);
  assert.deepEqual(openSelector(':is(:is(.a, .b), .c)'), ['.a', '.b', '.c']);
  assert.deepEqual(openSelector('.x :where(.a, button)'), ['.x :where(.a)', '.x :where(button)']);
});

test('every selector keeps the strength of the list', () => {
  for (const selector of ['.menu :is(button, .item)', ':is(.a.b, .c, input):focus', '.x :is(button, [role="button"], .a:hover)::after', ':is(.a, .b .c):before']) {
    const forms = openSelector(selector);
    assert.ok(forms.length > 1, selector);
    for (const form of forms) assert.deepEqual(weight(form), weight(selector), `${selector} as ${form}`);
  }
  assert.deepEqual(openSelector('.menu :is(button, .item)::before'), ['.menu :where(button):not(._)::before', '.menu .item::before']);
  assert.deepEqual(openSelector(':is(#a, .b.c)'), ['#a', ':where(.b.c):not(#_)']);
});

test('entries with parts of their own and doubtful ones stay in brackets', () => {
  assert.deepEqual(openSelector('.x :is(.a .b, .c.d)'), ['.x :is(.a .b)', '.x .c.d']);
  assert.deepEqual(openSelector('.x :is(.a :is(.b, .c))'), ['.x :is(.a .b)', '.x :is(.a .c)']);
  assert.deepEqual(openSelector(':is(.a, .1b)'), ['.a', ':is(.1b)']);
  assert.deepEqual(openSelector('.x :is(.a:not(.b, .c), .d:hover)'), ['.x :is(.a:not(.b, .c))', '.x :is(.d:hover)']);
});

test('what can be sorted already, or not at all, stays as it is', () => {
  for (const selector of ['.a:is(.b, .c)', 'button:is(:hover, :focus-visible)', '.a .b', '*', '::selection', '.a:not(:is(.b, .c))', '.x:has(:is(.a, .b)) .y', ':is(.a, )']) {
    assert.deepEqual(openSelector(selector), [selector]);
  }
});

test('in front of a last part without a name of its own the list is opened as well', () => {
  assert.deepEqual(openSelector('.body :is(.menu, .dialog) ::selection'), ['.body .menu ::selection', '.body .dialog ::selection']);
  assert.deepEqual(openSelector(':is(.menu, .dialog) *'), ['.menu *', '.dialog *']);
  assert.deepEqual(openSelector(':is(.menu, .dialog) > div:hover'), ['.menu > div:hover', '.dialog > div:hover']);
  assert.deepEqual(openSelector(':is(.menu, .dialog) .item'), [':is(.menu, .dialog) .item']);
});

test('a selector with too many forms stays as it is', () => {
  const many = Array.from({ length: 70 }, (_, i) => `.a${i}`).join(', ');
  assert.deepEqual(openSelector(`.x :is(${many})`), [`.x :is(${many})`]);
});

test('only selectors of rules change in a style sheet', () => {
  const css = `@import url("a.css");
/* :is(.a, .b) { } */
.x :is(.a, .b), .y { content: ":is(.a, .b) {"; background: url(data:image/png;base64,AA==); }
@media (max-width: 40em) {
    /* note */ :is(.c, .d) { color: red; &:is(.e, .f) { color: blue; } }
}
@keyframes k { from { top: 0; } to { top: 1px; } }
@font-face { font-family: "A"; }
`;
  assert.equal(openSelectors(css), css.replace('.x :is(.a, .b), .y {', '.x .a,\n.x .b,\n.y {').replace('/* note */ :is(.c, .d) {', '/* note */ .c,\n.d {'));
  assert.throws(() => openSelectors('.a { color: red;'));
  assert.deepEqual(splitList('.a[title="x,y"], .b:not(.c, .d)'), ['.a[title="x,y"]', '.b:not(.c, .d)']);
});
