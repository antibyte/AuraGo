---
title: "Code Studio tests fail on the runners because of their programs, not their speed"
author: Andreas
date: 2026-12-26
branch: claude/affectionate-varahamihira-3cf8b3
cost: { minutes: 20, tokens: 80949 }
id: l-0cfbea91
scope: repo
status: active
src: agent
touches:
  - internal/server/code_studio_new_folder.sh
  - internal/server/code_studio_process_scripts.go
  - internal/server/code_studio_folder_zip.go
  - internal/codehistory/store.go
  - ".github/workflows/security-gates.yml"
  - internal/server/busybox_linux_test.go
---

## Decided

- The runners of Security Gates are Ubuntu 26.04: Rust coreutils (uutils 0.10), Git 2.56 and a preinstalled `busybox-static`. Most failures came from how these programs differ, not from the runner being slow.
- CI installs the package `busybox`, not `busybox-static`. The shell of the static build runs its own tools without looking in the PATH, so the stand-ins of the tests are never called.
- The script that makes a new project folder claims it with a file made under `set -C` (O_CREAT|O_EXCL). `mkdir` is no lock: the one of uutils reports success to several callers at once (146 of 198 rounds had more than one winner).
- The end script tests `grep` with the option it uses, `-F`: that of Debian's BusyBox stops at the first NUL, while its search without `-F` does not. The old test had no `-F`, so processes were missed and went on running. Where `-F` stops, the shell reads the files itself.
- The folder download works without `tar --exclude`, which Debian's BusyBox does not have. AuraGo leaves the entries out itself.
- Write transactions of the code history stand in line in the process. SQLite serves the waiting ones in no order, and one without luck failed after five seconds with SQLITE_BUSY; the content was then missing in the history.
- Code Studio has a race shard of its own: with the other server tests A-G it does not fit into 30 minutes.

## Tried and ruled out

- Making the runner faster or the time limits longer: the 60 second failures were programs that really went on running.
- A lock with `mkdir` plus a check of the owner afterwards: still wrong after a call that was killed, even with GNU coreutils.

## Watch out

- To see these failures locally you need an Ubuntu 26.04 container with the package `busybox`, a Git of 2.53 or newer and sudo.
- uutils and BusyBox are one program for many tools: a copy of `/bin/sleep` under another name refuses to run.
- `lookUp` of the ignored files marks a file as asked. A test that calls it has to ask (`refresh`), or the cleanup of `useStudioAIModel` waits for an answer that never comes.
- Go runs the tests in the order of the file names. After a time-out of the package nothing behind that test was run, so a red shard hides failures.
- Tests must not write `s.Flows`, `s.PlannerDB` or `s.Cfg` while background work of the server reads them, and must not close a channel a handler may still send on: the race detector reports it now and then.
