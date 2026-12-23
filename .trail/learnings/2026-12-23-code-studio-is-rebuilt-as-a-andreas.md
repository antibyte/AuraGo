---
title: Code Studio is rebuilt as a full IDE in five stages after an approved draft
author: Andreas
date: 2026-12-23
branch: code-studio-dream
id: l-bfa84083
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/code-studio.js
  - ui/js/desktop/apps/code-studio/layout-model.js
  - ui/js/desktop/apps/code-studio/layout.js
  - ui/css/code-studio.css
  - deploy/docker/Dockerfile.code-studio
---

## Decided
- Code Studio follows a clickable draft the user approved: one header instead of three, navigation left, Aura and preview right, terminal, tests and ports at the bottom, and the arrangements Code, Debug and Review. In the code: `LAYOUTS` in `ui/js/desktop/apps/code-studio/layout-model.js`.
- Colours and accent come from the desktop theme, because the studio must look native in every theme. Do not give it a palette of its own.
- All five stages are wanted: surface, editor and Git, AI in the editor, run with tests and ports, debugger. The user asked for an IDE with every important function.
- The container image is built locally; publishing it needs the user's explicit yes, because that was part of the agreed scope. In the code: `deploy/docker/Dockerfile.code-studio`.

## Tried and ruled out
- Offered and not chosen: a denser variant without space between the regions, a bolder look of its own, and stopping after the surface or after the AI stage. The user gave no reasons, so ask before changing direction.

## Watch out
- Front end and server part have to land together, because the new surface calls routes the old server does not have.
