---
title: "Text typed in the last second needs a second store, and two workspaces must not share the browser's cache"
author: Andreas
date: 2026-12-25
branch: code-studio-dream
id: l-a82317ef
scope: repo
status: active
src: agent
---

## Decided

- What the browser database has not confirmed when a page is left also goes into localStorage. The next page that looks for unsaved text moves it into the database.
- Requests of Code Studio go past the browser's cache. Two workspaces use the same address and differ in one header only.
- When another workspace is chosen while the last one is still connecting or opening, the last choice counts. It was ignored without a word before.

In the code: `leaveDrafts()` and `takeLeftDrafts()` in `drafts.js`, `cache: 'no-store'` in `api.js`, `workspaceTurn` in `workspace.js`, all in `ui/js/desktop/apps/code-studio/`.

## Tried and ruled out

- Trusting `transaction.commit()` right before the page goes: on a busy computer Chrome dropped the transaction in 1 of 47 reloads, although it was sent 16 ms before the end of the page.

## Watch out

- Without `no-store`, Chrome lets a second GET with the same address wait for the first one, whatever its headers say. A slow SSH computer then holds up the files of the container.
- These faults only show on a loaded machine. Run a test that failed once many times at the same time before calling it shaky.
