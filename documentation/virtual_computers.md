# Virtual Computers and Boring Computers

AuraGo manages the complete [Boring Computers](https://github.com/michaelshimeles/boring-computers) deployment for the Virtual Computers integration. Users do not need to clone the upstream repository, install Node.js, create systemd services, expose ports, or maintain SSH tunnels themselves.

## Automatic provisioning

Set both options in the Virtual Computers configuration:

```yaml
virtual_computers:
  enabled: true
  auto_setup: true
```

AuraGo then provisions the reviewed upstream revision automatically at server startup. Enabling or changing the integration through the configuration UI triggers the same idempotent setup through hot reload. A generation-aware reconciler prevents overlapping installations, cancels a superseded attempt, and continues with the newest configuration. Failed background attempts wait five minutes before retrying. Disabling the integration cancels pending setup, closes its management tunnel, and removes the drawer's cached state.

### Machine and control-plane settings

Beyond `enabled` and `auto_setup`, these keys control machine launches and the boringd control plane. The values below are the defaults AuraGo applies when the section is absent.

```yaml
virtual_computers:
  provider: boring_computers
  default_template: python
  default_ttl_seconds: 600
  max_ttl_seconds: 900
  max_running_machines: 3
  allow_publish: false
  control_plane:
    mode: ssh_host
    host: ""
    ssh_port: 22
    credential_id: ""
    install_dir: /opt/boring-computers
    boringd_url: http://127.0.0.1:18082
```

- `provider` selects the control-plane implementation; AuraGo ships `boring_computers`.
- `default_template` is the launch template used when a request omits one. The default is `python`; `desktop` selects the desktop image.
- `default_ttl_seconds` (default 600) is the TTL used when a launch omits `ttl_seconds`. An explicit TTL above `max_ttl_seconds` is rejected with `ttl_too_long` (400).
- `max_ttl_seconds` (default 900) is the longest TTL a machine may request. boringd caps TTLs at 900 seconds in any case.
- `max_running_machines` (default 3) is AuraGo's local capacity hint. Install / Repair writes it into boringd's global and per-address machine limit and derives the create rate from it.
- `allow_publish` enables publishing a machine as a template. Without it the publish operation is refused with `publish_disabled`; with it, Install / Repair raises boringd's template limit to 10.
- `control_plane.mode` is `ssh_host` (default) or `local_host`. `control_plane.host` is the remote Linux/KVM host, `control_plane.ssh_port` defaults to 22, `control_plane.credential_id` names the AuraGo credential used for SSH setup, `control_plane.install_dir` defaults to `/opt/boring-computers`, and `control_plane.boringd_url` is AuraGo's own boringd URL (default `http://127.0.0.1:18082`).

When Agent Workspaces and auto-setup are enabled, startup also checks the verified install marker and running workspace protocol and asset fingerprint. A healthy `boringd` with stale workspace assets schedules the full Install/Repair path under the existing retry and sudo-credential gates; a compatible installation is left running.

Structured guest file writes and appends stay rooted in `/workspace`, including
when a final or parent symlink changes during the operation. This protection is
part of the guest fingerprint: apply Install/Repair and start a new VM to use it;
an already running VM keeps its previous guest binary.

Install and Repair manage two components as one deployment:

- `boringd`, the private control plane on `127.0.0.1:18082`
- the Boring Computers management application on `127.0.0.1:18081`

Managed installs set `BORING_DESKTOP_POOL=0` so machines start on demand. This
avoids unused desktop guests and repeated background boot attempts. Install /
Repair applies the setting to existing hosts. Stopping the daemon removes empty
child cgroups with depth-first `rmdir`; virtual controller files make
`find -empty` unsuitable for cgroup cleanup.

The managed `boringd` service requires `boring-net.service` to finish before it
starts, including after a host reboot. This prepares the `boring0` bridge,
DHCP/DNS, NAT and guest firewall. Install / Repair stops boringd, restarts the
network service even if it was already active, and starts boringd only after
network setup succeeds. If a VM reports `cold boot: tap bridge` with
`boring0` / `Device does not exist`, update AuraGo and run **Install / Repair**
on the configured KVM host, then retry the VM. Repair restarts the VM daemon;
save work in running guests first.

The installer verifies the pinned upstream source, applies AuraGo's reviewed base-path overlay, performs a locked npm build, and writes a revision marker used during startup reconciliation. Every run creates a unique immutable release and switches the `current` link atomically only after a successful build. The `boring-web.service` systemd unit runs with filesystem and privilege hardening. If activation fails, the distinct previous web release is restored. AuraGo installs Node.js privately below the configured Boring Computers install directory and does not replace the host's global `node`, `npm`, or `npx` commands.

The same repair installs AuraGo's reviewed workspace extension. It applies only when the upstream revision and source-file hashes match, builds the embedded static `aurago-workspace-agent`, and injects it into the Python and Desktop root filesystems. It checks the running boringd protocol and asset fingerprint before booting both templates to verify `aurago.workspace.v1`. Before reuse and after every rebuild it rejects symlinked, non-root-owned, group/world-writable, architecture-mismatched, or invalid ELF/ext4 runtime assets. A combined fingerprint covers the upstream commit, patch series, guest sources, and protocol. Enabling Agent Workspaces requires a recorded verification and a compatible running boringd.

### Desktop applications

The desktop image includes XTerm, Openbox settings (`obconf`), the PCManFM file manager, Mousepad text editor and screenshot support. Openbox has a session D-Bus for graphical application settings. Its Applications menu starts terminal programs with the installed `x-terminal-emulator`; Super+E opens `/workspace` in the file manager.

The browser menu and HTTP(S) links reuse AuraGo's managed visible Chromium. Opening the browser again focuses it or restarts it after its window was closed. This keeps manual browsing and Agent Workspace actions in the same browser session.

When AuraGo updates the VM assets, run **Install / Repair** in Virtual Computers settings and create a new desktop computer to use the new image. Save any needed files from existing machines before replacing them.

## Agent Workspaces

Agent Workspaces keep all reasoning in the AuraGo main agent. AuraGo opens an ephemeral Firecracker VM and controls a root shell, `/workspace` files, PTY jobs, and the visible Chromium in that same VM through a vsock-only guest service. VNC observes exactly that Chromium. The guest never receives the boringd bearer token or an LLM API key.

Shell and PTY commands run through `/bin/sh -c` without login profiles. Use POSIX
shell syntax; the Alpine Python image does not include Bash.

No separate Virtual Computers LLM provider is required. When no legacy `agent_provider` is configured, use the normal AuraGo agent chat; it inherits AuraGo's standard chat provider and operates the VM through `virtual_workspace` and `virtual_browser`.

```yaml
virtual_computers:
  allow_internet: true
  agent_control:
    enabled: false
    native_apps_enabled: false
    default_template: desktop
    max_active_workspaces: 2
    idle_ttl_seconds: 600
    max_workspace_seconds: 7200
    max_job_seconds: 3600
    max_job_output_mb: 4
    jobs_per_workspace: 2
    browser_sessions_per_workspace: 1
    network:
      default_profile: internet_lan
      allowed_private_cidrs: []
    credentials:
      enabled: true
      grant_ttl_seconds: 900
```

An empty LAN list permits public internet only. Entries must be IPv4 RFC1918 CIDRs. Per-VM tap rules bind each guest to its assigned source IP, stay fail-closed while policies change, and always block the KVM host, AuraGo interface addresses, the bridge, metadata, benchmarking and CGNAT ranges, loopback, and other guests before applying the LAN allowlist. `virtual_computers.allow_internet` remains the parent gate.

The native `virtual_workspace` tool owns lifecycle, shell/PTY jobs, paginated output, `/workspace` file transfer, checkpoints, and credential-grant requests. `virtual_browser` owns tabs, navigation, compact DOM/accessibility inspection, reference/selector actions, visual coordinate fallbacks, screenshots, uploads, and downloads. Workspace ownership comes from AuraGo's trusted chat/mission dispatch context, never model arguments. Co-agents cannot use either tool.

Only `workspace_v2` volumes may be attached. They persist `/workspace` and exclude `/root`, `/run`, browser profiles, history, and credential material. The browser profile is under `/run/aurago/chromium`. On close of a launched workspace, AuraGo stops guest jobs and Chromium, revokes grants, destroys the VM, and retains only a checkpoint explicitly requested by the user. Closing a computer that was assigned to the agent releases it instead and keeps the VM; see [Assign a running computer to the agent](#assign-a-running-computer-to-the-agent).

Legacy `/root` volumes are never attached to Agent Workspaces or migrated automatically. An administrator can start a two-step import with `POST /api/virtual-computers/legacy-volume-imports`, supplying `source_volume_id` and one to 32 relative `/root` paths. AuraGo boots a ten-minute migration VM, rejects traversal, links, special files, common credential locations/material, more than 50,000 files, or more than 512 MiB, and returns only a metadata preview. A separate authenticated `POST /api/virtual-computers/legacy-volume-imports/{id}/confirm` rechecks the content digest, copies the approved selection into `/workspace`, and creates a new `workspace_v2` volume. `DELETE` on the preview cancels it. Preview expiry or AuraGo shutdown destroys the migration VM.

Credential metadata becomes visible to the agent only when the credential has `allow_virtual_computers`. A grant remains pending until an authenticated administrator approves it in the Agent Workspaces UI. Shell grants bind to one queued job and enter only that process environment; revocation or expiry cancels the job. Browser grants bind to one exact HTTP(S) origin and one fill action. Secret values never appear in tool output, workspace events, audit records, or checkpoints.

The administrative API is rooted at `/api/virtual-computers/workspaces`, with job, browser-session, credential-grant, checkpoint, control, and event-WebSocket subresources. Human takeover cancels and drains structured browser/native input for two minutes or until control is explicitly returned to the agent. Startup reconciliation keeps a job only when the same guest instance confirms it; missing machines, changed instance nonces, and unconfirmed jobs become explicit lost/interrupted records.

### Assign a running computer to the agent

A computer started in the Machines section can be handed to the agent with **Assign to agent**, or with `POST /api/virtual-computers/machines/{id}/assign-agent`. AuraGo creates an Agent Workspace of origin `adopted` for that machine. The assignment does not start, copy, or replace the VM. `GET /api/virtual-computers/workspaces` reports the origin of each workspace.

- **Access.** The request needs administrator scope (`desktop:admin`); a token with only write scope gets 403. It also needs `virtual_computers.readonly=false` and `virtual_computers.agent_control.enabled=true`. The machine must not be stopped, stopping, exited, expired, failed, errored, or destroyed; those states return `machine_not_running`.
- **Guest handshake.** Before anything is recorded, AuraGo checks that the guest runs the current AuraGo workspace agent. If it does not, for example because the VM was started from an older image, the request fails with `workspace_agent_upgrade_required` and this message: run Install / Repair, then start a new computer. The existing VM is neither changed nor destroyed.
- **Control plane not repaired yet.** If the host's boringd still runs an older build than this AuraGo (the workspace protocol or asset fingerprint does not match), the request fails with `control_plane_repair_required` (503) and this message: AuraGo was updated, but Install / Repair has not finished on the virtual computer host yet; run Install / Repair, then start a new computer. The existing VM is untouched.
- **Install / Repair running.** While an Install / Repair run (manual or automatic) is active, the request returns `setup_in_progress` (409) before anything else happens: wait until it has finished, then start a new computer.
- **Reuse and conflicts.** If the machine is already assigned and ready, the existing workspace is returned with `reused: true`. If it belongs to another active workspace, the request returns `machine_owned_by_workspace`.
- **Limits.** Assigned workspaces count toward `max_active_workspaces`. When the limit is reached, the request returns `workspace_limit_reached`; close or release another workspace first.
- **Capabilities.** The workspace uses the machine's template (`desktop` or `python`) and the `machine` network profile. Shell, file, browser, and credential-grant actions work as for any workspace. Native desktop control (`virtual_computer_ui`) is available on an assigned desktop workspace when `agent_control.native_apps_enabled` is set.
- **Release.** **Release** (the same action as closing a workspace, `DELETE /api/virtual-computers/workspaces/{id}`) returns `"released": true` for assigned workspaces. AuraGo cancels queued and running jobs, revokes the workspace's credential grants, closes its browser-session records, and marks the workspace closed. The release does not send `workspace.close` to the guest, so the guest's Chromium, its browser profile, and the user's desktop session are not stopped or reset. The VM is never destroyed, and the machine stays in the Machines list for direct use.
- **Release that cannot stop input.** If the agent's desktop input cannot be confirmed stopped, the release returns `desktop_control_unconfirmed` (409). The workspace stays active with the reason recorded, and the VM is untouched. Retry the release once the guest display responds.
- **Lease and expiry.** The workspace uses the normal idle lease (`agent_control.idle_ttl_seconds`), but it cannot outlive the machine. Its hard expiry is the machine's expiry, and persistent machines have none. Extending the machine moves that expiry. Agent activity never extends the machine itself. When the lease ends, the workspace is released automatically. If the machine is really gone, the workspace is marked lost; a temporary error while checking the machine does not mark it lost.
- **Destroy guard.** While the workspace owns the machine, the Machines section cannot destroy it (see [Machines, screenshots, and files](#machines-screenshots-and-files)).

In the app, the Machines detail offers **Assign to agent**, Rename, Extend, Save to volume, Upload, and Download. The Agent Workspaces picker has a **Running computers** group, which lists machines that have no workspace yet. Adopted workspace cards show **Assigned VM** and **Release**.

### Workspace and import error codes

The workspace, credential-grant, checkpoint, control, and legacy-import endpoints answer with `{"status": "error", "error": "<code>", "message": "..."}`. Stable codes:

- `workspace_manager_unavailable` (503): the workspace manager is not available.
- `workspace_agent_upgrade_required` (503): the guest runs an older workspace agent; run Install / Repair and start a new computer.
- `control_plane_repair_required` (503): the host's boringd is older than this AuraGo.
- `workspace_limit_reached` (409): `agent_control.max_active_workspaces` is reached.
- `job_limit_reached` (409): `agent_control.jobs_per_workspace` is reached.
- `browser_session_limit_reached` (409): `agent_control.browser_sessions_per_workspace` is reached.
- `browser_human_control` (409): the user holds the control lease, so agent input is paused.
- `legacy_import_in_progress` (409): a legacy import is already being confirmed.
- `legacy_import_changed` (409): the legacy files changed after the preview; scan and approve again.
- `legacy_volume_required` (400): the source volume is not a `legacy_root` volume.
- `legacy_volume_unavailable` (400): the legacy volume is not available in the active store.
- `invalid_legacy_paths` (400): the request did not select between 1 and 32 legacy paths.
- `legacy_import_too_large` (400): the selection exceeds the 50 000 file or 512 MiB safety limit.
- `invalid_control_owner` (400): the control owner is neither `agent` nor `human`.
- `workspace_timeout` (504): the workspace operation exceeded the request deadline.

## Browser access

Desktop micro-VMs open the guest agent's visible Chromium session automatically
on display `:0`. Structured browser actions reuse that same instance; Python
micro-VMs do not start a browser. If upgrading from an image without this
autostart, run Virtual Computers setup/repair to rebuild the desktop image and
then start a new desktop VM. Already running VMs retain their existing image.

Python snapshots include the workspace VSock device and wait for the agent's
listener before reporting `BORING_READY`. Restores and forks rebind the socket
to the new machine. After updating from older snapshots, run setup/repair to
rebuild them; a host binary update alone cannot add the device to an old snapshot.

When Virtual Computers is enabled, its management application is available directly at:

```text
/boring-computers/
```

The Chat integrations drawer omits Boring Computers. Its webhost API status changes from `starting` to `running` after a bounded, passive management health probe succeeds; opening the drawer or status page never initiates an SSH connection. AuraGo requires the normal authenticated session or a method-appropriate Desktop bearer token before proxying the management application. Read-scoped tokens can browse, while mutating requests require write scope. `virtual_computers.readonly=true` blocks mutations at the AuraGo proxy boundary as well as in native tools.

Both HTTP and WebSocket traffic stay on the AuraGo origin. The browser never receives `BORING_TOKEN`, the private boringd URL, or an authorization header for boringd. The management application injects the token only in its server-side proxy.

## Local and SSH-host modes

In `local_host` mode, AuraGo installs and probes both services on the same supported Linux/KVM host. If installation needs authenticated sudo, store the password on the Virtual Computers configuration page. AuraGo reuses the central `sudo_password` Vault secret, including a value previously stored through `/sudopwd` or the Secrets page. Saving it automatically retries an enabled local auto-setup, even after a failed-attempt cooldown, and supersedes an in-flight attempt so the new credential is used. The password is never written to `config.yaml`, command arguments, setup logs, or API responses. Root and passwordless-sudo hosts do not need a stored password. A stored password only validates a sudo timestamp and setup then runs with `sudo -n`, so the host needs sudo timestamp caching (`timestamp_timeout` ≠ 0) or a NOPASSWD rule for the AuraGo user.

The `sudo_password` secret is shared with `execute_sudo`, package management, and other privileged host features. Virtual Computers therefore does not offer a delete action for it. Manage removal centrally on the Secrets page, where the system-wide effect is explicit.

In `ssh_host` mode, AuraGo installs both services on the selected remote Linux/KVM host. It maintains separate loopback SSH tunnels for boringd and the management application, reuses healthy tunnels, replaces them when the SSH target changes, and closes partially established tunnels after failed health checks.

Do not publish ports `18081` or `18082`. Remote browser access should expose the authenticated AuraGo server, for example through the existing Tailscale integration.

## Status and troubleshooting

`GET /api/virtual-computers/setup/status` retains the existing `control_plane` configuration object and adds:

- `control_plane_status`: configured and healthy state for boringd
- `management`: configured and healthy state for the Boring Computers web application
- `sudo_password_stored`: safe boolean indicating whether the central Vault secret is available; the value itself is never returned

`capabilities` stays a map of booleans and includes `volume_retention`. Numeric limits are returned in `limits`: `max_ttl_seconds`, `default_ttl_seconds`, `volume_max_ttl_seconds`, `volume_quota_mb`, and `max_forks`.

`setup` describes the current or most recent Install / Repair run: `{"running": bool, "action": "install"|"repair"|"auto"|"", "started_at": RFC3339|"", "finished_at": RFC3339|"", "last_state": "installed"|"unhealthy"|"failed"|"", "last_message": string}`. The state is kept in memory and resets when AuraGo restarts. With agent control enabled, a live capability response from healthy boringd sets `repair_required` when its workspace protocol or asset fingerprint is incompatible. The same probe feeds workspace readiness. During setup, `repair_required` is false.

Install / Repair continues in the background if the browser disconnects. Builds normally take 10 to 25 minutes and time out after 90 minutes. A completed request returns `installed` after successful verification or `unhealthy` with the verification result. A second request during a run returns `setup_in_progress` (409). Running virtual computers stop when boringd restarts. The Desktop displays the elapsed time during setup, then shows a short notification. The banner holds the reason for a failed or unhealthy run. A pending repair offers **Run Install / Repair**.

The passive status request never submits the stored password to sudo. When passwordless sudo is unavailable but a Vault credential exists, `has_sudo_or_root` remains `null` until the explicit Preflight action validates the credential.

If `/boring-computers/` returns `503`:

1. Open Virtual Computers settings and run the status check.
2. Confirm that the selected local or SSH host supports Linux, systemd, KVM, and the configured credentials.
3. Run Repair. This safely re-runs the pinned, idempotent deployment for both components.
4. Check AuraGo's structured server log for the detailed setup or tunnel error. Browser responses intentionally contain only a safe summary.

Never solve a `503` by opening either loopback port, copying the Vault token into browser configuration, or setting `PUBLIC_BORING_URL` to the private control plane.

### Setup and management endpoints

The Virtual Computers settings page and the Desktop app use these endpoints:

- `GET /api/virtual-computers/setup/status` — setup, capability, and limit snapshot (read scope).
- `POST /api/virtual-computers/setup/preflight` — checks the host, the stored credential, and the prerequisites before an installation (admin scope).
- `POST /api/virtual-computers/setup/install` — runs the pinned Install / Repair deployment (admin scope).
- `POST /api/virtual-computers/setup/repair` — the same handler as `setup/install`, kept so callers can name the intent (admin scope).
- `POST /api/virtual-computers/storage/test` — authenticated read-only bucket probe using the saved runtime configuration (admin scope).
- `GET /api/virtual-computers/status` — live boringd status (read scope).
- `GET /api/virtual-computers/templates` — template list read from boringd (read scope).

A second Install / Repair request during a run answers `setup_in_progress` (409). The status endpoint stays readable throughout the run and reports the run in its `setup` object.

## Machines, screenshots, and files

AuraGo follows the pinned boringd API contract. Desktop screenshots are read as bounded `image/png` data and exposed as `{mime_type,data_base64}`. The UI offers screenshots only for machines reporting `display=true`; a direct request for a headless machine returns `capability_unavailable`. Uploads accept a filename, send only its safe basename, and report the actual `/root/<filename>` destination. File operations on a disconnected machine return `machine_not_connected`.

Publishing requires a template name. Forking uses `count`; command execution accepts one complete command string rather than a separate argument array. Persistent machines may return an empty expiry timestamp, which AuraGo treats as no expiry.

- **Names.** A machine can be launched with a `name` of at most 64 characters without control characters. boringd ignores names, so AuraGo stores the label in its own ledger and returns it as `label`. `PATCH /api/virtual-computers/machines/{id}` with `{"name": "..."}` renames a machine; an empty name clears the label. Labels of machines that boringd no longer lists are removed when the machine list is refreshed. Machine entries also show `volume_id`, `workspace_id`, and `workspace_origin` when they apply.
- **Launch rules.** `persistent: true` requires `virtual_computers.allow_persistent`; otherwise the request returns `persistent_disabled` (403). An explicit `ttl_seconds` above `max_ttl_seconds` returns `ttl_too_long` (400); an omitted TTL is capped silently. A `volume_id` must be known to AuraGo (import it first, otherwise `volume_not_found`) and must be `available` (otherwise `volume_unavailable`). Its format comes from AuraGo's record, not from the request. An unknown template returns `invalid_template` when boringd's template list can be read.
- **Destroy guard.** `DELETE` returns `machine_owned_by_workspace` (409, with `workspace_id` and `origin`) while an active workspace owns the machine. Unavailable ownership data returns `storage_unavailable` (503) before any upstream deletion. Release or close the workspace first, as described in [Assign a running computer to the agent](#assign-a-running-computer-to-the-agent).
- **Extend.** `ttl_seconds` must be between 1 and `max_ttl_seconds`; an omitted value uses the default. Malformed JSON returns 400. Extending a machine that an assigned workspace owns also moves that workspace's expiry.
- **Downloads.** Downloads are always attachments: `Content-Type: application/octet-stream`, `Content-Disposition: attachment` with a sanitized file name (the base name, limited to letters, digits, `.`, `_`, and `-`), and `X-Content-Type-Options: nosniff`. Guest files are never rendered inline.
- **Forks.** `count` must stay within `virtual_computers.max_forks`. When that setting is omitted or set to 0, the limit is 3 per operation.

### Machine and volume error codes

The machine, volume, template, and status endpoints answer with `{"status": "error", "code": "<code>", "error": "..."}`. Besides the launch, destroy, and volume codes described above, these codes are stable:

- `internet_disabled` (403): `virtual_computers.allow_internet` is off.
- `invalid_name` (400): the name is longer than 64 characters or contains control characters.
- `invalid_argument` (400): the request is malformed, for example a negative `ttl_seconds`.
- `machine_busy` (409): boringd reports the machine as busy.
- `not_found` (404): the requested object does not exist upstream.
- `rate_limited` (429): boringd answered with HTTP 429.
- `upstream_error` (502): any other boringd failure.

The native `virtual_computers` tool reports the same policy gates with its own codes:

- `readonly`: `virtual_computers.readonly=true` blocks the operation. The workspace API maps it to HTTP 403, and mutating HTTP requests are rejected with 403 as well.
- `volumes_disabled`: `virtual_computers.allow_volumes` is off.
- `publish_disabled`: `virtual_computers.allow_publish` is off.
- `agent_tasks_disabled`: `virtual_computers.allow_agent_tasks` is off.

## Live VNC in Virtual Computers

The Virtual Computers app opens maximized and is organized as a control center with separate **Machines**, **Agent Workspaces**, and capability-dependent **Volumes** sections. A prominent **Start agent task** action opens Agent Workspaces, where the request is sent directly to the normal AuraGo Agent Chat with workspace context; no separate boringd LLM provider is involved. The Machines section keeps selection, status, and a live one-second expiry countdown in a compact list while actions and machine details stay together in the workspace. The selected machine shows the same countdown alongside its absolute expiration time; persistent machines remain labeled as unlimited. Templates are loaded from boringd for the new-computer dialog; if that request fails, the app clearly labels its built-in `python` and `desktop` fallback choices.

The **New computer** dialog has a Network choice for both `python` (without desktop) and `desktop` templates. When **Allow internet** is enabled in Virtual Computers Settings, new manual computers default to Internet; choose Offline to isolate one. When the setting is off, only Offline is available, and the server rejects direct API requests for internet-enabled launches. The choice takes effect at boot, so an existing offline computer must be replaced with a new internet-enabled one. If an internet-enabled computer still cannot connect, run **Install / Repair** and check boringd's host networking; the setup must propagate `BORING_NET=1`.

Display-capable machines expose **Live VNC** in the machine workspace. The session provides controls for fitting the remote desktop, 1:1 display, view-only mode, Ctrl+Alt+Del, reconnecting, disconnecting, an app-internal **Fit VNC to window** focus mode, and browser fullscreen. Focus mode hides the control-center header, tabs, and machine list so the VNC toolbar and display use the complete content area below the normal desktop window title bar. It does not change the position, dimensions, or maximized state of the outer desktop window. Use **Split view** to return to the normal control center. Browser fullscreen remains a separate action and includes both the remote display and its toolbar; pressing Esc exits fullscreen without disconnecting the VNC session.

An app window keeps at most one visible VNC or terminal session. Focus mode survives VNC reconnects and normal data refreshes. Disconnecting, selecting another machine or section, destroying the active machine, or closing the app exits focus mode and disconnects the session where applicable. Normal data refreshes preserve a visible session while its machine still exists, retains the required display capability, and remains writable. Tasks, volumes, and screenshots remain available outside the live session. Separate Virtual Computers windows may each maintain their own independent session.

Live VNC is an interactive desktop channel and therefore requires Desktop write permission. `virtual_computers.readonly=true` disables the Live VNC action and the server rejects direct VNC WebSocket requests with HTTP 403 before opening an upstream connection. Screenshots remain available with read permission. Headless machines never offer VNC.

The browser connects only to AuraGo's existing same-origin `/api/virtual-computers/machines/{id}/vnc` WebSocket endpoint. boringd tokens, private upstream URLs, and authorization headers stay on the server and are never included in browser URLs or UI output. If a VNC server requests browser-side credentials, AuraGo shows a localized authentication error and safely disconnects instead of prompting for a password.

## Headless terminal in Virtual Computers

Machines reporting `display=false` expose **Open terminal** instead of screenshot and VNC actions. This is the interactive shell for headless virtual computers. It uses boringd's existing same-origin `/api/virtual-computers/machines/{id}/tty` WebSocket channel, so no SSH address, username, host-key prompt, or browser-side credential is required. The boringd token and private upstream address remain server-side.

The terminal uses the embedded xterm.js client with scrollback, responsive fitting, keyboard focus, reconnect and disconnect controls, and `Ctrl+Shift+C` or `⌘C` for copying a selection. Input is sent as UTF-8 binary WebSocket frames and binary output is written directly to xterm.js. The TTY protocol does not receive Quick Connect resize, host-key, credential, or JSON control messages.

TTY access is an interactive write channel. It requires Desktop write or admin access, and `virtual_computers.readonly=true` returns HTTP 403 before AuraGo dials boringd. The `allow_agent_tasks` switch applies only to the separate `agent` and `shell-agent` channels and does not disable a headless terminal. Selecting another machine or section, returning to the overview, opening VNC, requesting a screenshot, deleting the active machine, or closing the app disposes the WebSocket, xterm instance, resize observer, subscriptions, and timers. A normal refresh keeps the terminal connected while the same machine still exists with `display=false` and write access remains available.

## Legacy persistent agent tasks

`run_shell_task`, `run_desktop_task`, and `agent_provider` are compatibility features for boringd's own LLM agent. The normal Virtual Computers UI no longer renders or starts these jobs; existing integrations can still use their native-tool and REST APIs. New automation should use Agent Workspaces. Legacy shell and desktop agent tasks use boringd's authenticated WebSocket channels with a URL-encoded `goal`. Starting a task returns its ID immediately. AuraGo stores task state and ordered `say`, `action`, `preview`, `done`, and `error` events in `virtual_computers.db`. At restart, unfinished tasks become `interrupted` and are not retried. Canceling closes the task context without rolling back already executed actions. Native-tool output wraps event text as untrusted external data.

Agent jobs require an API-key-based provider using Anthropic's native `https://api.anthropic.com` endpoint because the pinned boringd agent channels use Anthropic directly and cannot receive a custom base URL. Configure that provider through AuraGo's normal provider system, enable agent jobs in Virtual Computers, select the provider, save, and run **Install / Repair**. AuraGo resolves the selected provider server-side and writes its Vault key as `BORING_ANTHROPIC_KEY` only while agent jobs are enabled. Disabling agent jobs prevents the key from being supplied to boringd. Anthropic-compatible gateways, OpenRouter, and OAuth providers are not offered because they cannot authenticate these pinned agent channels. The selected provider ID is stored in `config.yaml`; the key remains Vault-only and is never returned to the browser. Existing installations with a legacy Virtual Computers Anthropic Vault key continue to work until a provider is selected. Failed asynchronous jobs are retained in task history and written to AuraGo's structured log without their instruction text.

```yaml
virtual_computers:
  allow_agent_tasks: true
  agent_provider: "anthropic-main"
```

If no configured Anthropic provider is selected, AuraGo rejects a new task before contacting boringd and directs the user back to Virtual Computers settings instead of leaving an asynchronously failed job as the only feedback.

The REST API provides `GET|POST /api/virtual-computers/tasks` and `GET|DELETE /api/virtual-computers/tasks/{id}`. Read-only mode keeps task history readable but blocks starting and canceling tasks.

## Volume storage

boringd intentionally has no global volume discovery endpoint. AuraGo keeps a local ledger of known unguessable volume IDs, verifies them with `GET /v1/volumes/{id}`, removes confirmed missing entries, and marks temporarily unreachable entries stale. Volumes marked `previous_store` after a storage switch without migration are never auto-deleted on JSON 404. `GET /api/virtual-computers/volumes/{id}` imports a known ID and keeps AuraGo's local name, format, and availability. Creation takes a retention (a TTL, or permanent), save attaches a machine snapshot to a selected volume, and launch accepts at most one `volume_id`. Refreshes keep local names and formats. The volume list shows `attached_to` for active workspaces and running machines that use a volume.

### Retention, permanent volumes, locks, and quota

- **Retention.** A non-permanent volume expires after its TTL. If `ttl_seconds` is omitted, the TTL is one day (86400 seconds), capped at the maximum. A TTL above `virtual_computers.storage.volume_max_ttl_days` is rejected with `volume_ttl_too_long` (400) instead of being shortened silently.
- **Permanent.** A permanent volume does not expire, and boringd's garbage collection skips it. Creating one with `persistent: true` ignores `ttl_seconds`. An existing `available` volume can be made permanent with `PATCH /api/virtual-computers/volumes/{id}`. Ending permanence without a new TTL gives the volume the default one-day retention, capped at the maximum.
- **Lock.** A locked volume cannot be deleted. AuraGo refuses the request with `volume_locked` (409). An upstream `423` is reported the same way. Garbage collection also skips locked volumes. The agent has no tool to lock, unlock, or rename a volume; these changes are made in the Virtual Computers app or through the API.
- **Rename.** The name is an AuraGo label, at most 64 characters with no control characters. Renaming does not need the retention capability.
- **Delete guard.** `DELETE` returns `volume_in_use` (409, with `attached_to`) while an active workspace (not closed, failed, or lost) references the volume, or while a machine that boringd still lists was launched or saved with it. Machines that boringd no longer lists do not block deletion. If boringd's machine list cannot be read, every recorded machine counts as attached, so deletion fails closed. If the ledger is unavailable, `DELETE` returns `storage_unavailable` (503) without contacting boringd. The legacy agent tool `delete_volume` applies the same in-use rule, and it also refuses locked volumes before it contacts boringd.
- **Retention capability.** Permanent volumes, locks, and retention changes need the upstream retention patch (0009), which Install / Repair applies. `GET /api/virtual-computers/setup/status` reports the result as `capabilities.volume_retention`. Without it, these operations return `volume_retention_requires_repair` (409) with the message to run Install / Repair. Temporary volumes and renames still work.
- **Limits.** `virtual_computers.storage.volume_max_ttl_days` (default 30, range 1–365) sets the longest non-permanent retention. `virtual_computers.storage.volume_quota_mb` (default 2048, range 64–65536) sets the per-volume snapshot limit. Install / Repair writes both into boringd's environment as `BORING_VOLUME_TTL_MAX` (days × 86400) and `BORING_VOLUME_QUOTA_MB`. Saving the settings alone does not change the running boringd. Run **Install / Repair** after changing either value.
- **Quota.** With the retention patch, a save whose data exceeds the volume quota returns `volume_quota_exceeded` (413) and keeps the previous snapshot. Increase `volume_quota_mb`, run Install / Repair, and save again.
- **Checkpoints.** A workspace checkpoint without an explicit TTL uses `volume_max_ttl_days`. Agent checkpoints are never permanent or locked. An agent checkpoint or legacy `save_machine` into a locked volume is refused with `volume_locked`. A TTL above the maximum is clamped to it for agent checkpoints and for the agent's `create_volume`, which does not fail. The HTTP checkpoint endpoint `POST /api/virtual-computers/workspaces/{id}/checkpoint` instead rejects a TTL above the maximum with `volume_ttl_too_long` (400). It accepts `name`, `persistent`, `volume_id`, and `ttl_seconds`, and a user-initiated checkpoint or save may write into a locked volume.
- **Upstream views.** When boringd's volume response omits `persistent` or `locked`, AuraGo keeps the locally known values instead of resetting them. Explicit `false` values from boringd are applied.

### Managed Garage (default)

New setups default to `storage.mode: managed_garage`. AuraGo installs a pinned multi-arch Garage **v2.3.0** Docker sidecar (`dxflrs/garage:v2.3.0@sha256:866bd13ed2038ba7e7190e840482bc27234c4afaf77be8cfa439ae088c1e4690`, about 27–29 MB per platform) on the **same** `local_host` or `ssh_host` as boringd — not in the general AuraGo Compose stack.

- Data path: `${control_plane.install_dir}/data/sidecars/garage/{config,meta,data,snapshots}`
- Only S3 is published on `127.0.0.1:3900`. RPC/Admin/Web ports are not host-published.
- Docker must already be available on the control-plane host; AuraGo does not install Docker. Missing Docker is a storage warning and does not block core boringd install.
- Single-node Garage is for local availability, not multi-node redundancy. Keep host backups of the sidecar data directory.
- Access key, secret key, and 32-byte RPC secret are auto-generated into Vault keys `virtual_computers_garage_*` and never shown in the UI or written to `config.yaml`.
- Disabling volumes, switching to external S3, or stopping Garage stops the container but retains data and source objects.
- Garage failure degrades storage only; boringd and the management app still install/repair.
- The agent Docker tool cannot list, inspect, exec, or mount the managed Garage container/path.

```yaml
virtual_computers:
  allow_volumes: true
  storage:
    mode: managed_garage
```

### External S3

```yaml
virtual_computers:
  allow_volumes: true
  storage:
    mode: external_s3
    endpoint: minio.local:9000
    bucket: boring-volumes
    region: ""
    use_ssl: true
```

Store external S3 access/secret keys through the Virtual Computers Vault fields (`virtual_computers_s3_*`). AuraGo writes the corresponding `BORING_S3_*` environment values during managed setup and never serializes credentials into `config.yaml`. The Storage Test uses the **saved** runtime configuration only, performs an authenticated read-only bucket HEAD, and for managed Garage on `ssh_host` opens a short-lived local SSH forward to remote `127.0.0.1:3900`.

The installer writes `BORING_S3_SSL` using boringd's required `1`/`0` contract. If boringd cannot initialize S3 at startup, it deliberately does not register its volume routes; AuraGo reports this as unavailable storage with instructions to verify storage settings and run **Install / Repair** instead of exposing the upstream `404 page not found` response.

### Storage identity and switch

A storage identity includes mode, endpoint/bucket/region/SSL, and for managed Garage also control-plane mode, host, and install directory. Changing identity is a storage switch. Source objects are never deleted automatically when switching.

When available ledger volumes still bind the previous store, config save returns **HTTP 409** (`storage_switch_required`) unless a single-use token is presented:

1. `POST /api/virtual-computers/storage/switch/preview` — reports whether a token is required.
2. `POST /api/virtual-computers/storage/switch/authorize` with `confirm_without_migration: true` plus the proposed target fields (`mode`, external S3 coordinates and/or control-plane coordinates). An optional `target_hash` must match those fields. The response issues a short-lived token bound to the computed target identity and session.
3. Save config with header `X-AuraGo-Storage-Switch-Token: <token>`.

Authorized switch-without-migration marks volumes `previous_store` (kept visible, not auto-deleted on JSON 404) and stops managed Garage when leaving that mode. Automated object-copy migration is not implemented yet; copy data externally before switching if you need it on the new store.

## Optional native application control

Enable **Control native applications** under Agent Control only after Install /
Repair succeeds and a new desktop Agent Workspace has been created. The separate
`virtual_computers.agent_control.native_apps_enabled` switch defaults to false.
Use **Check control** on a workspace to read disabled, ready, repair required
or session unreachable, plus the guest version and capabilities. This diagnostic
does not launch or change applications. The authenticated endpoint is
`GET /api/virtual-computers/workspaces/{id}/desktop/status`.

The main agent uses `virtual_computer_ui` for applications, windows and native
dialogs; `virtual_browser` retains web navigation and its credential grants. Both
operate on VNC display `:0` and share the existing control lease. Take control,
disabling or closing a workspace blocks new input and waits for active input to
stop. If cancellation cannot be confirmed, the operation reports failure and
input stays blocked only in that workspace; other workspaces remain usable.
Restore connectivity and retry the control change or save the configuration again.
If held keyboard/mouse input cannot be released, restore the guest display and
retry, or close and recreate the workspace. After
returning control the agent must obtain fresh observations.

The Debian 13 desktop image includes AT-SPI 2.52 or later. Openbox, GUI apps and
the guest service share one D-Bus session. Image construction installs the
size/SHA-256-pinned agent-desktop v1.3.1 binaries for amd64 or arm64; no runtime
npm, downloads, extra MCP service or separate LLM is needed. A candidate image
boots without network and must pass the real Mousepad accessibility/input test
before replacing the desktop image. A failed candidate leaves the old desktop
image in place. Existing VMs always retain their original image.

Accessibility is preferred. Screenshot fallback uses the existing VM capture and
private, bounded image handles consumed by `analyze_image`. Captures expire after
30 seconds; input, takeover or changed window geometry/resolution invalidates
them. No public media URL is created. Without a compatible private-image Vision
route or budget, semantic control remains available; inaccessible controls need
user intervention. Accessibility quality varies by application. Unknown action
outcomes are never automatically retried.

Guest references and helper state live under `/run/aurago/native-desktop`; host
captures live privately under the configured data directory and are deleted
after expiry, invalidation or shutdown. Startup also removes orphaned capture
files left by an interrupted process. They are excluded from `/workspace` checkpoints.
Activity stores operation/outcome only. Window content and image analysis are
untrusted input. Native control is limited to the owning main-agent chat/mission.
Python workspaces, co-agents and A2A peers are excluded. A computer assigned to
the agent is treated like a launched desktop workspace: it may use native control
when it is a desktop computer with the native capability.
