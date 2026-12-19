---
id: ide
title: The WasBas IDE
summary: Create and run a project, arrange the editor and preview, investigate problems and export an offline browser app.
---

The *IDE* is the window in which you write, check, run and save WasBas programs. IDE stands for integrated
development environment, which means that the editor, the checker, the compiler and the runner all live in one
window. You do not need a separate tool for any step. This chapter shows you every part of the window and explains
how to read what it tells you. It also shows how your files are stored, so that you know where to find them later.

No WasBas program is needed to read this chapter. The examples in this chapter are about the IDE itself. Chapter 3
writes your first program.

## The window at a glance

When no project is open, choose **New project** or search the sidebar for a project or example.
The **PULSE 128** picture opens the example and starts it in Release mode. The ordinary example list lets you
read its code before running it. Use the sidebar button at the top left to hide or reopen the lists.

- **The toolbar** runs across the top of the window. It holds the buttons that run, stop and restart a program, the
  build profile, the view controls and the buttons for saving, formatting, exporting and opening the handbook.
- **The left column** holds two lists. The upper list, *Projects*, shows your projects. The lower list, *Examples*,
  shows the example programs that come with WasBas.
- **The center** holds the editor. Above the editor is a row of tabs, one tab for each file of the project that you
  are working on.
- **The right pane** is the *runner*. It shows the text screen of your program, and the graphics screen when the
  program draws a picture. It also takes your keyboard input while the program is running.
- **The bottom panel** has three tabs: *Console*, *Problems* and *Output*. The console shows what the program prints,
  the problems list shows the errors and warnings that the checker found, and the output tab shows the result of the
  last build.

In **Split** view the window has this layout.

```text
+-----------------------------------------------------------------------+
| Run  Stop  Restart  [profile]  Save  Format  Views  Export  Handbook  |
+------------------+------------------------------+---------------------+
| Projects         | main.bas  util.bas           |                     |
|                  |                              |  runner             |
| Examples         |  editor                      |  (program screen)   |
|                  |                              |                     |
+------------------+------------------------------+---------------------+
| Console   Problems   Output                                           |
+-----------------------------------------------------------------------+
```

Choose **Code** or **Preview** to give one pane the whole width. In a narrow window Run switches to Preview.
Choose Code to return to the editor. Drag a divider to give a pane more room, or focus it with Tab and use the
arrow keys. Double-click a divider to reset it. The browser remembers your sizes. The arrow at the right of
the console bar folds or expands the bottom panel. Clicking a tab also expands it.

## The toolbar

Each button of the toolbar does one thing. Some buttons have a shortcut key, which is shown in the tooltip when you
point at the button.

- **Run** builds the project and starts the program. Its shortcut is F5. The button is off when the project has no
  `.bas` file.
- **Stop** ends a running program. Its shortcut is Shift+F5, and it works in the runner too. A program that does
  not answer the stop request in half a second is replaced by a fresh runner, and the console says so.
- **Restart** stops the program and runs it again. When the project has not changed since the last run, Restart runs
  the same program again. When the project has changed, Restart does what Run does: it builds the new version first.
- **Build profile** chooses how the program is built. The profiles are called *Debug*, *IDE* and *Release*. The IDE
  profile is the one that is selected at first. Your choice is remembered in this browser. A profile changes how the
  compiler builds the program, but a program that ends prints the same in every profile. Only a loop that never ends
  behaves differently: Debug and IDE stop it with a limit error, Release lets it run. Chapter 40 explains the
  differences between the profiles.
- **Format** arranges the text of the current file. Its shortcut is Shift+Alt+F. Section "The editor" below describes
  when formatting works.
- **Save** writes every changed file of the project. Its shortcut is Ctrl+S. Section "Projects and files" explains
  what happens when a file changed somewhere else.
- **Export** downloads an HTML file, an app for your device or a server package. Unsaved edits are included.
- **Handbook** opens this handbook. Section "The handbook and F1" below describes the handbook buttons.

The preview header shows the run status.

- **Ready** when no program is running.
- **Building** while the compiler works on the project.
- **Running** while the program runs.
- **Waiting for input** when the program waits for you to type a line and press Enter.
- **Sleeping** when the program pauses for a moment on purpose.
- **Press a key** when the program waits for a key press.

## Projects and files

A *project* is a folder of WasBas files. The IDE keeps every project in a folder called `WasBas`, which lives in your
AuraGo files. Each project is a folder whose name you choose, such as `WasBas/My program`. The folder holds a file
named `wasbas.json` and the `.bas` files of the program. A `.bas` file is the text of a WasBas program or part of a
program.

The file `wasbas.json` names the *entry file*, the file that starts the program. A new project has this content:

```text
{
  "entry": "src/main.bas"
}
```

When the IDE opens a project, it looks for the entry file in this order: the file that `wasbas.json` names, then
`src/main.bas`, then `main.bas`, and then the only `.bas` file of the project, if there is one. A project can have
more `.bas` files, in folders as deep as you like. The statements of the entry file form the program. Other files
hold code that the program can use through `Import`. Chapter 21 explains modules.

A project can hold up to 200 `.bas` files. When a project has more, the IDE opens the first 200 and tells you.

### Creating a project

Click the plus button beside *Projects*, and type a name for the new project. A name starts with a letter or a digit,
and it can contain letters, digits, spaces, dots, dashes and underscores. It can be up to 64 characters long, and it
cannot end in a dot or a space. The IDE creates the folder with the file `wasbas.json` and a file `src/main.bas`. The
file `src/main.bas` starts with a comment that holds the project name, and then one line of program text. In a new
project it looks like this:

```text
' My program
Print "Hello, WasBas!"
```

The line `' My program` is a *comment*. The IDE writes a comment in every new file, so that you can see its name. Chapter
3 explains comments and the `Print` line.

### Adding a file

Click the plus button in the row of tabs, and type a path for the new file, such as `src/util.bas`. The path must end
in `.bas`. You can write folders in the path with a slash between them. The IDE creates the file with a comment line
that holds its file name, and it opens the file in a new tab. A file name can use letters, digits, spaces, dots,
dashes and underscores. A name that already exists is refused.

The row of tabs shows one tab for each `.bas` file of the project. Click a tab to show that file in the editor. The
Left and Right arrow keys move between the tabs when a tab has the focus. A tab whose text has changed and has not
been saved says so in its tooltip, with the words "(unsaved)".

### Opening one file

A `.bas` file outside a `WasBas` project folder opens as a *single-file project*. Its label in the toolbar ends in
"(single file)". The IDE does not scan the folder that holds such a file, so the file stands alone. You can run it and
save it like any other file.

### Saving

Click Save, or press Ctrl+S. The IDE writes every changed file of the project. When the save succeeds, a short
message appears in the console bar. When a file has changed in another place since you opened it, the IDE does not
overwrite that change. It asks you what to do. You can replace the file,
or keep both versions. When you keep both, your text goes to a new file, and the message names that file.

### Examples and read-only workspaces

Every example opens in memory. Edit it, run it or export it without creating a folder.
**Save as project** (Ctrl+S) asks for a fresh name and keeps the current code, form layout and bundled assets.
Cancel to stay in the preview. In a read-only workspace you can still experiment and export the program.

### Managing projects and finding commands

Click the three dots beside a project or right-click its name. Pin frequently used projects to the top of
the list. Rename (F2) preserves open edits. Duplicate copies the last saved folder, including its assets.
Save first to include pending changes. Move to trash (Delete) asks for confirmation and moves the whole
folder to the Desktop trash. You can restore it from there.

Press Ctrl+P to switch files, projects or examples. Ctrl+Shift+P also searches commands.
Ctrl+Shift+F searches all open BASIC files, including unsaved edits. The first 100 matching lines
appear with their file names and line numbers. Select a match to jump to it.
Use the arrow keys and Enter to choose an item. Escape closes the list.
In the editor, Ctrl+F opens search and replace, Ctrl+Alt+G goes to a line, Ctrl+/ toggles a comment
and Alt+Z switches line wrapping. Use Ctrl+Z and Ctrl+Y to undo and redo changes in the current file.

## Designing a form

Choose **New form** on the start screen or use the form button beside **Projects**. Enter a project name.
WasBas opens **Design** with a blank form. Click **3D example** to try a rotating cube with a slider,
a timer and a Reset button. Press F5 to run it. Return to Design to change the controls.

### From a button to an event

1. Drag a **TextBox**, a **CommandButton** and a **Label** from the toolbox onto a blank form.
   Clicking a tool also inserts it. The controls get the names Text1, Command1 and Label1.
2. Select Command1 and change **Caption** to *Show*. Press Enter. The **Name** property identifies
   the control in code. Keep the name short, start with a letter and use letters, digits and underscores.
3. Double-click the button. WasBas creates the procedure `Sub Command1_Click()` and opens the editor.
   Enter this line inside the procedure, above `End Sub`.

```text
    GuiSet "Label1", "Caption", GuiGet("Text1", "Text")
```

4. Press F5. Type a name into the text box and click Show. The label displays the name.
   The close button on the form ends the event loop. Shift+F5 stops the program.
5. Press Ctrl+S to save the BASIC file. The layout, event dispatch and your procedures travel together.
   **Export** also includes the form in a standalone browser application.

### Working with multiple windows

Choose **Add window** in Design. Each window has its own controls, theme, title and position.
Choose a window in the list to bring it forward. Drag its title bar to set the starting position or
edit **Left** and **Top**. The object list shows the controls of the selected window.
Delete removes a selected secondary window and its controls. Undo restores them together.
The first form is the main window and stays in the project.

At run time, drag a title bar with the mouse or touch. Focus a title bar and press the arrow keys
to move by eight pixels, or hold Shift to move by one pixel. Use the strip below the windows to reach
a covered window or reopen a secondary window that you closed. Its controls retain their values.
Closing the main window ends the generated loop. Moving a running window leaves its design position unchanged.

Here is a program you can type in Code view. Click **Show notes** to bring the second window to the front.
Move it to report its position in the main window.

```basic
GuiAdd "Form", "Main", "Workspace", 16, 16, 296, 144
GuiSet "Main", "Theme", "AuraGoDark"
GuiAdd "CommandButton", "ShowNotes", "Show notes", 16, 16, 160, 36
GuiAdd "Label", "Position", "Drag the Notes window", 16, 76, 256, 28
GuiAdd "Form", "Notes", "Notes", 256, 112, 256, 144
GuiSet "Notes", "Theme", "Glass"
GuiAdd "TextArea", "Memo", "Type here", 12, 12, 232, 120
Do
    Select Case GuiEvent()
        Case "Main_Close"
            Exit Do
        Case "ShowNotes_Click"
            GuiSet "Notes", "Active", "1"
        Case "Notes_Move"
            GuiSet "Position", "Caption", GuiGet("Notes", "Left") & ", " & GuiGet("Notes", "Top")
    End Select
    Sleep 16
Loop
```
```output
```

All names must be unique within the program. Each [[GuiAdd]] for a form starts a new group.
The following controls belong to that form even when a different window is in front.
The designer calls each form's Load procedure once, in declaration order, after creating the controls.
Each form can handle its own Move and Close events.

### Form themes

Use the six previews above the form to choose its appearance. The two halves of **AuraGo**
select the dark and light desktop palettes. You can also select the form in the object list
and use **Theme**. The choice applies to the whole form, including controls you add later.
Undo and redo work here too. Existing forms open in the classic VB6 style.

| Appearance | Theme value |
| --- | --- |
| Classic Windows controls | `VB6` |
| AuraGo desktop | `AuraGoDark` or `AuraGoLight` |
| iOS-inspired rounded controls | `iOS` |
| Luminous technical display | `Futuristic` |
| Polished black panels | `GlossyBlack` |
| Translucent glass | `Glass` |

Save the project to keep the appearance in the BASIC source. Standalone HTML includes every style
and works offline. An explicit control colour takes precedence over its theme. The theme preserves
client coordinates, canvas contents, timer state and the selected control.

Use [[GuiSet]] inside an event to switch styles while the program runs. For example, enter these
lines in a button's Click procedure.

```text
    If GuiGet("Form1", "Theme") = "Glass" Then
        GuiSet "Form1", "Theme", "AuraGoDark"
    Else
        GuiSet "Form1", "Theme", "Glass"
    End If
```

### Layout and properties

Drag a control to move it. Drag a handle to resize it. The corner of the form changes its size.
Arrow keys move a selected control, Shift+arrows resize it and Ctrl+arrows move by one pixel.
The grid snaps to eight pixels. Toggle the dotted grid button for free placement. Use the object list
to select covered controls. The toolbar can duplicate, delete, reorder, undo or redo edits. The shortcuts
Ctrl+D, Delete, Ctrl+Z and Ctrl+Y work on the design surface. Narrow windows have buttons for the toolbox
and property panel.

The form uses client pixels and scales down as a unit in the player. A **Frame** visually groups
controls. Control coordinates remain relative to their own form. Change **BackColor**, **ForeColor**,
**FontSize**, **Bold**, **Italic**, **Align**, **Visible**, **Enabled**, **ToolTip** and **TabIndex**
where applicable. Colours use six hexadecimal digits after a number sign, for example `#225588`.
Use the following controls to collect input or display results.

- **Label**, **LinkLabel**, **CommandButton**, **TextBox**, **TextArea** and **RichTextBox** display
  or edit text. RichTextBox accepts local formatting and returns plain text. LinkLabel raises Click.
- **CheckBox** and **OptionButton** use Value 0 or 1. Set Group to group radio buttons.
- **ComboBox**, **ListBox**, **TabStrip**, **MenuBar** and **ToolBar** use Items such as
  `Red|Green|Blue`. Value is the zero-based index. Handle the selection to change pages or run a command.
- **TreeView** uses paths such as `A/One|A/Two`. **ListView** and **DataGrid** take rows such as
  `ID,Name|1,Ada|2,Lin`. Row zero contains column headings. DataGrid reports Row, Col and Cell on edit.
- **Slider**, **HScrollBar**, **VScrollBar**, **SpinButton** and **ProgressBar** use numeric values.
  **DatePicker**, **TimePicker** and **ColorPicker** return the chosen value as text.
- **PictureBox** and **Image** display a snapshot of a WasBas image. Set Picture to the handle
  returned by [[LoadImage]] or [[CreateImage]], converted with [[Str]]. A picture control that is given the live camera image ([[CamImage]]) shows the frame of the moment it is set. To follow the camera, set Picture again, or draw the image on the canvas with [[DrawImage]]. **Shape**, **Line** and **StatusBar**
  provide decoration and status text.

### Timers and graphics

Select the event in **Events** and click **Edit event**. The first event is also available by double-click.
For example, set Timer1.Interval to 500 and double-click Timer1. The procedure `Timer1_Timer` runs
about twice a second. A **Timer** is visible only in Design. An interval of zero or Enabled set to False
pauses it. Hidden windows pause their timers. Events cooperate with the BASIC program. Keep handlers short and let the loop yield.

One window in a program can host the shared graphics surface. **Canvas2D** and **Canvas3D** both accept a 2D overlay and a 3D
world. The designer sets up [[Screen]] and calls [[Flip]] each frame. Open the canvas Paint event to
draw with [[Cls]] and [[Circle]] or to call [[RenderWorld]]. Create cameras and meshes once in the form's
Load event. The 3D example shows this arrangement.

The designer manages the section between the WasBas-Form comments in the entry file. Place your code
outside that section. When you select Design in an existing BASIC project, the first edit adds a form loop
at the end of the entry file. Code ahead of it must reach that point. Renaming a control updates its
event procedure declarations. Review any control names you wrote inside strings. Deleting a control
keeps your procedures. The IDE refuses to overwrite a manually modified generated block.

## Exporting a browser app

1. Open a project, then click **Export**. WasBas takes a copy of the current text of all open project files,
   including unsaved edits. Your project stays as it was.
2. Enter a file name. Review the files listed under **Files to include**. Leave sounds, models and other files
   that the program loads selected. Clear the checkboxes for private or unused files. A file can be up to
   16 MiB and the selection can total up to 64 MiB.
3. Choose **Standalone HTML** and click **Download**. The compiler always builds a Release version.
   If a build fails, check **Problems**, correct the code and try again.
4. Open the downloaded HTML file in a browser with WebAssembly garbage collection (WasmGC).
   It starts on its own. If you see a sound hint, click inside the program. Use Restart, Stop or Full screen
   in the top bar. The microphone button appears only for programs that read microphone levels or use the
   microphone statements, such as [[MicRequest]] and [[MicRecord]]. The camera button appears only for programs that
   use the camera statements.

The one HTML file includes the program, its runtime and the selected files. You can use it offline or share it
without installing AuraGo. A compatible export can choose SIMD automatically when the receiving browser supports it.
The file contains compiled code. Keep the BASIC project for future edits. Anyone with the export can read its
embedded files and program constants.

Existing saved games stay in AuraGo. Each export starts with its own empty store in the browser.
Browser settings may limit local storage or microphone access for a file opened from disk.

## Exporting a desktop or Android app

Select **Desktop or Android app** in **Export**, choose the target system and review the file list.
Use AMD64 for Intel or AMD machines and ARM64 for Apple silicon and other 64-bit ARM machines.
Android uses one APK for all supported processors. Click **Download**. You need administrator
access and desktop write permission in AuraGo. The computer running AuraGo can export for any target.

- **Windows** opens the EXE directly with Microsoft Edge WebView2.
- **Linux** uses GTK 3 and WebKitGTK 4.1. Extract the ZIP and open the single executable.
  If the extractor lost its permissions, mark the file as executable in its properties.
- **macOS** uses WKWebView. Extract the ZIP and open the application in Finder.
- **Android** uses Android System WebView. Install the APK on a device you control. Each export
  has a new app ID and signing key. It installs alongside earlier copies and starts with empty storage.

Use an up-to-date system WebView with WasmGC support. The app opens in its own window without
a browser toolbar. Expand the bottom status line to restart, stop or enable microphone levels.
The compressed player loads into memory. The system may store WebView profiles, caches and saved
games on disk. Apps work without AuraGo. Use the backend format for projects that need server jobs.

These are local builds. Windows and macOS may warn about the unidentified publisher.
For public distribution, use your own signing and release process.

## Exporting a program that uses AI models

A program that calls an AI procedure needs one to three models: needle3 for [[Understand]], [[Extract]] and [[Embed]], whistle for [[Transcribe]], and mirage for [[Describe]]. The export dialog lists the models that the program uses under **AI models**, with their total size in the line "Models: {names} · {size}". Chapter [[ai-models]] describes the models.

The kind of export decides how the models reach the player:

| Export | Include in the app | Download from huggingface.co on first start | Models of this AuraGo server |
| --- | --- | --- | --- |
| Standalone HTML | yes, the default | yes | no |
| Desktop or Android app | yes, always | no | no |
| Backend app | yes, packed into the package | yes | no |
| Install on this AuraGo server | no | no | yes, the only choice |

- **Include in the app (works offline, larger file)** packs the models into the export. The app then works offline, in every browser, sends no request to another company's server and asks no question. The export copies the model files from the model store of the AuraGo server. When the server does not hold a model yet, the dialog asks "Download {name} ({size}) from huggingface.co?" first. This holds for a backend export too. The text "The AI model {name} is not on this AuraGo server." appears only when the server loses the file after the question and before the export is sent.
- **Download from huggingface.co on first start** keeps the export small. On first start the app asks before it downloads a model. The question names the model and its size, and it names the host.
- **The app uses the models of this AuraGo server** is the only choice when you install the program on the AuraGo desktop, and the dialog shows it as a note.

When the models are part of the file, the dialog adds "The export will be about {size}." A desktop or Android app can be at most 128 MiB. The dialog estimates the size of the app, and when the app with the models would be larger, it says "With the AI models this app would be about {size}. A desktop or Android app can be at most 128 MiB. Choose another format." and the export is blocked. Desktop and Android apps always include the models, so choose a standalone HTML or backend export for a program whose app would be too large.

When the models are downloaded on first start, the app asks before it downloads a model. A player who answers **Not now** is not asked again in that run, and the next run asks again. An accepted question covers one download attempt. Every stored model is checked against its size and its checksum before the program uses it. On a page that downloads its models, and on an app with its own server, the line "This page cannot keep AI models. The next start downloads them again." appears when the browser gives the page no storage for models. The next start then asks and downloads again, and an app with its own server downloads again without a question.

## Using HTTP, WebSockets and structured data

Open **Network & data** in the example library. JSON Explorer and XML Navigator start with editable
samples. Change a value, click Inspect, then try another path. To read a live response, check the URL
and click GET. The public demo services may be unavailable or reject requests from a browser.
Use your own compatible endpoint in that case. Echo Terminal connects only after you click Connect.
Wait for `open`, send a short message and compare the two lines returned by an echo service.

### Read a JSON or XML document locally

JSON Pointers use zero-based array positions. An element path such as `/cities/city[2]` selects
the second matching child. These operations are available offline, including in exported programs.

```basic
Dim doc As String
doc = JsonSet("{}", "/cities", "[]")
doc = JsonSet(doc, "/cities/-", JsonQuote("Hamburg"))
Print JsonGet(doc, "/cities/0")
doc = "<cities><city/><city id='2'>Oslo</city></cities>"
Print XmlText(doc, "/cities/city[2]")
```
```output
Hamburg
Oslo
```

### Request data without blocking the interface

A network call returns a number identifying the request. Let the browser process events while you
wait. In a form, check the state in a Timer handler instead of waiting inside a button handler.
Read the body before releasing the handle. The output shown is from the offline interpreter.

```basic
Dim req As Integer
req = HttpGet("https://jsonplaceholder.typicode.com/users/1")
Do While NetState(req) = "pending"
    Sleep 20
Loop
If HttpStatus(req) = 200 Then
    Print JsonGet(HttpBody(req), "/name")
ElseIf NetState(req) = "done" Then
    Print "HTTP " & Str(HttpStatus(req))
Else
    Print NetError(req)
End If
NetClose req
```
```output
Network unavailable
```

### Control what leaves the program

The IDE and the exported player show the method and destination before granting access for this run.
Permission covers all paths on that origin. Denying a request blocks further requests in the run.
Stop the program to end existing connections. Only allow destinations you trust with the program’s data.

Use HTTPS or secure WebSockets. The two loopback names `localhost` and `127.0.0.1` also support
HTTP and unencrypted WebSockets for testing. The browser still applies network policy. HTTP servers
must allow anonymous cross-origin reads from the sandbox, for example with
`Access-Control-Allow-Origin: *` for public data. WebSocket servers must accept the opaque origin.
The browser may send destination cookies on the WebSocket handshake. HTTP omits credentials and
rejects redirects. Avoid putting secrets in code and exported files.

See [[HttpRequest]] for custom headers and timeouts, [[SocketOpen]] for text streams and
[[NetClose]] for cancellation.

## Running a program

Press F5 or click Run. The IDE does three things in order. First it builds the project, which means it compiles every
`.bas` file into a program. Then it starts the program in the runner. Then the runner shows the program's screen.
The status in the preview header changes from Building to Running while these steps happen.

The runner shows the *text screen*. The text screen has 25 rows and 80 columns. Text that the program prints appears
there, and the runner also shows the input line that the program waits for. When the program draws, the runner also
shows the graphics screen. Chapter 3 explains the text screen in detail, and Part III explains the graphics screen.

### Typing into a program

When the program asks for a value with `Input` or `LineInput`, the runner shows the question with a blinking cursor
after it. Type your answer there and press Enter. The answer then appears in the console too, after the question. The
console keeps a record of the whole conversation, which is why the handbook shows each answer after its question.
Chapter 5 explains input.

### Stopping and restarting

Click Stop, or press Shift+F5, to end a program. A program that ends by itself is finished, and the console says
"Program finished (exit code 0)". A program that you stopped says "Program stopped".

Click Restart to run the program again from the beginning. Use Restart after you change a program and want to see
the new result, or after a program has stopped in a state you do not want.

### Full screen

Click Full screen in the preview header to fill the screen with the runner. Full screen is the best view for a game or a picture.
Press Escape to return to the normal window.

### Build errors and runtime errors

A program with errors does not run. The IDE shows the errors in the problems list, and it selects the Problems tab.
The console says how many errors there are, in the words "Build failed with 2 errors" with the actual count. Section
"Reading a diagnostic" explains how to read each error.

A program that compiles can still stop with a *runtime error*. A runtime error happens while the program runs, for
example when it divides a number by zero or uses a row that does not exist on the screen. The console then shows a
line such as:

```text
Runtime error 11: Division by zero (line 5)
```

The line of the console offers two buttons. A *Go to line* button moves the editor to the line where the error
happened. A question mark button opens the handbook entry for that error. Appendix B lists every runtime error.

## The console, the problems list and the output tab

The bottom panel has three tabs. Click a tab to show its contents. The tabs keep their contents while you work in the
editor.

### Console

The console shows the text that the program prints, in the order it was printed. Under the text, the console shows
one line that tells you how the last run ended: finished, stopped, or stopped with a runtime error. A Clear button,
at the right end of the bar above the console, empties the console. Clearing the console does not change the program or the problems
list.

The console keeps every line that the program prints, even when the program clears the screen. This matters for the
examples in later chapters. The runner shows only what is on the screen. The console shows all of it.

### Problems

The problems list shows every error and warning that the checker found in the last check or build. The tab shows a
number, which is the count of problems. The tab says "No problems" when the list is empty. Click a problem to move
the editor to the line where it starts.

### Output

The output tab shows what the last build produced. After a build that succeeded, it names the entry file and the
profile, gives the size of the program in bytes, and lists the modules and imports that the program uses. After a
build that failed, the tab says how many errors there were. The tab says "No build yet" before the first build.

## Reading a diagnostic

The checker reports every problem it finds as a *diagnostic*. A diagnostic has a severity, a code, a message and a
location. Each problem in the problems list shows all four:

```text
error    WB1002    Unterminated string literal    src/main.bas:1:1
```

From left to right, the row shows:

- **The severity dot.** The dot shows the severity, and its tooltip names it: Error, Warning, Information or Hint. An
  error stops the program from running. A warning tells you about something that probably does not do what you
  meant, and the program still runs. Information and hints are notes that you may read or ignore.
- **The code.** Each code has a number that never changes, such as WB1002. A code always leads to the same entry in
  Appendix A.
- **The message.** The message describes the problem in words.
- **The location.** The location gives the file, then the line and the column where the problem starts. Lines and
  columns count from 1.

A question mark button stands beside each code in the problems list. Click it to open the entry for that code in
Appendix A. Appendix A explains the cause of each error and shows the fix.

The checker runs by itself while you type. It checks the file 300 milliseconds after you stop typing. The editor
marks each problem in the text, and the problems list changes with it. Fix the problems from the top of the list
down. One mistake can cause several problems, and fixing the first one often clears the others.

Here is a program with an error. The line starts a text and does not close it. The program does not compile. The
entry for its code, WB1002, is in Appendix A:

```basic error=WB1002 title="A text without its closing quotation mark"
"Hello
```

> [!NOTE]
> Lines and columns in a message count from 1. The first character of a line is in column 1, and the first line of a
> file is line 1.

> [!WARNING]
> A warning does not stop the program, but it still points at a real problem. Most warnings say that a variable is not
> used, or that a value was rounded. Read each warning, and fix it before you rely on the result.

## The editor

The editor is the area in which you type programs. It has the features that you expect from a code editor:

- **Colors.** The editor colors keywords, names, text and comments in different colors, so that the structure of a
  program is clear to see.
- **Hover.** Point at a name for a moment. The editor shows the signature of a builtin, or the kind and type of a name
  that you declared.
- **Completion.** Press Ctrl+Space to see the names that fit at the cursor. The list holds keywords, builtins and the
  names that are in scope.
- **Go to definition.** Press F12 with the cursor on a name. The editor moves to the place where the name is declared.
  When it finds no declaration, it says "No definition found".
- **Format.** Press Shift+Alt+F, or click Format. The editor rearranges the text of the current file. It changes
  nothing when the file has syntax errors, and it says "Fix the syntax errors before formatting" instead. When the
  file is formatted, the editor says "Formatted".
- **Search.** Press Ctrl+F to open the search panel of the editor.
- **Help.** Press F1 with the cursor on a word. The handbook opens at the entry for that word. Section "The handbook and
  F1" describes this in detail.

A small status pill in a corner of the editor shows the word "Checking" while the checker works, the number of
problems, and short notices such as "Formatted". The console bar shows the line and column of the cursor when space permits.

## The examples gallery

Expand any category under *Examples*. WasBas remembers the open groups in this browser.
Type in the sidebar to search names, descriptions and groups, including collapsed groups.
Clearing the search restores the previous layout. Opening the same example again keeps your edits.

Try **GUI & forms** first. These examples start automatically. Switch to **Design** to inspect their controls.

- **WaveScope** layers 31 waveforms. Pause the animation and compare the seven theme variants.
- **Orbit Lab** animates 96 objects in a 3D canvas. Choose a shape and change the viewing angle.
- **Step Grid** plays a pattern on a 16 by 8 grid. Click a cell to toggle a note. Enable **Sound**
  to listen and move the tempo slider to change the timer interval.

The examples show a range of WasBas programs, from short programs that draw a single picture to longer games and
simulations. Each example is a complete program. Read an example after you finish Part I, and run it, to see how a
larger program is built.

To try the audio meters, open *PULSE 128*. Choose *Release*, press F5 and click the picture
to hear the music. The optional microphone button appears for programs that read [[MicLevel]]. It shares levels
for one run. See [[sound]] for the controls and [[SIMDActive]] for the meaning of the speed display.

Eight examples are QBasic demos in SCREEN 13: Starlight, Neon Plasma, Inferno, Tunnel Run, Metaballs, Rain
Pond, Julia Morph and Vector Cubes.
- Each one computes the whole screen anew in every frame.
- A small display at the top shows its speed: frames per second, and millions of pixels (Mpx/s) or of iterations
  (Miter/s) per second.
- The keys are the same in all eight: `+` and `-` change the amount of detail, Space pauses, H hides the speed display,
  and Esc ends the demo.
- They are written in QB mode, with the statements that [[Screen]], [[Wait]] and [[Play]] describe.

## The handbook and F1

The handbook is the book you are reading now. The IDE gives you three ways to reach it:

- **The Handbook button** in the toolbar opens the handbook at its first chapter. The tooltip of the button says that
  F1 looks up the word at the cursor.
- **F1 in the editor** looks up the word under the cursor. If the handbook has an entry for that word, the entry
  opens at once. If the handbook has no entry for the word, the handbook searches for it, and the search lists the
  places where the word appears.
- **The question mark buttons** in the problems list and in the console open the entry for an error code or a runtime
  error. Each button opens the entry of its own error.

Use F1 when you see a keyword and want to know what it does. Use the question mark buttons when the IDE reports an
error that you do not understand.

When you open an example from the handbook with its "Open in editor" button, the example opens in WasBas as a preview.
Edit the text and choose **Save as project** to keep your version in a writable workspace.

## Common mistakes

Four mistakes come up again and again when readers start with the IDE:

- **Expecting a preview to appear in Projects.** Use **Save as project** and confirm the new name
  before leaving a preview you want to keep.
- **Running a program with errors.** A program with errors does not run. Look at the problems list, and fix the errors
  from the top down. The console says "Build failed" and selects the Problems tab for you.
- **Forgetting the closing quotation mark.** A text that is not closed stops the build with the error WB1002. The
  example in section "Reading a diagnostic" shows this error.
- **Expecting `Cls` to empty the console.** The command `Cls` clears the screen of the runner. The console keeps every
  line that the program has printed. Chapter 3 explains the difference.

## Summary

- The IDE has a toolbar, a left column with projects and examples, the editor, the runner and a bottom panel with the
  console, the problems list and the output tab.
- F5 runs the program, and Shift+F5 stops it. Restart runs it again. Ctrl+S saves every changed file.
- A project is a folder under `WasBas` that holds `wasbas.json` and the `.bas` files. The entry file starts the program.
- The checker reports each problem with a severity, a code, a message and a location. A question mark button opens the
  entry for the code in Appendix A.
- F1 in the editor opens the handbook at the word under the cursor, and the question mark buttons open the entries for
  errors.

## Exercises

1. Create a project named `Practice`. Name the file that the IDE opens first, and the file that the project holds.
2. Add the file `src/helpers.bas` to the project. Name the first line that the IDE writes into it.
3. Change the text of a file, and press Ctrl+S. Describe the message that appears, and the tab that changes.
4. Open an example from the gallery. Decide whether the example is now a project of your own, or a preview.
5. Type a line with a text that is not closed into the editor. Read the problems list, and click its question mark
   button. Name the entry that opens.
6. Find the status that the runner shows while a program waits for you to type. Name the word.

## Solutions

1. The IDE opens `src/main.bas`, and the project holds the file `wasbas.json`, which names `src/main.bas` as its
   entry file. The folder is `WasBas/Practice`.
2. The first line is `' helpers.bas`. It is a comment that holds the file name.
3. The message "Saved" appears in the console bar for a few seconds. The tab of the file no longer says "(unsaved)" in its
   tooltip.
4. The example is a preview in both cases. In a writable workspace you can save it as a new project.
5. The problems list shows the error WB1002, "Unterminated string literal". The question mark button opens the entry
   for WB1002 in Appendix A.
6. The status reads "Waiting for input".
