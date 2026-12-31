# SystemGuard

## Purpose

Review Guardian decisions and passively check the AuraGo runtime for security risks.

## Ownership

- Files in `ui/js/desktop/apps/`: `systemguard.js`. Styles in `ui/css/`: `desktop-app-systemguard.css`.
- Related guides: `internal/systemguard/AGENTS.md`.

## Local Contracts

- `systemguard.js` mounts the overview, paginated Guardian decisions and check-level scan report. Use the existing Desktop admin HTTP session. The action follows live read-only policy and scan state. Stop remains available during read-only. Cancel polling and requests when the window closes.
- The header tabs are a real tablist (`role`/`aria-selected`, roving tabindex, ArrowLeft/Right/Home/End). The slim status bar names the live phase with start time and elapsed time (or the idle ready/outcome state plus review model), shows an indeterminate progress bar while a scan runs and a Retry action on load errors. Overview leads with the last scan (finding count by severity, check tally, scope/platform), the Guardian counters with distinct block/quarantine tones, and the top prioritized findings. Guardian loading shows skeleton rows; filters reset through **Reset filters**.
- The scan view groups checks, firewall, updates and findings. Findings filter by severity and sockets by text, both client-side over the already delivered report; those controls live outside the re-rendered regions so filter value and focus survive polling. Socket tables use the translated Port header, binding dots and mono/tabular figures. Styling paints from the `--vd-mat-*` materials and the `--ds-color-*-fg` status tokens (no hard-coded chip colours).
- Render evidence as text. Use the systemguard locale in all sixteen languages and preserve the existing configuration hint text. Taskbar previews show the app icon rather than report contents. Verify `TestDesktopSystemGuardBrowser` and namespace parity.
- The fourth tab controls opt-in server monitoring and groups open, accepted and resolved alerts. Use the stable alert ID for seven-day or indefinite acceptance and reopening. Keep changes disabled on read-only. Closing the window only stops UI requests. Verify the controls and compact layout with `TestDesktopSystemGuardBrowser`.
- Show the dated weekly summary under Monitoring. Radar summary consent is separate from background monitoring and available for manual scans. Allow withdrawal when Radar is disabled. Preserve the limits of backup and file evidence in the report.

## Work Guidance

## Verification

## Child DOX Index

None.
