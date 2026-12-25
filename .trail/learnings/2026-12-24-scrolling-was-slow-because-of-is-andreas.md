---
title: "Scrolling was slow because of :is() lists in the desktop style sheets, not because of the editor"
author: Andreas
date: 2026-12-24
branch: code-studio-dream
id: l-1e6366df
scope: repo
status: active
src: agent
touches:
  - scripts/css-selector-buckets.mjs
---

## Decided
- The CSS bundles are written with `scripts/css-selector-buckets.mjs`: `:is()`/`:where()` lists in the last part of a selector become separate selectors with the same strength. A scroll step in Code Studio fell from 86 to about 25 ms, every desktop app gains.
- The sources keep `:is()`; only the generated bundles change.

## Tried and ruled out
- Looking for the cause in the editor (minimap, sticky lines, number of elements): the script time was small, the time was in the style calculation, about 700 rules tried for every new element.
- Comparing computed styles of the whole page in 20 themes: did not finish in 10 minutes. Comparing the parsed rules one by one plus the matches of the opened selectors takes seconds and proves more.

## Watch out
- `X *`, `X ::selection` and `X ::-webkit-scrollbar` of a theme still concern every element.
- An entry of a list that ends in a pseudo element (`:is(.a, .b::after)`) never matches; browsers drop it without a message.
