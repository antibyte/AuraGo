# Launchpad

## Purpose

Quick-access launcher for local and remote web links. Its code is part of `quickconnect-launchpad-chat.js`.

## Ownership

- Files in `ui/js/desktop/apps/`: `quickconnect-launchpad-chat.js`. Styles in `ui/css/`: `desktop-app-launchpad.css`.
- Related guides: `internal/launchpad/AGENTS.md`.
- Quick Connect and Software Store share `quickconnect-launchpad-chat.js`.

## Local Contracts

- Launchpad loads the full link list and applies category
  and text filters together; distinguish a truly empty collection from no
  matches, and let the reset control clear both filters and return focus to
  search. Keep both states and reset text translated in all 16 locales. Verify
  `TestDesktopLaunchpadEmptyStateBrowser` and
  `TestDesktopLaunchpadEmptyStateLocaleCoverage`.

## Work Guidance

## Verification

## Child DOX Index

None.
