# Virtual Computers

## Purpose

Launch and inspect short-lived microVM computers through AuraGo.

## Ownership

- Files in `ui/js/desktop/apps/`: `virtual-computers*.js`. Styles in `ui/css/`: `desktop-app-virtual-computers.css`.
- Related guides: `internal/virtualcomputers/AGENTS.md`.

## Local Contracts

- The Virtual Computers bundle concatenates the view, controls and operations sources in that order. Keep the workspace, terminal and VNC dependencies ahead of the bundle in the module loader.
- The Virtual Computers terminal mounts xterm into `.vc-terminal-canvas`, a box without
  padding. The fit addon measures the border-box height of the terminal's direct parent
  while the terminal only receives its content box, so padding on that parent fits one row
  too many and clips the last console line. Keep the resize observer on that canvas: the
  console area can shrink while the session frame keeps its size.
- Virtual Computers setup timers render whole seconds below a minute. Only the
  `installed` result can announce completion. Keep the notification to the
  localized outcome. Render the bounded reason from `setup.last_message` in the
  banner for failed or unhealthy runs, including after reopening.
  Verify `TestVirtualComputersRunningSetupBannerBrowser` and
  `TestVirtualComputersRepairFailureStaysVisibleBrowser`.
- Virtual Computers reports a degraded shared status on every tab when workspace
  assignment or volume retention needs repair. With agent control enabled,
  explicit `workspace_ready=false` or
  `workspace_agent_upgrade_required=true` also degrades status and blocks agent
  jobs. Older status responses without those fields keep their prior behavior.
  Keep repair operator-initiated; confirm before a repair because it stops
  running computers. Block agent job starts while setup is running, failed, or
  required for workspace compatibility. The main toolbar, Workspace request
  picker and assignment/send execution paths use the shared job guard.
  A volume-retention-only repair keeps unrelated agent jobs and temporary volume
  operations available while explaining the unavailable permanent/locked options.
  Keep the repair guidance in all sixteen Desktop locales. Verify
  `TestVirtualComputersControlCenterTranslations` and
  `TestVirtualComputersRepairDegradesAndBlocksAffectedJobsBrowser`.
- Workspace refreshes retain the agent-request textarea node, focus and selection
  while rebuilding workspace choices, including an unavailable selected workspace.
- The New computer dialog shows the per-machine Network choice for both Python
  and Desktop templates. When the server reports Internet capability, default
  to Internet and allow Offline; otherwise explain why only Offline is available.
  Send the explicit selection on launch and keep labels in all 16 Desktop locales.
- Virtual Computers adds native application control only to desktop Agent Workspaces. Reuse Observe, Take control and activity UI; the check button reads the authenticated desktop status endpoint without launching apps. Keep per-workspace asynchronous diagnostics isolated and discard results after disposal. All labels/help use the 16 desktop/config locales. Domain ownership: `internal/virtualcomputers/AGENTS.md`.

### Texts and formats

- Virtual Computers duration and expiry-day labels use
  `desktop.virtual_computers_duration_*` and
  `desktop.virtual_computers_expiry_days`. Volume TTL options use
  `formatDuration` for 1/7/30 days. Do not hardcode `s`/`min`/`h`/`d`
  there. Leave `tx` as a key-only helper.
- Virtual Computers volume sizes use `desktop.bytes`, `desktop.kib`,
  `desktop.mib`, and `desktop.gib`. Do not hardcode `KB`/`MB`/`GB` there.

## Work Guidance

## Verification

- `go test ./ui/ -run TestDesktopVirtualComputersDurationI18n`

## Child DOX Index

None.
