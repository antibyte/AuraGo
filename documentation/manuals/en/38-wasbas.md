# Chapter 38: WasBas. Write BASIC, check it and share it as a browser app

WasBas is the BASIC IDE of AuraGo. You write programs in a QBasic-style language, the checker shows you
every error with file, line and column, and the compiler translates the program into WebAssembly that
runs in the browser. WasBas needs no Docker container, no provider and no account: the IDE is an app of
the Virtual Desktop and runs entirely in the browser. The translation happens in the browser too — there
it needs WebAssembly with garbage collection (WasmGC). Chrome supports that, Firefox since version 120
and Safari since 18.2 according to the current browser documentation; only Chrome was measured here.

WasBas is present by default, has no switch of its own in the configuration and asks for no extra
permission. Your programs live as projects in your workspace, under the folder `WasBas`. The compiler
runs as a Go service on your AuraGo installation, the translated program itself runs in the browser — it
never leaves your machine.

This chapter describes the IDE and its runtime. The language itself — commands, classes, error numbers —
lives in the **WasBas Handbook**, which ships as an app of its own and which you can open from the IDE
with F1 at any time. Every example in this chapter points there.

## Opening WasBas

Open **WasBas** from the start menu under **Development**. The IDE starts on a welcome screen: the
**Projects** list and, below it, the **Examples** sit on the left, the editor waits in the middle, the
runner with the program screen is on the right, and the panel with **Console**, **Problems** and
**Output** is at the bottom.

On the right of the toolbar you choose the view:

| View | What you see |
| --- | --- |
| **Code** | the editor only |
| **Design** | the form designer only |
| **Split** | editor and runner side by side; this is the default |
| **Preview** | the runner only |

In a narrow window (under 700 pixels) the split view drops out: the IDE then shows either the editor or
the runner, depending on whether a program is running. You can drag the dividers between the panes; a
double click on a divider resets it. Your browser remembers the sizes.

## The toolbar

Every button does exactly one thing. The shortcut is shown in the tooltip of the button.

| Button | What it does | Key |
| --- | --- | --- |
| **Commands and files** | opens the palette for commands, files, projects and examples | Ctrl+Shift+P |
| **Project sidebar** | folds the left list away and brings it back | — |
| **Run** | builds the project and starts the program | F5 |
| **Stop** | ends a running program | Shift+F5 |
| **Restart** | ends the program and starts it again | — |
| **Build profile** | chooses between **Debug**, **IDE** and **Release** | — |
| **Save as project** | turns an example preview into a project of your own | Ctrl+S |
| **Save** | writes every changed file | Ctrl+S |
| **Format** | tidies the text of the current file | Shift+Alt+F |
| **Mic** | releases the microphone for the current run | — |
| **Export** | downloads the program as a standalone browser app | — |
| **Handbook** | opens the WasBas Handbook | F1 |

The profiles are not just cosmetics. **Debug** and **IDE** build the code with the checks that report an
error with a line number; an endless-loop program stops there with a limit error. **Release** lets it
run. The result of a program that ends normally is the same in all three profiles.

### Testing the preview with a model

Run the program with **F5**. Choose **Test preview** next to Full screen in the preview header.
Select a model that accepts images and describe a specific check, such as “Enter 42 and verify
the total after clicking Add”.

Starting the test allows up to six potentially billable calls. The model receives screenshots
of the program area and can use a virtual mouse and keyboard there. The program can act on
these inputs. Use test data and check that the provider may see the output. Choose **Stop**
in the test report to end the test. A finished program can still show its final output for review.

## Projects and files

A project is a folder of WasBas files. The IDE keeps every project under the name `WasBas` in your
workspace, each in its own folder, for example `WasBas/My program`. Every project folder holds the file
`wasbas.json` and the `.bas` files of the program.

`wasbas.json` names the **entry file**, the file the program starts from. A new project looks like this:

```text
{
  "entry": "src/main.bas"
}
```

If the IDE finds no entry, it looks in this order: the file `wasbas.json` names, then `src/main.bas`,
then `main.bas`, and last the only `.bas` file of the project. The statements of the entry file form the
program; other files supply code that the program uses through `Import`. A project may hold at most
**200 `.bas` files** and **2 MiB of source**. With more, the IDE opens the first 200 and tells you; the
compiler then rejects the project with WB5003 (too much source) or WB5005 (too many files).

### Creating and managing files

- **New project**: the plus next to **Projects**. A name starts with a letter or a digit and may use
  letters, digits, spaces, dots, dashes and underscores, at most 64 characters, and must not end in a dot
  or a space. The IDE creates the folder, `wasbas.json` and `src/main.bas`. The new file starts with a
  comment that holds the project name.
- **New file**: the plus next to the tab row. The path must end in `.bas`, and you separate folders with
  `/`, for example `src/util.bas`. The file opens in a new tab.
- **Single file**: a `.bas` file outside a project folder opens as a *single-file project*. The IDE does
  not scan the folder that holds such a file; it stands alone.
- **Project actions**: the three dots next to a project or a right click on its name. You can pin a
  project, rename it (**F2**, open edits are kept), duplicate the saved version (the copy includes the
  files) or move the whole folder into the Desktop trash after a confirmation (**Delete**). You can
  restore it from there.

### Examples are previews

Every example opens **in memory**, without a folder and without a file. You can edit it, run it and
export it. Only **Save as project** (Ctrl+S) asks for a new name and creates a real project with the
current code, the form layout and the bundled files. In a read-only workspace programs still run and
export; only saving and creating are blocked, and the IDE says so at the top of the window.

## The editor

The editor is the area in which you write programs.

- **Colours**: keywords, names, text and comments get different colours.
- **Hover**: point at a name and you see the signature of a builtin command, or the kind and type of your
  own declaration.
- **Completion**: Ctrl+Space opens the list of matching names — keywords, builtin commands and everything
  in scope.
- **Go to definition**: F12 with the cursor on a name jumps to the declaration. When the editor finds
  none, it says "No definition found".
- **Format**: Shift+Alt+F tidies the file. With syntax errors the formatter changes nothing and asks you
  to fix them first.
- **Checking**: The checker runs on its own, 300 milliseconds after you stop typing. It marks the
  problems in the text and fills the **Problems** list. The status in the corner shows "Checking…" while
  it works, and the number of problems afterwards.

A problem has four parts: the **severity** (error, warning, information, hint), the **code** such as
WB2001, the **message** and the **location** (file, line, column — lines and columns count from 1). An
error prevents the program from starting, a warning does not: it usually points at a variable you never
use or at a value that was rounded. Fix the problems from the top down; often the first one clears
several others.

### Console, problems and output

The panel at the bottom has three tabs, and their contents survive while you work.

- **Console**: everything the program printed, in the order it was printed — including what the program
  screen cleared later. Below it is one line that says how the last run ended: finished, stopped, or
  stopped with a runtime error. **Clear console** empties only the display.
- **Problems**: all errors and warnings of the last check, with the count in the tab.
- **Output**: the result of the last build: entry file, profile, size in bytes, list of modules and
  imports. Before the first build it says "No build yet".

When a **runtime error** appears, the console names the number, the message and the line. Two buttons on
that line help further: "Go to line" sets the editor to that place, the question mark opens the handbook
entry for that error.

## Searching and commands

- **Ctrl+P**: files, projects and examples in one palette.
- **Ctrl+Shift+P**: the same palette, plus the editor commands — find and replace, go to line, undo,
  redo, toggle comment, toggle word wrap and every toolbar command.
- **Ctrl+Shift+F**: searches **all** open BASIC files, including unsaved edits. The first 100 matches
  appear with file name and line number; a click jumps to the place.
- In the editor itself: Ctrl+F opens the search panel, Ctrl+Alt+G goes to a line, Ctrl+/ toggles a
  comment, Alt+Z toggles word wrap. Ctrl+Z and Ctrl+Y undo and redo changes in the current file.

Use the arrow keys and Enter to choose an item in the palette, Escape closes it.

## The form designer

The toolbox groups visible controls and nonvisual components. Drop a Chart on the form
and add a DataSource to the component tray. Set its Target to the chart and its
GridTarget to a DataGrid to display a numeric JSON array in both. Call
`Data1_Reload` from a button or form handler. Settings provides Load, Save and Value
operations for program preferences. The designer generates typed event bindings
and preserves your editable procedures outside the marked block.

Dialog, HTTP, WebSocket, file transfer, document, image, audio and speech components
provide explicit operations in generated BASIC. Database and document operations
check HostCan. File export asks for confirmation in the parent window. Camera and
microphone operations request consent when started. TextAI, Transcription and
ImageDescription run locally after the required model consent. Call Stop or Cancel
to release work. Opening a project does not start these operations.

The executable projects in `internal/wasbas/testdata/projects/measurements` and
`medianote` demonstrate data binding and media processing. Their source can be
regenerated with `node scripts/wasbas/build-designer-examples.mjs`.

The designer is the way to a graphical interface. You drag controls from the toolbox onto a blank form,
change their properties on the right, and write the event procedure with a double click on a control.

A form holds up to **128 controls**, timers included. All windows of one program share **one** drawing
surface for 2D and 3D.

### From a button to an event

1. Drag a TextBox, a CommandButton and a Label from the toolbox onto the blank form. The names are Text1,
   Command1 and Label1.
2. Select Command1 and change **Caption** to *Show*. The **Name** is the name under which the code
   addresses the control.
3. Double click the button: WasBas creates `Sub Command1_Click()` and opens the editor there.
4. Press F5 to run the program. The close button on the form ends the event loop, Shift+F5 stops the
   program.

The designer writes its code into a marked block in the entry file. **Put your own procedures outside
that block.** The designer refuses to overwrite a block you changed by hand.

### Several windows

**Add window** creates another form. Every window has its own controls, its own design, its own title
and its own position. In the object list you pick a window; the first form is the main window and stays
in the project, and a selected second window can be removed with **Remove window** together with its
controls, and **Undo** brings both back.

At run time you move a window by its title bar with the mouse or with a finger. Focus a title bar and
the arrow keys move it by eight pixels, with Shift by one pixel. The strip below the windows brings a
covered window to the front and reopens a closed one; the values in its controls are kept. **Closing the
main window ends the generated loop**, a second window only closes itself and lets the program run on.

### Form themes

Select the window in the object list and pick one of the nine tiles under **Design** in the inspector.
The theme applies to the whole window, including controls you add later. WasBas records the choice
in the BASIC source when you save.

| Preview | Theme value | Look |
| --- | --- | --- |
| VB6 | `VB6` | classic Windows controls; the default |
| AuraGo | `AuraGoDark` or `AuraGoLight` | dark or light AuraGo palette |
| iOS | `iOS` | rounded controls |
| Futuristic | `Futuristic` | luminous technical display |
| Glossy Black | `GlossyBlack` | polished black panels |
| Glass | `Glass` | translucent glass |
| Ubuntu | `Ubuntu` | charcoal title bar, light panels and orange accents |
| Amiga | `Amiga` | Workbench-style blue title bar, bevelled buttons and monospaced text |

Drag **Icon** onto a form and open its **Icon** property. Filter 100 motifs by category or search by
label or BASIC name. New icons are for display only. To trigger an action, turn on **Clickable** under
**Behavior** and bind the **Click** event. Use `GuiSet "Icon1", "Clickable", "0"` to turn off interaction
without dimming the icon. Under **Icon color**, select **Color** to follow the theme, or **Black** or
**White** to keep a single color across themes. A toolbar uses one setting for all its icons.
Use the same picker in the title bar, buttons, labels, links, checkboxes,
option buttons, frames, status bars, images and picture boxes. A valid picture takes precedence.
Under **Icons** choose the corresponding menu, toolbar, tab or tree entry. For example,
`GuiSet "Tools1", "Icons", "open||save"` leaves the middle entry empty.

Existing forms open in the classic VB6 style. With `GuiSet "Form1", "Theme", "Glass"` you switch the
design while the program runs; an explicit colour wins over the theme. The exported HTML contains every
style and works offline.

### Timers and graphics

Pick the event in **Events** and click **Edit event**; the first event is also available by double click.
A timer with an interval of 500 calls its procedure about twice a second. An interval of zero or
**Enabled** set to False pauses it, and a hidden window pauses its timers. A timer is visible in Design
only.

One window of a program can host the shared drawing surface. **Canvas2D** and **Canvas3D** each take a 2D
overlay and a 3D world. The designer sets up the screen, and the Paint event draws. **3D example** adds a
rotating cube, a speed slider, a timer and a reset button to an empty project.

## Network and data

WasBas can make HTTP and WebSocket requests and work with JSON and XML documents. The same commands are
available in form projects and in ordinary BASIC projects.

### The grant per run

Before the program makes a request, the IDE shows the dialog **Allow network access?** It names the method
and the destination, for example `GET  https://example.org`. The grant covers **this program run**, this
method and this destination (the origin); all paths on the same origin share it. Denying blocks further
requests of the run. Stop and restart start over.

The request travels through its own transport frame, not through AuraGo. There is no proxy connection and
no raw TCP or UDP sockets.

### The limits

- **HTTPS** and **WSS** are allowed. For **127.0.0.1** and **localhost**, **HTTP** and **WS** are allowed
  as well, so you can test locally.
- The host AuraGo runs on is blocked as a destination: the program cannot reach the AuraGo interface.
- HTTP carries no credentials and follows no redirects. An HTTP server must allow anonymous cross-origin
  reads, for example with `Access-Control-Allow-Origin: *`.
- On the WebSocket handshake the browser may send cookies for the destination.
- URLs with a user name or password, with a fragment, or with a scheme that is not allowed are rejected.
- Do not put secrets in program code or exported files.

### JSON and XML without a network

The data commands work completely offline, also in the exported program. JSON pointers use zero-based
positions, XML element paths such as `/cities/city[2]` select the second matching child. Documents are
limited to **1 MiB** and **64 levels**; XML has no DTD and no entities.

Network commands return a number, not a value. You wait until the run is done, check the status, read
the text, and release the handle with `NetClose`. Without a network — in the interpreter or on the
server — they return the handle 0.

## Sprites, animation and collisions

`Sprite2D` moves an image, `SpritePath` leads it along a route of straight sections and cubic curves.
Image sheets give several frames, which you can step through one by one; a sprite can be scaled, turned,
mirrored and deformed.

The collision test works with the **mask** of the image, that is with the opaque pixels, not with a
rectangle. Renderer and mask split each frame along its diagonal from top left to bottom right. Two
objects count as overlapping when their contact area is positive; a shared edge does not count. The test
works in world coordinates, so before the camera, and it takes the frame, the mirroring, the rotation and
the deformation into account. With fast movement only a smaller step helps: check every intermediate
pose on its own.

The gallery shows three examples of this: **Koi Garden** swims a school of fish along a Bézier route,
**Prism Pass** compares hulls pixel by pixel and computes the simulation in substeps, **Silk Sky** joins
deformed strips with steering, tweens and bumps.

## Microphone

Programs can read microphone levels. The **Mic** button in the toolbar appears only once a running build
uses the BASIC command `MicLevel`. It is then a **trusted click**: without a click on that button the
desktop asks for nothing. The release covers the current run only, and it covers levels, not the raw
signal.

The desktop sends four quantized values, at most every 40 milliseconds, in three frequency bands (split
at 250 Hz and 2500 Hz). The microphone stream and the individual samples stay in the desktop; the program
gets the levels and may store them. Without a run the reading is 0, in the interpreter −1.

## Exporting a browser app

**Export** turns your project into a single HTML file that runs without AuraGo.

1. Click **Export**. The IDE takes a copy of the current text of all open project files, including the
   unsaved edits. Your project stays as it is.
2. Enter a file name and review the list under **Files to include**. By default, all visible files in the
   `assets/` folder of the project are selected. **A file may be up to 16 MiB, the selection up to
   64 MiB in total.**
3. Click **Download HTML**. The export always builds the program with the **Release** profile, even if you
   are testing in another profile. If the build fails, the errors are in **Problems**.
4. Open the downloaded file in a browser with WasmGC. The program starts on its own.

The file contains the translated program, the runtime and the selected files. It works offline and you
can pass it on without installing AuraGo. If a browser is SIMD-capable, the export picks the vector
build; otherwise the scalar one.

What is **not** in it: the source text, the debug maps and the saved games. What **is** in it: the
bytecode, the constants and the embedded files. Anyone who receives the HTML file can read that — keep
secrets out of the code. Saved games stay in AuraGo; every export starts with its own empty store in the
browser.

The browser decides about local storage and microphone access for a file opened from disk. The export
runs in an opaque sandbox with a strict content security policy.

## The gallery

Under **Examples** you find 40 finished programs in nine groups. You can fold the groups open and closed;
the browser remembers what you opened. The search in the project sidebar also finds examples in groups
that are closed.

| Group | Count | What is in it |
| --- | --- | --- |
| **GUI & forms** | 3 | WaveScope, Orbit Lab, Step Grid — start on their own and show the form layout |
| **Sprites & animation** | 3 | Koi Garden, Prism Pass, Silk Sky |
| **Network & data** | 3 | JSON Explorer, XML Navigator, Echo Terminal |
| **Speed & sound** | 3 | PULSE 128, Sprite Swarm, Domino Cascade |
| **Games** | 6 | Snake, Star Catcher, Prism Breaker, Cave Flyer, The Lighthouse, Glowdigger |
| **3D worlds** | 4 | Brass Orrery, Neon City, Voxel Flight, Raytracer |
| **Graphics & simulation** | 4 | Flight into the Mandelbrot set, Game of Life, Star Garden, ZX Spectrum 48K |
| **Retro · QBasic** | 8 | classic QBasic demos in screen mode SCREEN 13: Starlight, Neon Plasma, Inferno, Tunnel Run, Metaballs, Rain Pond, Julia Morph, Vector Cubes |
| **Algorithms** | 6 | Prime sieve to two million, Towers of Hanoi, N queens, SortLab, 1,000 digits of pi, Calculator |

The three GUI examples start by themselves, and in the **Design** view you can look at their controls.
**PULSE 128** is the most demanding example: it computes 8,192 independent curves with SIMD, shows the
progress in the picture and gives you sound when you click into it. The eight QBasic demos redraw the
whole screen in every frame; their keys are the same in all of them: `+` and `-` change the amount of
detail, Space pauses, `H` hides the display, and Esc ends the demo.

When you open the same example again, your edits are kept. All examples open as a preview; only
**Save as project** makes a project of it in your workspace.

## The WasBas Handbook

**WasBas Handbook** is an app of its own in the start menu under **Development**. It holds the complete
handbook to the language: **44 chapters** in five parts, plus an alphabetically split reference with 24
chapters and six appendices on compile errors, runtime errors, operators, keys, the differences to the
original QBasic and a glossary — seven parts in all. The book exists **in English only**.

The editor and the handbook are connected:

- **F1** in the editor looks up the word under the cursor. If there is an entry, it opens at once;
  otherwise the handbook searches for the word and lists the places where it appears.
- The question mark buttons in **Problems** and in the console open the entry for a compile error or a
  runtime error.
- **Handbook** in the toolbar opens the book at its first chapter.
- In the handbook itself: **Ctrl+K** or `/` sets the focus in the search field, Alt+Left and Alt+Right go
  back and forward, the sidebar shows the parts, the chapters and the sections of the open chapter, and
  the **PDF** button opens the whole book as a PDF in a new tab.
- The **Open in editor** button of an example opens the example text in WasBas — as a preview that you
  can keep with **Save as project**.

## The agent and the `wasbas` tool

The agent works with the same compiler, but without a browser and without a screen. For that there is the
`wasbas` tool with five operations:

| Operation | What it does |
| --- | --- |
| `check` | translates a program without starting it and returns every diagnostic with file, line, column and source line |
| `run` | runs a program headless; `stdin` feeds `Input`, `keys` the InKey queue, `frames` ends a graphics program after so many frames, `max_steps` and `timeout_ms` bound the run |
| `docs` | searches the language reference for a builtin command, a keyword or a topic |
| `save` | writes source as a `.bas` file below `WasBas/`; without `wasbas.json` it creates one with that file as the entry |
| `open` | opens a project or a file in the WasBas app |

`check`, `run` and `docs` with inline code need nothing else. A `path` needs the Virtual Desktop, `save`
and `open` in addition a desktop that is not read-only.

A headless run draws and plays nothing: mouse, gamepad and touch return 0, `LoadImage` and `LoadSound`
read only the files of the project, and the network is out of reach. Instead of pixels you get the log of
the drawing commands, the text screen and a description of the error. The tool is listed in
[chapter 6](06-tools.md), the full description is in [chapter 22](22-internal-tools.md).

## Troubleshooting

| Message | Cause | What to do |
| --- | --- | --- |
| "Build failed with n errors" | the program has compile errors; it does not run | open the **Problems** tab and fix the errors from the top down |
| "Runtime error 11: Division by zero (line 5)" | the program crashed while it ran | press "Go to line" and fix the error in the code |
| "The runner did not start" | the program frame in the browser did not come up | check that the page loaded and start the run again |
| "The runner did not respond and was restarted" | a program without a brake did not answer **Stop** | make the program interruptible with `Sleep` or `Flip` |
| "The program's saved data could not be loaded or saved" | the project store is damaged or not writable | close and reopen the project, then look at the file `.wasbas/save/store.json` |
| "Microphone unavailable. Check your browser permissions." | the browser refuses microphone access | allow the permission in the browser settings |
| "Click the program to turn on sound" | the browser blocks the sound until you click the program | click into the program |
| The export fails with "Select up to 64 MiB in total and up to 16 MiB per file" | the selection of files is too large | unselect single files |

## Limits and honesty

- **3D needs WebGL2.** Without WebGL2 every 3D command reports runtime error 73 with the detail
  "3D graphics need WebGL2". The QBasic screen keeps running on Canvas2D.
- **Unsupported model formats**: Draco compression, KTX2/basisu, MTL files and `.gltf` files with
  external buffers or images. Such models report runtime error 73.
- **Copied models**: a copy of a skinned model keeps the skin of the original. Load the model again for a
  second figure.
- **A lost WebGL context** is untested.
- **Native VB6 project files, COM and ActiveX controls** are outside this format.
- **Security boundaries**: the export contains bytecode, constants and the embedded files. Keep secrets
  out of it. The microphone stream stays in the desktop, the network needs a grant per run, and the
  project limits are 2 MiB of source and 200 files.
- **Not measured**: 5,000 sprites in desktop Chrome, the export in Firefox or Safari, and the size of the
  exported file. WasBas measures its speed with a benchmark suite that is a measurement, not a test
  threshold.
- **Server**: on the server a Go interpreter runs, not the WebAssembly. wazero cannot load the modules
  because WasmGC is not supported there.

## References

- [WasBas](../../wasbas.md) — the technical reference: compiler, runtime ABI, network and sprite
  contracts, profiles and measurements.
- [WasBas Handbook, chapter 2: The IDE](../../wasbas-manual/en/02-ide.md) — the English original of the
  IDE chapter with the same steps and examples.
- [Chapter 4](04-webui.md) — the overview of all apps of the Virtual Desktop.
- [Chapter 6](06-tools.md) — the tools of the agent, among them `wasbas`.
- [Chapter 22](22-internal-tools.md) — the full description of the `wasbas` tool.

---

**Previous Chapter:** [Chapter 37: StarTrader](./37-startrader.md)
**Next Chapter:** [Chapter 39: Forma Studio](./39-forma-studio.md)
