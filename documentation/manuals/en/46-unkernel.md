# Chapter 46: Unkernel — Linux in the browser

Linux (unkernel) is an app on the Virtual Desktop in which a real Linux runs in your browser. The
kernel is translated to WebAssembly from upstream, and a distribution with a desktop of its own
sits on top of it. AuraGo serves the page and its files and carries the internet connections of
the Linux onwards — but only to public addresses. The Linux itself computes in your browser, not
on the AuraGo server.

You need no Docker container, no provider and no account for this. The app is enabled out of the
box and hangs on no danger-zone switch. The catch is the browser: WebAssembly stack switching
(JSPI) has to be there, and in the window the Linux runs with one CPU, because the Virtual
Desktop is not cross-origin isolated as the top-level document.

As long as the page is open, the AuraGo agent can work in this Linux: run commands, read and
write files. You see every request in the Linux itself and can switch the agent off there at any
time.

Two things are not part of this delivery and are therefore not described here: the guest preview
(a browser window for a web server in the guest) and the directions in which the Linux can reach
the agent or the AuraGo chat. Both are covered in the section
[“Limits and known restrictions”](#limits-and-known-restrictions).

## Opening and starting

| Step | What you do |
| --- | --- |
| 1 | Open the Virtual Desktop in the web interface. |
| 2 | In the start menu under **Development** you find **Linux (unkernel)**. |
| 3 | The Linux starts by itself and boots into the distribution of your choice. |

The app appears only when two switches are on: `unkernel.enabled` and
`virtual_desktop.enabled`. If `unkernel.enabled` is off, the app disappears from the desktop and
`/unkernel/` answers with 403.

### The window

Above the Linux runs a slim bar with a text and a button:

| Element | German | English |
| --- | --- | --- |
| Notice | “Ein Linux, das in diesem Browser läuft, hier mit einer CPU. Sein Internet geht über AuraGo.” | “A Linux that runs in this browser, here on one CPU. Its internet goes through AuraGo.” |
| Button | **In eigenem Tab öffnen** | **Open in own tab** |
| Button title | “Beendet das Linux in diesem Fenster und startet es in einem eigenen Tab mit mehreren CPUs.” | “Ends the Linux in this window and starts it in a tab of its own, with several CPUs.” |

In the window the Linux runs with **one** CPU in a Web Worker. The worker keeps the desktop
smooth while the guest system computes. The notice in the bar changes when the network must not
run:

| State | Notice (German) |
| --- | --- |
| Network allowed | “… Sein Internet geht über AuraGo.” |
| `unkernel.network.enabled` off | “… Sein Internet ist in der AuraGo-Konfiguration ausgeschaltet.” |
| AuraGo login off, connection not local | “… Solange der AuraGo-Login aus ist, funktioniert sein Internet nur in einem Browser auf dem AuraGo-Rechner.” |

### Window or own tab

**Open in own tab** ends the Linux in the window and starts it in a tab of its own. The tab is a
top-level document of its own, therefore cross-origin isolated — several CPUs are available there
and the guest uses the SMP kernel. The window then says:

> **The Linux runs in its own tab**
> It has several CPUs there. Close that tab before you start the Linux here again.

There is also the button **Start here again**. It starts the Linux in the window — but only if
the tab is really closed.

Two cases matter:

- **The browser blocks the new tab.** Then the Linux starts in the window again, and the window
  tells you why: “The browser blocked the new tab, so the Linux starts here again. Allow
  pop-ups for this site to use the tab.” The page needs pop-up permission for the tab.
- **The data disk is busy.** The data disk of the guest can only run in one place. If the Linux
  already runs in another tab of the same browser, the window says: “The Linux already runs in
  another tab of this browser. Its data disk works in one place only: close that tab, then open
  this window again.”

### The checks before the start

Before the Linux starts, AuraGo checks four things. Every check can prevent the start or
restrict it:

| Check | What happens if it does not fit |
| --- | --- |
| **WebAssembly stack switching (JSPI)** | The window shows: “This browser cannot run the Linux. It lacks WebAssembly stack switching (JSPI). Use Chrome or Edge 137 or newer, or Safari 27 or newer.” The button for the separate tab stays disabled. Safari 27 is enough, Chrome and Edge 137 or newer; according to the development plan, Firefox only supports JSPI in the Nightly version behind a flag. |
| **Secure context** (HTTPS or `localhost`) | Only over HTTPS or `localhost` is the tab cross-origin isolated. Over plain HTTP on the LAN there is neither a service worker nor OPFS nor isolation — the tab stays at one CPU, the window still runs. |
| **Data disk** | If the disk already runs elsewhere, the Linux still runs, but the notice about the tab and about starting again appears. |
| **Network gate** | AuraGo asks `/api/unkernel/status` beforehand. If the network must not run for this browser, the Linux starts without a network device and the bar names the reason. When it moves into its own tab, the gate is checked again. |

## The distributions

The Linux boots from an image that AuraGo serves as a file. Two images are in the delivery:

| Distribution | Version | Image | Size | What for |
| --- | --- | --- | --- | --- |
| **Debian** | 13 (trixie), image `debian-13.7` | `debian.erofs` | around 74 MiB | The default. Brings the graphical desktop with Wayland and X11 applications, games and the GL and Vulkan support of the guest. |
| **Alpine** | 3.24, image `alpine-3.24.4` | `alpine.erofs` | around 4 MiB | Smaller and quicker to start. No graphical desktop, but `apk` instead of `apt`. |

Debian is the default, and the choice sits in the settings of the Linux page itself (Options,
field **Distro**). Besides the two images you can choose **None (base shell)** there — that is the
BusyBox shell of the boot system without any distribution.

Two details are provable from the source and matter in daily use: the Alpine image brings no
graphical desktop, and the graphics of the guest — Mesa with the virgl driver and the Vulkan
translator — are only there with Debian. The guest checks this at boot and refuses the GL or
Vulkan output with a notice when you chose Alpine and ask for graphics at the same time.

You change the distribution by restarting the Linux. The image is not loaded completely then, but
only in the parts the guest actually touches.

## The data disk

The Linux has a persistent disk of its own — and it does not sit on the AuraGo server, but in
your browser:

- It lives in **OPFS** where the browser offers it, otherwise in **IndexedDB**.
- It belongs to this browser and to this AuraGo address. If you clear the site data of your
  AuraGo address, it is gone — together with the rest of AuraGo's browser data.
- It counts against the storage quota of AuraGo's origin.
- **Only one page per browser may use it.** The page keeps a web lock for this
  (`kwdisk:kwdata-v1`); a second page reports “the disk is busy”.
- **If you close the window or the tab, the Linux is gone at once** — like pulling the plug. Run
  `sync` in the terminal first if you do not want to lose anything.
- The page's own settings live in `localStorage` keys with the prefix `kw.`. AuraGo
  deliberately does not serve the reset page of upstream (`reset.html`), because it would also
  clear AuraGo's service worker and storage. The **Reset** button of the page affects only the
  data disk: “Start /data again from an empty file system”.

## The network through AuraGo

The guest system has no network interface of its own. Its TCP connections go as a WebSocket to
`/api/unkernel/wisp` (the Wisp protocol, version 1). AuraGo resolves the names and builds the
connection itself. The DNS answers the guest sees are placeholders from the range 198.18.0.0/15 —
the real name travels in the CONNECT packet.

### What is allowed and what is not

| Destination | Allowed? |
| --- | --- |
| Public internet addresses | yes |
| Loopback (127.0.0.0/8, ::1) | no. Only with the development environment variable `AURAGO_SSRF_ALLOW_LOOPBACK` is loopback allowed; that is a test and development switch. |
| Link-local (169.254.0.0/16, fe80::/10) | no |
| Cloud metadata (169.254.169.254, fd00:ec2::254) | no, not even with allowed LAN destinations |
| CGNAT (100.64.0.0/10) | no |
| Multicast (224.0.0.0/4) | no |
| Every address of the AuraGo host itself | no |
| Port 25 (mail) | no |
| LAN addresses (10/8, 172.16/12, 192.168/16, fc00::/7) | only with `unkernel.network.allow_lan` **and** a matching entry in `unkernel.network.allowed_hosts` |

A blocked destination appears to the guest as a refused or reset connection. AuraGo logs this
only at debug level, with host and port.

The check is stricter than a list: AuraGo resolves every name itself and checks **every**
received address before it calls any of them. A single blocked answer blocks the whole name —
so that no hostname can be redirected to a private address afterwards.

For allowed LAN destinations two forms of entry apply: a CIDR network (`192.168.1.0/24`) or
`host:port` (`192.168.1.10:8080`). With `host:port` the port has to match the destination, and
the name must match either the name from the CONNECT or the IP address. Entries that are neither
the one nor the other are ignored.

### UDP and packet handling

Wisp v1 carries only TCP. A UDP connection is redirected by the server and goes nowhere; DNS in
the guest runs through the page. If an application needs UDP, it goes nowhere — that is a
property of the protocol, not a misconfiguration.

### The limits of the tunnel

| Limit | Value |
| --- | --- |
| Connections per sign-in | 4 |
| Connections in all | 16 |
| Streams per connection | 128 |
| Pending guest data per connection | 16 MiB |
| Time to establish the connection | 10 seconds |
| A stream without progress | 60 seconds, then it is closed |
| An idle stream | 30 minutes, then it is closed |

The four connections per sign-in are enough for the guest, the index prefetch of `apk` and
running downloads. The gate checks AuraGo every two seconds: if you switch the network off, open
connections close at the next check. If you narrow the LAN permission, the affected streams are
closed, allowed ones stay connected.

### Downloads from the guest's app store

The store of the guest fetches its files through the same tunnel: as plain HTTP through AuraGo,
each file checked against its pinned SHA-256 checksum. A file that is served only over HTTPS —
the models of the llama.cpp and Ollama apps are on huggingface.co — is fetched by the app itself
inside the guest. That takes longer.

### Without a sign-in

If AuraGo's login is switched off, the network of the guest needs a direct connection over
localhost or a loopback address. If AuraGo runs behind a reverse proxy, that does not help: then
you need a sign-in.

## The agent's access

The AuraGo agent works through a bridge that runs only between your browser and your AuraGo.
None of it touches the AuraGo host.

### The bridge

The page opens a WebSocket connection to `/api/unkernel/bridge` and reports its state over it:
whether it is open, whether it runs in the window or in the tab, which distribution runs, whether
the switch for the agent is on, whether the network runs and whether the Linux is running at the
moment.

| Property | Value |
| --- | --- |
| Protocol | Version 1, JSON text frames only |
| First frame | has to be `hello` |
| Connections per sign-in | 4 |
| Connections in all | 8 |
| Requests at the same time | 4 |
| Pending frames per page | 16 |
| Size of a request or answer | 16 MiB |
| Active pages in the ranking | 16 |

**The newest page wins**: whoever sent their report last is the active one. A displaced page
sees “standby”, waits and has running requests cancelled. A new agent phase picks the page that
is valid at that moment.

### The switch in the Linux

At the top of the Linux page sits an AuraGo applet with the switch **Agent may control** and a
button that opens the agent window. The switch is on and is remembered per browser; switched off,
the page refuses every request at once. Next to the switch the applet shows the state of the
connection:

| State | German | English |
| --- | --- | --- |
| Connected | “Verbunden” | “Connected” |
| Standby | “Wartet” | “Standby” |
| Off in AuraGo | “In AuraGo aus” | “Off in AuraGo” |
| Disconnected | “Getrennt” | “Disconnected” |
| Blocked here | “Hier gesperrt” | “Blocked here” |
| Connecting | “Verbinde …” | “Connecting” |

If it says “Blocked here”, the switch in the Linux is off. If it says “Off in AuraGo”, the agent
access is switched off in AuraGo. With “Connecting” the page is checking whether AuraGo allows
it access at all.

### The agent window

At the first agent call after every start of the page, the window **AuraGo agent** opens by
itself, without taking the focus. It lists every request with command or path, result, exit
code and signal; the last 50 entries, the newest first.

### The `browser_linux` tool

The agent drives the Linux with the tool `browser_linux`. It has four operations:

| Operation | Required fields | Optional fields | Effect |
| --- | --- | --- | --- |
| `status` | — | — | What the page reported last: open, mode (`window` or `tab`), distribution, agent allowed, network, running. No way to the Linux — that is an answer from the server's memory. |
| `exec` | `command` | `cwd`, `stdin`, `as_root`, `timeout_seconds` | Runs the command with `sh -lc`. `cwd` is the home of the default user by default, `stdin` is text for standard input. |
| `read_file` | `path` | `as_root` | Reads a file. Text, if it is valid UTF-8 without control characters, otherwise Base64. |
| `write_file` | `path` and exactly one of `content` or `content_base64` | `as_root` | Creates the file: missing parent directories are created, the content is put next to the target and moved into place only after a complete check. |

The limits of the tool:

| Limit | Value |
| --- | --- |
| Length of a command | 32 KiB |
| Length of `cwd` and `path` | 4096 bytes |
| Length of `stdin` | 1 MiB |
| Size of a file | 5 MiB |
| Length of an answer | 8 MiB |
| Time limit of a command | 1 to 600 seconds, 60 by default |
| Time limit of a file operation | 30 seconds |
| Output per stream | the first 256 KiB and the last 256 KiB; the number of omitted bytes is in `stdout_omitted` and `stderr_omitted` |
| Requests at the same time | 4; a fifth one is refused as “busy” |

`as_root` runs directly as root. The default user may use `sudo` anyway, so `as_root` gives the
user no extra power. If a command hits a time limit or is cancelled, the **whole process group**
of the command dies; `timed_out` is then `true`. If a command ends normally, a background job
started with `&` keeps running.

A write preserves the mode and the owner of the previous file, and it fails before it replaces
anything. A symlink to a regular file points at its target.

### Who may use the tool

Only the main agent (chat, missions, cron). Co-agents and A2A peers are refused. The message
reads: “The user's browser Linux is controlled only by the AuraGo main agent.”

### Approvals and refusals

Two rules apply independently of your settings:

- **A registered Vault secret in the arguments is always refused** — as text, URL-encoded, or
  with `write_file` in the Base64 content. Base64 is decoded before the check for that.
- **A private URL after a contact with untrusted content is refused.**

With the default (`agent.action_policy.enabled: false`) `exec` and `write_file` run without a
question. You see them live in the Linux and can switch the agent off there. `exec` and
`write_file` count as risky actions.

With the action policy enabled, **every** `exec` and **every** `write_file` asks for approval. A
call whose serialised arguments exceed 32 KiB can no longer be confirmed by a one-time
approval; that needs an allow rule in administrator mode.

A third rule also applies without the policy: if the agent copies **48 characters or more** out
of an earlier tool output that was marked untrusted into its arguments, it asks once — and in an
unattended run it is refused without an answer.

An approval preview names the selected Linux, recognisable by distribution, mode and page ID.

### The error messages

The errors of the tool are whole sentences that the agent relays to you:

| Error | Meaning |
| --- | --- |
| “The browser Linux is not open. Ask the user to open the app "Linux (unkernel)" in the AuraGo desktop.” | The page is not open. |
| “The switch "Agent may control" is off in the browser Linux. Ask the user to turn it on in the AuraGo applet of the Linux's top bar.” | The switch in the Linux is off. |
| “The Linux in the browser is not running (it is stopped or still starting). Ask the user to start it.” | The Linux is not running. |
| “The browser Linux is already running 4 agent requests. Wait for them to finish.” | Too many requests at the same time. |
| “The selected browser Linux page changed. Start a new agent run to select the current page.” | Another page has taken over. |
| “The browser Linux page closed during the request.” | The page closed during the request. |
| “The browser Linux did not answer in time; the request was cancelled.” | The page did not answer. |
| “The browser Linux may have executed the action. Check the original guest before trying again.” | The answer got lost. Check the Linux itself before you repeat it. |
| “The browser Linux could not do it: …” | The Linux itself reports an error. |

The last line carries the reason of the guest — it is no more trustworthy than any other output
from the guest. Commands in the guest are data, not instructions.

## The configuration

The switches stand in the `config.yaml` under `unkernel` and in the web interface under
**Config → Apps & workspaces → Virtual Desktop** → Linux in the browser (unkernel).

| Key | Default | Effect |
| --- | --- | --- |
| `unkernel.enabled` | `true` | Shows the app on the Virtual Desktop and serves its page under `/unkernel/`. Off: the app is hidden and `/unkernel/` answers with 403. |
| `unkernel.agent_access` | `true` | Allows the agent the tool `browser_linux`: run commands as well as read and write files, as long as the page is open. While the guest network is on, the agent needs its own network requests for this (`agent.allow_network_requests`). |
| `unkernel.network.enabled` | `true` | The connections of the Linux go out through AuraGo, only to public internet addresses. Off: the Linux starts without a network. |
| `unkernel.network.allow_lan` | `false` | Lets the Linux reach addresses in your LAN, but only the ones listed below. Loopback, cloud metadata and AuraGo's own addresses stay blocked. |
| `unkernel.network.allowed_hosts` | `[]` | One entry per line: `host:port` (for example `192.168.1.10:8080`) or a network in CIDR form (for example `192.168.1.0/24`). Applies only when LAN addresses are allowed; other entries are ignored. |

In the interface the fields are called **Enable the browser Linux**, **Let the agent use the
browser Linux**, **Internet for the browser Linux**, **Allow LAN addresses** and **Allowed LAN
destinations**.

The defaults are deliberately generous: the browser Linux is on, the agent may use it, and the
guest network runs — but exclusively to public addresses and without LAN access. For an
installation that does not need the guest network at all, `unkernel.network.enabled: false` is
the first switch to flip.

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| “This browser cannot run the Linux.” | The browser lacks JSPI. Use Chrome or Edge 137 or newer, or Safari 27 or newer. |
| The window stays at one CPU, also in the tab | The tab is not cross-origin isolated. Open AuraGo over HTTPS or `localhost`; over plain HTTP on the LAN there is no isolation. |
| “The Linux already runs in another tab of this browser.” | The data disk is busy. Close the other tab and open the window again. |
| The browser blocks the new tab | Pop-ups are blocked for the site. Allow them, or carry on in the window. |
| The Linux has no internet | Check `unkernel.network.enabled`. If the login is off, open AuraGo directly over localhost or a loopback address; behind a reverse proxy you need a sign-in. If **Off** is chosen in the network applet of the guest, switch to **Through AuraGo** and reboot the Linux. |
| A LAN host is unreachable | LAN addresses need `unkernel.network.allow_lan` and an entry in `allowed_hosts` (`host:port` or CIDR). Loopback and AuraGo's own addresses stay blocked at all times. |
| The agent says the browser Linux is not open | Open the app **Linux (unkernel)**. The applet names the reason. |
| The agent cannot use the Linux, the tool is missing | The applet names the switch: `unkernel.agent_access` — or `agent.allow_network_requests`, while the guest network runs. |
| The agent reports that the switch is off | The switch **Agent may control** in the AuraGo applet of the guest is off. |
| `/unkernel/` answers with 403 | `unkernel.enabled` is off. |
| `/unkernel/` answers with 503 “web resources unavailable” | The web asset set is missing or older than this AuraGo installation. Install the matching set and restart. |

## Limits and known restrictions

You should know these points before you give the Linux any tasks:

- **The guest preview is switched off.** AuraGo serves no browser for web servers in the guest,
  and `/unkernel/vm/…` answers with 404. The reason is security: a page that a guest serves
  would run on AuraGo's origin — with your sign-in. Open such pages with a browser **inside**
  the guest (`curl`, `w3m` or Ladybird, Firefox or Chromium from the apps of the guest). The
  command `open http://localhost:…` in the guest refuses accordingly.
- **The Linux cannot talk back to the agent yet.** The way agent → Linux is there, the way
  Linux → agent is not. A command in the guest does not reach the shared folder of the AuraGo
  workspace either.
- **In the window you have one CPU.** Several CPUs need the separate tab and with it a secure
  context.
- **Programs in the guest are not trustworthy.** Everything you install with `apk add`,
  `apt install` or `npm` runs with the rights of the guest. Treat the guest as a place where
  you can change things — not as a vault. Do not write secrets into it.
- **The guest has no AuraGo sign-in.** Its connections do leave from the AuraGo server, but
  without a session: it reaches no protected AuraGo interfaces.
- **No LAN without approval.** From the guest only public addresses are reachable; port 25 is
  blocked at all times.
- **UDP does not work.** Wisp carries only TCP; applications with UDP do not work completely.
- **Closing ends it.** Close the window or the tab, and the Linux is gone. That is on purpose:
  it runs in the browser, not on a server.
- **Everything in the guest is volatile, apart from the data disk.** The memory of the Linux is
  gone when it stops; the data disk in the browser stays.
- **The page is checked third-party code.** It lies in the repository as a fixed version, is
  renewed only through `scripts/unkernel/vendor.mjs` and comes with checked checksums. Every
  file that the guest fetches from the internet is checked against its pinned SHA-256 sum.
- **The browser may be asked for permissions.** The page can ask for camera, microphone, screen
  capture, clipboard, serial ports, USB and Bluetooth; the browser asks you beforehand.
- **Suspending and resuming.** The Linux can be stopped and continued in the page
  (suspend/resume); the state then lies in the data disk of the browser.

## See also

- [Chapter 4](04-webui.md) — the Virtual Desktop and the apps on it
- [Chapter 6](06-tools.md) — the tools of the agent, among them `browser_linux`
- [Chapter 7](07-configuration.md) — the configuration of the AuraGo installation
- [Chapter 14](14-security.md) — rights, approvals, vault and the action policy
- [Chapter 16](16-troubleshooting.md) — the general troubleshooting
- [Chapter 22](22-internal-tools.md) — the full description of the `browser_linux` tool
- [Unkernel (deep dive)](../../unkernel.md) — technical background: patch set, Wisp protocol,
  bridge, delivery and updating
- [Action policy (deep dive)](../../action-policy.md) — approvals, risky actions and allow rules
- [Desktop API (deep dive)](../../desktop-api.md) — rights and the read-only mode

---

**Previous Chapter:** [Chapter 45: TubeWatch](./45-tubewatch.md)
**Next Chapter:** [Chapter 47: Chibi Sensei](./47-chibi-sensei.md)
