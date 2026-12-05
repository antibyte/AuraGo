# Synth Studio Tracker — Plan 5: UADE

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ] `) syntax for tracking.

**Goal:** The Player gets UADE 3.05 for the exotic Amiga formats (TFMX, Future Composer, Hippel and 200+ more), with companion-file handling, an eagleplayer bundle and the GPL corresponding source. The plan starts with a time-boxed go/no-go spike. If the spike says no-go, only the spike record is committed and plans 1-4 and 6 ship unchanged.

**Architecture:**
- **One wasm, two halves.** `uade.wasm` holds both libuade (the frontend) and uadecore (the 68k/Paula emulator). They talk over two in-memory pipes instead of a socket and a second process.
- **Step-wise core.** When libuade reads and finds too few bytes, `tk_uade_core_pump()` steps the core. A step either consumes one complete batch of frontend messages or runs at most 20000 68k instructions. Steps are gated, so the core never blocks on input.
- **Patches.** Nineteen find/replace patches with exact counts turn the core's blocking `m68k_go()` loop into these steps. They also redirect file requests to a read-only VFS.
- **Eagleplayer bundle.** `uade-players.bin` (format `TKUADEP1`) holds the eagleplayers, the score, `eagleplayer.conf` and `uaerc`. It is mounted at `/uade`.
- **JS side.** The JS talks to the engine only over the plan 0 `tk_*` ABI.
- **Companion files.** The render Worker gets a `discover` request that reports the companion files a song asks for. A new MIT module, `SynthStudioTrackerUade`, takes those files from the song's Desktop folder (`Files.siblings`) or asks for an upload.
- **GPL source.** `sources.zip` carries the GPL corresponding source. `--verify-sources` rebuilds `uade.wasm` from it byte for byte.

**Tech Stack:**
- Tools and sources: emsdk 7.0.1 (clang, wasm-ld, `-sSTANDALONE_WASM`); UADE 3.05 (commit 659d2fb2dda66bb16ae43b46147135759f993d8e); bencodetools (commit 5fa73d33780cc5a70b8958b955a01d8d12aa7660).
- Plan 1 code: the build script `scripts/build-tracker-vendor.mjs` and the ABI module `synth-studio-tracker-abi.js`.
- Plan 2a/4 code: the worker, host and player modules.
- Tests: Node ≥ 22 and the Go/rod browser test.

---

**Shared contracts:**

| Plan 0 contract | What plan 5 implements |
|---|---|
| a (C ABI) | uade export set `tk_set_filename`/`tk_add_file`/`tk_clear_files`, engine id 3, `TK_STR_MISSING_FILES`, `TK_STR_EXTENSIONS` with `h == NULL` |
| c (worklet) | uade `init.extra`, `load.files/name`; verified only, because plan 2a implemented it |
| d (worker) | `discover` → `discovered` |
| f (host) | `detectEngines` gains uade through `chooseEngines`; `Renderer.discover` |
| g | Player and `Files.siblings` usage |
| h | `tk_uade_*` keys |
| i (vendor layout) | `uade.wasm`, `uade-players.bin`, `sources.zip`, licences, manifest |

**Spec sections covered:**
- 1.5 and 3.1-3.6 (engine, toolchain, build, wasm shape, sizes);
- 6 (dispatch order, multi-file formats);
- 9.2 (GPL boundary) and 10.12 (notices);
- 11 (missing companion message) and 12 (UADE smoke, browser);
- 14 (spike first) and 16 (pinned sources).

**Impact analysis:** This plan modifies these existing functions:
- in `scripts/build-tracker-vendor.mjs`: `parseArgs`, `salt`, `buildEngine`, `main`, `licenseFiles`, `licensesMd`, `writeArtefacts`, `check`;
- `chooseEngines` and `createRenderer` (host);
- the worker `handlers` table;
- `open` (player);
- `p4DetectEngines` and `main` (test script).

Every task that touches one of them runs `impact` first. `detect-changes --scope staged` runs before every commit.

**Shell:** PowerShell 7. Prefix every command with `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker;`.

**Line numbers:** The files of plans 1, 2a and 4 exist only as plan text when this plan is written. Insertion points are therefore search anchors (exact lines from those plans), not line numbers. Task 0 checks that every anchor exists.

## File structure

| Path | Action | Responsibility |
|---|---|---|
| `tools/tracker-wasm/patches/uade-3.05.json` | Create | 19 find/replace patches with exact counts |
| `tools/tracker-wasm/glue/uade-include/uade/options.h`, `uade/ossupport.h`, `uade/sysincludes.h`, `uade/compilersupport.h`, `sd-sound.h` | Create | The headers UADE's configure script would write |
| `tools/tracker-wasm/glue/uade-include/uade_tk.h` | Create | Glue-internal API (pipes, VFS, core) |
| `tools/tracker-wasm/glue/uade-include/tk_uade_hooks.h`, `tk_newcpu_steps.h`, `tk_audio_mix.h` | Create | Code that the patched `uade.c`, `newcpu.c` and `audio.c` include |
| `tools/tracker-wasm/glue/uade_pipe.c` | Create | In-memory pipes (replaces `unixatomic.c`), `uade_atomic_fread/fwrite` |
| `tools/tracker-wasm/glue/uade_os.c` | Create | OS layer (replaces `unixsupport.c`): spawn means "reset the in-process core" |
| `tools/tracker-wasm/glue/uade_stubs.c` | Create | State detection and core logging, which need libzakalwe |
| `tools/tracker-wasm/glue/uade_vfs.c` | Create | Read-only files: bundle at `/uade`, companions by base name, missing list |
| `tools/tracker-wasm/glue/uade_core.c` | Create | Step-wise uadecore |
| `tools/tracker-wasm/glue/uade_glue.c` | Create | The `tk_*` ABI, engine id 3 |
| `tools/tracker-wasm/exports-uade.txt` | Create | uade export set |
| `tools/tracker-wasm/uade-spike.mjs` | Create | Go/no-go spike, ABI only |
| `tools/tracker-wasm/sources.json` | Modify | `uade` and `bencodetools` entries (pinned in Task 2) |
| `tools/tracker-wasm/README.md` | Modify | Spike record (Task 1) and UADE section (Task 8) |
| `scripts/build-tracker-vendor.mjs` | Modify | Engine `uade`, new flags, uade build, bundle, sources.zip, `--verify-sources`, licences, manifest |
| `ui/js/vendor/tracker/uade.wasm`, `uade-players.bin`, `sources.zip`, `licenses/uade-*.txt`, `licenses/bencodetools-BSD-2-Clause.txt`, `LICENSES.md`, `manifest.json` | Generate | Vendor artefacts |
| `ui/js/desktop/apps/synth-studio-tracker-worker.js` | Modify (handlers table) | `discover` |
| `ui/js/desktop/apps/synth-studio-tracker-host.js` | Modify (`chooseEngines`, renderer object) | uade dispatch, `Renderer.discover` |
| `ui/js/desktop/apps/synth-studio-tracker-uade.js` | Create | `SynthStudioTrackerUade.companions` |
| `ui/js/desktop/apps/synth-studio-tracker-player.js` | Modify (`open`) | Companion hook before the Worker check |
| `scripts/build-ui-bundles.js`, `ui/js/desktop/bundles/synth-studio-tracker.bundle.js` | Modify, regenerate | Companion module before the player |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify | 3 `synthStudio.tk_uade_*` keys |
| `scripts/test-synth-studio-tracker.mjs` | Modify | `p5*` sections; three expectation lines in `p4DetectEngines` |
| `licences/THIRD_PARTY_NOTICES.md` | Modify (before `## Browser Linux (unkernel)`) | UADE notice |
| `ui/desktop_synth_studio_browser_test.go` | Modify (above `// ---- Tracker end ----`) | UADE render and discover in the browser |

No CSS: the companion prompt reuses the panel's `confirm` and `notice`.

### Task 0: Preconditions

**Files:** none.

- [ ] **Step 1: Worktree and branch**

Run: `git rev-parse --abbrev-ref HEAD`
Expected: `feature/synth-studio-tracker`.

- [ ] **Step 2: Plans 1-4 have landed**

Run: `node scripts/build-tracker-vendor.mjs --check; npm run test:synth-studio`
Expected: `tracker vendor check ok: 8 files, engines openmpt, hvl`, and later `synth-studio-tracker: all checks passed`.

Run: `Select-String -SimpleMatch -Path ui\js\desktop\apps\synth-studio-tracker-worker.js,ui\js\desktop\apps\synth-studio-tracker-host.js,ui\js\desktop\apps\synth-studio-tracker-player.js,scripts\build-ui-bundles.js,scripts\test-synth-studio-tracker.mjs,ui\desktop_synth_studio_browser_test.go -Pattern "close() { self.close(); }","close() { teardown(new Error('tracker renderer closed')); }","if (probeResult === 1) return ['openmpt'];","const companions = Array.isArray(o.files)","await rend.info({ engine: e, bytes: copy(data), flags: 0, files: companions, name: label });","'ui/js/desktop/apps/synth-studio-tracker-player.js',","'junk has no engine'","// ---- Tracker end ----" | Measure-Object | Select-Object -ExpandProperty Count`
Expected: `8`. If the count is lower, find the missing anchor and adapt the matching step of this plan to the code as it landed.

- [ ] **Step 3: Local UADE and bencodetools checkouts at the pinned commits**

Run: `git -C C:\disposable\tracker\src\uade rev-parse HEAD; git -C C:\disposable\tracker\src\bencodetools rev-parse HEAD; Get-Content C:\disposable\tracker\src\uade\version; git -C C:\disposable\tracker\src\uade status --porcelain --untracked-files=no`
Expected:
- `659d2fb2dda66bb16ae43b46147135759f993d8e`;
- `5fa73d33780cc5a70b8958b955a01d8d12aa7660`;
- a line containing `3.05`;
- no status lines.

If a checkout is missing, run `git clone https://gitlab.com/uade-music-player/uade C:\disposable\tracker\src\uade; git -C C:\disposable\tracker\src\uade checkout 659d2fb2dda66bb16ae43b46147135759f993d8e` (and the same with `https://gitlab.com/heikkiorsila/bencodetools` and `5fa73d33780cc5a70b8958b955a01d8d12aa7660`). Do not initialise the libzakalwe submodule; the port does not use it.

- [ ] **Step 4: Toolchain**

Run: `node scripts/build-tracker-vendor.mjs --toolchain`
Expected: `emsdk 7.0.1 ok; exceptions: …`.

- [ ] **Step 5: GitNexus answers in the worktree**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "buildEngine" --direction upstream --repo .`
Expected: a result naming `buildEngine` in `scripts/build-tracker-vendor.mjs`. If it reports a stale or missing index, run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs analyze --index-only` and repeat.

### Task 1: Go/no-go spike

The time box is one working day of active work, from Step 2 to Step 18. The task builds a minimal but complete `uade.wasm` and `uade-players.bin` into a scratch folder from the local checkouts, then renders a self-built AHX (THX v0) song in Node through the plan 1 ABI module.

**Go criteria (all must be met):**
- RMS over 10 s is above 0.001;
- two fresh instances give the same SHA-256;
- rendering is at least 5× realtime;
- `uade.wasm` is at most 2 MiB (spec: about 1.5 MB);
- `uade-players.bin` is at most 4 MiB (spec: about 3 MB);
- there are no imports outside `Abi.KNOWN_IMPORTS`, so nothing blocks.

The fixture is legally clean: plan 1's 72-byte test tune, with its one position repeated 128 times (about 60 s).

**Files:**
- Create: `tools/tracker-wasm/patches/uade-3.05.json`, the nine files under `tools/tracker-wasm/glue/uade-include/`, `tools/tracker-wasm/glue/uade_pipe.c`, `uade_os.c`, `uade_stubs.c`, `uade_vfs.c`, `uade_core.c`, `uade_glue.c`, `tools/tracker-wasm/exports-uade.txt`, `tools/tracker-wasm/uade-spike.mjs`
- Modify: `scripts/build-tracker-vendor.mjs` (`ENGINES`, `parseArgs`, new uade section, `salt`, `buildEngine`, `main`), `tools/tracker-wasm/README.md` (spike record)

- [ ] **Step 1: Impact analysis for the build-script functions this task replaces**

Run each:
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "parseArgs" --direction upstream --repo .`
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "salt" --direction upstream --repo .`
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "buildEngine" --direction upstream --repo .`
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`

Expected: the callers inside `scripts/build-tracker-vendor.mjs` (`main`, `buildAll`, `rebuildCheck`), risk LOW. `main` and `parseArgs` also match unrelated symbols in other files; ignore those. Report the callers and the risk. Warn the user on HIGH/CRITICAL. Confirm any UNKNOWN with `Select-String -Path scripts\build-tracker-vendor.mjs -Pattern 'parseArgs\(|salt\(|buildEngine\(|main\('`. Expected: only calls within this file.

- [ ] **Step 2: The patch file**

Create `tools/tracker-wasm/patches/uade-3.05.json`:

```json
{
"patches": [
  { "why": "Declare the in-process hooks used below.", "file": "src/uade.c", "find": "#include \"uadectl.h\"\n", "replace": "#include \"uadectl.h\"\n#include \"tk_uade_hooks.h\"\n", "count": 1 },
  { "why": "Amiga file requests are served by the VFS instead of an IPC round trip.", "file": "src/uade.c", "find": "f = uade_request_amiga_file(filename, &uadecore_ipc);", "replace": "f = tk_uade_request_file(filename);", "count": 1 },
  { "why": "After a full read the core yields; uade_core.c runs the R state as its own step.", "file": "src/uade.c", "find": "uadecore_handle_r_state();", "replace": "tk_uade_core_yield();", "count": 1 },
  { "why": "CANT_PLAY returns to the step loop instead of looping back to the next song.", "file": "src/uade.c", "find": "goto nextsong;", "replace": "tk_uade_core_cant_play = 1;\n  return;", "count": 1 },
  { "why": "Flags shared with uade_core.c.", "file": "src/newcpu.c", "find": "static int do_specialties (void)\n", "replace": "int tk_uade_core_yielded;\nint tk_uade_core_cant_play;\n\nstatic int do_specialties (void)\n", "count": 1 },
  { "why": "A stopped CPU still yields when the sound buffer is sent.", "file": "src/newcpu.c", "find": "while (regs.spcflags & SPCFLAG_STOP) {\n", "replace": "while (regs.spcflags & SPCFLAG_STOP) {\n\tif (tk_uade_core_yielded)\n\t    return 1;\n", "count": 1 },
  { "why": "Step functions that replace the m68k_go loop.", "file": "src/newcpu.c", "find": "int in_m68k_go = 0;\n", "replace": "#include \"tk_newcpu_steps.h\"\n\nint in_m68k_go = 0;\n", "count": 1 },
  { "why": "uadecore_main only initialises; uade_core.c drives the CPU.", "file": "src/uademain.c", "find": "m68k_go();", "replace": "return 0;", "count": 1 },
  { "why": "The build script captures stdout as cpuemu.c.", "file": "src/gencpu.c", "find": "freopen (\"cpuemu.c\", \"wb\", stdout);", "replace": "/* AuraGo: the build script captures stdout as cpuemu.c */", "count": 1 },
  { "why": "build68k reads table68k from the working directory instead of stdin.", "file": "src/build68k.c", "find": "#if 0\n    tablef = fopen(\"table68k\",\"r\");", "replace": "#if 1\n    tablef = fopen(\"table68k\",\"r\");", "count": 1 },
  { "why": "Per-channel mute macros.", "file": "src/audio.c", "find": "static int sound_use_filter = FILTER_MODEL_A500;\n", "replace": "#include \"tk_audio_mix.h\"\n\nstatic int sound_use_filter = FILTER_MODEL_A500;\n", "count": 1 },
  { "why": "Mute at the mixer (default and anti handlers).", "file": "src/audio.c", "find": "sample_backend(output[0] + output[3], output[1] + output[2]);", "replace": "sample_backend(TK_MIX_L(output), TK_MIX_R(output));", "count": 2 },
  { "why": "Mute at the mixer (sinc handler, left).", "file": "src/audio.c", "find": "const int left = clamp_sample(output[0] + output[3]);", "replace": "const int left = clamp_sample(TK_MIX_L(output));", "count": 1 },
  { "why": "Mute at the mixer (sinc handler, right).", "file": "src/audio.c", "find": "const int right = clamp_sample(output[1] + output[2]);", "replace": "const int right = clamp_sample(TK_MIX_R(output));", "count": 1 },
  { "why": "The base directory lives in the VFS, not on disk.", "file": "src/frontends/common/uadestate.c", "find": "bd = opendir(state->config.basedir.name);", "replace": "bd = NULL;", "count": 1 },
  { "why": "The base directory lives in the VFS, not on disk.", "file": "src/frontends/common/uadestate.c", "find": "if (bd == NULL) {", "replace": "if (0) {", "count": 1 },
  { "why": "The base directory lives in the VFS, not on disk.", "file": "src/frontends/common/uadestate.c", "find": "closedir(bd);", "replace": "(void) bd;", "count": 1 },
  { "why": "uadecore is not an executable file in the port.", "file": "src/frontends/common/uadestate.c", "find": "if (access(state->config.uadecore_file.name, X_OK)) {", "replace": "if (0) {", "count": 1 },
  { "why": "uaerc comes from the VFS.", "file": "src/frontends/common/uadestate.c", "find": "if (access(state->config.uae_config_file.name, R_OK)) {", "replace": "if (0) {", "count": 1 }
]
}
```

- [ ] **Step 3: The include headers**

Create `tools/tracker-wasm/glue/uade-include/uade/options.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: replaces the header UADE's configure script writes. */
#ifndef _UADE_OPTIONS_H_
#define _UADE_OPTIONS_H_
#define UADE_CONFIG_USER_MODE 0
#define UADE_CONFIG_BASE_DIR "/uade"
#define UADE_CONFIG_UADE_CORE "/uade/uadecore"
#define UADE_VERSION "3.05"
#endif
```

Create `tools/tracker-wasm/glue/uade-include/uade/ossupport.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: configure output without libzakalwe (only state detection and core logging use it). */
#ifndef _UADE_OSSUPPORT_H_
#define _UADE_OSSUPPORT_H_
#include <uade/unixsupport.h>
#endif
```

Create `tools/tracker-wasm/glue/uade-include/uade/sysincludes.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
#ifndef _UADE_SYSINCLUDES_H_
#define _UADE_SYSINCLUDES_H_
#include <netinet/in.h>
#include <sys/select.h>
#endif
```

Create `tools/tracker-wasm/glue/uade-include/uade/compilersupport.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
#ifndef _UADE_COMPILERSUPPORT_H_
#define _UADE_COMPILERSUPPORT_H_
#define likely(x) __builtin_expect(!!(x), 1)
#define unlikely(x) __builtin_expect(!!(x), 0)
#endif
```

Create `tools/tracker-wasm/glue/uade-include/sd-sound.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: configure picks the generic sound driver. */
#include "sd-sound-generic.h"
```

Create `tools/tracker-wasm/glue/uade-include/uade_tk.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: internal API between the UADE glue files. */
#ifndef AURAGO_UADE_TK_H
#define AURAGO_UADE_TK_H

#include <stddef.h>
#include <stdint.h>
#include <stdio.h>

#define TK_FD_TO_CORE 100  /* libuade writes, uadecore reads */
#define TK_FD_TO_FRONT 101 /* uadecore writes, libuade reads */
#define TK_UADE_BASE "/uade"
#define TK_UADE_BUNDLE_NAME "uade-players.bin"

struct uade_file;

/* uade_pipe.c */
void tk_pipe_reset(void);
size_t tk_pipe_available(int fd);
uint64_t tk_pipe_written(int fd);
int tk_pipe_has_message(int fd, uint32_t type);
int tk_pipe_has_token(int fd);

/* uade_core.c */
int tk_uade_core_pump(size_t need);
void tk_uade_core_spawned(void);
void tk_uade_core_song_defaults(void);
void tk_uade_core_set_output_limit(uint64_t total_bytes);
float tk_uade_channel_level(int channel);
extern unsigned int tk_uade_mute_mask;

/* uade_vfs.c */
int tk_vfs_load_bundle(const uint8_t *data, size_t size);
int tk_vfs_has_bundle(void);
int tk_vfs_put_companion(const char *name, const uint8_t *data, size_t size);
void tk_vfs_clear_companions(void);
void tk_vfs_begin_load(const char *song_name, const uint8_t *data, size_t size);
const char *tk_vfs_missing(size_t *len);
long tk_vfs_size(const char *path);
FILE *tk_uade_fopen(const char *path, const char *mode);
struct uade_file *tk_uade_request_file(const char *name);

#endif
```

Create `tools/tracker-wasm/glue/uade-include/tk_uade_hooks.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: in-process hooks used by the patched uade.c. */
#ifndef AURAGO_TK_UADE_HOOKS_H
#define AURAGO_TK_UADE_HOOKS_H
struct uade_file;
struct uade_file *tk_uade_request_file(const char *name);
void tk_uade_core_yield(void);
extern int tk_uade_core_cant_play;
#endif
```

Create `tools/tracker-wasm/glue/uade-include/tk_audio_mix.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: per-channel mute at the Paula mixer, included by the patched audio.c.
 Bit n mutes channel n; channels 0 and 3 are left, 1 and 2 are right. */
#ifndef AURAGO_TK_AUDIO_MIX_H
#define AURAGO_TK_AUDIO_MIX_H
extern unsigned int tk_uade_mute_mask;
#define TK_MIX_L(o) (((tk_uade_mute_mask & 1u) ? 0 : (o)[0]) + ((tk_uade_mute_mask & 8u) ? 0 : (o)[3]))
#define TK_MIX_R(o) (((tk_uade_mute_mask & 2u) ? 0 : (o)[1]) + ((tk_uade_mute_mask & 4u) ? 0 : (o)[2]))
#endif
```

Create `tools/tracker-wasm/glue/uade-include/tk_newcpu_steps.h`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: step-wise replacement for the m68k_go() loop. Included by the patched
 newcpu.c after do_specialties() and m68k_run_1(), so it sees their static helpers. */
#ifndef AURAGO_TK_NEWCPU_STEPS_H
#define AURAGO_TK_NEWCPU_STEPS_H

void tk_m68k_begin (void)
{
  reset_frame_rate_hack ();
  update_68k_cycles ();
}

void tk_m68k_reset_song (void)
{
  uadecore_reset ();
  if (tk_uade_core_cant_play)
	return;
  m68k_reset ();
  customreset ();
}

/* Runs at most `budget` instructions; stops early on reboot or when the core yielded after
 sending a full sound buffer. Returns uadecore_reboot. */
int tk_m68k_run (int budget)
{
  while (budget-- > 0 && uadecore_reboot == 0 && quit_program == 0 && tk_uade_core_yielded == 0) {
	uae_u32 opcode;
	int cycles;
	if (regs.spcflags & SPCFLAG_STOP) {
	    do_specialties ();
	    continue;
	}
	opcode = GET_OPCODE;
	cycles = (*cpufunctbl[opcode])(opcode);
	if (uadecore_time_critical)
	    cycles = 1;
	cycles &= cycles_mask;
	cycles |= cycles_val;
	do_cycles (cycles);
	if (regs.spcflags)
	    do_specialties ();
  }
  return uadecore_reboot;
}

#endif
```

- [ ] **Step 4: Pipes, OS layer, stubs**

Create `tools/tracker-wasm/glue/uade_pipe.c`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: two in-memory pipes between libuade and uadecore, replacing
 unixatomic.c. libuade writes TK_FD_TO_CORE and reads TK_FD_TO_FRONT; uadecore does the
 opposite. A libuade read that finds too few bytes steps the core (tk_uade_core_pump). */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <uade/uade.h>
#include <uade/uadeipc.h>
#include <uade/unixatomic.h>
#include "uade_tk.h"

struct tk_pipe {
  uint8_t *buf;
  size_t head, tail, cap;
};

static struct tk_pipe g_pipes[2];
static uint64_t g_written_front;

static struct tk_pipe *pipe_for(int fd) {
  if (fd == TK_FD_TO_CORE) return &g_pipes[0];
  if (fd == TK_FD_TO_FRONT) return &g_pipes[1];
  return NULL;
}

void tk_pipe_reset(void) {
  for (int i = 0; i < 2; ++i) g_pipes[i].head = g_pipes[i].tail = 0;
}

size_t tk_pipe_available(int fd) {
  const struct tk_pipe *p = pipe_for(fd);
  return p ? p->tail - p->head : 0;
}

uint64_t tk_pipe_written(int fd) { return fd == TK_FD_TO_FRONT ? g_written_front : 0; }

static int pipe_append(struct tk_pipe *p, const uint8_t *src, size_t n) {
  if (p->head == p->tail) p->head = p->tail = 0;
  if (p->tail + n > p->cap && p->head > 0) {
      memmove(p->buf, p->buf + p->head, p->tail - p->head);
      p->tail -= p->head;
      p->head = 0;
  }
  if (p->tail + n > p->cap) {
      size_t cap = p->cap ? p->cap : 65536;
      while (cap < p->tail + n) cap *= 2;
      uint8_t *grown = (uint8_t *)realloc(p->buf, cap);
      if (!grown) return -1;
      p->buf = grown;
      p->cap = cap;
  }
  memcpy(p->buf + p->tail, src, n);
  p->tail += n;
  return 0;
}

static uint32_t be32(const uint8_t *b) {
  return ((uint32_t)b[0] << 24) | ((uint32_t)b[1] << 16) | ((uint32_t)b[2] << 8) | (uint32_t)b[3];
}

/* 1 when a complete message of `type` is queued; with first_only it must be the first message. */
static int scan(int fd, uint32_t type, int first_only) {
  const struct tk_pipe *p = pipe_for(fd);
  if (!p) return 0;
  size_t off = p->head;
  while (p->tail - off >= 8) {
      const uint32_t t = be32(p->buf + off);
      const uint32_t size = be32(p->buf + off + 4);
      if (size > UADE_MAX_MESSAGE_SIZE || p->tail - off - 8 < size) return 0;
      if (t == type) return 1;
      if (first_only) return 0;
      off += 8 + (size_t)size;
  }
  return 0;
}

int tk_pipe_has_message(int fd, uint32_t type) { return scan(fd, type, 1); }
int tk_pipe_has_token(int fd) { return scan(fd, (uint32_t)UADE_COMMAND_TOKEN, 0); }

int uade_atomic_close(int fd) { (void)fd; return 0; }
int uade_atomic_dup2(int oldfd, int newfd) { (void)oldfd; return newfd; }

ssize_t uade_atomic_read(int fd, const void *buf, size_t count) {
  struct tk_pipe *p = pipe_for(fd);
  if (!p) return -1;
  if (p->tail - p->head < count && fd == TK_FD_TO_FRONT) tk_uade_core_pump(count);
  if (p->tail - p->head < count) return 0;
  memcpy((void *)buf, p->buf + p->head, count);
  p->head += count;
  return (ssize_t)count;
}

ssize_t uade_atomic_write(int fd, const void *buf, size_t count) {
  struct tk_pipe *p = pipe_for(fd);
  if (!p) return -1;
  if (count && pipe_append(p, (const uint8_t *)buf, count)) return -1;
  if (fd == TK_FD_TO_FRONT) g_written_front += count;
  return (ssize_t)count;
}

/* Declared in uade.h but not defined anywhere in the UADE tree. */
size_t uade_atomic_fread(void *ptr, size_t size, size_t nmemb, FILE *stream) { return fread(ptr, size, nmemb, stream); }
size_t uade_atomic_fwrite(void *ptr, size_t size, size_t nmemb, FILE *stream) { return fwrite(ptr, size, nmemb, stream); }
```

Create `tools/tracker-wasm/glue/uade_os.c`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: OS layer of the in-process port, replacing unixsupport.c. "Spawning"
 uadecore resets the pipes and tells uade_core.c to (re)start the in-process core. */
#include <stddef.h>
#include <string.h>
#include <sys/types.h>
#include <uade/uadeipc.h>
#include <uade/unixsupport.h>
#include "uade_tk.h"

char *uade_dirname(char *dst, char *src, size_t maxlen) {
  if (maxlen == 0) return dst;
  size_t n = strlen(src);
  if (n >= maxlen) n = maxlen - 1;
  memcpy(dst, src, n);
  dst[n] = 0;
  char *slash = strrchr(dst, '/');
  if (!slash) {
      if (maxlen >= 2) { dst[0] = '.'; dst[1] = 0; }
  } else if (slash == dst) {
      dst[1] = 0;
  } else {
      *slash = 0;
  }
  return dst;
}

int uade_find_amiga_file(char *realname, size_t maxlen, const char *aname, const char *playerdir) {
  (void)realname; (void)maxlen; (void)aname; (void)playerdir;
  return -1; /* Amiga file requests go through tk_uade_request_file() */
}

void uade_arch_kill_and_wait_uadecore(struct uade_ipc *ipc, pid_t *uadepid) {
  (void)ipc;
  if (uadepid) *uadepid = 0;
  tk_pipe_reset();
}

int uade_arch_spawn(struct uade_ipc *ipc, pid_t *uadepid, const char *uadename, const int *keep_fds) {
  (void)uadename; (void)keep_fds;
  tk_pipe_reset();
  uade_set_peer(ipc, 1, TK_FD_TO_FRONT, TK_FD_TO_CORE);
  if (uadepid) *uadepid = 1;
  tk_uade_core_spawned();
  return 0;
}

int uade_filesize(size_t *size, const char *pathname) {
  const long n = tk_vfs_size(pathname);
  if (n < 0) return -1;
  if (size) *size = (size_t)n;
  return 0;
}
```

Create `tools/tracker-wasm/glue/uade_stubs.c`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: state detection and core logging need libzakalwe. The score has state
 detection off (amigasrc/score/config.i: UADE_STATE_DETECTION equ 0), so these are no-ops. */
#include "sysconfig.h"
#include "sysdeps.h"
#include "state_detection.h"
#include "uade_logging.h"

void uade_state_detection_init(const uae_u32 addr, const uae_u32 size) { (void)addr; (void)size; }
int uade_state_detection_step(void) { return 0; }
void uade_logging_flush(void) {}
void uade_logging_str(const char *s) { (void)s; }
```

- [ ] **Step 5: The VFS**

Create `tools/tracker-wasm/glue/uade_vfs.c`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: read-only files for uadecore and libuade. The eagleplayer bundle
 (uade-players.bin, format TKUADEP1) is mounted at /uade. Companion files (TFMX smpl.* and
 others) are matched by base name, case-insensitively. Names a player asks for that nobody
 supplied are collected for TK_STR_MISSING_FILES. All UADE units compile with
 -Dfopen=tk_uade_fopen. */
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include <uade/uade.h>
#include "uade_tk.h"

#define TK_VFS_NAME_MAX 256
#define TK_VFS_MISSING_MAX 16

struct tk_vfs_entry {
  char *path; /* bundle: "/uade/<name>"; companion: base name */
  uint8_t *data;
  size_t size;
  int companion;
};

static struct tk_vfs_entry *g_entries;
static size_t g_count;
static size_t g_cap;
static int g_bundle;
static char g_song_name[TK_VFS_NAME_MAX];
static const uint8_t *g_song_data;
static size_t g_song_size;
static char g_missing[TK_VFS_MISSING_MAX][TK_VFS_NAME_MAX];
static size_t g_missing_count;
static char g_missing_text[TK_VFS_MISSING_MAX * TK_VFS_NAME_MAX];

static int ieq(const char *a, const char *b) { return strcasecmp(a, b) == 0; }

static const char *base_name(const char *p) {
  const char *b = p;
  for (const char *s = p; *s; ++s) {
      if (*s == '/' || *s == '\\' || *s == ':') b = s + 1;
  }
  return b;
}

static uint32_t le16(const uint8_t *b) { return (uint32_t)b[0] | ((uint32_t)b[1] << 8); }
static uint32_t le32(const uint8_t *b) { return le16(b) | (le16(b + 2) << 16); }

static int add_entry(const char *path, const uint8_t *data, size_t size, int companion) {
  if (g_count == g_cap) {
      const size_t cap = g_cap ? g_cap * 2 : 256;
      struct tk_vfs_entry *grown = (struct tk_vfs_entry *)realloc(g_entries, cap * sizeof *grown);
      if (!grown) return -1;
      g_entries = grown;
      g_cap = cap;
  }
  struct tk_vfs_entry *e = &g_entries[g_count];
  e->path = strdup(path);
  e->data = (uint8_t *)malloc(size ? size : 1);
  if (!e->path || !e->data) {
      free(e->path);
      free(e->data);
      return -1;
  }
  if (size) memcpy(e->data, data, size);
  e->size = size;
  e->companion = companion;
  ++g_count;
  return 0;
}

static void drop_entry(size_t i) {
  free(g_entries[i].path);
  free(g_entries[i].data);
  g_entries[i] = g_entries[--g_count];
}

static void drop_where(int companion) {
  for (size_t i = g_count; i-- > 0;) {
      if (g_entries[i].companion == companion) drop_entry(i);
  }
}

static int bundle_fail(void) {
  drop_where(0);
  return -1;
}

int tk_vfs_load_bundle(const uint8_t *data, size_t size) {
  drop_where(0);
  g_bundle = 0;
  if (!data || size < 12 || memcmp(data, "TKUADEP1", 8) != 0) return -1;
  const uint32_t count = le32(data + 8);
  size_t off = 12;
  for (uint32_t i = 0; i < count; ++i) {
      if (off + 2 > size) return bundle_fail();
      const size_t nl = le16(data + off);
      off += 2;
      if (nl == 0 || nl > TK_VFS_NAME_MAX - 8 || off + nl + 8 > size) return bundle_fail();
      char path[TK_VFS_NAME_MAX];
      snprintf(path, sizeof path, "%s/%.*s", TK_UADE_BASE, (int)nl, (const char *)(data + off));
      off += nl;
      const uint32_t at = le32(data + off);
      const uint32_t len = le32(data + off + 4);
      off += 8;
      if (at > size || len > size - at) return bundle_fail();
      if (add_entry(path, data + at, len, 0)) return bundle_fail();
  }
  g_bundle = 1;
  return 0;
}

int tk_vfs_has_bundle(void) { return g_bundle; }

int tk_vfs_put_companion(const char *name, const uint8_t *data, size_t size) {
  const char *b = base_name(name);
  if (!*b || strlen(b) >= TK_VFS_NAME_MAX) return -1;
  for (size_t i = g_count; i-- > 0;) {
      if (g_entries[i].companion && ieq(g_entries[i].path, b)) drop_entry(i);
  }
  return add_entry(b, data, size, 1);
}

void tk_vfs_clear_companions(void) { drop_where(1); }

void tk_vfs_begin_load(const char *song_name, const uint8_t *data, size_t size) {
  snprintf(g_song_name, sizeof g_song_name, "%s", base_name(song_name ? song_name : ""));
  g_song_data = data;
  g_song_size = size;
  g_missing_count = 0;
}

static void note_missing(const char *b) {
  if (!*b) return;
  for (size_t i = 0; i < g_missing_count; ++i) {
      if (ieq(g_missing[i], b)) return;
  }
  if (g_missing_count < TK_VFS_MISSING_MAX) snprintf(g_missing[g_missing_count++], TK_VFS_NAME_MAX, "%s", b);
}

const char *tk_vfs_missing(size_t *len) {
  size_t o = 0;
  for (size_t i = 0; i < g_missing_count; ++i) {
      const size_t n = strlen(g_missing[i]);
      if (i) g_missing_text[o++] = '\n';
      memcpy(g_missing_text + o, g_missing[i], n);
      o += n;
  }
  *len = o;
  return g_missing_text;
}

static const struct tk_vfs_entry *find_bundle(const char *path) {
  for (size_t i = 0; i < g_count; ++i) {
      if (!g_entries[i].companion && strcmp(g_entries[i].path, path) == 0) return &g_entries[i];
  }
  for (size_t i = 0; i < g_count; ++i) {
      if (!g_entries[i].companion && ieq(g_entries[i].path, path)) return &g_entries[i];
  }
  return NULL;
}

static const struct tk_vfs_entry *find_companion(const char *base) {
  for (size_t i = 0; i < g_count; ++i) {
      if (g_entries[i].companion && ieq(g_entries[i].path, base)) return &g_entries[i];
  }
  return NULL;
}

long tk_vfs_size(const char *path) {
  const struct tk_vfs_entry *e = path ? find_bundle(path) : NULL;
  return e ? (long)e->size : -1;
}

FILE *tk_uade_fopen(const char *path, const char *mode) {
  if (!path || !mode || strchr(mode, 'w') || strchr(mode, 'a') || strchr(mode, '+')) return NULL;
  const struct tk_vfs_entry *e = find_bundle(path);
  if (!e || e->size == 0) return NULL;
  return fmemopen(e->data, e->size, "r");
}

struct uade_file *tk_uade_request_file(const char *name) {
  char path[TK_VFS_NAME_MAX * 2];
  if (!name) return uade_empty_file("");
  if (strncasecmp(name, "ENV:", 4) == 0 || strncasecmp(name, "S:", 2) == 0) {
      const int env = strncasecmp(name, "ENV:", 4) == 0;
      snprintf(path, sizeof path, "%s/players/%s/%s", TK_UADE_BASE, env ? "ENV" : "S", name + (env ? 4 : 2));
      const struct tk_vfs_entry *e = find_bundle(path);
      return e ? uade_file(name, e->data, e->size) : uade_empty_file(name);
  }
  const char *b = base_name(name);
  const struct tk_vfs_entry *c = find_companion(b);
  if (c) return uade_file(name, c->data, c->size);
  if (g_song_data && *b && ieq(b, g_song_name)) return uade_file(name, g_song_data, g_song_size);
  note_missing(b);
  return uade_empty_file(name);
}
```

- [ ] **Step 6: The step-wise core**

Create `tools/tracker-wasm/glue/uade_core.c`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: runs uadecore in-process and step-wise. libuade calls
 tk_uade_core_pump() when it waits for core output. Every step either consumes one complete
 batch of frontend messages (gated, so the core never blocks on input) or runs a bounded
 number of 68k instructions. This replaces the uadecore process and its m68k_go() loop. */
#include "sysconfig.h"
#include "sysdeps.h"
#include "options.h"
#include "memory.h"
#include "custom.h"
#include "gensound.h"
#include "sd-sound.h"
#include "audio.h"
#include "uadectl.h"
#include <uade/uadeipc.h>
#include "uade_tk.h"

#define TK_STR2(x) #x
#define TK_STR(x) TK_STR2(x)
#define TK_UADE_RUN_BUDGET 20000  /* 68k instructions per step */
#define TK_UADE_STALL_STEPS 25000 /* steps without new output before the pump gives up */

extern struct audio_channel_data audio_channel[4];
extern unsigned int gui_ledstate;
extern struct uade_ipc uadecore_ipc;
extern int uadecore_read_size;
extern int uadecore_reboot;
extern int tk_uade_core_yielded;
extern int tk_uade_core_cant_play;
int uadecore_main(int argc, char **argv);
void uadecore_logging_flush(void);
void tk_m68k_begin(void);
void tk_m68k_reset_song(void);
int tk_m68k_run(int budget);

unsigned int tk_uade_mute_mask;

enum tk_core_phase { TK_CORE_INIT, TK_CORE_RESPAWN, TK_CORE_RESET, TK_CORE_RSTATE, TK_CORE_RUN, TK_CORE_DEAD };

static enum tk_core_phase g_phase = TK_CORE_INIT;
static int g_booted;
static uint64_t g_output_limit;

void tk_uade_core_yield(void) { tk_uade_core_yielded = 1; }

void tk_uade_core_spawned(void) {
  g_phase = g_booted ? TK_CORE_RESPAWN : TK_CORE_INIT;
  tk_uade_core_yielded = 0;
  tk_uade_core_cant_play = 0;
}

void tk_uade_core_song_defaults(void) { gui_ledstate = 0; }

void tk_uade_core_set_output_limit(uint64_t total_bytes) { g_output_limit = total_bytes; }

/* 1: progress; 0: waiting for frontend input; -1: the core is gone. */
static int core_step(void) {
  switch (g_phase) {
  case TK_CORE_INIT: {
      static char a0[] = "uadecore", a1[] = "-i", a2[] = TK_STR(TK_FD_TO_CORE), a3[] = "-o", a4[] = TK_STR(TK_FD_TO_FRONT);
      char *argv[] = { a0, a1, a2, a3, a4, NULL };
      if (!tk_pipe_has_message(TK_FD_TO_CORE, UADE_COMMAND_CONFIG)) return 0;
      uadecore_main(5, argv);
      tk_m68k_begin();
      g_booted = 1;
      g_phase = TK_CORE_RESET;
      return 1;
  }
  case TK_CORE_RESPAWN: {
      char name[256];
      if (!tk_pipe_has_message(TK_FD_TO_CORE, UADE_COMMAND_CONFIG)) return 0;
      uade_set_peer(&uadecore_ipc, 0, TK_FD_TO_CORE, TK_FD_TO_FRONT);
      if (uade_receive_string(name, UADE_COMMAND_CONFIG, sizeof name, &uadecore_ipc) <= 0) {
          g_phase = TK_CORE_DEAD;
          return -1;
      }
      uadecore_read_size = 0;
      uadecore_reboot = 1;
      g_phase = TK_CORE_RESET;
      return 1;
  }
  case TK_CORE_RESET:
      if (!tk_pipe_has_token(TK_FD_TO_CORE)) return 0;
      tk_uade_core_cant_play = 0;
      tk_m68k_reset_song();
      if (!tk_uade_core_cant_play) g_phase = TK_CORE_RSTATE;
      return 1;
  case TK_CORE_RSTATE:
      if (!tk_pipe_has_token(TK_FD_TO_CORE)) return 0;
      tk_uade_core_yielded = 0;
      uadecore_handle_r_state();
      g_phase = TK_CORE_RUN;
      return 1;
  case TK_CORE_RUN:
      if (tk_m68k_run(TK_UADE_RUN_BUDGET)) {
          uadecore_logging_flush();
          if (uade_send_short_message(UADE_COMMAND_TOKEN, &uadecore_ipc) < 0) {
              g_phase = TK_CORE_DEAD;
              return -1;
          }
          g_phase = TK_CORE_RESET;
      } else if (tk_uade_core_yielded) {
          g_phase = TK_CORE_RSTATE;
      }
      return 1;
  default:
      return -1;
  }
}

int tk_uade_core_pump(size_t need) {
  size_t last = tk_pipe_available(TK_FD_TO_FRONT);
  int idle = 0;
  while (tk_pipe_available(TK_FD_TO_FRONT) < need) {
      if (g_output_limit && tk_pipe_written(TK_FD_TO_FRONT) > g_output_limit) return -1;
      if (core_step() <= 0) return -1;
      const size_t now = tk_pipe_available(TK_FD_TO_FRONT);
      if (now != last) {
          last = now;
          idle = 0;
      } else if (++idle >= TK_UADE_STALL_STEPS) {
          return -1;
      }
  }
  return 0;
}

float tk_uade_channel_level(int channel) {
  if (channel < 0 || channel > 3) return 0.0f;
  const struct audio_channel_data *c = &audio_channel[channel];
  const int s = c->current_sample < 0 ? -c->current_sample : c->current_sample;
  return ((float)s / 128.0f) * ((float)c->vol / 64.0f);
}
```

- [ ] **Step 7: The ABI glue**

Create `tools/tracker-wasm/glue/uade_glue.c`:

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* AuraGo Synth Studio: the tk_* C ABI for UADE 3.05 (plan 0 contract a, engine id 3).
 One wasm instance holds one libuade state and one uadecore, so one song plays at a time;
 a load on another handle stops the first. libuade delivers 16-bit stereo, mixed here to
 float with the stereo width and gain the other engines use. */
#include <ctype.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/types.h>
#include <uade/uade.h>
#include <uade/uadestate.h>
#include "tk_abi.h"
#include "uade_tk.h"
#include "uade_extensions.h"

#define TK_UADE_NAME_MAX 256
#define TK_UADE_MAX_RESTARTS 2
#define TK_UADE_LOAD_SECONDS 20

struct tk_engine {
  int32_t rate;
  int32_t loop;
  int32_t filter;
  int32_t separation;
  int32_t max_seconds;
  int32_t gain_mb;
  int loaded;
  int playing;
  int ended;
  unsigned int mute_mask;
  uint64_t frames_played;
  char name[TK_UADE_NAME_MAX];
  uint8_t *data;
  size_t size;
  int sub_min;
  int sub_max;
  int sub_cur;
  char title[TK_UADE_NAME_MAX];
  char type[32];
  char type_long[TK_UADE_NAME_MAX];
  char tracker[TK_UADE_NAME_MAX];
  int16_t pcm[TK_MAX_FRAMES * 2];
  float out[TK_MAX_FRAMES * 2];
  float vu[TK_MAX_VU_CHANNELS * 2];
};

static uint8_t g_io[TK_IO_BYTES];
static struct uade_state *g_state;
static tk_engine *g_owner;

#define TK_NEED_SONG(h) do { if (!(h)) return TK_E_ARG; if (!(h)->loaded) return TK_E_STATE; } while (0)

static int32_t put_bytes(const char *s, size_t n) {
  if (n > TK_IO_BYTES) n = TK_IO_BYTES;
  memcpy(g_io, s, n);
  return (int32_t)n;
}

static int32_t put_str(const char *s) { return put_bytes(s, strlen(s)); }

/* Amiga strings are Latin-1; the ABI speaks UTF-8. */
static int32_t put_latin1(const char *s) {
  size_t o = 0;
  for (const unsigned char *p = (const unsigned char *)s; *p && o + 2 <= TK_IO_BYTES; ++p) {
      if (*p < 0x80) {
          g_io[o++] = *p;
      } else {
          g_io[o++] = (uint8_t)(0xC0 | (*p >> 6));
          g_io[o++] = (uint8_t)(0x80 | (*p & 0x3F));
      }
  }
  return (int32_t)o;
}

static const char *filter_name(int32_t filter) {
  if (filter == 0 || filter == 4) return "none";
  return filter == 3 ? "a1200" : "a500";
}

static int ensure_state(void) {
  if (g_state) return 0;
  struct uade_config *uc = uade_new_config();
  if (!uc) return -1;
  uade_config_set_option(uc, UC_BASE_DIR, TK_UADE_BASE);
  uade_config_set_option(uc, UC_NO_CONTENT_DB, NULL);
  uade_config_set_option(uc, UC_ONE_SUBSONG, NULL);
  uade_config_set_option(uc, UC_DISABLE_TIMEOUTS, NULL);
  g_state = uade_new_state(uc);
  free(uc);
  return g_state ? 0 : -1;
}

static void drop_state(void) {
  if (!g_state) return;
  g_state->song.state = UADE_STATE_INVALID;
  uade_cleanup_state(g_state);
  g_state = NULL;
}

static void stop_owner(void) {
  if (g_owner && g_state && uade_stop(g_state) < 0) drop_state();
  if (g_owner) g_owner->loaded = 0;
  g_owner = NULL;
}

static void reset_play(tk_engine *h) {
  h->playing = 0;
  h->ended = 0;
  h->frames_played = 0;
}

static void read_info(tk_engine *h) {
  const struct uade_song_info *info = uade_get_song_info(g_state);
  h->sub_min = info->subsongs.min;
  h->sub_max = info->subsongs.max < info->subsongs.min ? info->subsongs.min : info->subsongs.max;
  h->sub_cur = info->subsongs.cur;
  if (h->sub_cur < h->sub_min || h->sub_cur > h->sub_max) h->sub_cur = h->sub_min;
  snprintf(h->title, sizeof h->title, "%s", info->modulename);
  snprintf(h->type_long, sizeof h->type_long, "%s", info->formatname[0] ? info->formatname : info->playername);
  snprintf(h->tracker, sizeof h->tracker, "%s", info->playername);
  size_t n = 0;
  for (const char *p = info->detectioninfo.ext; *p && n + 1 < sizeof h->type; ++p) h->type[n++] = (char)tolower((unsigned char)*p);
  h->type[n] = 0;
  if (!n) snprintf(h->type, sizeof h->type, "uade");
}

/* subsong -1 plays UADE's default subsong. A load that yields 20 s of audio before the player
 reports its subsongs is treated as unplayable. */
static int32_t play_song(tk_engine *h, int subsong) {
  char freq[16];
  if (ensure_state()) return TK_E_INTERNAL;
  snprintf(freq, sizeof freq, "%d", (int)h->rate);
  uade_config_set_option(&g_state->extraconfig, UC_FREQUENCY, freq);
  uade_config_set_option(&g_state->extraconfig, UC_FILTER_TYPE, filter_name(h->filter));
  tk_vfs_begin_load(h->name, h->data, h->size);
  tk_uade_core_song_defaults();
  tk_uade_mute_mask = h->mute_mask;
  tk_uade_core_set_output_limit(tk_pipe_written(TK_FD_TO_FRONT) + (uint64_t)TK_UADE_LOAD_SECONDS * (uint64_t)h->rate * 4u);
  const int r = uade_play_from_buffer(h->name, h->data, h->size, subsong, g_state);
  tk_uade_core_set_output_limit(0);
  if (r == 1) {
      read_info(h);
      h->loaded = 1;
      g_owner = h;
      return TK_OK;
  }
  if (r < 0) drop_state();
  h->loaded = 0;
  return TK_E_FORMAT;
}

static int restart_song(tk_engine *h) {
  stop_owner();
  h->frames_played = 0;
  return play_song(h, h->sub_cur) == TK_OK;
}

static void mix(tk_engine *h, int32_t n) {
  const float gain = (float)(pow(10.0, h->gain_mb / 2000.0) / 32768.0);
  const float width = (float)h->separation / 100.0f;
  for (int32_t i = 0; i < n; ++i) {
      const float l = (float)h->pcm[i * 2] * gain;
      const float r = (float)h->pcm[i * 2 + 1] * gain;
      const float m = (l + r) * 0.5f;
      const float s = (l - r) * 0.5f * width;
      h->out[i * 2] = m + s;
      h->out[i * 2 + 1] = m - s;
  }
}

/* Paula pans hard: channels 0 and 3 left, 1 and 2 right; the width spreads them like mix(). */
static void fill_vu(tk_engine *h) {
  if (!h->playing || h->ended) return;
  const float width = (float)h->separation / 100.0f;
  const float own = (1.0f + width) * 0.5f;
  const float other = fabsf(1.0f - width) * 0.5f;
  for (int c = 0; c < 4; ++c) {
      const float level = (h->mute_mask & (1u << c)) ? 0.0f : tk_uade_channel_level(c);
      const int left = (c == 0 || c == 3);
      h->vu[c * 2] = level * (left ? own : other);
      h->vu[c * 2 + 1] = level * (left ? other : own);
  }
}

TK_EXPORT int32_t tk_abi_version(void) { return TK_ABI_VERSION; }
TK_EXPORT int32_t tk_engine_id(void) { return TK_ENGINE_UADE; }
TK_EXPORT void *tk_alloc(int32_t size) { return malloc(size > 0 ? (size_t)size : 1u); }
TK_EXPORT void tk_free(void *p) { free(p); }
TK_EXPORT uint8_t *tk_io_ptr(void) { return g_io; }

TK_EXPORT tk_engine *tk_create(int32_t rate) {
  if (rate < TK_MIN_RATE || rate > TK_MAX_RATE) return NULL;
  tk_engine *h = (tk_engine *)calloc(1, sizeof(tk_engine));
  if (!h) return NULL;
  h->rate = rate;
  h->loop = 1;
  h->filter = 1;
  h->separation = 100;
  h->max_seconds = 900;
  snprintf(h->name, sizeof h->name, "module");
  return h;
}

TK_EXPORT void tk_destroy(tk_engine *h) {
  if (!h) return;
  if (g_owner == h) stop_owner();
  free(h->data);
  free(h);
}

TK_EXPORT int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags) {
  if (!h || !data || len <= 0) return TK_E_ARG;
  if (flags & TK_LOAD_EDITOR) return TK_E_NOT_EDITABLE;
  if (flags) return TK_E_ARG;
  if (!tk_vfs_has_bundle()) return TK_E_STATE;
  stop_owner();
  free(h->data);
  h->data = (uint8_t *)malloc((size_t)len);
  h->size = h->data ? (size_t)len : 0;
  h->loaded = 0;
  if (!h->data) return TK_E_NOMEM;
  memcpy(h->data, data, (size_t)len);
  reset_play(h);
  return play_song(h, -1);
}

TK_EXPORT int32_t tk_render(tk_engine *h, int32_t frames) {
  if (!h || frames < 0 || frames > TK_MAX_FRAMES) return TK_E_ARG;
  memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
  memset(h->vu, 0, sizeof h->vu);
  if (!h->loaded || g_owner != h || !h->playing || h->ended) return 0;
  const uint64_t cap = (uint64_t)h->max_seconds * (uint64_t)h->rate;
  int32_t produced = 0;
  int restarts = 0;
  while (produced < frames) {
      int32_t want = frames - produced;
      if (!h->loop) {
          if (h->frames_played >= cap) { h->ended = 1; break; }
          if (h->frames_played + (uint64_t)want > cap) want = (int32_t)(cap - h->frames_played);
      }
      const ssize_t got = uade_read(h->pcm + (size_t)produced * 2, (size_t)want * 4u, g_state);
      const int32_t n = got > 0 ? (int32_t)(got / 4) : 0;
      produced += n;
      h->frames_played += (uint64_t)n;
      if (n > 0) restarts = 0;
      if (got == (ssize_t)want * 4) continue;
      /* fewer bytes: UADE reported the song end (or failed) */
      if (got >= 0 && h->loop && restarts < TK_UADE_MAX_RESTARTS) {
          ++restarts;
          if (restart_song(h)) continue;
      }
      h->ended = 1;
      break;
  }
  mix(h, produced);
  fill_vu(h);
  if (h->ended) h->playing = 0;
  return produced;
}

TK_EXPORT float *tk_out_ptr(tk_engine *h) { return h ? h->out : NULL; }
TK_EXPORT float *tk_vu_ptr(tk_engine *h) { return h ? h->vu : NULL; }

TK_EXPORT int32_t tk_set_playing(tk_engine *h, int32_t playing) {
  TK_NEED_SONG(h);
  if (playing && h->ended) return TK_E_STATE;
  h->playing = playing != 0;
  return TK_OK;
}

TK_EXPORT int32_t tk_is_ended(tk_engine *h) { TK_NEED_SONG(h); return h->ended ? 1 : 0; }
TK_EXPORT int32_t tk_get_order(tk_engine *h) { TK_NEED_SONG(h); return 0; }
TK_EXPORT int32_t tk_get_row(tk_engine *h) { TK_NEED_SONG(h); return 0; }
TK_EXPORT int32_t tk_get_pattern(tk_engine *h) { TK_NEED_SONG(h); return -1; }
TK_EXPORT int32_t tk_get_speed(tk_engine *h) { TK_NEED_SONG(h); return 0; }

TK_EXPORT double tk_get_tempo(tk_engine *h) {
  if (!h) return TK_E_ARG;
  if (!h->loaded) return TK_E_STATE;
  return 0.0;
}

TK_EXPORT int32_t tk_get_num_channels(tk_engine *h) { TK_NEED_SONG(h); return 4; }

TK_EXPORT double tk_get_position_seconds(tk_engine *h) {
  if (!h) return TK_E_ARG;
  if (!h->loaded) return TK_E_STATE;
  return (double)h->frames_played / (double)h->rate;
}

TK_EXPORT double tk_get_duration_seconds(tk_engine *h) {
  if (!h) return TK_E_ARG;
  if (!h->loaded) return TK_E_STATE;
  return -1.0;
}

TK_EXPORT int32_t tk_get_num_subsongs(tk_engine *h) { TK_NEED_SONG(h); return h->sub_max - h->sub_min + 1; }

TK_EXPORT int32_t tk_select_subsong(tk_engine *h, int32_t subsong) {
  TK_NEED_SONG(h);
  if (subsong < 0 || subsong > h->sub_max - h->sub_min) return TK_E_RANGE;
  const int playing = h->playing;
  stop_owner();
  reset_play(h);
  const int32_t r = play_song(h, h->sub_min + subsong);
  if (r == TK_OK) h->playing = playing;
  return r;
}

TK_EXPORT int32_t tk_get_subsong(tk_engine *h) { TK_NEED_SONG(h); return h->sub_cur - h->sub_min; }
TK_EXPORT int32_t tk_seek_seconds(tk_engine *h, double seconds) { (void)seconds; TK_NEED_SONG(h); return TK_E_UNSUPPORTED; }
TK_EXPORT int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row) { (void)order; (void)row; TK_NEED_SONG(h); return TK_E_UNSUPPORTED; }

TK_EXPORT int32_t tk_get_string(tk_engine *h, int32_t key) {
  if (key == TK_STR_EXTENSIONS) return put_str(TK_UADE_EXTENSIONS);
  if (!h) return TK_E_ARG;
  if (key == TK_STR_MISSING_FILES) {
      size_t n = 0;
      const char *s = tk_vfs_missing(&n);
      return put_bytes(s, n);
  }
  if (!h->loaded) return TK_E_STATE;
  switch (key) {
  case TK_STR_TITLE: return h->title[0] ? put_latin1(h->title) : put_str(h->name);
  case TK_STR_TYPE: return put_str(h->type);
  case TK_STR_TYPE_LONG: return put_latin1(h->type_long);
  case TK_STR_TRACKER: return put_latin1(h->tracker);
  case TK_STR_ARTIST:
  case TK_STR_MESSAGE:
  case TK_STR_SAMPLE_NAMES:
  case TK_STR_INSTRUMENT_NAMES:
  case TK_STR_SUBSONG_NAMES:
  case TK_STR_WARNINGS:
      return 0;
  default:
      return TK_E_ARG;
  }
}

TK_EXPORT int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value) {
  if (!h) return TK_E_ARG;
  switch (ctl) {
  case TK_CTL_LOOP:
      if (value != 0 && value != 1) return TK_E_RANGE;
      h->loop = value;
      return TK_OK;
  case TK_CTL_AMIGA_FILTER:
      if (value < 0 || value > 4) return TK_E_RANGE;
      h->filter = value;
      if (h->loaded && g_owner == h && g_state) {
          uade_config_set_option(&g_state->extraconfig, UC_FILTER_TYPE, filter_name(value));
          uade_config_set_option(&g_state->config, UC_FILTER_TYPE, filter_name(value));
          uade_set_filter_state(g_state, g_state->config.led_state);
      }
      return TK_OK;
  case TK_CTL_STEREO_SEPARATION:
      if (value < 0 || value > 200) return TK_E_RANGE;
      h->separation = value;
      return TK_OK;
  case TK_CTL_MAX_SECONDS:
      if (value < 1 || value > 86400) return TK_E_RANGE;
      h->max_seconds = value;
      return TK_OK;
  case TK_CTL_GAIN_MB:
      if (value < -2000 || value > 1000) return TK_E_RANGE;
      h->gain_mb = value;
      return TK_OK;
  default:
      return TK_E_ARG;
  }
}

TK_EXPORT int32_t tk_get_ctl(tk_engine *h, int32_t ctl) {
  if (!h) return TK_CTL_INVALID;
  switch (ctl) {
  case TK_CTL_LOOP: return h->loop;
  case TK_CTL_AMIGA_FILTER: return h->filter;
  case TK_CTL_STEREO_SEPARATION: return h->separation;
  case TK_CTL_MAX_SECONDS: return h->max_seconds;
  case TK_CTL_GAIN_MB: return h->gain_mb;
  default: return TK_CTL_INVALID;
  }
}

TK_EXPORT int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute) {
  if (!h) return TK_E_ARG;
  if (channel < 0 || channel > 3) return TK_E_RANGE;
  if (mute) h->mute_mask |= 1u << channel;
  else h->mute_mask &= ~(1u << channel);
  if (g_owner == h) tk_uade_mute_mask = h->mute_mask;
  return TK_OK;
}

static int copy_name(char *dst, const uint8_t *name, int32_t len) {
  if (!name || len <= 0 || len >= TK_UADE_NAME_MAX - 1) return -1;
  memcpy(dst, name, (size_t)len);
  dst[len] = 0;
  return memchr(dst, 0, (size_t)len) ? -1 : 0;
}

TK_EXPORT int32_t tk_set_filename(tk_engine *h, const uint8_t *name, int32_t len) {
  char tmp[TK_UADE_NAME_MAX];
  if (!h || copy_name(tmp, name, len)) return TK_E_ARG;
  const char *b = tmp;
  for (const char *p = tmp; *p; ++p) {
      if (*p == '/' || *p == '\\' || *p == ':') b = p + 1;
  }
  if (!*b) return TK_E_ARG;
  snprintf(h->name, sizeof h->name, "%s", b);
  return TK_OK;
}

TK_EXPORT int32_t tk_add_file(tk_engine *h, const uint8_t *name, int32_t name_len, const uint8_t *data, int32_t len) {
  char tmp[TK_UADE_NAME_MAX];
  if (!h || !data || len < 0 || copy_name(tmp, name, name_len)) return TK_E_ARG;
  if (strcmp(tmp, TK_UADE_BUNDLE_NAME) == 0) return tk_vfs_load_bundle(data, (size_t)len) ? TK_E_FORMAT : TK_OK;
  return tk_vfs_put_companion(tmp, data, (size_t)len) ? TK_E_NOMEM : TK_OK;
}

TK_EXPORT int32_t tk_clear_files(tk_engine *h) {
  if (!h) return TK_E_ARG;
  tk_vfs_clear_companions();
  return TK_OK;
}
```

- [ ] **Step 8: The export list**

Create `tools/tracker-wasm/exports-uade.txt`:

```
# uade only (plan 5); the common set is exports-common.txt
tk_set_filename
tk_add_file
tk_clear_files
```

- [ ] **Step 9: Build script: the engine table**

In `scripts/build-tracker-vendor.mjs`, replace the whole `const ENGINES = { … };` block (the three lines starting at `const ENGINES = {`) with:

```js
const ENGINES = {
  openmpt: { id: 1, file: 'openmpt.wasm', exports: ['exports-common.txt', 'exports-openmpt.txt'], maxBytes: 4 * 1024 * 1024, initialMemory: 33554432, exceptions: true },
  hvl: { id: 2, file: 'hvl.wasm', exports: ['exports-common.txt'], maxBytes: 256 * 1024, initialMemory: 16777216, exceptions: false },
  uade: { id: 3, file: 'uade.wasm', exports: ['exports-common.txt', 'exports-uade.txt'], maxBytes: 2 * 1024 * 1024, initialMemory: 33554432, exceptions: false }
};
```

- [ ] **Step 10: Build script: arguments**

Replace the whole `function parseArgs(argv) { … }` with:

```js
function parseArgs(argv) {
  const o = { mode: 'build', engine: null, referenceHvl: null, referenceUade: null, referenceBencode: null, uadeSrc: null, bencodeSrc: null, out: null, players: true };
  const abs = (v) => { if (!v) throw new Error('missing value after ' + argv[argv.indexOf(v) - 1]); return path.resolve(v); };
  for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--check') o.mode = 'check';
      else if (a === '--rebuild-check') o.mode = 'rebuild-check';
      else if (a === '--prepare') o.mode = 'prepare';
      else if (a === '--toolchain') o.mode = 'toolchain';
      else if (a === '--pin') o.mode = 'pin';
      else if (a === '--verify-sources') o.mode = 'verify-sources';
      else if (a === '--engine') o.engine = argv[++i];
      else if (a === '--reference-hvl') o.referenceHvl = argv[++i];
      else if (a === '--reference-uade') o.referenceUade = abs(argv[++i]);
      else if (a === '--reference-bencode') o.referenceBencode = abs(argv[++i]);
      else if (a === '--uade-src') o.uadeSrc = abs(argv[++i]);
      else if (a === '--bencode-src') o.bencodeSrc = abs(argv[++i]);
      else if (a === '--out') o.out = abs(argv[++i]);
      else if (a === '--no-players') o.players = false;
      else throw new Error('unknown argument: ' + a);
  }
  if (o.engine && !ENGINES[o.engine]) throw new Error('unknown engine: ' + o.engine);
  if (!!o.uadeSrc !== !!o.bencodeSrc) throw new Error('--uade-src and --bencode-src must be given together');
  return o;
}
```

- [ ] **Step 11: Build script: the uade section**

Insert this block directly above the line `// ---- licences and manifest ---------------------------------------------------------------------`:

```js
// ---- uade (plan 5) -----------------------------------------------------------------------------
// UADE 3.05 runs in-process: libuade and uadecore share one wasm and talk over in-memory pipes
// (tools/tracker-wasm/glue/uade_*.c). Inputs come from the pinned GitLab archives, or from local
// checkouts (--uade-src/--bencode-src; used by the spike and by --verify-sources). Text files are
// normalised to LF, so both origins give the same tree and the same build.

const UADE_VERSION = '3.05';
const UADE_PATCH = 'patches/uade-3.05.json';
const UADE_GLUE_INC = path.join(GLUE, 'uade-include');
const UADE_PLAYERS_FILE = 'uade-players.bin';
const UADE_PLAYERS_MAX = 4 * 1024 * 1024;
const UADE_NAME_MAX = 248;
const SOURCES_ZIP = 'sources.zip';
const UADE_GLUE_C = ['uade_pipe.c', 'uade_os.c', 'uade_vfs.c', 'uade_core.c', 'uade_stubs.c', 'uade_glue.c'];
const UADE_CORE_C = ['newcpu.c', 'memory.c', 'custom.c', 'cia.c', 'audio.c', 'compiler.c', 'missing.c', 'sd-sound-generic.c',
  'md-support.c', 'cfgfile.c', 'fpp.c', 'debug.c', 'readcpu.c', 'uade.c', 'uademain.c', 'sinctable.c', 'text_scope.c', 'write_audio.c'];
const UADE_LIB_C = ['uadeipc.c', 'amifilemagic.c', 'eagleplayer.c', 'effects.c', 'uadecontrol.c', 'uadeconf.c', 'uadestate.c',
  'uadeutils.c', 'md5.c', 'rmc.c', 'songdb.c', 'songinfo.c', 'vparray.c', 'support.c', 'fifo.c'];
const UADE_ROOT_FILES = ['COPYING', 'COPYING.GPL', 'COPYING.LGPL', 'version', 'eagleplayer.conf', 'uaerc'];

let ARGS = null; // set by main(); read by prepareUade() and buildEngine()

const uadeWanted = (rel) => UADE_ROOT_FILES.includes(rel) || /^src\/[^/]+$/.test(rel)
  || /^(src\/include|src\/frontends\/common|src\/frontends\/include|amigasrc\/score|players)\//.test(rel);
const bencodeWanted = (rel) => ['bencode.c', 'include/bencodetools/bencode.h', 'LICENSE'].includes(rel);
const byName = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const isText = (buf) => !buf.subarray(0, 8000).includes(0);
const normalise = (buf) => (isText(buf) && buf.includes(13) ? Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : buf);

function listFiles(dir, base) {
  const out = [];
  const at = base ? path.join(dir, ...base.split('/')) : dir;
  for (const ent of fs.readdirSync(at, { withFileTypes: true })) {
      if (ent.name === '.git') continue;
      const rel = base ? base + '/' + ent.name : ent.name;
      if (ent.isDirectory()) out.push(...listFiles(dir, rel));
      else if (ent.isFile()) out.push(rel);
  }
  return out.sort();
}

// Tracked files of a git checkout (untracked build leftovers must not change the tree), else all files.
function trackedFiles(dir) {
  if (fs.existsSync(path.join(dir, '.git'))) {
      const res = spawnSync('git', ['-C', dir, 'ls-files', '-z'], { encoding: 'utf8', windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
      if (res.status === 0) return res.stdout.split('\0').filter(Boolean).sort();
  }
  return listFiles(dir);
}

function treeMap(dir, wanted) {
  const map = new Map();
  for (const rel of trackedFiles(dir)) {
      if (!wanted(rel)) continue;
      const file = path.join(dir, ...rel.split('/'));
      if (fs.existsSync(file) && fs.statSync(file).isFile()) map.set(rel, normalise(fs.readFileSync(file)));
  }
  return map;
}

function treeDigest(map) {
  const h = createHash('sha256');
  for (const rel of [...map.keys()].sort()) h.update(rel + '\0' + sha256(map.get(rel)) + '\n');
  return h.digest('hex');
}

function treeDiff(a, b) {
  const out = [];
  for (const rel of new Set([...a.keys(), ...b.keys()])) {
      const x = a.get(rel), y = b.get(rel);
      if (!x || !y || !x.equals(y)) out.push(rel);
  }
  return out.sort();
}

function writeTree(map, dir) {
  for (const [rel, buf] of map) {
      const f = path.join(dir, ...rel.split('/'));
      mkdirp(path.dirname(f));
      fs.writeFileSync(f, buf);
  }
}

function extractArchive(key, s, buf) {
  const dir = path.join(CACHE, 'src', key + '-' + s.commit.slice(0, 12) + '-archive');
  const marker = path.join(dir, '.complete');
  if (!fs.existsSync(marker) || fs.readFileSync(marker, 'utf8').trim() !== sha256(buf)) {
      fs.rmSync(dir, { recursive: true, force: true });
      mkdirp(dir);
      untar(zlib.gunzipSync(buf), dir);
      fs.writeFileSync(marker, sha256(buf) + '\n');
  }
  const tops = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.isDirectory());
  if (tops.length !== 1) throw new Error(key + ' archive: expected one top directory, found ' + tops.length);
  return path.join(dir, tops[0].name);
}

async function uadeInputs() {
  if (ARGS && ARGS.uadeSrc) {
      return { uade: treeMap(ARGS.uadeSrc, uadeWanted), bencode: treeMap(ARGS.bencodeSrc, bencodeWanted), origin: 'local' };
  }
  const out = {};
  for (const [key, wanted] of [['uade', uadeWanted], ['bencodetools', bencodeWanted]]) {
      const s = SOURCES[key];
      if (!s || !s.sha256 || !s.tree) throw new Error('sources.json: ' + key + ' is not pinned; run --pin --reference-uade <checkout> --reference-bencode <checkout>, or pass --uade-src and --bencode-src');
      const buf = await fetchVerified(s.url, s.sha256, path.join(CACHE, 'dl', key + '-' + s.commit + '.tar.gz'));
      const map = treeMap(extractArchive(key, s, buf), wanted);
      if (treeDigest(map) !== s.tree) throw new Error(key + ': extracted tree ' + treeDigest(map) + ' differs from the pinned tree ' + s.tree);
      out[key] = map;
  }
  return { uade: out.uade, bencode: out.bencodetools, origin: 'pinned' };
}

async function pinUade(refUade, refBencode) {
  if (!refUade || !refBencode || !fs.existsSync(refUade) || !fs.existsSync(refBencode)) {
      throw new Error('--pin needs --reference-uade <checkout of ' + (SOURCES.uade || {}).commit + '> and --reference-bencode <checkout of ' + (SOURCES.bencodetools || {}).commit + '>');
  }
  for (const [key, ref, wanted] of [['uade', refUade, uadeWanted], ['bencodetools', refBencode, bencodeWanted]]) {
      const s = SOURCES[key];
      if (!s) throw new Error('sources.json has no ' + key + ' entry');
      const buf = await fetchVerified(s.url, null, path.join(CACHE, 'dl', key + '-' + s.commit + '.tar.gz'));
      const got = treeMap(extractArchive(key, s, buf), wanted);
      const diff = treeDiff(got, treeMap(ref, wanted));
      if (diff.length) throw new Error(key + ': the archive differs from the reference checkout in ' + diff.length + ' file(s): ' + diff.slice(0, 10).join(', '));
      s.sha256 = sha256(buf);
      s.tree = treeDigest(got);
  }
  fs.writeFileSync(SOURCES_FILE, JSON.stringify(SOURCES, null, 2) + '\n');
  console.log('pinned uade ' + SOURCES.uade.sha256 + ' and bencodetools ' + SOURCES.bencodetools.sha256 + ' in tools/tracker-wasm/sources.json');
}

// build68k and gencpu run as emscripten node programs (NODERAWFS: real files relative to src/).
async function generateCpu(p) {
  const src = path.join(p.root, 'src');
  const toolDir = path.join(p.dir, 'tools');
  mkdirp(toolDir);
  const flags = ['-O1', '-std=gnu11', '-w', '-D_GNU_SOURCE', '-I' + UADE_GLUE_INC, '-I' + src, '-I' + path.join(src, 'include'),
      '-I' + path.join(src, 'frontends', 'include'), '-sNODERAWFS=1', '-sEXIT_RUNTIME=1', '-sSINGLE_FILE=1', '-sALLOW_MEMORY_GROWTH=1'];
  const run = (js) => {
      const res = spawnSync(process.execPath, [js], { cwd: src, encoding: 'utf8', maxBuffer: 256 * 1024 * 1024, windowsHide: true });
      if (res.status !== 0) throw new Error(path.basename(js) + ' exited ' + res.status + ': ' + String(res.stderr || res.error).slice(-4000));
      return lf(res.stdout);
  };
  await runEmcc([...flags, 'build68k.c', '-o', path.join(toolDir, 'build68k.js')], src);
  fs.writeFileSync(path.join(src, 'cpudefs.c'), run(path.join(toolDir, 'build68k.js')));
  await runEmcc([...flags, 'gencpu.c', 'readcpu.c', 'missing.c', 'cpudefs.c', '-o', path.join(toolDir, 'gencpu.js')], src);
  fs.writeFileSync(path.join(src, 'cpuemu.c'), run(path.join(toolDir, 'gencpu.js')));
  for (const f of ['cpudefs.c', 'cpuemu.c', 'cpustbl.c', 'cputbl.h']) {
      const file = path.join(src, f);
      if (!fs.existsSync(file) || fs.statSync(file).size === 0) throw new Error('UADE CPU generator did not write ' + f);
  }
}

// TK_STR_EXTENSIONS: every eagleplayer.conf prefix, lower case, sorted, ';'-joined.
function uadeExtensionsHeader(conf) {
  const set = new Set();
  for (const line of conf.split('\n')) {
      if (/^\s*(#|comment:)/i.test(line)) continue;
      const m = /(?:^|\s)prefixes=(\S+)/.exec(line);
      if (!m) continue;
      for (const part of m[1].split(',')) {
          const e = part.trim().toLowerCase();
          if (/^[a-z0-9_.+-]+$/.test(e)) set.add(e);
      }
  }
  if (!set.size) throw new Error('eagleplayer.conf lists no prefixes');
  return '/* Generated by scripts/build-tracker-vendor.mjs from UADE eagleplayer.conf; do not edit. */\n'
      + '#define TK_UADE_EXTENSIONS "' + [...set].sort().join(';') + '"\n';
}

async function prepareUade() {
  const inputs = await uadeInputs();
  const patchText = readText(path.join(TOOLS, UADE_PATCH));
  const key = sha256(Buffer.from([treeDigest(inputs.uade), treeDigest(inputs.bencode), patchText, EMSDK_VERSION].join('\n'))).slice(0, 12);
  const dir = path.join(CACHE, 'src', 'uade-' + UADE_VERSION + '-' + key);
  const p = { dir, root: path.join(dir, 'work', 'uade'), bencode: path.join(dir, 'work', 'bencodetools'), gen: path.join(dir, 'gen'), inputs };
  if (fs.existsSync(path.join(dir, '.complete'))) return p;
  fs.rmSync(dir, { recursive: true, force: true });
  writeTree(inputs.uade, p.root);
  writeTree(inputs.bencode, p.bencode);
  applyPatches(p.root, JSON.parse(patchText));
  await generateCpu(p);
  mkdirp(p.gen);
  fs.writeFileSync(path.join(p.gen, 'uade_extensions.h'), uadeExtensionsHeader(readText(path.join(p.root, 'eagleplayer.conf'))));
  fs.writeFileSync(path.join(dir, '.complete'), inputs.origin + '\n');
  return p;
}

function uadeUnits(p) {
  const src = path.join(p.root, 'src');
  const incs = [UADE_GLUE_INC, src, path.join(src, 'include'), path.join(src, 'frontends', 'include'), path.join(src, 'frontends', 'common'),
      path.join(p.bencode, 'include'), p.gen, GLUE].map((d) => '-I' + d);
  const flags = [OPT, '-std=gnu11', '-fno-strict-aliasing', '-w', '-DNDEBUG', '-D_GNU_SOURCE', '-DAURAGO_TRACKER_WASM', '-Dfopen=tk_uade_fopen',
      '-Wno-error=implicit-function-declaration', '-Wno-error=int-conversion', '-Wno-error=incompatible-pointer-types',
      '-Wno-error=implicit-int', '-Wno-error=return-type', '-Wno-error=incompatible-function-pointer-types', ...incs,
      ...prefixMaps([[p.root, '/src/uade'], [p.bencode, '/src/bencodetools'], [p.gen, '/src/gen'], [GLUE, '/src/glue']])];
  const units = [];
  const add = (file, key, extra) => units.push({ file, key, flags: extra ? [...flags, ...extra] : flags });
  for (const f of UADE_CORE_C) add(path.join(src, f), 'uade/src/' + f);
  add(path.join(src, 'cpudefs.c'), 'uade/gen/cpudefs.c');
  add(path.join(src, 'cpustbl.c'), 'uade/gen/cpustbl.c');
  for (let n = 1; n <= 8; n++) add(path.join(src, 'cpuemu.c'), 'uade/gen/cpuemu.c#' + n, ['-DPART_' + n]);
  for (const f of UADE_LIB_C) add(path.join(src, 'frontends', 'common', f), 'uade/common/' + f);
  add(path.join(p.bencode, 'bencode.c'), 'bencodetools/bencode.c');
  for (const f of UADE_GLUE_C) add(path.join(GLUE, f), 'glue/' + f);
  return units;
}

function uadeSaltTexts(p) {
  return [
      readText(path.join(TOOLS, UADE_PATCH)),
      ...listFiles(UADE_GLUE_INC).map((r) => r + '\n' + readText(path.join(UADE_GLUE_INC, ...r.split('/')))),
      readText(path.join(p.gen, 'uade_extensions.h'))
  ];
}

// TKUADEP1: magic, u32 LE count, per entry (u16 LE name length, UTF-8 name, u32 LE offset, u32 LE length), data.
function uadePlayersBundle(p) {
  const take = (rel) => { const b = p.inputs.uade.get(rel); if (!b) throw new Error('UADE tree lacks ' + rel); return b; };
  const entries = [];
  for (const [rel, buf] of p.inputs.uade) if (rel.startsWith('players/')) entries.push([rel, buf]);
  entries.push(['score', take('amigasrc/score/score')], ['eagleplayer.conf', take('eagleplayer.conf')], ['uaerc', take('uaerc')]);
  entries.sort(byName);
  let headerLen = 12;
  for (const [name] of entries) {
      const n = Buffer.byteLength(name, 'utf8');
      if (n > UADE_NAME_MAX) throw new Error('bundle name too long: ' + name);
      headerLen += 2 + n + 8;
  }
  const total = headerLen + entries.reduce((s, e) => s + e[1].length, 0);
  if (total > UADE_PLAYERS_MAX) throw new Error(UADE_PLAYERS_FILE + ' would be ' + total + ' bytes, limit ' + UADE_PLAYERS_MAX);
  const out = Buffer.alloc(total);
  out.write('TKUADEP1', 0, 'latin1');
  out.writeUInt32LE(entries.length, 8);
  let h = 12, d = headerLen;
  for (const [name, buf] of entries) {
      const nb = Buffer.from(name, 'utf8');
      out.writeUInt16LE(nb.length, h); h += 2;
      nb.copy(out, h); h += nb.length;
      out.writeUInt32LE(d, h); out.writeUInt32LE(buf.length, h + 4); h += 8;
      buf.copy(out, d); d += buf.length;
  }
  return out;
}

// ---- uade: GPL corresponding source ------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Deterministic STORE zip: sorted entries, fixed date 2000-01-01, UTF-8 flag.
function zipStore(files) {
  const DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
      const nb = Buffer.from(name, 'utf8');
      const crc = crc32(data);
      const lh = Buffer.alloc(30);
      lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
      lh.writeUInt16LE(0, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
      lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26); lh.writeUInt16LE(0, 28);
      parts.push(lh, nb, data);
      const ch = Buffer.alloc(46);
      ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
      ch.writeUInt16LE(0, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
      ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28);
      ch.writeUInt32LE(off, 42);
      central.push(ch, nb);
      off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

function unzipStore(buf) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('sources.zip has no end record');
  const out = new Map();
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
      if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('sources.zip: bad central header');
      const nl = buf.readUInt16LE(p + 28), size = buf.readUInt32LE(p + 20), lo = buf.readUInt32LE(p + 42);
      const name = buf.toString('utf8', p + 46, p + 46 + nl);
      if (buf.readUInt16LE(p + 10) !== 0) throw new Error('sources.zip: ' + name + ' is not stored');
      const data = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
      out.set(safeRel(name), buf.subarray(data, data + size));
      p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

// The AuraGo files a rebuild of uade.wasm needs (repo-relative, LF in the zip).
function auragoSourceFiles() {
  return [...new Set([
      ...listFiles(path.join(TOOLS, 'patches')).map((r) => 'tools/tracker-wasm/patches/' + r),
      ...fs.readdirSync(GLUE).filter((n) => /\.(h|hpp)$/.test(n) || /^uade_[a-z_]+\.c$/.test(n)).map((n) => 'tools/tracker-wasm/glue/' + n),
      ...listFiles(UADE_GLUE_INC).map((r) => 'tools/tracker-wasm/glue/uade-include/' + r),
      'tools/tracker-wasm/exports-common.txt', 'tools/tracker-wasm/exports-uade.txt', 'tools/tracker-wasm/sources.json',
      'tools/tracker-wasm/emsdk-version.txt', 'scripts/build-tracker-vendor.mjs', 'ui/js/desktop/apps/synth-studio-tracker-abi.js'
  ])].sort();
}

function sourcesReadme() {
  const u = SOURCES.uade || {}, b = SOURCES.bencodetools || {};
  return [
      'Corresponding source of ui/js/vendor/tracker/uade.wasm (AuraGo Synth Studio Tracker).',
      '',
      'uade.wasm is UADE ' + UADE_VERSION + ' (' + (u.repo || 'local') + ', commit ' + (u.commit || 'local') + ') with bencodetools',
      '(' + (b.repo || 'local') + ', commit ' + (b.commit || 'local') + ') and the AuraGo glue, built as standalone WebAssembly.',
      'uade.wasm and the glue (aurago/tools/tracker-wasm/glue/uade_*.c, glue/uade-include/) are GPL-2.0-or-later.',
      'bencodetools is BSD-2-Clause. The UADE score is LGPL-2.1-or-later. The eagleplayer binaries ship in',
      'uade-players.bin exactly as the UADE source tree ships them; see uade/COPYING.',
      '',
      'Layout:',
      '  uade/          UADE sources as pinned, unpatched (players/ is in uade-players.bin)',
      '  bencodetools/  bencodetools sources',
      '  aurago/        build script, patches, glue, ABI header, export lists, sources.json, emsdk version',
      '',
      'Rebuild with Node 22 or newer and emsdk ' + EMSDK_VERSION + ' (EMSDK points to it), from this folder:',
      '  node aurago/scripts/build-tracker-vendor.mjs --engine uade --out out --uade-src uade --bencode-src bencodetools --no-players',
      'out/uade.wasm then equals the shipped uade.wasm byte for byte.',
      ''
  ].join('\n');
}

function sourcesZip(p) {
  const files = [];
  for (const [rel, buf] of p.inputs.uade) if (!rel.startsWith('players/')) files.push(['uade/' + rel, buf]);
  for (const [rel, buf] of p.inputs.bencode) files.push(['bencodetools/' + rel, buf]);
  for (const rel of auragoSourceFiles()) files.push(['aurago/' + rel, Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8')]);
  files.push(['README-SOURCES.txt', Buffer.from(sourcesReadme(), 'utf8')]);
  return zipStore(files.sort(byName));
}

function checkSourcesZip(outDir) {
  const zip = unzipStore(fs.readFileSync(path.join(outDir, SOURCES_ZIP)));
  for (const rel of auragoSourceFiles()) {
      const have = zip.get('aurago/' + rel);
      const want = Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8');
      if (!have || !have.equals(want)) throw new Error('Stale sources.zip: aurago/' + rel + ' differs from the working tree; run node scripts/build-tracker-vendor.mjs');
  }
}

async function verifySources() {
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
  const want = manifest.files && manifest.files['uade.wasm'];
  if (!want) throw new Error('manifest.json lists no uade.wasm; build the vendor first');
  const zip = unzipStore(fs.readFileSync(path.join(OUT, SOURCES_ZIP)));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-tracker-src-'));
  try {
      for (const [rel, buf] of zip) {
          const f = path.join(tmp, ...rel.split('/'));
          mkdirp(path.dirname(f));
          fs.writeFileSync(f, buf);
      }
      const res = spawnSync(process.execPath, [path.join(tmp, 'aurago', 'scripts', 'build-tracker-vendor.mjs'), '--engine', 'uade',
          '--out', path.join(tmp, 'out'), '--uade-src', path.join(tmp, 'uade'), '--bencode-src', path.join(tmp, 'bencodetools'), '--no-players'],
          { cwd: tmp, env: { ...process.env, AURAGO_TRACKER_CACHE: path.join(tmp, 'cache') }, stdio: 'inherit', windowsHide: true });
      if (res.status !== 0) throw new Error('rebuild from sources.zip failed with exit code ' + res.status);
      const got = fs.readFileSync(path.join(tmp, 'out', 'uade.wasm'));
      if (sha256(got) !== want.sha256) throw new Error('uade.wasm rebuilt from sources.zip differs: ' + sha256(got) + ' != ' + want.sha256);
      console.log('tracker sources check ok: uade.wasm rebuilt from sources.zip is byte-identical (' + got.length + ' bytes)');
  } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
  }
}
```

- [ ] **Step 12: Build script: the cache salt**

Replace the whole `function salt(srcDir, ehMode) { … }` with the version below. Without the third argument it hashes exactly what it did before, so the openmpt and hvl object caches stay valid.

```js
function salt(srcDir, ehMode, extraTexts) {
  const h = createHash('sha256');
  h.update(readText(SOURCES_FILE));
  h.update(EMSDK_VERSION);
  h.update(fwd(srcDir));
  h.update(ehMode);
  h.update(readText(path.join(TOOLS, SOURCES.libopenmpt.patches)));
  for (const f of fs.readdirSync(GLUE).filter((n) => n.endsWith('.h') || n.endsWith('.hpp')).sort()) h.update(f + '\n' + readText(path.join(GLUE, f)));
  for (const t of extraTexts || []) h.update(t);
  return h.digest('hex');
}
```

- [ ] **Step 13: Build script: engine builds**

Replace the whole `async function buildEngine(engine, outDir, objRoot) { … }` with:

```js
async function buildEngine(engine, outDir, objRoot) {
  const e = ENGINES[engine];
  const eh = e.exceptions ? await exceptionFlags() : { mode: 'none', flags: [] };
  let src, units, saltHex, uade = null;
  if (engine === 'openmpt') {
      src = await prepareOpenmpt();
      units = openmptUnits(src, eh);
      saltHex = salt(src, eh.mode);
  } else if (engine === 'hvl') {
      src = await prepareHvl();
      units = hvlUnits(src);
      saltHex = salt(src, eh.mode);
  } else {
      uade = await prepareUade();
      src = uade.root;
      units = uadeUnits(uade);
      saltHex = salt(src, eh.mode, uadeSaltTexts(uade));
  }
  console.log('building ' + engine + ' (' + units.length + ' units)');
  const objs = await compileAll(units, path.join(objRoot, engine), saltHex);
  const outFile = path.join(outDir, e.file);
  await linkEngine(engine, objs, outFile, eh);
  const bytes = fs.readFileSync(outFile);
  const info = checkWasm(engine, bytes);
  console.log('  ' + e.file + ': ' + bytes.length + ' bytes, imports: ' + info.imports.join(' '));
  if (uade && (!ARGS || ARGS.players)) {
      const bundle = uadePlayersBundle(uade);
      fs.writeFileSync(path.join(outDir, UADE_PLAYERS_FILE), bundle);
      console.log('  ' + UADE_PLAYERS_FILE + ': ' + bundle.length + ' bytes');
  }
  return { src, info, eh, uade };
}
```

- [ ] **Step 14: Build script: main**

Replace the whole `async function main() { … }` (not the `main().catch(…)` line after it) with:

```js
async function main() {
  const opt = parseArgs(process.argv.slice(2));
  ARGS = opt;
  const outDir = opt.out || OUT;
  if (opt.mode === 'check') return check(outDir);
  if (opt.mode === 'toolchain') {
      const tc = toolchain();
      const eh = await exceptionFlags();
      console.log('emsdk ' + tc.version + ' ok; exceptions: ' + eh.mode + ' (' + eh.flags.join(' ') + ')');
      return;
  }
  if (opt.mode === 'pin') return opt.referenceUade || opt.referenceBencode ? pinUade(opt.referenceUade, opt.referenceBencode) : pin(opt.referenceHvl);
  if (opt.mode === 'prepare') {
      const a = await prepareOpenmpt();
      const b = await prepareHvl();
      const c = await prepareUade();
      console.log('sources ready:\n  ' + a + '\n  ' + b + '\n  ' + c.root);
      return;
  }
  if (opt.mode === 'rebuild-check') return rebuildCheck();
  if (opt.mode === 'verify-sources') return verifySources();
  if (opt.engine) { await buildEngine(opt.engine, outDir, path.join(CACHE, 'obj')); return; }
  const manifest = await buildAll(outDir, path.join(CACHE, 'obj'));
  console.log('tracker vendor written: ' + Object.keys(manifest.files).length + ' files to ' + (fwd(path.relative(ROOT, outDir)) || '.'));
}
```

- [ ] **Step 15: The spike script**

Create `tools/tracker-wasm/uade-spike.mjs`:

```js
// SPDX-License-Identifier: MIT
// Plan 5 go/no-go spike for UADE: renders a self-built AHX song through uade.wasm using only the
// tk_* ABI module (spec 9.2) and checks the go criteria. Prints JSON; --record appends the result
// to tools/tracker-wasm/README.md; --log prints the engine's stdout/stderr.
//   node tools/tracker-wasm/uade-spike.mjs <dir with uade.wasm and uade-players.bin> [--log] [--record]
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const dir = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(ROOT, 'ui', 'js', 'vendor', 'tracker'));
const LOG = args.includes('--log');
const RECORD = args.includes('--record');
const RATE = 44100;
const SECONDS = 10;
const LIMITS = { rms: 0.001, realtime: 5, wasmBytes: 2 * 1024 * 1024, playersBytes: 4 * 1024 * 1024 };

function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
  return mod.exports;
}
const Abi = loadUmd(path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-tracker-abi.js'));

// THX v0 (AHX): plan 1's 72-byte test tune with `positions` copies of its one position (about 0.5 s each).
function ahx(positions) {
  const off = 52 + 8 * positions;
  const head = [84, 72, 88, 0, off >> 8, off & 255, 0x80 | (positions >> 8), positions & 255, 0, 0, 4, 1, 1, 0];
  const pos = [];
  for (let i = 0; i < positions; i++) pos.push(1, 0, 0, 0, 0, 0, 0, 0);
  const track = [100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0];
  const instrument = [64, 0x03, 1, 64, 1, 64, 200, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0x20, 0x20, 0, 0, 1, 1, 0x01, 0x00, 0, 0];
  const text = (s) => [...s].map((c) => c.charCodeAt(0)).concat([0]);
  return Uint8Array.from([...head, ...pos, ...track, ...instrument, ...text('TK test'), ...text('saw')]);
}

const rms = (f) => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return Math.sqrt(s / Math.max(1, f.length)); };
const hash = (f) => createHash('sha256').update(Buffer.from(f.buffer, f.byteOffset, f.byteLength)).digest('hex');

function run(module, players, song) {
  const eng = Abi.instantiateSync(module, LOG ? { log: (s) => process.stderr.write(s) } : undefined);
  const h = eng.create(RATE);
  try {
      eng.addFile(h, 'uade-players.bin', players);
      eng.setFilename(h, 'AHX.tktest');
      const t0 = performance.now();
      eng.load(h, song, 0);
      const loadMs = performance.now() - t0;
      const info = Abi.readInfo(eng, h);
      eng.setPlaying(h, true);
      const total = SECONDS * RATE;
      const pcm = new Float32Array(total * 2);
      const t1 = performance.now();
      for (let done = 0; done < total;) {
          const n = Math.min(4096, total - done);
          pcm.set(eng.render(h, n).data, done * 2);
          done += n;
      }
      return { info, pcm, loadMs, renderMs: performance.now() - t1 };
  } finally {
      eng.destroy(h);
  }
}

function record(r) {
  const met = (ok) => (ok ? 'yes' : 'NO');
  const lines = [
      '', '## UADE spike (plan 5)', '',
      'Run ' + new Date().toISOString().slice(0, 10) + ' with Node ' + process.version + ', emsdk ' + fs.readFileSync(path.join(ROOT, 'tools', 'tracker-wasm', 'emsdk-version.txt'), 'utf8').trim() + '.',
      '', '| Criterion | Limit | Measured | Met |', '|---|---|---|---|',
      '| Non-silent (RMS of 10 s) | > ' + LIMITS.rms + ' | ' + r.rms + ' | ' + met(r.checks.rms) + ' |',
      '| Deterministic (2 fresh instances) | equal SHA-256 | ' + (r.deterministic ? 'equal' : 'different') + ' | ' + met(r.checks.deterministic) + ' |',
      '| Render speed in Node | >= ' + LIMITS.realtime + 'x realtime | ' + r.realtime + 'x | ' + met(r.checks.realtime) + ' |',
      '| uade.wasm | <= ' + LIMITS.wasmBytes + ' bytes (spec: about 1.5 MB) | ' + r.wasmBytes + ' | ' + met(r.checks.wasm) + ' |',
      '| uade-players.bin | <= ' + LIMITS.playersBytes + ' bytes (spec: about 3 MB) | ' + r.playersBytes + ' | ' + met(r.checks.players) + ' |',
      '| Imports outside KNOWN_IMPORTS | none | ' + (r.unknownImports.join(', ') || 'none') + ' | ' + met(r.checks.imports) + ' |',
      '', 'Player: ' + (r.player || '-') + '; format: ' + (r.format || '-') + '; first load ' + r.loadMs + ' ms.' + (r.error ? ' Error: ' + r.error : ''),
      '', '**Verdict: ' + (r.go ? 'GO' : 'NO-GO') + '.**', ''
  ];
  fs.appendFileSync(path.join(ROOT, 'tools', 'tracker-wasm', 'README.md'), lines.join('\n'));
}

function main() {
  const wasm = fs.readFileSync(path.join(dir, 'uade.wasm'));
  const players = fs.readFileSync(path.join(dir, 'uade-players.bin'));
  const module = new WebAssembly.Module(wasm);
  const r = {
      wasmBytes: wasm.length,
      playersBytes: players.length,
      unknownImports: WebAssembly.Module.imports(module).filter((i) => !(Abi.KNOWN_IMPORTS[i.module] || []).includes(i.name)).map((i) => i.module + '.' + i.name),
      rms: 0, deterministic: false, realtime: 0, loadMs: 0, player: '', format: '', error: ''
  };
  try {
      const song = ahx(128);
      const a = run(module, players, song);
      const b = run(module, players, song);
      r.rms = Number(rms(a.pcm).toFixed(4));
      r.deterministic = hash(a.pcm) === hash(b.pcm);
      r.realtime = Number(((SECONDS * 1000) / a.renderMs).toFixed(1));
      r.loadMs = Math.round(a.loadMs);
      r.player = a.info.tracker;
      r.format = a.info.typeLong;
  } catch (err) {
      r.error = String((err && err.message) || err);
  }
  r.checks = {
      rms: r.rms > LIMITS.rms, deterministic: r.deterministic, realtime: r.realtime >= LIMITS.realtime,
      wasm: r.wasmBytes <= LIMITS.wasmBytes, players: r.playersBytes <= LIMITS.playersBytes, imports: r.unknownImports.length === 0
  };
  r.go = !r.error && Object.values(r.checks).every(Boolean);
  console.log(JSON.stringify(r, null, 2));
  if (RECORD) record(r);
  process.exitCode = r.go ? 0 : 1;
}

main();
```

- [ ] **Step 16: Build the spike engine**

Run: `New-Item -ItemType Directory -Force C:\disposable\tracker\p5\spike | Out-Null; node scripts/build-tracker-vendor.mjs --engine uade --uade-src C:\disposable\tracker\src\uade --bencode-src C:\disposable\tracker\src\bencodetools --out C:\disposable\tracker\p5\spike`
Expected:
- `building uade (50 units)`;
- `compiled …/50` lines;
- `  uade.wasm: <n> bytes, imports: …`, listing only names from `Abi.KNOWN_IMPORTS`;
- `  uade-players.bin: <n> bytes`.

- [ ] **Step 17: Fix build failures inside the time box**

| Symptom | Fix |
|---|---|
| `patch for src/X expected N match(es), found M` | Repeat Task 0 Step 3. If the commit is right, open the file in the cache work tree (`$env:USERPROFILE\.cache\aurago-tracker-wasm\src\uade-3.05-*\work\uade\…`), copy the exact upstream line into `find`, keep `count`, delete the cache folder and rerun Step 16 |
| `UADE CPU generator did not write cpuemu.c`, or empty output | Under NODERAWFS, stdout did not reach the pipe. Remove the gencpu entry from the patch file (so `freopen` writes `cpuemu.c` itself) and change the line `fs.writeFileSync(path.join(src, 'cpuemu.c'), run(path.join(toolDir, 'gencpu.js')));` to `run(path.join(toolDir, 'gencpu.js'));`. Delete the cache folder and rerun |
| `undefined symbol: NAME` | Find the definer: `Select-String -Path <cache>\work\uade\src\*.c,<cache>\work\uade\src\frontends\common\*.c -Pattern '^[a-z].*\bNAME\s*\('`. If it is in a UADE file not listed, add that file to `UADE_CORE_C` or `UADE_LIB_C`. If no file defines it, add a stub to `uade_stubs.c` with the prototype from the UADE header that declares it |
| `duplicate symbol: uade_atomic_fread` (or `_fwrite`) | A compiled UADE file defines it after all. Delete the two lines from `uade_pipe.c` |
| `has an unsupported import env.__syscall_NAME` | Create `tools/tracker-wasm/glue/uade_sys.c` with `/* SPDX-License-Identifier: GPL-2.0-or-later */`, `#include <errno.h>`, `#include <stdint.h>` and one function per reported name. Copy the prototype from `C:\dev\emsdk\upstream\emscripten\system\lib\libc\musl\arch\emscripten\syscall_arch.h`, with body `return -ENOSYS;` (for example `int __syscall_stat64(intptr_t path, intptr_t buf) { (void)path; (void)buf; return -ENOSYS; }`). Add `'uade_sys.c'` to `UADE_GLUE_C`. Never extend `KNOWN_IMPORTS` for a syscall |
| `has an unsupported import wasi_snapshot_preview1.NAME` | A libc function reached it (`stat`/`lstat`/`fstat`: `path_filestat_get`/`fd_filestat_get`; `opendir`/`readdir`: `fd_readdir`). Define that libc function in `uade_sys.c` as failing (for example `int stat(const char *restrict p, struct stat *restrict s) { (void)p; (void)s; errno = ENOENT; return -1; }`, with `#include <sys/stat.h>`). UADE only reaches these on content-db and song.conf paths, which the port switches off |

- [ ] **Step 18: Run the spike and record it**

Run: `node tools/tracker-wasm/uade-spike.mjs C:\disposable\tracker\p5\spike --record`
Expected:
- JSON with `"go": true`, a `player` name (the AHX eagleplayer), `rms` above 0.001, `deterministic: true`, `realtime` ≥ 5 and `unknownImports: []`;
- a new `## UADE spike (plan 5)` section at the end of `tools/tracker-wasm/README.md`.

If `error` is set, run again with `--log` and fix inside the time box. For `-102` (core `exit`), the log names the uadecore message. If the spike was already recorded once, delete the old section from the README before running `--record` again.

- [ ] **Step 19: Decide**

Every criterion `Met: yes` and within the time box means GO: continue with Step 20. Anything else means NO-GO: go to Step 22.

- [ ] **Step 20 (GO): Old engines unaffected**

Run: `node scripts/build-tracker-vendor.mjs --check; node scripts/test-synth-studio-tracker.mjs`
Expected: `tracker vendor check ok: 8 files, engines openmpt, hvl`, and `synth-studio-tracker: all checks passed`.

- [ ] **Step 21 (GO): Graph check and commit**

Run: `git add tools/tracker-wasm/patches/uade-3.05.json tools/tracker-wasm/glue/uade-include/uade/options.h tools/tracker-wasm/glue/uade-include/uade/ossupport.h tools/tracker-wasm/glue/uade-include/uade/sysincludes.h tools/tracker-wasm/glue/uade-include/uade/compilersupport.h tools/tracker-wasm/glue/uade-include/sd-sound.h tools/tracker-wasm/glue/uade-include/uade_tk.h tools/tracker-wasm/glue/uade-include/tk_uade_hooks.h tools/tracker-wasm/glue/uade-include/tk_audio_mix.h tools/tracker-wasm/glue/uade-include/tk_newcpu_steps.h tools/tracker-wasm/glue/uade_pipe.c tools/tracker-wasm/glue/uade_os.c tools/tracker-wasm/glue/uade_stubs.c tools/tracker-wasm/glue/uade_vfs.c tools/tracker-wasm/glue/uade_core.c tools/tracker-wasm/glue/uade_glue.c tools/tracker-wasm/exports-uade.txt tools/tracker-wasm/uade-spike.mjs tools/tracker-wasm/README.md scripts/build-tracker-vendor.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Also add `tools/tracker-wasm/glue/uade_sys.c` if Step 17 created it.
Expected: only these files; `partial` and `truncated` false.

Run: `git commit -m "feat(tracker): UADE 3.05 runs in-process in wasm (spike: go)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
Continue with Task 2.

- [ ] **Step 22 (NO-GO): Exit**

1. Save the attempt on a branch. The README record stays uncommitted for the feature branch:

 Run: `git switch -c spike/uade-3.05; git add tools/tracker-wasm/patches tools/tracker-wasm/glue/uade-include tools/tracker-wasm/glue/uade_pipe.c tools/tracker-wasm/glue/uade_os.c tools/tracker-wasm/glue/uade_stubs.c tools/tracker-wasm/glue/uade_vfs.c tools/tracker-wasm/glue/uade_core.c tools/tracker-wasm/glue/uade_glue.c tools/tracker-wasm/exports-uade.txt tools/tracker-wasm/uade-spike.mjs scripts/build-tracker-vendor.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .; git commit -m "chore(tracker): UADE 3.05 in-process attempt (spike: no-go)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"; git switch feature/synth-studio-tracker`

 Expected: back on the feature branch. `git status --short` shows only ` M tools/tracker-wasm/README.md`.

2. Commit the record:

 Run: `git add tools/tracker-wasm/README.md; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .; git commit -m "docs(tracker): record the UADE spike result (no-go)" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

3. Plans 1-4 and 6 stay intact:
 - `ENGINES` has no uade entry and nothing is vendored;
 - plan 4's `chooseEngines` still returns `[]` for exotic formats, so nothing fetches `uade.wasm`;
 - the Player says "could not be opened" with the engines `openmpt, hvl`.

 Run: `node scripts/build-tracker-vendor.mjs --check; npm run test:synth-studio`
 Expected: `tracker vendor check ok: 8 files, engines openmpt, hvl`, and `synth-studio-tracker: all checks passed`.

4. Stop executing this plan. Tell the user, filling the numbers from the README table:

 "UADE spike: NO-GO. Measured: RMS <rms>, deterministic <equal/different>, <realtime>x realtime (need ≥5x), uade.wasm <n> bytes (limit 2 MiB), uade-players.bin <n> bytes (limit 4 MiB), unknown imports <list or none><, error: …>. The attempt is on branch spike/uade-3.05. The tracker ships without UADE: the Player plays the libopenmpt and HivelyTracker formats. Options: more time on the failing criterion, accept the measured value, or drop UADE."

 Plan 6 may run next.

### Task 2: Pin the sources and vendor UADE

**Files:**
- Modify: `tools/tracker-wasm/sources.json`, `scripts/build-tracker-vendor.mjs` (`licenseFiles`, `licensesMd`, `writeArtefacts`), `scripts/test-synth-studio-tracker.mjs`
- Generate: `ui/js/vendor/tracker/uade.wasm`, `uade-players.bin`, `sources.zip`, `licenses/uade-GPL-2.0.txt`, `licenses/uade-LGPL-2.1.txt`, `licenses/uade-COPYING.txt`, `licenses/bencodetools-BSD-2-Clause.txt`, `LICENSES.md`, `manifest.json`
- Create (outside the repo): `C:\disposable\tracker\p5\add-uade-sources.mjs`
- Test: sections `p5UadeSmoke`, `p5CompanionFiles`, `p5SourcesZip`

- [ ] **Step 1: Add the source entries**

Create `C:\disposable\tracker\p5\add-uade-sources.mjs`:

```js
// Adds the UADE and bencodetools entries (unpinned) to tools/tracker-wasm/sources.json.
import fs from 'node:fs';

const file = 'tools/tracker-wasm/sources.json';
const s = JSON.parse(fs.readFileSync(file, 'utf8'));
const U = '659d2fb2dda66bb16ae43b46147135759f993d8e';
const B = '5fa73d33780cc5a70b8958b955a01d8d12aa7660';
s.uade = {
version: '3.05',
repo: 'https://gitlab.com/uade-music-player/uade',
commit: U,
url: 'https://gitlab.com/uade-music-player/uade/-/archive/' + U + '/uade-' + U + '.tar.gz',
sha256: null,
tree: null,
license: 'GPL-2.0-or-later (UAE core and libuade), LGPL-2.1-or-later (score), various (eagleplayers)',
patches: 'patches/uade-3.05.json'
};
s.bencodetools = {
repo: 'https://gitlab.com/heikkiorsila/bencodetools',
commit: B,
url: 'https://gitlab.com/heikkiorsila/bencodetools/-/archive/' + B + '/bencodetools-' + B + '.tar.gz',
sha256: null,
tree: null,
license: 'BSD-2-Clause'
};
fs.writeFileSync(file, JSON.stringify(s, null, 2) + '\n');
console.log('added uade and bencodetools to ' + file);
```

Run: `node C:\disposable\tracker\p5\add-uade-sources.mjs`
Expected: `added uade and bencodetools to tools/tracker-wasm/sources.json`.

- [ ] **Step 2: Pin**

Run: `node scripts/build-tracker-vendor.mjs --pin --reference-uade C:\disposable\tracker\src\uade --reference-bencode C:\disposable\tracker\src\bencodetools`
Expected: `pinned uade <64 hex> and bencodetools <64 hex> in tools/tracker-wasm/sources.json`. The `sha256` and `tree` fields of both entries are now filled.

If it reports `the archive differs from the reference checkout in …`, read the named files. A tracked symlink in `players/` or `src/` is the likely cause, because the archive extraction skips links. Report the names to the user before going on.

Run: `node scripts/build-tracker-vendor.mjs --prepare`
Expected: `sources ready:` followed by three paths, the last ending in `\work\uade`.

- [ ] **Step 3: Impact analysis for the test script and the licence functions**

Run:
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "licenseFiles" --direction upstream --repo .`
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "licensesMd" --direction upstream --repo .`
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "writeArtefacts" --direction upstream --repo .`

Expected: `writeArtefacts` → `buildAll` → `main`/`rebuildCheck`, all in the build script; risk LOW. Confirm UNKNOWN with `Select-String -Path scripts\build-tracker-vendor.mjs -Pattern 'licenseFiles\(|licensesMd\(|writeArtefacts\('`.

For `main()` of the test script, plan 2a's Task 1 Step 1 result applies: only lines are inserted. Confirm with `Select-String -Path scripts\test-synth-studio-tracker.mjs -Pattern 'async function main\(\)'`. Expected: one line.

- [ ] **Step 4: Write the failing tests**

In `scripts/test-synth-studio-tracker.mjs`, insert directly above `async function main() {`:

```js
// ---- plan 5: uade ----
let p5Module = null;
// A fresh UADE instance with the eagleplayer bundle (one instance holds one libuade state).
function p5Fresh() {
if (!p5Module) p5Module = new WebAssembly.Module(fs.readFileSync(VENDOR + 'uade.wasm'));
const eng = Abi.instantiateSync(p5Module);
const h = eng.create(44100);
eng.addFile(h, 'uade-players.bin', fs.readFileSync(VENDOR + 'uade-players.bin'));
return { eng, h };
}

// Plan 1's buildTestAhx with `positions` copies of its one position (about 0.5 s each).
function p5Ahx(positions) {
const b = buildTestAhx();
const head = Array.from(b.subarray(0, 14));
const off = 52 + 8 * positions;
head[4] = off >> 8; head[5] = off & 255; head[6] = 0x80 | (positions >> 8); head[7] = positions & 255;
const pos = [];
for (let i = 0; i < positions; i++) pos.push(...b.subarray(14, 22));
return Uint8Array.from([...head, ...pos, ...b.subarray(22)]);
}

// TFMX song data (mdat.*) that UADE's magic detects as TFMX 1.5; the TFMX player then asks for smpl.*.
function p5TfmxMdat() {
const b = new Uint8Array(2048);
const head = 'TFMX-SONG by';
for (let i = 0; i < head.length; i++) b[i] = head.charCodeAt(i);
return b;
}

async function p5UadeSmoke() {
const { eng, h } = p5Fresh();
assert.equal(eng.name, 'uade');
const ext = eng.string(0, Abi.STR.EXTENSIONS).split(';');
assert.ok(ext.includes('ahx') && ext.includes('mdat') && ext.includes('cust'), 'eagleplayer.conf prefixes: ' + ext.length);
const song = p5Ahx(128);
eng.setFilename(h, 'AHX.tktest');
eng.load(h, song, 0);
const info = Abi.readInfo(eng, h);
assert.deepEqual([info.engine, info.channels, info.duration, info.seekable, info.editable], ['uade', 4, -1, false, false]);
assert.ok(info.tracker && info.type, 'player ' + info.tracker + ', type ' + info.type);
assert.deepEqual(info.missing, []);
eng.setPlaying(h, true);
const a = renderSeconds(eng, h, 2, 44100);
assert.ok(rms(a) > 0.005, 'uade rms ' + rms(a));
assert.ok(eng.vu(h, 4).some((v) => v > 0), 'uade vu');
eng.load(h, song, 0);
eng.setPlaying(h, true);
assert.equal(sha256(renderSeconds(eng, h, 2, 44100)), sha256(a), 'reloading the same song renders the same samples');
assert.throws(() => eng.seekSeconds(h, 1), (e) => e.code === Abi.ERR.UNSUPPORTED);
assert.throws(() => eng.load(h, song, Abi.LOAD.EDITOR), (e) => e.code === Abi.ERR.NOT_EDITABLE);
eng.setCtl(h, Abi.CTL.LOOP, 0);
eng.setCtl(h, Abi.CTL.MAX_SECONDS, 3);
eng.load(h, song, 0);
eng.setPlaying(h, true);
let total = 0, frames;
do { frames = eng.render(h, 4096).frames; total += frames; } while (frames === 4096 && total < 44100 * 10);
assert.ok(eng.isEnded(h) && total === 3 * 44100, 'LOOP=0 stops at MAX_SECONDS, frames ' + total);
eng.setFilename(h, 'junk.bin');
assert.throws(() => eng.load(h, NOT_A_MODULE, 0), (e) => e.code === Abi.ERR.FORMAT);
eng.destroy(h);
}

async function p5CompanionFiles() {
const { eng, h } = p5Fresh();
const mdat = p5TfmxMdat();
const missing = () => eng.string(h, Abi.STR.MISSING_FILES).split('\n');
eng.setFilename(h, 'mdat.tktest');
try { eng.load(h, mdat, 0); } catch (err) { assert.equal(err.code, Abi.ERR.FORMAT); }
assert.ok(missing().includes('smpl.tktest'), 'the TFMX player asks for smpl.tktest: ' + missing().join(','));
eng.clearFiles(h);
eng.addFile(h, 'SMPL.TKTEST', new Uint8Array(1024));
eng.setFilename(h, 'mdat.tktest');
try { eng.load(h, mdat, 0); } catch (err) { assert.equal(err.code, Abi.ERR.FORMAT); }
assert.ok(!missing().includes('smpl.tktest'), 'a companion added by name is found case-insensitively');
eng.clearFiles(h);
eng.setFilename(h, 'AHX.tktest');
eng.load(h, p5Ahx(128), 0);
assert.equal(Abi.readInfo(eng, h).engine, 'uade', 'clearFiles keeps the eagleplayer bundle');
eng.destroy(h);
}

function p5Unzip(buf) {
const out = new Map();
const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
assert.ok(eocd > 0, 'zip end record');
let p = buf.readUInt32LE(eocd + 16);
for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
    const nl = buf.readUInt16LE(p + 28), size = buf.readUInt32LE(p + 20), lo = buf.readUInt32LE(p + 42);
    assert.equal(buf.readUInt16LE(p + 10), 0, 'stored entries only');
    const data = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    out.set(buf.toString('utf8', p + 46, p + 46 + nl), buf.subarray(data, data + size));
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
}
return out;
}

function p5SourcesZip() {
const manifest = JSON.parse(fs.readFileSync(VENDOR + 'manifest.json', 'utf8'));
assert.ok(manifest.engines.uade && manifest.files['uade-players.bin'] && manifest.files['sources.zip'], 'manifest lists the UADE artefacts');
const zip = p5Unzip(fs.readFileSync(VENDOR + 'sources.zip'));
for (const name of ['README-SOURCES.txt', 'uade/COPYING.GPL', 'uade/src/newcpu.c', 'uade/amigasrc/score/score', 'bencodetools/bencode.c',
    'aurago/scripts/build-tracker-vendor.mjs', 'aurago/tools/tracker-wasm/patches/uade-3.05.json', 'aurago/tools/tracker-wasm/glue/uade_glue.c']) {
    assert.ok(zip.has(name), 'sources.zip has ' + name);
}
assert.ok(!zip.get('uade/src/uade.c').toString('latin1').includes('tk_uade_request_file'), 'UADE ships unpatched; the patch file applies it');
assert.ok(![...zip.keys()].some((k) => k.startsWith('uade/players/')), 'eagleplayer binaries ship once, in uade-players.bin');
}
```

Register them directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
await p5UadeSmoke();
await p5CompanionFiles();
await p5SourcesZip();
```

- [ ] **Step 5: Run them and watch them fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/vendor/tracker/uade.wasm'`.

- [ ] **Step 6: Licences and manifest**

In `scripts/build-tracker-vendor.mjs`, replace the whole `function licenseFiles(openmptSrc, hvlSrc) { … }` with:

```js
function licenseFiles(openmptSrc, hvlSrc, uadePrep) {
  return {
      'licenses/libopenmpt-BSD-3-Clause.txt': readText(path.join(openmptSrc, 'LICENSE')),
      'licenses/miniz-MIT.txt': readText(path.join(openmptSrc, 'include', 'miniz', 'LICENSE')),
      'licenses/minimp3-CC0-1.0.txt': readText(path.join(openmptSrc, 'include', 'minimp3', 'LICENSE')),
      'licenses/stb_vorbis-MIT-or-Unlicense.txt': stbVorbisLicense(openmptSrc),
      'licenses/hivelytracker-BSD-3-Clause.txt': readText(path.join(hvlSrc, 'LICENSE')),
      'licenses/uade-GPL-2.0.txt': readText(path.join(uadePrep.root, 'COPYING.GPL')),
      'licenses/uade-LGPL-2.1.txt': readText(path.join(uadePrep.root, 'COPYING.LGPL')),
      'licenses/uade-COPYING.txt': readText(path.join(uadePrep.root, 'COPYING')),
      'licenses/bencodetools-BSD-2-Clause.txt': readText(path.join(uadePrep.bencode, 'LICENSE'))
  };
}
```

Replace the whole `function licensesMd() { … }` with:

```js
function licensesMd() {
  const o = SOURCES.libopenmpt, h = SOURCES.hivelytracker, u = SOURCES.uade, b = SOURCES.bencodetools;
  return [
      '# Synth Studio Tracker engines: licences',
      '',
      'Generated by `scripts/build-tracker-vendor.mjs`; do not edit by hand.',
      '',
      '| Artefact | Component | Version | Licence | Text |',
      '|---|---|---|---|---|',
      '| openmpt.wasm | libopenmpt (' + o.url + ') | ' + o.version + ' | BSD-3-Clause | licenses/libopenmpt-BSD-3-Clause.txt |',
      '| openmpt.wasm | miniz, bundled with libopenmpt ' + o.version + ' | bundled | MIT | licenses/miniz-MIT.txt |',
      '| openmpt.wasm | minimp3, bundled with libopenmpt ' + o.version + ' | bundled | CC0-1.0 | licenses/minimp3-CC0-1.0.txt |',
      '| openmpt.wasm | stb_vorbis, bundled with libopenmpt ' + o.version + ' | bundled | MIT OR Unlicense | licenses/stb_vorbis-MIT-or-Unlicense.txt |',
      '| hvl.wasm | HivelyTracker replayer hvl2wav/replay.c (' + h.repo + ') | commit ' + h.commit + ' | BSD-3-Clause | licenses/hivelytracker-BSD-3-Clause.txt |',
      '| openmpt.wasm, hvl.wasm | AuraGo tracker glue (tools/tracker-wasm/glue) | this repository | MIT | SPDX headers in the glue sources |',
      '| uade.wasm | UADE uadecore and libuade (' + u.repo + ') | ' + u.version + ', commit ' + u.commit + ' | GPL-2.0-or-later | licenses/uade-GPL-2.0.txt, licenses/uade-COPYING.txt |',
      '| uade.wasm | bencodetools (' + b.repo + ') | commit ' + b.commit + ' | BSD-2-Clause | licenses/bencodetools-BSD-2-Clause.txt |',
      '| uade.wasm | AuraGo UADE glue (tools/tracker-wasm/glue/uade_*.c, glue/uade-include) and patches | this repository | GPL-2.0-or-later | licenses/uade-GPL-2.0.txt |',
      '| uade-players.bin | UADE score (amigasrc/score) | ' + u.version + ' | LGPL-2.1-or-later | licenses/uade-LGPL-2.1.txt |',
      '| uade-players.bin | UADE eagleplayers (players/) | ' + u.version + ' | various, stated inside each player binary; shipped as the UADE tree ships them | licenses/uade-COPYING.txt |',
      '| sources.zip | Corresponding source of uade.wasm (UADE, bencodetools, glue, patches, build script) | this build | as its contents | README-SOURCES.txt inside |',
      '',
      'libopenmpt: Copyright (c) 2004-2026 OpenMPT Project Developers and Contributors, Copyright (c) 1997-2003 Olivier Lapicque.',
      'HivelyTracker: Copyright (c) 2006-2018 Pete Gordon. bencodetools: Copyright (C) 2009-2020 Heikki Orsila.',
      'UADE: see licenses/uade-COPYING.txt for its authors and terms. uade.wasm is GPL-2.0-or-later; the browser combination',
      'containing it follows GPL terms, and sources.zip holds its corresponding source. The full licence texts are in `licenses/`.',
      ''
  ].join('\n');
}
```

Replace the whole `function writeArtefacts(outDir, built) { … }` with:

```js
function writeArtefacts(outDir, built) {
  const texts = { ...licenseFiles(built.openmpt.src, built.hvl.src, built.uade.uade), 'LICENSES.md': licensesMd() };
  for (const [name, text] of Object.entries(texts)) {
      const f = path.join(outDir, ...name.split('/'));
      mkdirp(path.dirname(f));
      fs.writeFileSync(f, lf(text));
  }
  fs.writeFileSync(path.join(outDir, SOURCES_ZIP), sourcesZip(built.uade.uade));
  const manifest = {
      schema: 1,
      abi: Abi.ABI_VERSION,
      toolchain: { emsdk: EMSDK_VERSION, exceptions: built.openmpt.eh.mode },
      sources: SOURCES,
      engines: {},
      files: {}
  };
  for (const engine of Object.keys(ENGINES)) manifest.engines[engine] = built[engine].info;
  const names = [...Object.values(ENGINES).map((e) => e.file), UADE_PLAYERS_FILE, SOURCES_ZIP, ...Object.keys(texts)].sort();
  for (const name of names) {
      const b = fs.readFileSync(path.join(outDir, ...name.split('/')));
      manifest.files[name] = { bytes: b.length, sha256: sha256(b) };
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}
```

- [ ] **Step 7: Full vendor build**

Run: `node scripts/build-tracker-vendor.mjs`
Expected:
- `building openmpt …`, `building hvl …`, then `building uade (50 units)`;
- the `uade.wasm` and `uade-players.bin` lines;
- `tracker vendor written: 15 files to ui/js/vendor/tracker`.

The changed `sources.json` changes the cache salt, so openmpt and hvl compile again; this takes as long as plan 1's first build. Their output stays byte-identical.

Run: `git status --short ui/js/vendor/tracker`
Expected:
- modified: `LICENSES.md` and `manifest.json`;
- new: `uade.wasm`, `uade-players.bin`, `sources.zip` and the four new licence texts;
- `openmpt.wasm` and `hvl.wasm` unchanged.

- [ ] **Step 8: Run the tests**

Run: `node scripts/test-synth-studio-tracker.mjs; node scripts/build-tracker-vendor.mjs --check`
Expected: `synth-studio-tracker: all checks passed`, then `tracker vendor check ok: 15 files, engines openmpt, hvl, uade`.

If `p5CompanionFiles` fails on `the TFMX player asks for smpl.tktest`, write down the names it lists. Then replace `p5TfmxMdat` with a fixture for which the player asks for a companion: use the detection rules in `C:\disposable\tracker\src\uade\src\frontends\common\amifilemagic.c` (`tfmxtest`, lines 308-357) and the `TFMX` line of `eagleplayer.conf`. Report the change in the task summary.

- [ ] **Step 9: Graph check and commit**

Run: `git add tools/tracker-wasm/sources.json scripts/build-tracker-vendor.mjs scripts/test-synth-studio-tracker.mjs ui/js/vendor/tracker/uade.wasm ui/js/vendor/tracker/uade-players.bin ui/js/vendor/tracker/sources.zip ui/js/vendor/tracker/licenses/uade-GPL-2.0.txt ui/js/vendor/tracker/licenses/uade-LGPL-2.1.txt ui/js/vendor/tracker/licenses/uade-COPYING.txt ui/js/vendor/tracker/licenses/bencodetools-BSD-2-Clause.txt ui/js/vendor/tracker/LICENSES.md ui/js/vendor/tracker/manifest.json; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these files; `partial` and `truncated` false.

Run: `git commit -m "feat(tracker): vendor UADE with eagleplayer bundle, GPL sources and licences" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 3: GPL source checks

**Files:**
- Modify: `scripts/build-tracker-vendor.mjs` (`check`)

- [ ] **Step 1: Impact analysis**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "check" --direction upstream --repo .`
Expected: many unrelated `check` symbols. For the build script, the only caller is `main`. Confirm with `Select-String -Path scripts\build-tracker-vendor.mjs -Pattern '\bcheck\('`. Expected: the definition and the call in `main`.

- [ ] **Step 2: Make `--check` catch a stale sources.zip**

In `check(outDir)`, insert this line directly above the line `    console.log('tracker vendor check ok: ' + listed.size + ' files, engines ' + Object.keys(manifest.engines).join(', '));`:

```js
  if (manifest.files[SOURCES_ZIP]) checkSourcesZip(outDir);
```

- [ ] **Step 3: Watch it fail on a stale file**

Run: `Add-Content tools\tracker-wasm\exports-uade.txt '# stale'; node scripts/build-tracker-vendor.mjs --check`
Expected: exit code 1 with `Stale sources.zip: aurago/tools/tracker-wasm/exports-uade.txt differs from the working tree; run node scripts/build-tracker-vendor.mjs`.

Run: `git checkout -- tools/tracker-wasm/exports-uade.txt`

- [ ] **Step 4: Rebuild sources.zip and check again**

Step 2 changed the build script, which is one of the files inside `sources.zip`.

Run: `node scripts/build-tracker-vendor.mjs; node scripts/build-tracker-vendor.mjs --check`
Expected: `tracker vendor written: 15 files to ui/js/vendor/tracker` (all objects come from the cache; only links run), then `tracker vendor check ok: 15 files, engines openmpt, hvl, uade`. `git status --short ui/js/vendor/tracker` shows only `sources.zip` and `manifest.json` modified.

- [ ] **Step 5: Rebuild uade.wasm from sources.zip**

Run: `node scripts/build-tracker-vendor.mjs --verify-sources`
Expected: the inner build log (`building uade (50 units)` …), then `tracker sources check ok: uade.wasm rebuilt from sources.zip is byte-identical (<n> bytes)`.

If the hashes differ, a path leaked into the wasm. Compare with `git diff --no-index --stat` against a fresh `--out` build from the local checkouts. Then add the missing path form to `prefixMaps` in `uadeUnits`, the way plan 1 handles a leaked path for openmpt.

- [ ] **Step 6: Graph check and commit**

Run: `git add scripts/build-tracker-vendor.mjs ui/js/vendor/tracker/sources.zip ui/js/vendor/tracker/manifest.json; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these three files; `partial` and `truncated` false.

Run: `git commit -m "feat(tracker): --check guards sources.zip, --verify-sources rebuilds uade.wasm" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 4: Worker `discover`, `Renderer.discover`, UADE dispatch

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-tracker-worker.js` (handlers table), `ui/js/desktop/apps/synth-studio-tracker-host.js` (`chooseEngines`, renderer object), `scripts/test-synth-studio-tracker.mjs` (three lines in `p4DetectEngines`, new sections)
- Test: `p4DetectEngines`, `p5WorkerDiscover`, `p5Worklet`

- [ ] **Step 1: Impact analysis**

Run:
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "chooseEngines" --direction upstream --repo .`
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "createRenderer" --direction upstream --repo .`
- `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p4DetectEngines" --direction upstream --repo .`

Expected:
- `chooseEngines` ← `detectEngines` ← the player's `open`;
- `createRenderer` ← `renderer` ← player, panel and test sections;
- `p4DetectEngines` ← `main`.

Risk LOW or MEDIUM. The `handlers` object literal in the worker is plain-object dispatch the index cannot resolve. Confirm with `Select-String -Path ui\js\desktop\apps\synth-studio-tracker-worker.js -Pattern 'handlers'`. Expected: the table, `self.SynthStudioTrackerWorker = { RATE, handlers, renderRequest }` and the `onmessage` lookup. Warn the user if any result is HIGH/CRITICAL.

- [ ] **Step 2: Change the dispatch expectations (failing test)**

In `scripts/test-synth-studio-tracker.mjs`, inside `p4DetectEngines`:
- replace `  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe }), ['openmpt'], 'MOD goes to libopenmpt');` with `  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe }), ['openmpt', 'uade'], 'MOD goes to libopenmpt, UADE as the fallback');`;
- replace `  assert.deepEqual(await Host.detectEngines(NOT_A_MODULE, 'junk.bin', { probe }), [], 'junk has no engine');` with `  assert.deepEqual(await Host.detectEngines(NOT_A_MODULE, 'junk.bin', { probe }), ['uade'], 'everything else goes to UADE');`;
- replace `  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe: down }), ['openmpt'], 'a probe failure still tries libopenmpt');` with `  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe: down }), ['openmpt', 'uade'], 'a probe failure still tries libopenmpt, then UADE');`.

Insert directly above `async function main() {`:

```js
async function p5WorkerDiscover() {
const Host = p2aLoad('host');
const restore = p2aSwap({
    fetch: async (url) => new Response(fs.readFileSync('ui' + String(url).split('?')[0])),
    Worker: P2aFakeWorker
});
const rend = Host.renderer();
try {
    assert.deepEqual(await rend.discover({ bytes: p5TfmxMdat(), name: 'mdat.tktest', files: [] }), ['smpl.tktest']);
    assert.deepEqual(await rend.discover({ bytes: p5TfmxMdat(), name: 'mdat.tktest', files: [{ name: 'Smpl.TkTest', bytes: new Uint8Array(1024) }] }), []);
    const r = await rend.render({ engine: 'uade', bytes: p5Ahx(128), name: 'AHX.tktest', files: [], maxSeconds: 2 });
    assert.deepEqual([r.frames, r.rate, r.info.engine], [2 * 44100, 44100, 'uade']);
    assert.ok(Buffer.from(r.wav).subarray(44).some((x) => x !== 0), 'the UADE WAV is not silent');
} finally {
    rend.close();
    restore();
}
}

async function p5Worklet() {
const posted = [];
const registered = {};
const restore = p2aSwap({
    AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null, postMessage: (m) => posted.push(m) }; } },
    registerProcessor: (name, cls) => { registered[name] = cls; },
    sampleRate: 44100,
    SynthStudioTrackerAbi: Abi
});
try {
    new Function(fs.readFileSync(P2A_DIR + 'worklet.js', 'utf8'))();
    const p = new registered['aurago-tracker']({});
    const send = (d) => p.port.onmessage({ data: d });
    send({ type: 'init', bytes: fs.readFileSync(VENDOR + 'uade.wasm'), engine: 'uade', extra: fs.readFileSync(VENDOR + 'uade-players.bin') });
    assert.equal((posted.find((m) => m.type === 'ready') || {}).engine, 'uade', 'worklet init with the eagleplayer bundle');
    send({ type: 'load', id: 1, bytes: p5Ahx(128).buffer, flags: 0, name: 'AHX.tktest', files: [], play: true });
    const loaded = posted.find((m) => m.type === 'loaded' && m.id === 1);
    assert.ok(loaded && loaded.ok && loaded.info.engine === 'uade', 'UADE loads in the worklet');
    const L = new Float32Array(128), R = new Float32Array(128);
    let s = 0;
    for (let q = 0; q < 400; q++) {
        L.fill(0); R.fill(0);
        p.process([], [[L, R]]);
        for (let i = 0; i < 128; i++) s += L[i] * L[i] + R[i] * R[i];
    }
    assert.ok(Math.sqrt(s / (400 * 256)) > 0.005, 'the worklet plays the UADE song');
} finally {
    restore();
}
}
```

Register directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
await p5WorkerDiscover();
await p5Worklet();
```

- [ ] **Step 3: Run and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `AssertionError [ERR_ASSERTION]: MOD goes to libopenmpt, UADE as the fallback`. Once Step 4 fixes that, the next failure would be `TypeError: rend.discover is not a function`.

- [ ] **Step 4: Implement**

In `ui/js/desktop/apps/synth-studio-tracker-host.js`, in `chooseEngines`:
- replace the comment line `  // tried live. Plan 5 adds 'uade' here (after 'openmpt' as a fallback, and instead of the empty list).` with `  // tried live. Plan 5: 'uade' follows 'openmpt' as a fallback and takes everything else (spec 6).`;
- replace the four lines from `      if (probeResult === 1) return ['openmpt'];` to `      return [];` with:

```js
    if (probeResult === 1) return ['openmpt', 'uade'];
    if (TkAbi && TkAbi.isHvlBytes(bytes)) return ['hvl'];
    if (probeResult === null) return ['openmpt', 'uade'];
    return ['uade'];
```

In the same file, insert directly above the line `          close() { teardown(new Error('tracker renderer closed')); }`:

```js
        // Plan 5: the companion file names a UADE song asks for (base names, possibly empty).
        discover(req) {
            const transfer = [];
            const msg = Object.assign(loadFields(Object.assign({}, req || {}, { engine: 'uade' }), transfer), { type: 'discover' });
            return call('uade', msg, transfer).then((d) => (Array.isArray(d && d.missing) ? d.missing.map(String) : []));
        },
```

In `ui/js/desktop/apps/synth-studio-tracker-worker.js`, insert directly above the line `      close() { self.close(); }`:

```js
    // Plan 5: load into a fresh UADE instance and report the companion files the player asked
    // for. A failed load still reports them (a TFMX song without smpl.* usually fails).
    discover(d) {
        const { eng, h } = open('uade');
        try {
            try { loadInto(eng, h, d); } catch (err) { if (!(err instanceof Failure)) throw err; }
            let text = '';
            try { text = eng.string(h, Abi.STR.MISSING_FILES); } catch (_err) { text = ''; }
            post({ type: 'discovered', id: d.id, missing: text ? text.split('\n') : [] });
        } finally {
            try { eng.destroy(h); } catch (_err) { /* the instance is dropped anyway */ }
        }
    },
```

In the worker header comment, replace `//                   info{id, info} failed{id, code, engineCode, engine?, message?}` with `//                   info{id, info} discovered{id, missing} failed{id, code, engineCode, engine?, message?}`.

- [ ] **Step 5: Run the tests**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`. `p5Worklet` checks plan 2a's existing uade branch.

- [ ] **Step 6: Graph check and commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-host.js ui/js/desktop/apps/synth-studio-tracker-worker.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these three files; `partial` and `truncated` false.

Run: `git commit -m "feat(tracker): UADE dispatch and companion discovery in the render Worker" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 5: Companion files in the Player

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-uade.js`
- Modify: `ui/js/desktop/apps/synth-studio-tracker-player.js` (`open`), `scripts/build-ui-bundles.js`, `scripts/test-synth-studio-tracker.mjs`
- Regenerate: `ui/js/desktop/bundles/synth-studio-tracker.bundle.js`
- Test: `p5Companions`, `p5PlayerHook`

- [ ] **Step 1: Write the failing tests**

Insert directly above `async function main() {`:

```js
async function p5Companions() {
const U = loadUmd('ui/js/desktop/apps/synth-studio-tracker-uade.js');
const api = Object.keys(U).length ? U : globalThis.SynthStudioTrackerUade;
const calls = [];
const smpl = { name: 'smpl.tktest', bytes: new Uint8Array(4) };
const ctx = (o) => ({
    tr: (k, p) => k + (p ? ':' + JSON.stringify(p) : ''),
    notice: (t) => calls.push(['notice', t]),
    confirm: async (title, text) => { calls.push(['confirm', title, text]); return o.confirm; },
    files: {
        siblings: async (path, names) => { calls.push(['siblings', path, names]); return o.siblings || []; },
        upload: async (q) => { calls.push(['upload', q]); return o.upload || null; }
    },
    host: { renderer: () => ({ discover: async (r) => (r.files.some((f) => f.name.toLowerCase() === 'smpl.tktest') ? [] : ['smpl.tktest']) }) }
});
const req = (path) => ({ bytes: new Uint8Array(8), name: 'mdat.tktest', path, files: [] });
let r = await api.companions(ctx({ siblings: [smpl] }), req('Documents/Synth Studio/mdat.tktest'));
assert.deepEqual([r.files.map((f) => f.name), r.missing], [['smpl.tktest'], []], 'dialog open: the sibling file is used');
assert.deepEqual(calls.find((c) => c[0] === 'siblings').slice(1), ['Documents/Synth Studio/mdat.tktest', ['smpl.tktest']]);
assert.ok(!calls.some((c) => c[0] === 'confirm'), 'no upload prompt when the folder has the file');
assert.ok(calls.some((c) => c[0] === 'notice' && c[1] === 'tk_uade_found:{"files":"smpl.tktest"}'));
calls.length = 0;
r = await api.companions(ctx({ confirm: true, upload: [{ name: 'SMPL.TKTEST', bytes: new Uint8Array(4) }, { name: 'notes.txt', bytes: new Uint8Array(1) }] }), req(''));
assert.deepEqual([r.files.map((f) => f.name), r.missing], [['smpl.tktest'], []], 'upload: the requested file is taken under its requested name');
assert.deepEqual(calls.find((c) => c[0] === 'confirm').slice(1), ['tk_uade_upload_title', 'tk_uade_upload_text:{"files":"smpl.tktest"}']);
calls.length = 0;
r = await api.companions(ctx({ confirm: false }), req(''));
assert.deepEqual([r.files, r.missing], [[], ['smpl.tktest']], 'declined: the name stays missing');
assert.ok(!calls.some((c) => c[0] === 'upload'), 'no upload after a decline');
}

function p5PlayerHook() {
const player = fs.readFileSync('ui/js/desktop/apps/synth-studio-tracker-player.js', 'utf8');
assert.ok(player.includes("if (e === 'uade' && root.SynthStudioTrackerUade) companions = (await root.SynthStudioTrackerUade.companions(v, {"), 'the player collects UADE companions before the Worker check');
const bundles = fs.readFileSync('scripts/build-ui-bundles.js', 'utf8');
const uade = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker-uade.js'");
const playerAt = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker-player.js'");
assert.ok(uade > 0 && playerAt > uade, 'the companion module sits before the player in the tracker bundle');
}
```

Register directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
await p5Companions();
await p5PlayerHook();
```

- [ ] **Step 2: Run and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-uade.js'`.

- [ ] **Step 3: Write the module**

Create `ui/js/desktop/apps/synth-studio-tracker-uade.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker: UADE companion files (plan 5, spec 6). Multi-file Amiga formats (TFMX
// mdat.* + smpl.* and others) ask for extra files by name. This module asks the render Worker
// which names a song requests (Renderer.discover), takes them from the song's Desktop folder
// (Files.siblings) or asks the user to upload them, and returns the files for the live load.
// It reaches the engine only through the host and the tk_* ABI (spec 9.2).
(function (root, factory) {
const api = factory(root);
if (typeof module === 'object' && module && module.exports) module.exports = api;
else root.SynthStudioTrackerUade = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
'use strict';

const MAX_PASSES = 3; // a companion may ask for further files

const lower = (s) => String(s || '').toLowerCase();

// Adds files whose names are not in the list yet (case-insensitive).
function merge(files, extra) {
    const out = Array.isArray(files) ? files.slice() : [];
    const seen = new Set(out.map((f) => lower(f.name)));
    for (const f of extra || []) {
        if (!f || !f.name || !f.bytes || seen.has(lower(f.name))) continue;
        seen.add(lower(f.name));
        out.push({ name: String(f.name), bytes: f.bytes });
    }
    return out;
}

// Keeps the uploaded files whose names were asked for, under the requested spelling.
function pick(uploaded, wanted) {
    const want = new Map((wanted || []).map((n) => [lower(n), String(n)]));
    const out = [];
    for (const f of uploaded || []) {
        const key = lower(f && f.name);
        if (f && f.bytes && want.has(key)) out.push({ name: want.get(key), bytes: f.bytes });
    }
    return out;
}

// companions(viewCtx, {bytes, name, path, files}) -> Promise<{files, missing}>. `path` is the
// Desktop path of a dialog open ('' for uploads and drops). Call it from a user action: the
// upload runs right after the confirm click.
async function companions(viewCtx, opts) {
    const v = viewCtx;
    const o = opts || {};
    const rend = v.host.renderer();
    let files = merge([], o.files);
    const ask = () => rend.discover({ bytes: o.bytes, name: o.name, files });
    let missing;
    try { missing = await ask(); } catch (_err) { return { files, missing: [] }; }
    let asked = false;
    for (let pass = 0; pass < MAX_PASSES && missing.length; pass++) {
        let found = [];
        if (o.path) {
            try { found = pick(await v.files.siblings(o.path, missing), missing); } catch (_err) { found = []; }
        }
        if (!found.length && !asked) {
            asked = true;
            const ok = await v.confirm(v.tr('tk_uade_upload_title'), v.tr('tk_uade_upload_text', { files: missing.join(', ') }));
            if (ok) {
                let up = null;
                try { up = await v.files.upload({ multiple: true }); } catch (_err) { up = null; }
                found = pick(up, missing);
            }
        }
        if (!found.length) break;
        files = merge(files, found);
        v.notice(v.tr('tk_uade_found', { files: found.map((f) => f.name).join(', ') }));
        try { missing = await ask(); } catch (_err) { break; }
    }
    return { files, missing };
}

return { companions, MAX_PASSES, helpers: { merge, pick } };
});
```

- [ ] **Step 4: Impact analysis for the player's `open`**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "open" --direction upstream --repo .`
Expected: many unrelated `open` symbols, or risk UNKNOWN. Confirm with `Select-String -Path ui\js\desktop\apps\synth-studio-tracker-player.js -Pattern '\bopen\('`. Expected: the definition, the calls from the open/upload/recent/drop handlers, and the `open` entry of the returned API object. Risk LOW: one `const` becomes `let`, and one line is added.

- [ ] **Step 5: Hook the player**

In `ui/js/desktop/apps/synth-studio-tracker-player.js`, inside `open(bytes, name, opts)`:
- replace `          const companions = Array.isArray(o.files) ? o.files.filter((f) => f && f.name && f.bytes) : [];` with `          let companions = Array.isArray(o.files) ? o.files.filter((f) => f && f.name && f.bytes) : [];`;
- insert this line directly above `                      await rend.info({ engine: e, bytes: copy(data), flags: 0, files: companions, name: label });`:

```js
                    if (e === 'uade' && root.SynthStudioTrackerUade) companions = (await root.SynthStudioTrackerUade.companions(v, { bytes: data, name: label, path: String(o.path || ''), files: companions })).files;
```

`entry.files` later takes the updated `companions`. The existing `tk_pl_missing` status line reports any name that is still missing (spec 11).

- [ ] **Step 6: Bundle**

In `scripts/build-ui-bundles.js`, in the `synth-studio-tracker.bundle.js` entry, insert directly above `    'ui/js/desktop/apps/synth-studio-tracker-player.js',`:

```js
  'ui/js/desktop/apps/synth-studio-tracker-uade.js',
```

Run: `npm run build:ui; npm run check:ui`
Expected: `Built ui/js/desktop/bundles/synth-studio-tracker.bundle.js (10 parts)`, or `(7 parts)` if plan 3 is not landed. `check:ui` exits 0 with the same part count.

- [ ] **Step 7: Run the tests**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 8: Graph check and commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-uade.js ui/js/desktop/apps/synth-studio-tracker-player.js scripts/build-ui-bundles.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these five files; `partial` and `truncated` false.

Run: `git commit -m "feat(tracker): the player fetches UADE companion files from the folder or an upload" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 6: Strings in 16 languages

**Files:**
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`, `scripts/test-synth-studio-tracker.mjs`
- Create (outside the repo): `C:\disposable\tracker\p5\tk-uade-i18n.json`, `C:\disposable\tracker\p5\merge-i18n.mjs`
- Test: `p5I18nKeys`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
function p5I18nKeys() {
const src = fs.readFileSync('ui/js/desktop/apps/synth-studio-tracker-uade.js', 'utf8');
const keys = [...new Set([...src.matchAll(/'(tk_uade_[a-z0-9_]+)'/g)].map((m) => m[1]))].sort();
assert.deepEqual(keys, ['tk_uade_found', 'tk_uade_upload_text', 'tk_uade_upload_title']);
for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
    const words = JSON.parse(fs.readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
    for (const k of keys) {
        const text = String(words['synthStudio.' + k] || '');
        assert.ok(text.trim(), lang + ' lacks synthStudio.' + k);
        if (k !== 'tk_uade_upload_title') assert.ok(text.includes('{files}'), lang + ' synthStudio.' + k + ' keeps {files}');
    }
}
}
```

Register directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
await p5I18nKeys();
```

- [ ] **Step 2: Run and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `AssertionError [ERR_ASSERTION]: cs lacks synthStudio.tk_uade_found`.

- [ ] **Step 3: The translation data**

Run: `New-Item -ItemType Directory -Force C:\disposable\tracker\p5 | Out-Null`

Create `C:\disposable\tracker\p5\tk-uade-i18n.json`. Write literal characters, never `\u` escapes:

```json
{
"en": { "tk_uade_upload_title": "Companion files needed", "tk_uade_upload_text": "This song needs {files}. Upload them now?", "tk_uade_found": "Loaded companion files: {files}" },
"de": { "tk_uade_upload_title": "Begleitdateien benötigt", "tk_uade_upload_text": "Dieser Song braucht {files}. Jetzt hochladen?", "tk_uade_found": "Begleitdateien geladen: {files}" },
"cs": { "tk_uade_upload_title": "Jsou potřeba doprovodné soubory", "tk_uade_upload_text": "Tato skladba potřebuje {files}. Nahrát je teď?", "tk_uade_found": "Načtené doprovodné soubory: {files}" },
"da": { "tk_uade_upload_title": "Ledsagende filer påkrævet", "tk_uade_upload_text": "Denne sang skal bruge {files}. Vil du uploade dem nu?", "tk_uade_found": "Ledsagende filer indlæst: {files}" },
"el": { "tk_uade_upload_title": "Απαιτούνται συνοδευτικά αρχεία", "tk_uade_upload_text": "Αυτό το τραγούδι χρειάζεται τα {files}. Να μεταφορτωθούν τώρα;", "tk_uade_found": "Φορτώθηκαν συνοδευτικά αρχεία: {files}" },
"es": { "tk_uade_upload_title": "Se necesitan archivos complementarios", "tk_uade_upload_text": "Esta canción necesita {files}. ¿Subirlos ahora?", "tk_uade_found": "Archivos complementarios cargados: {files}" },
"fr": { "tk_uade_upload_title": "Fichiers complémentaires requis", "tk_uade_upload_text": "Ce morceau a besoin de {files}. Les importer maintenant ?", "tk_uade_found": "Fichiers complémentaires chargés : {files}" },
"hi": { "tk_uade_upload_title": "सहायक फ़ाइलें चाहिए", "tk_uade_upload_text": "इस गाने को {files} चाहिए। क्या अभी अपलोड करें?", "tk_uade_found": "सहायक फ़ाइलें लोड हुईं: {files}" },
"it": { "tk_uade_upload_title": "File complementari necessari", "tk_uade_upload_text": "Questo brano richiede {files}. Caricarli ora?", "tk_uade_found": "File complementari caricati: {files}" },
"ja": { "tk_uade_upload_title": "付属ファイルが必要です", "tk_uade_upload_text": "この曲には {files} が必要です。今すぐアップロードしますか？", "tk_uade_found": "付属ファイルを読み込みました: {files}" },
"nl": { "tk_uade_upload_title": "Begeleidende bestanden nodig", "tk_uade_upload_text": "Dit nummer heeft {files} nodig. Nu uploaden?", "tk_uade_found": "Begeleidende bestanden geladen: {files}" },
"no": { "tk_uade_upload_title": "Følgefiler trengs", "tk_uade_upload_text": "Denne sangen trenger {files}. Vil du laste dem opp nå?", "tk_uade_found": "Følgefiler lastet inn: {files}" },
"pl": { "tk_uade_upload_title": "Potrzebne pliki towarzyszące", "tk_uade_upload_text": "Ten utwór potrzebuje plików {files}. Przesłać je teraz?", "tk_uade_found": "Wczytano pliki towarzyszące: {files}" },
"pt": { "tk_uade_upload_title": "Arquivos complementares necessários", "tk_uade_upload_text": "Esta música precisa de {files}. Enviar agora?", "tk_uade_found": "Arquivos complementares carregados: {files}" },
"sv": { "tk_uade_upload_title": "Följefiler behövs", "tk_uade_upload_text": "Den här låten behöver {files}. Vill du ladda upp dem nu?", "tk_uade_found": "Följefiler inlästa: {files}" },
"zh": { "tk_uade_upload_title": "需要配套文件", "tk_uade_upload_text": "这首曲子需要 {files}。现在上传吗？", "tk_uade_found": "已加载配套文件：{files}" }
}
```

- [ ] **Step 4: The merge script**

Create `C:\disposable\tracker\p5\merge-i18n.mjs`:

```js
// Merges {lang: {key: text}} (keys without the synthStudio. prefix) into ui/lang/desktop/<lang>.json.
// Refuses to touch a file that does not round-trip through JSON.stringify(…, null, 2), so the existing
// formatting stays byte-for-byte the same apart from the added keys; the line ending and the final
// newline are kept.
import fs from 'node:fs';
import path from 'node:path';

const [dataPath, langDir] = process.argv.slice(2);
if (!dataPath || !langDir) throw new Error('usage: node merge-i18n.mjs <data.json> <ui/lang/desktop>');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const keys = Object.keys(data.en || {});
if (!keys.length) throw new Error('no English keys');
for (const lang of LANGS) {
const add = data[lang];
if (!add) throw new Error('missing language ' + lang);
for (const k of keys) if (typeof add[k] !== 'string' || !add[k].trim()) throw new Error(lang + ' lacks ' + k);
for (const k of Object.keys(add)) if (!keys.includes(k)) throw new Error(lang + ' has an extra key ' + k);
const same = lang === 'en' ? [] : keys.filter((k) => add[k] === data.en[k]);
if (same.length) console.log(lang + ' equals English for: ' + same.join(', '));
}
for (const lang of LANGS) {
const file = path.join(langDir, lang + '.json');
const raw = fs.readFileSync(file, 'utf8');
const eol = raw.includes('\r\n') ? '\r\n' : '\n';
const body = raw.replace(/\r\n/g, '\n');
const nl = body.endsWith('\n') ? '\n' : '';
const obj = JSON.parse(body);
if (JSON.stringify(obj, null, 2) + nl !== body) throw new Error(file + ' does not round-trip; refusing to rewrite it');
for (const k of keys) obj['synthStudio.' + k] = data[lang][k];
fs.writeFileSync(file, (JSON.stringify(obj, null, 2) + nl).replace(/\n/g, eol));
}
console.log('merged ' + keys.length + ' keys into ' + LANGS.length + ' files');
```

- [ ] **Step 5: Merge**

Run: `node C:\disposable\tracker\p5\merge-i18n.mjs C:\disposable\tracker\p5\tk-uade-i18n.json ui/lang/desktop`
Expected: `merged 3 keys into 16 files`, with no `equals English` line.

- [ ] **Step 6: Run the tests**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '(?i)(TestTranslations_AllKeysPresentInAllLanguages|TestTranslations_AllJSONFilesParse|TestTranslations_NoNestedStructures|TestDesktopUsedI18nKeysExistInAllLanguages|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_JS_HardcodedUIToasts|TestSharedTranslateSupportsBracePlaceholderFormats)' -count=1 -v`
Expected: 7 `--- PASS` lines and `ok`.

- [ ] **Step 7: Graph check and commit**

Run: `git add ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these 17 files; `partial` and `truncated` false.

Run: `git commit -m "feat(tracker): UADE companion strings in all 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 7: Notices and README

**Files:**
- Modify: `licences/THIRD_PARTY_NOTICES.md` (before `## Browser Linux (unkernel)`), `tools/tracker-wasm/README.md` (append)

- [ ] **Step 1: The notice**

In `licences/THIRD_PARTY_NOTICES.md`, insert this text directly before the line `## Browser Linux (unkernel)`, followed by one blank line:

```markdown
## Synth Studio — Tracker engine UADE (GPL-2.0-or-later)

The Tracker Player opens exotic Amiga formats (TFMX, Future Composer, Hippel and
200+ more) with `ui/js/vendor/tracker/uade.wasm`, which
`scripts/build-tracker-vendor.mjs` builds from pinned sources:

- UADE 3.05 (https://gitlab.com/uade-music-player/uade at commit
659d2fb2dda66bb16ae43b46147135759f993d8e): the UAE-derived emulator core
`uadecore` and the frontend library `libuade`, GNU GPL version 2 or later.
AuraGo patches it to run in-process and step-wise
(`tools/tracker-wasm/patches/uade-3.05.json`) and adds a glue
(`tools/tracker-wasm/glue/uade_*.c`, `glue/uade-include/`) under the same
licence.
- bencodetools (https://gitlab.com/heikkiorsila/bencodetools at commit
5fa73d33780cc5a70b8958b955a01d8d12aa7660), BSD-2-Clause, Copyright (C)
2009-2020 Heikki Orsila.
- `ui/js/vendor/tracker/uade-players.bin` bundles UADE's score (GNU LGPL 2.1)
and its eagleplayers. UADE states that the players are under various
licences, stated inside each player binary. They ship exactly as the UADE
source tree ships them.

`uade.wasm`, its glue and `uade-players.bin` are GPL-2.0-or-later; the browser
combination containing them follows GPL terms. AuraGo's JavaScript talks to
`uade.wasm` only over the `tk_*` C ABI. The corresponding source ships as
`ui/js/vendor/tracker/sources.zip` (UADE and bencodetools sources, patches,
glue, export lists and the build script);
`node scripts/build-tracker-vendor.mjs --verify-sources` rebuilds `uade.wasm`
from it byte for byte. The licence texts are in
`ui/js/vendor/tracker/licenses/`. Nothing of it is linked into the Go binaries.
```

- [ ] **Step 2: The README section**

Append to `tools/tracker-wasm/README.md`, after the spike record from Task 1:

```markdown

## UADE (plan 5)

`uade.wasm` runs UADE 3.05 in-process. libuade (the frontend) and uadecore (the 68k/Paula
emulator) share one wasm instance and talk over two in-memory pipes (`glue/uade_pipe.c`).
When libuade waits for data, `glue/uade_core.c` steps the core: one complete batch of frontend
messages, or at most 20000 68k instructions. The patches in `patches/uade-3.05.json` replace
uadecore's blocking `m68k_go()` loop with these steps. One instance plays one song at a time.

| File | Purpose |
|---|---|
| `patches/uade-3.05.json` | In-process hooks in uade.c, newcpu.c, uademain.c, audio.c and uadestate.c; build68k reads `table68k`; gencpu writes to stdout |
| `glue/uade-include/` | Headers UADE's configure would write, `uade_tk.h`, and the code the patched files include |
| `glue/uade_pipe.c`, `uade_os.c`, `uade_stubs.c` | Pipes, OS layer, no-op state detection and core logging (they need libzakalwe) |
| `glue/uade_vfs.c` | Read-only files: the eagleplayer bundle at `/uade`, companion files by base name |
| `glue/uade_core.c` | Step-wise uadecore |
| `glue/uade_glue.c` | The `tk_*` ABI (engine id 3) |
| `exports-uade.txt` | `tk_set_filename`, `tk_add_file`, `tk_clear_files` |
| `uade-spike.mjs` | The plan 5 go/no-go spike |

`uade-players.bin` (`TKUADEP1`):
- the 8-byte magic `TKUADEP1`, then a u32 LE entry count;
- per entry: a u16 LE name length (at most 248), the UTF-8 name, a u32 LE data offset and a u32 LE data length;
- then the data.

Entries are sorted by name: `eagleplayer.conf`, `players/**` (including `players/ENV/` and `players/S/`), `score` (from `amigasrc/score/score`) and `uaerc`. The engine mounts them at `/uade/<name>`. JS adds the bundle once per handle with `tk_add_file(h, "uade-players.bin", …)`.

Commands:

  node scripts/build-tracker-vendor.mjs --pin --reference-uade <checkout> --reference-bencode <checkout>
  node scripts/build-tracker-vendor.mjs --engine uade --uade-src <checkout> --bencode-src <checkout> --out <dir> [--no-players]
  node scripts/build-tracker-vendor.mjs --verify-sources   # rebuild uade.wasm from sources.zip and compare
  node tools/tracker-wasm/uade-spike.mjs <dir> [--log] [--record]

`sources.zip` is the corresponding source of `uade.wasm`:
- `uade/` holds pristine UADE (without `players/`);
- `bencodetools/` holds bencodetools;
- `aurago/` holds the build script, patches, glue, `tk_abi.h`, export lists, `sources.json`, the emsdk version and the ABI module.

An edit to any of the `aurago/` files needs a full vendor build (`node scripts/build-tracker-vendor.mjs`). Otherwise `--check` reports `Stale sources.zip`.
```

- [ ] **Step 3: Checks**

Run: `npm run test:synth-studio; node scripts/build-tracker-vendor.mjs --check`
Expected: `synth-studio-tracker: all checks passed`, then `tracker vendor check ok: 15 files, engines openmpt, hvl, uade`. The README is not inside `sources.zip`.

- [ ] **Step 4: Graph check and commit**

Run: `git add licences/THIRD_PARTY_NOTICES.md tools/tracker-wasm/README.md; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files; `partial` and `truncated` false.

Run: `git commit -m "docs(tracker): UADE notice and build notes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 8: Browser check and final verification

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go` (directly above `// ---- Tracker end ----`)

- [ ] **Step 1: Impact analysis**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .`
Expected: no callers (a test entry point), risk LOW or UNKNOWN. Confirm with `Select-String -Path ui\*.go -Pattern 'TestDesktopSynthStudioBrowser\('`. Expected: only the definition.

- [ ] **Step 2: Insert the check**

Insert directly above the line `	// ---- Tracker end ----`:

```go
	// Plan 5: the GPL assets are served, UADE renders a self-built AHX song (plan 1's 72-byte tune,
	// position repeated 128 times) in the render Worker, and discover names the companion file a
	// TFMX song asks for. Everything goes through SynthStudioTrackerHost (spec 9.2).
	{
		for _, asset := range []string{"/js/vendor/tracker/uade.wasm", "/js/vendor/tracker/uade-players.bin", "/js/vendor/tracker/sources.zip"} {
			res, err := http.Get(srv.URL + asset)
			if err != nil {
				t.Fatalf("GET %s: %v", asset, err)
			}
			res.Body.Close()
			if res.StatusCode != http.StatusOK {
				t.Fatalf("GET %s: status %d", asset, res.StatusCode)
			}
		}
		page.MustEval(`async()=>{
			const b=Uint8Array.from([84,72,88,0,0,60,128,1,0,0,4,1,1,0,1,0,0,0,0,0,0,0,100,16,0,100,16,0,100,16,0,100,16,0,64,3,1,64,1,64,200,1,0,0,0,0,0,0,0,0,32,32,0,0,1,1,1,0,0,0,84,75,32,116,101,115,116,0,115,97,119,0]);
			const n=128,off=52+8*n,head=Array.from(b.subarray(0,14)),pos=[];
			head[4]=off>>8;head[5]=off&255;head[6]=128|(n>>8);head[7]=n&255;
			for(let i=0;i<n;i++)pos.push(...b.subarray(14,22));
			const ahx=Uint8Array.from([...head,...pos,...b.subarray(22)]);
			const rend=SynthStudioTrackerHost.renderer();
			const r=await rend.render({engine:'uade',bytes:ahx,name:'AHX.tktest',files:[],maxSeconds:2});
			const dv=new DataView(r.wav);let peak=0;
			for(let o=44;o+1<dv.byteLength;o+=2)peak=Math.max(peak,Math.abs(dv.getInt16(o,true)));
			const mdat=new Uint8Array(2048);[...'TFMX-SONG by'].forEach((c,i)=>{mdat[i]=c.charCodeAt(0)});
			const missing=await rend.discover({bytes:mdat,name:'mdat.tktest',files:[]});
			window.__p5={frames:r.frames,peak,engine:r.info.engine,missing:missing.join(',')};
		}`)
		check("UADE renders a self-built AHX song in the render Worker", `()=>!!window.__p5&&window.__p5.engine==='uade'&&window.__p5.frames===88200&&window.__p5.peak>0`)
		check("UADE discover names the TFMX companion file", `()=>window.__p5.missing.split(',').includes('smpl.tktest')`)
		check("the UADE check leaves no browser errors", `()=>fixtureErrors.length===0`)
	}
```

- [ ] **Step 3: Run the browser test**

Run: `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v`
Expected: `--- PASS: TestDesktopSynthStudioBrowser` and `ok` for the `ui` package.

If it fails with `context deadline exceeded`, raise the page timeout in that test by 60 seconds (plan 4 Task 6 Step 3 names the line) and re-run.

- [ ] **Step 4: Final verification**

Run: `node scripts/build-tracker-vendor.mjs --check; node scripts/build-tracker-vendor.mjs --verify-sources`
Expected: `tracker vendor check ok: 15 files, engines openmpt, hvl, uade`, then `tracker sources check ok: …byte-identical…`.

Run: `node scripts/build-tracker-vendor.mjs --rebuild-check`
Expected: `tracker rebuild check ok: 16 files byte-identical` (the 15 manifest files plus `manifest.json`). This recompiles every engine in a temp folder.

Run: `npm run test:synth-studio; npm run check:ui`
Expected: exit code 0 with `synth-studio-tracker: all checks passed`; `check:ui` exits 0.

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '(?i)(TestShippedWebAssetsLoadNothingExternal|TestTranslations_AllKeysPresentInAllLanguages|TestDesktopUsedI18nKeysExistInAllLanguages)' -count=1 -v`
Expected: 3 `--- PASS` lines and `ok`.

Run: `(Get-Item ui\js\vendor\tracker\uade.wasm, ui\js\vendor\tracker\uade-players.bin, ui\js\vendor\tracker\sources.zip | ForEach-Object { $_.Name + ' ' + $_.Length }) -join '; '`
Expected: the three measured sizes. Put them in the final report (spec 3.6 asks for the actual sizes).

- [ ] **Step 5: Graph check and commit**

Run: `git add ui/desktop_synth_studio_browser_test.go; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file; `partial` and `truncated` false.

Run: `git commit -m "test(tracker): browser test renders UADE and discovers a TFMX companion" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

Run: `git log --oneline -9`
Expected: the eight plan 5 commits (Tasks 1-8, with Task 2 and Task 3 one commit each), newest first.
