---
title: "In Code Studio one event says that files on disk are newer, and what Aura writes is read once"
author: Andreas
date: 2026-12-25
branch: csd-P1
id: l-c7ed0bfb
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio/file-watch.js
  - ui/js/desktop/apps/code-studio/document-files.js
  - ui/js/desktop/apps/code-studio/aura-session.js
  - ui/js/desktop/apps/code-studio/aura-context.js
  - ui/js/desktop/apps/code-studio/diff-gutter.js
---

## Decided

- Only `file-watch.js` listens to the server for changed files. It collects 150 ms and sends one event `files-changed` to every window on
  the workspace. A write of Aura's tool arrives twice (in her own answer and as an event of the desktop); without the collecting every
  open file was read twice.
- After a command, an undo of a turn or an uncertain answer nobody knows which files changed. The event then has no `paths`, and every
  listener treats that as "many" instead of reading each file.
- The text of an open file with credentials stays in the page. The server drops it as well, and from the path it still knows that it has
  to tell Aura that something is missing. For a key inside of an ordinary file it cannot tell once the page has left the text out.

## Tried and ruled out

- A second listener in the comparison for `files-changed`: it already follows `git-status`, which every change on disk starts, and would
  read twice.

## Watch out

- The event `code_studio_checkpoint` comes at the end of the stream of a turn. Stopping aborts the request, so it does not arrive then.
- `ai_failed` (502) and `ai_timeout` (504) come from the language model. They say nothing about the connection of an SSH workspace.
- A comparison mounts only the editor extensions named in `diff-view.js`. Its side with the new text keeps marks, but the signs beside the
  lines come from `lineCell()` in `diff-gutter.js`, not from `editor-gutter.js`.
