# WasBas

WasBas compiles a BASIC dialect to WebAssembly with garbage-collected types (WasmGC) inside AuraGo. This page is the technical reference. The [IDE chapter](wasbas-manual/en/02-ide.md) describes the editor and HTML export.

## Create a program with the agent

In the AuraGo IDE, choose **Create with agent** on the welcome screen, in the project sidebar or through the command palette (Ctrl+Shift+P). This requires administrator access, a writable desktop and a configured model. Describe what the program should do, including its inputs and expected results. For example, try “Make a multiplication quiz with five questions, a running score and a restart button.”

Leave the provider on **Default** to use the configured route. To pin a provider for this program, select a configured chat provider. Choose a suggested chat model or enter a model ID supported by that provider. Turning off catalog suggestions leaves configured profiles and custom model IDs available. The selection applies to the whole request, including any correction. It leaves the global configuration unchanged.

Select **Generate program**. The dialog closes and `src/main.bas` opens in a read-only editor. The timer shows elapsed time. The status distinguishes waiting for the model, receiving output before the first BASIC line, writing code, searching for assets and checking the program. Private reasoning stays hidden. Scroll up to read earlier lines. Cancel to return to the previous project.

The selected model receives your description. Omit credentials and private information. Choose the options independently before submitting. Both start off and take priority over conflicting instructions in the description.

- **Create a GUI application** requires a WasBas form with event handling. Leave it off for console programs or graphics without forms.
- **Use Game Maker assets** requires a catalog search and the use of at least one matching asset. The model can request up to six searches in one batch. The project includes the referenced files and license notices. Without a match, change the description or clear this option. It is unavailable when Game Maker is disabled.

The agent works on a new in-memory project. It can list, read, write, copy, move and delete BASIC modules, make exact or line-based corrections and check the project with the compiler. It can edit up to 16 files under `src/` with a combined size of 128 KiB. It cannot access the current project, other files, private chat or general agent tools. The preview shows updated files as they arrive. If review is needed, use the file selector to inspect each module.

On large routes, a call can use up to 65,536 output tokens including reasoning. Provider limits still apply. The IDE allows five minutes per call and extends this to at most 20 minutes while the model produces output at a sustained rate. The whole request is limited to 30 minutes. A stalled stream can time out sooner.

AuraGo compiles the complete project and checks both choices before opening it. One automatic correction can use the submitted files and diagnostics. An output cutoff clears the preview and requests a shorter program. Asset search, file edits, compiler checks and corrections share a limit of eight billable model calls per request. Cancelling stops further work but a provider may already have processed a request.

If generation fails, the dialog reopens with your description. For an output limit, request a smaller program or select a model with a higher output limit in the dialog. For a context limit, shorten the description or select a model with a larger context window.

A successful build opens for editing automatically when the project is unchanged and no review is pending. With unsaved work or sensitive calls, review the file and choose **Open in editor**. Check any flagged host services, storage, network access, speech synthesis, camera or microphone calls before acknowledging them. Acknowledgement grants no runtime permissions. A successful build alone cannot verify that a program is correct or safe.

The IDE asks before discarding unsaved changes. The new program opens as an editable, unsaved preview. Use **Run** to start it and **Ctrl+S** to save it under a new project name. Generation is available inside AuraGo only. Exported programs do not include the generator.

## Insert a Game Maker asset

Open a client BASIC file in a project or preview and choose **Insert asset** beside the editor tabs. Server modules cannot use these loaders. Search by name, pack, action or direction.

- **2D** offers single images and actions like `boar hit up-right`. Preview the actual sequence. For an animated strip, put the suggested `Update(DeltaTime())` and `Draw()` calls in the game loop before `Flip`.
- **Sprite sheets** offers all 22 fixed grids. Try `ranger_idle` and choose an animation. WasBas inserts its exact cell sequence, including held poses. Use `SpriteSheet.Define` or `Sequence` for additional actions on the same grid. See [Images and sprites](wasbas-manual/en/26-images.md).
- **3D** offers static models like `airliner` and animated models like `diver swim`. Select a named action or leave playback off. Shared humanoid tracks are embedded in the project's GLB. Call `RenderWorld` with your camera, then `Flip` each frame. See [Model clips](wasbas-manual/en/42-3d-look.md).
- **Sound** lets you listen before inserting an effect. Try `forest`.

WasBas copies the PNG, GLB or WAV and its pack license into `assets/`. The editor inserts a working `LoadImage`, `LoadMesh` or `LoadSound` assignment with a comment naming the asset and pack. Multi-frame images also get `SetFrames`. WasBas keeps `Option` and `Import` lines first. With the cursor inside a generated form, the loader goes above the form so the designer can still edit it. Repeated insertions reuse identical files and give each handle a distinct name. Changed files are protected. Undo removes the inserted code and leaves the files available to other code.

Generated programs bring along the assets they reference from the search. An unsaved preview keeps these files and any manual additions in memory. Save the preview to write them to the new project. Export or install directly from either a preview or a saved project. Imported assets and license notices stay selected automatically. A missing referenced catalog file or pack license blocks export. Commented examples do not require assets. If an import is interrupted after the license is saved, repeat the import to reuse it. The player reads the packaged files offline without Game Maker. The export limits are 16 MiB per file and 64 MiB total.

## Install on the virtual desktop

Open your program in WasBas and choose **Install** next to **Export**, or use the command palette. Enter the app name and select its assets. The installer uses your current editor buffers, including unsaved edits. You can also install an agent draft after opening it in the editor. Save the project separately if you want to edit it later.

The preview shows the icon the desktop will use. Each program gets automatic artwork based on its name, including programs installed with an earlier version. To use your own image, select **Choose icon…** and pick a PNG, JPEG or WebP file up to 5 MiB. The browser fits the picture into a 64 × 64 square without stretching it. Only the thumbnail is sent to AuraGo. Updates keep your chosen icon. Select **Automatic icon** to restore the default when you update.

Installation requires administrator access, a writable virtual desktop and `virtual_desktop.allow_generated_apps`. Check any highlighted commands before you confirm. Running a program can send data to other services, incur costs or change its files. The app runs in the WasBas sandbox with AuraGo's current integration permissions. It receives no optional agent tools. Microphone and network access still use the player's permission checks.

Double-click the desktop icon or find the app under **Installed** in the Start menu. It opens in its own window. The signed package contains the compiled program, its selected assets and any compiled server functions. It contains no copy of the editor project or its saved data. Asset limits are 16 MiB per file and 64 MiB total. The encoded package must fit both the desktop file limit and the 96 MiB package limit.

To publish changes locally, install again under the same name and choose **Update**. Close and reopen the app to load the new version. Choosing a different name creates an independent app. Each installation keeps its own files, databases and game saves under `WasBasData/<app-id>/`. The ID matches the directory under `Apps/`. Back up this data before updating a program that changes its database schema.

Removing the shortcut leaves the app installed. Use the desktop's app manager to uninstall it. Uninstalling removes the package and its shortcuts and leaves the data directory intact. Reinstalling after removal creates a new ID and a fresh data directory.

## Forms and events

Choose **New form** and drag controls from the toolbox onto the form. Edit properties on the right, then double-click a control to write an event procedure. **3D example** adds a rotating cube, a speed slider, a timer and a reset button to a blank project. See [Designing a form](wasbas-manual/en/02-ide.md#designing-a-form) and the [GUI reference](wasbas-manual/en/ref/g.md#ref-guiadd).

The designer writes a marked BASIC block in the entry file. Keep your own procedures outside it. Use **Add window** to place multiple forms in one program. Each form owns up to 128 controls, including timers. One shared 2D/3D drawing surface is available per program. The first form controls the generated loop's lifetime. Later forms can close and reopen independently. Drag title bars in Design to set initial positions or in the player to move running windows. The player strip brings covered windows forward. A Frame groups controls visually. Use the selected TabStrip index to switch their visibility in code. The widgets run inside the browser sandbox and travel with the offline HTML export. Native VB6 project files, COM and ActiveX controls are outside this format.

## Standalone browser applications

**Export → Standalone HTML** compiles the current in-memory project with the Release profile and downloads one offline HTML file. The editor uses the existing build and project asset endpoints. It requests a portable scalar build and, after a successful SIMD128 probe, a SIMD build. Only distinct modules are kept. The standalone player probes again when choosing a module. A browser with WasmGC is required.

The export includes the sandboxed runtime and selected visible files from the project's `assets/` directory, up to 16 MiB per file and 64 MiB total. Gallery previews supply their bundled assets. Three.js and Rapier and their notices are included according to module imports. Source buffers, debug maps, desktop settings and previous program saves are excluded. Anyone who receives the HTML file can extract its bytecode, constants and assets.

The parent creates an opaque sandbox with a local runner document. It handles restart, stop, full screen and opt-in microphone levels. The application stores new saves in browser storage under a random key per export. Local-file storage, microphone access and audio activation depend on browser settings. No AuraGo service is needed to play a downloaded program.

The export policy adds `worker-src blob:` only for a program that imports `wb_par`, which is the host module of threads (see Threads below), or `wb_ai`, the host module of the AI models (see Export of programs with AI models). Other exports keep the policy unchanged, so a program without threads or models gets no permission to start workers.

## Native app export

Select **Export → Desktop or Android app** and the destination device. Administrator access and Desktop write permission are required. The server packages the same offline player in memory with a fixed, prebuilt WebView host. Every AuraGo platform can export all targets without internet access, installed development tools or release downloads. Expand the application's bottom status line for playback and microphone controls.

| Target | Download | Runtime |
| --- | --- | --- |
| Windows AMD64 or ARM64 | One EXE | Microsoft Edge WebView2 Runtime |
| Linux AMD64 or ARM64 | ZIP with one executable | glibc 2.28+, GTK 3, WebKitGTK 4.1 and zlib |
| macOS Intel or Apple silicon | ZIP with one .app bundle | WKWebView |
| Android | One universal APK | Android 8+ with current Android System WebView |

All four require a WebView with WasmGC support. Extract ZIPs before launching. Desktop hosts inflate the zlib payload into memory. Android streams the compressed HTML asset from the APK. No RAM disk, local HTTP listener, extracted web directory or bundled browser is required. System WebView profiles, caches and new saves can persist on disk. Network commands retain the player's per-run review and are subject to platform restrictions. On Android only network and microphone imports add their corresponding manifest permissions.

Windows packages have no publisher signature. The macOS launcher is not notarized. Local APKs use a fresh package ID and one-time signing key, so another export installs separately. Use a developer-controlled signing process for distribution and updates. Projects that depend on server modules still need **Application with backend**. Host sources, build inputs and verification are in [the native export guide](../internal/wbapp/native/AGENTS.md).

## Network and documents

See the handbook's **Using HTTP, WebSockets and structured data** section and reference entries H, J, N, S, U and X. Gallery examples 35–37 are JSON Explorer, XML Navigator and Echo Terminal. The sample documents work offline. Connecting to an external service is optional.

- `wb_data` implements string-based JSON Pointer and XML element paths, editing, validation, serialization and URL component encoding in Go and JavaScript. Document input is limited to 1 MiB and 64 levels. XML uses literal prefixes and has no DTD or external entity support.
- `wb_net` operations return asynchronous handles. Yield with `Sleep`, `Flip` or form timers. Check `NetState`, then `HttpStatus` and `NetError`. Release each handle with `NetClose`. The interpreter and Node test host return the offline handle 0.
- The player asks for a method and origin grant per run. It passes approved requests through a private message port to an opaque transport iframe. The main runner retains its network restrictions. No AuraGo proxy, raw TCP or UDP sockets are involved. A standalone HTML file embeds the optional transport only when it imports networking.
- The browser accepts HTTPS and WSS, plus HTTP and WS for 127.0.0.1 and localhost. Use an endpoint separate from the application host. HTTP requires CORS for an opaque origin, omits browser credentials and rejects redirects. WebSockets carry text and can include destination cookies. Avoid embedding secrets. Stop and restart clear permissions and abort active work.

## Animated sprites

See [Images and sprites](wasbas-manual/en/26-images.md) for the API, runnable examples and collision rules.
Koi Garden (38) animates a school of fish along a Bézier route. Prism Pass (39) compares hulls with opaque pixels and uses simulation substeps. Silk Sky (40) joins deformed strips and combines steering, tweens and bumps.

The compiler includes `sprites.bas` when a program names `SpriteSheet`, `Sprite2D` or `SpritePath`. The interpreter and Wasm share the same BASIC implementation. The host supplies frame dimensions, frame count and `DrawSpriteQuad` through `wb_gfx` rows 241–244. The renderer and masks split each frame along its top-left to bottom-right diagonal. Object-to-object contact requires positive overlap area. Check fast objects at intermediate poses.

## Synthesizer, scores, game sounds and speech

Open the **Music** group in the gallery and click inside the running program to enable audio. See [Sound](wasbas-manual/en/28-sound.md) for patches, ranges, effects, and code. The same programs run in an exported HTML file.

| Demo | Try it | Implementation |
|---|---|---|
| 41 Velvet Keys | Hold A, D and G together. Switch patches with 1 to 4. | 16 channels, 48 live voices, 25 patches, ADSR, per-note filters and 12 stackable channel or master effects. |
| 42 Night Train | Play over a six-track score. Space stops or restarts it. | Format 0 and 1 Standard MIDI Files with tempo changes, running status and SMPTE timing. MIDI programs select synth families. Channel 10 plays percussion. |
| 43 Copper Tide | Toggle the master effects with Space. | Streaming stereo Amiga MOD through the bundled libopenmpt engine. Order and row follow the audible block. |
| 44 Arcade FX | Click either side of a pad to change pitch. | Twelve named Bfxr presets plus single-sound [Bfxr](https://www.bfxr.net/) JSON or compact share strings in a local file. No network request. |
| 45 Voice Link | Space plays a line, L changes language, V chooses a voice, X cancels. | Local browser speech with captions. Speech is separate from the Web Audio mix. |

The compiler emits host rows 245–264. The runner loads only the required modules. `MidiMessage` plays channel messages on the internal synth without opening a device. Each score has an independent bank or tracker player. Four concurrent song players share the 32 sample playback slots. MIDI input is limited to 8 MiB, 256 tracks and 200,000 events. A MOD may occupy 16 MiB. Both formats have a two-hour duration limit. Each Bfxr file is limited to 64 KiB. Project and gallery size limits still apply.

`Speak` accepts up to 2048 UTF-16 code units per line. Only browser voices marked local are eligible. Up to 16 lines can wait behind the active line. The player waits up to 2.5 seconds for the initial voice list. Stop and restart cancel pending speech. The interpreter and Node test host check arguments and asset availability without decoding or speaking. They never record speech commands.

## Pico Station

Open **Graphics & simulation → Pico Station** to run the independent PICO-8 fantasy console example. The whole console, including the Lua compiler, virtual machine, display, synthesizer driver and editors, is a WasBas project. It needs no external emulator, firmware, network access or game download.

| Key | Cartridge | Controls |
| --- | --- | --- |
| 1 | [Neon Wake](../internal/wasbas/testdata/pico8/neonwake.p8) | Press Z to race. Steer between the green gates with Left and Right. Hold X to boost. |
| 2 | [Moon Orchard](../internal/wasbas/testdata/pico8/moonorchard.p8) | Move with Left and Right. Press Z twice to double jump. Gather all the fruit and avoid the creature on the ground. |
| 3 | [Relay Zero](../internal/wasbas/testdata/pico8/relayzero.p8) | Move with Left and Right, hold Z to shoot and press X for a spread shot when charged. |

The three original, editable games and their music are covered by the [repository MIT license](../LICENSE). The matching source strings are embedded in the demo so the gallery can run offline. **P** pauses and **Restart** boots the current cartridge. The two gamepads use arrows with Z/X (also C/V), and ESDF with A/Q. Both Z and Y work for the first action on QWERTZ keyboards.

**Sound** starts with a game key, a click on the display or **Enable sound**. Selecting a game also starts its music. Use **M** or **Mute** / **Unmute** to switch audio on and off. Muting persists across cartridge changes. Each built-in game uses three voices for its looping music and leaves one free for effects. Imported cartridges supply their own music and effects.

### Loading and editing

1. **F7** or **Open cart** reads one local `.p8` text cartridge, `.lua` source, `.rom` image or 160 × 205 non-interlaced RGBA `.p8.png`. The console limits inputs to 512 KiB. Compressed ROMs may use legacy or PXA code. The loader extracts the guest data from the image. An ordinary cover picture has no runnable cartridge.
2. **New** opens a starter program. **Code** edits Lua in pages of 16,384 characters. **Sprites** paints an 8 × 8 tile and its flags. **Map** places tiles in a 128 × 64 map. Its lower 32 rows overlap the lower half of the sprite sheet.
3. **SFX** paints up to 32 notes per effect. Select pitch by height and use zero volume to erase. **Music** assigns up to four effects per pattern and sets song loop and stop flags. **Play** starts the current version from the beginning.
4. Use **Save .p8** and confirm the text download in the IDE before switching cartridges. This writes source, sprites, flags, map, sound effects and song patterns. The original cover, running RAM and game saves are separate. Guest `cartdata`, `dget` and `dset` use the WasBas program store.

### Compatibility

The project implements a 128 × 128 packed display, 16 drawing colors with palette remapping, memory operations, two gamepads, 30 and 60 Hz callbacks and cooperative `flip()`. It interprets a PICO Lua subset with 16.16 arithmetic, tables, functions, closures and shorthand operators. The frame budget bounds guest loops. A cartridge error leaves the library and editors available.

Timing, font glyphs, random sequences and synthesis are approximations. The example does not implement every Lua feature, custom hardware extension, multi-cartridge loading or the online services of the original console. Use the [PICO-8 manual](https://www.lexaloffle.com/dl/docs/pico-8_manual.html), [controller glyphs](https://nerdyteachers.com/PICO-8/Guide/p8scii), [text format](https://pico8wiki.com/index.php?title=P8FileFormat) and [PNG layout](https://pico8wiki.com/index.php?title=P8PNGFileFormat) as format references. Check specific external games in the console before relying on compatibility.

## Loading tapes and disks in the emulators

Open **Graphics & simulation** and choose **ZX Spectrum 48K** or **Commodore 64 Emulator**. The gallery starts an editable WasBas form with a `Canvas2D` display. Both examples work offline.

1. Click **F7 Open image** and select a local file up to 4 MiB. The browser reads it into the current session. Opening an image lists its files and leaves guest RAM alone.
2. Select an entry. **Load** starts a fresh machine and loads the file without requesting execution. **Load + Run** starts a fresh machine and also requests execution. Both discard the current guest session. Use **Load** for screens, data or code with a separate entry point.
3. **Focus keyboard** sends keystrokes to the guest again after navigating the list. **Eject** releases the image and leaves loaded RAM in place. Use **F2** to reset or **Esc** to exit.

| Machine | Media | What the loader reads |
| --- | --- | --- |
| C64 | `.prg`, `.p00`, `.t64` | Programs with a load address, including individual entries in tape archives. |
| C64 | `.tap` | [C64 raw tape v0/v1](https://www.computerbrains.com/tapformat.html) with [standard ROM pulses](https://www.c64-wiki.com/wiki/Datassette_Encoding), odd parity and XOR checksums. |
| C64 | `.d64`, `.d71`, `.d81` | PRG directory entries and linked sectors. D64 supports 35, 40 and 42 tracks. Sector error tables may be present. |
| Spectrum | `.tap`, `.tzx` | BASIC and CODE header/data pairs. [TZX](https://worldofspectrum.net/TZXformat.html) supports standard blocks and byte-aligned turbo and pure data blocks with ROM framing. |
| Spectrum | `.trd`, `.scl` | B and C files from [TR-DOS](https://sinclair.wiki.zxnet.co.uk/wiki/TR-DOS_filesystem) disks and [SCL archives](https://sinclair.wiki.zxnet.co.uk/wiki/SCL_format). |
| Spectrum | `.dsk` | Standard and extended containers with the [40-track, single-sided +3 layout](https://worldofspectrum.net/ZXSpectrum128%2B3Manual/chapter8pt27.html), nine 512-byte sectors per track and a +3DOS file header. |

On the C64, Aura BASIC issues `RUN` for `$0801` or `SYS` at another load address. On the Spectrum, the 48K ROM reads BASIC through `LOAD ""` and can read following blocks via [LD-BYTES](https://skoolkid.github.io/rom/asm/0556.html). **Load + Run** uses the saved start line or the first BASIC line. CODE loads directly into RAM and starts at its load address on request. **F1** types the Spectrum demo, **F3** toggles turbo and arrows plus Tab act as a Kempston joystick.

These readers extract files. They do not emulate a drive controller, write to images or reproduce custom loader timing. A program that needs a 1541, TR-DOS, +3DOS calls, banked 128K RAM or a custom tape protocol may stop after its initial load. The catalog holds up to 256 program entries or 512 Spectrum blocks. The two machines use different `.tap` formats.

For a custom form, set the `FileTransfer` component's `Format` to `Binary` and optionally set `Accept` to a comma-separated extension list such as `.tap,.tzx`. Call `Files1_Import` from a user action. In `Files1_Imported`, read `Files1_Value()` and `GuiGet("Files1", "FileName")`. Each string code unit holds one byte, so `Asc(Mid(content, offset + 1, 1))` reads a zero-based offset. Clear `Result` after consuming it. The host retains one binary result per run. Binary import uses the browser picker and has no export operation. JSON and CSV keep their 16 KiB limit.

## Commodore 64 emulator

Open **Graphics & simulation → Commodore 64 Emulator** in the gallery and click the screen. The example runs offline. Its own character generator, reset routine, Mini BASIC and machine-code demo are included in the editable WasBas project. No Commodore ROMs are bundled.

| Key | Action |
| --- | --- |
| F1 | Start Night Flight at $C000. Steer with the arrow keys and hold Space to play the arpeggio. |
| F2 | Reset RAM and clear the BASIC listing. |
| F3 | Show the command reference. |
| F4 | Return to the monitor and keep the BASIC listing. |
| F6 | Cold boot Aura BASIC and run the system diagnostic. Discards the current ROM session. |
| F7 | Open a local program, tape or disk image. |
| F8 | Boot Aura BASIC 64 and its KERNAL on the emulated 6510. |
| Esc | Exit the example. |

Click **F8 ROM** or press **F8** for the separate open firmware. F5 restarts the WasBas player. The 6510 executes the reset vector, screen editor, BASIC interpreter and KERNAL calls from the ROM images. In this mode F2 resets the ROM, F4 leaves it and returns to the monitor. Switching modes discards the ROM session. Mini BASIC's numbered listing stays separate.

Try the following lines in ROM mode. `LIST` lets you inspect the program before `RUN`.

```basic
10 FOR I=1 TO 5
20 PRINT "AURA 64  ";I*I
30 NEXT I
RUN
```

Press **F6** or click **F6 Test** to start the diagnostic. Its 16 groups cover the CPU, RAM banking, I/O, KERNAL calls, BASIC execution and typed arrays. A green border and `ALL 16 GROUPS PASSED` confirm that run. A red border marks a failure or timeout. Use F4 to leave or F6 to repeat. The [firmware guide](../internal/wasbas/c64rom/README.md) explains how to build the same PRG, run the independent tests and compare ROMs. The BASIC and KERNAL images are a matched pair.

In the monitor, enter one line at a time at the `READY.` prompt. Try this short loop, then use `LIST` to see the stored lines or `NEW` to clear them.

```basic
10 A=A+1
20 PRINT "HELLO C64 ";A
30 IF A<8 THEN 10
RUN
```

Mini BASIC supports 128 numbered lines, integer variables A–Z, arithmetic, `PRINT` or `?`, `CHR$`, `PEEK`, `POKE`, `IF … THEN` with a line number, `GOTO`, `SYS`, `CLS` and `END`. Use one statement per line. Type `POKE 53280,0` for a black border. For a machine-code example enter `M C000 EE20D060`, inspect the bytes with `D C000`, then use `SYS 49152`. The 6510 increments the border register and returns. Night Flight also uses $C000 and will overwrite that sample.

The CPU implements 151 documented and 86 additional NMOS opcodes, page-crossing penalties, decimal mode, read-modify-write bus writes, bank switching, interrupts and the indirect jump wrap. Twelve JAM codes and seven unstable opcodes stop with a diagnostic. The frame-based VIC-II draws text, bitmaps, multicolor cells and sprites. CIA timers, the keyboard matrix and joystick port 2 feed the machine. Three synth channels approximate the SID. Cycle-exact raster effects, hardware-level drive emulation and full BASIC V2 compatibility remain open.

To embed private software in your own copy, edit `src/payload.bas`. For a PRG, the first two bytes give the little-endian load address. Place the remaining bytes at that address with `HexBytes` and enter `SYS` with the program's entry point. The optional firmware hooks accept user-supplied KERNAL, BASIC and character data. Enabling external firmware bypasses Mini BASIC and the replacement KERNAL. Keep private images out of shared projects and exports.

The [6502 reference](https://www.pagetable.com/c64ref/6502/) and the C64-Wiki pages on the [memory map](https://www.c64-wiki.com/wiki/Memory_Map), [CIA](https://www.c64-wiki.com/wiki/CIA) and [SID](https://www.c64-wiki.com/wiki/SID) explain the hardware behind the example.

## Code Studio

Code Studio edits and runs WasBas sources in its container workspace. The managed image ships `wasbas-dev` and the language server `wasbas-lsp`; an image built from an installation without the WasBas sources has neither. An SSH workspace needs both tools on the host.

Open a `.bas` file to get diagnostics, completion, hover, go to definition, find references, the document outline and Format Document from `wasbas-lsp`. Quick fixes travel in `diagnostic.data`; the compiler attaches none today, so `textDocument/codeAction` answers with an empty list for its findings. The server checks the project of the workspace, so a finding without a location, such as a missing entry file, stays in the problem list. An open document that no module imports is checked beside the project: its own findings appear, and the project keeps its own. Format Document returns no edit for a file with syntax errors, a QB file or an already formatted file.

**Run** (F5) saves the file and starts `wasbas-dev run` in the terminal: the project directory when the workspace has an entry file (`wasbas.json`, `src/main.bas` or `main.bas`), so that the modules of the entry resolve, and the file itself otherwise. The program's output goes to stdout and its diagnostics to stderr. The project check of the Problems panel runs `wasbas-dev check .` and lists every finding as `path:line:col: severity CODE: message`, or `severity CODE: message` for a finding without a location. That check covers the entry file and the modules it imports; the language server reports the same findings and, in addition, those of an open document that no module imports.

## Internals

### Pipeline

`source → lexer → parser → sema → lower (L0) → opt (L1) → resume (L2) → codegen → wasm`

- The Go packages live under `internal/wasbas/` and use the standard library only.
- The facade `internal/wasbas/compiler` is the only code that knows the stage order:
  - `Check` runs the frontend and returns the diagnostics and the symbol index.
  - `IR(level, profile)` stops at L0 (lowered SSA), L1 (optimized) or L2 (resumable).
  - `Build(profile)` runs L2, emits the module, validates it with `internal/wasbas/wasm` and checks its size.
  - Lower verifies L0 before returning, the optimizer checks L1 during its passes, and Resume verifies L2 before emission.
- Limits and internal errors:
  - every call is bounded by `compiler.Deadline` (5 s, WB5006) for up to 128 KiB of source; each further 64 KiB adds 5 s, up to `compiler.MaxDeadline` (45 s);
  - a module larger than `compiler.MaxWasmBytes` (32 MiB) is WB5007;
  - a call that waits for a free compile slot and whose context ends first is WB5008 (the compiler is busy);
  - a panic in any stage is WB9001, an IR verifier failure WB9002, a module the validator rejects WB9003. Callers never see a panic.
- `internal/wasbas/interp` is the Go reference interpreter. It runs every IR level with the semantics of the wasm module and is the oracle of the tests.

Stopping a build, starting a replacement or closing the IDE cancels the pending build request. Identical concurrent requests can share work until the last caller disconnects. Each run starts with fresh execution state.

After checking permissions and validating the request, the build route can reuse a successful JSON response for up to two minutes. It matches all paths and contents including the manifest, entry, profile and effective SIMD setting. The server separates sessions and bearer credentials. With login disabled, the IDE sends a random window ID in `X-WasBas-Client`. Clients without a usable partition compile normally. The in-memory cache holds up to 32 responses and 16 MiB in total. Responses retain `Cache-Control: no-store`.

### Developer CLI

Run `go run ./cmd/wasbas-dev <command>`. `PATH` is a `.bas` file or a project directory; a profile is `debug`, `ide` or `release`.

| Command | Purpose |
|---|---|
| `check [--json] PATH` | Diagnostics; `--json` adds the symbol index |
| `build --profile P -o OUT.wasm [--map OUT.map.json] [--passes LIST] [--pgo FILE] PATH` | Writes the module and its debug map. Release can use a matching call profile. |
| `run [--level 0\|1\|2] [--profile P] [--passes LIST] [--pgo-out FILE] [--pgo-scenario FILE] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--models DIR] [--engine FILE] [--ai-budget-ms N] [--json] PATH` | Runs the interpreter. Level 0 can record user function calls before inlining. `--models DIR` gives the programs' `wb_ai` jobs the on-device engine with the models in `DIR` (amd64 or arm64 only). `--engine FILE` names the Cactus engine, which must be the pinned `cactus.wasm` and defaults to `ui/js/vendor/wasbas/cactus.wasm` relative to the working directory. `--ai-budget-ms N` is the model time of the run, 0 meaning 300000. See Who gets a provider below. |
| `ir [--level 0\|1\|2] [--profile P] [--passes LIST] [--func NAME] PATH` | Prints the IR text |
| `dump [--tokens \| --ast] PATH` | Prints the tokens or the syntax tree |
| `build-suite --out DIR [--suite DIR] [--profiles LIST] [--filter REGEX] [--passes LIST]` | Builds the conformance corpus and the interpreter reference for the Node harness |
| `passes` | Lists the optimizer passes, their profiles and what they do |
| `numcorpus --out FILE [--seed N]` | Writes the number formatting corpus |
| `qbshot [--scale N] [--frames N] [--steps N] PATH OUT.png` | Runs a QB program headless at L0 and writes the QB screen of its last frame as an RGB PNG (scale 1-8, default 2). Exits 1 when the run ends without a QB screen. |
| `reference` | Prints the language reference as JSON |
| `diagnostics` | Prints the diagnostic catalog and the runtime errors as JSON |

Exit codes:
- 0: success.
- 1: compile errors.
- 2: usage or I/O error.
- 3: internal compiler error.
- 4: runtime error (`run` only).
- 5: any other stop (`run` only).

**Pass lists.** `--passes LIST` changes the optimizer passes of one command. LIST is a comma list. Its items apply from left to right, starting from the pass set of the level and profile:
- `default` restores that set, `none` turns every pass off and `all` turns every pass on.
- A name that `wasbas-dev passes` lists turns that pass on; `-name` turns it off.
- `wasbas-dev passes` lists seven compiler toggles after the IR passes.
  - `fuelthin` thins fuel checks in Debug and IDE-Run.
  - `packed` stores Byte, SByte, Short, UShort and Boolean array elements in 8 or 16 bits. Release can also pack private Integer arrays when `range` proves that every value fits.
  - `resumeloops` keeps resumable loops reducible with loop-safe resume entries and rematerialized constants.
  - `peephole` folds redundant copies, branch negations, adjacent local stores and loads, and arithmetic on integer constants.
  - `literals` reuses short string literals inside IDE-Run and Release loops.
  - `arrayloops` selects bulk operations and specialized array loops in Release.
  - `simd` enables automatic SIMD128 vectorization of eligible Release loops when `arrayloops` is enabled.
- A toggle is on unless the list turns it off with `-name` or `none`. `name`, `all` and `default` turn it on again.

Debug at level 2 never optimizes, so only the toggles matter there. Level 0 runs no optimizer, so only `packed` matters there. An unknown item is a usage error (exit code 2). Three examples:
- `--passes default,-inline` keeps the profile's set without inlining.
- `--passes none,promote` runs only `promote`, with every toggle off.
- `--passes -packed` keeps 32-bit storage for every array.

### Profiles

| | Debug | IDE-Run | Release |
|---|---|---|---|
| IR | L0, then resume | L1 (all passes except selfinline, inline ≤ 30), then resume | L1 (all passes, base inline budget 60, specialized leaf ≤ 120, single call ≤ 200), then resume |
| Fuel checks | yes | yes | no |
| Fuel | local counter, thinning | local counter, thinning | none |
| Name section | yes | yes | no |
| Debug map | full P1 map | full P1 map | full P1 map |
| Semantics | identical | identical | identical |

- **Passes.** `wasbas-dev passes` lists the optimizer passes and the profiles that run them. The inline limits count the IR values of the callee: IDE-Run inlines a callee of at most 30 values; Release inlines one of at most 60 values, or of at most 200 values when the module calls it from one place only. `inline` never inlines a recursive function. Release also runs `selfinline`, which copies a small, directly recursive function (at most 30 body values) into itself for two levels; IDE-Run does not. After `inline` removes the functions that no entry point reaches, a second `promote` also turns a module variable that only inlined code used into a local value. `strchar` (Release and IDE-Run) reads `Mid$(s, k, 1)` as a code unit when the result is only compared with a one-character value or passed to `Len`. Debug runs no optimizer. At level 1, `wasbas-dev ir` and `run` use the Release set with `--profile release` and the IDE-Run set otherwise.
- **Fuel.** A function that checks fuel keeps the counter in a wasm local. It loads `$wb_fuel` on entry and after every call, and stores it back before every call and return. An innermost counted loop with a constant trip count of at most 256 and no calls has no fuel check of its own: the check of the enclosing loop, or one check after the loop, pays for its iterations (`fuelthin`, on by default). When a back-edge check runs out, it calls `wb.slice` from a wrapper block in front of the loop header, so the loop body itself contains no call (`resumeloops`).
- **Resumable loops.** A function that can suspend, for example with `Sleep` or `Flip`, re-enters a loop after a resume only through the loop header: every header on the way to the resume point gets a route parameter that leads the restore there. The function stays reducible, so codegen keeps one wasm loop per loop nest, and constants are rebuilt after each resume point instead of being saved in the frame (`resumeloops`, on in every profile). A function whose `GOTO`s already make it irreducible keeps the old resume entries.

### Runtime ABI v1 (P1)

Exports (identical in every profile):

| Export | Signature | Meaning |
|---|---|---|
| `memory` | 1 page initial, 1024 maximum | String transfer only |
| `wb_abi_version` | `() → i32` | Returns 1 |
| `wb_main` | `() → i32` | Runs the program; 1 = suspended with a pending host request, 0 = finished |
| `wb_resume` | `() → i32` | Continues after the host stored the result; returns like `wb_main` |
| `wb_set_fuel` | `(i32) → ()` | Sets the fuel counter |
| `wb_stop` | `() → ()` | Sets fuel to 0, so the next fuel check calls `wb.slice` |
| `wb_str_out` | `(ref null $str) → i32` | Writes a string at the scratch area and returns its length |
| `wb_str_in` | `(i32 ptr, i32 len) → ref $str` | Reads a string from linear memory |

Imports: 26 functions in module `wb` (P1). Only those still used after dead-code elimination are imported, plus `wb.rt_error`, which every module imports because the runtime helper `$wb_ensure` raises error 7 when `memory.grow` fails.
- `console.js` (8): `print_str`, `print_zone`, `cls`, `locate`, `color`, `width`, `input_line` (suspends; its result comes from `res_str`), `inkey`.
- `core.js` (18): `sleep` (suspends), `timer`, `slice` (suspends), `rt_error` and `end` (never return), `math_sin`, `math_cos`, `math_tan`, `math_atan`, `math_exp`, `math_log`, `math_pow`, `fmt_f64`, `fmt_f32`, `parse_f64`, `res_i32`, `res_f64`, `res_str`.
- `locate`, `color` and `width` return 0, or 5 for an invalid argument.
- P4a adds two `core.js` imports to module `wb` for exceptions (see Language (P4a)): `err_take` returns and clears the error number that a failed statement import recorded, and `rt_exc(number, stmt, message)` reports an uncaught exception (never returns). The registry then holds 79 imports (P1, P3 and P4a). At that stage `host.Registry` held 265 rows (it holds 315 now: the later rows are the service rows and the eight `wb_par` rows of threads, see Threads below): module `wb` had 28 of them, and the other 237 belonged to `wb_g3d` (83), `wb_gfx` (38), `wb_data` (26), `wb_phys` (16), `wb_snd` (14), `wb_in` (13), `wb_io` (13), `wb_net` (13), `wb_synth` (7), `wb_gui` (4), `wb_speech` (4), `wb_mod` (3), `wb_bfxr` (2) and `wb_midi` (1).

Strings and memory:
- Host imports never receive GC references. A string argument crosses as `(ptr, len)` in UTF-16 code units, copied by the module into the scratch area at byte 16 (bytes 0..15 are reserved).
- A string result is a length; the host has written the UTF-16LE units at byte 16.
- Both sides grow memory by whole pages before writing; a failed grow is runtime error 7.

Suspend protocol:
1. A suspending import returns status 1 and records the request.
2. Every resumable function on the stack saves its frame and returns; `wb_main` (or `wb_resume`) returns 1.
3. The host performs the request: it advances the virtual clock, delivers an input line, or only refills fuel. It stores the result, calls `wb_set_fuel` and then `wb_resume`.
4. On status 0 the module fetches the result at once. `wb.slice` has no result; before returning 0 the host has already refilled fuel.

Errors, exit and stop:
- A runtime error calls `wb.rt_error(number, stmt)`; the JS host throws `WasBasRuntimeError`.
- `End code` calls `wb.end(code)`; the JS host throws `WasBasExit`.
- A stack overflow (`RangeError`) is error 28.
- Running out of input lines throws `WasBasInputExhausted`.
- After `wb_stop`, the next `wb.slice` throws `WasBasStop`.
- P1 emits no wasm exception handling at all.

Fuel: the default refill is 1,000,000; the Node harness and the conformance runner use 10,000. Release builds have no fuel checks.

Debug map v1 (JSON, every profile) has the keys `version`, `profile`, `files`, `stmts`, `funcs` and `offsets`:
- `stmts[id]` is `[file, line, col, endLine, endCol]` of statement `id`; the line of an error is `stmts[stmt][1]`.
- `offsets` maps byte offsets in the module binary to statements.

### JS runtime and Node harness

- `ui/js/wasbas/runtime/core.js` and `ui/js/wasbas/runtime/console.js` are classic scripts on `globalThis.WasBasRuntime`.
  - They are DOM-free: no timers, no network, no randomness.
  - `core.js` holds the error classes, `formatDouble`, `formatSingle`, `parseVal`, `runtimeMessage`, `createHost` (which returns the host with its import object `host.wb`) and the core imports.
  - `console.js` holds the screen model (80×25, pending wrap at column 81, tabs to multiples of 8, print zones of 14) and the console imports. It is identical to Go `internal/wasbas/host/screen.go`.
- `scripts/wasbas/node-host.mjs` loads both scripts with `vm.runInThisContext`. `runModule(bytes, opts)` drives `wb_main`/`wb_resume` with a fake scheduler:
  - `input_line` and `sleep` always suspend;
  - `slice` suspends on every 4th call, or with probability 1/2 under a chaos seed (mulberry32).
- `npm run test:wasbas` (`scripts/test-wasbas.mjs`), which needs no V8 flags:
  1. asserts WasmGC;
  2. checks the vendor bundles byte for byte (`scripts/build-wasbas-vendor.mjs --check`);
  3. runs the feature probes and prints which of them this Node supports;
  4. runs the runtime, runner, g3d, studio and editor unit tests (`scripts/wasbas/test-runtime-unit.mjs`, `test-runner-unit.mjs`, `test-g3d-unit.mjs`, `test-studio.mjs`, `test-editor-unit.mjs`);
  5. builds `wasbas-dev`;
  6. cross-checks the number corpus;
  7. runs every conformance case for every build. IDE-Run builds also run under chaos seeds 1, 2 and 3. Endless cases must yield three times. Each run is compared with the expected output and with the interpreter.
  8. checks the line budget (< 1100 lines) of the runtime and harness files.
- CI runs the harness in the `go-security` job of `.github/workflows/security-gates.yml` on Node 22.

### Graphics, input and sound (P3)

- **Runtime modules.** `gfx2d.js` (import module `wb_gfx`), `input.js` (`wb_in`) and `audio.js` (`wb_snd`) are classic scripts like `core.js`, loaded after `console.js`.
  - Each keeps the state and the checks of the P3 contract, the same rules as Go `internal/wasbas/host`: screen, images and the frame clock; keys, mouse, gamepads and touch; sound handles.
  - They touch no DOM at load time, so `node-host.mjs` loads them with `vm`.
  - `createHost` returns the import object `host.imports` = `{wb, wb_gfx, wb_in, wb_snd, wb_g3d, wb_phys}`. `R.defineImport` installs each import. Without the command log and without a String parameter, the import is the plain function, so a call allocates nothing.
- **Devices.** Drawing, sound and gamepads go through optional devices passed to `createHost`. Node passes none, so its runs are headless: state, validation and the command log, no pixels.
  - `R.createCanvasDevice(canvas)` draws with Canvas2D into an off-screen back buffer. `Flip` waits for the next animation frame (and for `SetFPS`), advances the frame and presents the back buffer. Before the first `Flip`, every render tick presents it. Images are canvases filled from binary-alpha pixels (alpha ≥ 128 is opaque).
  - `R.createWebGLDevice(canvas)` (`gfx-webgl.js`, P5b) shares the 19 Canvas2D device methods and draws with WebGL2 into a persistent multisampled back buffer. On each `Flip`, `present()` clears the browser's canvas before copying the picture to it, even when a 3D frame has no 2D overlay. The back buffer survives until the program draws over it. Sprites and images are batched per image and blend mode. Alpha and the camera are applied to the vertices, so 10,000 sprites of one image can share one draw call. Shapes become triangles, and text is a Canvas2D glyph texture per string, size and colour. Edges of ellipses, lines, triangles and fractional rectangles are anti-aliased differently from Canvas2D. Images are uploaded from their pixel mirrors, so they come back after a lost and restored WebGL context. The screen stays black until the next draws.
  - The runner picks the device with `R.createGfxDevice(canvas, mode)`: WebGL2, or Canvas2D on a fresh canvas when the browser gives no WebGL2 context. The runner page URL may carry `?gfx=auto`, `?gfx=webgl2` or `?gfx=2d`; the IDE never sets it, tests do. The runner canvas names the device that runs in `data-gfx` (`webgl2` or `2d`). The QB screen and the handbook screenshots stay on Canvas2D.
  - `R.createAudioDevice()` plays up to 32 sound effect voices and the queued tones of `Sound` and `Beep` with Web Audio. A context that is still suspended 250 ms after it was created is reported once per run (`wb:audio-blocked`). The next key or pointer press in the runner resumes it.
  - The runner passes `navigator.getGamepads` as the gamepad source and feeds key, pointer and wheel events to `host.input`.
- **Suspends.** `Flip`, `LoadImage` and `LoadSound` suspend through the P1 protocol. The loads fetch their handle with `res_i32`, which throws a stored load error. Node performs them at once: every asset load fails with error 53, and its path joins `assetsMissing`.
- **Asset protocol.** An asset path starts with `assets/` (`R.validAssetPath`; anything else is error 52).
  1. The runner posts `wb:asset-request {runId, reqId, path}` to the IDE and shows the state `loading` after 200 ms.
  2. The IDE reads the file below the project folder through `GET /api/wasbas/asset`. It answers `wb:asset {runId, reqId, ok, bytes, error}` with the bytes in the transfer list.
  3. The runner decodes images with `createImageBitmap` and sounds with `decodeAudioData`. A failed reply, a failed decode or 30 s without a reply is error 53. Stop cancels the wait.
- **Command log.** With `recordCommands` on (Node and the interpreter; the browser records nothing):
  - every `wb_gfx`, `wb_in` and `wb_snd` call is counted by its full name. `wb_gfx.draw_particle` counts like the others: `DrawParticles` makes one call per particle it draws (a particle with alpha 0 or width 0 may be skipped), so a particle effect quickly fills the tail below with its unrounded arguments;
  - the last 64 `wb_gfx`/`wb_snd` calls are kept with their BASIC-visible arguments: non-finite numbers as `"NaN"`, `"Infinity"` or `"-Infinity"`, Strings cut to 64 code units, no statement id.
  - `runModule` returns the log as `commands`, together with `frames` and `assetsMissing`. `maxFrames` stops a run with `frame_limit`; `keyEvents` is the headless key script.
- **Sync test.** `internal/wasbas/host/js_sync_test.go` checks that every import signature of the 15 runtime files that carry the import modules outside `wb` (`gfx2d.js`, `input.js`, `audio.js`, `synth.js`, `midi.js`, `mod.js`, `bfxr.js`, `speech.js`, `qb-screen.js`, `storage.js`, `gui.js`, `data.js`, `net.js`, `gfx3d.js` and `physics.js`), and the 80-row key table of `input.js`, equal the Go registry and `host.Keys`.

Sprite Swarm with 5,000 sprites in desktop Chrome: not yet measured.

### Modules and Import

A project can split its code over several `.bas` files (spec section 3.9). Only the entry file is a program; every other file is a module that an `Import` reaches.

- **Import.** `Import Palette` resolves `<root>/palette.bas`, `Import Engine.Physics` resolves `<root>/engine/physics.bas`. The module root is the directory of the entry file (`src/` for `src/main.bas`); paths match case-insensitively. The module name used in front of a dot is the last segment (`Physics`).
  - `Import` stands at the top level before every statement except `Option` (WB1030 otherwise). Repeating an import in one file is harmless.
  - A missing file is WB6005, an import cycle WB4002 (`main → a → b → a`); the entry module cannot be imported. A `.bas` file that nothing imports is not compiled.
- **Visibility.** `Public` and `Private` are contextual words in front of `Dim`, `Const`, `Sub`, `Function` and `Type` (`Public x As Integer = 3` is a `Dim`). Declarations are Private by default; inside a procedure the modifiers are WB1019. In the entry module they have no effect.
- **Top level of a module.** Only `Import`, `Dim` (with initializers), `Const`, `Type`, `Sub` and `Function` (WB4003 otherwise: no statements, `Option`, `Data` or labels).
- **Lookup.** In module M a name is found in this order: local scopes, M's own declarations (Public and Private), the Public declarations of the modules M imports directly (not transitively), the builtins. A name that two imports export is WB2119 until it is qualified; a name that M declares itself wins silently.
- **Qualified access.** `Palette.Soil`, `Physics.Grid(3, 4)`, `Physics.Speed(v)`, `Physics.Reset`, `Physics.Move x, y`, `Call Physics.Move(x, y)`, `Physics.Gravity = 9.8` and `Dim c As Palette.Color` work when `Palette` or `Physics` is an imported module and no visible variable has that name (such a variable keeps the TYPE field meaning). An unknown member is WB2120, a Private one WB2121.
- **Initialization order.** The top-level statements of the imported modules run before the entry statements, dependencies first (ties follow the depth-first walk of the imports from the entry), each module once.
- **IR names.** Entry-module names are unchanged. Declarations of an imported module carry the lower-case module name: globals `g_<module>.<name>`, statics `s_<module>.<owner>_<name>`, procedures `<module>.<name>`, TYPEs `T_<module>.<name>` (with `$new_`/`$copy_` helpers). Two modules with the same name (`a/util.bas`, `b/util.bas`) use their dotted path (`a.util`) instead.
- **Debug info.** Every imported file is in the IR module's file list; statement positions and runtime errors report the file of the statement.
- **IDE library.** Browse collapsible groups, search across closed groups, or use Ctrl+P for files, projects and examples. Ctrl+Shift+P includes editor commands. Ctrl+Shift+F searches all loaded files, including edits, for up to 100 matching lines. Project rows support local pins, rename (F2), duplicate of the saved folder and confirmed Desktop trash (Delete). The two emulators and examples 32–34 open as running GUI previews. WaveScope demonstrates theme changes and 2D plotting, Orbit Lab animates a 3D sculpture, and Step Grid uses a timer and a clickable sequencer with opt-in sound.
- **Demos.** A demo folder holds `main.bas` plus module files `<name>.bas` (`^[a-z][a-z0-9]*\.bas$`); `GET /api/wasbas/examples/{id}` returns `wasbas.json`, `src/main.bas`, then the modules sorted. Every `.bas` is at most 300 lines.
- **Agent tool.** A path that names one `.bas` file below `WasBas/<project>/` is checked as a one-file project that keeps its folder inside the project (`src/util.bas`), so its own imports resolve against the same root; sibling modules are only read when the path names the project folder.

### Language (P4a)

P4a adds the modern language: classes, interfaces, enums, lambdas, generics, the built-in collections, `For Each` and exceptions. The reference topics `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each` and `exceptions` describe it for programmers; this section covers how it is built.

- **Surface.**
  - **Classes** have fields, `Sub New` constructors, methods, properties (auto, full, `ReadOnly`, indexed, one `Default`), operators and `Shared` members.
    - Inheritance is single, with `Overridable`, `Overrides`, `MustOverride`, `MustInherit` and `NotInheritable`.
    - Fields declared with `Dim` or without a modifier are Private; the other members are Public.
  - **TYPEs** gain methods, `Sub New`, properties, operators and `Const`. `T(args)` builds a TYPE value; there is no `New` for TYPEs.
  - **Interfaces** are implemented implicitly by name and signature. There is no `Implements I.M` and no interface inheritance.
  - **Enums** are Integer constants of their own type.
  - **`Nothing`** is the default value of every type. `Is`/`IsNot`, `TypeOf x Is T`, `DirectCast`, `TryCast` and `CType` work on classes and interfaces.
  - **Lambdas**, single-line and multi-line, have the structural function types `Function(A) As R` and `Sub(A)`. There is no `AddressOf`.
  - **Generics:** generic classes and module-level generic procedures (`Of`). Type arguments are inferred only from parameters typed `T` or `T()`.
  - **Calls and arrays:** user overloads, named arguments (`name:=value`), `ParamArray`, array literals `{...}`, array results and `For Each`.
  - **Exceptions:** `Try`/`Catch`/`When`/`Finally`/`End Try`, `Throw`, `Exit Try`, and the read-only `Err.Number` and `Err.Description`.
  - **Keywords:** 17 new reserved words bring the keyword count to 80. The modifiers and `Of`, `Each`, `In`, `Get`, `Set` and `When` stay contextual identifiers.
- **Class layout.**
  - The root is `$Object = struct {cid i32}`. Each class is a non-final struct subtype of its base, or of `$Object`. Its fields are `cid`, then the base fields, then its own.
  - Class ids are assigned in DFS preorder over the inheritance forest: prelude modules first, then modules in init order.
    - `C.ID`..`C.Last` covers the subtree, so `TypeOf x Is C` is a range test on `cid`.
    - Interface tests call a generated `$isa_<I>`.
  - Interface values and `Nothing` are `(ref null $Object)` in IR, and `Is` compiles to `ref.eq`.
  - **Construction.** `New C(args)` allocates with every field at its `Nothing` value, then runs the constructor: the base constructor, then this class's field initializers, then the body.
  - TYPE methods take the struct reference as `Me`, so they change the value in place.
- **Dispatchers.** WasBas uses no vtables, itables or `call_ref`. Indirect calls go through generated IR functions that make direct calls:
  - `$virt_...`: one per (static receiver class, method). It switches on `cid` and calls each override after a `ref.cast`.
  - `$iface_...`: one per (interface, member). It switches on `cid` over all classes.
  - `$call_<k>`: one per function signature. It switches on the closure's `fid`.
    - A closure is `$Closure {fid i32, env (ref null $Env)}`.
    - A captured local lives in a cell `$Cell_<k> {v}`.
  - The dispatchers are ordinary functions, so the call graph, `pruneUnreachable`, `maySuspend`, SCC fuel and the resume frames need no change.
  - Class hierarchy analysis calls a method directly when the receiver's subtree has one implementation. `MyBase` calls are always direct.
- **Catchable mode.** Exceptions use software unwinding, with no wasm exception handling.
  - **Which programs.** A program is catchable when a user module contains `Try` or `Throw`. Every other program compiles exactly as before, and its errors still trap through `wb.rt_error`.
  - **Which functions.** In a catchable program, every function lowered from source runs in catchable mode: user and prelude modules, generic instances, class members, init procedures and lambdas.
    - A raise point, or the test after a call, branches to the innermost handler or to the function's unwind exit.
    - The exception in flight lives in the global `$wb_exc`.
  - **Host imports.** `$main` starts with `call.host wb.err_take`. A host import that fails at a statement records the error number instead of throwing, and the `wb.err_take` test after the call turns it into an exception.
  - **Uncaught exceptions.** A runtime error becomes `New RuntimeError(number)`.
    - An uncaught `RuntimeError` is reported with its number and statement, as before.
    - Any other uncaught exception is runtime error 1000 "Unhandled exception" with the exception's message (`wb.rt_exc`). The IDE console shows the message after the localized text.
  - **`Finally`** runs on the normal path, on the exception path, and on `Exit`, `Return` or `Continue` out of the `Try`.
    - Those statements store a pending action, which the end of the `Finally` dispatches.
    - `$wb_exc` stays clear while a `Finally` runs.
  - **Uncatchable.** Stack overflow (28), out of memory (7), `Stop`, `End`, input exhaustion, the step, time and frame limits, and traps stay fatal and skip `Finally`.
- **Prelude.** `internal/wasbas/prelude` embeds `exceptions` (`Exception`, `RuntimeError`), `collections` (`List`, `Map`, `Set`, `Queue`, `Stack`), `vec` (`Vec2`, `Vec3`), the QB modules, `sprites` (`Sprite2D`, `SpritePath`), `g3d`, `threads`, `media`, `ai`, `llm`, `effects` and `particles` (the 28 procedures of the 2D particle engine, `CreateParticles` to `FreeParticleZone`).
  - **Inclusion.** A module takes part only when a user module mentions one of its public names, case-insensitively. `exceptions` is also included when a user module contains `Try` or `Throw`. A program that mentions none compiles byte for byte as before.
  - **Names.** The module key is `@prelude/<name>`, the IR prefix `@<name>`, and the source path `@prelude/<name>.bas`.
    - Public prelude names are found after local, module and imported names and before builtins; a user declaration with the same name wins.
    - Names starting with `__` are reserved.
  - **Index and errors.** Prelude declarations never appear in the symbol index. A runtime error raised in prelude code reports the prelude statement (`@prelude/collections.bas`), except in the modules flagged `CallerLines`.
  - **CallerLines.** `prelude.Module.CallerLines` is set for `threads`, `effects` and `particles`.
    - Every call from user code into such a module stores the statement id of the call in the global `$pre_ustmt`. Calls inside the module leave the global alone.
    - Inside the module, `stmtVal()` returns that global instead of the prelude statement. So every error raised there reports the user's calling statement, in `RuntimeError.Line` and `.File` and in the error report of a run. That covers `__Raise`, subscript and overflow checks, and the `Stmt` arguments of builtins and host rows such as `FrameCount` and `wb_gfx.draw_particle`.
    - Statement marks and debugger lines keep the prelude statements; only error values change. The global replaces the threads-only `$par_ustmt`.
    - For `threads` this changed on 2026-12-21. Before, only `__ParRaise -1` reported the caller; now every error raised inside the threads prelude does. Errors raised in a thread's own procedures keep their line in the user's code.
    - The conformance cases `exc_line_prelude`, `thread_*`, `parallel_*` and `particle_basics` cover the rule.
  - **Intrinsics.** `__Equals`, `__Hash` and `__Raise` exist only inside the prelude. `Err`, `Exception` and `RuntimeError` are not builtins.
- **Runtime errors.**
  - 9: a collection index out of range, or a missing `Map` key.
  - 5: an empty `Queue` or `Stack`.
  - 13: a failed `DirectCast` or `CType` on classes.
  - 91: a member access or call on `Nothing`, including a `Nothing` function value.
  - 1000: an uncaught exception that is not a runtime error.
- **IDE.** The symbol index reports the kinds `class`, `interface`, `enum`, `method` (constructors and operators too) and `property`. Members name their class, TYPE or enum as container. `wasbas-check.js`:
  - labels the new kinds;
  - lists members after `.`;
  - offers classes, interfaces and enums after `As`;
  - inside a method, also offers the members of its class (not inherited ones).
- **P4a, P4b and P4c** (P4a-2, P4b Part 0 §2).
  - P4a is this modern language. It brings the conformance corpus to at least 300 programs (`cls_`, `fn_`, `gen_`, `exc_`) and adds gallery demo 19, Star Garden.
  - P4b adds the QB dialect in text mode (see QB dialect below):
    - the small integer types `Byte`, `SByte`, `Short` and `UShort` (`UInteger` and `ULong` are out of scope);
    - `On Error`/`Resume`/`Erl`, and `RuntimeError.Line` and `.File`;
    - `PRINT USING`;
    - conformance programs: the corpus test pins at least 60 `qb_` programs, at least 30 `qbc_` programs and at least 400 programs outside `qbc_` (today: 90 `qb_`, 31 `qbc_`, 467 in total).
  - P4c adds QBasic graphics (`SCREEN` modes, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE`, `POINT`, the `WAIT &H3DA, 8` frame sync), sound (`SOUND`, `PLAY`) and text files in a per-project store (`OPEN`, `SaveData`). It also adds eight SCREEN 13 gallery demos, 20 to 27: Starlight, Neon Plasma, Inferno, Tunnel Run, Metaballs, Rain Pond, Julia Morph and Vector Cubes. The corpus grows to 31 `qbc_` programs and 400 programs outside `qbc_` (see QB screen, sound and files below).

### QB dialect (P4b)

P4b adds the QB dialect: QBasic programs in text mode. The reference topics `qb` and `on-error` and the handbook describe it for programmers; this section covers how it is built. P4c adds graphics, sound and files.

- **Choosing the dialect.**
  - `source.DetectDialect` reads line 1 of each file: `'$DIALECT: QB`, `MODERN` or `DEFAULT` in any case, after a byte order mark and blanks. A file without the line takes `"dialect"` from `wasbas.json`; the default is modern. `'$DIALECT` on a later line is WB1034.
  - Every module has its own dialect (`Module.Dialect`, `Program.QBFiles`), so a modern file can import a QB file.
- **Front end.**
  - `lexer/qb.go` reads `&` as a name suffix, unquoted `DATA` items, and `TRUE` and `FALSE` as plain names.
  - `parser/qb_stmt.go` and `parser/qb_decl.go` parse the QB statements and declarations (Part 0 §4.2 to §4.6). The nodes are in `ast/qb.go`.
  - A modern file that uses a QB form (GoSub, On ... GoTo, On Error, Option Base, the `%` suffix) gets WB4004.
  - The formatter returns a QB file unchanged.
- **`qbwords`.**
  - It lists the QBasic words that WasBas rejects, each with its code:
    - WB4101 for memory and ports;
    - WB4103 for DOS and system words;
    - WB4104 for event trapping;
    - WB4107 for multi-line `DEF FN`;
    - WB4108 for the printer;
    - WB4102 for the file forms WasBas lacks (`RANDOM`, `BINARY`, `GET #`, `FIELD`, `LOC`, `MKI$` …);
    - WB4105 for the graphics forms WasBas lacks (`VIEW`, `WINDOW`, `PCOPY`, `PMAP`, graphics `GET`/`PUT`).
  - The parser checks statement keys. Sema checks names before it creates an implicit variable.
  - `qbwords.Statements()` lists the supported statement words. `manual.ExpectedNames` adds them to the handbook's coverage.
- **Sema** (`sema/qb_*.go`).
  - **Names.** `%` is Short, `&` Integer, `!` Single, `#` Double and `$` String. Other names take the type of their DEF letter range, else Single.
    - A declared type wins, and a different suffix is WB2017.
    - Arrays and scalars share one namespace (WB4106).
    - An array used without `DIM` gets the bounds `OPTION BASE` to 10. Another `OPTION BASE` value in the same file is WB1033.
  - **Scope.** A SUB or FUNCTION sees module variables only through `DIM SHARED`, `COMMON` or its own `SHARED`; `SHARED` at module level is WB2134. A one-line `DEF FN` sees all module variables.
    - Option Explicit is off in QB files, and parameters are ByRef.
  - **Numbers.**
    - An integer literal is Short when it fits, else Integer, else Double. A float literal with at most 7 significant digits is Single.
    - `/` and `^` give Single unless a Double takes part. Comparisons give Short -1 or 0.
    - `CInt` gives Short and `CLng` Integer.
  - **Checked.** A program that contains a QB file runs with `Option Checked On` in every module, unless the entry file says `Option Checked Off`. Overflow raises 6.
  - **Builtins.**
    - `Builtin.QB` is the overload list a QB file uses instead of `Overloads`. `QBOnly` hides `Erl` from modern files.
    - `BindPrelude` binds an overload to a procedure of the `qb` prelude module (`prelude/qb.bas`): `STR$`, `STRING$`, `INPUT$`, `SLEEP`, `CLS`, `LOCATE` and `COLOR`.
    - `CHR$` and `ASC` use code page 437. `RND` and `RANDOMIZE` use the QBasic generator (`rtlib/qbrnd.go`).
- **Small integers.** `Byte`, `SByte`, `Short` and `UShort` work in both dialects.
  - They live in i32, always normalized. Narrowing reuses `OpCheckNarrow`/`OpTestNarrow` with new range codes, so there is no new IR op and no new wasm feature.
  - `CByte`, `CSByte`, `CShort` and `CUShort` raise 6 out of range.
- **Back end.**
  - **GOSUB** (`lower/qb_gosub.go`). Each procedure keeps its own return stack in two SSA variables: an i32 array and its size.
    - GOSUB pushes a continuation id. RETURN pops it and switches over the continuation blocks.
    - RETURN with an empty stack raises 3, and a full stack of 65536 entries raises 28.
    - `ON n` with n outside 0..255 raises 5. 0 and n above the label count fall through.
  - **ON ERROR** (`lower/onerror.go`, Part 0 §7.3). A program with ON ERROR is catchable and uses the P4a software unwinding.
    - In a procedure with ON ERROR, each statement is a site. A raise passes the site index and ERL (`$wb_erl`) to the procedure's dispatcher.
    - The dispatcher enters the armed handler, continues after the statement (ON ERROR RESUME NEXT), or unwinds to the caller.
    - RESUME and RESUME NEXT switch on the failing site.
    - ON ERROR GOTO 0 inside a handler passes the error to the caller, or to `$wb_uncaught` in `$main`.
  - **Statement tables** (`lower/stmtlines.go`). When the program reads `RuntimeError.Line` or `.File` (`Program.StmtLines`), they look the statement id up in the generated `$rt_stmt_line` and `$rt_stmt_file`. Otherwise they are 0 and "".
  - **Number text** (`lower/qb_numtext.go`). PRINT, WRITE and `STR$` of a Single or Double use `__QbNum(x, digits)` with 7 or 16 digits: no 0 before the point, and the E or D form outside the fixed range.
    - PRINT adds the sign space and a trailing space. WRITE adds neither.
  - **PRINT USING** (`lower/qb_using.go`). The call order is `__QbUsingStart`, then per item `__QbUsingErr` and `__QbUsingNum` or `__QbUsingStr`, then `__QbUsingEnd`.
    - A wrong item kind raises 13 and a format without a field raises 5, both at the user's statement.
  - **Errors in the qb prelude.** An error raised inside a `qb` prelude procedure (`CLS 3`, `COLOR 99`) that nobody handles reports the prelude statement. ON ERROR handlers see the user's line in ERL and RESUME. The qb modules are not flagged `CallerLines` (see Prelude, CallerLines), so this rule stays as it is.
- **Tests.**
  - Conformance groups: `qb_` (at least 60), `qbc_` (at least 30 classic-style programs, up to 200 lines each) and `num_small_`.
  - Parse goldens `testdata/parse/qb_stmt` and `qb_decl`.
  - Sema cases `testdata/sema/qb_*.bas` and `small_types.bas`.
  - IR goldens `testdata/ir/qb_small`, `qb_gosub` and `qb_onerror`.
  - `testdata/l2/chaos_onerror.bas` under `TestChaosAgainstL0`, and `TestOnErrorUnderTry` (`internal/wasbas/resume`).
- **IDE.** `wasbas-lang.js` highlights the QB statement words as keywords when line 1 of the file is `'$DIALECT: QB`. A project-wide `"dialect": "qb"` does not reach the tokenizer.

### QB screen, sound and files (P4c)

P4c adds QBasic's graphics, sound and file statements to QB files. For programmers, they are described in the reference topics `qb-graphics`, `qb-sound` and `qb-files` and in the handbook. This section covers how they are built.

- **Statements become prelude calls.**
  - The parser turns these words into `ast.QBCallStmt` nodes:
    - `SCREEN`, `PSET`, `PRESET`, `LINE`, `CIRCLE`, `PAINT`, `DRAW`, `PALETTE` and `WAIT &H3DA, 8` (`parser/qb_gfx.go`);
    - `SOUND` and `PLAY` (`parser/qb_sound.go`).
  - Each node is a call of a private procedure of the prelude module `qbscreen` or `qbsound`. An omitted argument becomes a constant.
  - Sema (`sema/qb_gfx.go`) checks the call against the procedure, and lowering uses the user-call path.
  - `File.QBNeeds` includes only the modules a program uses.
  - `POINT(x, y)` is the QB-only builtin `Point`, bound to `qbscreen.__QbPoint`.
- **The QB screen.**
  - `prelude/qbscreen.bas` keeps a framebuffer of palette indexes and draws everything in BASIC:
    - modes 1, 2, 7, 9, 12 and 13;
    - LINE, CIRCLE, PAINT, DRAW and PALETTE;
    - an original 8 by 8 font and text in graphics modes. `lower/qb_redirect.go` sends `PRINT`, `CLS`, `COLOR` and `LOCATE` of a QB file there.
  - The intrinsics `__PixSet` and `__PixGet` keep PSET and POINT cheap.
- **Presenting.**
  - `__QbFlush` presents a changed frame through host row 79, `wb_gfx.qb_present`:
    - `qb-screen.js` in the browser and Node;
    - `Result.QBFrame` and `Result.PixelHash` in Go.
  - `WAIT &H3DA, 8` flushes and then calls `Flip`, so it counts as a frame.
  - The export `wb_qb_flush` lets a host flush.
    - The runner flushes at yields only until the first Flip, then once at exit, except after a trap.
    - `R.createQbDevice` draws frames on a canvas that `.wb-qb` stretches to a 4:3 box.
    - While `INPUT` waits, the text console shows instead.
- **Sound.** `prelude/qbsound.bas` turns ticks and music strings into tones. In MF mode it waits with `Sleep`. Its settings last for the run.
- **Files and the store.**
  - The program store `{version, data, files}` is defined in `host/storage.go`: the name rule and a quota of 1,048,576 UTF-16 units.
  - Both hosts keep it in memory: `host/files.go` and `interp/storage.go` in Go, `storage.js` in JS.
  - Host rows 80–92 (`wb_io.*`) serve these synchronously:
    - `OPEN` and `CLOSE`;
    - the `#` forms of `PRINT`, `WRITE`, `INPUT` and `LINE INPUT`;
    - `EOF`, `LOF`, `FREEFILE` and `KILL`;
    - `SaveData`, `LoadData` and `DeleteData` (both dialects).
  - A writer commits at `CLOSE` and at the end of the run.
- **Saving** (`internal/server/wasbas_save.go`).
  - **The route.** `GET /api/wasbas/save?root=WasBas/<name>` returns the store of a project, and `PUT` replaces it (204). The file is `<project>/.wasbas/save/store.json`.
  - **The gates.** GET is a desktop read, and PUT is a desktop write, so a read-only desktop refuses it.
  - **The answers:**
    - 400 `bad_path`, `invalid_json` or `invalid_store`;
    - 403, 404 and 405;
    - 409 for a damaged file;
    - 413 `too_large`;
    - 500.
  - **The flow.** The IDE loads the store before a run. The runner posts `wb:store` at most every 500 ms and at exit, and the IDE saves it. A failed save shows the console hint `wasbas.run.store_failed`.
- **AI demo.** Gallery demo 50 uses `Tool Sub`, `StartUnderstand` and jobs.
  - 50, Text Adventure with AI Parser (`aiadventure`): a hall and a tavern in a painted 640 x 480 picture. You type English or German sentences. A verb table reads exact commands; otherwise `StartUnderstand` offers three `Tool Sub`s per scene (`Go`, `Take`, `Look` in the hall; `Talk`, `Give`, `Go` in the tavern) while a thinking animation runs, and the Tool Subs check every noun against the scene. `/lens` shows what the parser understood without acting, `/reset hall|tavern` restarts, `/help` explains. Without a model (error 92) a banner says so and a classic parser plays the whole game. Each part prints `> part | verb, ai or none | actions` (prefix `dry` in lens mode). The gallery test takes the 92 path.
  - 51, Note Galaxy (`notegalaxy`): 48 short notes become stars around six labelled suns in 3D. `StartEmbed` turns the notes and six sun texts into vectors in the background (the suns are on screen at once, with progress text), and the recipe places each note between the suns it resembles. Click or arrow to a note for a card with its six sun bars, `/` searches by meaning, `N` adds a note, `M` prints a measurement. English works best, German is much less reliable; groups are tendencies, not clean clusters; an off-topic note lands at the nearest sun; the map shifts when it is refitted. Without a model a banner says so and keyword matching places the notes.
  - 52, Subtitle Studio (`subtitles`): seven short public-domain readings (English, German, French, Spanish, Italian, Dutch, Polish) with karaoke subtitles at 960 x 540: the word that is sounding glows with a small bump, over a timeline with the sound wave (`SoundSamples`), the words and a playhead, and each language has its own colour world. The demo starts a tour by itself and goes on to the next clip until the first key press. Keys: Up/Down clip, Space play from the start or stop, Left/Right previous or next word, `T` transcribe this clip with the AI model (`StartTranscribe`, one job at a time), `A` all clips, `R` record yourself for 6 s and transcribe it afterwards, `L` language hint for `R`, `M` measure (prints to the output), `H` help. The prepared subtitles are the whistle model's word times matched to the printed text, with times near long pauses corrected from the sound level, so the AI track lands close to them by construction; the Compare panel shows the word match (100 minus the strict word error rate), the mean start offset, the mean probability as a meter marked display only, the detected language and up to four differing words. In the probe the model found the language of all seven clips, the median word error was 18.2 % and the worst clip (Polish) 28.6 %; real voices, noise and accents can be misheard more often. There is no live transcription. Without a model a chip says so and the prepared subtitles go on; without a microphone `R` says so. The gallery test takes that path. Media (LibriVox, public domain; the recordings were cut, resampled to 16 kHz mono and normalised; the Spanish sentence is the wording of the recording and is not verified against a printed edition):
    - `assets/clip-en.wav` - "The Secret Garden", Chapter 1, by Frances Hodgson Burnett, read by Kara Shallenberg, LibriVox, public domain, https://librivox.org/the-secret-garden-by-frances-hodgson-burnett/
    - `assets/clip-de.wav` - "Die Leiden des jungen Werther", Briefe im Mai 1771, by Johann Wolfgang von Goethe, read by Rainer, LibriVox, public domain, https://librivox.org/die-leiden-des-jungen-werthers-by-johann-wolfgang-von-goethe/
    - `assets/clip-fr.wav` - "Le petit chaperon rouge", from the Contes du temps passé by Charles Perrault, read by Ezwa, LibriVox, public domain, https://librivox.org/contes-du-temps-passe-avec-des-moralites-by-charles-perrault/
    - `assets/clip-es.wav` - "20000 Leguas de Viaje Submarino", Parte primera, capítulo 1, by Jules Verne (translated by Vicente Guimerá), read by Victor Villarraza, LibriVox, public domain, https://librivox.org/20000-leguas-de-viaje-submarino-by-jules-verne/ (the sentence is not verified against a printed edition)
    - `assets/clip-it.wav` - "Le avventure di Pinocchio", Capitolo 1, by Carlo Collodi, read by Simona, LibriVox, public domain, https://librivox.org/le-avventure-di-pinocchio-by-c-collodi/
    - `assets/clip-nl.wav` - "Het leelijke jonge eendje", from Andersens Sproken en vertellingen by Hans Christian Andersen (retold by Simon Jacob Andriessen), read by Anna Simon, LibriVox, public domain, https://librivox.org/andersens-sproken-en-vertellingen-door-hans-christian-andersen/
    - `assets/clip-pl.wav` - "Lalka (tom 1)", Rozdział 1, by Bolesław Prus, read by Piotr Nater, LibriVox, public domain, https://librivox.org/lalka-vol-1-by-boleslaw-prus/
  - 53, Lens (`lens`): eight pictures at 960 x 540 show what the mirage vision model sees. The two signs come first (the model reads large printed text word for word): the text is typed into a READ panel with a box around each line. A text item that looks like noise, with fewer than three letters or with digits mixed in with its letters, stays out of the READ text: it is shown dimmed instead (under "unclear - the model's guess, not read text" when no clear text was found, otherwise as a small "unclear:" note), because handwriting comes back as noise. Six photos follow, where objects get names, outlines and a score: the names are guesses and sometimes confidently wrong (in the probe about 39 % of the objects were right, 39 % vague and 22 % wrong; outlines mostly land on the right thing), the scores are marked display only and the slider (0.30 to 0.90) only hides entries. At most six name tags are shown at once, the other objects get numbered dots that match their list rows. Keys: Left/Right picture, Enter describe the picture again (`StartDescribe`, one job at a time), `C` camera with snapshots, Up/Down pick an object, `1` `2` `3` layers (objects, text, scene), `S` score, `G` language, `M` measure all pictures (prints to the output), `H` help. The prepared results are the model's own saved answers, so the demo is complete without a model; the tour starts by itself until the first key press. Without a model a banner says so (error 92) and the prepared results stay; without a camera `C` says so. The gallery test takes that path. Media (all CC0 photographs from Wikimedia Commons, scaled; the sign texts are on the signs):
    - `assets/sign-1.png` - "Watch for Falling Snow and Ice sign, Charlton Town Hall 2026-05-02", Peter Cooper Jr., CC0, https://commons.wikimedia.org/wiki/File:Watch_for_Falling_Snow_and_Ice_sign,_Charlton_Town_Hall_2026-05-02.jpg
    - `assets/sign-2.png` - "Jagdeinrichtung - Betreten verboten - Der Jagdberechtigte, Schild, 2010-03-28", John-Silver, CC0, https://commons.wikimedia.org/wiki/File:Jagdeinrichtung_-_Betreten_verboten_-_Der_Jagdberechtigte,_Schild,_2010-03-28.jpg
    - `assets/photo-1.jpg` - "Breakfast on a table (Unsplash)", Katerina Pavlickova, CC0, https://commons.wikimedia.org/wiki/File:Breakfast_on_a_table_(Unsplash).jpg
    - `assets/photo-2.jpg` - "Bike parked on corner of street (Unsplash)", wu yi, CC0, https://commons.wikimedia.org/wiki/File:Bike_parked_on_corner_of_street_(Unsplash).jpg
    - `assets/photo-3.jpg` - "Black cat curled up on a sofa in Newcastle upon Tyne, UK", Salwa Farwaneh Dameh, CC0, https://commons.wikimedia.org/wiki/File:Black_cat_curled_up_on_a_sofa_in_Newcastle_upon_Tyne,_UK.jpg
    - `assets/photo-4.jpg` - "Laptop on desk book stacks (Unsplash)", freddie marriage, CC0, https://commons.wikimedia.org/wiki/File:Laptop_on_desk_book_stacks_(Unsplash).jpg
    - `assets/photo-5.jpg` - "Fruit stall at the Saúde street market, São Paulo", Wilfredo Rodríguez (Wilfredor), CC0, https://commons.wikimedia.org/wiki/File:Fruit_stall_at_the_Sa%C3%BAde_street_market,_S%C3%A3o_Paulo.jpg
    - `assets/photo-6.jpg` - "Portland Head Lighthouse in October", JaqNotJill, CC0, https://commons.wikimedia.org/wiki/File:Portland_Head_Lighthouse_in_October.jpeg
  - 54, Command Bridge (`cmdbridge`): a 3D starship bridge at 960 x 540 that you steer by typing or speaking. Four orders change the view within a second: `course 270` (0 to 359), `warp 5` (0 to 9, the stars stretch into streaks), `shields 80` (0 to 100, a shield bubble) and `hail the nautilus` (a ship flies in and answers on a comm panel; Aurora, Polaris, Meridian, Nautilus, Endeavour, Kestrel). English and German work, orders can be joined with and/und/then, number words work, also with "and" inside them ("course two hundred and seventy", "kurs zwei sieben null"). The exact verb table reads a line first, the AI model (`StartUnderstand` with four `Tool Sub`s) reads free sentences, and every value is checked before anything moves; a refusal says why in the log. A model answer that names a number not in the order, or picks a tool that contradicts the order's own word, is refused, and the verb table reads the order. `/dry` shows what was understood and acts on nothing. The microphone is optional (`MicRequest`, `StartTranscribe`; the chips on the viewscreen and F2 to F4 switch it, the hint language and confirm mode). With confirm on, a heard line only fills an empty input line or replaces an earlier heard line, never a typed draft, and it never acts as a switch. With confirm off, a phrase heard while the bridge is busy and another heard phrase already waits is answered with a request to say it again. Typed orders are the reliable way: in the speech probe 13 of 16 spoken orders were fully right against 16 of 16 typed, with synthetic voices only, and ship names and German digit by digit numbers are often misheard. Without the model a banner says so (error 92) and the verb tables read everything, so the test records that path. The tour starts by itself until the first key press. No media files.
  - 55, First Light (`firstlight`) carries one exchange into the next message and streams the reply from an ocean beneath the ice.
  - 56, Nightwire (`nightwire`) interviews three witnesses at a rainy station. BASIC owns the timetable and checks the chosen route.
  - 57, Wildtype (`wildtype`) asks for a JSON field note and draws a flower from validated text and a bounded seed.
  - 58, Puppet Studio (`puppets`) is a toy theatre in which a marionette tells a short tale in five languages with `Narrate`, `NarrationLevel` and `SpeechSound`. Keys 1 to 5 change the language, V the voice and Space tells the tale again. Without the speech model it runs as a silent rehearsal with subtitles.
  - 61, Iron Flood (`eisenflut`, German title Eisenflut) is a complete third-person 3D game in English and German: a hover tank against a machine swarm in six missions over eroded desert, ice and volcano fields, with bosses up to a colossus as tall as a tower block, a workshop with six upgrades, medals, a save game, options and gamepad support.
    - It ships no picture, model or sound file. Rain erosion shapes each field on all processor cores during the briefing. Models, textures, music and effects are built in code, and the music follows the fight.
    - Every drone flies by its own rules (up to 18,000). The legs of the walkers find the ground with inverse kinematics, and craters stay in the land.
    - Tab opens the engine room: units, cores and milliseconds per system. There C switches between one core and all, and N doubles the swarm.
    - Keys: W, A, S, D drive, Shift boosts, Space jumps, the left button fires the gun, E or the right button the cannon, Q or the middle button marks targets for missiles, F fires the nova, Esc pauses and M switches the music.
  - 62, Lightworks 2D (`lightworks`) lets you preview 30 effects, replay a burst and change size, tint and density.
  - 63, Aether 3D (`aether`) presents 30 effects on an illuminated stage. Drag to orbit and press Space to freeze the animation.
  - 64, Ember Ward (`emberward`) is a 2D arena game. Hold the pointer to aim and shoot or use Left, Right and Z. Defend the core through three waves. Tap it or press Space to release a charged nova.
  - 65, Rift Rush (`riftrush`) is a 3D three-lane flight game. Touch a lane or use the arrow keys to collect cyan rings and dodge red cores. Press Space or touch the top bar to spend three energy cells on a shield. Survive 32 gates. In both games P pauses and Enter resumes or restarts after the result.
  - 66, Glassworks (`glassworks`) lets you drag a lens across an animated coast. Click a number or use the arrow keys to select one of 20 distortions. M toggles Solar Tide, a mix of sparkles, swirl and ripplewarp. Hold Space or the Original button to compare. R restores automatic movement.
  - 67, Pinwheel (`pinwheel`) drops marbles past a motorised hinge and counts sensor hits. Click or press Space to drop, V to reverse the gate and R to reset.
  - 68, Breakwater (`breakwater`) fires a sphere with continuous collision detection at a 35-block wall. Click to aim and shoot, or use Left, Right and Space. R rebuilds the pier.
  - 69, Moonhop (`moonhop`) attaches a body to an animated rabbit and uses star images as sensors. Tap a star or press Space to hop. R restarts.
  - 70, Starbowl (`starbowl`) fits a body around each seven-part bowling pin. Tap the lane or aim with the arrow keys and press Space. R sets up a new rack.
- **Known limits.**
  - **Lost changes.** Up to 500 ms of the last changes are lost when the runner page is replaced during a run: Stop of a release loop that never yields, closing the window, or a new run.
  - **Lone surrogates** become U+FFFD on the server.
  - **A damaged `store.json`** answers 409. Runs then start empty until the file is fixed or deleted.
  - **A linked `.wasbas` folder** gives the empty store, and PUT answers 404.
  - **Stale files.** A stale `.store-*.tmp` is ignored, and the project loader skips `.wasbas`.
  - **Empty starts.** Example previews and headless, agent and conformance runs start with an empty store.
- **Tests.**
  - **Pixel hashes.** A conformance `.pix` file pins the pixel hash of the final frame; `-update-pix` writes it. `wasbas-dev qbshot` writes a PNG of a program's last frame.
  - **Groups.** The new groups are `qb_gfx_*`, `qb_sound_*`, `qb_file_*`, `qb_demo_*` and `io_save_*`, and there are 31 `qbc_` programs.
  - **Counts.** `TestCorpusCounts` pins at least 400 programs outside `qbc_`.
- **Demos.**
  - Gallery demos 20 to 27 are SCREEN 13 QB demos: Starlight, Neon Plasma, Inferno, Tunnel Run, Metaballs, Rain Pond, Julia Morph and Vector Cubes.
  - Each redraws the whole screen every frame from Integer/Long tables and syncs with one `WAIT &H3DA, 8`. Its HUD shows fps and Mpx/s or Miter/s, and H toggles it.
  - `expect.json` sets `frames: 1` and a `max_steps` up to `maxDemoSteps` (120M).
  - In a Node release build, a frame takes about 1 to 3.5 ms.

### 3D, physics and positional sound (P6)

P6 adds a 3D world, rigid-body physics and sounds that come from a place in that world. For programmers, Part V of the handbook, "3D worlds" (chapters 41 to 44), and its reference describe them. This section covers how they are built.

- **Host rows.** P6 adds 101 rows to `internal/wasbas/host/registry.go`:
  - indexes 93 to 175, import module `wb_g3d` (`gfx3d.js`): the world, cameras, entities, shapes, models, looks, lights, particles, picking and animation;
  - indexes 176 to 191, import module `wb_phys` (`physics.js`): bodies, the step and the contacts;
  - indexes 192 and 193, import module `wb_snd` (`audio.js`): `EmitSound` and `SoundListener`.
  - The original P6 table has 101 builtins and the prelude classes `Entity`, `Mesh`, `Camera3D`, `Light`, `Material` and `Texture` in `internal/wasbas/prelude/g3d.bas`.
- **Conventions.**
  - Angles are degrees and distances are metres. Gravity starts at (0, −9.81, 0).
  - The Euler order is YXZ: the yaw about Y, then the pitch about the turned X axis, then the roll about the turned Z axis. Every object that gets a handle is reordered to YXZ at that moment, so a loaded child keeps its pose.
  - Forward is −Z for every entity, as in three. Y is up.
  - Colours are `RGB()` integers, read as sRGB.
  - Entity and texture handles have separate counters. They start at 1, count up per run and are never reused. Handle 0 means none: the current camera, the scene as parent, or no texture.
- **Physics shortcuts.** `Floor2D`, `Ball2D`, `Box2D`, `Capsule2D` and `PolygonBody2D` use centre coordinates in pixels, Y down. `PhysicsFrame2D` clears, steps, draws and presents. For a lit 3D view call `PhysicsScene3D`, create a floor and bodies with `Floor3D`, `Box3D`, `Cylinder3D` or `Ball3D`, then call `PhysicsFrame3D` per frame. Mass defaults to 1 kg, zero makes a fixed body and -1 a position-controlled one.
  - Use `Physics2D sprite`, `body = Physics2D(image, x, y)` or `Physics3D model` for existing artwork. The optional mass follows the same convention. Fit the collider once after scaling. A 2D step copies edits to the body and returns the resulting pose to the sprite. Its animation still uses `Update(dt)`. In 3D the existing entity handle identifies the body, including a group under one pivot.
  - The two worlds advance independently. Original 3D commands also accept a 3D suffix. Both support force, torque, off-centre impulses, sensors, filters, continuous collision detection, segment queries, joints and motors. The reference hosts validate and record both sets of commands. Check dynamics with the real WASM players using `node scripts/wasbas/test-physics.mjs` and `node scripts/wasbas/test-physics-browser.mjs`. See [Physics and picking](wasbas-manual/en/43-physics.md).
- **On-demand loading** (`core.js`). Only physics imports request a solver.
  - `R.importModules(bytes)` reads the import section of the wasm module. `R.ON_DEMAND` lists the vendor bundles and runtime files of each on-demand module. `R.scriptsFor(modules, real)` returns them in load order and leaves out files that are already loaded.
  - `wb_g3d` needs `three-core.iife.js`, `gfx3d-scene.js` and `gfx3d.js`. The real runtime adds `three-loaders.iife.js`, `gfx3d-render.js`, `gfx3d-assets.js` and `gfx3d-fx.js`.
  - `wb_phys2` uses `physics-tools.js` and `physics2d.js` with the real runtime adding `rapier2d.iife.js`. It has no Three.js dependency.
  - `wb_phys` needs `wb_g3d`, `physics-tools.js` and `physics.js`. The real runtime adds `rapier.iife.js`, and `R.initVendor()` awaits Rapier's `init()`.
  - The runner adds the files as scripts from `/js/vendor/wasbas/` and `/js/wasbas/runtime/` and shows the state `loading` while they load. Node (`scripts/wasbas/node-host.mjs`) loads them with `vm`.
- **Vendor bundles** (`ui/js/vendor/wasbas/`). `scripts/build-wasbas-vendor.mjs` builds them with esbuild 0.28.2 from three 0.188.0, `@dimforge/rapier2d-compat` and `@dimforge/rapier3d-compat` 0.21.0. It refuses any other installed version; `npm ci` restores the pins.
  - `three-core.iife.js` (global `WasBasThree`): three plus `Sky`, `OutputShader`, `UnrealBloomPass` and `FullScreenQuad`.
  - `three-loaders.iife.js` (global `WasBasThreeLoaders`): `GLTFLoader`, `MeshoptDecoder`, `OBJLoader`, `MTLLoader` and `STLLoader`. They are built against the global three, so a page holds one copy of three. P6 reads no MTL file yet.
  - `rapier2d.iife.js` (global `WasBasRapier2D`) embeds the 2D solver.
  - `rapier.iife.js` (global `WasBasRapier`): Rapier with its wasm embedded as base64, so it needs no fetch.
  - `openmpt.iife.js` (global `WasBasOpenMPT`): the tracker ABI of `synth-studio-tracker-abi.js` plus `ui/js/vendor/tracker/openmpt.wasm` as base64, so the sandbox fetches no Wasm binary.
  - `bfxr.iife.js` (global `WasBasBfxr`): the checked-in Bfxr 1.0.4 DSP. The build script does not rebuild it; it records its bytes and SHA-256 in `manifest.json`.
  - `manifest.json` records the pins and the bytes and SHA-256 of each file. `LICENSES.txt` supplies the Three.js and meshoptimizer MIT notices and the Rapier Apache-2.0 license to the packaged UI and 3D exports.
  - Size caps catch an unexpected dependency: 1.25 MiB for the core, 512 KiB for the loaders, 4 MiB for Rapier 2D and 6 MiB for Rapier 3D.
  - `npm run build:wasbas-vendor` writes the vendor files, `LICENSES.txt` and `manifest.json`. `npm run check:wasbas-vendor` (`--check`) rebuilds them in memory and fails if any byte differs. `npm run test:wasbas` runs the check first. The vendor files are outside the JS line budget.
- **Rendering** (`gfx3d-render.js`).
  - The WebGL2 device (P5b) gains `context()`, `beginExternal()`, `endExternal()` and `drawLayer(tex, w, h)`.
  - `RenderWorld` calls three's `renderer.resetState()` before and after each render, because the device changes GL state between three's frames. `endExternal()` then restores the device's own state.
  - The scene renders into a multisampled HalfFloat target, or an UnsignedByte target when `EXT_color_buffer_float` is missing. Bloom adds to that target when its strength is above 0. Then three's `OutputShader` (ACES filmic, exposure, sRGB) writes an RGBA8 target, and the device draws it as one full-screen layer. 2D drawing after `RenderWorld` lands on top.
  - Without WebGL2, on the Canvas2D device, every `wb_g3d` row that takes a statement id raises runtime error 73 with the detail `3D graphics need WebGL2`.
- **Model and real runtime** (P6-10).
  - The Go interpreter (`internal/wasbas/host/g3d.go`, `g3dphys.go` and `g3dmath.go`) and the Node model mode (`runModule` with `g3dModel` true, the default) keep handles, transforms, the hierarchy and the world settings. They check every call and log every `wb_g3d`, `wb_phys` and positional `wb_snd` call.
  - An f64 argument of those calls is logged as `floor(v × 1e6 + 0.5) / 1e6` (P6-11), because Go and V8 may differ in the last bit of a result.
  - Picking, physics, mesh parsing, animation and particles are not modelled, and their results are fixed:
    - `CameraPick` and the picked and projected values are 0.
    - `PhysicsStep`, `PhysicsGravity` and `ApplyImpulse` do nothing. `SetVelocity` stores a value that `VelocityX` reads back.
    - `BodySleeping` is False, and `CollisionCount` and `AnimationCount` are 0.
    - `LoadMesh` makes an empty model once it finds the file.
  - The real runtime is the browser, and Node with `g3dModel: false`, which uses three, the loaders and Rapier. Errors that depend on unmodelled state are real-only:
    - 73 when WebGL2 is missing, when a glTF needs an extension that the runtime lacks, or for a `.gltf` with external files;
    - 53 for an asset that does not decode.
  - In Node, `runModule` takes an `assets` option, a map from path to bytes. `LoadMesh`, `LoadTexture` and `LoadSound` find their files there. `LoadImage` still fails with error 53, as in P3.
- **Physics** (`physics.js`, Rapier).
  - `PhysicsStep dt` runs fixed steps of 1/60 s, at most 5 per call. Any time still owed after the fifth step is dropped. A negative `dt` uses `DeltaTime`.
  - The contact list resets at each `PhysicsStep`. It holds at most 64 contacts that started during that call.
  - `SetVelocity` and `ApplyImpulse` act on dynamic bodies only. `PhysicsGravity` wakes the dynamic bodies.
  - A transform command moves a dynamic or static body at once and wakes it. A kinematic body follows at the next step.
  - The drop stage of `npm run test:wasbas` runs `scripts/wasbas/testdata/g3d-drop.bas` twice in the real Node runtime. In it, 20 boxes fall on a floor for up to 600 frames. Both runs must settle, and their stdout and command logs must be identical.
- **Positional sound** (`audio.js`).
  - `EmitSound` plays a loaded sound as a voice at an entity, through an HRTF `PannerNode`. Each `RenderWorld` moves the voices and the listener.
  - Positional voices count towards the 32 voices of `PlaySound`.
  - The listener is the camera of the last `RenderWorld` until `SoundListener` names an entity. When that entity is freed, the camera listens again.
- **Mesh formats** (P6-14).
  - `LoadMesh` reads `.glb`, a self-contained `.gltf` (only `data:` URIs), `.obj` (MTL lines are ignored) and `.stl` (binary or ASCII). Meshopt compression works.
  - Any other extension raises error 52. A literal path with another extension is WB6006 at compile time.
- **Demo assets** (P6-15).
  - A gallery demo may have an `assets/` folder. A name matches `^[a-z0-9][a-z0-9_-]{0,63}\.(glb|wav|mid|midi|mod|bfxr|png|jpg)$`. A file holds at most 512 KiB, and a demo at most 2 MiB in at most 32 files. PNG and JPEG pictures are read by `LoadImage`. The same name and size limits are in `internal/wasbas/examples/examples.go` (`assetPattern`, `maxDemoAssetBytes`) and in `ui/js/desktop/apps/wasbas/wasbas-project.js` (`ASSET_RE`, `MAX_DEMO_ASSET_BYTES`). `scripts/wasbas/build-examples.py` packs every file of an `assets/` folder without a filter.
  - `internal/wasbas/examples/examples.go` embeds them, and the example detail JSON carries them as base64.
  - Opening a demo keeps the project in memory. An explicit save writes its assets through `POST /api/desktop/upload`.
  - `TestDemos` and the Node demo stage pass the same files as assets.
  - `node scripts/wasbas/make-g3d-assets.mjs --fixtures` writes the test fixtures `internal/wasbas/testdata/g3d/lit-cube.glb` and `draco-required.glb`, and `--demos` writes the demo assets.
  - The script uses only our own code: a GLB writer, a PNG encoder, glTF animation channels and a WAV synthesizer.
- **Tests.**
  - `npm run test:wasbas` runs the vendor check, the Node unit tests of the 3D runtime (`scripts/wasbas/test-g3d-unit.mjs`), the demos with their assets and the physics drop stage.
  - The browser exit test `internal/server/wasbas_g3d_browser_test.go` runs the real IDE and runner in Chrome with SwiftShader WebGL. It loads the lit, textured fixture cube and checks the colours of its texture. It also checks that `CameraPick` returns the mesh at the screen centre and under a real click. Run it with `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run TestWasBasG3dBrowser -count=1 -timeout 15m`.
- **Demos.** Gallery demos 28 to 30 are the 3D showcase demos.
  - 28, Domino Cascade (`cascade`): a steel ball topples 377 dominoes, and a gong answers with a pour of 48 glass marbles; about 440 Rapier bodies, low-sun shadows, bloom and positional impact sounds.
  - 29, Brass Orrery (`orrery`) follows Earth during a 16-second opening, then hands the camera to the mouse. The camera and the GLB animation share a capped time step. A telescope, star charts, atlases and a pendulum clock furnish the study. Two layers of falling snow and a shooting star pass behind the window frame. A tick loops, and clicking a planet plays a chime (`CameraPick` with `FindChild` names).
  - 30, Neon City (`neoncity`): a 60 s flyover of 576 towers with glowing windows, neon crowns, blinking aviation lights and holographic billboards; wet streets, violet haze, 3,200 stars, bloom, 61 flying cars with light trails, 5,400 raindrops, and a city hum, whooshes and a siren in 3D sound.
- **Thread demo.** Gallery demo 48 uses threads, as the handbook chapter Threads describes.
  - 48, Ray Cores (`raycores`): a ray tracer that renders every frame on several CPU cores at once with `Parallel For` over the 180 image rows and a pure `Shade` function. Keys 1 to 8 choose the number of cores and show the speed-up, B measures the one-core baseline, and Space pauses the animation.
- **Camera demo.** Gallery demo 49 uses the camera and the pixel functions.
  - 49, Hall of Mirrors (`mirrors`): your camera bent through six mirrors in a gold frame (`ImagePixels`, `SetImagePixels`, `FillPolygon`, scaled `DrawImage`). Keys: `C` camera, `1`-`6` effect (kaleidoscope, thermal, funhouse, slit-scan echo, neon edges, hex mosaic), Space auto-cycle, `F` freeze, `P` photo. Without a camera a mirror ball and a walking silhouette are the subject. The gallery test runs it headless at 160 x 120.
- **Known limits.**
  - **Gallery previews.** The gallery opens examples as in-memory previews in every workspace. `LoadMesh` and `LoadSound` can use their validated assets. **Save as project** prompts for a new name before writing the edited sources and assets in a writable workspace.
  - **Later formats.** Draco and KTX2/basisu compression, MTL files and `.gltf` files with external buffers or images move to P7. Their decoders need fetches and blob workers, and the runner's `connect-src` has no `'self'`. A model that uses Draco raises runtime error 73 with the detail `glTF extension KHR_draco_mesh_compression is not supported`.
  - **Skinned copies.** A `CopyEntity` copy of a skinned model keeps its skin bound to the bones of the original, so it bends only where the original bends. Load the model again for a second figure.
  - **Images as textures.** `CreateTexture` copies the pixels of a loaded image or of a `SetPixel` image. Drawing 2D commands into an image moves to P7.
  - **Lost WebGL context.** three and the device have listeners for it, but no test covers it.

### Threads (wb_par)

Threads use the host module `wb_par`. Its functions are rows 307 to 314 of the host registry (`FirstPar` is 307 in `internal/wasbas/host/registry.go`). The language side is described in the handbook chapter Threads.

**Instance per thread.** Each live thread runs in its own instance of the compiled program, with its own memory and its own copy of the module-level variables. Instance 0 is the main program. Instances share no memory. They talk only by posting message blobs, which the runtime copies. The browser runs each worker instance in a Web Worker. A shell that cannot start a worker falls back to in-thread instances. Their results are the same, but they do not run in parallel.

| Row | Function | Signature | Meaning |
|---|---|---|---|
| 307 | `cores` | `() → i32` | The number of cores that threads may use. |
| 308 | `spawn` | `() → i32` | Starts a worker instance and returns its id, or 0 when none is possible. |
| 309 | `post` | `(to i32, blob String)` | Posts a message blob to an instance. Sending to 0 from a worker reaches the main program. |
| 310 | `recv` | `() → String` | Returns the next message for the calling instance, or an empty string. |
| 311 | `from` | `() → i32` | Returns the sender of the last received message. 0 is the main program. |
| 312 | `wait` | `(block i32, stmt i32)` | With block 1, returns when the caller has a message. With 0, yields one turn. The second argument is the statement at which error 81 is reported. |
| 313 | `kill` | `(worker i32)` | Terminates a worker and drops its messages. |
| 314 | `stat` | `(running i32, total i32)` | Reports the running and the total thread count to the host. |

**Export policy.** A standalone HTML export of a program that imports `wb_par` or `wb_ai` adds `worker-src blob:` to its content security policy, and the worker scripts are inline. The sentence in Standalone browser applications above gives the rule. Other exports keep the policy unchanged.

### Microphone and camera (wb_mic, wb_cam)

The microphone and the camera use the host modules `wb_mic` and `wb_cam`. Their functions are rows 320 to 335 of the host registry. `FirstMedia` is 315 in `internal/wasbas/host/registry_media.go`. The rows stay aligned with the builtins in `builtins/media.go`, the Go stand-ins in `interp/devices.go`, and the browser files `runtime/mic.js` and `runtime/cam.js`. The pixel and polygon functions use rows 315 to 319: `wb_gfx.polygon`, `wb_gfx.image_pixels`, `wb_gfx.set_image_pixels`, `wb_gfx.draw_image_rect` and `wb_snd.sound_samples`. The language side is described in the reference entries of the handbook, for example `MicRequest`, `CamImage` and `ImagePixels`, and in the F1 topic `devices`.

**Consent.** The sandboxed program never receives a media stream, a device list or a permission API. The parent page owns the devices. When the program asks for one, the consent bar appears with Allow and Deny, and Escape means Deny. The bar says that sound or pictures stay on this device. When the program can also send data out of the browser tab (any `wb_net` row; any `wb_host` row, because every one sends its string arguments to the server; or `wb_speech.speak` while the run's speech goes to the server), the bar adds one line, "This program can also send data over the network.", so the answer is an informed one. The rule is `sendsOut` in `wasbas-devices.js`; speech counts when the host info reports mode `aurago` with the `speech` capability, the browser's own voices do not; an export without a server backend ignores the `wb_host` rows because they cannot work there. A device that the player turns off in the toolbar, or denies, answers later requests of the same run with `denied` and no bar. The toolbar button can turn it on again. Native shells have no camera.

| Row | Function | Parameters and results | Meaning |
|---|---|---|---|
| 320 | `wb_mic.request` | → i32 | Asks through the consent bar. The answer is -1 when on, else 0. Suspends. |
| 321 | `wb_mic.state` | → i32 | -1 while the microphone delivers sound, else 0. |
| 322 | `wb_mic.off` | | Turns the microphone off for this run. |
| 323 | `wb_mic.record` | (seconds f64, stmt i32) → i32 | Records the given time and returns a clip handle, or 0 when the microphone is off. Error 5 outside 0.1 to 30 seconds. Suspends. |
| 324 | `wb_mic.start` | | Marks the start of a free recording. |
| 325 | `wb_mic.stop` | → i32 | Returns the clip from the mark, or 0 without a mark. |
| 326 | `wb_mic.utterance` | → i32 | Returns the next finished phrase as a clip, or 0. Never waits. |
| 327 | `wb_mic.samples` | (count i32, stmt i32) → String | Returns a samples blob of the last `count` samples. Error 5 outside 1 to 16000. |
| 328 | `wb_cam.request` | (width i32, height i32, stmt i32) → i32 | Asks through the consent bar for a picture fitted into width by height. Error 5 for a size out of range. Suspends. |
| 329 | `wb_cam.state` | → i32 | -1 while frames arrive, else 0. |
| 330 | `wb_cam.off` | | Turns the camera off for this run. |
| 331 | `wb_cam.image` | (stmt i32) → i32 | Returns the live image handle. The first call creates the image. |
| 332 | `wb_cam.frame` | → i32 | Returns the number of frames received so far. |
| 333 | `wb_cam.snapshot` | (stmt i32) → i32 | Returns a new image with a copy of the live picture. |
| 334 | `wb_cam.width` | → i32 | Width of the live image. |
| 335 | `wb_cam.height` | → i32 | Height of the live image. |

**Blobs.** Pixels, samples and polygon points cross the boundary as UTF-16 blobs, and the functions that read them check the layout. A pixels blob is a rank-2 array with the bounds 0 to *h* − 1 and 0 to *w* − 1, followed by one 32-bit value per pixel, row by row. A samples blob is a rank-1 array of 32-bit floats. A points blob is a rank-1 array of pairs of 64-bit floats. A blob that does not match its layout gives error 5. The microphone and camera rows never reach the command log. For a points blob and for a pixels blob, the log keeps the element count instead of the text.

**Limits.**

| Item | Limit | Error |
|---|---|---|
| Microphone ring | 30 seconds at 16 kHz, 480,000 samples. `MicStop` and `MicSamples` see at most the last 30 seconds. | |
| Microphone blocks | 1,600 samples (0.1 second) from the browser. | |
| `MicRecord` | 0.1 to 30 seconds | 5 |
| `MicSamples` | 1 to 16,000 samples | 5 |
| Phrases for `MicUtterance` | A phrase starts after about 0.1 second of speech and ends after about 0.6 second of quiet. A phrase longer than 15 seconds is cut. Up to four finished phrases wait; a fifth drops the oldest. | |
| Camera request | Width 16 to 1280 and height 16 to 960. The default is 640 by 480. | 5 |
| Camera frames | Scaled down to fit the request and keep their proportions. A frame is never enlarged. | |
| Live image | One handle for the run. It is black, 640 by 480, until the first frame, and then takes the size of each frame. `FreeImage` on it gives 5. | 7 at the image limit |
| Images | 1,024 live images at the same time. | 7 |
| Polygon | 3 to 4,096 points. Fewer than 3 points draw nothing. | 5 above 4,096 or for a malformed blob |
| `SetImagePixels` | The array must have exactly the size of the image. | 5 |
| Pixel values | -1 is transparent. Any other value is `&HRRGGBB`; a written value keeps its low 24 bits. | |
| `SoundSamples` | RIFF/WAVE files with PCM or float samples, up to 120 seconds. Converted to 16 kHz. | 5 |

**Without a device.** The Go interpreter and Node have no microphone or camera. `MicRequest` and `CamRequest` give False, `MicOn` and `CamOn` give False, `MicRecord` gives 0, and `MicSamples` gives silence. The live image is black and `CamFrame` stays at 0. The pixel, image and polygon functions compute their results in every host.

`Str`, `Val`, `Print` of numbers and numeric `Input` fields use one algorithm (Part 0 §6.6). It is implemented twice: in Go `internal/wasbas/numfmt` for the interpreter and in `core.js` for wasm.
- Double: shortest round-trip digits (`strconv.FormatFloat(a, 'e', -1, 64)` in Go, `toExponential()` in JS). Fixed form for decimal exponents −5..15, otherwise `d.dddE±x`.
- Single: the first `toPrecision(p)`, p = 1..9, that converts back to the same float32. Fixed form for exponents −5..7.
- `Val`:
  - skips leading spaces and tabs;
  - reads `&H`, `&O` and `&B` literals, a sign, digits, a fraction and an `e`/`E`/`d`/`D` exponent;
  - ignores everything after the number. More than six exponent digits saturate to 999999.
- Cross-check: `wasbas-dev numcorpus` writes 10,500 doubles, 8,400 singles and 2,100 `Val` inputs (fixed edge cases plus seeded random values, seed 1). `npm run test:wasbas` compares every entry with the JS functions bit for bit, at least 21,000 values per run.

### Built-in effects (wb_fx.stamp)

In an editable client BASIC file, put the cursor on a line inside the frame loop. Open **Effect editor** beside **Insert asset**, choose 2D or 3D, then choose a thumbnail or use the compact selector. The scene runs a separate BASIC preview at 640 × 360. Use the sliders or enter numbers, and enable the custom tint to replace the preset palette. Drag **Time** to sample a still frame. **Live** restores the automatic clock (age -1). **Insert command** writes the displayed call at the cursor. Place 2D calls before `Flip` and 3D calls before `RenderWorld` with a camera facing the effect. The preview does not load the project's camera, assets or saved data.

Open **My mixes** and choose **Glassworks · Solar Tide** to edit the demo recipe. Use **+** for another layer, click a layer to edit it and use the arrows to change the drawing order. The editor keeps separate 2D and 3D stacks of up to eight layers. **Save** stores up to 64 named mixes per dimension in the current browser. Choose a new name for each variation. **Insert command** adds a named mix as a call and a private BASIC procedure in one undo step. Coordinates in the call position the first layer. The other layers follow with their relative offsets. Saved projects and exports need no access to the mix library.

Use `Effect2D "fire", x, y` in the frame loop or `Effect3D "spellcast", x, y, z` before `RenderWorld`. Both accept optional size, age in seconds, tint, particle density, playback speed, rotation in degrees, opacity and seed. Pass time since impact as age for a single burst. The default clock loops. `EffectName2D(i)` enumerates 50 names and `EffectName3D(i)` enumerates 30. The [handbook reference](wasbas-manual/en/ref/e.md) lists the names, units and limits.

**Distortion** selects the last 20 screen effects. They sample earlier draws, including a rendered 3D scene, without adding colour. Size is the radius, density controls strength, and tint has no effect. Draw the background, call `Effect2D "smudge", x, y, 100`, then draw any controls you want to keep sharp. Both WebGL2 and Canvas2D use a snapshot of the affected area for each layer.

The on-demand prelude computes trajectories, seeded variations, timing, colours and placement in the generated Wasm. Row 369 passes individual instances to `effects.js`. WebGL2 shades a batch of screen quads or depth-tested world billboards, horizontal and vertical sheets and sphere shells. The 2D Canvas fallback draws simpler vector shapes. RenderWorld consumes up to 8,192 queued 3D instances, and ClearWorld discards them. Effects share neither persistent handles nor the application's random stream.

### 2D particles (wb_gfx.draw_particle)

`prelude/particles.bas` is the 2D particle engine: emitters, zones, collision, sub-emitters and presets, written in BASIC. It is compiled on demand when a program names one of its 28 public procedures. The simulation is ordinary IR, so L1, L2 and exports run the same instructions.

The engine uses exact maths only: its own minstd random stream per emitter, polynomial sine, cosine and atan2, and `Sqr`. It never calls `Sin`, `Cos`, `Atn`, `Exp`, `Log` or `Rnd`, so `ParticleCount` and the command logs are bit-identical in Go and in V8.

The module is flagged `CallerLines`, so its errors 5 and 7 report the user's statement. The language side is covered by the handbook chapter 2D particles, the reference entries `CreateParticles` to `UpdateParticles` and the F1 topic `particles`. Design: `docs/superpowers/specs/2026-12-21-wasbas-particles2d-design.md`.

The engine draws through one host row. Only the prelude intrinsic `__PartDraw` reaches it; no public builtin binds it.

| Row | Function | Parameters and results | Meaning |
|---|---|---|---|
| 362 | `wb_gfx.draw_particle` | (image i32, x f64, y f64, angle f64, size f64, frame i32, rgb i32, alpha f64, blend i32) → i32 | Draws one particle and returns 0, or 5 for a bad image, frame or blend. Image 0 is the built-in soft dot, -1 the built-in streak (frame 0 only), any other value a live image. `size` is the drawn width; the height follows the frame's aspect, and the streak is size/8 high, at least 1 px. `rgb` keeps its low 24 bits and tints the image. `alpha` is clamped to 0–1 and multiplied by `SetAlpha`. `blend` 0–2 applies to this draw only; the program's `SetBlend` and `SetAlpha` stay as they were. The camera applies as for `DrawSprite`. |

**Implementation.**
- The row is ErrCode, Phase 7, `JSFile: "gfx2d.js"`, and its index is `IdxDrawParticle` in `internal/wasbas/host/registry_particles.go`.
- The Go model `Media.DrawParticle` (`host/media.go`) checks the same three things and opens the screen, and `interp/media.go` gives the row its own branch in `mediaCall`.
- In `gfx2d.js` the headless `def` only validates. WebGL2 batches runs of the same texture and blend. Canvas2D tints through a cache of tinted frames and restores the program's style before the next ordinary draw.

**Limits.**
- 256 live emitters, a total capacity of 100,000 particles (the sum of `max`), 64 zones, 4096 sub-emitter events per update, bursts of up to 20,000 particles and sub-emitter counts of up to 1000.
- `dt` is capped at 0.1 s, without sub-stepping.
- Going over the emitter, capacity or zone limit is error 7. Bad handles, ranges, strings, images or frames are error 5.

**Tests.**
- the conformance cases `particle_basics`, `particle_world` and `particle_presets`;
- the headless Node check in `scripts/wasbas/test-media-unit.mjs`;
- `TestWasBasGfxDevicesBrowser` on both devices;
- the gallery demo `volcano` with its golden.

### Browser language models (wb_ai.llm)

`prelude/llm.bas` is compiled on demand. A run owns one session in the trusted player. The Wasm program exchanges bounded strings and sampling parameters with the player through `runtime/ai.js` and `wasbas-run.js`. It cannot pass a path, URL, credentials or executable model output. `wasbas-llm.js` drives wllama 4.1.0 in a worker. llama.cpp loads the model and computes the reply using WebAssembly and WebGPU. If GPU initialization fails, the player retries on CPU WASM and reports the active backend. Use a current browser on HTTPS or localhost for WebGPU.

The IDE uses a separate worker to request each WebGPU token, so a busy editor can draw the latest text when it resumes. Standalone HTML controls the same inference engine directly. WebGPU runs without recurrent state checkpoints to avoid reading the GPU state back between prompts. The first request can still pause while the browser compiles GPU shaders. To check streaming, run First Light, wait for the greeting, try keys 1–3 and press Escape during a reply. A new question should work without selecting the model again.

```basic
If LlmLoad() Then
    Print LlmBackend()
    Print LlmGenerate("Give me a name for a lunar hotel.", 40, 0.6)
Else
    Print LlmError()
End If
LlmUnload
```

- `LlmLoad("hf")` requests consent for [LiquidAI LFM3 1.7B Q4_K_M](https://huggingface.co/LiquidAI/LFM3-1.7B-GGUF/blob/cd0c74c575b5c416f3011b5b4c298077f26ca8c2/LFM3-1.7B-Q4_K_M.gguf). The browser contacts Hugging Face without credentials. The download worker checks the exact size of 1,099,627,808 bytes and SHA-256 `3793e1e6e2266919d6e015287221b41100175a98eddaba92e111aed3b05c93c4` before use. Weights never enter the project, the AuraGo server store or the exported HTML.
- The player saves the file in IndexedDB (`wasbas-gguf`) and migrates an older Cache API copy (`wasbas-gguf-v1`). The first load on each page verifies the size and every 16 MiB block, including the final partial block, against trusted SHA-256 values in `ui/js/wasbas/gguf-blocks.json`. WebCrypto or up to four workers on plain HTTP check the blocks in parallel. Later loads reuse the verified Blob without another question or network access. A damaged copy is removed and the player asks again. With `WASBAS_GGUF_TEST_MODEL` set, run `node scripts/wasbas/gguf-blocks.mjs` to check all pins offline.
- `LlmLoad("local")` offers a trusted local file picker. Choose a single GGUF v2 or v3 file up to 2 GiB with a compatible architecture and chat template. This is a format check. Only use trusted files. The default `"auto"` uses the saved copy when there is one and offers both sources otherwise. `"local"` always opens the picker and never uses the saved copy. A local file is not saved, so select it again for every load.
- Use `LlmStartLoad`, `LlmProgress`, `LlmReady`, `LlmStart`, `LlmBusy` and `LlmText` in a frame loop. Yield with `Flip` or `Sleep`. Pass prompt, token limit (1–1024), temperature (0–2), system instruction and an optional Boolean for JSON object generation. The defaults are 128, 0.6, an empty instruction and plain text. Formatted input and output share the 2048-token context. Validate every generated value. A busy session refuses overlapping work. `LlmCancel` preserves partial output. Unload or end the run to release resources.
- Keep the session loaded between prompts to reuse common prefixes. CPU inference uses up to six threads on cross-origin isolated pages with shared memory and one thread elsewhere. The player skips software GPU adapters. If WebGPU stalls or the worker dies before the first text, the player retries once on CPU with the same model. Once text appears, the player keeps it and never repeats the request. After a terminal stall, `LlmError()` reports `timeout` and `LlmReady()` is false. Load again before sending another prompt. Cancelling a stuck generation allows 1.5 seconds for cleanup before the player terminates the worker and rebuilds it on demand.
- Browser inference is independent of task models and agent runs. Go and Node return `no engine` without starting I/O. Standalone HTML includes the GGUF runtime only if the program imports it. For local checks, open the gallery examples and choose the same GGUF twice across runs. Verify partial text, a second request, cancel, stop, denied consent and the backend readout. Run `npm run check:wasbas-vendor` after changing the runtime or source pin. With `AURAGO_RUN_BROWSER_SMOKE=1`, point `WASBAS_GGUF_TEST_MODEL` at the local LFM3 Q4_K_M file and run `go test ./internal/server -run '^TestWasBasAIBrowser$/^gguf$' -count=1 -v` to check the IDE without downloading weights.

### Task AI models (wb_ai)

The task AI functions use the host module `wb_ai`. Its functions are rows 336 to 349 of the host registry. `FirstAI` is 336 in `internal/wasbas/host/registry_ai.go`, and the rows stay aligned with `builtins/ai.go` (the readiness builtins), `interp/ai.go`, `runtime/ai.js` and `runtime/ai-worker.js`. The language side is in the handbook reference entries (`AiWait`, `Understand`, `Extract`, `Embed`, `Transcribe`, `Describe`, `Job` and `Tool`, and the classes `Transcript`, `Word`, `Scene`, `SceneObject` and `SceneText`) and in the F1 topics `ai`, `speech` and `vision`. The prelude module `ai` (`prelude/ai.bas`) holds `Understand`, `Extract`, `Embed`, `Similarity`, `Transcribe`, `Describe`, the `Job(Of T)` class, the `Understanding` and `ToolCall` classes, and the result classes `Transcript`, `Word`, `Scene`, `SceneObject` and `SceneText`. The four procedures `Transcribe`, `StartTranscribe`, `Describe` and `StartDescribe` are Names of the module; the result classes are not, so a program gets them only through those procedures. The module reaches the host only through the `__Ai…` intrinsics.

| Row | Function | Parameters and results | Meaning |
|---|---|---|---|
| 336 | `wb_ai.ready_wait` | → i32 | Waits until every needed model is loaded (-1) or one failed (0). Suspends. |
| 337 | `wb_ai.ready` | → i32 | -1 when every needed model is loaded, else 0. |
| 338 | `wb_ai.progress` | → f64 | 0 to 1 over the bytes of all needed models; 1 when none is needed. |
| 339 | `wb_ai.context` | (text) → i32 | Sets the system text for later jobs. "" removes it. Error 5 above 4000 UTF-16 units. |
| 340 | `wb_ai.complete` | (text, tools JSON, stmt) → i32 | Starts a text job and returns its id. Error 7 when 64 jobs are live. |
| 341 | `wb_ai.embed` | (text, stmt) → i32 | Starts an embedding job and returns its id. Error 7 when 64 jobs are live. |
| 342 | `wb_ai.wait` | (job, block) | With block 1 waits until the job is finished. With 0 yields one turn. Suspends. |
| 343 | `wb_ai.state` | (job) → i32 | -1 unknown, 0 queued, 1 running, 2 done, 3 failed, 4 unavailable, 5 cancelled. |
| 344 | `wb_ai.result` | (job) → String | The JSON text of a done text job, or the `Single()` blob of an embed job. "" otherwise. |
| 345 | `wb_ai.error` | (job) → String | The reason of a failed or unavailable job, or "". |
| 346 | `wb_ai.cancel` | (job) | Cancels a queued or running job. A finished job is unchanged. |
| 347 | `wb_ai.free` | (job) | Drops a job id. Later calls with it see state -1. |
| 348 | `wb_ai.transcribe` | (sound, options JSON, stmt) → i32 | Starts a speech job on a sound and returns its id. Error 5 for a sound without samples, above 120 s, or bad options. Error 7 when 64 jobs are live. |
| 349 | `wb_ai.describe` | (image, options JSON, stmt) → i32 | Starts a vision job on an image and returns its id. Error 5 for an invalid image or bad options. Error 7 when 64 jobs are live. |
| 350 | `wb_ai.llm` | (operation, text, instruction, tokens, temperature) → string | Controls the separate GGUF session described above. |

The rows never enter the command trace or the Go command log. An empty text, or one over 4000 units, is checked in BASIC before a job starts and gives error 5. The language, keywords and parts of the speech and vision procedures are checked in BASIC too, before their rows, and raise error 5 at the call. The Node runtime has no engine of its own: with no engine every job is unavailable (state 4, error 92), and only the conformance tests supply scripted answers. The Go interpreter has a provider only when its caller passes one (see Go engine below). `scripts/wasbas/ai-reference.mjs` runs the real engine in Node and compares its output with the canonical output of the probe.

**Jobs.** A run has at most 64 live job ids, numbered from 1 and never reused. A job captures the context text of `AiContext` when it starts. Jobs run one at a time, in start order. A failed job (state 3) raises error 93, an unavailable one (state 4) raises 92 and a cancelled one (state 5) raises 94. The reasons come from `wb_ai.error`:
- for 92 in the browser: `missing`, `declined`, `offline`, `checksum`, `network`, `failed` or `no engine`. The Go interpreter gives `missing`, `checksum`, `failed` or `no engine`, from the optional interface `interp.AIReasoner` (`Reason(model string) string` in `interp/ai.go`). An empty answer, or a provider without the method, gives `missing`. `cactus.Provider` implements it in `cactus/provider.go`;
- for 93: `engine restarted`, or the engine's own text cut to 200 characters.

Cancel removes a queued job and makes it 5. A running job becomes 5 and its answer is dropped. A finished job is not changed. Jobs that finish at start, as the headless hosts do, are already `Done` when the program reads them.

**Models per job.** Each job kind runs on one model: `complete` and `embed` on needle3, `transcribe` on whistle and `describe` on mirage. The catalogue order is needle3, whistle, mirage. A program's required models are the models of its imported `wb_ai` rows, in catalogue order. `ai.js` computes them from the module's imports, `requiredModels` in `wasbas-models.js` from the build's imports, and `aiNeeded` in `interp/ai.go` from the host imports. A job is unavailable only when its own model is not available: in the browser, when its model failed; in Go, when the provider does not report it `Available`. Such a job is finished at start as state 4 and it is never queued. Its reason is the model's reason in the browser, and the provider's reason in Go (see the reasons above). When the IDE page has no model source (`createModelSource` of `wasbas-models.js` is missing), every model the program needs is answered `no engine`, and its jobs end in state 4. A run without a parent page (headless) has no engine to name, and `ai.js` answers `missing` for every model the program needs. The queue of the browser runtime stays first in, first out. `pump` hands the head job to the worker only when that job's own model is loaded, so a head job that waits for its model holds the jobs behind it. When a model fails, its head job and every queued job of that model become state 4, and the jobs of other models keep their place. `AiReady`, `AiWait` and `AiProgress` still look at every required model.

**Models and messages.** The models are needle3 (text and embeddings), whistle (speech) and mirage (pictures). They run as WebAssembly with the pinned Cactus 4.2.2 engine (`cactus.js` and `cactus.wasm` in `ui/js/vendor/wasbas/`), in a Blob worker of the runner. The catalogue in `internal/wasbas/models/catalog.go` lists needle3, whistle and mirage, with the repository, revision, file, size and SHA-256 of each. The runner exchanges these messages with the parent page:

| Message | Direction | Content |
|---|---|---|
| `wb:ai-status` | runner → parent | `state` is `loading`, `ready` or `failed`, and `busy` is a Boolean. Posted once when the run starts with models, and then on each change. When `state` is `failed`, the optional `name` is the first failed model in catalogue order (needle3, whistle or mirage). The parent checks it against the catalogue names and uses it for its failed line; without `name` it names the first required model. |
| `wb:ai-engine` | parent → runner | `wasm`: the engine bytes from `/js/vendor/wasbas/cactus.wasm`, checked against the engine pin. |
| `wb:ai-model` | parent → runner | `name` (needle3, whistle or mirage) and either `bytes`, a verified copy of the model file, or `error`, one of the texts of error 92. |
| `wb:ai-progress` | parent → runner | `loaded` and `total`, whole numbers with 0 ≤ `loaded` ≤ `total`. |

The runner drops anything else. A `wasm` or `bytes` value is an ArrayBuffer of 1 byte to 64 MiB. Today the runtime module `ui/js/wasbas/runtime/ai.js` receives and checks these messages and posts `wb:ai-status`. The parent side is `ui/js/desktop/apps/wasbas/wasbas-models.js`, loaded before `wasbas-run.js` in the IDE and the player; an AI export inlines the same file (see Export of programs with AI models). It starts on the first `wb:ai-status` of a run, so the runner never has to buffer early messages. It reads the models the program needs from the build's host imports (`wb_ai.complete` and `wb_ai.embed` need needle3, `wb_ai.transcribe` needs whistle and `wb_ai.describe` needs mirage) and then does this: it fetches `/js/vendor/wasbas/cactus.wasm` from its own origin, checks size and SHA-256 against its engine pin, and posts `wb:ai-engine`. For each needed model it reads `GET /api/wasbas/models`. A ready model is read from `GET /api/wasbas/models/file?name=`. A missing model is downloaded only after the user's consent: the model line (a status chip next to the run status, with `role="status"`) shows a bar with Download and Not now, and only a real click or key of the user counts (a script cannot click for them). The answer is kept per model for the session. Download then goes through `POST /api/wasbas/models/download`, and the parent polls the list every 500 ms and posts `wb:ai-progress` with the loaded and total bytes over all needed models. The URL always comes from the catalogue by name: nothing a runner message says selects a URL. The bytes are checked against the catalogue SHA-256 before the parent posts `wb:ai-model` with a copy. A failure posts `error` with one of the texts of error 92: `declined` after Not now, `offline` when the server has downloads off (the line then names the file to place by hand), `missing` when the server refuses the download, `network`, `checksum` or `failed`. Verified bytes stay in memory for the session, so a second run fetches nothing. The line shows progress, `AI working`, `AI ready` or the failure, and a new run or a stop clears it.

**Model line and questions.** The model line names every model that is not available and the reason for each, in catalogue order, so one model's state never hides another model's failure. The runtime posts one `wb:ai-status` for each failed model, with its `name`. The text `wasbas.models.declined` carries the model name. An accepted question covers one attempt. A decline holds for the run only, so the next run asks again. No question is asked while a run is stopping, and Stop stops the model source.

**Engine restart (§4.6).** An abort inside a wasm call, a RuntimeError out of the engine, kills that instance. The worker creates a new instance from the wasm bytes it kept, reloads each model from the bytes it kept, and the running job fails with error 93 and the reason `engine restarted`. The next job runs on the new engine. A second abort while the models reload fails the models that are not reloaded yet. The reference tests compare answers in canonical form, with the timing keys removed.

**Go API.** The `models` package has `Catalog()`, `Lookup(name)` and `URL(m)`. `NewStore(dir, fetch)` returns the store, with `Status`, `StatusAll`, `Start`, `Ensure` and `Open`. The directory is `<DataDir>/wasbas-models`. `Open` returns a file only when it is verified. Verification compares the size and the SHA-256, and caches the result by size and modification time. A download runs at most once per model, writes `<name>.cact.part`, verifies it and renames it. Its size is limited to the catalogue size plus one byte. The fetcher is nil in production, which uses the public HTTP client with a 30-minute limit.

**Server routes.** The routes are in `internal/server/wasbas_models.go`, and every one needs an administrator:
- `GET /api/wasbas/models` returns `{"models": [...], "downloads": bool}`. `downloads` is true when the server allows network requests.
- `POST /api/wasbas/models/download` with `{"name"}` returns 202 `{"started": bool}`. It gives 400 for a name that is not in the catalogue, and 403 when network requests are not allowed.
- `GET /api/wasbas/models/file?name=` returns the verified file as `application/octet-stream`, with `ETag: "<sha256>"`. It gives 404 unless the model is ready.

A request reaches a path or a URL only through a catalogue name. Tests replace the downloader with the `wasbasModelFetch` seam, and no test downloads anything.

**Speech and vision jobs.** `wb_ai.transcribe` takes a sound and `wb_ai.describe` an image, each with an options JSON. The prelude builds the options and the host checks them (`parseTranscribeOptions` and `parseDescribeOptions` in `interp/ai.go`, `rowOptions` and `sectionsOf` in `ai.js`). A transcribe row takes exactly `{"language":L,"keywords":K}`: L is `""` or one of `en de fr es it nl pl`, and K is a string of at most 4000 UTF-16 units. A describe row takes `{"language":L}` or `{"language":L,"sections":S}`, where S is an array of one or two distinct names from `objects`, `text` and `scene`, in that order. Anything else is error 5. The engine options of a describe job are built by the host, never copied from the program: `{}` without `sections`, and `{"sections":[...]}` with the names in that order. Both hosts check in this order: 64 live jobs (7), then the sound or image (5), then the options (5), then the job.

The runner sends two more job kinds to the worker in `ai-worker.js`:
- `{type:'job', id, kind:'transcribe', pcm, language, keywords}`. `pcm` is a Float32Array of 1 to 1,920,000 samples at 16 kHz, taken from the sound with `host.snd.pcmOf`. A queued job holds only a reference to the samples, and the copy is made when the job is sent to the worker, so the sound keeps its samples. The buffer is transferred.
- `{type:'job', id, kind:'describe', rgb, width, height, options, language}`. `rgb` is a Uint8Array of `width × height × 3` bytes, and both sides are 1 to 512. The buffer is transferred.

The worker checks both kinds again, because it sits beside program code. A value that fails a check gives `error` with `restarted: false` and the text `bad input`: a `pcm` that is not a Float32Array of 1 to 1,920,000 samples, an `rgb` whose length is not `width × height × 3` or whose side is outside 1 to 512, a language that is not in the fixed list (`LANGS` in `ai-worker.js`, the same list as `ai.js` and the Go host), or a string above 4000 units or with a NUL character. The worker has one branch per job kind, and an unknown kind gives `error` with the text `unknown job kind` and `restarted: false`. `done` carries the canonical text of the engine's answer.

`createEngine` has the methods `transcribe(pcm, language, keywords)` and `describe(rgb, width, height, options, language)`. They call `_cactus_transcribe(p, n, lang, kw, 1, out, cap)` and `_cactus_describe(p, w, h, opts, lang, 0, out, cap)`, with a 262,144-byte output buffer. An empty language or keyword string is a null pointer. `opts` is always a real string, `{}` when the options are empty. A negative return value fails the job with the engine's last error, or with `transcribe failed` or `describe failed`. An abort restarts the engine as for complete jobs. Neither call touches the init cache or calls `cactus_reset`.

**Image downscaling (shared).** `R.downscaleRGB(w, h, pix, max)` in `ui/js/wasbas/runtime/core.js` and `host.DownscaleRGB(w, h, pix, max)` in `internal/wasbas/host/downscale.go` return the same bytes. A pixel value below 0 is transparent and counts as black; any other value gives red, green and blue from its low 24 bits. When the longer side L is at most max, every pixel is copied. Otherwise the longer side becomes max, and the other side becomes `(n × max + L / 2) / L` in integer division, at least 1. Each target pixel is the rounded average of its source rectangle, computed per channel with integer division. The production limit is 512 (`IMAGE_SIDE` in `ai.js`, `aiImageMax` in `interp/ai.go`). The shared vectors are the key `downscale` of `internal/wasbas/testdata/media/vectors.json`, with six cases: a 2 × 2 picture at max 4 (copied), 5 × 3 at max 4, 3 × 7 at max 2, 9 × 1 at max 4 (target height 1), 2 × 2 at max 1 with a transparent pixel, and 8 × 8 at max 4. `host/downscale_test.go` and `scripts/wasbas/test-media-unit.mjs` both read them.

**Tests.** The conformance cases `ai_transcribe` and `ai_describe` in `internal/wasbas/testdata/conformance` use `.ai.json` sidecars. `ai_transcribe` loads `ai_transcribe.wav`, which sits next to the case. `ai_describe` builds its picture with `CreateImage` and `SetImagePixels`, because headless JavaScript `LoadImage` raises error 53. `scripts/wasbas/ai-reference.mjs` runs the real engine in Node. Its keys in `internal/wasbas/testdata/ai/reference.json` are `en5`, the canonical output of whistle for the English clip `en5.wav`, and `synth`, the options `{}` and the canonical output of mirage for the synthetic picture. The speech check reads `en5.wav` from the folder named by `WASBAS_AI_MODELS` and is skipped when that file is missing.

**Scripted answers (tests).** A conformance case `NAME.ai.json` holds the answers of a scripted engine: `{"text": …}` for a text job, `{"vector": [...]}` for an embed job and `{"error": …, "restarted": …}` for a failed job. The answers are used in job start order. A kind mismatch or an empty list fails the job with `script`. A case without a sidecar has no engine, so every job is unavailable. With a sidecar all three models count as available, and a `text` answer serves complete, transcribe and describe jobs.

**What the model can do.** The model calls tools and fills in values that are literally in the text. It never writes reply text. It works best with few, distinct tools that have trigger words, and English is more reliable than German. `Extract` is for complete sentences with literal values, and `Embed` and `Similarity` rank a text against short English theme descriptions. They are weak for German and for comparing two texts with each other. `Confidence` is for display only.

**Limits.**

| Item | Limit | Error |
|---|---|---|
| Text input of `Understand`, `Extract` and `Embed` | 4000 UTF-16 units | 5 |
| Embed vector | 3072 `Single` values | |
| Embed speed | 13 to 18 ms per word | |
| Tools per `Understand` call | 5 recommended | WB3206 above 5 |
| Trigger words | 24 per Tool Sub, 40 characters each | WB2618 |
| Live jobs | 64 | 7 |
| Sound of a transcribe job | 1 to 1,920,000 samples (120 s at 16 kHz), from a WAV file or a microphone clip | 5 |
| Keywords of a transcribe job | at most 4000 UTF-16 units | 5 |
| Parts of a describe job | one to three of `objects`, `text` and `scene`, none repeated | 5 |
| Image of a describe job | any size; the model gets at most 512 pixels on the longer side | 5 for a bad handle |
| Output of a transcribe or describe job | 256 KiB (262,144 bytes) | |
| Outline of an object | at most 4096 points; further points that the model gives are dropped | |
| Words of a transcript | at most 1024; further words are dropped | |
| Objects of a scene | at most 256; further objects are dropped | |
| Texts of a scene | at most 256; further texts are dropped | |
| Engine text output | 64 KiB | |
| Model file | the catalogue size, at most 64 MiB | |

The engine needs WebAssembly SIMD. A browser without SIMD reports the model as failed. The engine and the model bytes stay in the memory of the browser run. The Go side has an engine only through the agent tool and `wasbas-dev run --models` (see Go engine below), and the checks against a real model run only when `WASBAS_AI_MODELS` is set.

### Export of programs with AI models

A program using task model jobs needs the Cactus engine and one to three models: needle3 (text and embeddings), whistle (speech) and mirage (pictures). When the export dialog opens, a quiet build of the program tells it which models the program needs, and the dialog shows their total size before anything is exported. The page's `package` payload lists them, in catalogue order, with the size and digest copied from the catalogue:

```json
"models": [{"name": "needle3", "size": 35335380, "sha256": "c9d915ec…", "mode": "embed"}]
```

The field exists only for builds that import `wb_ai`. All entries share one mode. Each export kind offers these modes:

| Export | Modes offered | Where the model bytes are |
| --- | --- | --- |
| Single HTML | `embed` (default), `remote` | `embed`: base64 text in the page. `remote`: downloaded from Hugging Face on the first start, after a question. |
| Desktop or Android app | `embed` only | As `embed`. The dialog blocks the export when the estimate is above 128 MiB. |
| Application with backend (ZIP) | `remote`, or `host` (shown as embed) | `host`: `models/<name>.cact` entries of the pack, served by the app's own server. `remote` as above. |
| Install in AuraGo | none | No page payload. The installed app uses the models of the server (host mode). |

For `embed` the dialog takes each model from the server's store with the same question as in the IDE, and reads the verified bytes. A backend export only needs the server to hold the file, because the server copies it into the pack. A single HTML file with all three models is about 100 MB. In the S4-T02 browser probe (Chrome 159) it reached `DOMContentLoaded` in 0.7 s from `file://`, and verified all three models in about 0.2 s. The default is `embed` because it works offline, in every browser, without a request to a third party and without a question at start.

**Page layout.** In an AI build the page holds, after the `package` script and before the inline scripts, the element `wb-engine` (base64 of `cactus.wasm`, 1,409,412 bytes). For `embed` it also holds one `wb-model-<name>` element per model. The base64 alphabet has no `<`, so no element can end early, and no code evaluates the text. Each element is its own Blob part, so no 100 MB string is built. The runner document carries `WasBasRuntime.aiWorkerSources` with `cactus.js` and `ai-worker.js`. The inline scripts run in this order: devices, models (`wasbas-models.js`, AI builds only), bridge, player (`standalone.js`). `standalone.js` gives the model source the mode of the first model in the payload:

| Mode | Where a model comes from | Question | Kept in the session | Browser cache |
| --- | --- | --- | --- | --- |
| `embed` | The page element, decoded and checked on each run | No | No | No |
| `host`, plain (IDE, installed app) | The session, the cache, then the server list, download and `GET /api/wasbas/models/file` | Yes, through the server's store | Yes | Yes |
| `host` with `backend` (portable server) | The session, the cache, then `GET /wb/models/<name>` | No | Yes | Yes |
| `remote` | The session, the cache, then the pinned Hugging Face URL | Yes (`wasbas.models.remote_notice`) | Yes | Yes |

**Rules a change must keep.**

- **Checked before use.** Size and SHA-256 are compared with the pin before any byte reaches the engine or the cache: the engine (page element or vendor file), each embedded element, each network body and each cache hit. A network body longer than the pin ends as `checksum`, a shorter one as `network`. Every cache hit is checked against size and SHA-256 before use. A hit that fails the check is deleted and counts as a miss, so a poisoned entry never reaches the engine.
- **Nothing from a Hugging Face host before the click.** After a bad cache hit the source goes the normal way for its mode, so `remote` still asks first: nothing is requested from a huggingface host before the person has clicked the question in that page load. `remote` asks before it requests the first byte. A yes covers one attempt, a decline holds for the run, and the next run asks again. Once a model is verified in the session or in the cache, later runs use that copy and ask nothing. The URL is built from the catalogue name (`remoteURL`). A runner message cannot select a URL.
- **Content security policy.** AI builds get `worker-src blob:` in the page and in the runner document (`threads || ai`). `connect-src` gets the three host patterns of `REMOTE_HOSTS` (`https://huggingface.co https://*.huggingface.co https://*.hf.co`) only in `remote` mode and only in the page policy. The runner document never names them. A transport page already allows `https:`, so it is not widened.
- **The server checks too.** The pack check applies the model rules to every backend page, not only the dialog: at most three entries, catalogue names, unique, pinned size and SHA-256, one shared mode, `embed` only for native pages and `remote` or `host` for backend pages.

**The remote fetch.** The request is `fetch(url, { mode: 'cors', credentials: 'omit', redirect: 'follow', referrerPolicy: 'no-referrer', signal })`. The S4-T01 check found one redirect from `huggingface.co` to a `*.hf.co` CDN host, with CORS answers for a `null` origin. The request is a simple CORS request: no custom headers and no credentials. The fetch sets no `cache` option, on purpose: with `cache: 'no-store'` the browser adds `Cache-Control` and `Pragma` request headers, and this request must carry no extra headers. So the browser's HTTP cache applies to it, and the copy the page trusts is the verified one in CacheStorage. Every read of the model source uses one abort signal per run, and Stop aborts it.

**Pages opened from disk.** In Chrome a page opened from disk (`file://`) has CacheStorage like any other origin. The storage persists across restarts, and every local HTML file shares one bucket, so an entry written by one local page is found by another. That is why every hit is verified, and why the cache is found by trial (`caches.open` inside a `try`) and never from the page address. A plain-HTTP LAN page has neither `caches` nor `crypto.subtle`. The cache is `wasbas-models-v1`, with the key `https://wasbas-models.invalid/<sha256>` and a `Response` holding the verified bytes. Write failures are ignored. The note `wasbas.models.no_cache` appears only on the pages that download their models (`remote`) and on the backend pages (apps with their own server), and only when the trial fails and the page has just downloaded a model, because then the next start downloads it again. The IDE and installed apps (host mode) never show it.

**The pack and the server.** A ZIP backend stores each model as `models/<name>.cact` (stored, not compressed, mode 0600), listed in `manifest.json` with its digest. The manifest version stays 1, and a pack is at most 232 MiB. The loader accepts a model entry only with a catalogue name, the stored method, the pinned size, and a digest that equals both the manifest and the pin. Each such violation is the generic `denied` error. Two checks come before the archive is read: an archive over 232 MiB is refused with `package too large: N bytes, the limit is 243269632 bytes`, and an archive whose digest does not match is refused with `package SHA-256 mismatch`. `Package.Models` holds zero-copy slices of the archive.

`POST /api/wasbas/export?target=…` takes the multipart parts `files`, `page` and, for a backend export with `embed`, `models` directly after `page`. `models` is a JSON array of one to three unique catalogue names. The server stops reading an export request body after 10 minutes, counted from the moment the request takes the export slot.

| Answer | Cause |
| --- | --- |
| 400 `invalid_models` | The `models` part is not such an array. |
| 409 `model_missing`, with `name` | The model is not in the store, or its size or digest is wrong. |
| 400 `invalid_package` | The pack check refused the page or the models, for example a host entry without its file. |

The server reads each model from `<DataDir>/wasbas-models` and checks it again. It never takes a path from the request.

The exported app's server answers `GET` and `HEAD` `/wb/models/<name>` after its session check (401 without a session). Only names in the pack's models are served; other names get 404. The response has `Content-Type: application/octet-stream`, `Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, and `ETag` set to the pinned SHA-256. The write deadline is ten minutes, so the general server timeout does not cut a slow transfer.

### Go engine (`internal/wasbas/cactus`)

`cactus.Provider` runs the pinned Cactus 4.2.2 engine as WebAssembly under wazero (compiler mode) and implements `interp.AI` and `interp.AIReasoner`. It runs only on amd64 and arm64. The engine bytes are checked against the pin (size and SHA-256) before anything is compiled.

The provider has two modes, chosen when it is made:

| Mode | Constructor | Used by | A running engine call |
| --- | --- | --- | --- |
| Interruptible | `NewProvider(engine, store)` | the agent tool | A deadline or a cancel closes the instance during the call, and the call answers 93 `time limit`. |
| `NoInterrupt` | `NewProviderWith(engine, store, Options{NoInterrupt: true})` | `wasbas-dev run --models` | A running engine call cannot be stopped. The context is checked only before each engine call, and an engine call that has started runs to its end. A provider call is a few engine calls (a completion is init, reset, complete): if the deadline passes during the last one, the answer is kept; if it passes earlier, the next engine call finds the context done and the provider call answers 93 `time limit`. |

Only the interruptible mode can stop a call, so a server process uses it. It is also the only mode in which the provider adds its own `CallLimit` (150 s, the same number as `aiCallLimit`) to the call context, as a backstop. In `NoInterrupt` the limit comes from the interpreter's context alone, and it is only looked at between engine calls. The interruptible runtime is built with `WithCloseOnContextDone`, which makes the engine several times slower. Each mode builds one runtime and one compiled module on first use and keeps them for the life of the process, which is the compile cache. A process that uses one mode builds only that one. The two modes share the engine slot.

Measured timings, 2026-12-18 (23:39 local time) on the development machine (16 cores, one run each, milliseconds, S4-T09 timings file):

| Step | NoInterrupt | Interruptible |
| --- | --- | --- |
| First compile | 1132 | 914 |
| Instantiate | 2 | 7 |
| Load needle3 | 165 | 335 |
| Init (needle3) | 3928 | 23944 |
| Q1, first call | 1121 | 7844 |
| Q1, second call | 1205 | 7202 |
| Embed | 365 | 1730 |
| Load whistle | 93 | 199 |
| Load mirage | 147 | 480 |
| Transcribe en5 (3.9 s) | 1053 | 5293 |
| Describe, synthetic 256 × 256 picture | 3668 | 28767 |

For the same calls the interruptible mode took 4.7 to 7.8 times as long. The first call (init and Q1) took about 5 s in `NoInterrupt` and about 32 s in the interruptible mode. Wasm memory peaked at 3879 pages (242 MiB) with all three models and the describe call, below `MemoryPages` (8192 pages, 512 MiB).

Process memory costs more than wasm memory. In the wazero probe (S4-T03, measured with every core busy), one instance with all three models peaked near 0.9 GiB of working set, because wazero keeps linear memory in the Go heap and `memory.grow` copies it. After `Close` and a garbage collection the working set stayed near 840 MiB, and `debug.FreeOSMemory()` brought it back to about 23 MiB. `Provider.Close` calls `debug.FreeOSMemory()` once when the instance had a model loaded. Only `Close` calls it: the restart paths do not. When a provider drops an instance (a deadline, an abort), the closed instance's memory is left to the Go garbage collector. In the S4-T03 probe the working set fell from 905 to 302 MiB after a deadline kill, before the new instance was made, and `FreeOSMemory` was not needed for that.
**The engine slot.** One slot per process is shared by both modes. A provider takes it at its first call and keeps it until `Close`. A call that cannot take it within `SlotWait` (10 s) answers 93 `busy`, and that provider answers `busy` on every later call. Two agent runs that use models therefore never run their engine calls in parallel. A second run waits up to 10 s for the slot, which is released when the first run's provider is closed, and fails with `busy` if the first run still holds it.

**Restart rule.**

- A deadline or a cancel in the interruptible mode: wazero closes the module. The provider drops the instance and does not count an abort. The call answers `time limit`. The next call instantiates, reloads the models the provider had, and runs init again, so it costs about as much as the first call in the table above.
- An abort: an engine call throws (a C++ exception through import `a`) or traps. wazero then reports a plain error and leaves the module open with undefined state, so the provider closes it itself, counts the abort and makes a new instance. The models are reloaded from the store, and the running job fails with 93 `engine restarted`. A model that fails to reload is marked failed for this provider. A second abort during the reload fails the models that are not loaded yet.
- A Go panic outside an engine call (an engine call that panics is turned into an abort by `call`): `run` recovers it, drops the instance and answers 93 `engine failed: <panic value>`. It counts no abort and starts no restart at once; the next call makes a new instance and reloads the models. An error that is neither an interpreter error nor an engine call error answers 93 `engine failed` the same way.
- Three aborts in a row, with no finished call between, answer 93 `engine stopped after repeated failures`. The provider stays stopped until `Close`. A finished call resets the count.

**Input, output and reasons.**

- Refused before the engine, as 93 `bad input`: transcribe with no samples or more than 1,920,000 (120 s at 16 kHz); a language, keyword or options text over 4000 UTF-16 units or containing NUL; describe with a side outside 1 to 512, or with `len(rgb)` not equal to `w × h × 3`.
- The interpreter builds the describe options (`{}` or `{"sections":[...]}`). An empty options string is sent as `{}`.
- Output limits: 65,536 bytes for `complete` and 262,144 bytes for transcribe and describe. `complete` uses at most 256 tokens. Answers pass through `Canonical`, the form that the Node reference also compares, with the timing fields removed.
- `Reason(model)` answers `missing` (no store, or the model is not in it), `checksum` (the file failed the hash at load, which is kept for the provider, or the store itself reports a checksum failure), `failed` (a load failed or the model failed earlier), or `no engine` (unsupported platform, engine bytes refused, or a closed provider). Go never gives `declined` or `offline`; those are browser reasons.
- The model file is copied into engine memory while it is hashed. A file that does not match its pin is never loaded.

`TestReferenceModels` in `internal/wasbas/cactus` compares the Go answers with the Node reference. It needs the model folder in `WASBAS_AI_MODELS` and skips without it.

### Time budget for model calls

- Each call may take 150 s (`aiCallLimit`). A run has 300 s of model time in total (`aiRunBudget`, the default of `Options.AIBudget`; 0 means 300 s). The service caps `AIBudget` at the same 300 s (`maxAIBudget`).
- A call runs under the context `min(150 s, budget left)`. Its duration is added to the run's spent time and to its deadline (`it.deadline`), so model time does not count against the program's own `Timeout`. The deadline moves by exactly the time the call took.
- Each AI row counts as one step more than its call instruction, so a loop of them stays inside the step limit.
- A spent budget ends the job as state 3 with reason `time limit` (error 93), without calling the provider. A call that reaches its own 150 s limit while the run is alive also reports `time limit`. A cancelled run keeps the provider's own error.
- In `NoInterrupt` mode the limit cannot stop a running engine call. The provider looks at the context before each engine call only, so a provider call that overruns during its last engine call returns its answer, and one that overruns earlier answers `time limit` at its next engine call. The time is charged to the run budget in both cases, and once the budget is spent the next job answers as above without calling the provider. In the interruptible mode the context ends the running call: the instance is closed and the call answers `time limit`.
- Thread instances other than main get no provider. An AI call in a thread raises error 73 `Advanced feature unavailable` before it reaches a provider. The interpreter refuses the `wb_ai`, `wb_mic` and `wb_cam` imports in a thread instance (`refusedInThread` in `interp/par.go`, checked in `interp/hostcall.go`), and the browser thread host stubs every import that its worker does not have (`createWorkerHost` in `ui/js/wasbas/runtime/par.js`). The readiness calls, such as `AiReady`, belong to `wb_ai` and are refused too. When the baton passes from one thread to another, the receiving instance takes the deadline of the main instance (`live[0]`), which alone moves it, together with the step and heap counters.
- The agent tool sets the run's context to its own timeout, plus the run slack, plus 300 s, when a provider is set.

### Who gets a provider

The interpreter has no models of its own. A provider reaches a run from one of two callers.

- **The agent's `wasbas` tool** (`wasbasAI` in `internal/tools/wasbas.go`). A provider is made when the platform supports the engine, the engine embedded in the binary passes `CheckEngine`, the data directory is set, and the store `<DataDir>/wasbas-models` holds at least one ready model. The provider then answers per model, and the models that are not ready stay unavailable. The tool uses the interruptible mode and closes the provider when the run ends, also after a panic or a cancel. The interpreter never downloads: the store gets a fetch function that refuses. There is no configuration switch. Tool runs share the two run slots of the service (`runSlots`) with every WasBas run.
- **`wasbas-dev run --models DIR`** (`cmd/wasbas-dev/build.go`). The provider uses `NoInterrupt`, because the developer's own process ends with Ctrl+C. `--engine FILE` must pass `CheckEngine`. `--ai-budget-ms N` is the model time of the run (0 means 300000; a negative value is refused). Models come from `DIR` only, and nothing is downloaded. The command also loads `assets/` beside the program, so `LoadSound` and `LoadImage` work from the command line. An asset is read only if it is a regular file of at most 64 MiB, with no symbolic link or junction anywhere in its path, and not a reserved Windows device name such as `CON` or `NUL` (with or without an extension); any other asset is refused as if the file did not exist: `LoadSound` and `LoadImage` raise runtime error 53 and the path joins the missing assets. This rule applies to every `wasbas-dev run`.

Without a provider a model job ends in state 4 with error 92 and reason `missing`.

Program output reaches the agent only as the program's own output: stdout, the screen and error text. AI rows never enter the command log. When a model returned text during the run (a completion, a transcript or a picture description; an embedding does not count), the `wasbas` tool wraps the whole tool result as external data (`security.IsolateExternalData` in `wasbasFitIsolated`, `internal/tools/wasbas.go`), and `dispatchWasBas` in `internal/agent/wasbas_tool.go` counts the session as having had external contact (`noteExternalContact`). A run in which no model answered is not changed. A run that a remote A2A peer starts gets no provider (`NoAI`), so its AI calls answer `missing`.

### Speech output (wb_tts)

The speech import `wb_tts` speaks with the Phonon model on the device. It is separate from `wb_ai`: it has its own
engine slot, its own budget and no provider shared with the models of the Cactus store. The import makes speech
only. It does not recognize speech.

| Row | Function | Parameters and results | Meaning |
| --- | --- | --- | --- |
| 351 | `Narrate` | text, voice, language; no result | Queues a line and returns at once |
| 352 | `Narrating` | none; Boolean | True while a line is queued or heard |
| 353 | `NarrationLevel` | none; Double, 0 to 1 | Level of the narration heard now |
| 354 | `StopNarrating` | none; no result | Stops the narration now and clears the queue |
| 355 | `SpeechSound` | text, voice, language; Integer handle | Makes a sound from the whole text and waits until it is ready |
| 356 | `NarratorWait` | none; Boolean | Waits until the model and its voices are loaded; False when speech is not available |
| 357 | `NarratorReady` | none; Boolean | True when the model and its voices are loaded |
| 358 | `NarratorProgress` | none; Double, 0 to 1 | Loading progress of the model |
| 359 | `NarratorVoices` | none; Integer | Number of voices this run can use |
| 360 | `NarratorVoice` | index; String | Name of the voice at a zero-based index, or an empty string |
| 361 | `NarratorLanguage` | index; String | Language code of the voice at a zero-based index, or an empty string |

Voice is a name (matched without regard to case), a language code (the first voice of that language), or an empty
string (the first voice). Language is `""` (the language of the voice), `en`, `fr`, `de`, `es` or `pt`.

**Limits.**

| Item | Limit | Error |
| --- | --- | --- |
| Text of a line or of a sound | 1 to 2000 UTF-16 units | 5 |
| Language | `""`, `en`, `fr`, `de`, `es` or `pt` | 5 |
| Sound from `SpeechSound` | at most 120 s | 5 |
| Waiting lines in the browser queue | 16 | 7 |
| Model not available, or no voice list | none | 95 |
| Voice that fits no voice in the list | none | 96 |
| Go synthesis per run | 150 s (`SpeechBudget`); after it `SpeechSound` raises 95 | 95 |
| Failures in a run | three aborts take speech down for the run | 95 |

The seventeenth waiting line raises error 7 (`QUEUE_MAX` in `ui/js/wasbas/runtime/tts.js`). This is deliberate: error 7
is reused for a full narration queue, as `wb_ai` reuses it for 64 live jobs (`docs/superpowers/specs/2026-12-20-wasbas-speech-design.md`,
section 3). The handbook's Out of memory entry lists this case.

The checks of `Narrate` and `SpeechSound` run in this order: text and language (error 5), then the model (95), then the
voice (96). Thread instances get no speech: `wb_tts` is in `refusedInThread` (`interp/par.go`), which raises error 73,
and the server actions refuse it with the message that speech output is not available in server actions
(`internal/wbapp/actions.go`). The WB4103 check in the QB compatibility pass (`internal/wasbas/sema/calls.go`) uses
`builtins.IsSpeech`.

**Browser.** `Narrate` returns at once and queues the line. When `NarratorWait()` is False, `Narrate` and `SpeechSound`
raise 95 at once, as in the Go interpreter. Only a line queued while the model is still loading is dropped without an
error, if that load then fails or the voice is not in the list; calls after that raise 95 (or 96 for a voice).
`SpeechSound` waits in the runtime until the sound is ready. The worker engine runs in the browser runtime
(`ui/js/wasbas/runtime/tts.js`, `workerEngine`). It runs as two workers when the module imports `wb_tts`, and it
falls back to no engine when a page has no worker or Blob support.

**Go.** `Narrate` checks its arguments and makes no audio, so `Narrating` stays False and `NarrationLevel` stays 0.
`SpeechSound` synthesizes the text with the provider in `internal/wasbas/speech` and returns a sound that is backed
by PCM samples. `NoAI` turns speech off too, as it turns off the models.

**Speech files in the IDE.** `ui/js/desktop/apps/wasbas/wasbas-speech.js` loads the files in this order: the voices
the program needs, the engine, then the model. It asks the server for the list at `GET /api/wasbas/speech` (state
`ready` or `missing`, with the installed voices), then for each file at `GET /api/wasbas/speech/file?name=<file>`
(model, tokenizer or configuration) or `GET /api/wasbas/speech/file?voice=<id>`. Each file is checked against its
size and SHA-256 before use. A checksum mismatch gives reason `checksum`, a 404 gives `missing`, and other failures
give `failed`. The files are cached in CacheStorage under `wasbas-speech-v1`, keyed by the hash. Every cache hit is
checked again. The routes need an administrator. The engine variant is `relaxed` when the browser validates the
Relaxed SIMD probe, `plain` when it supports SIMD, and `unsupported` otherwise.

**Engine and pins.** The engine is built from the crate `tools/wasbas-speech/` (gradium-ai/xn-ptts v0.10.2) with
`npm run build:wasbas-speech`. The two WebAssembly files `wasbas-speech.wasm` (3,998,643 bytes) and
`wasbas-speech-relaxed.wasm` (4,019,373 bytes) are pinned in `internal/wasbas/speech/catalog.go`. The pins are
mirrored in `scripts/build-wasbas-vendor.mjs`, and `mirror_test.go` compares them. The Go provider runs only on amd64
and arm64, and the engine reads the model weights from the files as the load proceeds (`ReadAt`).

**Rules a change must keep.**

- The speech slot is separate from the Cactus slot, and a speech call waits at most 10 s for a free slot. A busy slot answers 95.
- An engine keeps up to six prompted voices. A seventh voice reloads the engine (`MaxVoices`).
- The model is checked before the first call. A failed check gives 95 with the reason `model not available`.
- The model is shared with the native Phonon runtime (see `phonon.md`). WasBas reads the same files and downloads nothing.

**Who gets a speech provider.** The agent tool's `wasbas` tool gets a provider when the platform supports the engine,
the embedded engine passes `CheckEngine`, the Phonon model is ready, and at least one voice is installed. Downloaded voices
come from `<DataDir>/phonon/voices`. The run context adds the 150 s speech budget. `wasbas-dev run --speech DIR` gives the
same provider from a folder that holds `model/` and `voices/`; `--speech-engine FILE` selects the engine (default
`ui/js/vendor/wasbas/wasbas-speech.wasm`, which must pass `CheckEngine`). The command needs an amd64 or arm64 platform, the
model, and at least one installed voice in `voices/`.

**Exports.** Standalone HTML and Native embed the model, the chosen voices and both engine variants (`data.speech` with
mode `embed`). The export dialog estimates the size: for a program with no other assets and the ten bundled voices, the
estimate is about 112 MiB for both, and the dialog shows it as "112 MB". A measured single HTML export with the ten bundled voices is 114,472,722 bytes (109.2 MiB); the same program without speech is 326,865 bytes. The native export refuses a set that would pass
its 128 MiB limit. A backend package stores the model files and the voices as `speech/<name>` archive entries (a voice as
`speech/voices/<id>.safetensors`), up to 32 voices (`MaxSpeechVoices`), and the server serves them at
`GET /wb/speech/<name>` with the SHA-256 as ETag and `no-store`. The server package must stay within 232 MiB. The loader
refuses an archive entry whose name it does not know (`LoadPackage` in `internal/wbapp/package.go`), so a backend export
with speech needs a `wasbas-server` runtime that knows the `speech/` entries. An installed app does not get speech files;
it reads them from the admin-only route `/api/wasbas/speech`. An export is blocked while the model is missing on the
server.

**Licences.** Phonon is by Gradium under CC BY-NC 4.0, for non-commercial use only. The model is unmodified. The voices are
Apache-2.0. An exported program with speech shows the credit line `Speech: Phonon by Gradium · CC BY-NC 4.0 · non-commercial
use only` and a Licences button (`data.licenses`).

### Feature probes

`scripts/wasbas/feature-probes.json` holds one minimal module per feature. Two tools run it:
- `node scripts/wasbas/feature-probe.mjs` validates them in Node (`--json`, `--markdown`, `--require`, `--forbid`, `--check-html`, `--check-doc FILE`, `--chrome EXE`);
- `scripts/wasbas/feature-probe.html` runs the same list in any browser from `file://`.

The baseline needs every probe up to `typed_funcref`. The browser requests optional `simd128` code only after validating a vector instruction. `exnref`, `legacy_eh` and `tail_call` remain unused.

| Engine | mvp | multi_value | bulk_memory | sign_ext | nontrapping_f2i | gc_struct | gc_array_new_data | gc_cast | typed_funcref | exnref | legacy_eh | simd128 | tail_call |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Node 24.11.1 (V8 13.6, development machine) | yes | yes | yes | yes | yes | yes | yes | yes | yes | no (only with `--experimental-wasm-exnref`) | yes | yes | yes |
| Node 22 (V8 12.4, CI; expected) | yes | yes | yes | yes | yes | yes | yes | yes | yes | no | yes | yes | yes |
| Chrome 158.0.0.0 | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes | yes |

- Node 24.11.1, measured 2026-12-05 by the coordinator and by `feature-probe.mjs`:
  - WasmGC structs validate without flags;
  - `try_table` (exnref) is rejected unless `--experimental-wasm-exnref` is given;
  - legacy `try` is accepted without flags.
  - `node scripts/wasbas/feature-probe.mjs --check-doc documentation/wasbas.md` keeps this row honest on any Node 24.
- Node 22 is the CI version (`.github/workflows/security-gates.yml`). Its row is the expectation from V8 12.4 defaults: WasmGC and tail calls are on by default, exnref is not. Every CI run of `npm run test:wasbas` prints the actual result as the line `wasbas: node v22.… probes yes: …; no: …`.
- Firefox and Safari: not tested here. Per upstream documentation (checked 2026-12-05), WasmGC is supported since Firefox 120 and Safari 18.2. To record a row, open `scripts/wasbas/feature-probe.html` in the browser and copy its Markdown row into the table.
- P1 emits no exception-handling instructions, so the harness passes no V8 flags.

### wazero

Checked 2026-12-05, **per upstream documentation, not tested here**:
- wazero (`github.com/tetratelabs/wazero`) implements the WebAssembly Core specification 1.0 and 2.0.
- The garbage-collection proposal (WasmGC) is not in its list of supported features, so wazero cannot load WasBas modules.
- The Go side imports wazero only in `internal/wasbas/cactus` (`engine.go`, `imports.go` and `provider.go`), which runs the pinned Cactus engine for the AI calls. No other file under `internal/wasbas/` imports it. The repository depends on `github.com/tetratelabs/wazero` (`go.mod`), which `internal/forma/wasm.go` also uses. WasBas programs run in the Go interpreter `internal/wasbas/interp`, and the engine runs only for their AI calls.

### Interpreter throughput

The target from the design spec is at least 30M IR ops/s. Measured 2026-12-05 on the development machine (Go 1.27.4): 185.3M IR ops/s (BenchmarkInterpLoop, 11th Gen Intel(R) Core(TM) i7-11700B @ 3.20GHz). Re-measure with `go test ./internal/wasbas/interp/ -run '^$' -bench '^BenchmarkInterpLoop$' -benchtime 2s -count 1` (Part B, B14).

## Performance

### Optimized builds

Choose **Release** in the IDE. Before sending `POST /api/wasbas/build` the IDE validates a small WebAssembly module with `i32x4.splat`. It sends `"simd": true` only on success. Requests without that capability use scalar code. The CLI enables SIMD by default in Release. For a portable scalar build use `wasbas-dev build --profile release --passes default,-simd -o app.wasm main.bas`.

The compiler recognizes ascending unit-step loops over a fresh backing array when it can prove the entire interval is valid. Matching fills and same-index copies become `array.fill` and `array.copy`. Adjacent arithmetic updates to the same range can share a traversal. For repeated independent updates such as `a(i) = a(i) * factor + bias`, Release keeps multiple elements in registers across repetitions. It preserves the order of arithmetic within each element. It uses four Integer or Single lanes or two Double lanes for sufficiently large loops and handles leftover elements with scalar instructions. The GC arrays stay in place. A loop with carried data dependencies, unresolved checks, calls or resumable execution retains the ordinary path. Use `--passes default,-arrayloops` to compare.

The range pass turns division and remainder by positive powers of two into shifts and masks for proven nonnegative dividends. Signed division still rounds toward zero. Overflow checks remain separate. The emitter places single-use numeric constants at their use sites, keeps eligible intermediate values on the operand stack and combines adjacent `local.set` and `local.get` at instruction boundaries. Short immutable string literals in loops are cached lazily per activation, up to 32 entries of at most 256 UTF-16 units. `InStr` has a direct search for a single UTF-16 unit.

### Release array and arithmetic optimizations

- A loop like `For i = 1 To n` can use an array allocated with `Dim a(n)` even when the caller provides `n`. The compiler requires the same upper bound for every participating zero-based allocation and a successful dimension check. Programs with catchable errors retain the ordinary dynamic loop. A zero-trip loop leaves its counter at the starting value.
- Repeating `a(i) = a(i) * b(i) + c(i)` can keep all three elements in registers. Each input must use a separate backing store from the destination and remain read-only during the loop. The compiler preserves subtraction order and rounds each Single operation separately. A repeated invariant fill or copy needs only one traversal. Compare with `--passes default,-arrayloops` and `--passes default,-simd`.
- For a private Integer buffer of at least 1,024 elements, the range pass checks initialization and every write. If all values fit, the compiler uses signed or unsigned 8- or 16-bit storage and extends reads back to Integer. An escaping reference, unknown write range or direct copy to another array keeps the original width. Compare with `--passes default,-packed`.
- For Integer division and `Mod` with a constant divisor whose absolute value is greater than one and not a power of two, Release uses a widened multiply, shift and sign correction. The quotient rounds toward zero and the remainder keeps the dividend's sign. Division by zero and checked overflow still use their original error paths. Compare with `--passes default,-peephole`.

Run `node scripts/wasbas/bench-release.mjs` to compare each optimization with its disabled variant. The script checks every result against an independent JavaScript implementation and times only the Wasm entry point. It reports module bytes and median milliseconds across 15 interleaved runs after five warm-ups. The toggles disable whole groups of optimizations. Results depend on the engine, machine and workload.

For a direct comparison, run `node scripts/wasbas/bench-release.mjs --baseline /path/to/previous/wasbas-dev`. Both compilers build the same four inputs with `--profile release --passes default`. The table compares commit `67c1d6ec9` with these optimizations on an i7-11700B running Node 24.11.1 (V8 13.6). Each median covers 21 interleaved calls after five warm-ups per build. Compilation and instantiation are excluded. The array tests repeat a multiply and add 1,024 times over 32,770 Single elements. The dynamic case also runs a second call with 500 elements.

| Workload | Previous ms | Optimized ms | Speedup | Wasm bytes, previous → optimized |
| --- | ---: | ---: | ---: | ---: |
| Prime sieve | 91.467 | 61.277 | 1.49× | 1,363 → 1,366 |
| Signed division and remainder | 52.703 | 41.969 | 1.26× | 1,383 → 1,419 |
| Fixed array bounds | 49.265 | 5.943 | 8.29× | 1,302 → 2,324 |
| Dynamic array bounds | 56.650 | 6.313 | 8.97× | 1,375 → 2,415 |

The larger modules include unrolled vector code and scalar tails. The speedups apply to these loops on this engine.

### PULSE 128 and live audio

Open example 31, **PULSE 128** (`internal/wasbas/examples/pulse`), choose Release and click in the picture for sound. The preview includes two 11.57-second mono loops (`internal/wasbas/examples/pulse/assets/nova.wav` and `halo.wav`, 510,344 bytes each at 22,050 Hz) cut from *Galactic Temple* by yd (CC0, `ui/3d/minigolf/audio/music/moon.ogg`, 96 seconds; provenance in `ui/3d/minigolf/audio/manifest.json`). Drag to orbit, use 1–4 to change scenes, Space for a radial impulse, H to toggle instruments and M for music.

The browser starts with 32 banks and 128 light strands. If the measured frame rate stays below 60 FPS, the demo first reduces supersampling down to one bank, then draws fewer strands. It keeps the current detail at 60 FPS or above. If drawing finishes early and fewer strands bring no speedup, the demo preserves detail on slower displays. Press T to cycle through fixed 1× and 8× loads (64 strands each) and restart automatic adjustment. The HUD shows the active mode and strand count.

The field uses 8,192 independent `Single` trajectories of `x = x * x - c`, each iterated 128 times per bank. Squaring reuses the current value in each lane. The field changes the position and light of every filament. `SIMDActive()` reads an optional immutable `wb_simd` marker emitted only when the module requests this query and the backend actually generates vector code. It reports module contents. The display averages the time from seeding through accumulation, including all banks. Frame rate and throughput include rendering and frame waits.

For a CPU-only comparison run `node scripts/wasbas/bench-pulse.mjs`. It compiles the same `engine.bas` at Release with and without SIMD. A typed-array JavaScript implementation rounds the product to single precision before subtraction. Each sample computes 16 fields and sums all outputs. The script checks the marker and checksum, warms each variant four times and reports the median of 11 interleaved runs. Measurements exclude compilation, instantiation, audio and graphics. They apply to this kernel and engine.

Host rows 194–197 add `wb_snd.loop_sound`, `wb_snd.sound_level`, `wb_snd.mic_level` and `wb_gfx.simd_active`. Loops share the existing voice pool and stop on program exit. Both meters provide RMS and peak FFT bins in three bands split at 250 Hz and 2500 Hz. They use 1,024 samples and a smoothed −78 to −12 dB scale for the frequency bands. The desktop requests microphone access only after a trusted toolbar click. The sandbox receives four quantized values per update through `wb:levels` with the current run ID. A null payload clears the readings. Neither the microphone stream nor individual samples leave the desktop. Programs can store the levels they receive. Headless runs return 0 for output and −1 for the microphone.

### Optional profile-guided specialization

Run a representative workload locally and use its profile on an unchanged project.

```sh
wasbas-dev run --level 0 --pgo-out calls.json main.bas
wasbas-dev build --profile release --pgo calls.json -o app.wasm main.bas
```

The first command records user function entry counts with a version and source digest. It does not record inputs, arguments, output or source text. The second requires Release with `inline` enabled. Changing the source or entry invalidates the profile. A normal build never records or loads a profile automatically.

A function is hot when it has at least 32 entries and at least 5% of the busiest function's count. The first inline round grants eligible leaf functions extra budget. After constant propagation and range analysis, the compiler revisits surviving calls. It can remove a parameter when all direct callers pass the same numeric literal. It compares floating-point bits so positive and negative zero stay distinct. With `range` enabled it can also pass an Integer directly when every caller converts it exactly to Single or Double and the callee uses the value only to convert it back to Integer. For Single the full proven interval must fit within ±16,777,216. Unseen branches are included in both proofs.

The second round skips catchable programs, recursive callees and exported entry points. Both rounds share the 2,000-value growth limit per caller. The second round limits duplication of each leaf across the module because a function count does not identify which call sites are hot.

#### Profiling interactive programs

For games and other frame loops, pass a local scenario in the gallery's `expect.json` format. For example, from the repository root with `wasbas-dev` on PATH, run the following commands.

```sh
wasbas-dev run --level 0 --pgo-out calls.json --pgo-scenario internal/wasbas/examples/qb-plasma/expect.json --max-steps 800000000 --timeout-ms 60000 internal/wasbas/examples/qb-plasma
wasbas-dev build --profile release --pgo calls.json -o plasma.wasm internal/wasbas/examples/qb-plasma
```

The optional fields are `stdin` (array of lines), `keys` (InKey queue), `frames` (0–6,000) and `key_events` (objects with `frame`, `key` and `hold`). Key events require a positive frame limit. A scenario supplies its own inputs and cannot be combined with `--stdin` or `--keys`. The interpreter takes its execution limits from the CLI. The gallery's `max_steps` field belongs to its optimized L1 tests.

Without a positive frame limit, profiling requires a normal completion. With a limit, the next Flip after the requested frames ends the sample successfully with `frame_limit`. Early termination, runtime errors, step limits and timeouts do not publish partial profiles.

#### Comparing the gallery

Run `node scripts/wasbas/bench-pgo.mjs` to profile all demos, or append demo IDs such as `qb-plasma qb-tunnel`. Supply `--baseline /path/to/previous/wasbas-dev` to compare both compilers with and without the same call profiles. The script prints timings to stderr and writes JSON to stdout. Each group of labels sharing a byte-identical module gets one set of samples.

The harness checks the gallery outputs, screens and graphics command logs before timing. Each fresh instance runs the same inputs and frame script. After seven warm-ups it interleaves 31 samples per distinct module by default. `--runs` accepts an odd number of at least three. Timings cover Wasm execution, host calls and resumes. They exclude profiling, builds, instantiation, command recording and browser rendering. Check actual device frame rates separately.

### Code generation round 2 (2026-12-19)

This round changes the base commit 9d90e8d96:

- **Promotion after inlining.** `inline` removes the functions that no entry point reaches, and `promote` runs again after it. A module variable that only inlined Subs used becomes a local value, so `s = s + x` on it uses the string builder.
- **`strchar`** (Release and IDE-Run). `Mid$(s, k, 1)` is read as a code unit, without a string, when its result is only compared with a one-character constant (or with another such value) or passed to `Len`. `Asc(Mid$(…))` was already a code-unit read in `strbuild`.
- **String equality.** `=`, `<>`, `Select Case` and Map keys call `rt_str_eq`. It tests the reference first, then the length, then the units. Ordering comparisons keep `rt_str_cmp`.
- **Range facts.** `range` reads `Not`, negated integers and the conditions of `If` and `Do While`. In a program without `Try` or `On Error`, a successful `Dim a(n - 1)` gives its exact length, which bounds the loop index.
- **Array headers.** Header loads of arrays (globals, fields and elements) are hoisted out of loops. Those of array parameters are hoisted only in Release: in IDE-Run the loaded values stay live across the fuel check of short loops, and heapsort measured up to 8% slower.
- **`Select Case`.** An Integer `Select Case` with at least four distinct constant values, a span of at most 1024 and at least half of the span in use becomes a jump table (`br_table`). Other items keep the compare chain.
- **Powers and overflow checks.** `x ^ 2`, `x ^ 3` and `x ^ 4` with a constant exponent are multiplications in lowering, in the order that `rt_pow` uses, so the result is bit-identical. A constant addend or subtrahend needs one compare for its overflow check. A 64-bit multiplication whose operands both fit in 32 bits skips the division test.
- **Math.** Sin, Cos, Tan, Atn, Exp and Log are imported as the JavaScript `Math` functions (`math_sin` to `math_log`, `runtime/core.js`) without wrappers.
- **Recursion.** Release runs `selfinline` (see Passes). A small, loop-free recursive function that may suspend is split into a hot function and a resume function that holds the rewind code. Calls that do not suspend run the smaller hot function. Debug and IDE-Run give a recursive function an entry fuel check, which makes it suspendable, so the split applies there. In Release only a function that really suspends is split.

Times are in ms, old build → new build, on Node v24.11.1 and an 11th Gen Intel i7-11700B. Each value is the best of 21 interleaved runs. The math row is the best of 3 alternating runs of 5, because its gain comes from the runtime and not from the module.

| Kernel | Release | IDE-Run |
|---|---|---|
| Text scan with `Mid$` (strscan) | 22.3 → 9.0 | 26.9 → 9.8 |
| Compare `Mid$` with a variable (v_midvar) | 73.8 → 11.6 | 111.4 → 13.2 |
| Build a module string in a Sub (strbuildmod) | 7.1 → 0.2 | 7.8 → 0.2 |
| Sin and Cos (math) | 26.6 → 14.4 | 27.5 → 15.2 |
| `x ^ 2` (pow) | 11.1 → 7.8 | 17.2 → 7.6 |
| Select Case with 16 cases (select) | 28.3 → 20.3 | 34.2 → 25.4 |
| Long multiplication with overflow check (lmul) | 32.1 → 27.4 | 33.7 → 27.1 |
| Long addition with overflow check (addc) | 76.4 → 67.1 | 79.8 → 69.6 |
| fib | 28.1 → 19.5 | 175.6 → 48.6 |
| tak | 31.7 → 19.1 | 174.3 → 56.9 |
| hanoi | 33.5 → 33.5 | 194.1 → 63.4 |
| Game of Life (life) | 27.4 → 22.0 | 22.5 → 21.0 |

The seven kernels of `npm run bench:wasbas` are unchanged within noise. `mandelbrot`, `sieve`, `sievefn` and `strings` compile to identical bytes. `hello.bas` stays at 724 B in Release. The compile times of this round are 43.8 ms for `Check` and 346.9 ms for the Release build of the 10,000-line program; the Compile time section below keeps the 2026-12-11 values.

Tried and not kept, because nothing measurable was gained: algebraic identities in `constfold`, a 32-bit `Str$`, self-inlining in IDE-Run, a fuel counter without a cached local, and a bounds check written so that V8 can merge it with its own. The companion builder for module strings was not built (risk).

### Historical baseline

WasBas measures execution in Node and compilation, service and HTTP costs in Go. Timing and ratios are informational. The historical measurements below show the state after P5. P5a added the optimizer passes `promote`, `sccp`, `gvn`, `licm`, `range`, `strbuild`, `inline` and `unroll`, the fuel counter in a local and fuel-check thinning. P5b added the pass `sra`, packed arrays (`packed`), resumable loops that stay reducible (`resumeloops`), two wasm peepholes (`peephole`), the `Mid$` fusions of `strbuild` and the WebGL2 graphics device. `wasbas-dev passes` lists every pass and toggle.

### Benchmarks

Run these commands from the repository root with the same Go version and CPU settings for each comparison.

```sh
go test -p 1 -run '^$' -bench '^(BenchmarkCheck10k|BenchmarkBuildIDE10k|BenchmarkBuildRelease10k|BenchmarkCompilerStages|BenchmarkWasBasService|BenchmarkWasBasBuildHTTP)$' -benchmem -benchtime=5x -count=3 ./internal/wasbas/compiler ./internal/wasbas/service ./internal/server
go test -run '^$' -bench '^BenchmarkCompilerAdmission$' -benchmem -benchtime=2s '-cpu=1,4,8' ./internal/wasbas/compiler
```

The stage benchmark checks Wasm and debug maps against the compiler for gen10k and PULSE. It reports milliseconds per stage within a single pipeline. Admission measures a guarded call with an empty callback. Its separate queue test reports mean wait time with at least two workers per slot and a single scheduler yield per holder. The service benchmark separates PULSE builds from JSON encoding. The in-process HTTP benchmark compares a new IDE build with an unchanged restart and checks identical response bytes. It excludes transport and browser startup.

`npm run bench:wasbas -- --go` runs `scripts/wasbas/bench.mjs`:
- It builds every program in `internal/wasbas/testdata/bench` with `wasbas-dev build` in the Release, IDE-Run and Debug profiles.
- It runs each build in Node through `scripts/wasbas/node-host.mjs`, with a fuel refill of 1,000,000 for IDE-Run and Debug. Each time is the best of 5 runs after one warm-up.
- It times the JS reference of each kernel (`scripts/wasbas/bench/`, idiomatic hand-written JS) the same way in the same process. Every run must stop normally and print the checksum of the JS reference; otherwise the script exits 1.
- Other options: `--kernel NAME[,NAME…]`, `--runs N`, `--passes LIST`, `--json FILE` and `--fill FILE`. A run with `--passes default,-NAME` shows what one pass is worth.

Release / JS below 1.00x means that the Release build is faster than the JS reference. IDE-Run vs Release is the extra time of the IDE-Run build (fuel checks and resumable code) over the Release build. Debug / Release compares the Debug build, which runs no optimizer.

| Kernel | JS ms | Release ms | Release / JS | IDE-Run ms | IDE-Run vs Release | Debug / Release | Release size (B) |
|---|---|---|---|---|---|---|---|
| `nbody` | 43.8 | 39.8 | 0.91x | 39.6 | -1% | 4.11x | 5,265 |
| `mandelbrot` | 77.8 | 83.9 | 1.08x | 78.7 | -6% | 0.95x | 1,768 |
| `spectralnorm` | 113.1 | 77.9 | 0.69x | 83.0 | +6% | 1.34x | 2,561 |
| `fannkuch` | 94.2 | 74.8 | 0.79x | 104.3 | +40% | 2.29x | 2,574 |
| `sieve` | 59.3 | 50.3 | 0.85x | 68.7 | +37% | 2.35x | 1,620 |
| `sievefn` | 61.6 | 54.1 | 0.88x | 66.7 | +23% | 1.63x | 1,594 |
| `strings` | 4.2 | 13.8 | 3.28x | 14.9 | +9% | 23.75x | 3,190 |

What the kernels exercise:
- `nbody`: five bodies in a module-level array of a `TYPE Body`, used in Subs; Double arithmetic.
- `mandelbrot`: escape counts in a Function with Double locals.
- `spectralnorm`: Double arrays passed to Subs, with one call per matrix element.
- `fannkuch`: integer arrays, permutations and prefix flips.
- `sieve`: the sieve of Eratosthenes as module-level code, outside any Sub or Function.
- `sievefn`: the same sieve with its array and all its variables local to one Function. Release may inline the only call into the main program; the variables stay locals either way.
- `strings`: an `s = s + Mid$(…) + " "` loop in a Function, then `InStr`, `Asc(Mid$(s, k, 1))` and `Len` work.

Three more programs:
- Hello world (`hello.bas`, size only): Release 724 B, IDE-Run 991 B.
- Sprites (`sprites.bas`): each frame draws every sprite with `DrawSprite` and ends with `Flip`. Release 0.27 ms, IDE-Run 0.27 ms per frame. Node runs it headless, so no pixels are drawn; the time covers the program and the runtime's checks, not drawing. Its JS reference only gives the checksum and is not timed. Row k of § Targets is the browser run with the WebGL2 device.
- Suspend and resume at call depth 5 (`suspend5.bas`, `Sleep 0` 20,000 times): IDE-Run 0.1 µs, Release 0.1 µs per suspend and resume. The value is the time of the whole run divided by its yields, so it includes the loop and the Node host.

Machine: Node v24.11.1, 11th Gen Intel(R) Core(TM) i7-11700B @ 3.20GHz, 2026-12-11, commit 09a05196b.

### Targets (spec §17)

Rows a to h are the targets the P5 plan took from spec §17, and rows i to k complete the spec §17 list. A target is met when the value printed here is within it. A miss names the dominant cost seen in the level 2 IR (`wasbas-dev ir --level 2`), in a CPU profile or, for row k, in the browser's performance profile. The interpreter target (at least 30M IR ops/s) is in § Interpreter throughput; the export size targets come with the export in P9.

| # | Target | Measured | Met | Cause |
|---|---|---|---|---|
| a | `sieve` (module-level code): Release ≤ 1.10× JS | 0.85x | met | - |
| b | `mandelbrot` and `sievefn` (the sieve inside a Function): Release ≤ 1.05× JS | `mandelbrot` 1.08x, `sievefn` 0.88x | missed | mandelbrot misses; its Release inner loop has no check, call, global or fuel op left, and besides the arithmetic only the escape test remains, computed as a flag in the loop body and branched on again in a join block. |
| c | `strings`: Release ≤ 3× JS | 3.28x | missed | The Release IR of Build calls a separate rt_sb_add for the separator on every word, besides rt_sb_add_slice for the word itself, and Score runs its InStr scans through rt_str_instr_at and rt_str_instr3 and its Asc loop through rt_str_code_at, which read each character with a separate data.get. |
| d | IDE-Run vs Release ≤ +25% on `nbody`, `mandelbrot`, `spectralnorm`, `fannkuch` and `sieve` | `nbody` -1%, `mandelbrot` -6%, `spectralnorm` +6%, `fannkuch` +40%, `sieve` +37% | missed | fannkuch and sieve miss because every step of their IDE-Run hot loops still pays a fuel.dec and a branch to the wb.slice slow path, which the Release loops do not have; the frame.save of the resume state runs only on that cold path. |
| d (goal) | The same five kernels ≤ +10% (the spec §17 goal) | as in row d | missed | As in row d. |
| e | Debug ≤ 10× Release on all seven kernels | `nbody` 4.11x, `mandelbrot` 0.95x, `spectralnorm` 1.34x, `fannkuch` 2.29x, `sieve` 2.35x, `sievefn` 1.63x, `strings` 23.75x | waived | Debug runs no optimizer, so it keeps every check, the module variables in globals and the copying concatenation in the strings loop. Debug may stay slower than Release on every kernel (decided 2026-12-11), so this row is reported, not judged. |
| f | Hello world: Release ≤ 4 KB (4,096 B) | 724 B | met | - |
| g | 10k-line program, Go benchmarks in process: Check ≤ 150 ms and Release build ≤ 1.5 s | Check 61.5 ms, Release build 389.9 ms | met | - |
| h | Suspend and resume at call depth 5 ≤ 20 µs | IDE-Run 0.1 µs, Release 0.1 µs | met | - |
| i | Numeric kernels: Release ≤ 1.00× JS (spec §17 lists `nbody`, `mandelbrot`, `spectralnorm`, `fannkuch` and `sieve`; `sievefn` is the sieve inside a Function) | `nbody` 0.91x, `mandelbrot` 1.08x, `spectralnorm` 0.69x, `fannkuch` 0.79x, `sieve` 0.85x, `sievefn` 0.88x | missed | mandelbrot misses; its Release inner loop has no check, call, global or fuel op left, and besides the arithmetic only the escape test remains, computed as a flag in the loop body and branched on again in a join block. |
| j | Integer-heavy kernels `fannkuch`, `sieve` and `sievefn`: Release ≤ 0.80× JS (the spec §17 goal) | `fannkuch` 0.79x, `sieve` 0.85x, `sievefn` 0.88x | missed | sieve and sievefn miss although their Release marking loop is down to a compare, a data.set and an add per mark and their outer scan to a data.get and a compare per number; no check, call or fuel op is left in the IR to remove, so what remains is the cost of the Wasm array accesses themselves. |
| k | 2D: 10,000 batched sprites at 60 fps with the WebGL2 device on a mid-range laptop | `sprites.bas`, Release, WebGL2: median 2.00 ms of work per frame over 300 frames, while frames came every 31.20 ms, the frame clock of the browser (Chromium 156 in the Claude desktop browser pane, Intel Arc B580); Canvas2D needs 32.50 ms of work per frame | open | The only browser with a hardware GPU here runs its frame clock below the target rate, so the rate itself could not be observed; the work per frame of the device fits well inside one target frame. |

### Compile time

`go test ./internal/wasbas/compiler -run '^$' -bench '^(BenchmarkCheck10k|BenchmarkBuildRelease10k)$' -benchtime 5x -count 1` is what `--go` runs. Both benchmarks compile a generated program of about 10,000 lines in the Go process, so process start is not included. The generator `gen10k` (`internal/wasbas/compiler/bench_test.go`) writes 500 functions with `For`, `If`, `Select Case` and string work, and 500 calls from the main program.
- `Check` (front end, diagnostics and symbol index): 61.5 ms.
- Release build (every stage, wasm validation included): 389.9 ms. The optimizer keeps this time down with ID-indexed IR tables, by not running a pass again on a function that it left unchanged, and by verifying only the functions that changed.

### Evaluations (P5b)

- **SIMD128.** The P5 timing table predates the Release vectorizer. Current builds select vectors during WebAssembly emission, so the scalar IR remains executable by the interpreter.
- **JS String Builtins.** Not used. A WasBas string is a WasmGC array of UTF-16 code units, not a JS string, so the `wasm:js-string` builtins could only replace the two copies a String argument makes at a host call (for example `Print`), and no kernel loops over host calls. Node 24 accepts the compile option `{builtins: ['js-string']}` of `new WebAssembly.Module` (probe of 2026-12-11); the runner and the Node host compile without options.
- **Packed arrays** (`packed`). Arrays of `Byte`, `SByte`, `Short`, `UShort` and `Boolean` store 8 or 16 bits per element and read them with `array.get_s` or `array.get_u`. The store checks of the element type are unchanged, so packing loses no value; `Integer` arrays such as the flags of the sieves keep 32 bits. The interpreter still counts 8 bytes per element against its memory limit, so a program stops at the same point as before.
- **Scalar replacement** (`sra`). A `TYPE` value that never leaves its function (it is not passed to a call, stored into another object, array or global, or returned) is not allocated: its fields become SSA values, with block parameters where paths meet. A value that escapes, and a nested `TYPE`, keep their allocation.
- **Resumable loops** (`resumeloops`, `peephole`). The IDE-Run overhead had two causes. A resume point inside a loop gave the loop a second entry from its state block, so codegen split the function into regions joined by the dispatch `br_table`; the restore now enters every loop through its header, so a reducible function stays reducible and a loop nest stays one region. The slow path of a back-edge fuel check called `wb.slice` inside the hot loop; it now runs from a wrapper block in front of the header. Constants are rebuilt after a resume point instead of being saved in the frame, and two peepholes drop self-copies on edges and a negation before a branch.
- **WebGL2 device.** The graphics canvas of the modern dialect draws with WebGL2 and falls back to Canvas2D when WebGL2 is not available. Sprites and images are batched per texture and blend mode, and alpha and camera do not split a batch. Edges of ellipses, lines, triangles and fractional rectangles may differ slightly from Canvas2D; the QB screen stays on Canvas2D.
- **String slices** (`strbuild`). In an `s = s + …` loop, an appended `Mid$` is copied straight into the builder (`rt_sb_add_slice`), and `Asc(Mid$(s, k, 1))` reads one code unit (`rt_str_code_at`), so neither allocates a string. Errors, their order and their lines are unchanged. Debug builds and catchable programs (`Try`, `On Error`) keep the separate calls, and the QB `ASC` keeps its own routine.

### Not measured yet

- **WebGL2 sprites.** Row k needs a run of the sprite harness in a Chrome that draws at 60 Hz with a hardware GPU on a mid-range laptop. The Claude desktop browser pane runs its frame clock at about 32 Hz, even for an empty loop. Node runs `sprites.bas` headless, without drawing.
- **Browsers.** The suite runs in Node only, while spec §17 states the kernel targets for Chrome.
- **Export sizes.** The single-HTML console export (spec target 60 KB) and the 2D game skeleton (200 KB without assets) come with the export in P9.
