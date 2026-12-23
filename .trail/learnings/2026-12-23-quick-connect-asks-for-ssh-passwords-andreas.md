---
title: Quick Connect asks for SSH passwords and codes in the terminal
author: Andreas
date: 2026-12-23
branch: fix/quick-connect-package-3
id: l-b22aa40d
scope: repo
status: active
src: agent
touches:
  - internal/remote/ssh_auth.go
  - internal/desktop/ssh_dial.go
  - internal/desktop/ssh_proxy.go
  - ui/js/desktop/apps/quickconnect-console.js
---

## Decided

- When AuraGo opens an SSH connection it asks the server for the key type it already stored for that host. The list is an order, not a filter: every other type stays in it at the end. A filter would turn a host that really changed its key into a "no common algorithm" error, and the user would never see that the key changed.
- A stored password goes over the wire at most once per connection. Many servers offer the plain password method and the question-and-answer method for the same account. Trying both with the same wrong password counts as two failures and locks people out sooner.
- Without a person at the keyboard (Files tab, agent install, Code Studio), only one hidden question that looks like the account password is answered. Everything else ends with its own error that says the terminal can do it. Guessing would hand the password to a server that asked for something else.
- With the focus in the terminal, F5 and Ctrl+N belong to the remote program (mc, htop, nano and shells use them). The menu still shows them for use outside the terminal. Files moved to Ctrl+Shift+E so that Ctrl+Shift+F can mean find, as in other terminals.
- The list and the session take turns in narrow windows, and the covered session keeps its size. Shrinking it to nothing would resize the remote terminal and redraw every full-screen program.

In the code: `HostKeyAlgorithms` in internal/remote/ssh_hostkeys.go, `SetSSHAuth` in internal/remote/ssh_auth.go, `connectSSHTerminal` in internal/desktop/ssh_prompt.go, `createListView` in ui/js/desktop/apps/quickconnect-console.js, `--qc-layout` in ui/css/desktop-app-quick-connect.css.

## Tried and ruled out

- Using the login state for a second connection. The methods remember what was already sent, so a reused config refuses to sign in or skips the password. Each connection gets a new config.
- Reporting an accepted key with a missing second step as a refused login. It sent people to check a key that was fine, and it counted towards the pause after failed logins.

## Watch out

- A question to the browser with a time limit closed the socket before the reason could be sent. The WebSocket library had taken over the reader of the HTTP server, and its read time-out cancels the whole request. The upgrader needs its own read buffer. In the code: `ReadBufferSize` of `sshUpgrader` in internal/desktop/ssh_proxy.go.
- The handshake time limit has to stop while a question is open and start again afterwards, otherwise a slow typist gets "device unreachable". In the code: `sshHandshakeDeadline` in internal/desktop/ssh_dial.go.
- Some servers offer the question-and-answer method without anything behind it. The library then reports an unexpected message instead of a failed login, so the text has to be recognised. In the code: `IsSSHAuthFailure`.
