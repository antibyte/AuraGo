# Chapter 40: SystemGuard — Guardian decisions and system scan

SystemGuard shows Guardian decisions, checks the local AuraGo runtime and can notify you of
changes. Its checks are passive. Full scans can request agent prioritisation. Monitoring
stores a local comparison record and never changes the settings it checks.

SystemGuard is not an internet scanner. It checks no vulnerability database, no known exploits
and no reachability from outside. What it sees is spelled out in this chapter — and so is what
it does not see.

## Opening it

SystemGuard is a permanent part of the Virtual Desktop and has no switch of its own. It is
available as soon as the Virtual Desktop runs (`virtual_desktop.enabled`).

| Step | What you do |
| --- | --- |
| 1 | Open the Virtual Desktop in the web interface. |
| 2 | Find **SystemGuard** in the start menu under **Development**. |
| 3 | Sign in as an administrator (see below), otherwise the server refuses the request. |
| 4 | Open the **System scan** tab and run a first scan with **Start system scan**. |

### Administrator access

SystemGuard is an administrator app. The server requires administrator rights for every request
to `/api/desktop/systemguard` — a signed-in browser session with administrator rights is
enough, an API token must carry the `desktop:admin` scope.

With web UI authentication disabled, SystemGuard stays reachable only in a purely local
installation: the request must then come over loopback and the server must not allow remote
ingress. From anywhere else the app answers with:

> Sign in as an administrator to open SystemGuard on this connection.

That applies even more when AuraGo runs behind a reverse proxy, with HTTPS, a Cloudflare tunnel
or Tailscale: without a sign-in, remote administration is blocked.

### Read-only mode

With **Read-only mode** active (`virtual_desktop.readonly`, web UI: **Config → Apps & workspaces → Virtual Desktop** → Read-only mode) SystemGuard stays readable. You see the report and the Guardian events, and
you can stop a running scan. Starting a new scan is then refused — the server answers with a
permission error.

### Working the tabs

Use **←** and **→** to move between tabs. **Home** and **End** jump to the first or last tab. The taskbar
preview shows only the app icon, never the contents of the report.

## The four tabs

| Tab | Content |
| --- | --- |
| **Overview** | The last scan with findings per severity, the check tally, scan scope and platform; the Guardian counters; the most important findings. |
| **Guardian events** | The Guardian event history, filterable by source and decision. |
| **System scan** | The full report of the last scan: checks, firewall, updates, findings and socket tables. |
| **Monitoring** | Enable automatic checks, review changes and manage accepted risks. |

### Monitoring

Choose **Enable monitoring** to start with a local reference. Monitoring runs on the server
when the window is closed and pauses in read-only mode. Checks include sensitive file access,
token privileges, missing expiry or 90 days of inactivity, TLS expiry within 30 days, Invasion
connections, Guardian failures and repeated admin login failures.

Settings changes and login alerts trigger a check. Every five minutes SystemGuard reviews
Guardian, logins, settings and tokens. It also checks ports and firewall every 30 minutes.
Only the first and daily full scans and manual full scans can use the model budget.
After an interrupted automatic full scan, SystemGuard waits 24 hours before another
automatic full scan. You can still start a manual scan.
New warnings and critical findings trigger a Desktop notification. Review **Open** alerts,
accept a risk for seven days or indefinitely, or reopen it. A complete check can mark a
finding resolved. Stopping monitoring keeps the local reference and history in
`systemguard.json` in the data directory. The detailed scan report remains in memory.

### Extended checks

- **Docker** shows short IDs for up to 64 active containers with privileged mode, direct socket access or sensitive host mounts. Inspect them in Docker Manager. Even a read-only socket mount can allow Engine requests.
- **Backups** are checked on each full scan. The server records attempts and complete response writes in `systemguard-backup.json`. Failed, unencrypted, incomplete or week-old exports trigger warnings. Earlier and external backups remain unknown. Test restoration separately.
- **Integrity** runs on manual scans and weekly from the first scheduled full scan. The executable pins the web manifest. Monitoring compares the executable, tools and skills against their first complete measurements. Updates may also trigger a change. Verify the cause before accepting it. The weekly summary shows open warnings, critical findings, accepted risks and recent resolutions.
- **Include Radar results** is optional even for manual scans. Enable Radar first. SystemGuard reads only the time and warning count from the last completed scan. Review individual findings in Radar. Data becomes stale after seven days. No network scan starts.

### The status bar

Below the tab list runs a slim status bar. It names the current phase and — while a scan runs —
the start time with the time elapsed so far:

| Message | Meaning |
| --- | --- |
| Loading... | The app is fetching its data. |
| Ready | No scan is running; the interface is ready. |
| Checking the system… | The checks on the machine are running. |
| The agent is reviewing the findings… | The findings are in, the agent prioritises them. |
| Stopping scan… | You stopped the scan, it is being terminated. |
| Completed | The scan finished. |
| Scan stopped | The scan was stopped. |
| Time limit reached | The scan exceeded its time limit. |

While a scan is running, the status bar also shows a progress bar without a fixed length — the
scan works through several checks one after another, there is no percentage. As soon as a model
is configured, the bar also names the model that performs the review.

If a load fails, **Retry** appears on the right and the bar turns red. The message **Could not
load this view.** points at a connection or server problem, not at a misbehaving app.

## The overview

### The last scan

The large card at the top shows the last completed scan:

- the time it finished,
- the number of findings, next to one chip each for **Critical**, **Warning** and **Information**
  — but only for the severities that actually occur in the report,
- the scan scope and the platform, for example “AuraGo host · ubuntu 22.04” or “AuraGo
  container · ubuntu 22.04”,
- the check tally as “x/y checks”: that is how many checks raised no objection,
- the **View all** link into the **System scan** tab.

If you have never scanned, the card instead shows the prompt “Run a system scan to see the
current security findings.” with a start button.

### The Guardian block

The card below summarises the local protection:

- **Local protection** with the state of the LLM Guardian: **On** when the Guardian is ready,
  **Off** when it is disabled in the configuration, and **Unverified** when it is enabled but not
  yet ready in the running server.
- Two counters: **Blocked** and **Quarantined**. They carry distinct tones so that blocked and
  withheld activity are never mistaken for one another.
- The **Fail-safe** behaviour (`llm_guardian.fail_safe`), shown when the Guardian is ready.
- The note “LLM Guardian counts for this server run”: these counters are volatile, a restart
  resets them.
- A notice when events could not be recorded: “n Guardian events could not be recorded.” Then the
  history has gaps — typical under heavy load.

If the counters are unavailable because the Guardian is not running, a dash takes their place.

### The most important findings

Below the two cards the overview lists up to three findings. The ones the agent prioritised
come first and carry the **Agent priority** chip. **View all** opens the full list in the scan
tab.

## Guardian events

The second tab shows the event history: every decision the Guardian made during this server run
and could record.

### Filtering

Above the list sit two select fields and one button:

| Control | Effect |
| --- | --- |
| **Source** | Shows only events of one specific channel or tool. |
| **Decision** | **All**, **Blocked** or **Quarantined**. |
| **Reset filters** | Clears both filters. The button is only active when a filter is set at all. |

All known sources are available for selection:

A2A, AuraGo, AgentMail, AuraGo Desktop, Discord, E-Mail, IMAP, IMAP Watcher, EasyDrag,
Heartbeat, MeshCore, Missions, MQTT, Rocket.Chat, SIP, Live Speech, Telegram, Telnyx SMS, Web,
Web Chat, Webhook, WhatsApp.

At the bottom, **Previous page** and **Next page** page through the list, with the range next
to them, for example “1–30 / 128”. A page holds 30 events. While loading, the list first shows
placeholder rows that are then replaced by the real entries.

### Reading an event

Each entry is a card with four parts:

1. **Decision and source** — a **Blocked** or **Quarantined** chip and the name of the source.
   Blocked and quarantined events carry distinct colours.
2. **Timestamp** — the exact time of the decision.
3. **Stage** — where the decision was taken, plus the tool and the name of the operation as
   code, if present.
4. **Reason** — the fixed reason, optionally followed by the rule code.

### The stages

| Stage | When it happens |
| --- | --- |
| Incoming message | An incoming message from a channel. |
| Tool call | The agent wanted to call a tool. |
| Tool output | The reply of a tool contained suspicious content. |
| External content | Content read from an external source. |
| Clarification | A question back to you. |

### The reasons

| Reason | Meaning |
| --- | --- |
| Security inspection was incomplete. | The inspection did not cover everything. |
| Security inspection was unavailable. | The inspection did not run or broke down. |
| Security inspection found suspicious content. | The content looked like an attack. |
| Spending policy blocked the inspection. | The inspection ran into a budget or time limit. |
| Security inspection timed out. | The inspection exceeded its time limit. |
| Credential handling triggered the block. | A secret or token was involved. |
| A risky code execution pattern triggered the block. | A pattern for remote code execution was involved. |
| Guardian policy blocked the action. | A hard-wired rule matched. |

### What an event does not contain

A Guardian event deliberately carries metadata only. Message contents, tool arguments, user
identifiers, destinations and the model's reasoning text are not part of it. What you read is
the decision and its technical justification — not what the agent wanted to say.

### History and counters

The history begins with the first decision the server recorded; there are no entries before
that. It lives in the server's audit log and stays available there after a restart. The counters
in the overview, by contrast, cover only the current server run.

## The system scan

### Starting and stopping

**Start system scan** starts a run. While the run is going, the same button reads **Stop scan**
and a spinner shows that work is in progress. Stopping ends the scan without destroying the
report you already have.

The run is bounded on the server side: a scan lasts at most 100 seconds, the subsequent review
by the agent at most 40 seconds. If a limit is exceeded, the run ends with **Time limit
reached**.

### What is checked

| Check | What the server reads |
| --- | --- |
| Local TCP and UDP sockets | Which sockets the machine or the container binds. |
| Firewall | Which firewall profiles are active and how they treat inbound traffic. |
| Configuration file permissions | Who may read or change `config.yaml`. |
| Vault file permissions | Who may access the encrypted `data/vault.bin`. |
| System updates | What the system's local update cache holds. |
| AuraGo configuration | The security check of the AuraGo configuration. |
| Docker port mappings and access | Published ports, privileges and sensitive mounts from the local Docker connection. |
| Backups and integrity | Export receipt, UI manifest and local comparison data. |
| Radar | The last completed scan when enabled. |

### The checks

Every check ends in one of four states:

| State | Meaning |
| --- | --- |
| Checked | The check ran through and found nothing. |
| Finding | The check found a problem. |
| Partially checked | Only part of the evidence was available. |
| Unverified | The source was not available — usually missing permissions or a missing utility. |

The overview reports the same tally as “x/y checks”; only “Checked” counts as passed.

### Firewall and updates

The firewall card names, per profile, the profile name, its state and the default rule for
inbound traffic — “Default inbound action is block” or “Default inbound action is allow”. The
update card names the number of pending updates, the source of the evidence (“Windows Update
cache” or “Local APT index”) and the timestamp of that evidence.

### The findings

Every finding carries a severity, a rule code, a title and a text. For the technical findings the
interface supplies the title and the text from its own translation; the findings from the
configuration check bring title and text from the server, where they are in English.

Examples of fixed technical rule codes

| Code | Meaning |
| --- | --- |
| `listener_scope_drift` | The listener scope differs from the configuration. |
| `firewall_disabled` | The firewall is disabled. |
| `config_permissions` | The permissions of the configuration file are too broad. |
| `vault_permissions` | The permissions of the vault file are too broad. |
| `updates_pending` | The local cache holds pending updates. |
| `docker_wide_binding` | A Docker port is published on all interfaces. |

The configuration check adds the hints from AuraGo's own security check — for example
“Authentication disabled”, “No HTTPS configured” or “Two-factor authentication not enabled”.
Their codes are the same ones the web UI uses in the security overview.

### The filters in the report

Two filters work on the report that has already been loaded, not on the server:

- **Findings by severity** — a button group **All**, **Critical**, **Warning**, **Information**
  with the respective counts. Buttons without matches are hidden by the interface.
- **Sockets by address, port or service** — a search field labelled “Filter by port, address or
  service”. It matches address, port, protocol, binding, process, PID and container target
  port. Next to the field you see “Showing x of y”.

Both filters sit outside the re-rendered regions. That way the filter value and the focus survive
while the interface keeps loading in the background.

### The socket tables

The table “Local TCP and UDP sockets” has five columns:

| Column | Content |
| --- | --- |
| Bind address | The address the socket is bound to. |
| Port | The port; for Docker mappings as “port → container port”. |
| Protocol | TCP or UDP. |
| Binding | **Loopback**, **Specific interface** or **All interfaces**. |
| Process or service | The process name and the PID, as far as they could be determined. |

A second table shows available Docker port mappings. If the scan finds
no local ports, the table says “No local ports found.” If nothing matches the filter, the row
reads “Nothing matches this filter.”

### How long the report stays

The last completed report stays in the server's memory and remains there until the server
restarts. A cancelled scan takes nothing away from it: the previous state stays visible, and the
status in the head of the report records the cancellation.

## The four runtime environments

What the scan can prove depends on where AuraGo runs:

| Environment | Evidence the scan sees |
| --- | --- |
| Windows | Local sockets, active Windows Firewall profiles, file access rules and pending updates from the local Windows Update cache. |
| Linux | Sockets of the local network namespace, readable nftables input policies, file modes and pending updates from an existing APT index. |
| macOS | Visible local sockets, the application firewall state and POSIX file modes. |
| Docker | Checks inside the container itself and the port mappings of the already configured local Docker connection. |

SystemGuard only uses a local Unix socket, a named pipe or the
socket proxy from the compose setup. A remote Docker target lies outside the scan scope and
yields no mappings.

## The limits of the evidence

You should know these points before you judge any report:

- **Internet reachability remains unverified.** A bound port shows where a service listens — not
  whether it can be reached from outside. The interface points this out with every report.
- **There is no vulnerability coverage.** The scan compares nothing against a vulnerability
  database and assesses no known weaknesses of the running software. A clean report means “no
  issue in these checks”, not “secure”.
- **Firewall evidence depends on permissions.** On Linux the scan reads nftables; whoever may not
  read it gets “Unverified”.
- **On macOS the coverage counts as partial without root rights.** Process names are then
  missing in part, and the check stands on “Partially checked”. The binding type stays visible.
- **Version and update data are local evidence.** They come from the Windows Update cache or an
  existing APT index and are not a fresh update check.
- **The report is volatile.** It lives in memory and is gone after a restart of the AuraGo
  instance.

## The agent's assessment

If the scan found findings, the server has the configured agent assess them afterwards. That
assessment is a prioritisation, not a second check:

- The agent receives nothing but the report's IDs, the rule codes and the severities. No file
  contents, no paths, no process lists, no credentials.
- It selects up to three IDs that should be looked at first and returns only that list.
- The call runs within the existing model budget under the label `systemguard`. If the budget is
  exhausted the assessment is skipped — the report remains fully usable.
- Without findings there is no assessment.

The result appears as one line in the head of the report, for example “Agent review ·
Completed”. The possible states are **Completed**, **Unavailable**, **Budget limit reached**,
**Time limit reached** and **Review failed**. If the review fails or is unavailable, the
technical findings stay completely usable — they simply stand there without a priority mark.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| “Sign in as an administrator to open SystemGuard on this connection.” | The session has no administrator rights, or the request comes from a remote machine while web UI authentication is off. Sign in, or open SystemGuard locally in the browser. |
| “Could not load this view.” with **Retry** | The server was unreachable or refused the request. Try again; if it persists, check the server state. |
| The start button is greyed out | The desktop runs in read-only mode, or a running scan is being stopped. |
| The status bar stays on “Checking the system…” | The scan is still working. Wait, or end it with **Stop scan**. |
| Dashes instead of the Guardian counters in the overview | The LLM Guardian is not ready or is switched off. Without a Guardian there are also no Guardian events in the history. |
| “n Guardian events could not be recorded.” | The history has gaps. Under load the server could not accept every event into its queue. |
| A check shows “Unverified” | The source of the evidence was not available: missing permissions, a missing utility or an unreachable Docker socket. |
| The report is empty after a restart | Reports only live in memory. Run one more scan after the restart. |
| The firewall row is missing | No firewall was readable on this platform. The check then shows “Unverified”. |

## See also

- [Chapter 14](14-security.md) — LLM Guardian, vault, agent filesystem and jail: where SystemGuard
  touches the existing boundaries
- [Chapter 4](04-webui.md) — the Virtual Desktop and the app overview
- [Chapter 7](07-configuration.md) — configuring your AuraGo installation
- [Chapter 8](08-integrations.md) — the Docker connection and its ports
- [Chapter 21](21-api-reference.md) — the desktop API and its permissions
- [SystemGuard (deep dive)](../../systemguard.md) — technical background on checks, limits and the
  agent assessment
- [Desktop API (deep dive)](../../desktop-api.md) — permissions, read-only mode and invocation
  lifetime
- [LLM Guardian (deep dive)](../../guardian_llm_system.md) — the decision logic of the Guardian

---

**Previous Chapter:** [Chapter 39: Forma Studio](./39-forma-studio.md)
**Next Chapter:** [Chapter 41: Beyond](./41-beyond.md)
