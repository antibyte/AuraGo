---
title: "Each desktop app has its own small guide, the shared guide only holds common rules"
author: Andreas
date: 2026-12-31
branch: claude/optimistic-dijkstra-68f9da
cost: { minutes: 1, tokens: 148472 }
id: l-e8e1add0
scope: repo
status: active
src: agent
touches:
  - ui/js/desktop/apps/AGENTS.md
  - AGENTS.md
---

## Decided

Every desktop app has its own small guide in a folder named after its app id, even when its scripts are flat files beside that folder. The shared guide holds only rules that several apps use, plus the index. Before, a change to any one app made the agent read 890 KB.

The app id is the one name that is the same in the loader, the registration and the start menu. The window shell and the File Manager have guides where their own code lies.

## Tried and ruled out

- Moving the flat scripts into app folders too: it changes product code, the loader and many tests, and saves no reading.
- Folders named after the script prefix: several prefixes differ from the app id, and one script serves up to three apps.

## Watch out

- Text about one app in the shared guide makes it grow back to its old size.
- Git ignores new guide files. Add them with force, or the index names a guide that exists on one machine only.

In the code: `ui/js/desktop/apps/AGENTS.md` ("Which guides to read", Child DOX Index), `ui/js/desktop/apps/<app id>/AGENTS.md`, `ui/js/desktop/core/AGENTS.md`, `ui/js/desktop/file-manager/AGENTS.md`.
