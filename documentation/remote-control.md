# Remote Control

AuraGo Remote runs on Windows, Linux and macOS (amd64 and arm64). AgoDesk uses
the same device registry and enrollment tokens, with its own local permissions.
Enable Remote Control in Config, configure TLS, and download a personalized
client or generate a pairing token. Tokens expire after one hour and enroll
exactly one device. Approval of a pending device produces a fresh token; a used
token is never restored.

## Transport and upgrades

Both `/api/remote/ws` and `/api/agodesk/ws` require WSS. This also applies to
loopback and Tailscale. The classic client verifies the server certificate with
the operating system trust store; there is no insecure certificate option.
Install a private CA in that store when necessary.

TLS may terminate at an explicitly trusted reverse proxy. Configure AuraGo's
trusted proxy addresses and HTTPS proxy mode; forwarded headers from other
peers cannot grant a secure connection. Automatic downloads preserve the
public hostname and port. Manual URLs accept `wss://` or `https://` and retain
an explicit public port; the internal listener port is never appended.

Classic clients must announce security revision **1** and their capabilities
in their authenticated greeting. Missing or older revisions receive
`CLIENT_UPGRADE_REQUIRED` before enrollment or activation. The signed message
format remains version 2. Update in this order:

1. Provide and verify TLS.
2. Install updated clients and verify their service/configuration paths.
3. Activate the updated server with the revision requirement.

Existing device IDs and shared keys remain usable with an updated client.
To replace an installed WS endpoint, use `--install --supervisor wss://HOST/api/remote/ws`
without `--token`; this retains the existing device identity.
An explicit `--token` starts new enrollment in memory. Failure leaves the
previous identity file intact; success atomically saves the new identity.
Revocation and deletion close all transports, cancel pending work, and prevent
old sessions from affecting a replacement. Re-enrollment requires a fresh token.

## Installation and configuration

Run the downloaded executable with `--install`, or select installation in its
terminal menu. Windows and Linux system-service installation needs appropriate
administrator privileges. macOS installs a per-user LaunchAgent.

| Platform | Service | Protected default configuration |
| --- | --- | --- |
| Windows | SCM `AuraGoRemote` | `%ProgramData%\AuraGo\Remote\config.json` |
| Linux | systemd `aurago-remote` | `/var/lib/aurago-remote/config.json` |
| macOS | LaunchAgent `io.aurago.remote` | `~/Library/Application Support/AuraGo/Remote/config.json` |

Installers save configuration before starting the service. Service arguments
contain an absolute `--config` path, never tokens or shared keys. Existing
`~/.aurago-remote/config.json` configurations are read for migration and remain
available if migration fails. An explicit `--config PATH` selects another
protected configuration. Existing service identities are retained on reinstall.
Pending replacement enrollment keeps its target in `enrollment_url`; the
previous `supervisor_url`, device ID and key remain together until success.
On restart, the stored endpoint takes precedence over the original download's
embedded URL; explicit command-line options still override it.
Directories use mode 0700 and files 0600 on Unix; Windows grants access only to
the installing user, Administrators and SYSTEM. Do not place this configuration
in a shared or synchronized directory.

Use the platform service manager to stop/start/restart the installed client,
or `--uninstall` to stop and remove the service. Uninstallation retains identity
and device configuration. `--foreground --config PATH` runs without installing
a service; `--version` displays the build-injected version. A failed replacement
leaves the existing executable intact; after an installation error, check the
service status before retrying.

## Rights and device management

Config lists the last server-observed connection state, version, capabilities,
effective rights and settings acknowledgement. Use **Refresh** at any time;
the visible list refreshes every ten seconds without probing remote hosts.
**Manage device** exposes ReadOnly, allowed paths, revoke and delete.

Effective ReadOnly is the global setting **or** the device setting. Toggling the
global setting does not overwrite the individual setting. A classic device's
nonempty path list overrides the global list. An empty device path list inherits
the global list; if both lists are empty, file and shell access is denied.
AgoDesk retains its own local roots and approval policy and never inherits
classic-client paths.

Saving settings and confirming their application are separate states. Classic
clients ACK the exact configuration message on the current connection. Pending
settings block new work; a missing or failed ACK closes the connection after at
most ten seconds and appears as an error. Changed effective policies cancel active
classic commands by closing their transport before reconnecting with the new
policy. AgoDesk policy changes close its session; its state is labelled **server
enforced**, never falsely labelled as client-confirmed.
Saving names, tags or unchanged effective device rights preserves the connection,
active work and existing acknowledgement. Device preferences masked by global
restrictions are still saved for later use. AgoDesk path settings remain local.

## Execution and file limits

- A classic client admits at most four concurrent commands and responds with
  `CLIENT_BUSY` before starting additional execution goroutines.
- Cancellation and connection loss cancel execution and terminate shell process
  trees. Socket writes allow at most five seconds or the remaining command
  deadline, whichever is shorter. Timed-out mutations are not automatically
  replayed.
- Active command IDs remain protected from duplicate execution. The last 1,024
  completed IDs retain at most 32 MiB of results. `RESULT_EVICTED` means the
  command completed but its payload expired; the same ID will not run again
  while it remains in that window.
- Text output is capped at 1 MiB with a visible truncation marker and
  `truncated:true`. Binary file reads are never shortened. Unsupported
  operations return `UNSUPPORTED_CAPABILITY`; persistent shell sessions and
  desktop/browser commands require a capable AgoDesk client.
- File reads, writes, text/JSON/YAML/XML edits and recursive search use
  authorized `os.Root` handles. File limits apply to inputs, actual reads and
  final saved content. WebSocket frame limits account for JSON/base64 overhead.
- Edits are serialized per file, staged, synced and atomically published through
  the shared file replacement helper. Cancellation, permission loss and write
  failures preserve the original. Existing Unix mode/ownership, Linux POSIX ACLs,
  macOS ACLs and Windows DACLs are retained. ACL errors abort replacement; an
  inherited grant must not replace an existing restriction. Special files such
  as FIFOs are refused without blocking, including if swapped in during an open.
  Shell working-directory validation is not an OS sandbox;
  grant shell access only to devices intended for arbitrary commands.
- CPU, memory, disk and uptime come from gopsutil. `metrics_available` identifies
  measured values; unavailable metrics are JSON `null`, rather than zero.

## Install from Quick Connect

Quick Connect can install AuraGo Remote on an SSH device. Right-click the device
and choose **Install Remote Control…**. The dialog first checks the device over
SSH with its stored credentials and shows:

- **System**: operating system and architecture.
- **Rights**: what the SSH account may do on the device.
- **Installed**: whether AuraGo Remote is already present.
- **Server address**: the address the agent will use to connect.

Click **Install**, or **Update** when the agent is already installed. An update
keeps the device's existing Remote Control identity.

### Requirements

- Remote Control is enabled in Config (`remote_control.enabled`).
- AuraGo is reachable over HTTPS/WSS. This is the same rule as for the
  personalized download: with connection mode `auto`, TLS is required; otherwise
  set a manual or Tailscale `wss://` URL.
- The binary for the target is in `deploy/`, named `aurago-remote_<os>_<arch>`
  (`linux`, `darwin` or `windows`; `amd64` or `arm64`).
- The browser session is an administrator session. The routes are admin-only.

### What the install does

1. Uploads the matching binary, personalized with a one-time enrollment token
   that is valid for one hour.
2. Runs `aurago-remote --install` on the device.
3. Deletes the uploaded temporary file.
4. Waits up to 20 seconds for the device to connect to Remote Control.

| Platform | Installed as | Privileges |
| --- | --- | --- |
| Linux | systemd service `aurago-remote`, binary `/usr/local/bin/aurago-remote` | Root SSH user: direct. Other users: `sudo -n` if passwordless, otherwise sudo with the device's stored SSH password or a sudo password typed into the dialog. |
| macOS | LaunchAgent for the SSH user | None. No sudo is used. |
| Windows (OpenSSH) | Service `AuraGoRemote` | The SSH account must be an administrator. |

Passwords are sent to sudo only through stdin, never on a command line. A sudo
password typed into the dialog is used once and is not stored.

### Host keys

An unknown host key is shown with its fingerprint, and the dialog offers
**Trust and continue**. The key is stored in the same trust store as the Files
tab. A changed host key blocks the install until the entry in the AuraGo host's
known_hosts file is corrected.

### Errors

| Code | Meaning |
| --- | --- |
| `method_not_allowed` | The endpoint accepts `POST` only. |
| `missing_device_id` | The request has no `device_id`. |
| `device_not_found` | No device with that ID exists. |
| `invalid_body` | The request body is not valid JSON. |
| `remote_control_disabled` | Remote Control is off in Config. |
| `supervisor_not_wss` | AuraGo is not reachable over WSS for the agent. |
| `not_ssh_device` | The device is not an SSH device. |
| `ssh_secret_missing` | Neither a password nor a private key is stored for the device. |
| `ssh_username_missing` | No user name is stored for the device. |
| `ssh_host_missing` | No address is stored for the device. |
| `ssh_credential_unavailable` | The stored credential could not be read. |
| `ssh_key_unusable` | The stored private key has a passphrase or an unsupported format. |
| `ssh_interactive_login_required` | The server asks for more than the stored secret, for example a one-time code. Only the terminal can answer that. |
| `ssh_failed` | The SSH access of the device could not be resolved. |
| `unknown_host_key` | The host key is not trusted yet. |
| `host_key_changed` | The stored host key no longer matches. |
| `ssh_auth_failed` | The SSH login was rejected. |
| `ssh_unreachable` | The device could not be reached over SSH, or it does not offer SFTP. |
| `detect_failed` | The operating system could not be detected over SSH. |
| `unsupported_platform` | AuraGo Remote does not support this platform. |
| `binary_missing` | The binary for the target is not in `deploy/`. |
| `sudo_unavailable` | sudo is not available for the SSH account. |
| `sudo_password_required` | sudo needs a password that has not been supplied. |
| `sudo_password_wrong` | The supplied sudo password was rejected. |
| `windows_admin_required` | The Windows SSH account is not an administrator. |
| `install_in_progress` | An install for this device is already running. |
| `personalize_failed` | The server could not prepare the personalized binary. |
| `install_failed` | The installer on the device returned an error. |

Successful and failed installs are recorded in the audit log as
`desktop_remote_agent_installed` and `desktop_remote_agent_install_failed`.

If `remote_control.ssh_insecure_host_key` is on, the probe reports `insecure_host_key: true` and
the dialog shows a warning before you install, because the enrollment token and any password
then go to a host whose identity is not verified. The install is not blocked.

### API

- `POST /api/desktop/remote-agent/probe?device_id=ID`: runs the check.
- `POST /api/desktop/remote-agent/install?device_id=ID`: installs or updates.
  The optional body is `{"sudo_password": "..."}`.

### Limits

- Tested only against a simulated Linux SSH host.
- sudoers configurations with `requiretty` are not supported.
- On macOS, the LaunchAgent runs only while its user has a session.

## Verification boundaries

Local unit, transport, browser and cross-compilation checks do not establish
native service installation or acceptance on another machine. Validate install,
start, stop, restart and uninstall in isolated Windows, Linux and macOS systems.
The external AgoDesk application needs a separate end-to-end acceptance run.
No deployment is required to run these local checks.
